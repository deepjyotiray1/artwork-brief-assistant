"use client";

import type { StoredProjectAsset } from "@/lib/asset-types";
import type { ParsedSpecificationSummary } from "@/lib/change-impact-types";

const MAX_LINES_TOTAL = 350;

function cleanCellValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val).replace(/\s+/g, " ").trim();
}

/**
 * Extracts structured, verbatim text rows from an uploaded Excel (.xlsx/.xls)
 * or PDF specification file in the browser without inventing any values.
 */
export async function parseSpecificationAsset(
  asset: StoredProjectAsset,
): Promise<ParsedSpecificationSummary> {
  const ext = asset.extension.toLowerCase();

  if (ext === "xlsx" || ext === "xls") {
    const XLSX = await import("xlsx");
    const buffer = await asset.blob.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(buffer), { type: "array" });

    const sections: ParsedSpecificationSummary["sections"] = [];
    let totalLines = 0;
    let truncated = false;

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;

      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: "",
        blankrows: false,
      });

      const lines: string[] = [];
      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        if (totalLines >= MAX_LINES_TOTAL) {
          truncated = true;
          break;
        }
        const row = rows[rIdx];
        if (!Array.isArray(row)) continue;
        const cells = row.map(cleanCellValue).filter(Boolean);
        if (cells.length === 0) continue;

        lines.push(`[Row ${rIdx + 1}] ${cells.join(" | ")}`);
        totalLines++;
      }

      if (lines.length > 0) {
        sections.push({
          label: `Sheet: ${sheetName}`,
          lines,
        });
      }
      if (truncated) break;
    }

    if (sections.length === 0) {
      sections.push({
        label: "Workbook",
        lines: ["No non-empty cells detected in the uploaded spreadsheet."],
      });
    }

    return {
      fileName: asset.fileName,
      extension: ext,
      sheetOrPageCount: workbook.SheetNames.length,
      extractedLineCount: totalLines,
      sections,
      truncated,
    };
  }

  if (ext === "pdf") {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

    const buffer = await asset.blob.arrayBuffer();
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
    });
    const pdfDoc = await loadingTask.promise;

    try {
      const sections: ParsedSpecificationSummary["sections"] = [];
      let totalLines = 0;
      let truncated = false;

      for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
        if (totalLines >= MAX_LINES_TOTAL) {
          truncated = true;
          break;
        }
        const page = await pdfDoc.getPage(pageNum);
        const textContent = await page.getTextContent();

        // Group items by approximate baseline Y so specification tables stay readable
        const lineBuckets: { y: number; text: string }[] = [];
        for (const item of textContent.items) {
          if (!("str" in item) || typeof item.str !== "string") continue;
          const str = item.str.replace(/\s+/g, " ").trim();
          if (!str) continue;
          const y = Math.round((item.transform?.[5] ?? 0) / 4) * 4;
          const last = lineBuckets[lineBuckets.length - 1];
          if (last && Math.abs(last.y - y) <= 4) {
            last.text = `${last.text} ${str}`;
          } else {
            lineBuckets.push({ y, text: str });
          }
        }

        const pageLines: string[] = [];
        for (const bucket of lineBuckets) {
          if (totalLines >= MAX_LINES_TOTAL) {
            truncated = true;
            break;
          }
          pageLines.push(bucket.text);
          totalLines++;
        }

        if (pageLines.length > 0) {
          sections.push({
            label: `Spec PDF Page ${pageNum}`,
            lines: pageLines,
          });
        } else {
          sections.push({
            label: `Spec PDF Page ${pageNum}`,
            lines: [
              "(No selectable native PDF text found on this specification page.)",
            ],
          });
        }

        page.cleanup();
      }

      return {
        fileName: asset.fileName,
        extension: ext,
        sheetOrPageCount: pdfDoc.numPages,
        extractedLineCount: totalLines,
        sections,
        truncated,
      };
    } finally {
      await pdfDoc.cleanup().catch(() => undefined);
      await loadingTask.destroy().catch(() => undefined);
    }
  }

  throw new Error(`Unsupported specification format '.${ext}'.`);
}

/**
 * Resolves the active plain-text change request from the stored text state
 * or uploaded .txt / .eml file.
 */
export async function resolveChangeRequestText(params: {
  pastedText: string;
  primarySource: "text" | "file";
  emailFile: StoredProjectAsset | null;
}): Promise<string> {
  const { pastedText, primarySource, emailFile } = params;

  if (primarySource === "file" && emailFile) {
    if (emailFile.extension === "eml" && emailFile.textPreview) {
      const headerLines = [
        emailFile.emailHeaders?.subject
          ? `Subject: ${emailFile.emailHeaders.subject}`
          : null,
        emailFile.emailHeaders?.from
          ? `From: ${emailFile.emailHeaders.from}`
          : null,
        emailFile.emailHeaders?.date
          ? `Date: ${emailFile.emailHeaders.date}`
          : null,
      ].filter(Boolean);
      return [...headerLines, "", emailFile.textPreview]
        .filter((v) => v !== null)
        .join("\n")
        .trim();
    }
    const raw = await emailFile.blob.text();
    return raw.trim();
  }

  if (pastedText.trim()) {
    return pastedText.trim();
  }

  if (emailFile) {
    if (emailFile.textPreview) return emailFile.textPreview.trim();
    return (await emailFile.blob.text()).trim();
  }

  return "";
}
