import { z } from "zod";
import {
  ArtworkElementForImpactSchema,
  ParsedSpecificationSummarySchema,
} from "@/lib/change-impact-schemas";
import {
  ConflictForClarificationSchema,
  FindingForClarificationSchema,
  MissingInfoForClarificationSchema,
} from "@/lib/clarifications-schemas";

export const BriefChangeCategorySchema = z.enum([
  "Text",
  "Visual",
  "Nutrition",
  "Ingredients",
  "Branding",
  "Barcode",
  "Regulatory",
  "Layout",
  "Other",
]);

export const GeminiBriefInstructionSchema = z.object({
  id: z.string().min(1),
  element_id: z.string().nullable(),
  element_name: z.string().min(1),
  artwork_panel: z.string().min(1),
  current_content: z.string(),
  proposed_content: z.string(),
  exact_action: z.string().min(1),
  change_category: BriefChangeCategorySchema,
  instruction_source: z.string().min(1),
  supporting_evidence: z.string(),
  related_finding_id: z.string().nullable(),
  related_clarification_ids: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  human_verification_status: z.string(),
  is_blocked_or_unresolved: z.boolean(),
});

export const GeminiBriefDownstreamDependencySchema = z.object({
  id: z.string().min(1),
  area: z.string().min(1),
  description: z.string().min(1),
  related_instruction_ids: z.array(z.string()),
  status: z.enum(["resolved", "needs_verification", "blocked"]),
  notes: z.string(),
});

export const GeminiBriefUnresolvedItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum([
    "clarification",
    "conflict",
    "pending_approval",
    "missing_spec",
    "regulatory_verification",
  ]),
  title: z.string().min(1),
  description: z.string().min(1),
  blocking_instruction_ids: z.array(z.string()),
  severity: z.enum(["critical", "warning"]),
  source_ref: z.string(),
});

export const GeminiBriefChecklistItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  role: z.enum(["Designer", "Product Manager", "Regulatory", "Production"]),
});

export const GeminiRevisionBriefResponseSchema = z.object({
  proposed_version: z.string().min(1),
  revision_summary: z.string().min(1),
  reason_for_revision: z.string().min(1),
  executive_summary: z.string().min(1),
  instructions: z.array(GeminiBriefInstructionSchema),
  downstream_dependencies: z.array(GeminiBriefDownstreamDependencySchema),
  unresolved_items: z.array(GeminiBriefUnresolvedItemSchema),
  checklist: z.array(GeminiBriefChecklistItemSchema),
});

export type GeminiRevisionBriefResponse = z.infer<
  typeof GeminiRevisionBriefResponseSchema
>;

export const ClarificationForBriefSchema = z.object({
  id: z.string().min(1),
  category: z.string(),
  question_title: z.string(),
  question_text: z.string(),
  status: z.enum(["pending", "answered", "needs_review", "blocked"]),
  is_critical: z.boolean(),
  answer_text: z.string(),
  answer_unavailable: z.boolean(),
  reviewer_comment: z.string(),
  related_element_id: z.string().nullable(),
  related_finding_ids: z.array(z.string()),
});

export const GenerateRevisionBriefRequestSchema = z.object({
  projectId: z.string().min(1),
  projectName: z.string().min(1),
  productName: z.string().min(1),
  sku: z.string().min(1),
  targetMarket: z.string().min(1),
  currentVersion: z.string().min(1),
  changeRequestText: z.string().min(1),
  artworkElements: z.array(ArtworkElementForImpactSchema),
  specification: ParsedSpecificationSummarySchema,
  findings: z.array(FindingForClarificationSchema),
  conflicts: z.array(ConflictForClarificationSchema),
  missingInfo: z.array(MissingInfoForClarificationSchema),
  clarifications: z.array(ClarificationForBriefSchema),
});
