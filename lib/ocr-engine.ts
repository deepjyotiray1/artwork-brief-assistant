"use client";

import type {
  AnalyzedPageMetadata,
  ExtractedTextBlock,
  NormalizedBoundingBox,
} from "@/lib/artwork-intelligence-types";

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.min(1, Math.max(0, val));
}

function boxIoU(a: NormalizedBoundingBox, b: NormalizedBoundingBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  if (x2 <= x1 || y2 <= y1) return 0;
  const inter = (x2 - x1) * (y2 - y1);
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Determines whether OCR fallback is warranted on a PDF page:
 * - Zero or sparse native PDF text (< 12 blocks)
 * - Or embedded raster images / heavy vector paths (outlined typography)
 */
export function shouldRunOcrOnPage(meta: AnalyzedPageMetadata): boolean {
  if (meta.nativeTextCount < 12) return true;
  if (meta.imageObjectCount > 0 && meta.nativeTextCount < 45) return true;
  if (meta.vectorOpCount > 80 && meta.nativeTextCount < 35) return true;
  return false;
}

export interface PageOcrResult {
  ocrBlocks: ExtractedTextBlock[];
  ocrUsed: boolean;
  warning?: string;
}

/**
 * Runs Tesseract.js OCR on a rendered page image and returns normalized
 * bounding boxes deduplicated against existing native PDF text blocks.
 */
export async function runOcrForRenderedPage(params: {
  imageBlob: Blob;
  imageWidthPx: number;
  imageHeightPx: number;
  pageNumber: number;
  existingNativeBlocks: ExtractedTextBlock[];
  signal?: AbortSignal;
}): Promise<PageOcrResult> {
  const {
    imageBlob,
    imageWidthPx,
    imageHeightPx,
    pageNumber,
    existingNativeBlocks,
    signal,
  } = params;

  if (signal?.aborted) {
    throw new DOMException("Artwork analysis cancelled.", "AbortError");
  }

  let worker: Awaited<
    ReturnType<(typeof import("tesseract.js"))["createWorker"]>
  > | null = null;

  try {
    const Tesseract = await import("tesseract.js");
    worker = await Tesseract.createWorker("eng");

    if (signal?.aborted) {
      throw new DOMException("Artwork analysis cancelled.", "AbortError");
    }

    const result = await worker.recognize(
      imageBlob,
      { rotateAuto: true },
      { blocks: true },
    );

    const blocks = result.data.blocks ?? [];
    const ocrBlocks: ExtractedTextBlock[] = [];

    for (const block of blocks) {
      for (const paragraph of block.paragraphs) {
        for (const line of paragraph.lines) {
          const rawText = line.text.trim();
          if (!rawText || rawText.length < 2) continue;
          if (line.confidence < 25) continue;

          const x = clamp01(line.bbox.x0 / Math.max(1, imageWidthPx));
          const y = clamp01(line.bbox.y0 / Math.max(1, imageHeightPx));
          const width = clamp01(
            Math.max(2, line.bbox.x1 - line.bbox.x0) /
              Math.max(1, imageWidthPx),
          );
          const height = clamp01(
            Math.max(2, line.bbox.y1 - line.bbox.y0) /
              Math.max(1, imageHeightPx),
          );

          const normalizedBox: NormalizedBoundingBox = {
            x,
            y,
            width: Math.min(width, 1 - x),
            height: Math.min(height, 1 - y),
          };

          // Skip OCR lines that duplicate an already-captured native PDF text block
          const overlapsNative = existingNativeBlocks.some(
            (nat) => boxIoU(nat.bbox, normalizedBox) > 0.5,
          );
          if (overlapsNative) continue;

          ocrBlocks.push({
            id: `OCR-P${pageNumber}-${String(ocrBlocks.length + 1).padStart(3, "0")}`,
            pageNumber,
            text: rawText,
            normalizedText: rawText.replace(/\s+/g, " ").trim(),
            bbox: normalizedBox,
            method: "OCR",
            confidence: clamp01(line.confidence / 100),
            orientation: "horizontal",
          });
        }
      }
    }

    return {
      ocrBlocks,
      ocrUsed: true,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    return {
      ocrBlocks: [],
      ocrUsed: false,
      warning:
        err instanceof Error
          ? `OCR fallback could not run (${err.message}); continuing with native PDF text and Gemini Vision.`
          : "OCR fallback unavailable; continuing with native PDF text and Gemini Vision.",
    };
  } finally {
    if (worker) {
      await worker.terminate().catch(() => undefined);
    }
  }
}
