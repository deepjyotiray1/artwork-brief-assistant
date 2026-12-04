import type {
  EditableArtworkDocument,
  EditableArtworkPage,
  EditableTextElement,
  PreservationStatus,
  StoredBrandFontMeta,
} from "@/lib/editable-artwork-types";

export interface DesignPreservationTextResult {
  updatedElement: EditableTextElement;
  preservationStatus: PreservationStatus;
  fontSizeAdjusted: boolean;
  originalFontSizePt: number;
  appliedFontSizePt: number;
  overflowDetected: boolean;
  neighborOverlapRisk: boolean;
  requiresManualIntervention: boolean;
  formattingChanges: string[];
  warnings: string[];
}

/**
 * Checks whether a given font family resolves cleanly to a standard PDF font or
 * an authorized uploaded Brand Font in the document. Never hides missing fonts.
 */
export function resolveFontAvailability(
  fontFamily: string,
  brandFonts: StoredBrandFontMeta[],
): {
  isStandardPdfFont: boolean;
  matchedBrandFont: StoredBrandFontMeta | null;
  requiresSubstitutionFlag: boolean;
  substitutionNotice: string | null;
} {
  const norm = fontFamily.replace(/\s+/g, "").toLowerCase();
  const isStandardPdfFont =
    /^(helvetica|arial|times|timesnewroman|courier|sans-serif|serif|monospace)$/i.test(
      norm,
    );

  const matchedBrandFont =
    brandFonts.find(
      (bf) =>
        bf.fontFamily.replace(/\s+/g, "").toLowerCase() === norm ||
        bf.fileName.toLowerCase().includes(norm),
    ) ?? null;

  const requiresSubstitutionFlag = !isStandardPdfFont && !matchedBrandFont;
  return {
    isStandardPdfFont,
    matchedBrandFont,
    requiresSubstitutionFlag,
    substitutionNotice: requiresSubstitutionFlag
      ? `Brand font "${fontFamily}" is not locally embedded/uploaded; PDF export will fall back unless an authorized TTF/OTF brand font is loaded.`
      : null,
  };
}

let cachedMeasureCanvas: HTMLCanvasElement | null = null;

/**
 * Measures text string width cleanly in points using browser 2D Canvas when
 * available or deterministic glyph-width estimation in headless Node tests.
 */
export function measureTextWidthPt(params: {
  text: string;
  fontFamily: string;
  fontSizePt: number;
  fontWeight?: string;
  fontStyle?: "normal" | "italic";
  letterSpacing?: number;
}): number {
  const {
    text,
    fontFamily,
    fontSizePt,
    fontWeight = "400",
    fontStyle = "normal",
    letterSpacing = 0,
  } = params;
  if (!text) return 0;

  const extraSpacing = Math.max(0, text.length - 1) * letterSpacing;

  if (typeof document !== "undefined") {
    try {
      if (!cachedMeasureCanvas) {
        cachedMeasureCanvas = document.createElement("canvas");
      }
      const ctx = cachedMeasureCanvas.getContext("2d");
      if (ctx) {
        ctx.font = `${fontStyle} ${fontWeight} ${fontSizePt}px "${fontFamily}", Helvetica, sans-serif`;
        return ctx.measureText(text).width + extraSpacing;
      }
    } catch {
      // Fallback below
    }
  }

  const isBold =
    Number(fontWeight) >= 600 || fontWeight.toLowerCase().includes("bold");
  const avgFactor = isBold ? 0.56 : 0.52;
  return text.length * fontSizePt * avgFactor + extraSpacing;
}

export function wrapTextIntoLines(params: {
  text: string;
  maxWidthPt: number;
  fontFamily: string;
  fontSizePt: number;
  fontWeight?: string;
  fontStyle?: "normal" | "italic";
  letterSpacing?: number;
}): { lines: string[]; maxLineWidthPt: number; singleWordOverflows: boolean } {
  const paragraphs = params.text.replace(/\r\n/g, "\n").split("\n");
  const lines: string[] = [];
  let maxLineWidthPt = 0;
  let singleWordOverflows = false;
  const maxWidth = Math.max(8, params.maxWidthPt);

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }

    let current = "";
    for (const word of words) {
      const ww = measureTextWidthPt({ ...params, text: word });
      if (ww > maxWidth) singleWordOverflows = true;

      const candidate = current ? `${current} ${word}` : word;
      const cw = measureTextWidthPt({ ...params, text: candidate });
      if (cw <= maxWidth || !current) {
        current = candidate;
      } else {
        const curW = measureTextWidthPt({ ...params, text: current });
        maxLineWidthPt = Math.max(maxLineWidthPt, curW);
        lines.push(current);
        current = word;
      }
    }
    if (current) {
      const curW = measureTextWidthPt({ ...params, text: current });
      maxLineWidthPt = Math.max(maxLineWidthPt, curW);
      lines.push(current);
    }
  }

  return { lines, maxLineWidthPt, singleWordOverflows };
}

function boxesOverlapPt(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
  pad = 2,
): boolean {
  return !(
    a.x + a.width <= b.x + pad ||
    b.x + b.width <= a.x + pad ||
    a.y + a.height <= b.y + pad ||
    b.y + b.height <= a.y + pad
  );
}

