"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArtworkCanvasInspector, type LocateTargetRequest } from "@/components/artwork/ArtworkCanvasInspector";
import { ArtworkElementsSidebar } from "@/components/artwork/ArtworkElementsSidebar";
import { DetectionDetailsPanel } from "@/components/artwork/DetectionDetailsPanel";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckIcon,
  FileTextIcon,
  LayersIcon,
  Minimize2Icon,
  RefreshCwIcon,
  ScanSearchIcon,
  SparklesIcon,
  XIcon,
} from "@/components/icons";
import { artworkAnalysisStorage } from "@/lib/analysis-storage";
import {
  runProjectArtworkAnalysis,
  type AnalysisRunStageId,
} from "@/lib/artwork-intelligence-runner";
import type {
  ArtworkCategory,
  DetectedArtworkElement,
  HumanReviewStatus,
  StoredArtworkAnalysis,
  StoredRenderedPage,
} from "@/lib/artwork-intelligence-types";
import { assetStorage, isChangeRequestComplete } from "@/lib/asset-storage";
import type { StoredProjectAsset } from "@/lib/asset-types";
import { changeImpactStorage } from "@/lib/change-impact-storage";
import { buildCurrentImpactFingerprint } from "@/lib/change-impact-runner";
import { formatBytes } from "@/lib/file-validation";
import { useProjects } from "@/lib/projects-store";
import { useFullscreenFocus } from "@/lib/use-fullscreen-focus";

const PIPELINE_STAGES: { id: AnalysisRunStageId; label: string }[] = [
  { id: "retrieve_pdf", label: "1. Retrieving PDF" },
  { id: "load_pdf", label: "2. Loading document" },
  { id: "extract_pdf_text", label: "3. Native PDF text" },
  { id: "render_pages", label: "4. Rendering pages" },
  { id: "run_ocr", label: "5. Hybrid OCR check" },
  { id: "gemini_analyze", label: "6. Gemini visual analysis" },
  { id: "map_validate", label: "7. Mapping & validation" },
  { id: "persist_results", label: "8. Saving workspace" },
];

interface ArtworkAnalysisWorkspaceProps {
  lockedProjectId?: string;
  initialProjectId?: string;
  initialElementId?: string;
}

