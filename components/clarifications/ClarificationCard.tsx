"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertCircleIcon,
  CheckIcon,
  CrosshairIcon,
  EditIcon,
  LockIcon,
  SparklesIcon,
  XIcon,
} from "@/components/icons";
import type {
  ClarificationQuestion,
  ClarificationStatus,
} from "@/lib/clarifications-types";

interface ClarificationCardProps {
  projectId: string;
  question: ClarificationQuestion;
  isSubmitting: boolean;
  onSubmitAnswer: (params: {
    question: ClarificationQuestion;
    submittedAnswer: string;
    answerUnavailable: boolean;
    reviewerComment: string;
    answerSource: "manual" | "ai_suggestion" | "unavailable";
  }) => void;
  onReopen: (question: ClarificationQuestion) => void;
  onAcceptOverride: (question: ClarificationQuestion, comment: string) => void;
  onRejectSuggestion: (question: ClarificationQuestion) => void;
}

function StatusBadge({ status }: { status: ClarificationStatus }) {
  switch (status) {
    case "answered":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
          <CheckIcon className="h-3 w-3" />
          Answered
        </span>
      );
    case "needs_review":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
          <AlertCircleIcon className="h-3 w-3" />
          Needs Review
        </span>
      );
    case "blocked":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
          <LockIcon className="h-3 w-3" />
          Blocked
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
          Pending
        </span>
      );
  }
}

