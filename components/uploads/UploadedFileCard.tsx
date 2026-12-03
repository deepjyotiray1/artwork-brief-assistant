"use client";

import {
  CheckIcon,
  EyeIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  MailIcon,
  RefreshCwIcon,
  TrashIcon,
} from "@/components/icons";
import type { StoredProjectAsset } from "@/lib/asset-types";
import { formatBytes } from "@/lib/file-validation";

interface UploadedFileCardProps {
  asset: StoredProjectAsset;
  isBusy: boolean;
  busyAction?: "replacing" | "removing" | null;
  onPreview?: () => void;
  onReplace: () => void;
  onRemove: () => void;
}

function formatUploadTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function AssetFormatIcon({ extension }: { extension: string }) {
  if (extension === "xlsx" || extension === "xls") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700">
        <FileSpreadsheetIcon className="h-4 w-4" />
      </span>
    );
  }
  if (extension === "eml" || extension === "txt") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700">
        <MailIcon className="h-4 w-4" />
      </span>
    );
  }
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700">
      <FileTextIcon className="h-4 w-4" />
    </span>
  );
}

export function UploadedFileCard({
  asset,
  isBusy,
  busyAction = null,
  onPreview,
  onReplace,
  onRemove,
}: UploadedFileCardProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
      <div className="flex items-start gap-3">
        <AssetFormatIcon extension={asset.extension} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p
              title={asset.fileName}
              className="truncate text-xs font-semibold text-slate-900"
            >
              {asset.fileName}
            </p>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
              <CheckIcon className="h-2.5 w-2.5" />
              Saved
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
            <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-700 ring-1 ring-slate-200">
              {asset.extension}
            </span>
            <span>{formatBytes(asset.fileSize)}</span>
            {typeof asset.pageCount === "number" && (
              <span>
                • {asset.pageCount} {asset.pageCount === 1 ? "page" : "pages"}
              </span>
            )}
            <span>• {formatUploadTimestamp(asset.uploadedAt)}</span>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-2.5">
        {onPreview && (
          <button
            type="button"
            onClick={onPreview}
            disabled={isBusy}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            <EyeIcon className="h-3 w-3" />
            Preview
          </button>
        )}
        <button
          type="button"
          onClick={onReplace}
          disabled={isBusy}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
        >
          <RefreshCwIcon className="h-3 w-3" />
          {busyAction === "replacing" ? "Replacing..." : "Replace"}
        </button>
        <button
          type="button"
          onClick={onRemove}
          disabled={isBusy}
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
        >
          <TrashIcon className="h-3 w-3" />
          {busyAction === "removing" ? "Removing..." : "Remove"}
        </button>
      </div>
    </div>
  );
}
