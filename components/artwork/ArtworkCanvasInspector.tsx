/* eslint-disable @next/next/no-img-element */
"use client";

import {
  useCallback,
  useEffect,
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
  AnalyzedPageMetadata,
  ArtworkCategory,
  DetectedArtworkElement,
  StoredRenderedPage,
} from "@/lib/artwork-intelligence-types";
import {
  getDetectionOverlayColor,
  OVERLAY_COLOR_CLASSES,
} from "@/lib/artwork-overlay-styles";
import { useBlobUrl } from "@/lib/use-blob-url";

export interface LocateTargetRequest {
  elementId: string;
  nonce: number;
}

interface ArtworkCanvasInspectorProps {
  pages: AnalyzedPageMetadata[];
  renderedPages: StoredRenderedPage[];
  elements: DetectedArtworkElement[];
  currentPageNumber: number;
  selectedElementId: string | null;
  hiddenCategories: Set<ArtworkCategory>;
  locateRequest: LocateTargetRequest | null;
  onPageChange: (pageNum: number) => void;
  onSelectElement: (element: DetectedArtworkElement | null) => void;
  isFullScreen?: boolean;
  onToggleFullScreen?: () => void;
}

const MIN_ZOOM = 0.15;
const MAX_ZOOM = 4.0;

export function ArtworkCanvasInspector({
  pages,
  renderedPages,
  elements,
  currentPageNumber,
  selectedElementId,
  hiddenCategories,
  locateRequest,
  onPageChange,
  onSelectElement,
  isFullScreen = false,
  onToggleFullScreen,
}: ArtworkCanvasInspectorProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 800, height: 580 });

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 24, y: 24 });
  const [showOverlays, setShowOverlays] = useState(true);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    origPanX: 0,
    origPanY: 0,
    moved: false,
  });

  const activeRenderedPage =
    renderedPages.find((p) => p.pageNumber === currentPageNumber) ??
    renderedPages[0] ??
    null;
  const pageImageUrl = useBlobUrl(activeRenderedPage?.blob);

  const imgW = activeRenderedPage?.widthPx ?? 1200;
  const imgH = activeRenderedPage?.heightPx ?? 900;

  // Track viewport size on resize so Fit-to-Screen and Locate remain accurate
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fitToScreen = useCallback(
    (targetImgW = imgW, targetImgH = imgH) => {
      const el = viewportRef.current;
      const vw = el ? el.clientWidth : viewportSize.width;
      const vh = el ? el.clientHeight : viewportSize.height;
      const pad = 40;
      const availW = Math.max(120, vw - pad);
      const availH = Math.max(120, vh - pad);
      const nextZoom = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, Math.min(availW / targetImgW, availH / targetImgH)),
      );
      const nextX = Math.round((vw - targetImgW * nextZoom) / 2);
      const nextY = Math.round((vh - targetImgH * nextZoom) / 2);
      setZoom(nextZoom);
      setPan({ x: nextX, y: nextY });
    },
    [imgH, imgW, viewportSize.height, viewportSize.width],
  );

  // Auto-fit when switching pages or first loading an image
  const lastFittedPageKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeRenderedPage) return;
    const key = `${activeRenderedPage.id}`;
    if (lastFittedPageKeyRef.current !== key) {
      lastFittedPageKeyRef.current = key;
      const frame = requestAnimationFrame(() => {
        fitToScreen(activeRenderedPage.widthPx, activeRenderedPage.heightPx);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [activeRenderedPage, fitToScreen]);

  // Center & zoom onto requested detection when "Locate on Artwork" is clicked
  useEffect(() => {
    if (!locateRequest) return;
    const target = elements.find((el) => el.id === locateRequest.elementId);
    if (!target || !target.bounding_box) return;

    const frame = requestAnimationFrame(() => {
      const el = viewportRef.current;
      const vw = el ? el.clientWidth : viewportSize.width;
      const vh = el ? el.clientHeight : viewportSize.height;
      const bbox = target.bounding_box!;

      const boxPxW = Math.max(24, bbox.width * imgW);
      const boxPxH = Math.max(24, bbox.height * imgH);
      const desiredZoom = Math.min(
        2.5,
        Math.max(
          0.6,
          Math.min((vw * 0.45) / boxPxW, (vh * 0.45) / boxPxH),
        ),
      );

      const centerPxX = (bbox.x + bbox.width / 2) * imgW;
      const centerPxY = (bbox.y + bbox.height / 2) * imgH;

      setZoom(desiredZoom);
      setPan({
        x: Math.round(vw / 2 - centerPxX * desiredZoom),
        y: Math.round(vh / 2 - centerPxY * desiredZoom),
      });
    });

    return () => cancelAnimationFrame(frame);
  }, [
    locateRequest,
    elements,
    imgH,
    imgW,
    viewportSize.height,
    viewportSize.width,
  ]);

  const handleZoomStep = (factor: number) => {
    const el = viewportRef.current;
    const vw = el ? el.clientWidth : viewportSize.width;
    const vh = el ? el.clientHeight : viewportSize.height;
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
    const ratio = nextZoom / zoom;
    const cx = vw / 2;
    const cy = vh / 2;
    setZoom(nextZoom);
    setPan((prev) => ({
      x: cx - (cx - prev.x) * ratio,
      y: cy - (cy - prev.y) * ratio,
    }));
  };

  const handleResetZoom = () => {
    const el = viewportRef.current;
    const vw = el ? el.clientWidth : viewportSize.width;
    const vh = el ? el.clientHeight : viewportSize.height;
    setZoom(1);
    setPan({
      x: Math.round((vw - imgW) / 2),
      y: Math.round((vh - imgH) / 2),
    });
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    handleZoomStep(factor);
  };

  const handleMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
      moved: false,
    };
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      dragStateRef.current.moved = true;
    }
    setPan({
      x: dragStateRef.current.origPanX + dx,
      y: dragStateRef.current.origPanY + dy,
    });
  };

  const handleMouseUp = () => {
    dragStateRef.current.active = false;
  };

  const pageElements = elements.filter(
    (el) =>
      el.page_number === currentPageNumber &&
      el.bounding_box !== null &&
      !hiddenCategories.has(el.category),
  );

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs ${
        isFullScreen ? "h-full min-h-0" : "h-[680px]"
      }`}
    >
      {/* Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-2.5">
        {/* Page Navigation */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={currentPageNumber <= 1}
            onClick={() => onPageChange(currentPageNumber - 1)}
            aria-label="Previous page"
            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronLeftIcon className="h-3.5 w-3.5" />
          </button>
          <span className="px-1.5 font-mono text-xs font-medium text-slate-700">
            Page {currentPageNumber} / {Math.max(1, pages.length)}
          </span>
          <button
            type="button"
            disabled={currentPageNumber >= pages.length}
            onClick={() => onPageChange(currentPageNumber + 1)}
            aria-label="Next page"
            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronRightIcon className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Zoom & Fit Controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleZoomStep(0.85)}
            aria-label="Zoom out"
            title="Zoom out"
            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <ZoomOutIcon className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-12 text-center font-mono text-xs font-medium text-slate-700">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => handleZoomStep(1.18)}
            aria-label="Zoom in"
            title="Zoom in"
            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <ZoomInIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fitToScreen()}
            title="Fit artwork to screen"
            className="ml-1 inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Maximize2Icon className="h-3 w-3" />
            Fit
          </button>
          <button
            type="button"
            onClick={handleResetZoom}
            title="Reset zoom to 100%"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcwIcon className="h-3 w-3" />
            100%
          </button>
        </div>

        {/* Overlay & Full-Screen Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowOverlays((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
              showOverlays
                ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {showOverlays ? (
              <>
                <EyeIcon className="h-3.5 w-3.5" />
                Overlays On
              </>
            ) : (
              <>
                <EyeOffIcon className="h-3.5 w-3.5" />
                Original Only
              </>
            )}
          </button>

          {onToggleFullScreen && (
            <button
              type="button"
              onClick={onToggleFullScreen}
              title={
                isFullScreen
                  ? "Exit Full Screen (Esc)"
                  : "Expand Artwork Viewer to Full Screen"
              }
              aria-label={isFullScreen ? "Exit Full Screen" : "Full Screen"}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                isFullScreen
                  ? "border-slate-900 bg-slate-900 text-white hover:bg-slate-800"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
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

      {/* Viewport */}
      <div
        ref={viewportRef}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onClick={() => {
          if (!dragStateRef.current.moved) {
            onSelectElement(null);
          }
        }}
        className="relative flex-1 cursor-grab overflow-hidden bg-slate-100 active:cursor-grabbing select-none"
        style={{
          backgroundImage:
            "radial-gradient(#cbd5e1 1px, transparent 1px)",
          backgroundSize: "16px 16px",
        }}
      >
        {pageImageUrl ? (
          <div
            style={{
              width: `${imgW}px`,
              height: `${imgH}px`,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "0 0",
            }}
            className="relative rounded-sm bg-white shadow-lg ring-1 ring-slate-300"
          >
            <img
              src={pageImageUrl}
              alt={`Packaging artwork page ${currentPageNumber}`}
              draggable={false}
              className="block h-full w-full select-none"
            />

            {/* Transparent Bounding-Box Overlays */}
            {showOverlays && (
              <div className="pointer-events-none absolute inset-0">
                {pageElements.map((el) => {
                  const bbox = el.bounding_box!;
                  const isSelected = el.id === selectedElementId;
                  const isHovered = el.id === hoveredId;
                  const colorKey = getDetectionOverlayColor(el);
                  const style = OVERLAY_COLOR_CLASSES[colorKey];

                  return (
                    <button
                      key={el.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectElement(el);
                      }}
                      onMouseEnter={() => setHoveredId(el.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      aria-label={`${el.element_name} (${el.category})`}
                      style={{
                        left: `${bbox.x * 100}%`,
                        top: `${bbox.y * 100}%`,
                        width: `${bbox.width * 100}%`,
                        height: `${bbox.height * 100}%`,
                      }}
                      className={`pointer-events-auto absolute border-2 transition-colors ${style.border} ${
                        isSelected ? style.selectedFill : style.fill
                      } ${isSelected ? "z-20" : isHovered ? "z-10" : "z-0"}`}
                    >
                      {(isSelected || isHovered) && (
                        <span
                          className={`absolute -top-6 left-0 z-30 flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold shadow-sm ${style.pill}`}
                        >
                          <span>{el.element_name}</span>
                          <span className="opacity-85">
                            {Math.round(el.confidence * 100)}%
                          </span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-500">
            Loading rendered artwork page...
          </div>
        )}
      </div>

      {/* Bottom Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Verified / Anchored
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-blue-500" />
            Text / OCR
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-purple-500" />
            Logos &amp; Panels
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            Needs Review
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-600" />
            Conflict / Incorrect
          </span>
        </div>
        <span className="text-[10px] text-slate-400">
          Drag to pan • Ctrl/Cmd + Scroll to zoom
        </span>
      </div>
    </div>
  );
}
