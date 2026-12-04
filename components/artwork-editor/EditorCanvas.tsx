"use client";

import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type WheelEvent,
} from "react";
import type { EditorTool } from "@/components/artwork-editor/EditorToolbar";
import type {
  EditableArtworkElement,
  EditableArtworkPage,
  EditableImageElement,
  EditableTextElement,
  VectorShapeKind,
} from "@/lib/editable-artwork-types";
import { wrapTextIntoLines } from "@/lib/editable-artwork/design-preservation";

type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

interface EditorCanvasProps {
  page: EditableArtworkPage;
  activeTool: EditorTool;
  shapeKind: VectorShapeKind;
  selectedElementIds: string[];
  zoom: number;
  pan: { x: number; y: number };
  showGrid: boolean;
  snapToGrid: boolean;
  gridSizePt: number;
  assetUrlMap: Map<string, string>;
  onZoomChange: (nextZoom: number) => void;
  onPanChange: (nextPan: { x: number; y: number }) => void;
  onViewportMeasure?: (size: { width: number; height: number }) => void;
  onSelectElements: (ids: string[]) => void;
  onMovePreview?: (dxPt: number, dyPt: number) => void;
  onCommitMove: (elementIds: string[], dxPt: number, dyPt: number) => void;
  onCommitResize: (
    elementId: string,
    nextBox: { x: number; y: number; width: number; height: number },
  ) => void;
  onCommitInlineText: (elementId: string, nextContent: string) => void;
  onPlaceTextAt: (xPt: number, yPt: number) => void;
  onPlaceShapeAt: (xPt: number, yPt: number, kind: VectorShapeKind) => void;
  onContextAction: (
    action:
      | "duplicate"
      | "copy"
      | "paste"
      | "bring_forward"
      | "send_backward"
      | "lock_toggle"
      | "hide"
      | "delete",
    targetId: string | null,
  ) => void;
}

