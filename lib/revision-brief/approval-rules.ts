import type {
  BriefOverallStatus,
  RevisionBriefSourceFingerprint,
  RevisionChangeInstruction,
  StoredRevisionBrief,
} from "@/lib/revision-brief-types";

export interface BriefApprovalEligibility {
  canApprove: boolean;
  blockers: string[];
  warnings: string[];
}

export interface ClarificationCheckInput {
  id: string;
  question_title: string;
  status: string;
  is_critical: boolean;
  related_finding_ids?: string[];
}

export interface ConflictCheckInput {
  id: string;
  title: string;
  severity: string;
  human_status: string;
  related_finding_ids?: string[];
}

export function fingerprintsMatch(
  a: RevisionBriefSourceFingerprint | null | undefined,
  b: RevisionBriefSourceFingerprint | null | undefined,
): boolean {
  if (!a || !b) return false;
  return (
    a.artworkAnalysisId === b.artworkAnalysisId &&
    a.changeImpactId === b.changeImpactId &&
    a.changeImpactAnalyzedAt === b.changeImpactAnalyzedAt &&
    (a.clarificationsId ?? null) === (b.clarificationsId ?? null) &&
    a.clarificationAnsweredCount === b.clarificationAnsweredCount &&
    a.clarificationUnresolvedCount === b.clarificationUnresolvedCount
  );
}

/**
 * Computes item-driven overall status WITHOUT ever auto-approving the brief.
 * Final transition to "Approved" requires an explicit human sign-off action
 * that passes `canApproveBrief(...)`.
 */
export function computeOverallBriefStatus(
  instructions: RevisionChangeInstruction[],
  currentStatus: BriefOverallStatus = "Draft",
): BriefOverallStatus {
  if (instructions.length === 0) {
    return currentStatus === "Approved" || currentStatus === "Rejected"
      ? currentStatus
      : "Draft";
  }

  let pending = 0;
  let approved = 0;
  let rejected = 0;
  let modRequested = 0;
  let notApplicable = 0;

  for (const inst of instructions) {
    switch (inst.item_status) {
      case "pending":
        pending += 1;
        break;
      case "approved":
        approved += 1;
        break;
      case "rejected":
        rejected += 1;
        break;
      case "modification_requested":
        modRequested += 1;
        break;
      case "not_applicable":
        notApplicable += 1;
        break;
    }
  }

  if (modRequested > 0) {
    return "Changes Requested";
  }

  if (pending === instructions.length) {
    return currentStatus === "Under Review" ? "Under Review" : "Draft";
  }

  if (pending === 0 && approved === 0 && rejected > 0) {
    return "Rejected";
  }

  if (pending > 0 && (approved > 0 || rejected > 0 || notApplicable > 0)) {
    return "Partially Approved";
  }

  if (pending === 0 && approved > 0) {
    // Ready for explicit sign-off; preserve "Approved" only if already granted explicitly
    return currentStatus === "Approved" ? "Approved" : "Under Review";
  }

  return "Under Review";
}

/**
 * Enforces mandatory approval blockers before a brief can become "Approved".
 */
export function canApproveBrief(
  brief: StoredRevisionBrief,
  unresolvedClarifications: ClarificationCheckInput[] = [],
  unresolvedConflicts: ConflictCheckInput[] = [],
): BriefApprovalEligibility {
  const blockers: string[] = [];
  const warnings: string[] = [];

  if (brief.isOutdated) {
    blockers.push(
      "Upstream artwork, change impact, or clarification data changed after this revision brief was generated. Generate a new brief version first.",
    );
  }

  const criticalOpenClars = unresolvedClarifications.filter(
    (c) => c.is_critical && c.status !== "answered",
  );
  if (criticalOpenClars.length > 0) {
    blockers.push(
      `${criticalOpenClars.length} critical clarification question${criticalOpenClars.length === 1 ? " remains" : "s remain"} unresolved (${criticalOpenClars.map((c) => c.id).join(", ")}).`,
    );
  }

  const nonCriticalOpenClars = unresolvedClarifications.filter(
    (c) => !c.is_critical && c.status !== "answered",
  );
  if (nonCriticalOpenClars.length > 0) {
    warnings.push(
      `${nonCriticalOpenClars.length} non-critical clarification${nonCriticalOpenClars.length === 1 ? " is" : "s are"} still open (${nonCriticalOpenClars.map((c) => c.id).join(", ")}).`,
    );
  }

  const openHighConflicts = unresolvedConflicts.filter(
    (c) =>
      c.human_status !== "resolved" &&
      (c.severity === "high" || c.severity === "critical"),
  );
  if (openHighConflicts.length > 0) {
    blockers.push(
      `${openHighConflicts.length} high-severity conflict${openHighConflicts.length === 1 ? " remains" : "s remain"} unresolved (${openHighConflicts.map((c) => c.id).join(", ")}).`,
    );
  }

  const openOtherConflicts = unresolvedConflicts.filter(
    (c) =>
      c.human_status !== "resolved" &&
      c.severity !== "high" &&
      c.severity !== "critical",
  );
  if (openOtherConflicts.length > 0) {
    warnings.push(
      `${openOtherConflicts.length} non-critical conflict${openOtherConflicts.length === 1 ? " is" : "s are"} still open.`,
    );
  }

  const pendingItems = brief.instructions.filter(
    (i) => i.item_status === "pending",
  );
  if (pendingItems.length > 0) {
    blockers.push(
      `${pendingItems.length} revision instruction${pendingItems.length === 1 ? " is" : "s are"} still pending item-level review.`,
    );
  }

  const modItems = brief.instructions.filter(
    (i) => i.item_status === "modification_requested",
  );
  if (modItems.length > 0) {
    blockers.push(
      `${modItems.length} revision instruction${modItems.length === 1 ? " has" : "s have"} open modification requests.`,
    );
  }

  const approvedCount = brief.instructions.filter(
    (i) => i.item_status === "approved",
  ).length;
  if (brief.instructions.length > 0 && approvedCount === 0) {
    blockers.push(
      "At least one revision instruction must be approved before approving the brief.",
    );
  }

  const blockedApprovedItems = brief.instructions.filter(
    (i) => i.item_status === "approved" && i.is_blocked_or_unresolved,
  );
  if (blockedApprovedItems.length > 0) {
    blockers.push(
      `${blockedApprovedItems.length} approved instruction${blockedApprovedItems.length === 1 ? " is" : "s are"} still flagged as blocked or awaiting clarification (${blockedApprovedItems.map((i) => i.id).join(", ")}).`,
    );
  }

  const criticalUnresolvedInBrief = brief.unresolved_items.filter(
    (u) => u.severity === "critical",
  );
  if (
    criticalUnresolvedInBrief.length > 0 &&
    criticalOpenClars.length === 0 &&
    openHighConflicts.length === 0
  ) {
    blockers.push(
      `${criticalUnresolvedInBrief.length} critical unresolved brief blocker${criticalUnresolvedInBrief.length === 1 ? " remains" : "s remain"} recorded in this brief version.`,
    );
  }

  return {
    canApprove: blockers.length === 0,
    blockers,
    warnings,
  };
}
