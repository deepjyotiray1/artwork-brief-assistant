"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertCircleIcon,
  CheckIcon,
  CrosshairIcon,
  EditIcon,
  XIcon,
} from "@/components/icons";
import type {
  DetectedArtworkElement,
  HumanReviewStatus,
} from "@/lib/artwork-intelligence-types";
import {
  getDetectionOverlayColor,
  OVERLAY_COLOR_CLASSES,
} from "@/lib/artwork-overlay-styles";

interface DetectionDetailsPanelProps {
  element: DetectedArtworkElement | null;
  onLocateOnArtwork: (element: DetectedArtworkElement) => void;
  onUpdateStatus: (
    elementId: string,
    status: HumanReviewStatus,
    note?: string,
  ) => void;
  editElementHref?: string;
  isFullScreen?: boolean;
}

function ReviewStatusPill({ status }: { status: HumanReviewStatus }) {
  switch (status) {
    case "confirmed":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
          <CheckIcon className="h-3 w-3" />
          Confirmed
        </span>
      );
    case "needs_review":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
          <AlertCircleIcon className="h-3 w-3" />
          Needs Review
        </span>
      );
    case "incorrect":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
          <XIcon className="h-3 w-3" />
          Incorrect Detection
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
          Unreviewed
        </span>
      );
  }
}

export function DetectionDetailsPanel({
  element,
  onLocateOnArtwork,
  onUpdateStatus,
  editElementHref,
  isFullScreen = false,
}: DetectionDetailsPanelProps) {
  const [noteDraft, setNoteDraft] = useState(element?.human_note ?? "");

  if (!element) {
    return (
      <aside
        className={`flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs ${
          isFullScreen ? "h-full min-h-0" : "h-[680px]"
        }`}
      >
        <CrosshairIcon className="h-7 w-7 text-slate-300" />
        <h3 className="mt-3 text-sm font-semibold text-slate-900">
          Inspection Details
        </h3>
        <p className="mt-1 max-w-[230px] text-xs leading-relaxed text-slate-500">
          Select any detection box on the artwork canvas or an item in the element explorer to inspect coordinates, evidence, and review status.
        </p>
      </aside>
    );
  }

  const colorKey = getDetectionOverlayColor(element);
  const dotClass = OVERLAY_COLOR_CLASSES[colorKey].dot;

  return (
    <aside
      className={`flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs ${
        isFullScreen ? "h-full min-h-0" : "h-[680px]"
      }`}
    >
      {/* Header */}
      <div className="border-b border-slate-100 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass}`} />
              <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                {element.category}
              </span>
            </div>
            <h3 className="mt-1 text-sm font-semibold text-slate-900">
              {element.element_name}
            </h3>
          </div>
          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
            {element.id}
          </span>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <ReviewStatusPill status={element.human_status} />
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
            {Math.round(element.confidence * 100)}% confidence
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onLocateOnArtwork(element)}
            disabled={!element.bounding_box}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
          >
            <CrosshairIcon className="h-3.5 w-3.5" />
            {element.bounding_box
              ? "Locate on Artwork"
              : "Location Uncertain"}
          </button>
          {editElementHref && (
            <Link
              href={editElementHref}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
            >
              <EditIcon className="h-3.5 w-3.5" />
              Edit Element
            </Link>
          )}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Extracted Content
          </p>
          <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs whitespace-pre-wrap text-slate-900">
            {element.extracted_text.trim() || "— (Visual / non-text element)"}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3">
          <div>
            <dt className="text-[10px] font-semibold uppercase text-slate-400">
              Page
            </dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              Page {element.page_number}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase text-slate-400">
              Packaging Panel
            </dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {element.panel_name}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase text-slate-400">
              Extraction Method
            </dt>
            <dd className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800">
              {element.extraction_method}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase text-slate-400">
              Coordinate Source
            </dt>
            <dd className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800">
              {element.coordinate_source}
            </dd>
          </div>
        </dl>

        {element.font_info && (
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              PDF Typography
            </p>
            <p className="mt-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-[11px] text-slate-700">
              {element.font_info.fontFamily ?? "Unknown font"}
              {element.font_info.fontSizePt
                ? ` • ${element.font_info.fontSizePt}pt`
                : ""}
              {element.font_info.orientation
                ? ` • ${element.font_info.orientation}`
                : ""}
            </p>
          </div>
        )}

        {element.bounding_box && (
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Normalized Coordinates (0–1)
            </p>
            <p className="mt-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-[11px] text-slate-700">
              x={element.bounding_box.x.toFixed(3)}, y=
              {element.bounding_box.y.toFixed(3)}, w=
              {element.bounding_box.width.toFixed(3)}, h=
              {element.bounding_box.height.toFixed(3)}
            </p>
          </div>
        )}

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Visual Description
          </p>
          <p className="mt-1 leading-relaxed text-slate-700">
            {element.visual_description || "—"}
          </p>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Detection Evidence
          </p>
          <p className="mt-1 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 leading-relaxed text-slate-700">
            {element.evidence || "—"}
          </p>
          {element.matched_source_ids.length > 0 && (
            <p className="mt-1 font-mono text-[10px] text-slate-500">
              Anchors: {element.matched_source_ids.join(", ")}
            </p>
          )}
        </div>
      </div>

      {/* Human Review Correction Controls */}
      <div className="border-t border-slate-200 bg-slate-50/70 p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Human Review Action
        </p>
        <input
          type="text"
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          placeholder="Optional reviewer note (saved locally)..."
          className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
        />
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() =>
              onUpdateStatus(element.id, "confirmed", noteDraft)
            }
            className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
              element.human_status === "confirmed"
                ? "border-emerald-600 bg-emerald-600 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
            }`}
          >
            Confirmed
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateStatus(element.id, "needs_review", noteDraft)
            }
            className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
              element.human_status === "needs_review"
                ? "border-amber-600 bg-amber-600 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-amber-50 hover:text-amber-800"
            }`}
          >
            Needs Review
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateStatus(element.id, "incorrect", noteDraft)
            }
            className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
              element.human_status === "incorrect"
                ? "border-rose-600 bg-rose-600 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-rose-50 hover:text-rose-700"
            }`}
          >
            Incorrect
          </button>
        </div>
      </div>
    </aside>
  );
}
