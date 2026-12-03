"use client";

import type {
  ChangeImpactFinding,
  FindingHumanDecision,
  ImpactChangeType,
} from "@/lib/change-impact-types";

interface ChangeImpactTableProps {
  findings: ChangeImpactFinding[];
  selectedFindingId: string | null;
  onSelectFinding: (finding: ChangeImpactFinding) => void;
}

function ChangeTypeBadge({ type }: { type: ImpactChangeType }) {
  switch (type) {
    case "direct":
      return (
        <span className="inline-flex rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
          Direct
        </span>
      );
    case "implied":
      return (
        <span className="inline-flex rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
          Implied
        </span>
      );
    default:
      return (
        <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
          Review Required
        </span>
      );
  }
}

function DecisionBadge({ decision }: { decision: FindingHumanDecision }) {
  switch (decision) {
    case "confirmed":
      return (
        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
          Confirmed
        </span>
      );
    case "edited":
      return (
        <span className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
          Edited
        </span>
      );
    case "needs_clarification":
      return (
        <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
          Needs Clarification
        </span>
      );
    case "rejected":
      return (
        <span className="inline-flex rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
          Rejected
        </span>
      );
    default:
      return (
        <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
          Pending Review
        </span>
      );
  }
}

export function ChangeImpactTable({
  findings,
  selectedFindingId,
  onSelectFinding,
}: ChangeImpactTableProps) {
  if (findings.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
        No change impact findings match your current filters.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
      <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
        <thead className="bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-3.5 py-3">Element</th>
            <th className="px-3.5 py-3">Current Value</th>
            <th className="px-3.5 py-3">Requested / New Value</th>
            <th className="px-3.5 py-3">Artwork Panel</th>
            <th className="px-3.5 py-3">Change Type</th>
            <th className="px-3.5 py-3">Confidence</th>
            <th className="px-3.5 py-3">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {findings.map((finding) => {
            const selected = finding.id === selectedFindingId;
            const rejected = finding.human_decision === "rejected";

            return (
              <tr
                key={finding.id}
                onClick={() => onSelectFinding(finding)}
                className={`cursor-pointer align-top transition-colors ${
                  selected
                    ? "bg-indigo-50/70"
                    : rejected
                      ? "bg-slate-50/60 opacity-65 hover:bg-slate-100/70"
                      : "hover:bg-slate-50"
                }`}
              >
                <td className="px-3.5 py-3">
                  <div className="font-semibold text-slate-900">
                    {finding.element_name}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-slate-500">
                    <span>{finding.id}</span>
                    {finding.element_id && <span>• {finding.element_id}</span>}
                  </div>
                </td>

                <td className="max-w-44 px-3.5 py-3 text-slate-600">
                  <p className="line-clamp-3 whitespace-pre-wrap">
                    {finding.current_value || "—"}
                  </p>
                </td>

                <td className="max-w-52 px-3.5 py-3 text-slate-900">
                  <p
                    className={`line-clamp-3 whitespace-pre-wrap font-medium ${
                      rejected ? "line-through" : ""
                    }`}
                  >
                    {finding.updated_value || "—"}
                  </p>
                </td>

                <td className="whitespace-nowrap px-3.5 py-3 text-slate-700">
                  <div>{finding.artwork_panel}</div>
                  {finding.page_number && (
                    <div className="font-mono text-[10px] text-slate-400">
                      Page {finding.page_number}
                    </div>
                  )}
                </td>

                <td className="whitespace-nowrap px-3.5 py-3">
                  <ChangeTypeBadge type={finding.change_type} />
                </td>

                <td className="whitespace-nowrap px-3.5 py-3 font-mono text-slate-700">
                  {Math.round(finding.confidence * 100)}%
                </td>

                <td className="whitespace-nowrap px-3.5 py-3">
                  <DecisionBadge decision={finding.human_decision} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
