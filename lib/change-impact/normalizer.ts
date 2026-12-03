import type {
  ArtworkElementForImpactSchema,
  GeminiChangeImpactResponse,
} from "@/lib/change-impact-schemas";
import type {
  ChangeImpactFinding,
  ChangeImpactSummary,
  ImpactConflict,
  ImpactMissingInfo,
  ParsedChangeRequestItem,
} from "@/lib/change-impact-types";
import type { z } from "zod";

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0.5;
  return Math.min(1, Math.max(0, val));
}

export function normalizeChangeImpactResult(params: {
  gemini: GeminiChangeImpactResponse;
  parsedRequests: ParsedChangeRequestItem[];
  artworkElements: z.infer<typeof ArtworkElementForImpactSchema>[];
}): {
  findings: ChangeImpactFinding[];
  conflicts: ImpactConflict[];
  missingInfo: ImpactMissingInfo[];
  summary: ChangeImpactSummary;
} {
  const { gemini, parsedRequests, artworkElements } = params;

  const elementById = new Map(artworkElements.map((el) => [el.id, el]));
  const requestById = new Map(parsedRequests.map((req) => [req.id, req]));

  const seenKeys = new Set<string>();
  const idRemap = new Map<string, string>();
  const findings: ChangeImpactFinding[] = [];

  for (let i = 0; i < gemini.findings.length; i++) {
    const raw = gemini.findings[i];
    const matchedEl =
      raw.element_id && elementById.has(raw.element_id)
        ? elementById.get(raw.element_id)!
        : null;

    const resolvedElementId = matchedEl ? matchedEl.id : null;
    const dedupKey = [
      resolvedElementId ?? raw.element_name.toLowerCase().trim(),
      raw.change_type,
      raw.parent_request_id ?? "",
      raw.requested_value.toLowerCase().replace(/\s+/g, " ").trim(),
    ].join("::");

    if (seenKeys.has(dedupKey)) {
      continue;
    }
    seenKeys.add(dedupKey);

    const stableId = `IMP-${String(findings.length + 1).padStart(3, "0")}`;
    idRemap.set(raw.id, stableId);

    const matchedReq =
      raw.parent_request_id && requestById.has(raw.parent_request_id)
        ? requestById.get(raw.parent_request_id)!
        : null;

    const currentValue = matchedEl
      ? matchedEl.extracted_text.trim() || matchedEl.visual_description
      : raw.current_value || "Not located in extracted artwork";

    const confidence = clamp01(raw.confidence);
    const requiresReview =
      raw.requires_human_verification ||
      raw.change_type !== "direct" ||
      !matchedEl ||
      confidence < 0.75;

    findings.push({
      id: stableId,
      element_id: resolvedElementId,
      element_name: matchedEl?.element_name ?? raw.element_name,
      artwork_panel: matchedEl?.panel_name ?? raw.artwork_panel,
      page_number: matchedEl?.page_number ?? null,
      bounding_box: matchedEl?.bounding_box ?? null,
      detection_source: matchedEl
        ? matchedEl.coordinate_source
        : "NOT_FOUND",
      current_value: currentValue,
      requested_value: raw.requested_value,
      change_type: raw.change_type,
      dependency_category: raw.dependency_category,
      parent_request_id: matchedReq?.id ?? raw.parent_request_id,
      parent_finding_id: raw.parent_finding_id,
      email_quote: raw.email_quote || matchedReq?.email_quote || "",
      spec_reference: raw.spec_reference || "Not referenced in specification",
      ai_reasoning: raw.ai_reasoning,
      evidence: raw.evidence || raw.ai_reasoning,
      confidence,
      requires_human_verification: requiresReview,
      // Always start as pending — never auto-approve AI suggestions
      human_decision: "pending",
      previous_ai_suggestion: raw.requested_value,
      updated_value: raw.requested_value,
      reviewer_note: "",
      reviewed_at: null,
    });
  }

  // Remap parent_finding_id to stable sequential IMP-xxx IDs
  const validFindingIds = new Set(findings.map((f) => f.id));
  const remappedFindings = findings.map((f) => {
    const mappedParent = f.parent_finding_id
      ? (idRemap.get(f.parent_finding_id) ??
        (validFindingIds.has(f.parent_finding_id)
          ? f.parent_finding_id
          : null))
      : null;
    return {
      ...f,
      parent_finding_id: mappedParent !== f.id ? mappedParent : null,
    };
  });

  // Deduplicate conflicts
  const seenConflicts = new Set<string>();
  const conflicts: ImpactConflict[] = [];
  for (const c of gemini.conflicts) {
    const key = `${c.title.toLowerCase().trim()}::${c.email_says.toLowerCase().trim()}`;
    if (seenConflicts.has(key)) continue;
    seenConflicts.add(key);

    conflicts.push({
      id: `CONF-${String(conflicts.length + 1).padStart(3, "0")}`,
      title: c.title,
      description: c.description,
      email_says: c.email_says,
      artwork_says: c.artwork_says,
      specification_says: c.specification_says,
      severity: c.severity,
      clarification_question: c.clarification_question,
      related_finding_ids: c.related_finding_ids
        .map((fid) => idRemap.get(fid) ?? fid)
        .filter((fid) => validFindingIds.has(fid)),
      human_status: "unresolved",
      resolution_note: "",
      resolved_at: null,
    });
  }

  // Deduplicate missing info items
  const seenMissing = new Set<string>();
  const missingInfo: ImpactMissingInfo[] = [];
  for (const m of gemini.missing_info) {
    const key = m.question.toLowerCase().replace(/\s+/g, " ").trim();
    if (seenMissing.has(key)) continue;
    seenMissing.add(key);

    missingInfo.push({
      id: `MISS-${String(missingInfo.length + 1).padStart(3, "0")}`,
      title: m.title,
      question: m.question,
      why_needed: m.why_needed,
      affected_area: m.affected_area,
      related_request_id:
        m.related_request_id && requestById.has(m.related_request_id)
          ? m.related_request_id
          : null,
      related_finding_ids: m.related_finding_ids
        .map((fid) => idRemap.get(fid) ?? fid)
        .filter((fid) => validFindingIds.has(fid)),
      human_status: "open",
      user_answer: "",
      answered_at: null,
    });
  }

  const summary: ChangeImpactSummary = {
    overview: gemini.overview,
    direct_changes_count: remappedFindings.filter(
      (f) => f.change_type === "direct",
    ).length,
    implied_changes_count: remappedFindings.filter(
      (f) => f.change_type === "implied",
    ).length,
    conflicts_count: conflicts.length,
    missing_info_count: missingInfo.length,
    human_review_required_count: remappedFindings.filter(
      (f) =>
        f.requires_human_verification || f.human_decision === "needs_clarification",
    ).length,
  };

  return {
    findings: remappedFindings,
    conflicts,
    missingInfo,
    summary,
  };
}
