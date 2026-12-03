import type { NormalizedBoundingBox } from "@/lib/artwork-intelligence-types";

export type QaFindingSeverity = "Critical" | "High" | "Medium" | "Low";

export type QaIssueReviewStatus =
  | "Verified"
  | "Needs Correction"
  | "Accepted with Documented Exception"
  | "Pending Manual Review";

export const PACKAGING_QUALITY_CHECK_CATEGORIES = [
  "Net quantity and weight declaration",
  "Ingredient declaration and text completeness",
  "Nutrition Facts table completeness and legibility",
  "Barcode presence, placement and readability",
  "Font consistency and text substitution",
  "Text overflow, clipping and overlapping elements",
  "Image/logo presence and visual integrity",
  "Alignment, spacing and positioning",
  "Page dimensions and PDF integrity",
  "Dieline and packaging panel preservation",
] as const;

export type QaCheckCategory = (typeof PACKAGING_QUALITY_CHECK_CATEGORIES)[number];

export interface QaInstructionVerificationResult {
  instructionId: string;
  elementId: string | null;
  elementName: string;
  artworkPanel: string;
  pageNumber: number | null;
  boundingBox: NormalizedBoundingBox | null;
  expectedApprovedContent: string;
  originalContent: string;
  observedRevisedText: string;
  wasApplied: boolean;
  matchesApprovedContent: boolean;
  placementAccurate: boolean;
  isReadable: boolean;
  surroundingArtworkIntact: boolean;
  requiresManualVerification: boolean;
  checkOutcome: "passed" | "warning" | "failed" | "manual_required";
  evidenceDetail: string;
  confidence: number;
}

export interface QaPackagingCheckItem {
  id: string;
  category: QaCheckCategory;
  status: "passed" | "warning" | "failed" | "manual_required";
  summary: string;
  evidence: string;
  affectedInstructionIds: string[];
  affectedPageNumbers: number[];
  reviewStatus: QaIssueReviewStatus;
  reviewerComment: string;
}

export interface QaManualInterventionReviewItem {
  id: string;
  instructionId: string | null;
  elementId: string | null;
  elementName: string;
  artworkPanel: string;
  pageNumber: number | null;
  boundingBox: NormalizedBoundingBox | null;
  sourceKind:
    | "manual_required"
    | "applied_with_warnings"
    | "failed"
    | "blocked_clarification"
    | "processing_warning";
  issueDescription: string;
  warnings: string[];
  reviewStatus: QaIssueReviewStatus;
  reviewerComment: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

export interface QaFinding {
  findingId: string;
  relatedInstructionId: string | null;
  elementId: string | null;
  pageNumber: number | null;
  artworkPanel: string;
  boundingBox: NormalizedBoundingBox | null;
  title: string;
  issueDescription: string;
  severity: QaFindingSeverity;
  category: string;
  evidence: string;
  recommendedCorrection: string;
  verificationStatus: QaIssueReviewStatus;
  confidence: number;
  source: "deterministic" | "ai";
  reviewerComment: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

export interface VisualDiffRegion {
  id: string;
  pageNumber: number;
  boundingBox: NormalizedBoundingBox;
  kind:
    | "expected_changed"
    | "unintended_change"
    | "missing_change"
    | "manual_pending";
  pixelDiffRatio: number;
  linkedInstructionId: string | null;
  label: string;
}

export interface QaDashboardMetrics {
  totalChecks: number;
  passedChecks: number;
  failedChecks: number;
  warningChecks: number;
  manualReviewItems: number;
  criticalBlockers: number;
  overallQualityScore: number;
  hasCappedScoreDueToCritical: boolean;
  verificationProgressPct: number;
  qaReadyForApproval: boolean;
}

export interface QaSignOffEntry {
  timestamp: string;
  actor: string;
  decision: string;
  note: string;
}

export interface QaOverallSignOff {
  status: "pending" | "approved" | "rejected" | "outdated";
  reviewerName: string;
  approvedBy: string | null;
  approvedAt: string | null;
  comment: string;
  history: QaSignOffEntry[];
}

export interface QaSourceFingerprint {
  artworkAssetId: string;
  artworkUploadedAt: string;
  revisionId: string;
  revisionVersionLabel: string;
  editId: string;
  artworkVersionLabel: string;
  editUpdatedAt: string;
}

export interface StoredQualityVerification {
  verificationId: string;
  projectId: string;
  versionNumber: number;
  createdAt: string;
  updatedAt: string;
  isOutdated: boolean;
  sourceFingerprint: QaSourceFingerprint;
  originalVersionLabel: string;
  revisedVersionLabel: string;
  originalFileName: string;
  revisedFileName: string;
  instructionVerifications: QaInstructionVerificationResult[];
  packagingChecks: QaPackagingCheckItem[];
  manualInterventionItems: QaManualInterventionReviewItem[];
  findings: QaFinding[];
  visualDiffRegions: VisualDiffRegion[];
  dashboard: QaDashboardMetrics;
  aiAnalysisUsed: boolean;
  aiModelUsed: string | null;
  aiExecutiveAssessment: string;
  signOff: QaOverallSignOff;
}

export interface StoredQaHeatmapPage {
  /** Composite key: `${projectId}::${verificationId}::page::${pageNumber}` */
  id: string;
  projectId: string;
  verificationId: string;
  pageNumber: number;
  widthPx: number;
  heightPx: number;
  blob: Blob;
}
