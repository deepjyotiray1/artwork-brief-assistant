"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  AlertCircleIcon,
  FileTextIcon,
  UploadCloudIcon,
} from "@/components/icons";
import { UploadedFileCard } from "@/components/uploads/UploadedFileCard";
import { assetStorage } from "@/lib/asset-storage";
import type { StoredProjectAsset } from "@/lib/asset-types";
import { validateArtworkPdf } from "@/lib/file-validation";
import { useBlobUrl } from "@/lib/use-blob-url";

interface ArtworkUploadProps {
  projectId: string;
  asset: StoredProjectAsset | null;
  onAssetChange: (asset: StoredProjectAsset | null) => void;
  onPreview: (asset: StoredProjectAsset) => void;
}

type OpState = "idle" | "uploading" | "replacing" | "removing";

export function ArtworkUpload({
  projectId,
  asset,
  onAssetChange,
  onPreview,
}: ArtworkUploadProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [opState, setOpState] = useState<OpState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const inlinePreviewUrl = useBlobUrl(asset?.blob);

  const isBusy = opState !== "idle";

  const handleFile = async (file: File) => {
    if (isBusy) return;
    const nextOp: OpState = asset ? "replacing" : "uploading";
    setOpState(nextOp);
    setError(null);
    setStatusMessage(null);

    try {
      const validation = await validateArtworkPdf(file);
      if (!validation.ok) {
        setError(validation.error);
        return;
      }

      const saved = await assetStorage.saveAsset({
        projectId,
        assetType: "artwork_pdf",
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
          ? "Packaging artwork PDF replaced and saved."
          : "Packaging artwork PDF uploaded and saved.",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to save packaging artwork PDF.",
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
      await assetStorage.deleteAsset(projectId, "artwork_pdf");
      onAssetChange(null);
      setStatusMessage("Artwork file removed from project.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to remove artwork file.",
      );
    } finally {
      setOpState("idle");
    }
  };

  return (
    <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-700">
            <FileTextIcon className="h-4 w-4" />
          </span>
          <div>
            <h4 className="text-sm font-semibold text-slate-900">
              Original Packaging Artwork
            </h4>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
              Upload the current packaging artwork PDF. PackChange AI will later inspect its text, visual elements, coordinates and packaging panels.
            </p>
          </div>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={handleInputChange}
        disabled={isBusy}
        className="sr-only"
        aria-label="Upload original packaging artwork PDF"
      />

      {/* Progress bar while validating/storing */}
      {isBusy && (
        <div className="mt-3 space-y-1.5 rounded-lg border border-indigo-200 bg-indigo-50/50 px-3 py-2">
          <div className="flex items-center justify-between text-[11px] font-medium text-indigo-800">
            <span>
              {opState === "replacing"
                ? "Validating & replacing PDF..."
                : opState === "removing"
                  ? "Removing PDF..."
                  : "Validating & saving PDF..."}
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

            {inlinePreviewUrl && (
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-600">
                  <span className="font-medium">PDF Preview</span>
                  <button
                    type="button"
                    onClick={() => onPreview(asset)}
                    className="font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    Expand
                  </button>
                </div>
                <iframe
                  src={`${inlinePreviewUrl}#toolbar=0&navpanes=0`}
                  title={`Embedded preview of ${asset.fileName}`}
                  className="h-44 w-full bg-white"
                />
              </div>
            )}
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
                ? "Drop artwork PDF to upload"
                : "Drop packaging PDF here, or click to browse"}
            </span>
            <span className="mt-1 text-[11px] text-slate-500">
              PDF only (.pdf) • Max 25 MB
            </span>
          </button>
        )}
      </div>
    </section>
  );
}
