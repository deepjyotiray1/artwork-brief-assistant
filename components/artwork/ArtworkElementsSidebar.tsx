"use client";

import {
  EyeIcon,
  EyeOffIcon,
  SearchIcon,
} from "@/components/icons";
import {
  ARTWORK_CATEGORIES,
  type ArtworkCategory,
  type DetectedArtworkElement,
} from "@/lib/artwork-intelligence-types";
import {
  getDetectionOverlayColor,
  OVERLAY_COLOR_CLASSES,
} from "@/lib/artwork-overlay-styles";

interface ArtworkElementsSidebarProps {
  elements: DetectedArtworkElement[];
  selectedElementId: string | null;
  searchQuery: string;
  activeCategoryFilter: "All" | ArtworkCategory;
  hiddenCategories: Set<ArtworkCategory>;
  onSearchChange: (value: string) => void;
  onCategoryFilterChange: (cat: "All" | ArtworkCategory) => void;
  onToggleCategoryVisibility: (cat: ArtworkCategory) => void;
  onSelectElement: (element: DetectedArtworkElement) => void;
  isFullScreen?: boolean;
}

export function ArtworkElementsSidebar({
  elements,
  selectedElementId,
  searchQuery,
  activeCategoryFilter,
  hiddenCategories,
  onSearchChange,
  onCategoryFilterChange,
  onToggleCategoryVisibility,
  onSelectElement,
  isFullScreen = false,
}: ArtworkElementsSidebarProps) {
  const q = searchQuery.trim().toLowerCase();

  const filteredElements = elements.filter((el) => {
    if (
      activeCategoryFilter !== "All" &&
      el.category !== activeCategoryFilter
    ) {
      return false;
    }
    if (!q) return true;
    return (
      el.element_name.toLowerCase().includes(q) ||
      el.extracted_text.toLowerCase().includes(q) ||
      el.panel_name.toLowerCase().includes(q) ||
      el.visual_description.toLowerCase().includes(q) ||
      el.category.toLowerCase().includes(q)
    );
  });

  const grouped = ARTWORK_CATEGORIES.map((category) => ({
    category,
    items: filteredElements.filter((el) => el.category === category),
  })).filter((g) => g.items.length > 0);

  return (
    <aside
      className={`flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs ${
        isFullScreen ? "h-full min-h-0" : "h-[680px]"
      }`}
    >
      <div className="border-b border-slate-100 p-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            Detected Elements ({filteredElements.length})
          </h3>
        </div>

        {/* Search */}
        <div className="relative mt-2.5">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search elements, copy, panels..."
            className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>

        {/* Category Filter Dropdown */}
        <div className="mt-2">
          <select
            aria-label="Filter by category"
            value={activeCategoryFilter}
            onChange={(e) =>
              onCategoryFilterChange(e.target.value as "All" | ArtworkCategory)
            }
            className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="All">All Categories ({elements.length})</option>
            {ARTWORK_CATEGORIES.map((cat) => {
              const count = elements.filter((e) => e.category === cat).length;
              return (
                <option key={cat} value={cat}>
                  {cat} ({count})
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* Grouped Elements List */}
      <div className="flex-1 overflow-y-auto p-2.5">
        {grouped.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No detected elements match your filter.
          </div>
        ) : (
          <div className="space-y-4">
            {grouped.map(({ category, items }) => {
              const isHidden = hiddenCategories.has(category);
              return (
                <div key={category}>
                  <div className="flex items-center justify-between px-1.5 py-1">
                    <span className="text-[11px] font-semibold text-slate-500">
                      {category} ({items.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleCategoryVisibility(category)}
                      title={
                        isHidden
                          ? `Show ${category} overlays`
                          : `Hide ${category} overlays`
                      }
                      aria-label={
                        isHidden
                          ? `Show ${category} overlays`
                          : `Hide ${category} overlays`
                      }
                      className={`rounded p-1 transition ${
                        isHidden
                          ? "text-slate-300 hover:bg-slate-100 hover:text-slate-600"
                          : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      {isHidden ? (
                        <EyeOffIcon className="h-3.5 w-3.5" />
                      ) : (
                        <EyeIcon className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  <ul className="mt-1 space-y-1">
                    {items.map((el) => {
                      const selected = el.id === selectedElementId;
                      const colorKey = getDetectionOverlayColor(el);
                      const dotClass = OVERLAY_COLOR_CLASSES[colorKey].dot;
                      const shortVal =
                        el.extracted_text.trim() || el.visual_description;

                      return (
                        <li key={el.id}>
                          <button
                            type="button"
                            onClick={() => onSelectElement(el)}
                            className={`w-full rounded-lg border px-2.5 py-2 text-left transition ${
                              selected
                                ? "border-indigo-300 bg-indigo-50/70"
                                : "border-transparent bg-white hover:border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex min-w-0 items-center gap-1.5">
                                <span
                                  className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`}
                                />
                                <span className="truncate text-xs font-semibold text-slate-900">
                                  {el.element_name}
                                </span>
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-slate-400">
                                {Math.round(el.confidence * 100)}%
                              </span>
                            </div>

                            {shortVal && (
                              <p className="mt-0.5 line-clamp-1 pl-3.5 text-[11px] text-slate-500">
                                {shortVal}
                              </p>
                            )}

                            <div className="mt-1 flex flex-wrap items-center gap-1 pl-3.5">
                              <span className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[9px] font-medium text-slate-600">
                                P{el.page_number} • {el.extraction_method}
                              </span>
                              {el.review_required && (
                                <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-semibold text-amber-800">
                                  Review
                                </span>
                              )}
                              {el.human_status === "confirmed" && (
                                <span className="rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-semibold text-emerald-800">
                                  Confirmed
                                </span>
                              )}
                              {el.human_status === "incorrect" && (
                                <span className="rounded bg-rose-100 px-1 py-0.5 text-[9px] font-semibold text-rose-800">
                                  Incorrect
                                </span>
                              )}
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
