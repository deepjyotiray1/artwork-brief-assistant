import type { GeminiArtworkIntelligenceResponse } from "@/lib/artwork-intelligence-schemas";
import type {
  ArtworkAnalysisSummary,
  DetectedArtworkElement,
  DetectedPanel,
  ExtractedTextBlock,
  NormalizedBoundingBox,
} from "@/lib/artwork-intelligence-types";

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.min(1, Math.max(0, val));
}

/**
 * Validates and normalizes an AI-supplied bounding box.
 * Handles accidental 0..1000 scaling if all coordinates clearly fall in that range,
 * and rejects degenerate or inverted boxes as null.
 */
export function normalizeVisualBox(
  box: NormalizedBoundingBox | null | undefined,
): NormalizedBoundingBox | null {
  if (!box) return null;
  let { x, y, width, height } = box;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  ) {
    return null;
  }

  // Handle models returning 0..1000 normalized integer coordinates
  const maxVal = Math.max(x, y, width, height);
  if (maxVal > 1.05 && maxVal <= 1000) {
    x /= 1000;
    y /= 1000;
    width /= 1000;
    height /= 1000;
  }

  if (width <= 0.001 || height <= 0.001) return null;
  if (x >= 1 || y >= 1 || x + width <= 0 || y + height <= 0) return null;

  const clampedX = clamp01(x);
  const clampedY = clamp01(y);
  const clampedW = clamp01(Math.min(width, 1 - clampedX));
  const clampedH = clamp01(Math.min(height, 1 - clampedY));
  if (clampedW <= 0.001 || clampedH <= 0.001) return null;

  return {
    x: clampedX,
    y: clampedY,
    width: clampedW,
    height: clampedH,
  };
}

function unionSourceBoxes(blocks: ExtractedTextBlock[]): NormalizedBoundingBox {
  if (blocks.length === 1) {
    return blocks[0].bbox;
  }
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const b of blocks) {
    minX = Math.min(minX, b.bbox.x);
    minY = Math.min(minY, b.bbox.y);
    maxX = Math.max(maxX, b.bbox.x + b.bbox.width);
    maxY = Math.max(maxY, b.bbox.y + b.bbox.height);
  }
  const x = clamp01(minX);
  const y = clamp01(minY);
  const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
  return {
    x: round6(x),
    y: round6(y),
    width: round6(clamp01(Math.max(0.002, maxX - x))),
    height: round6(clamp01(Math.max(0.002, maxY - y))),
  };
}

export function normalizeArtworkIntelligenceResult(params: {
  gemini: GeminiArtworkIntelligenceResponse;
  pageCount: number;
  nativeTextBlocks: ExtractedTextBlock[];
  ocrBlocks: ExtractedTextBlock[];
}): {
  elements: DetectedArtworkElement[];
  panels: DetectedPanel[];
  summary: ArtworkAnalysisSummary;
} {
  const { gemini, pageCount, nativeTextBlocks, ocrBlocks } = params;

  const sourceById = new Map<string, ExtractedTextBlock>();
  for (const b of nativeTextBlocks) sourceById.set(b.id, b);
  for (const b of ocrBlocks) sourceById.set(b.id, b);

  const elements: DetectedArtworkElement[] = gemini.elements.map(
    (raw, idx) => {
      const pageNum = Math.min(pageCount, Math.max(1, raw.page_number));
      const matchedBlocks = raw.matched_source_ids
        .map((id) => sourceById.get(id))
        .filter((b): b is ExtractedTextBlock => Boolean(b && b.pageNumber === pageNum));

      let boundingBox: NormalizedBoundingBox | null = null;
      let coordinateSource: DetectedArtworkElement["coordinate_source"] =
        "UNCERTAIN";
      let extractionMethod: DetectedArtworkElement["extraction_method"] =
        "AI_INFERRED";
      let fontInfo: DetectedArtworkElement["font_info"] | undefined;
      let extractedText = raw.extracted_text;

      if (matchedBlocks.length > 0) {
        boundingBox = unionSourceBoxes(matchedBlocks);
        const hasNative = matchedBlocks.some((b) => b.method === "PDF_TEXT");
        extractionMethod = hasNative ? "PDF_TEXT" : "OCR";
        coordinateSource = hasNative ? "PDF_TEXT" : "OCR";

        const firstNative = matchedBlocks.find((b) => b.method === "PDF_TEXT");
        if (firstNative) {
          fontInfo = {
            fontFamily: firstNative.fontFamily,
            fontSizePt: firstNative.fontSizePt,
            orientation: firstNative.orientation,
          };
        }

        if (!extractedText.trim()) {
          extractedText = matchedBlocks.map((b) => b.text).join(" ");
        }
      } else {
        const normalizedVisual = normalizeVisualBox(raw.visual_bbox);
        if (normalizedVisual && !raw.location_uncertain) {
          boundingBox = normalizedVisual;
          coordinateSource = "AI_INFERRED";
        } else {
          boundingBox = null;
          coordinateSource = "UNCERTAIN";
        }
        extractionMethod = "AI_INFERRED";
      }

      const confidence = clamp01(raw.confidence);
      const reviewRequired =
        raw.location_uncertain ||
        boundingBox === null ||
        confidence < 0.7 ||
        raw.has_conflict;

      return {
        id: raw.id || `DET-${String(idx + 1).padStart(3, "0")}`,
        element_name: raw.element_name,
        category: raw.category,
        element_kind: raw.element_kind,
        extracted_text: extractedText,
        normalized_text: extractedText.replace(/\s+/g, " ").trim(),
        page_number: pageNum,
        bounding_box: boundingBox,
        coordinate_source: coordinateSource,
        confidence,
        extraction_method: extractionMethod,
        panel_name: raw.panel_name,
        visual_description: raw.visual_description,
        evidence: raw.evidence,
        review_required: reviewRequired,
        has_conflict: raw.has_conflict,
        matched_source_ids: matchedBlocks.map((b) => b.id),
        ...(fontInfo ? { font_info: fontInfo } : {}),
        human_status: reviewRequired ? "needs_review" : "pending",
      };
    },
  );

  const panels: DetectedPanel[] = gemini.panels.map((p) => ({
    name: p.name,
    page_number: Math.min(pageCount, Math.max(1, p.page_number)),
    bounding_box: normalizeVisualBox(p.visual_bbox),
    confidence: clamp01(p.confidence),
    description: p.description,
  }));

  const uniquePanels = Array.from(
    new Set([
      ...panels.map((p) => p.name),
      ...elements
        .map((e) => e.panel_name)
        .filter((name) => name && !/ambiguous/i.test(name)),
    ]),
  );

  const summary: ArtworkAnalysisSummary = {
    overview: gemini.overview,
    total_elements: elements.length,
    text_elements: elements.filter((e) => e.element_kind === "text").length,
    visual_elements: elements.filter(
      (e) => e.element_kind === "visual" || e.element_kind === "panel",
    ).length,
    detected_panels: uniquePanels,
    ocr_elements: elements.filter((e) => e.extraction_method === "OCR").length,
    review_required_count: elements.filter((e) => e.review_required).length,
  };

  return { elements, panels, summary };
}
