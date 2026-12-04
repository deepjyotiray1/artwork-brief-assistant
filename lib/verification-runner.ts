"use client";

import { checkArtworkEditingPrerequisites } from "@/lib/artwork-editing-runner";
import { artworkEditStorage } from "@/lib/artwork-editing-storage";
import { editableArtworkStorage } from "@/lib/editable-artwork-storage";
import type { EditableArtworkDocument } from "@/lib/editable-artwork-types";
import type {
  StoredEditedArtworkVersion,
  StoredEditedRenderedPage,
} from "@/lib/artwork-editing-types";
import type {
  ExtractedTextBlock,
  StoredArtworkAnalysis,
  StoredRenderedPage,
} from "@/lib/artwork-intelligence-types";
import type { StoredProjectAsset } from "@/lib/asset-types";
import { processPdfArtwork } from "@/lib/pdf-processor";
import type { RevisionProject } from "@/lib/projects";
import type { StoredRevisionBrief } from "@/lib/revision-brief-types";
import { runDeterministicQualityVerification } from "@/lib/verification/deterministic-qa";
import { computePagePixelDiff } from "@/lib/verification/pixel-diff";
import {
  canApproveQualityReview,
  computeQaDashboardMetrics,
} from "@/lib/verification/qa-rules";
import type { GeminiQaReportResponse } from "@/lib/verification-schemas";
import { verificationStorage } from "@/lib/verification-storage";
import type {
  QaFinding,
  QaIssueReviewStatus,
  QaSourceFingerprint,
  StoredQaHeatmapPage,
  StoredQualityVerification,
  VisualDiffRegion,
} from "@/lib/verification-types";

export interface QualityVerificationPrerequisites {
  ready: boolean;
  reasons: string[];
  fingerprint: QaSourceFingerprint | null;
  artworkAsset: StoredProjectAsset | null;
  artworkAnalysis: StoredArtworkAnalysis | null;
  approvedBrief: StoredRevisionBrief | null;
  editedVersion: StoredEditedArtworkVersion | null;
  revisedPdfBlob: Blob | null;
  originalRenderedPages: StoredRenderedPage[];
  revisedRenderedPages: StoredEditedRenderedPage[];
}

export async function checkQualityVerificationPrerequisites(
  projectId: string,
): Promise<QualityVerificationPrerequisites> {
  const editPrereq = await checkArtworkEditingPrerequisites(projectId);
  const loadedEdits = await artworkEditStorage.loadProjectEdits(
    projectId,
    editPrereq.fingerprint,
  );

  const reasons: string[] = [];

  if (!editPrereq.artworkAsset || !editPrereq.artworkAnalysis) {
    reasons.push(
      "Original Packaging Artwork PDF and AI Artwork Intelligence (Stage 3) are required.",
    );
  }
  if (!editPrereq.approvedBrief || editPrereq.approvedBrief.overallStatus !== "Approved") {
    reasons.push(
      "An Approved Revision Brief (Module 7) is required before Quality Verification.",
    );
  }

  const activeEdit = loadedEdits.activeEdit;
  if (!activeEdit || loadedEdits.isOutdated) {
    reasons.push(
      "Generate a Revised Packaging PDF in Module 8 (Artwork Editing) on the current Approved Revision Brief before running Quality Verification.",
    );
  }

  const revisedPdfBlob = activeEdit
    ? await artworkEditStorage.loadRevisedPdfBlob(activeEdit.editId)
    : null;
  if (activeEdit && !revisedPdfBlob) {
    reasons.push("Revised PDF binary from Module 8 could not be found in IndexedDB.");
  }

  const revisedRenderedPages = activeEdit
    ? await artworkEditStorage.loadRenderedPages(activeEdit.editId)
    : [];

  const ready =
    reasons.length === 0 &&
    Boolean(editPrereq.artworkAsset) &&
    Boolean(editPrereq.artworkAnalysis) &&
    Boolean(editPrereq.approvedBrief) &&
    Boolean(activeEdit) &&
    !loadedEdits.isOutdated &&
    Boolean(revisedPdfBlob);

  const fingerprint: QaSourceFingerprint | null =
    ready &&
    editPrereq.artworkAsset &&
    editPrereq.approvedBrief &&
    activeEdit
      ? {
          artworkAssetId: editPrereq.artworkAsset.id,
          artworkUploadedAt: editPrereq.artworkAsset.uploadedAt,
          revisionId: editPrereq.approvedBrief.revisionId,
          revisionVersionLabel: editPrereq.approvedBrief.versionLabel,
          editId: activeEdit.editId,
          artworkVersionLabel: activeEdit.artworkVersionLabel,
          editUpdatedAt: activeEdit.createdAt,
        }
      : null;

  return {
    ready,
    reasons,
    fingerprint,
    artworkAsset: editPrereq.artworkAsset,
    artworkAnalysis: editPrereq.artworkAnalysis,
    approvedBrief: editPrereq.approvedBrief,
    editedVersion: activeEdit,
    revisedPdfBlob,
    originalRenderedPages: editPrereq.originalRenderedPages,
    revisedRenderedPages,
  };
}

