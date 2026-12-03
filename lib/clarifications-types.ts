export const CLARIFICATION_CATEGORIES = [
  "Product Information",
  "Regulatory & Compliance",
  "Branding & Marketing",
  "Barcode & Production",
  "General Clarifications",
] as const;

export type ClarificationCategory = (typeof CLARIFICATION_CATEGORIES)[number];

export type ClarificationStatus =
  | "pending"
  | "answered"
  | "needs_review"
  | "blocked";

export type SuggestedAnswerStatus =
  | "none"
  | "pending"
  | "approved"
  | "rejected";

export interface PreviousClarificationAnswer {
  answer: string;
  status: ClarificationStatus;
  comment: string;
  timestamp: string;
  source: "manual" | "ai_suggestion" | "unavailable";
}

export interface AnswerValidationReport {
  validated_at: string;
  is_consistent: boolean;
  recommended_status: "answered" | "needs_review";
  spec_comparison: string;
  request_comparison: string;
  contradictions: string[];
  regulatory_flags: string[];
  format_checks: string[];
  summary: string;
}

export interface ClarificationQuestion {
  id: string;
  category: ClarificationCategory;
  question_title: string;
  question_text: string;
  why_required: string;
  supporting_instruction: string;
  related_element_id: string | null;
  related_element_name: string | null;
  related_finding_ids: string[];
  related_conflict_ids: string[];
  related_missing_info_ids: string[];
  depends_on_question_ids: string[];
  current_known_value: string | null;
  suggested_answer: string | null;
  suggested_answer_options: string[];
  suggested_answer_status: SuggestedAnswerStatus;
  confidence: number;
  evidence_source: string;
  is_critical: boolean;
  status: ClarificationStatus;
  answer_text: string;
  answer_unavailable: boolean;
  reviewer_comment: string;
  validation_result: AnswerValidationReport | null;
  previous_answers: PreviousClarificationAnswer[];
  resolved_at: string | null;
  updated_at: string;
}

export interface ClarificationsSummary {
  total_questions: number;
  answered_questions: number;
  pending_questions: number;
  needs_review_questions: number;
  blocked_questions: number;
  blocked_artwork_changes_count: number;
  critical_unresolved_count: number;
  ready_for_next_stage: boolean;
}

export interface StoredClarificationsState {
  clarificationId: string;
  projectId: string;
  sourceImpactId: string;
  sourceImpactAnalyzedAt: string;
  generatedAt: string;
  status: "completed" | "outdated";
  questions: ClarificationQuestion[];
  autoResolvedNotes: string[];
  summary: ClarificationsSummary;
  modelUsed: string;
}
