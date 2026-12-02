/* eslint-disable @next/next/no-img-element */
"use client";

import { useState } from "react";
import type {
  AnalyzedChange,
  ArtworkElement,
  Conflict,
  DoNotChange,
  MissingInfo,
  RequestedChange,
} from "@/lib/types";

interface StepReviewBriefProps {
  elements: ArtworkElement[];
  requestedChanges: RequestedChange[];
  conflicts: Conflict[];
  missingInfo: MissingInfo[];
  userAnswers: Record<string, string>;
  rows: AnalyzedChange[];
  doNotChange: DoNotChange[];
  imagePreviewUrl: string | null;
  isFinalized: boolean;
  onUpdateRowStatus: (
    rowId: string,
    status: AnalyzedChange["status"],
    newValue?: string,
  ) => void;
  onFinalizeBrief: () => void;
  onReopenReview: () => void;
  onExportCsv: () => void;
  onPrintPdf: () => void;
  onBack: () => void;
}

function ConfidenceBadge({ confidence }: { confidence: number }) {
  const pct = Math.round(confidence * 100);
  const needsHumanCheck = confidence < 0.7;
  const style = needsHumanCheck
    ? "bg-amber-50 text-amber-900 border-amber-300"
    : "bg-emerald-50 text-emerald-800 border-emerald-200";

  return (
    <div className="flex flex-wrap items-center gap-1">
      <span
        className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${style}`}
      >
        Confidence: {pct}%
      </span>
      {needsHumanCheck && (
        <span className="inline-block rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
          needs human check
        </span>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: AnalyzedChange["status"] }) {
  const styles: Record<AnalyzedChange["status"], string> = {
    pending: "bg-stone-100 text-stone-700 border-stone-300",
    accepted: "bg-emerald-50 text-emerald-800 border-emerald-300",
    edited: "bg-blue-50 text-blue-800 border-blue-300",
    rejected: "bg-rose-50 text-rose-700 border-rose-300",
  };
  return (
    <span
      className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-semibold uppercase ${styles[status]}`}
    >
      {status}
    </span>
  );
}

interface DerivationEvidence {
  summary: string;
  emailQuote?: string;
  artworkText?: string;
  userAnswer?: string;
}

function buildDerivationEvidence(
  row: AnalyzedChange,
  elementsById: Map<string, ArtworkElement>,
  requestedById: Map<string, RequestedChange>,
  conflictsById: Map<string, Conflict>,
  missingById: Map<string, MissingInfo>,
  userAnswers: Record<string, string>,
): DerivationEvidence {
  const element = elementsById.get(row.element_id);
  const requested = requestedById.get(row.source_ref);
  const artworkText = element?.text?.trim() || undefined;
  const emailQuote = requested?.email_quote?.trim() || undefined;

  if (row.source === "user_answer") {
    const rawAnswer = userAnswers[row.source_ref]?.trim();
    const question =
      conflictsById.get(row.source_ref)?.question ??
      missingById.get(row.source_ref)?.question;
    const answerText = rawAnswer
      ? question
        ? `${question} -> "${rawAnswer}"`
        : `"${rawAnswer}"`
      : undefined;

    const parts = [
      answerText ? `User answer: ${answerText}` : null,
      artworkText ? `Artwork text: "${artworkText}"` : null,
    ].filter(Boolean);

    return {
      summary: parts.join(" | ") || row.reason,
      userAnswer: answerText,
      artworkText,
    };
  }

  const parts = [
    emailQuote ? `Email quote: "${emailQuote}"` : null,
    artworkText ? `Artwork text: "${artworkText}"` : null,
  ].filter(Boolean);

  return {
    summary: parts.join(" | ") || row.reason,
    emailQuote,
    artworkText,
  };
}

