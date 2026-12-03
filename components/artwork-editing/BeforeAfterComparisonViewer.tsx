/* eslint-disable @next/next/no-img-element */
"use client";

import {
  useRef,
  useState,
  type MouseEvent,
  type WheelEvent,
} from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  EyeIcon,
  EyeOffIcon,
  Maximize2Icon,
  Minimize2Icon,
  RotateCcwIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/components/icons";
import type {
  AppliedInstructionResult,
  EditedPageDimensionInfo,
  StoredEditedRenderedPage,
} from "@/lib/artwork-editing-types";
import type { StoredRenderedPage } from "@/lib/artwork-intelligence-types";
import { useBlobUrl } from "@/lib/use-blob-url";

interface BeforeAfterComparisonViewerProps {
  originalPages: StoredRenderedPage[];
  revisedPages: StoredEditedRenderedPage[];
  pageDimensionsPt: EditedPageDimensionInfo[];
  results: AppliedInstructionResult[];
  selectedInstructionId: string | null;
  onSelectInstruction: (instructionId: string) => void;
  isFullScreen?: boolean;
  onToggleFullScreen?: () => void;
}

type ViewMode = "side_by_side" | "toggle_overlay";

function outcomeOverlayClasses(
  status: AppliedInstructionResult["status"],
  isSelected: boolean,
): string {
  const ring = isSelected ? "ring-2 ring-offset-1 ring-blue-600 z-20" : "z-10";
  switch (status) {
    case "applied":
      return `border-emerald-500 bg-emerald-400/15 hover:bg-emerald-400/25 ${ring}`;
    case "applied_with_warnings":
      return `border-amber-500 bg-amber-400/20 hover:bg-amber-400/30 ${ring}`;
    case "manual_required":
    case "failed":
    case "blocked_clarification":
      return `border-rose-500 bg-rose-500/20 hover:bg-rose-500/30 ${ring}`;
    default:
      return `border-slate-400 bg-slate-400/10 ${ring}`;
  }
}

