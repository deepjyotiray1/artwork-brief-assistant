import {
  degrees,
  PDFDocument,
  type PDFFont,
  rgb,
  StandardFonts,
} from "pdf-lib";
import {
  DEFAULT_REGION_COLORS,
  type SampledRegionColors,
} from "@/lib/artwork-editing/color-sampler";
import type {
  AppliedInstructionResult,
  ArtworkEditSummary,
  EditedPageDimensionInfo,
  PdfClassification,
  PlannedInstructionEdit,
} from "@/lib/artwork-editing-types";
import type {
  AnalyzedPageMetadata,
  DetectedArtworkElement,
  NormalizedBoundingBox,
  StoredArtworkAnalysis,
} from "@/lib/artwork-intelligence-types";
import type { RevisionChangeInstruction, StoredRevisionBrief } from "@/lib/revision-brief-types";

export interface ReplacementAssetBytes {
  bytes: Uint8Array;
  mimeType: string;
  fileName: string;
}

export interface PdfEditEngineInput {
  originalPdfBytes: Uint8Array;
  brief: StoredRevisionBrief;
  artworkAnalysis: StoredArtworkAnalysis;
  plans?: PlannedInstructionEdit[];
  replacementAssets?: Map<string, ReplacementAssetBytes>;
  sampledColorsByInstructionId?: Map<string, SampledRegionColors>;
}

export interface PdfEditEngineOutput {
  revisedPdfBytes: Uint8Array;
  pdfClassification: PdfClassification;
  pageCount: number;
  pageDimensionsPt: EditedPageDimensionInfo[];
  processingStatus: "completed" | "partial_manual_required" | "failed" | "blocked";
  summary: ArtworkEditSummary;
  results: AppliedInstructionResult[];
  processingWarnings: string[];
}

function classifySinglePage(meta?: AnalyzedPageMetadata): PdfClassification {
  if (!meta) return "mixed";
  if (meta.nativeTextCount > 0 && meta.imageObjectCount === 0) {
    return "text_vector";
  }
  if (meta.nativeTextCount === 0 && (meta.ocrTextCount > 0 || meta.imageObjectCount > 0)) {
    return "image_scanned";
  }
  if (meta.nativeTextCount > 0 && meta.imageObjectCount > 0) {
    return "mixed";
  }
  return meta.vectorOpCount > 0 ? "text_vector" : "mixed";
}

function classifyDocument(pageClasses: PdfClassification[]): PdfClassification {
  if (pageClasses.length === 0) return "mixed";
  const unique = new Set(pageClasses);
  if (unique.size === 1) return pageClasses[0];
  return "mixed";
}

function isPlaceholderProposedText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (/\[(PENDING|TBD|CLARIF|AWAITING|MISSING|TODO)/i.test(trimmed)) {
    return true;
  }
  if (/^(tbd|pending|unknown|n\/a)$/i.test(trimmed)) {
    return true;
  }
  return false;
}

function isClearOrBlankInstruction(
  inst: RevisionChangeInstruction,
  plan?: PlannedInstructionEdit,
): boolean {
  if (plan?.intent === "text_clear") return true;
  const combined = `${inst.exact_action} ${inst.proposed_content}`.toLowerCase();
  return (
    /\b(leave\s+blank|leave\s+box\s+blank|clear\s+barcode|clear\s+text|remove\s+text|blank\s+box)\b/.test(
      combined,
    ) || inst.proposed_content.trim() === "[LEAVE BLANK]"
  );
}

function isValidNormalizedBox(
  box: NormalizedBoundingBox | null | undefined,
): box is NormalizedBoundingBox {
  if (!box) return false;
  if (
    !Number.isFinite(box.x) ||
    !Number.isFinite(box.y) ||
    !Number.isFinite(box.width) ||
    !Number.isFinite(box.height)
  ) {
    return false;
  }
  return (
    box.x >= -0.001 &&
    box.y >= -0.001 &&
    box.width >= 0.004 &&
    box.height >= 0.004 &&
    box.x + box.width <= 1.005 &&
    box.y + box.height <= 1.005
  );
}

