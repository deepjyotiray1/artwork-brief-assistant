"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChangeImpactTable } from "@/components/change-impact/ChangeImpactTable";
import { ConflictsAndMissingSection } from "@/components/change-impact/ConflictsAndMissingSection";
import { EvidenceDetailPanel } from "@/components/change-impact/EvidenceDetailPanel";
import { ImpactDependencyGraph } from "@/components/change-impact/ImpactDependencyGraph";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckIcon,
  GitCompareIcon,
  LockIcon,
  RefreshCwIcon,
  SearchIcon,
  SparklesIcon,
  XIcon,
} from "@/components/icons";
import {
  buildCurrentImpactFingerprint,
  runProjectChangeImpactAnalysis,
  type ChangeImpactRunStage,
} from "@/lib/change-impact-runner";
import { changeImpactStorage } from "@/lib/change-impact-storage";
import { clarificationsStorage } from "@/lib/clarifications-storage";
import type {
  FindingHumanDecision,
  ImpactChangeType,
  ImpactConflict,
  ImpactMissingInfo,
  StoredChangeImpactAnalysis,
} from "@/lib/change-impact-types";
import { useProjects } from "@/lib/projects-store";

const RUN_STAGES: { id: ChangeImpactRunStage; label: string }[] = [
  { id: "load_inputs", label: "1. Load Artwork & Inputs" },
  { id: "parse_spec", label: "2. Parse Specification" },
  { id: "parse_request", label: "3. Parse Change Request" },
  { id: "ai_reasoning", label: "4. AI Dependency Reasoning" },
  { id: "persist", label: "5. Save Findings" },
];

type WorkspaceTab = "table" | "graph" | "conflicts";

interface ChangeImpactWorkspaceProps {
  lockedProjectId?: string;
  initialProjectId?: string;
}

