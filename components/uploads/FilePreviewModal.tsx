"use client";

import { useEffect } from "react";
import {
  FileSpreadsheetIcon,
  FileTextIcon,
  MailIcon,
  XIcon,
} from "@/components/icons";
import type { StoredProjectAsset } from "@/lib/asset-types";
import { formatBytes } from "@/lib/file-validation";
import { useBlobUrl } from "@/lib/use-blob-url";

interface FilePreviewModalProps {
  asset: StoredProjectAsset | null;
  onClose: () => void;
}

export function FilePreviewModal({ asset, onClose }: FilePreviewModalProps) {
  const objectUrl = useBlobUrl(asset?.extension === "pdf" ? asset.blob : null);

  useEffect(() => {
    if (!asset) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [asset, onClose]);

  if (!asset) return null;

  const isPdf = asset.extension === "pdf";
  const isTextOrEmail = asset.extension === "txt" || asset.extension === "eml";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="file-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {isPdf ? (
              <FileTextIcon className="h-4 w-4 shrink-0 text-rose-600" />
            ) : isTextOrEmail ? (
              <MailIcon className="h-4 w-4 shrink-0 text-indigo-600" />
            ) : (
              <FileSpreadsheetIcon className="h-4 w-4 shrink-0 text-emerald-600" />
            )}
            <div className="min-w-0">
              <h3
                id="file-preview-title"
                className="truncate text-sm font-semibold text-slate-900"
              >
                {asset.fileName}
              </h3>
              <p className="text-[11px] text-slate-500">
                {asset.extension.toUpperCase()} • {formatBytes(asset.fileSize)}
                {typeof asset.pageCount === "number"
                  ? ` • ${asset.pageCount} ${asset.pageCount === 1 ? "page" : "pages"}`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isPdf && objectUrl && (
              <a
                href={objectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Open in new tab
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close file preview"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto bg-slate-50 p-4">
          {isPdf && objectUrl ? (
            <iframe
              src={objectUrl}
              title={`Preview of ${asset.fileName}`}
              className="h-[72vh] w-full rounded-lg border border-slate-200 bg-white"
            />
          ) : isTextOrEmail ? (
            <div className="space-y-3">
              {asset.emailHeaders &&
                (asset.emailHeaders.from ||
                  asset.emailHeaders.subject ||
                  asset.emailHeaders.date) && (
                  <dl className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3.5 text-xs sm:grid-cols-2">
                    {asset.emailHeaders.subject && (
                      <div className="sm:col-span-2">
                        <dt className="font-semibold text-slate-500">Subject</dt>
                        <dd className="text-slate-900">
                          {asset.emailHeaders.subject}
                        </dd>
                      </div>
                    )}
                    {asset.emailHeaders.from && (
                      <div>
                        <dt className="font-semibold text-slate-500">From</dt>
                        <dd className="text-slate-800">{asset.emailHeaders.from}</dd>
                      </div>
                    )}
                    {asset.emailHeaders.date && (
                      <div>
                        <dt className="font-semibold text-slate-500">Date</dt>
                        <dd className="text-slate-800">{asset.emailHeaders.date}</dd>
                      </div>
                    )}
                  </dl>
                )}
              <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-4 font-mono text-xs leading-relaxed text-slate-800">
                {asset.textPreview || "No readable text preview available."}
              </pre>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
              <FileSpreadsheetIcon className="mx-auto h-8 w-8 text-emerald-600" />
              <p className="mt-2 text-sm font-semibold text-slate-900">
                Spreadsheet stored safely in workspace
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                Excel spreadsheet parsing and specification extraction will be enabled in a later module. Your original {asset.extension.toUpperCase()} file ({formatBytes(asset.fileSize)}) is persisted locally.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
