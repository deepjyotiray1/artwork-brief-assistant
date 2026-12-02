"use client";

import { useEffect, useRef, useState } from "react";
import {
  PipelineErrorBanner,
  type PipelineErrorState,
  type PipelineStatusMap,
} from "@/components/PipelineProgress";
import { StepChangesAndQuestions } from "@/components/StepChangesAndQuestions";
import { StepReviewBrief } from "@/components/StepReviewBrief";
import { StepUploadInputs } from "@/components/StepUploadInputs";
import { buildBriefCsv, downloadCsv } from "@/lib/export-brief";
import type {
  AnalyzeResponse,
  AnalyzedChange,
  ApiErrorPayload,
  ApiResponse,
  ArtworkElement,
  Conflict,
  DoNotChange,
  ExtractArtworkResponse,
  ExtractChangesResponse,
  FinalizeResponse,
  MissingInfo,
  PipelineStepId,
  RequestedChange,
} from "@/lib/types";

type WizardStep = 1 | 2 | 3;

const STEP_LABELS: { step: WizardStep; title: string }[] = [
  { step: 1, title: "1. Upload & Email" },
  { step: 2, title: "2. Changes & Questions" },
  { step: 3, title: "3. Review & Export" },
];

const INITIAL_PIPELINE_STATUSES: PipelineStatusMap = {
  "extract-artwork": "idle",
  "extract-changes": "idle",
  analyze: "idle",
  finalize: "idle",
};

class StepRequestError extends Error {
  readonly step: PipelineStepId;
  readonly code?: ApiErrorPayload["code"] | "NETWORK_ERROR";
  readonly details?: unknown;

  constructor(
    step: PipelineStepId,
    message: string,
    code?: ApiErrorPayload["code"] | "NETWORK_ERROR",
    details?: unknown,
  ) {
    super(message);
    this.step = step;
    this.code = code;
    this.details = details;
  }
}

async function callPipelineApi<T>(
  step: PipelineStepId,
  url: string,
  init: RequestInit,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (err) {
    throw new StepRequestError(
      step,
      err instanceof Error ? err.message : "Network request failed.",
      "NETWORK_ERROR",
    );
  }

  let json: ApiResponse<T>;
  try {
    json = (await res.json()) as ApiResponse<T>;
  } catch {
    throw new StepRequestError(
      step,
      `Received non-JSON response (HTTP ${res.status}).`,
      "GEMINI_API_ERROR",
    );
  }

  if (!res.ok || !json.ok) {
    if (!json.ok) {
      throw new StepRequestError(
        json.error.step ?? step,
        json.error.message,
        json.error.code,
        json.error.details,
      );
    }
    throw new StepRequestError(step, `Request failed (HTTP ${res.status}).`);
  }

  return json.data;
}

