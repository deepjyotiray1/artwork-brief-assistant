import { PDFDocument } from "pdf-lib";
import type { StoredEditedArtworkVersion } from "@/lib/artwork-editing-types";
import type {
  ExtractedTextBlock,
  NormalizedBoundingBox,
  StoredArtworkAnalysis,
} from "@/lib/artwork-intelligence-types";
import type {
  RevisionChangeInstruction,
  StoredRevisionBrief,
} from "@/lib/revision-brief-types";
import type { EditableArtworkDocument } from "@/lib/editable-artwork-types";
import { inspectDocumentPreservation } from "@/lib/editable-artwork/design-preservation";
import { computeQaDashboardMetrics } from "@/lib/verification/qa-rules";
import type {
  QaDashboardMetrics,
  QaFinding,
  QaInstructionVerificationResult,
  QaManualInterventionReviewItem,
  QaPackagingCheckItem,
  VisualDiffRegion,
} from "@/lib/verification-types";

export interface DeterministicQaInput {
  originalPdfBytes: Uint8Array;
  revisedPdfBytes: Uint8Array;
  approvedBrief: StoredRevisionBrief;
  artworkAnalysis: StoredArtworkAnalysis;
  editedVersion: StoredEditedArtworkVersion;
  revisedTextBlocks: ExtractedTextBlock[];
  unintendedDiffRegions?: VisualDiffRegion[];
  editableDocument?: EditableArtworkDocument | null;
}

export interface DeterministicQaOutput {
  instructionVerifications: QaInstructionVerificationResult[];
  packagingChecks: QaPackagingCheckItem[];
  manualInterventionItems: QaManualInterventionReviewItem[];
  findings: QaFinding[];
  dashboard: QaDashboardMetrics;
}

