"use client";

import { useState } from "react";
import {
  AlignCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  GridIcon,
  GroupIcon,
  HandIcon,
  ImageIcon,
  Maximize2Icon,
  Minimize2Icon,
  MousePointerIcon,
  Redo2Icon,
  RotateCcwIcon,
  SaveIcon,
  SparklesIcon,
  SquareIcon,
  TrashIcon,
  TypeIcon,
  Undo2Icon,
  UngroupIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/components/icons";
import type { VectorShapeKind } from "@/lib/editable-artwork-types";

export type EditorTool = "select" | "hand" | "text" | "shape" | "image";

interface EditorToolbarProps {
  activeTool: EditorTool;
  shapeKind: VectorShapeKind;
  onSelectTool: (tool: EditorTool) => void;
  onSelectShapeKind: (kind: VectorShapeKind) => void;
  onTriggerImageInsert: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitToScreen: () => void;
  onResetZoom: () => void;
  showGrid: boolean;
  snapToGrid: boolean;
  onToggleGrid: () => void;
  onToggleSnap: () => void;
  pageNumber: number;
  totalPages: number;
  onChangePage: (page: number) => void;
  selectionCount: number;
  canUngroup: boolean;
  onAlign: (align: "left" | "center" | "right") => void;
  onGroup: () => void;
  onUngroup: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  isDirty: boolean;
  isSaving: boolean;
  onSaveVersion: () => void;
  hasApprovedBrief: boolean;
  isApplyingAi: boolean;
  onRunAiRevision: () => void;
  isFullScreen: boolean;
  onToggleFullScreen: () => void;
  onExportSvg: () => void;
  onExportPdf: () => void;
  onExportJson: () => void;
  versionLabel: string;
}

export function EditorToolbar({
  activeTool,
  shapeKind,
  onSelectTool,
  onSelectShapeKind,
  onTriggerImageInsert,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoom,
  onZoomIn,
  onZoomOut,
  onFitToScreen,
  onResetZoom,
  showGrid,
  snapToGrid,
  onToggleGrid,
  onToggleSnap,
  pageNumber,
  totalPages,
  onChangePage,
  selectionCount,
  canUngroup,
  onAlign,
  onGroup,
  onUngroup,
  onDuplicate,
  onDelete,
  isDirty,
  isSaving,
  onSaveVersion,
  hasApprovedBrief,
  isApplyingAi,
  onRunAiRevision,
  isFullScreen,
  onToggleFullScreen,
  onExportSvg,
  onExportPdf,
  onExportJson,
  versionLabel,
}: EditorToolbarProps) {
  const [exportOpen, setExportOpen] = useState(false);

  const toolBtn = (active: boolean) =>
    `inline-flex h-8 w-8 items-center justify-center rounded-md text-xs transition-colors ${
      active
        ? "bg-blue-600 text-white shadow-xs"
        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
    }`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5 select-none">
      {/* Left: Tools & Shape Selector & Undo/Redo */}
      <div className="flex flex-wrap items-center gap-1">
        <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            title="Select Tool (V)"
            onClick={() => onSelectTool("select")}
            className={toolBtn(activeTool === "select")}
          >
            <MousePointerIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Hand / Pan Tool (H)"
            onClick={() => onSelectTool("hand")}
            className={toolBtn(activeTool === "hand")}
          >
            <HandIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Add Text Tool (T)"
            onClick={() => onSelectTool("text")}
            className={toolBtn(activeTool === "text")}
          >
            <TypeIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Add Shape Tool (R)"
            onClick={() => onSelectTool("shape")}
            className={toolBtn(activeTool === "shape")}
          >
            <SquareIcon className="h-4 w-4" />
          </button>
          {activeTool === "shape" && (
            <select
              aria-label="Shape kind"
              value={shapeKind}
              onChange={(e) =>
                onSelectShapeKind(e.target.value as VectorShapeKind)
              }
              className="h-7 rounded border border-slate-200 bg-white px-1.5 text-[11px] font-medium text-slate-700"
            >
              <option value="rect">Rectangle</option>
              <option value="ellipse">Ellipse</option>
              <option value="line">Line</option>
            </select>
          )}
          <button
            type="button"
            title="Insert Image (I)"
            onClick={onTriggerImageInsert}
            className={toolBtn(activeTool === "image")}
          >
            <ImageIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="mx-1 h-5 w-px bg-slate-200" />

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="Undo (Ctrl+Z)"
            disabled={!canUndo}
            onClick={onUndo}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-35"
          >
            <Undo2Icon className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Redo (Ctrl+Shift+Z)"
            disabled={!canRedo}
            onClick={onRedo}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-35"
          >
            <Redo2Icon className="h-4 w-4" />
          </button>
        </div>

        <div className="mx-1 h-5 w-px bg-slate-200" />

        {/* Contextual Selection Actions */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="Align Left"
            disabled={selectionCount === 0}
            onClick={() => onAlign("left")}
            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 disabled:opacity-35"
          >
            <AlignLeftIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Align Horizontal Center"
            disabled={selectionCount === 0}
            onClick={() => onAlign("center")}
            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 disabled:opacity-35"
          >
            <AlignCenterIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Align Right"
            disabled={selectionCount === 0}
            onClick={() => onAlign("right")}
            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 disabled:opacity-35"
          >
            <AlignRightIcon className="h-3.5 w-3.5" />
          </button>
          {selectionCount >= 2 && (
            <button
              type="button"
              title="Group Selected (Ctrl+G)"
              onClick={onGroup}
              className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-700 hover:bg-slate-100"
            >
              <GroupIcon className="h-3.5 w-3.5" />
            </button>
          )}
          {canUngroup && (
            <button
              type="button"
              title="Ungroup (Ctrl+Shift+G)"
              onClick={onUngroup}
              className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-700 hover:bg-slate-100"
            >
              <UngroupIcon className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            title="Duplicate (Ctrl+D)"
            disabled={selectionCount === 0}
            onClick={onDuplicate}
            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 disabled:opacity-35"
          >
            <CopyIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Delete Selected (Del)"
            disabled={selectionCount === 0}
            onClick={onDelete}
            className="inline-flex h-7 w-7 items-center justify-center rounded text-rose-600 hover:bg-rose-50 disabled:opacity-35"
          >
            <TrashIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Center: Page Controls + Grid/Snap + Zoom */}
      <div className="flex flex-wrap items-center gap-1.5">
        {totalPages > 1 && (
          <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
            <button
              type="button"
              disabled={pageNumber <= 1}
              onClick={() => onChangePage(pageNumber - 1)}
              className="rounded p-0.5 hover:bg-white disabled:opacity-35"
            >
              <ChevronLeftIcon className="h-3.5 w-3.5" />
            </button>
            <span>
              Page {pageNumber}/{totalPages}
            </span>
            <button
              type="button"
              disabled={pageNumber >= totalPages}
              onClick={() => onChangePage(pageNumber + 1)}
              className="rounded p-0.5 hover:bg-white disabled:opacity-35"
            >
              <ChevronRightIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          title="Toggle Alignment Grid"
          onClick={onToggleGrid}
          className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
            showGrid
              ? "border-blue-300 bg-blue-50 text-blue-700"
              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          <GridIcon className="h-3.5 w-3.5" />
          Grid
        </button>

        <button
          type="button"
          title="Snap to Grid & Guides"
          onClick={onToggleSnap}
          className={`inline-flex h-7 items-center rounded-md border px-2 text-[11px] font-medium ${
            snapToGrid
              ? "border-indigo-300 bg-indigo-50 text-indigo-700"
              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          Snap
        </button>

        <div className="flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 px-1 py-0.5">
          <button
            type="button"
            title="Zoom Out"
            onClick={onZoomOut}
            className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-white"
          >
            <ZoomOutIcon className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-11 text-center text-[11px] font-semibold text-slate-800 tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            title="Zoom In"
            onClick={onZoomIn}
            className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-white"
          >
            <ZoomInIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Fit Artwork to Canvas"
            onClick={onFitToScreen}
            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-white"
          >
            Fit
          </button>
          <button
            type="button"
            title="Reset Zoom to 100%"
            onClick={onResetZoom}
            className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-white"
          >
            <RotateCcwIcon className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Right: AI Revision Apply + Save + Fullscreen + Export */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
            isDirty
              ? "border-amber-300 bg-amber-50 text-amber-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {isSaving
            ? "Saving..."
            : isDirty
              ? `${versionLabel} • Unsaved`
              : `${versionLabel} • Saved`}
        </span>

        {hasApprovedBrief && (
          <button
            type="button"
            disabled={isApplyingAi}
            onClick={onRunAiRevision}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
          >
            <SparklesIcon className="h-3.5 w-3.5" />
            {isApplyingAi ? "Planning AI Edits..." : "AI Apply Brief"}
          </button>
        )}

        <button
          type="button"
          disabled={isSaving}
          onClick={onSaveVersion}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          <SaveIcon className="h-3.5 w-3.5" />
          Save Version
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setExportOpen((o) => !o)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            Export
          </button>
          {exportOpen && (
            <div
              onMouseLeave={() => setExportOpen(false)}
              className="absolute right-0 z-50 mt-1 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"
            >
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  onExportSvg();
                }}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <span>Editable SVG (.svg)</span>
                <span className="text-[10px] text-slate-400">Vector</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  onExportPdf();
                }}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <span>Print-Ready PDF (.pdf)</span>
                <span className="text-[10px] text-slate-400">Print</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  onExportJson();
                }}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <span>Artwork Model (.json)</span>
                <span className="text-[10px] text-slate-400">Schema</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          title={
            isFullScreen
              ? "Exit Full-Screen Editor (Esc)"
              : "Expand Full-Screen Editor"
          }
          onClick={onToggleFullScreen}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
            isFullScreen
              ? "border-slate-900 bg-slate-900 text-white hover:bg-slate-800"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          {isFullScreen ? (
            <>
              <Minimize2Icon className="h-3.5 w-3.5" />
              <span>Exit Full Screen</span>
            </>
          ) : (
            <Maximize2Icon className="h-4 w-4" />
          )}
        </button>
      </div>
    </div>
  );
}
