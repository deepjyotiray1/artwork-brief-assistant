"use client";

import { useState } from "react";
import {
  AlertCircleIcon,
  CheckIcon,
  EditIcon,
  LayersIcon,
  XIcon,
} from "@/components/icons";
import type {
  RevisionChangeInstruction,
  RevisionItemStatus,
} from "@/lib/revision-brief-types";

interface BriefInstructionDetailPanelProps {
  instruction: RevisionChangeInstruction | null;
  isLocked: boolean;
  isSaving: boolean;
  defaultReviewerName: string;
  onDecision: (params: {
    instructionId: string;
    nextStatus: RevisionItemStatus;
    editedProposedContent?: string;
    reviewerName: string;
    comment: string;
  }) => Promise<void>;
}

export function BriefInstructionDetailPanel({
  instruction,
  isLocked,
  isSaving,
  defaultReviewerName,
  onDecision,
}: BriefInstructionDetailPanelProps) {
  const [draftProposed, setDraftProposed] = useState<string>(
    instruction?.proposed_content ?? "",
  );
  const [comment, setComment] = useState<string>(
    instruction?.reviewer_comment ?? "",
  );
  const [isEditingText, setIsEditingText] = useState(false);

  if (!instruction) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center">
        <LayersIcon className="mx-auto h-6 w-6 text-slate-400" />
        <p className="mt-2 text-xs font-medium text-slate-700">
          Select a revision instruction row to inspect evidence, AI origin, and change history.
        </p>
      </div>
    );
  }

  const handleAction = async (status: RevisionItemStatus) => {
    await onDecision({
      instructionId: instruction.id,
      nextStatus: status,
      editedProposedContent: isEditingText ? draftProposed : undefined,
      reviewerName: defaultReviewerName,
      comment,
    });
    setIsEditingText(false);
  };

  const editedFromAi =
    instruction.proposed_content.trim() !==
    instruction.original_ai_proposed_content.trim();

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-xs font-bold text-slate-900">
              {instruction.id}
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
              {instruction.change_category}
            </span>
            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
              {instruction.artwork_panel}
              {instruction.page_number ? ` · P.${instruction.page_number}` : ""}
            </span>
            {instruction.is_blocked_or_unresolved && (
              <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                <AlertCircleIcon className="h-3 w-3" />
                Blocked / Clarification Needed
              </span>
            )}
          </div>
          <h4 className="text-sm font-semibold text-slate-900">
            {instruction.element_name}
          </h4>
        </div>
        <span className="font-mono text-[11px] text-slate-500">
          Conf: {Math.round(instruction.confidence * 100)}%
        </span>
      </div>

      <div className="grid gap-2 text-xs">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Exact Action
          </span>
          <p className="mt-0.5 font-medium text-slate-900">
            {instruction.exact_action}
          </p>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-white p-2.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Original Artwork Copy
            </span>
            <p className="mt-1 whitespace-pre-wrap text-slate-700">
              {instruction.current_content || "(New artwork addition)"}
            </p>
          </div>
          <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-700">
                Proposed Revision Copy
              </span>
              {!isLocked && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftProposed(instruction.proposed_content);
                    setIsEditingText((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 hover:underline"
                >
                  <EditIcon className="h-3 w-3" />
                  {isEditingText ? "Cancel Edit" : "Edit Text"}
                </button>
              )}
            </div>
            {isEditingText ? (
              <textarea
                rows={4}
                value={draftProposed}
                onChange={(e) => setDraftProposed(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-blue-300 bg-white p-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            ) : (
              <p className="mt-1 whitespace-pre-wrap font-medium text-slate-900">
                {instruction.proposed_content}
              </p>
            )}
            {editedFromAi && (
              <p className="mt-1.5 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] text-amber-800">
                Original AI draft: {instruction.original_ai_proposed_content}
              </p>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Source &amp; Supporting Evidence
          </span>
          <p className="mt-1 text-slate-800">
            <span className="font-semibold">Source:</span>{" "}
            {instruction.instruction_source}
          </p>
          {instruction.supporting_evidence && (
            <p className="mt-0.5 text-slate-600">
              {instruction.supporting_evidence}
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px] text-slate-500">
            {instruction.element_id && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
                Element: {instruction.element_id}
              </span>
            )}
            {instruction.related_finding_id && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
                Finding: {instruction.related_finding_id}
              </span>
            )}
            {instruction.related_clarification_ids.map((cid) => (
              <span
                key={cid}
                className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-indigo-700"
              >
                Clarification: {cid}
              </span>
            ))}
            {instruction.bounding_box && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
                Box: ({instruction.bounding_box.x.toFixed(2)},{" "}
                {instruction.bounding_box.y.toFixed(2)})
              </span>
            )}
          </div>
        </div>
      </div>

      {!isLocked && (
        <div className="space-y-2.5 border-t border-slate-100 pt-3">
          <label className="block">
            <span className="text-[11px] font-semibold text-slate-700">
              Reviewer Comment / Sign-Off Note
            </span>
            <input
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Optional note for designer or audit trail..."
              className="mt-1 h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleAction("approved")}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckIcon className="h-3.5 w-3.5" />
              Approve Change
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleAction("modification_requested")}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
            >
              <EditIcon className="h-3.5 w-3.5" />
              Request Modification
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleAction("rejected")}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              <XIcon className="h-3.5 w-3.5" />
              Reject
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleAction("not_applicable")}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
            >
              N/A
            </button>
          </div>
        </div>
      )}

      {instruction.change_history.length > 0 && (
        <div className="space-y-1.5 border-t border-slate-100 pt-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Item Review &amp; Edit History ({instruction.change_history.length})
          </span>
          <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
            {instruction.change_history
              .slice()
              .reverse()
              .map((h, idx) => (
                <div
                  key={`${h.timestamp}-${idx}`}
                  className="rounded-md border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-[11px]"
                >
                  <div className="flex items-center justify-between text-slate-600">
                    <span className="font-semibold text-slate-800">
                      {h.reviewer} · {h.status.replace(/_/g, " ")}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {h.timestamp.replace("T", " ").slice(0, 16)}
                    </span>
                  </div>
                  {h.previous_value !== h.new_value && (
                    <p className="mt-0.5 text-slate-700">
                      Edited copy → <span className="font-medium">{h.new_value}</span>
                    </p>
                  )}
                  {h.comment && (
                    <p className="mt-0.5 text-slate-500">Note: {h.comment}</p>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
