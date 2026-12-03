import type { z } from "zod";
import type {
  ConflictForClarificationSchema,
  FindingForClarificationSchema,
  GeminiGenerateClarificationsResponse,
  MissingInfoForClarificationSchema,
} from "@/lib/clarifications-schemas";
import type { ClarificationQuestion } from "@/lib/clarifications-types";
import type { ArtworkElementForImpactSchema } from "@/lib/change-impact-schemas";

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0.5;
  return Math.min(1, Math.max(0, val));
}

/**
 * Normalizes, deduplicates, validates IDs/dependencies, and assigns
 * deterministic initial statuses (Pending vs. Blocked) to generated questions.
 */
export function normalizeGeneratedClarifications(params: {
  gemini: GeminiGenerateClarificationsResponse;
  artworkElements: z.infer<typeof ArtworkElementForImpactSchema>[];
  findings: z.infer<typeof FindingForClarificationSchema>[];
  conflicts: z.infer<typeof ConflictForClarificationSchema>[];
  missingInfo: z.infer<typeof MissingInfoForClarificationSchema>[];
}): {
  questions: ClarificationQuestion[];
  autoResolvedNotes: string[];
} {
  const { gemini, artworkElements, findings, conflicts, missingInfo } = params;

  const elementById = new Map(artworkElements.map((e) => [e.id, e]));
  const findingIdSet = new Set(findings.map((f) => f.id));
  const conflictIdSet = new Set(conflicts.map((c) => c.id));
  const missingIdSet = new Set(missingInfo.map((m) => m.id));

  const seenSignatures = new Set<string>();
  const idRemap = new Map<string, string>();
  const nowIso = new Date().toISOString();
  const questions: ClarificationQuestion[] = [];

  for (const raw of gemini.questions) {
    const validFindingIds = raw.related_finding_ids.filter((id) =>
      findingIdSet.has(id),
    );
    const sig = [
      raw.category,
      raw.question_title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(),
      validFindingIds.slice().sort().join(","),
    ].join("::");

    if (seenSignatures.has(sig)) {
      continue;
    }
    seenSignatures.add(sig);

    const stableId = `CLR-${String(questions.length + 1).padStart(3, "0")}`;
    idRemap.set(raw.id, stableId);

    const matchedEl =
      raw.related_element_id && elementById.has(raw.related_element_id)
        ? elementById.get(raw.related_element_id)!
        : null;

    const cleanSuggested =
      raw.suggested_answer && raw.suggested_answer.trim().length > 0
        ? raw.suggested_answer.trim()
        : null;

    questions.push({
      id: stableId,
      category: raw.category,
      question_title: raw.question_title.trim(),
      question_text: raw.question_text.trim(),
      why_required: raw.why_required.trim(),
      supporting_instruction: raw.supporting_instruction.trim(),
      related_element_id: matchedEl ? matchedEl.id : null,
      related_element_name:
        matchedEl?.element_name ?? raw.related_element_name ?? null,
      related_finding_ids: validFindingIds,
      related_conflict_ids: raw.related_conflict_ids.filter((id) =>
        conflictIdSet.has(id),
      ),
      related_missing_info_ids: raw.related_missing_info_ids.filter((id) =>
        missingIdSet.has(id),
      ),
      depends_on_question_ids: raw.depends_on_question_ids,
      current_known_value:
        matchedEl?.extracted_text.trim() || raw.current_known_value || null,
      suggested_answer: cleanSuggested,
      suggested_answer_options: raw.suggested_answer_options
        .map((o) => o.trim())
        .filter(Boolean),
      suggested_answer_status: cleanSuggested ? "pending" : "none",
      confidence: clamp01(raw.confidence),
      evidence_source: raw.evidence_source.trim(),
      is_critical: raw.is_critical,
      status: "pending",
      answer_text: "",
      answer_unavailable: false,
      reviewer_comment: "",
      validation_result: null,
      previous_answers: [],
      resolved_at: null,
      updated_at: nowIso,
    });
  }

  // Remap dependency IDs safely and strip self-references / invalid IDs
  const validIds = new Set(questions.map((q) => q.id));
  const finalQuestions: ClarificationQuestion[] = questions.map((q) => {
    const deps = Array.from(
      new Set(
        q.depends_on_question_ids
          .map((d) => idRemap.get(d) ?? d)
          .filter((d) => validIds.has(d) && d !== q.id),
      ),
    );
    return {
      ...q,
      depends_on_question_ids: deps,
      status: deps.length > 0 ? "blocked" : "pending",
    };
  });

  return {
    questions: finalQuestions,
    autoResolvedNotes: gemini.auto_resolved_notes
      .map((n) => n.trim())
      .filter(Boolean),
  };
}
