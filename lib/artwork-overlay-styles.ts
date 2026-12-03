import type { DetectedArtworkElement } from "@/lib/artwork-intelligence-types";

export type OverlayColorKey = "green" | "blue" | "purple" | "orange" | "red";

export function getDetectionOverlayColor(
  el: DetectedArtworkElement,
): OverlayColorKey {
  if (el.has_conflict || el.human_status === "incorrect") {
    return "red";
  }
  if (
    el.review_required ||
    el.human_status === "needs_review" ||
    el.bounding_box === null
  ) {
    return "orange";
  }
  if (
    el.element_kind === "visual" ||
    el.element_kind === "panel" ||
    el.category === "Logos & Certifications" ||
    el.category === "Packaging Structure"
  ) {
    return "purple";
  }
  if (el.human_status === "confirmed") {
    return "green";
  }
  if (el.extraction_method === "OCR" || el.confidence < 0.85) {
    return "blue";
  }
  return "green";
}

export const OVERLAY_COLOR_CLASSES: Record<
  OverlayColorKey,
  {
    border: string;
    fill: string;
    selectedFill: string;
    pill: string;
    dot: string;
  }
> = {
  green: {
    border: "border-emerald-500",
    fill: "bg-emerald-500/10 hover:bg-emerald-500/20",
    selectedFill: "bg-emerald-500/20 ring-2 ring-emerald-500/70",
    pill: "bg-emerald-600 text-white",
    dot: "bg-emerald-500",
  },
  blue: {
    border: "border-blue-500",
    fill: "bg-blue-500/10 hover:bg-blue-500/20",
    selectedFill: "bg-blue-500/20 ring-2 ring-blue-500/70",
    pill: "bg-blue-600 text-white",
    dot: "bg-blue-500",
  },
  purple: {
    border: "border-purple-500",
    fill: "bg-purple-500/10 hover:bg-purple-500/20",
    selectedFill: "bg-purple-500/20 ring-2 ring-purple-500/70",
    pill: "bg-purple-600 text-white",
    dot: "bg-purple-500",
  },
  orange: {
    border: "border-amber-500",
    fill: "bg-amber-500/12 hover:bg-amber-500/22",
    selectedFill: "bg-amber-500/22 ring-2 ring-amber-500/70",
    pill: "bg-amber-600 text-white",
    dot: "bg-amber-500",
  },
  red: {
    border: "border-rose-600",
    fill: "bg-rose-500/12 hover:bg-rose-500/22",
    selectedFill: "bg-rose-500/22 ring-2 ring-rose-500/70",
    pill: "bg-rose-600 text-white",
    dot: "bg-rose-600",
  },
};