export function ArtworkBriefApp() {
  const [activeStep, setActiveStep] = useState<WizardStep>(1);
  const [maxStepReached, setMaxStepReached] = useState<WizardStep>(1);

  // Step 1 inputs
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [emailText, setEmailText] = useState("");
  const objectUrlRef = useRef<string | null>(null);

  // Cache partial extraction results so retrying a failed step avoids redundant calls
  const [cachedElements, setCachedElements] = useState<ArtworkElement[] | null>(
    null,
  );
  const [cachedChanges, setCachedChanges] = useState<RequestedChange[] | null>(
    null,
  );

  // Pipeline data
  const [elements, setElements] = useState<ArtworkElement[]>([]);
  const [requestedChanges, setRequestedChanges] = useState<RequestedChange[]>([]);
  const [analyzedChanges, setAnalyzedChanges] = useState<AnalyzedChange[]>([]);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [missingInfo, setMissingInfo] = useState<MissingInfo[]>([]);
  const [doNotChange, setDoNotChange] = useState<DoNotChange[]>([]);

  // Step 2 answers & Step 3 brief state
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({});
  const [answersApplied, setAnswersApplied] = useState(false);
  const [reviewRows, setReviewRows] = useState<AnalyzedChange[]>([]);
  const [isFinalized, setIsFinalized] = useState(false);

  // Async loading, per-step statuses, and retryable error state
  const [isBusy, setIsBusy] = useState(false);
  const [pipelineStatuses, setPipelineStatuses] = useState<PipelineStatusMap>(
    INITIAL_PIPELINE_STATUSES,
  );
  const [pipelineError, setPipelineError] = useState<PipelineErrorState | null>(
    null,
  );
  const [retryTarget, setRetryTarget] = useState<
    "analysis" | "finalize" | null
  >(null);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  const setStepStatus = (
    step: PipelineStepId,
    status: PipelineStatusMap[PipelineStepId],
  ) => {
    setPipelineStatuses((prev) => ({ ...prev, [step]: status }));
  };

  const setImageFromFile = (file: File) => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setImageFile(file);
    setImagePreviewUrl(url);
    setCachedElements(null);
    setPipelineStatuses(INITIAL_PIPELINE_STATUSES);
    setPipelineError(null);
  };

  const handleEmailChange = (value: string) => {
    setEmailText(value);
    setCachedChanges(null);
    setPipelineStatuses((prev) => ({
      ...prev,
      "extract-changes": "idle",
      analyze: "idle",
    }));
  };

  const handleLoadSample = async () => {
    setIsBusy(true);
    setPipelineError(null);

    try {
      const res = await fetch("/api/sample");
      const json = (await res.json()) as {
        ok: boolean;
        imageDataUrl?: string;
        fileName?: string;
        mimeType?: string;
        emailText?: string;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.imageDataUrl || !json.emailText) {
        throw new Error(json.error ?? "Failed to load sample assets.");
      }

      const blob = await fetch(json.imageDataUrl).then((r) => r.blob());
      const file = new File([blob], json.fileName ?? "granola-pack-sample.png", {
        type: json.mimeType ?? "image/png",
      });
      setImageFromFile(file);
      handleEmailChange(json.emailText);
    } catch (err) {
      setPipelineError({
        step: "extract-artwork",
        code: "NETWORK_ERROR",
        message:
          err instanceof Error ? err.message : "Failed to load sample assets.",
      });
      setRetryTarget(null);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunAnalysis = async () => {
    if (!imageFile || !emailText.trim()) return;
    setIsBusy(true);
    setPipelineError(null);
    setRetryTarget("analysis");

    try {
      const artworkPromise = cachedElements
        ? Promise.resolve(cachedElements)
        : (() => {
            setStepStatus("extract-artwork", "running");
            const formData = new FormData();
            formData.append("image", imageFile);
            return callPipelineApi<ExtractArtworkResponse>(
              "extract-artwork",
              "/api/extract-artwork",
              { method: "POST", body: formData },
            ).then((data) => {
              setCachedElements(data.elements);
              setStepStatus("extract-artwork", "done");
              return data.elements;
            });
          })();

      const changesPromise = cachedChanges
        ? Promise.resolve(cachedChanges)
        : (() => {
            setStepStatus("extract-changes", "running");
            return callPipelineApi<ExtractChangesResponse>(
              "extract-changes",
              "/api/extract-changes",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ emailText }),
              },
            ).then((data) => {
              setCachedChanges(data.changes);
              setStepStatus("extract-changes", "done");
              return data.changes;
            });
          })();

      const [extractedElements, extractedChanges] = await Promise.all([
        artworkPromise.catch((err) => {
          setStepStatus("extract-artwork", "error");
          throw err;
        }),
        changesPromise.catch((err) => {
          setStepStatus("extract-changes", "error");
          throw err;
        }),
      ]);

      setStepStatus("analyze", "running");
      const analysis = await callPipelineApi<AnalyzeResponse>(
        "analyze",
        "/api/analyze",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            elements: extractedElements,
            changes: extractedChanges,
          }),
        },
      ).catch((err) => {
        setStepStatus("analyze", "error");
        throw err;
      });
      setStepStatus("analyze", "done");

      setElements(extractedElements);
      setRequestedChanges(extractedChanges);
      setAnalyzedChanges(analysis.changes);
      setConflicts(analysis.conflicts);
      setMissingInfo(analysis.missing_info);
      setDoNotChange(analysis.do_not_change);
      setReviewRows(analysis.changes);
      setUserAnswers({});
      setAnswersApplied(false);
      setIsFinalized(false);
      setRetryTarget(null);
      setActiveStep(2);
      setMaxStepReached((prev) => (prev < 2 ? 2 : prev));
    } catch (err) {
      if (err instanceof StepRequestError) {
        setPipelineError({
          step: err.step,
          code: err.code,
          message: err.message,
          details: err.details,
        });
      } else {
        setPipelineError({
          step: "analyze",
          message:
            err instanceof Error
              ? err.message
              : "Pipeline failed during analysis.",
        });
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleAnswerChange = (questionId: string, answer: string) => {
    setUserAnswers((prev) => ({ ...prev, [questionId]: answer }));
    setAnswersApplied(false);
  };

  const runFinalizeApi = async (): Promise<boolean> => {
    setIsBusy(true);
    setPipelineError(null);
    setRetryTarget("finalize");
    setStepStatus("finalize", "running");

    const cleanedAnswers: Record<string, string> = {};
    for (const [key, val] of Object.entries(userAnswers)) {
      if (val.trim()) cleanedAnswers[key] = val.trim();
    }

    try {
      const brief = await callPipelineApi<FinalizeResponse>(
        "finalize",
        "/api/finalize",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            elements,
            changes: analyzedChanges,
            conflicts,
            missing_info: missingInfo,
            do_not_change: doNotChange,
            user_answers: cleanedAnswers,
          }),
        },
      );

      setStepStatus("finalize", "done");
      setReviewRows(brief.rows);
      setDoNotChange(brief.do_not_change);
      setAnswersApplied(true);
      setIsFinalized(false);
      setRetryTarget(null);
      return true;
    } catch (err) {
      setStepStatus("finalize", "error");
      if (err instanceof StepRequestError) {
        setPipelineError({
          step: err.step,
          code: err.code,
          message: err.message,
          details: err.details,
        });
      } else {
        setPipelineError({
          step: "finalize",
          message:
            err instanceof Error ? err.message : "Failed to run /api/finalize.",
        });
      }
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  const handleContinueToReview = async () => {
    const hasPendingAnswers = Object.values(userAnswers).some(
      (v) => v.trim().length > 0,
    );
    if (hasPendingAnswers && !answersApplied) {
      const ok = await runFinalizeApi();
      if (!ok) return;
    }
    setActiveStep(3);
    setMaxStepReached(3);
  };

  const handleRetryFailedStep = () => {
    if (retryTarget === "analysis") {
      void handleRunAnalysis();
    } else if (retryTarget === "finalize") {
      void runFinalizeApi();
    }
  };

  const handleUpdateRowStatus = (
    rowId: string,
    status: AnalyzedChange["status"],
    newValue?: string,
  ) => {
    setReviewRows((prev) =>
      prev.map((row) =>
        row.id === rowId
          ? {
              ...row,
              status,
              ...(newValue !== undefined ? { new_value: newValue } : {}),
            }
          : row,
      ),
    );
    setIsFinalized(false);
  };

  const handleExportCsv = () => {
    const elementsById = new Map(elements.map((el) => [el.id, el]));
    const csv = buildBriefCsv(reviewRows, doNotChange, elementsById);
    downloadCsv("artwork-revision-brief.csv", csv);
  };

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 print:bg-white">
      <header className="border-b border-stone-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
              Brand Manager Assistant
            </p>
            <h1 className="text-xl font-semibold tracking-tight text-stone-900">
              Artwork Brief Assistant
            </h1>
          </div>

          <nav aria-label="Workflow steps" className="flex flex-wrap gap-2">
            {STEP_LABELS.map(({ step, title }) => {
              const isCurrent = activeStep === step;
              const isEnabled = step <= maxStepReached && !isBusy;
              return (
                <button
                  key={step}
                  type="button"
                  disabled={!isEnabled}
                  onClick={() => setActiveStep(step)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    isCurrent
                      ? "bg-stone-900 text-white"
                      : isEnabled
                        ? "border border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                        : "border border-stone-200 bg-stone-100 text-stone-400"
                  }`}
                >
                  {title}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8 print:max-w-none print:p-0">
        {pipelineError && (
          <PipelineErrorBanner
            error={pipelineError}
            isBusy={isBusy}
            onRetry={retryTarget ? handleRetryFailedStep : undefined}
            onDismiss={() => setPipelineError(null)}
          />
        )}

        {activeStep === 1 && (
          <StepUploadInputs
            imageFile={imageFile}
            imagePreviewUrl={imagePreviewUrl}
            emailText={emailText}
            isBusy={isBusy}
            pipelineStatuses={pipelineStatuses}
            onSelectFile={setImageFromFile}
            onEmailChange={handleEmailChange}
            onLoadSample={handleLoadSample}
            onRunAnalysis={handleRunAnalysis}
          />
        )}

        {activeStep === 2 && (
          <StepChangesAndQuestions
            artworkElements={elements}
            requestedChanges={requestedChanges}
            analyzedChanges={answersApplied ? reviewRows : analyzedChanges}
            conflicts={conflicts}
            missingInfo={missingInfo}
            userAnswers={userAnswers}
            hasAppliedAnswers={answersApplied}
            isFinalizing={isBusy}
            pipelineStatuses={pipelineStatuses}
            onAnswerChange={handleAnswerChange}
            onRerunFinalize={() => {
              void runFinalizeApi();
            }}
            onBack={() => setActiveStep(1)}
            onContinueToReview={() => {
              void handleContinueToReview();
            }}
          />
        )}

        {activeStep === 3 && (
          <StepReviewBrief
            elements={elements}
            requestedChanges={requestedChanges}
            conflicts={conflicts}
            missingInfo={missingInfo}
            userAnswers={userAnswers}
            rows={reviewRows}
            doNotChange={doNotChange}
            imagePreviewUrl={imagePreviewUrl}
            isFinalized={isFinalized}
            onUpdateRowStatus={handleUpdateRowStatus}
            onFinalizeBrief={() => setIsFinalized(true)}
            onReopenReview={() => setIsFinalized(false)}
            onExportCsv={handleExportCsv}
            onPrintPdf={handlePrintPdf}
            onBack={() => setActiveStep(2)}
          />
        )}
      </main>
    </div>
  );
}
