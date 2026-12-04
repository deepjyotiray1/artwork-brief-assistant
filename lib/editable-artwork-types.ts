import type { ArtworkEditSourceFingerprint } from "@/lib/artwork-editing-types";
import type {
  ArtworkCategory,
  ExtractionMethod,
  NormalizedBoundingBox,
} from "@/lib/artwork-intelligence-types";

export type PageUnit = "pt" | "mm" | "px";

export type ConversionState =
  | "fully_editable"
  | "partially_editable"
  | "manual_reconstruction_required";

export type EditableElementType =
  | "text"
  | "image"
  | "shape"
  | "path"
  | "group"
  | "background"
  | "imported_pdf";

export type TextAlignment = "left" | "center" | "right" | "justify";
export type FontStyleType = "normal" | "italic";
export type PreservationStatus =
  | "exact"
  | "wrapped_fitted"
  | "font_substituted"
  | "manual_required";

export interface PdfBoxPt {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EditableArtworkLayer {
  id: string;
  name: string;
  kind: "background" | "artwork" | "dielines" | "overlays";
  visible: boolean;
  locked: boolean;
  order: number;
}

export interface OriginalTextStyleSnapshot {
  fontFamily: string;
  fontSizePt: number;
  fontWeight: string;
  fontStyle: FontStyleType;
  textColor: string;
  alignment: TextAlignment;
  lineHeight: number;
  letterSpacing: number;
  x: number;
  y: number;
  width: number;
  height: number;
  backgroundSampleHex?: string;
}

export interface EditableElementSourceRef {
  module3ElementId?: string;
  category?: ArtworkCategory;
  panelName?: string;
  extractionMethod?: ExtractionMethod | "PDF_VECTOR" | "PDF_IMAGE" | "USER_CREATED";
  rawFontName?: string;
  originalBoxNorm?: NormalizedBoundingBox;
  isScannedSource?: boolean;
}

export interface EditableElementMetadata {
  isModifiedByUser?: boolean;
  isModifiedByAi?: boolean;
  linkedInstructionId?: string;
  preservationStatus?: PreservationStatus;
  formattingChanges?: string[];
  manualNote?: string;
}

export interface EditableElementBase {
  id: string;
  name: string;
  type: EditableElementType;
  layerId: string;
  parentGroupId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
  zIndex: number;
  sourceRef?: EditableElementSourceRef;
  editMetadata?: EditableElementMetadata;
}

export interface EditableTextElement extends EditableElementBase {
  type: "text";
  content: string;
  fontFamily: string;
  originalFontFamily: string;
  fontSizePt: number;
  fontWeight: string;
  fontStyle: FontStyleType;
  textColor: string;
  alignment: TextAlignment;
  lineHeight: number;
  letterSpacing: number;
  backgroundPatchColor?: string;
  isFontEmbedded: boolean;
  fontSubstitutionFlag: boolean;
  fontSubstitutionReason?: string;
  isOverlayOnScanned?: boolean;
  originalStyleSnapshot?: OriginalTextStyleSnapshot;
}

export interface ImageCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EditableImageElement extends EditableElementBase {
  type: "image";
  assetId: string;
  mimeType: string;
  fileName: string;
  intrinsicWidth: number;
  intrinsicHeight: number;
  preserveAspectRatio: boolean;
  cropRect?: ImageCropRect;
  isFlattenedRegion?: boolean;
  isOriginalPdfObject?: boolean;
}

export type VectorShapeKind = "rect" | "ellipse" | "polygon" | "line";

export interface EditableShapeElement extends EditableElementBase {
  type: "shape";
  shapeKind: VectorShapeKind;
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  cornerRadius: number;
  points?: Array<{ x: number; y: number }>;
  isDieline?: boolean;
}

export interface EditablePathElement extends EditableElementBase {
  type: "path";
  d: string;
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  isDieline?: boolean;
  isVectorConverted: boolean;
}

export interface EditableGroupElement extends EditableElementBase {
  type: "group";
  childIds: string[];
  collapsed?: boolean;
}

export interface EditableBackgroundElement extends EditableElementBase {
  type: "background";
  fillColor: string;
  assetId?: string;
  mimeType?: string;
  isPreservedOriginalRaster: boolean;
}

export interface EditableImportedPdfElement extends EditableElementBase {
  type: "imported_pdf";
  sourceObjectName: string;
  conversionMode: "vector_proxy" | "flattened_overlay" | "manual_required";
  assetId?: string;
  mimeType?: string;
  preserveNote: string;
  requiresManualIntervention: boolean;
}

export type EditableArtworkElement =
  | EditableTextElement
  | EditableImageElement
  | EditableShapeElement
  | EditablePathElement
  | EditableGroupElement
  | EditableBackgroundElement
  | EditableImportedPdfElement;

export interface UnsupportedPdfRegion {
  id: string;
  pageNumber: number;
  elementName: string;
  reason: string;
  bboxPt: PdfBoxPt | null;
}

export interface EditableArtworkPage {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  mediaBox: PdfBoxPt;
  cropBox: PdfBoxPt;
  trimBox?: PdfBoxPt;
  bleedBox?: PdfBoxPt;
  backgroundColor: string;
  backgroundMode: "solid_color" | "preserved_raster" | "hybrid";
  conversionState: ConversionState;
  layers: EditableArtworkLayer[];
  elements: EditableArtworkElement[];
  unsupportedRegions: UnsupportedPdfRegion[];
}

export interface StoredBrandFontMeta {
  fontId: string;
  fontFamily: string;
  fileName: string;
  format: "ttf" | "otf" | "woff" | "woff2";
  assetId: string;
  uploadedAt: string;
}

export interface EditableArtworkRevisionEntry {
  timestamp: string;
  actor: string;
  action: string;
  summary: string;
  affectedElementIds: string[];
}

export interface EditableArtworkEditMetadata {
  pageUnit: PageUnit;
  showGrid: boolean;
  snapToGrid: boolean;
  gridSizePt: number;
  activePageNumber: number;
  lastEditedBy: string;
}

export interface EditableArtworkDocument {
  documentId: string;
  projectId: string;
  versionNumber: number;
  versionLabel: string;
  previousDocumentId: string | null;
  title: string;
  sku: string;
  originalPdfAssetId: string;
  originalPdfFileName: string;
  originalPdfUploadedAt: string;
  module3AnalysisId: string | null;
  conversionState: ConversionState;
  conversionWarnings: string[];
  pages: EditableArtworkPage[];
  brandFonts: StoredBrandFontMeta[];
  revisionHistory: EditableArtworkRevisionEntry[];
  sourceFingerprint?: ArtworkEditSourceFingerprint | null;
  linkedEditedPdfId?: string | null;
  editMetadata: EditableArtworkEditMetadata;
  createdAt: string;
  updatedAt: string;
}

export interface StoredArtworkAssetBlob {
  assetId: string;
  projectId: string;
  kind:
    | "preserved_page_bg"
    | "embedded_image"
    | "replacement_image"
    | "brand_font"
    | "export_pdf"
    | "export_svg";
  fileName: string;
  mimeType: string;
  fileSize: number;
  widthPx?: number;
  heightPx?: number;
  createdAt: string;
  blob: Blob;
}

export interface EditableArtworkSessionState {
  projectId: string;
  documentId: string;
  activePageNumber: number;
  selectedElementIds: string[];
  zoom: number;
  pan: { x: number; y: number };
  activeTool: "select" | "hand" | "text" | "shape" | "image";
  updatedAt: string;
}

export interface EditableArtworkExportRecord {
  exportId: string;
  projectId: string;
  documentId: string;
  versionLabel: string;
  format: "svg" | "pdf" | "json";
  fileName: string;
  fileSize: number;
  assetId: string;
  containsFlattenedRegions: boolean;
  warnings: string[];
  createdAt: string;
}
