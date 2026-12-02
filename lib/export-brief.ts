import type { AnalyzedChange, ArtworkElement, DoNotChange } from "@/lib/types";

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatSourceLabel(row: AnalyzedChange): string {
  const base =
    row.source === "implied"
      ? "Implied"
      : row.source === "user_answer"
        ? "User Answer"
        : "Email";
  return row.source_ref ? `${base} (${row.source_ref})` : base;
}

/**
 * Serializes the reviewed Brief (revision rows + Do NOT change list)
 * into an RFC-4180 CSV string for design-agency handoff.
 */
export function buildBriefCsv(
  rows: AnalyzedChange[],
  doNotChange: DoNotChange[],
  elementsById: Map<string, ArtworkElement>,
): string {
  const lines: string[] = [];

  lines.push(
    [
      "Element",
      "Element ID",
      "Current value on artwork",
      "New value",
      "Location on artwork",
      "Reason for change",
      "Source",
      "Confidence",
      "Status",
    ]
      .map(escapeCsvCell)
      .join(","),
  );

  for (const row of rows) {
    const matched = elementsById.get(row.element_id);
    const elementLabel = matched?.label ?? row.element_id;

    lines.push(
      [
        elementLabel,
        row.element_id,
        row.current_value,
        row.new_value,
        row.location,
        row.reason,
        formatSourceLabel(row),
        `${Math.round(row.confidence * 100)}%`,
        row.status,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  if (doNotChange.length > 0) {
    lines.push("");
    lines.push(["DO NOT CHANGE", "Reason"].map(escapeCsvCell).join(","));
    for (const item of doNotChange) {
      lines.push([item.element, item.reason].map(escapeCsvCell).join(","));
    }
  }

  return lines.join("\r\n");
}

/**
 * Triggers a client-side CSV file download.
 */
export function downloadCsv(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
