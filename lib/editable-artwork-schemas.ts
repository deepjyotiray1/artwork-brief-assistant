import { z } from "zod";
import { ARTWORK_CATEGORIES } from "@/lib/artwork-intelligence-types";

export const PageUnitSchema = z.enum(["pt", "mm", "px"]);

export const ConversionStateSchema = z.enum([
  "fully_editable",
  "partially_editable",
  "manual_reconstruction_required",
]);

export const PdfBoxPtSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
});

export const EditableArtworkLayerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(["background", "artwork", "dielines", "overlays"]),
  visible: z.boolean(),
  locked: z.boolean(),
  order: z.number().int(),
});

export const OriginalTextStyleSnapshotSchema = z.object({
  fontFamily: z.string(),
  fontSizePt: z.number().positive(),
  fontWeight: z.string(),
  fontStyle: z.enum(["normal", "italic"]),
  textColor: z.string(),
  alignment: z.enum(["left", "center", "right", "justify"]),
  lineHeight: z.number().positive(),
  letterSpacing: z.number(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  backgroundSampleHex: z.string().optional(),
});

export const EditableElementSourceRefSchema = z
  .object({
    module3ElementId: z.string().optional(),
    category: z.enum(ARTWORK_CATEGORIES).optional(),
    panelName: z.string().optional(),
    extractionMethod: z
      .enum([
        "PDF_TEXT",
        "OCR",
        "AI_INFERRED",
        "PDF_VECTOR",
        "PDF_IMAGE",
        "USER_CREATED",
      ])
      .optional(),
    rawFontName: z.string().optional(),
    originalBoxNorm: z
      .object({
        x: z.number(),
        y: z.number(),
        width: z.number(),
        height: z.number(),
      })
      .optional(),
    isScannedSource: z.boolean().optional(),
  })
  .optional();

export const EditableElementMetadataSchema = z
  .object({
    isModifiedByUser: z.boolean().optional(),
    isModifiedByAi: z.boolean().optional(),
    linkedInstructionId: z.string().optional(),
    preservationStatus: z
      .enum(["exact", "wrapped_fitted", "font_substituted", "manual_required"])
      .optional(),
    formattingChanges: z.array(z.string()).optional(),
    manualNote: z.string().optional(),
  })
  .optional();

const EditableElementBaseSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  layerId: z.string().min(1),
  parentGroupId: z.string().nullable(),
  x: z.number(),
  y: z.number(),
  width: z.number().min(0),
  height: z.number().min(0),
  rotation: z.number(),
  opacity: z.number().min(0).max(1),
  visible: z.boolean(),
  locked: z.boolean(),
  zIndex: z.number(),
  sourceRef: EditableElementSourceRefSchema,
  editMetadata: EditableElementMetadataSchema,
});

export const EditableTextElementSchema = EditableElementBaseSchema.extend({
  type: z.literal("text"),
  content: z.string(),
  fontFamily: z.string().min(1),
  originalFontFamily: z.string().min(1),
  fontSizePt: z.number().min(2).max(400),
  fontWeight: z.string(),
  fontStyle: z.enum(["normal", "italic"]),
  textColor: z.string().min(1),
  alignment: z.enum(["left", "center", "right", "justify"]),
  lineHeight: z.number().min(0.6).max(4),
  letterSpacing: z.number().min(-10).max(50),
  backgroundPatchColor: z.string().optional(),
  isFontEmbedded: z.boolean(),
  fontSubstitutionFlag: z.boolean(),
  fontSubstitutionReason: z.string().optional(),
  isOverlayOnScanned: z.boolean().optional(),
  originalStyleSnapshot: OriginalTextStyleSnapshotSchema.optional(),
});

export const EditableImageElementSchema = EditableElementBaseSchema.extend({
  type: z.literal("image"),
  assetId: z.string().min(1),
  mimeType: z.string().min(1),
  fileName: z.string().min(1),
  intrinsicWidth: z.number().positive(),
  intrinsicHeight: z.number().positive(),
  preserveAspectRatio: z.boolean(),
  cropRect: z
    .object({
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
      width: z.number().min(0.01).max(1),
      height: z.number().min(0.01).max(1),
    })
    .optional(),
  isFlattenedRegion: z.boolean().optional(),
  isOriginalPdfObject: z.boolean().optional(),
});

export const EditableShapeElementSchema = EditableElementBaseSchema.extend({
  type: z.literal("shape"),
  shapeKind: z.enum(["rect", "ellipse", "polygon", "line"]),
  fillColor: z.string(),
  fillOpacity: z.number().min(0).max(1),
  strokeColor: z.string(),
  strokeWidth: z.number().min(0),
  cornerRadius: z.number().min(0),
  points: z.array(z.object({ x: z.number(), y: z.number() })).optional(),
  isDieline: z.boolean().optional(),
});

export const EditablePathElementSchema = EditableElementBaseSchema.extend({
  type: z.literal("path"),
  d: z.string().min(1),
  fillColor: z.string(),
  fillOpacity: z.number().min(0).max(1),
  strokeColor: z.string(),
  strokeWidth: z.number().min(0),
  isDieline: z.boolean().optional(),
  isVectorConverted: z.boolean(),
});

export const EditableGroupElementSchema = EditableElementBaseSchema.extend({
  type: z.literal("group"),
  childIds: z.array(z.string()),
  collapsed: z.boolean().optional(),
});

export const EditableBackgroundElementSchema = EditableElementBaseSchema.extend({
  type: z.literal("background"),
  fillColor: z.string(),
  assetId: z.string().optional(),
  mimeType: z.string().optional(),
  isPreservedOriginalRaster: z.boolean(),
});

