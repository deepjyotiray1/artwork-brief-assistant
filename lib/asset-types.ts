export type ProjectAssetType =
  | "artwork_pdf"
  | "specification_file"
  | "change_request_file";

export type ChangeRequestPrimarySource = "text" | "file";

export interface StoredProjectAsset {
  /** Composite key: `${projectId}::${assetType}` */
  id: string;
  projectId: string;
  assetType: ProjectAssetType;
  fileName: string;
  extension: string;
  fileSize: number;
  mimeType: string;
  uploadedAt: string;
  /** Binary payload stored natively in IndexedDB */
  blob: Blob;
  /** Optional metadata extracted safely at ingestion time (e.g. PDF page count) */
  pageCount?: number | null;
  /** Optional safe text preview for .txt / .eml files */
  textPreview?: string;
  /** Optional parsed email headers for .eml files */
  emailHeaders?: {
    from?: string;
    to?: string;
    subject?: string;
    date?: string;
  };
}

export interface StoredChangeRequestState {
  projectId: string;
  pastedText: string;
  primarySource: ChangeRequestPrimarySource;
  updatedAt: string | null;
}

export interface ProjectInputsSnapshot {
  artworkAsset: StoredProjectAsset | null;
  specificationAsset: StoredProjectAsset | null;
  changeRequestFile: StoredProjectAsset | null;
  changeRequestState: StoredChangeRequestState;
}
