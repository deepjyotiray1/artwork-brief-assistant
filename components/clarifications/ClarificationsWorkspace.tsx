"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ClarificationCard } from "@/components/clarifications/ClarificationCard";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckIcon,
  RefreshCwIcon,
  SearchIcon,
  SparklesIcon,
  XIcon,
} from "@/components/icons";
import { buildCurrentImpactFingerprint } from "@/lib/change-impact-runner";
import { changeImpactStorage } from "@/lib/change-impact-storage";
import type { StoredChangeImpactAnalysis } from "@/lib/change-impact-types";
import {
  acceptClarificationOverride,
  checkClarificationsPrerequisites,
  generateProjectClarifications,
  submitAndValidateClarificationAnswer,
} from "@/lib/clarifications-runner";
import { clarificationsStorage } from "@/lib/clarifications-storage";
import {
  CLARIFICATION_CATEGORIES,
  type ClarificationCategory,
  type ClarificationQuestion,
  type ClarificationStatus,
  type StoredClarificationsState,
} from "@/lib/clarifications-types";
import { useProjects } from "@/lib/projects-store";

interface ClarificationsWorkspaceProps {
  lockedProjectId?: string;
  initialProjectId?: string;
}

export function ClarificationsWorkspace({
  lockedProjectId,
  initialProjectId,
}: ClarificationsWorkspaceProps) {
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
        : projects[0]?.id ?? "");

  const project = getProjectById(resolvedProjectId);

  const [prereqReady, setPrereqReady] = useState(false);
  const [prereqReasons, setPrereqReasons] = useState<string[]>([]);
  const [impact, setImpact] = useState<StoredChangeImpactAnalysis | null>(null);
  const [clarifications, setClarifications] =
    useState<StoredClarificationsState | null>(null);
  const [isOutdated, setIsOutdated] = useState(false);
  const [loadedForId, setLoadedForId] = useState<string | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [submittingQuestionId, setSubmittingQuestionId] = useState<
    string | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<
    "All" | ClarificationCategory
  >("All");
  const [statusFilter, setStatusFilter] = useState<"All" | ClarificationStatus>(
    "All",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [testMode, setTestMode] = useState(false);

  useEffect(() => {
    if (!resolvedProjectId) return;
    let cancelled = false;

    async function load() {
      try {
        const prereq = await checkClarificationsPrerequisites(resolvedProjectId);
        const fpCheck = await buildCurrentImpactFingerprint(resolvedProjectId);
        const impactLoaded = await changeImpactStorage.loadForProject(
          resolvedProjectId,
          fpCheck.fingerprint,
        );
        const loadedClar = await clarificationsStorage.loadForProject(
          resolvedProjectId,
          impactLoaded.analysis?.impactId ?? null,
          impactLoaded.analysis?.analyzedAt ?? null,
          impactLoaded.isOutdated,
        );
        if (cancelled) return;

        setPrereqReady(prereq.ready);
        setPrereqReasons(prereq.reasons);
        setImpact(impactLoaded.analysis);
        setClarifications(loadedClar.state);
        setIsOutdated(loadedClar.isOutdated);
        setError(null);
        setNotice(null);
        setLoadedForId(resolvedProjectId);
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load clarification state from IndexedDB.",
        );
        setLoadedForId(resolvedProjectId);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [resolvedProjectId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleGenerate = async () => {
    if (!project || !prereqReady || isGenerating) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setError(null);
    setNotice(null);

    try {
      const nextState = await generateProjectClarifications({
        project,
        signal: controller.signal,
      });
      setClarifications(nextState);
      setIsOutdated(false);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("Clarification generation cancelled.");
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to generate clarification questions.",
        );
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
    }
  };

  const handleSubmitAnswer = async (params: {
    question: ClarificationQuestion;
    submittedAnswer: string;
    answerUnavailable: boolean;
    reviewerComment: string;
    answerSource: "manual" | "ai_suggestion" | "unavailable";
  }) => {
    if (!project || !clarifications || !impact || submittingQuestionId) return;
    setSubmittingQuestionId(params.question.id);
    setError(null);
    setNotice(null);

    try {
      const res = await submitAndValidateClarificationAnswer({
        projectId: project.id,
        question: params.question,
        submittedAnswer: params.submittedAnswer,
        answerUnavailable: params.answerUnavailable,
        reviewerComment: params.reviewerComment,
        answerSource: params.answerSource,
        allQuestions: clarifications.questions,
        impact,
        testMode,
      });

      if (res.updatedClarifications) {
        setClarifications(res.updatedClarifications);
      }
      if (res.updatedImpact) {
        setImpact(res.updatedImpact);
      }
      if (res.validationWarning) {
        setNotice(res.validationWarning);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to validate and save clarification answer.",
      );
    } finally {
      setSubmittingQuestionId(null);
    }
  };

  const handleAcceptOverride = async (
    question: ClarificationQuestion,
    comment: string,
  ) => {
    if (!project) return;
    setError(null);
    setNotice(null);
    setSubmittingQuestionId(question.id);
    try {
      const res = await acceptClarificationOverride({
        projectId: project.id,
        question,
        comment,
      });
      if (res.updatedClarifications) {
        setClarifications(res.updatedClarifications);
      }
      if (res.updatedImpact) {
        setImpact(res.updatedImpact);
      }
      setNotice(
        `Accepted ${question.id} via Reviewer / Test Override (marked TEST DATA - NOT FOR PRODUCTION).`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to accept clarification override.",
      );
    } finally {
      setSubmittingQuestionId(null);
    }
  };

  const handleReopen = async (question: ClarificationQuestion) => {
    if (!project) return;
    setError(null);
    try {
      const updated = await clarificationsStorage.updateQuestions(
        project.id,
        (questions) =>
          questions.map((q) =>
            q.id === question.id
              ? {
                  ...q,
                  status: "pending",
                  answer_unavailable: false,
                  resolved_at: null,
                  updated_at: new Date().toISOString(),
                }
              : q,
          ),
      );
      if (updated) setClarifications(updated);

      for (const fid of question.related_finding_ids) {
        const nextImpact = await changeImpactStorage.updateFindingDecision({
          projectId: project.id,
          findingId: fid,
          decision: "needs_clarification",
          reviewerNote: `Clarification ${question.id} reopened.`,
        });
        if (nextImpact) setImpact(nextImpact);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reopen question.",
      );
    }
  };

  const handleRejectSuggestion = async (question: ClarificationQuestion) => {
    if (!project) return;
    try {
      const updated = await clarificationsStorage.updateQuestions(
        project.id,
        (questions) =>
          questions.map((q) =>
            q.id === question.id
              ? {
                  ...q,
                  suggested_answer_status: "rejected",
                  updated_at: new Date().toISOString(),
                }
              : q,
          ),
      );
      if (updated) setClarifications(updated);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reject suggestion.",
      );
    }
  };

  const filteredQuestions = useMemo(() => {
    if (!clarifications) return [];
    const q = searchQuery.trim().toLowerCase();
    return clarifications.questions.filter((item) => {
      if (categoryFilter !== "All" && item.category !== categoryFilter) {
        return false;
      }
      if (statusFilter !== "All" && item.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.question_title.toLowerCase().includes(q) ||
        item.question_text.toLowerCase().includes(q) ||
        (item.related_element_name ?? "").toLowerCase().includes(q) ||
        item.answer_text.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, clarifications, searchQuery, statusFilter]);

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
  const summary = clarifications?.summary;
  const progressPct =
    summary && summary.total_questions > 0
      ? Math.round((summary.answered_questions / summary.total_questions) * 100)
      : 0;

  return (
    <div className="space-y-5">
      {/* Cross-module Pipeline Sub-navigation */}
      <nav
        aria-label="Intelligence workflow navigation"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            href={`/projects/${project.id}/change-impact`}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Impact Analysis
          </Link>
          <span className="rounded-lg bg-indigo-50 px-3 py-1.5 font-semibold text-indigo-700 ring-1 ring-indigo-200">
            Clarifications
          </span>
          <Link
            href={`/projects/${project.id}/revision-brief`}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium ${
              summary?.ready_for_next_stage
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            Revision Briefs
            <ArrowRightIcon className="h-3 w-3" />
          </Link>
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
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                <SparklesIcon className="h-3 w-3" />
                Clarification &amp; Missing Info Engine
              </span>
              <span className="font-mono text-xs text-slate-500">
                {project.sku}
              </span>
              {clarifications && !isOutdated && summary?.ready_for_next_stage && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <CheckIcon className="h-3 w-3" />
                  All Clarifications Resolved
                </span>
              )}
              {clarifications && isOutdated && (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  Outdated (Impact Changed)
                </span>
              )}
            </div>
            <h2 className="truncate text-lg font-semibold text-slate-900">
              {project.productName} — {project.name}
            </h2>
            <p className="text-xs text-slate-500">
              Resolves missing data, conflicts, and dependency blockers before Revision Brief generation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!lockedProjectId && (
              <select
                aria-label="Select project"
                value={project.id}
                disabled={isGenerating}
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

            <button
              type="button"
              onClick={() => setTestMode((v) => !v)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
                testMode
                  ? "border-amber-300 bg-amber-100 text-amber-900"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {testMode ? "Test Mode: ON (Demo)" : "Test Mode: OFF"}
            </button>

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
                disabled={!prereqReady || isLoading}
                onClick={() => {
                  void handleGenerate();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <RefreshCwIcon className="h-3.5 w-3.5" />
                {clarifications
                  ? "Refresh Clarifications"
                  : "Generate Clarifications"}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Test Mode Banner */}
      {testMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
          <p>
            <strong className="font-semibold">
              TEST MODE ACTIVE — NOT FOR PRODUCTION:
            </strong>{" "}
            Submitted non-empty answers will bypass strict regulatory/lab sign-off checks and resolve as{" "}
            <span className="font-mono font-semibold">answered</span> so you can test Revision Brief (Module 7) &amp; Automated PDF Editing (Module 8).
          </p>
        </div>
      )}

      {/* Prerequisites Missing */}
      {!isLoading && !prereqReady && !isGenerating && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-5 text-xs text-amber-950">
          <h3 className="text-sm font-semibold">
            Complete Change Impact Analysis before generating clarifications
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {prereqReasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <Link
            href={`/projects/${project.id}/change-impact`}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Go to Change Impact Analysis
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </Link>
        </section>
      )}

      {/* Outdated Banner */}
      {isOutdated && clarifications && prereqReady && !isGenerating && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <div>
            <p className="font-semibold">Clarifications are outdated</p>
            <p className="mt-0.5">
              Change Impact Analysis was updated since these questions were generated. Refresh to sync questions while preserving matching answers.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void handleGenerate();
            }}
            className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950"
          >
            Refresh Clarifications
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900"
        >
          <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {notice}
        </div>
      )}

      {isGenerating && (
        <div className="flex items-center gap-3 rounded-xl border border-indigo-200 bg-white p-5 shadow-xs">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
          <div className="text-xs">
            <p className="font-semibold text-slate-900">
              Synthesizing Clarification Questions
            </p>
            <p className="text-indigo-700">
              Checking what is already answered in your uploaded spec &amp; email, grouping dependencies, and linking blocked artwork elements...
            </p>
          </div>
        </div>
      )}

      {!isLoading && prereqReady && !clarifications && !isGenerating && (
        <section className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <SparklesIcon className="mx-auto h-9 w-9 text-indigo-500" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            Generate Smart Clarifications
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-slate-600">
            PackChange AI will synthesize unresolved Change Impact findings, conflicts, and missing data into dependency-ordered clarification questions—skipping anything already answered in your uploaded documents.
          </p>
          <button
            type="button"
            onClick={() => {
              void handleGenerate();
            }}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700"
          >
            <SparklesIcon className="h-4 w-4" />
            Generate Clarifications
          </button>
        </section>
      )}

      {/* Main Clarification Dashboard */}
      {clarifications && !isOutdated && !isGenerating && summary && (
        <>
          {/* Progress Bar + Summary Cards */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Clarification Resolution Progress
                </h3>
                <p className="text-xs text-slate-500">
                  {summary.ready_for_next_stage
                    ? "All critical clarifications are resolved. Ready for Revision Brief generation (Module 7)."
                    : "Revision Brief stage stays locked while pending, blocked, or critical questions remain unresolved."}
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-800">
                {progressPct}% ({summary.answered_questions}/
                {summary.total_questions})
              </span>
            </div>

            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full transition-all duration-300 ${
                  summary.ready_for_next_stage
                    ? "bg-emerald-600"
                    : "bg-indigo-600"
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] text-slate-500">Total Questions</p>
                <p className="mt-0.5 text-lg font-semibold text-slate-900">
                  {summary.total_questions}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-100 bg-emerald-50/50 px-3 py-2.5">
                <p className="text-[11px] text-emerald-700">Answered</p>
                <p className="mt-0.5 text-lg font-semibold text-emerald-800">
                  {summary.answered_questions}
                </p>
              </div>
              <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 px-3 py-2.5">
                <p className="text-[11px] text-indigo-700">
                  Pending / Needs Review
                </p>
                <p className="mt-0.5 text-lg font-semibold text-indigo-800">
                  {summary.pending_questions + summary.needs_review_questions}
                </p>
              </div>
              <div className="rounded-lg border border-amber-200/80 bg-amber-50/50 px-3 py-2.5">
                <p className="text-[11px] text-amber-800">
                  Blocked Artwork Changes
                </p>
                <p className="mt-0.5 text-lg font-semibold text-amber-900">
                  {summary.blocked_artwork_changes_count}
                </p>
              </div>
              <div className="rounded-lg border border-rose-200/80 bg-rose-50/50 px-3 py-2.5">
                <p className="text-[11px] text-rose-700">
                  Critical Unresolved
                </p>
                <p className="mt-0.5 text-lg font-semibold text-rose-800">
                  {summary.critical_unresolved_count}
                </p>
              </div>
            </div>

            {clarifications.autoResolvedNotes.length > 0 && (
              <details className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs">
                <summary className="cursor-pointer font-semibold text-slate-700">
                  Already answered in uploaded documents (
                  {clarifications.autoResolvedNotes.length} skipped)
                </summary>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-600">
                  {clarifications.autoResolvedNotes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          {/* Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(["All", ...CLARIFICATION_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                    categoryFilter === cat
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search questions..."
                  className="h-8 w-44 rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter by clarification status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as "All" | ClarificationStatus)
                }
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
              >
                <option value="All">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="needs_review">Needs Review</option>
                <option value="blocked">Blocked</option>
                <option value="answered">Answered</option>
              </select>
            </div>
          </div>

          {/* Question Cards */}
          {filteredQuestions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
              No clarification questions match your filters.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredQuestions.map((question) => (
                <ClarificationCard
                  key={`${question.id}-${question.updated_at}`}
                  projectId={project.id}
                  question={question}
                  isSubmitting={submittingQuestionId === question.id}
                  onSubmitAnswer={(params) => {
                    void handleSubmitAnswer(params);
                  }}
                  onReopen={(q) => {
                    void handleReopen(q);
                  }}
                  onAcceptOverride={(q, comment) => {
                    void handleAcceptOverride(q, comment);
                  }}
                  onRejectSuggestion={(q) => {
                    void handleRejectSuggestion(q);
                  }}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