export const EditableImportedPdfElementSchema =
  EditableElementBaseSchema.extend({
    type: z.literal("imported_pdf"),
    sourceObjectName: z.string().min(1),
    conversionMode: z.enum([
      "vector_proxy",
      "flattened_overlay",
      "manual_required",
    ]),
    assetId: z.string().optional(),
    mimeType: z.string().optional(),
    preserveNote: z.string(),
    requiresManualIntervention: z.boolean(),
  });

export const EditableArtworkElementSchema = z.discriminatedUnion("type", [
  EditableTextElementSchema,
  EditableImageElementSchema,
  EditableShapeElementSchema,
  EditablePathElementSchema,
  EditableGroupElementSchema,
  EditableBackgroundElementSchema,
  EditableImportedPdfElementSchema,
]);

export const UnsupportedPdfRegionSchema = z.object({
  id: z.string().min(1),
  pageNumber: z.number().int().min(1),
  elementName: z.string().min(1),
  reason: z.string().min(1),
  bboxPt: PdfBoxPtSchema.nullable(),
});

export const EditableArtworkPageSchema = z.object({
  pageNumber: z.number().int().min(1),
  widthPt: z.number().positive(),
  heightPt: z.number().positive(),
  mediaBox: PdfBoxPtSchema,
  cropBox: PdfBoxPtSchema,
  trimBox: PdfBoxPtSchema.optional(),
  bleedBox: PdfBoxPtSchema.optional(),
  backgroundColor: z.string(),
  backgroundMode: z.enum(["solid_color", "preserved_raster", "hybrid"]),
  conversionState: ConversionStateSchema,
  layers: z.array(EditableArtworkLayerSchema),
  elements: z.array(EditableArtworkElementSchema),
  unsupportedRegions: z.array(UnsupportedPdfRegionSchema),
});

export const StoredBrandFontMetaSchema = z.object({
  fontId: z.string().min(1),
  fontFamily: z.string().min(1),
  fileName: z.string().min(1),
  format: z.enum(["ttf", "otf", "woff", "woff2"]),
  assetId: z.string().min(1),
  uploadedAt: z.string().min(1),
});

export const EditableArtworkRevisionEntrySchema = z.object({
  timestamp: z.string().min(1),
  actor: z.string().min(1),
  action: z.string().min(1),
  summary: z.string().min(1),
  affectedElementIds: z.array(z.string()),
});

export const EditableArtworkDocumentSchema = z.object({
  documentId: z.string().min(1),
  projectId: z.string().min(1),
  versionNumber: z.number().int().min(1),
  versionLabel: z.string().min(1),
  previousDocumentId: z.string().nullable(),
  title: z.string().min(1),
  sku: z.string().min(1),
  originalPdfAssetId: z.string().min(1),
  originalPdfFileName: z.string().min(1),
  originalPdfUploadedAt: z.string().min(1),
  module3AnalysisId: z.string().nullable(),
  conversionState: ConversionStateSchema,
  conversionWarnings: z.array(z.string()),
  pages: z.array(EditableArtworkPageSchema).min(1),
  brandFonts: z.array(StoredBrandFontMetaSchema),
  revisionHistory: z.array(EditableArtworkRevisionEntrySchema),
  sourceFingerprint: z
    .object({
      artworkAssetId: z.string(),
      artworkUploadedAt: z.string(),
      revisionId: z.string(),
      revisionVersionLabel: z.string(),
      approvedAt: z.string(),
      artworkAnalysisId: z.string(),
    })
    .nullable()
    .optional(),
  linkedEditedPdfId: z.string().nullable().optional(),
  editMetadata: z.object({
    pageUnit: PageUnitSchema,
    showGrid: z.boolean(),
    snapToGrid: z.boolean(),
    gridSizePt: z.number().positive(),
    activePageNumber: z.number().int().min(1),
    lastEditedBy: z.string().min(1),
  }),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

/**
 * Schema for Gemini AI edit plan targeting real EditableArtworkElement IDs.
 */
export const EditableAiPlanRequestSchema = z.object({
  projectId: z.string().min(1),
  sku: z.string().min(1),
  revisionVersionLabel: z.string().min(1),
  artworkElements: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      type: z.enum([
        "text",
        "image",
        "shape",
        "path",
        "group",
        "background",
        "imported_pdf",
      ]),
      pageNumber: z.number().int().min(1),
      content: z.string().optional(),
      fontFamily: z.string().optional(),
      fontSizePt: z.number().optional(),
      textColor: z.string().optional(),
      module3Category: z.string().optional(),
      module3PanelName: z.string().optional(),
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number(),
      locked: z.boolean(),
    }),
  ),
  approvedInstructions: z.array(
    z.object({
      instructionId: z.string().min(1),
      elementId: z.string().nullable(),
      elementName: z.string().min(1),
      artworkPanel: z.string().min(1),
      currentContent: z.string(),
      proposedContent: z.string(),
      exactAction: z.string().min(1),
      changeCategory: z.string().min(1),
    }),
  ),
});

export const EditableAiEditOperationSchema = z.object({
  instructionId: z.string().min(1),
  targetElementId: z.string().nullable(),
  operation: z.enum([
    "replace_text",
    "clear_text",
    "replace_image",
    "update_style",
    "require_user_confirmation",
    "manual_design_required",
  ]),
  newContent: z.string().nullable(),
  preserveOriginalStyle: z.boolean(),
  confidence: z.number().min(0).max(1),
  rationale: z.string().min(1),
  requiresConfirmation: z.boolean(),
});

export const GeminiEditableAiPlanResponseSchema = z.object({
  operations: z.array(EditableAiEditOperationSchema),
});

export type EditableAiEditOperation = z.infer<
  typeof EditableAiEditOperationSchema
>;
