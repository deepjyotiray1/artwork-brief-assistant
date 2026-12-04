"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BeforeAfterComparisonViewer } from "@/components/artwork-editing/BeforeAfterComparisonViewer";
import { RevisedPdfPreviewModal } from "@/components/artwork-editing/RevisedPdfPreviewModal";
import { InternalArtworkEditor } from "@/components/artwork-editor/InternalArtworkEditor";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckIcon,
  DownloadIcon,
  EyeIcon,
  FileTextIcon,
  HistoryIcon,
  LayersIcon,
  LockIcon,
  Minimize2Icon,
  RefreshCwIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UploadCloudIcon,
  XIcon,
} from "@/components/icons";
import { downloadArtworkEditReportPdf } from "@/lib/artwork-editing/report-pdf";
import {
  type ArtworkEditingPrerequisites,
  checkArtworkEditingPrerequisites,
  recordFinalArtworkEditSignOff,
  recordManualEditItemReview,
  runAutomatedPdfEditing,
} from "@/lib/artwork-editing-runner";
import { artworkEditStorage } from "@/lib/artwork-editing-storage";
import type {
  AppliedInstructionResult,
  ManualEditReviewDecision,
  RevisionReplacementAsset,
  StoredEditedArtworkVersion,
  StoredEditedRenderedPage,
} from "@/lib/artwork-editing-types";
import { useProjects } from "@/lib/projects-store";
import { useFullscreenFocus } from "@/lib/use-fullscreen-focus";

interface ArtworkEditingWorkspaceProps {
  lockedProjectId?: string;
  initialProjectId?: string;
  initialTab?: EditTab;
  initialElementId?: string;
}

type EditTab = "comparison" | "details" | "history" | "editor";

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function outcomeBadgeClass(status: AppliedInstructionResult["status"]): string {
  switch (status) {
    case "applied":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "applied_with_warnings":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "manual_required":
    case "failed":
    case "blocked_clarification":
      return "border-rose-200 bg-rose-50 text-rose-700";
    default:
      return "border-slate-200 bg-slate-100 text-slate-600";
  }
}

