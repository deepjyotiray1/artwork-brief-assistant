import { sampleRegionColorsFromBlob } from "@/lib/artwork-editing/color-sampler";
import type {
  DetectedArtworkElement,
  ExtractedTextBlock,
  NormalizedBoundingBox,
  StoredArtworkAnalysis,
  StoredRenderedPage,
} from "@/lib/artwork-intelligence-types";
import {
  EditableArtworkDocumentSchema,
} from "@/lib/editable-artwork-schemas";
import { editableArtworkStorage } from "@/lib/editable-artwork-storage";
import type {
  ConversionState,
  EditableArtworkDocument,
  EditableArtworkElement,
  EditableArtworkLayer,
  EditableArtworkPage,
  EditableBackgroundElement,
  EditableImageElement,
  EditableImportedPdfElement,
  EditablePathElement,
  EditableTextElement,
  PdfBoxPt,
  StoredArtworkAssetBlob,
  UnsupportedPdfRegion,
} from "@/lib/editable-artwork-types";
import {
  type ExtractedImageBboxRaw,
  type ExtractedVectorPathRaw,
  extractVectorAndImageOps,
  normBoxToPt,
  parsePdfFontMetadata,
  ptBoxToNorm,
} from "@/lib/editable-artwork/pdf-extractor-ops";

export interface ExtractedEditablePageInput {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  mediaBox?: PdfBoxPt;
  cropBox?: PdfBoxPt;
  trimBox?: PdfBoxPt;
  bleedBox?: PdfBoxPt;
  nativeTextBlocks: Array<
    ExtractedTextBlock & {
      textColor?: string;
      backgroundPatchColor?: string;
    }
  >;
  ocrBlocks?: ExtractedTextBlock[];
  vectorPaths?: ExtractedVectorPathRaw[];
  imageObjects?: Array<
    ExtractedImageBboxRaw & {
      assetId?: string;
      mimeType?: string;
      fileName?: string;
      intrinsicWidth?: number;
      intrinsicHeight?: number;
    }
  >;
  preservedBackgroundAssetId?: string;
  preservedBackgroundMimeType?: string;
  unsupportedOpCount?: number;
}

export interface BuildEditableArtworkInput {
  documentId: string;
  projectId: string;
  title: string;
  sku: string;
  originalPdfAssetId: string;
  originalPdfFileName: string;
  originalPdfUploadedAt: string;
  module3Analysis?: StoredArtworkAnalysis | null;
  pages: ExtractedEditablePageInput[];
  actor?: string;
}

function normStr(s: string): string {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

function boxIou(a: NormalizedBoundingBox, b: NormalizedBoundingBox): number {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.width, b.x + b.width);
  const y1 = Math.min(a.y + a.height, b.y + b.height);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  if (inter <= 0) return 0;
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
}

