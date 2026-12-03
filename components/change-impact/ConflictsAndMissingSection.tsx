"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertCircleIcon, ArrowRightIcon, CheckIcon } from "@/components/icons";
import type {
  ImpactConflict,
  ImpactMissingInfo,
} from "@/lib/change-impact-types";

interface ConflictsAndMissingSectionProps {
  projectId: string;
  conflicts: ImpactConflict[];
  missingInfo: ImpactMissingInfo[];
  onUpdateConflict: (params: {
    conflictId: string;
    status: ImpactConflict["human_status"];
    resolutionNote: string;
  }) => void;
  onUpdateMissingInfo: (params: {
    missingId: string;
    status: ImpactMissingInfo["human_status"];
    userAnswer: string;
  }) => void;
}

function ConflictCard({
  conflict,
  onSave,
}: {
  conflict: ImpactConflict;
  onSave: (status: ImpactConflict["human_status"], note: string) => void;
}) {
  const [note, setNote] = useState(conflict.resolution_note);

  const severityBadge =
    conflict.severity === "high"
      ? "bg-rose-100 text-rose-800 border-rose-200"
      : conflict.severity === "medium"
        ? "bg-amber-100 text-amber-800 border-amber-200"
        : "bg-slate-100 text-slate-700 border-slate-200";

  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50/30 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded bg-rose-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-800">
            {conflict.id}
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${severityBadge}`}
          >
            {conflict.severity} severity
          </span>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
            conflict.human_status === "resolved"
              ? "bg-emerald-100 text-emerald-800"
              : "bg-white text-slate-700 ring-1 ring-slate-200"
          }`}
        >
          {conflict.human_status.replace(/_/g, " ")}
        </span>
      </div>

      <h4 className="mt-2 text-sm font-semibold text-slate-900">
        {conflict.title}
      </h4>
      <p className="mt-1 leading-relaxed text-slate-700">
        {conflict.description}
      </p>

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
          <p className="text-[10px] font-semibold uppercase text-slate-400">
            Email Says
          </p>
          <p className="mt-0.5 text-slate-800">{conflict.email_says || "—"}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
          <p className="text-[10px] font-semibold uppercase text-slate-400">
            Artwork Says
          </p>
          <p className="mt-0.5 text-slate-800">
            {conflict.artwork_says || "—"}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
          <p className="text-[10px] font-semibold uppercase text-slate-400">
            Specification Says
          </p>
          <p className="mt-0.5 text-slate-800">
            {conflict.specification_says || "—"}
          </p>
        </div>
      </div>

      <p className="mt-3 font-semibold text-slate-800">
        Clarification needed: {conflict.clarification_question}
      </p>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Record resolution or decision..."
          className="min-w-48 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => onSave("resolved", note)}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
        >
          <CheckIcon className="h-3 w-3" />
          Mark Resolved
        </button>
        <button
          type="button"
          onClick={() => onSave("needs_clarification", note)}
          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
        >
          Needs Clarification
        </button>
      </div>
    </div>
  );
}

function MissingInfoCard({
  item,
  onSave,
}: {
  item: ImpactMissingInfo;
  onSave: (status: ImpactMissingInfo["human_status"], answer: string) => void;
}) {
  const [answer, setAnswer] = useState(item.user_answer);

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/35 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
            {item.id}
          </span>
          <span className="rounded bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200">
            {item.affected_area}
          </span>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
            item.human_status === "answered"
              ? "bg-emerald-100 text-emerald-800"
              : "bg-white text-slate-700 ring-1 ring-slate-200"
          }`}
        >
          {item.human_status}
        </span>
      </div>

      <h4 className="mt-2 text-sm font-semibold text-slate-900">
        {item.title}
      </h4>
      <p className="mt-1 font-medium text-slate-800">{item.question}</p>
      <p className="mt-1 text-slate-600">Why needed: {item.why_needed}</p>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="Provide verified value, approval reference, or instruction..."
          className="min-w-48 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="button"
          disabled={!answer.trim()}
          onClick={() => onSave("answered", answer.trim())}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          Save Answer
        </button>
        <button
          type="button"
          onClick={() => onSave("deferred", answer)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
        >
          Defer
        </button>
      </div>
    </div>
  );
}

export function ConflictsAndMissingSection({
  projectId,
  conflicts,
  missingInfo,
  onUpdateConflict,
  onUpdateMissingInfo,
}: ConflictsAndMissingSectionProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/50 px-4 py-3 text-xs text-indigo-950">
        <div>
          <span className="font-semibold">
            Need dependency-aware question resolution?
          </span>{" "}
          Open the Clarifications workspace to resolve grouped questions, validate answers against specifications, and unlock blocked findings.
        </div>
        <Link
          href={`/projects/${projectId}/clarifications`}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          Open Clarifications Workspace
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
      {/* Conflicts */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Conflicts Found ({conflicts.length})
          </h3>
          <span className="text-[11px] text-slate-500">
            Email vs. Artwork vs. Specification
          </span>
        </div>

        {conflicts.length === 0 ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 text-xs text-emerald-800">
            No cross-source contradictions detected.
          </div>
        ) : (
          <div className="space-y-3">
            {conflicts.map((conflict) => (
              <ConflictCard
                key={conflict.id}
                conflict={conflict}
                onSave={(status, resolutionNote) =>
                  onUpdateConflict({
                    conflictId: conflict.id,
                    status,
                    resolutionNote,
                  })
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* Missing Information */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Missing Information ({missingInfo.length})
          </h3>
          <span className="text-[11px] text-slate-500">
            Required before final revision
          </span>
        </div>

        {missingInfo.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 text-xs text-emerald-800">
            <AlertCircleIcon className="h-4 w-4 shrink-0 text-emerald-600" />
            No missing specification or regulatory inputs flagged.
          </div>
        ) : (
          <div className="space-y-3">
            {missingInfo.map((item) => (
              <MissingInfoCard
                key={item.id}
                item={item}
                onSave={(status, userAnswer) =>
                  onUpdateMissingInfo({
                    missingId: item.id,
                    status,
                    userAnswer,
                  })
                }
              />
            ))}
          </div>
        )}
      </section>
      </div>
    </div>
  );
}