export function ArtworkEditingWorkspace({
  lockedProjectId,
  initialProjectId,
  initialTab,
  initialElementId,
}: ArtworkEditingWorkspaceProps) {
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
  const [prereq, setPrereq] = useState<ArtworkEditingPrerequisites | null>(null);
  const [activeEdit, setActiveEdit] =
    useState<StoredEditedArtworkVersion | null>(null);
  const [history, setHistory] = useState<StoredEditedArtworkVersion[]>([]);
  const [viewedEditId, setViewedEditId] = useState<string | null>(null);
  const [revisedRenderedPages, setRevisedRenderedPages] = useState<
    StoredEditedRenderedPage[]
  >([]);
  const [replacementAssets, setReplacementAssets] = useState<
    RevisionReplacementAsset[]
  >([]);

  const [isProcessing, setIsProcessing] = useState(false);
  const [progressMsg, setProgressMsg] = useState("");
  const [isSavingReview, setIsSavingReview] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<EditTab>(
    initialTab ?? "comparison",
  );
  const [selectedInstructionId, setSelectedInstructionId] = useState<
    string | null
  >(null);
  const [reviewerName, setReviewerName] = useState("Prepress Lead");
  const [signOffNote, setSignOffNote] = useState("");

  const [previewPdfBlob, setPreviewPdfBlob] = useState<Blob | null>(null);
  const [previewFileName, setPreviewFileName] = useState("");

  const {
    isFullScreen,
    exitFullScreen,
    toggleFullScreen,
  } = useFullscreenFocus(false);
  const [showFsInspector, setShowFsInspector] = useState(true);

  const abortRef = useRef<AbortController | null>(null);

  const loadWorkspace = useCallback(async (projId: string, focusEditId?: string) => {
    const pCheck = await checkArtworkEditingPrerequisites(projId);
    const loadedEdits = await artworkEditStorage.loadProjectEdits(
      projId,
      pCheck.fingerprint,
    );
    const replacements = await artworkEditStorage.loadReplacementAssets(projId);

    const targetEditId =
      focusEditId ?? loadedEdits.activeEdit?.editId ?? loadedEdits.history[0]?.editId ?? null;
    const revPages = targetEditId
      ? await artworkEditStorage.loadRenderedPages(targetEditId)
      : [];

    return { pCheck, loadedEdits, replacements, targetEditId, revPages };
  }, []);

  useEffect(() => {
    if (!isHydrated || !project) return;
    let cancelled = false;

    loadWorkspace(project.id)
      .then(({ pCheck, loadedEdits, replacements, targetEditId, revPages }) => {
        if (cancelled) return;
        setPrereq(pCheck);
        setActiveEdit(loadedEdits.activeEdit);
        setHistory(loadedEdits.history);
        setViewedEditId(targetEditId);
        setRevisedRenderedPages(revPages);
        setReplacementAssets(replacements);
        setSelectedInstructionId(
          loadedEdits.activeEdit?.results[0]?.instructionId ?? null,
        );
        if (loadedEdits.activeEdit?.finalSignOff.signedBy) {
          setReviewerName(loadedEdits.activeEdit.finalSignOff.signedBy);
        }
        setErrorMessage(null);
        setLoadedForId(project.id);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Failed to load Automated Artwork Editing workspace.",
        );
        setLoadedForId(project.id);
      });

    return () => {
      cancelled = true;
    };
  }, [isHydrated, project, loadWorkspace]);

  const viewedEdit = useMemo(() => {
    if (history.length === 0 && !activeEdit) return null;
    if (viewedEditId) {
      const found = history.find((h) => h.editId === viewedEditId);
      if (found) {
        if (activeEdit && found.editId === activeEdit.editId && activeEdit.isOutdated) {
          return activeEdit;
        }
        return found;
      }
    }
    return activeEdit ?? history[0] ?? null;
  }, [activeEdit, history, viewedEditId]);

  const selectedResult = useMemo(() => {
    if (!viewedEdit) return null;
    return (
      viewedEdit.results.find(
        (r) => r.instructionId === selectedInstructionId,
      ) ??
      viewedEdit.results[0] ??
      null
    );
  }, [viewedEdit, selectedInstructionId]);

  const handleRunEditing = async () => {
    if (!project) return;
    setErrorMessage(null);
    setSuccessToast(null);
    setIsProcessing(true);
    setProgressMsg("Initializing PDF editing pipeline...");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const created = await runAutomatedPdfEditing({
        project,
        signal: controller.signal,
        onProgress: (msg) => setProgressMsg(msg),
      });
      const state = await loadWorkspace(project.id, created.editId);
      setPrereq(state.pCheck);
      setActiveEdit(state.loadedEdits.activeEdit ?? created);
      setHistory(state.loadedEdits.history);
      setViewedEditId(created.editId);
      setRevisedRenderedPages(state.revPages);
      setSelectedInstructionId(created.results[0]?.instructionId ?? null);
      setSuccessToast(
        `Generated Revised Artwork ${created.artworkVersionLabel} (${created.summary.appliedCount + created.summary.appliedWithWarningsCount} applied, ${created.summary.manualRequiredCount} manual required).`,
      );
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setErrorMessage(
          err instanceof Error ? err.message : "PDF artwork editing failed.",
        );
      }
    } finally {
      abortRef.current = null;
      setIsProcessing(false);
      setProgressMsg("");
    }
  };

  const handleSelectVersion = async (editId: string) => {
    setViewedEditId(editId);
    const pages = await artworkEditStorage.loadRenderedPages(editId);
    setRevisedRenderedPages(pages);
  };

  const handlePreviewRevisedPdf = async (edit: StoredEditedArtworkVersion) => {
    const blob = await artworkEditStorage.loadRevisedPdfBlob(edit.editId);
    if (!blob) {
      setErrorMessage("Revised PDF binary not found in local IndexedDB.");
      return;
    }
    setPreviewFileName(edit.revisedPdfFileName);
    setPreviewPdfBlob(blob);
  };

  const handleDownloadRevisedPdf = async (edit: StoredEditedArtworkVersion) => {
    const blob = await artworkEditStorage.loadRevisedPdfBlob(edit.editId);
    if (!blob) {
      setErrorMessage("Revised PDF binary not found in local IndexedDB.");
      return;
    }
    triggerBlobDownload(blob, edit.revisedPdfFileName);
  };

  const handleDownloadOriginalPdf = () => {
    if (!prereq?.artworkAsset) return;
    triggerBlobDownload(
      prereq.artworkAsset.blob,
      prereq.artworkAsset.fileName,
    );
  };

  const handleUploadReplacementAsset = async (
    instructionId: string,
    file: File | undefined,
  ) => {
    if (!project || !file) return;
    if (!/^image\/(png|jpeg|jpg)$/i.test(file.type)) {
      setErrorMessage("Upload a PNG or JPEG image for visual replacement.");
      return;
    }
    setErrorMessage(null);
    const rec: RevisionReplacementAsset = {
      instructionId,
      fileName: file.name,
      mimeType: file.type,
      fileSize: file.size,
      uploadedAt: new Date().toISOString(),
      blob: file,
    };
    await artworkEditStorage.saveReplacementAsset(project.id, rec);
    const updatedList = await artworkEditStorage.loadReplacementAssets(
      project.id,
    );
    setReplacementAssets(updatedList);
    setSuccessToast(
      `Attached authorized replacement image "${file.name}" for ${instructionId}. Re-run Automated Editing to embed it into a new PDF version.`,
    );
  };

  const handleItemManualDecision = async (
    instructionId: string,
    decision: ManualEditReviewDecision,
    note: string,
  ) => {
    if (!viewedEdit || !project) return;
    setIsSavingReview(true);
    try {
      const updated = await recordManualEditItemReview({
        version: viewedEdit,
        instructionId,
        decision,
        note,
        actor: reviewerName,
      });
      const state = await loadWorkspace(project.id, updated.editId);
      setActiveEdit(state.loadedEdits.activeEdit);
      setHistory(state.loadedEdits.history);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to save item review.",
      );
    } finally {
      setIsSavingReview(false);
    }
  };

  const handleFinalSignOff = async (
    status: "verified_ready" | "requires_manual_rework",
  ) => {
    if (!viewedEdit || !project) return;
    setErrorMessage(null);
    setSuccessToast(null);
    setIsSavingReview(true);
    try {
      const updated = await recordFinalArtworkEditSignOff({
        version: viewedEdit,
        status,
        signedBy: reviewerName,
        note: signOffNote,
      });
      const state = await loadWorkspace(project.id, updated.editId);
      setActiveEdit(state.loadedEdits.activeEdit);
      setHistory(state.loadedEdits.history);
      setSignOffNote("");
      setSuccessToast(
        status === "verified_ready"
          ? `Artwork revision ${updated.artworkVersionLabel} verified & Stage 6 marked complete.`
          : `Flagged ${updated.artworkVersionLabel} for manual prepress rework.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to save final sign-off.",
      );
    } finally {
      setIsSavingReview(false);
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
        <Link
          href="/projects"
          className="mt-4 inline-flex items-center rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white"
        >
          Back to Projects
        </Link>
      </div>
    );
  }

  const isLoadingProject = loadedForId !== project.id;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Cross-Module Pipeline Navigation */}
      <nav
        aria-label="Workflow pipeline navigation"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            href={`/projects/${project.id}/artwork`}
            className="rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"
          >
            Artwork Analysis
          </Link>
          <ArrowRightIcon className="h-3.5 w-3.5 text-slate-300" />
          <Link
            href={`/projects/${project.id}/change-impact`}
            className="rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"
          >
            Change Impact
          </Link>
          <ArrowRightIcon className="h-3.5 w-3.5 text-slate-300" />
          <Link
            href={`/projects/${project.id}/clarifications`}
            className="rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"
          >
            Clarifications
          </Link>
          <ArrowRightIcon className="h-3.5 w-3.5 text-slate-300" />
          <Link
            href={`/projects/${project.id}/revision-brief`}
            className="rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"
          >
            Revision Brief
          </Link>
          <ArrowRightIcon className="h-3.5 w-3.5 text-slate-300" />
          <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2.5 py-1 font-semibold text-blue-700 ring-1 ring-blue-200/70">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
            Artwork Editing
          </span>
          <ArrowRightIcon className="h-3.5 w-3.5 text-slate-300" />
          <Link
            href={`/projects/${project.id}/verification`}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              viewedEdit && !viewedEdit.isOutdated
                ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
                : "text-slate-500 hover:bg-slate-100"
            }`}
          >
            {(!viewedEdit || viewedEdit.isOutdated) && (
              <LockIcon className="h-3 w-3" />
            )}
            Quality Verification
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
              <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                <SparklesIcon className="h-3 w-3" />
                Module 8 · Automated PDF Artwork Engine
              </span>
              <span className="font-mono text-xs text-slate-500">
                {project.sku}
              </span>
              {viewedEdit && (
                <>
                  <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                    {viewedEdit.originalArtworkVersionLabel} →{" "}
                    {viewedEdit.artworkVersionLabel}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      viewedEdit.processingStatus === "completed"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : viewedEdit.processingStatus === "partial_manual_required"
                          ? "border-amber-200 bg-amber-50 text-amber-800"
                          : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {viewedEdit.processingStatus.replace(/_/g, " ")}
                  </span>
                </>
              )}
              {viewedEdit?.isOutdated && (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  Outdated
                </span>
              )}
            </div>

            <h2 className="truncate text-lg font-semibold text-slate-900">
              {project.productName} — {project.name}
            </h2>
            <p className="text-xs text-slate-500">
              Deterministically applies only Approved Revision Brief instructions onto a non-destructive copy of the original packaging PDF while preserving dielines and page dimensions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!lockedProjectId && (
              <select
                aria-label="Select project"
                value={project.id}
                disabled={isProcessing}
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

            {prereq?.artworkAsset && (
              <button
                type="button"
                onClick={handleDownloadOriginalPdf}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                Original PDF
              </button>
            )}

            {viewedEdit && (
              <>
                <button
                  type="button"
                  onClick={() => handlePreviewRevisedPdf(viewedEdit)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <EyeIcon className="h-3.5 w-3.5" />
                  Preview Revised PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadRevisedPdf(viewedEdit)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <DownloadIcon className="h-3.5 w-3.5" />
                  Revised PDF
                </button>
                <button
                  type="button"
                  onClick={() => downloadArtworkEditReportPdf(viewedEdit)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileTextIcon className="h-3.5 w-3.5" />
                  Change Report
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() =>
                setActiveTab((prev) =>
                  prev === "editor" ? "comparison" : "editor",
                )
              }
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                activeTab === "editor"
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
              }`}
            >
              <LayersIcon className="h-3.5 w-3.5" />
              {activeTab === "editor"
                ? "Back to Automated PDF Mode"
                : "Open Internal Artwork Editor"}
            </button>

            {isProcessing ? (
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
                onClick={handleRunEditing}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCwIcon className="h-3.5 w-3.5" />
                {history.length > 0
                  ? "Generate New Revised Version"
                  : "Apply Approved Revisions to PDF"}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Alerts */}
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
            Automated PDF Editing Blocked Until Safety Gates Pass
          </div>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
            {prereq.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href={`/projects/${project.id}/revision-brief`}
              className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
            >
              Open Module 7 Revision Brief →
            </Link>
            <Link
              href={`/projects/${project.id}/clarifications`}
              className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900"
            >
              Open Clarifications
            </Link>
          </div>
        </div>
      )}

      {activeTab === "editor" ? (
        <InternalArtworkEditor
          project={project}
          artworkAsset={prereq?.artworkAsset ?? null}
          module3Analysis={prereq?.artworkAnalysis ?? null}
          originalRenderedPages={prereq?.originalRenderedPages ?? []}
          approvedBrief={prereq?.approvedBrief ?? null}
          initialElementId={initialElementId}
          onSyncedPdfVersion={() => {
            void loadWorkspace(project.id).then((state) => {
              setPrereq(state.pCheck);
              setActiveEdit(state.loadedEdits.activeEdit);
              setHistory(state.loadedEdits.history);
              setViewedEditId(state.targetEditId);
              setRevisedRenderedPages(state.revPages);
            });
          }}
        />
      ) : isLoadingProject ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-500">
          Loading Automated PDF Editing workspace...
        </div>
      ) : isProcessing ? (
        <div className="rounded-xl border border-blue-200 bg-white p-12 text-center shadow-xs">
          <SparklesIcon className="mx-auto h-7 w-7 animate-pulse text-blue-600" />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            Generating Revised Packaging PDF...
          </p>
          <p className="mt-1 text-xs text-slate-600">{progressMsg}</p>
        </div>
      ) : !viewedEdit ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <FileTextIcon className="mx-auto h-9 w-9 text-slate-300" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            No Revised PDF Generated Yet
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-500">
            Once your Module 7 Revision Brief is explicitly Approved with zero unresolved critical clarifications, run the deterministic `pdf-lib` engine to produce a non-destructive revised PDF and inspect side-by-side differences.
          </p>
          <button
            type="button"
            disabled={!prereq?.ready}
            onClick={handleRunEditing}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <SparklesIcon className="h-3.5 w-3.5" />
            Apply Approved Revisions to PDF
          </button>
        </div>
      ) : (
        <>
          {/* KPIs + Final Sign-Off */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-7">
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <p className="text-[11px] font-medium text-slate-500">
                  Approved Instructions
                </p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {viewedEdit.summary.approvedInstructionsCount}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {viewedEdit.summary.skippedUnapprovedCount} unapproved excluded
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 shadow-xs">
                <p className="text-[11px] font-medium text-emerald-700">
                  Successfully Applied
                </p>
                <p className="mt-1 text-xl font-bold text-emerald-800">
                  {viewedEdit.summary.appliedCount +
                    viewedEdit.summary.appliedWithWarningsCount}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-700">
                  {viewedEdit.summary.appliedWithWarningsCount} with warnings
                </p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5 shadow-xs">
                <p className="text-[11px] font-medium text-rose-700">
                  Manual / Failed
                </p>
                <p className="mt-1 text-xl font-bold text-rose-800">
                  {viewedEdit.summary.manualRequiredCount +
                    viewedEdit.summary.failedCount +
                    viewedEdit.summary.blockedClarificationCount}
                </p>
                <p className="mt-0.5 text-[11px] text-rose-700">
                  {viewedEdit.summary.failedCount} failed ·{" "}
                  {viewedEdit.summary.manualRequiredCount} manual
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <p className="text-[11px] font-medium text-slate-500">
                  PDF Compatibility Mode
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {viewedEdit.pdfClassification.replace(/_/g, " ")}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {viewedEdit.pageCount} page(s) · Dimensions intact
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <p className="text-[11px] font-medium text-slate-500">
                  Artwork Version
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {viewedEdit.originalArtworkVersionLabel} →{" "}
                  {viewedEdit.artworkVersionLabel}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">
                  Brief {viewedEdit.sourceFingerprint.revisionVersionLabel}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <p className="text-[11px] font-medium text-slate-500">
                  Verification Status
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {viewedEdit.finalSignOff.status.replace(/_/g, " ")}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">
                  {viewedEdit.finalSignOff.signedBy ?? "Awaiting sign-off"}
                </p>
              </div>
            </div>

            {/* Final Review Sign-off Box */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
                  <ShieldCheckIcon className="h-4 w-4 text-emerald-600" />
                  Final Artwork Review &amp; Sign-Off
                </h3>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">
                    Reviewer Name
                  </span>
                  <input
                    type="text"
                    value={reviewerName}
                    onChange={(e) => setReviewerName(e.target.value)}
                    className="mt-1 h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">
                    Verification Note
                  </span>
                  <input
                    type="text"
                    value={signOffNote}
                    onChange={(e) => setSignOffNote(e.target.value)}
                    placeholder="Prepress or visual sign-off note..."
                    className="mt-1 h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs text-slate-900"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isSavingReview || viewedEdit.isOutdated}
                  onClick={() => handleFinalSignOff("verified_ready")}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckIcon className="h-3.5 w-3.5" />
                  Verify &amp; Complete Stage 6
                </button>
                <button
                  type="button"
                  disabled={isSavingReview}
                  onClick={() => handleFinalSignOff("requires_manual_rework")}
                  className="inline-flex h-8 items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                >
                  Flag Manual Prepress Rework
                </button>
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
            {(
              [
                ["comparison", "Before / After Comparison"],
                [
                  "details",
                  `Applied & Manual Changes (${viewedEdit.results.length})`,
                ],
                ["history", `Versions & Audit Log (${history.length})`],
                ["editor", "Internal Artwork Editor (Studio)"],
              ] as [EditTab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setActiveTab(k)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === k
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {activeTab === "comparison" && (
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
                    <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                      Full-Screen PDF Comparison
                    </span>
                    <span className="truncate font-semibold text-slate-900">
                      {project.productName} ({project.sku})
                    </span>
                    <span className="hidden rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 sm:inline">
                      {viewedEdit.originalArtworkVersionLabel} →{" "}
                      {viewedEdit.artworkVersionLabel}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowFsInspector((v) => !v)}
                      className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-semibold ${
                        showFsInspector
                          ? "border-blue-200 bg-blue-50 text-blue-700"
                          : "border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      <LayersIcon className="h-3 w-3" />
                      Change Inspector ({viewedEdit.results.length})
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
                        showFsInspector
                          ? "lg:grid-cols-[minmax(0,1fr)_310px] xl:grid-cols-[minmax(0,1fr)_340px]"
                          : "grid-cols-1"
                      }`
                    : "grid gap-4 xl:grid-cols-12"
                }
              >
                <div
                  className={
                    isFullScreen
                      ? "flex min-h-0 flex-col"
                      : "xl:col-span-8"
                  }
                >
                  <BeforeAfterComparisonViewer
                    originalPages={prereq?.originalRenderedPages ?? []}
                    revisedPages={revisedRenderedPages}
                    pageDimensionsPt={viewedEdit.pageDimensionsPt}
                    results={viewedEdit.results}
                    selectedInstructionId={selectedResult?.instructionId ?? null}
                    onSelectInstruction={(id) => setSelectedInstructionId(id)}
                    isFullScreen={isFullScreen}
                    onToggleFullScreen={toggleFullScreen}
                  />
                </div>

                {(!isFullScreen || showFsInspector) && (
                  <div
                    className={`space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 shadow-xs ${
                      isFullScreen
                        ? "flex min-h-0 flex-col"
                        : "xl:col-span-4"
                    }`}
                  >
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                      Change Inspector ({viewedEdit.results.length})
                    </h3>
                    <div
                      className={`space-y-2 overflow-y-auto pr-1 ${
                        isFullScreen ? "min-h-0 flex-1" : "max-h-[540px]"
                      }`}
                    >
                      {viewedEdit.results.map((res) => {
                        const isSel =
                          res.instructionId === selectedResult?.instructionId;
                        return (
                          <button
                            key={res.instructionId}
                            type="button"
                            onClick={() =>
                              setSelectedInstructionId(res.instructionId)
                            }
                            className={`w-full rounded-lg border p-3 text-left text-xs transition ${
                              isSel
                                ? "border-blue-500 bg-blue-50/40 ring-1 ring-blue-500"
                                : "border-slate-200 bg-white hover:bg-slate-50"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-bold text-slate-900">
                                {res.instructionId}
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${outcomeBadgeClass(
                                  res.status,
                                )}`}
                              >
                                {res.status.replace(/_/g, " ")}
                              </span>
                            </div>
                            <p className="mt-1 font-semibold text-slate-900">
                              {res.elementName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {res.artworkPanel}
                              {res.pageNumber ? ` · P.${res.pageNumber}` : ""}
                            </p>
                            <div className="mt-1.5 space-y-0.5 text-[11px]">
                              <p className="text-slate-500">
                                From: {res.previousText || "-"}
                              </p>
                              <p className="font-medium text-slate-900">
                                To: {res.newText || "-"}
                              </p>
                            </div>
                            {res.failureReason && (
                              <p className="mt-1.5 rounded bg-rose-50 px-2 py-1 text-[10px] font-medium text-rose-700">
                                {res.failureReason}
                              </p>
                            )}
                            {res.warnings.length > 0 && (
                              <p className="mt-1 text-[10px] text-amber-800">
                                {res.warnings.join(" ")}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "details" && (
            <div className="space-y-3">
              {viewedEdit.results.map((res) => {
                const attached = replacementAssets.find(
                  (a) => a.instructionId === res.instructionId,
                );
                return (
                  <div
                    key={res.instructionId}
                    className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-slate-900">
                            {res.instructionId}
                          </span>
                          {res.elementId && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                              {res.elementId}
                            </span>
                          )}
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${outcomeBadgeClass(
                              res.status,
                            )}`}
                          >
                            {res.status.replace(/_/g, " ")}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                            {res.strategyUsed}
                          </span>
                        </div>
                        <h4 className="text-sm font-semibold text-slate-900">
                          {res.elementName} — {res.artworkPanel}
                        </h4>
                      </div>

                      {res.operationKind === "visual_image_replace" && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100">
                          <UploadCloudIcon className="h-3.5 w-3.5" />
                          {attached
                            ? `Attached: ${attached.fileName}`
                            : "Upload Authorized PNG/JPG"}
                          <input
                            type="file"
                            accept="image/png,image/jpeg"
                            className="sr-only"
                            onChange={(e) =>
                              handleUploadReplacementAsset(
                                res.instructionId,
                                e.target.files?.[0],
                              )
                            }
                          />
                        </label>
                      )}
                    </div>

                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <span className="text-[10px] font-semibold uppercase text-slate-500">
                          Original Artwork Value
                        </span>
                        <p className="mt-1 whitespace-pre-wrap text-slate-700">
                          {res.previousText || "(Empty)"}
                        </p>
                      </div>
                      <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-2.5">
                        <span className="text-[10px] font-semibold uppercase text-blue-700">
                          Applied / Target Value
                        </span>
                        <p className="mt-1 whitespace-pre-wrap font-medium text-slate-900">
                          {res.newText}
                        </p>
                        {res.appliedFontName && (
                          <p className="mt-1 font-mono text-[10px] text-slate-500">
                            Font: {res.appliedFontName} {res.appliedFontSizePt}pt · BG {res.backgroundSampleHex} · Ink {res.textColorHex}
                          </p>
                        )}
                      </div>
                    </div>

                    {res.failureReason && (
                      <p className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-800">
                        Manual Intervention Required: {res.failureReason}
                      </p>
                    )}

                    {res.warnings.length > 0 && (
                      <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                        Warnings: {res.warnings.join(" | ")}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                      <span className="text-[11px] text-slate-500">
                        Human Review: <strong>{res.manualReviewDecision}</strong>
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={isSavingReview}
                          onClick={() =>
                            handleItemManualDecision(
                              res.instructionId,
                              "accepted",
                              "Verified visually in comparison viewer.",
                            )
                          }
                          className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          Accept Result
                        </button>
                        <button
                          type="button"
                          disabled={isSavingReview}
                          onClick={() =>
                            handleItemManualDecision(
                              res.instructionId,
                              "needs_manual_fix",
                              "Requires Illustrator prepress adjustment.",
                            )
                          }
                          className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          Flag Manual Fix
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === "history" && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <HistoryIcon className="h-4 w-4 text-slate-600" />
                  Versioned Artwork Outputs ({history.length})
                </h3>
                <div className="divide-y divide-slate-100">
                  {history.map((v) => (
                    <div
                      key={v.editId}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-mono font-bold text-slate-900">
                          {v.artworkVersionLabel} ({v.revisedPdfFileName})
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {v.createdAt.replace("T", " ").slice(0, 16)} ·{" "}
                          {v.summary.appliedCount + v.summary.appliedWithWarningsCount}/
                          {v.summary.approvedInstructionsCount} applied · Sign-off:{" "}
                          {v.finalSignOff.status}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSelectVersion(v.editId)}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {v.editId === viewedEdit.editId ? "Viewing" : "Inspect"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadRevisedPdf(v)}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          PDF
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <h3 className="text-sm font-semibold text-slate-900">
                  Audit Trail ({viewedEdit.auditTrail.length})
                </h3>
                <div className="space-y-2">
                  {viewedEdit.auditTrail
                    .slice()
                    .reverse()
                    .map((entry, idx) => (
                      <div
                        key={`${entry.timestamp}-${idx}`}
                        className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            {entry.action} · {entry.actor}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {entry.timestamp.replace("T", " ").slice(0, 16)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-slate-600">{entry.detail}</p>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <RevisedPdfPreviewModal
        pdfBlob={previewPdfBlob}
        fileName={previewFileName}
        subtitle={`${project.productName} (${project.sku}) · Non-destructive PDF revision`}
        onClose={() => setPreviewPdfBlob(null)}
        onDownload={() => {
          if (previewPdfBlob) {
            triggerBlobDownload(previewPdfBlob, previewFileName);
          }
        }}
      />
    </div>
  );
}
