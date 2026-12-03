import type {
  CoordinateSource,
  NormalizedBoundingBox,
} from "@/lib/artwork-intelligence-types";

export type ChangeRequestAction =
  | "replace"
  | "remove"
  | "leave_blank"
  | "add"
  | "update"
  | "clarify";

export type ImpactChangeType = "direct" | "implied" | "review_required";

export type FindingHumanDecision =
  | "pending"
  | "confirmed"
  | "needs_clarification"
  | "rejected"
  | "edited";

export type ConflictSeverity = "high" | "medium" | "low";

export interface ParsedChangeRequestItem {
  id: string;
  title: string;
  action: ChangeRequestAction;
  requested_from: string | null;
  requested_to: string | null;
  email_quote: string;
  target_hint: string;
}

export interface ChangeImpactFinding {
  id: string;
  element_id: string | null;
  element_name: string;
  artwork_panel: string;
  page_number: number | null;
  bounding_box: NormalizedBoundingBox | null;
  detection_source: CoordinateSource | "NOT_FOUND";
  current_value: string;
  requested_value: string;
  change_type: ImpactChangeType;
  dependency_category: string;
  parent_request_id: string | null;
  parent_finding_id: string | null;
  email_quote: string;
  spec_reference: string;
  ai_reasoning: string;
  evidence: string;
  confidence: number;
  requires_human_verification: boolean;
  /** Human-in-the-loop tracking */
  human_decision: FindingHumanDecision;
  previous_ai_suggestion: string;
  updated_value: string;
  reviewer_note: string;
  reviewed_at: string | null;
}

export interface ImpactConflict {
  id: string;
  title: string;
  description: string;
  email_says: string;
  artwork_says: string;
  specification_says: string;
  severity: ConflictSeverity;
  clarification_question: string;
  related_finding_ids: string[];
  human_status: "unresolved" | "resolved" | "needs_clarification";
  resolution_note: string;
  resolved_at: string | null;
}

export interface ImpactMissingInfo {
  id: string;
  title: string;
  question: string;
  why_needed: string;
  affected_area: string;
  related_request_id: string | null;
  related_finding_ids: string[];
  human_status: "open" | "answered" | "deferred";
  user_answer: string;
  answered_at: string | null;
}

export interface ParsedSpecificationSummary {
  fileName: string;
  extension: string;
  sheetOrPageCount: number;
  extractedLineCount: number;
  sections: {
    label: string;
    lines: string[];
  }[];
  truncated: boolean;
}

export interface ChangeImpactSummary {
  overview: string;
  direct_changes_count: number;
  implied_changes_count: number;
  conflicts_count: number;
  missing_info_count: number;
  human_review_required_count: number;
}

export interface ChangeImpactSourceFingerprint {
  artworkAnalysisId: string;
  artworkUploadedAt: string;
  specificationFileName: string;
  specificationUploadedAt: string;
  changeRequestUpdatedAt: string | null;
  changeRequestPrimarySource: "text" | "file";
  changeRequestTextHash: string;
}

export interface StoredChangeImpactAnalysis {
  impactId: string;
  projectId: string;
  fingerprint: ChangeImpactSourceFingerprint;
  analyzedAt: string;
  status: "completed" | "outdated";
  parsedRequests: ParsedChangeRequestItem[];
  findings: ChangeImpactFinding[];
  conflicts: ImpactConflict[];
  missingInfo: ImpactMissingInfo[];
  specificationSummary: ParsedSpecificationSummary;
  changeRequestTextUsed: string;
  summary: ChangeImpactSummary;
  modelUsed: string;
}