export function ArtworkAnalysisWorkspace({
  lockedProjectId,
  initialProjectId,
  initialElementId,
}: ArtworkAnalysisWorkspaceProps) {
  const {
    projects,
    isHydrated,
    getProjectById,
    setProjectCompletedStageCount,
  } = useProjects();

  const [chosenProjectId, setChosenProjectId] = useState<string>(
    lockedProjectId ?? initialProjectId ?? "",
  );

  // Resolve active project cleanly
  const resolvedProjectId =
    lockedProjectId ||
    (chosenProjectId && getProjectById(chosenProjectId)
      ? chosenProjectId
      : initialProjectId && getProjectById(initialProjectId)
        ? initialProjectId
        : projects[0]?.id ?? "");

  const project = getProjectById(resolvedProjectId);

  const [artworkAsset, setArtworkAsset] = useState<StoredProjectAsset | null>(
    null,
  );
  const [stage2Complete, setStage2Complete] = useState(false);
  const [analysis, setAnalysis] = useState<StoredArtworkAnalysis | null>(null);
  const [renderedPages, setRenderedPages] = useState<StoredRenderedPage[]>([]);
  const [isOutdated, setIsOutdated] = useState(false);
  const [loadedForId, setLoadedForId] = useState<string | null>(null);

  // Run state
  const [isRunning, setIsRunning] = useState(false);
  const [activeStage, setActiveStage] = useState<AnalysisRunStageId | null>(
    null,
  );
  const [stageMessage, setStageMessage] = useState<string>("");
  const [runError, setRunError] = useState<string | null>(null);
  const {
    isFullScreen,
    exitFullScreen,
    toggleFullScreen,
  } = useFullscreenFocus(false);
  const [showFsElements, setShowFsElements] = useState(true);
  const [showFsDetails, setShowFsDetails] = useState(true);

  const abortRef = useRef<AbortController | null>(null);

  // Interactive inspection state
  const [currentPageNumber, setCurrentPageNumber] = useState(1);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(
    null,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<
    "All" | ArtworkCategory
  >("All");
  const [hiddenCategories, setHiddenCategories] = useState<
    Set<ArtworkCategory>
  >(() => new Set());
  const [locateRequest, setLocateRequest] =
    useState<LocateTargetRequest | null>(null);

  // Load project artwork & any saved analysis from IndexedDB
  useEffect(() => {
    if (!resolvedProjectId) return;
    let cancelled = false;

    async function load() {
      try {
        const inputs = await assetStorage.getProjectInputs(resolvedProjectId);
        const loaded = await artworkAnalysisStorage.loadForProject(
          resolvedProjectId,
          inputs.artworkAsset,
        );
        if (cancelled) return;

        const s2Done =
          Boolean(inputs.artworkAsset) &&
          Boolean(inputs.specificationAsset) &&
          isChangeRequestComplete(
            inputs.changeRequestFile,
            inputs.changeRequestState,
          );

        const matchedTarget = initialElementId
          ? loaded.analysis?.elements.find((e) => e.id === initialElementId)
          : undefined;

        setArtworkAsset(inputs.artworkAsset);
        setStage2Complete(s2Done);
        setAnalysis(loaded.analysis);
        setRenderedPages(loaded.renderedPages);
        setIsOutdated(loaded.isOutdated);
        setCurrentPageNumber(matchedTarget?.page_number ?? 1);
        setSelectedElementId(matchedTarget?.id ?? null);
        if (matchedTarget?.bounding_box) {
          setLocateRequest({ elementId: matchedTarget.id, nonce: Date.now() });
        }
        setRunError(null);
        setLoadedForId(resolvedProjectId);

        const s3Done = Boolean(
          loaded.analysis &&
            loaded.analysis.status === "completed" &&
            !loaded.isOutdated,
        );
        let nextCount = s2Done ? (s3Done ? 3 : 2) : 1;
        if (s3Done) {
          const fpCheck = await buildCurrentImpactFingerprint(resolvedProjectId);
          const loadedImpact = await changeImpactStorage.loadForProject(
            resolvedProjectId,
            fpCheck.fingerprint,
          );
          if (
            fpCheck.ready &&
            loadedImpact.analysis?.status === "completed" &&
            !loadedImpact.isOutdated
          ) {
            nextCount = 4;
          }
        }
        if (!cancelled) {
          setProjectCompletedStageCount(resolvedProjectId, nextCount);
        }
      } catch (err) {
        if (cancelled) return;
        setRunError(
          err instanceof Error
            ? err.message
            : "Failed to load artwork or saved analysis from IndexedDB.",
        );
        setLoadedForId(resolvedProjectId);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [initialElementId, resolvedProjectId, setProjectCompletedStageCount]);

  // Abort in-flight run if user unmounts
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleRunAnalysis = async () => {
    if (!project || !artworkAsset || isRunning) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setIsRunning(true);
    setRunError(null);
    setActiveStage("retrieve_pdf");
    setStageMessage("Starting artwork intelligence pipeline...");

    try {
      const result = await runProjectArtworkAnalysis({
        project,
        signal: controller.signal,
        onProgress: (ev) => {
          setActiveStage(ev.stage);
          setStageMessage(ev.message);
        },
      });

      setAnalysis(result.analysis);
      setRenderedPages(result.renderedPages);
      setIsOutdated(false);
      setCurrentPageNumber(1);
      setSelectedElementId(result.analysis.elements[0]?.id ?? null);
      setProjectCompletedStageCount(
        project.id,
        stage2Complete ? 3 : 1,
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setRunError("Artwork analysis was cancelled.");
      } else {
        setRunError(
          err instanceof Error
            ? err.message
            : "Artwork analysis failed unexpectedly.",
        );
      }
    } finally {
      abortRef.current = null;
      setIsRunning(false);
      setActiveStage(null);
    }
  };

  const handleCancelAnalysis = () => {
    abortRef.current?.abort();
  };

  const handleSelectElement = useCallback(
    (element: DetectedArtworkElement | null) => {
      if (!element) {
        setSelectedElementId(null);
        return;
      }
      setSelectedElementId(element.id);
      if (element.page_number !== currentPageNumber) {
        setCurrentPageNumber(element.page_number);
      }
    },
    [currentPageNumber],
  );

  const handleLocateElement = useCallback(
    (element: DetectedArtworkElement) => {
      setSelectedElementId(element.id);
      if (element.page_number !== currentPageNumber) {
        setCurrentPageNumber(element.page_number);
      }
      setLocateRequest({ elementId: element.id, nonce: Date.now() });
    },
    [currentPageNumber],
  );

  const handleToggleCategoryVisibility = useCallback(
    (category: ArtworkCategory) => {
      setHiddenCategories((prev) => {
        const next = new Set(prev);
        if (next.has(category)) next.delete(category);
        else next.add(category);
        return next;
      });
    },
    [],
  );

  const handleUpdateReviewStatus = useCallback(
    async (
      elementId: string,
      status: HumanReviewStatus,
      note?: string,
    ) => {
      if (!project) return;
      try {
        const updated = await artworkAnalysisStorage.updateElementReview(
          project.id,
          elementId,
          status,
          note,
        );
        if (updated) {
          setAnalysis(updated);
        }
      } catch (err) {
        setRunError(
          err instanceof Error
            ? err.message
            : "Failed to save detection correction.",
        );
      }
    },
    [project],
  );

  if (!isHydrated && !project) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-[600px] animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">
          Project not found
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Select or create a packaging project before inspecting artwork.
        </p>
        <Link
          href="/projects"
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
        >
          Go to All Projects
        </Link>
      </div>
    );
  }

  const isLoadingWorkspace = loadedForId !== project.id;
  const activeStageIndex = activeStage
    ? PIPELINE_STAGES.findIndex((s) => s.id === activeStage)
    : -1;
  const selectedElement =
    analysis?.elements.find((e) => e.id === selectedElementId) ?? null;

  const ocrWarnings =
    analysis?.pages
      .map((p) => p.ocrWarning)
      .filter((w): w is string => Boolean(w)) ?? [];

  return (
    <div className="space-y-5">
      {/* Top Action & Context Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                <SparklesIcon className="h-3 w-3" />
                AI Artwork Intelligence
              </span>
              <span className="font-mono text-xs text-slate-500">
                {project.sku}
              </span>
              {analysis && !isOutdated && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <CheckIcon className="h-3 w-3" />
                  Analysis Ready
                </span>
              )}
              {analysis && isOutdated && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                  Outdated (Artwork Changed)
                </span>
              )}
            </div>

            <h2 className="truncate text-lg font-semibold text-slate-900">
              {project.productName} — {project.name}
            </h2>

            {artworkAsset ? (
              <p className="text-xs text-slate-500">
                Source PDF:{" "}
                <span className="font-medium text-slate-700">
                  {artworkAsset.fileName}
                </span>{" "}
                ({formatBytes(artworkAsset.fileSize)}
                {typeof artworkAsset.pageCount === "number"
                  ? ` • ${artworkAsset.pageCount} ${artworkAsset.pageCount === 1 ? "page" : "pages"}`
                  : ""}
                )
              </p>
            ) : (
              <p className="text-xs text-amber-700">
                No Original Packaging Artwork PDF uploaded for this project yet.
              </p>
            )}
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
                onClick={handleCancelAnalysis}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <XIcon className="h-3.5 w-3.5" />
                Cancel Analysis
              </button>
            ) : (
              <button
                type="button"
                disabled={!artworkAsset || isLoadingWorkspace}
                onClick={() => {
                  void handleRunAnalysis();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {analysis ? (
                  <>
                    <RefreshCwIcon className="h-3.5 w-3.5" />
                    Re-run Artwork Analysis
                  </>
                ) : (
                  <>
                    <ScanSearchIcon className="h-3.5 w-3.5" />
                    Run Artwork Analysis
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Outdated Analysis Warning */}
      {isOutdated && analysis && !isRunning && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <div>
            <p className="font-semibold">
              Previous analysis is outdated
            </p>
            <p className="mt-0.5 text-amber-900">
              The uploaded packaging PDF changed since the last inspection ({analysis.sourceFileName}). Re-run artwork analysis to inspect the current file.
            </p>
          </div>
          {artworkAsset && (
            <button
              type="button"
              onClick={() => {
                void handleRunAnalysis();
              }}
              className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950"
            >
              Analyze Current PDF
            </button>
          )}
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
              <p className="font-semibold">Artwork Analysis Error</p>
              <p className="mt-0.5">{runError}</p>
            </div>
          </div>
          {artworkAsset && !isRunning && (
            <button
              type="button"
              onClick={() => {
                void handleRunAnalysis();
              }}
              className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
            >
              Retry Analysis
            </button>
          )}
        </div>
      )}

      {/* Processing Progress Experience */}
      {isRunning && (
        <section className="rounded-xl border border-indigo-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Inspecting Packaging Artwork
                </h3>
                <p className="text-xs text-indigo-700">{stageMessage}</p>
              </div>
            </div>
          </div>

          <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {PIPELINE_STAGES.map((stage, idx) => {
              const done = activeStageIndex > idx;
              const current = activeStageIndex === idx;
              return (
                <li
                  key={stage.id}
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    done
                      ? "border-emerald-200 bg-emerald-50/60 text-emerald-800"
                      : current
                        ? "border-indigo-300 bg-indigo-50 text-indigo-900 font-semibold"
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

      {/* Empty / Missing PDF State */}
      {!isLoadingWorkspace && !artworkAsset && !isRunning && (
        <section className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-xs">
          <FileTextIcon className="mx-auto h-9 w-9 text-slate-300" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            Upload an Original Packaging Artwork PDF first
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
            Go to the project workspace to upload your packaging PDF. Once uploaded, return here to extract native PDF text, run OCR fallback, and inspect AI detections.
          </p>
          <Link
            href={`/projects/${project.id}`}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Go to Upload Workspace
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </Link>
        </section>
      )}

      {/* Ready to Analyze State */}
      {!isLoadingWorkspace && artworkAsset && !analysis && !isRunning && (
        <section className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <ScanSearchIcon className="mx-auto h-9 w-9 text-indigo-500" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            Ready to Inspect {artworkAsset.fileName}
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-slate-600">
            PackChange AI will extract native PDF text and coordinates, render high-resolution page previews, apply OCR where text is outlined or rasterized, and classify packaging elements and panels with Gemini Vision.
          </p>
          <button
            type="button"
            onClick={() => {
              void handleRunAnalysis();
            }}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <SparklesIcon className="h-4 w-4" />
            Run Artwork Analysis
          </button>
        </section>
      )}

      {/* Main Analysis Summary + 3-Pane Figma/AutoCAD Inspector */}
      {analysis && !isOutdated && !isRunning && (
        <>
          {/* Analysis Summary */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Artwork Intelligence Summary
                  </h3>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
                    Model: {analysis.modelUsed}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Analyzed{" "}
                    {new Date(analysis.analyzedAt).toLocaleString("en-US", {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                  {analysis.summary.overview}
                </p>
                {ocrWarnings.length > 0 && (
                  <p className="mt-2 rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] text-amber-800">
                    {ocrWarnings[0]}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2.5">
                <p className="text-[11px] text-slate-500">Total Elements</p>
                <p className="mt-0.5 text-lg font-semibold text-slate-900">
                  {analysis.summary.total_elements}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2.5">
                <p className="text-[11px] text-slate-500">Text Elements</p>
                <p className="mt-0.5 text-lg font-semibold text-slate-900">
                  {analysis.summary.text_elements}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2.5">
                <p className="text-[11px] text-slate-500">Visual &amp; Panels</p>
                <p className="mt-0.5 text-lg font-semibold text-slate-900">
                  {analysis.summary.visual_elements}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2.5">
                <p className="text-[11px] text-slate-500">Detected Panels</p>
                <p
                  title={analysis.summary.detected_panels.join(", ")}
                  className="mt-0.5 truncate text-lg font-semibold text-slate-900"
                >
                  {analysis.summary.detected_panels.length}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2.5">
                <p className="text-[11px] text-slate-500">OCR Elements</p>
                <p className="mt-0.5 text-lg font-semibold text-slate-900">
                  {analysis.summary.ocr_elements}
                </p>
              </div>
              <div className="rounded-lg border border-amber-200/80 bg-amber-50/60 px-3 py-2.5">
                <p className="text-[11px] text-amber-800">Human Review</p>
                <p className="mt-0.5 text-lg font-semibold text-amber-900">
                  {analysis.summary.review_required_count}
                </p>
              </div>
            </div>
          </section>

          {/* 3-Column Figma/AutoCAD Inspection Workspace (Zero-Remount Full-Screen Container) */}
          <div
            className={
              isFullScreen
                ? "fixed inset-0 z-50 flex flex-col bg-slate-100"
                : ""
            }
          >
            {isFullScreen && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 shadow-xs">
                <div className="flex min-w-0 items-center gap-2.5 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                    Full-Screen Artwork Inspector
                  </span>
                  <span className="truncate font-semibold text-slate-900">
                    {project.productName} ({project.sku})
                  </span>
                  {artworkAsset && (
                    <span className="hidden truncate font-mono text-[11px] text-slate-500 sm:inline">
                      {artworkAsset.fileName}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFsElements((v) => !v)}
                    className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-semibold ${
                      showFsElements
                        ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    <LayersIcon className="h-3 w-3" />
                    Elements
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFsDetails((v) => !v)}
                    className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-semibold ${
                      showFsDetails
                        ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    Details
                  </button>
                  <button
                    type="button"
                    onClick={exitFullScreen}
                    className="inline-flex h-7 items-center gap-1.5 rounded-md bg-slate-900 px-3 text-[11px] font-semibold text-white hover:bg-slate-800"
                  >
                    <Minimize2Icon className="h-3.5 w-3.5" />
                    Exit Full Screen (Esc)
                  </button>
                </div>
              </div>
            )}

            <div
              className={
                isFullScreen
                  ? `grid min-h-0 flex-1 gap-3 p-3 ${
                      showFsElements && showFsDetails
                        ? "lg:grid-cols-[260px_minmax(0,1fr)_290px] xl:grid-cols-[280px_minmax(0,1fr)_310px]"
                        : showFsElements
                          ? "lg:grid-cols-[280px_minmax(0,1fr)]"
                          : showFsDetails
                            ? "lg:grid-cols-[minmax(0,1fr)_310px]"
                            : "grid-cols-1"
                    }`
                  : "grid gap-4 xl:grid-cols-[290px_minmax(0,1fr)_320px]"
              }
            >
              {(!isFullScreen || showFsElements) && (
                <ArtworkElementsSidebar
                  elements={analysis.elements}
                  selectedElementId={selectedElementId}
                  searchQuery={searchQuery}
                  activeCategoryFilter={activeCategoryFilter}
                  hiddenCategories={hiddenCategories}
                  onSearchChange={setSearchQuery}
                  onCategoryFilterChange={setActiveCategoryFilter}
                  onToggleCategoryVisibility={handleToggleCategoryVisibility}
                  onSelectElement={handleSelectElement}
                  isFullScreen={isFullScreen}
                />
              )}

              <ArtworkCanvasInspector
                pages={analysis.pages}
                renderedPages={renderedPages}
                elements={analysis.elements}
                currentPageNumber={currentPageNumber}
                selectedElementId={selectedElementId}
                hiddenCategories={hiddenCategories}
                locateRequest={locateRequest}
                onPageChange={setCurrentPageNumber}
                onSelectElement={handleSelectElement}
                isFullScreen={isFullScreen}
                onToggleFullScreen={toggleFullScreen}
              />

              {(!isFullScreen || showFsDetails) && (
                <DetectionDetailsPanel
                  key={selectedElement?.id ?? "none"}
                  element={selectedElement}
                  onLocateOnArtwork={handleLocateElement}
                  onUpdateStatus={(elementId, status, note) => {
                    void handleUpdateReviewStatus(elementId, status, note);
                  }}
                  editElementHref={
                    project && selectedElement
                      ? `/projects/${project.id}/artwork-editing?tab=editor&elementId=${encodeURIComponent(selectedElement.id)}`
                      : undefined
                  }
                  isFullScreen={isFullScreen}
                />
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
