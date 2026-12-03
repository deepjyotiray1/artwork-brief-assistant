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
  ZoomInIcon,
  ZoomOutIcon,
} from "@/components/icons";
import type { StoredEditedRenderedPage } from "@/lib/artwork-editing-types";
import type {
  NormalizedBoundingBox,
  StoredRenderedPage,
} from "@/lib/artwork-intelligence-types";
import { useBlobUrl } from "@/lib/use-blob-url";
import type {
  QaFinding,
  StoredQaHeatmapPage,
  VisualDiffRegion,
} from "@/lib/verification-types";

interface VisualDiffComparisonViewerProps {
  originalPages: StoredRenderedPage[];
  revisedPages: StoredEditedRenderedPage[];
  heatmapPages: StoredQaHeatmapPage[];
  visualDiffRegions: VisualDiffRegion[];
  findings: QaFinding[];
  selectedBox: NormalizedBoundingBox | null;
  selectedPageNumber?: number | null;
  onSelectRegion: (region: VisualDiffRegion) => void;
}

type DiffViewMode = "side_by_side" | "diff_heatmap" | "flip_toggle";

export function VisualDiffComparisonViewer({
  originalPages,
  revisedPages,
  heatmapPages,
  visualDiffRegions,
  findings,
  selectedBox,
  selectedPageNumber,
  onSelectRegion,
}: VisualDiffComparisonViewerProps) {
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(0.55);
  const [pan, setPan] = useState({ x: 16, y: 16 });
  const [viewMode, setViewMode] = useState<DiffViewMode>("side_by_side");
  const [showHeatmapOverlay, setShowHeatmapOverlay] = useState(true);
  const [showDiffBoxes, setShowDiffBoxes] = useState(true);
  const [showAfterFlip, setShowAfterFlip] = useState(true);

  const dragRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const maxPages = Math.max(1, revisedPages.length, originalPages.length);
  const activePage = Math.min(selectedPageNumber ?? pageNumber, maxPages);

  const origPage =
    originalPages.find((p) => p.pageNumber === activePage) ?? originalPages[0];
  const revPage =
    revisedPages.find((p) => p.pageNumber === activePage) ?? revisedPages[0];
  const heatPage =
    heatmapPages.find((p) => p.pageNumber === activePage) ?? heatmapPages[0];

  const origUrl = useBlobUrl(origPage?.blob);
  const revUrl = useBlobUrl(revPage?.blob);
  const heatUrl = useBlobUrl(heatPage?.blob);

  const imgW = revPage?.widthPx ?? origPage?.widthPx ?? 1000;
  const imgH = revPage?.heightPx ?? origPage?.heightPx ?? 1200;

  const pageDiffs = visualDiffRegions.filter(
    (d) =>
      d.pageNumber === activePage &&
      (d.kind === "expected_changed" || d.pixelDiffRatio >= 0.03),
  );
  const pageFindings = findings.filter(
    (f) => (f.pageNumber ?? 1) === activePage && f.boundingBox,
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

  const renderPane = (
    label: string,
    badgeCls: string,
    imgSrc: string | null,
    withHeatmap: boolean,
  ) => (
    <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-700 bg-slate-800 px-3 py-2 text-xs">
        <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${badgeCls}`}>
          {label}
        </span>
        <span className="font-mono text-[10px] text-slate-300">
          Page {activePage} of {maxPages}
        </span>
      </div>

      <div
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDrag}
        onMouseLeave={stopDrag}
        className="relative h-[480px] cursor-grab overflow-hidden bg-slate-950 select-none active:cursor-grabbing"
      >
        {imgSrc ? (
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
              src={imgSrc}
              alt={label}
              draggable={false}
              className="h-full w-full bg-white object-contain"
            />
            {withHeatmap && showHeatmapOverlay && heatUrl && (
              <img
                src={heatUrl}
                alt="Pixel difference heatmap overlay"
                draggable={false}
                className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-90"
              />
            )}
            {showDiffBoxes &&
              pageDiffs.map((reg) => (
                <button
                  key={reg.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectRegion(reg);
                  }}
                  title={reg.label}
                  style={{
                    left: `${reg.boundingBox.x * 100}%`,
                    top: `${reg.boundingBox.y * 100}%`,
                    width: `${reg.boundingBox.width * 100}%`,
                    height: `${reg.boundingBox.height * 100}%`,
                  }}
                  className={`absolute border transition ${
                    reg.kind === "unintended_change"
                      ? "border-rose-500 bg-rose-500/20"
                      : "border-emerald-500 bg-emerald-400/10"
                  }`}
                />
              ))}
            {showDiffBoxes &&
              pageFindings.map((f) => {
                if (!f.boundingBox) return null;
                return (
                  <div
                    key={f.findingId}
                    style={{
                      left: `${f.boundingBox.x * 100}%`,
                      top: `${f.boundingBox.y * 100}%`,
                      width: `${f.boundingBox.width * 100}%`,
                      height: `${f.boundingBox.height * 100}%`,
                    }}
                    className={`pointer-events-none absolute border-2 ${
                      f.severity === "Critical" || f.severity === "High"
                        ? "border-rose-600 bg-rose-500/15"
                        : "border-amber-500 bg-amber-400/15"
                    }`}
                  >
                    <span className="absolute -top-5 left-0 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[9px] font-bold whitespace-nowrap text-white">
                      {f.findingId}
                    </span>
                  </div>
                );
              })}
            {selectedBox && (
              <div
                style={{
                  left: `${selectedBox.x * 100}%`,
                  top: `${selectedBox.y * 100}%`,
                  width: `${selectedBox.width * 100}%`,
                  height: `${selectedBox.height * 100}%`,
                }}
                className="pointer-events-none absolute z-30 border-2 border-blue-600 ring-2 ring-blue-500/70"
              />
            )}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-400">
            Rendering comparison page...
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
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
            onClick={() => setViewMode("diff_heatmap")}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
              viewMode === "diff_heatmap"
                ? "bg-rose-600 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            Pixel Diff Heatmap
          </button>
          <button
            type="button"
            onClick={() => setViewMode("flip_toggle")}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
              viewMode === "flip_toggle"
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            Flip Before/After
          </button>

          {viewMode === "flip_toggle" && (
            <button
              type="button"
              onClick={() => setShowAfterFlip((v) => !v)}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800"
            >
              {showAfterFlip ? "Viewing Revised (Click to Flip)" : "Viewing Original (Click to Flip)"}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {maxPages > 1 && (
            <div className="mr-1 flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-xs">
              <button
                type="button"
                disabled={activePage <= 1}
                onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                className="rounded p-0.5 hover:bg-white disabled:opacity-40"
              >
                <ChevronLeftIcon className="h-3.5 w-3.5" />
              </button>
              <span className="px-1 font-mono text-[11px] font-semibold">
                P{activePage}/{maxPages}
              </span>
              <button
                type="button"
                disabled={activePage >= maxPages}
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
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700"
          >
            <ZoomOutIcon className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[42px] text-center font-mono text-[11px] font-semibold text-slate-700">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.min(3.5, Number((z + 0.15).toFixed(2))))
            }
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700"
          >
            <ZoomInIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(0.55);
              setPan({ x: 16, y: 16 });
            }}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700"
          >
            <Maximize2Icon className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={() => setShowHeatmapOverlay((v) => !v)}
            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium ${
              showHeatmapOverlay
                ? "border-rose-200 bg-rose-50 text-rose-700"
                : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            Heatmap
          </button>
          <button
            type="button"
            onClick={() => setShowDiffBoxes((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700"
          >
            {showDiffBoxes ? (
              <EyeIcon className="h-3.5 w-3.5 text-blue-600" />
            ) : (
              <EyeOffIcon className="h-3.5 w-3.5 text-slate-400" />
            )}
            Regions
          </button>
        </div>
      </div>

      {viewMode === "side_by_side" ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {renderPane(
            "Original Artwork (Immutable Reference)",
            "bg-slate-600 text-white",
            origUrl,
            false,
          )}
          {renderPane(
            "Revised Artwork + Diff Heatmap",
            "bg-emerald-600 text-white",
            revUrl,
            true,
          )}
        </div>
      ) : viewMode === "diff_heatmap" ? (
        renderPane(
          "Revised Artwork with Pixel Diff Heatmap",
          "bg-rose-600 text-white",
          revUrl,
          true,
        )
      ) : (
        renderPane(
          showAfterFlip ? "Revised Artwork (After)" : "Original Artwork (Before)",
          showAfterFlip ? "bg-emerald-600 text-white" : "bg-slate-600 text-white",
          showAfterFlip ? revUrl : origUrl,
          false,
        )
      )}
    </div>
  );
}
