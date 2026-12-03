"use client";

import { useState } from "react";
import {
  AlertCircleIcon,
  CheckIcon,
  EditIcon,
  XIcon,
} from "@/components/icons";
import type {
  RevisionChangeInstruction,
  RevisionItemStatus,
} from "@/lib/revision-brief-types";

interface BriefComparisonTableProps {
  instructions: RevisionChangeInstruction[];
  selectedInstructionId: string | null;
  isLocked: boolean;
  isSaving: boolean;
  defaultReviewerName: string;
  onSelect: (id: string) => void;
  onDecision: (params: {
    instructionId: string;
    nextStatus: RevisionItemStatus;
    editedProposedContent?: string;
    reviewerName: string;
    comment: string;
  }) => Promise<void>;
}

function statusIndicatorClass(inst: RevisionChangeInstruction): string {
  if (inst.item_status === "not_applicable") {
    return "border-l-4 border-l-slate-400 bg-slate-50/40";
  }
  if (inst.item_status === "rejected" || inst.is_blocked_or_unresolved) {
    return "border-l-4 border-l-rose-500 bg-rose-50/25";
  }
  if (inst.item_status === "approved") {
    return "border-l-4 border-l-emerald-500 bg-emerald-50/20";
  }
  return "border-l-4 border-l-amber-400 bg-amber-50/20";
}

function statusPill(status: RevisionItemStatus): {
  label: string;
  cls: string;
} {
  switch (status) {
    case "approved":
      return {
        label: "Approved",
        cls: "border-emerald-200 bg-emerald-50 text-emerald-700",
      };
    case "rejected":
      return {
        label: "Rejected",
        cls: "border-rose-200 bg-rose-50 text-rose-700",
      };
    case "modification_requested":
      return {
        label: "Mod Requested",
        cls: "border-amber-200 bg-amber-50 text-amber-800",
      };
    case "not_applicable":
      return {
        label: "N/A",
        cls: "border-slate-200 bg-slate-100 text-slate-600",
      };
    default:
      return {
        label: "Pending Review",
        cls: "border-amber-200 bg-amber-50 text-amber-700",
      };
  }
}

export function BriefComparisonTable({
  instructions,
  selectedInstructionId,
  isLocked,
  isSaving,
  defaultReviewerName,
  onSelect,
  onDecision,
}: BriefComparisonTableProps) {
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<string>("");

  if (instructions.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        No revision instructions match your current filters.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th className="px-3.5 py-2.5">Element / Panel</th>
              <th className="px-3.5 py-2.5">Original Artwork</th>
              <th className="px-3.5 py-2.5">Proposed Revision</th>
              <th className="px-3.5 py-2.5">Status</th>
              <th className="px-3.5 py-2.5 text-right">Quick Review</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {instructions.map((inst) => {
              const isSelected = inst.id === selectedInstructionId;
              const pill = statusPill(inst.item_status);
              const isEditingThis = editingRowId === inst.id;
              const editedFromAi =
                inst.proposed_content.trim() !==
                inst.original_ai_proposed_content.trim();

              return (
                <tr
                  key={inst.id}
                  onClick={() => onSelect(inst.id)}
                  className={`cursor-pointer transition-colors ${statusIndicatorClass(
                    inst,
                  )} ${
                    isSelected
                      ? "ring-2 ring-inset ring-blue-500/60"
                      : "hover:bg-slate-50/80"
                  }`}
                >
                  <td className="max-w-[200px] px-3.5 py-3 align-top">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-slate-900">
                        {inst.id}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {inst.change_category}
                      </span>
                    </div>
                    <p className="mt-1 font-semibold text-slate-900">
                      {inst.element_name}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {inst.artwork_panel}
                      {inst.page_number ? ` · P.${inst.page_number}` : ""}
                    </p>
                    {inst.is_blocked_or_unresolved && (
                      <span className="mt-1 inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                        <AlertCircleIcon className="h-3 w-3" />
                        Blocked
                      </span>
                    )}
                  </td>

                  <td className="max-w-[210px] px-3.5 py-3 align-top text-slate-600">
                    <p className="line-clamp-4 whitespace-pre-wrap">
                      {inst.current_content || "(Not present on current artwork)"}
                    </p>
                  </td>

                  <td
                    className="max-w-[260px] px-3.5 py-3 align-top"
                    onClick={(e) => {
                      if (isEditingThis) e.stopPropagation();
                    }}
                  >
                    {isEditingThis ? (
                      <div className="space-y-1.5">
                        <textarea
                          rows={3}
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          className="w-full rounded-md border border-blue-300 bg-white p-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={async () => {
                              await onDecision({
                                instructionId: inst.id,
                                nextStatus:
                                  inst.item_status === "approved"
                                    ? "approved"
                                    : "pending",
                                editedProposedContent: editingText,
                                reviewerName: defaultReviewerName,
                                comment: inst.reviewer_comment,
                              });
                              setEditingRowId(null);
                            }}
                            className="rounded bg-blue-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-blue-700"
                          >
                            Save Copy
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingRowId(null)}
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="line-clamp-4 whitespace-pre-wrap font-medium text-slate-900">
                          {inst.proposed_content}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Action: {inst.exact_action}
                        </p>
                        {editedFromAi && (
                          <span className="mt-1 inline-block rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                            Human-edited from AI draft
                          </span>
                        )}
                      </>
                    )}
                  </td>

                  <td className="px-3.5 py-3 align-top">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${pill.cls}`}
                    >
                      {pill.label}
                    </span>
                    {inst.reviewed_by && (
                      <p className="mt-1 text-[10px] text-slate-500">
                        by {inst.reviewed_by}
                      </p>
                    )}
                  </td>

                  <td
                    className="px-3.5 py-3 text-right align-top"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!isLocked ? (
                      <div className="inline-flex flex-wrap justify-end gap-1">
                        <button
                          type="button"
                          title="Approve instruction"
                          disabled={isSaving}
                          onClick={() =>
                            onDecision({
                              instructionId: inst.id,
                              nextStatus: "approved",
                              reviewerName: defaultReviewerName,
                              comment: inst.reviewer_comment,
                            })
                          }
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
                        >
                          <CheckIcon className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Edit proposed text"
                          disabled={isSaving}
                          onClick={() => {
                            setEditingText(inst.proposed_content);
                            setEditingRowId(inst.id);
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <EditIcon className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Reject instruction"
                          disabled={isSaving}
                          onClick={() =>
                            onDecision({
                              instructionId: inst.id,
                              nextStatus: "rejected",
                              reviewerName: defaultReviewerName,
                              comment: inst.reviewer_comment,
                            })
                          }
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-40"
                        >
                          <XIcon className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] font-medium text-slate-400">
                        Locked
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
