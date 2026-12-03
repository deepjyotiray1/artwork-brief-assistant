import type {
  QaDashboardMetrics,
  QaFinding,
  QaInstructionVerificationResult,
  QaIssueReviewStatus,
  QaManualInterventionReviewItem,
  QaPackagingCheckItem,
  QaSourceFingerprint,
  StoredQualityVerification,
} from "@/lib/verification-types";

export interface QaApprovalEligibility {
  canApprove: boolean;
  blockers: string[];
  warnings: string[];
}

export function isIssueResolved(status: QaIssueReviewStatus): boolean {
  return (
    status === "Verified" || status === "Accepted with Documented Exception"
  );
}

export function qaFingerprintsMatch(
  a: QaSourceFingerprint | null | undefined,
  b: QaSourceFingerprint | null | undefined,
): boolean {
  if (!a || !b) return false;
  return (
    a.artworkAssetId === b.artworkAssetId &&
    a.artworkUploadedAt === b.artworkUploadedAt &&
    a.revisionId === b.revisionId &&
    a.revisionVersionLabel === b.revisionVersionLabel &&
    a.editId === b.editId &&
    a.artworkVersionLabel === b.artworkVersionLabel &&
    a.editUpdatedAt === b.editUpdatedAt
  );
}

export function computeQaDashboardMetrics(params: {
  packagingChecks: QaPackagingCheckItem[];
  instructionVerifications: QaInstructionVerificationResult[];
  manualInterventionItems: QaManualInterventionReviewItem[];
  findings: QaFinding[];
  isOutdated?: boolean;
}): QaDashboardMetrics {
  const {
    packagingChecks,
    instructionVerifications,
    manualInterventionItems,
    findings,
    isOutdated = false,
  } = params;

  const totalChecks = packagingChecks.length + instructionVerifications.length;

  let passedChecks = 0;
  let failedChecks = 0;
  let warningChecks = 0;

  for (const c of packagingChecks) {
    if (c.status === "passed" || isIssueResolved(c.reviewStatus)) {
      passedChecks += 1;
    } else if (c.status === "failed") {
      failedChecks += 1;
    } else {
      warningChecks += 1;
    }
  }

  for (const iv of instructionVerifications) {
    if (iv.checkOutcome === "passed") {
      passedChecks += 1;
    } else if (iv.checkOutcome === "failed") {
      failedChecks += 1;
    } else {
      warningChecks += 1;
    }
  }

  const unresolvedManualItems = manualInterventionItems.filter(
    (m) => !isIssueResolved(m.reviewStatus),
  );
  const unresolvedFindings = findings.filter(
    (f) => !isIssueResolved(f.verificationStatus),
  );

  const criticalOpenFindings = unresolvedFindings.filter(
    (f) => f.severity === "Critical" || f.severity === "High",
  );
  const needsCorrectionItems =
    manualInterventionItems.filter((m) => m.reviewStatus === "Needs Correction")
      .length +
    findings.filter((f) => f.verificationStatus === "Needs Correction").length +
    packagingChecks.filter((c) => c.reviewStatus === "Needs Correction").length;

  const manualBlockingCount = unresolvedManualItems.filter(
    (m) =>
      m.sourceKind === "manual_required" ||
      m.sourceKind === "failed" ||
      m.sourceKind === "blocked_clarification",
  ).length;

  const failedUnresolvedChecks = packagingChecks.filter(
    (c) => c.status === "failed" && !isIssueResolved(c.reviewStatus),
  ).length;

  const criticalBlockers =
    criticalOpenFindings.length +
    manualBlockingCount +
    failedUnresolvedChecks +
    needsCorrectionItems;

  const manualReviewItems = unresolvedManualItems.length;

  const reviewableCount =
    manualInterventionItems.length +
    findings.length +
    packagingChecks.filter((c) => c.status !== "passed").length;
  const resolvedReviewableCount =
    manualInterventionItems.filter((m) => isIssueResolved(m.reviewStatus))
      .length +
    findings.filter((f) => isIssueResolved(f.verificationStatus)).length +
    packagingChecks.filter(
      (c) => c.status !== "passed" && isIssueResolved(c.reviewStatus),
    ).length;

  const verificationProgressPct =
    reviewableCount === 0
      ? 100
      : Math.round((resolvedReviewableCount / reviewableCount) * 100);

  const baseScore =
    totalChecks === 0
      ? 100
      : Math.round(
          ((passedChecks + warningChecks * 0.5) / totalChecks) * 100,
        );

  const hasCappedScoreDueToCritical = criticalBlockers > 0;
  // Never let a high score mask unresolved critical blockers
  const overallQualityScore = hasCappedScoreDueToCritical
    ? Math.min(baseScore, 64)
    : Math.max(0, Math.min(100, baseScore));

  const qaReadyForApproval =
    !isOutdated &&
    criticalBlockers === 0 &&
    unresolvedManualItems.length === 0;

  return {
    totalChecks,
    passedChecks,
    failedChecks,
    warningChecks,
    manualReviewItems,
    criticalBlockers,
    overallQualityScore,
    hasCappedScoreDueToCritical,
    verificationProgressPct,
    qaReadyForApproval,
  };
}

