import { z } from "zod";
import { NormalizedBoxSchema } from "@/lib/artwork-intelligence-schemas";

export const ParsedChangeRequestItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  action: z.enum([
    "replace",
    "remove",
    "leave_blank",
    "add",
    "update",
    "clarify",
  ]),
  requested_from: z.string().nullable(),
  requested_to: z.string().nullable(),
  email_quote: z.string(),
  target_hint: z.string(),
});

export const ParsedChangeRequestListSchema = z.object({
  requests: z.array(ParsedChangeRequestItemSchema),
});

export const GeminiImpactFindingSchema = z.object({
  id: z.string().min(1),
  element_id: z
    .string()
    .nullable()
    .describe(
      "Exact ID from artworkElements (e.g. DET-001 or ELM-P1-001) when matched in artwork; null if element is missing from artwork or brand new.",
    ),
  element_name: z.string().min(1),
  artwork_panel: z.string().min(1),
  current_value: z.string(),
  requested_value: z.string(),
  change_type: z.enum(["direct", "implied", "review_required"]),
  dependency_category: z.string().min(1),
  parent_request_id: z.string().nullable(),
  parent_finding_id: z.string().nullable(),
  email_quote: z.string(),
  spec_reference: z.string(),
  ai_reasoning: z.string().min(1),
  evidence: z.string(),
  confidence: z.number().min(0).max(1),
  requires_human_verification: z.boolean(),
});

export const GeminiImpactConflictSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  email_says: z.string(),
  artwork_says: z.string(),
  specification_says: z.string(),
  severity: z.enum(["high", "medium", "low"]),
  clarification_question: z.string().min(1),
  related_finding_ids: z.array(z.string()),
});

export const GeminiImpactMissingInfoSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  question: z.string().min(1),
  why_needed: z.string().min(1),
  affected_area: z.string().min(1),
  related_request_id: z.string().nullable(),
  related_finding_ids: z.array(z.string()),
});

export const GeminiChangeImpactResponseSchema = z.object({
  overview: z.string().min(1),
  findings: z.array(GeminiImpactFindingSchema),
  conflicts: z.array(GeminiImpactConflictSchema),
  missing_info: z.array(GeminiImpactMissingInfoSchema),
});

export type GeminiChangeImpactResponse = z.infer<
  typeof GeminiChangeImpactResponseSchema
>;

export const ArtworkElementForImpactSchema = z.object({
  id: z.string().min(1),
  element_name: z.string().min(1),
  category: z.string().min(1),
  element_kind: z.enum(["text", "visual", "panel"]),
  extracted_text: z.string(),
  normalized_text: z.string(),
  page_number: z.number().int().min(1),
  bounding_box: NormalizedBoxSchema.nullable(),
  coordinate_source: z.enum(["PDF_TEXT", "OCR", "AI_INFERRED", "UNCERTAIN"]),
  confidence: z.number().min(0).max(1),
  extraction_method: z.enum(["PDF_TEXT", "OCR", "AI_INFERRED"]),
  panel_name: z.string(),
  visual_description: z.string(),
});

export const ParsedSpecificationSummarySchema = z.object({
  fileName: z.string().min(1),
  extension: z.string().min(1),
  sheetOrPageCount: z.number().int().min(0),
  extractedLineCount: z.number().int().min(0),
  sections: z.array(
    z.object({
      label: z.string().min(1),
      lines: z.array(z.string()),
    }),
  ),
  truncated: z.boolean(),
});

export const ChangeImpactRequestSchema = z.object({
  projectId: z.string().min(1),
  productName: z.string().optional(),
  sku: z.string().optional(),
  targetMarket: z.string().optional(),
  changeRequestText: z.string().min(1, "Change request text is required."),
  artworkElements: z.array(ArtworkElementForImpactSchema).min(1),
  specification: ParsedSpecificationSummarySchema,
});