export function EditorCanvas({
  page,
  activeTool,
  shapeKind,
  selectedElementIds,
  zoom,
  pan,
  showGrid,
  snapToGrid,
  gridSizePt,
  assetUrlMap,
  onZoomChange,
  onPanChange,
  onViewportMeasure,
  onSelectElements,
  onCommitMove,
  onCommitResize,
  onCommitInlineText,
  onPlaceTextAt,
  onPlaceShapeAt,
  onContextAction,
}: EditorCanvasProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [dragDelta, setDragDelta] = useState<{ dx: number; dy: number } | null>(
    null,
  );
  const [resizeDraft, setResizeDraft] = useState<{
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [snapGuideX, setSnapGuideX] = useState<number | null>(null);
  const [snapGuideY, setSnapGuideY] = useState<number | null>(null);

  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inlineTextValue, setInlineTextValue] = useState("");
  const [isSpacePressed, setIsSpacePressed] = useState(false);

  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    targetId: string | null;
  } | null>(null);

  const interactionRef = useRef<
    | { kind: "none" }
    | {
        kind: "pan";
        startX: number;
        startY: number;
        origPanX: number;
        origPanY: number;
      }
    | {
        kind: "move";
        startX: number;
        startY: number;
        ids: string[];
        anchorEl: EditableArtworkElement | null;
        latestDx: number;
        latestDy: number;
      }
    | {
        kind: "resize";
        handle: ResizeHandle;
        startX: number;
        startY: number;
        origBox: { x: number; y: number; width: number; height: number };
        lockAspectRatio: boolean;
        elementId: string;
        latestBox: { x: number; y: number; width: number; height: number };
      }
  >({ kind: "none" });

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener("click", closeMenu);
    return () => window.removeEventListener("click", closeMenu);
  }, []);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !onViewportMeasure) return;
    const notify = () => {
      onViewportMeasure({
        width: el.clientWidth,
        height: el.clientHeight,
      });
    };
    notify();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(notify);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onViewportMeasure]);

  useEffect(() => {
    const down = (e: globalThis.KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.code === "Space") setIsSpacePressed(true);
    };
    const up = (e: globalThis.KeyboardEvent) => {
      if (e.code === "Space") setIsSpacePressed(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const selectedSet = new Set(selectedElementIds);
  const hiddenLayers = new Set(
    page.layers.filter((l) => !l.visible).map((l) => l.id),
  );
  const lockedLayers = new Set(
    page.layers.filter((l) => l.locked).map((l) => l.id),
  );

  const clientPointToPagePt = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.round(((clientX - rect.left) / zoom) * 100) / 100,
      y: Math.round(((clientY - rect.top) / zoom) * 100) / 100,
    };
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey || activeTool !== "hand") {
        const factor = e.deltaY < 0 ? 1.1 : 0.91;
        const next = Math.min(4, Math.max(0.2, Number((zoom * factor).toFixed(2))));
        onZoomChange(next);
      } else {
        onPanChange({ x: pan.x - e.deltaX, y: pan.y - e.deltaY });
      }
    }
  };

  const handleCanvasMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (contextMenu) setContextMenu(null);
    if (e.button === 1 || activeTool === "hand" || isSpacePressed) {
      e.preventDefault();
      interactionRef.current = {
        kind: "pan",
        startX: e.clientX,
        startY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      };
      return;
    }

    if (e.button !== 0) return;

    if (activeTool === "text") {
      const pt = clientPointToPagePt(e.clientX, e.clientY);
      onPlaceTextAt(pt.x, pt.y);
      return;
    }

    if (activeTool === "shape") {
      const pt = clientPointToPagePt(e.clientX, e.clientY);
      onPlaceShapeAt(pt.x, pt.y, shapeKind);
      return;
    }

    // Clicking empty artboard clears selection
    if (
      e.target === viewportRef.current ||
      e.target === svgRef.current ||
      (e.target as HTMLElement)?.dataset?.bgBackdrop === "true"
    ) {
      onSelectElements([]);
    }
  };

  const startElementMove = (
    e: MouseEvent,
    el: EditableArtworkElement,
  ) => {
    if (activeTool !== "select" || e.button !== 0) return;
    e.stopPropagation();

    const isLayerLocked = lockedLayers.has(el.layerId);
    const nextIds = e.shiftKey
      ? selectedSet.has(el.id)
        ? selectedElementIds.filter((id) => id !== el.id)
        : [...selectedElementIds, el.id]
      : selectedSet.has(el.id)
        ? selectedElementIds
        : [el.id];

    onSelectElements(nextIds);

    if (el.locked || isLayerLocked || el.type === "background") return;

    interactionRef.current = {
      kind: "move",
      startX: e.clientX,
      startY: e.clientY,
      ids: nextIds,
      anchorEl: el,
      latestDx: 0,
      latestDy: 0,
    };
  };

  const startResize = (
    e: MouseEvent,
    el: EditableArtworkElement,
    handle: ResizeHandle,
  ) => {
    e.stopPropagation();
    if (el.locked || lockedLayers.has(el.layerId) || el.type === "background") {
      return;
    }
    const origBox = { x: el.x, y: el.y, width: el.width, height: el.height };
    interactionRef.current = {
      kind: "resize",
      handle,
      startX: e.clientX,
      startY: e.clientY,
      origBox,
      lockAspectRatio:
        el.type === "image" &&
        el.preserveAspectRatio &&
        handle.length === 2,
      elementId: el.id,
      latestBox: origBox,
    };
  };

  const handleSvgMouseDown = (e: MouseEvent<SVGRectElement>) => {
    const handle = e.currentTarget.dataset.resizeHandle as
      | ResizeHandle
      | undefined;
    const elId = e.currentTarget.dataset.elementId;
    if (!handle || !elId) return;
    const target = page.elements.find((item) => item.id === elId);
    if (target) {
      startResize(e, target, handle);
    }
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const state = interactionRef.current;
    if (state.kind === "none") return;

    if (state.kind === "pan") {
      onPanChange({
        x: state.origPanX + (e.clientX - state.startX),
        y: state.origPanY + (e.clientY - state.startY),
      });
      return;
    }

    if (state.kind === "move") {
      let dx = (e.clientX - state.startX) / zoom;
      let dy = (e.clientY - state.startY) / zoom;
      let gx: number | null = null;
      let gy: number | null = null;

      if (snapToGrid && state.anchorEl) {
        const rawX = state.anchorEl.x + dx;
        const rawY = state.anchorEl.y + dy;
        const w = state.anchorEl.width;
        const h = state.anchorEl.height;
        const pageCenterX = page.widthPt / 2;
        const pageCenterY = page.heightPt / 2;

        // Collect candidate X/Y snap anchors from page center & sibling elements
        const xTargets: number[] = [pageCenterX];
        const yTargets: number[] = [pageCenterY];
        for (const other of page.elements) {
          if (
            other.id === state.anchorEl.id ||
            other.type === "background" ||
            !other.visible
          ) {
            continue;
          }
          xTargets.push(other.x, other.x + other.width / 2, other.x + other.width);
          yTargets.push(other.y, other.y + other.height / 2, other.y + other.height);
        }

        let snappedXFound = false;
        const elXEdges = [
          { offset: 0, val: rawX },
          { offset: w / 2, val: rawX + w / 2 },
          { offset: w, val: rawX + w },
        ];
        for (const tX of xTargets) {
          for (const edge of elXEdges) {
            if (Math.abs(edge.val - tX) < 4) {
              dx = tX - edge.offset - state.anchorEl.x;
              gx = tX;
              snappedXFound = true;
              break;
            }
          }
          if (snappedXFound) break;
        }
        if (!snappedXFound && gridSizePt >= 4) {
          const snappedX = Math.round(rawX / gridSizePt) * gridSizePt;
          if (Math.abs(snappedX - rawX) < 3) {
            dx = snappedX - state.anchorEl.x;
          }
        }

        let snappedYFound = false;
        const elYEdges = [
          { offset: 0, val: rawY },
          { offset: h / 2, val: rawY + h / 2 },
          { offset: h, val: rawY + h },
        ];
        for (const tY of yTargets) {
          for (const edge of elYEdges) {
            if (Math.abs(edge.val - tY) < 4) {
              dy = tY - edge.offset - state.anchorEl.y;
              gy = tY;
              snappedYFound = true;
              break;
            }
          }
          if (snappedYFound) break;
        }
        if (!snappedYFound && gridSizePt >= 4) {
          const snappedY = Math.round(rawY / gridSizePt) * gridSizePt;
          if (Math.abs(snappedY - rawY) < 3) {
            dy = snappedY - state.anchorEl.y;
          }
        }
      }

      state.latestDx = Math.round(dx * 100) / 100;
      state.latestDy = Math.round(dy * 100) / 100;
      setSnapGuideX(gx);
      setSnapGuideY(gy);
      setDragDelta({ dx: state.latestDx, dy: state.latestDy });
      return;
    }

    if (state.kind === "resize") {
      const dx = (e.clientX - state.startX) / zoom;
      const dy = (e.clientY - state.startY) / zoom;
      const { x, y, width, height } = state.origBox;
      let nx = x;
      let ny = y;
      let nw = width;
      let nh = height;

      if (state.handle.includes("e")) nw = Math.max(10, width + dx);
      if (state.handle.includes("s")) nh = Math.max(10, height + dy);
      if (state.handle.includes("w")) {
        const maxShift = width - 10;
        const shift = Math.min(maxShift, dx);
        nx = x + shift;
        nw = width - shift;
      }
      if (state.handle.includes("n")) {
        const maxShift = height - 10;
        const shift = Math.min(maxShift, dy);
        ny = y + shift;
        nh = height - shift;
      }

      if (state.lockAspectRatio && !e.shiftKey && width > 0 && height > 0) {
        const aspect = width / height;
        nh = Math.max(10, nw / aspect);
        if (state.handle.includes("n")) {
          ny = y + (height - nh);
        }
      }

      const nextBox = {
        x: Math.round(nx * 100) / 100,
        y: Math.round(ny * 100) / 100,
        width: Math.round(nw * 100) / 100,
        height: Math.round(nh * 100) / 100,
      };
      state.latestBox = nextBox;
      setResizeDraft({ id: state.elementId, ...nextBox });
    }
  };

  const finishInteraction = () => {
    const state = interactionRef.current;
    interactionRef.current = { kind: "none" };
    setDragDelta(null);
    setResizeDraft(null);
    setSnapGuideX(null);
    setSnapGuideY(null);

    if (state.kind === "move") {
      if (Math.abs(state.latestDx) > 0.2 || Math.abs(state.latestDy) > 0.2) {
        onCommitMove(state.ids, state.latestDx, state.latestDy);
      }
    } else if (state.kind === "resize") {
      onCommitResize(state.elementId, state.latestBox);
    }
  };

  const orderedElements = [...page.elements]
    .filter((el) => el.visible && !hiddenLayers.has(el.layerId))
    .sort((a, b) => a.zIndex - b.zIndex);

  const selectedList = orderedElements.filter((el) => selectedSet.has(el.id));
  const inlineEditTarget = inlineEditId
    ? (orderedElements.find(
        (e) => e.id === inlineEditId && e.type === "text",
      ) as EditableTextElement | undefined)
    : undefined;

  const computeEffectiveBox = (el: EditableArtworkElement) => {
    if (resizeDraft && resizeDraft.id === el.id) {
      return {
        x: resizeDraft.x,
        y: resizeDraft.y,
        width: resizeDraft.width,
        height: resizeDraft.height,
      };
    }
    if (
      dragDelta &&
      selectedSet.has(el.id) &&
      !el.locked &&
      el.type !== "background"
    ) {
      return {
        x: el.x + dragDelta.dx,
        y: el.y + dragDelta.dy,
        width: el.width,
        height: el.height,
      };
    }
    return { x: el.x, y: el.y, width: el.width, height: el.height };
  };

  return (
    <div
      ref={viewportRef}
      onWheel={handleWheel}
      onMouseDown={handleCanvasMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={finishInteraction}
      onMouseLeave={finishInteraction}
      onContextMenu={(e) => {
        e.preventDefault();
        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          targetId: selectedElementIds[0] ?? null,
        });
      }}
      className={`relative flex-1 overflow-hidden bg-slate-200/80 select-none ${
        activeTool === "hand" || isSpacePressed
          ? "cursor-grab active:cursor-grabbing"
          : activeTool === "text" || activeTool === "shape"
            ? "cursor-crosshair"
            : "cursor-default"
      }`}
    >
      {/* Transformed Artboard Container */}
      <div
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px)`,
          transformOrigin: "top left",
          width: page.widthPt * zoom,
          height: page.heightPt * zoom,
        }}
        className="relative shadow-2xl ring-1 ring-slate-300"
      >
        <svg
          ref={svgRef}
          width={page.widthPt * zoom}
          height={page.heightPt * zoom}
          viewBox={`0 0 ${page.widthPt} ${page.heightPt}`}
          className="block bg-white"
        >
          <defs>
            {showGrid && (
              <pattern
                id={`editor-grid-${page.pageNumber}`}
                width={gridSizePt}
                height={gridSizePt}
                patternUnits="userSpaceOnUse"
              >
                <path
                  d={`M ${gridSizePt} 0 L 0 0 0 ${gridSizePt}`}
                  fill="none"
                  stroke="#CBD5E1"
                  strokeWidth={0.4}
                />
              </pattern>
            )}
          </defs>

          {orderedElements.map((el) => {
            const box = computeEffectiveBox(el);
            const rot =
              el.rotation !== 0
                ? `rotate(${el.rotation} ${box.x + box.width / 2} ${box.y + box.height / 2})`
                : undefined;

            if (el.type === "background") {
              const bgUrl = el.assetId ? assetUrlMap.get(el.assetId) : undefined;
              return (
                <g key={el.id} data-bg-backdrop="true">
                  <rect
                    data-bg-backdrop="true"
                    x={0}
                    y={0}
                    width={page.widthPt}
                    height={page.heightPt}
                    fill={el.fillColor}
                  />
                  {el.isPreservedOriginalRaster && bgUrl && (
                    <image
                      data-bg-backdrop="true"
                      href={bgUrl}
                      x={el.x}
                      y={el.y}
                      width={el.width}
                      height={el.height}
                      preserveAspectRatio="none"
                      opacity={el.opacity}
                    />
                  )}
                </g>
              );
            }

            if (el.type === "imported_pdf") {
              return (
                <g
                  key={el.id}
                  onMouseDown={(e) => startElementMove(e, el)}
                  className="cursor-pointer"
                >
                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.width}
                    height={box.height}
                    fill="rgba(241,245,249,0.35)"
                    stroke="#64748B"
                    strokeDasharray="3 2"
                    strokeWidth={0.75}
                  />
                </g>
              );
            }

            if (el.type === "shape") {
              return (
                <g
                  key={el.id}
                  transform={rot}
                  onMouseDown={(e) => startElementMove(e, el)}
                  className="cursor-move"
                >
                  {el.shapeKind === "ellipse" ? (
                    <ellipse
                      cx={box.x + box.width / 2}
                      cy={box.y + box.height / 2}
                      rx={box.width / 2}
                      ry={box.height / 2}
                      fill={el.fillColor}
                      fillOpacity={el.fillOpacity}
                      stroke={el.strokeColor}
                      strokeWidth={el.strokeWidth}
                      opacity={el.opacity}
                    />
                  ) : el.shapeKind === "line" ? (
                    <line
                      x1={box.x}
                      y1={box.y + box.height / 2}
                      x2={box.x + box.width}
                      y2={box.y + box.height / 2}
                      stroke={el.strokeColor}
                      strokeWidth={el.strokeWidth}
                      opacity={el.opacity}
                    />
                  ) : (
                    <rect
                      x={box.x}
                      y={box.y}
                      width={box.width}
                      height={box.height}
                      rx={el.cornerRadius}
                      fill={el.fillColor}
                      fillOpacity={el.fillOpacity}
                      stroke={el.strokeColor}
                      strokeWidth={el.strokeWidth}
                      opacity={el.opacity}
                    />
                  )}
                </g>
              );
            }

            if (el.type === "path") {
              const sx = el.width > 0 ? box.width / el.width : 1;
              const sy = el.height > 0 ? box.height / el.height : 1;
              const isTransformed =
                Math.abs(box.x - el.x) > 0.01 ||
                Math.abs(box.y - el.y) > 0.01 ||
                Math.abs(sx - 1) > 0.01 ||
                Math.abs(sy - 1) > 0.01;
              const geomTx = isTransformed
                ? `translate(${box.x} ${box.y}) scale(${sx} ${sy}) translate(${-el.x} ${-el.y})`
                : "";
              return (
                <path
                  key={el.id}
                  d={el.d}
                  transform={`${geomTx} ${rot ?? ""}`.trim() || undefined}
                  fill={el.fillColor}
                  fillOpacity={el.fillOpacity}
                  stroke={el.strokeColor}
                  strokeWidth={el.strokeWidth}
                  strokeDasharray={el.isDieline ? "4 2" : undefined}
                  opacity={el.opacity}
                  onMouseDown={(e) => startElementMove(e, el)}
                  className={el.locked ? "cursor-default" : "cursor-move"}
                />
              );
            }

            if (el.type === "image") {
              return (
                <SvgImageNode
                  key={el.id}
                  el={el}
                  box={box}
                  rot={rot}
                  assetUrl={assetUrlMap.get(el.assetId)}
                  onMouseDown={(e) => startElementMove(e, el)}
                />
              );
            }

            if (el.type === "text") {
              if (inlineEditId === el.id) return null;
              const wrapped = wrapTextIntoLines({
                text: el.content,
                maxWidthPt: box.width,
                fontFamily: el.fontFamily,
                fontSizePt: el.fontSizePt,
                fontWeight: el.fontWeight,
                fontStyle: el.fontStyle,
                letterSpacing: el.letterSpacing,
              });
              const anchor =
                el.alignment === "center"
                  ? "middle"
                  : el.alignment === "right"
                    ? "end"
                    : "start";
              const anchorX =
                el.alignment === "center"
                  ? box.x + box.width / 2
                  : el.alignment === "right"
                    ? box.x + box.width
                    : box.x;
              const lineStep = el.fontSizePt * el.lineHeight;
              const baselineY = box.y + el.fontSizePt * 0.88;

              const origSnap = el.originalStyleSnapshot;
              const wasMovedOrEdited =
                el.isOverlayOnScanned ||
                el.editMetadata?.isModifiedByAi ||
                el.editMetadata?.isModifiedByUser ||
                (origSnap &&
                  (Math.abs(box.x - origSnap.x) > 0.5 ||
                    Math.abs(box.y - origSnap.y) > 0.5 ||
                    el.content !== el.originalFontFamily));

              return (
                <g
                  key={el.id}
                  transform={rot}
                  onMouseDown={(e) => startElementMove(e, el)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (el.locked || lockedLayers.has(el.layerId)) return;
                    setInlineEditId(el.id);
                    setInlineTextValue(el.content);
                  }}
                  className={el.locked ? "cursor-default" : "cursor-move"}
                >
                  {/* Mask original baked raster spot if text moved away on a preserved raster/hybrid page */}
                  {page.backgroundMode !== "solid_color" &&
                    origSnap &&
                    wasMovedOrEdited &&
                    (Math.abs(box.x - origSnap.x) > 0.5 ||
                      Math.abs(box.y - origSnap.y) > 0.5) && (
                      <rect
                        x={origSnap.x}
                        y={origSnap.y}
                        width={origSnap.width}
                        height={origSnap.height}
                        fill={el.backgroundPatchColor ?? "#FFFFFF"}
                      />
                    )}
                  {/* Transparent hit-area + optional background patch mask */}
                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.width}
                    height={box.height}
                    fill={
                      el.backgroundPatchColor &&
                      (el.isOverlayOnScanned ||
                        el.editMetadata?.isModifiedByAi ||
                        el.editMetadata?.isModifiedByUser)
                        ? el.backgroundPatchColor
                        : "transparent"
                    }
                    opacity={el.opacity}
                  />
                  <text
                    fontFamily={`"${el.fontFamily}", Helvetica, Arial, sans-serif`}
                    fontSize={el.fontSizePt}
                    fontWeight={el.fontWeight}
                    fontStyle={el.fontStyle}
                    fill={el.textColor}
                    textAnchor={anchor}
                    letterSpacing={el.letterSpacing}
                    opacity={el.opacity}
                  >
                    {wrapped.lines.map((ln, idx) => (
                      <tspan
                        key={idx}
                        x={anchorX}
                        y={baselineY + idx * lineStep}
                      >
                        {ln || " "}
                      </tspan>
                    ))}
                  </text>
                </g>
              );
            }

            return null;
          })}

          {/* Optional Grid Overlay */}
          {showGrid && (
            <rect
              x={0}
              y={0}
              width={page.widthPt}
              height={page.heightPt}
              fill={`url(#editor-grid-${page.pageNumber})`}
              pointerEvents="none"
            />
          )}

          {/* Alignment Snap Guides */}
          {snapGuideX !== null && (
            <line
              x1={snapGuideX}
              y1={0}
              x2={snapGuideX}
              y2={page.heightPt}
              stroke="#EC4899"
              strokeWidth={1 / zoom}
              strokeDasharray={`${4 / zoom} ${2 / zoom}`}
              pointerEvents="none"
            />
          )}
          {snapGuideY !== null && (
            <line
              x1={0}
              y1={snapGuideY}
              x2={page.widthPt}
              y2={snapGuideY}
              stroke="#EC4899"
              strokeWidth={1 / zoom}
              strokeDasharray={`${4 / zoom} ${2 / zoom}`}
              pointerEvents="none"
            />
          )}

          {/* Selection Outlines + 8 Figma Resize Handles */}
          {selectedList.map((el) => {
            if (el.type === "background") return null;
            const box = computeEffectiveBox(el);
            const hs = 6 / zoom;
            const isLocked = el.locked || lockedLayers.has(el.layerId);
            const handles: Array<{
              key: ResizeHandle;
              hx: number;
              hy: number;
              cursor: string;
            }> = [
              { key: "nw", hx: box.x, hy: box.y, cursor: "nwse-resize" },
              {
                key: "n",
                hx: box.x + box.width / 2,
                hy: box.y,
                cursor: "ns-resize",
              },
              {
                key: "ne",
                hx: box.x + box.width,
                hy: box.y,
                cursor: "nesw-resize",
              },
              {
                key: "e",
                hx: box.x + box.width,
                hy: box.y + box.height / 2,
                cursor: "ew-resize",
              },
              {
                key: "se",
                hx: box.x + box.width,
                hy: box.y + box.height,
                cursor: "nwse-resize",
              },
              {
                key: "s",
                hx: box.x + box.width / 2,
                hy: box.y + box.height,
                cursor: "ns-resize",
              },
              {
                key: "sw",
                hx: box.x,
                hy: box.y + box.height,
                cursor: "nesw-resize",
              },
              {
                key: "w",
                hx: box.x,
                hy: box.y + box.height / 2,
                cursor: "ew-resize",
              },
            ];

            return (
              <g key={`sel-${el.id}`}>
                <rect
                  x={box.x}
                  y={box.y}
                  width={box.width}
                  height={box.height}
                  fill="none"
                  stroke={isLocked ? "#F59E0B" : "#2563EB"}
                  strokeWidth={1.5 / zoom}
                  pointerEvents="none"
                />
                {selectedList.length === 1 &&
                  !isLocked &&
                  handles.map((h) => (
                    <rect
                      key={h.key}
                      data-resize-handle={h.key}
                      data-element-id={el.id}
                      x={h.hx - hs / 2}
                      y={h.hy - hs / 2}
                      width={hs}
                      height={hs}
                      fill="#FFFFFF"
                      stroke="#2563EB"
                      strokeWidth={1.2 / zoom}
                      style={{ cursor: h.cursor }}
                      onMouseDown={handleSvgMouseDown}
                    />
                  ))}
              </g>
            );
          })}
        </svg>

        {/* Inline Double-Click Text Editor Overlay */}
        {inlineEditTarget && (
          <textarea
            autoFocus
            value={inlineTextValue}
            onChange={(e) => setInlineTextValue(e.target.value)}
            onBlur={() => {
              onCommitInlineText(inlineEditTarget.id, inlineTextValue);
              setInlineEditId(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setInlineEditId(null);
              } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.stopPropagation();
                onCommitInlineText(inlineEditTarget.id, inlineTextValue);
                setInlineEditId(null);
              }
            }}
            style={{
              position: "absolute",
              left: inlineEditTarget.x * zoom,
              top: inlineEditTarget.y * zoom,
              width: Math.max(80, inlineEditTarget.width * zoom + 16),
              minHeight: Math.max(26, inlineEditTarget.height * zoom + 8),
              fontFamily: `"${inlineEditTarget.fontFamily}", Helvetica, sans-serif`,
              fontSize: inlineEditTarget.fontSizePt * zoom,
              fontWeight: inlineEditTarget.fontWeight,
              fontStyle: inlineEditTarget.fontStyle,
              color: inlineEditTarget.textColor,
              lineHeight: inlineEditTarget.lineHeight,
            }}
            className="z-40 resize rounded border-2 border-blue-600 bg-white/95 p-0.5 shadow-lg focus:outline-none"
          />
        )}
      </div>

      {/* Bottom Canvas Status Pill */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2 rounded-lg border border-slate-300 bg-white/90 px-2.5 py-1 text-[10px] font-medium text-slate-600 shadow-xs backdrop-blur-xs">
        <span>
          {page.widthPt.toFixed(0)} × {page.heightPt.toFixed(0)} pt
        </span>
        <span>•</span>
        <span>Double-click text to edit • Scroll to zoom • Right-click for actions</span>
      </div>

      {/* Right-Click Context Menu */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-44 rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-xl"
        >
          {(
            [
              ["duplicate", "Duplicate (Ctrl+D)"],
              ["copy", "Copy (Ctrl+C)"],
              ["paste", "Paste (Ctrl+V)"],
              ["bring_forward", "Bring Forward"],
              ["send_backward", "Send Backward"],
              ["lock_toggle", "Lock / Unlock"],
              ["hide", "Hide Element"],
              ["delete", "Delete (Del)"],
            ] as const
          ).map(([act, label]) => (
            <button
              key={act}
              type="button"
              onClick={() => {
                onContextAction(act, contextMenu.targetId);
                setContextMenu(null);
              }}
              className={`block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-100 ${
                act === "delete" ? "text-rose-600 hover:bg-rose-50" : "text-slate-700"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SvgImageNode({
  el,
  box,
  rot,
  assetUrl,
  onMouseDown,
}: {
  el: EditableImageElement;
  box: { x: number; y: number; width: number; height: number };
  rot?: string;
  assetUrl?: string;
  onMouseDown: (e: MouseEvent) => void;
}) {
  if (!assetUrl) {
    return (
      <rect
        x={box.x}
        y={box.y}
        width={box.width}
        height={box.height}
        fill="#F1F5F9"
        stroke="#94A3B8"
        strokeDasharray="4 2"
        onMouseDown={onMouseDown}
      />
    );
  }
  const clipId = el.cropRect ? `canvas-clip-${el.id}` : undefined;
  return (
    <g transform={rot} onMouseDown={onMouseDown} className="cursor-move">
      {el.cropRect && clipId && (
        <defs>
          <clipPath id={clipId}>
            <rect
              x={box.x + el.cropRect.x * box.width}
              y={box.y + el.cropRect.y * box.height}
              width={el.cropRect.width * box.width}
              height={el.cropRect.height * box.height}
            />
          </clipPath>
        </defs>
      )}
      <image
        href={assetUrl}
        x={box.x}
        y={box.y}
        width={box.width}
        height={box.height}
        preserveAspectRatio={el.preserveAspectRatio ? "xMidYMid meet" : "none"}
        opacity={el.opacity}
        clipPath={clipId ? `url(#${clipId})` : undefined}
      />
    </g>
  );
}