/**
 * Executes Original Design Preservation rules when replacing text copy:
 *  1. Captures/reads originalStyleSnapshot before mutating text.
 *  2. Replaces ONLY text content while locking original font, size, color, spacing & alignment.
 *  3. Measures new text inside the original bounding box; uses safe wrapping or controlled
 *     font-size scaling (down to 72% of original) only when necessary.
 *  4. Checks neighbor element collision so revised copy never overlaps adjacent artwork.
 *  5. Flags font substitutions and scanned-PDF manual interventions transparently.
 */
export function applyTextReplacementWithPreservation(params: {
  element: EditableTextElement;
  newContent: string;
  page: EditableArtworkPage;
  brandFonts: StoredBrandFontMeta[];
  preserveOriginalStyle?: boolean;
  linkedInstructionId?: string;
  modifiedByAi?: boolean;
}): DesignPreservationTextResult {
  const {
    element,
    newContent,
    page,
    brandFonts,
    preserveOriginalStyle = true,
    linkedInstructionId,
    modifiedByAi = false,
  } = params;

  const snapshot = element.originalStyleSnapshot ?? {
    fontFamily: element.fontFamily,
    fontSizePt: element.fontSizePt,
    fontWeight: element.fontWeight,
    fontStyle: element.fontStyle,
    textColor: element.textColor,
    alignment: element.alignment,
    lineHeight: element.lineHeight,
    letterSpacing: element.letterSpacing,
    x: element.x,
    y: element.y,
    width: element.width,
    height: element.height,
    backgroundSampleHex: element.backgroundPatchColor,
  };

  const baseFontFamily = preserveOriginalStyle
    ? snapshot.fontFamily
    : element.fontFamily;
  const baseFontSizePt = preserveOriginalStyle
    ? snapshot.fontSizePt
    : element.fontSizePt;
  const baseFontWeight = preserveOriginalStyle
    ? snapshot.fontWeight
    : element.fontWeight;
  const baseFontStyle = preserveOriginalStyle
    ? snapshot.fontStyle
    : element.fontStyle;
  const baseLineHeight = preserveOriginalStyle
    ? snapshot.lineHeight
    : element.lineHeight;
  const baseLetterSpacing = preserveOriginalStyle
    ? snapshot.letterSpacing
    : element.letterSpacing;

  const formattingChanges: string[] = [];
  const warnings: string[] = [];

  const fontAvail = resolveFontAvailability(baseFontFamily, brandFonts);
  if (fontAvail.substitutionNotice) {
    warnings.push(fontAvail.substitutionNotice);
  }
  if (element.isOverlayOnScanned) {
    warnings.push(
      "Target is on a scanned/outlined page: change is rendered as an overlay patch above the preserved original raster.",
    );
  }

  // Test fit inside original bounding box
  const boxW = Math.max(12, element.width);
  const boxH = Math.max(8, element.height);

  let appliedSize = baseFontSizePt;
  let fitted = false;
  const minAllowedSize = Math.max(5.5, Number((baseFontSizePt * 0.72).toFixed(1)));

  for (let trySize = baseFontSizePt; trySize >= minAllowedSize; trySize -= 0.5) {
    const wrapped = wrapTextIntoLines({
      text: newContent,
      maxWidthPt: boxW,
      fontFamily: baseFontFamily,
      fontSizePt: trySize,
      fontWeight: baseFontWeight,
      fontStyle: baseFontStyle,
      letterSpacing: baseLetterSpacing,
    });
    const reqHeight = wrapped.lines.length * trySize * baseLineHeight;
    if (
      !wrapped.singleWordOverflows &&
      wrapped.maxLineWidthPt <= boxW * 1.03 &&
      reqHeight <= boxH * 1.15
    ) {
      appliedSize = Number(trySize.toFixed(1));
      fitted = true;
      break;
    }
  }

  if (appliedSize < baseFontSizePt) {
    formattingChanges.push(
      `Font scaled from ${baseFontSizePt}pt to ${appliedSize}pt to fit original bounding box (${Math.round(boxW)}×${Math.round(boxH)}pt).`,
    );
  }

  // Check if copy still overflows even at minimum safe scale
  const finalWrap = wrapTextIntoLines({
    text: newContent,
    maxWidthPt: boxW,
    fontFamily: baseFontFamily,
    fontSizePt: appliedSize,
    fontWeight: baseFontWeight,
    fontStyle: baseFontStyle,
    letterSpacing: baseLetterSpacing,
  });
  const requiredHeightPt =
    finalWrap.lines.length * appliedSize * baseLineHeight;
  const overflowDetected = !fitted || requiredHeightPt > boxH * 1.18;

  // Check neighbor collision if text requires expansion or sits tight against neighbors
  const neighbors = page.elements.filter(
    (other) =>
      other.id !== element.id &&
      other.visible &&
      other.type !== "background" &&
      other.type !== "group" &&
      !other.editMetadata?.isModifiedByUser,
  );
  const candidateBox = {
    x: element.x,
    y: element.y,
    width: Math.max(element.width, finalWrap.maxLineWidthPt),
    height: Math.max(element.height, requiredHeightPt),
  };
  const collidingNeighbor = neighbors.find((n) =>
    boxesOverlapPt(candidateBox, n, 2),
  );
  const neighborOverlapRisk = Boolean(collidingNeighbor);

  if (overflowDetected) {
    warnings.push(
      `Revised text exceeds original bounding box height/width (${Math.round(requiredHeightPt)}pt needed vs ${Math.round(boxH)}pt available); manual layout review flagged.`,
    );
  }
  if (neighborOverlapRisk && collidingNeighbor) {
    warnings.push(
      `Expanded bounds approach neighboring element "${collidingNeighbor.name}". Constrained inside original box to prevent overlap.`,
    );
  }

  const requiresManualIntervention =
    overflowDetected ||
    Boolean(element.isOverlayOnScanned) ||
    neighborOverlapRisk;

  let preservationStatus: PreservationStatus = "exact";
  if (requiresManualIntervention) {
    preservationStatus = "manual_required";
  } else if (fontAvail.requiresSubstitutionFlag) {
    preservationStatus = "font_substituted";
  } else if (appliedSize < baseFontSizePt || finalWrap.lines.length > 1) {
    preservationStatus = "wrapped_fitted";
  }

  const updatedElement: EditableTextElement = {
    ...element,
    content: newContent,
    fontFamily: baseFontFamily,
    fontSizePt: appliedSize,
    fontWeight: baseFontWeight,
    fontStyle: baseFontStyle,
    textColor: preserveOriginalStyle ? snapshot.textColor : element.textColor,
    alignment: preserveOriginalStyle ? snapshot.alignment : element.alignment,
    lineHeight: baseLineHeight,
    letterSpacing: baseLetterSpacing,
    fontSubstitutionFlag: fontAvail.requiresSubstitutionFlag,
    fontSubstitutionReason: fontAvail.substitutionNotice ?? undefined,
    originalStyleSnapshot: snapshot,
    editMetadata: {
      ...element.editMetadata,
      isModifiedByAi: modifiedByAi || element.editMetadata?.isModifiedByAi,
      isModifiedByUser: !modifiedByAi || element.editMetadata?.isModifiedByUser,
      linkedInstructionId:
        linkedInstructionId ?? element.editMetadata?.linkedInstructionId,
      preservationStatus,
      formattingChanges,
      manualNote: warnings[0],
    },
  };

  return {
    updatedElement,
    preservationStatus,
    fontSizeAdjusted: appliedSize < baseFontSizePt,
    originalFontSizePt: baseFontSizePt,
    appliedFontSizePt: appliedSize,
    overflowDetected,
    neighborOverlapRisk,
    requiresManualIntervention,
    formattingChanges,
    warnings,
  };
}

