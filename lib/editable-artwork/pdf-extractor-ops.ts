import type { NormalizedBoundingBox } from "@/lib/artwork-intelligence-types";
import type { FontStyleType } from "@/lib/editable-artwork-types";

export interface ExtractedVectorPathRaw {
  id: string;
  pageNumber: number;
  d: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  isDieline: boolean;
}

export interface ExtractedImageBboxRaw {
  id: string;
  pageNumber: number;
  objectName: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfFontMetadataParsed {
  cleanFamily: string;
  rawFontName: string;
  fontWeight: string;
  fontStyle: FontStyleType;
  isStandardPdfFont: boolean;
}

/**
 * Strips PDF subset prefixes (e.g., "ABCDEE+BrandSans-BoldItalic") and infers
 * font family, weight, and italic style without losing the raw font identifier.
 */
export function parsePdfFontMetadata(rawName?: string): PdfFontMetadataParsed {
  const raw = (rawName ?? "Helvetica").trim() || "Helvetica";
  const withoutSubset = raw.replace(/^[A-Z]{6}\+/, "");
  const lower = withoutSubset.toLowerCase();

  let fontWeight = "400";
  if (lower.includes("black") || lower.includes("heavy")) {
    fontWeight = "800";
  } else if (lower.includes("bold")) {
    fontWeight = "700";
  } else if (lower.includes("semibold") || lower.includes("demibold")) {
    fontWeight = "600";
  } else if (lower.includes("medium")) {
    fontWeight = "500";
  } else if (lower.includes("light") || lower.includes("thin")) {
    fontWeight = "300";
  }

  const fontStyle: FontStyleType =
    lower.includes("italic") || lower.includes("oblique") ? "italic" : "normal";

  const cleanFamily =
    withoutSubset
      .replace(/[-_,](Bold|Italic|Oblique|Regular|Medium|SemiBold|Light|Black|MT|PS)+/gi, "")
      .replace(/MT$|PS$/i, "")
      .trim() || withoutSubset;

  const isStandardPdfFont =
    /^(helvetica|arial|times|timesnewroman|courier|symbol|zapfdingbats)$/i.test(
      cleanFamily.replace(/\s+/g, ""),
    );

  return {
    cleanFamily,
    rawFontName: raw,
    fontWeight,
    fontStyle,
    isStandardPdfFont,
  };
}

function rgbFloatToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n * 255)))
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function parseColorArgToHex(arg: unknown): string | null {
  if (typeof arg === "string" && arg.startsWith("#")) {
    return arg.toUpperCase();
  }
  if (Array.isArray(arg) && arg.length >= 3) {
    const [a, b, c] = arg.map(Number);
    if ([a, b, c].every(Number.isFinite)) {
      if (a > 1 || b > 1 || c > 1) {
        return rgbFloatToHex(a / 255, b / 255, c / 255);
      }
      return rgbFloatToHex(a, b, c);
    }
  }
  return null;
}

function multiplyMatrix(
  m1: [number, number, number, number, number, number],
  m2: [number, number, number, number, number, number],
): [number, number, number, number, number, number] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyPoint(
  m: [number, number, number, number, number, number],
  px: number,
  py: number,
): [number, number] {
  return [m[0] * px + m[2] * py + m[4], m[1] * px + m[3] * py + m[5]];
}

/**
 * Extracts vector geometry paths, fills, strokes, and image bounding boxes from
 * a pdfjs-dist operator list, converted to top-left page points (pt).
 */
