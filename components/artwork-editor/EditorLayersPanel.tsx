"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  EyeIcon,
  EyeOffIcon,
  GroupIcon,
  ImageIcon,
  LockIcon,
  SearchIcon,
  SquareIcon,
  TrashIcon,
  TypeIcon,
  UnlockIcon,
} from "@/components/icons";
import type {
  EditableArtworkElement,
  EditableArtworkPage,
} from "@/lib/editable-artwork-types";

interface EditorLayersPanelProps {
  page: EditableArtworkPage;
  selectedElementIds: string[];
  onSelectElement: (id: string, additive: boolean) => void;
  onToggleElementVisibility: (id: string) => void;
  onToggleElementLock: (id: string) => void;
  onRenameElement: (id: string, nextName: string) => void;
  onReorderElement: (id: string, direction: "up" | "down") => void;
  onDeleteElement: (id: string) => void;
  onToggleLayerVisibility: (layerId: string) => void;
  onToggleLayerLock: (layerId: string) => void;
}

function elementTypeBadge(el: EditableArtworkElement) {
  switch (el.type) {
    case "text":
      return <TypeIcon className="h-3.5 w-3.5 shrink-0 text-blue-600" />;
    case "image":
      return <ImageIcon className="h-3.5 w-3.5 shrink-0 text-emerald-600" />;
    case "group":
      return <GroupIcon className="h-3.5 w-3.5 shrink-0 text-purple-600" />;
    default:
      return <SquareIcon className="h-3.5 w-3.5 shrink-0 text-slate-500" />;
  }
}

