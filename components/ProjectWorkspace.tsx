"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckIcon,
  EditIcon,
  FileTextIcon,
  GitCompareIcon,
  LockIcon,
  ScanSearchIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "@/components/icons";
import { ProjectStatusBadge } from "@/components/ProjectStatusBadge";
import { ArtworkUpload } from "@/components/uploads/ArtworkUpload";
import { ChangeRequestEditor } from "@/components/uploads/ChangeRequestEditor";
import { FilePreviewModal } from "@/components/uploads/FilePreviewModal";
import { SpecificationUpload } from "@/components/uploads/SpecificationUpload";
import { artworkAnalysisStorage } from "@/lib/analysis-storage";
import type { StoredArtworkAnalysis } from "@/lib/artwork-intelligence-types";
import {
  assetStorage,
  defaultChangeRequestState,
  isChangeRequestComplete,
} from "@/lib/asset-storage";
import type {
  ProjectInputsSnapshot,
  StoredChangeRequestState,
  StoredProjectAsset,
} from "@/lib/asset-types";
import { buildCurrentImpactFingerprint } from "@/lib/change-impact-runner";
import { changeImpactStorage } from "@/lib/change-impact-storage";
import type { StoredChangeImpactAnalysis } from "@/lib/change-impact-types";
import { clarificationsStorage } from "@/lib/clarifications-storage";
import type { StoredClarificationsState } from "@/lib/clarifications-types";
import { WORKFLOW_STAGES } from "@/lib/projects";
import { useProjects } from "@/lib/projects-store";
import { revisionBriefStorage } from "@/lib/revision-brief-storage";
import type { StoredRevisionBrief } from "@/lib/revision-brief-types";
import { artworkEditStorage } from "@/lib/artwork-editing-storage";
import type { StoredEditedArtworkVersion } from "@/lib/artwork-editing-types";
import { verificationStorage } from "@/lib/verification-storage";
import type { StoredQualityVerification } from "@/lib/verification-types";

