"use client";

import Link from "next/link";
import { useState } from "react";
import {
  CheckIcon,
  CrosshairIcon,
  EditIcon,
  XIcon,
} from "@/components/icons";
import type {
  ChangeImpactFinding,
  FindingHumanDecision,
} from "@/lib/change-impact-types";

interface EvidenceDetailPanelProps {
  projectId: string;
  finding: ChangeImpactFinding | null;
  onUpdateDecision: (params: {
    findingId: string;
    decision: FindingHumanDecision;
    updatedValue?: string;
    reviewerNote?: string;
  }) => void;
}

export function EvidenceDetailPanel({
  projectId,
  finding,
  onUpdateDecision,
}: EvidenceDetailPanelProps) {
  const [isEditingValue, setIsEditingValue] = useState(false);
  const [draftValue, setDraftValue] = useState(finding?.updated_value ?? "");
  const [noteDraft, setNoteDraft] = useState(finding?.reviewer_note ?? "");

  if (!finding) {
    return (
      <aside className="flex min-h-[540px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs">
        <CrosshairIcon className="h-7 w-7 text-slate-300" />
        <h3 className="mt-3 text-sm font-semibold text-slate-900">
          Detailed Evidence Panel
        </h3>
        <p className="mt-1 max-w-[240px] text-xs leading-relaxed text-slate-500">
          Click any finding in the Change Impact Table or Dependency Graph to inspect AI reasoning, email quotes, specification links, and review controls.
        </p>
      </aside>
    );
  }

  const canLocate = Boolean(finding.element_id && finding.bounding_box);
  const locateHref = `/projects/${projectId}/artwork?elementId=${encodeURIComponent(
    finding.element_id ?? "",
  )}`;

  const handleSaveEditedValue = () => {
    if (!draftValue.trim()) return;
    onUpdateDecision({
      findingId: finding.id,
      decision: "edited",
      updatedValue: draftValue.trim(),
      reviewerNote: noteDraft,
    });
    setIsEditingValue(false);
  };

  return (
    <aside className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      {/* Header */}
      <div className="border-b border-slate-100 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="font-mono text-[11px] font-semibold text-indigo-600">
              {finding.id} • {finding.dependency_category}
            </span>
            <h3 className="mt-0.5 text-sm font-semibold text-slate-900">
              {finding.element_name}
            </h3>
          </div>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
            {Math.round(finding.confidence * 100)}%
          </span>
        </div>

        {canLocate ? (
          <Link
            href={locateHref}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            <CrosshairIcon className="h-3.5 w-3.5" />
            Locate on Artwork
          </Link>
        ) : (
          <button
            type="button"
            disabled
            className="mt-3 inline-flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-400"
          >
            <CrosshairIcon className="h-3.5 w-3.5" />
            No Artwork Coordinates Linked
          </button>
        )}
      </div>

      {/* Evidence Fields */}
      <div className="space-y-3.5 p-4 text-xs">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Original Extracted Text
          </p>
          <div className="mt-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] whitespace-pre-wrap text-slate-800">
            {finding.current_value || "—"}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Proposed New Text
            </p>
            {!isEditingValue && (
              <button
                type="button"
                onClick={() => {
                  setDraftValue(finding.updated_value);
                  setIsEditingValue(true);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
              >
                <EditIcon className="h-3 w-3" />
                Edit Proposed Value
              </button>
            )}
          </div>

          {isEditingValue ? (
            <div className="mt-1 space-y-2">
              <textarea
                rows={3}
                value={draftValue}
                onChange={(e) => setDraftValue(e.target.value)}
                className="w-full rounded-lg border border-indigo-400 bg-white p-2 text-xs text-slate-900 focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveEditedValue}
                  className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                >
                  Save Value
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingValue(false)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-1 rounded-lg border border-indigo-200 bg-indigo-50/40 p-2.5 font-medium whitespace-pre-wrap text-slate-900">
              {finding.updated_value || "—"}
            </div>
          )}

          {finding.updated_value !== finding.previous_ai_suggestion && (
            <p className="mt-1 text-[11px] text-slate-500">
              Previous AI suggestion:{" "}
              <span className="font-mono">
                &ldquo;{finding.previous_ai_suggestion}&rdquo;
              </span>
            </p>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-2.5 rounded-lg border border-slate-100 bg-slate-50/70 p-3">
          <div>
            <dt className="text-[10px] font-semibold uppercase text-slate-400">
              Artwork Location
            </dt>
            <dd className="mt-0.5 font-medium text-slate-800">
              {finding.artwork_panel}
              {finding.page_number ? ` (Page ${finding.page_number})` : ""}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase text-slate-400">
              Detection Source
            </dt>
            <dd className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800">
              {finding.detection_source}
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="text-[10px] font-semibold uppercase text-slate-400">
              Human Verification Status
            </dt>
            <dd className="mt-0.5 font-semibold capitalize text-slate-800">
              {finding.human_decision.replace(/_/g, " ")}
              {finding.reviewed_at
                ? ` • ${new Date(finding.reviewed_at).toLocaleString("en-US", {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}`
                : ""}
            </dd>
          </div>
        </dl>

        {finding.email_quote && (
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Supporting Email Sentence
            </p>
            <blockquote className="mt-1 border-l-2 border-indigo-400 bg-slate-50 py-1.5 pl-2.5 pr-2 italic text-slate-700">
              &ldquo;{finding.email_quote}&rdquo;
            </blockquote>
          </div>
        )}

        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Related Specification Value
          </p>
          <p className="mt-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-[11px] text-slate-700">
            {finding.spec_reference || "Not referenced in specification"}
          </p>
        </div>

        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            AI Dependency Reasoning
          </p>
          <p className="mt-1 leading-relaxed text-slate-700">
            {finding.ai_reasoning}
          </p>
        </div>
      </div>

      {/* Human-in-the-Loop Decision Controls */}
      <div className="mt-auto border-t border-slate-200 bg-slate-50/70 p-4">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Reviewer Decision
        </p>
        <input
          type="text"
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          placeholder="Optional reviewer note..."
          className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
        />

        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() =>
              onUpdateDecision({
                findingId: finding.id,
                decision: "confirmed",
                reviewerNote: noteDraft,
              })
            }
            className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
              finding.human_decision === "confirmed"
                ? "border-emerald-600 bg-emerald-600 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
            }`}
          >
            <CheckIcon className="h-3 w-3" />
            Confirm
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateDecision({
                findingId: finding.id,
                decision: "needs_clarification",
                reviewerNote: noteDraft,
              })
            }
            className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
              finding.human_decision === "needs_clarification"
                ? "border-amber-600 bg-amber-600 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-amber-50 hover:text-amber-800"
            }`}
          >
            Clarify
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateDecision({
                findingId: finding.id,
                decision: "rejected",
                reviewerNote: noteDraft,
              })
            }
            className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
              finding.human_decision === "rejected"
                ? "border-rose-600 bg-rose-600 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-rose-50 hover:text-rose-700"
            }`}
          >
            <XIcon className="h-3 w-3" />
            Reject
          </button>
        </div>
      </div>
    </aside>
  );
}
