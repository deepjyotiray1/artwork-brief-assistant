"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  AlertCircleIcon,
  CheckIcon,
  EditIcon,
  MailIcon,
  TrashIcon,
  UploadCloudIcon,
} from "@/components/icons";
import { UploadedFileCard } from "@/components/uploads/UploadedFileCard";
import { assetStorage } from "@/lib/asset-storage";
import type {
  ChangeRequestPrimarySource,
  StoredChangeRequestState,
  StoredProjectAsset,
} from "@/lib/asset-types";
import { validateEmailFile } from "@/lib/file-validation";

interface ChangeRequestEditorProps {
  projectId: string;
  emailFile: StoredProjectAsset | null;
  changeRequestState: StoredChangeRequestState;
  onEmailFileChange: (asset: StoredProjectAsset | null) => void;
  onStateChange: (state: StoredChangeRequestState) => void;
  onPreview: (asset: StoredProjectAsset) => void;
}

type FileOpState = "idle" | "uploading" | "replacing" | "removing";

export function ChangeRequestEditor({
  projectId,
  emailFile,
  changeRequestState,
  onEmailFileChange,
  onStateChange,
  onPreview,
}: ChangeRequestEditorProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [draftText, setDraftText] = useState(changeRequestState.pastedText);
  const [isEditingText, setIsEditingText] = useState(
    changeRequestState.pastedText.trim().length === 0,
  );
  const [isSavingText, setIsSavingText] = useState(false);

  const [isDragging, setIsDragging] = useState(false);
  const [fileOp, setFileOp] = useState<FileOpState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const isDirty = draftText !== changeRequestState.pastedText;
  const hasSavedText = changeRequestState.pastedText.trim().length > 0;
  const isFileBusy = fileOp !== "idle";

  const persistState = async (
    nextPartial: Partial<StoredChangeRequestState>,
    successMsg?: string,
  ) => {
    const nextState: StoredChangeRequestState = {
      ...changeRequestState,
      ...nextPartial,
      projectId,
      updatedAt: new Date().toISOString(),
    };
    const saved = await assetStorage.saveChangeRequestState(nextState);
    onStateChange(saved);
    if (successMsg) setStatusMessage(successMsg);
    return saved;
  };

  const handleSaveInstructions = async () => {
    if (isSavingText) return;
    setError(null);
    setStatusMessage(null);

    if (!draftText.trim()) {
      setError("Enter or paste change request instructions before saving.");
      return;
    }

    setIsSavingText(true);
    try {
      await persistState(
        {
          pastedText: draftText,
          primarySource: "text",
        },
        "Change request instructions saved.",
      );
      setIsEditingText(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to save change request instructions.",
      );
    } finally {
      setIsSavingText(false);
    }
  };

  const handleClearText = async () => {
    if (isSavingText) return;
    setError(null);
    setStatusMessage(null);
    setDraftText("");
    setIsEditingText(true);

    if (hasSavedText) {
      setIsSavingText(true);
      try {
        await persistState(
          {
            pastedText: "",
            primarySource: emailFile ? "file" : "text",
          },
          "Pasted instructions cleared.",
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to clear saved instructions.",
        );
      } finally {
        setIsSavingText(false);
      }
    }
  };

  const handleSelectPrimarySource = async (
    source: ChangeRequestPrimarySource,
  ) => {
    if (isSavingText || isFileBusy) return;
    setError(null);
    setStatusMessage(null);
    try {
      await persistState({ primarySource: source });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to update primary change request source.",
      );
    }
  };

  const handleEmailFile = async (file: File) => {
    if (isFileBusy) return;
    const nextOp: FileOpState = emailFile ? "replacing" : "uploading";
    setFileOp(nextOp);
    setError(null);
    setStatusMessage(null);

    try {
      const validation = await validateEmailFile(file);
      if (!validation.ok) {
        setError(validation.error);
        return;
      }

      const savedFile = await assetStorage.saveAsset({
        projectId,
        assetType: "change_request_file",
        fileName: file.name,
        extension: validation.extension,
        fileSize: file.size,
        mimeType: validation.mimeType,
        uploadedAt: new Date().toISOString(),
        blob: file,
        textPreview: validation.textPreview,
        emailHeaders: validation.emailHeaders,
      });

      onEmailFileChange(savedFile);

      if (validation.extension === "txt") {
        setDraftText(validation.decodedText);
        setIsEditingText(false);
        await persistState(
          {
            pastedText: validation.decodedText,
            primarySource: "file",
          },
          "TXT email uploaded and loaded into editor.",
        );
      } else {
        await persistState(
          { primarySource: "file" },
          "EML email file preserved and saved.",
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save email file.",
      );
    } finally {
      setFileOp("idle");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleRemoveEmailFile = async () => {
    if (isFileBusy || !emailFile) return;
    setFileOp("removing");
    setError(null);
    setStatusMessage(null);

    try {
      await assetStorage.deleteAsset(projectId, "change_request_file");
      onEmailFileChange(null);
      if (changeRequestState.primarySource === "file") {
        await persistState(
          { primarySource: "text" },
          "Email file removed.",
        );
      } else {
        setStatusMessage("Email file removed.");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to remove email file.",
      );
    } finally {
      setFileOp("idle");
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleEmailFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isFileBusy) return;
    const file = e.dataTransfer.files?.[0];
    if (file) void handleEmailFile(file);
  };

  return (
    <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex items-start gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          <MailIcon className="h-4 w-4" />
        </span>
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            Product Team Change Request
          </h4>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
            Paste the email or upload the original instructions received from the product team.
          </p>
        </div>
      </div>

      {/* Primary source selector */}
      <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1">
        <button
          type="button"
          onClick={() => {
            void handleSelectPrimarySource("text");
          }}
          className={`flex-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition ${
            changeRequestState.primarySource === "text"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-500 hover:text-slate-800"
          }`}
        >
          Primary: Pasted Text
        </button>
        <button
          type="button"
          onClick={() => {
            void handleSelectPrimarySource("file");
          }}
          className={`flex-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition ${
            changeRequestState.primarySource === "file"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-500 hover:text-slate-800"
          }`}
        >
          Primary: Email File
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          <AlertCircleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {statusMessage && !error && (
        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-800">
          {statusMessage}
        </p>
      )}

      {/* A. Paste Email / Text */}
      <div className="mt-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`change-request-text-${projectId}`}
            className="text-xs font-semibold text-slate-700"
          >
            Paste Email / Instructions
          </label>
          <div className="flex items-center gap-2 text-[11px]">
            <span className="text-slate-400">
              {draftText.length} chars
            </span>
            {isDirty ? (
              <span className="rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-700 ring-1 ring-amber-200">
                Unsaved
              </span>
            ) : hasSavedText ? (
              <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700 ring-1 ring-emerald-200">
                <CheckIcon className="h-2.5 w-2.5" />
                Saved
              </span>
            ) : null}
          </div>
        </div>

        <textarea
          id={`change-request-text-${projectId}`}
          rows={5}
          value={draftText}
          readOnly={!isEditingText}
          disabled={isSavingText}
          onChange={(e) => setDraftText(e.target.value)}
          placeholder="Paste the complete product or marketing team email here (e.g., weight changes, ingredient swaps, claim updates, barcode notes)..."
          className={`w-full resize-y rounded-lg border p-3 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none ${
            isEditingText
              ? "border-slate-200 bg-white focus:border-indigo-500"
              : "border-slate-200 bg-slate-50 text-slate-700"
          }`}
        />

        <div className="flex flex-wrap items-center gap-2">
          {isEditingText ? (
            <button
              type="button"
              onClick={() => {
                void handleSaveInstructions();
              }}
              disabled={isSavingText || !draftText.trim()}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {isSavingText ? "Saving..." : "Save Instructions"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsEditingText(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <EditIcon className="h-3 w-3" />
              Edit Instructions
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              void handleClearText();
            }}
            disabled={isSavingText || (!draftText && !hasSavedText)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <TrashIcon className="h-3 w-3" />
            Clear
          </button>
        </div>
      </div>

      {/* B. Upload Email File (.eml / .txt) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isFileBusy) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className="mt-4 border-t border-slate-100 pt-4"
      >
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">
            Or Upload Email File (.eml / .txt)
          </span>
          <span className="text-[11px] text-slate-400">Max 5 MB</span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".eml,.txt,message/rfc822,text/plain"
          onChange={handleFileInput}
          disabled={isFileBusy}
          className="sr-only"
          aria-label="Upload email file"
        />

        {isFileBusy && (
          <div className="mb-2 space-y-1 rounded-lg border border-indigo-200 bg-indigo-50/50 px-3 py-2">
            <p className="text-[11px] font-medium text-indigo-800">
              {fileOp === "replacing"
                ? "Replacing email file..."
                : fileOp === "removing"
                  ? "Removing email file..."
                  : "Saving email file..."}
            </p>
            <div className="h-1 w-full overflow-hidden rounded-full bg-indigo-100">
              <div className="h-full w-2/3 animate-pulse rounded-full bg-indigo-600" />
            </div>
          </div>
        )}

        {emailFile ? (
          <div className="space-y-2.5">
            <UploadedFileCard
              asset={emailFile}
              isBusy={isFileBusy}
              busyAction={
                fileOp === "replacing" || fileOp === "removing" ? fileOp : null
              }
              onPreview={() => onPreview(emailFile)}
              onReplace={() => fileInputRef.current?.click()}
              onRemove={() => {
                void handleRemoveEmailFile();
              }}
            />

            {emailFile.extension === "eml" && (
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-[11px]">
                <p className="font-semibold text-slate-800">
                  EML Preview
                </p>
                {emailFile.emailHeaders?.subject && (
                  <p className="mt-1 truncate text-slate-700">
                    <span className="font-medium text-slate-500">Subject:</span>{" "}
                    {emailFile.emailHeaders.subject}
                  </p>
                )}
                {emailFile.emailHeaders?.from && (
                  <p className="truncate text-slate-700">
                    <span className="font-medium text-slate-500">From:</span>{" "}
                    {emailFile.emailHeaders.from}
                  </p>
                )}
                {emailFile.textPreview && (
                  <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap text-slate-600">
                    {emailFile.textPreview}
                  </p>
                )}
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isFileBusy}
            className={`flex w-full items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-3 text-xs transition ${
              isDragging
                ? "border-indigo-500 bg-indigo-50/60 text-indigo-700"
                : "border-slate-200 bg-slate-50/70 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/30"
            } disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <UploadCloudIcon className="h-4 w-4 text-slate-400" />
            <span className="font-medium">
              Drop .eml or .txt file, or click to upload
            </span>
          </button>
        )}
      </div>
    </section>
  );
}
