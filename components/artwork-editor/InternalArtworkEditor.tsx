"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorCanvas } from "@/components/artwork-editor/EditorCanvas";
import { EditorLayersPanel } from "@/components/artwork-editor/EditorLayersPanel";
import { EditorPropertiesPanel } from "@/components/artwork-editor/EditorPropertiesPanel";
import {
  EditorToolbar,
  type EditorTool,
} from "@/components/artwork-editor/EditorToolbar";
import {
  AlertCircleIcon,
  CheckIcon,
  FileTextIcon,
  RefreshCwIcon,
  SparklesIcon,
  XIcon,
} from "@/components/icons";
import type {
  StoredArtworkAnalysis,
  StoredRenderedPage,
} from "@/lib/artwork-intelligence-types";
import type { StoredProjectAsset } from "@/lib/asset-types";
import { computeNextArtworkVersionLabel } from "@/lib/artwork-editing/version-helpers";
import { artworkEditStorage } from "@/lib/artwork-editing-storage";
import type { StoredEditedArtworkVersion } from "@/lib/artwork-editing-types";
import type { EditableAiEditOperation } from "@/lib/editable-artwork-schemas";
import {
  editableArtworkStorage,
  loadEditorUiPrefs,
  saveEditorUiPrefs,
} from "@/lib/editable-artwork-storage";
import type {
  EditableArtworkDocument,
  EditableArtworkElement,
  EditableTextElement,
  StoredBrandFontMeta,
  VectorShapeKind,
} from "@/lib/editable-artwork-types";
import {
  applyEditableAiOperations,
  generateEditableArtworkAiPlan,
} from "@/lib/editable-artwork/ai-edit-executor";
import { applyTextReplacementWithPreservation } from "@/lib/editable-artwork/design-preservation";
import {
  alignElementsOnPage,
  bumpDocumentVersion,
  createEditorHistory,
  createNewImageElement,
  createNewShapeElement,
  createNewTextElement,
  deleteElementsOnPage,
  type EditorHistoryStack,
  getEditablePage,
  groupElementsOnPage,
  moveElementsOnPage,
  pasteClonedElementsOnPage,
  pushEditorHistory,
  redoEditorHistory,
  reorderElementZIndex,
  resizeElementOnPage,
  undoEditorHistory,
  ungroupElementOnPage,
  updateElementOnPage,
  duplicateElementsOnPage,
} from "@/lib/editable-artwork/editor-operations";
import {
  type AssetBytesMap,
  exportEditableArtworkToJson,
  exportEditableArtworkToPdf,
  exportEditableArtworkToSvg,
} from "@/lib/editable-artwork/export-engine";
import { convertOriginalPdfToEditableArtwork } from "@/lib/pdf-to-editable";
import { processPdfArtwork } from "@/lib/pdf-processor";
import type { RevisionProject } from "@/lib/projects";
import type { StoredRevisionBrief } from "@/lib/revision-brief-types";
import { useFullscreenFocus } from "@/lib/use-fullscreen-focus";

interface InternalArtworkEditorProps {
  project: RevisionProject;
  artworkAsset: StoredProjectAsset | null;
  module3Analysis: StoredArtworkAnalysis | null;
  originalRenderedPages: StoredRenderedPage[];
  approvedBrief: StoredRevisionBrief | null;
  initialElementId?: string;
  onSyncedPdfVersion?: () => void;
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readImageDimensions(
  file: Blob,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({
        width: img.naturalWidth || 400,
        height: img.naturalHeight || 300,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 400, height: 300 });
    };
    img.src = url;
  });
}

