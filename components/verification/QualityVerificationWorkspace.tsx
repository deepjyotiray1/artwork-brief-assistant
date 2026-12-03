"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckIcon,
  DownloadIcon,
  LockIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  SparklesIcon,
  XIcon,
} from "@/components/icons";
import { VisualDiffComparisonViewer } from "@/components/verification/VisualDiffComparisonViewer";
import type { NormalizedBoundingBox } from "@/lib/artwork-intelligence-types";
import { useProjects } from "@/lib/projects-store";
import { canApproveQualityReview } from "@/lib/verification/qa-rules";
import { downloadQualityReportPdf } from "@/lib/verification-pdf";
import {
  applyFinalQaSignOff,
  checkQualityVerificationPrerequisites,
  type QualityVerificationPrerequisites,
  runQualityVerificationPipeline,
  updateManualInterventionReview,
  updatePackagingCheckReview,
  updateQaFindingReview,
} from "@/lib/verification-runner";
import { verificationStorage } from "@/lib/verification-storage";
import type {
  QaFindingSeverity,
  QaIssueReviewStatus,
  StoredQaHeatmapPage,
  StoredQualityVerification,
} from "@/lib/verification-types";

interface QualityVerificationWorkspaceProps {
  lockedProjectId?: string;
  initialProjectId?: string;
}

type QaTab = "visual" | "findings" | "manual" | "instructions";

