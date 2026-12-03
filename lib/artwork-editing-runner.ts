"use client";

import { artworkAnalysisStorage } from "@/lib/analysis-storage";
import { sampleRegionColorsFromBlob, type SampledRegionColors } from "@/lib/artwork-editing/color-sampler";
import { computeNextArtworkVersionLabel } from "@/lib/artwork-editing/version-helpers";
import { artworkEditStorage } from "@/lib/artwork-editing-storage";
import type {
  ArtworkEditSourceFingerprint,
  ManualEditReviewDecision,
  PlannedInstructionEdit,
  StoredEditedArtworkVersion,
  StoredEditedRenderedPage,
} from "@/lib/artwork-editing-types";
import type {
  StoredArtworkAnalysis,
  StoredRenderedPage,
} from "@/lib/artwork-intelligence-types";
import { assetStorage } from "@/lib/asset-storage";
import type { StoredProjectAsset } from "@/lib/asset-types";
import { buildCurrentImpactFingerprint } from "@/lib/change-impact-runner";
import { changeImpactStorage } from "@/lib/change-impact-storage";
import { clarificationsStorage } from "@/lib/clarifications-storage";
import { applyRevisionBriefToPdf, type ReplacementAssetBytes } from "@/lib/pdf-editor";
import { processPdfArtwork } from "@/lib/pdf-processor";
import type { RevisionProject } from "@/lib/projects";
import { canApproveBrief, revisionBriefStorage } from "@/lib/revision-brief-storage";
import type { StoredRevisionBrief } from "@/lib/revision-brief-types";

export interface ArtworkEditingPrerequisites {
  ready: boolean;
  reasons: string[];
  fingerprint: ArtworkEditSourceFingerprint | null;
  artworkAsset: StoredProjectAsset | null;
  artworkAnalysis: StoredArtworkAnalysis | null;
  originalRenderedPages: StoredRenderedPage[];
  approvedBrief: StoredRevisionBrief | null;
}

export async function checkArtworkEditingPrerequisites(
  projectId: string,
): Promise<ArtworkEditingPrerequisites> {
  const inputs = await assetStorage.getProjectInputs(projectId);
  const loadedArtwork = await artworkAnalysisStorage.loadForProject(
    projectId,
    inputs.artworkAsset,
  );
  const fpCheck = await buildCurrentImpactFingerprint(projectId);
  const loadedImpact = await changeImpactStorage.loadForProject(
    projectId,
    fpCheck.fingerprint,
  );
  const loadedClars = await clarificationsStorage.loadForProject(
    projectId,
    loadedImpact.analysis?.impactId ?? null,
    loadedImpact.analysis?.analyzedAt ?? null,
    loadedImpact.isOutdated,
  );

  const briefFingerprint =
    loadedArtwork.analysis &&
    !loadedArtwork.isOutdated &&
    loadedImpact.analysis &&
    !loadedImpact.isOutdated
      ? {
          artworkAnalysisId: loadedArtwork.analysis.analysisId,
          changeImpactId: loadedImpact.analysis.impactId,
          changeImpactAnalyzedAt: loadedImpact.analysis.analyzedAt,
          clarificationsId:
            loadedClars.state && !loadedClars.isOutdated
              ? loadedClars.state.clarificationId
              : null,
          clarificationAnsweredCount:
            loadedClars.state && !loadedClars.isOutdated
              ? loadedClars.state.summary.answered_questions
              : 0,
          clarificationUnresolvedCount:
            loadedClars.state && !loadedClars.isOutdated
              ? loadedClars.state.summary.pending_questions +
                loadedClars.state.summary.needs_review_questions +
                loadedClars.state.summary.blocked_questions
              : 0,
        }
      : null;

  const loadedBriefs = await revisionBriefStorage.loadProjectBriefs(
    projectId,
    briefFingerprint,
  );

  const reasons: string[] = [];

  if (!inputs.artworkAsset) {
    reasons.push("Original Packaging Artwork PDF (Stage 2) is missing.");
  }
  if (
    !loadedArtwork.analysis ||
    loadedArtwork.analysis.status !== "completed" ||
    loadedArtwork.isOutdated
  ) {
    reasons.push(
      "AI Artwork Intelligence (Stage 3) must be completed on the current PDF.",
    );
  }
  if (
    !loadedImpact.analysis ||
    loadedImpact.analysis.status !== "completed" ||
    loadedImpact.isOutdated
  ) {
    reasons.push(
      "Change Impact Analysis (Stage 4) must be completed on the current inputs.",
    );
  }

  const activeBrief = loadedBriefs.activeBrief;
  if (!activeBrief || loadedBriefs.isOutdated) {
    reasons.push(
      "Module 7 Revision Brief must be generated and up-to-date before editing.",
    );
  } else if (activeBrief.overallStatus !== "Approved") {
    reasons.push(
      `Revision Brief ${activeBrief.versionLabel} has status "${activeBrief.overallStatus}". Explicit Approval in Module 7 is required before automated PDF editing.`,
    );
  } else {
    const eligibility = canApproveBrief(
      activeBrief,
      loadedClars.state && !loadedClars.isOutdated
        ? loadedClars.state.questions
        : [],
      loadedImpact.analysis?.conflicts ?? [],
    );
    if (!eligibility.canApprove) {
      reasons.push(
        `Safety Gate Blocked: ${eligibility.blockers[0]}`,
      );
    }
    const approvedCount = activeBrief.instructions.filter(
      (i) => i.item_status === "approved",
    ).length;
    if (approvedCount === 0) {
      reasons.push(
        "The approved Revision Brief contains zero approved instructions to execute.",
      );
    }
  }

  const ready =
    reasons.length === 0 &&
    Boolean(inputs.artworkAsset) &&
    Boolean(loadedArtwork.analysis) &&
    Boolean(activeBrief) &&
    activeBrief?.overallStatus === "Approved";

  const fingerprint: ArtworkEditSourceFingerprint | null =
    ready &&
    inputs.artworkAsset &&
    loadedArtwork.analysis &&
    activeBrief
      ? {
          artworkAssetId: inputs.artworkAsset.id,
          artworkUploadedAt: inputs.artworkAsset.uploadedAt,
          revisionId: activeBrief.revisionId,
          revisionVersionLabel: activeBrief.versionLabel,
          approvedAt:
            activeBrief.approvalRecord.approved_at ?? activeBrief.updatedAt,
          artworkAnalysisId: loadedArtwork.analysis.analysisId,
        }
      : null;

  return {
    ready,
    reasons,
    fingerprint,
    artworkAsset: inputs.artworkAsset,
    artworkAnalysis: loadedArtwork.analysis,
    originalRenderedPages: loadedArtwork.renderedPages,
    approvedBrief: activeBrief,
  };
}

