"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckIcon,
  DownloadIcon,
  EyeIcon,
  FileTextIcon,
  HistoryIcon,
  LockIcon,
  RefreshCwIcon,
  SearchIcon,
  ShieldCheckIcon,
  SparklesIcon,
  XIcon,
} from "@/components/icons";
import { BriefComparisonTable } from "@/components/revision-brief/BriefComparisonTable";
import { BriefInstructionDetailPanel } from "@/components/revision-brief/BriefInstructionDetailPanel";
import { BriefPdfPreviewModal } from "@/components/revision-brief/BriefPdfPreviewModal";
import { useProjects } from "@/lib/projects-store";
import { downloadRevisionBriefPdf } from "@/lib/revision-brief-pdf";
import {
  applyItemDecision,
  applyOverallBriefDecision,
  checkRevisionBriefPrerequisites,
  createNewDraftVersionFromBrief,
  generateProjectRevisionBrief,
  resolveBriefUnresolvedBlocker,
  type RevisionBriefPrerequisites,
  toggleBriefChecklistItem,
} from "@/lib/revision-brief-runner";
import {
  canApproveBrief,
  revisionBriefStorage,
} from "@/lib/revision-brief-storage";
import type {
  BriefOverallStatus,
  RevisionItemStatus,
  StoredRevisionBrief,
} from "@/lib/revision-brief-types";

interface RevisionBriefWorkspaceProps {
  lockedProjectId?: string;
  initialProjectId?: string;
}

type BriefTab =
  | "comparison"
  | "panels"
  | "dependencies"
  | "checklist"
  | "history";