export function InternalArtworkEditor({
  project,
  artworkAsset,
  module3Analysis,
  originalRenderedPages,
  approvedBrief,
  initialElementId,
  onSyncedPdfVersion,
}: InternalArtworkEditorProps) {
  const [historyStack, setHistoryStack] = useState<EditorHistoryStack | null>(
    null,
  );
  const [savedVersions, setSavedVersions] = useState<EditableArtworkDocument[]>(
    [],
  );
  const [lastSavedDocId, setLastSavedDocId] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  const [activePageNumber, setActivePageNumber] = useState(1);
  const [selectedElementIds, setSelectedElementIds] = useState<string[]>([]);
  const [activeTool, setActiveTool] = useState<EditorTool>("select");
  const [shapeKind, setShapeKind] = useState<VectorShapeKind>("rect");
  const [zoom, setZoom] = useState(0.85);
  const [pan, setPan] = useState({ x: 32, y: 24 });
  const [showGrid, setShowGrid] = useState(
    () => loadEditorUiPrefs().showGrid ?? false,
  );
  const [snapToGrid, setSnapToGrid] = useState(
    () => loadEditorUiPrefs().snapToGrid ?? true,
  );
  const [clipboard, setClipboard] = useState<EditableArtworkElement[]>([]);

  const [assetUrlMap, setAssetUrlMap] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [assetBytesMap, setAssetBytesMap] = useState<AssetBytesMap>(
    () => new Map(),
  );

  const [isConverting, setIsConverting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isApplyingAi, setIsApplyingAi] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingAiOps, setPendingAiOps] = useState<EditableAiEditOperation[]>(
    [],
  );

  const [viewportSize, setViewportSize] = useState({ width: 820, height: 640 });
  const imageInsertInputRef = useRef<HTMLInputElement | null>(null);
  const {
    isFullScreen,
    exitFullScreen,
    toggleFullScreen,
  } = useFullscreenFocus(false, false);

  const doc = historyStack?.present ?? null;

  const refreshAssetsForProject = useCallback(async (projId: string) => {
    const assets = await editableArtworkStorage.loadProjectAssets(projId);
    const nextUrls = new Map<string, string>();
    const nextBytes: AssetBytesMap = new Map();

    for (const asset of assets) {
      const url = URL.createObjectURL(asset.blob);
      nextUrls.set(asset.assetId, url);
      const buf = await asset.blob.arrayBuffer();
      nextBytes.set(asset.assetId, {
        bytes: new Uint8Array(buf),
        mimeType: asset.mimeType,
        fileName: asset.fileName,
      });
    }

    setAssetUrlMap((prev) => {
      prev.forEach((oldUrl) => URL.revokeObjectURL(oldUrl));
      return nextUrls;
    });
    setAssetBytesMap(nextBytes);
  }, []);

  // Load saved editable document + session on project switch
  useEffect(() => {
    let active = true;

    async function initLoad() {
      try {
        const [loaded, session] = await Promise.all([
          editableArtworkStorage.loadProjectDocuments(project.id),
          editableArtworkStorage.loadEditingSession(project.id),
        ]);
        if (!active) return;

        await refreshAssetsForProject(project.id);
        if (!active) return;

        setSavedVersions(loaded.history);
        if (loaded.activeDocument) {
          setHistoryStack(createEditorHistory(loaded.activeDocument));
          setLastSavedDocId(loaded.activeDocument.documentId);
          setIsDirty(false);
          if (session && session.documentId === loaded.activeDocument.documentId) {
            setActivePageNumber(session.activePageNumber);
            setZoom(session.zoom);
            setPan(session.pan);
            setSelectedElementIds(session.selectedElementIds);
          } else {
            setActivePageNumber(1);
            setZoom(0.85);
            setPan({ x: 32, y: 24 });
          }

          if (initialElementId) {
            for (const pg of loaded.activeDocument.pages) {
              const found = pg.elements.find(
                (el) =>
                  el.id === initialElementId ||
                  el.sourceRef?.module3ElementId === initialElementId,
              );
              if (found) {
                setActivePageNumber(pg.pageNumber);
                setSelectedElementIds([found.id]);
                break;
              }
            }
          }
        } else {
          setHistoryStack(null);
        }
      } catch (err) {
        if (active) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Failed to load editable artwork storage.",
          );
        }
      }
    }

    void initLoad();
    return () => {
      active = false;
    };
  }, [project.id, initialElementId, refreshAssetsForProject]);

  // Cleanup Blob URLs on unmount
  useEffect(() => {
    return () => {
      assetUrlMap.forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Warn user on browser close/reload if unsaved edits exist
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  // Persist viewport session state debounced
  useEffect(() => {
    if (!doc) return;
    const timer = setTimeout(() => {
      void editableArtworkStorage.saveEditingSession({
        projectId: project.id,
        documentId: doc.documentId,
        activePageNumber,
        selectedElementIds,
        zoom,
        pan,
        activeTool,
        updatedAt: new Date().toISOString(),
      });
    }, 450);
    return () => clearTimeout(timer);
  }, [
    doc,
    project.id,
    activePageNumber,
    selectedElementIds,
    zoom,
    pan,
    activeTool,
  ]);

  // Inject @font-face CSS dynamically for authorized uploaded brand fonts
  const brandFontStyleCss = useMemo(() => {
    if (!doc || doc.brandFonts.length === 0) return "";
    return doc.brandFonts
      .map((bf) => {
        const url = assetUrlMap.get(bf.assetId);
        if (!url) return "";
        return `@font-face { font-family: "${bf.fontFamily}"; src: url("${url}"); font-display: swap; }`;
      })
      .filter(Boolean)
      .join("\n");
  }, [doc, assetUrlMap]);

  const commitDoc = useCallback((nextDoc: EditableArtworkDocument) => {
    setHistoryStack((prev) =>
      prev ? pushEditorHistory(prev, nextDoc) : createEditorHistory(nextDoc),
    );
    setIsDirty(true);
  }, []);

  const handleConvertFromPdf = async () => {
    if (!artworkAsset) {
      setErrorMsg("Upload an Original Packaging Artwork PDF in Stage 2 first.");
      return;
    }
    if (
      isDirty &&
      !window.confirm(
        "You have unsaved edits in the current session. Convert a fresh editable artwork copy from the original PDF?",
      )
    ) {
      return;
    }

    setIsConverting(true);
    setErrorMsg(null);
    setStatusMsg("Converting original PDF to structured editable artwork...");

    try {
      const converted = await convertOriginalPdfToEditableArtwork({
        projectId: project.id,
        title: `${project.productName} — ${project.name}`,
        sku: project.sku,
        originalPdfAssetId: artworkAsset.id,
        originalPdfFileName: artworkAsset.fileName,
        originalPdfUploadedAt: artworkAsset.uploadedAt,
        pdfBlob: artworkAsset.blob,
        module3Analysis,
        module3RenderedPages: originalRenderedPages,
        onProgress: (m) => setStatusMsg(m),
      });

      await refreshAssetsForProject(project.id);
      const loaded = await editableArtworkStorage.loadProjectDocuments(
        project.id,
      );
      setSavedVersions(loaded.history);
      setHistoryStack(createEditorHistory(converted));
      setLastSavedDocId(converted.documentId);
      setActivePageNumber(1);
      setSelectedElementIds([]);
      setIsDirty(false);
      setStatusMsg(
        `Converted "${artworkAsset.fileName}" (${converted.conversionState.replace(/_/g, " ")}) — v1.0 ready.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "PDF-to-editable conversion failed.",
      );
    } finally {
      setIsConverting(false);
    }
  };

  const handleSaveVersion = useCallback(async () => {
    if (!doc) return;
    setIsSaving(true);
    setErrorMsg(null);

    try {
      const versioned = bumpDocumentVersion(
        doc,
        `Saved editable artwork snapshot ${doc.versionLabel}`,
        "manual_save",
        selectedElementIds,
      );
      await editableArtworkStorage.saveDocumentVersion(versioned, true);
      const loaded = await editableArtworkStorage.loadProjectDocuments(
        project.id,
      );
      setSavedVersions(loaded.history);
      setHistoryStack(createEditorHistory(versioned));
      setLastSavedDocId(versioned.documentId);
      setIsDirty(false);
      setStatusMsg(`Saved new artwork version ${versioned.versionLabel}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save artwork version.",
      );
    } finally {
      setIsSaving(false);
    }
  }, [doc, project.id, selectedElementIds]);

  const handleSwitchSavedVersion = async (targetDocId: string) => {
    if (
      isDirty &&
      !window.confirm(
        "Discard unsaved edits in the canvas and load the selected saved version?",
      )
    ) {
      return;
    }
    const target = savedVersions.find((v) => v.documentId === targetDocId);
    if (!target) return;
    await editableArtworkStorage.setActiveDocument(project.id, targetDocId);
    setHistoryStack(createEditorHistory(target));
    setLastSavedDocId(target.documentId);
    setSelectedElementIds([]);
    setIsDirty(false);
    setStatusMsg(`Loaded ${target.versionLabel}.`);
  };

  const handleExportSvg = async () => {
    if (!doc) return;
    const res = exportEditableArtworkToSvg({
      doc,
      pageNumber: activePageNumber,
      assets: assetBytesMap,
    });
    const blob = new Blob([res.svgString], { type: "image/svg+xml" });
    await editableArtworkStorage.saveExportRecord(
      {
        exportId: `exp-svg-${Date.now()}`,
        projectId: project.id,
        documentId: doc.documentId,
        versionLabel: doc.versionLabel,
        format: "svg",
        fileName: res.fileName,
        fileSize: blob.size,
        assetId: `asset-exp-${Date.now()}`,
        containsFlattenedRegions: res.containsFlattenedRegions,
        warnings: res.warnings,
        createdAt: new Date().toISOString(),
      },
      blob,
    );
    triggerDownload(blob, res.fileName);
    setStatusMsg(
      res.containsFlattenedRegions
        ? `Exported ${res.fileName} (contains preserved flattened/raster region(s)).`
        : `Exported editable SVG ${res.fileName}.`,
    );
  };

  const handleExportPdf = async () => {
    if (!doc) return;
    setStatusMsg("Generating print-ready PDF from saved artwork model...");
    try {
      const pdfRes = await exportEditableArtworkToPdf({
        doc,
        assets: assetBytesMap,
      });
      const blob = new Blob([new Uint8Array(pdfRes.pdfBytes)], {
        type: "application/pdf",
      });

      await editableArtworkStorage.saveExportRecord(
        {
          exportId: `exp-pdf-${Date.now()}`,
          projectId: project.id,
          documentId: doc.documentId,
          versionLabel: doc.versionLabel,
          format: "pdf",
          fileName: pdfRes.fileName,
          fileSize: blob.size,
          assetId: `asset-exp-pdf-${Date.now()}`,
          containsFlattenedRegions: doc.pages.some(
            (p) => p.backgroundMode !== "solid_color",
          ),
          warnings: pdfRes.warnings,
          createdAt: new Date().toISOString(),
        },
        blob,
      );

      // If Module 7 & 6 prerequisites are present, also register a traceable Module 8/9 compatible version!
      if (artworkAsset && module3Analysis && approvedBrief) {
        const rendered = await processPdfArtwork({
          pdfBlob: blob,
          projectId: project.id,
          analysisId: module3Analysis.analysisId,
        });
        const existingEdits = await artworkEditStorage.loadProjectEdits(
          project.id,
          null,
        );
        const nextNum =
          existingEdits.history.reduce(
            (m, v) => Math.max(m, v.versionNumber),
            0,
          ) + 1;
        const label = computeNextArtworkVersionLabel(
          project.currentVersion,
          nextNum,
        );
        const editId = `edit-eddoc-${Date.now()}`;
        const versionRec: StoredEditedArtworkVersion = {
          editId,
          projectId: project.id,
          versionNumber: nextNum,
          artworkVersionLabel: label,
          originalArtworkVersionLabel: project.currentVersion,
          previousEditId: existingEdits.activeEdit?.editId ?? null,
          sourceFingerprint: {
            artworkAssetId: artworkAsset.id,
            artworkUploadedAt: artworkAsset.uploadedAt,
            revisionId: approvedBrief.revisionId,
            revisionVersionLabel: approvedBrief.versionLabel,
            approvedAt:
              approvedBrief.approvalRecord.approved_at ?? approvedBrief.updatedAt,
            artworkAnalysisId: module3Analysis.analysisId,
          },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          isOutdated: false,
          pdfClassification:
            doc.conversionState === "manual_reconstruction_required"
              ? "image_scanned"
              : doc.conversionState === "fully_editable"
                ? "text_vector"
                : "mixed",
          pageCount: rendered.pageCount,
          pageDimensionsPt: doc.pages.map((pg) => ({
            pageNumber: pg.pageNumber,
            widthPt: pg.widthPt,
            heightPt: pg.heightPt,
            classification:
              pg.conversionState === "manual_reconstruction_required"
                ? "image_scanned"
                : pg.conversionState === "fully_editable"
                  ? "text_vector"
                  : "mixed",
          })),
          originalPdfFileName: artworkAsset.fileName,
          originalPdfFileSize: artworkAsset.fileSize,
          revisedPdfFileName: pdfRes.fileName,
          revisedPdfFileSize: blob.size,
          processingStatus:
            pdfRes.warnings.length > 0 ? "partial_manual_required" : "completed",
          summary: {
            approvedInstructionsCount: approvedBrief.instructions.filter(
              (i) => i.item_status === "approved",
            ).length,
            appliedCount: approvedBrief.instructions.filter(
              (i) => i.item_status === "approved",
            ).length,
            appliedWithWarningsCount: pdfRes.substitutedFonts.length,
            failedCount: 0,
            manualRequiredCount: doc.pages.reduce(
              (acc, p) => acc + p.unsupportedRegions.length,
              0,
            ),
            skippedUnapprovedCount: approvedBrief.instructions.filter(
              (i) => i.item_status !== "approved",
            ).length,
            blockedClarificationCount: 0,
          },
          results: [],
          processingWarnings: [
            `Generated from Internal Editable Artwork Editor (${doc.documentId}, ${doc.versionLabel}).`,
            ...pdfRes.warnings,
          ],
          aiPlanUsed: doc.revisionHistory.some(
            (h) => h.action === "ai_revision_applied",
          ),
          aiModelUsed: null,
          finalSignOff: {
            status: "pending_verification",
            signedBy: null,
            signedAt: null,
            note: `Exported from Editable Artwork ${doc.versionLabel}`,
          },
          auditTrail: [
            {
              timestamp: new Date().toISOString(),
              actor: doc.editMetadata.lastEditedBy,
              action: "editable_editor_pdf_export",
              detail: `Exported ${pdfRes.fileName} from Editable Artwork ${doc.documentId} (${doc.versionLabel}).`,
            },
          ],
        };

        await artworkEditStorage.saveNewEditedVersion({
          version: versionRec,
          revisedPdfBlob: blob,
          renderedPages: rendered.pages.map((p) => ({
            projectId: project.id,
            editId,
            pageNumber: p.renderedPage.pageNumber,
            widthPx: p.renderedPage.widthPx,
            heightPx: p.renderedPage.heightPx,
            mimeType: p.renderedPage.mimeType,
            blob: p.renderedPage.blob,
          })),
        });
        await editableArtworkStorage.saveDocumentVersion(
          { ...doc, linkedEditedPdfId: editId },
          true,
        );
        onSyncedPdfVersion?.();
      }

      triggerDownload(blob, pdfRes.fileName);
      setStatusMsg(
        `Exported ${pdfRes.fileName}${pdfRes.warnings.length > 0 ? ` (${pdfRes.warnings.length} font/layout notice(s))` : ""}.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to export PDF.",
      );
    }
  };

  const handleExportJson = () => {
    if (!doc) return;
    const res = exportEditableArtworkToJson(doc);
    triggerDownload(
      new Blob([res.jsonString], { type: "application/json" }),
      res.fileName,
    );
    setStatusMsg(`Exported structured artwork JSON ${res.fileName}.`);
  };

  const handleInsertImageFile = async (file: File) => {
    if (!doc) return;
    const assetId = `asset-img-${Date.now().toString(36)}`;
    const dims = await readImageDimensions(file);
    await editableArtworkStorage.saveAssetBlob({
      assetId,
      projectId: project.id,
      kind: "embedded_image",
      fileName: file.name,
      mimeType: file.type || "image/png",
      fileSize: file.size,
      widthPx: dims.width,
      heightPx: dims.height,
      createdAt: new Date().toISOString(),
      blob: file,
    });
    await refreshAssetsForProject(project.id);
    const { doc: nextDoc, newElementId } = createNewImageElement(
      doc,
      activePageNumber,
      {
        assetId,
        fileName: file.name,
        mimeType: file.type || "image/png",
        intrinsicWidth: dims.width,
        intrinsicHeight: dims.height,
      },
    );
    commitDoc(nextDoc);
    setSelectedElementIds([newElementId]);
    setActiveTool("select");
  };

  const handleReplaceImageForElement = async (
    elementId: string,
    file: File,
  ) => {
    if (!doc) return;
    const assetId = `asset-rep-${Date.now().toString(36)}`;
    const dims = await readImageDimensions(file);
    await editableArtworkStorage.saveAssetBlob({
      assetId,
      projectId: project.id,
      kind: "replacement_image",
      fileName: file.name,
      mimeType: file.type || "image/png",
      fileSize: file.size,
      widthPx: dims.width,
      heightPx: dims.height,
      createdAt: new Date().toISOString(),
      blob: file,
    });
    await refreshAssetsForProject(project.id);
    commitDoc(
      updateElementOnPage(doc, activePageNumber, elementId, (el) => {
        if (el.type !== "image") return el;
        return {
          ...el,
          assetId,
          fileName: file.name,
          mimeType: file.type || "image/png",
          intrinsicWidth: dims.width,
          intrinsicHeight: dims.height,
          editMetadata: {
            ...el.editMetadata,
            isModifiedByUser: true,
          },
        };
      }),
    );
    setStatusMsg(`Replaced image asset with "${file.name}".`);
  };

  const handleUploadBrandFont = async (file: File) => {
    if (!doc) return;
    const extMatch = file.name.toLowerCase().match(/\.(ttf|otf|woff2|woff)$/);
    const format = (extMatch?.[1] ?? "ttf") as StoredBrandFontMeta["format"];
    const fontFamily = file.name.replace(/\.(ttf|otf|woff2|woff)$/i, "");
    const assetId = `asset-font-${Date.now().toString(36)}`;

    await editableArtworkStorage.saveAssetBlob({
      assetId,
      projectId: project.id,
      kind: "brand_font",
      fileName: file.name,
      mimeType: "font/" + format,
      fileSize: file.size,
      createdAt: new Date().toISOString(),
      blob: file,
    });
    await refreshAssetsForProject(project.id);

    const fontMeta: StoredBrandFontMeta = {
      fontId: `font-${Date.now().toString(36)}`,
      fontFamily,
      fileName: file.name,
      format,
      assetId,
      uploadedAt: new Date().toISOString(),
    };
    commitDoc({
      ...doc,
      brandFonts: [...doc.brandFonts, fontMeta],
      updatedAt: new Date().toISOString(),
    });
    setStatusMsg(
      `Loaded authorized brand font "${fontFamily}" (.${format}). Available in Typography Inspector & SVG export.`,
    );
  };

  const handleRunAiRevisionPlan = async () => {
    if (!doc || !approvedBrief) return;
    setIsApplyingAi(true);
    setErrorMsg(null);
    setStatusMsg("Generating AI edit plan matched to editable element IDs...");

    try {
      const planned = await generateEditableArtworkAiPlan({
        doc,
        brief: approvedBrief,
      });
      const execution = applyEditableAiOperations({
        doc,
        operations: planned.operations,
      });

      if (execution.appliedCount > 0) {
        commitDoc(execution.updatedDoc);
      }
      setPendingAiOps(execution.confirmationRequiredOps);
      setStatusMsg(
        `AI Revision Plan complete: ${execution.appliedCount} edit(s) applied cleanly with style preservation; ${execution.confirmationRequiredOps.length} require manual confirmation.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "AI Revision Plan failed.",
      );
    } finally {
      setIsApplyingAi(false);
    }
  };

  const computeFitTransform = useCallback(
    (pg: { widthPt: number; heightPt: number }) => {
      const availW = Math.max(240, viewportSize.width - 64);
      const availH = Math.max(240, viewportSize.height - 64);
      const fitZoom = Math.min(
        2.5,
        Math.max(
          0.2,
          Number(Math.min(availW / pg.widthPt, availH / pg.heightPt).toFixed(2)),
        ),
      );
      const panX = Math.max(
        16,
        Math.round((viewportSize.width - pg.widthPt * fitZoom) / 2),
      );
      const panY = Math.max(
        16,
        Math.round((viewportSize.height - pg.heightPt * fitZoom) / 2),
      );
      return { fitZoom, panX, panY };
    },
    [viewportSize],
  );

  // Keyboard Shortcuts inside editor
  useEffect(() => {
    if (!doc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      const meta = e.ctrlKey || e.metaKey;
      if (e.key === "Escape") {
        if (activeTool !== "select") {
          e.preventDefault();
          setActiveTool("select");
        } else if (selectedElementIds.length > 0) {
          e.preventDefault();
          setSelectedElementIds([]);
        } else if (isFullScreen) {
          e.preventDefault();
          exitFullScreen();
        }
        return;
      }
      if (meta && e.key.toLowerCase() === "z") {
        e.preventDefault();
        setHistoryStack((prev) => {
          if (!prev) return prev;
          return e.shiftKey ? redoEditorHistory(prev) : undoEditorHistory(prev);
        });
        setIsDirty(true);
        return;
      }
      if (meta && e.key.toLowerCase() === "y") {
        e.preventDefault();
        setHistoryStack((prev) => (prev ? redoEditorHistory(prev) : prev));
        return;
      }
      if (meta && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSaveVersion();
        return;
      }
      if (meta && e.key === "0") {
        e.preventDefault();
        setZoom(1);
        setPan({ x: 24, y: 24 });
        return;
      }
      if (meta && e.key === "1") {
        e.preventDefault();
        const pg = getEditablePage(doc, activePageNumber);
        const f = computeFitTransform(pg);
        setZoom(f.fitZoom);
        setPan({ x: f.panX, y: f.panY });
        return;
      }
      if (meta && e.key.toLowerCase() === "c") {
        const pg = getEditablePage(doc, activePageNumber);
        const copied = pg.elements.filter((el) =>
          selectedElementIds.includes(el.id),
        );
        if (copied.length > 0) setClipboard(copied);
        return;
      }
      if (meta && e.key.toLowerCase() === "v" && clipboard.length > 0) {
        e.preventDefault();
        const res = pasteClonedElementsOnPage(
          doc,
          activePageNumber,
          clipboard,
        );
        commitDoc(res.doc);
        setSelectedElementIds(res.createdIds);
        return;
      }
      if (meta && e.key.toLowerCase() === "d" && selectedElementIds.length > 0) {
        e.preventDefault();
        const res = duplicateElementsOnPage(
          doc,
          activePageNumber,
          selectedElementIds,
        );
        commitDoc(res.doc);
        setSelectedElementIds(res.createdIds);
        return;
      }
      if (meta && e.key.toLowerCase() === "g" && e.shiftKey) {
        const pg = getEditablePage(doc, activePageNumber);
        const grp = pg.elements.find(
          (el) => selectedElementIds.includes(el.id) && el.type === "group",
        );
        if (grp) {
          e.preventDefault();
          commitDoc(ungroupElementOnPage(doc, activePageNumber, grp.id));
          setSelectedElementIds([]);
        }
        return;
      }
      if (meta && e.key.toLowerCase() === "g" && selectedElementIds.length >= 2) {
        e.preventDefault();
        const grouped = groupElementsOnPage(
          doc,
          activePageNumber,
          selectedElementIds,
        );
        if (grouped.groupId) {
          commitDoc(grouped.doc);
          setSelectedElementIds([grouped.groupId]);
        }
        return;
      }
      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedElementIds.length > 0
      ) {
        e.preventDefault();
        commitDoc(deleteElementsOnPage(doc, activePageNumber, selectedElementIds));
        setSelectedElementIds([]);
        return;
      }
      if (!meta && e.key.toLowerCase() === "v") setActiveTool("select");
      if (!meta && e.key.toLowerCase() === "h") setActiveTool("hand");
      if (!meta && e.key.toLowerCase() === "t") setActiveTool("text");
      if (!meta && e.key.toLowerCase() === "r") setActiveTool("shape");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    doc,
    activePageNumber,
    activeTool,
    isFullScreen,
    selectedElementIds,
    clipboard,
    commitDoc,
    handleSaveVersion,
    computeFitTransform,
    exitFullScreen,
  ]);

  if (!doc) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
          <FileTextIcon className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-base font-semibold text-slate-900">
          Internal Editable Artwork Editor
        </h3>
        <p className="mx-auto mt-1.5 max-w-xl text-sm text-slate-500">
          Convert the immutable original packaging PDF into a structured JSON +
          SVG artwork model so designers can select individual elements, edit
          typography, move/resize objects, replace graphics, and export clean
          SVGs or print-ready PDFs.
        </p>

        {errorMsg && (
          <div className="mx-auto mt-4 max-w-lg rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        <div className="mt-5 flex justify-center">
          <button
            type="button"
            disabled={isConverting || !artworkAsset}
            onClick={() => void handleConvertFromPdf()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <RefreshCwIcon
              className={`h-4 w-4 ${isConverting ? "animate-spin" : ""}`}
            />
            {isConverting
              ? statusMsg || "Converting PDF..."
              : "Convert Original PDF to Editable Artwork"}
          </button>
        </div>
      </div>
    );
  }

  const activePage = getEditablePage(doc, activePageNumber);
  const selectedElements = activePage.elements.filter((el) =>
    selectedElementIds.includes(el.id),
  );
  const canUngroup =
    selectedElements.length === 1 && selectedElements[0].type === "group";

  return (
    <div
      className={
        isFullScreen
          ? "fixed inset-0 z-[100] flex flex-col bg-slate-100"
          : "flex h-[760px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-sm"
      }
    >
      {brandFontStyleCss && <style>{brandFontStyleCss}</style>}

      <input
        ref={imageInsertInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleInsertImageFile(f);
          e.currentTarget.value = "";
        }}
      />

      {/* Version Strip + Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-800">{project.sku}</span>
          <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800 capitalize">
            {doc.conversionState.replace(/_/g, " ")}
          </span>
          <select
            aria-label="Editable artwork version selector"
            value={lastSavedDocId ?? doc.documentId}
            onChange={(e) => void handleSwitchSavedVersion(e.target.value)}
            className="h-6 rounded border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-700"
          >
            {savedVersions.map((v) => (
              <option key={v.documentId} value={v.documentId}>
                {v.versionLabel} — {new Date(v.updatedAt).toLocaleTimeString()}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={isConverting}
            onClick={() => void handleConvertFromPdf()}
            className="text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:underline"
          >
            Re-convert PDF
          </button>
        </div>

        <div className="flex items-center gap-2">
          {statusMsg && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
              <CheckIcon className="h-3 w-3" />
              {statusMsg}
            </span>
          )}
          {errorMsg && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700">
              <AlertCircleIcon className="h-3 w-3" />
              {errorMsg}
            </span>
          )}
        </div>
      </div>

      {/* Pending AI Confirmation Banner */}
      {pendingAiOps.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-950">
          <div className="flex items-center gap-2">
            <SparklesIcon className="h-4 w-4 text-indigo-600" />
            <span>
              <b>{pendingAiOps.length} AI instruction(s)</b> require manual
              layer selection or review ({pendingAiOps[0].instructionId}:{" "}
              {pendingAiOps[0].rationale})
            </span>
          </div>
          <div className="flex items-center gap-2">
            {selectedElementIds.length === 1 && (
              <button
                type="button"
                onClick={() => {
                  const firstOp = pendingAiOps[0];
                  const resolvedOp: EditableAiEditOperation = {
                    ...firstOp,
                    targetElementId: selectedElementIds[0],
                    operation: "replace_text",
                    requiresConfirmation: false,
                  };
                  const exec = applyEditableAiOperations({
                    doc,
                    operations: [resolvedOp],
                    forceIncludeIds: new Set([firstOp.instructionId]),
                  });
                  if (exec.appliedCount > 0) {
                    commitDoc(exec.updatedDoc);
                  }
                  setPendingAiOps((prev) => prev.slice(1));
                }}
                className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
              >
                Apply {pendingAiOps[0].instructionId} to Selected Element
              </button>
            )}
            <button
              type="button"
              onClick={() => setPendingAiOps([])}
              className="rounded p-1 text-indigo-600 hover:bg-indigo-100"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Area A: Top Figma Toolbar */}
      <EditorToolbar
        activeTool={activeTool}
        shapeKind={shapeKind}
        onSelectTool={setActiveTool}
        onSelectShapeKind={setShapeKind}
        onTriggerImageInsert={() => imageInsertInputRef.current?.click()}
        canUndo={(historyStack?.past.length ?? 0) > 0}
        canRedo={(historyStack?.future.length ?? 0) > 0}
        onUndo={() => {
          setHistoryStack((p) => (p ? undoEditorHistory(p) : p));
          setIsDirty(true);
        }}
        onRedo={() => {
          setHistoryStack((p) => (p ? redoEditorHistory(p) : p));
          setIsDirty(true);
        }}
        zoom={zoom}
        onZoomIn={() =>
          setZoom((z) => Math.min(4, Number((z + 0.15).toFixed(2))))
        }
        onZoomOut={() =>
          setZoom((z) => Math.max(0.2, Number((z - 0.15).toFixed(2))))
        }
        onFitToScreen={() => {
          const f = computeFitTransform(activePage);
          setZoom(f.fitZoom);
          setPan({ x: f.panX, y: f.panY });
        }}
        onResetZoom={() => {
          setZoom(1);
          setPan({ x: 24, y: 24 });
        }}
        showGrid={showGrid}
        snapToGrid={snapToGrid}
        onToggleGrid={() => {
          const next = !showGrid;
          setShowGrid(next);
          saveEditorUiPrefs({ showGrid: next });
        }}
        onToggleSnap={() => {
          const next = !snapToGrid;
          setSnapToGrid(next);
          saveEditorUiPrefs({ snapToGrid: next });
        }}
        pageNumber={activePageNumber}
        totalPages={doc.pages.length}
        onChangePage={(p) => {
          setActivePageNumber(p);
          setSelectedElementIds([]);
        }}
        selectionCount={selectedElementIds.length}
        canUngroup={canUngroup}
        onAlign={(align) =>
          commitDoc(
            alignElementsOnPage(
              doc,
              activePageNumber,
              selectedElementIds,
              align,
            ),
          )
        }
        onGroup={() => {
          const grouped = groupElementsOnPage(
            doc,
            activePageNumber,
            selectedElementIds,
          );
          if (grouped.groupId) {
            commitDoc(grouped.doc);
            setSelectedElementIds([grouped.groupId]);
          }
        }}
        onUngroup={() => {
          if (!canUngroup) return;
          commitDoc(
            ungroupElementOnPage(
              doc,
              activePageNumber,
              selectedElements[0].id,
            ),
          );
          setSelectedElementIds([]);
        }}
        onDuplicate={() => {
          const dup = duplicateElementsOnPage(
            doc,
            activePageNumber,
            selectedElementIds,
          );
          commitDoc(dup.doc);
          setSelectedElementIds(dup.createdIds);
        }}
        onDelete={() => {
          commitDoc(
            deleteElementsOnPage(doc, activePageNumber, selectedElementIds),
          );
          setSelectedElementIds([]);
        }}
        isDirty={isDirty}
        isSaving={isSaving}
        onSaveVersion={() => void handleSaveVersion()}
        hasApprovedBrief={Boolean(
          approvedBrief && approvedBrief.overallStatus === "Approved",
        )}
        isApplyingAi={isApplyingAi}
        onRunAiRevision={() => void handleRunAiRevisionPlan()}
        isFullScreen={isFullScreen}
        onToggleFullScreen={toggleFullScreen}
        onExportSvg={() => void handleExportSvg()}
        onExportPdf={() => void handleExportPdf()}
        onExportJson={handleExportJson}
        versionLabel={doc.versionLabel}
      />

      {/* Main 3-Pane Body: Left Layers + Central Canvas + Right Inspector */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Area B: Left Layers Panel */}
        <EditorLayersPanel
          page={activePage}
          selectedElementIds={selectedElementIds}
          onSelectElement={(id, additive) => {
            if (additive) {
              setSelectedElementIds((prev) =>
                prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
              );
            } else {
              setSelectedElementIds([id]);
            }
          }}
          onToggleElementVisibility={(id) =>
            commitDoc(
              updateElementOnPage(doc, activePageNumber, id, (el) => ({
                ...el,
                visible: !el.visible,
              })),
            )
          }
          onToggleElementLock={(id) =>
            commitDoc(
              updateElementOnPage(doc, activePageNumber, id, (el) => ({
                ...el,
                locked: !el.locked,
              })),
            )
          }
          onRenameElement={(id, nextName) =>
            commitDoc(
              updateElementOnPage(doc, activePageNumber, id, (el) => ({
                ...el,
                name: nextName,
              })),
            )
          }
          onReorderElement={(id, dir) =>
            commitDoc(reorderElementZIndex(doc, activePageNumber, id, dir))
          }
          onDeleteElement={(id) => {
            commitDoc(deleteElementsOnPage(doc, activePageNumber, [id]));
            setSelectedElementIds((prev) => prev.filter((x) => x !== id));
          }}
          onToggleLayerVisibility={(layerId) =>
            commitDoc({
              ...doc,
              pages: doc.pages.map((p) =>
                p.pageNumber !== activePageNumber
                  ? p
                  : {
                      ...p,
                      layers: p.layers.map((l) =>
                        l.id === layerId ? { ...l, visible: !l.visible } : l,
                      ),
                    },
              ),
            })
          }
          onToggleLayerLock={(layerId) =>
            commitDoc({
              ...doc,
              pages: doc.pages.map((p) =>
                p.pageNumber !== activePageNumber
                  ? p
                  : {
                      ...p,
                      layers: p.layers.map((l) =>
                        l.id === layerId ? { ...l, locked: !l.locked } : l,
                      ),
                    },
              ),
            })
          }
        />

        {/* Area C: Central Interactive SVG Canvas */}
        <EditorCanvas
          page={activePage}
          activeTool={activeTool}
          shapeKind={shapeKind}
          selectedElementIds={selectedElementIds}
          zoom={zoom}
          pan={pan}
          showGrid={showGrid}
          snapToGrid={snapToGrid}
          gridSizePt={doc.editMetadata.gridSizePt}
          assetUrlMap={assetUrlMap}
          onZoomChange={setZoom}
          onPanChange={setPan}
          onViewportMeasure={setViewportSize}
          onSelectElements={setSelectedElementIds}
          onCommitMove={(ids, dx, dy) =>
            commitDoc(moveElementsOnPage(doc, activePageNumber, ids, dx, dy))
          }
          onCommitResize={(id, nextBox) =>
            commitDoc(resizeElementOnPage(doc, activePageNumber, id, nextBox))
          }
          onCommitInlineText={(id, nextContent) => {
            const target = activePage.elements.find((e) => e.id === id);
            if (!target || target.type !== "text") return;
            const res = applyTextReplacementWithPreservation({
              element: target,
              newContent: nextContent,
              page: activePage,
              brandFonts: doc.brandFonts,
              preserveOriginalStyle: false,
            });
            commitDoc(
              updateElementOnPage(
                doc,
                activePageNumber,
                id,
                () => res.updatedElement,
              ),
            );
          }}
          onPlaceTextAt={(x, y) => {
            const res = createNewTextElement(doc, activePageNumber, { x, y });
            commitDoc(res.doc);
            setSelectedElementIds([res.newElementId]);
            setActiveTool("select");
          }}
          onPlaceShapeAt={(x, y, kind) => {
            const res = createNewShapeElement(doc, activePageNumber, kind, {
              x,
              y,
            });
            commitDoc(res.doc);
            setSelectedElementIds([res.newElementId]);
            setActiveTool("select");
          }}
          onContextAction={(act, targetId) => {
            const ids =
              selectedElementIds.length > 0
                ? selectedElementIds
                : targetId
                  ? [targetId]
                  : [];
            if (act === "duplicate" && ids.length > 0) {
              const dup = duplicateElementsOnPage(doc, activePageNumber, ids);
              commitDoc(dup.doc);
              setSelectedElementIds(dup.createdIds);
            } else if (act === "copy" && ids.length > 0) {
              setClipboard(
                activePage.elements.filter((e) => ids.includes(e.id)),
              );
            } else if (act === "paste" && clipboard.length > 0) {
              const res = pasteClonedElementsOnPage(
                doc,
                activePageNumber,
                clipboard,
              );
              commitDoc(res.doc);
              setSelectedElementIds(res.createdIds);
            } else if (act === "bring_forward" && ids[0]) {
              commitDoc(
                reorderElementZIndex(doc, activePageNumber, ids[0], "up"),
              );
            } else if (act === "send_backward" && ids[0]) {
              commitDoc(
                reorderElementZIndex(doc, activePageNumber, ids[0], "down"),
              );
            } else if (act === "lock_toggle" && ids[0]) {
              commitDoc(
                updateElementOnPage(doc, activePageNumber, ids[0], (el) => ({
                  ...el,
                  locked: !el.locked,
                })),
              );
            } else if (act === "hide" && ids[0]) {
              commitDoc(
                updateElementOnPage(doc, activePageNumber, ids[0], (el) => ({
                  ...el,
                  visible: false,
                })),
              );
            } else if (act === "delete" && ids.length > 0) {
              commitDoc(deleteElementsOnPage(doc, activePageNumber, ids));
              setSelectedElementIds([]);
            }
          }}
        />

        {/* Area D: Right Properties Inspector */}
        <EditorPropertiesPanel
          doc={doc}
          page={activePage}
          selectedElements={selectedElements}
          onUpdateElement={(id, patch) =>
            commitDoc(
              updateElementOnPage(doc, activePageNumber, id, (el) => ({
                ...el,
                ...patch,
                editMetadata: {
                  ...el.editMetadata,
                  isModifiedByUser: true,
                },
              }) as EditableArtworkElement),
            )
          }
          onApplyTextWithPreservation={(id, newContent) => {
            const target = activePage.elements.find((e) => e.id === id);
            if (!target || target.type !== "text") return;
            const res = applyTextReplacementWithPreservation({
              element: target,
              newContent,
              page: activePage,
              brandFonts: doc.brandFonts,
              preserveOriginalStyle: false,
            });
            commitDoc(
              updateElementOnPage(
                doc,
                activePageNumber,
                id,
                () => res.updatedElement,
              ),
            );
          }}
          onRestoreOriginalTextStyle={(id) => {
            commitDoc(
              updateElementOnPage(doc, activePageNumber, id, (el) => {
                if (el.type !== "text" || !el.originalStyleSnapshot) return el;
                const s = el.originalStyleSnapshot;
                const restored: EditableTextElement = {
                  ...el,
                  fontFamily: s.fontFamily,
                  fontSizePt: s.fontSizePt,
                  fontWeight: s.fontWeight,
                  fontStyle: s.fontStyle,
                  textColor: s.textColor,
                  alignment: s.alignment,
                  lineHeight: s.lineHeight,
                  letterSpacing: s.letterSpacing,
                  x: s.x,
                  y: s.y,
                  width: s.width,
                  height: s.height,
                  editMetadata: {
                    ...el.editMetadata,
                    preservationStatus: el.fontSubstitutionFlag
                      ? "font_substituted"
                      : "exact",
                    formattingChanges: [],
                  },
                };
                return restored;
              }),
            );
          }}
          onReplaceImageForElement={(id, file) =>
            void handleReplaceImageForElement(id, file)
          }
          onUploadBrandFont={(file) => void handleUploadBrandFont(file)}
          onSelectElementById={(id) => setSelectedElementIds([id])}
          onUngroup={(groupId) => {
            commitDoc(ungroupElementOnPage(doc, activePageNumber, groupId));
            setSelectedElementIds([]);
          }}
        />
      </div>
    </div>
  );
}