export async function runQualityVerificationPipeline(params: {
  project: RevisionProject;
  signal?: AbortSignal;
  onProgress?: (msg: string) => void;
}): Promise<StoredQualityVerification> {
  const { project, signal, onProgress } = params;

  onProgress?.("Checking Module 8 revised artwork prerequisites...");
  const prereq = await checkQualityVerificationPrerequisites(project.id);
  if (
    !prereq.ready ||
    !prereq.fingerprint ||
    !prereq.artworkAsset ||
    !prereq.artworkAnalysis ||
    !prereq.approvedBrief ||
    !prereq.editedVersion ||
    !prereq.revisedPdfBlob
  ) {
    throw new Error(
      prereq.reasons[0] || "Quality verification prerequisites not satisfied.",
    );
  }

  const verificationId = `qa-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  // 1. Independently extract text & high-DPI pages from Revised PDF via pdfjs-dist
  onProgress?.("Independently extracting revised PDF text layers & geometry...");
  const processedRevised = await processPdfArtwork({
    pdfBlob: prereq.revisedPdfBlob,
    projectId: project.id,
    analysisId: verificationId,
    signal,
    onProgress,
  });

  const revisedTextBlocks: ExtractedTextBlock[] = processedRevised.pages.flatMap(
    (p) => p.nativeTextBlocks,
  );

  // Ensure original rendered pages exist for pixel-diff heatmap comparison
  let originalPages = prereq.originalRenderedPages;
  if (originalPages.length === 0) {
    onProgress?.("Rendering original PDF pages for visual comparison...");
    const processedOrig = await processPdfArtwork({
      pdfBlob: prereq.artworkAsset.blob,
      projectId: project.id,
      analysisId: `${verificationId}-orig`,
      signal,
    });
    originalPages = processedOrig.pages.map((p) => ({
      id: `${project.id}::orig::${p.metadata.pageNumber}`,
      projectId: project.id,
      analysisId: prereq.artworkAnalysis!.analysisId,
      pageNumber: p.metadata.pageNumber,
      widthPx: p.renderedPage.widthPx,
      heightPx: p.renderedPage.heightPx,
      mimeType: p.renderedPage.mimeType,
      blob: p.renderedPage.blob,
    }));
  }

  // 2. Compute Pixel Diff Heatmaps & detect Unintended Visual Changes per page
  onProgress?.("Running pixel-level visual difference comparison...");
  const approvedInsts = prereq.approvedBrief.instructions.filter(
    (i) => i.item_status === "approved",
  );
  const heatmapPages: Omit<StoredQaHeatmapPage, "id">[] = [];
  const allVisualDiffs: VisualDiffRegion[] = [];

  for (const revPage of processedRevised.pages) {
    const pageNum = revPage.metadata.pageNumber;
    const origPage = originalPages.find((p) => p.pageNumber === pageNum);
    const diffRes = await computePagePixelDiff({
      pageNumber: pageNum,
      originalBlob: origPage?.blob,
      revisedBlob: revPage.renderedPage.blob,
      approvedInstructions: approvedInsts,
    });
    if (diffRes) {
      heatmapPages.push({
        projectId: project.id,
        verificationId,
        pageNumber: pageNum,
        widthPx: diffRes.widthPx,
        heightPx: diffRes.heightPx,
        blob: diffRes.heatmapBlob,
      });
      allVisualDiffs.push(...diffRes.diffRegions);
    }
  }

  const unintendedDiffs = allVisualDiffs.filter(
    (d) => d.kind === "unintended_change" && d.pixelDiffRatio >= 0.04,
  );

  // 3. Deterministic PDF integrity, instruction match & 10 packaging quality checks
  onProgress?.("Executing deterministic packaging & PDF verification checks...");
  const [origBuf, revBuf] = await Promise.all([
    prereq.artworkAsset.blob.arrayBuffer(),
    prereq.revisedPdfBlob.arrayBuffer(),
  ]);

  let editableDocument: EditableArtworkDocument | null = null;
  try {
    const editableState = await editableArtworkStorage.loadProjectDocuments(
      project.id,
    );
    editableDocument =
      editableState.history.find(
        (d) => d.linkedEditedPdfId === prereq.editedVersion?.editId,
      ) ?? editableState.activeDocument;
  } catch {
    editableDocument = null;
  }

  const detResult = await runDeterministicQualityVerification({
    originalPdfBytes: new Uint8Array(origBuf),
    revisedPdfBytes: new Uint8Array(revBuf),
    approvedBrief: prereq.approvedBrief,
    artworkAnalysis: prereq.artworkAnalysis,
    editedVersion: prereq.editedVersion,
    revisedTextBlocks,
    unintendedDiffRegions: unintendedDiffs.slice(0, 8),
    editableDocument,
  });

  // 4. Contextual AI Quality Analysis via Gemini (never overrides deterministic blockers)
  onProgress?.("Running Gemini AI Quality Assurance interpretation...");
  let aiAnalysisUsed = false;
  let aiModelUsed: string | null = null;
  let aiExecutiveAssessment =
    "Deterministic verification completed. Review any flagged manual items or warnings before QA sign-off.";
  const mergedFindings: QaFinding[] = [...detResult.findings];

  try {
    const res = await fetch("/api/verification/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        projectId: project.id,
        productName: project.productName,
        sku: project.sku,
        targetMarket: project.targetMarket,
        originalVersionLabel: prereq.editedVersion.originalArtworkVersionLabel,
        revisedVersionLabel: prereq.editedVersion.artworkVersionLabel,
        instructionVerifications: detResult.instructionVerifications.map((iv) => ({
          instructionId: iv.instructionId,
          elementId: iv.elementId,
          elementName: iv.elementName,
          artworkPanel: iv.artworkPanel,
          pageNumber: iv.pageNumber,
          expectedApprovedContent: iv.expectedApprovedContent,
          originalContent: iv.originalContent,
          observedRevisedText: iv.observedRevisedText,
          wasApplied: iv.wasApplied,
          matchesApprovedContent: iv.matchesApprovedContent,
          isReadable: iv.isReadable,
          requiresManualVerification: iv.requiresManualVerification,
          checkOutcome: iv.checkOutcome,
          evidenceDetail: iv.evidenceDetail,
        })),
        packagingChecks: detResult.packagingChecks.map((c) => ({
          id: c.id,
          category: c.category,
          status: c.status,
          summary: c.summary,
          evidence: c.evidence,
        })),
        manualInterventionItems: detResult.manualInterventionItems.map((m) => ({
          id: m.id,
          instructionId: m.instructionId,
          elementName: m.elementName,
          artworkPanel: m.artworkPanel,
          sourceKind: m.sourceKind,
          issueDescription: m.issueDescription,
          warnings: m.warnings,
        })),
        unintendedDiffCount: unintendedDiffs.length,
      }),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        ok: boolean;
        data?: GeminiQaReportResponse & { modelUsed: string };
      };
      if (json.ok && json.data) {
        aiAnalysisUsed = true;
        aiModelUsed = json.data.modelUsed;
        aiExecutiveAssessment = json.data.executive_assessment;

        const existingKeys = new Set(
          mergedFindings.map(
            (f) => `${f.relatedInstructionId ?? ""}::${f.title.toLowerCase()}`,
          ),
        );
        for (const aiF of json.data.findings) {
          const dupKey = `${aiF.related_instruction_id ?? ""}::${aiF.title.toLowerCase()}`;
          if (existingKeys.has(dupKey)) continue;
          existingKeys.add(dupKey);

          const linkedInst = approvedInsts.find(
            (i) => i.id === aiF.related_instruction_id,
          );
          mergedFindings.push({
            findingId: `QA-AI-${String(mergedFindings.length + 1).padStart(3, "0")}`,
            relatedInstructionId: aiF.related_instruction_id,
            elementId: linkedInst?.element_id ?? null,
            pageNumber: aiF.page_number ?? linkedInst?.page_number ?? null,
            artworkPanel: aiF.artwork_panel,
            boundingBox: linkedInst?.bounding_box ?? null,
            title: aiF.title,
            issueDescription: aiF.issue_description,
            severity: aiF.severity,
            category: aiF.category,
            evidence: aiF.evidence,
            recommendedCorrection: aiF.recommended_correction,
            verificationStatus: "Pending Manual Review",
            confidence: aiF.confidence,
            source: "ai",
            reviewerComment: "",
            reviewedBy: null,
            reviewedAt: null,
          });
        }
      }
    }
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") throw err;
    // Keep deterministic verification intact on transient Gemini outage
  }

  const finalDashboard = computeQaDashboardMetrics({
    packagingChecks: detResult.packagingChecks,
    instructionVerifications: detResult.instructionVerifications,
    manualInterventionItems: detResult.manualInterventionItems,
    findings: mergedFindings,
    isOutdated: false,
  });

  const existing = await verificationStorage.loadProjectVerifications(
    project.id,
    prereq.fingerprint,
  );
  const nextVersionNumber =
    existing.history.length > 0
      ? Math.max(...existing.history.map((h) => h.versionNumber)) + 1
      : 1;

  const now = new Date().toISOString();
  const verification: StoredQualityVerification = {
    verificationId,
    projectId: project.id,
    versionNumber: nextVersionNumber,
    createdAt: now,
    updatedAt: now,
    isOutdated: false,
    sourceFingerprint: prereq.fingerprint,
    originalVersionLabel: prereq.editedVersion.originalArtworkVersionLabel,
    revisedVersionLabel: prereq.editedVersion.artworkVersionLabel,
    originalFileName: prereq.editedVersion.originalPdfFileName,
    revisedFileName: prereq.editedVersion.revisedPdfFileName,
    instructionVerifications: detResult.instructionVerifications,
    packagingChecks: detResult.packagingChecks,
    manualInterventionItems: detResult.manualInterventionItems,
    findings: mergedFindings,
    visualDiffRegions: allVisualDiffs,
    dashboard: finalDashboard,
    aiAnalysisUsed,
    aiModelUsed,
    aiExecutiveAssessment,
    signOff: {
      status: "pending",
      reviewerName: "",
      approvedBy: null,
      approvedAt: null,
      comment: "",
      history: [
        {
          timestamp: now,
          actor: aiAnalysisUsed
            ? `PackChange QA Engine + ${aiModelUsed ?? "Gemini"}`
            : "PackChange QA Engine (Deterministic)",
          decision: "Verification Generated",
          note: `Score ${finalDashboard.overallQualityScore}% (${finalDashboard.criticalBlockers} critical blocker(s), ${finalDashboard.manualReviewItems} manual review item(s)).`,
        },
      ],
    },
  };

  await verificationStorage.saveNewVerification({
    verification,
    heatmapPages,
  });

  return verification;
}

export async function updateManualInterventionReview(params: {
  verification: StoredQualityVerification;
  itemId: string;
  reviewStatus: QaIssueReviewStatus;
  comment: string;
  actor: string;
}): Promise<StoredQualityVerification> {
  const { verification, itemId, reviewStatus, comment, actor } = params;
  if (verification.signOff.status === "approved") {
    throw new Error("Approved QA verification reports are immutable.");
  }

  const now = new Date().toISOString();
  const nextManual = verification.manualInterventionItems.map((m) =>
    m.id === itemId
      ? {
          ...m,
          reviewStatus,
          reviewerComment: comment.trim(),
          reviewedBy: actor.trim() || "QA Reviewer",
          reviewedAt: now,
        }
      : m,
  );

  const dashboard = computeQaDashboardMetrics({
    packagingChecks: verification.packagingChecks,
    instructionVerifications: verification.instructionVerifications,
    manualInterventionItems: nextManual,
    findings: verification.findings,
    isOutdated: verification.isOutdated,
  });

  const updated: StoredQualityVerification = {
    ...verification,
    updatedAt: now,
    manualInterventionItems: nextManual,
    dashboard,
  };

  await verificationStorage.updateDraftVerification(updated);
  return updated;
}

export async function updateQaFindingReview(params: {
  verification: StoredQualityVerification;
  findingId: string;
  verificationStatus: QaIssueReviewStatus;
  comment: string;
  actor: string;
}): Promise<StoredQualityVerification> {
  const { verification, findingId, verificationStatus, comment, actor } = params;
  if (verification.signOff.status === "approved") {
    throw new Error("Approved QA verification reports are immutable.");
  }

  const now = new Date().toISOString();
  const nextFindings = verification.findings.map((f) =>
    f.findingId === findingId
      ? {
          ...f,
          verificationStatus,
          reviewerComment: comment.trim(),
          reviewedBy: actor.trim() || "QA Reviewer",
          reviewedAt: now,
        }
      : f,
  );

  const dashboard = computeQaDashboardMetrics({
    packagingChecks: verification.packagingChecks,
    instructionVerifications: verification.instructionVerifications,
    manualInterventionItems: verification.manualInterventionItems,
    findings: nextFindings,
    isOutdated: verification.isOutdated,
  });

  const updated: StoredQualityVerification = {
    ...verification,
    updatedAt: now,
    findings: nextFindings,
    dashboard,
  };

  await verificationStorage.updateDraftVerification(updated);
  return updated;
}

export async function updatePackagingCheckReview(params: {
  verification: StoredQualityVerification;
  checkId: string;
  reviewStatus: QaIssueReviewStatus;
  comment: string;
}): Promise<StoredQualityVerification> {
  const { verification, checkId, reviewStatus, comment } = params;
  if (verification.signOff.status === "approved") {
    throw new Error("Approved QA verification reports are immutable.");
  }

  const now = new Date().toISOString();
  const nextChecks = verification.packagingChecks.map((c) =>
    c.id === checkId
      ? { ...c, reviewStatus, reviewerComment: comment.trim() }
      : c,
  );

  const dashboard = computeQaDashboardMetrics({
    packagingChecks: nextChecks,
    instructionVerifications: verification.instructionVerifications,
    manualInterventionItems: verification.manualInterventionItems,
    findings: verification.findings,
    isOutdated: verification.isOutdated,
  });

  const updated: StoredQualityVerification = {
    ...verification,
    updatedAt: now,
    packagingChecks: nextChecks,
    dashboard,
  };

  await verificationStorage.updateDraftVerification(updated);
  return updated;
}

export async function applyFinalQaSignOff(params: {
  verification: StoredQualityVerification;
  decision: "approved" | "rejected";
  reviewerName: string;
  comment: string;
}): Promise<StoredQualityVerification> {
  const { verification, decision, reviewerName, comment } = params;
  if (verification.signOff.status === "approved") {
    throw new Error("QA verification is already finalized and approved.");
  }

  const actor = reviewerName.trim();
  if (!actor) {
    throw new Error("Enter QA Reviewer Name before signing off Quality Verification.");
  }

  if (decision === "approved") {
    const eligibility = canApproveQualityReview(verification);
    if (!eligibility.canApprove) {
      throw new Error(eligibility.blockers[0]);
    }
  }

  const now = new Date().toISOString();
  const updated: StoredQualityVerification = {
    ...verification,
    updatedAt: now,
    signOff: {
      status: decision,
      reviewerName: actor,
      approvedBy: decision === "approved" ? actor : null,
      approvedAt: decision === "approved" ? now : null,
      comment: comment.trim(),
      history: [
        ...verification.signOff.history,
        {
          timestamp: now,
          actor,
          decision:
            decision === "approved"
              ? "QA Approved (Stage 7 Complete)"
              : "QA Rejected (Corrections Required)",
          note: comment.trim() || `Final QA review marked ${decision}.`,
        },
      ],
    },
  };

  await verificationStorage.updateDraftVerification(updated);
  return updated;
}