export async function runAutomatedPdfEditing(params: {
  project: RevisionProject;
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
}): Promise<StoredEditedArtworkVersion> {
  const { project, signal, onProgress } = params;

  onProgress?.("Checking Module 7 approvals & safety gates...");
  const prereq = await checkArtworkEditingPrerequisites(project.id);
  if (
    !prereq.ready ||
    !prereq.fingerprint ||
    !prereq.artworkAsset ||
    !prereq.artworkAnalysis ||
    !prereq.approvedBrief
  ) {
    throw new Error(
      prereq.reasons[0] ||
        "Automated PDF editing prerequisites are not satisfied.",
    );
  }

  const brief = prereq.approvedBrief;
  const artworkAnalysis = prereq.artworkAnalysis;
  const artworkAsset = prereq.artworkAsset;
  const approvedInstructions = brief.instructions.filter(
    (i) => i.item_status === "approved",
  );

  // Stage A: AI execution intent classification (non-destructive planning)
  onProgress?.("Classifying approved revision instructions via Gemini AI...");
  let aiPlans: PlannedInstructionEdit[] = [];
  let aiPlanUsed = false;
  let aiModelUsed: string | null = null;
  const runnerWarnings: string[] = [];

  try {
    const elementById = new Map(
      artworkAnalysis.elements.map((e) => [e.id, e]),
    );
    const planResp = await fetch("/api/artwork-editing/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        projectId: project.id,
        sku: project.sku,
        revisionVersionLabel: brief.versionLabel,
        pages: artworkAnalysis.pages.map((p) => ({
          pageNumber: p.pageNumber,
          nativeTextCount: p.nativeTextCount,
          ocrTextCount: p.ocrTextCount,
          imageObjectCount: p.imageObjectCount,
          vectorOpCount: p.vectorOpCount,
        })),
        approvedInstructions: approvedInstructions.map((inst) => {
          const el = inst.element_id ? elementById.get(inst.element_id) : null;
          return {
            instructionId: inst.id,
            elementId: inst.element_id,
            elementName: inst.element_name,
            artworkPanel: inst.artwork_panel,
            elementKind: el?.element_kind ?? null,
            changeCategory: inst.change_category,
            exactAction: inst.exact_action,
            currentContent: inst.current_content,
            proposedContent: inst.proposed_content,
            pageNumber: inst.page_number ?? el?.page_number ?? null,
            hasBoundingBox: Boolean(inst.bounding_box ?? el?.bounding_box),
            extractionMethod: el?.extraction_method ?? null,
            isBlockedOrUnresolved: inst.is_blocked_or_unresolved,
          };
        }),
      }),
    });

    if (planResp.ok) {
      const planJson = (await planResp.json()) as {
        ok: boolean;
        data?: { plans: PlannedInstructionEdit[]; modelUsed: string };
      };
      if (planJson.ok && planJson.data) {
        aiPlans = planJson.data.plans;
        aiPlanUsed = true;
        aiModelUsed = planJson.data.modelUsed;
      }
    } else {
      runnerWarnings.push(
        `AI edit planner unavailable (HTTP ${planResp.status}); proceeded with deterministic rule-based safeguards.`,
      );
    }
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") throw err;
    runnerWarnings.push(
      "AI edit planner request failed; proceeded with deterministic pdf-lib safeguards.",
    );
  }

  // Stage B: Sample local background & text ink colors from rendered original artwork pages
  onProgress?.("Sampling local artwork colors around target regions...");
  const pageBlobMap = new Map<number, Blob>(
    prereq.originalRenderedPages.map((p) => [p.pageNumber, p.blob]),
  );
  const sampledColors = new Map<string, SampledRegionColors>();
  const elementMap = new Map(artworkAnalysis.elements.map((e) => [e.id, e]));

  for (const inst of approvedInstructions) {
    const matchedEl = inst.element_id ? elementMap.get(inst.element_id) : null;
    const pageNum = inst.page_number ?? matchedEl?.page_number ?? 1;
    const box = inst.bounding_box ?? matchedEl?.bounding_box ?? null;
    const sampled = await sampleRegionColorsFromBlob(
      pageBlobMap.get(pageNum),
      box,
    );
    sampledColors.set(inst.id, sampled);
  }

  // Stage C: Load any authorized visual replacement assets & original PDF binary
  onProgress?.("Loading original PDF & authorized replacement assets...");
  const storedReplacements = await artworkEditStorage.loadReplacementAssets(
    project.id,
  );
  const replacementMap = new Map<string, ReplacementAssetBytes>();
  for (const r of storedReplacements) {
    const buf = await r.blob.arrayBuffer();
    replacementMap.set(r.instructionId, {
      bytes: new Uint8Array(buf),
      mimeType: r.mimeType,
      fileName: r.fileName,
    });
  }

  const originalBuf = await artworkAsset.blob.arrayBuffer();
  const originalBytes = new Uint8Array(originalBuf);

  // Stage D: Execute deterministic pdf-lib artwork edits (preserving original PDF untouched)
  onProgress?.("Applying approved revisions to PDF document with pdf-lib...");
  const editOutput = await applyRevisionBriefToPdf({
    originalPdfBytes: originalBytes,
    brief,
    artworkAnalysis,
    plans: aiPlans,
    replacementAssets: replacementMap,
    sampledColorsByInstructionId: sampledColors,
  });

  const revisedBlob = new Blob([new Uint8Array(editOutput.revisedPdfBytes)], {
    type: "application/pdf",
  });

  const loadedExisting = await artworkEditStorage.loadProjectEdits(
    project.id,
    prereq.fingerprint,
  );
  const nextVersionNum =
    loadedExisting.history.length > 0
      ? Math.max(...loadedExisting.history.map((h) => h.versionNumber)) + 1
      : 1;
  const previousEditId = loadedExisting.history[0]?.editId ?? null;
  const baseVersion = project.currentVersion || "v1.0";
  const nextArtworkLabel = computeNextArtworkVersionLabel(
    baseVersion,
    loadedExisting.history.length,
  );

  const editId = `edit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  // Stage E: Render Revised PDF pages to high-DPI PNGs for before/after visual comparison
  onProgress?.("Rendering revised PDF pages for visual comparison...");
  const processedRevised = await processPdfArtwork({
    pdfBlob: revisedBlob,
    projectId: project.id,
    analysisId: editId,
    signal,
    onProgress,
  });

  const renderedPages: Omit<StoredEditedRenderedPage, "id">[] =
    processedRevised.pages.map((p) => ({
      projectId: project.id,
      editId,
      pageNumber: p.metadata.pageNumber,
      widthPx: p.renderedPage.widthPx,
      heightPx: p.renderedPage.heightPx,
      mimeType: p.renderedPage.mimeType,
      blob: p.renderedPage.blob,
    }));

  const safeBaseName = artworkAsset.fileName.replace(/\.pdf$/i, "");
  const revisedPdfFileName = `${safeBaseName}-Revised-${nextArtworkLabel}.pdf`;
  const now = new Date().toISOString();

  const storedVersion: StoredEditedArtworkVersion = {
    editId,
    projectId: project.id,
    versionNumber: nextVersionNum,
    artworkVersionLabel: nextArtworkLabel,
    originalArtworkVersionLabel: baseVersion,
    previousEditId,
    sourceFingerprint: prereq.fingerprint,
    createdAt: now,
    updatedAt: now,
    isOutdated: false,
    pdfClassification: editOutput.pdfClassification,
    pageCount: editOutput.pageCount,
    pageDimensionsPt: editOutput.pageDimensionsPt,
    originalPdfFileName: artworkAsset.fileName,
    originalPdfFileSize: artworkAsset.fileSize,
    revisedPdfFileName,
    revisedPdfFileSize: revisedBlob.size,
    processingStatus: editOutput.processingStatus,
    summary: editOutput.summary,
    results: editOutput.results,
    processingWarnings: [...runnerWarnings, ...editOutput.processingWarnings],
    aiPlanUsed,
    aiModelUsed,
    finalSignOff: {
      status: "pending_verification",
      signedBy: null,
      signedAt: null,
      note: "",
    },
    auditTrail: [
      {
        timestamp: now,
        actor: aiPlanUsed
          ? `PackChange PDF Engine + ${aiModelUsed ?? "Gemini"}`
          : "PackChange PDF Engine (Deterministic)",
        action: `Generated ${nextArtworkLabel}`,
        detail: `Executed ${editOutput.summary.appliedCount + editOutput.summary.appliedWithWarningsCount}/${editOutput.summary.approvedInstructionsCount} approved revision(s); ${editOutput.summary.manualRequiredCount} manual required; ${editOutput.summary.skippedUnapprovedCount} unapproved skipped.`,
      },
    ],
  };

  await artworkEditStorage.saveNewEditedVersion({
    version: storedVersion,
    revisedPdfBlob: revisedBlob,
    renderedPages,
  });

  return storedVersion;
}

export async function recordManualEditItemReview(params: {
  version: StoredEditedArtworkVersion;
  instructionId: string;
  decision: ManualEditReviewDecision;
  note: string;
  actor: string;
}): Promise<StoredEditedArtworkVersion> {
  const { version, instructionId, decision, note, actor } = params;
  const now = new Date().toISOString();

  const updated: StoredEditedArtworkVersion = {
    ...version,
    updatedAt: now,
    results: version.results.map((r) =>
      r.instructionId === instructionId
        ? {
            ...r,
            manualReviewDecision: decision,
            manualReviewNote: note.trim(),
          }
        : r,
    ),
    auditTrail: [
      ...version.auditTrail,
      {
        timestamp: now,
        actor: actor.trim() || "Prepress Reviewer",
        action: `Reviewed ${instructionId}`,
        detail: `Marked as "${decision}"${note.trim() ? `: ${note.trim()}` : "."}`,
      },
    ],
  };

  await artworkEditStorage.updateEditedVersionMetadata(updated);
  return updated;
}

export async function recordFinalArtworkEditSignOff(params: {
  version: StoredEditedArtworkVersion;
  status: "verified_ready" | "requires_manual_rework";
  signedBy: string;
  note: string;
}): Promise<StoredEditedArtworkVersion> {
  const { version, status, signedBy, note } = params;
  const actor = signedBy.trim();
  if (!actor) {
    throw new Error("Enter a Reviewer Name before signing off edited artwork.");
  }

  if (status === "verified_ready" && version.isOutdated) {
    throw new Error(
      "Cannot verify an outdated artwork revision. Re-run artwork editing on the latest approved brief first.",
    );
  }

  const now = new Date().toISOString();
  const updated: StoredEditedArtworkVersion = {
    ...version,
    updatedAt: now,
    finalSignOff: {
      status,
      signedBy: actor,
      signedAt: now,
      note: note.trim(),
    },
    auditTrail: [
      ...version.auditTrail,
      {
        timestamp: now,
        actor,
        action:
          status === "verified_ready"
            ? `Verified ${version.artworkVersionLabel}`
            : `Flagged ${version.artworkVersionLabel} for Manual Rework`,
        detail: note.trim() || `Final edit verification status set to ${status}.`,
      },
    ],
  };

  await artworkEditStorage.updateEditedVersionMetadata(updated);
  return updated;
}
