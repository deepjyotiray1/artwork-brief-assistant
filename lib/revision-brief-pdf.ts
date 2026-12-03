import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { StoredRevisionBrief } from "@/lib/revision-brief-types";

type JsPdfWithTable = jsPDF & {
  lastAutoTable?: {
    finalY: number;
  };
};

function sanitizePdfText(value: string | null | undefined): string {
  if (!value) return "-";
  return value
    .replace(/\u2192/g, "->")
    .replace(/\u2014/g, " - ")
    .replace(/\u2013/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, "-")
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, "?");
}

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const withTable = doc as JsPdfWithTable;
  return withTable.lastAutoTable?.finalY ?? fallbackY;
}

function ensureSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - 20) {
    doc.addPage();
    return 20;
  }
  return currentY;
}

function addSectionHeader(
  doc: jsPDF,
  numberLabel: string,
  title: string,
  y: number,
): number {
  let nextY = ensureSpace(doc, y, 20);
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(14, nextY, 182, 8.5, 1.5, 1.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(`${numberLabel}. ${title}`), 17, nextY + 5.7);
  nextY += 12;
  return nextY;
}

function addWrappedParagraph(
  doc: jsPDF,
  text: string,
  y: number,
  maxWidth = 182,
): number {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const lines = doc.splitTextToSize(sanitizePdfText(text), maxWidth) as string[];
  let cursorY = y;
  for (const line of lines) {
    cursorY = ensureSpace(doc, cursorY, 6);
    doc.text(line, 14, cursorY);
    cursorY += 4.6;
  }
  return cursorY + 3;
}

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Generates an enterprise-grade, multi-section PDF Revision Brief directly
 * from the saved `StoredRevisionBrief` snapshot using jsPDF + jspdf-autotable.
 */