function clampBox(box: NormalizedBoundingBox): NormalizedBoundingBox {
  const x = Math.max(0, Math.min(0.995, box.x));
  const y = Math.max(0, Math.min(0.995, box.y));
  return {
    x,
    y,
    width: Math.max(0.004, Math.min(1 - x, box.width)),
    height: Math.max(0.004, Math.min(1 - y, box.height)),
  };
}

/**
 * Converts common typography punctuation to WinAnsi-safe equivalents and
 * detects characters outside WinAnsi that StandardFonts cannot encode.
 */
function prepareWinAnsiText(raw: string): {
  ok: boolean;
  text: string;
  unsupportedChars: string[];
} {
  const normalized = raw
    .replace(/\u2192/g, "->")
    .replace(/\u2014|\u2013/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, "-")
    .replace(/\u00A0/g, " ");

  const unsupported: string[] = [];
  for (const ch of normalized) {
    const code = ch.charCodeAt(0);
    if (ch === "\n" || ch === "\r" || ch === "\t") continue;
    // Basic WinAnsi / Latin-1 range check (0x20-0x7E, 0xA0-0xFF)
    if (!((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff))) {
      if (!unsupported.includes(ch)) unsupported.push(ch);
    }
  }

  return {
    ok: unsupported.length === 0,
    text: normalized,
    unsupportedChars: unsupported,
  };
}

function resolveStandardFontChoice(fontFamily?: string): {
  key: "Helvetica" | "HelveticaBold" | "TimesRoman" | "TimesRomanBold" | "Courier";
  isBrandSubstitution: boolean;
} {
  if (!fontFamily) {
    return { key: "Helvetica", isBrandSubstitution: false };
  }
  const lower = fontFamily.toLowerCase();
  const isBold =
    lower.includes("bold") || lower.includes("black") || lower.includes("heavy") || lower.includes("semibold");
  if (lower.includes("courier") || lower.includes("mono")) {
    return { key: "Courier", isBrandSubstitution: false };
  }
  if (lower.includes("times") || lower.includes("serif") || lower.includes("garamond")) {
    return {
      key: isBold ? "TimesRomanBold" : "TimesRoman",
      isBrandSubstitution: !lower.includes("times"),
    };
  }
  const standardSans =
    lower.includes("helvetica") ||
    lower.includes("arial") ||
    lower.includes("sans-serif") ||
    lower.includes("sans");
  return {
    key: isBold ? "HelveticaBold" : "Helvetica",
    isBrandSubstitution: !standardSans && fontFamily.trim().length > 0,
  };
}

function wrapLinesToWidth(
  font: PDFFont,
  text: string,
  fontSize: number,
  maxWidthPt: number,
): { lines: string[]; maxLineWidthPt: number; hasSingleWordOverflow: boolean } {
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
  const lines: string[] = [];
  let maxLineWidthPt = 0;
  let hasSingleWordOverflow = false;

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }

    let currentLine = "";
    for (const word of words) {
      const wordW = font.widthOfTextAtSize(word, fontSize);
      if (wordW > maxWidthPt) {
        hasSingleWordOverflow = true;
      }
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      const candW = font.widthOfTextAtSize(candidate, fontSize);
      if (candW <= maxWidthPt || !currentLine) {
        currentLine = candidate;
      } else {
        const curW = font.widthOfTextAtSize(currentLine, fontSize);
        maxLineWidthPt = Math.max(maxLineWidthPt, curW);
        lines.push(currentLine);
        currentLine = word;
      }
    }
    if (currentLine) {
      const curW = font.widthOfTextAtSize(currentLine, fontSize);
      maxLineWidthPt = Math.max(maxLineWidthPt, curW);
      lines.push(currentLine);
    }
  }

  return { lines, maxLineWidthPt, hasSingleWordOverflow };
}

function boxesOverlap(
  a: NormalizedBoundingBox,
  b: NormalizedBoundingBox,
  margin = 0.002,
): boolean {
  return !(
    a.x + a.width <= b.x + margin ||
    b.x + b.width <= a.x + margin ||
    a.y + a.height <= b.y + margin ||
    b.y + b.height <= a.y + margin
  );
}

