import type { NormalizedBoundingBox } from "@/lib/artwork-intelligence-types";

export interface SampledRgb {
  r: number; // 0..1
  g: number; // 0..1
  b: number; // 0..1
  hex: string;
}

export interface SampledRegionColors {
  bg: SampledRgb;
  fg: SampledRgb;
}

export const DEFAULT_REGION_COLORS: SampledRegionColors = {
  bg: { r: 1, g: 1, b: 1, hex: "#FFFFFF" },
  fg: { r: 0.07, g: 0.09, b: 0.14, hex: "#111827" },
};

function toHex(r255: number, g255: number, b255: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r255), clamp(g255), clamp(b255)]
    .map((v) => v.toString(16).padStart(2, "0").toUpperCase())
    .join("")}`;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Browser-safe visual region color sampler using rendered page PNG blob.
 * Falls back cleanly to white background / charcoal foreground when running
 * in headless Node environments without canvas APIs.
 */
export async function sampleRegionColorsFromBlob(
  pagePngBlob: Blob | undefined,
  bbox: NormalizedBoundingBox | null,
): Promise<SampledRegionColors> {
  if (
    !pagePngBlob ||
    !bbox ||
    typeof document === "undefined" ||
    typeof createImageBitmap === "undefined"
  ) {
    return DEFAULT_REGION_COLORS;
  }

  try {
    const bitmap = await createImageBitmap(pagePngBlob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      bitmap.close();
      return DEFAULT_REGION_COLORS;
    }

    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();

    const x0 = Math.max(0, Math.floor(bbox.x * canvas.width));
    const y0 = Math.max(0, Math.floor(bbox.y * canvas.height));
    const x1 = Math.min(
      canvas.width - 1,
      Math.ceil((bbox.x + bbox.width) * canvas.width),
    );
    const y1 = Math.min(
      canvas.height - 1,
      Math.ceil((bbox.y + bbox.height) * canvas.height),
    );

    if (x1 <= x0 || y1 <= y0) return DEFAULT_REGION_COLORS;

    // Sample perimeter ring 2px outside/along the edges to find dominant background color
    const pad = 2;
    const bx0 = Math.max(0, x0 - pad);
    const by0 = Math.max(0, y0 - pad);
    const bx1 = Math.min(canvas.width - 1, x1 + pad);
    const by1 = Math.min(canvas.height - 1, y1 + pad);
    const bw = Math.max(1, bx1 - bx0 + 1);
    const bh = Math.max(1, by1 - by0 + 1);

    const img = ctx.getImageData(bx0, by0, bw, bh).data;
    const bgRs: number[] = [];
    const bgGs: number[] = [];
    const bgBs: number[] = [];

    for (let lx = 0; lx < bw; lx++) {
      for (const ly of [0, Math.max(0, bh - 1)]) {
        const idx = (ly * bw + lx) * 4;
        bgRs.push(img[idx]);
        bgGs.push(img[idx + 1]);
        bgBs.push(img[idx + 2]);
      }
    }
    for (let ly = 1; ly < bh - 1; ly++) {
      for (const lx of [0, Math.max(0, bw - 1)]) {
        const idx = (ly * bw + lx) * 4;
        bgRs.push(img[idx]);
        bgGs.push(img[idx + 1]);
        bgBs.push(img[idx + 2]);
      }
    }

    const bgR255 = median(bgRs);
    const bgG255 = median(bgGs);
    const bgB255 = median(bgBs);

    // Sample contrasting interior pixels for ink foreground estimation
    const fgRs: number[] = [];
    const fgGs: number[] = [];
    const fgBs: number[] = [];
    const step = Math.max(1, Math.floor((bw * bh) / 1800));

    for (let ly = pad; ly < bh - pad; ly += step) {
      for (let lx = pad; lx < bw - pad; lx += step) {
        const idx = (ly * bw + lx) * 4;
        const pr = img[idx];
        const pg = img[idx + 1];
        const pb = img[idx + 2];
        const dist = Math.hypot(pr - bgR255, pg - bgG255, pb - bgB255);
        if (dist >= 48) {
          fgRs.push(pr);
          fgGs.push(pg);
          fgBs.push(pb);
        }
      }
    }

    let fgR255: number;
    let fgG255: number;
    let fgB255: number;

    if (fgRs.length >= 4) {
      fgR255 = median(fgRs);
      fgG255 = median(fgGs);
      fgB255 = median(fgBs);
    } else {
      const lum = relativeLuminance(bgR255 / 255, bgG255 / 255, bgB255 / 255);
      if (lum < 0.45) {
        fgR255 = 255;
        fgG255 = 255;
        fgB255 = 255;
      } else {
        fgR255 = 17;
        fgG255 = 24;
        fgB255 = 39;
      }
    }

    return {
      bg: {
        r: bgR255 / 255,
        g: bgG255 / 255,
        b: bgB255 / 255,
        hex: toHex(bgR255, bgG255, bgB255),
      },
      fg: {
        r: fgR255 / 255,
        g: fgG255 / 255,
        b: fgB255 / 255,
        hex: toHex(fgR255, fgG255, fgB255),
      },
    };
  } catch {
    return DEFAULT_REGION_COLORS;
  }
}
