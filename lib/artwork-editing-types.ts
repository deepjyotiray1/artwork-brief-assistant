import type { NormalizedBoundingBox } from "@/lib/artwork-intelligence-types";

export type PdfClassification = "text_vector" | "image_scanned" | "mixed";

export type EditOperationKind =
  | "text_replace"
  | "text_clear"
  | "visual_image_replace"
  | "manual_required";

export type InstructionEditOutcomeStatus =
  | "applied"
  | "applied_with_warnings"
  | "manual_required"
  | "failed"
  | "skipped_unapproved"
  | "blocked_clarification";

export type ManualEditReviewDecision =
  | "pending"
  | "accepted"
  | "needs_manual_fix";

export interface AppliedInstructionResult {
  instructionId: string;
  elementId: string | null;
  elementName: string;
  artworkPanel: string;
  pageNumber: number | null;
  boundingBox: NormalizedBoundingBox | null;
  operationKind: EditOperationKind;
  status: InstructionEditOutcomeStatus;
  previousText: string;
  newText: string;
  appliedFontName?: string;
  appliedFontSizePt?: number;
  backgroundSampleHex?: string;
  textColorHex?: string;
  overflowHandled: boolean;
  strategyUsed: string;
  warnings: string[];
  failureReason?: string;
  manualReviewDecision: ManualEditReviewDecision;
  manualReviewNote: string;
}

export interface RevisionReplacementAsset {
  instructionId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: string;
  blob: Blob;
}

export interface ArtworkEditSourceFingerprint {
  artworkAssetId: string;
  artworkUploadedAt: string;
  revisionId: string;
  revisionVersionLabel: string;
  approvedAt: string;
  artworkAnalysisId: string;
}

export interface EditedPageDimensionInfo {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  classification: PdfClassification;
}

export interface ArtworkEditSummary {
  approvedInstructionsCount: number;
  appliedCount: number;
  appliedWithWarningsCount: number;
  failedCount: number;
  manualRequiredCount: number;
  skippedUnapprovedCount: number;
  blockedClarificationCount: number;
}

export interface ArtworkEditAuditEntry {
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

export interface ArtworkEditFinalSignOff {
  status: "pending_verification" | "verified_ready" | "requires_manual_rework";
  signedBy: string | null;
  signedAt: string | null;
  note: string;
}

export interface StoredEditedArtworkVersion {
  editId: string;
  projectId: string;
  versionNumber: number;
  /** e.g., v1.1, v1.2 (or derived from base artwork version) */
  artworkVersionLabel: string;
  originalArtworkVersionLabel: string;
  previousEditId: string | null;
  sourceFingerprint: ArtworkEditSourceFingerprint;
  createdAt: string;
  updatedAt: string;
  isOutdated: boolean;
  pdfClassification: PdfClassification;
  pageCount: number;
  pageDimensionsPt: EditedPageDimensionInfo[];
  originalPdfFileName: string;
  originalPdfFileSize: number;
  revisedPdfFileName: string;
  revisedPdfFileSize: number;
  processingStatus:
    | "completed"
    | "partial_manual_required"
    | "failed"
    | "blocked";
  summary: ArtworkEditSummary;
  results: AppliedInstructionResult[];
  processingWarnings: string[];
  aiPlanUsed: boolean;
  aiModelUsed: string | null;
  finalSignOff: ArtworkEditFinalSignOff;
  auditTrail: ArtworkEditAuditEntry[];
}

export interface StoredEditedPdfRecord {
  editId: string;
  projectId: string;
  blob: Blob;
}

export interface StoredEditedRenderedPage {
  /** Composite key: `${projectId}::${editId}::page::${pageNumber}` */
  id: string;
  projectId: string;
  editId: string;
  pageNumber: number;
  widthPx: number;
  heightPx: number;
  mimeType: string;
  blob: Blob;
}

export interface PlannedInstructionEdit {
  instructionId: string;
  intent: "text_replace" | "text_clear" | "visual_replace" | "complex_manual";
  preferred_alignment: "left" | "center" | "right";
  multiline_wrap: boolean;
  safety_notes: string;
}
