"use client";

import { artworkAnalysisStorage } from "@/lib/analysis-storage";
import { assetStorage, isChangeRequestComplete } from "@/lib/asset-storage";
import {
  changeImpactStorage,
  hashTextSimple,
} from "@/lib/change-impact-storage";
import type {
  ChangeImpactFinding,
  ChangeImpactSourceFingerprint,
  ChangeImpactSummary,
  ImpactConflict,
  ImpactMissingInfo,
  ParsedChangeRequestItem,
  StoredChangeImpactAnalysis,
} from "@/lib/change-impact-types";
import type { RevisionProject } from "@/lib/projects";
import {
  parseSpecificationAsset,
  resolveChangeRequestText,
} from "@/lib/spec-parser";

export type ChangeImpactRunStage =
  | "load_inputs"
  | "parse_spec"
  | "parse_request"
  | "ai_reasoning"
  | "persist";

export interface ChangeImpactProgress {
  stage: ChangeImpactRunStage;
  message: string;
}

export async function buildCurrentImpactFingerprint(
  projectId: string,
): Promise<{
  ready: boolean;
  missingReasons: string[];
  fingerprint: ChangeImpactSourceFingerprint | null;
}> {
  const inputs = await assetStorage.getProjectInputs(projectId);
  const loadedArtwork = await artworkAnalysisStorage.loadForProject(
    projectId,
    inputs.artworkAsset,
  );

  const missingReasons: string[] = [];
  if (!inputs.artworkAsset) {
    missingReasons.push("Original Packaging Artwork PDF is missing.");
  }
  if (
    !loadedArtwork.analysis ||
    loadedArtwork.analysis.status !== "completed" ||
    loadedArtwork.isOutdated
  ) {
    missingReasons.push(
      "AI Artwork Intelligence (Stage 3) must be completed for the current PDF.",
    );
  }
  if (!inputs.specificationAsset) {
    missingReasons.push("Product Specification (Excel/PDF) is missing.");
  }
  if (
    !isChangeRequestComplete(
      inputs.changeRequestFile,
      inputs.changeRequestState,
    )
  ) {
    missingReasons.push("Product Team Change Request is missing.");
  }

  if (
    missingReasons.length > 0 ||
    !inputs.artworkAsset ||
    !inputs.specificationAsset ||
    !loadedArtwork.analysis
  ) {
    return { ready: false, missingReasons, fingerprint: null };
  }

  const crText = await resolveChangeRequestText({
    pastedText: inputs.changeRequestState.pastedText,
    primarySource: inputs.changeRequestState.primarySource,
    emailFile: inputs.changeRequestFile,
  });

  if (!crText.trim()) {
    return {
      ready: false,
      missingReasons: ["Change request text is empty."],
      fingerprint: null,
    };
  }

  return {
    ready: true,
    missingReasons: [],
    fingerprint: {
      artworkAnalysisId: loadedArtwork.analysis.analysisId,
      artworkUploadedAt: inputs.artworkAsset.uploadedAt,
      specificationFileName: inputs.specificationAsset.fileName,
      specificationUploadedAt: inputs.specificationAsset.uploadedAt,
      changeRequestUpdatedAt: inputs.changeRequestState.updatedAt,
      changeRequestPrimarySource: inputs.changeRequestState.primarySource,
      changeRequestTextHash: hashTextSimple(crText),
    },
  };
}