export function StepReviewBrief({
  elements,
  requestedChanges,
  conflicts,
  missingInfo,
  userAnswers,
  rows,
  doNotChange,
  imagePreviewUrl,
  isFinalized,
  onUpdateRowStatus,
  onFinalizeBrief,
  onReopenReview,
  onExportCsv,
  onPrintPdf,
  onBack,
}: StepReviewBriefProps) {
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [draftNewValue, setDraftNewValue] = useState("");
  const [hoveredElementId, setHoveredElementId] = useState<string | null>(null);

  const elementsById = new Map(elements.map((el) => [el.id, el]));
  const requestedById = new Map(requestedChanges.map((chg) => [chg.id, chg]));
  const conflictsById = new Map(conflicts.map((c) => [c.id, c]));
  const missingById = new Map(missingInfo.map((m) => [m.id, m]));

  const reviewedCount = rows.filter((r) => r.status !== "pending").length;
  const lowConfidenceCount = rows.filter((r) => r.confidence < 0.7).length;
  const allRowsReviewed = rows.length > 0 && reviewedCount === rows.length;

  const hoveredElement = hoveredElementId
    ? elementsById.get(hoveredElementId)
    : undefined;
  const hoveredBbox = hoveredElement?.bbox;

  const startEdit = (row: AnalyzedChange) => {
    setEditingRowId(row.id);
    setDraftNewValue(row.new_value);
  };

  const saveEdit = (rowId: string) => {
    onUpdateRowStatus(rowId, "edited", draftNewValue);
    setEditingRowId(null);
    setDraftNewValue("");
  };

  return (
    <div className="space-y-6">
      {/* Screen header & actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h2 className="text-lg font-semibold text-stone-900">
            Step 3 — Review Brief &amp; Export
          </h2>
          <p className="text-sm text-stone-500">
            Accept, inline-edit, or reject every row ({reviewedCount} of {rows.length} reviewed
            {lowConfidenceCount > 0
              ? ` • ${lowConfidenceCount} flagged for human check`
              : ""}
            ) before finalizing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            ← Back to Questions
          </button>

          {!isFinalized ? (
            <button
              type="button"
              onClick={onFinalizeBrief}
              disabled={!allRowsReviewed}
              title={
                allRowsReviewed
                  ? "Finalize brief for agency handoff"
                  : "Accept, edit, or reject all rows first"
              }
              className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:bg-stone-300"
            >
              Finalize
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onReopenReview}
                className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
              >
                Reopen Review
              </button>
              <button
                type="button"
                onClick={onExportCsv}
                className="rounded-lg border border-stone-900 bg-white px-3.5 py-2 text-sm font-medium text-stone-900 hover:bg-stone-100"
              >
                Export CSV
              </button>
              <button
                type="button"
                onClick={onPrintPdf}
                className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800"
              >
                Print / Save PDF
              </button>
            </>
          )}
        </div>
      </div>

      {/* Print-only header */}
      <div className="hidden border-b border-stone-300 pb-3 print:block">
        <h1 className="text-xl font-bold text-stone-900">
          Packaging Artwork Revision Brief
        </h1>
        <p className="text-xs text-stone-600">
          Generated {new Date().toLocaleDateString()} • {rows.length} revision items • {doNotChange.length} locked elements
        </p>
      </div>

      {isFinalized && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 print:hidden">
          <span className="font-medium">
            Brief finalized. Export as CSV or open the printable PDF view.
          </span>
          <span className="text-xs text-emerald-800">
            Accepted/Edited: {rows.filter((r) => r.status === "accepted" || r.status === "edited").length} • Rejected:{" "}
            {rows.filter((r) => r.status === "rejected").length}
          </span>
        </div>
      )}

      {/* Main grid: Brief table (left) + Artwork bbox overlay (right) */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          {/* Review Table */}
          <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white shadow-xs">
            <table className="min-w-full divide-y divide-stone-200 text-left text-xs">
              <thead className="bg-stone-50 text-stone-700">
                <tr>
                  <th className="px-3 py-3 font-semibold">Element</th>
                  <th className="px-3 py-3 font-semibold">
                    Current value on artwork
                  </th>
                  <th className="px-3 py-3 font-semibold">New value</th>
                  <th className="px-3 py-3 font-semibold">
                    Location on artwork
                  </th>
                  <th className="px-3 py-3 font-semibold">Reason for change</th>
                  <th className="px-3 py-3 font-semibold">Source</th>
                  <th className="px-3 py-3 font-semibold print:hidden">
                    Review
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 bg-white">
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-stone-400"
                    >
                      No revision rows generated.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    const matchedElement = elementsById.get(row.element_id);
                    const isEditing = editingRowId === row.id;
                    const isRejected = row.status === "rejected";
                    const derivation = buildDerivationEvidence(
                      row,
                      elementsById,
                      requestedById,
                      conflictsById,
                      missingById,
                      userAnswers,
                    );

                    return (
                      <tr
                        key={row.id}
                        onMouseEnter={() => setHoveredElementId(row.element_id)}
                        onMouseLeave={() => setHoveredElementId(null)}
                        className={`align-top transition-colors hover:bg-amber-50/40 ${
                          isRejected ? "bg-stone-50/70 opacity-60" : ""
                        }`}
                      >
                        <td className="px-3 py-3">
                          <div className="font-semibold text-stone-900">
                            {matchedElement?.label ?? row.element_id}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-stone-500">
                            {row.element_id}
                          </div>
                          <div className="mt-1.5 flex flex-col items-start gap-1">
                            <ConfidenceBadge confidence={row.confidence} />
                            <StatusBadge status={row.status} />
                          </div>
                        </td>

                        <td className="max-w-48 px-3 py-3 text-stone-700 whitespace-pre-wrap">
                          {row.current_value || "—"}
                        </td>

                        <td className="min-w-48 max-w-60 px-3 py-3 text-stone-900">
                          {isEditing ? (
                            <div className="space-y-2">
                              <textarea
                                value={draftNewValue}
                                onChange={(e) => setDraftNewValue(e.target.value)}
                                rows={3}
                                className="w-full rounded border border-amber-500 bg-white p-1.5 text-xs text-stone-900 focus:outline-none"
                              />
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => saveEdit(row.id)}
                                  className="rounded bg-stone-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-stone-800"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingRowId(null)}
                                  className="rounded border border-stone-300 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <span
                              className={`whitespace-pre-wrap ${
                                isRejected ? "line-through" : "font-medium"
                              }`}
                            >
                              {row.new_value || "—"}
                            </span>
                          )}
                        </td>

                        <td className="max-w-40 px-3 py-3 text-stone-700">
                          {row.location}
                        </td>

                        <td className="max-w-56 px-3 py-3 text-stone-700">
                          {row.reason}
                        </td>

                        <td className="px-3 py-3">
                          <div className="flex flex-col items-start gap-1.5">
                            {row.source === "implied" && (
                              <span className="rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-semibold text-purple-800">
                                Implied
                              </span>
                            )}
                            {row.source === "user_answer" && (
                              <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                                User Answer
                              </span>
                            )}
                            {row.source === "email" && (
                              <span className="rounded-full border border-stone-200 bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                                Email
                              </span>
                            )}
                            <span className="font-mono text-[11px] text-stone-500">
                              {row.source_ref}
                            </span>

                            {/* How this was derived tooltip */}
                            <div className="group relative inline-block print:hidden">
                              <button
                                type="button"
                                title={derivation.summary}
                                className="inline-flex items-center gap-1 rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[10px] font-medium text-stone-600 hover:border-stone-400 hover:text-stone-900 focus:outline-none"
                              >
                                <span aria-hidden="true">?</span>
                                How this was derived
                              </button>
                              <div
                                role="tooltip"
                                className="pointer-events-none invisible absolute right-0 top-full z-20 mt-1.5 w-72 rounded-lg border border-stone-200 bg-stone-900 p-2.5 text-[11px] leading-relaxed text-stone-100 opacity-0 shadow-lg transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
                              >
                                <p className="font-semibold text-amber-300">
                                  Derivation Evidence
                                </p>
                                {derivation.emailQuote && (
                                  <p className="mt-1">
                                    <span className="font-semibold text-stone-300">
                                      Email quote:{" "}
                                    </span>
                                    &ldquo;{derivation.emailQuote}&rdquo;
                                  </p>
                                )}
                                {derivation.artworkText && (
                                  <p className="mt-1">
                                    <span className="font-semibold text-stone-300">
                                      Artwork text:{" "}
                                    </span>
                                    &ldquo;{derivation.artworkText}&rdquo;
                                  </p>
                                )}
                                {derivation.userAnswer && (
                                  <p className="mt-1">
                                    <span className="font-semibold text-stone-300">
                                      Your answer:{" "}
                                    </span>
                                    {derivation.userAnswer}
                                  </p>
                                )}
                                {!derivation.emailQuote &&
                                  !derivation.artworkText &&
                                  !derivation.userAnswer && (
                                    <p className="mt-1 text-stone-300">
                                      {row.reason}
                                    </p>
                                  )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-3 py-3 print:hidden">
                          {!isFinalized && !isEditing && (
                            <div className="flex flex-col gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateRowStatus(row.id, "accepted")
                                }
                                className={`rounded border px-2 py-1 text-[11px] font-medium transition ${
                                  row.status === "accepted"
                                    ? "border-emerald-700 bg-emerald-600 text-white"
                                    : "border-stone-300 bg-white text-stone-700 hover:bg-emerald-50"
                                }`}
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() => startEdit(row)}
                                className={`rounded border px-2 py-1 text-[11px] font-medium transition ${
                                  row.status === "edited"
                                    ? "border-blue-700 bg-blue-600 text-white"
                                    : "border-stone-300 bg-white text-stone-700 hover:bg-blue-50"
                                }`}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateRowStatus(row.id, "rejected")
                                }
                                className={`rounded border px-2 py-1 text-[11px] font-medium transition ${
                                  row.status === "rejected"
                                    ? "border-rose-700 bg-rose-600 text-white"
                                    : "border-stone-300 bg-white text-stone-700 hover:bg-rose-50"
                                }`}
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Separate Do NOT change list below the table */}
          <section className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-stone-900">
                Do NOT change ({doNotChange.length})
              </h3>
              <span className="text-xs text-stone-500">
                Locked artwork elements
              </span>
            </div>
            {doNotChange.length === 0 ? (
              <p className="mt-3 text-xs text-stone-400">
                No locked elements listed.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-stone-100 text-sm">
                {doNotChange.map((item, idx) => (
                  <li
                    key={`${item.element}-${idx}`}
                    className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
                  >
                    <span className="font-medium text-stone-900">
                      {item.element}
                    </span>
                    <span className="text-xs text-stone-600">{item.reason}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Uploaded artwork preview with hover bbox highlight */}
        <aside className="xl:sticky xl:top-6 xl:self-start">
          <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
            <h3 className="text-sm font-semibold text-stone-900">
              Artwork Reference
            </h3>
            <p className="mt-0.5 text-xs text-stone-500 print:hidden">
              Hover any row to highlight its region on the pack.
            </p>

            {imagePreviewUrl ? (
              <div className="relative mt-3 overflow-hidden rounded-lg border border-stone-200 bg-stone-50">
                <img
                  src={imagePreviewUrl}
                  alt="Uploaded packaging artwork"
                  className="block h-auto w-full"
                />
                {hoveredBbox && (
                  <div
                    style={{
                      left: `${hoveredBbox.x * 100}%`,
                      top: `${hoveredBbox.y * 100}%`,
                      width: `${hoveredBbox.width * 100}%`,
                      height: `${hoveredBbox.height * 100}%`,
                    }}
                    className="pointer-events-none absolute border-2 border-amber-500 bg-amber-400/20 shadow-[0_0_0_9999px_rgba(28,25,23,0.22)] transition-all duration-150"
                  >
                    <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow">
                      {hoveredElement?.label ?? hoveredElementId}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-3 flex h-48 items-center justify-center rounded-lg border border-dashed border-stone-300 bg-stone-50 text-xs text-stone-400">
                No artwork preview available
              </div>
            )}

            <div className="mt-2.5 min-h-5 text-xs text-stone-600 print:hidden">
              {hoveredElement ? (
                hoveredBbox ? (
                  <span>
                    Highlighting <strong>{hoveredElement.label}</strong> (
                    {hoveredElement.region})
                  </span>
                ) : (
                  <span>
                    <strong>{hoveredElement.label}</strong> ({hoveredElement.region}) — no bounding box coordinates
                  </span>
                )
              ) : (
                <span className="text-stone-400">
                  Hover a table row to inspect its artwork location.
                </span>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