export function EditorLayersPanel({
  page,
  selectedElementIds,
  onSelectElement,
  onToggleElementVisibility,
  onToggleElementLock,
  onRenameElement,
  onReorderElement,
  onDeleteElement,
  onToggleLayerVisibility,
  onToggleLayerLock,
}: EditorLayersPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map());

  const q = searchQuery.trim().toLowerCase();
  const selectedSet = new Set(selectedElementIds);
  const primarySelectedId = selectedElementIds[0] ?? null;

  useEffect(() => {
    if (!primarySelectedId) return;
    const node = itemRefs.current.get(primarySelectedId);
    if (node) {
      node.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [primarySelectedId]);

  const orderedLayers = [...page.layers].sort((a, b) => b.order - a.order);

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-slate-200 bg-white select-none">
      <div className="border-b border-slate-200 px-3 py-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold tracking-wide text-slate-800 uppercase">
            Layers ({page.elements.length})
          </h3>
          <span className="text-[10px] font-medium text-slate-400">
            Page {page.pageNumber}
          </span>
        </div>
        <div className="relative mt-2">
          <SearchIcon className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search layers or text..."
            className="h-7 w-full rounded-md border border-slate-200 bg-slate-50 pr-2 pl-7 text-xs text-slate-700 placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-3">
        {orderedLayers.map((layer) => {
          const layerElements = page.elements
            .filter((el) => el.layerId === layer.id)
            .filter((el) => {
              if (!q) return true;
              const matchName = el.name.toLowerCase().includes(q);
              const matchText =
                el.type === "text" && el.content.toLowerCase().includes(q);
              const matchId = el.id.toLowerCase().includes(q);
              return matchName || matchText || matchId;
            })
            .sort((a, b) => b.zIndex - a.zIndex);

          return (
            <div key={layer.id} className="space-y-0.5">
              {/* Layer Section Header */}
              <div className="flex items-center justify-between rounded-md bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600">
                <span className="truncate">{layer.name}</span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    title={layer.visible ? "Hide layer" : "Show layer"}
                    onClick={() => onToggleLayerVisibility(layer.id)}
                    className="rounded p-0.5 text-slate-500 hover:bg-slate-200"
                  >
                    {layer.visible ? (
                      <EyeIcon className="h-3 w-3" />
                    ) : (
                      <EyeOffIcon className="h-3 w-3 text-slate-400" />
                    )}
                  </button>
                  <button
                    type="button"
                    title={layer.locked ? "Unlock layer" : "Lock layer"}
                    onClick={() => onToggleLayerLock(layer.id)}
                    className="rounded p-0.5 text-slate-500 hover:bg-slate-200"
                  >
                    {layer.locked ? (
                      <LockIcon className="h-3 w-3 text-amber-600" />
                    ) : (
                      <UnlockIcon className="h-3 w-3" />
                    )}
                  </button>
                </div>
              </div>

              {layerElements.length === 0 ? (
                <p className="px-2 py-1 text-[10px] text-slate-400 italic">
                  {q ? "No matching elements" : "Empty layer"}
                </p>
              ) : (
                <ul className="space-y-0.5">
                  {layerElements.map((el) => {
                    const isSelected = selectedSet.has(el.id);
                    const isRenaming = editingNameId === el.id;

                    return (
                      <li
                        key={el.id}
                        ref={(node) => {
                          if (node) itemRefs.current.set(el.id, node);
                          else itemRefs.current.delete(el.id);
                        }}
                        onClick={(e) => {
                          if (isRenaming) return;
                          onSelectElement(el.id, e.shiftKey);
                        }}
                        onDoubleClick={() => {
                          setEditingNameId(el.id);
                          setDraftName(el.name);
                        }}
                        className={`group flex cursor-pointer items-center justify-between gap-1 rounded-md px-2 py-1 text-xs transition-colors ${
                          isSelected
                            ? "bg-blue-50 text-blue-900 ring-1 ring-blue-300"
                            : "text-slate-700 hover:bg-slate-100"
                        } ${!el.visible ? "opacity-50" : ""}`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          {el.parentGroupId && (
                            <span className="ml-2 h-2 w-px bg-slate-300" />
                          )}
                          {elementTypeBadge(el)}
                          {isRenaming ? (
                            <input
                              type="text"
                              autoFocus
                              value={draftName}
                              onChange={(e) => setDraftName(e.target.value)}
                              onClick={(e) => e.stopPropagation()}
                              onBlur={() => {
                                if (draftName.trim()) {
                                  onRenameElement(el.id, draftName.trim());
                                }
                                setEditingNameId(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  if (draftName.trim()) {
                                    onRenameElement(el.id, draftName.trim());
                                  }
                                  setEditingNameId(null);
                                } else if (e.key === "Escape") {
                                  setEditingNameId(null);
                                }
                              }}
                              className="h-5 w-full rounded border border-blue-400 bg-white px-1 text-xs text-slate-900 focus:outline-none"
                            />
                          ) : (
                            <span className="truncate text-[11px] font-medium">
                              {el.name}
                            </span>
                          )}
                        </div>

                        <div
                          className={`flex shrink-0 items-center gap-0.5 ${
                            isSelected
                              ? "opacity-100"
                              : "opacity-0 group-hover:opacity-100"
                          }`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {el.type !== "background" && (
                            <>
                              <button
                                type="button"
                                title="Bring Forward"
                                onClick={() => onReorderElement(el.id, "up")}
                                className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700"
                              >
                                <ArrowUpIcon className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title="Send Backward"
                                onClick={() => onReorderElement(el.id, "down")}
                                className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700"
                              >
                                <ArrowDownIcon className="h-3 w-3" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            title={el.visible ? "Hide element" : "Show element"}
                            onClick={() => onToggleElementVisibility(el.id)}
                            className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700"
                          >
                            {el.visible ? (
                              <EyeIcon className="h-3 w-3" />
                            ) : (
                              <EyeOffIcon className="h-3 w-3 text-slate-500" />
                            )}
                          </button>
                          <button
                            type="button"
                            title={el.locked ? "Unlock" : "Lock"}
                            onClick={() => onToggleElementLock(el.id)}
                            className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700"
                          >
                            {el.locked ? (
                              <LockIcon className="h-3 w-3 text-amber-600" />
                            ) : (
                              <UnlockIcon className="h-3 w-3" />
                            )}
                          </button>
                          {el.type !== "background" && !el.locked && (
                            <button
                              type="button"
                              title="Delete element"
                              onClick={() => {
                                const isOriginal =
                                  el.sourceRef?.extractionMethod &&
                                  el.sourceRef.extractionMethod !== "USER_CREATED";
                                if (
                                  isOriginal &&
                                  !window.confirm(
                                    `Delete original element "${el.name}" (${el.id})? Original PDF stays intact and you can press Ctrl+Z to undo.`,
                                  )
                                ) {
                                  return;
                                }
                                onDeleteElement(el.id);
                              }}
                              className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <TrashIcon className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