export function BeforeAfterComparisonViewer({
  originalPages,
  revisedPages,
  pageDimensionsPt,
  results,
  selectedInstructionId,
  onSelectInstruction,
  isFullScreen = false,
  onToggleFullScreen,
}: BeforeAfterComparisonViewerProps) {
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(0.55);
  const [pan, setPan] = useState({ x: 16, y: 16 });
  const [showOverlays, setShowOverlays] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>("side_by_side");
  const [showAfterInToggle, setShowAfterInToggle] = useState(true);
  const paneViewportRef = useRef<HTMLDivElement | null>(null);

  const dragRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const maxPages = Math.max(
    1,
    pageDimensionsPt.length,
    originalPages.length,
    revisedPages.length,
  );
  const clampedPage = Math.min(pageNumber, maxPages);

  const origPage =
    originalPages.find((p) => p.pageNumber === clampedPage) ?? originalPages[0];
  const revPage =
    revisedPages.find((p) => p.pageNumber === clampedPage) ?? revisedPages[0];
  const pageDim = pageDimensionsPt.find((p) => p.pageNumber === clampedPage);

  const origUrl = useBlobUrl(origPage?.blob);
  const revUrl = useBlobUrl(revPage?.blob);

  const imgW = revPage?.widthPx ?? origPage?.widthPx ?? 1000;
  const imgH = revPage?.heightPx ?? origPage?.heightPx ?? 1200;

  const pageResults = results.filter(
    (r) =>
      (r.pageNumber ?? 1) === clampedPage &&
      r.boundingBox &&
      r.status !== "skipped_unapproved",
  );

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => Math.min(3.5, Math.max(0.2, Number((z * factor).toFixed(2)))));
  };

  const handleMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const stopDrag = () => {
    dragRef.current.active = false;
  };

  const handleFitToScreen = () => {
    const el = paneViewportRef.current;
    const vw = el ? el.clientWidth : 540;
    const vh = el ? el.clientHeight : 500;
    const pad = 32;
    const nextZoom = Math.min(
      3.5,
      Math.max(
        0.2,
        Math.min((vw - pad) / Math.max(1, imgW), (vh - pad) / Math.max(1, imgH)),
      ),
    );
    const cleanZoom = Number(nextZoom.toFixed(2));
    setZoom(cleanZoom);
    setPan({
      x: Math.round((vw - imgW * cleanZoom) / 2),
      y: Math.round((vh - imgH * cleanZoom) / 2),
    });
  };

  const handleReset100 = () => {
    const el = paneViewportRef.current;
    const vw = el ? el.clientWidth : 540;
    const vh = el ? el.clientHeight : 500;
    setZoom(1);
    setPan({
      x: Math.round((vw - imgW) / 2),
      y: Math.round((vh - imgH) / 2),
    });
  };

  const renderCanvasPane = (
    title: string,
    badgeClass: string,
    imgUrl: string | null,
    attachRef: boolean,
  ) => (
    <div
      className={`flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-900 ${
        isFullScreen ? "min-h-0 flex-1" : ""
      }`}
    >
      <div className="flex items-center justify-between border-b border-slate-700 bg-slate-800 px-3 py-2 text-xs">
        <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}>
          {title}
        </span>
        {pageDim && (
          <span className="font-mono text-[10px] text-slate-300">
            {pageDim.widthPt}×{pageDim.heightPt}pt · {pageDim.classification}
          </span>
        )}
      </div>

      <div
        ref={attachRef ? paneViewportRef : undefined}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDrag}
        onMouseLeave={stopDrag}
        className={`relative cursor-grab overflow-hidden bg-slate-950 select-none active:cursor-grabbing ${
          isFullScreen ? "min-h-0 flex-1" : "h-[500px]"
        }`}
      >
        {imgUrl ? (
          <div
            style={{
              width: imgW,
              height: imgH,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "0 0",
            }}
            className="relative shadow-2xl"
          >
            <img
              src={imgUrl}
              alt={title}
              draggable={false}
              className="h-full w-full bg-white object-contain"
            />
            {showOverlays &&
              pageResults.map((res) => {
                if (!res.boundingBox) return null;
                const isSelected = res.instructionId === selectedInstructionId;
                return (
                  <button
                    key={res.instructionId}
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      onSelectInstruction(res.instructionId);
                    }}
                    title={`${res.instructionId}: ${res.elementName} (${res.status})`}
                    style={{
                      left: `${res.boundingBox.x * 100}%`,
                      top: `${res.boundingBox.y * 100}%`,
                      width: `${res.boundingBox.width * 100}%`,
                      height: `${res.boundingBox.height * 100}%`,
                    }}
                    className={`absolute border-2 transition-colors ${outcomeOverlayClasses(
                      res.status,
                      isSelected,
                    )}`}
                  >
                    <span className="absolute -top-5 left-0 rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-[9px] font-bold whitespace-nowrap text-white shadow">
                      {res.instructionId}
                    </span>
                  </button>
                );
              })}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-400">
            Rendering artwork page...
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      className={`space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs ${
        isFullScreen ? "flex min-h-0 flex-1 flex-col" : ""
      }`}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode("side_by_side")}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
              viewMode === "side_by_side"
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            Side-by-Side
          </button>
          <button
            type="button"
            onClick={() => setViewMode("toggle_overlay")}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
              viewMode === "toggle_overlay"
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            Before / After Toggle
          </button>

          {viewMode === "toggle_overlay" && (
            <button
              type="button"
              onClick={() => setShowAfterInToggle((v) => !v)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                showAfterInToggle
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-slate-300 bg-slate-100 text-slate-800"
              }`}
            >
              Showing: {showAfterInToggle ? "REVISED (After)" : "ORIGINAL (Before)"} — Click to Flip
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {maxPages > 1 && (
            <div className="mr-2 flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-xs">
              <button
                type="button"
                disabled={clampedPage <= 1}
                onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                className="rounded p-0.5 hover:bg-white disabled:opacity-40"
              >
                <ChevronLeftIcon className="h-3.5 w-3.5" />
              </button>
              <span className="px-1.5 font-mono text-[11px] font-semibold">
                P{clampedPage}/{maxPages}
              </span>
              <button
                type="button"
                disabled={clampedPage >= maxPages}
                onClick={() => setPageNumber((p) => Math.min(maxPages, p + 1))}
                className="rounded p-0.5 hover:bg-white disabled:opacity-40"
              >
                <ChevronRightIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.max(0.2, Number((z - 0.15).toFixed(2))))
            }
            title="Zoom Out"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            <ZoomOutIcon className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[44px] text-center font-mono text-[11px] font-semibold text-slate-700">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.min(3.5, Number((z + 0.15).toFixed(2))))
            }
            title="Zoom In"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            <ZoomInIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFitToScreen}
            title="Fit artwork to viewer pane"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Fit
          </button>
          <button
            type="button"
            onClick={handleReset100}
            title="Reset zoom to 100%"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcwIcon className="h-3.5 w-3.5" />
            100%
          </button>
          <button
            type="button"
            onClick={() => setShowOverlays((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {showOverlays ? (
              <EyeIcon className="h-3.5 w-3.5 text-blue-600" />
            ) : (
              <EyeOffIcon className="h-3.5 w-3.5 text-slate-400" />
            )}
            Overlays
          </button>

          {onToggleFullScreen && (
            <button
              type="button"
              onClick={onToggleFullScreen}
              aria-label={isFullScreen ? "Exit Full Screen" : "Full Screen"}
              title={
                isFullScreen
                  ? "Exit Full Screen (Esc)"
                  : "Expand Artwork Comparison to Full Screen"
              }
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition ${
                isFullScreen
                  ? "border-slate-900 bg-slate-900 text-white hover:bg-slate-800"
                  : "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
              }`}
            >
              {isFullScreen ? (
                <>
                  <Minimize2Icon className="h-3.5 w-3.5" />
                  Exit Full Screen
                </>
              ) : (
                <>
                  <Maximize2Icon className="h-3.5 w-3.5" />
                  Full Screen
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs border border-emerald-600 bg-emerald-400/50" />
          Applied Cleanly
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs border border-amber-600 bg-amber-400/50" />
          Applied w/ Warnings
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs border border-rose-600 bg-rose-500/50" />
          Manual Intervention / Blocked
        </span>
        <span className="ml-auto text-[11px] text-slate-400">
          Drag or scroll to sync pan &amp; zoom
        </span>
      </div>

      {/* Viewport */}
      {viewMode === "side_by_side" ? (
        <div
          className={`grid gap-3 lg:grid-cols-2 ${
            isFullScreen ? "min-h-0 flex-1" : ""
          }`}
        >
          {renderCanvasPane(
            "Original Artwork (Preserved Before)",
            "bg-slate-600 text-white",
            origUrl,
            true,
          )}
          {renderCanvasPane(
            "Revised Artwork (After)",
            "bg-emerald-600 text-white",
            revUrl,
            false,
          )}
        </div>
      ) : (
        renderCanvasPane(
          showAfterInToggle
            ? "Revised Artwork (After)"
            : "Original Artwork (Before)",
          showAfterInToggle
            ? "bg-emerald-600 text-white"
            : "bg-slate-600 text-white",
          showAfterInToggle ? revUrl : origUrl,
          true,
        )
      )}
    </div>
  );
}