/**
 * Deterministic pdf-lib artwork revision engine.
 * Preserves original vector geometry, dielines, page sizes, and unchanged elements.
 * Never mutates unapproved instructions or invents missing regulatory data.
 */
export async function applyRevisionBriefToPdf(
  input: PdfEditEngineInput,
): Promise<PdfEditEngineOutput> {
  const {
    originalPdfBytes,
    brief,
    artworkAnalysis,
    plans = [],
    replacementAssets,
    sampledColorsByInstructionId,
  } = input;

  if (brief.overallStatus !== "Approved") {
    throw new Error(
      `Revision Brief ${brief.versionLabel} has status "${brief.overallStatus}". Only explicitly Approved revision briefs can run automated PDF editing.`,
    );
  }
  if (brief.isOutdated) {
    throw new Error(
      `Revision Brief ${brief.versionLabel} is marked outdated because upstream data changed. Regenerate and approve a fresh brief first.`,
    );
  }

  const pdfDoc = await PDFDocument.load(originalPdfBytes, {
    ignoreEncryption: false,
  });
  const pdfPageCount = pdfDoc.getPageCount();
  const pageDimensionsPt: EditedPageDimensionInfo[] = [];
  const pageClasses: PdfClassification[] = [];

  for (let i = 0; i < pdfPageCount; i++) {
    const pageNum = i + 1;
    const page = pdfDoc.getPage(i);
    const cropOrMedia = page.getCropBox() || page.getMediaBox();
    const meta = artworkAnalysis.pages.find((p) => p.pageNumber === pageNum);
    const cls = classifySinglePage(meta);
    pageClasses.push(cls);
    pageDimensionsPt.push({
      pageNumber: pageNum,
      widthPt: Math.round(cropOrMedia.width * 100) / 100,
      heightPt: Math.round(cropOrMedia.height * 100) / 100,
      classification: cls,
    });
  }

  const docClassification = classifyDocument(pageClasses);

  // Lazy font cache inside target PDF
  const fontCache = new Map<string, PDFFont>();
  const getFont = async (
    key: "Helvetica" | "HelveticaBold" | "TimesRoman" | "TimesRomanBold" | "Courier",
  ): Promise<PDFFont> => {
    const cached = fontCache.get(key);
    if (cached) return cached;
    const f = await pdfDoc.embedFont(StandardFonts[key]);
    fontCache.set(key, f);
    return f;
  };

  const elementById = new Map(artworkAnalysis.elements.map((e) => [e.id, e]));
  const planByInstId = new Map(plans.map((p) => [p.instructionId, p]));

  const results: AppliedInstructionResult[] = [];
  const processingWarnings: string[] = [];

  const approvedInstructions = brief.instructions.filter(
    (i) => i.item_status === "approved",
  );
  const skippedUnapprovedCount =
    brief.instructions.length - approvedInstructions.length;

  if (skippedUnapprovedCount > 0) {
    processingWarnings.push(
      `${skippedUnapprovedCount} non-approved instruction(s) (pending, rejected, modification requested, or N/A) were strictly excluded.`,
    );
  }

  // Also record explicit skipped entries for complete audit transparency
  for (const inst of brief.instructions) {
    if (inst.item_status === "approved") continue;
    results.push({
      instructionId: inst.id,
      elementId: inst.element_id,
      elementName: inst.element_name,
      artworkPanel: inst.artwork_panel,
      pageNumber: inst.page_number,
      boundingBox: inst.bounding_box,
      operationKind: "manual_required",
      status: "skipped_unapproved",
      previousText: inst.current_content,
      newText: inst.proposed_content,
      overflowHandled: false,
      strategyUsed: "Safety Gate Excluded (Instruction Not Approved)",
      warnings: [`Skipped because item status is "${inst.item_status}".`],
      manualReviewDecision: "pending",
      manualReviewNote: "",
    });
  }

  for (const inst of approvedInstructions) {
    const matchedEl: DetectedArtworkElement | undefined = inst.element_id
      ? elementById.get(inst.element_id)
      : undefined;
    const plan = planByInstId.get(inst.id);
    const warnings: string[] = [];
    if (plan?.safety_notes) {
      warnings.push(`AI Plan Note: ${plan.safety_notes}`);
    }

    const pageNumber = inst.page_number ?? matchedEl?.page_number ?? 1;
    const rawBox = isValidNormalizedBox(inst.bounding_box)
      ? inst.bounding_box
      : isValidNormalizedBox(matchedEl?.bounding_box)
        ? matchedEl!.bounding_box
        : null;

    // Gate 1: Blocked / placeholder clarification check
    const clearMode = isClearOrBlankInstruction(inst, plan);
    if (
      inst.is_blocked_or_unresolved ||
      (!clearMode && isPlaceholderProposedText(inst.proposed_content))
    ) {
      results.push({
        instructionId: inst.id,
        elementId: inst.element_id,
        elementName: inst.element_name,
        artworkPanel: inst.artwork_panel,
        pageNumber,
        boundingBox: rawBox,
        operationKind: "manual_required",
        status: "blocked_clarification",
        previousText: inst.current_content,
        newText: inst.proposed_content,
        overflowHandled: false,
        strategyUsed: "Clarification Blocker Gate",
        warnings,
        failureReason:
          "Blocked: unresolved clarification or non-final placeholder value cannot be written onto production artwork.",
        manualReviewDecision: "needs_manual_fix",
        manualReviewNote: "",
      });
      continue;
    }

    // Gate 2: Valid page & bounding box verification
    if (!rawBox || pageNumber < 1 || pageNumber > pdfPageCount) {
      results.push({
        instructionId: inst.id,
        elementId: inst.element_id,
        elementName: inst.element_name,
        artworkPanel: inst.artwork_panel,
        pageNumber: pageNumber >= 1 && pageNumber <= pdfPageCount ? pageNumber : null,
        boundingBox: null,
        operationKind: "manual_required",
        status: "manual_required",
        previousText: inst.current_content,
        newText: inst.proposed_content,
        overflowHandled: false,
        strategyUsed: "Coordinate Safety Guard",
        warnings,
        failureReason:
          "Missing or invalid element bounding box / page number. Cannot safely edit without exact PDF coordinates; manual placement required.",
        manualReviewDecision: "needs_manual_fix",
        manualReviewNote: "",
      });
      continue;
    }

    const bbox = clampBox(rawBox);
    const page = pdfDoc.getPage(pageNumber - 1);
    const pageBox = page.getCropBox() || page.getMediaBox();
    const pageClass = pageClasses[pageNumber - 1] ?? "mixed";

    const pdfX = pageBox.x + bbox.x * pageBox.width;
    const pdfW = bbox.width * pageBox.width;
    const pdfH = bbox.height * pageBox.height;
    const pdfY = pageBox.y + pageBox.height * (1 - bbox.y - bbox.height);

    const sampled =
      sampledColorsByInstructionId?.get(inst.id) ?? DEFAULT_REGION_COLORS;

    // Check overlap with neighboring unchanged elements on same page
    const otherElements = artworkAnalysis.elements.filter(
      (other) =>
        other.page_number === pageNumber &&
        other.id !== inst.element_id &&
        other.element_kind !== "panel" &&
        isValidNormalizedBox(other.bounding_box),
    );
    const hasTightNeighbor = otherElements.some((other) =>
      boxesOverlap(bbox, other.bounding_box!, -0.002),
    );
    if (hasTightNeighbor) {
      warnings.push(
        "Adjacent artwork element sits close to target box; patch constrained strictly to target bounds.",
      );
    }

    // Gate 3: Check authorized replacement asset for visual elements
    const replacementAsset = replacementAssets?.get(inst.id);
    const isVisual =
      plan?.intent === "visual_replace" ||
      (matchedEl?.element_kind === "visual" && !clearMode);

    if (isVisual) {
      if (!replacementAsset) {
        results.push({
          instructionId: inst.id,
          elementId: inst.element_id,
          elementName: inst.element_name,
          artworkPanel: inst.artwork_panel,
          pageNumber,
          boundingBox: bbox,
          operationKind: "visual_image_replace",
          status: "manual_required",
          previousText: inst.current_content,
          newText: inst.proposed_content,
          backgroundSampleHex: sampled.bg.hex,
          overflowHandled: false,
          strategyUsed: "Authorized Visual Asset Required",
          warnings,
          failureReason:
            "Visual / graphic / barcode element requires an authorized replacement image upload or manual prepress artwork update.",
          manualReviewDecision: "needs_manual_fix",
          manualReviewNote: "",
        });
        continue;
      }

      try {
        const mime = replacementAsset.mimeType.toLowerCase();
        const embeddedImg = mime.includes("png")
          ? await pdfDoc.embedPng(replacementAsset.bytes)
          : mime.includes("jpg") || mime.includes("jpeg")
            ? await pdfDoc.embedJpg(replacementAsset.bytes)
            : null;

        if (!embeddedImg) {
          results.push({
            instructionId: inst.id,
            elementId: inst.element_id,
            elementName: inst.element_name,
            artworkPanel: inst.artwork_panel,
            pageNumber,
            boundingBox: bbox,
            operationKind: "visual_image_replace",
            status: "failed",
            previousText: inst.current_content,
            newText: inst.proposed_content,
            overflowHandled: false,
            strategyUsed: "Image Asset Embed",
            warnings,
            failureReason: `Unsupported replacement image format "${replacementAsset.mimeType}". Upload PNG or JPEG.`,
            manualReviewDecision: "needs_manual_fix",
            manualReviewNote: "",
          });
          continue;
        }

        // Mask old visual cleanly with sampled background & draw scaled image centered inside bbox
        page.drawRectangle({
          x: pdfX,
          y: pdfY,
          width: pdfW,
          height: pdfH,
          color: rgb(sampled.bg.r, sampled.bg.g, sampled.bg.b),
        });

        const imgAspect = embeddedImg.width / Math.max(1, embeddedImg.height);
        const boxAspect = pdfW / Math.max(1, pdfH);
        let drawW = pdfW;
        let drawH = pdfH;
        if (imgAspect > boxAspect) {
          drawH = pdfW / imgAspect;
        } else {
          drawW = pdfH * imgAspect;
        }

        page.drawImage(embeddedImg, {
          x: pdfX + (pdfW - drawW) / 2,
          y: pdfY + (pdfH - drawH) / 2,
          width: drawW,
          height: drawH,
        });

        results.push({
          instructionId: inst.id,
          elementId: inst.element_id,
          elementName: inst.element_name,
          artworkPanel: inst.artwork_panel,
          pageNumber,
          boundingBox: bbox,
          operationKind: "visual_image_replace",
          status:
            warnings.length > 0 || pageClass === "image_scanned"
              ? "applied_with_warnings"
              : "applied",
          previousText: inst.current_content,
          newText: `Replaced image with ${replacementAsset.fileName}`,
          backgroundSampleHex: sampled.bg.hex,
          overflowHandled: false,
          strategyUsed: "Authorized Visual Replacement Asset Embed (pdf-lib)",
          warnings,
          manualReviewDecision: "pending",
          manualReviewNote: "",
        });
      } catch (err) {
        results.push({
          instructionId: inst.id,
          elementId: inst.element_id,
          elementName: inst.element_name,
          artworkPanel: inst.artwork_panel,
          pageNumber,
          boundingBox: bbox,
          operationKind: "visual_image_replace",
          status: "failed",
          previousText: inst.current_content,
          newText: inst.proposed_content,
          overflowHandled: false,
          strategyUsed: "Image Asset Embed",
          warnings,
          failureReason:
            err instanceof Error
              ? err.message
              : "Failed to embed replacement visual asset into PDF.",
          manualReviewDecision: "needs_manual_fix",
          manualReviewNote: "",
        });
      }
      continue;
    }

    // Gate 4: Clear / leave blank operation (e.g. clear old barcode box)
    if (clearMode) {
      page.drawRectangle({
        x: pdfX,
        y: pdfY,
        width: pdfW,
        height: pdfH,
        color: rgb(sampled.bg.r, sampled.bg.g, sampled.bg.b),
      });

      if (pageClass === "image_scanned") {
        warnings.push(
          "Page is image-based/scanned; cleared region with background vector patch overlay.",
        );
      }

      results.push({
        instructionId: inst.id,
        elementId: inst.element_id,
        elementName: inst.element_name,
        artworkPanel: inst.artwork_panel,
        pageNumber,
        boundingBox: bbox,
        operationKind: "text_clear",
        status: warnings.length > 0 ? "applied_with_warnings" : "applied",
        previousText: inst.current_content,
        newText: "[Cleared / Blank Region]",
        backgroundSampleHex: sampled.bg.hex,
        overflowHandled: false,
        strategyUsed:
          pageClass === "image_scanned"
            ? "Scanned Artwork Region Clear Overlay (pdf-lib)"
            : "Vector Background Region Clear (pdf-lib)",
        warnings,
        manualReviewDecision: "pending",
        manualReviewNote: "",
      });
      continue;
    }

    // Gate 5: Complex manual / structural elements cannot be reliably rewritten as simple text
    if (
      plan?.intent === "complex_manual" ||
      matchedEl?.element_kind === "panel"
    ) {
      results.push({
        instructionId: inst.id,
        elementId: inst.element_id,
        elementName: inst.element_name,
        artworkPanel: inst.artwork_panel,
        pageNumber,
        boundingBox: bbox,
        operationKind: "manual_required",
        status: "manual_required",
        previousText: inst.current_content,
        newText: inst.proposed_content,
        backgroundSampleHex: sampled.bg.hex,
        overflowHandled: false,
        strategyUsed: "Complex Layout Safety Guard",
        warnings,
        failureReason:
          plan?.safety_notes ||
          "Complex panel layout / curved graphic / dense structured table requires manual prepress editing.",
        manualReviewDecision: "needs_manual_fix",
        manualReviewNote: "",
      });
      continue;
    }

    // Gate 6: Text Replacement — WinAnsi & font matching
    const winAnsi = prepareWinAnsiText(inst.proposed_content.trim());
    if (!winAnsi.ok) {
      results.push({
        instructionId: inst.id,
        elementId: inst.element_id,
        elementName: inst.element_name,
        artworkPanel: inst.artwork_panel,
        pageNumber,
        boundingBox: bbox,
        operationKind: "manual_required",
        status: "manual_required",
        previousText: inst.current_content,
        newText: inst.proposed_content,
        overflowHandled: false,
        strategyUsed: "Font Glyph Support Guard",
        warnings,
        failureReason: `Contains unsupported non-WinAnsi glyph(s) (${winAnsi.unsupportedChars.join(", ")}); requires original brand Unicode/OpenType font in Illustrator.`,
        manualReviewDecision: "needs_manual_fix",
        manualReviewNote: "",
      });
      continue;
    }

    const fontChoice = resolveStandardFontChoice(matchedEl?.font_info?.fontFamily);
    const pdfFont = await getFont(fontChoice.key);
    if (fontChoice.isBrandSubstitution && matchedEl?.font_info?.fontFamily) {
      warnings.push(
        `Substituted "${fontChoice.key}" for artwork font "${matchedEl.font_info.fontFamily}"; confirm typography in prepress.`,
      );
    }

    if (pageClass === "image_scanned") {
      warnings.push(
        "Original page is image/scanned; revision rendered via matched background patch + sharp vector text overlay without full-page raster degradation.",
      );
    }

    const orientation = matchedEl?.font_info?.orientation ?? "horizontal";
    if (orientation === "angled") {
      results.push({
        instructionId: inst.id,
        elementId: inst.element_id,
        elementName: inst.element_name,
        artworkPanel: inst.artwork_panel,
        pageNumber,
        boundingBox: bbox,
        operationKind: "manual_required",
        status: "manual_required",
        previousText: inst.current_content,
        newText: inst.proposed_content,
        overflowHandled: false,
        strategyUsed: "Non-Orthogonal Text Guard",
        warnings,
        failureReason:
          "Original element sits at an arbitrary angled path; manual rotation adjustment required.",
        manualReviewDecision: "needs_manual_fix",
        manualReviewNote: "",
      });
      continue;
    }

    const isVertical =
      orientation === "vertical-up" || orientation === "vertical-down";
    const availableW = isVertical ? pdfH : pdfW;
    const availableH = isVertical ? pdfW : pdfH;

    const rawFontSize = matchedEl?.font_info?.fontSizePt;
    const initialSize =
      typeof rawFontSize === "number" && Number.isFinite(rawFontSize)
        ? Math.max(6, Math.min(44, rawFontSize))
        : Math.max(6, Math.min(28, availableH * 0.65));

    const padX = Math.min(2, availableW * 0.04);
    const usableW = Math.max(4, availableW - padX * 2);
    const minAllowedSize = Math.max(5.0, initialSize * 0.65);

    let chosenSize = initialSize;
    let fittedLines: string[] = [];
    let fittedMaxW = 0;
    let overflowSuccess = false;
    let overflowHandled = false;

    for (let step = 0; step < 10; step++) {
      const candidateSize =
        initialSize - ((initialSize - minAllowedSize) * step) / 9;
      const wrapped = wrapLinesToWidth(pdfFont, winAnsi.text, candidateSize, usableW);
      const totalTextH = wrapped.lines.length * candidateSize * 1.16;

      if (
        !wrapped.hasSingleWordOverflow &&
        wrapped.maxLineWidthPt <= usableW + 0.5 &&
        totalTextH <= availableH + 1.5
      ) {
        chosenSize = Math.round(candidateSize * 10) / 10;
        fittedLines = wrapped.lines;
        fittedMaxW = wrapped.maxLineWidthPt;
        overflowSuccess = true;
        overflowHandled = step > 0;
        break;
      }
      // Track last try for overflow reporting
      fittedLines = wrapped.lines;
      fittedMaxW = wrapped.maxLineWidthPt;
    }

    if (!overflowSuccess) {
      results.push({
        instructionId: inst.id,
        elementId: inst.element_id,
        elementName: inst.element_name,
        artworkPanel: inst.artwork_panel,
        pageNumber,
        boundingBox: bbox,
        operationKind: "manual_required",
        status: "manual_required",
        previousText: inst.current_content,
        newText: inst.proposed_content,
        appliedFontName: fontChoice.key,
        appliedFontSizePt: initialSize,
        backgroundSampleHex: sampled.bg.hex,
        textColorHex: sampled.fg.hex,
        overflowHandled: true,
        strategyUsed: "Text Overflow Safety Guard",
        warnings,
        failureReason: `Proposed copy overflows bounding box (${Math.round(usableW)}x${Math.round(availableH)}pt) even at ${minAllowedSize.toFixed(1)}pt; aborted text write to prevent overlapping neighboring elements.`,
        manualReviewDecision: "needs_manual_fix",
        manualReviewNote: "",
      });
      continue;
    }

    if (overflowHandled) {
      warnings.push(
        `Wrapped & scaled font from ${initialSize.toFixed(1)}pt to ${chosenSize.toFixed(1)}pt to prevent overflow.`,
      );
    }

    // Apply surgical background mask + vector text draw inside target bbox
    page.drawRectangle({
      x: pdfX,
      y: pdfY,
      width: pdfW,
      height: pdfH,
      color: rgb(sampled.bg.r, sampled.bg.g, sampled.bg.b),
    });

    const lineHeight = chosenSize * 1.16;
    const totalBlockH = fittedLines.length * lineHeight;
    const alignment = plan?.preferred_alignment ?? "left";

    if (orientation === "horizontal") {
      // Vertically center block cleanly inside box
      const topStartY =
        pdfY + (pdfH + totalBlockH) / 2 - chosenSize * 0.85;
      fittedLines.forEach((line, lineIdx) => {
        if (!line) return;
        const lineW = pdfFont.widthOfTextAtSize(line, chosenSize);
        let drawX = pdfX + padX;
        if (alignment === "center") {
          drawX = pdfX + Math.max(padX, (pdfW - lineW) / 2);
        } else if (alignment === "right") {
          drawX = pdfX + Math.max(padX, pdfW - padX - lineW);
        }
        const drawY = topStartY - lineIdx * lineHeight;
        page.drawText(line, {
          x: drawX,
          y: drawY,
          size: chosenSize,
          font: pdfFont,
          color: rgb(sampled.fg.r, sampled.fg.g, sampled.fg.b),
        });
      });
    } else if (orientation === "vertical-up") {
      const startX = pdfX + (pdfW - totalBlockH) / 2 + chosenSize * 0.8;
      fittedLines.forEach((line, lineIdx) => {
        if (!line) return;
        page.drawText(line, {
          x: startX + lineIdx * lineHeight,
          y: pdfY + padX,
          size: chosenSize,
          font: pdfFont,
          color: rgb(sampled.fg.r, sampled.fg.g, sampled.fg.b),
          rotate: degrees(90),
        });
      });
    } else {
      // vertical-down
      const startX = pdfX + (pdfW + totalBlockH) / 2 - chosenSize * 0.8;
      fittedLines.forEach((line, lineIdx) => {
        if (!line) return;
        page.drawText(line, {
          x: startX - lineIdx * lineHeight,
          y: pdfY + pdfH - padX,
          size: chosenSize,
          font: pdfFont,
          color: rgb(sampled.fg.r, sampled.fg.g, sampled.fg.b),
          rotate: degrees(-90),
        });
      });
    }

    const strategyUsed =
      pageClass === "image_scanned"
        ? "Scanned PDF Matched-Patch + Vector Text Overlay (pdf-lib)"
        : "Vector/Text Bounding-Box Replacement (pdf-lib)";

    void fittedMaxW;
    results.push({
      instructionId: inst.id,
      elementId: inst.element_id,
      elementName: inst.element_name,
      artworkPanel: inst.artwork_panel,
      pageNumber,
      boundingBox: bbox,
      operationKind: "text_replace",
      status: warnings.length > 0 ? "applied_with_warnings" : "applied",
      previousText: inst.current_content,
      newText: winAnsi.text,
      appliedFontName: fontChoice.key,
      appliedFontSizePt: chosenSize,
      backgroundSampleHex: sampled.bg.hex,
      textColorHex: sampled.fg.hex,
      overflowHandled,
      strategyUsed,
      warnings,
      manualReviewDecision: "pending",
      manualReviewNote: "",
    });
  }

  // Stamp non-destructive PDF document metadata
  pdfDoc.setProducer("PackChange AI Automated PDF Revision Engine (pdf-lib)");
  pdfDoc.setSubject(
    `Revision Brief ${brief.versionLabel} (${brief.overview.sku})`,
  );

  const revisedPdfBytes = await pdfDoc.save();

  const appliedCount = results.filter((r) => r.status === "applied").length;
  const appliedWithWarningsCount = results.filter(
    (r) => r.status === "applied_with_warnings",
  ).length;
  const failedCount = results.filter((r) => r.status === "failed").length;
  const manualRequiredCount = results.filter(
    (r) => r.status === "manual_required",
  ).length;
  const blockedClarificationCount = results.filter(
    (r) => r.status === "blocked_clarification",
  ).length;

  const summary: ArtworkEditSummary = {
    approvedInstructionsCount: approvedInstructions.length,
    appliedCount,
    appliedWithWarningsCount,
    failedCount,
    manualRequiredCount,
    skippedUnapprovedCount,
    blockedClarificationCount,
  };

  let processingStatus: PdfEditEngineOutput["processingStatus"] = "completed";
  if (approvedInstructions.length > 0 && appliedCount + appliedWithWarningsCount === 0 && failedCount > 0) {
    processingStatus = "failed";
  } else if (
    manualRequiredCount > 0 ||
    failedCount > 0 ||
    blockedClarificationCount > 0
  ) {
    processingStatus = "partial_manual_required";
  }

  return {
    revisedPdfBytes,
    pdfClassification: docClassification,
    pageCount: pdfPageCount,
    pageDimensionsPt,
    processingStatus,
    summary,
    results,
    processingWarnings,
  };
}