export async function runProjectChangeImpactAnalysis(params: {
  project: RevisionProject;
  signal?: AbortSignal;
  onProgress?: (ev: ChangeImpactProgress) => void;
}): Promise<StoredChangeImpactAnalysis> {
  const { project, signal, onProgress } = params;

  const checkAborted = () => {
    if (signal?.aborted) {
      throw new DOMException(
        "Change impact analysis cancelled.",
        "AbortError",
      );
    }
  };

  checkAborted();
  onProgress?.({
    stage: "load_inputs",
    message: "Loading artwork detections, specification, and change request...",
  });

  const inputs = await assetStorage.getProjectInputs(project.id);
  const loadedArtwork = await artworkAnalysisStorage.loadForProject(
    project.id,
    inputs.artworkAsset,
  );

  if (
    !inputs.artworkAsset ||
    !loadedArtwork.analysis ||
    loadedArtwork.isOutdated ||
    loadedArtwork.analysis.status !== "completed"
  ) {
    throw new Error(
      "Complete AI Artwork Intelligence (Stage 3) for the current PDF before running Change Impact Analysis.",
    );
  }
  if (!inputs.specificationAsset) {
    throw new Error(
      "Upload a Product Specification (Excel/PDF) in Stage 2 before running Change Impact Analysis.",
    );
  }

  checkAborted();
  onProgress?.({
    stage: "parse_spec",
    message: `Extracting structured rows from ${inputs.specificationAsset.fileName}...`,
  });
  const specificationSummary = await parseSpecificationAsset(
    inputs.specificationAsset,
  );

  checkAborted();
  onProgress?.({
    stage: "parse_request",
    message: "Preparing product team change request instructions...",
  });
  const changeRequestText = await resolveChangeRequestText({
    pastedText: inputs.changeRequestState.pastedText,
    primarySource: inputs.changeRequestState.primarySource,
    emailFile: inputs.changeRequestFile,
  });

  if (!changeRequestText.trim()) {
    throw new Error(
      "No change request instructions found. Enter or upload the change request in Stage 2.",
    );
  }

  const fingerprint: ChangeImpactSourceFingerprint = {
    artworkAnalysisId: loadedArtwork.analysis.analysisId,
    artworkUploadedAt: inputs.artworkAsset.uploadedAt,
    specificationFileName: inputs.specificationAsset.fileName,
    specificationUploadedAt: inputs.specificationAsset.uploadedAt,
    changeRequestUpdatedAt: inputs.changeRequestState.updatedAt,
    changeRequestPrimarySource: inputs.changeRequestState.primarySource,
    changeRequestTextHash: hashTextSimple(changeRequestText),
  };

  checkAborted();
  onProgress?.({
    stage: "ai_reasoning",
    message:
      "Running Gemini dependency reasoning across artwork, specification & email...",
  });

  const response = await fetch("/api/change-impact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      projectId: project.id,
      productName: project.productName,
      sku: project.sku,
      targetMarket: project.targetMarket,
      changeRequestText,
      artworkElements: loadedArtwork.analysis.elements.map((el) => ({
        id: el.id,
        element_name: el.element_name,
        category: el.category,
        element_kind: el.element_kind,
        extracted_text: el.extracted_text,
        normalized_text: el.normalized_text,
        page_number: el.page_number,
        bounding_box: el.bounding_box,
        coordinate_source: el.coordinate_source,
        confidence: el.confidence,
        extraction_method: el.extraction_method,
        panel_name: el.panel_name,
        visual_description: el.visual_description,
      })),
      specification: specificationSummary,
    }),
  });

  let json: {
    ok: boolean;
    data?: {
      parsedRequests: ParsedChangeRequestItem[];
      findings: ChangeImpactFinding[];
      conflicts: ImpactConflict[];
      missingInfo: ImpactMissingInfo[];
      summary: ChangeImpactSummary;
      modelUsed: string;
    };
    error?: { code?: string; message?: string };
  };

  try {
    json = (await response.json()) as typeof json;
  } catch {
    throw new Error(
      `Change impact API returned an invalid response (HTTP ${response.status}).`,
    );
  }

  if (!response.ok || !json.ok || !json.data) {
    throw new Error(
      json.error?.message ||
        `Change impact analysis failed (HTTP ${response.status}).`,
    );
  }

  checkAborted();
  onProgress?.({
    stage: "persist",
    message: "Saving change impact findings & dependency links...",
  });

  const stored: StoredChangeImpactAnalysis = {
    impactId: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    projectId: project.id,
    fingerprint,
    analyzedAt: new Date().toISOString(),
    status: "completed",
    parsedRequests: json.data.parsedRequests,
    findings: json.data.findings,
    conflicts: json.data.conflicts,
    missingInfo: json.data.missingInfo,
    specificationSummary,
    changeRequestTextUsed: changeRequestText,
    summary: json.data.summary,
    modelUsed: json.data.modelUsed,
  };

  await changeImpactStorage.saveAnalysis(stored);
  return stored;
}
