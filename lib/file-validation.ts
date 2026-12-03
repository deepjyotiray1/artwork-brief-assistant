import type { StoredProjectAsset } from "@/lib/asset-types";

export const MAX_ARTWORK_PDF_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_SPEC_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_EMAIL_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface ValidationFailure {
  ok: false;
  error: string;
}

export interface ArtworkValidationSuccess {
  ok: true;
  extension: "pdf";
  mimeType: string;
  pageCount: number | null;
}

export interface SpecValidationSuccess {
  ok: true;
  extension: "xlsx" | "xls" | "pdf";
  mimeType: string;
  pageCount: number | null;
}

export interface EmailFileValidationSuccess {
  ok: true;
  extension: "eml" | "txt";
  mimeType: string;
  decodedText: string;
  textPreview: string;
  emailHeaders?: StoredProjectAsset["emailHeaders"];
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().trim().split(".");
  return parts.length > 1 ? parts.pop() ?? "" : "";
}

function hasPdfSignature(bytes: Uint8Array): boolean {
  // PDF header "%PDF-" normally appears at offset 0, or within first 1024 bytes.
  const limit = Math.min(bytes.length, 1024);
  const sig = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
  for (let i = 0; i <= limit - sig.length; i++) {
    let matched = true;
    for (let j = 0; j < sig.length; j++) {
      if (bytes[i + j] !== sig[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

function hasZipSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  // Standard ZIP local file header PK\x03\x04 or empty archive PK\x05\x06
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

function hasOle2Signature(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  return sig.every((val, idx) => bytes[idx] === val);
}

/**
 * Best-effort PDF page count inspection without external dependencies.
 * Returns null if page count cannot be safely determined (e.g., compressed object streams).
 */
export function extractPdfPageCount(buffer: ArrayBuffer): number | null {
  try {
    const decoder = new TextDecoder("latin1");
    const content = decoder.decode(new Uint8Array(buffer));

    // Match root /Pages dictionary /Count value(s)
    const pagesCounts: number[] = [];
    const pagesRegex = /\/Type\s*\/Pages\b[\s\S]{0,400}?\/Count\s+(\d+)/g;
    let match: RegExpExecArray | null;
    while ((match = pagesRegex.exec(content)) !== null) {
      const count = Number.parseInt(match[1], 10);
      if (Number.isFinite(count) && count > 0 && count < 10000) {
        pagesCounts.push(count);
      }
    }
    if (pagesCounts.length > 0) {
      return Math.max(...pagesCounts);
    }

    // Fallback: count individual /Type /Page dictionaries (excluding /Pages)
    const singlePageMatches = content.match(/\/Type\s*\/Page(?![sA-Za-z0-9_])/g);
    if (singlePageMatches && singlePageMatches.length > 0) {
      return singlePageMatches.length;
    }

    return null;
  } catch {
    return null;
  }
}

export async function validateArtworkPdf(
  file: File,
): Promise<ArtworkValidationSuccess | ValidationFailure> {
  const ext = getExtension(file.name);
  if (ext !== "pdf") {
    return {
      ok: false,
      error: "Invalid file format. Only PDF (.pdf) packaging artwork files are supported.",
    };
  }

  if (file.size === 0) {
    return { ok: false, error: "The selected PDF file is empty (0 bytes)." };
  }

  if (file.size > MAX_ARTWORK_PDF_BYTES) {
    return {
      ok: false,
      error: `PDF exceeds the maximum allowed size of 25 MB (selected: ${formatBytes(file.size)}).`,
    };
  }

  const normalizedMime = file.type.trim().toLowerCase();
  if (
    normalizedMime &&
    normalizedMime !== "application/pdf" &&
    normalizedMime !== "application/x-pdf" &&
    normalizedMime !== "application/octet-stream"
  ) {
    return {
      ok: false,
      error: `Unexpected MIME type (${file.type}). Please upload a valid PDF document.`,
    };
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (!hasPdfSignature(bytes)) {
    return {
      ok: false,
      error: "File signature check failed: this file does not appear to be a valid PDF (%PDF- header missing).",
    };
  }

  const pageCount = extractPdfPageCount(buffer);
  return {
    ok: true,
    extension: "pdf",
    mimeType: "application/pdf",
    pageCount,
  };
}

export async function validateSpecificationFile(
  file: File,
): Promise<SpecValidationSuccess | ValidationFailure> {
  const ext = getExtension(file.name);
  if (ext !== "xlsx" && ext !== "xls" && ext !== "pdf") {
    return {
      ok: false,
      error: "Unsupported specification format. Allowed formats: .xlsx, .xls, or .pdf.",
    };
  }

  if (file.size === 0) {
    return { ok: false, error: "The selected specification file is empty (0 bytes)." };
  }

  if (file.size > MAX_SPEC_FILE_BYTES) {
    return {
      ok: false,
      error: `Specification file exceeds the 10 MB limit (selected: ${formatBytes(file.size)}).`,
    };
  }

  const normalizedMime = file.type.trim().toLowerCase();
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (ext === "pdf") {
    if (
      normalizedMime &&
      normalizedMime !== "application/pdf" &&
      normalizedMime !== "application/x-pdf" &&
      normalizedMime !== "application/octet-stream"
    ) {
      return {
        ok: false,
        error: `Unexpected MIME type (${file.type}) for a PDF file.`,
      };
    }
    if (!hasPdfSignature(bytes)) {
      return {
        ok: false,
        error: "File signature check failed: invalid PDF specification file.",
      };
    }
    return {
      ok: true,
      extension: "pdf",
      mimeType: "application/pdf",
      pageCount: extractPdfPageCount(buffer),
    };
  }

  if (ext === "xlsx") {
    const allowedMimes = new Set([
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/octet-stream",
      "application/zip",
    ]);
    if (normalizedMime && !allowedMimes.has(normalizedMime)) {
      return {
        ok: false,
        error: `Unexpected MIME type (${file.type}) for an .xlsx spreadsheet.`,
      };
    }
    if (!hasZipSignature(bytes)) {
      return {
        ok: false,
        error: "File signature check failed: .xlsx files must be valid OpenXML ZIP packages.",
      };
    }
    return {
      ok: true,
      extension: "xlsx",
      mimeType:
        normalizedMime ||
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      pageCount: null,
    };
  }

  // .xls
  const allowedXlsMimes = new Set([
    "application/vnd.ms-excel",
    "application/msexcel",
    "application/x-msexcel",
    "application/octet-stream",
  ]);
  if (normalizedMime && !allowedXlsMimes.has(normalizedMime)) {
    return {
      ok: false,
      error: `Unexpected MIME type (${file.type}) for an .xls spreadsheet.`,
    };
  }
  if (!hasOle2Signature(bytes)) {
    return {
      ok: false,
      error: "File signature check failed: this file does not match a valid .xls binary workbook.",
    };
  }
  return {
    ok: true,
    extension: "xls",
    mimeType: normalizedMime || "application/vnd.ms-excel",
    pageCount: null,
  };
}

function isLikelyPlainText(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.length, 8192);
  let controlBytes = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i];
    if (b === 0x00) return false; // Null bytes indicate binary file
    if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d) {
      controlBytes++;
    }
  }
  return sampleLen === 0 || controlBytes / sampleLen < 0.05;
}

function parseEmlPreview(raw: string): {
  emailHeaders: StoredProjectAsset["emailHeaders"];
  textPreview: string;
} {
  const normalized = raw.replace(/\r\n/g, "\n");
  const separatorIdx = normalized.indexOf("\n\n");
  const headerSection =
    separatorIdx >= 0 ? normalized.slice(0, separatorIdx) : normalized.slice(0, 2000);
  const bodySection =
    separatorIdx >= 0 ? normalized.slice(separatorIdx + 2) : normalized;

  // Unfold RFC 5322 folded headers
  const unfolded = headerSection.replace(/\n[ \t]+/g, " ");
  const headers: NonNullable<StoredProjectAsset["emailHeaders"]> = {};
  for (const line of unfolded.split("\n")) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (!val) continue;
    if (key === "from" && !headers.from) headers.from = val;
    if (key === "to" && !headers.to) headers.to = val;
    if (key === "subject" && !headers.subject) headers.subject = val;
    if (key === "date" && !headers.date) headers.date = val;
  }

  // Strip simple HTML tags only for safe plain-text preview display; never render as HTML.
  const stripped = bodySection
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    emailHeaders: headers,
    textPreview: stripped.slice(0, 4000),
  };
}

