import assert from "node:assert/strict";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import type {
  StoredArtworkAnalysis,
} from "@/lib/artwork-intelligence-types";
import { applyRevisionBriefToPdf } from "@/lib/pdf-editor";
import { buildEditableArtworkDocument } from "@/lib/pdf-to-editable";
import {
  alignElementsOnPage,
  bumpDocumentVersion,
  createEditorHistory,
  createNewShapeElement,
  createNewTextElement,
  deleteElementsOnPage,
  duplicateElementsOnPage,
  getEditablePage,
  groupElementsOnPage,
  moveElementsOnPage,
  pushEditorHistory,
  redoEditorHistory,
  resizeElementOnPage,
  undoEditorHistory,
  ungroupElementOnPage,
  updateElementOnPage,
} from "@/lib/editable-artwork/editor-operations";
import {
  applyTextReplacementWithPreservation,
  inspectDocumentPreservation,
} from "@/lib/editable-artwork/design-preservation";
import {
  exportEditableArtworkToJson,
  exportEditableArtworkToPdf,
  exportEditableArtworkToSvg,
} from "@/lib/editable-artwork/export-engine";
import {
  applyEditableAiOperations,
} from "@/lib/editable-artwork/ai-edit-executor";
import { EditableArtworkDocumentSchema } from "@/lib/editable-artwork-schemas";
import type {
  EditableImageElement,
  EditableShapeElement,
  EditableTextElement,
} from "@/lib/editable-artwork-types";
import { runDeterministicQualityVerification } from "@/lib/verification/deterministic-qa";
import type { StoredRevisionBrief } from "@/lib/revision-brief-types";
import type { StoredEditedArtworkVersion } from "@/lib/artwork-editing-types";

// 1x1 PNG pixel fixture for image asset / scanned page background tests
const SAMPLE_PNG_BYTES = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQz0AEwDiqAgBZCgT+xJ4+VwAAAABJRU5ErkJggg==",
    "base64",
  ),
);

function buildMockAnalysis(projectId: string): StoredArtworkAnalysis {
  return {
    analysisId: "ana-test-1",
    projectId,
    sourceAssetId: "asset-pdf-1",
    sourceFileName: "berry-crunch-original.pdf",
    sourceFileSize: 12000,
    sourceUploadedAt: "2026-12-01T10:00:00Z",
    analyzedAt: "2026-12-01T10:05:00Z",
    status: "completed",
    pageCount: 1,
    pages: [
      {
        pageNumber: 1,
        widthPt: 600,
        heightPt: 800,
        imageWidthPx: 1200,
        imageHeightPx: 1600,
        nativeTextCount: 2,
        ocrTextCount: 0,
        imageObjectCount: 0,
        vectorOpCount: 2,
        ocrUsed: false,
      },
    ],
    nativeTextBlocks: [],
    ocrBlocks: [],
    elements: [
      {
        id: "EL-NETWT",
        element_name: "Net Weight Declaration",
        category: "Product Identity",
        element_kind: "text",
        extracted_text: "Net Weight 480g",
        normalized_text: "net weight 480g",
        page_number: 1,
        bounding_box: { x: 0.1, y: 0.2, width: 0.3, height: 0.06 },
        coordinate_source: "PDF_TEXT",
        confidence: 0.99,
        extraction_method: "PDF_TEXT",
        panel_name: "Front Panel",
        visual_description: "Bold net weight declaration",
        evidence: "Native text span",
        review_required: false,
        has_conflict: false,
        matched_source_ids: ["TXT-P1-001"],
        human_status: "confirmed",
      },
      {
        id: "EL-BARCODE",
        element_name: "Retail EAN-13 Barcode",
        category: "Barcode",
        element_kind: "visual",
        extracted_text: "5012345678900",
        normalized_text: "5012345678900",
        page_number: 1,
        bounding_box: { x: 0.6, y: 0.75, width: 0.25, height: 0.12 },
        coordinate_source: "PDF_TEXT",
        confidence: 0.97,
        extraction_method: "PDF_TEXT",
        panel_name: "Back Panel",
        visual_description: "Retail EAN barcode",
        evidence: "Barcode text",
        review_required: false,
        has_conflict: false,
        matched_source_ids: ["TXT-P1-002"],
        human_status: "confirmed",
      },
    ],
    panels: [],
    summary: {
      overview: "Test pack analysis",
      total_elements: 2,
      text_elements: 1,
      visual_elements: 1,
      detected_panels: ["Front Panel", "Back Panel"],
      ocr_elements: 0,
      review_required_count: 0,
    },
    modelUsed: "test-mock",
  };
}

