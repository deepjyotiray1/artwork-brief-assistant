"use client";

import { artworkAnalysisStorage } from "@/lib/analysis-storage";
import type {
  AnalyzedPageMetadata,
  ArtworkAnalysisSummary,
  DetectedArtworkElement,
  DetectedPanel,
  ExtractedTextBlock,
  StoredArtworkAnalysis,
  StoredRenderedPage,
} from "@/lib/artwork-intelligence-types";
import { assetStorage } from "@/lib/asset-storage";
import { runOcrForRenderedPage, shouldRunOcrOnPage } from "@/lib/ocr-engine";
import { processPdfArtwork } from "@/lib/pdf-processor";
import type { RevisionProject } from "@/lib/projects";

export type AnalysisRunStageId =
  | "retrieve_pdf"
  | "load_pdf"
  | "extract_pdf_text"
  | "render_pages"
  | "run_ocr"
  | "gemini_analyze"
  | "map_validate"
  | "persist_results";

export interface AnalysisProgressEvent {
  stage: AnalysisRunStageId;
  message: string;
}

export interface RunArtworkAnalysisResult {
  analysis: StoredArtworkAnalysis;
  renderedPages: StoredRenderedPage[];
}

export async function runProjectArtworkAnalysis(params: {
  project: RevisionProject;
  signal?: AbortSignal;
  onProgress?: (event: AnalysisProgressEvent) => void;
}): Promise<RunArtworkAnalysisResult> {
  const { project, signal, onProgress } = params;

  const checkAborted = () => {
    if (signal?.aborted) {
      throw new DOMException("Artwork analysis cancelled.", "AbortError");
    }
  };

  // Stage 1: Retrieve original artwork from IndexedDB
  checkAborted();
  onProgress?.({
    stage: "retrieve_pdf",
    message: "Retrieving original artwork PDF from IndexedDB...",
  });
  const projectInputs = await assetStorage.getProjectInputs(project.id);
  const artworkAsset = projectInputs.artworkAsset;
  if (!artworkAsset) {
    throw new Error(
      "No Original Packaging Artwork PDF is uploaded for this project yet.",
    );
  }

  const analysisId = `anl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  // Stage 2–4: Load PDF, extract native text, and render high-res pages
  checkAborted();
  onProgress?.({
    stage: "load_pdf",
    message: "Loading PDF document...",
  });

  const processed = await processPdfArtwork({
    pdfBlob: artworkAsset.blob,
    projectId: project.id,
    analysisId,
    signal,
    onProgress: (msg) => {
      if (msg.toLowerCase().includes("rendering")) {
        onProgress?.({ stage: "render_pages", message: msg });
      } else if (msg.toLowerCase().includes("extracting")) {
        onProgress?.({ stage: "extract_pdf_text", message: msg });
      } else {
        onProgress?.({ stage: "load_pdf", message: msg });
      }
    },
  });

  // Stage 5: Hybrid OCR fallback where native text is absent/sparse/outlined
  const allNativeBlocks: ExtractedTextBlock[] = [];
  const allOcrBlocks: ExtractedTextBlock[] = [];
  const pageMetas: AnalyzedPageMetadata[] = [];
  const renderedPageRecords: Omit<StoredRenderedPage, "id">[] = [];

  for (const page of processed.pages) {
    checkAborted();
    allNativeBlocks.push(...page.nativeTextBlocks);
    renderedPageRecords.push(page.renderedPage);

    const needsOcr = shouldRunOcrOnPage(page.metadata);
    if (needsOcr) {
      onProgress?.({
        stage: "run_ocr",
        message: `Running OCR fallback on page ${page.metadata.pageNumber} of ${processed.pageCount}...`,
      });
      const ocrRes = await runOcrForRenderedPage({
        imageBlob: page.renderedPage.blob,
        imageWidthPx: page.metadata.imageWidthPx,
        imageHeightPx: page.metadata.imageHeightPx,
        pageNumber: page.metadata.pageNumber,
        existingNativeBlocks: page.nativeTextBlocks,
        signal,
      });

      allOcrBlocks.push(...ocrRes.ocrBlocks);
      pageMetas.push({
        ...page.metadata,
        ocrUsed: ocrRes.ocrUsed,
        ocrTextCount: ocrRes.ocrBlocks.length,
        ...(ocrRes.warning ? { ocrWarning: ocrRes.warning } : {}),
      });
    } else {
      pageMetas.push(page.metadata);
    }
  }

  // Stage 6: Send rendered page images + structured anchor blocks to server Gemini API
  checkAborted();
  onProgress?.({
    stage: "gemini_analyze",
    message: "Analyzing rendered artwork & extracted text with Gemini AI...",
  });

  const formData = new FormData();
  formData.append(
    "payload",
    JSON.stringify({
      projectId: project.id,
      productName: project.productName,
      sku: project.sku,
      targetMarket: project.targetMarket,
      pages: pageMetas,
      nativeTextBlocks: allNativeBlocks,
      ocrBlocks: allOcrBlocks,
    }),
  );

  for (const pageRecord of renderedPageRecords) {
    formData.append(
      `pageImage_${pageRecord.pageNumber}`,
      new File([pageRecord.blob], `page-${pageRecord.pageNumber}.png`, {
        type: pageRecord.mimeType,
      }),
    );
  }

  const response = await fetch("/api/artwork-intelligence", {
    method: "POST",
    body: formData,
    signal,
  });

  let json: {
    ok: boolean;
    data?: {
      elements: DetectedArtworkElement[];
      panels: DetectedPanel[];
      summary: ArtworkAnalysisSummary;
      modelUsed: string;
    };
    error?: { code?: string; message?: string };
  };

  try {
    json = (await response.json()) as typeof json;
  } catch {
    throw new Error(
      `Artwork intelligence API returned an invalid response (HTTP ${response.status}).`,
    );
  }

  if (!response.ok || !json.ok || !json.data) {
    throw new Error(
      json.error?.message ||
        `Artwork analysis failed (HTTP ${response.status}).`,
    );
  }

  // Stage 7: Mapping & validating results
  checkAborted();
  onProgress?.({
    stage: "map_validate",
    message: "Validating coordinates, panel groupings, and confidence flags...",
  });

  const analysis: StoredArtworkAnalysis = {
    analysisId,
    projectId: project.id,
    sourceAssetId: artworkAsset.id,
    sourceFileName: artworkAsset.fileName,
    sourceFileSize: artworkAsset.fileSize,
    sourceUploadedAt: artworkAsset.uploadedAt,
    analyzedAt: new Date().toISOString(),
    status: "completed",
    pageCount: processed.pageCount,
    pages: pageMetas,
    nativeTextBlocks: allNativeBlocks,
    ocrBlocks: allOcrBlocks,
    elements: json.data.elements,
    panels: json.data.panels,
    summary: json.data.summary,
    modelUsed: json.data.modelUsed,
  };

  // Stage 8: Persist to IndexedDB
  onProgress?.({
    stage: "persist_results",
    message: "Saving artwork intelligence results to local workspace...",
  });

  await artworkAnalysisStorage.saveAnalysis(analysis, renderedPageRecords);

  const hydratedPages: StoredRenderedPage[] = renderedPageRecords.map((p) => ({
    ...p,
    id: `${p.projectId}::${p.analysisId}::page::${p.pageNumber}`,
  }));

  return {
    analysis,
    renderedPages: hydratedPages,
  };
}
