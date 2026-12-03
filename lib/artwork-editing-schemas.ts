import { z } from "zod";

export const EditPlanInstructionInputSchema = z.object({
  instructionId: z.string().min(1),
  elementId: z.string().nullable(),
  elementName: z.string().min(1),
  artworkPanel: z.string().min(1),
  elementKind: z.enum(["text", "visual", "panel"]).nullable(),
  changeCategory: z.string().min(1),
  exactAction: z.string().min(1),
  currentContent: z.string(),
  proposedContent: z.string(),
  pageNumber: z.number().int().min(1).nullable(),
  hasBoundingBox: z.boolean(),
  extractionMethod: z.enum(["PDF_TEXT", "OCR", "AI_INFERRED"]).nullable(),
  isBlockedOrUnresolved: z.boolean(),
});

export const EditPlanPageMetaSchema = z.object({
  pageNumber: z.number().int().min(1),
  nativeTextCount: z.number().int().min(0),
  ocrTextCount: z.number().int().min(0),
  imageObjectCount: z.number().int().min(0),
  vectorOpCount: z.number().int().min(0),
});

export const GenerateEditPlanRequestSchema = z.object({
  projectId: z.string().min(1),
  sku: z.string().min(1),
  revisionVersionLabel: z.string().min(1),
  pages: z.array(EditPlanPageMetaSchema).min(1),
  approvedInstructions: z.array(EditPlanInstructionInputSchema).min(1),
});

export const GeminiPlannedInstructionSchema = z.object({
  instructionId: z.string().min(1),
  intent: z.enum([
    "text_replace",
    "text_clear",
    "visual_replace",
    "complex_manual",
  ]),
  preferred_alignment: z.enum(["left", "center", "right"]),
  multiline_wrap: z.boolean(),
  safety_notes: z.string(),
});

export const GeminiEditPlanResponseSchema = z.object({
  plans: z.array(GeminiPlannedInstructionSchema),
});

export type GeminiEditPlanResponse = z.infer<
  typeof GeminiEditPlanResponseSchema
>;
