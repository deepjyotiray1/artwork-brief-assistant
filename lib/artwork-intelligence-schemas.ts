import { z } from "zod";
import { ARTWORK_CATEGORIES } from "@/lib/artwork-intelligence-types";

export const ArtworkCategorySchema = z.enum(ARTWORK_CATEGORIES);

export const NormalizedBoxSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});

export const ExtractedTextBlockSchema = z.object({
  id: z.string().min(1),
  pageNumber: z.number().int().min(1),
  text: z.string(),
  normalizedText: z.string(),
  bbox: NormalizedBoxSchema,
  method: z.enum(["PDF_TEXT", "OCR"]),
  confidence: z.number().min(0).max(1),
  fontFamily: z.string().optional(),
  fontSizePt: z.number().optional(),
  orientation: z
    .enum(["horizontal", "vertical-up", "vertical-down", "angled"])
    .optional(),
});

export const AnalyzedPageMetadataSchema = z.object({
  pageNumber: z.number().int().min(1),
  widthPt: z.number().positive(),
  heightPt: z.number().positive(),
  imageWidthPx: z.number().int().positive(),
  imageHeightPx: z.number().int().positive(),
  nativeTextCount: z.number().int().min(0),
  ocrTextCount: z.number().int().min(0),
  imageObjectCount: z.number().int().min(0),
  vectorOpCount: z.number().int().min(0),
  ocrUsed: z.boolean(),
  ocrWarning: z.string().optional(),
});

export const ArtworkIntelligenceClientPayloadSchema = z.object({
  projectId: z.string().min(1),
  productName: z.string().optional(),
  sku: z.string().optional(),
  targetMarket: z.string().optional(),
  pages: z.array(AnalyzedPageMetadataSchema).min(1),
  nativeTextBlocks: z.array(ExtractedTextBlockSchema),
  ocrBlocks: z.array(ExtractedTextBlockSchema),
});

/**
 * Schema requested directly from Gemini during multimodal artwork inspection.
 * Coordinates are validated and deterministically anchored afterward.
 */
export const GeminiArtworkElementSchema = z.object({
  id: z.string().min(1),
  element_name: z.string().min(1),
  category: ArtworkCategorySchema,
  element_kind: z.enum(["text", "visual", "panel"]),
  extracted_text: z.string(),
  page_number: z.number().int().min(1),
  matched_source_ids: z
    .array(z.string())
    .describe(
      "Exact IDs from nativeTextBlocks or ocrBlocks that represent this element (empty array for purely visual elements).",
    ),
  visual_bbox: NormalizedBoxSchema.nullable().describe(
    "Normalized bounding box [0..1] relative to the page image (x, y, width, height) when visual/panel or when no source IDs match; null if location is uncertain.",
  ),
  confidence: z.number().min(0).max(1),
  panel_name: z.string().min(1),
  visual_description: z.string(),
  evidence: z.string(),
  location_uncertain: z.boolean(),
  has_conflict: z.boolean(),
});

export const GeminiDetectedPanelSchema = z.object({
  name: z.string().min(1),
  page_number: z.number().int().min(1),
  visual_bbox: NormalizedBoxSchema.nullable(),
  confidence: z.number().min(0).max(1),
  description: z.string(),
});

export const GeminiArtworkIntelligenceResponseSchema = z.object({
  overview: z.string().min(1),
  panels: z.array(GeminiDetectedPanelSchema),
  elements: z.array(GeminiArtworkElementSchema),
});

export type GeminiArtworkIntelligenceResponse = z.infer<
  typeof GeminiArtworkIntelligenceResponseSchema
>;