function formatCreatedDate(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function computeCompletedStages(
  snapshot: ProjectInputsSnapshot,
  analysis: StoredArtworkAnalysis | null,
  analysisOutdated: boolean,
  impact: StoredChangeImpactAnalysis | null,
  impactOutdated: boolean,
  revisionBrief: StoredRevisionBrief | null,
  briefOutdated: boolean,
  artworkEdit: StoredEditedArtworkVersion | null,
  editOutdated: boolean,
  qaVerification: StoredQualityVerification | null,
  qaOutdated: boolean,
): number {
  const stage2Done =
    Boolean(snapshot.artworkAsset) &&
    Boolean(snapshot.specificationAsset) &&
    isChangeRequestComplete(
      snapshot.changeRequestFile,
      snapshot.changeRequestState,
    );
  if (!stage2Done) return 1;
  const stage3Done = Boolean(
    analysis && analysis.status === "completed" && !analysisOutdated,
  );
  if (!stage3Done) return 2;
  const stage4Done = Boolean(
    impact && impact.status === "completed" && !impactOutdated,
  );
  if (!stage4Done) return 3;
  const stage5Done = Boolean(
    revisionBrief &&
      revisionBrief.overallStatus === "Approved" &&
      !briefOutdated,
  );
  if (!stage5Done) return 4;
  const stage6Done = Boolean(
    artworkEdit &&
      !editOutdated &&
      artworkEdit.finalSignOff.status === "verified_ready",
  );
  if (!stage6Done) return 5;
  const stage7Done = Boolean(
    qaVerification && !qaOutdated && qaVerification.signOff.status === "approved",
  );
  return stage7Done ? 7 : 6;
}

export function ProjectWorkspace() {
  const params = useParams<{ id: string }>();
  const projectId = typeof params?.id === "string" ? params.id : "";
  const {
    getProjectById,
    isHydrated,
    openCreateModal,
    setProjectCompletedStageCount,
  } = useProjects();

  const project = getProjectById(projectId);

  const [inputs, setInputs] = useState<ProjectInputsSnapshot>(() => ({
    artworkAsset: null,
    specificationAsset: null,
    changeRequestFile: null,
    changeRequestState: defaultChangeRequestState(projectId),
  }));
  const [analysis, setAnalysis] = useState<StoredArtworkAnalysis | null>(null);
  const [analysisOutdated, setAnalysisOutdated] = useState(false);
  const [impact, setImpact] = useState<StoredChangeImpactAnalysis | null>(null);
  const [impactOutdated, setImpactOutdated] = useState(false);
  const [clarifications, setClarifications] =
    useState<StoredClarificationsState | null>(null);
  const [clarificationsOutdated, setClarificationsOutdated] = useState(false);
  const [revisionBrief, setRevisionBrief] =
    useState<StoredRevisionBrief | null>(null);
  const [briefOutdated, setBriefOutdated] = useState(false);
  const [artworkEdit, setArtworkEdit] =
    useState<StoredEditedArtworkVersion | null>(null);
  const [editOutdated, setEditOutdated] = useState(false);
  const [qaVerification, setQaVerification] =
    useState<StoredQualityVerification | null>(null);
  const [qaOutdated, setQaOutdated] = useState(false);
  const [inputsLoadedForId, setInputsLoadedForId] = useState<string | null>(
    null,
  );
  const [storageError, setStorageError] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<StoredProjectAsset | null>(
    null,
  );

  // Load persisted files, change request state, and artwork analysis for this project
  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;

    async function loadAll() {
      try {
        const snapshot = await assetStorage.getProjectInputs(projectId);
        const loadedAnalysis = await artworkAnalysisStorage.loadForProject(
          projectId,
          snapshot.artworkAsset,
        );
        const fpCheck = await buildCurrentImpactFingerprint(projectId);
        const loadedImpact = await changeImpactStorage.loadForProject(
          projectId,
          fpCheck.fingerprint,
        );
        const loadedClarifications = await clarificationsStorage.loadForProject(
          projectId,
          loadedImpact.analysis?.impactId ?? null,
          loadedImpact.analysis?.analyzedAt ?? null,
          loadedImpact.isOutdated,
        );
        const briefFingerprint =
          !loadedAnalysis.isOutdated &&
          loadedAnalysis.analysis &&
          !loadedImpact.isOutdated &&
          loadedImpact.analysis
            ? {
                artworkAnalysisId: loadedAnalysis.analysis.analysisId,
                changeImpactId: loadedImpact.analysis.impactId,
                changeImpactAnalyzedAt: loadedImpact.analysis.analyzedAt,
                clarificationsId:
                  loadedClarifications.state && !loadedClarifications.isOutdated
                    ? loadedClarifications.state.clarificationId
                    : null,
                clarificationAnsweredCount:
                  loadedClarifications.state && !loadedClarifications.isOutdated
                    ? loadedClarifications.state.summary.answered_questions
                    : 0,
                clarificationUnresolvedCount:
                  loadedClarifications.state && !loadedClarifications.isOutdated
                    ? loadedClarifications.state.summary.pending_questions +
                      loadedClarifications.state.summary.needs_review_questions +
                      loadedClarifications.state.summary.blocked_questions
                    : 0,
              }
            : null;
        const loadedBriefs = await revisionBriefStorage.loadProjectBriefs(
          projectId,
          briefFingerprint,
        );
        const editFingerprint =
          snapshot.artworkAsset &&
          loadedAnalysis.analysis &&
          !loadedAnalysis.isOutdated &&
          loadedBriefs.activeBrief &&
          !loadedBriefs.isOutdated &&
          loadedBriefs.activeBrief.overallStatus === "Approved"
            ? {
                artworkAssetId: snapshot.artworkAsset.id,
                artworkUploadedAt: snapshot.artworkAsset.uploadedAt,
                revisionId: loadedBriefs.activeBrief.revisionId,
                revisionVersionLabel: loadedBriefs.activeBrief.versionLabel,
                approvedAt:
                  loadedBriefs.activeBrief.approvalRecord.approved_at ??
                  loadedBriefs.activeBrief.updatedAt,
                artworkAnalysisId: loadedAnalysis.analysis.analysisId,
              }
            : null;
        const loadedEdits = await artworkEditStorage.loadProjectEdits(
          projectId,
          editFingerprint,
        );
        const qaFingerprint =
          snapshot.artworkAsset &&
          loadedBriefs.activeBrief &&
          !loadedBriefs.isOutdated &&
          loadedBriefs.activeBrief.overallStatus === "Approved" &&
          loadedEdits.activeEdit &&
          !loadedEdits.isOutdated
            ? {
                artworkAssetId: snapshot.artworkAsset.id,
                artworkUploadedAt: snapshot.artworkAsset.uploadedAt,
                revisionId: loadedBriefs.activeBrief.revisionId,
                revisionVersionLabel: loadedBriefs.activeBrief.versionLabel,
                editId: loadedEdits.activeEdit.editId,
                artworkVersionLabel: loadedEdits.activeEdit.artworkVersionLabel,
                editUpdatedAt: loadedEdits.activeEdit.createdAt,
              }
            : null;
        const loadedQa = await verificationStorage.loadProjectVerifications(
          projectId,
          qaFingerprint,
        );
        if (cancelled) return;

        setInputs(snapshot);
        setAnalysis(loadedAnalysis.analysis);
        setAnalysisOutdated(loadedAnalysis.isOutdated);
        setImpact(loadedImpact.analysis);
        setImpactOutdated(loadedImpact.isOutdated);
        setClarifications(loadedClarifications.state);
        setClarificationsOutdated(loadedClarifications.isOutdated);
        setRevisionBrief(loadedBriefs.activeBrief);
        setBriefOutdated(loadedBriefs.isOutdated);
        setArtworkEdit(loadedEdits.activeEdit);
        setEditOutdated(loadedEdits.isOutdated);
        setQaVerification(loadedQa.activeVerification);
        setQaOutdated(loadedQa.isOutdated);
        setStorageError(null);
        setInputsLoadedForId(projectId);

        setProjectCompletedStageCount(
          projectId,
          computeCompletedStages(
            snapshot,
            loadedAnalysis.analysis,
            loadedAnalysis.isOutdated,
            loadedImpact.analysis,
            loadedImpact.isOutdated,
            loadedBriefs.activeBrief,
            loadedBriefs.isOutdated,
            loadedEdits.activeEdit,
            loadedEdits.isOutdated,
            loadedQa.activeVerification,
            loadedQa.isOutdated,
          ),
        );
      } catch (err) {
        if (cancelled) return;
        setInputs({
          artworkAsset: null,
          specificationAsset: null,
          changeRequestFile: null,
          changeRequestState: defaultChangeRequestState(projectId),
        });
        setAnalysis(null);
        setAnalysisOutdated(false);
        setImpact(null);
        setImpactOutdated(false);
        setClarifications(null);
        setClarificationsOutdated(false);
        setRevisionBrief(null);
        setBriefOutdated(false);
        setArtworkEdit(null);
        setEditOutdated(false);
        setQaVerification(null);
        setQaOutdated(false);
        setStorageError(
          err instanceof Error
            ? err.message
            : "Failed to load saved project files from IndexedDB.",
        );
        setInputsLoadedForId(projectId);
      }
    }

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [projectId, setProjectCompletedStageCount]);

  const invalidateImpactAnalysis = useCallback(() => {
    if (impact) {
      void changeImpactStorage
        .markOutdatedForProject(projectId)
        .catch(() => undefined);
      setImpact((prev) => (prev ? { ...prev, status: "outdated" } : null));
      setImpactOutdated(true);
    }
    if (clarifications) {
      void clarificationsStorage
        .markOutdatedForProject(projectId)
        .catch(() => undefined);
      setClarifications((prev) =>
        prev ? { ...prev, status: "outdated" } : null,
      );
      setClarificationsOutdated(true);
    }
    if (revisionBrief) {
      void revisionBriefStorage
        .markProjectBriefsOutdated(projectId)
        .catch(() => undefined);
      setRevisionBrief((prev) =>
        prev ? { ...prev, isOutdated: true } : null,
      );
      setBriefOutdated(true);
    }
    if (artworkEdit) {
      void artworkEditStorage
        .markProjectEditsOutdated(projectId)
        .catch(() => undefined);
      setArtworkEdit((prev) => (prev ? { ...prev, isOutdated: true } : null));
      setEditOutdated(true);
    }
    if (qaVerification) {
      void verificationStorage
        .markProjectVerificationsOutdated(projectId)
        .catch(() => undefined);
      setQaVerification((prev) =>
        prev ? { ...prev, isOutdated: true } : null,
      );
      setQaOutdated(true);
    }
  }, [
    artworkEdit,
    clarifications,
    impact,
    projectId,
    qaVerification,
    revisionBrief,
  ]);

  const updateInputsAndStage = useCallback(
    (
      updater: (prev: ProjectInputsSnapshot) => ProjectInputsSnapshot,
      nextAnalysis: StoredArtworkAnalysis | null = analysis,
      nextOutdated: boolean = analysisOutdated,
      nextImpact: StoredChangeImpactAnalysis | null = impact,
      nextImpactOutdated: boolean = impactOutdated,
    ) => {
      setInputs((prev) => {
        const next = updater(prev);
        setProjectCompletedStageCount(
          projectId,
          computeCompletedStages(
            next,
            nextAnalysis,
            nextOutdated,
            nextImpact,
            nextImpactOutdated,
            revisionBrief,
            briefOutdated,
            artworkEdit,
            editOutdated,
            qaVerification,
            qaOutdated,
          ),
        );
        return next;
      });
    },
    [
      analysis,
      analysisOutdated,
      artworkEdit,
      briefOutdated,
      editOutdated,
      impact,
      impactOutdated,
      projectId,
      qaOutdated,
      qaVerification,
      revisionBrief,
      setProjectCompletedStageCount,
    ],
  );

  const handleArtworkChange = useCallback(
    (asset: StoredProjectAsset | null) => {
      // Replacing or removing the source PDF invalidates any prior artwork & impact analysis
      if (analysis) {
        if (asset) {
          void artworkAnalysisStorage
            .markOutdatedForProject(projectId)
            .catch(() => undefined);
          setAnalysis((prev) =>
            prev ? { ...prev, status: "outdated" } : null,
          );
          setAnalysisOutdated(true);
        } else {
          void artworkAnalysisStorage
            .deleteForProject(projectId)
            .catch(() => undefined);
          setAnalysis(null);
          setAnalysisOutdated(false);
        }
      }
      invalidateImpactAnalysis();
      updateInputsAndStage(
        (prev) => ({ ...prev, artworkAsset: asset }),
        asset ? (analysis ? { ...analysis, status: "outdated" } : null) : null,
        Boolean(asset && analysis),
        impact ? { ...impact, status: "outdated" } : null,
        Boolean(impact),
      );
    },
    [
      analysis,
      impact,
      invalidateImpactAnalysis,
      projectId,
      updateInputsAndStage,
    ],
  );

  const handleSpecificationChange = useCallback(
    (asset: StoredProjectAsset | null) => {
      invalidateImpactAnalysis();
      updateInputsAndStage(
        (prev) => ({ ...prev, specificationAsset: asset }),
        analysis,
        analysisOutdated,
        impact ? { ...impact, status: "outdated" } : null,
        Boolean(impact),
      );
    },
    [
      analysis,
      analysisOutdated,
      impact,
      invalidateImpactAnalysis,
      updateInputsAndStage,
    ],
  );

  const handleEmailFileChange = useCallback(
    (asset: StoredProjectAsset | null) => {
      invalidateImpactAnalysis();
      updateInputsAndStage(
        (prev) => ({ ...prev, changeRequestFile: asset }),
        analysis,
        analysisOutdated,
        impact ? { ...impact, status: "outdated" } : null,
        Boolean(impact),
      );
    },
    [
      analysis,
      analysisOutdated,
      impact,
      invalidateImpactAnalysis,
      updateInputsAndStage,
    ],
  );

  const handleChangeRequestStateChange = useCallback(
    (state: StoredChangeRequestState) => {
      invalidateImpactAnalysis();
      updateInputsAndStage(
        (prev) => ({ ...prev, changeRequestState: state }),
        analysis,
        analysisOutdated,
        impact ? { ...impact, status: "outdated" } : null,
        Boolean(impact),
      );
    },
    [
      analysis,
      analysisOutdated,
      impact,
      invalidateImpactAnalysis,
      updateInputsAndStage,
    ],
  );

  if (!isHydrated && !project) {
    return (
      <div className="space-y-6">
        <div className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white p-6" />
        <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white p-6" />
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="h-60 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-60 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-60 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">
          Project not found
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
          This revision project does not exist in your current browser session or may have been cleared.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/projects"
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Back to All Projects
          </Link>
          <button
            type="button"
            onClick={openCreateModal}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            + Create New Revision
          </button>
        </div>
      </div>
    );
  }

  const isInputsLoading = inputsLoadedForId !== projectId;
  const hasArtwork = Boolean(inputs.artworkAsset);
  const hasSpecification = Boolean(inputs.specificationAsset);
  const hasChangeRequest = isChangeRequestComplete(
    inputs.changeRequestFile,
    inputs.changeRequestState,
  );
  const stage2Completed = hasArtwork && hasSpecification && hasChangeRequest;
  const stage3Completed = Boolean(
    stage2Completed &&
      analysis &&
      analysis.status === "completed" &&
      !analysisOutdated,
  );
  const stage4Completed = Boolean(
    stage3Completed &&
      impact &&
      impact.status === "completed" &&
      !impactOutdated,
  );
  const stage5Completed = Boolean(
    stage4Completed &&
      revisionBrief &&
      revisionBrief.overallStatus === "Approved" &&
      !briefOutdated,
  );
  const stage6Completed = Boolean(
    stage5Completed &&
      artworkEdit &&
      !editOutdated &&
      artworkEdit.finalSignOff.status === "verified_ready",
  );
  const canOpenQa = Boolean(stage5Completed && artworkEdit && !editOutdated);
  const stage7Completed = Boolean(
    canOpenQa &&
      qaVerification &&
      !qaOutdated &&
      qaVerification.signOff.status === "approved",
  );
  const completedStages = stage7Completed
    ? 7
    : stage6Completed
      ? 6
      : stage5Completed
        ? 5
        : stage4Completed
          ? 4
          : stage3Completed
            ? 3
            : stage2Completed
              ? 2
              : 1;

  const missingInputs: string[] = [];
  if (!hasArtwork) missingInputs.push("Original Packaging Artwork (PDF)");
  if (!hasSpecification) missingInputs.push("Product Specification (Excel/PDF)");
  if (!hasChangeRequest) missingInputs.push("Product Team Change Request");

  return (
    <div className="space-y-6">
      {/* Project Information Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <ProjectStatusBadge status={project.status} />
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                {project.currentVersion}
              </span>
              {project.isDemo && (
                <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                  Demo Project
                </span>
              )}
            </div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              {project.name}
            </h2>
            <p className="max-w-3xl text-sm text-slate-600">
              {project.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canOpenQa && (
              <Link
                href={`/projects/${project.id}/verification`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
              >
                <ShieldCheckIcon className="h-3.5 w-3.5" />
                {qaVerification && !qaOutdated
                  ? `QA (${qaVerification.dashboard.overallQualityScore}%)`
                  : qaOutdated
                    ? "Re-run QA Verification"
                    : "Run QA Verification"}
              </Link>
            )}
            {stage5Completed && (
              <Link
                href={`/projects/${project.id}/artwork-editing`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700"
              >
                <EditIcon className="h-3.5 w-3.5" />
                {artworkEdit && !editOutdated
                  ? `Artwork Edit (${artworkEdit.artworkVersionLabel})`
                  : editOutdated
                    ? "Re-run PDF Editing"
                    : "Run PDF Editing"}
              </Link>
            )}
            {stage4Completed && (
              <Link
                href={`/projects/${project.id}/revision-brief`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
              >
                <FileTextIcon className="h-3.5 w-3.5" />
                {revisionBrief && !briefOutdated
                  ? `Revision Brief (${revisionBrief.overallStatus})`
                  : briefOutdated
                    ? "Update Revision Brief"
                    : "Open Revision Brief"}
              </Link>
            )}
            {stage4Completed && (
              <Link
                href={`/projects/${project.id}/clarifications`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
              >
                <SparklesIcon className="h-3.5 w-3.5" />
                {clarifications && !clarificationsOutdated
                  ? `Clarifications (${clarifications.summary.answered_questions}/${clarifications.summary.total_questions})`
                  : "Resolve Clarifications"}
              </Link>
            )}
            {stage3Completed && (
              <Link
                href={`/projects/${project.id}/change-impact`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800"
              >
                <GitCompareIcon className="h-3.5 w-3.5" />
                {impact && !impactOutdated
                  ? `Change Impact (${impact.findings.length})`
                  : impactOutdated
                    ? "Re-run Change Impact"
                    : "Run Change Impact"}
              </Link>
            )}
            {hasArtwork && (
              <Link
                href={`/projects/${project.id}/artwork`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
              >
                <ScanSearchIcon className="h-3.5 w-3.5" />
                {analysis && !analysisOutdated
                  ? `Inspect Artwork (${analysis.elements.length})`
                  : analysisOutdated
                    ? "Re-run Artwork Analysis"
                    : "Open Artwork Intelligence"}
              </Link>
            )}
            <Link
              href="/projects"
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              ← All Projects
            </Link>
          </div>
        </div>

        <dl className="mt-6 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Project Name
            </dt>
            <dd className="mt-1 text-xs font-semibold text-slate-900">
              {project.name}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Product Name
            </dt>
            <dd className="mt-1 text-xs font-semibold text-slate-900">
              {project.productName}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              SKU
            </dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-slate-900">
              {project.sku}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Target Market
            </dt>
            <dd className="mt-1 text-xs font-medium text-slate-700">
              {project.targetMarket}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Created Date
            </dt>
            <dd className="mt-1 text-xs font-medium text-slate-700">
              {formatCreatedDate(project.createdAt)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Current Status
            </dt>
            <dd className="mt-1">
              <ProjectStatusBadge status={project.status} />
            </dd>
          </div>
        </dl>
      </section>

      {/* 8-Stage Workflow Progress */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Revision Workflow Progress
            </h3>
            <p className="text-xs text-slate-500">
              End-to-end PackChange AI pipeline from setup to verified artwork export.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
            Stage {completedStages} of {WORKFLOW_STAGES.length} Completed
          </span>
        </div>

        {/* Stage 2 / Stage 3 / Stage 4 readiness callout */}
        <div
          className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs ${
            stage4Completed
              ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
              : stage3Completed
                ? "border-indigo-200 bg-indigo-50/60 text-indigo-950"
                : stage2Completed
                  ? "border-indigo-200 bg-indigo-50/60 text-indigo-950"
                  : "border-amber-200 bg-amber-50/70 text-amber-900"
          }`}
        >
          <div>
            {stage4Completed ? (
              <span className="font-medium">
                Change Impact Analysis completed ({impact?.summary.direct_changes_count ?? 0} direct, {impact?.summary.implied_changes_count ?? 0} implied, {impact?.summary.conflicts_count ?? 0} conflicts).{" "}
                {clarifications && !clarificationsOutdated
                  ? clarifications.summary.ready_for_next_stage
                    ? "All clarifications resolved — eligible for Revision Brief (Module 7)."
                    : `Clarifications: ${clarifications.summary.answered_questions}/${clarifications.summary.total_questions} answered (${clarifications.summary.critical_unresolved_count} critical unresolved).`
                  : "Open Clarifications to resolve missing info and conflicts."}
              </span>
            ) : stage3Completed ? (
              <span className="font-medium">
                AI Artwork Intelligence completed ({analysis?.elements.length ?? 0} elements detected). {impactOutdated ? "Change Impact Analysis is outdated — re-run to reflect updated inputs." : "Proceed to Change Impact Analysis to map dependencies and conflicts."}
              </span>
            ) : stage2Completed ? (
              <span className="font-medium">
                All three inputs saved. {analysisOutdated ? "Previous artwork analysis is outdated because the PDF changed — re-run Artwork Analysis." : "Proceed to AI Artwork Analysis to inspect text, panels, and visual elements."}
              </span>
            ) : (
              <span>
                <strong className="font-semibold">
                  Upload all three project inputs to complete this stage.
                </strong>{" "}
                Missing: {missingInputs.join(", ")}.
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              className={`rounded-full px-2 py-0.5 font-medium ${
                hasArtwork
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-white text-slate-600 ring-1 ring-slate-200"
              }`}
            >
              {hasArtwork ? "✓ Artwork PDF" : "○ Artwork PDF"}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 font-medium ${
                hasSpecification
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-white text-slate-600 ring-1 ring-slate-200"
              }`}
            >
              {hasSpecification ? "✓ Specification" : "○ Specification"}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 font-medium ${
                hasChangeRequest
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-white text-slate-600 ring-1 ring-slate-200"
              }`}
            >
              {hasChangeRequest ? "✓ Change Request" : "○ Change Request"}
            </span>
          </div>
        </div>

        <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STAGES.map((stage) => {
            const isCompleted = stage.stepNumber <= completedStages;
            const isStage2Active = stage.stepNumber === 2 && !stage2Completed;
            const isStage3Ready =
              stage.stepNumber === 3 && stage2Completed && !stage3Completed;
            const isStage4Ready =
              stage.stepNumber === 4 && stage3Completed && !stage4Completed;
            const isStage5Ready =
              stage.stepNumber === 5 && stage4Completed && !stage5Completed;
            const isStage6Ready =
              stage.stepNumber === 6 && stage5Completed && !stage6Completed;
            const isStage7Ready =
              stage.stepNumber === 7 && canOpenQa && !stage7Completed;

            return (
              <li
                key={stage.id}
                className={`rounded-lg border p-3.5 transition ${
                  isCompleted
                    ? "border-emerald-200 bg-emerald-50/40"
                    : isStage2Active ||
                        isStage3Ready ||
                        isStage4Ready ||
                        isStage5Ready ||
                        isStage6Ready ||
                        isStage7Ready
                      ? "border-indigo-200 bg-indigo-50/30"
                      : "border-slate-200 bg-slate-50/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    {stage.stepNumber}. {stage.label}
                  </span>
                  {isCompleted ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                      <CheckIcon className="h-2.5 w-2.5" />
                      Completed
                    </span>
                  ) : isStage2Active ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                      In Progress
                    </span>
                  ) : isStage3Ready ||
                    isStage4Ready ||
                    isStage5Ready ||
                    isStage6Ready ||
                    isStage7Ready ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                      {stage.stepNumber === 5 && revisionBrief
                        ? revisionBrief.overallStatus
                        : stage.stepNumber === 6 && artworkEdit
                          ? artworkEdit.artworkVersionLabel
                          : stage.stepNumber === 7 && qaVerification
                            ? `${qaVerification.dashboard.overallQualityScore}% QA`
                            : "Ready"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      <LockIcon className="h-2.5 w-2.5" />
                      Locked
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                  {stage.description}
                </p>
                {stage.stepNumber === 3 && hasArtwork && (
                  <Link
                    href={`/projects/${project.id}/artwork`}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    {stage3Completed
                      ? "Open visual inspector"
                      : analysisOutdated
                        ? "Re-run artwork analysis"
                        : "Run artwork analysis"}
                    <ArrowRightIcon className="h-3 w-3" />
                  </Link>
                )}
                {stage.stepNumber === 4 && stage3Completed && (
                  <Link
                    href={`/projects/${project.id}/change-impact`}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    {stage4Completed
                      ? "Open change impact dashboard"
                      : impactOutdated
                        ? "Re-run change impact"
                        : "Run change impact analysis"}
                    <ArrowRightIcon className="h-3 w-3" />
                  </Link>
                )}
                {stage.stepNumber === 5 && stage4Completed && (
                  <Link
                    href={`/projects/${project.id}/revision-brief`}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    {stage5Completed
                      ? `View approved brief (${revisionBrief?.versionLabel})`
                      : revisionBrief
                        ? `Review brief (${revisionBrief.overallStatus})`
                        : "Generate revision brief"}
                    <ArrowRightIcon className="h-3 w-3" />
                  </Link>
                )}
                {stage.stepNumber === 6 && stage5Completed && (
                  <Link
                    href={`/projects/${project.id}/artwork-editing`}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                  >
                    {stage6Completed
                      ? `Verified ${artworkEdit?.artworkVersionLabel}`
                      : artworkEdit
                        ? `Inspect revised PDF (${artworkEdit.artworkVersionLabel})`
                        : "Run automated PDF editing"}
                    <ArrowRightIcon className="h-3 w-3" />
                  </Link>
                )}
                {stage.stepNumber === 7 && canOpenQa && (
                  <Link
                    href={`/projects/${project.id}/verification`}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 hover:text-emerald-700"
                  >
                    {stage7Completed
                      ? `QA Approved (${qaVerification?.dashboard.overallQualityScore}%)`
                      : qaVerification
                        ? `Review QA findings (${qaVerification.dashboard.criticalBlockers} blockers)`
                        : "Run quality verification"}
                    <ArrowRightIcon className="h-3 w-3" />
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      {/* Functional Input Management Sections */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Project Inputs &amp; File Ingestion
            </h3>
            <p className="text-xs text-slate-500">
              Files and instructions are persisted locally per project in IndexedDB across browser refreshes.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
            <SparklesIcon className="h-3 w-3" />
            {stage4Completed
              ? "Change Impact Complete"
              : stage3Completed
                ? "Ready for Change Impact"
                : stage2Completed
                  ? "Ready for Artwork Analysis"
                  : "Stage 2 Ingestion"}
          </span>
        </div>

        {storageError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900"
          >
            <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold">Local storage warning</p>
              <p className="mt-0.5">{storageError}</p>
            </div>
          </div>
        )}

        {isInputsLoading ? (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
            <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
            <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-3">
            <ArtworkUpload
              key={`artwork-${project.id}`}
              projectId={project.id}
              asset={inputs.artworkAsset}
              onAssetChange={handleArtworkChange}
              onPreview={setPreviewAsset}
            />

            <SpecificationUpload
              key={`spec-${project.id}`}
              projectId={project.id}
              asset={inputs.specificationAsset}
              onAssetChange={handleSpecificationChange}
              onPreview={setPreviewAsset}
            />

            <ChangeRequestEditor
              key={`cr-${project.id}`}
              projectId={project.id}
              emailFile={inputs.changeRequestFile}
              changeRequestState={inputs.changeRequestState}
              onEmailFileChange={handleEmailFileChange}
              onStateChange={handleChangeRequestStateChange}
              onPreview={setPreviewAsset}
            />
          </div>
        )}
      </section>

      <FilePreviewModal
        asset={previewAsset}
        onClose={() => setPreviewAsset(null)}
      />
    </div>
  );
}
