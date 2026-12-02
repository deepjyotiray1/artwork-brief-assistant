import { z } from "zod";

// ============================================================================
// Shared Primitives
// ============================================================================

export const PipelineStepIdSchema = z.enum([
  "extract-artwork",
  "extract-changes",
  "analyze",
  "finalize",
]);

export const SupportedImageMimeTypeSchema = z.enum([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export const BoundingBoxSchema = z.object({
  x: z.number().min(0).max(1).describe("Normalized left coordinate (0-1)"),
  y: z.number().min(0).max(1).describe("Normalized top coordinate (0-1)"),
  width: z.number().min(0).max(1).describe("Normalized width (0-1)"),
  height: z.number().min(0).max(1).describe("Normalized height (0-1)"),
});

// ============================================================================
// Core Domain Schemas
// ============================================================================

/**
 * Step 1 element extracted from the packaging artwork image.
 */
export const ArtworkElementSchema = z.object({
  id: z.string().min(1).describe("Stable element ID, e.g. EL-001"),
  label: z.string().min(1).describe("Element label, e.g. 'Net weight', 'Brand logo'"),
  text: z.string().describe("Verbatim visible text, or empty/visual note if non-text"),
  region: z
    .string()
    .min(1)
    .describe("Panel and location, e.g. 'front panel top-left', 'back panel nutrition table'"),
  bbox: BoundingBoxSchema.optional().describe("Optional normalized bounding box (0-1)"),
  confidence: z.number().min(0).max(1).describe("Extraction confidence score (0-1)"),
});

/**
 * Step 2 explicit change request extracted from the product team email.
 */
export const RequestedChangeActionSchema = z.enum([
  "replace",
  "remove",
  "leave_blank",
  "add",
]);

export const RequestedChangeSchema = z.object({
  id: z.string().min(1).describe("Stable requested change ID, e.g. CHG-001"),
  description: z.string().min(1).describe("Concise description of the requested change"),
  element_hint: z.string().describe("Hint identifying the target artwork element or region"),
  old_value: z.string().nullable().describe("Current value referenced in email, or null"),
  new_value: z.string().nullable().describe("Requested new value, or null if removing/blanking"),
  action: RequestedChangeActionSchema,
  email_quote: z.string().describe("Verbatim supporting quote from the product team email"),
});

/**
 * Step 3 analyzed change row mapped to an artwork element (or implied/user-answered).
 */
export const AnalyzedChangeSourceSchema = z.enum([
  "email",
  "implied",
  "user_answer",
]);

export const AnalyzedChangeStatusSchema = z.enum([
  "pending",
  "accepted",
  "edited",
  "rejected",
]);

export const AnalyzedChangeSchema = z.object({
  id: z.string().min(1).describe("Stable analyzed change ID, e.g. ACH-001"),
  element_id: z.string().describe("Matched ArtworkElement ID (or 'NEW' for additions)"),
  current_value: z.string().describe("Current value on the packaging artwork"),
  new_value: z.string().describe("Proposed new value or instruction"),
  location: z.string().describe("Artwork panel/region where the change applies"),
  reason: z.string().describe("Why this change is required"),
  source: AnalyzedChangeSourceSchema,
  source_ref: z.string().describe("Reference ID (e.g. CHG-001, IMP-001, or user answer ID)"),
  confidence: z.number().min(0).max(1).describe("Mapping/analysis confidence score (0-1)"),
  status: AnalyzedChangeStatusSchema,
});

/**
 * Step 3 conflict detected between the email and the artwork (or across requests).
 */
export const ConflictSchema = z.object({
  id: z.string().min(1).describe("Stable conflict ID, e.g. CON-001"),
  description: z.string().min(1).describe("Summary of the contradiction or discrepancy"),
  email_says: z.string().describe("What the product team email states"),
  artwork_says: z.string().describe("What the current packaging artwork shows"),
  question: z.string().describe("Clarifying question for the brand manager"),
  options: z.array(z.string()).describe("Candidate resolution options"),
});

/**
 * Step 3 missing information needed before the agency can finalize artwork.
 */
export const MissingInfoSchema = z.object({
  id: z.string().min(1).describe("Stable missing-info ID, e.g. MIS-001"),
  question: z.string().min(1).describe("Question that needs an answer"),
  why_needed: z.string().describe("Impact if left unanswered"),
  related_change_id: z.string().describe("Related RequestedChange ID"),
});

/**
 * Step 4 protected artwork element that must remain untouched.
 */
export const DoNotChangeSchema = z.object({
  element: z.string().min(1).describe("Element label or ID that must not be modified"),
  reason: z.string().min(1).describe("Why this element is locked / unchanged"),
});

/**
 * Step 4 final design-agency revision brief.
 */
export const BriefSchema = z.object({
  rows: z.array(AnalyzedChangeSchema),
  do_not_change: z.array(DoNotChangeSchema),
});

// ============================================================================
// Pipeline API Request & Response Schemas
// ============================================================================

export const ExtractArtworkRequestSchema = z.object({
  imageBase64: z.string().min(1, "imageBase64 is required"),
  mimeType: SupportedImageMimeTypeSchema,
  packContext: z.string().optional(),
});

export const ExtractArtworkResponseSchema = z.object({
  elements: z.array(ArtworkElementSchema),
});

export const ArtworkElementListSchema = z.array(ArtworkElementSchema);

export const ExtractChangesRequestSchema = z
  .object({
    emailText: z.string().min(1).optional(),
    email: z.string().min(1).optional(),
    emailSubject: z.string().optional(),
    sender: z.string().optional(),
  })
  .refine((v) => Boolean((v.emailText ?? v.email)?.trim()), {
    message: "emailText (or email) is required and must be non-empty",
  })
  .transform((v) => ({
    emailText: (v.emailText ?? v.email)!.trim(),
    emailSubject: v.emailSubject,
    sender: v.sender,
  }));

export const RequestedChangeListSchema = z.array(RequestedChangeSchema);

export const ExtractChangesResponseSchema = z.object({
  changes: RequestedChangeListSchema,
});

export const AnalyzeRequestSchema = z.object({
  elements: z.array(ArtworkElementSchema),
  changes: z.array(RequestedChangeSchema),
});

export const AnalyzeResponseSchema = z.object({
  changes: z.array(AnalyzedChangeSchema),
  conflicts: z.array(ConflictSchema),
  missing_info: z.array(MissingInfoSchema),
  do_not_change: z.array(DoNotChangeSchema),
});

export const FinalizeRequestSchema = z.object({
  elements: z.array(ArtworkElementSchema),
  changes: z.array(AnalyzedChangeSchema),
  conflicts: z.array(ConflictSchema),
  missing_info: z.array(MissingInfoSchema),
  do_not_change: z.array(DoNotChangeSchema),
  user_answers: z.record(z.string(), z.string()).optional(),
});

export const FinalizeResponseSchema = BriefSchema;
