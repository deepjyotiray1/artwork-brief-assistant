export const ARTWORK_CATEGORIES = [
  "Product Identity",
  "Ingredients",
  "Nutrition Information",
  "Marketing Copy",
  "Logos & Certifications",
  "Barcode",
  "Regulatory Information",
  "Packaging Structure",
  "Other Elements",
] as const;

export type ArtworkCategory = (typeof ARTWORK_CATEGORIES)[number];

export type ExtractionMethod = "PDF_TEXT" | "OCR" | "AI_INFERRED";

export type ElementKind = "text" | "visual" | "panel";

export type CoordinateSource =
  | "PDF_TEXT"
  | "OCR"
  | "AI_INFERRED"
  | "UNCERTAIN";

export type HumanReviewStatus =
  | "pending"
  | "confirmed"
  | "needs_review"
  | "incorrect";

export interface NormalizedBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExtractedTextBlock {
  id: string;
  pageNumber: number;
  text: string;
  normalizedText: string;
  bbox: NormalizedBoundingBox;
  method: "PDF_TEXT" | "OCR";
  confidence: number;
  fontFamily?: string;
  fontSizePt?: number;
  orientation?: "horizontal" | "vertical-up" | "vertical-down" | "angled";
}

export interface AnalyzedPageMetadata {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  imageWidthPx: number;
  imageHeightPx: number;
  nativeTextCount: number;
  ocrTextCount: number;
  imageObjectCount: number;
  vectorOpCount: number;
  ocrUsed: boolean;
  ocrWarning?: string;
}

export interface DetectedPanel {
  name: string;
  page_number: number;
  bounding_box: NormalizedBoundingBox | null;
  confidence: number;
  description: string;
}

export interface DetectedArtworkElement {
  id: string;
  element_name: string;
  category: ArtworkCategory;
  element_kind: ElementKind;
  extracted_text: string;
  normalized_text: string;
  page_number: number;
  bounding_box: NormalizedBoundingBox | null;
  coordinate_source: CoordinateSource;
  confidence: number;
  extraction_method: ExtractionMethod;
  panel_name: string;
  visual_description: string;
  evidence: string;
  review_required: boolean;
  has_conflict: boolean;
  matched_source_ids: string[];
  font_info?: {
    fontFamily?: string;
    fontSizePt?: number;
    orientation?: string;
  };
  human_status: HumanReviewStatus;
  human_note?: string;
}

export interface ArtworkAnalysisSummary {
  overview: string;
  total_elements: number;
  text_elements: number;
  visual_elements: number;
  detected_panels: string[];
  ocr_elements: number;
  review_required_count: number;
}

export interface StoredArtworkAnalysis {
  analysisId: string;
  projectId: string;
  sourceAssetId: string;
  sourceFileName: string;
  sourceFileSize: number;
  sourceUploadedAt: string;
  analyzedAt: string;
  status: "completed" | "outdated";
  pageCount: number;
  pages: AnalyzedPageMetadata[];
  nativeTextBlocks: ExtractedTextBlock[];
  ocrBlocks: ExtractedTextBlock[];
  elements: DetectedArtworkElement[];
  panels: DetectedPanel[];
  summary: ArtworkAnalysisSummary;
  modelUsed: string;
}

export interface StoredRenderedPage {
  /** Composite key: `${projectId}::${analysisId}::page::${pageNumber}` */
  id: string;
  projectId: string;
  analysisId: string;
  pageNumber: number;
  widthPx: number;
  heightPx: number;
  mimeType: string;
  blob: Blob;
}