function buildApprovedBrief(projectId: string): StoredRevisionBrief {
  return {
    revisionId: "rev-test-1",
    projectId,
    versionNumber: 1,
    versionLabel: "v1.0",
    previousRevisionId: null,
    overallStatus: "Approved",
    isOutdated: false,
    sourceFingerprint: {
      artworkAnalysisId: "ana-test-1",
      changeImpactId: "imp-test-1",
      changeImpactAnalyzedAt: "2026-12-01T10:06:00Z",
      clarificationsId: "clr-test-1",
      clarificationAnsweredCount: 1,
      clarificationUnresolvedCount: 0,
    },
    overview: {
      project_name: "Q2 Sweetener & Weight Refresh",
      product_name: "Berry Crunch Granola",
      sku: "SC-BCG-350",
      target_market: "United States (US)",
      current_version: "v2.4",
      proposed_version: "v2.5",
      revision_date: "2026-12-01",
      revision_summary: "Update Berry Crunch net weight to 600g.",
      reason_for_revision: "Weight upsize",
      executive_summary: "Net weight change approved",
    },
    instructions: [
      {
        id: "REV-CHG-001",
        element_id: "EL-NETWT",
        element_name: "Net Weight Declaration",
        artwork_panel: "Front Panel",
        page_number: 1,
        bounding_box: { x: 0.1, y: 0.2, width: 0.3, height: 0.06 },
        current_content: "Net Weight 480g",
        proposed_content: "Net Weight 600g",
        original_ai_proposed_content: "Net Weight 600g",
        exact_action: "Replace Net Weight 480g with Net Weight 600g",
        change_category: "Text",
        instruction_source: "Email Request",
        supporting_evidence: "Upsize pouch to 600g",
        related_finding_id: "IMP-001",
        related_clarification_ids: [],
        confidence: 0.99,
        human_verification_status: "verified",
        item_status: "approved",
        reviewer_comment: "",
        reviewed_by: "Regulatory Lead",
        reviewed_at: "2026-12-01T10:15:00Z",
        change_history: [],
        is_blocked_or_unresolved: false,
      },
    ],
    panel_groups: [],
    downstream_dependencies: [],
    unresolved_items: [],
    checklist: [],
    approvalRecord: {
      reviewer_name: "Regulatory Lead",
      approved_by: "Regulatory Lead",
      approved_at: "2026-12-01T10:15:00Z",
      approval_note: "Approved",
      decision_history: [],
    },
    modelUsed: "test-mock",
    createdAt: "2026-12-01T10:10:00Z",
    updatedAt: "2026-12-01T10:15:00Z",
  };
}

