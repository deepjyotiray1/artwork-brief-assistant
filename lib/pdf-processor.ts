"use client";

import type {
  AnalyzedPageMetadata,
  ExtractedTextBlock,
  NormalizedBoundingBox,
  StoredRenderedPage,
} from "@/lib/artwork-intelligence-types";

export interface ProcessedPdfPage {
  metadata: AnalyzedPageMetadata;
  renderedPage: Omit<StoredRenderedPage, "id">;
  nativeTextBlocks: ExtractedTextBlock[];
}

export interface ProcessedPdfResult {
  pageCount: number;
  pages: ProcessedPdfPage[];
}

interface RawSpan {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontFamily?: string;
  fontSizePt?: number;
  orientation: "horizontal" | "vertical-up" | "vertical-down" | "angled";
}

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.min(1, Math.max(0, val));
}

function classifyOrientation(
  angleDeg: number,
): RawSpan["orientation"] {
  const norm = ((angleDeg % 360) + 360) % 360;
  if (norm <= 15 || norm >= 345) return "horizontal";
  if (norm >= 75 && norm <= 105) return "vertical-down";
  if (norm >= 255 && norm <= 285) return "vertical-up";
  return "angled";
}

function unionBoxes(boxes: NormalizedBoundingBox[]): NormalizedBoundingBox {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const b of boxes) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  const x = clamp01(minX);
  const y = clamp01(minY);
  return {
    x,
    y,
    width: clamp01(Math.max(0.002, maxX - x)),
    height: clamp01(Math.max(0.002, maxY - y)),
  };
}

/**
 * Merges adjacent raw PDF text spans into coherent line/block segments
 * while preserving exact union bounding boxes and verbatim copy.
 */
function groupSpansIntoBlocks(
  spans: RawSpan[],
  pageNumber: number,
): ExtractedTextBlock[] {
  if (spans.length === 0) return [];

  const blocks: ExtractedTextBlock[] = [];
  let currentGroup: RawSpan[] = [];

  const flushGroup = () => {
    if (currentGroup.length === 0) return;
    const combinedText = currentGroup
      .map((s) => s.text)
      .join(" ")
      .replace(/[ \t]+/g, " ")
      .trim();
    if (!combinedText) {
      currentGroup = [];
      return;
    }

    const bbox = unionBoxes(
      currentGroup.map((s) => ({
        x: s.x,
        y: s.y,
        width: s.width,
        height: s.height,
      })),
    );
    const first = currentGroup[0];
    blocks.push({
      id: `TXT-P${pageNumber}-${String(blocks.length + 1).padStart(3, "0")}`,
      pageNumber,
      text: combinedText,
      normalizedText: combinedText.replace(/\s+/g, " ").trim(),
      bbox,
      method: "PDF_TEXT",
      confidence: 0.99,
      fontFamily: first.fontFamily,
      fontSizePt: first.fontSizePt,
      orientation: first.orientation,
    });
    currentGroup = [];
  };

  for (const span of spans) {
    if (!span.text.trim()) continue;
    if (currentGroup.length === 0) {
      currentGroup.push(span);
      continue;
    }

    const prev = currentGroup[currentGroup.length - 1];
    const sameOrientation = prev.orientation === span.orientation;
    const sameHorizontalLine =
      sameOrientation &&
      span.orientation === "horizontal" &&
      Math.abs(prev.y - span.y) <= Math.max(prev.height, span.height) * 0.6 &&
      span.x >= prev.x - 0.02 &&
      span.x - (prev.x + prev.width) <= 0.045;

    const sameVerticalCol =
      sameOrientation &&
      (span.orientation === "vertical-up" ||
        span.orientation === "vertical-down") &&
      Math.abs(prev.x - span.x) <= Math.max(prev.width, span.width) * 0.6 &&
      Math.abs(span.y - (prev.y + prev.height)) <= 0.05;

    if (sameHorizontalLine || sameVerticalCol) {
      currentGroup.push(span);
    } else {
      flushGroup();
      currentGroup.push(span);
    }
  }
  flushGroup();

  return blocks;
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Failed to encode rendered PDF page to PNG."));
          return;
        }
        resolve(blob);
      },
      "image/png",
      0.95,
    );
  });
}

