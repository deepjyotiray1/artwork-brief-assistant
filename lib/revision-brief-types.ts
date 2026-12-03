import type { NormalizedBoundingBox } from "@/lib/artwork-intelligence-types";

export type BriefChangeCategory =
  | "Text"
  | "Visual"
  | "Nutrition"
  | "Ingredients"
  | "Branding"
  | "Barcode"
  | "Regulatory"
  | "Layout"
  | "Other";

export type RevisionItemStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "modification_requested"
  | "not_applicable";

export type BriefOverallStatus =
  | "Draft"
  | "Under Review"
  | "Changes Requested"
  | "Partially Approved"
  | "Approved"
  | "Rejected";

export interface BriefItemChangeHistoryEntry {
  previous_value: string;
  new_value: string;
  status: RevisionItemStatus;
  comment: string;
  reviewer: string;
  timestamp: string;
}

export interface RevisionChangeInstruction {
  id: string;
  element_id: string | null;
  element_name: string;
  artwork_panel: string;
  page_number: number | null;
  bounding_box: NormalizedBoundingBox | null;
  current_content: string;
  proposed_content: string;
  /** Immutable original AI-generated proposal */
  original_ai_proposed_content: string;
  exact_action: string;
  change_category: BriefChangeCategory;
  instruction_source: string;
  supporting_evidence: string;
  related_finding_id: string | null;
  related_clarification_ids: string[];
  confidence: number;
  human_verification_status: string;
  is_blocked_or_unresolved: boolean;
  item_status: RevisionItemStatus;
  reviewer_comment: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  change_history: BriefItemChangeHistoryEntry[];
}

export interface PanelRevisionGroup {
  panel_name: string;
  instruction_ids: string[];
  summary: string;
}

export interface BriefDownstreamDependency {
  id: string;
  area: string;
  description: string;
  related_instruction_ids: string[];
  status: "resolved" | "needs_verification" | "blocked";
  notes: string;
}

export interface BriefUnresolvedItem {
  id: string;
  kind:
    | "clarification"
    | "conflict"
    | "pending_approval"
    | "missing_spec"
    | "regulatory_verification";
  title: string;
  description: string;
  blocking_instruction_ids: string[];
  severity: "critical" | "warning";
  source_ref: string;
}

export interface BriefChecklistItem {
  id: string;
  label: string;
  role: "Designer" | "Product Manager" | "Regulatory" | "Production";
  completed: boolean;
}

export interface RevisionBriefOverview {
  project_name: string;
  product_name: string;
  sku: string;
  target_market: string;
  current_version: string;
  proposed_version: string;
  revision_date: string;
  revision_summary: string;
  reason_for_revision: string;
  executive_summary: string;
}

export interface RevisionBriefSourceFingerprint {
  artworkAnalysisId: string;
  changeImpactId: string;
  changeImpactAnalyzedAt: string;
  clarificationsId: string | null;
  clarificationAnsweredCount: number;
  clarificationUnresolvedCount: number;
}

export interface BriefApprovalDecisionEntry {
  status: BriefOverallStatus;
  actor: string;
  note: string;
  timestamp: string;
}

export interface BriefApprovalRecord {
  reviewer_name: string;
  approved_by: string | null;
  approved_at: string | null;
  approval_note: string;
  decision_history: BriefApprovalDecisionEntry[];
}

export interface StoredRevisionBrief {
  revisionId: string;
  versionNumber: number;
  versionLabel: string;
  projectId: string;
  previousRevisionId: string | null;
  sourceFingerprint: RevisionBriefSourceFingerprint;
  createdAt: string;
  updatedAt: string;
  modelUsed: string;
  isOutdated: boolean;
  overallStatus: BriefOverallStatus;
  overview: RevisionBriefOverview;
  instructions: RevisionChangeInstruction[];
  panel_groups: PanelRevisionGroup[];
  downstream_dependencies: BriefDownstreamDependency[];
  unresolved_items: BriefUnresolvedItem[];
  checklist: BriefChecklistItem[];
  approvalRecord: BriefApprovalRecord;
}
