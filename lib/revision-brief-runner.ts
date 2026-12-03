"use client";

import { artworkAnalysisStorage } from "@/lib/analysis-storage";
import type { StoredArtworkAnalysis } from "@/lib/artwork-intelligence-types";
import { assetStorage } from "@/lib/asset-storage";
import { buildCurrentImpactFingerprint } from "@/lib/change-impact-runner";
import { changeImpactStorage } from "@/lib/change-impact-storage";
import type {
  ImpactConflict,
  StoredChangeImpactAnalysis,
} from "@/lib/change-impact-types";
import { clarificationsStorage } from "@/lib/clarifications-storage";
import type {
  ClarificationQuestion,
  StoredClarificationsState,
} from "@/lib/clarifications-types";
import type { RevisionProject } from "@/lib/projects";
import {
  canApproveBrief,
  computeOverallBriefStatus,
  revisionBriefStorage,
} from "@/lib/revision-brief-storage";
import type {
  BriefChecklistItem,
  BriefDownstreamDependency,
  BriefOverallStatus,
  BriefUnresolvedItem,
  PanelRevisionGroup,
  RevisionBriefSourceFingerprint,
  RevisionChangeInstruction,
  RevisionItemStatus,
  StoredRevisionBrief,
} from "@/lib/revision-brief-types";
import {
  parseSpecificationAsset,
  resolveChangeRequestText,
} from "@/lib/spec-parser";

export interface RevisionBriefPrerequisites {
  ready: boolean;
  reasons: string[];
  warnings: string[];
  fingerprint: RevisionBriefSourceFingerprint | null;
  artwork: StoredArtworkAnalysis | null;
  impact: StoredChangeImpactAnalysis | null;
  clarifications: StoredClarificationsState | null;
  clarificationsOutdated: boolean;
}

export async function checkRevisionBriefPrerequisites(
  projectId: string,
): Promise<RevisionBriefPrerequisites> {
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

  const reasons: string[] = [...fpCheck.missingReasons];
  if (
    fpCheck.ready &&
    (!loadedImpact.analysis ||
      loadedImpact.analysis.status !== "completed" ||
      loadedImpact.isOutdated)
  ) {
    reasons.push(
      "Complete Change Impact Analysis (Stage 4) on the current inputs before generating a Revision Brief.",
    );
  }

  const warnings: string[] = [];
  if (!loadedClars.state || loadedClars.isOutdated) {
    warnings.push(
      "Clarification Resolution has not been run on the latest Change Impact results yet. Running Clarifications first is recommended.",
    );
  } else if (loadedClars.state.summary.critical_unresolved_count > 0) {
    warnings.push(
      `${loadedClars.state.summary.critical_unresolved_count} critical clarification question(s) are still unresolved. You can generate a Draft brief, but Final Approval will be blocked until resolved.`,
    );
  }

  const artwork = loadedArtwork.analysis;
  const impact = loadedImpact.analysis;
  const clars = loadedClars.state;

  const ready =
    reasons.length === 0 &&
    Boolean(artwork) &&
    !loadedArtwork.isOutdated &&
    Boolean(impact) &&
    !loadedImpact.isOutdated;

  const fingerprint: RevisionBriefSourceFingerprint | null =
    ready && artwork && impact
      ? {
          artworkAnalysisId: artwork.analysisId,
          changeImpactId: impact.impactId,
          changeImpactAnalyzedAt: impact.analyzedAt,
          clarificationsId:
            clars && !loadedClars.isOutdated ? clars.clarificationId : null,
          clarificationAnsweredCount:
            clars && !loadedClars.isOutdated
              ? clars.summary.answered_questions
              : 0,
          clarificationUnresolvedCount:
            clars && !loadedClars.isOutdated
              ? clars.summary.pending_questions +
                clars.summary.needs_review_questions +
                clars.summary.blocked_questions
              : 0,
        }
      : null;

  return {
    ready,
    reasons,
    warnings,
    fingerprint,
    artwork,
    impact,
    clarifications: clars,
    clarificationsOutdated: loadedClars.isOutdated,
  };
}