function overallBadgeClass(status: BriefOverallStatus): string {
  switch (status) {
    case "Approved":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "Rejected":
      return "border-rose-200 bg-rose-50 text-rose-700";
    case "Changes Requested":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "Partially Approved":
      return "border-blue-200 bg-blue-50 text-blue-700";
    case "Under Review":
      return "border-indigo-200 bg-indigo-50 text-indigo-700";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

export function RevisionBriefWorkspace({
  lockedProjectId,
  initialProjectId,
}: RevisionBriefWorkspaceProps) {
  const { projects, isHydrated, getProjectById } = useProjects();
  const [chosenProjectId, setChosenProjectId] = useState<string>(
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

  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [prereq, setPrereq] = useState<RevisionBriefPrerequisites | null>(
    null,
  );
  const [activeBrief, setActiveBrief] = useState<StoredRevisionBrief | null>(
    null,
  );
  const [history, setHistory] = useState<StoredRevisionBrief[]>([]);
  const [viewedRevisionId, setViewedRevisionId] = useState<string | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<BriefTab>("comparison");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [panelFilter, setPanelFilter] = useState<string>("all");
  const [selectedInstructionId, setSelectedInstructionId] = useState<
    string | null
  >(null);

  const [reviewerName, setReviewerName] = useState<string>(
    "Packaging Creative Lead",
  );
  const [approvalNote, setApprovalNote] = useState<string>("");
  const [previewModalBrief, setPreviewModalBrief] =
    useState<StoredRevisionBrief | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const refreshProjectState = useCallback(async (projId: string) => {
    const pCheck = await checkRevisionBriefPrerequisites(projId);
    const loadedBriefs = await revisionBriefStorage.loadProjectBriefs(
      projId,
      pCheck.fingerprint,
    );
    return { pCheck, loadedBriefs };
  }, []);

  useEffect(() => {
    if (!isHydrated || !project) return;
    let cancelled = false;

    refreshProjectState(project.id)
      .then(({ pCheck, loadedBriefs }) => {
        if (cancelled) return;
        setPrereq(pCheck);
        setActiveBrief(loadedBriefs.activeBrief);
        setHistory(loadedBriefs.history);
        setViewedRevisionId(loadedBriefs.activeBrief?.revisionId ?? null);
        if (loadedBriefs.activeBrief?.approvalRecord.reviewer_name) {
          setReviewerName(loadedBriefs.activeBrief.approvalRecord.reviewer_name);
        }
        setSelectedInstructionId(
          loadedBriefs.activeBrief?.instructions[0]?.id ?? null,
        );
        setErrorMessage(null);
        setLoadedProjectId(project.id);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Failed to load Revision Brief workspace state.",
        );
        setLoadedProjectId(project.id);
      });

    return () => {
      cancelled = true;
    };
  }, [isHydrated, project, refreshProjectState]);

  const viewedBrief = useMemo(() => {
    if (!activeBrief && history.length === 0) return null;
    if (viewedRevisionId) {
      const match = history.find((h) => h.revisionId === viewedRevisionId);
      if (match) {
        if (
          activeBrief &&
          match.revisionId === activeBrief.revisionId &&
          activeBrief.isOutdated
        ) {
          return activeBrief;
        }
        return match;
      }
    }
    return activeBrief ?? history[0] ?? null;
  }, [activeBrief, history, viewedRevisionId]);

  const isViewingHistoricalNonActive =
    Boolean(viewedBrief && activeBrief) &&
    viewedBrief?.revisionId !== activeBrief?.revisionId;

  const isBriefLocked =
    !viewedBrief ||
    viewedBrief.overallStatus === "Approved" ||
    isViewingHistoricalNonActive;

  const eligibility = useMemo(() => {
    if (!viewedBrief) return null;
    const clars =
      prereq?.clarifications && !prereq.clarificationsOutdated
        ? prereq.clarifications.questions
        : [];
    const conflicts = prereq?.impact?.conflicts ?? [];
    return canApproveBrief(viewedBrief, clars, conflicts);
  }, [viewedBrief, prereq]);

  const panelOptions = useMemo(() => {
    if (!viewedBrief) return [];
    return Array.from(
      new Set(viewedBrief.instructions.map((i) => i.artwork_panel)),
    );
  }, [viewedBrief]);

  const filteredInstructions = useMemo(() => {
    if (!viewedBrief) return [];
    const q = searchQuery.trim().toLowerCase();
    return viewedBrief.instructions.filter((inst) => {
      if (statusFilter !== "all" && inst.item_status !== statusFilter) {
        return false;
      }
      if (panelFilter !== "all" && inst.artwork_panel !== panelFilter) {
        return false;
      }
      if (!q) return true;
      return (
        inst.id.toLowerCase().includes(q) ||
        inst.element_name.toLowerCase().includes(q) ||
        inst.current_content.toLowerCase().includes(q) ||
        inst.proposed_content.toLowerCase().includes(q) ||
        inst.exact_action.toLowerCase().includes(q)
      );
    });
  }, [viewedBrief, searchQuery, statusFilter, panelFilter]);

  const selectedInstruction = useMemo(() => {
    if (!viewedBrief) return null;
    return (
      viewedBrief.instructions.find((i) => i.id === selectedInstructionId) ??
      filteredInstructions[0] ??
      null
    );
  }, [viewedBrief, selectedInstructionId, filteredInstructions]);

  const handleGenerate = async () => {
    if (!project) return;
    setErrorMessage(null);
    setSuccessToast(null);
    setIsGenerating(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const created = await generateProjectRevisionBrief({
        project,
        signal: controller.signal,
      });
      const { pCheck, loadedBriefs } = await refreshProjectState(project.id);
      setPrereq(pCheck);
      setActiveBrief(loadedBriefs.activeBrief ?? created);
      setHistory(loadedBriefs.history);
      setViewedRevisionId(created.revisionId);
      setSelectedInstructionId(created.instructions[0]?.id ?? null);
      setActiveTab("comparison");
      setSuccessToast(
        `Generated ${created.versionLabel} (${created.instructions.length} revision instructions).`,
      );
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Revision brief generation failed.",
        );
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
    }
  };

  const handleItemDecision = async (params: {
    instructionId: string;
    nextStatus: RevisionItemStatus;
    editedProposedContent?: string;
    reviewerName: string;
    comment: string;
  }) => {
    if (!viewedBrief || !project) return;
    setErrorMessage(null);
    setSuccessToast(null);
    setIsSaving(true);
    try {
      const updated = await applyItemDecision({
        brief: viewedBrief,
        ...params,
        clarifications:
          prereq?.clarifications && !prereq.clarificationsOutdated
            ? prereq.clarifications.questions
            : [],
        conflicts: prereq?.impact?.conflicts ?? [],
      });
      const { loadedBriefs } = await refreshProjectState(project.id);
      setActiveBrief(loadedBriefs.activeBrief ?? updated);
      setHistory(loadedBriefs.history);
      setSuccessToast(
        `Saved ${params.instructionId} as ${params.nextStatus.replace(/_/g, " ")}.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not save item decision.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleResolveBlocker = async (unresolvedId: string) => {
    if (!viewedBrief || !project) return;
    setErrorMessage(null);
    setSuccessToast(null);
    setIsSaving(true);
    try {
      const updated = await resolveBriefUnresolvedBlocker({
        brief: viewedBrief,
        unresolvedId,
        reviewerName,
        clarifications:
          prereq?.clarifications && !prereq.clarificationsOutdated
            ? prereq.clarifications.questions
            : [],
        conflicts: prereq?.impact?.conflicts ?? [],
      });
      const { loadedBriefs } = await refreshProjectState(project.id);
      setActiveBrief(loadedBriefs.activeBrief ?? updated);
      setHistory(loadedBriefs.history);
      setSuccessToast(`Cleared brief blocker ${unresolvedId}.`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not clear brief blocker.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleChecklistToggle = async (
    checklistId: string,
    completed: boolean,
  ) => {
    if (!viewedBrief || !project) return;
    setErrorMessage(null);
    setIsSaving(true);
    try {
      const updated = await toggleBriefChecklistItem({
        brief: viewedBrief,
        checklistId,
        completed,
      });
      const { loadedBriefs } = await refreshProjectState(project.id);
      setActiveBrief(loadedBriefs.activeBrief ?? updated);
      setHistory(loadedBriefs.history);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not update checklist item.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleOverallDecision = async (targetStatus: BriefOverallStatus) => {
    if (!viewedBrief || !project) return;
    setErrorMessage(null);
    setSuccessToast(null);
    setIsSaving(true);
    try {
      const updated = await applyOverallBriefDecision({
        brief: viewedBrief,
        targetStatus,
        reviewerName,
        note: approvalNote,
        clarifications:
          prereq?.clarifications && !prereq.clarificationsOutdated
            ? prereq.clarifications.questions
            : [],
        conflicts: prereq?.impact?.conflicts ?? [],
      });
      const { loadedBriefs } = await refreshProjectState(project.id);
      setActiveBrief(loadedBriefs.activeBrief ?? updated);
      setHistory(loadedBriefs.history);
      setApprovalNote("");
      setSuccessToast(
        targetStatus === "Approved"
          ? `Revision Brief ${updated.versionLabel} approved & locked.`
          : `Brief status updated to ${targetStatus}.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not apply overall brief decision.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleBranchNewVersion = async () => {
    if (!viewedBrief || !project) return;
    setErrorMessage(null);
    setIsSaving(true);
    try {
      const branched = await createNewDraftVersionFromBrief({
        sourceBrief: viewedBrief,
        latestFingerprint: prereq?.fingerprint ?? null,
        history,
      });
      const { loadedBriefs } = await refreshProjectState(project.id);
      setActiveBrief(loadedBriefs.activeBrief ?? branched);
      setHistory(loadedBriefs.history);
      setViewedRevisionId(branched.revisionId);
      setSuccessToast(
        `Created mutable draft ${branched.versionLabel} from ${viewedBrief.versionLabel}.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not create new draft version.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (!isHydrated) {
    return (
      <div className="mx-auto max-w-[1440px] rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Loading workspace...
      </div>
    );
  }

  if (!project) {
    return (
      <div className="mx-auto max-w-[1440px] rounded-xl border border-slate-200 bg-white p-10 text-center">
        <h2 className="text-base font-semibold text-slate-900">
          Project Not Found
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Create or select a packaging revision project first.
        </p>
        <Link
          href="/projects"
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white"
        >
          Back to Projects
        </Link>
      </div>
    );
  }

  const isLoadingProject = loadedProjectId !== project.id;

  const stats = viewedBrief
    ? {
        total: viewedBrief.instructions.length,
        approved: viewedBrief.instructions.filter(
          (i) => i.item_status === "approved",
        ).length,
        pending: viewedBrief.instructions.filter(
          (i) => i.item_status === "pending",
        ).length,
        modReq: viewedBrief.instructions.filter(
          (i) => i.item_status === "modification_requested",
        ).length,
        rejected: viewedBrief.instructions.filter(
          (i) => i.item_status === "rejected",
        ).length,
        unresolved: viewedBrief.unresolved_items.length,
        checklistDone: viewedBrief.checklist.filter((c) => c.completed).length,
      }
    : null;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Cross-Module Navigation */}
      <nav
        aria-label="Analysis workflow navigation"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            href={`/projects/${project.id}/artwork`}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Artwork Analysis
          </Link>
          <ArrowRightIcon className="h-3.5 w-3.5 text-slate-300" />
          <Link
            href={`/projects/${project.id}/change-impact`}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
            Change Impact
          </Link>
          <ArrowRightIcon className="h-3.5 w-3.5 text-slate-300" />
          <Link
            href={`/projects/${project.id}/clarifications`}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
            Clarifications
          </Link>
          <ArrowRightIcon className="h-3.5 w-3.5 text-slate-300" />
          <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
            Revision Brief
          </span>
          <ArrowRightIcon className="h-3.5 w-3.5 text-slate-300" />
          <Link
            href={`/projects/${project.id}/artwork-editing`}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              viewedBrief?.overallStatus === "Approved" && !viewedBrief.isOutdated
                ? "bg-blue-50 text-blue-700 ring-1 ring-blue-200 hover:bg-blue-100"
                : "text-slate-500 hover:bg-slate-100"
            }`}
          >
            {(!viewedBrief ||
              viewedBrief.overallStatus !== "Approved" ||
              viewedBrief.isOutdated) && <LockIcon className="h-3 w-3" />}
            Artwork Editing
          </Link>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/quality/revision-history"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <HistoryIcon className="h-3.5 w-3.5" />
            Archive
          </Link>
          <Link
            href={`/projects/${project.id}`}
            className="text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            Project Workspace →
          </Link>
        </div>
      </nav>

      {/* Workspace Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                <SparklesIcon className="h-3 w-3" />
                Module 7 · Revision Brief &amp; Approval
              </span>
              <span className="font-mono text-xs text-slate-500">
                {project.sku}
              </span>
              {viewedBrief && (
                <>
                  <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                    {viewedBrief.versionLabel}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${overallBadgeClass(
                      viewedBrief.overallStatus,
                    )}`}
                  >
                    {viewedBrief.overallStatus}
                  </span>
                </>
              )}
              {viewedBrief?.isOutdated && (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  Outdated
                </span>
              )}
            </div>

            <h2 className="truncate text-lg font-semibold text-slate-900">
              {project.productName} — {project.name}
            </h2>
            <p className="text-xs text-slate-500">
              Converts Artwork Intelligence, Change Impact, and Clarification answers into an auditable Revision Brief with structured PDF handoff.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!lockedProjectId && (
              <select
                aria-label="Select project"
                value={project.id}
                disabled={isGenerating}
                onChange={(e) => setChosenProjectId(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.productName} ({p.sku})
                  </option>
                ))}
              </select>
            )}

            {viewedBrief && (
              <>
                <button
                  type="button"
                  onClick={() => setPreviewModalBrief(viewedBrief)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <EyeIcon className="h-3.5 w-3.5" />
                  Preview PDF
                </button>
                <button
                  type="button"
                  onClick={() => downloadRevisionBriefPdf(viewedBrief)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <DownloadIcon className="h-3.5 w-3.5" />
                  Download PDF
                </button>
              </>
            )}

            {isGenerating ? (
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
                disabled={!prereq?.ready || isLoadingProject}
                onClick={handleGenerate}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCwIcon className="h-3.5 w-3.5" />
                {history.length > 0
                  ? "Generate New Brief Version"
                  : "Generate AI Revision Brief"}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Notifications / Prerequisite / Outdated / Immutable Alerts */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800"
        >
          <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <p className="flex-1 font-medium">{errorMessage}</p>
        </div>
      )}

      {successToast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
          <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successToast}</span>
        </div>
      )}

      {prereq && !prereq.ready && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <p className="font-semibold">Prerequisites Missing</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {prereq.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Link
              href={`/projects/${project.id}/artwork`}
              className="rounded-md bg-white px-2.5 py-1 font-semibold text-amber-900 ring-1 ring-amber-300"
            >
              Open Artwork Analysis
            </Link>
            <Link
              href={`/projects/${project.id}/change-impact`}
              className="rounded-md bg-white px-2.5 py-1 font-semibold text-amber-900 ring-1 ring-amber-300"
            >
              Open Change Impact
            </Link>
          </div>
        </div>
      )}

      {prereq && prereq.ready && prereq.warnings.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-900">
          <div className="space-y-0.5">
            {prereq.warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </div>
          <Link
            href={`/projects/${project.id}/clarifications`}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-600 px-3 font-semibold text-white hover:bg-indigo-700"
          >
            Review Clarifications
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {viewedBrief?.isOutdated && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
          <div>
            <p className="font-semibold">Revision Brief Outdated</p>
            <p className="text-amber-800">
              Upstream Artwork Analysis, Change Impact findings, or Clarification answers changed after {viewedBrief.versionLabel} was created. Generate a new brief version before final approval.
            </p>
          </div>
          <button
            type="button"
            disabled={!prereq?.ready || isGenerating}
            onClick={handleGenerate}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-700 px-3 font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            <RefreshCwIcon className="h-3.5 w-3.5" />
            Regenerate New Version
          </button>
        </div>
      )}

      {viewedBrief?.overallStatus === "Approved" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
          <div className="flex items-center gap-2.5">
            <LockIcon className="h-4 w-4 shrink-0 text-emerald-700" />
            <div>
              <p className="font-semibold">
                Approved Revision {viewedBrief.versionLabel} is Permanently Locked
              </p>
              <p className="text-emerald-800">
                Approved by {viewedBrief.approvalRecord.approved_by} on{" "}
                {viewedBrief.approvalRecord.approved_at?.replace("T", " ").slice(0, 16)}. Stage 5 is complete.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleBranchNewVersion}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-700 px-3 font-semibold text-white hover:bg-emerald-800"
          >
            Branch New Draft Version
          </button>
        </div>
      )}

      {isLoadingProject ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-500">
          Loading Revision Brief workspace for {project.productName}...
        </div>
      ) : isGenerating ? (
        <div className="rounded-xl border border-blue-200 bg-white p-12 text-center shadow-xs">
          <SparklesIcon className="mx-auto h-7 w-7 animate-pulse text-blue-600" />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            Synthesizing Structured Revision Brief with Gemini AI...
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Consolidating Artwork coordinates, Change Impact findings, Specification values, and Clarification answers.
          </p>
        </div>
      ) : !viewedBrief ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <FileTextIcon className="mx-auto h-9 w-9 text-slate-300" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            No Revision Brief Generated Yet
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            Generate a structured Revision Brief to inspect element-by-element original vs. proposed copy, enforce clarification blockers, collect reviewer sign-offs, and export an agency-ready PDF.
          </p>
          <button
            type="button"
            disabled={!prereq?.ready}
            onClick={handleGenerate}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <SparklesIcon className="h-3.5 w-3.5" />
            Generate AI Revision Brief
          </button>
        </div>
      ) : (
        <>
          {/* KPI & Overall Approval Dashboard */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* KPIs */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-7">
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <p className="text-[11px] font-medium text-slate-500">
                  Total Instructions
                </p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {stats?.total}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {viewedBrief.panel_groups.length} packaging panels
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 shadow-xs">
                <p className="text-[11px] font-medium text-emerald-700">
                  Approved Items
                </p>
                <p className="mt-1 text-xl font-bold text-emerald-800">
                  {stats?.approved}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-700">
                  {stats?.rejected} rejected
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 shadow-xs">
                <p className="text-[11px] font-medium text-amber-800">
                  Pending / Mod Req
                </p>
                <p className="mt-1 text-xl font-bold text-amber-900">
                  {(stats?.pending ?? 0) + (stats?.modReq ?? 0)}
                </p>
                <p className="mt-0.5 text-[11px] text-amber-800">
                  {stats?.modReq} modifications
                </p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5 shadow-xs">
                <p className="text-[11px] font-medium text-rose-700">
                  Unresolved Blockers
                </p>
                <p className="mt-1 text-xl font-bold text-rose-800">
                  {stats?.unresolved}
                </p>
                <p className="mt-0.5 text-[11px] text-rose-700">
                  Must clear before sign-off
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <p className="text-[11px] font-medium text-slate-500">
                  Version Target
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {viewedBrief.overview.current_version} →{" "}
                  {viewedBrief.overview.proposed_version}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Checklist {stats?.checklistDone}/{viewedBrief.checklist.length}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <p className="text-[11px] font-medium text-slate-500">
                  Brief Status
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {viewedBrief.overallStatus}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">
                  {viewedBrief.versionLabel}
                </p>
              </div>
            </div>

            {/* Overall Approval Sign-Off Panel */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
                  <ShieldCheckIcon className="h-4 w-4 text-blue-600" />
                  Overall Brief Approval Gate
                </h3>
                {eligibility && !eligibility.canApprove && (
                  <span className="rounded bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                    {eligibility.blockers.length} Blocker(s)
                  </span>
                )}
              </div>

              {eligibility && !eligibility.canApprove && (
                <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-2.5 text-[11px] text-rose-900">
                  <p className="font-semibold">Approval Blocked:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {eligibility.blockers.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}

              {!isBriefLocked ? (
                <>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-[11px] font-medium text-slate-600">
                        Reviewer / Approver Name
                      </span>
                      <input
                        type="text"
                        value={reviewerName}
                        onChange={(e) => setReviewerName(e.target.value)}
                        className="mt-1 h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-medium text-slate-600">
                        Sign-Off Note
                      </span>
                      <input
                        type="text"
                        value={approvalNote}
                        onChange={(e) => setApprovalNote(e.target.value)}
                        placeholder="Sign-off comment or condition..."
                        className="mt-1 h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isSaving || !eligibility?.canApprove}
                      onClick={() => handleOverallDecision("Approved")}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <CheckIcon className="h-3.5 w-3.5" />
                      Approve Revision Brief
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleOverallDecision("Under Review")}
                      className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Mark Under Review
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleOverallDecision("Changes Requested")}
                      className="inline-flex h-8 items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                    >
                      Request Changes
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleOverallDecision("Rejected")}
                      className="inline-flex h-8 items-center rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                    >
                      Reject Brief
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-600">
                  {isViewingHistoricalNonActive
                    ? `Viewing archived snapshot ${viewedBrief.versionLabel} (read-only).`
                    : `Brief ${viewedBrief.versionLabel} is finalized as ${viewedBrief.overallStatus}.`}
                </p>
              )}
            </div>
          </div>

          {/* Executive Summary Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Revision Summary
                </span>
                <p className="mt-1 text-xs leading-relaxed text-slate-800">
                  {viewedBrief.overview.revision_summary}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Reason for Revision
                </span>
                <p className="mt-1 text-xs leading-relaxed text-slate-800">
                  {viewedBrief.overview.reason_for_revision}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Executive Summary
                </span>
                <p className="mt-1 text-xs leading-relaxed text-slate-800">
                  {viewedBrief.overview.executive_summary}
                </p>
              </div>
            </div>
          </section>

          {/* Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
            {(
              [
                ["comparison", `Change Comparison (${viewedBrief.instructions.length})`],
                ["panels", `Panel-Wise View (${viewedBrief.panel_groups.length})`],
                [
                  "dependencies",
                  `Dependencies & Unresolved (${viewedBrief.unresolved_items.length})`,
                ],
                [
                  "checklist",
                  `Approval Checklist (${stats?.checklistDone}/${viewedBrief.checklist.length})`,
                ],
                ["history", `Version History (${history.length})`],
              ] as [BriefTab, string][]
            ).map(([tabKey, label]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === tabKey
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          {activeTab === "comparison" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                <div className="relative min-w-[200px] flex-1">
                  <SearchIcon className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter instructions by element, ID, or copy..."
                    className="h-8 w-full rounded-lg border border-slate-200 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Filter by review status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending Review</option>
                  <option value="approved">Approved</option>
                  <option value="modification_requested">Mod Requested</option>
                  <option value="rejected">Rejected</option>
                  <option value="not_applicable">N/A</option>
                </select>
                <select
                  aria-label="Filter by panel"
                  value={panelFilter}
                  onChange={(e) => setPanelFilter(e.target.value)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                >
                  <option value="all">All Panels</option>
                  {panelOptions.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-4 xl:grid-cols-12">
                <div className="xl:col-span-7">
                  <BriefComparisonTable
                    instructions={filteredInstructions}
                    selectedInstructionId={selectedInstruction?.id ?? null}
                    isLocked={isBriefLocked}
                    isSaving={isSaving}
                    defaultReviewerName={reviewerName}
                    onSelect={(id) => setSelectedInstructionId(id)}
                    onDecision={handleItemDecision}
                  />
                </div>
                <div className="xl:col-span-5">
                  <BriefInstructionDetailPanel
                    key={selectedInstruction?.id ?? "none"}
                    instruction={selectedInstruction}
                    isLocked={isBriefLocked}
                    isSaving={isSaving}
                    defaultReviewerName={reviewerName}
                    onDecision={handleItemDecision}
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === "panels" && (
            <div className="grid gap-4 md:grid-cols-2">
              {viewedBrief.panel_groups.map((pg) => {
                const items = viewedBrief.instructions.filter((i) =>
                  pg.instruction_ids.includes(i.id),
                );
                return (
                  <div
                    key={pg.panel_name}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {pg.panel_name}
                      </h3>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                        {items.length} change(s)
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">{pg.summary}</p>
                    <ul className="mt-3 space-y-2">
                      {items.map((inst) => (
                        <li
                          key={inst.id}
                          className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-900">
                              {inst.id} · {inst.element_name}
                            </span>
                            <span className="text-[10px] font-semibold uppercase text-slate-500">
                              {inst.item_status.replace(/_/g, " ")}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-700">
                            {inst.exact_action}
                          </p>
                          <p className="mt-1 font-medium text-blue-700">
                            → {inst.proposed_content}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === "dependencies" && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <h3 className="text-sm font-semibold text-slate-900">
                  Downstream Packaging Dependencies
                </h3>
                {viewedBrief.downstream_dependencies.map((dep) => (
                  <div
                    key={dep.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {dep.area}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          dep.status === "resolved"
                            ? "bg-emerald-100 text-emerald-700"
                            : dep.status === "blocked"
                              ? "bg-rose-100 text-rose-700"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {dep.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-700">{dep.description}</p>
                    {dep.notes && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        {dep.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Unresolved Items &amp; Blockers
                  </h3>
                  <Link
                    href={`/projects/${project.id}/clarifications`}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Resolve in Clarifications →
                  </Link>
                </div>
                {viewedBrief.unresolved_items.length === 0 ? (
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
                    Zero unresolved items recorded in this brief snapshot.
                  </p>
                ) : (
                  viewedBrief.unresolved_items.map((u) => (
                    <div
                      key={u.id}
                      className={`rounded-lg border p-3 text-xs ${
                        u.severity === "critical"
                          ? "border-rose-200 bg-rose-50/50"
                          : "border-amber-200 bg-amber-50/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {u.id} · {u.title}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                            {u.severity}
                          </span>
                          {!isBriefLocked && (
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleResolveBlocker(u.id)}
                              className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              Mark Resolved
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-slate-700">{u.description}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === "checklist" && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <h3 className="text-sm font-semibold text-slate-900">
                  Final Pre-Artwork Revision Checklist
                </h3>
                {viewedBrief.checklist.map((item) => (
                  <label
                    key={item.id}
                    className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs hover:bg-slate-100/70"
                  >
                    <input
                      type="checkbox"
                      checked={item.completed}
                      disabled={isBriefLocked || isSaving}
                      onChange={(e) =>
                        handleChecklistToggle(item.id, e.target.checked)
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    <div className="flex-1">
                      <p
                        className={`font-medium ${
                          item.completed
                            ? "text-slate-400 line-through"
                            : "text-slate-900"
                        }`}
                      >
                        {item.label}
                      </p>
                      <span className="text-[10px] font-semibold text-slate-500">
                        Role: {item.role}
                      </span>
                    </div>
                  </label>
                ))}
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <h3 className="text-sm font-semibold text-slate-900">
                  Approval &amp; Reviewer Sign-Off Audit Log
                </h3>
                <div className="space-y-2">
                  {viewedBrief.approvalRecord.decision_history
                    .slice()
                    .reverse()
                    .map((entry, idx) => (
                      <div
                        key={`${entry.timestamp}-${idx}`}
                        className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            {entry.status} · {entry.actor}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {entry.timestamp.replace("T", " ").slice(0, 16)}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-600">{entry.note}</p>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "history" && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <h3 className="text-sm font-semibold text-slate-900">
                Project Brief Version History ({history.length})
              </h3>
              <div className="divide-y divide-slate-100">
                {history.map((rev) => (
                  <div
                    key={rev.revisionId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-slate-900">
                          {rev.versionLabel}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${overallBadgeClass(
                            rev.overallStatus,
                          )}`}
                        >
                          {rev.overallStatus}
                        </span>
                        {rev.revisionId === activeBrief?.revisionId && (
                          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                            Active
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-slate-500">
                        Created {rev.createdAt.replace("T", " ").slice(0, 16)} ·{" "}
                        {rev.instructions.length} instruction(s) ·{" "}
                        {rev.unresolved_items.length} unresolved
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setViewedRevisionId(rev.revisionId)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {rev.revisionId === viewedBrief.revisionId
                          ? "Viewing"
                          : "Inspect Version"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewModalBrief(rev)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <BriefPdfPreviewModal
        brief={previewModalBrief}
        onClose={() => setPreviewModalBrief(null)}
      />
    </div>
  );
}
