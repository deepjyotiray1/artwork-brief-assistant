"use client";

import { useMemo } from "react";
import {
  DownloadIcon,
  FileTextIcon,
  XIcon,
} from "@/components/icons";
import {
  createRevisionBriefPdfBlob,
  downloadRevisionBriefPdf,
  getRevisionBriefPdfFilename,
} from "@/lib/revision-brief-pdf";
import type { StoredRevisionBrief } from "@/lib/revision-brief-types";
import { useBlobUrl } from "@/lib/use-blob-url";

interface BriefPdfPreviewModalProps {
  brief: StoredRevisionBrief | null;
  onClose: () => void;
}

export function BriefPdfPreviewModal({
  brief,
  onClose,
}: BriefPdfPreviewModalProps) {
  const pdfBlob = useMemo(() => {
    if (!brief) return null;
    try {
      return createRevisionBriefPdfBlob(brief);
    } catch {
      return null;
    }
  }, [brief]);

  const blobUrl = useBlobUrl(pdfBlob);

  if (!brief) return null;

  const filename = getRevisionBriefPdfFilename(brief);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`PDF Preview — ${brief.versionLabel}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
              <FileTextIcon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-slate-900">
                {filename}
              </h3>
              <p className="text-[11px] text-slate-500">
                {brief.overview.project_name} · {brief.versionLabel} ·{" "}
                {brief.overallStatus}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadRevisionBriefPdf(brief)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <DownloadIcon className="h-3.5 w-3.5" />
              Download PDF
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
              title={filename}
              src={blobUrl}
              className="h-full w-full rounded-lg border border-slate-200 bg-white"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-slate-500">
              Rendering PDF preview...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