export function ChangeImpactWorkspace({
  lockedProjectId,
  initialProjectId,
}: ChangeImpactWorkspaceProps) {
  const {
    projects,
    isHydrated,
    getProjectById,
    setProjectCompletedStageCount,
  } = useProjects();

  const [chosenProjectId, setChosenProjectId] = useState<string>(
    lockedProjectId ?? initialProjectId ?? "",
  );

  const resolvedProjectId =
    lockedProjectId ||
    (chosenProjectId && getProjectById(chosenProjectId)
      ? chosenProjectId
      : initialProjectId && getProjectById(initialProjectId)
        ? initialProjectId
        : projects[0]?.id ?? "");

  const project = getProjectById(resolvedProjectId);

  const [prereqReady, setPrereqReady] = useState(false);
  const [missingPrereqs, setMissingPrereqs] = useState<string[]>([]);
  const [analysis, setAnalysis] = useState<StoredChangeImpactAnalysis | null>(
    null,
  );
  const [isOutdated, setIsOutdated] = useState(false);
  const [loadedForId, setLoadedForId] = useState<string | null>(null);

  const [isRunning, setIsRunning] = useState(false);
  const [activeStage, setActiveStage] = useState<ChangeImpactRunStage | null>(
    null,
  );
  const [stageMessage, setStageMessage] = useState("");
  const [runError, setRunError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("table");
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(
    null,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"All" | ImpactChangeType>("All");
  const [decisionFilter, setDecisionFilter] = useState<
    "All" | FindingHumanDecision
  >("All");

  useEffect(() => {
    if (!resolvedProjectId) return;
    let cancelled = false;

    async function load() {
      try {
        const fpCheck = await buildCurrentImpactFingerprint(resolvedProjectId);
        const loaded = await changeImpactStorage.loadForProject(
          resolvedProjectId,
          fpCheck.fingerprint,
        );
        if (cancelled) return;

        setPrereqReady(fpCheck.ready);
        setMissingPrereqs(fpCheck.missingReasons);
        setAnalysis(loaded.analysis);
        setIsOutdated(loaded.isOutdated);
        setSelectedFindingId(loaded.analysis?.findings[0]?.id ?? null);
        setRunError(null);
        setLoadedForId(resolvedProjectId);

        if (fpCheck.ready) {
          const s4Done = Boolean(
            loaded.analysis &&
              loaded.analysis.status === "completed" &&
              !loaded.isOutdated,
          );
          setProjectCompletedStageCount(resolvedProjectId, s4Done ? 4 : 3);
        }
      } catch (err) {
        if (cancelled) return;
        setRunError(
          err instanceof Error
            ? err.message
            : "Failed to load Change Impact Analysis from IndexedDB.",
        );
        setLoadedForId(resolvedProjectId);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [resolvedProjectId, setProjectCompletedStageCount]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleRunAnalysis = async () => {
    if (!project || !prereqReady || isRunning) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setIsRunning(true);
    setRunError(null);
    setActiveStage("load_inputs");
    setStageMessage("Initializing Change Impact Analysis...");

    try {
      const result = await runProjectChangeImpactAnalysis({
        project,
        signal: controller.signal,
        onProgress: (ev) => {
          setActiveStage(ev.stage);
          setStageMessage(ev.message);
        },
      });

      setAnalysis(result);
      setIsOutdated(false);
      setSelectedFindingId(result.findings[0]?.id ?? null);
      setProjectCompletedStageCount(project.id, 4);
      await clarificationsStorage
        .markOutdatedForProject(project.id)
        .catch(() => undefined);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setRunError("Change Impact Analysis was cancelled.");
      } else {
        setRunError(
          err instanceof Error
            ? err.message
            : "Change Impact Analysis failed unexpectedly.",
        );
      }
    } finally {
      abortRef.current = null;
      setIsRunning(false);
      setActiveStage(null);
    }
  };

  const handleUpdateDecision = async (params: {
    findingId: string;
    decision: FindingHumanDecision;
    updatedValue?: string;
    reviewerNote?: string;
  }) => {
    if (!project) return;
    try {
      const updated = await changeImpactStorage.updateFindingDecision({
        projectId: project.id,
        ...params,
      });
      if (updated) setAnalysis(updated);
    } catch (err) {
      setRunError(
        err instanceof Error ? err.message : "Failed to save review decision.",
      );
    }
  };

  const handleUpdateConflict = async (params: {
    conflictId: string;
    status: ImpactConflict["human_status"];
    resolutionNote: string;
  }) => {
    if (!project) return;
    try {
      const updated = await changeImpactStorage.updateConflictStatus({
        projectId: project.id,
        ...params,
      });
      if (updated) setAnalysis(updated);
    } catch (err) {
      setRunError(
        err instanceof Error
          ? err.message
          : "Failed to save conflict resolution.",
      );
    }
  };

  const handleUpdateMissingInfo = async (params: {
    missingId: string;
    status: ImpactMissingInfo["human_status"];
    userAnswer: string;
  }) => {
    if (!project) return;
    try {
      const updated = await changeImpactStorage.updateMissingInfoAnswer({
        projectId: project.id,
        ...params,
      });
      if (updated) setAnalysis(updated);
    } catch (err) {
      setRunError(
        err instanceof Error
          ? err.message
          : "Failed to save missing info answer.",
      );
    }
  };

  const filteredFindings = useMemo(() => {
    if (!analysis) return [];
    const q = searchQuery.trim().toLowerCase();
    return analysis.findings.filter((f) => {
      if (typeFilter !== "All" && f.change_type !== typeFilter) return false;
      if (decisionFilter !== "All" && f.human_decision !== decisionFilter) {
        return false;
      }
      if (!q) return true;
      return (
        f.element_name.toLowerCase().includes(q) ||
        f.current_value.toLowerCase().includes(q) ||
        f.updated_value.toLowerCase().includes(q) ||
        f.artwork_panel.toLowerCase().includes(q) ||
        f.ai_reasoning.toLowerCase().includes(q)
      );
    });
  }, [analysis, decisionFilter, searchQuery, typeFilter]);

  if (!isHydrated && !project) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">
          Project not found
        </h2>
        <Link
          href="/projects"
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
        >
          Go to All Projects
        </Link>
      </div>
    );
  }

  const isLoading = loadedForId !== project.id;
  const activeStageIndex = activeStage
    ? RUN_STAGES.findIndex((s) => s.id === activeStage)
    : -1;
  const selectedFinding =
    analysis?.findings.find((f) => f.id === selectedFindingId) ?? null;

  return (
    <div className="space-y-5">
      {/* Cross-module Pipeline Sub-navigation */}
      <nav
        aria-label="Intelligence workflow navigation"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-lg bg-indigo-50 px-3 py-1.5 font-semibold text-indigo-700 ring-1 ring-indigo-200">
            Impact Analysis
          </span>
          <Link
            href={`/projects/${project.id}/clarifications`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            Clarifications
            <ArrowRightIcon className="h-3 w-3" />
          </Link>
          <Link
            href={`/projects/${project.id}/revision-brief`}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium ${
              analysis && !isOutdated
                ? "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                : "border-slate-200 bg-slate-50 text-slate-500"
            }`}
          >
            {(!analysis || isOutdated) && <LockIcon className="h-3 w-3" />}
            Revision Briefs
          </Link>
        </div>

        <Link
          href={`/projects/${project.id}`}
          className="text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          Project Workspace →
        </Link>
      </nav>

      {/* Top Action Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                <SparklesIcon className="h-3 w-3" />
                Change Impact Intelligence
              </span>
              <span className="font-mono text-xs text-slate-500">
                {project.sku}
              </span>
              {analysis && !isOutdated && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <CheckIcon className="h-3 w-3" />
                  Impact Analyzed
                </span>
              )}
              {analysis && isOutdated && (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                  Outdated (Inputs Changed)
                </span>
              )}
            </div>

            <h2 className="truncate text-lg font-semibold text-slate-900">
              {project.productName} — {project.name}
            </h2>
            <p className="text-xs text-slate-500">
              Cross-references extracted artwork detections, product specification, and product team change request.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!lockedProjectId && (
              <select
                aria-label="Select project"
                value={project.id}
                disabled={isRunning}
                onChange={(e) => setChosenProjectId(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.productName} ({p.sku})
                  </option>
                ))}
              </select>
            )}

            <Link
              href={`/projects/${project.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Project Workspace
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </Link>

            {isRunning ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <XIcon className="h-3.5 w-3.5" />
                Cancel
              </button>
            ) : (
              <button
                type="button"
                disabled={!prereqReady || isLoading}
                onClick={() => {
                  void handleRunAnalysis();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {analysis ? (
                  <>
                    <RefreshCwIcon className="h-3.5 w-3.5" />
                    Re-run Change Impact
                  </>
                ) : (
                  <>
                    <GitCompareIcon className="h-3.5 w-3.5" />
                    Run Change Impact Analysis
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Prerequisites Incomplete */}
      {!isLoading && !prereqReady && !isRunning && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-5 text-xs text-amber-950">
          <h3 className="text-sm font-semibold">
            Complete prior stages before running Change Impact Analysis
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {missingPrereqs.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <Link
              href={`/projects/${project.id}`}
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Go to Project Uploads
            </Link>
            <Link
              href={`/projects/${project.id}/artwork`}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Open Artwork Intelligence
            </Link>
          </div>
        </section>
      )}

      {/* Outdated Warning */}
      {isOutdated && analysis && prereqReady && !isRunning && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <div>
            <p className="font-semibold">Change Impact Analysis is outdated</p>
            <p className="mt-0.5 text-amber-900">
              Your artwork analysis, product specification, or change request changed since the last run. Re-run to refresh findings.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void handleRunAnalysis();
            }}
            className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950"
          >
            Re-run Now
          </button>
        </div>
      )}

      {/* Error Banner */}
      {runError && (
        <div
          role="alert"
          className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900"
        >
          <div className="flex items-start gap-2">
            <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold">Change Impact Analysis Error</p>
              <p className="mt-0.5">{runError}</p>
            </div>
          </div>
          {prereqReady && !isRunning && (
            <button
              type="button"
              onClick={() => {
                void handleRunAnalysis();
              }}
              className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Running Progress */}
      {isRunning && (
        <section className="rounded-xl border border-indigo-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2.5">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Running Dependency &amp; Impact Reasoning
              </h3>
              <p className="text-xs text-indigo-700">{stageMessage}</p>
            </div>
          </div>
          <ol className="mt-4 grid gap-2 sm:grid-cols-5">
            {RUN_STAGES.map((stage, idx) => {
              const done = activeStageIndex > idx;
              const current = activeStageIndex === idx;
              return (
                <li
                  key={stage.id}
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    done
                      ? "border-emerald-200 bg-emerald-50/60 text-emerald-800"
                      : current
                        ? "border-indigo-300 bg-indigo-50 font-semibold text-indigo-900"
                        : "border-slate-200 bg-slate-50 text-slate-400"
                  }`}
                >
                  {done ? `✓ ${stage.label}` : stage.label}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* Ready to Run Prompt */}
      {!isLoading && prereqReady && !analysis && !isRunning && (
        <section className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <GitCompareIcon className="mx-auto h-9 w-9 text-indigo-500" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            Ready to Analyze Change Impact
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-slate-600">
            All inputs and Artwork Intelligence detections are ready. Run Change Impact Analysis to map direct requests, discover implied packaging dependencies, detect spec conflicts, and flag missing details.
          </p>
          <button
            type="button"
            onClick={() => {
              void handleRunAnalysis();
            }}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <SparklesIcon className="h-4 w-4" />
            Run Change Impact Analysis
          </button>
        </section>
      )}

      {/* Main Dashboard Output */}
      {analysis && !isOutdated && !isRunning && (
        <>
          {/* 5 Summary Cards */}
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-medium text-slate-500">
                Direct Changes Detected
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-blue-700">
                {analysis.summary.direct_changes_count}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-medium text-slate-500">
                Implied Changes Detected
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-purple-700">
                {analysis.summary.implied_changes_count}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-medium text-slate-500">
                Conflicts Found
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-rose-700">
                {analysis.summary.conflicts_count}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-medium text-slate-500">
                Missing Information
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-amber-700">
                {analysis.summary.missing_info_count}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
              <p className="text-[11px] font-medium text-amber-900">
                Human Review Required
              </p>
              <p className="mt-1.5 text-2xl font-semibold text-amber-900">
                {analysis.summary.human_review_required_count}
              </p>
            </div>
          </section>

          {/* AI Overview + Spec Context */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Executive Impact Overview
              </h3>
              <span className="font-mono text-[11px] text-slate-500">
                Model: {analysis.modelUsed} • Spec:{" "}
                {analysis.specificationSummary.fileName} (
                {analysis.specificationSummary.extractedLineCount} lines)
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
              {analysis.summary.overview}
            </p>
          </section>

          {/* Navigation Tabs + Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-xs">
              <button
                type="button"
                onClick={() => setActiveTab("table")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === "table"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Impact Table &amp; Evidence ({analysis.findings.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("graph")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === "graph"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Impact Dependency Graph
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("conflicts")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === "conflicts"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Conflicts &amp; Missing Info (
                {analysis.conflicts.length + analysis.missingInfo.length})
              </button>
            </div>

            {activeTab === "table" && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter findings..."
                    className="h-8 w-44 rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Filter by change type"
                  value={typeFilter}
                  onChange={(e) =>
                    setTypeFilter(e.target.value as "All" | ImpactChangeType)
                  }
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                >
                  <option value="All">All Types</option>
                  <option value="direct">Direct</option>
                  <option value="implied">Implied</option>
                  <option value="review_required">Review Required</option>
                </select>
                <select
                  aria-label="Filter by human decision"
                  value={decisionFilter}
                  onChange={(e) =>
                    setDecisionFilter(
                      e.target.value as "All" | FindingHumanDecision,
                    )
                  }
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                >
                  <option value="All">All Statuses</option>
                  <option value="pending">Pending Review</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="edited">Edited</option>
                  <option value="needs_clarification">
                    Needs Clarification
                  </option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
            )}
          </div>

          {/* Tab Content */}
          {activeTab === "table" && (
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
              <ChangeImpactTable
                findings={filteredFindings}
                selectedFindingId={selectedFindingId}
                onSelectFinding={(f) => setSelectedFindingId(f.id)}
              />
              <EvidenceDetailPanel
                key={selectedFinding?.id ?? "none"}
                projectId={project.id}
                finding={selectedFinding}
                onUpdateDecision={(params) => {
                  void handleUpdateDecision(params);
                }}
              />
            </div>
          )}

          {activeTab === "graph" && (
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
              <ImpactDependencyGraph
                requests={analysis.parsedRequests}
                findings={analysis.findings}
                conflicts={analysis.conflicts}
                missingInfo={analysis.missingInfo}
                selectedFindingId={selectedFindingId}
                onSelectFinding={(f) => setSelectedFindingId(f.id)}
              />
              <EvidenceDetailPanel
                key={`graph-${selectedFinding?.id ?? "none"}`}
                projectId={project.id}
                finding={selectedFinding}
                onUpdateDecision={(params) => {
                  void handleUpdateDecision(params);
                }}
              />
            </div>
          )}

          {activeTab === "conflicts" && (
            <ConflictsAndMissingSection
              projectId={project.id}
              conflicts={analysis.conflicts}
              missingInfo={analysis.missingInfo}
              onUpdateConflict={(params) => {
                void handleUpdateConflict(params);
              }}
              onUpdateMissingInfo={(params) => {
                void handleUpdateMissingInfo(params);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
