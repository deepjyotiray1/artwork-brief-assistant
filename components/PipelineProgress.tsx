"use client";

import type { ApiErrorPayload, PipelineStepId } from "@/lib/types";

export type StepRunStatus = "idle" | "running" | "done" | "error";

export type PipelineStatusMap = Record<PipelineStepId, StepRunStatus>;

export interface PipelineErrorState {
  step: PipelineStepId;
  code?: ApiErrorPayload["code"] | "NETWORK_ERROR";
  message: string;
  details?: unknown;
}

const STEP_INFO: { id: PipelineStepId; label: string; detail: string }[] = [
  {
    id: "extract-artwork",
    label: "1. Extract Artwork",
    detail: "Reading pack panels, text, and visual marks",
  },
  {
    id: "extract-changes",
    label: "2. Extract Changes",
    detail: "Parsing explicit email requests & quotes",
  },
  {
    id: "analyze",
    label: "3. Analyze Impact",
    detail: "Mapping elements, implied updates, conflicts & gaps",
  },
  {
    id: "finalize",
    label: "4. Finalize Brief",
    detail: "Applying user answers into brief rows",
  },
];

function statusBadge(status: StepRunStatus) {
  switch (status) {
    case "running":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
          <span className="h-2 w-2 animate-spin rounded-full border-2 border-amber-700 border-t-transparent" />
          Running
        </span>
      );
    case "done":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
          ✓ Done
        </span>
      );
    case "error":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
          ✕ Failed
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-500">
          Waiting
        </span>
      );
  }
}

interface PipelineProgressProps {
  statuses: PipelineStatusMap;
  visibleSteps?: PipelineStepId[];
}

export function PipelineProgress({
  statuses,
  visibleSteps = ["extract-artwork", "extract-changes", "analyze", "finalize"],
}: PipelineProgressProps) {
  const steps = STEP_INFO.filter((s) => visibleSteps.includes(s.id));

  return (
    <div
      aria-live="polite"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      {steps.map((step) => {
        const status = statuses[step.id];
        const borderClass =
          status === "running"
            ? "border-amber-300 bg-amber-50/40"
            : status === "done"
              ? "border-emerald-200 bg-emerald-50/30"
              : status === "error"
                ? "border-rose-300 bg-rose-50/50"
                : "border-stone-200 bg-stone-50";

        return (
          <div
            key={step.id}
            className={`rounded-lg border p-3 transition-colors ${borderClass}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-900">
                {step.label}
              </span>
              {statusBadge(status)}
            </div>
            <p className="mt-1 text-[11px] text-stone-600">{step.detail}</p>
          </div>
        );
      })}
    </div>
  );
}

interface PipelineErrorBannerProps {
  error: PipelineErrorState;
  isBusy: boolean;
  onRetry?: () => void;
  onDismiss: () => void;
}

function getFriendlyHint(error: PipelineErrorState): string | null {
  if (error.code === "LLM_VALIDATION_ERROR") {
    return "The model output could not be validated against the strict Zod schema even after an automatic retry. Retry the step or verify the input clarity.";
  }
  if (error.code === "MISSING_CONFIG") {
    return "Set GEMINI_API_KEY and GEMINI_MODEL in .env.local and restart the dev server.";
  }
  if (error.code === "GEMINI_API_ERROR" || error.code === "NETWORK_ERROR") {
    return "A transient API or network error occurred. Your uploaded artwork, email, and answers are preserved—you can safely retry.";
  }
  return null;
}

export function PipelineErrorBanner({
  error,
  isBusy,
  onRetry,
  onDismiss,
}: PipelineErrorBannerProps) {
  const hint = getFriendlyHint(error);

  return (
    <div
      role="alert"
      className="mb-6 rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-950 shadow-xs print:hidden"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-rose-200 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-900">
              {error.step}
            </span>
            {error.code && (
              <span className="font-mono text-xs font-semibold text-rose-800">
                {error.code}
              </span>
            )}
          </div>
          <p className="font-medium text-rose-950">{error.message}</p>
          {hint && <p className="text-xs text-rose-800">{hint}</p>}
          {error.details !== undefined && (
            <details className="mt-2">
              <summary className="cursor-pointer text-xs font-semibold text-rose-800 hover:underline">
                View technical validation details
              </summary>
              <pre className="mt-1.5 max-h-40 overflow-auto rounded border border-rose-200 bg-white p-2 font-mono text-[11px] text-rose-900">
                {JSON.stringify(error.details, null, 2)}
              </pre>
            </details>
          )}
        </div>

        <div className="flex items-center gap-2">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={isBusy}
              className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-800 disabled:opacity-50"
            >
              {isBusy ? "Retrying..." : "Retry failed step"}
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            disabled={isBusy}
            className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
