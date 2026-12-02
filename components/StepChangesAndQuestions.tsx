"use client";

import {
  PipelineProgress,
  type PipelineStatusMap,
} from "@/components/PipelineProgress";
import type {
  AnalyzedChange,
  ArtworkElement,
  Conflict,
  MissingInfo,
  RequestedChange,
} from "@/lib/types";

interface StepChangesAndQuestionsProps {
  artworkElements: ArtworkElement[];
  requestedChanges: RequestedChange[];
  analyzedChanges: AnalyzedChange[];
  conflicts: Conflict[];
  missingInfo: MissingInfo[];
  userAnswers: Record<string, string>;
  hasAppliedAnswers: boolean;
  isFinalizing: boolean;
  pipelineStatuses: PipelineStatusMap;
  onAnswerChange: (questionId: string, answer: string) => void;
  onRerunFinalize: () => void;
  onBack: () => void;
  onContinueToReview: () => void;
}

const ACTION_BADGE_STYLES: Record<RequestedChange["action"], string> = {
  replace: "bg-blue-50 text-blue-800 border-blue-200",
  remove: "bg-red-50 text-red-800 border-red-200",
  leave_blank: "bg-amber-50 text-amber-800 border-amber-200",
  add: "bg-emerald-50 text-emerald-800 border-emerald-200",
};