export function extractVectorAndImageOps(params: {
  fnArray: number[];
  argsArray: unknown[];
  OPS: Record<string, number>;
  viewportTransform: number[];
  pageNumber: number;
  pageWidthPt: number;
  pageHeightPt: number;
}): {
  paths: ExtractedVectorPathRaw[];
  imageBoxes: ExtractedImageBboxRaw[];
  unsupportedOpCount: number;
} {
  const {
    fnArray,
    argsArray,
    OPS,
    viewportTransform,
    pageNumber,
    pageWidthPt,
    pageHeightPt,
  } = params;

  const baseM: [number, number, number, number, number, number] = [
    viewportTransform[0] ?? 1,
    viewportTransform[1] ?? 0,
    viewportTransform[2] ?? 0,
    viewportTransform[3] ?? -1,
    viewportTransform[4] ?? 0,
    viewportTransform[5] ?? pageHeightPt,
  ];

  interface GState {
    ctm: [number, number, number, number, number, number];
    fillColor: string;
    strokeColor: string;
    lineWidth: number;
  }

  let state: GState = {
    ctm: [1, 0, 0, 1, 0, 0],
    fillColor: "#000000",
    strokeColor: "#000000",
    lineWidth: 1,
  };
  const stack: GState[] = [];

  const paths: ExtractedVectorPathRaw[] = [];
  const imageBoxes: ExtractedImageBboxRaw[] = [];
  let unsupportedOpCount = 0;

  let pendingSegments: Array<{
    cmd: string;
    pts: Array<[number, number]>;
  }> = [];

  const pushCurrentPath = (fill: boolean, stroke: boolean) => {
    if (pendingSegments.length === 0) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    const dParts: string[] = [];
    for (const seg of pendingSegments) {
      for (const [x, y] of seg.pts) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
      if (seg.cmd === "M" && seg.pts[0]) {
        dParts.push(
          `M ${seg.pts[0][0].toFixed(2)} ${seg.pts[0][1].toFixed(2)}`,
        );
      } else if (seg.cmd === "L" && seg.pts[0]) {
        dParts.push(
          `L ${seg.pts[0][0].toFixed(2)} ${seg.pts[0][1].toFixed(2)}`,
        );
      } else if (seg.cmd === "C" && seg.pts.length === 3) {
        dParts.push(
          `C ${seg.pts[0][0].toFixed(2)} ${seg.pts[0][1].toFixed(2)}, ${seg.pts[1][0].toFixed(2)} ${seg.pts[1][1].toFixed(2)}, ${seg.pts[2][0].toFixed(2)} ${seg.pts[2][1].toFixed(2)}`,
        );
      } else if (seg.cmd === "Z") {
        dParts.push("Z");
      }
    }
    pendingSegments = [];

    if (!Number.isFinite(minX) || dParts.length === 0) return;
    const width = Math.max(0.5, maxX - minX);
    const height = Math.max(0.5, maxY - minY);

    // Skip near-full-page white backdrop paths as vector clutter unless stroked
    const coversWholePage =
      width >= pageWidthPt * 0.98 && height >= pageHeightPt * 0.98;
    if (coversWholePage && !stroke && state.fillColor === "#FFFFFF") {
      return;
    }

    const isDieline =
      stroke &&
      !fill &&
      (state.strokeColor === "#EC008C" ||
        state.strokeColor === "#FF00FF" ||
        state.strokeColor === "#00AEEF");

    paths.push({
      id: `VEC-P${pageNumber}-${String(paths.length + 1).padStart(3, "0")}`,
      pageNumber,
      d: dParts.join(" "),
      x: Math.round(minX * 100) / 100,
      y: Math.round(minY * 100) / 100,
      width: Math.round(width * 100) / 100,
      height: Math.round(height * 100) / 100,
      fillColor: fill ? state.fillColor : "none",
      fillOpacity: fill ? 1 : 0,
      strokeColor: stroke ? state.strokeColor : "none",
      strokeWidth: stroke ? Math.max(0.5, state.lineWidth) : 0,
      isDieline,
    });
  };

  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = (argsArray[i] ?? []) as unknown[];

    if (fn === OPS.save) {
      stack.push({ ...state, ctm: [...state.ctm] });
    } else if (fn === OPS.restore) {
      const prev = stack.pop();
      if (prev) state = prev;
    } else if (fn === OPS.transform && args.length >= 6) {
      const m = args.slice(0, 6).map(Number) as [
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      if (m.every(Number.isFinite)) {
        state = { ...state, ctm: multiplyMatrix(state.ctm, m) };
      }
    } else if (fn === OPS.setLineWidth && typeof args[0] === "number") {
      state = { ...state, lineWidth: Math.max(0.5, args[0]) };
    } else if (fn === OPS.setFillRGBColor) {
      const hex = parseColorArgToHex(args.length === 1 ? args[0] : args);
      if (hex) state = { ...state, fillColor: hex };
    } else if (fn === OPS.setStrokeRGBColor) {
      const hex = parseColorArgToHex(args.length === 1 ? args[0] : args);
      if (hex) state = { ...state, strokeColor: hex };
    } else if (fn === OPS.setFillGray && typeof args[0] === "number") {
      const g = Math.max(0, Math.min(1, args[0]));
      state = { ...state, fillColor: rgbFloatToHex(g, g, g) };
    } else if (fn === OPS.setStrokeGray && typeof args[0] === "number") {
      const g = Math.max(0, Math.min(1, args[0]));
      state = { ...state, strokeColor: rgbFloatToHex(g, g, g) };
    } else if (fn === OPS.setFillCMYKColor && args.length >= 4) {
      const [c, m, y, k] = args.map(Number);
      const r = (1 - c) * (1 - k);
      const g = (1 - m) * (1 - k);
      const b = (1 - y) * (1 - k);
      state = { ...state, fillColor: rgbFloatToHex(r, g, b) };
    } else if (fn === OPS.constructPath) {
      const ops = (args[0] as number[]) ?? [];
      const coords = (args[1] as number[]) ?? [];
      const combinedM = multiplyMatrix(baseM, state.ctm);
      let cIdx = 0;

      for (const op of ops) {
        if (op === OPS.moveTo && cIdx + 1 < coords.length) {
          const pt = applyPoint(combinedM, coords[cIdx], coords[cIdx + 1]);
          cIdx += 2;
          pendingSegments.push({ cmd: "M", pts: [pt] });
        } else if (op === OPS.lineTo && cIdx + 1 < coords.length) {
          const pt = applyPoint(combinedM, coords[cIdx], coords[cIdx + 1]);
          cIdx += 2;
          pendingSegments.push({ cmd: "L", pts: [pt] });
        } else if (op === OPS.curveTo && cIdx + 5 < coords.length) {
          const p1 = applyPoint(combinedM, coords[cIdx], coords[cIdx + 1]);
          const p2 = applyPoint(combinedM, coords[cIdx + 2], coords[cIdx + 3]);
          const p3 = applyPoint(combinedM, coords[cIdx + 4], coords[cIdx + 5]);
          cIdx += 6;
          pendingSegments.push({ cmd: "C", pts: [p1, p2, p3] });
        } else if (op === OPS.rectangle && cIdx + 3 < coords.length) {
          const rx = coords[cIdx];
          const ry = coords[cIdx + 1];
          const rw = coords[cIdx + 2];
          const rh = coords[cIdx + 3];
          cIdx += 4;
          const p0 = applyPoint(combinedM, rx, ry);
          const p1 = applyPoint(combinedM, rx + rw, ry);
          const p2 = applyPoint(combinedM, rx + rw, ry + rh);
          const p3 = applyPoint(combinedM, rx, ry + rh);
          pendingSegments.push(
            { cmd: "M", pts: [p0] },
            { cmd: "L", pts: [p1] },
            { cmd: "L", pts: [p2] },
            { cmd: "L", pts: [p3] },
            { cmd: "Z", pts: [] },
          );
        } else if (op === OPS.closePath) {
          pendingSegments.push({ cmd: "Z", pts: [] });
        }
      }
    } else if (fn === OPS.fill || fn === OPS.eoFill) {
      pushCurrentPath(true, false);
    } else if (fn === OPS.stroke || fn === OPS.closeStroke) {
      pushCurrentPath(false, true);
    } else if (
      fn === OPS.fillStroke ||
      fn === OPS.eoFillStroke ||
      fn === OPS.closeFillStroke ||
      fn === OPS.closeEOFillStroke
    ) {
      pushCurrentPath(true, true);
    } else if (fn === OPS.endPath) {
      pendingSegments = [];
    } else if (
      fn === OPS.paintImageXObject ||
      fn === OPS.paintImageMaskXObject ||
      fn === OPS.paintInlineImageXObject
    ) {
      // PDF draws images in a 1x1 unit square transformed by CTM
      const combinedM = multiplyMatrix(baseM, state.ctm);
      const p0 = applyPoint(combinedM, 0, 0);
      const p1 = applyPoint(combinedM, 1, 0);
      const p2 = applyPoint(combinedM, 1, 1);
      const p3 = applyPoint(combinedM, 0, 1);
      const xs = [p0[0], p1[0], p2[0], p3[0]];
      const ys = [p0[1], p1[1], p2[1], p3[1]];
      const minX = Math.max(0, Math.min(...xs));
      const maxX = Math.min(pageWidthPt, Math.max(...xs));
      const minY = Math.max(0, Math.min(...ys));
      const maxY = Math.min(pageHeightPt, Math.max(...ys));
      const w = maxX - minX;
      const h = maxY - minY;
      if (w >= 4 && h >= 4) {
        imageBoxes.push({
          id: `IMG-P${pageNumber}-${String(imageBoxes.length + 1).padStart(3, "0")}`,
          pageNumber,
          objectName:
            typeof args[0] === "string"
              ? args[0]
              : `image-${imageBoxes.length + 1}`,
          x: Math.round(minX * 100) / 100,
          y: Math.round(minY * 100) / 100,
          width: Math.round(w * 100) / 100,
          height: Math.round(h * 100) / 100,
        });
      }
    } else if (fn === OPS.shadingFill) {
      unsupportedOpCount += 1;
    }
  }

  return {
    paths: paths.slice(0, 200),
    imageBoxes: imageBoxes.slice(0, 60),
    unsupportedOpCount,
  };
}

export function normBoxToPt(
  box: NormalizedBoundingBox,
  pageWidthPt: number,
  pageHeightPt: number,
): { x: number; y: number; width: number; height: number } {
  return {
    x: Math.round(box.x * pageWidthPt * 100) / 100,
    y: Math.round(box.y * pageHeightPt * 100) / 100,
    width: Math.round(Math.max(4, box.width * pageWidthPt) * 100) / 100,
    height: Math.round(Math.max(4, box.height * pageHeightPt) * 100) / 100,
  };
}

export function ptBoxToNorm(
  x: number,
  y: number,
  width: number,
  height: number,
  pageWidthPt: number,
  pageHeightPt: number,
): NormalizedBoundingBox {
  const safeW = Math.max(1, pageWidthPt);
  const safeH = Math.max(1, pageHeightPt);
  return {
    x: Math.max(0, Math.min(1, x / safeW)),
    y: Math.max(0, Math.min(1, y / safeH)),
    width: Math.max(0.002, Math.min(1, width / safeW)),
    height: Math.max(0.002, Math.min(1, height / safeH)),
  };
}