export async function generateProjectRevisionBrief(params: {
  project: RevisionProject;
  signal?: AbortSignal;
}): Promise<StoredRevisionBrief> {
  const { project, signal } = params;

  const prereq = await checkRevisionBriefPrerequisites(project.id);
  if (
    !prereq.ready ||
    !prereq.fingerprint ||
    !prereq.artwork ||
    !prereq.impact
  ) {
    throw new Error(
      prereq.reasons[0] ||
        "Artwork Analysis and Change Impact Analysis must be completed first.",
    );
  }

  const inputs = await assetStorage.getProjectInputs(project.id);
  if (!inputs.specificationAsset) {
    throw new Error("Product Specification (Excel/PDF) is required.");
  }

  const changeRequestText = await resolveChangeRequestText({
    pastedText: inputs.changeRequestState.pastedText,
    primarySource: inputs.changeRequestState.primarySource,
    emailFile: inputs.changeRequestFile,
  });

  if (!changeRequestText.trim()) {
    throw new Error("Product Team Change Request text could not be resolved.");
  }

  const specification = await parseSpecificationAsset(inputs.specificationAsset);
  const loadedExisting = await revisionBriefStorage.loadProjectBriefs(
    project.id,
    prereq.fingerprint,
  );

  const nextVersionNumber =
    loadedExisting.history.length > 0
      ? Math.max(...loadedExisting.history.map((h) => h.versionNumber)) + 1
      : 1;
  const previousRevisionId = loadedExisting.history[0]?.revisionId ?? null;
  const currentVersionLabel =
    loadedExisting.activeBrief?.overview.proposed_version ||
    project.currentVersion ||
    "v1.0";

  const clarificationsPayload = (
    prereq.clarifications && !prereq.clarificationsOutdated
      ? prereq.clarifications.questions
      : []
  ).map((q) => ({
    id: q.id,
    category: q.category,
    question_title: q.question_title,
    question_text: q.question_text,
    status: q.status,
    is_critical: q.is_critical,
    answer_text: q.answer_text,
    answer_unavailable: q.answer_unavailable,
    reviewer_comment: q.reviewer_comment,
    related_element_id: q.related_element_id,
    related_finding_ids: q.related_finding_ids,
  }));

  const response = await fetch("/api/revision-brief", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      projectId: project.id,
      projectName: project.name,
      productName: project.productName,
      sku: project.sku,
      targetMarket: project.targetMarket,
      currentVersion: currentVersionLabel,
      changeRequestText,
      artworkElements: prereq.artwork.elements.map((el) => ({
        id: el.id,
        element_name: el.element_name,
        category: el.category,
        element_kind: el.element_kind,
        extracted_text: el.extracted_text,
        normalized_text: el.normalized_text,
        page_number: el.page_number,
        bounding_box: el.bounding_box,
        coordinate_source: el.coordinate_source,
        confidence: el.confidence,
        extraction_method: el.extraction_method,
        panel_name: el.panel_name,
        visual_description: el.visual_description,
      })),
      specification,
      findings: prereq.impact.findings.map((f) => ({
        id: f.id,
        element_id: f.element_id,
        element_name: f.element_name,
        artwork_panel: f.artwork_panel,
        current_value: f.current_value,
        requested_value: f.requested_value,
        updated_value: f.updated_value,
        change_type: f.change_type,
        dependency_category: f.dependency_category,
        email_quote: f.email_quote,
        spec_reference: f.spec_reference,
        ai_reasoning: f.ai_reasoning,
        confidence: f.confidence,
        requires_human_verification: f.requires_human_verification,
        human_decision: f.human_decision,
      })),
      conflicts: prereq.impact.conflicts.map((c) => ({
        id: c.id,
        title: c.title,
        description: c.description,
        email_says: c.email_says,
        artwork_says: c.artwork_says,
        specification_says: c.specification_says,
        severity: c.severity,
        clarification_question: c.clarification_question,
        related_finding_ids: c.related_finding_ids,
        human_status: c.human_status,
      })),
      missingInfo: prereq.impact.missingInfo.map((m) => ({
        id: m.id,
        title: m.title,
        question: m.question,
        why_needed: m.why_needed,
        affected_area: m.affected_area,
        related_request_id: m.related_request_id,
        related_finding_ids: m.related_finding_ids,
        human_status: m.human_status,
      })),
      clarifications: clarificationsPayload,
    }),
  });

  const json = (await response.json()) as {
    ok: boolean;
    data?: {
      proposed_version: string;
      revision_summary: string;
      reason_for_revision: string;
      executive_summary: string;
      instructions: RevisionChangeInstruction[];
      panel_groups: PanelRevisionGroup[];
      downstream_dependencies: BriefDownstreamDependency[];
      unresolved_items: BriefUnresolvedItem[];
      checklist: BriefChecklistItem[];
      modelUsed: string;
    };
    error?: { message?: string };
  };

  if (!response.ok || !json.ok || !json.data) {
    throw new Error(
      json.error?.message ||
        `Revision Brief generation failed (HTTP ${response.status}).`,
    );
  }

  const now = new Date().toISOString();
  const brief: StoredRevisionBrief = {
    revisionId: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    versionNumber: nextVersionNumber,
    versionLabel: `v${nextVersionNumber}.0`,
    projectId: project.id,
    previousRevisionId,
    sourceFingerprint: prereq.fingerprint,
    createdAt: now,
    updatedAt: now,
    modelUsed: json.data.modelUsed,
    isOutdated: false,
    overallStatus: "Draft",
    overview: {
      project_name: project.name,
      product_name: project.productName,
      sku: project.sku,
      target_market: project.targetMarket,
      current_version: project.currentVersion || "v1.0",
      proposed_version: json.data.proposed_version,
      revision_date: now.slice(0, 10),
      revision_summary: json.data.revision_summary,
      reason_for_revision: json.data.reason_for_revision,
      executive_summary: json.data.executive_summary,
    },
    instructions: json.data.instructions,
    panel_groups: json.data.panel_groups,
    downstream_dependencies: json.data.downstream_dependencies,
    unresolved_items: json.data.unresolved_items,
    checklist: json.data.checklist,
    approvalRecord: {
      reviewer_name: "",
      approved_by: null,
      approved_at: null,
      approval_note: "",
      decision_history: [
        {
          status: "Draft",
          actor: "PackChange AI Engine",
          note: `Generated Revision Brief v${nextVersionNumber}.0 (${json.data.instructions.length} instruction(s), ${json.data.unresolved_items.length} unresolved item(s)).`,
          timestamp: now,
        },
      ],
    },
  };

  await revisionBriefStorage.saveNewRevision(brief);
  return brief;
}