export function StepChangesAndQuestions({
  artworkElements,
  requestedChanges,
  analyzedChanges,
  conflicts,
  missingInfo,
  userAnswers,
  hasAppliedAnswers,
  isFinalizing,
  pipelineStatuses,
  onAnswerChange,
  onRerunFinalize,
  onBack,
  onContinueToReview,
}: StepChangesAndQuestionsProps) {
  const answeredCount = Object.values(userAnswers).filter(
    (val) => val.trim().length > 0,
  ).length;
  const userAnswerRowsCount = analyzedChanges.filter(
    (c) => c.source === "user_answer",
  ).length;
  const lowConfidenceElements = artworkElements.filter(
    (el) => el.confidence < 0.7,
  );
  const totalQuestions = conflicts.length + missingInfo.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-stone-900">
            Step 2 — Extracted Changes &amp; Questions for You
          </h2>
          <p className="text-sm text-stone-500">
            Detected {artworkElements.length} artwork elements, {requestedChanges.length} explicit email requests, and {totalQuestions} items needing your input.
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          disabled={isFinalizing}
          className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
        >
          ← Back to Inputs
        </button>
      </div>

      {lowConfidenceElements.length > 0 && (
        <details className="rounded-xl border border-amber-300 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
          <summary className="cursor-pointer font-semibold">
            ⚠ {lowConfidenceElements.length} extracted artwork element
            {lowConfidenceElements.length === 1 ? "" : "s"} scored below 0.70 confidence (needs human check)
          </summary>
          <ul className="mt-2 space-y-1 border-t border-amber-200 pt-2">
            {lowConfidenceElements.map((el) => (
              <li key={el.id} className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold">{el.id}</span>
                <span className="font-medium">{el.label}</span>
                <span className="text-amber-800">({el.region})</span>
                <span className="rounded bg-amber-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                  Confidence: {Math.round(el.confidence * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {isFinalizing && (
        <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
          <PipelineProgress
            statuses={pipelineStatuses}
            visibleSteps={["finalize"]}
          />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Extracted changes */}
        <section className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-stone-900">
              Extracted Email Changes ({requestedChanges.length})
            </h3>
            <span className="text-xs text-stone-500">
              From /api/extract-changes
            </span>
          </div>

          <div className="mt-4 space-y-3">
            {requestedChanges.length === 0 ? (
              <p className="text-sm text-stone-400">
                No explicit changes extracted from the email.
              </p>
            ) : (
              requestedChanges.map((chg) => (
                <div
                  key={chg.id}
                  className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-stone-600">
                        {chg.id}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-xs font-medium ${ACTION_BADGE_STYLES[chg.action]}`}
                      >
                        {chg.action}
                      </span>
                    </div>
                    <span className="text-xs text-stone-500">
                      {chg.element_hint}
                    </span>
                  </div>
                  <p className="mt-2 font-medium text-stone-900">
                    {chg.description}
                  </p>
                  {(chg.old_value !== null || chg.new_value !== null) && (
                    <div className="mt-2 grid gap-1 rounded bg-white p-2 text-xs ring-1 ring-stone-200">
                      {chg.old_value !== null && (
                        <div>
                          <span className="font-semibold text-stone-500">Old: </span>
                          <span className="text-stone-700">{chg.old_value}</span>
                        </div>
                      )}
                      {chg.new_value !== null && (
                        <div>
                          <span className="font-semibold text-stone-500">New: </span>
                          <span className="font-medium text-stone-900">
                            {chg.new_value}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  <blockquote className="mt-2 border-l-2 border-stone-300 pl-2.5 text-xs italic text-stone-600">
                    &ldquo;{chg.email_quote}&rdquo;
                  </blockquote>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Questions for you: Conflicts + Missing Info */}
        <section className="flex flex-col rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-stone-900">
                Questions for you ({totalQuestions})
              </h3>
              <p className="text-xs text-stone-500">
                Resolve conflicts and fill missing info. Answers re-run{" "}
                <code className="font-mono">/api/finalize</code> as{" "}
                <code className="font-mono">source=&quot;user_answer&quot;</code>.
              </p>
            </div>
            {hasAppliedAnswers && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200">
                {userAnswerRowsCount} user_answer rows applied
              </span>
            )}
          </div>

          <div className="mt-4 flex-1 space-y-4">
            {totalQuestions === 0 && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                No conflicts or missing information detected. You can proceed straight to the brief review table.
              </div>
            )}

            {/* Conflicts */}
            {conflicts.map((conflict) => {
              const currentAnswer = userAnswers[conflict.id] ?? "";
              return (
                <div
                  key={conflict.id}
                  className="rounded-lg border border-rose-200 bg-rose-50/40 p-4 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-rose-100 px-2 py-0.5 font-mono text-xs font-semibold text-rose-800">
                      Conflict • {conflict.id}
                    </span>
                  </div>
                  <p className="mt-2 font-medium text-stone-900">
                    {conflict.description}
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <div className="rounded bg-white p-2 text-xs ring-1 ring-rose-200">
                      <div className="font-semibold text-stone-500">
                        Email says
                      </div>
                      <div className="mt-0.5 text-stone-800">
                        {conflict.email_says}
                      </div>
                    </div>
                    <div className="rounded bg-white p-2 text-xs ring-1 ring-rose-200">
                      <div className="font-semibold text-stone-500">
                        Artwork says
                      </div>
                      <div className="mt-0.5 text-stone-800">
                        {conflict.artwork_says}
                      </div>
                    </div>
                  </div>
                  <p className="mt-3 text-xs font-semibold text-stone-800">
                    {conflict.question}
                  </p>
                  {conflict.options.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {conflict.options.map((option) => {
                        const selected = currentAnswer === option;
                        return (
                          <button
                            key={option}
                            type="button"
                            disabled={isFinalizing}
                            onClick={() => onAnswerChange(conflict.id, option)}
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                              selected
                                ? "border-stone-900 bg-stone-900 text-white"
                                : "border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                            }`}
                          >
                            {option}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <input
                    type="text"
                    value={currentAnswer}
                    disabled={isFinalizing}
                    onChange={(e) => onAnswerChange(conflict.id, e.target.value)}
                    placeholder="Type or edit your resolution..."
                    className="mt-2.5 w-full rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:outline-none"
                  />
                </div>
              );
            })}

            {/* Missing Info */}
            {missingInfo.map((item) => {
              const currentAnswer = userAnswers[item.id] ?? "";
              return (
                <div
                  key={item.id}
                  className="rounded-lg border border-amber-200 bg-amber-50/40 p-4 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-xs font-semibold text-amber-900">
                      Missing Info • {item.id}
                    </span>
                    <span className="font-mono text-xs text-stone-500">
                      Related: {item.related_change_id}
                    </span>
                  </div>
                  <p className="mt-2 font-medium text-stone-900">
                    {item.question}
                  </p>
                  <p className="mt-1 text-xs text-stone-600">
                    Why needed: {item.why_needed}
                  </p>
                  <input
                    type="text"
                    value={currentAnswer}
                    disabled={isFinalizing}
                    onChange={(e) => onAnswerChange(item.id, e.target.value)}
                    placeholder="Enter the exact value or instruction for the designer..."
                    className="mt-2.5 w-full rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:outline-none"
                  />
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-4">
            <button
              type="button"
              onClick={onRerunFinalize}
              disabled={isFinalizing || answeredCount === 0}
              className="rounded-lg border border-amber-700 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:border-stone-200 disabled:bg-stone-100 disabled:text-stone-400"
            >
              {isFinalizing
                ? "Running /api/finalize..."
                : `Apply Answers & Re-run /api/finalize (${answeredCount})`}
            </button>
            <button
              type="button"
              onClick={onContinueToReview}
              disabled={isFinalizing}
              className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 disabled:opacity-50"
            >
              {isFinalizing ? "Finalizing..." : "Continue to Review Table →"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
