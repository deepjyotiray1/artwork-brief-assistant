import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { RevisionProject } from "@/lib/projects";
import type { StoredQualityVerification } from "@/lib/verification-types";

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

function lastY(doc: jsPDF, fallback: number): number {
  return (doc as JsPdfWithTable).lastAutoTable?.finalY ?? fallback;
}

function sectionBanner(
  doc: jsPDF,
  title: string,
  y: number,
): number {
  const pageH = doc.internal.pageSize.getHeight();
  const startY = y + 18 > pageH - 20 ? (doc.addPage(), 18) : y;
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(14, startY, 182, 8, 1.5, 1.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(clean(title), 17, startY + 5.4);
  return startY + 11;
}

/**
 * Builds the complete 10-section Quality Verification Report PDF via jsPDF + autoTable.
 */
export function buildQualityReportPdf(
  verification: StoredQualityVerification,
  project?: RevisionProject | null,
): jsPDF {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 44, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(52, 211, 153);
  doc.text("PACKCHANGE AI  |  MODULE 9 QUALITY VERIFICATION REPORT", 14, 15);
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text(
    clean(
      `QA Verification Report — ${project?.productName ?? verification.projectId}`,
    ),
    14,
    29,
  );
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    clean(
      `Score: ${verification.dashboard.overallQualityScore}% | Blockers: ${verification.dashboard.criticalBlockers} | Sign-Off: ${verification.signOff.status.toUpperCase()}`,
    ),
    14,
    37.5,
  );

  let y = 52;

  // 1 & 2. Project Information & Original/Revised Versions + 8. Overall Quality Score
  y = sectionBanner(
    doc,
    "1-2 & 8. Project Information, Artwork Versions & Quality Score",
    y,
  );
  autoTable(doc, {
    startY: y,
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.2 },
    bodyStyles: { fontSize: 8.2, cellPadding: 2.4 },
    columnStyles: {
      0: { cellWidth: 54, fontStyle: "bold", fillColor: [248, 250, 252] },
      1: { cellWidth: 128 },
    },
    head: [["Verification Metadata", "Detail"]],
    body: [
      ["Project", clean(project?.name ?? verification.projectId)],
      ["SKU / Market", clean(`${project?.sku ?? "-"} | ${project?.targetMarket ?? "-"}`)],
      ["Original Artwork Version", clean(`${verification.originalVersionLabel} (${verification.originalFileName})`)],
      ["Revised Artwork Version", clean(`${verification.revisedVersionLabel} (${verification.revisedFileName})`)],
      [
        "Overall Quality Score",
        clean(
          `${verification.dashboard.overallQualityScore}%${verification.dashboard.hasCappedScoreDueToCritical ? " (Capped due to unresolved Critical/High blockers)" : ""}`,
        ),
      ],
      [
        "Check Metrics",
        clean(
          `Total: ${verification.dashboard.totalChecks} | Passed: ${verification.dashboard.passedChecks} | Failed: ${verification.dashboard.failedChecks} | Warnings: ${verification.dashboard.warningChecks}`,
        ),
      ],
      [
        "QA Readiness & Progress",
        clean(
          `${verification.dashboard.verificationProgressPct}% reviewed | Critical Blockers: ${verification.dashboard.criticalBlockers} | Ready: ${verification.dashboard.qaReadyForApproval ? "YES" : "NO"}`,
        ),
      ],
      ["AI Assessment", clean(verification.aiExecutiveAssessment)],
    ],
  });
  y = lastY(doc, y + 40) + 7;

  // 3. Revision Instructions & Verification Results
  y = sectionBanner(
    doc,
    "3. Revision Instructions & Independent Verification Results",
    y,
  );
  autoTable(doc, {
    startY: y,
    theme: "striped",
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.8 },
    bodyStyles: { fontSize: 7.4, cellPadding: 2.2, valign: "top" },
    columnStyles: {
      0: { cellWidth: 22, fontStyle: "bold" },
      1: { cellWidth: 26 },
      2: { cellWidth: 44 },
      3: { cellWidth: 44 },
      4: { cellWidth: 22, fontStyle: "bold" },
      5: { cellWidth: 24 },
    },
    head: [
      ["Inst ID", "Element / Panel", "Approved Copy", "Observed Revised Text", "Outcome", "Placement"],
    ],
    body: verification.instructionVerifications.map((iv) => [
      clean(iv.instructionId),
      clean(`${iv.elementName}\n${iv.artworkPanel} P.${iv.pageNumber ?? 1}`),
      clean(iv.expectedApprovedContent),
      clean(iv.observedRevisedText),
      clean(iv.checkOutcome.toUpperCase()),
      clean(
        `Applied: ${iv.wasApplied ? "Y" : "N"}\nMatch: ${iv.matchesApprovedContent ? "Y" : "N"}\nIntact: ${iv.surroundingArtworkIntact ? "Y" : "N"}`,
      ),
    ]),
  });
  y = lastY(doc, y + 30) + 7;

  // 4. Visual Comparison Evidence
  y = sectionBanner(doc, "4. Visual Comparison Evidence", y);
  const expectedDiffs = verification.visualDiffRegions.filter(
    (d) => d.kind === "expected_changed",
  ).length;
  const unintendedDiffs = verification.visualDiffRegions.filter(
    (d) => d.kind === "unintended_change",
  );
  autoTable(doc, {
    startY: y,
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8, cellPadding: 2.4 },
    head: [["Visual Diff Metric", "Observation"]],
    body: [
      ["Expected Changed Grid Regions", String(expectedDiffs)],
      ["Unintended Changed Regions Outside Brief Boxes", String(unintendedDiffs.length)],
      [
        "Unintended Region Sample",
        clean(
          unintendedDiffs
            .slice(0, 4)
            .map((u) => `P.${u.pageNumber} (${(u.pixelDiffRatio * 100).toFixed(1)}%)`)
            .join(", ") || "None detected",
        ),
      ],
    ],
  });
  y = lastY(doc, y + 24) + 7;

  // 5. 10 Independent Packaging Quality Checks
  y = sectionBanner(doc, "5. Packaging Quality Verification Checklist (10 Checks)", y);
  autoTable(doc, {
    startY: y,
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.8 },
    bodyStyles: { fontSize: 7.5, cellPadding: 2.2, valign: "top" },
    columnStyles: {
      0: { cellWidth: 42, fontStyle: "bold" },
      1: { cellWidth: 22, fontStyle: "bold" },
      2: { cellWidth: 74 },
      3: { cellWidth: 44 },
    },
    head: [["Quality Check Category", "Status", "Evidence & Summary", "QA Review Status"]],
    body: verification.packagingChecks.map((c) => [
      clean(c.category),
      clean(c.status.toUpperCase()),
      clean(c.summary),
      clean(c.reviewStatus),
    ]),
  });
  y = lastY(doc, y + 35) + 7;

  // 6. Critical Issues, Findings & Warnings
  y = sectionBanner(doc, "6. Quality Findings (Critical Issues & Warnings)", y);
  autoTable(doc, {
    startY: y,
    theme: "striped",
    headStyles: { fillColor: [127, 29, 29], textColor: 255, fontSize: 7.8 },
    bodyStyles: { fontSize: 7.4, cellPadding: 2.2, valign: "top" },
    columnStyles: {
      0: { cellWidth: 22, fontStyle: "bold" },
      1: { cellWidth: 20, fontStyle: "bold" },
      2: { cellWidth: 66 },
      3: { cellWidth: 42 },
      4: { cellWidth: 32 },
    },
    head: [["ID", "Severity", "Issue & Evidence", "Recommended Correction", "Review Status"]],
    body:
      verification.findings.length > 0
        ? verification.findings.map((f) => [
            clean(`${f.findingId}\n${f.relatedInstructionId ?? ""}`),
            clean(f.severity.toUpperCase()),
            clean(`${f.title}: ${f.issueDescription}`),
            clean(f.recommendedCorrection),
            clean(
              `${f.verificationStatus}${f.reviewerComment ? `\nNote: ${f.reviewerComment}` : ""}`,
            ),
          ])
        : [["-", "-", "No quality findings flagged.", "-", "-"]],
  });
  y = lastY(doc, y + 30) + 7;

  // 7. Manual Intervention Decisions
  y = sectionBanner(
    doc,
    "7. Module 8 Manual Interventions & Warning Decisions",
    y,
  );
  autoTable(doc, {
    startY: y,
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.8 },
    bodyStyles: { fontSize: 7.5, cellPadding: 2.2, valign: "top" },
    head: [["ID / Inst", "Element & Kind", "Issue / Warnings", "Manual QA Decision & Note"]],
    body:
      verification.manualInterventionItems.length > 0
        ? verification.manualInterventionItems.map((m) => [
            clean(`${m.id}\n${m.instructionId ?? ""}`),
            clean(`${m.elementName}\n(${m.sourceKind})`),
            clean(m.issueDescription),
            clean(
              `${m.reviewStatus}${m.reviewerComment ? ` - ${m.reviewerComment}` : ""}`,
            ),
          ])
        : [["-", "-", "Zero Module 8 warnings or manual interventions.", "-"]],
  });
  y = lastY(doc, y + 25) + 7;

  // 9 & 10. Reviewer Comments & Final QA Sign-Off
  y = sectionBanner(doc, "9 & 10. Reviewer Comments & Final QA Sign-Off", y);
  autoTable(doc, {
    startY: y,
    theme: "grid",
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8, cellPadding: 2.4 },
    head: [["Timestamp", "Actor", "Decision", "Comments / Sign-Off Note"]],
    body: verification.signOff.history.map((h) => [
      clean(h.timestamp.replace("T", " ").slice(0, 19)),
      clean(h.actor),
      clean(h.decision),
      clean(h.note),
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
        `PackChange AI Quality Report | ${verification.revisedVersionLabel} | Score ${verification.dashboard.overallQualityScore}%`,
      ),
      14,
      pageHeight - 9,
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - 34, pageHeight - 9);
  }

  return doc;
}

export function downloadQualityReportPdf(
  verification: StoredQualityVerification,
  project?: RevisionProject | null,
): void {
  const doc = buildQualityReportPdf(verification, project);
  const sku = (project?.sku || verification.projectId).replace(
    /[^a-zA-Z0-9_-]+/g,
    "-",
  );
  doc.save(`${sku}-Quality-Verification-${verification.revisedVersionLabel}.pdf`);
}
