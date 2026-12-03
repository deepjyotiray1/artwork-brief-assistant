"use client";

import type { NormalizedBoundingBox } from "@/lib/artwork-intelligence-types";
import type { RevisionChangeInstruction } from "@/lib/revision-brief-types";
import type { VisualDiffRegion } from "@/lib/verification-types";

export interface PagePixelDiffResult {
  pageNumber: number;
  widthPx: number;
  heightPx: number;
  heatmapBlob: Blob;
  diffRegions: VisualDiffRegion[];
}

function boxesOverlap(
  a: NormalizedBoundingBox,
  b: NormalizedBoundingBox,
  pad = 0.015,
): boolean {
  return !(
    a.x + a.width + pad < b.x ||
    b.x + b.width + pad < a.x ||
    a.y + a.height + pad < b.y ||
    b.y + b.height + pad < a.y
  );
}

/**
 * Compares Original vs Revised rendered PNG blobs using HTML5 Canvas, producing:
 * 1) A transparent PNG difference heatmap overlay highlighting changed pixels, and
 * 2) Classified grid regions distinguishing expected edits vs potentially unintended edits.
 */
export async function computePagePixelDiff(params: {
  pageNumber: number;
  originalBlob: Blob | undefined;
  revisedBlob: Blob | undefined;
  approvedInstructions: RevisionChangeInstruction[];
}): Promise<PagePixelDiffResult | null> {
  const { pageNumber, originalBlob, revisedBlob, approvedInstructions } =
    params;

  if (
    !originalBlob ||
    !revisedBlob ||
    typeof document === "undefined" ||
    typeof createImageBitmap === "undefined"
  ) {
    return null;
  }

  const [origBmp, revBmp] = await Promise.all([
    createImageBitmap(originalBlob),
    createImageBitmap(revisedBlob),
  ]);

  try {
    const w = Math.max(1, revBmp.width);
    const h = Math.max(1, revBmp.height);

    const origCanvas = document.createElement("canvas");
    origCanvas.width = w;
    origCanvas.height = h;
    const origCtx = origCanvas.getContext("2d", { willReadFrequently: true });

    const revCanvas = document.createElement("canvas");
    revCanvas.width = w;
    revCanvas.height = h;
    const revCtx = revCanvas.getContext("2d", { willReadFrequently: true });

    const heatCanvas = document.createElement("canvas");
    heatCanvas.width = w;
    heatCanvas.height = h;
    const heatCtx = heatCanvas.getContext("2d");

    if (!origCtx || !revCtx || !heatCtx) return null;

    origCtx.drawImage(origBmp, 0, 0, w, h);
    revCtx.drawImage(revBmp, 0, 0, w, h);

    const origData = origCtx.getImageData(0, 0, w, h).data;
    const revData = revCtx.getImageData(0, 0, w, h).data;
    const heatImg = heatCtx.createImageData(w, h);
    const heatOut = heatImg.data;

    // Aggregate diff counts into 16x16 grid cells for region detection
    const GRID = 16;
    const cellCounts = new Int32Array(GRID * GRID);
    const cellTotals = new Int32Array(GRID * GRID);

    for (let y = 0; y < h; y++) {
      const gy = Math.min(GRID - 1, Math.floor((y / h) * GRID));
      for (let x = 0; x < w; x++) {
        const gx = Math.min(GRID - 1, Math.floor((x / w) * GRID));
        const idx = (y * w + x) * 4;
        const delta =
          Math.abs(origData[idx] - revData[idx]) +
          Math.abs(origData[idx + 1] - revData[idx + 1]) +
          Math.abs(origData[idx + 2] - revData[idx + 2]);

        const cellIdx = gy * GRID + gx;
        cellTotals[cellIdx] += 1;

        if (delta > 36) {
          cellCounts[cellIdx] += 1;
          // Bright magenta/rose highlight pixel in transparent overlay
          heatOut[idx] = 244;
          heatOut[idx + 1] = 63;
          heatOut[idx + 2] = 94;
          heatOut[idx + 3] = 195;
        }
      }
    }

    heatCtx.putImageData(heatImg, 0, 0);

    const heatmapBlob = await new Promise<Blob>((resolve, reject) => {
      heatCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Failed to encode heatmap PNG."))),
        "image/png",
      );
    });

    const pageInsts = approvedInstructions.filter(
      (i) => (i.page_number ?? 1) === pageNumber && i.bounding_box,
    );

    const diffRegions: VisualDiffRegion[] = [];
    for (let gy = 0; gy < GRID; gy++) {
      for (let gx = 0; gx < GRID; gx++) {
        const cellIdx = gy * GRID + gx;
        const total = Math.max(1, cellTotals[cellIdx]);
        const ratio = cellCounts[cellIdx] / total;
        if (ratio < 0.012) continue;

        const cellBox: NormalizedBoundingBox = {
          x: gx / GRID,
          y: gy / GRID,
          width: 1 / GRID,
          height: 1 / GRID,
        };

        const matchingInst = pageInsts.find((i) =>
          boxesOverlap(cellBox, i.bounding_box!),
        );

        diffRegions.push({
          id: `DIFF-P${pageNumber}-${gx}-${gy}`,
          pageNumber,
          boundingBox: cellBox,
          kind: matchingInst ? "expected_changed" : "unintended_change",
          pixelDiffRatio: Number(ratio.toFixed(3)),
          linkedInstructionId: matchingInst?.id ?? null,
          label: matchingInst
            ? `Changed region matching ${matchingInst.id}`
            : `Changed pixels outside approved boxes (${(ratio * 100).toFixed(1)}%)`,
        });
      }
    }

    return {
      pageNumber,
      widthPx: w,
      heightPx: h,
      heatmapBlob,
      diffRegions,
    };
  } finally {
    origBmp.close();
    revBmp.close();
  }
}