function severityBadge(sev: QaFindingSeverity): string {
  switch (sev) {
    case "Critical":
      return "border-rose-300 bg-rose-100 text-rose-800";
    case "High":
      return "border-rose-200 bg-rose-50 text-rose-700";
    case "Medium":
      return "border-amber-200 bg-amber-50 text-amber-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function reviewBadge(status: QaIssueReviewStatus): string {
  switch (status) {
    case "Verified":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "Accepted with Documented Exception":
      return "border-blue-200 bg-blue-50 text-blue-700";
    case "Needs Correction":
      return "border-rose-200 bg-rose-50 text-rose-700";
    default:
      return "border-amber-200 bg-amber-50 text-amber-800";
  }
}

const REVIEW_ACTIONS: QaIssueReviewStatus[] = [
  "Verified",
  "Needs Correction",
  "Accepted with Documented Exception",
  "Pending Manual Review",
];

export function QualityVerificationWorkspace({
  lockedProjectId,
  initialProjectId,
}: QualityVerificationWorkspaceProps) {
  const { projects, isHydrated, getProjectById } = useProjects();
  const [chosenProjectId, setChosenProjectId] = useState(
    lockedProjectId ?? initialProjectId ?? "",
  );

  const resolvedProjectId =
    lockedProjectId ||
    (chosenProjectId && getProjectById(chosenProjectId)
      ? chosenProjectId
      : initialProjectId && getProjectById(initialProjectId)
        ? initialProjectId
        : (projects[0]?.id ?? ""));

  const project = getProjectById(resolvedProjectId);

  const [loadedForId, setLoadedForId] = useState<string | null>(null);
  const [prereq, setPrereq] =
    useState<QualityVerificationPrerequisites | null>(null);
  const [activeVerification, setActiveVerification] =
    useState<StoredQualityVerification | null>(null);
  const [history, setHistory] = useState<StoredQualityVerification[]>([]);
  const [heatmaps, setHeatmaps] = useState<StoredQaHeatmapPage[]>([]);

  const [isRunning, setIsRunning] = useState(false);
  const [progressMsg, setProgressMsg] = useState("");
  const [isSavingReview, setIsSavingReview] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<QaTab>("visual");
  const [selectedBox, setSelectedBox] =
    useState<NormalizedBoundingBox | null>(null);
  const [selectedPage, setSelectedPage] = useState<number | null>(null);

  const [qaReviewerName, setQaReviewerName] = useState("QA Packaging Lead");
  const [qaSignOffNote, setQaSignOffNote] = useState("");
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>(
    {},
  );

  const abortRef = useRef<AbortController | null>(null);

  const loadState = useCallback(async (projId: string) => {
    const pCheck = await checkQualityVerificationPrerequisites(projId);
    const loaded = await verificationStorage.loadProjectVerifications(
      projId,
      pCheck.fingerprint,
    );
    const hms = loaded.activeVerification
      ? await verificationStorage.loadHeatmapPages(
          loaded.activeVerification.verificationId,
        )
      : [];
    return { pCheck, loaded, hms };
  }, []);

  useEffect(() => {
    if (!isHydrated || !project) return;
    let cancelled = false;

    loadState(project.id)
      .then(({ pCheck, loaded, hms }) => {
        if (cancelled) return;
        setPrereq(pCheck);
        setActiveVerification(loaded.activeVerification);
        setHistory(loaded.history);
        setHeatmaps(hms);
        if (loaded.activeVerification?.signOff.reviewerName) {
          setQaReviewerName(loaded.activeVerification.signOff.reviewerName);
        }
        setErrorMessage(null);
        setLoadedForId(project.id);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Failed to load Quality Verification workspace.",
        );
        setLoadedForId(project.id);
      });

    return () => {
      cancelled = true;
    };
  }, [isHydrated, project, loadState]);

  const eligibility = useMemo(
    () =>
      activeVerification ? canApproveQualityReview(activeVerification) : null,
    [activeVerification],
  );

  const handleRunVerification = async () => {
    if (!project) return;
    setErrorMessage(null);
    setSuccessToast(null);
    setIsRunning(true);
    setProgressMsg("Initializing independent QA checks...");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const created = await runQualityVerificationPipeline({
        project,
        signal: controller.signal,
        onProgress: (m) => setProgressMsg(m),
      });
      const state = await loadState(project.id);
      setPrereq(state.pCheck);
      setActiveVerification(state.loaded.activeVerification ?? created);
      setHistory(state.loaded.history);
      setHeatmaps(state.hms);
      setSuccessToast(
        `QA Verification completed: Score ${created.dashboard.overallQualityScore}% (${created.dashboard.criticalBlockers} critical blocker(s)).`,
      );
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setErrorMessage(
          err instanceof Error ? err.message : "Quality verification failed.",
        );
      }
    } finally {
      abortRef.current = null;
      setIsRunning(false);
      setProgressMsg("");
    }
  };

  const handleManualReview = async (
    itemId: string,
    reviewStatus: QaIssueReviewStatus,
  ) => {
    if (!activeVerification || !project) return;
    setIsSavingReview(true);
    setErrorMessage(null);
    try {
      const updated = await updateManualInterventionReview({
        verification: activeVerification,
        itemId,
        reviewStatus,
        comment: commentDrafts[itemId] ?? "",
        actor: qaReviewerName,
      });
      setActiveVerification(updated);
      setSuccessToast(`Saved ${itemId} as "${reviewStatus}".`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setIsSavingReview(false);
    }
  };

  const handleFindingReview = async (
    findingId: string,
    verificationStatus: QaIssueReviewStatus,
  ) => {
    if (!activeVerification || !project) return;
    setIsSavingReview(true);
    setErrorMessage(null);
    try {
      const updated = await updateQaFindingReview({
        verification: activeVerification,
        findingId,
        verificationStatus,
        comment: commentDrafts[findingId] ?? "",
        actor: qaReviewerName,
      });
      setActiveVerification(updated);
      setSuccessToast(`Saved ${findingId} as "${verificationStatus}".`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setIsSavingReview(false);
    }
  };

  const handleCheckReview = async (
    checkId: string,
    reviewStatus: QaIssueReviewStatus,
  ) => {
    if (!activeVerification) return;
    setIsSavingReview(true);
    setErrorMessage(null);
    try {
      const updated = await updatePackagingCheckReview({
        verification: activeVerification,
        checkId,
        reviewStatus,
        comment: commentDrafts[checkId] ?? "",
      });
      setActiveVerification(updated);
      setSuccessToast(`Updated ${checkId} to "${reviewStatus}".`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setIsSavingReview(false);
    }
  };

  const handleSignOff = async (decision: "approved" | "rejected") => {
    if (!activeVerification || !project) return;
    setErrorMessage(null);
    setSuccessToast(null);
    setIsSavingReview(true);
    try {
      const updated = await applyFinalQaSignOff({
        verification: activeVerification,
        decision,
        reviewerName: qaReviewerName,
        comment: qaSignOffNote,
      });
      setActiveVerification(updated);
      setQaSignOffNote("");
      setSuccessToast(
        decision === "approved"
          ? "Quality Verification Approved — Stage 7 completed."
          : "Quality Verification Rejected — corrections requested.",
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not record QA sign-off.",
      );
    } finally {
      setIsSavingReview(false);
    }
  };

  const locateRegionOnViewer = (
    bbox: NormalizedBoundingBox | null,
    pageNum: number | null,
  ) => {
    setSelectedBox(bbox);
    setSelectedPage(pageNum ?? 1);
    setActiveTab("visual");
  };

  if (!isHydrated) {
    return (
      <div className="mx-auto max-w-[1440px] rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Loading Quality Verification workspace...
      </div>
    );
  }

  if (!project) {
    return (
      <div className="mx-auto max-w-[1440px] rounded-xl border border-slate-200 bg-white p-10 text-center">
        <h2 className="text-base font-semibold text-slate-900">
          Project Not Found
        </h2>
        <Link
          href="/projects"
          className="mt-4 inline-flex rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white"
        >
          Back to Projects
        </Link>
      </div>
    );
  }

  const isLoading = loadedForId !== project.id;
  const isLocked = activeVerification?.signOff.status === "approved";

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Cross-Module Pipeline Navigation */}
      <nav
        aria-label="Full pipeline navigation"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs"
      >
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <Link
            href={`/projects/${project.id}/artwork`}
            className="rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"
          >
            Artwork Analysis
          </Link>
          <ArrowRightIcon className="h-3 w-3 text-slate-300" />
          <Link
            href={`/projects/${project.id}/change-impact`}
            className="rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"
          >
            Change Impact
          </Link>
          <ArrowRightIcon className="h-3 w-3 text-slate-300" />
          <Link
            href={`/projects/${project.id}/clarifications`}
            className="rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"
          >
            Clarifications
          </Link>
          <ArrowRightIcon className="h-3 w-3 text-slate-300" />
          <Link
            href={`/projects/${project.id}/revision-brief`}
            className="rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"
          >
            Revision Brief
          </Link>
          <ArrowRightIcon className="h-3 w-3 text-slate-300" />
          <Link
            href={`/projects/${project.id}/artwork-editing`}
            className="rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"
          >
            Artwork Editing
          </Link>
          <ArrowRightIcon className="h-3 w-3 text-slate-300" />
          <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
            Quality Verification
          </span>
        </div>

        <Link
          href={`/projects/${project.id}`}
          className="text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          Project Workspace →
        </Link>
      </nav>

      {/* Top Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                <ShieldCheckIcon className="h-3 w-3" />
                Module 9 · Quality Verification Engine
              </span>
              <span className="font-mono text-xs text-slate-500">
                {project.sku}
              </span>
              {activeVerification && (
                <>
                  <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                    {activeVerification.originalVersionLabel} vs{" "}
                    {activeVerification.revisedVersionLabel}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                      activeVerification.signOff.status === "approved"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : activeVerification.signOff.status === "rejected"
                          ? "border-rose-200 bg-rose-50 text-rose-700"
                          : "border-amber-200 bg-amber-50 text-amber-800"
                    }`}
                  >
                    QA: {activeVerification.signOff.status}
                  </span>
                </>
              )}
              {activeVerification?.isOutdated && (
                <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  Outdated
                </span>
              )}
            </div>

            <h2 className="truncate text-lg font-semibold text-slate-900">
              {project.productName} — Visual Diff &amp; Independent QA
            </h2>
            <p className="text-xs text-slate-500">
              Independently extracts revised PDF text, checks 10 packaging quality criteria, computes pixel diff heatmaps, and enforces human QA sign-off on Module 8 warnings &amp; manual items.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!lockedProjectId && (
              <select
                aria-label="Select project"
                value={project.id}
                disabled={isRunning}
                onChange={(e) => setChosenProjectId(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.productName} ({p.sku})
                  </option>
                ))}
              </select>
            )}

            {activeVerification && (
              <button
                type="button"
                onClick={() =>
                  downloadQualityReportPdf(activeVerification, project)
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                Download QA Report PDF
              </button>
            )}

            {isRunning ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700"
              >
                <XIcon className="h-3.5 w-3.5" />
                Cancel
              </button>
            ) : (
              <button
                type="button"
                disabled={!prereq?.ready || isLoading}
                onClick={handleRunVerification}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCwIcon className="h-3.5 w-3.5" />
                {history.length > 0
                  ? "Re-Run Quality Verification"
                  : "Run Independent Quality Verification"}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Banners */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800"
        >
          <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <p className="font-medium">{errorMessage}</p>
        </div>
      )}

      {successToast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
          <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successToast}</span>
        </div>
      )}

      {prereq && !prereq.ready && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
          <div className="flex items-center gap-2 font-semibold">
            <LockIcon className="h-4 w-4 text-amber-700" />
            Quality Verification Locked Until Revised PDF Exists
          </div>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
            {prereq.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <Link
            href={`/projects/${project.id}/artwork-editing`}
            className="mt-3 inline-flex rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
          >
            Open Module 8 Artwork Editing →
          </Link>
        </div>
      )}

      {isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-500">
          Loading Quality Verification workspace...
        </div>
      ) : isRunning ? (
        <div className="rounded-xl border border-indigo-200 bg-white p-12 text-center shadow-xs">
          <SparklesIcon className="mx-auto h-7 w-7 animate-pulse text-indigo-600" />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            Running Independent Quality Verification...
          </p>
          <p className="mt-1 text-xs text-slate-600">{progressMsg}</p>
        </div>
      ) : !activeVerification ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <ShieldCheckIcon className="mx-auto h-9 w-9 text-slate-300" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            Ready for Independent QA Verification
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-500">
            Compares your Module 8 Revised PDF against the Original PDF and Approved Revision Brief with pixel heatmaps, independent text inspection, 10 packaging checks, and manual intervention QA review.
          </p>
          <button
            type="button"
            disabled={!prereq?.ready}
            onClick={handleRunVerification}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <SparklesIcon className="h-3.5 w-3.5" />
            Run Independent Quality Verification
          </button>
        </div>
      ) : (
        <>
          {/* Enterprise QA Dashboard + Human Sign-Off Gate */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-7">
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <p className="text-[11px] text-slate-500">Quality Score</p>
                <p
                  className={`mt-1 text-2xl font-bold ${
                    activeVerification.dashboard.criticalBlockers > 0
                      ? "text-rose-700"
                      : activeVerification.dashboard.overallQualityScore >= 85
                        ? "text-emerald-700"
                        : "text-amber-700"
                  }`}
                >
                  {activeVerification.dashboard.overallQualityScore}%
                </p>
                {activeVerification.dashboard.hasCappedScoreDueToCritical && (
                  <p className="mt-0.5 text-[10px] font-semibold text-rose-600">
                    Capped (Critical Blockers)
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <p className="text-[11px] text-slate-500">Total Checks</p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {activeVerification.dashboard.totalChecks}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-700">
                  {activeVerification.dashboard.passedChecks} passed ·{" "}
                  {activeVerification.dashboard.warningChecks} warn
                </p>
              </div>

              <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5 shadow-xs">
                <p className="text-[11px] font-medium text-rose-700">
                  Critical Blockers
                </p>
                <p className="mt-1 text-xl font-bold text-rose-800">
                  {activeVerification.dashboard.criticalBlockers}
                </p>
                <p className="mt-0.5 text-[11px] text-rose-700">
                  {activeVerification.dashboard.failedChecks} failed ·{" "}
                  {activeVerification.dashboard.manualReviewItems} manual open
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <p className="text-[11px] text-slate-500">QA Progress</p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {activeVerification.dashboard.verificationProgressPct}%
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Ready:{" "}
                  <strong>
                    {activeVerification.dashboard.qaReadyForApproval
                      ? "YES"
                      : "BLOCKED"}
                  </strong>
                </p>
              </div>

              <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-xs sm:col-span-4">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  AI QA Executive Assessment
                  {activeVerification.aiModelUsed
                    ? ` (${activeVerification.aiModelUsed})`
                    : ""}
                </span>
                <p className="mt-1 leading-relaxed text-slate-800">
                  {activeVerification.aiExecutiveAssessment}
                </p>
              </div>
            </div>

            {/* Human QA Sign-Off Gate */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
                  <ShieldCheckIcon className="h-4 w-4 text-emerald-600" />
                  Final QA Review &amp; Stage 7 Sign-Off
                </h3>
              </div>

              {eligibility && !eligibility.canApprove && (
                <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-2.5 text-[11px] text-rose-900">
                  <p className="font-semibold">QA Approval Blocked:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {eligibility.blockers.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}

              {!isLocked ? (
                <>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-[11px] font-medium text-slate-600">
                        QA Reviewer Name
                      </span>
                      <input
                        type="text"
                        value={qaReviewerName}
                        onChange={(e) => setQaReviewerName(e.target.value)}
                        className="mt-1 h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs text-slate-900"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-medium text-slate-600">
                        Final QA Comment
                      </span>
                      <input
                        type="text"
                        value={qaSignOffNote}
                        onChange={(e) => setQaSignOffNote(e.target.value)}
                        placeholder="Sign-off note or exception ref..."
                        className="mt-1 h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs text-slate-900"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isSavingReview || !eligibility?.canApprove}
                      onClick={() => handleSignOff("approved")}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <CheckIcon className="h-3.5 w-3.5" />
                      Approve QA &amp; Complete Stage 7
                    </button>
                    <button
                      type="button"
                      disabled={isSavingReview}
                      onClick={() => handleSignOff("rejected")}
                      className="inline-flex h-8 items-center rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      Reject (Request Prepress Rework)
                    </button>
                  </div>
                </>
              ) : (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <p className="font-semibold">
                    QA Sign-Off Approved by{" "}
                    {activeVerification.signOff.approvedBy}
                  </p>
                  <p className="mt-0.5 text-[11px]">
                    {activeVerification.signOff.approvedAt
                      ?.replace("T", " ")
                      .slice(0, 16)}{" "}
                    · Stage 7 is Completed.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
            {(
              [
                ["visual", "Visual Comparison & Pixel Diff"],
                [
                  "findings",
                  `QA Findings (${activeVerification.findings.length}) & 10 Checks`,
                ],
                [
                  "manual",
                  `Manual Interventions & Warnings (${activeVerification.manualInterventionItems.length})`,
                ],
                [
                  "instructions",
                  `Instruction Verification (${activeVerification.instructionVerifications.length})`,
                ],
              ] as [QaTab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setActiveTab(k)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === k
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Tab 1: Visual Diff */}
          {activeTab === "visual" && (
            <div className="grid gap-4 xl:grid-cols-12">
              <div className="xl:col-span-8">
                <VisualDiffComparisonViewer
                  originalPages={prereq?.originalRenderedPages ?? []}
                  revisedPages={prereq?.revisedRenderedPages ?? []}
                  heatmapPages={heatmaps}
                  visualDiffRegions={activeVerification.visualDiffRegions}
                  findings={activeVerification.findings}
                  selectedBox={selectedBox}
                  selectedPageNumber={selectedPage}
                  onSelectRegion={(reg) => {
                    setSelectedBox(reg.boundingBox);
                    setSelectedPage(reg.pageNumber);
                  }}
                />
              </div>

              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 shadow-xs xl:col-span-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Flagged Findings &amp; Unintended Regions
                </h3>
                <div className="max-h-[480px] space-y-2 overflow-y-auto pr-1 text-xs">
                  {activeVerification.findings.length === 0 ? (
                    <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-800">
                      Zero defects flagged across visual and deterministic checks.
                    </p>
                  ) : (
                    activeVerification.findings.map((f) => (
                      <button
                        key={f.findingId}
                        type="button"
                        onClick={() =>
                          locateRegionOnViewer(f.boundingBox, f.pageNumber)
                        }
                        className="w-full rounded-lg border border-slate-200 p-3 text-left hover:bg-slate-50"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-slate-900">
                            {f.findingId}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${severityBadge(
                              f.severity,
                            )}`}
                          >
                            {f.severity}
                          </span>
                        </div>
                        <p className="mt-1 font-semibold text-slate-900">
                          {f.title}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">
                          {f.issueDescription}
                        </p>
                        <span
                          className={`mt-1.5 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${reviewBadge(
                            f.verificationStatus,
                          )}`}
                        >
                          {f.verificationStatus}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Findings & 10 Packaging Checks */}
          {activeTab === "findings" && (
            <div className="space-y-6">
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  QA Findings ({activeVerification.findings.length})
                </h3>
                {activeVerification.findings.length === 0 ? (
                  <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
                    No QA defects or AI findings flagged.
                  </p>
                ) : (
                  activeVerification.findings.map((f) => (
                    <div
                      key={f.findingId}
                      className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-slate-900">
                              {f.findingId}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${severityBadge(
                                f.severity,
                              )}`}
                            >
                              {f.severity}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${reviewBadge(
                                f.verificationStatus,
                              )}`}
                            >
                              {f.verificationStatus}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                              {f.source.toUpperCase()} · Conf{" "}
                              {Math.round(f.confidence * 100)}%
                            </span>
                          </div>
                          <h4 className="text-sm font-semibold text-slate-900">
                            {f.title}
                          </h4>
                          <p className="text-slate-700">{f.issueDescription}</p>
                        </div>
                        {f.boundingBox && (
                          <button
                            type="button"
                            onClick={() =>
                              locateRegionOnViewer(f.boundingBox, f.pageNumber)
                            }
                            className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            Open Artwork Region
                          </button>
                        )}
                      </div>

                      <div className="mt-2.5 grid gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2.5 md:grid-cols-2">
                        <p>
                          <strong>Evidence:</strong> {f.evidence}
                        </p>
                        <p>
                          <strong>Recommended Correction:</strong>{" "}
                          {f.recommendedCorrection}
                        </p>
                      </div>

                      {!isLocked && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                          <input
                            type="text"
                            value={commentDrafts[f.findingId] ?? f.reviewerComment}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({
                                ...prev,
                                [f.findingId]: e.target.value,
                              }))
                            }
                            placeholder="QA comment or exception justification..."
                            className="h-7 min-w-[200px] flex-1 rounded-md border border-slate-200 px-2.5 text-xs"
                          />
                          {REVIEW_ACTIONS.map((act) => (
                            <button
                              key={act}
                              type="button"
                              disabled={isSavingReview}
                              onClick={() =>
                                handleFindingReview(f.findingId, act)
                              }
                              className={`h-7 rounded-md border px-2 text-[11px] font-semibold transition ${
                                f.verificationStatus === act
                                  ? "border-slate-900 bg-slate-900 text-white"
                                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              {act}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </section>

              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    10 Independent Packaging Quality Checks
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                        <th className="px-3.5 py-2.5">Check Category</th>
                        <th className="px-3.5 py-2.5">Auto Result</th>
                        <th className="px-3.5 py-2.5">Evidence &amp; Summary</th>
                        <th className="px-3.5 py-2.5">Human QA Decision</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeVerification.packagingChecks.map((chk) => (
                        <tr key={chk.id}>
                          <td className="px-3.5 py-3 font-semibold text-slate-900">
                            {chk.category}
                          </td>
                          <td className="px-3.5 py-3">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                chk.status === "passed"
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : chk.status === "failed"
                                    ? "border-rose-200 bg-rose-50 text-rose-700"
                                    : "border-amber-200 bg-amber-50 text-amber-800"
                              }`}
                            >
                              {chk.status}
                            </span>
                          </td>
                          <td className="max-w-md px-3.5 py-3 text-slate-700">
                            <p className="font-medium">{chk.summary}</p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {chk.evidence}
                            </p>
                          </td>
                          <td className="px-3.5 py-3">
                            {!isLocked ? (
                              <select
                                aria-label={`Review status for ${chk.category}`}
                                value={chk.reviewStatus}
                                disabled={isSavingReview}
                                onChange={(e) =>
                                  handleCheckReview(
                                    chk.id,
                                    e.target.value as QaIssueReviewStatus,
                                  )
                                }
                                className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium"
                              >
                                {REVIEW_ACTIONS.map((act) => (
                                  <option key={act} value={act}>
                                    {act}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="font-semibold text-slate-700">
                                {chk.reviewStatus}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* Tab 3: Module 8 Manual Interventions & Warnings */}
          {activeTab === "manual" && (
            <div className="space-y-3">
              {activeVerification.manualInterventionItems.length === 0 ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-8 text-center text-xs text-emerald-800">
                  Zero manual interventions or warnings were carried over from Module 8.
                </div>
              ) : (
                activeVerification.manualInterventionItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-slate-900">
                            {item.id}
                          </span>
                          {item.instructionId && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px]">
                              {item.instructionId}
                            </span>
                          )}
                          <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            {item.sourceKind.replace(/_/g, " ")}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${reviewBadge(
                              item.reviewStatus,
                            )}`}
                          >
                            {item.reviewStatus}
                          </span>
                        </div>
                        <h4 className="mt-1 text-sm font-semibold text-slate-900">
                          {item.elementName} — {item.artworkPanel}
                        </h4>
                        <p className="mt-1 text-slate-700">
                          {item.issueDescription}
                        </p>
                        {item.warnings.length > 0 && (
                          <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-amber-800">
                            {item.warnings.map((w, i) => (
                              <li key={i}>{w}</li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {item.boundingBox && (
                        <button
                          type="button"
                          onClick={() =>
                            locateRegionOnViewer(
                              item.boundingBox,
                              item.pageNumber,
                            )
                          }
                          className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700"
                        >
                          Open Artwork Region
                        </button>
                      )}
                    </div>

                    {!isLocked && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                        <input
                          type="text"
                          value={
                            commentDrafts[item.id] ?? item.reviewerComment
                          }
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          placeholder="Document prepress inspection or exception note..."
                          className="h-7 min-w-[200px] flex-1 rounded-md border border-slate-200 px-2.5 text-xs"
                        />
                        {REVIEW_ACTIONS.map((act) => (
                          <button
                            key={act}
                            type="button"
                            disabled={isSavingReview}
                            onClick={() => handleManualReview(item.id, act)}
                            className={`h-7 rounded-md border px-2 text-[11px] font-semibold ${
                              item.reviewStatus === act
                                ? "border-slate-900 bg-slate-900 text-white"
                                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            {act}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* Tab 4: Independent Instruction Verification */}
          {activeTab === "instructions" && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="px-3.5 py-2.5">Instruction / Panel</th>
                      <th className="px-3.5 py-2.5">Approved Content</th>
                      <th className="px-3.5 py-2.5">Observed in Revised PDF</th>
                      <th className="px-3.5 py-2.5">Outcome &amp; Evidence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeVerification.instructionVerifications.map((iv) => (
                      <tr key={iv.instructionId} className="align-top">
                        <td className="px-3.5 py-3">
                          <span className="font-mono font-bold text-slate-900">
                            {iv.instructionId}
                          </span>
                          <p className="mt-0.5 font-semibold text-slate-900">
                            {iv.elementName}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {iv.artworkPanel}
                            {iv.pageNumber ? ` · P.${iv.pageNumber}` : ""}
                          </p>
                        </td>
                        <td className="max-w-xs px-3.5 py-3 whitespace-pre-wrap text-slate-800">
                          {iv.expectedApprovedContent}
                        </td>
                        <td className="max-w-xs px-3.5 py-3 whitespace-pre-wrap text-slate-700">
                          {iv.observedRevisedText}
                        </td>
                        <td className="max-w-sm px-3.5 py-3">
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              iv.checkOutcome === "passed"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : iv.checkOutcome === "failed"
                                  ? "border-rose-200 bg-rose-50 text-rose-700"
                                  : "border-amber-200 bg-amber-50 text-amber-800"
                            }`}
                          >
                            {iv.checkOutcome}
                          </span>
                          <p className="mt-1 text-[11px] text-slate-600">
                            {iv.evidenceDetail}
                          </p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