export function buildRevisionBriefPdfDoc(brief: StoredRevisionBrief): jsPDF {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const ov = brief.overview;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // =========================================================================
  // 1. COVER PAGE
  // =========================================================================
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 64, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(96, 165, 250);
  doc.text("PACKCHANGE AI  |  PACKAGING CREATIVE OPERATIONS", 16, 18);

  doc.setFontSize(22);
  doc.setTextColor(255, 255, 255);
  doc.text("Packaging Artwork Revision Brief", 16, 33);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(203, 213, 225);
  doc.text(
    sanitizePdfText(`${ov.project_name} (${ov.sku})`),
    16,
    43,
  );

  // Status badge on cover
  const statusColor: [number, number, number] =
    brief.overallStatus === "Approved"
      ? [16, 185, 129]
      : brief.overallStatus === "Rejected"
        ? [239, 68, 68]
        : [245, 158, 11];
  doc.setFillColor(...statusColor);
  doc.roundedRect(16, 50, 56, 7.5, 1.5, 1.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text(
    sanitizePdfText(`STATUS: ${brief.overallStatus.toUpperCase()}`),
    19,
    55,
  );

  // Metadata card on cover
  autoTable(doc, {
    startY: 76,
    theme: "grid",
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: 255,
      fontSize: 9,
      fontStyle: "bold",
    },
    bodyStyles: { fontSize: 9.2, textColor: [30, 41, 59], cellPadding: 3.5 },
    columnStyles: {
      0: { cellWidth: 52, fontStyle: "bold", fillColor: [248, 250, 252] },
      1: { cellWidth: 130 },
    },
    head: [["Project & Revision Metadata", "Value"]],
    body: [
      ["Project Name", sanitizePdfText(ov.project_name)],
      ["Product Name", sanitizePdfText(ov.product_name)],
      ["SKU Code", sanitizePdfText(ov.sku)],
      ["Target Market", sanitizePdfText(ov.target_market)],
      ["Brief Version", sanitizePdfText(`${brief.versionLabel} (${brief.revisionId})`)],
      ["Artwork Version Transition", sanitizePdfText(`${ov.current_version} -> ${ov.proposed_version}`)],
      ["Revision Date", sanitizePdfText(ov.revision_date)],
      ["Overall Brief Status", sanitizePdfText(brief.overallStatus)],
      [
        "Sign-Off / Approver",
        sanitizePdfText(
          brief.approvalRecord.approved_by
            ? `${brief.approvalRecord.approved_by} (${brief.approvalRecord.approved_at?.slice(0, 10) ?? ""})`
            : brief.approvalRecord.reviewer_name || "Pending Final Sign-Off",
        ),
      ],
      ["AI Engine Model", sanitizePdfText(brief.modelUsed)],
    ],
  });

  // Cover KPI summary
  const approvedItems = brief.instructions.filter((i) => i.item_status === "approved").length;
  const rejectedItems = brief.instructions.filter((i) => i.item_status === "rejected").length;
  const pendingItems = brief.instructions.filter((i) => i.item_status === "pending").length;
  const modItems = brief.instructions.filter((i) => i.item_status === "modification_requested").length;

  const afterCoverMetaY = getLastTableY(doc, 175) + 8;
  autoTable(doc, {
    startY: afterCoverMetaY,
    theme: "grid",
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 10, fontStyle: "bold", halign: "center" },
    head: [
      [
        "Total Instructions",
        "Approved",
        "Pending / Mod Req",
        "Rejected",
        "Unresolved Items",
      ],
    ],
    body: [
      [
        String(brief.instructions.length),
        String(approvedItems),
        String(pendingItems + modItems),
        String(rejectedItems),
        String(brief.unresolved_items.length),
      ],
    ],
  });

  if (brief.isOutdated) {
    const warnY = getLastTableY(doc, 210) + 8;
    doc.setFillColor(254, 243, 199);
    doc.roundedRect(14, warnY, 182, 14, 1.5, 1.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(146, 64, 14);
    doc.text(
      "WARNING: Upstream artwork, change impact, or clarification inputs changed after this brief was generated.",
      17,
      warnY + 8.5,
    );
  }

  // Page 2 onwards: Sections 2-10
  doc.addPage();
  let y = 18;

  // =========================================================================
  // 2. REVISION OVERVIEW
  // =========================================================================
  y = addSectionHeader(doc, "2", "Revision Overview", y);
  y = addWrappedParagraph(doc, `Summary: ${ov.revision_summary}`, y);
  y = addWrappedParagraph(doc, `Reason for Revision: ${ov.reason_for_revision}`, y);

  // =========================================================================
  // 3. EXECUTIVE SUMMARY
  // =========================================================================
  y = addSectionHeader(doc, "3", "Executive Summary", y);
  y = addWrappedParagraph(doc, ov.executive_summary, y);

  // =========================================================================
  // 4. DETAILED CHANGE INSTRUCTIONS
  // =========================================================================
  y = addSectionHeader(doc, "4", "Detailed Change Instructions", y);
  autoTable(doc, {
    startY: y,
    theme: "striped",
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 7.8, cellPadding: 2.3, valign: "top" },
    columnStyles: {
      0: { cellWidth: 20, fontStyle: "bold" },
      1: { cellWidth: 26 },
      2: { cellWidth: 24 },
      3: { cellWidth: 38 },
      4: { cellWidth: 50 },
      5: { cellWidth: 24, fontStyle: "bold" },
    },
    head: [
      [
        "ID",
        "Element / Category",
        "Panel",
        "Exact Action & Evidence",
        "Proposed Content",
        "Status",
      ],
    ],
    body: brief.instructions.map((inst) => [
      sanitizePdfText(
        `${inst.id}${inst.element_id ? `\n(${inst.element_id})` : ""}`,
      ),
      sanitizePdfText(`${inst.element_name}\n[${inst.change_category}]`),
      sanitizePdfText(
        `${inst.artwork_panel}${inst.page_number ? `\nP.${inst.page_number}` : ""}`,
      ),
      sanitizePdfText(
        `${inst.exact_action}\nSource: ${inst.instruction_source}`,
      ),
      sanitizePdfText(inst.proposed_content),
      sanitizePdfText(
        `${formatStatusLabel(inst.item_status)}${inst.is_blocked_or_unresolved ? "\n[BLOCKED]" : ""}`,
      ),
    ]),
  });
  y = getLastTableY(doc, y + 20) + 7;

  // =========================================================================
  // 5. PANEL-WISE CHANGES
  // =========================================================================
  y = addSectionHeader(doc, "5", "Panel-Wise Changes", y);
  const instMap = new Map(brief.instructions.map((i) => [i.id, i]));
  autoTable(doc, {
    startY: y,
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.2, cellPadding: 2.5, valign: "top" },
    columnStyles: {
      0: { cellWidth: 38, fontStyle: "bold" },
      1: { cellWidth: 34 },
      2: { cellWidth: 110 },
    },
    head: [["Packaging Panel", "Instruction IDs", "Assigned Revisions"]],
    body:
      brief.panel_groups.length > 0
        ? brief.panel_groups.map((pg) => {
            const lines = pg.instruction_ids
              .map((id) => {
                const inst = instMap.get(id);
                return inst
                  ? `- ${inst.id} (${inst.element_name}): ${inst.exact_action}`
                  : `- ${id}`;
              })
              .join("\n");
            return [
              sanitizePdfText(pg.panel_name),
              sanitizePdfText(pg.instruction_ids.join(", ")),
              sanitizePdfText(lines || pg.summary),
            ];
          })
        : [["-", "-", "No panel groups generated."]],
  });
  y = getLastTableY(doc, y + 20) + 7;

  // =========================================================================
  // 6. ORIGINAL VS PROPOSED ARTWORK COMPARISON
  // =========================================================================
  y = addSectionHeader(doc, "6", "Original vs Proposed Comparison", y);
  autoTable(doc, {
    startY: y,
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.2 },
    bodyStyles: { fontSize: 8, cellPadding: 2.5, valign: "top" },
    columnStyles: {
      0: { cellWidth: 26, fontStyle: "bold" },
      1: { cellWidth: 62 },
      2: { cellWidth: 66 },
      3: { cellWidth: 28 },
    },
    head: [["ID / Element", "Original Artwork Content", "Proposed Content", "Review Decision"]],
    body: brief.instructions.map((inst) => [
      sanitizePdfText(`${inst.id}\n${inst.element_name}`),
      sanitizePdfText(inst.current_content || "(New / Not on artwork)"),
      sanitizePdfText(
        inst.proposed_content +
          (inst.proposed_content !== inst.original_ai_proposed_content
            ? `\n[Edited from AI draft: ${inst.original_ai_proposed_content}]`
            : ""),
      ),
      sanitizePdfText(
        `${formatStatusLabel(inst.item_status)}${inst.reviewer_comment ? `\nNote: ${inst.reviewer_comment}` : ""}`,
      ),
    ]),
  });
  y = getLastTableY(doc, y + 20) + 7;

  // =========================================================================
  // 7. DOWNSTREAM DEPENDENCIES & TECHNICAL IMPACTS
  // =========================================================================
  y = addSectionHeader(
    doc,
    "7",
    "Downstream Dependencies & Technical Impacts",
    y,
  );
  autoTable(doc, {
    startY: y,
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.2 },
    bodyStyles: { fontSize: 8.2, cellPadding: 2.5, valign: "top" },
    columnStyles: {
      0: { cellWidth: 34, fontStyle: "bold" },
      1: { cellWidth: 28 },
      2: { cellWidth: 88 },
      3: { cellWidth: 32 },
    },
    head: [["Area", "Status", "Dependency Description & Notes", "Related IDs"]],
    body:
      brief.downstream_dependencies.length > 0
        ? brief.downstream_dependencies.map((d) => [
            sanitizePdfText(d.area),
            sanitizePdfText(formatStatusLabel(d.status)),
            sanitizePdfText(
              `${d.description}${d.notes ? `\nNotes: ${d.notes}` : ""}`,
            ),
            sanitizePdfText(d.related_instruction_ids.join(", ") || "-"),
          ])
        : [["-", "-", "No downstream dependencies recorded.", "-"]],
  });
  y = getLastTableY(doc, y + 20) + 7;

  // =========================================================================
  // 8. UNRESOLVED ITEMS & BLOCKERS
  // =========================================================================
  y = addSectionHeader(doc, "8", "Unresolved Items & Blockers", y);
  if (brief.unresolved_items.length === 0) {
    y = addWrappedParagraph(
      doc,
      "All clarifications, conflicts, and verification items were resolved prior to generating this brief.",
      y,
    );
  } else {
    autoTable(doc, {
      startY: y,
      theme: "grid",
      headStyles: { fillColor: [127, 29, 29], textColor: 255, fontSize: 8.2 },
      bodyStyles: { fontSize: 8.2, cellPadding: 2.5, valign: "top" },
      columnStyles: {
        0: { cellWidth: 26, fontStyle: "bold" },
        1: { cellWidth: 22 },
        2: { cellWidth: 102 },
        3: { cellWidth: 32 },
      },
      head: [["ID / Kind", "Severity", "Issue / Required Resolution", "Blocking IDs"]],
      body: brief.unresolved_items.map((u) => [
        sanitizePdfText(`${u.id}\n${formatStatusLabel(u.kind)}`),
        sanitizePdfText(u.severity.toUpperCase()),
        sanitizePdfText(`${u.title}: ${u.description}`),
        sanitizePdfText(u.blocking_instruction_ids.join(", ") || "-"),
      ]),
    });
    y = getLastTableY(doc, y + 20) + 7;
  }

  // =========================================================================
  // 9. FINAL APPROVAL CHECKLIST
  // =========================================================================
  y = addSectionHeader(doc, "9", "Final Approval Checklist", y);
  autoTable(doc, {
    startY: y,
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.2 },
    bodyStyles: { fontSize: 8.2, cellPadding: 2.4 },
    columnStyles: {
      0: { cellWidth: 24 },
      1: { cellWidth: 30 },
      2: { cellWidth: 102 },
      3: { cellWidth: 26, halign: "center", fontStyle: "bold" },
    },
    head: [["ID", "Owner Role", "Verification Step", "Checked"]],
    body:
      brief.checklist.length > 0
        ? brief.checklist.map((c) => [
            sanitizePdfText(c.id),
            sanitizePdfText(c.role),
            sanitizePdfText(c.label),
            c.completed ? "YES" : "NO",
          ])
        : [["-", "-", "No checklist items specified.", "-"]],
  });
  y = getLastTableY(doc, y + 20) + 7;

  // =========================================================================
  // 10. APPROVAL & REVIEWER AUDIT LOG
  // =========================================================================
  y = addSectionHeader(doc, "10", "Approval & Reviewer Sign-Off", y);
  autoTable(doc, {
    startY: y,
    theme: "grid",
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.2 },
    bodyStyles: { fontSize: 8.2, cellPadding: 2.4 },
    columnStyles: {
      0: { cellWidth: 34 },
      1: { cellWidth: 28, fontStyle: "bold" },
      2: { cellWidth: 38 },
      3: { cellWidth: 82 },
    },
    head: [["Timestamp", "Decision Status", "Actor / Reviewer", "Notes"]],
    body: brief.approvalRecord.decision_history.map((entry) => [
      sanitizePdfText(entry.timestamp.replace("T", " ").slice(0, 19)),
      sanitizePdfText(entry.status),
      sanitizePdfText(entry.actor),
      sanitizePdfText(entry.note),
    ]),
  });

  // Add page numbers & footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      sanitizePdfText(
        `PackChange AI Revision Brief | ${ov.sku} | ${brief.versionLabel} (${brief.overallStatus})`,
      ),
      14,
      pageHeight - 9,
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - 34, pageHeight - 9);
  }

  return doc;
}

export function createRevisionBriefPdfBlob(brief: StoredRevisionBrief): Blob {
  const doc = buildRevisionBriefPdfDoc(brief);
  return doc.output("blob");
}

export function getRevisionBriefPdfFilename(brief: StoredRevisionBrief): string {
  const safeSku = brief.overview.sku
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${safeSku || brief.projectId}-Revision-Brief-${brief.versionLabel}.pdf`;
}

export function downloadRevisionBriefPdf(brief: StoredRevisionBrief): void {
  const doc = buildRevisionBriefPdfDoc(brief);
  doc.save(getRevisionBriefPdfFilename(brief));
}