export function ClarificationCard({
  projectId,
  question,
  isSubmitting,
  onSubmitAnswer,
  onReopen,
  onAcceptOverride,
  onRejectSuggestion,
}: ClarificationCardProps) {
  const [answerDraft, setAnswerDraft] = useState(question.answer_text);
  const [commentDraft, setCommentDraft] = useState(question.reviewer_comment);
  const [unavailableDraft, setUnavailableDraft] = useState(
    question.answer_unavailable,
  );
  const [isEditing, setIsEditing] = useState(
    question.status !== "answered" && question.status !== "blocked",
  );

  const isBlocked = question.status === "blocked";
  const isAnswered = question.status === "answered" && !isEditing;

  const handleSubmit = (
    source: "manual" | "ai_suggestion" | "unavailable",
    overrideValue?: string,
  ) => {
    const finalAnswer =
      overrideValue !== undefined ? overrideValue : answerDraft;
    onSubmitAnswer({
      question,
      submittedAnswer: finalAnswer,
      answerUnavailable: source === "unavailable" ? true : unavailableDraft,
      reviewerComment: commentDraft,
      answerSource: source,
    });
    if (overrideValue !== undefined) {
      setAnswerDraft(overrideValue);
      setUnavailableDraft(false);
    }
    setIsEditing(false);
  };

  return (
    <article
      className={`rounded-xl border bg-white p-5 shadow-xs transition ${
        isBlocked
          ? "border-slate-200 bg-slate-50/50"
          : question.status === "answered"
            ? "border-emerald-200/80"
            : question.status === "needs_review"
              ? "border-amber-300"
              : "border-slate-200"
      }`}
    >
      {/* Top Meta Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
            {question.id}
          </span>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
            {question.category}
          </span>
          {question.is_critical && (
            <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-rose-700">
              Critical
            </span>
          )}
          <span className="font-mono text-[11px] text-slate-400">
            Conf: {Math.round(question.confidence * 100)}%
          </span>
        </div>

        <StatusBadge status={question.status} />
      </div>

      {/* Question Title & Body */}
      <h3 className="mt-3 text-sm font-semibold text-slate-900">
        {question.question_title}
      </h3>
      <p className="mt-1 text-xs leading-relaxed text-slate-800">
        {question.question_text}
      </p>

      {/* Dependency Blocked Banner */}
      {isBlocked && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-700">
          <LockIcon className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span>
            Blocked until prerequisite question
            {question.depends_on_question_ids.length > 1 ? "s" : ""}{" "}
            <strong className="font-mono">
              {question.depends_on_question_ids.join(", ")}
            </strong>{" "}
            {question.depends_on_question_ids.length > 1 ? "are" : "is"}{" "}
            answered.
          </span>
        </div>
      )}

      {/* Context Grid */}
      <div className="mt-3 grid gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3 text-xs sm:grid-cols-2">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Why Required
          </p>
          <p className="mt-0.5 leading-relaxed text-slate-700">
            {question.why_required}
          </p>
        </div>

        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Evidence Source &amp; Related Element
          </p>
          <p className="mt-0.5 text-slate-700">{question.evidence_source}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {question.related_element_name && (
              <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 ring-1 ring-slate-200">
                {question.related_element_name}
              </span>
            )}
            {question.related_element_id && (
              <Link
                href={`/projects/${projectId}/artwork?elementId=${encodeURIComponent(
                  question.related_element_id,
                )}`}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
              >
                <CrosshairIcon className="h-3 w-3" />
                Locate on Artwork
              </Link>
            )}
            {question.related_finding_ids.length > 0 && (
              <span className="font-mono text-[10px] text-slate-500">
                Blocks: {question.related_finding_ids.join(", ")}
              </span>
            )}
          </div>
        </div>

        {question.supporting_instruction && (
          <div className="sm:col-span-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Original Supporting Instruction
            </p>
            <blockquote className="mt-0.5 border-l-2 border-indigo-300 pl-2.5 italic text-slate-600">
              &ldquo;{question.supporting_instruction}&rdquo;
            </blockquote>
          </div>
        )}

        {question.current_known_value && (
          <div className="sm:col-span-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Current Known Artwork / Spec Value
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-800">
              {question.current_known_value}
            </p>
          </div>
        )}
      </div>

      {/* AI Suggested Answer (only when evidence supports it) */}
      {question.suggested_answer &&
        question.suggested_answer_status !== "rejected" &&
        !isBlocked && (
          <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50/50 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-semibold text-indigo-800">
                <SparklesIcon className="h-3.5 w-3.5 text-indigo-600" />
                Evidence-Backed Suggestion
              </span>
              {question.suggested_answer_status === "pending" && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() =>
                      handleSubmit("ai_suggestion", question.suggested_answer!)
                    }
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <CheckIcon className="h-3 w-3" />
                    Approve Suggestion
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => onRejectSuggestion(question)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                  >
                    <XIcon className="h-3 w-3" />
                    Reject
                  </button>
                </div>
              )}
            </div>
            <p className="mt-1 font-medium text-slate-900">
              {question.suggested_answer}
            </p>
          </div>
        )}

      {/* Candidate Option Pills (when provided) */}
      {question.suggested_answer_options.length > 0 &&
        !isBlocked &&
        !isAnswered && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {question.suggested_answer_options.map((opt) => (
              <button
                key={opt}
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setAnswerDraft(opt);
                  setUnavailableDraft(false);
                }}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                  answerDraft === opt
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        )}

      {/* Submitted Answer View OR Input Editor */}
      {!isBlocked && (
        <div className="mt-4 border-t border-slate-100 pt-3.5">
          {isAnswered ? (
            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-emerald-800">
                  Approved Resolution
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <EditIcon className="h-3 w-3" />
                    Edit Answer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditing(true);
                      onReopen(question);
                    }}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Reopen
                  </button>
                </div>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-2.5 font-medium whitespace-pre-wrap text-slate-900">
                {question.answer_text}
              </div>
              {question.reviewer_comment && (
                <p className="text-[11px] text-slate-600">
                  Comment: {question.reviewer_comment}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2.5 text-xs">
              <textarea
                rows={2}
                disabled={isSubmitting || unavailableDraft}
                value={answerDraft}
                onChange={(e) => setAnswerDraft(e.target.value)}
                placeholder="Enter exact approved value, regulatory wording, or instruction..."
                className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
              />

              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                <input
                  type="text"
                  disabled={isSubmitting}
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  placeholder="Optional reviewer comment..."
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={unavailableDraft}
                    disabled={isSubmitting}
                    onChange={(e) => setUnavailableDraft(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Info not available
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    isSubmitting || (!unavailableDraft && !answerDraft.trim())
                  }
                  onClick={() =>
                    handleSubmit(unavailableDraft ? "unavailable" : "manual")
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {isSubmitting
                    ? "Validating against spec..."
                    : unavailableDraft
                      ? "Mark Unavailable"
                      : "Submit & Validate Answer"}
                </button>
                {question.status === "needs_review" && (
                  <>
                    {!question.answer_unavailable &&
                      question.answer_text.trim().length > 0 && (
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => onAcceptOverride(question, commentDraft)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                        >
                          <CheckIcon className="h-3.5 w-3.5" />
                          Accept Anyway (Test / Override)
                        </button>
                      )}
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => onReopen(question)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Reset to Pending
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* AI & Deterministic Answer Validation Report */}
      {question.validation_result && (
        <div
          className={`mt-3 rounded-lg border p-3 text-[11px] ${
            question.validation_result.is_consistent
              ? "border-emerald-200 bg-emerald-50/40 text-emerald-950"
              : "border-amber-200 bg-amber-50/50 text-amber-950"
          }`}
        >
          <p className="font-semibold">
            Validation Check: {question.validation_result.summary}
          </p>
          <div className="mt-1.5 space-y-1 text-slate-700">
            <p>
              <strong>Spec check:</strong>{" "}
              {question.validation_result.spec_comparison}
            </p>
            <p>
              <strong>Request check:</strong>{" "}
              {question.validation_result.request_comparison}
            </p>
            {question.validation_result.format_checks.map((fc, idx) => (
              <p key={idx} className="text-indigo-800">
                • {fc}
              </p>
            ))}
            {question.validation_result.contradictions.map((c, idx) => (
              <p key={idx} className="font-medium text-rose-700">
                ⚠ Contradiction: {c}
              </p>
            ))}
            {question.validation_result.regulatory_flags.map((rf, idx) => (
              <p key={idx} className="font-medium text-amber-800">
                ⚠ Regulatory note: {rf}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Previous Answers History */}
      {question.previous_answers.length > 0 && (
        <details className="mt-3 text-[11px] text-slate-500">
          <summary className="cursor-pointer font-semibold hover:text-slate-800">
            Answer history ({question.previous_answers.length})
          </summary>
          <ul className="mt-1.5 space-y-1 border-l border-slate-200 pl-2.5">
            {question.previous_answers.map((entry, idx) => (
              <li key={idx}>
                <span className="font-mono text-[10px]">
                  {new Date(entry.timestamp).toLocaleString()}
                </span>{" "}
                ({entry.source}): <strong>{entry.answer}</strong>
                {entry.comment ? ` — ${entry.comment}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