/**
 * Inspects an editable document and returns all design-preservation diagnostics
 * (font substitutions, scanned overlay patches, bounding box overflows).
 */
export function inspectDocumentPreservation(doc: EditableArtworkDocument): {
  exactCount: number;
  wrappedFittedCount: number;
  fontSubstitutedCount: number;
  manualRequiredCount: number;
  diagnostics: Array<{
    pageNumber: number;
    elementId: string;
    elementName: string;
    status: PreservationStatus;
    detail: string;
  }>;
} {
  let exactCount = 0;
  let wrappedFittedCount = 0;
  let fontSubstitutedCount = 0;
  let manualRequiredCount = 0;
  const diagnostics: Array<{
    pageNumber: number;
    elementId: string;
    elementName: string;
    status: PreservationStatus;
    detail: string;
  }> = [];

  for (const page of doc.pages) {
    for (const el of page.elements) {
      if (el.type === "text") {
        const avail = resolveFontAvailability(el.fontFamily, doc.brandFonts);
        const status: PreservationStatus = el.editMetadata?.preservationStatus ??
          (el.isOverlayOnScanned
            ? "manual_required"
            : avail.requiresSubstitutionFlag
              ? "font_substituted"
              : "exact");

        if (status === "exact") exactCount++;
        else if (status === "wrapped_fitted") wrappedFittedCount++;
        else if (status === "font_substituted") fontSubstitutedCount++;
        else manualRequiredCount++;

        if (status !== "exact") {
          diagnostics.push({
            pageNumber: page.pageNumber,
            elementId: el.id,
            elementName: el.name,
            status,
            detail:
              el.editMetadata?.manualNote ||
              el.fontSubstitutionReason ||
              (el.editMetadata?.formattingChanges ?? []).join(" ") ||
              "Typography adjusted to preserve original bounding box.",
          });
        }
      } else if (
        el.type === "imported_pdf" &&
        el.requiresManualIntervention
      ) {
        manualRequiredCount++;
        diagnostics.push({
          pageNumber: page.pageNumber,
          elementId: el.id,
          elementName: el.name,
          status: "manual_required",
          detail: el.preserveNote,
        });
      }
    }
  }

  return {
    exactCount,
    wrappedFittedCount,
    fontSubstitutedCount,
    manualRequiredCount,
    diagnostics,
  };
}
