import { z } from "zod";
import {
  ArtworkElementForImpactSchema,
  ParsedSpecificationSummarySchema,
} from "@/lib/change-impact-schemas";
import { CLARIFICATION_CATEGORIES } from "@/lib/clarifications-types";

export const ClarificationCategorySchema = z.enum(CLARIFICATION_CATEGORIES);

export const GeminiClarificationQuestionSchema = z.object({
  id: z.string().min(1),
  category: ClarificationCategorySchema,
  question_title: z.string().min(1),
  question_text: z.string().min(1),
  why_required: z.string().min(1),
  supporting_instruction: z.string(),
  related_element_id: z.string().nullable(),
  related_element_name: z.string().nullable(),
  related_finding_ids: z.array(z.string()),
  related_conflict_ids: z.array(z.string()),
  related_missing_info_ids: z.array(z.string()),
  depends_on_question_ids: z
    .array(z.string())
    .describe(
      "IDs of prerequisite questions in this same array that must be answered before this question can be finalized (e.g., serving size before nutrition values).",
    ),
  current_known_value: z.string().nullable(),
  suggested_answer: z
    .string()
    .nullable()
    .describe(
      "ONLY populate when directly supported by evidence in the email, specification, or artwork; otherwise null. NEVER invent nutrition numbers, barcodes, or unapproved claims.",
    ),
  suggested_answer_options: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  evidence_source: z.string().min(1),
  is_critical: z.boolean(),
});

export const GeminiGenerateClarificationsResponseSchema = z.object({
  auto_resolved_notes: z
    .array(z.string())
    .describe(
      "Short factual notes listing items that did NOT need a question because the uploaded email, artwork, or specification already answered them.",
    ),
  questions: z.array(GeminiClarificationQuestionSchema),
});

export type GeminiGenerateClarificationsResponse = z.infer<
  typeof GeminiGenerateClarificationsResponseSchema
>;

export const FindingForClarificationSchema = z.object({
  id: z.string().min(1),
  element_id: z.string().nullable(),
  element_name: z.string(),
  artwork_panel: z.string(),
  current_value: z.string(),
  requested_value: z.string(),
  updated_value: z.string(),
  change_type: z.enum(["direct", "implied", "review_required"]),
  dependency_category: z.string(),
  email_quote: z.string(),
  spec_reference: z.string(),
  ai_reasoning: z.string(),
  confidence: z.number(),
  requires_human_verification: z.boolean(),
  human_decision: z.string(),
});

export const ConflictForClarificationSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  description: z.string(),
  email_says: z.string(),
  artwork_says: z.string(),
  specification_says: z.string(),
  severity: z.enum(["high", "medium", "low"]),
  clarification_question: z.string(),
  related_finding_ids: z.array(z.string()),
  human_status: z.string(),
});

export const MissingInfoForClarificationSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  question: z.string(),
  why_needed: z.string(),
  affected_area: z.string(),
  related_request_id: z.string().nullable(),
  related_finding_ids: z.array(z.string()),
  human_status: z.string(),
});

export const GenerateClarificationsRequestSchema = z.object({
  projectId: z.string().min(1),
  productName: z.string().optional(),
  sku: z.string().optional(),
  targetMarket: z.string().optional(),
  changeRequestText: z.string().min(1),
  artworkElements: z.array(ArtworkElementForImpactSchema),
  specification: ParsedSpecificationSummarySchema,
  findings: z.array(FindingForClarificationSchema),
  conflicts: z.array(ConflictForClarificationSchema),
  missingInfo: z.array(MissingInfoForClarificationSchema),
});

export const ValidateClarificationAnswerRequestSchema = z.object({
  projectId: z.string().min(1),
  question: z.object({
    id: z.string().min(1),
    category: ClarificationCategorySchema,
    question_title: z.string(),
    question_text: z.string(),
    related_element_id: z.string().nullable(),
    related_element_name: z.string().nullable(),
    related_finding_ids: z.array(z.string()),
    current_known_value: z.string().nullable(),
    supporting_instruction: z.string(),
  }),
  submittedAnswer: z.string(),
  answerUnavailable: z.boolean(),
  testMode: z.boolean().optional(),
  changeRequestText: z.string().min(1),
  specification: ParsedSpecificationSummarySchema,
  confirmedOtherAnswers: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      answer: z.string(),
    }),
  ),
  relatedFindings: z.array(FindingForClarificationSchema),
});

export const GeminiAnswerValidationResponseSchema = z.object({
  is_consistent: z.boolean(),
  recommended_status: z.enum(["answered", "needs_review"]),
  spec_comparison: z.string(),
  request_comparison: z.string(),
  contradictions: z.array(z.string()),
  regulatory_flags: z.array(z.string()),
  summary: z.string().min(1),
  suggested_finding_updates: z.array(
    z.object({
      finding_id: z.string(),
      proposed_value: z.string(),
      reasoning: z.string(),
    }),
  ),
});

export type GeminiAnswerValidationResponse = z.infer<
  typeof GeminiAnswerValidationResponseSchema
>;
