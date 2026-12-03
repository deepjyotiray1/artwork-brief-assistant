"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  AlertCircleIcon,
  FileSpreadsheetIcon,
  UploadCloudIcon,
} from "@/components/icons";
import { UploadedFileCard } from "@/components/uploads/UploadedFileCard";
import { assetStorage } from "@/lib/asset-storage";
import type { StoredProjectAsset } from "@/lib/asset-types";
import { validateSpecificationFile } from "@/lib/file-validation";

interface SpecificationUploadProps {
  projectId: string;
  asset: StoredProjectAsset | null;
  onAssetChange: (asset: StoredProjectAsset | null) => void;
  onPreview: (asset: StoredProjectAsset) => void;
}

type OpState = "idle" | "uploading" | "replacing" | "removing";

export function SpecificationUpload({
  projectId,
  asset,
  onAssetChange,
  onPreview,
}: SpecificationUploadProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [opState, setOpState] = useState<OpState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const isBusy = opState !== "idle";

  const handleFile = async (file: File) => {
    if (isBusy) return;
    const nextOp: OpState = asset ? "replacing" : "uploading";
    setOpState(nextOp);
    setError(null);
    setStatusMessage(null);

    try {
      const validation = await validateSpecificationFile(file);
      if (!validation.ok) {
        setError(validation.error);
        return;
      }

      const saved = await assetStorage.saveAsset({
        projectId,
        assetType: "specification_file",
        fileName: file.name,
        extension: validation.extension,
        fileSize: file.size,
        mimeType: validation.mimeType,
        uploadedAt: new Date().toISOString(),
        blob: file,
        pageCount: validation.pageCount,
      });

      onAssetChange(saved);
      setStatusMessage(
        nextOp === "replacing"
          ? "Product specification replaced and saved."
          : "Product specification uploaded and saved.",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to save product specification.",
      );
    } finally {
      setOpState("idle");
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isBusy) return;
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleRemove = async () => {
    if (isBusy || !asset) return;
    setOpState("removing");
    setError(null);
    setStatusMessage(null);
    try {
      await assetStorage.deleteAsset(projectId, "specification_file");
      onAssetChange(null);
      setStatusMessage("Specification file removed from project.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to remove specification file.",
      );
    } finally {
      setOpState("idle");
    }
  };

  return (
    <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex items-start gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
          <FileSpreadsheetIcon className="h-4 w-4" />
        </span>
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            Product Specification
          </h4>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
            Upload the approved product information, including ingredients, nutrition facts, product claims and other relevant specifications.
          </p>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.pdf,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={handleInputChange}
        disabled={isBusy}
        className="sr-only"
        aria-label="Upload product specification file"
      />

      {isBusy && (
        <div className="mt-3 space-y-1.5 rounded-lg border border-indigo-200 bg-indigo-50/50 px-3 py-2">
          <div className="flex items-center justify-between text-[11px] font-medium text-indigo-800">
            <span>
              {opState === "replacing"
                ? "Validating & replacing specification..."
                : opState === "removing"
                  ? "Removing specification..."
                  : "Validating & saving specification..."}
            </span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-indigo-100">
            <div className="h-full w-2/3 animate-pulse rounded-full bg-indigo-600" />
          </div>
        </div>
      )}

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

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isBusy) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className="mt-4 flex flex-1 flex-col gap-3"
      >
        {asset ? (
          <>
            <UploadedFileCard
              asset={asset}
              isBusy={isBusy}
              busyAction={
                opState === "replacing" || opState === "removing"
                  ? opState
                  : null
              }
              onPreview={() => onPreview(asset)}
              onReplace={() => inputRef.current?.click()}
              onRemove={() => {
                void handleRemove();
              }}
            />

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-[11px] text-slate-600">
              <p className="font-medium text-slate-800">
                Specification staged ({asset.extension.toUpperCase()})
              </p>
              <p className="mt-0.5 text-slate-500">
                Excel and PDF spec parsing will run automatically in the next module.
              </p>
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={isBusy}
            className={`flex flex-1 flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center transition ${
              isDragging
                ? "border-indigo-500 bg-indigo-50/60"
                : "border-slate-200 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/30"
            } disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <UploadCloudIcon
              className={`h-6 w-6 ${isDragging ? "text-indigo-600" : "text-slate-400"}`}
            />
            <span className="mt-2 text-xs font-semibold text-slate-800">
              {isDragging
                ? "Drop specification file to upload"
                : "Drop Excel or PDF spec here, or click to browse"}
            </span>
            <span className="mt-1 text-[11px] text-slate-500">
              Supports .xlsx, .xls, .pdf • Max 10 MB
            </span>
          </button>
        )}
      </div>
    </section>
  );
}
