"use client";

import { artworkAnalysisStorage } from "@/lib/analysis-storage";
import { assetStorage } from "@/lib/asset-storage";
import { buildCurrentImpactFingerprint } from "@/lib/change-impact-runner";
import { changeImpactStorage } from "@/lib/change-impact-storage";
import type { StoredChangeImpactAnalysis } from "@/lib/change-impact-types";
import {
  clarificationsStorage,
  computeClarificationsSummary,
  recalculateClarificationStatuses,
} from "@/lib/clarifications-storage";
import { runDeterministicAnswerChecks } from "@/lib/clarifications/validator-helpers";
import type {
  AnswerValidationReport,
  ClarificationQuestion,
  StoredClarificationsState,
} from "@/lib/clarifications-types";
import type { RevisionProject } from "@/lib/projects";

export interface ClarificationPrereqCheck {
  ready: boolean;
  reasons: string[];
  impact: StoredChangeImpactAnalysis | null;
}

export async function checkClarificationsPrerequisites(
  projectId: string,
): Promise<ClarificationPrereqCheck> {
  const fpCheck = await buildCurrentImpactFingerprint(projectId);
  const loadedImpact = await changeImpactStorage.loadForProject(
    projectId,
    fpCheck.fingerprint,
  );

  const reasons: string[] = [...fpCheck.missingReasons];
  if (
    fpCheck.ready &&
    (!loadedImpact.analysis ||
      loadedImpact.analysis.status !== "completed" ||
      loadedImpact.isOutdated)
  ) {
    reasons.push(
      "Run Change Impact Analysis (Stage 4) on the current inputs before generating clarifications.",
    );
  }

  return {
    ready:
      reasons.length === 0 &&
      Boolean(loadedImpact.analysis) &&
      !loadedImpact.isOutdated,
    reasons,
    impact: loadedImpact.analysis,
  };
}