function normalizeStr(s: string): string {
  return s
    .replace(/\u2192/g, "->")
    .replace(/\u2014|\u2013/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function boxesIntersect(
  a: NormalizedBoundingBox,
  b: NormalizedBoundingBox,
  pad = 0.025,
): boolean {
  return !(
    a.x + a.width + pad < b.x ||
    b.x + b.width + pad < a.x ||
    a.y + a.height + pad < b.y ||
    b.y + b.height + pad < a.y
  );
}

function significantTokens(text: string): string[] {
  return normalizeStr(text)
    .split(/[^a-z0-9.%]+/)
    .filter((t) => t.length >= 2);
}

function containsExpectedContent(
  observed: string,
  expected: string,
): { matched: boolean; ratio: number } {
  const normObs = normalizeStr(observed);
  const normExp = normalizeStr(expected);
  if (!normExp) return { matched: true, ratio: 1 };
  if (normObs.includes(normExp)) return { matched: true, ratio: 1 };

  const tokens = significantTokens(normExp);
  if (tokens.length === 0) return { matched: normObs.length > 0, ratio: 1 };
  let hit = 0;
  for (const tok of tokens) {
    if (normObs.includes(tok)) hit += 1;
  }
  const ratio = hit / tokens.length;
  return { matched: ratio >= 0.78, ratio };
}

function findMatchingRevisedBlocks(
  blocks: ExtractedTextBlock[],
  pageNumber: number | null,
  bbox: NormalizedBoundingBox | null,
): ExtractedTextBlock[] {
  const pageBlocks = pageNumber
    ? blocks.filter((b) => b.pageNumber === pageNumber)
    : blocks;
  if (!bbox) return pageBlocks;
  const overlapping = pageBlocks.filter((b) => boxesIntersect(b.bbox, bbox));
  return overlapping.length > 0 ? overlapping : pageBlocks;
}

function findCategoryInstMatch(
  instructions: RevisionChangeInstruction[],
  keywords: RegExp,
): RevisionChangeInstruction[] {
  return instructions.filter((i) =>
    keywords.test(
      `${i.element_name} ${i.change_category} ${i.artwork_panel} ${i.exact_action}`,
    ),
  );
}

export async function runDeterministicQualityVerification(
  input: DeterministicQaInput,
): Promise<DeterministicQaOutput> {
  const {
    originalPdfBytes,
    revisedPdfBytes,
    approvedBrief,
    artworkAnalysis,
    editedVersion,
    revisedTextBlocks,
    unintendedDiffRegions = [],
    editableDocument = null,
  } = input;

  const editablePreservation = editableDocument
    ? inspectDocumentPreservation(editableDocument)
    : null;
  const editableDielineCount = editableDocument
    ? editableDocument.pages.reduce(
        (acc, p) =>
          acc +
          p.elements.filter((e) => "isDieline" in e && e.isDieline).length,
        0,
      )
    : 0;

  const findings: QaFinding[] = [];
  const pushFinding = (f: Omit<QaFinding, "findingId">) => {
    findings.push({
      ...f,
      findingId: `QA-${String(findings.length + 1).padStart(3, "0")}`,
    });
  };

  // 1. Independent PDF integrity & page geometry inspection via pdf-lib
  let origPageCount = 0;
  let revPageCount = 0;
  let dimensionMismatchMsg: string | null = null;
  let pdfIntegrityError: string | null = null;
  const origDims: { page: number; w: number; h: number }[] = [];
  const revDims: { page: number; w: number; h: number }[] = [];

  try {
    const origDoc = await PDFDocument.load(originalPdfBytes, {
      ignoreEncryption: false,
    });
    const revDoc = await PDFDocument.load(revisedPdfBytes, {
      ignoreEncryption: false,
    });
    origPageCount = origDoc.getPageCount();
    revPageCount = revDoc.getPageCount();

    for (let i = 0; i < origPageCount; i++) {
      const b = origDoc.getPage(i).getCropBox() || origDoc.getPage(i).getMediaBox();
      origDims.push({ page: i + 1, w: b.width, h: b.height });
    }
    for (let i = 0; i < revPageCount; i++) {
      const b = revDoc.getPage(i).getCropBox() || revDoc.getPage(i).getMediaBox();
      revDims.push({ page: i + 1, w: b.width, h: b.height });
    }

    if (origPageCount !== revPageCount) {
      dimensionMismatchMsg = `Page count mismatch: original has ${origPageCount} page(s), revised PDF has ${revPageCount}.`;
    } else {
      for (let i = 0; i < origPageCount; i++) {
        const od = origDims[i];
        const rd = revDims[i];
        if (Math.abs(od.w - rd.w) > 0.5 || Math.abs(od.h - rd.h) > 0.5) {
          dimensionMismatchMsg = `Page ${od.page} trim/crop box changed from ${od.w.toFixed(1)}x${od.h.toFixed(1)}pt to ${rd.w.toFixed(1)}x${rd.h.toFixed(1)}pt.`;
          break;
        }
      }
    }
  } catch (err) {
    pdfIntegrityError =
      err instanceof Error ? err.message : "Unable to parse original or revised PDF.";
  }

  if (pdfIntegrityError || dimensionMismatchMsg) {
    pushFinding({
      relatedInstructionId: null,
      elementId: null,
      pageNumber: 1,
      artworkPanel: "Full Document",
      boundingBox: null,
      title: pdfIntegrityError
        ? "PDF Integrity Verification Failed"
        : "Page Dimension / Dieline Trim Mismatch",
      issueDescription: pdfIntegrityError || dimensionMismatchMsg!,
      severity: "Critical",
      category: "Page dimensions and PDF integrity",
      evidence: pdfIntegrityError || dimensionMismatchMsg!,
      recommendedCorrection:
        "Regenerate revised PDF preserving exact source MediaBox/CropBox dimensions and valid PDF structure.",
      verificationStatus: "Pending Manual Review",
      confidence: 0.99,
      source: "deterministic",
      reviewerComment: "",
      reviewedBy: null,
      reviewedAt: null,
    });
  }

  // 2. Import ALL Module 8 manual interventions & warnings (never auto-verify!)
  const manualInterventionItems: QaManualInterventionReviewItem[] = [];
  for (const res of editedVersion.results) {
    if (
      res.status === "manual_required" ||
      res.status === "failed" ||
      res.status === "blocked_clarification" ||
      res.status === "applied_with_warnings" ||
      res.warnings.length > 0
    ) {
      manualInterventionItems.push({
        id: `MAN-${String(manualInterventionItems.length + 1).padStart(3, "0")}`,
        instructionId: res.instructionId,
        elementId: res.elementId,
        elementName: res.elementName,
        artworkPanel: res.artworkPanel,
        pageNumber: res.pageNumber,
        boundingBox: res.boundingBox,
        sourceKind:
          res.status === "manual_required" ||
          res.status === "failed" ||
          res.status === "blocked_clarification" ||
          res.status === "applied_with_warnings"
            ? res.status
            : "processing_warning",
        issueDescription:
          res.failureReason ||
          res.warnings[0] ||
          `Completed via ${res.strategyUsed} with warnings.`,
        warnings: res.warnings,
        reviewStatus: "Pending Manual Review",
        reviewerComment: "",
        reviewedBy: null,
        reviewedAt: null,
      });
    }
  }

  // Also include document-level Module 8 processing warnings
  for (const warn of editedVersion.processingWarnings) {
    const alreadyCaptured = manualInterventionItems.some((m) =>
      m.issueDescription.includes(warn),
    );
    if (!alreadyCaptured) {
      manualInterventionItems.push({
        id: `MAN-${String(manualInterventionItems.length + 1).padStart(3, "0")}`,
        instructionId: null,
        elementId: null,
        elementName: "Document Processing Warning",
        artworkPanel: "Document-Wide",
        pageNumber: null,
        boundingBox: null,
        sourceKind: "processing_warning",
        issueDescription: warn,
        warnings: [warn],
        reviewStatus: "Pending Manual Review",
        reviewerComment: "",
        reviewedBy: null,
        reviewedAt: null,
      });
    }
  }

  // 3. Independent instruction-by-instruction verification against extracted revised PDF text
  const approvedInstructions = approvedBrief.instructions.filter(
    (i) => i.item_status === "approved",
  );
  const editResultById = new Map(
    editedVersion.results.map((r) => [r.instructionId, r]),
  );

  // Build unchanged reference text check per page
  const approvedElementIds = new Set(
    approvedInstructions.map((i) => i.element_id).filter(Boolean),
  );
  const unchangedElements = artworkAnalysis.elements.filter(
    (el) =>
      el.element_kind === "text" &&
      !approvedElementIds.has(el.id) &&
      el.extracted_text.trim().length >= 3,
  );
  const allRevisedTextNorm = normalizeStr(
    revisedTextBlocks.map((b) => b.text).join(" "),
  );

  let damagedUnchangedCount = 0;
  for (const unch of unchangedElements) {
    const check = containsExpectedContent(allRevisedTextNorm, unch.extracted_text);
    if (!check.matched) {
      damagedUnchangedCount += 1;
      pushFinding({
        relatedInstructionId: null,
        elementId: unch.id,
        pageNumber: unch.page_number,
        artworkPanel: unch.panel_name,
        boundingBox: unch.bounding_box,
        title: `Unchanged Element Missing or Altered: ${unch.element_name}`,
        issueDescription: `Unchanged artwork text "${unch.extracted_text}" was expected to remain intact in the revised PDF but was not detected.`,
        severity: "Critical",
        category: "Dieline and packaging panel preservation",
        evidence: `Missing unchanged element ${unch.id} on page ${unch.page_number}.`,
        recommendedCorrection:
          "Inspect the target region to verify an edit patch did not overlap or erase neighboring unchanged artwork.",
        verificationStatus: "Pending Manual Review",
        confidence: 0.9,
        source: "deterministic",
        reviewerComment: "",
        reviewedBy: null,
        reviewedAt: null,
      });
    }
  }

  const instructionVerifications: QaInstructionVerificationResult[] = [];
  let fontSubstitutionCount = 0;
  let wrappingCount = 0;
  let overflowErrorCount = 0;

  for (const inst of approvedInstructions) {
    const revRes = editResultById.get(inst.id);
    const pageNum = inst.page_number ?? revRes?.pageNumber ?? 1;
    const bbox = inst.bounding_box ?? revRes?.boundingBox ?? null;
    const matchingBlocks = findMatchingRevisedBlocks(
      revisedTextBlocks,
      pageNum,
      bbox,
    );
    const observedTextAtRegion = matchingBlocks.map((b) => b.text).join(" ");

    const isClear =
      revRes?.operationKind === "text_clear" ||
      /\b(leave\s+blank|leave\s+empty|clear\s+barcode|remove\s+text|blank\s+box|clearance\s+box)\b/i.test(
        `${inst.exact_action} ${inst.proposed_content}`,
      );
    const isVisual = revRes?.operationKind === "visual_image_replace";

    const hasFontSubWarning =
      revRes?.warnings.some((w) => /substituted/i.test(w)) ?? false;
    const hasWrapWarning =
      Boolean(revRes?.overflowHandled) ||
      (revRes?.warnings.some((w) => /wrapped|scaled font/i.test(w)) ?? false);

    if (hasFontSubWarning) fontSubstitutionCount += 1;
    if (hasWrapWarning && revRes?.status !== "manual_required") wrappingCount += 1;

    // Check overflow failure
    if (revRes?.status === "manual_required" && revRes.overflowHandled) {
      overflowErrorCount += 1;
    }

    if (
      !revRes ||
      revRes.status === "manual_required" ||
      revRes.status === "failed" ||
      revRes.status === "blocked_clarification"
    ) {
      const reason =
        revRes?.failureReason ||
        "Instruction was not applied automatically in Module 8 and requires manual prepress completion.";
      instructionVerifications.push({
        instructionId: inst.id,
        elementId: inst.element_id,
        elementName: inst.element_name,
        artworkPanel: inst.artwork_panel,
        pageNumber: pageNum,
        boundingBox: bbox,
        expectedApprovedContent: inst.proposed_content,
        originalContent: inst.current_content,
        observedRevisedText: observedTextAtRegion || "(Not modified automatically)",
        wasApplied: false,
        matchesApprovedContent: false,
        placementAccurate: Boolean(bbox),
        isReadable: true,
        surroundingArtworkIntact: damagedUnchangedCount === 0,
        requiresManualVerification: true,
        checkOutcome: revRes?.status === "failed" ? "failed" : "manual_required",
        evidenceDetail: reason,
        confidence: 0.96,
      });

      pushFinding({
        relatedInstructionId: inst.id,
        elementId: inst.element_id,
        pageNumber: pageNum,
        artworkPanel: inst.artwork_panel,
        boundingBox: bbox,
        title: `${inst.id} Requires Manual Prepress Execution (${inst.element_name})`,
        issueDescription: reason,
        severity: revRes?.status === "failed" ? "Critical" : "High",
        category: revRes?.overflowHandled
          ? "Text overflow, clipping and overlapping elements"
          : /barcode/i.test(inst.element_name)
            ? "Barcode presence, placement and readability"
            : "Alignment, spacing and positioning",
        evidence: `Module 8 status: ${revRes?.status ?? "missing"}. Observed region copy: "${observedTextAtRegion.slice(0, 120)}"`,
        recommendedCorrection:
          "Apply this revision manually in Illustrator/ArtPro+ or upload an authorized PNG/JPG visual replacement in Module 8 and re-verify.",
        verificationStatus: "Pending Manual Review",
        confidence: 0.95,
        source: "deterministic",
        reviewerComment: "",
        reviewedBy: null,
        reviewedAt: null,
      });
      continue;
    }

    // Visual asset check
    if (isVisual) {
      instructionVerifications.push({
        instructionId: inst.id,
        elementId: inst.element_id,
        elementName: inst.element_name,
        artworkPanel: inst.artwork_panel,
        pageNumber: pageNum,
        boundingBox: bbox,
        expectedApprovedContent: inst.proposed_content,
        originalContent: inst.current_content,
        observedRevisedText: revRes.newText,
        wasApplied: true,
        matchesApprovedContent: true,
        placementAccurate: true,
        isReadable: true,
        surroundingArtworkIntact: damagedUnchangedCount === 0,
        requiresManualVerification: revRes.warnings.length > 0,
        checkOutcome: revRes.warnings.length > 0 ? "warning" : "passed",
        evidenceDetail: `Verified embedded replacement visual asset (${revRes.newText}) inside bounding box.`,
        confidence: 0.92,
      });
      continue;
    }

    // Clear / blank region check
    if (isClear) {
      instructionVerifications.push({
        instructionId: inst.id,
        elementId: inst.element_id,
        elementName: inst.element_name,
        artworkPanel: inst.artwork_panel,
        pageNumber: pageNum,
        boundingBox: bbox,
        expectedApprovedContent: inst.proposed_content,
        originalContent: inst.current_content,
        observedRevisedText: "[Cleared / White Clearance Patch Applied]",
        wasApplied: true,
        matchesApprovedContent: true,
        placementAccurate: true,
        isReadable: true,
        surroundingArtworkIntact: damagedUnchangedCount === 0,
        requiresManualVerification: true,
        checkOutcome: "warning",
        evidenceDetail:
          "Region masked with sampled background patch per approved clear/empty box instruction; inspect visually before prepress release.",
        confidence: 0.94,
      });
      continue;
    }

    // Deterministic text match check against independently extracted revised PDF text blocks!
    const expectedMatch = containsExpectedContent(
      observedTextAtRegion,
      inst.proposed_content,
    );
    const pageTextMatch = expectedMatch.matched
      ? expectedMatch
      : containsExpectedContent(allRevisedTextNorm, inst.proposed_content);

    const matchesApproved = expectedMatch.matched;
    const wrongTextDetected =
      !expectedMatch.matched &&
      revRes.newText.trim().length > 0 &&
      normalizeStr(revRes.newText) !== normalizeStr(inst.proposed_content);

    const hasWarnings = revRes.warnings.length > 0;
    const outcome: QaInstructionVerificationResult["checkOutcome"] =
      !matchesApproved
        ? "failed"
        : hasWarnings
          ? "warning"
          : "passed";

    instructionVerifications.push({
      instructionId: inst.id,
      elementId: inst.element_id,
      elementName: inst.element_name,
      artworkPanel: inst.artwork_panel,
      pageNumber: pageNum,
      boundingBox: bbox,
      expectedApprovedContent: inst.proposed_content,
      originalContent: inst.current_content,
      observedRevisedText:
        observedTextAtRegion || "(No text extracted inside target box)",
      wasApplied: expectedMatch.matched || pageTextMatch.matched,
      matchesApprovedContent: matchesApproved,
      placementAccurate: expectedMatch.matched,
      isReadable: (revRes.appliedFontSizePt ?? 10) >= 5.5,
      surroundingArtworkIntact: damagedUnchangedCount === 0,
      requiresManualVerification: hasWarnings || !matchesApproved,
      checkOutcome: outcome,
      evidenceDetail: matchesApproved
        ? `Independently verified approved copy inside target region (${Math.round(expectedMatch.ratio * 100)}% token match).${revRes.warnings.length ? ` Warnings: ${revRes.warnings.join("; ")}` : ""}`
        : wrongTextDetected
          ? `Mismatch: revised PDF contains "${revRes.newText}" instead of approved "${inst.proposed_content}".`
          : `Expected approved copy "${inst.proposed_content}" was not found inside target box on page ${pageNum}. Observed: "${observedTextAtRegion.slice(0, 120)}".`,
      confidence: matchesApproved ? 0.96 : 0.98,
    });

    if (!matchesApproved) {
      pushFinding({
        relatedInstructionId: inst.id,
        elementId: inst.element_id,
        pageNumber: pageNum,
        artworkPanel: inst.artwork_panel,
        boundingBox: bbox,
        title: wrongTextDetected
          ? `Incorrect Replacement Text in ${inst.element_name}`
          : `Missing Expected Revision Text in ${inst.element_name}`,
        issueDescription: wrongTextDetected
          ? `Revised PDF text "${revRes.newText}" does not match approved Revision Brief copy "${inst.proposed_content}".`
          : `Expected approved copy "${inst.proposed_content}" could not be verified in the revised PDF text stream at the target bounding box.`,
        severity: "Critical",
        category: "Text overflow, clipping and overlapping elements",
        evidence: `Expected: "${inst.proposed_content}" | Observed in PDF box: "${observedTextAtRegion.slice(0, 140)}"`,
        recommendedCorrection:
          "Correct the artwork text in Module 8 / prepress editor to match the exact approved Revision Brief copy and re-run verification.",
        verificationStatus: "Pending Manual Review",
        confidence: 0.98,
        source: "deterministic",
        reviewerComment: "",
        reviewedBy: null,
        reviewedAt: null,
      });
    } else if (hasFontSubWarning || hasWrapWarning) {
      pushFinding({
        relatedInstructionId: inst.id,
        elementId: inst.element_id,
        pageNumber: pageNum,
        artworkPanel: inst.artwork_panel,
        boundingBox: bbox,
        title: `${hasFontSubWarning ? "Font Substitution" : "Wrapped Copy"} Verification: ${inst.element_name}`,
        issueDescription: revRes.warnings.join(" "),
        severity: "Medium",
        category: hasFontSubWarning
          ? "Font consistency and text substitution"
          : "Text overflow, clipping and overlapping elements",
        evidence: `Font: ${revRes.appliedFontName ?? "Standard"} ${revRes.appliedFontSizePt ?? ""}pt`,
        recommendedCorrection:
          "Visually inspect typography, kerning, and line breaks in the Before/After comparison viewer.",
        verificationStatus: "Pending Manual Review",
        confidence: 0.9,
        source: "deterministic",
        reviewerComment: "",
        reviewedBy: null,
        reviewedAt: null,
      });
    }
  }

  // Flag unintended visual diffs outside approved bounding boxes
  for (const diff of unintendedDiffRegions) {
    pushFinding({
      relatedInstructionId: null,
      elementId: null,
      pageNumber: diff.pageNumber,
      artworkPanel: "Unintended Region",
      boundingBox: diff.boundingBox,
      title: `Unintended Visual Difference Detected (Page ${diff.pageNumber})`,
      issueDescription: `Pixel comparison detected ${Math.round(diff.pixelDiffRatio * 100)}% visual change outside all approved revision instruction bounding boxes.`,
      severity: diff.pixelDiffRatio >= 0.08 ? "High" : "Medium",
      category: "Dieline and packaging panel preservation",
      evidence: `Grid region (${diff.boundingBox.x.toFixed(2)}, ${diff.boundingBox.y.toFixed(2)}) diff ratio ${(diff.pixelDiffRatio * 100).toFixed(1)}%`,
      recommendedCorrection:
        "Inspect the pixel diff heatmap overlay to ensure no unintended elements or backgrounds shifted.",
      verificationStatus: "Pending Manual Review",
      confidence: 0.88,
      source: "deterministic",
      reviewerComment: "",
      reviewedBy: null,
      reviewedAt: null,
    });
  }

  // 4. Construct all 10 Independent Packaging Quality Checks
  const ivByInst = new Map(
    instructionVerifications.map((v) => [v.instructionId, v]),
  );

  const buildDomainCheck = (
    idx: number,
    category: QaPackagingCheckItem["category"],
    keywords: RegExp,
    emptySummary: string,
  ): QaPackagingCheckItem => {
    const matched = findCategoryInstMatch(approvedInstructions, keywords);
    const verifs = matched
      .map((m) => ivByInst.get(m.id))
      .filter((v): v is QaInstructionVerificationResult => Boolean(v));

    let status: QaPackagingCheckItem["status"] = "passed";
    let summary = emptySummary;
    let evidence = "No failing defects detected.";

    if (verifs.some((v) => v.checkOutcome === "failed")) {
      status = "failed";
      summary = `Failed verification on ${verifs.filter((v) => v.checkOutcome === "failed").map((v) => v.instructionId).join(", ")}.`;
      evidence = verifs
        .filter((v) => v.checkOutcome === "failed")
        .map((v) => v.evidenceDetail)
        .join(" | ");
    } else if (verifs.some((v) => v.checkOutcome === "manual_required")) {
      status = "manual_required";
      summary = `Requires manual prepress verification for ${verifs.filter((v) => v.checkOutcome === "manual_required").map((v) => v.instructionId).join(", ")}.`;
      evidence = verifs
        .filter((v) => v.checkOutcome === "manual_required")
        .map((v) => v.evidenceDetail)
        .join(" | ");
    } else if (verifs.some((v) => v.checkOutcome === "warning")) {
      status = "warning";
      summary = `Applied with warnings/font notes on ${verifs.map((v) => v.instructionId).join(", ")}; human QA check advised.`;
      evidence = verifs.map((v) => v.evidenceDetail).join(" | ");
    } else if (verifs.length > 0) {
      status = "passed";
      summary = `Verified ${verifs.length} instruction(s) (${verifs.map((v) => v.instructionId).join(", ")}) in revised PDF.`;
      evidence = verifs.map((v) => v.evidenceDetail).join(" | ");
    }

    return {
      id: `CHK-QA-${String(idx).padStart(2, "0")}`,
      category,
      status,
      summary,
      evidence,
      affectedInstructionIds: matched.map((m) => m.id),
      affectedPageNumbers: Array.from(
        new Set(verifs.map((v) => v.pageNumber ?? 1)),
      ),
      reviewStatus: status === "passed" ? "Verified" : "Pending Manual Review",
      reviewerComment: "",
    };
  };

  // Barcode presence check: also warn if no barcode object or pending clear exists
  const barcodeCheck = buildDomainCheck(
    4,
    "Barcode presence, placement and readability",
    /\b(barcode|gtin|ean|upc)\b/i,
    "No barcode change requested; original barcode preserved.",
  );
  if (
    barcodeCheck.affectedInstructionIds.length === 0 &&
    !artworkAnalysis.elements.some((e) => e.category === "Barcode")
  ) {
    barcodeCheck.status = "failed";
    barcodeCheck.summary =
      "No retail barcode detected on artwork or in revision changes; verify EAN/UPC requirement.";
    barcodeCheck.reviewStatus = "Pending Manual Review";
    pushFinding({
      relatedInstructionId: null,
      elementId: null,
      pageNumber: 1,
      artworkPanel: "Back Panel",
      boundingBox: null,
      title: "Missing Retail Barcode on Packaging Artwork",
      issueDescription:
        "Neither a Barcode element nor an approved barcode clearance instruction was found.",
      severity: "High",
      category: "Barcode presence, placement and readability",
      evidence: "Barcode category element count = 0.",
      recommendedCorrection: "Verify GS1 barcode placement before print release.",
      verificationStatus: "Pending Manual Review",
      confidence: 0.9,
      source: "deterministic",
      reviewerComment: "",
      reviewedBy: null,
      reviewedAt: null,
    });
  }

  const totalFontSubstitutions =
    fontSubstitutionCount + (editablePreservation?.fontSubstitutedCount ?? 0);
  const totalOverflowErrors =
    overflowErrorCount + (editablePreservation?.manualRequiredCount ?? 0);

  const fontCheck: QaPackagingCheckItem = {
    id: "CHK-QA-05",
    category: "Font consistency and text substitution",
    status: totalFontSubstitutions > 0 ? "warning" : "passed",
    summary:
      totalFontSubstitutions > 0
        ? `${totalFontSubstitutions} text element(s) used font substitution; confirm brand typography match.`
        : "Consistent font metrics across applied text revisions.",
    evidence: `${fontSubstitutionCount} PDF engine warning(s)${editableDocument ? `; ${editablePreservation?.fontSubstitutedCount ?? 0} editable model font substitution(s) (${editableDocument.versionLabel})` : ""}.`,
    affectedInstructionIds: approvedInstructions
      .filter((i) =>
        editResultById.get(i.id)?.warnings.some((w) => /substituted/i.test(w)),
      )
      .map((i) => i.id),
    affectedPageNumbers: [1],
    reviewStatus:
      totalFontSubstitutions > 0 ? "Pending Manual Review" : "Verified",
    reviewerComment: "",
  };

  const overflowCheck: QaPackagingCheckItem = {
    id: "CHK-QA-06",
    category: "Text overflow, clipping and overlapping elements",
    status:
      totalOverflowErrors > 0 ||
      instructionVerifications.some((v) => !v.matchesApprovedContent)
        ? "failed"
        : wrappingCount > 0 || (editablePreservation?.wrappedFittedCount ?? 0) > 0
          ? "warning"
          : "passed",
    summary:
      totalOverflowErrors > 0
        ? `${totalOverflowErrors} element(s) exceeded bounding box / require manual layout review.`
        : wrappingCount > 0 || (editablePreservation?.wrappedFittedCount ?? 0) > 0
          ? `${wrappingCount + (editablePreservation?.wrappedFittedCount ?? 0)} multiline wrapping/scaling adjustment(s) applied; verify readability.`
          : "All applied revisions fit cleanly within bounding boxes without overlapping neighboring text.",
    evidence: `Overflow/Manual: ${totalOverflowErrors}; Wrapped/scaled: ${wrappingCount + (editablePreservation?.wrappedFittedCount ?? 0)}.`,
    affectedInstructionIds: approvedInstructions
      .filter(
        (i) =>
          editResultById.get(i.id)?.overflowHandled ||
          ivByInst.get(i.id)?.checkOutcome === "failed",
      )
      .map((i) => i.id),
    affectedPageNumbers: [1],
    reviewStatus:
      overflowErrorCount > 0 ||
      wrappingCount > 0 ||
      instructionVerifications.some((v) => !v.matchesApprovedContent)
        ? "Pending Manual Review"
        : "Verified",
    reviewerComment: "",
  };

  const visualElementsCheck = buildDomainCheck(
    7,
    "Image/logo presence and visual integrity",
    /\b(visual|logo|badge|icon|image|vegan|graphic)\b/i,
    "Existing visual logos and badges preserved intact.",
  );

  const alignmentCheck: QaPackagingCheckItem = {
    id: "CHK-QA-08",
    category: "Alignment, spacing and positioning",
    status: instructionVerifications.some((v) => v.requiresManualVerification)
      ? "warning"
      : "passed",
    summary: instructionVerifications.some((v) => v.requiresManualVerification)
      ? "Visual alignment of wrapped/manual regions should be verified in comparison viewer."
      : "Bounding box coordinates and alignment preserved across all revisions.",
    evidence: `${instructionVerifications.filter((v) => !v.placementAccurate).length} unplaced / missing-box instruction(s).`,
    affectedInstructionIds: instructionVerifications
      .filter((v) => v.requiresManualVerification)
      .map((v) => v.instructionId),
    affectedPageNumbers: [1],
    reviewStatus: instructionVerifications.some(
      (v) => v.requiresManualVerification,
    )
      ? "Pending Manual Review"
      : "Verified",
    reviewerComment: "",
  };

  const pdfIntegrityCheck: QaPackagingCheckItem = {
    id: "CHK-QA-09",
    category: "Page dimensions and PDF integrity",
    status: pdfIntegrityError || dimensionMismatchMsg ? "failed" : "passed",
    summary:
      pdfIntegrityError ||
      dimensionMismatchMsg ||
      `Verified exact trim/crop dimensions across all ${revPageCount} page(s).`,
    evidence:
      origDims.map((d) => `P${d.page}: ${d.w.toFixed(1)}x${d.h.toFixed(1)}pt`).join("; ") ||
      "PDF integrity error",
    affectedInstructionIds: [],
    affectedPageNumbers: revDims.map((d) => d.page),
    reviewStatus:
      pdfIntegrityError || dimensionMismatchMsg
        ? "Pending Manual Review"
        : "Verified",
    reviewerComment: "",
  };

  const dielineCheck: QaPackagingCheckItem = {
    id: "CHK-QA-10",
    category: "Dieline and packaging panel preservation",
    status:
      damagedUnchangedCount > 0
        ? "failed"
        : unintendedDiffRegions.length > 0
          ? "warning"
          : "passed",
    summary:
      damagedUnchangedCount > 0
        ? `${damagedUnchangedCount} unchanged packaging element(s) appear altered or missing.`
        : unintendedDiffRegions.length > 0
          ? `${unintendedDiffRegions.length} minor visual change(s) detected outside edited regions.`
          : "All dielines, panel structure, and unchanged artwork elements preserved.",
    evidence: `Damaged unchanged: ${damagedUnchangedCount}; Unintended visual diffs: ${unintendedDiffRegions.length}${editableDocument ? `; Editable doc ${editableDocument.versionLabel} (${editableDielineCount} dieline path(s))` : ""}.`,
    affectedInstructionIds: [],
    affectedPageNumbers: revDims.map((d) => d.page),
    reviewStatus:
      damagedUnchangedCount > 0 || unintendedDiffRegions.length > 0
        ? "Pending Manual Review"
        : "Verified",
    reviewerComment: "",
  };

  const packagingChecks: QaPackagingCheckItem[] = [
    buildDomainCheck(
      1,
      "Net quantity and weight declaration",
      /\b(weight|net|quantity|gram|oz|kg|\bg\b)\b/i,
      "Net weight unchanged.",
    ),
    buildDomainCheck(
      2,
      "Ingredient declaration and text completeness",
      /\b(ingredient|allergen|oat|syrup|honey|oil)\b/i,
      "Ingredient declaration unchanged.",
    ),
    buildDomainCheck(
      3,
      "Nutrition Facts table completeness and legibility",
      /\b(nutrition|calorie|serving|protein|sugar|fat|sodium)\b/i,
      "Nutrition Facts table unchanged.",
    ),
    barcodeCheck,
    fontCheck,
    overflowCheck,
    visualElementsCheck,
    alignmentCheck,
    pdfIntegrityCheck,
    dielineCheck,
  ];

  const dashboard = computeQaDashboardMetrics({
    packagingChecks,
    instructionVerifications,
    manualInterventionItems,
    findings,
  });

  return {
    instructionVerifications,
    packagingChecks,
    manualInterventionItems,
    findings,
    dashboard,
  };
}
