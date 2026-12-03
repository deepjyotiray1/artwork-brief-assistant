import type { z } from "zod";
import type {
  GenerateRevisionBriefRequestSchema,
  GeminiRevisionBriefResponse,
} from "@/lib/revision-brief-schemas";
import type {
  BriefChecklistItem,
  BriefDownstreamDependency,
  BriefUnresolvedItem,
  PanelRevisionGroup,
  RevisionChangeInstruction,
} from "@/lib/revision-brief-types";

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0.5;
  return Math.min(1, Math.max(0, val));
}

export function normalizeRevisionBriefResult(params: {
  gemini: GeminiRevisionBriefResponse;
  request: z.infer<typeof GenerateRevisionBriefRequestSchema>;
}): {
  instructions: RevisionChangeInstruction[];
  panel_groups: PanelRevisionGroup[];
  downstream_dependencies: BriefDownstreamDependency[];
  unresolved_items: BriefUnresolvedItem[];
  checklist: BriefChecklistItem[];
} {
  const { gemini, request } = params;

  const elementById = new Map(
    request.artworkElements.map((el) => [el.id, el]),
  );
  const findingById = new Map(request.findings.map((f) => [f.id, f]));
  const clarificationById = new Map(
    request.clarifications.map((c) => [c.id, c]),
  );

  // Deduplicate instructions by element + action + proposed content
  const seenKeys = new Set<string>();
  const idRemap = new Map<string, string>();
  const instructions: RevisionChangeInstruction[] = [];

  for (const raw of gemini.instructions) {
    const matchedEl =
      raw.element_id && elementById.has(raw.element_id)
        ? elementById.get(raw.element_id)!
        : null;
    const matchedFinding =
      raw.related_finding_id && findingById.has(raw.related_finding_id)
        ? findingById.get(raw.related_finding_id)!
        : null;

    // Never turn an explicitly rejected finding into an active instruction unless overridden
    if (matchedFinding && matchedFinding.human_decision === "rejected") {
      continue;
    }

    const resolvedElementId = matchedEl
      ? matchedEl.id
      : (matchedFinding?.element_id ?? null);
    const linkedEl =
      (resolvedElementId ? elementById.get(resolvedElementId) : null) ??
      matchedEl;

    const validClarIds = raw.related_clarification_ids.filter((cid) =>
      clarificationById.has(cid),
    );

    const hasUnresolvedLinkedClarification = validClarIds.some((cid) => {
      const clar = clarificationById.get(cid);
      return clar ? clar.status !== "answered" : false;
    });

    const isPlaceholderCopy =
      /\[(PENDING|TBD|CLARIF|AWAITING|MISSING|TODO)/i.test(raw.proposed_content) ||
      /^(tbd|pending|unknown)$/i.test(raw.proposed_content.trim());

    const hasResolvedClarificationsOnly =
      validClarIds.length > 0 && !hasUnresolvedLinkedClarification;
    const findingExplicitlyApproved =
      matchedFinding !== null &&
      matchedFinding.human_decision !== "needs_clarification";

    const dedupKey = [
      resolvedElementId ?? raw.element_name.toLowerCase().trim(),
      raw.exact_action.toLowerCase().replace(/\s+/g, " ").trim(),
      raw.proposed_content.toLowerCase().replace(/\s+/g, " ").trim(),
    ].join("::");

    if (seenKeys.has(dedupKey)) {
      continue;
    }
    seenKeys.add(dedupKey);

    const stableId = `REV-CHG-${String(instructions.length + 1).padStart(3, "0")}`;
    idRemap.set(raw.id, stableId);

    const currentContent = linkedEl
      ? linkedEl.extracted_text.trim() || linkedEl.visual_description
      : matchedFinding?.current_value || raw.current_content;

    const blockedOrUnresolved =
      hasUnresolvedLinkedClarification ||
      matchedFinding?.human_decision === "needs_clarification" ||
      isPlaceholderCopy ||
      (raw.is_blocked_or_unresolved &&
        !hasResolvedClarificationsOnly &&
        !findingExplicitlyApproved);

    instructions.push({
      id: stableId,
      element_id: linkedEl?.id ?? null,
      element_name: linkedEl?.element_name ?? raw.element_name,
      artwork_panel:
        linkedEl?.panel_name ??
        matchedFinding?.artwork_panel ??
        raw.artwork_panel,
      page_number: linkedEl?.page_number ?? null,
      bounding_box: linkedEl?.bounding_box ?? null,
      current_content: currentContent,
      proposed_content: raw.proposed_content,
      original_ai_proposed_content: raw.proposed_content,
      exact_action: raw.exact_action,
      change_category: raw.change_category,
      instruction_source: raw.instruction_source,
      supporting_evidence: raw.supporting_evidence,
      related_finding_id: matchedFinding?.id ?? null,
      related_clarification_ids: validClarIds,
      confidence: clamp01(raw.confidence),
      human_verification_status: blockedOrUnresolved
        ? "Requires Verification / Clarification"
        : raw.human_verification_status || "Pending Brief Sign-Off",
      is_blocked_or_unresolved: blockedOrUnresolved,
      // Never auto-approve AI suggestions
      item_status: "pending",
      reviewer_comment: "",
      reviewed_by: null,
      reviewed_at: null,
      change_history: [],
    });
  }

  // Group instructions deterministically by packaging panel
  const panelMap = new Map<string, string[]>();
  for (const inst of instructions) {
    const panelName = inst.artwork_panel.trim() || "Unspecified Panel";
    const list = panelMap.get(panelName) ?? [];
    list.push(inst.id);
    panelMap.set(panelName, list);
  }

  const PANEL_ORDER = [
    "Front Panel",
    "Back Panel",
    "Left Panel",
    "Right Panel",
    "Side Gusset",
    "Top Panel",
    "Top Flap",
    "Bottom Panel",
    "Bottom Flap",
  ];

  const sortedPanelNames = Array.from(panelMap.keys()).sort((a, b) => {
    const idxA = PANEL_ORDER.findIndex((p) =>
      a.toLowerCase().includes(p.toLowerCase().split(" ")[0]),
    );
    const idxB = PANEL_ORDER.findIndex((p) =>
      b.toLowerCase().includes(p.toLowerCase().split(" ")[0]),
    );
    if (idxA >= 0 && idxB >= 0) return idxA - idxB;
    if (idxA >= 0) return -1;
    if (idxB >= 0) return 1;
    return a.localeCompare(b);
  });

  const panel_groups: PanelRevisionGroup[] = sortedPanelNames.map(
    (panel_name) => {
      const ids = panelMap.get(panel_name) ?? [];
      return {
        panel_name,
        instruction_ids: ids,
        summary: `${ids.length} revision instruction${ids.length === 1 ? "" : "s"} assigned to ${panel_name}.`,
      };
    },
  );

  // Remap downstream dependencies
  const validInstIds = new Set(instructions.map((i) => i.id));
  const downstream_dependencies: BriefDownstreamDependency[] =
    gemini.downstream_dependencies.map((dep, idx) => ({
      id: `DEP-${String(idx + 1).padStart(3, "0")}`,
      area: dep.area,
      description: dep.description,
      related_instruction_ids: dep.related_instruction_ids
        .map((id) => idRemap.get(id) ?? id)
        .filter((id) => validInstIds.has(id)),
      status: dep.status,
      notes: dep.notes,
    }));

  // Deterministically merge AI-reported unresolved items with any actual unresolved clarifications & conflicts
  const seenUnresolved = new Set<string>();
  const unresolved_items: BriefUnresolvedItem[] = [];

  const pushUnresolved = (item: Omit<BriefUnresolvedItem, "id">) => {
    const key = `${item.kind}::${item.source_ref || item.title.toLowerCase()}`;
    if (seenUnresolved.has(key)) return;
    seenUnresolved.add(key);
    unresolved_items.push({
      ...item,
      id: `UNR-${String(unresolved_items.length + 1).padStart(3, "0")}`,
    });
  };

  for (const clar of request.clarifications) {
    if (clar.status !== "answered") {
      const blockingIds = instructions
        .filter(
          (i) =>
            i.related_clarification_ids.includes(clar.id) ||
            (i.related_finding_id &&
              clar.related_finding_ids.includes(i.related_finding_id)),
        )
        .map((i) => i.id);

      pushUnresolved({
        kind: "clarification",
        title: clar.question_title,
        description: `${clar.question_text} (Status: ${clar.status})`,
        blocking_instruction_ids: blockingIds,
        severity: clar.is_critical ? "critical" : "warning",
        source_ref: clar.id,
      });
    }
  }

  for (const conflict of request.conflicts) {
    if (conflict.human_status !== "resolved") {
      const blockingIds = instructions
        .filter(
          (i) =>
            i.related_finding_id &&
            conflict.related_finding_ids.includes(i.related_finding_id),
        )
        .map((i) => i.id);

      pushUnresolved({
        kind: "conflict",
        title: conflict.title,
        description: conflict.clarification_question || conflict.description,
        blocking_instruction_ids: blockingIds,
        severity: conflict.severity === "high" ? "critical" : "warning",
        source_ref: conflict.id,
      });
    }
  }

  const conflictById = new Map(request.conflicts.map((c) => [c.id, c]));
  const blockedInstIds = new Set(
    instructions.filter((i) => i.is_blocked_or_unresolved).map((i) => i.id),
  );

  for (const rawU of gemini.unresolved_items) {
    const linkedClar = rawU.source_ref
      ? clarificationById.get(rawU.source_ref)
      : undefined;
    const linkedConf = rawU.source_ref
      ? conflictById.get(rawU.source_ref)
      : undefined;
    if (linkedClar && linkedClar.status === "answered") continue;
    if (linkedConf && linkedConf.human_status === "resolved") continue;

    const remappedBlockingIds = rawU.blocking_instruction_ids
      .map((id) => idRemap.get(id) ?? id)
      .filter((id) => validInstIds.has(id));
    const hasBlockedInst = remappedBlockingIds.some((id) =>
      blockedInstIds.has(id),
    );

    pushUnresolved({
      kind: rawU.kind,
      title: rawU.title,
      description: rawU.description,
      blocking_instruction_ids: remappedBlockingIds,
      severity:
        rawU.severity === "critical" &&
        !hasBlockedInst &&
        rawU.kind !== "clarification" &&
        rawU.kind !== "conflict"
          ? "warning"
          : rawU.severity,
      source_ref: rawU.source_ref,
    });
  }

  const checklist: BriefChecklistItem[] = gemini.checklist.map((c, idx) => ({
    id: `CHK-${String(idx + 1).padStart(3, "0")}`,
    label: c.label,
    role: c.role,
    completed: false,
  }));

  return {
    instructions,
    panel_groups,
    downstream_dependencies,
    unresolved_items,
    checklist,
  };
}