export async function generateProjectClarifications(params: {
  project: RevisionProject;
  signal?: AbortSignal;
}): Promise<StoredClarificationsState> {
  const { project, signal } = params;

  const inputs = await assetStorage.getProjectInputs(project.id);
  const loadedArtwork = await artworkAnalysisStorage.loadForProject(
    project.id,
    inputs.artworkAsset,
  );
  const prereq = await checkClarificationsPrerequisites(project.id);

  if (!prereq.ready || !prereq.impact || !loadedArtwork.analysis) {
    throw new Error(
      prereq.reasons[0] ||
        "Complete Artwork Intelligence and Change Impact Analysis first.",
    );
  }

  const impact = prereq.impact;

  // Preserve any existing approved/manual user answers before regenerating
  const existingLoaded = await clarificationsStorage.loadForProject(
    project.id,
    impact.impactId,
    impact.analyzedAt,
    false,
  );
  const prevByTopic = new Map<string, ClarificationQuestion>();
  for (const prevQ of existingLoaded.state?.questions ?? []) {
    if (prevQ.answer_text.trim() || prevQ.answer_unavailable || prevQ.previous_answers.length > 0) {
      prevByTopic.set(
        `${prevQ.category}::${prevQ.question_title.toLowerCase().trim()}`,
        prevQ,
      );
    }
  }

  const response = await fetch("/api/clarifications/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      projectId: project.id,
      productName: project.productName,
      sku: project.sku,
      targetMarket: project.targetMarket,
      changeRequestText: impact.changeRequestTextUsed,
      artworkElements: loadedArtwork.analysis.elements.map((el) => ({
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
      specification: impact.specificationSummary,
      findings: impact.findings.map((f) => ({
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
      conflicts: impact.conflicts.map((c) => ({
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
      missingInfo: impact.missingInfo.map((m) => ({
        id: m.id,
        title: m.title,
        question: m.question,
        why_needed: m.why_needed,
        affected_area: m.affected_area,
        related_request_id: m.related_request_id,
        related_finding_ids: m.related_finding_ids,
        human_status: m.human_status,
      })),
    }),
  });

  const json = (await response.json()) as {
    ok: boolean;
    data?: {
      questions: ClarificationQuestion[];
      autoResolvedNotes: string[];
      modelUsed: string;
    };
    error?: { message?: string };
  };

  if (!response.ok || !json.ok || !json.data) {
    throw new Error(
      json.error?.message ||
        `Failed to generate clarifications (HTTP ${response.status}).`,
    );
  }

  // Merge preserved user answers if any matching question already had human input
  const mergedQuestions = json.data.questions.map((q) => {
    const key = `${q.category}::${q.question_title.toLowerCase().trim()}`;
    const prev = prevByTopic.get(key);
    if (!prev) return q;
    return {
      ...q,
      status: prev.status,
      answer_text: prev.answer_text,
      answer_unavailable: prev.answer_unavailable,
      reviewer_comment: prev.reviewer_comment,
      suggested_answer_status: prev.suggested_answer_status,
      validation_result: prev.validation_result,
      previous_answers: prev.previous_answers,
      resolved_at: prev.resolved_at,
    };
  });

  const recalculated = recalculateClarificationStatuses(mergedQuestions);
  const state: StoredClarificationsState = {
    clarificationId: `clrs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    projectId: project.id,
    sourceImpactId: impact.impactId,
    sourceImpactAnalyzedAt: impact.analyzedAt,
    generatedAt: new Date().toISOString(),
    status: "completed",
    questions: recalculated,
    autoResolvedNotes: json.data.autoResolvedNotes,
    summary: computeClarificationsSummary(recalculated),
    modelUsed: json.data.modelUsed,
  };

  await clarificationsStorage.saveState(state);
  return state;
}

export async function submitAndValidateClarificationAnswer(params: {
  projectId: string;
  question: ClarificationQuestion;
  submittedAnswer: string;
  answerUnavailable: boolean;
  reviewerComment: string;
  answerSource: "manual" | "ai_suggestion" | "unavailable";
  allQuestions: ClarificationQuestion[];
  impact: StoredChangeImpactAnalysis;
  testMode?: boolean;
}): Promise<{
  updatedClarifications: StoredClarificationsState | null;
  updatedImpact: StoredChangeImpactAnalysis | null;
  validationWarning?: string;
}> {
  const {
    projectId,
    question,
    submittedAnswer,
    answerUnavailable,
    reviewerComment,
    answerSource,
    allQuestions,
    impact,
    testMode = false,
  } = params;

  const confirmedOthers = allQuestions
    .filter((q) => q.id !== question.id && q.status === "answered")
    .map((q) => ({
      id: q.id,
      title: q.question_title,
      answer: q.answer_text,
    }));

  const relatedFindings = impact.findings.filter((f) =>
    question.related_finding_ids.includes(f.id),
  );

  let validationReport: AnswerValidationReport;
  let suggestedFindingUpdates: {
    finding_id: string;
    proposed_value: string;
    reasoning: string;
  }[] = [];
  let validationWarning: string | undefined;

  try {
    const res = await fetch("/api/clarifications/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId,
        question: {
          id: question.id,
          category: question.category,
          question_title: question.question_title,
          question_text: question.question_text,
          related_element_id: question.related_element_id,
          related_element_name: question.related_element_name,
          related_finding_ids: question.related_finding_ids,
          current_known_value: question.current_known_value,
          supporting_instruction: question.supporting_instruction,
        },
        submittedAnswer,
        answerUnavailable,
        testMode,
        changeRequestText: impact.changeRequestTextUsed,
        specification: impact.specificationSummary,
        confirmedOtherAnswers: confirmedOthers,
        relatedFindings: relatedFindings.map((f) => ({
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
      }),
    });

    const json = (await res.json()) as {
      ok: boolean;
      data?: {
        validation: AnswerValidationReport;
        suggested_finding_updates: {
          finding_id: string;
          proposed_value: string;
          reasoning: string;
        }[];
      };
      error?: { message?: string };
    };

    if (!res.ok || !json.ok || !json.data) {
      throw new Error(
        json.error?.message || `Validation API failed (HTTP ${res.status}).`,
      );
    }

    validationReport = json.data.validation;
    suggestedFindingUpdates = json.data.suggested_finding_updates;
  } catch (err) {
    // Graceful fallback: persist user answer + deterministic checks without losing input
    const deterministic = runDeterministicAnswerChecks({
      category: question.category,
      questionText: question.question_text,
      submittedAnswer,
      answerUnavailable,
    });
    validationWarning =
      err instanceof Error
        ? `Answer saved locally; AI cross-check unavailable (${err.message}).`
        : "Answer saved locally; AI cross-check unavailable.";
    validationReport = {
      validated_at: new Date().toISOString(),
      is_consistent: !deterministic.hasHardWarning,
      recommended_status: "needs_review",
      spec_comparison: "AI cross-check skipped due to transient API error.",
      request_comparison: "Saved locally; re-validate when API is available.",
      contradictions: [],
      regulatory_flags: [],
      format_checks: deterministic.formatChecks,
      summary: validationWarning,
    };
  }

  const nowIso = new Date().toISOString();
  const nextStatus = answerUnavailable
    ? ("needs_review" as const)
    : validationReport.recommended_status;

  // Update clarification question in IndexedDB (also recalculates blocked dependents)
  const updatedClarifications = await clarificationsStorage.updateQuestions(
    projectId,
    (questions) =>
      questions.map((q) => {
        if (q.id !== question.id) return q;

        const nextHistory = [...q.previous_answers];
        if (q.answer_text.trim() || q.answer_unavailable) {
          nextHistory.push({
            answer: q.answer_unavailable ? "[Unavailable]" : q.answer_text,
            status: q.status,
            comment: q.reviewer_comment,
            timestamp: q.updated_at,
            source:
              q.answer_unavailable
                ? "unavailable"
                : q.suggested_answer_status === "approved"
                  ? "ai_suggestion"
                  : "manual",
          });
        }

        return {
          ...q,
          answer_text: answerUnavailable ? "" : submittedAnswer.trim(),
          answer_unavailable: answerUnavailable,
          reviewer_comment: reviewerComment,
          suggested_answer_status:
            answerSource === "ai_suggestion"
              ? "approved"
              : q.suggested_answer_status,
          validation_result: validationReport,
          status: nextStatus,
          previous_answers: nextHistory,
          resolved_at: nextStatus === "answered" ? nowIso : null,
          updated_at: nowIso,
        };
      }),
  );

  // Propagate resolved clarification into linked Change Impact findings (preserving AI history)
  let updatedImpact: StoredChangeImpactAnalysis | null = null;
  for (const fid of question.related_finding_ids) {
    const aiPatch = suggestedFindingUpdates.find((u) => u.finding_id === fid);
    const resolvedValue = answerUnavailable
      ? undefined
      : aiPatch?.proposed_value || submittedAnswer.trim();

    updatedImpact = await changeImpactStorage.updateFindingDecision({
      projectId,
      findingId: fid,
      decision:
        nextStatus === "answered" ? "edited" : "needs_clarification",
      ...(resolvedValue !== undefined ? { updatedValue: resolvedValue } : {}),
      reviewerNote: answerUnavailable
        ? `Clarification ${question.id}: marked unavailable.`
        : `Resolved via ${question.id}${aiPatch?.reasoning ? ` — ${aiPatch.reasoning}` : ""}`,
    });
  }

  return {
    updatedClarifications,
    updatedImpact,
    validationWarning,
  };
}

/**
 * Allows an authorized reviewer or tester to explicitly accept a non-empty
 * answer that was flagged `needs_review` (preserving a visible audit note).
 */
export async function acceptClarificationOverride(params: {
  projectId: string;
  question: ClarificationQuestion;
  comment?: string;
}): Promise<{
  updatedClarifications: StoredClarificationsState | null;
  updatedImpact: StoredChangeImpactAnalysis | null;
}> {
  const { projectId, question, comment } = params;
  if (question.answer_unavailable || !question.answer_text.trim()) {
    throw new Error(
      "Enter a concrete answer before accepting a reviewer/test override.",
    );
  }

  const nowIso = new Date().toISOString();
  const noteSuffix = comment?.trim() || "Accepted via Reviewer / Test Override (NOT FOR PRODUCTION).";

  const updatedClarifications = await clarificationsStorage.updateQuestions(
    projectId,
    (questions) =>
      questions.map((q) => {
        if (q.id !== question.id) return q;
        return {
          ...q,
          status: "answered",
          resolved_at: nowIso,
          updated_at: nowIso,
          reviewer_comment: q.reviewer_comment
            ? `${q.reviewer_comment} | ${noteSuffix}`
            : noteSuffix,
          validation_result: q.validation_result
            ? {
                ...q.validation_result,
                is_consistent: true,
                recommended_status: "answered",
                summary: `Override accepted (${noteSuffix})`,
              }
            : {
                validated_at: nowIso,
                is_consistent: true,
                recommended_status: "answered",
                spec_comparison: "Override accepted by reviewer.",
                request_comparison: "Override accepted by reviewer.",
                contradictions: [],
                regulatory_flags: [noteSuffix],
                format_checks: [],
                summary: `Override accepted (${noteSuffix})`,
              },
        };
      }),
  );

  let updatedImpact: StoredChangeImpactAnalysis | null = null;
  for (const fid of question.related_finding_ids) {
    updatedImpact = await changeImpactStorage.updateFindingDecision({
      projectId,
      findingId: fid,
      decision: "edited",
      updatedValue: question.answer_text.trim(),
      reviewerNote: `Resolved via ${question.id} (${noteSuffix})`,
    });
  }

  return {
    updatedClarifications,
    updatedImpact,
  };
}