export async function processPdfArtwork(params: {
  pdfBlob: Blob;
  projectId: string;
  analysisId: string;
  signal?: AbortSignal;
  onProgress?: (stageMessage: string) => void;
}): Promise<ProcessedPdfResult> {
  const { pdfBlob, projectId, analysisId, signal, onProgress } = params;

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  if (signal?.aborted) {
    throw new DOMException("Artwork analysis cancelled.", "AbortError");
  }

  onProgress?.("Loading PDF document...");
  const arrayBuffer = await pdfBlob.arrayBuffer();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(arrayBuffer),
    useSystemFonts: true,
  });

  const pdfDoc = await loadingTask.promise;

  try {
    const pageCount = pdfDoc.numPages;
    const processedPages: ProcessedPdfPage[] = [];

    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      if (signal?.aborted) {
        throw new DOMException("Artwork analysis cancelled.", "AbortError");
      }

      onProgress?.(
        `Extracting native PDF text & geometry (page ${pageNum} of ${pageCount})...`,
      );
      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const pageW = Math.max(1, baseViewport.width);
      const pageH = Math.max(1, baseViewport.height);

      // 1. Extract native selectable text with normalized top-left coordinates
      const textContent = await page.getTextContent();
      const rawSpans: RawSpan[] = [];

      for (const item of textContent.items) {
        if (!("str" in item) || typeof item.str !== "string") continue;
        const trimmed = item.str;
        if (!trimmed.trim()) continue;

        const tx = pdfjs.Util.transform(
          baseViewport.transform,
          item.transform,
        );
        const angleRad = Math.atan2(tx[1], tx[0]);
        const angleDeg = (angleRad * 180) / Math.PI;
        const orientation = classifyOrientation(angleDeg);

        const fontHeightPx = Math.max(
          4,
          Math.hypot(tx[2], tx[3]) || item.height || 10,
        );
        const textWidthPx = Math.max(
          2,
          item.width || trimmed.length * fontHeightPx * 0.5,
        );

        // Compute rotated corners around baseline origin (tx[4], tx[5])
        const ux = Math.cos(angleRad);
        const uy = Math.sin(angleRad);
        const nx = -uy;
        const ny = ux;

        // Baseline runs along u; ascent goes along -n in top-left viewport space
        const ascent = fontHeightPx * 0.85;
        const descent = fontHeightPx * 0.2;

        const p0x = tx[4] - nx * descent;
        const p0y = tx[5] - ny * descent;
        const p1x = tx[4] + ux * textWidthPx - nx * descent;
        const p1y = tx[5] + uy * textWidthPx - ny * descent;
        const p2x = tx[4] + ux * textWidthPx + nx * ascent;
        const p2y = tx[5] + uy * textWidthPx + ny * ascent;
        const p3x = tx[4] + nx * ascent;
        const p3y = tx[5] + ny * ascent;

        const minX = Math.min(p0x, p1x, p2x, p3x);
        const maxX = Math.max(p0x, p1x, p2x, p3x);
        const minY = Math.min(p0y, p1y, p2y, p3y);
        const maxY = Math.max(p0y, p1y, p2y, p3y);

        // Note: viewport.transform flips Y, so verify ascent direction vs descent
        const normX = clamp01(minX / pageW);
        const normY = clamp01(minY / pageH);
        const normW = clamp01(Math.max(2, maxX - minX) / pageW);
        const normH = clamp01(Math.max(2, maxY - minY) / pageH);

        const styleEntry = textContent.styles?.[item.fontName];
        rawSpans.push({
          text: trimmed,
          x: normX,
          y: normY,
          width: Math.min(normW, 1 - normX),
          height: Math.min(normH, 1 - normY),
          fontFamily: styleEntry?.fontFamily ?? item.fontName,
          fontSizePt: Math.round(fontHeightPx * 10) / 10,
          orientation,
        });
      }

      const nativeTextBlocks = groupSpansIntoBlocks(rawSpans, pageNum);

      // 2. Inspect PDF operator list for embedded images & vector path complexity
      let imageObjectCount = 0;
      let vectorOpCount = 0;
      try {
        const opList = await page.getOperatorList();
        const OPS = pdfjs.OPS;
        for (const fnId of opList.fnArray) {
          if (
            fnId === OPS.paintImageXObject ||
            fnId === OPS.paintImageMaskXObject ||
            fnId === OPS.paintInlineImageXObject ||
            fnId === OPS.paintImageXObjectRepeat
          ) {
            imageObjectCount++;
          } else if (
            fnId === OPS.constructPath ||
            fnId === OPS.fill ||
            fnId === OPS.eoFill ||
            fnId === OPS.stroke
          ) {
            vectorOpCount++;
          }
        }
      } catch {
        // Non-fatal: continue if operator inspection isn't supported for a malformed stream
      }

      // 3. Render page to high-resolution PNG canvas
      onProgress?.(
        `Rendering artwork page ${pageNum} of ${pageCount} at high resolution...`,
      );
      const maxDim = Math.max(pageW, pageH);
      const targetMaxPx = 1800;
      const renderScale = Math.min(3, Math.max(1.5, targetMaxPx / maxDim));
      const renderViewport = page.getViewport({ scale: renderScale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(renderViewport.width));
      canvas.height = Math.max(1, Math.round(renderViewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Could not initialize 2D canvas context for PDF rendering.");
      }

      // Paint crisp white background in case the packaging PDF uses transparent die-line background
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        canvasContext: ctx,
        viewport: renderViewport,
      }).promise;

      const pngBlob = await canvasToPngBlob(canvas);

      processedPages.push({
        metadata: {
          pageNumber: pageNum,
          widthPt: Math.round(pageW * 100) / 100,
          heightPt: Math.round(pageH * 100) / 100,
          imageWidthPx: canvas.width,
          imageHeightPx: canvas.height,
          nativeTextCount: nativeTextBlocks.length,
          ocrTextCount: 0,
          imageObjectCount,
          vectorOpCount,
          ocrUsed: false,
        },
        renderedPage: {
          projectId,
          analysisId,
          pageNumber: pageNum,
          widthPx: canvas.width,
          heightPx: canvas.height,
          mimeType: "image/png",
          blob: pngBlob,
        },
        nativeTextBlocks,
      });

      page.cleanup();
    }

    return {
      pageCount,
      pages: processedPages,
    };
  } finally {
    await pdfDoc.cleanup().catch(() => undefined);
    await loadingTask.destroy().catch(() => undefined);
  }
}