function findBestModule3Match(
  pageNumber: number,
  bboxNorm: NormalizedBoundingBox,
  text: string,
  elements: DetectedArtworkElement[],
): DetectedArtworkElement | undefined {
  const candidates = elements.filter(
    (e) => e.page_number === pageNumber && e.element_kind !== "panel",
  );
  if (candidates.length === 0) return undefined;

  const targetText = normStr(text);
  let best: DetectedArtworkElement | undefined;
  let bestScore = 0;

  for (const el of candidates) {
    let score = 0;
    if (el.bounding_box) {
      score += boxIou(bboxNorm, el.bounding_box) * 3;
    }
    const elText = normStr(el.extracted_text || el.normalized_text);
    if (targetText && elText) {
      if (elText === targetText) score += 3;
      else if (elText.includes(targetText) || targetText.includes(elText)) {
        score += 1.5;
      }
    }
    if (score > bestScore && score >= 0.45) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}

function resolvePageConversionState(params: {
  nativeCount: number;
  ocrCount: number;
  vectorCount: number;
  imageCount: number;
  unsupportedCount: number;
}): ConversionState {
  const { nativeCount, ocrCount, vectorCount, imageCount, unsupportedCount } =
    params;

  if (nativeCount === 0 && vectorCount === 0) {
    return "manual_reconstruction_required";
  }
  if (
    unsupportedCount > 0 ||
    imageCount > 0 ||
    (nativeCount > 0 && ocrCount > 0)
  ) {
    return "partially_editable";
  }
  return "fully_editable";
}

/**
 * Pure deterministic converter turning extracted PDF geometry/text/images and
 * optional Module 3 detections into a strict Zod-validated EditableArtworkDocument.
 */
export function buildEditableArtworkDocument(
  input: BuildEditableArtworkInput,
): EditableArtworkDocument {
  const now = new Date().toISOString();
  const actor = input.actor?.trim() || "System PDF Converter";
  const m3Elements = input.module3Analysis?.elements ?? [];
  const docWarnings: string[] = [];
  const pageStates: ConversionState[] = [];

  const editablePages: EditableArtworkPage[] = input.pages.map((p) => {
    const mediaBox = p.mediaBox ?? {
      x: 0,
      y: 0,
      width: p.widthPt,
      height: p.heightPt,
    };
    const cropBox = p.cropBox ?? mediaBox;
    const ocrBlocks = p.ocrBlocks ?? [];
    const vectorPaths = p.vectorPaths ?? [];
    const imageObjects = p.imageObjects ?? [];
    const unsupportedOpCount = p.unsupportedOpCount ?? 0;

    const conversionState = resolvePageConversionState({
      nativeCount: p.nativeTextBlocks.length,
      ocrCount: ocrBlocks.length,
      vectorCount: vectorPaths.length,
      imageCount: imageObjects.length,
      unsupportedCount: unsupportedOpCount,
    });
    pageStates.push(conversionState);

    const isScannedPage =
      conversionState === "manual_reconstruction_required" &&
      Boolean(p.preservedBackgroundAssetId);

    const backgroundMode: EditableArtworkPage["backgroundMode"] =
      isScannedPage || (conversionState === "partially_editable" && p.preservedBackgroundAssetId && vectorPaths.length === 0)
        ? "preserved_raster"
        : p.preservedBackgroundAssetId && vectorPaths.length > 0
          ? "hybrid"
          : "solid_color";

    const layerBgId = `layer-p${p.pageNumber}-bg`;
    const layerArtId = `layer-p${p.pageNumber}-artwork`;
    const layerDielineId = `layer-p${p.pageNumber}-dielines`;
    const layerOverlayId = `layer-p${p.pageNumber}-overlays`;

    const layers: EditableArtworkLayer[] = [
      {
        id: layerBgId,
        name:
          backgroundMode === "preserved_raster"
            ? "Preserved Original Artwork Raster"
            : "Page Background",
        kind: "background",
        visible: true,
        locked: true,
        order: 0,
      },
      {
        id: layerArtId,
        name: "Artwork Graphics & Copy",
        kind: "artwork",
        visible: true,
        locked: false,
        order: 1,
      },
      {
        id: layerDielineId,
        name: "Structural Dielines",
        kind: "dielines",
        visible: true,
        locked: true,
        order: 2,
      },
      {
        id: layerOverlayId,
        name: isScannedPage ? "Editable Revision Overlays" : "User Overlays",
        kind: "overlays",
        visible: true,
        locked: false,
        order: 3,
      },
    ];

    const elements: EditableArtworkElement[] = [];
    const unsupportedRegions: UnsupportedPdfRegion[] = [];
    let zCounter = 1;

    // 1. Background element (solid white or preserved original raster for scanned/hybrid PDFs)
    const bgEl: EditableBackgroundElement = {
      id: `BG-P${p.pageNumber}`,
      name:
        backgroundMode === "solid_color"
          ? `Page ${p.pageNumber} Background`
          : `Page ${p.pageNumber} Preserved Artwork Base`,
      type: "background",
      layerId: layerBgId,
      parentGroupId: null,
      x: 0,
      y: 0,
      width: p.widthPt,
      height: p.heightPt,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: true,
      zIndex: zCounter++,
      fillColor: "#FFFFFF",
      assetId:
        backgroundMode !== "solid_color"
          ? p.preservedBackgroundAssetId
          : undefined,
      mimeType:
        backgroundMode !== "solid_color"
          ? p.preservedBackgroundMimeType ?? "image/png"
          : undefined,
      isPreservedOriginalRaster: backgroundMode !== "solid_color",
    };
    elements.push(bgEl);

    // 2. Vector paths & structural dielines
    for (const vec of vectorPaths) {
      const pathEl: EditablePathElement = {
        id: vec.id,
        name: vec.isDieline
          ? `Dieline Path (${vec.id})`
          : `Vector Path (${vec.id})`,
        type: "path",
        layerId: vec.isDieline ? layerDielineId : layerArtId,
        parentGroupId: null,
        x: vec.x,
        y: vec.y,
        width: vec.width,
        height: vec.height,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: vec.isDieline,
        zIndex: zCounter++,
        d: vec.d,
        fillColor: vec.fillColor,
        fillOpacity: vec.fillOpacity,
        strokeColor: vec.strokeColor,
        strokeWidth: vec.strokeWidth,
        isDieline: vec.isDieline,
        isVectorConverted: true,
        sourceRef: {
          extractionMethod: "PDF_VECTOR",
          originalBoxNorm: ptBoxToNorm(
            vec.x,
            vec.y,
            vec.width,
            vec.height,
            p.widthPt,
            p.heightPt,
          ),
        },
      };
      elements.push(pathEl);
    }

    // 3. Embedded PDF raster objects (or preserved proxy regions)
    for (const imgObj of imageObjects) {
      if (imgObj.assetId) {
        const matchedM3 = findBestModule3Match(
          p.pageNumber,
          ptBoxToNorm(
            imgObj.x,
            imgObj.y,
            imgObj.width,
            imgObj.height,
            p.widthPt,
            p.heightPt,
          ),
          imgObj.objectName,
          m3Elements,
        );
        const imgEl: EditableImageElement = {
          id: imgObj.id,
          name: matchedM3?.element_name || `Artwork Image (${imgObj.objectName})`,
          type: "image",
          layerId: layerArtId,
          parentGroupId: null,
          x: imgObj.x,
          y: imgObj.y,
          width: imgObj.width,
          height: imgObj.height,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          zIndex: zCounter++,
          assetId: imgObj.assetId,
          mimeType: imgObj.mimeType ?? "image/png",
          fileName: imgObj.fileName ?? `${imgObj.id}.png`,
          intrinsicWidth: imgObj.intrinsicWidth ?? Math.round(imgObj.width * 2),
          intrinsicHeight:
            imgObj.intrinsicHeight ?? Math.round(imgObj.height * 2),
          preserveAspectRatio: true,
          isOriginalPdfObject: true,
          sourceRef: {
            module3ElementId: matchedM3?.id,
            category: matchedM3?.category,
            panelName: matchedM3?.panel_name,
            extractionMethod: "PDF_IMAGE",
            originalBoxNorm: ptBoxToNorm(
              imgObj.x,
              imgObj.y,
              imgObj.width,
              imgObj.height,
              p.widthPt,
              p.heightPt,
            ),
          },
        };
        elements.push(imgEl);
      } else {
        const proxyEl: EditableImportedPdfElement = {
          id: imgObj.id,
          name: `Embedded Graphic (${imgObj.objectName})`,
          type: "imported_pdf",
          layerId: layerArtId,
          parentGroupId: null,
          x: imgObj.x,
          y: imgObj.y,
          width: imgObj.width,
          height: imgObj.height,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: true,
          zIndex: zCounter++,
          sourceObjectName: imgObj.objectName,
          conversionMode: "flattened_overlay",
          preserveNote:
            "Complex embedded PDF XObject preserved visually; upload a replacement asset or edit in Adobe Illustrator if vector editing is needed.",
          requiresManualIntervention: false,
        };
        elements.push(proxyEl);
      }
    }

    // 4. Native PDF text blocks -> independently editable text elements
    for (const blk of p.nativeTextBlocks) {
      const boxPt = normBoxToPt(blk.bbox, p.widthPt, p.heightPt);
      const parsedFont = parsePdfFontMetadata(blk.fontFamily);
      const fontSizePt = Math.max(5, Math.min(200, blk.fontSizePt ?? 10));
      const textColor = blk.textColor ?? "#111827";
      const matchedM3 = findBestModule3Match(
        p.pageNumber,
        blk.bbox,
        blk.text,
        m3Elements,
      );

      const rotation =
        blk.orientation === "vertical-up"
          ? -90
          : blk.orientation === "vertical-down"
            ? 90
            : 0;

      const textEl: EditableTextElement = {
        id: blk.id,
        name:
          matchedM3?.element_name ||
          (blk.text.length > 28 ? `${blk.text.slice(0, 28)}...` : blk.text),
        type: "text",
        layerId: layerArtId,
        parentGroupId: null,
        x: boxPt.x,
        y: boxPt.y,
        width: boxPt.width,
        height: boxPt.height,
        rotation,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: zCounter++,
        content: blk.text,
        fontFamily: parsedFont.cleanFamily,
        originalFontFamily: parsedFont.rawFontName,
        fontSizePt,
        fontWeight: parsedFont.fontWeight,
        fontStyle: parsedFont.fontStyle,
        textColor,
        alignment: "left",
        lineHeight: 1.25,
        letterSpacing: 0,
        backgroundPatchColor: blk.backgroundPatchColor,
        isFontEmbedded: !parsedFont.isStandardPdfFont,
        fontSubstitutionFlag: !parsedFont.isStandardPdfFont,
        fontSubstitutionReason: !parsedFont.isStandardPdfFont
          ? `Original font "${parsedFont.rawFontName}" is preserved visually; upload an authorized brand font file if exporting vector text to PDF.`
          : undefined,
        isOverlayOnScanned: false,
        originalStyleSnapshot: {
          fontFamily: parsedFont.cleanFamily,
          fontSizePt,
          fontWeight: parsedFont.fontWeight,
          fontStyle: parsedFont.fontStyle,
          textColor,
          alignment: "left",
          lineHeight: 1.25,
          letterSpacing: 0,
          x: boxPt.x,
          y: boxPt.y,
          width: boxPt.width,
          height: boxPt.height,
          backgroundSampleHex: blk.backgroundPatchColor,
        },
        sourceRef: {
          module3ElementId: matchedM3?.id,
          category: matchedM3?.category,
          panelName: matchedM3?.panel_name,
          extractionMethod: "PDF_TEXT",
          rawFontName: parsedFont.rawFontName,
          originalBoxNorm: blk.bbox,
          isScannedSource: false,
        },
        editMetadata: {
          preservationStatus: parsedFont.isStandardPdfFont
            ? "exact"
            : "font_substituted",
        },
      };
      elements.push(textEl);
    }

    // 5. OCR blocks (on scanned pages -> marked clearly as overlay regions, never pretending raw raster ink is native text)
    if (p.nativeTextBlocks.length === 0 && ocrBlocks.length > 0) {
      docWarnings.push(
        `Page ${p.pageNumber} appears scanned or outlined (0 native PDF text runs). Preserved original page raster as a locked background; OCR regions are marked as editable overlays.`,
      );
      for (const ocr of ocrBlocks) {
        const boxPt = normBoxToPt(ocr.bbox, p.widthPt, p.heightPt);
        const matchedM3 = findBestModule3Match(
          p.pageNumber,
          ocr.bbox,
          ocr.text,
          m3Elements,
        );
        const estFontSize = Math.max(
          7,
          Math.min(72, Math.round(boxPt.height * 0.68)),
        );
        const overlayText: EditableTextElement = {
          id: `OVR-${ocr.id}`,
          name: `${matchedM3?.element_name || "OCR Region"} (Scanned Overlay)`,
          type: "text",
          layerId: layerOverlayId,
          parentGroupId: null,
          x: boxPt.x,
          y: boxPt.y,
          width: boxPt.width,
          height: boxPt.height,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          zIndex: zCounter++,
          content: ocr.text,
          fontFamily: "Helvetica",
          originalFontFamily: "OCR-Inferred",
          fontSizePt: estFontSize,
          fontWeight: "400",
          fontStyle: "normal",
          textColor: "#111827",
          alignment: "left",
          lineHeight: 1.2,
          letterSpacing: 0,
          backgroundPatchColor: "#FFFFFF",
          isFontEmbedded: false,
          fontSubstitutionFlag: true,
          fontSubstitutionReason:
            "Scanned/outlined artwork region: original raster ink is preserved underneath. Editing creates a patched text overlay requiring manual prepress review.",
          isOverlayOnScanned: true,
          originalStyleSnapshot: {
            fontFamily: "Helvetica",
            fontSizePt: estFontSize,
            fontWeight: "400",
            fontStyle: "normal",
            textColor: "#111827",
            alignment: "left",
            lineHeight: 1.2,
            letterSpacing: 0,
            x: boxPt.x,
            y: boxPt.y,
            width: boxPt.width,
            height: boxPt.height,
            backgroundSampleHex: "#FFFFFF",
          },
          sourceRef: {
            module3ElementId: matchedM3?.id,
            category: matchedM3?.category,
            panelName: matchedM3?.panel_name,
            extractionMethod: "OCR",
            originalBoxNorm: ocr.bbox,
            isScannedSource: true,
          },
          editMetadata: {
            preservationStatus: "manual_required",
            manualNote:
              "Scanned PDF region — verify patch coverage and brand typography.",
          },
        };
        elements.push(overlayText);
      }
    }

    if (unsupportedOpCount > 0) {
      unsupportedRegions.push({
        id: `UNSUP-P${p.pageNumber}-SHADING`,
        pageNumber: p.pageNumber,
        elementName: `Complex Shadings / Gradients (${unsupportedOpCount})`,
        reason:
          "PDF complex shading operators cannot be decomposed into primitive SVG fills; preserved safely in the background raster.",
        bboxPt: null,
      });
      docWarnings.push(
        `Page ${p.pageNumber} contains ${unsupportedOpCount} complex shading operation(s), preserved in the page backdrop.`,
      );
    }

    return {
      pageNumber: p.pageNumber,
      widthPt: Math.round(p.widthPt * 100) / 100,
      heightPt: Math.round(p.heightPt * 100) / 100,
      mediaBox,
      cropBox,
      trimBox: p.trimBox,
      bleedBox: p.bleedBox,
      backgroundColor: "#FFFFFF",
      backgroundMode,
      conversionState,
      layers,
      elements,
      unsupportedRegions,
    };
  });

  const docConversionState: ConversionState = pageStates.every(
    (s) => s === "fully_editable",
  )
    ? "fully_editable"
    : pageStates.every((s) => s === "manual_reconstruction_required")
      ? "manual_reconstruction_required"
      : "partially_editable";

  const doc: EditableArtworkDocument = {
    documentId: input.documentId,
    projectId: input.projectId,
    versionNumber: 1,
    versionLabel: "v1.0",
    previousDocumentId: null,
    title: input.title,
    sku: input.sku,
    originalPdfAssetId: input.originalPdfAssetId,
    originalPdfFileName: input.originalPdfFileName,
    originalPdfUploadedAt: input.originalPdfUploadedAt,
    module3AnalysisId: input.module3Analysis?.analysisId ?? null,
    conversionState: docConversionState,
    conversionWarnings: Array.from(new Set(docWarnings)),
    pages: editablePages,
    brandFonts: [],
    revisionHistory: [
      {
        timestamp: now,
        actor,
        action: "pdf_converted",
        summary: `Converted "${input.originalPdfFileName}" (${editablePages.length} page${editablePages.length === 1 ? "" : "s"}, state: ${docConversionState}).`,
        affectedElementIds: [],
      },
    ],
    sourceFingerprint: null,
    linkedEditedPdfId: null,
    editMetadata: {
      pageUnit: "pt",
      showGrid: false,
      snapToGrid: true,
      gridSizePt: 8,
      activePageNumber: 1,
      lastEditedBy: actor,
    },
    createdAt: now,
    updatedAt: now,
  };

  return EditableArtworkDocumentSchema.parse(doc);
}

function cropCanvasRegionToBlob(
  sourceCanvas: HTMLCanvasElement,
  xPt: number,
  yPt: number,
  wPt: number,
  hPt: number,
  pageWidthPt: number,
  pageHeightPt: number,
): Promise<{ blob: Blob; widthPx: number; heightPx: number } | null> {
  return new Promise((resolve) => {
    const scaleX = sourceCanvas.width / Math.max(1, pageWidthPt);
    const scaleY = sourceCanvas.height / Math.max(1, pageHeightPt);
    const sx = Math.max(0, Math.floor(xPt * scaleX));
    const sy = Math.max(0, Math.floor(yPt * scaleY));
    const sw = Math.max(
      4,
      Math.min(sourceCanvas.width - sx, Math.ceil(wPt * scaleX)),
    );
    const sh = Math.max(
      4,
      Math.min(sourceCanvas.height - sy, Math.ceil(hPt * scaleY)),
    );
    if (sw < 4 || sh < 4) {
      resolve(null);
      return;
    }
    const cropCanvas = document.createElement("canvas");
    cropCanvas.width = sw;
    cropCanvas.height = sh;
    const ctx = cropCanvas.getContext("2d");
    if (!ctx) {
      resolve(null);
      return;
    }
    ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
    cropCanvas.toBlob(
      (blob) => {
        if (!blob) resolve(null);
        else resolve({ blob, widthPx: sw, heightPx: sh });
      },
      "image/png",
      0.95,
    );
  });
}

/**
 * Browser-side pipeline: converts the uploaded original packaging PDF into an
 * independently editable structured document (JSON + SVG model) without modifying
 * the original PDF or re-running Gemini needlessly.
 */
export async function convertOriginalPdfToEditableArtwork(params: {
  projectId: string;
  title: string;
  sku: string;
  originalPdfAssetId: string;
  originalPdfFileName: string;
  originalPdfUploadedAt: string;
  pdfBlob: Blob;
  module3Analysis?: StoredArtworkAnalysis | null;
  module3RenderedPages?: StoredRenderedPage[];
  onProgress?: (msg: string) => void;
}): Promise<EditableArtworkDocument> {
  const {
    projectId,
    title,
    sku,
    originalPdfAssetId,
    originalPdfFileName,
    originalPdfUploadedAt,
    pdfBlob,
    module3Analysis,
    module3RenderedPages = [],
    onProgress,
  } = params;

  onProgress?.("Loading original PDF structure with PDF.js...");
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await pdfBlob.arrayBuffer();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(arrayBuffer),
    useSystemFonts: true,
  });
  const pdfDoc = await loadingTask.promise;

  const docId = `eddoc-${projectId}-${Date.now()}`;
  const assetsToSave: StoredArtworkAssetBlob[] = [];
  const extractedPages: ExtractedEditablePageInput[] = [];

  try {
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      onProgress?.(
        `Extracting text, typography, vectors & images (page ${pageNum}/${pdfDoc.numPages})...`,
      );
      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const pageW = Math.max(1, baseViewport.width);
      const pageH = Math.max(1, baseViewport.height);

      // 1. Render or reuse high-DPI PNG page for raster fallback, color sampling, and image extraction
      let bgBlob: Blob | undefined = module3RenderedPages.find(
        (rp) => rp.pageNumber === pageNum,
      )?.blob;

      const renderCanvas = document.createElement("canvas");
      const maxDim = Math.max(pageW, pageH);
      const scale = Math.min(2.5, Math.max(1.5, 1600 / maxDim));
      const renderViewport = page.getViewport({ scale });
      renderCanvas.width = Math.max(1, Math.round(renderViewport.width));
      renderCanvas.height = Math.max(1, Math.round(renderViewport.height));
      const rCtx = renderCanvas.getContext("2d");

      if (rCtx) {
        rCtx.fillStyle = "#FFFFFF";
        rCtx.fillRect(0, 0, renderCanvas.width, renderCanvas.height);
        await page.render({
          canvas: renderCanvas,
          canvasContext: rCtx,
          viewport: renderViewport,
        }).promise;
        if (!bgBlob) {
          bgBlob = await new Promise<Blob | undefined>((res) =>
            renderCanvas.toBlob(
              (b: Blob | null) => res(b ?? undefined),
              "image/png",
              0.94,
            ),
          );
        }
      }

      let preservedBgAssetId: string | undefined;
      if (bgBlob) {
        preservedBgAssetId = `asset-${docId}-p${pageNum}-bg`;
        assetsToSave.push({
          assetId: preservedBgAssetId,
          projectId,
          kind: "preserved_page_bg",
          fileName: `page-${pageNum}-preserved-bg.png`,
          mimeType: "image/png",
          fileSize: bgBlob.size,
          widthPx: renderCanvas.width,
          heightPx: renderCanvas.height,
          createdAt: new Date().toISOString(),
          blob: bgBlob,
        });
      }

      // 2. Native text runs with real font metadata and color sampling
      const textContent = await page.getTextContent();
      const rawBlocks: Array<
        ExtractedTextBlock & {
          textColor?: string;
          backgroundPatchColor?: string;
        }
      > = [];

      // Reuse already-grouped Module 3 native blocks when available so bounding boxes stay faithful,
      // OR reconstruct straight from textContent when Module 3 wasn't run yet.
      const existingM3Native =
        module3Analysis?.nativeTextBlocks.filter(
          (b) => b.pageNumber === pageNum,
        ) ?? [];

      if (existingM3Native.length > 0) {
        for (const blk of existingM3Native) {
          const sampled = await sampleRegionColorsFromBlob(bgBlob, blk.bbox);
          rawBlocks.push({
            ...blk,
            textColor: sampled.fg.hex,
            backgroundPatchColor: sampled.bg.hex,
          });
        }
      } else {
        // Group adjacent spans on the same horizontal line cleanly
        const spans: Array<{
          text: string;
          x: number;
          y: number;
          w: number;
          h: number;
          fontFamily?: string;
          fontSizePt: number;
        }> = [];
        for (const item of textContent.items) {
          if (!("str" in item) || typeof item.str !== "string") continue;
          const trimmed = item.str.trim();
          if (!trimmed) continue;

          const tx = pdfjs.Util.transform(
            baseViewport.transform,
            item.transform,
          );
          const fontH = Math.max(
            4,
            Math.hypot(tx[2], tx[3]) || item.height || 10,
          );
          const textW = Math.max(2, item.width || trimmed.length * fontH * 0.52);
          const xNorm = Math.max(0, Math.min(0.99, tx[4] / pageW));
          const yNorm = Math.max(
            0,
            Math.min(0.99, (tx[5] - fontH * 0.85) / pageH),
          );
          const wNorm = Math.min(1 - xNorm, Math.max(0.005, textW / pageW));
          const hNorm = Math.min(
            1 - yNorm,
            Math.max(0.008, (fontH * 1.15) / pageH),
          );
          const styleEntry = textContent.styles?.[item.fontName];
          spans.push({
            text: trimmed,
            x: xNorm,
            y: yNorm,
            w: wNorm,
            h: hNorm,
            fontFamily: styleEntry?.fontFamily ?? item.fontName,
            fontSizePt: Math.round(fontH * 10) / 10,
          });
        }

        let currentGroup: typeof spans = [];
        const flushSpanGroup = async () => {
          if (currentGroup.length === 0) return;
          const combined = currentGroup.map((s) => s.text).join(" ").trim();
          const minX = Math.min(...currentGroup.map((s) => s.x));
          const minY = Math.min(...currentGroup.map((s) => s.y));
          const maxX = Math.max(...currentGroup.map((s) => s.x + s.w));
          const maxY = Math.max(...currentGroup.map((s) => s.y + s.h));
          const bbox = {
            x: minX,
            y: minY,
            width: Math.max(0.004, maxX - minX),
            height: Math.max(0.006, maxY - minY),
          };
          const sampled = await sampleRegionColorsFromBlob(bgBlob, bbox);
          rawBlocks.push({
            id: `TXT-P${pageNum}-${String(rawBlocks.length + 1).padStart(3, "0")}`,
            pageNumber: pageNum,
            text: combined,
            normalizedText: combined.replace(/\s+/g, " "),
            bbox,
            method: "PDF_TEXT",
            confidence: 0.99,
            fontFamily: currentGroup[0].fontFamily,
            fontSizePt: currentGroup[0].fontSizePt,
            orientation: "horizontal",
            textColor: sampled.fg.hex,
            backgroundPatchColor: sampled.bg.hex,
          });
          currentGroup = [];
        };

        for (const s of spans) {
          if (currentGroup.length === 0) {
            currentGroup.push(s);
            continue;
          }
          const prev = currentGroup[currentGroup.length - 1];
          const sameLine =
            Math.abs(prev.y - s.y) <= Math.max(prev.h, s.h) * 0.6 &&
            s.x >= prev.x - 0.02 &&
            s.x - (prev.x + prev.w) <= 0.045;
          if (sameLine) {
            currentGroup.push(s);
          } else {
            await flushSpanGroup();
            currentGroup.push(s);
          }
        }
        await flushSpanGroup();
      }

      // 3. Vector paths + embedded image bounding boxes from operator list
      let vectorPaths: ExtractedVectorPathRaw[] = [];
      let imageObjects: ExtractedEditablePageInput["imageObjects"] = [];
      let unsupportedOpCount = 0;

      try {
        const opList = await page.getOperatorList();
        const extracted = extractVectorAndImageOps({
          fnArray: opList.fnArray,
          argsArray: opList.argsArray,
          OPS: pdfjs.OPS as unknown as Record<string, number>,
          viewportTransform: baseViewport.transform,
          pageNumber: pageNum,
          pageWidthPt: pageW,
          pageHeightPt: pageH,
        });
        vectorPaths = extracted.paths;
        unsupportedOpCount = extracted.unsupportedOpCount;

        imageObjects = [];
        for (const imgBox of extracted.imageBoxes) {
          const cropped =
            rCtx !== null
              ? await cropCanvasRegionToBlob(
                  renderCanvas,
                  imgBox.x,
                  imgBox.y,
                  imgBox.width,
                  imgBox.height,
                  pageW,
                  pageH,
                )
              : null;

          if (cropped) {
            const imgAssetId = `asset-${docId}-${imgBox.id}`;
            assetsToSave.push({
              assetId: imgAssetId,
              projectId,
              kind: "embedded_image",
              fileName: `${imgBox.id}.png`,
              mimeType: "image/png",
              fileSize: cropped.blob.size,
              widthPx: cropped.widthPx,
              heightPx: cropped.heightPx,
              createdAt: new Date().toISOString(),
              blob: cropped.blob,
            });
            imageObjects.push({
              ...imgBox,
              assetId: imgAssetId,
              mimeType: "image/png",
              fileName: `${imgBox.id}.png`,
              intrinsicWidth: cropped.widthPx,
              intrinsicHeight: cropped.heightPx,
            });
          } else {
            imageObjects.push(imgBox);
          }
        }
      } catch {
        // Non-fatal fallback: raster backdrop preserves visuals cleanly
      }

      const m3OcrBlocks =
        module3Analysis?.ocrBlocks.filter((b) => b.pageNumber === pageNum) ?? [];

      extractedPages.push({
        pageNumber: pageNum,
        widthPt: pageW,
        heightPt: pageH,
        mediaBox: { x: 0, y: 0, width: pageW, height: pageH },
        cropBox: { x: 0, y: 0, width: pageW, height: pageH },
        nativeTextBlocks: rawBlocks,
        ocrBlocks: m3OcrBlocks,
        vectorPaths,
        imageObjects,
        preservedBackgroundAssetId: preservedBgAssetId,
        preservedBackgroundMimeType: "image/png",
        unsupportedOpCount,
      });

      page.cleanup();
    }
  } finally {
    await pdfDoc.cleanup().catch(() => undefined);
    await loadingTask.destroy().catch(() => undefined);
  }

  onProgress?.("Saving structured editable artwork & binary assets locally...");
  await editableArtworkStorage.saveAssetBlobsBatch(assetsToSave);

  const editableDoc = buildEditableArtworkDocument({
    documentId: docId,
    projectId,
    title,
    sku,
    originalPdfAssetId,
    originalPdfFileName,
    originalPdfUploadedAt,
    module3Analysis,
    pages: extractedPages,
  });

  await editableArtworkStorage.saveDocumentVersion(editableDoc, true);
  return editableDoc;
}