export async function validateEmailFile(
  file: File,
): Promise<EmailFileValidationSuccess | ValidationFailure> {
  const ext = getExtension(file.name);
  if (ext !== "eml" && ext !== "txt") {
    return {
      ok: false,
      error: "Unsupported email file format. Upload a .eml or .txt file.",
    };
  }

  if (file.size === 0) {
    return { ok: false, error: "The selected email file is empty (0 bytes)." };
  }

  if (file.size > MAX_EMAIL_FILE_BYTES) {
    return {
      ok: false,
      error: `Email file exceeds the 5 MB limit (selected: ${formatBytes(file.size)}).`,
    };
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (hasPdfSignature(bytes) || hasZipSignature(bytes) || !isLikelyPlainText(bytes)) {
    return {
      ok: false,
      error: "The uploaded file appears to contain binary data rather than readable email text.",
    };
  }

  const decodedText = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (ext === "txt") {
    return {
      ok: true,
      extension: "txt",
      mimeType: file.type.trim() || "text/plain",
      decodedText,
      textPreview: decodedText.trim().slice(0, 4000),
    };
  }

  const parsed = parseEmlPreview(decodedText);
  return {
    ok: true,
    extension: "eml",
    mimeType: file.type.trim() || "message/rfc822",
    decodedText,
    textPreview: parsed.textPreview,
    emailHeaders: parsed.emailHeaders,
  };
}
