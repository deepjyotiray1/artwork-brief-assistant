"use client";

import {
  DownloadIcon,
  FileTextIcon,
  XIcon,
} from "@/components/icons";
import { useBlobUrl } from "@/lib/use-blob-url";

interface RevisedPdfPreviewModalProps {
  pdfBlob: Blob | null;
  fileName: string;
  subtitle: string;
  onClose: () => void;
  onDownload: () => void;
}

export function RevisedPdfPreviewModal({
  pdfBlob,
  fileName,
  subtitle,
  onClose,
  onDownload,
}: RevisedPdfPreviewModalProps) {
  const blobUrl = useBlobUrl(pdfBlob);

  if (!pdfBlob) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Revised PDF Preview — ${fileName}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
              <FileTextIcon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-slate-900">
                {fileName}
              </h3>
              <p className="text-[11px] text-slate-500">{subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <DownloadIcon className="h-3.5 w-3.5" />
              Download Revised PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <XIcon className="h-3.5 w-3.5" />
              Close
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100 p-3">
          {blobUrl ? (
            <iframe
              title={fileName}
              src={blobUrl}
              className="h-full w-full rounded-lg border border-slate-200 bg-white"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-slate-500">
              Preparing PDF preview...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