export async function applyItemDecision(params: {
  brief: StoredRevisionBrief;
  instructionId: string;
  nextStatus: RevisionItemStatus;
  editedProposedContent?: string;
  reviewerName: string;
  comment: string;
  clarifications?: ClarificationQuestion[];
  conflicts?: ImpactConflict[];
}): Promise<StoredRevisionBrief> {
  const {
    brief,
    instructionId,
    nextStatus,
    editedProposedContent,
    reviewerName,
    comment,
    clarifications = [],
    conflicts = [],
  } = params;

  if (brief.overallStatus === "Approved") {
    throw new Error(
      `Revision ${brief.versionLabel} is already Approved and locked. Generate or start a new draft version to make edits.`,
    );
  }

  const now = new Date().toISOString();
  const actor = reviewerName.trim() || "Packaging Reviewer";
  const clarById = new Map(clarifications.map((c) => [c.id, c]));

  const nextInstructions = brief.instructions.map((inst) => {
    if (inst.id !== instructionId) return inst;

    const nextProposed =
      editedProposedContent !== undefined
        ? editedProposedContent
        : inst.proposed_content;

    const hasOpenClar = inst.related_clarification_ids.some((cid) => {
      const c = clarById.get(cid);
      return c ? c.status !== "answered" : false;
    });
    const hasOpenHighConf = conflicts.some(
      (conf) =>
        conf.human_status !== "resolved" &&
        conf.severity === "high" &&
        inst.related_finding_id &&
        conf.related_finding_ids.includes(inst.related_finding_id),
    );
    const hasPlaceholder =
      /\[(PENDING|TBD|CLARIF|AWAITING|MISSING|TODO)/i.test(nextProposed) ||
      /^(tbd|pending|unknown)$/i.test(nextProposed.trim());

    const clearBlockedFlag =
      inst.is_blocked_or_unresolved &&
      nextStatus === "approved" &&
      !hasOpenClar &&
      !hasOpenHighConf &&
      !hasPlaceholder;

    const historyEntry = {
      previous_value: inst.proposed_content,
      new_value: nextProposed,
      status: nextStatus,
      comment: comment.trim(),
      reviewer: actor,
      timestamp: now,
    };

    return {
      ...inst,
      proposed_content: nextProposed,
      is_blocked_or_unresolved: clearBlockedFlag
        ? false
        : inst.is_blocked_or_unresolved,
      human_verification_status: clearBlockedFlag
        ? `Confirmed by ${actor}`
        : inst.human_verification_status,
      item_status: nextStatus,
      reviewer_comment: comment.trim(),
      reviewed_by: actor,
      reviewed_at: now,
      change_history: [...inst.change_history, historyEntry],
    };
  });

  const nextOverall = computeOverallBriefStatus(
    nextInstructions,
    brief.overallStatus,
  );

  const updated: StoredRevisionBrief = {
    ...brief,
    updatedAt: now,
    overallStatus: nextOverall,
    instructions: nextInstructions,
    approvalRecord: {
      ...brief.approvalRecord,
      reviewer_name: reviewerName.trim() || brief.approvalRecord.reviewer_name,
    },
  };

  await revisionBriefStorage.updateDraftRevision(updated);
  return updated;
}

export async function toggleBriefChecklistItem(params: {
  brief: StoredRevisionBrief;
  checklistId: string;
  completed: boolean;
}): Promise<StoredRevisionBrief> {
  const { brief, checklistId, completed } = params;
  if (brief.overallStatus === "Approved") {
    throw new Error(
      "Approved revision briefs are immutable. Create a new revision version first.",
    );
  }

  const updated: StoredRevisionBrief = {
    ...brief,
    updatedAt: new Date().toISOString(),
    checklist: brief.checklist.map((c) =>
      c.id === checklistId ? { ...c, completed } : c,
    ),
  };

  await revisionBriefStorage.updateDraftRevision(updated);
  return updated;
}

export async function applyOverallBriefDecision(params: {
  brief: StoredRevisionBrief;
  targetStatus: BriefOverallStatus;
  reviewerName: string;
  note: string;
  clarifications: ClarificationQuestion[];
  conflicts: ImpactConflict[];
}): Promise<StoredRevisionBrief> {
  const {
    brief,
    targetStatus,
    reviewerName,
    note,
    clarifications,
    conflicts,
  } = params;

  if (brief.overallStatus === "Approved") {
    throw new Error(
      `Revision ${brief.versionLabel} is already Approved and immutable.`,
    );
  }

  const actor = reviewerName.trim();
  if (!actor) {
    throw new Error(
      "Enter a Reviewer / Approver Name before recording an overall brief decision.",
    );
  }

  if (targetStatus === "Approved") {
    const eligibility = canApproveBrief(brief, clarifications, conflicts);
    if (!eligibility.canApprove) {
      throw new Error(eligibility.blockers[0]);
    }
  }

  const now = new Date().toISOString();
  const updated: StoredRevisionBrief = {
    ...brief,
    updatedAt: now,
    overallStatus: targetStatus,
    approvalRecord: {
      reviewer_name: actor,
      approved_by: targetStatus === "Approved" ? actor : null,
      approved_at: targetStatus === "Approved" ? now : null,
      approval_note: note.trim(),
      decision_history: [
        ...brief.approvalRecord.decision_history,
        {
          status: targetStatus,
          actor,
          note: note.trim() || `Brief marked as ${targetStatus}.`,
          timestamp: now,
        },
      ],
    },
  };

  await revisionBriefStorage.updateDraftRevision(updated);
  return updated;
}

export async function resolveBriefUnresolvedBlocker(params: {
  brief: StoredRevisionBrief;
  unresolvedId: string;
  reviewerName: string;
  clarifications: ClarificationQuestion[];
  conflicts: ImpactConflict[];
}): Promise<StoredRevisionBrief> {
  const { brief, unresolvedId, reviewerName, clarifications, conflicts } =
    params;

  if (brief.overallStatus === "Approved") {
    throw new Error(
      `Revision ${brief.versionLabel} is already Approved and immutable.`,
    );
  }

  const target = brief.unresolved_items.find((u) => u.id === unresolvedId);
  if (!target) return brief;

  const openClar = clarifications.find(
    (c) => c.id === target.source_ref && c.status !== "answered",
  );
  if (openClar) {
    throw new Error(
      `Resolve clarification ${openClar.id} in the Clarifications module before clearing this blocker.`,
    );
  }

  const openConf = conflicts.find(
    (c) => c.id === target.source_ref && c.human_status !== "resolved",
  );
  if (openConf) {
    throw new Error(
      `Resolve conflict ${openConf.id} in Change Impact Analysis before clearing this blocker.`,
    );
  }

  const now = new Date().toISOString();
  const actor = reviewerName.trim() || "Packaging Reviewer";
  const linkedInstIds = new Set(target.blocking_instruction_ids);

  const updated: StoredRevisionBrief = {
    ...brief,
    updatedAt: now,
    unresolved_items: brief.unresolved_items.filter(
      (u) => u.id !== unresolvedId,
    ),
    instructions: brief.instructions.map((inst) =>
      linkedInstIds.has(inst.id)
        ? {
            ...inst,
            is_blocked_or_unresolved: false,
            human_verification_status: `Blocker cleared by ${actor}`,
          }
        : inst,
    ),
    approvalRecord: {
      ...brief.approvalRecord,
      decision_history: [
        ...brief.approvalRecord.decision_history,
        {
          status: brief.overallStatus,
          actor,
          note: `Marked brief blocker ${target.id} (${target.title}) resolved.`,
          timestamp: now,
        },
      ],
    },
  };

  await revisionBriefStorage.updateDraftRevision(updated);
  return updated;
}

export async function createNewDraftVersionFromBrief(params: {
  sourceBrief: StoredRevisionBrief;
  latestFingerprint: RevisionBriefSourceFingerprint | null;
  history: StoredRevisionBrief[];
}): Promise<StoredRevisionBrief> {
  const { sourceBrief, latestFingerprint, history } = params;
  const nextVersionNumber =
    history.length > 0
      ? Math.max(...history.map((h) => h.versionNumber)) + 1
      : sourceBrief.versionNumber + 1;
  const now = new Date().toISOString();

  const cloned: StoredRevisionBrief = {
    ...sourceBrief,
    revisionId: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    versionNumber: nextVersionNumber,
    versionLabel: `v${nextVersionNumber}.0`,
    previousRevisionId: sourceBrief.revisionId,
    sourceFingerprint: latestFingerprint ?? sourceBrief.sourceFingerprint,
    createdAt: now,
    updatedAt: now,
    isOutdated: false,
    overallStatus: "Draft",
    instructions: sourceBrief.instructions.map((inst) => ({
      ...inst,
      item_status: "pending",
      reviewed_by: null,
      reviewed_at: null,
    })),
    approvalRecord: {
      reviewer_name: sourceBrief.approvalRecord.reviewer_name,
      approved_by: null,
      approved_at: null,
      approval_note: "",
      decision_history: [
        {
          status: "Draft",
          actor: sourceBrief.approvalRecord.reviewer_name || "Packaging Lead",
          note: `Branched draft v${nextVersionNumber}.0 from immutable ${sourceBrief.versionLabel}.`,
          timestamp: now,
        },
      ],
    },
  };

  await revisionBriefStorage.saveNewRevision(cloned);
  return cloned;
}
