/* eslint-disable @next/next/no-img-element */
"use client";

import type { ChangeEvent, DragEvent } from "react";
import {
  PipelineProgress,
  type PipelineStatusMap,
} from "@/components/PipelineProgress";

interface StepUploadInputsProps {
  imageFile: File | null;
  imagePreviewUrl: string | null;
  emailText: string;
  isBusy: boolean;
  pipelineStatuses: PipelineStatusMap;
  onSelectFile: (file: File) => void;
  onEmailChange: (value: string) => void;
  onLoadSample: () => void;
  onRunAnalysis: () => void;
}

export function StepUploadInputs({
  imageFile,
  imagePreviewUrl,
  emailText,
  isBusy,
  pipelineStatuses,
  onSelectFile,
  onEmailChange,
  onLoadSample,
  onRunAnalysis,
}: StepUploadInputsProps) {
  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onSelectFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    if (isBusy) return;
    const file = e.dataTransfer.files?.[0];
    if (file) onSelectFile(file);
  };

  const canAnalyze = Boolean(imageFile && emailText.trim().length > 0 && !isBusy);
  const showProgress =
    isBusy ||
    pipelineStatuses["extract-artwork"] !== "idle" ||
    pipelineStatuses["extract-changes"] !== "idle" ||
    pipelineStatuses.analyze !== "idle";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-stone-900">
            Step 1 — Upload Artwork &amp; Product Email
          </h2>
          <p className="text-sm text-stone-500">
            Provide the current packaging artwork image and the change request email from the product team.
          </p>
        </div>
        <button
          type="button"
          onClick={onLoadSample}
          disabled={isBusy}
          className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 shadow-xs transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Load sample
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Packaging artwork upload */}
        <div className="flex flex-col rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-stone-900">
              Packaging Artwork Image
            </h3>
            {imageFile && (
              <span className="text-xs text-stone-500">
                {imageFile.name} ({Math.round(imageFile.size / 1024)} KB)
              </span>
            )}
          </div>

          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="mt-3 flex min-h-72 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-stone-300 bg-stone-50 p-4 text-center transition hover:border-amber-500 hover:bg-amber-50/30"
          >
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileInput}
              disabled={isBusy}
              className="sr-only"
            />
            {imagePreviewUrl ? (
              <div className="flex w-full flex-col items-center gap-3">
                <img
                  src={imagePreviewUrl}
                  alt="Uploaded packaging artwork preview"
                  className="max-h-64 w-auto rounded border border-stone-200 object-contain shadow-xs"
                />
                <span className="text-xs font-medium text-amber-700">
                  Click or drop another image to replace
                </span>
              </div>
            ) : (
              <div className="space-y-1.5">
                <p className="text-sm font-medium text-stone-700">
                  Drop granola pack artwork here, or click to browse
                </p>
                <p className="text-xs text-stone-400">
                  Supports PNG, JPEG, or WebP (up to 20 MB)
                </p>
              </div>
            )}
          </label>
        </div>

        {/* Product team email */}
        <div className="flex flex-col rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-stone-900">
              Product Team Email
            </h3>
            <span className="text-xs text-stone-400">
              {emailText.trim().length} chars
            </span>
          </div>
          <textarea
            value={emailText}
            onChange={(e) => onEmailChange(e.target.value)}
            disabled={isBusy}
            rows={13}
            placeholder="Paste the product team's email describing requested artwork changes..."
            className="mt-3 w-full flex-1 rounded-lg border border-stone-300 bg-stone-50 p-3 text-sm leading-relaxed text-stone-800 placeholder:text-stone-400 focus:border-amber-600 focus:bg-white focus:outline-none disabled:opacity-60"
          />
        </div>
      </div>

      {showProgress && (
        <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-stone-500">
            Pipeline Status
          </p>
          <PipelineProgress
            statuses={pipelineStatuses}
            visibleSteps={["extract-artwork", "extract-changes", "analyze"]}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-stone-200 bg-white px-5 py-4 shadow-xs">
        <div className="text-sm text-stone-600">
          Runs <code className="font-mono text-xs">/api/extract-artwork</code>,{" "}
          <code className="font-mono text-xs">/api/extract-changes</code>, and{" "}
          <code className="font-mono text-xs">/api/analyze</code>.
        </div>
        <button
          type="button"
          onClick={onRunAnalysis}
          disabled={!canAnalyze}
          className="rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:bg-stone-300"
        >
          {isBusy ? "Running Pipeline..." : "Extract & Analyze →"}
        </button>
      </div>
    </div>
  );
}