export function canApproveQualityReview(
  verification: StoredQualityVerification,
): QaApprovalEligibility {
  const blockers: string[] = [];
  const warnings: string[] = [];

  if (verification.isOutdated) {
    blockers.push(
      "Verification report is outdated because upstream artwork, brief, or Module 8 revised PDF changed. Re-run Quality Verification first.",
    );
  }

  const correctionNeeds = [
    ...verification.findings
      .filter((f) => f.verificationStatus === "Needs Correction")
      .map((f) => f.findingId),
    ...verification.manualInterventionItems
      .filter((m) => m.reviewStatus === "Needs Correction")
      .map((m) => m.id),
    ...verification.packagingChecks
      .filter((c) => c.reviewStatus === "Needs Correction")
      .map((c) => c.category),
  ];
  if (correctionNeeds.length > 0) {
    blockers.push(
      `${correctionNeeds.length} item(s) marked "Needs Correction" (${correctionNeeds.slice(0, 3).join(", ")}). Resolve or reject for prepress rework.`,
    );
  }

  const openCriticalOrHigh = verification.findings.filter(
    (f) =>
      (f.severity === "Critical" || f.severity === "High") &&
      !isIssueResolved(f.verificationStatus),
  );
  if (openCriticalOrHigh.length > 0) {
    blockers.push(
      `${openCriticalOrHigh.length} Critical/High QA finding(s) remain unresolved (${openCriticalOrHigh.map((f) => f.findingId).join(", ")}).`,
    );
  }

  const openManualItems = verification.manualInterventionItems.filter(
    (m) => !isIssueResolved(m.reviewStatus),
  );
  if (openManualItems.length > 0) {
    blockers.push(
      `${openManualItems.length} Module 8 manual intervention/warning item(s) still require reviewer sign-off.`,
    );
  }

  const unresolvedFailedChecks = verification.packagingChecks.filter(
    (c) =>
      (c.status === "failed" || c.status === "manual_required") &&
      !isIssueResolved(c.reviewStatus),
  );
  if (unresolvedFailedChecks.length > 0) {
    blockers.push(
      `${unresolvedFailedChecks.length} mandatory packaging check(s) are unverified (${unresolvedFailedChecks.map((c) => c.category).join(", ")}).`,
    );
  }

  const openLowMedium = verification.findings.filter(
    (f) =>
      (f.severity === "Medium" || f.severity === "Low") &&
      !isIssueResolved(f.verificationStatus),
  );
  if (openLowMedium.length > 0) {
    warnings.push(
      `${openLowMedium.length} Medium/Low finding(s) remain open for optional review.`,
    );
  }

  return {
    canApprove: blockers.length === 0,
    blockers,
    warnings,
  };
}
