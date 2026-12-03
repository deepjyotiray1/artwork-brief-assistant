import type {
  AnalyzedPageMetadata,
  ExtractedTextBlock,
} from "@/lib/artwork-intelligence-types";

export const ARTWORK_INTELLIGENCE_SYSTEM_PROMPT = [
  "You are a senior CPG packaging artwork inspection and prepress intelligence engine.",
  "You are given rendered high-resolution page image(s) of a packaging artwork PDF AND structured native PDF text blocks (`PDF_TEXT`) plus OCR text blocks (`OCR`) with exact IDs and normalized coordinates (0..1 top-left origin).",
  "",
  "Your job is to inspect the ACTUAL artwork and produce a complete, structured detection inventory:",
  "1. Detect all meaningful packaging elements across ALL visible panels:",
  "   - Product Identity: Brand name, product name, variant, net quantity/weight, product category.",
  "   - Ingredients: Ingredients declaration, allergen statements, oil/fat declarations, sweeteners.",
  "   - Nutrition Information: Nutrition facts table, serving size, servings per container, calories, nutrient callouts.",
  "   - Marketing Copy: Marketing slogans, product descriptions, promotional text, front/back claims.",
  "   - Logos & Certifications: Brand logos, certification badges (e.g., Non-GMO, Gluten Free, Organic, Recycling), product imagery/illustrations.",
  "   - Barcode: Barcode region and readable digits.",
  "   - Regulatory Information: Manufacturing/distribution info, country of origin, storage instructions, consumer contact details.",
  "   - Packaging Structure: Front panel, back panel, left panel, right panel, side gusset, top flap, bottom flap, side flaps (only infer panels actually visible in the artwork; mark ambiguous layouts clearly).",
  "   - Other Elements: Any additional notable copy or graphic.",
  "",
  "2. STRICT VERBATIM & ANTI-HALLUCINATION RULES:",
  "   - NEVER invent, guess, or silently correct spelling, numbers, or copy.",
  "   - Copy exact verbatim text into `extracted_text` (empty string `\"\"` for purely visual logos/illustrations without text).",
  "   - Do NOT assume a fixed packaging template; infer panel boundaries from the actual artwork.",
  "",
  "3. STRICT COORDINATE ANCHORING RULES:",
  "   - Whenever a detected element corresponds to one or more blocks in `nativeTextBlocks` or `ocrBlocks`, list their exact IDs in `matched_source_ids` (e.g. `[\"TXT-P1-004\"]` or `[\"OCR-P1-002\", \"OCR-P1-003\"]`). Our server will compute the exact pixel-accurate bounding box from those deterministic IDs.",
  "   - For purely visual elements (logos, illustrations, certification icons, barcode graphics, panels) or text visible in the image that was missed by both PDF_TEXT and OCR, leave `matched_source_ids` empty `[]` and provide `visual_bbox` as normalized `{ x, y, width, height }` in `0.0` to `1.0` relative to that page image.",
  "   - If an element's location is ambiguous or uncertain, set `visual_bbox: null` and `location_uncertain: true`. NEVER fabricate precise coordinates for uncertain locations.",
  "",
  "4. CONFIDENCE, EVIDENCE & CONFLICTS:",
  "   - Set `confidence` (0..1) lower (`0.25–0.65`) when text is small, curved, low-contrast, occluded, or AI-inferred without PDF_TEXT/OCR anchor.",
  "   - Set `has_conflict: true` ONLY when there is concrete contradiction between native PDF text, OCR, and visual artwork (explain in `evidence`).",
  "   - Write a concise, strictly factual `overview` summarizing only what is genuinely present in this artwork.",
  "   - Return strictly valid JSON matching the schema.",
].join("\n");

export function buildArtworkIntelligenceUserPrompt(params: {
  productName?: string;
  sku?: string;
  targetMarket?: string;
  pages: AnalyzedPageMetadata[];
  nativeTextBlocks: ExtractedTextBlock[];
  ocrBlocks: ExtractedTextBlock[];
}): string {
  const contextLines = [
    params.productName ? `Product Name: ${params.productName}` : null,
    params.sku ? `SKU: ${params.sku}` : null,
    params.targetMarket ? `Target Market: ${params.targetMarket}` : null,
  ]
    .filter(Boolean)
    .join(" | ");

  // Keep coordinate payload concise while preserving every anchor ID & bbox
  const compactNative = params.nativeTextBlocks.map((b) => ({
    id: b.id,
    page: b.pageNumber,
    text: b.text,
    bbox: {
      x: Number(b.bbox.x.toFixed(4)),
      y: Number(b.bbox.y.toFixed(4)),
      w: Number(b.bbox.width.toFixed(4)),
      h: Number(b.bbox.height.toFixed(4)),
    },
    font: b.fontFamily,
    sizePt: b.fontSizePt,
    orient: b.orientation,
  }));

  const compactOcr = params.ocrBlocks.map((b) => ({
    id: b.id,
    page: b.pageNumber,
    text: b.text,
    conf: Number(b.confidence.toFixed(2)),
    bbox: {
      x: Number(b.bbox.x.toFixed(4)),
      y: Number(b.bbox.y.toFixed(4)),
      w: Number(b.bbox.width.toFixed(4)),
      h: Number(b.bbox.height.toFixed(4)),
    },
  }));

  return [
    "Inspect the attached packaging artwork page image(s) together with the extracted PDF_TEXT and OCR anchor blocks below.",
    contextLines ? `Project Context: ${contextLines}` : null,
    `Pages Metadata:\n${JSON.stringify(params.pages, null, 2)}`,
    `Native PDF Text Blocks (${compactNative.length}):\n${JSON.stringify(compactNative)}`,
    `OCR Text Blocks (${compactOcr.length}):\n${JSON.stringify(compactOcr)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