async function runTests() {
  let passed = 0;
  const check = (name: string, fn: () => void | Promise<void>) =>
    Promise.resolve(fn()).then(() => {
      passed += 1;
      console.log(`PASS [${passed}]: ${name}`);
    });

  // Create real sample original PDF in memory via pdf-lib (immutability baseline)
  const samplePdf = await PDFDocument.create();
  const sampleFont = await samplePdf.embedFont(StandardFonts.HelveticaBold);
  const samplePage = samplePdf.addPage([600, 800]);
  samplePage.drawText("Net Weight 480g", {
    x: 60,
    y: 620,
    size: 16,
    font: sampleFont,
    color: rgb(0.1, 0.1, 0.1),
  });
  const originalPdfBytes = await samplePdf.save();
  const originalSnapshotHex = Buffer.from(originalPdfBytes).toString("hex");

  const projectId = "proj-berry-crunch-q2";
  const m3Analysis = buildMockAnalysis(projectId);
  const brief = buildApprovedBrief(projectId);

  // Test 1: Native-text PDF conversion + Module 3 linkage + Design Snapshot
  let nativeDoc = buildEditableArtworkDocument({
    documentId: "eddoc-native-1",
    projectId,
    title: "Berry Crunch Granola",
    sku: "SC-BCG-350",
    originalPdfAssetId: "asset-pdf-1",
    originalPdfFileName: "berry-crunch.pdf",
    originalPdfUploadedAt: "2026-12-01T10:00:00Z",
    module3Analysis: m3Analysis,
    pages: [
      {
        pageNumber: 1,
        widthPt: 600,
        heightPt: 800,
        nativeTextBlocks: [
          {
            id: "TXT-P1-001",
            pageNumber: 1,
            text: "Net Weight 480g",
            normalizedText: "Net Weight 480g",
            bbox: { x: 0.1, y: 0.2, width: 0.3, height: 0.06 },
            method: "PDF_TEXT",
            confidence: 0.99,
            fontFamily: "ABCDEE+BrandDisplay-Bold",
            fontSizePt: 16,
            textColor: "#1E293B",
            backgroundPatchColor: "#FFFFFF",
          },
          {
            id: "TXT-P1-002",
            pageNumber: 1,
            text: "5012345678900",
            normalizedText: "5012345678900",
            bbox: { x: 0.6, y: 0.75, width: 0.25, height: 0.12 },
            method: "PDF_TEXT",
            confidence: 0.99,
            fontFamily: "Helvetica",
            fontSizePt: 12,
            textColor: "#000000",
          },
        ],
        vectorPaths: [
          {
            id: "VEC-P1-001",
            pageNumber: 1,
            d: "M 10 10 L 590 10 L 590 790 L 10 790 Z",
            x: 10,
            y: 10,
            width: 580,
            height: 780,
            fillColor: "none",
            fillOpacity: 0,
            strokeColor: "#EC008C",
            strokeWidth: 1,
            isDieline: true,
          },
        ],
      },
    ],
  });

  await check("1. Native-text PDF conversion & Module 3 linking", () => {
    EditableArtworkDocumentSchema.parse(nativeDoc);
    assert.equal(nativeDoc.conversionState, "fully_editable");
    const txt = nativeDoc.pages[0].elements.find(
      (e) => e.id === "TXT-P1-001",
    ) as EditableTextElement;
    assert.ok(txt);
    assert.equal(txt.sourceRef?.module3ElementId, "EL-NETWT");
    assert.equal(txt.originalStyleSnapshot?.fontSizePt, 16);
    assert.equal(txt.fontWeight, "700");
    assert.equal(txt.fontSubstitutionFlag, true);
  });

  // Test 2: Multi-page & Scanned PDF & Unsupported Elements handling
  await check("2-4 & 20. Multi-page, Scanned PDF & Unsupported shading handling", () => {
    const mixedDoc = buildEditableArtworkDocument({
      documentId: "eddoc-multi-1",
      projectId,
      title: "Multi Page Pack",
      sku: "MP-001",
      originalPdfAssetId: "asset-mp",
      originalPdfFileName: "multi.pdf",
      originalPdfUploadedAt: "2026-12-01T10:00:00Z",
      pages: [
        {
          pageNumber: 1,
          widthPt: 600,
          heightPt: 800,
          nativeTextBlocks: [],
          ocrBlocks: [
            {
              id: "OCR-P1-001",
              pageNumber: 1,
              text: "Organic Oats",
              normalizedText: "Organic Oats",
              bbox: { x: 0.1, y: 0.3, width: 0.4, height: 0.08 },
              method: "OCR",
              confidence: 0.85,
            },
          ],
          preservedBackgroundAssetId: "asset-bg-p1",
          unsupportedOpCount: 2,
        },
        {
          pageNumber: 2,
          widthPt: 400,
          heightPt: 500,
          nativeTextBlocks: [
            {
              id: "TXT-P2-001",
              pageNumber: 2,
              text: "Back Panel Copy",
              normalizedText: "Back Panel Copy",
              bbox: { x: 0.1, y: 0.1, width: 0.4, height: 0.05 },
              method: "PDF_TEXT",
              confidence: 0.99,
            },
          ],
          imageObjects: [
            {
              id: "IMG-P2-UNEX",
              pageNumber: 2,
              objectName: "Im0",
              x: 50,
              y: 120,
              width: 100,
              height: 100,
            },
          ],
        },
      ],
    });
    assert.equal(mixedDoc.pages.length, 2);
    assert.equal(
      mixedDoc.pages[0].conversionState,
      "manual_reconstruction_required",
    );
    assert.equal(mixedDoc.pages[0].backgroundMode, "preserved_raster");
    const ocrOverlay = mixedDoc.pages[0].elements.find(
      (e) => e.id === "OVR-OCR-P1-001",
    ) as EditableTextElement;
    assert.equal(ocrOverlay.isOverlayOnScanned, true);
    assert.equal(mixedDoc.pages[0].unsupportedRegions.length, 1);
    assert.equal(mixedDoc.pages[1].conversionState, "partially_editable");
    assert.ok(
      mixedDoc.pages[1].elements.some((e) => e.type === "imported_pdf"),
    );
  });

  // Test 5-11: Editor operations (Select, Move, Resize, Shape, Image Replace, Undo/Redo, Layer Lock)
  let stack = createEditorHistory(nativeDoc);
  await check("5-11. Editor operations, Text Preservation, Undo/Redo, Lock & Group", () => {
    // Design Preservation text replacement
    const target = getEditablePage(stack.present, 1).elements.find(
      (e) => e.id === "TXT-P1-001",
    ) as EditableTextElement;
    const preserved = applyTextReplacementWithPreservation({
      element: target,
      newContent: "Net Weight 600g (Family Size)",
      page: getEditablePage(stack.present, 1),
      brandFonts: stack.present.brandFonts,
      preserveOriginalStyle: true,
    });
    assert.equal(preserved.updatedElement.textColor, "#1E293B");
    assert.equal(preserved.updatedElement.content, "Net Weight 600g (Family Size)");

    const d1 = updateElementOnPage(stack.present, 1, "TXT-P1-001", () => preserved.updatedElement);
    stack = pushEditorHistory(stack, d1);

    // Add Shape & Modify Fill
    const shapeRes = createNewShapeElement(stack.present, 1, "rect", {
      x: 80,
      y: 420,
    });
    const shapeUpdated = updateElementOnPage(
      shapeRes.doc,
      1,
      shapeRes.newElementId,
      (el) => ({ ...el, fillColor: "#DBEAFE" } as EditableShapeElement),
    );
    stack = pushEditorHistory(stack, shapeUpdated);

    // Add Text + Image Element + Replace Image Asset
    const textAdded = createNewTextElement(stack.present, 1, {
      x: 100,
      y: 350,
      content: "High Fiber Blend",
    });
    stack = pushEditorHistory(stack, textAdded.doc);

    // Move & Resize
    const moved = moveElementsOnPage(
      stack.present,
      1,
      [shapeRes.newElementId],
      25,
      15,
    );
    const resized = resizeElementOnPage(moved, 1, shapeRes.newElementId, {
      x: 105,
      y: 435,
      width: 150,
      height: 80,
    });
    stack = pushEditorHistory(stack, resized);

    // Group + Align + Duplicate
    const grouped = groupElementsOnPage(stack.present, 1, [
      shapeRes.newElementId,
      textAdded.newElementId,
    ]);
    assert.ok(grouped.groupId);
    const aligned = alignElementsOnPage(grouped.doc, 1, [grouped.groupId!], "center");
    const ungrouped = ungroupElementOnPage(aligned, 1, grouped.groupId!);
    const dup = duplicateElementsOnPage(ungrouped, 1, [shapeRes.newElementId]);
    assert.equal(dup.createdIds.length, 1);

    // Lock protection prevents deletion
    const locked = updateElementOnPage(
      dup.doc,
      1,
      dup.createdIds[0],
      (el) => ({ ...el, locked: true }),
    );
    const afterDelAttempt = deleteElementsOnPage(locked, 1, [dup.createdIds[0]]);
    assert.ok(
      getEditablePage(afterDelAttempt, 1).elements.some(
        (e) => e.id === dup.createdIds[0],
      ),
    );

    // Undo / Redo check
    const beforeUndoCount = getEditablePage(stack.present, 1).elements.length;
    stack = undoEditorHistory(stack);
    stack = undoEditorHistory(stack);
    assert.ok(getEditablePage(stack.present, 1).elements.length <= beforeUndoCount);
    stack = redoEditorHistory(stack);
    stack = redoEditorHistory(stack);
    assert.equal(getEditablePage(stack.present, 1).elements.length, beforeUndoCount);
  });

  // Image placement & replacement check
  await check("7. Image element preservation, replacement & aspect ratio check", () => {
    const imgEl: EditableImageElement = {
      id: "IMG-TEST-1",
      name: "Logo Badge",
      type: "image",
      layerId: "layer-p1-artwork",
      parentGroupId: null,
      x: 420,
      y: 80,
      width: 90,
      height: 90,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      zIndex: 20,
      assetId: "asset-logo-1",
      mimeType: "image/png",
      fileName: "logo.png",
      intrinsicWidth: 200,
      intrinsicHeight: 200,
      preserveAspectRatio: true,
    };
    const withImg: typeof nativeDoc = {
      ...stack.present,
      pages: stack.present.pages.map((p) =>
        p.pageNumber === 1 ? { ...p, elements: [...p.elements, imgEl] } : p,
      ),
    };
    const replaced = updateElementOnPage(withImg, 1, "IMG-TEST-1", (el) => ({
      ...(el as EditableImageElement),
      assetId: "asset-logo-2",
      fileName: "new-badge.png",
      cropRect: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
    }));
    const updatedImg = getEditablePage(replaced, 1).elements.find(
      (e) => e.id === "IMG-TEST-1",
    ) as EditableImageElement;
    assert.equal(updatedImg.fileName, "new-badge.png");
    assert.equal(updatedImg.preserveAspectRatio, true);
    nativeDoc = replaced;
  });

  // Test AI executor + Versioning (Test 16)
  await check("16 & AI. Gemini operation execution + version bump & JSON schema validation", () => {
    const aiRes = applyEditableAiOperations({
      doc: nativeDoc,
      operations: [
        {
          instructionId: "REV-CHG-001",
          targetElementId: "TXT-P1-001",
          operation: "replace_text",
          newContent: "Net Weight 600g",
          preserveOriginalStyle: true,
          confidence: 0.96,
          rationale: "Exact front panel weight match",
          requiresConfirmation: false,
        },
        {
          instructionId: "REV-CHG-999",
          targetElementId: null,
          operation: "require_user_confirmation",
          newContent: "Ambiguous graphic",
          preserveOriginalStyle: true,
          confidence: 0.35,
          rationale: "Needs confirmation",
          requiresConfirmation: true,
        },
      ],
    });
    assert.equal(aiRes.appliedCount, 1);
    assert.equal(aiRes.confirmationRequiredOps.length, 1);

    const v2 = bumpDocumentVersion(
      aiRes.updatedDoc,
      "Saved AI-applied revision",
      "manual_save",
      ["TXT-P1-001"],
    );
    EditableArtworkDocumentSchema.parse(v2);
    assert.equal(v2.versionNumber, 2);
    assert.equal(v2.versionLabel, "v1.1");
    assert.equal(v2.previousDocumentId, aiRes.updatedDoc.documentId);
    const pres = inspectDocumentPreservation(v2);
    assert.ok(pres.diagnostics.length >= 1);
    nativeDoc = v2;
  });

  // Tests 12, 13, 14, 15, 19: SVG, Print PDF, JSON Export & Original PDF Immutability
  const assetBytes = new Map([
    [
      "asset-logo-2",
      { bytes: SAMPLE_PNG_BYTES, mimeType: "image/png", fileName: "new-badge.png" },
    ],
  ]);

  let exportedPdfBytes!: Uint8Array;
  await check("12-15. SVG, Print PDF, JSON exports from same saved state", async () => {
    const svgRes = exportEditableArtworkToSvg({
      doc: nativeDoc,
      pageNumber: 1,
      assets: assetBytes,
    });
    assert.ok(svgRes.svgString.includes("<svg"));
    assert.ok(svgRes.svgString.includes("Net Weight 600g"));
    assert.ok(svgRes.svgString.includes('data-dieline="true"'));
    assert.ok(svgRes.svgString.includes("data:image/png;base64,"));

    const pdfRes = await exportEditableArtworkToPdf({
      doc: nativeDoc,
      assets: assetBytes,
    });
    exportedPdfBytes = pdfRes.pdfBytes;
    const reloaded = await PDFDocument.load(exportedPdfBytes);
    assert.equal(reloaded.getPageCount(), 1);
    assert.equal(reloaded.getPage(0).getWidth(), 600);
    assert.equal(reloaded.getPage(0).getHeight(), 800);
    assert.ok(pdfRes.substitutedFonts.length >= 1);

    const jsonRes = exportEditableArtworkToJson(nativeDoc);
    const parsedJson = EditableArtworkDocumentSchema.parse(
      JSON.parse(jsonRes.jsonString),
    );
    assert.equal(parsedJson.versionLabel, "v1.1");
  });

  // Tests 17, 18, 19: Existing Module 8 + Module 9 integration & original PDF immutability
  await check("17-19. Module 8 engine, Module 9 QA integration & original PDF immutability", async () => {
    const m8Output = await applyRevisionBriefToPdf({
      originalPdfBytes,
      brief,
      artworkAnalysis: m3Analysis,
    });
    assert.equal(
      m8Output.summary.appliedCount + m8Output.summary.appliedWithWarningsCount,
      1,
    );
    assert.equal(
      Buffer.from(originalPdfBytes).toString("hex"),
      originalSnapshotHex,
      "Original uploaded PDF bytes must remain byte-for-byte immutable",
    );

    const mockEditedVersion: StoredEditedArtworkVersion = {
      editId: "edit-test-1",
      projectId,
      versionNumber: 1,
      artworkVersionLabel: "v2.5",
      originalArtworkVersionLabel: "v2.4",
      previousEditId: null,
      sourceFingerprint: {
        artworkAssetId: "asset-pdf-1",
        artworkUploadedAt: "2026-12-01T10:00:00Z",
        revisionId: brief.revisionId,
        revisionVersionLabel: brief.versionLabel,
        approvedAt: "2026-12-01T10:15:00Z",
        artworkAnalysisId: m3Analysis.analysisId,
      },
      createdAt: "2026-12-01T10:20:00Z",
      updatedAt: "2026-12-01T10:20:00Z",
      isOutdated: false,
      pdfClassification: "text_vector",
      pageCount: 1,
      pageDimensionsPt: [
        { pageNumber: 1, widthPt: 600, heightPt: 800, classification: "text_vector" },
      ],
      originalPdfFileName: "berry-crunch.pdf",
      originalPdfFileSize: originalPdfBytes.length,
      revisedPdfFileName: "SC-BCG-350-v2.5.pdf",
      revisedPdfFileSize: exportedPdfBytes.length,
      processingStatus: "completed",
      summary: m8Output.summary,
      results: m8Output.results,
      processingWarnings: [],
      aiPlanUsed: true,
      aiModelUsed: null,
      finalSignOff: {
        status: "pending_verification",
        signedBy: null,
        signedAt: null,
        note: "",
      },
      auditTrail: [],
    };

    const qaOut = await runDeterministicQualityVerification({
      originalPdfBytes,
      revisedPdfBytes: exportedPdfBytes,
      approvedBrief: brief,
      artworkAnalysis: m3Analysis,
      editedVersion: mockEditedVersion,
      revisedTextBlocks: [
        {
          id: "REV-TXT-1",
          pageNumber: 1,
          text: "Net Weight 600g",
          normalizedText: "Net Weight 600g",
          bbox: { x: 0.1, y: 0.2, width: 0.3, height: 0.06 },
          method: "PDF_TEXT",
          confidence: 0.99,
        },
        {
          id: "REV-TXT-2",
          pageNumber: 1,
          text: "5012345678900",
          normalizedText: "5012345678900",
          bbox: { x: 0.6, y: 0.75, width: 0.25, height: 0.12 },
          method: "PDF_TEXT",
          confidence: 0.99,
        },
      ],
      editableDocument: nativeDoc,
    });

    assert.equal(qaOut.packagingChecks.length, 10);
    assert.ok(
      qaOut.packagingChecks[4].evidence.includes("editable model font substitution"),
    );
    assert.ok(
      qaOut.packagingChecks[9].evidence.includes("1 dieline path(s)"),
    );
    assert.equal(qaOut.packagingChecks[8].status, "passed");
  });

  console.log(`\nALL ${passed} EDITABLE ARTWORK TESTS PASSED!`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
