import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { StoredEditedArtworkVersion } from "@/lib/artwork-editing-types";

type JsPdfWithTable = jsPDF & {
  lastAutoTable?: {
    finalY: number;
  };
};

function clean(text: string | null | undefined): string {
  if (!text) return "-";
  return text
    .replace(/\u2192/g, "->")
    .replace(/\u2014|\u2013/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, "?");
}

export function buildArtworkEditReportPdf(
  editVersion: StoredEditedArtworkVersion,
): jsPDF {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 40, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(96, 165, 250);
  doc.text("PACKCHANGE AI  |  MODULE 8 ARTWORK EDITING REPORT", 14, 15);
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text(
    clean(`Revised Artwork Change Report (${editVersion.artworkVersionLabel})`),
    14,
    28,
  );

  autoTable(doc, {
    startY: 48,
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, cellPadding: 2.8 },
    columnStyles: {
      0: { cellWidth: 52, fontStyle: "bold", fillColor: [248, 250, 252] },
      1: { cellWidth: 130 },
    },
    head: [["Artwork Revision Metadata", "Value"]],
    body: [
      ["Project ID", clean(editVersion.projectId)],
      [
        "Artwork Version Transition",
        clean(
          `${editVersion.originalArtworkVersionLabel} -> ${editVersion.artworkVersionLabel}`,
        ),
      ],
      [
        "Approved Brief Source",
        clean(
          `${editVersion.sourceFingerprint.revisionVersionLabel} (${editVersion.sourceFingerprint.revisionId})`,
        ),
      ],
      ["Original PDF (Preserved)", clean(editVersion.originalPdfFileName)],
      ["Revised PDF Output", clean(editVersion.revisedPdfFileName)],
      ["PDF Classification", clean(editVersion.pdfClassification)],
      ["Processing Status", clean(editVersion.processingStatus)],
      [
        "Page Dimensions Preserved",
        clean(
          editVersion.pageDimensionsPt
            .map((p) => `P${p.pageNumber}: ${p.widthPt}x${p.heightPt}pt (${p.classification})`)
            .join("; "),
        ),
      ],
      [
        "Final Review Sign-Off",
        clean(
          editVersion.finalSignOff.signedBy
            ? `${editVersion.finalSignOff.status} by ${editVersion.finalSignOff.signedBy}`
            : editVersion.finalSignOff.status,
        ),
      ],
    ],
  });

  const yAfterMeta =
    (doc as JsPdfWithTable).lastAutoTable?.finalY ?? 130;

  autoTable(doc, {
    startY: yAfterMeta + 7,
    theme: "striped",
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 7.5, cellPadding: 2.3, valign: "top" },
    columnStyles: {
      0: { cellWidth: 24, fontStyle: "bold" },
      1: { cellWidth: 26 },
      2: { cellWidth: 24 },
      3: { cellWidth: 42 },
      4: { cellWidth: 42 },
      5: { cellWidth: 24, fontStyle: "bold" },
    },
    head: [
      [
        "Inst ID",
        "Element / Panel",
        "Outcome",
        "Original -> New",
        "Strategy & Notes",
        "Review",
      ],
    ],
    body: editVersion.results.map((r) => [
      clean(`${r.instructionId}${r.elementId ? `\n(${r.elementId})` : ""}`),
      clean(`${r.elementName}\n${r.artworkPanel}${r.pageNumber ? ` P.${r.pageNumber}` : ""}`),
      clean(r.status),
      clean(`From: ${r.previousText}\nTo: ${r.newText}`),
      clean(
        `${r.strategyUsed}${r.failureReason ? `\nIssue: ${r.failureReason}` : ""}${r.warnings.length ? `\nWarn: ${r.warnings.join("; ")}` : ""}`,
      ),
      clean(r.manualReviewDecision),
    ]),
  });

  const yAfterResults =
    (doc as JsPdfWithTable).lastAutoTable?.finalY ?? 200;

  autoTable(doc, {
    startY: Math.min(pageHeight - 40, yAfterResults + 8),
    theme: "grid",
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 7.5, cellPadding: 2.2 },
    head: [["Timestamp", "Actor", "Action", "Detail"]],
    body: editVersion.auditTrail.map((a) => [
      clean(a.timestamp.replace("T", " ").slice(0, 19)),
      clean(a.actor),
      clean(a.action),
      clean(a.detail),
    ]),
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      clean(
        `PackChange AI Artwork Edit Report | ${editVersion.revisedPdfFileName}`,
      ),
      14,
      pageHeight - 9,
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - 34, pageHeight - 9);
  }

  return doc;
}

export function downloadArtworkEditReportPdf(
  editVersion: StoredEditedArtworkVersion,
): void {
  const doc = buildArtworkEditReportPdf(editVersion);
  const baseName = editVersion.revisedPdfFileName.replace(/\.pdf$/i, "");
  doc.save(`${baseName}-Change-Report.pdf`);
}
