"use client";

import { useRef } from "react";
import {
  AlertCircleIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  UploadCloudIcon,
} from "@/components/icons";
import type {
  EditableArtworkDocument,
  EditableArtworkElement,
  EditableArtworkPage,
  EditableTextElement,
  TextAlignment,
} from "@/lib/editable-artwork-types";
import { inspectDocumentPreservation } from "@/lib/editable-artwork/design-preservation";

interface EditorPropertiesPanelProps {
  doc: EditableArtworkDocument;
  page: EditableArtworkPage;
  selectedElements: EditableArtworkElement[];
  onUpdateElement: (
    id: string,
    patch: Partial<EditableArtworkElement>,
  ) => void;
  onApplyTextWithPreservation: (
    elementId: string,
    newContent: string,
  ) => void;
  onRestoreOriginalTextStyle: (elementId: string) => void;
  onReplaceImageForElement: (elementId: string, file: File) => void;
  onUploadBrandFont: (file: File) => void;
  onSelectElementById: (id: string) => void;
  onUngroup: (groupId: string) => void;
}

export function EditorPropertiesPanel({
  doc,
  page,
  selectedElements,
  onUpdateElement,
  onApplyTextWithPreservation,
  onRestoreOriginalTextStyle,
  onReplaceImageForElement,
  onUploadBrandFont,
  onSelectElementById,
  onUngroup,
}: EditorPropertiesPanelProps) {
  const replaceImgRef = useRef<HTMLInputElement | null>(null);
  const brandFontRef = useRef<HTMLInputElement | null>(null);

  const selected =
    selectedElements.length === 1 ? selectedElements[0] : null;

  if (selectedElements.length > 1) {
    return (
      <aside className="flex h-full w-72 shrink-0 flex-col border-l border-slate-200 bg-white p-3.5 text-xs">
        <h3 className="text-xs font-semibold tracking-wide text-slate-800 uppercase">
          Multi-Selection ({selectedElements.length})
        </h3>
        <p className="mt-1.5 text-[11px] text-slate-500">
          Use the top toolbar to align, duplicate, group, or delete these
          elements together.
        </p>
        <ul className="mt-3 space-y-1">
          {selectedElements.map((el) => (
            <li
              key={el.id}
              onClick={() => onSelectElementById(el.id)}
              className="flex cursor-pointer items-center justify-between rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 hover:bg-slate-100"
            >
              <span className="truncate font-medium text-slate-800">
                {el.name}
              </span>
              <span className="text-[10px] text-slate-400 uppercase">
                {el.type}
              </span>
            </li>
          ))}
        </ul>
      </aside>
    );
  }

  // Document / Page Inspector when nothing is selected
  if (!selected) {
    const pres = inspectDocumentPreservation(doc);
    return (
      <aside className="flex h-full w-72 shrink-0 flex-col overflow-y-auto border-l border-slate-200 bg-white p-3.5 text-xs">
        <h3 className="text-xs font-semibold tracking-wide text-slate-800 uppercase">
          Document Properties
        </h3>

        <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
          <div className="flex justify-between">
            <span className="text-slate-500">Version</span>
            <span className="font-semibold text-slate-800">
              {doc.versionLabel}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Page Size</span>
            <span className="font-medium text-slate-800">
              {page.widthPt.toFixed(1)} × {page.heightPt.toFixed(1)} pt
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Conversion</span>
            <span className="font-semibold text-blue-700 capitalize">
              {page.conversionState.replace(/_/g, " ")}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Background</span>
            <span className="font-medium text-slate-700 capitalize">
              {page.backgroundMode.replace(/_/g, " ")}
            </span>
          </div>
        </div>

        {/* Design Preservation Summary */}
        <div className="mt-3 rounded-lg border border-slate-200 bg-white p-2.5">
          <div className="flex items-center gap-1.5 font-semibold text-slate-800">
            <ShieldCheckIcon className="h-3.5 w-3.5 text-emerald-600" />
            Design Preservation
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="rounded bg-emerald-50 px-2 py-1 text-emerald-800">
              Exact: <b>{pres.exactCount}</b>
            </div>
            <div className="rounded bg-blue-50 px-2 py-1 text-blue-800">
              Fitted: <b>{pres.wrappedFittedCount}</b>
            </div>
            <div className="rounded bg-amber-50 px-2 py-1 text-amber-800">
              Font Sub: <b>{pres.fontSubstitutedCount}</b>
            </div>
            <div className="rounded bg-rose-50 px-2 py-1 text-rose-800">
              Manual: <b>{pres.manualRequiredCount}</b>
            </div>
          </div>

          {pres.diagnostics.length > 0 && (
            <ul className="mt-2 max-h-36 space-y-1.5 overflow-y-auto">
              {pres.diagnostics.slice(0, 6).map((d, i) => (
                <li
                  key={`${d.elementId}-${i}`}
                  onClick={() => onSelectElementById(d.elementId)}
                  className="cursor-pointer rounded border border-amber-200 bg-amber-50/60 p-1.5 text-[10px] text-amber-900 hover:bg-amber-100/70"
                >
                  <div className="font-semibold">{d.elementName}</div>
                  <div className="mt-0.5 text-amber-800">{d.detail}</div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Authorized Brand Fonts Upload */}
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-800">Brand Fonts</span>
            <button
              type="button"
              onClick={() => brandFontRef.current?.click()}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              <UploadCloudIcon className="h-3 w-3" />
              Load Font
            </button>
            <input
              ref={brandFontRef}
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadBrandFont(f);
                e.currentTarget.value = "";
              }}
            />
          </div>
          {doc.brandFonts.length === 0 ? (
            <p className="mt-1.5 text-[10px] text-slate-500">
              Upload authorized `.ttf` / `.otf` / `.woff` brand fonts to render
              exact typography in editor & SVG export.
            </p>
          ) : (
            <ul className="mt-1.5 space-y-1">
              {doc.brandFonts.map((bf) => (
                <li
                  key={bf.fontId}
                  className="flex items-center justify-between rounded bg-white px-2 py-1 text-[10px] text-slate-700"
                >
                  <span className="truncate font-medium">{bf.fontFamily}</span>
                  <span className="text-slate-400 uppercase">{bf.format}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Unsupported regions warning if any */}
        {page.unsupportedRegions.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
            <div className="flex items-center gap-1 font-semibold">
              <AlertCircleIcon className="h-3.5 w-3.5" />
              Preserved Complex Regions
            </div>
            <ul className="mt-1 space-y-1 text-[10px]">
              {page.unsupportedRegions.map((u) => (
                <li key={u.id}>
                  <b>{u.elementName}:</b> {u.reason}
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    );
  }

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col overflow-y-auto border-l border-slate-200 bg-white p-3.5 text-xs">
      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
        <div className="min-w-0">
          <h3 className="truncate font-semibold text-slate-900">
            {selected.name}
          </h3>
          <p className="text-[10px] font-mono text-slate-400">{selected.id}</p>
        </div>
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 uppercase">
          {selected.type}
        </span>
      </div>

      {/* Common Transform Controls */}
      <div className="mt-3 space-y-2 border-b border-slate-200 pb-3">
        <div className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
          Layout & Transform (pt)
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-0.5">
            <span className="text-[10px] text-slate-500">X</span>
            <input
              type="number"
              disabled={selected.locked || selected.type === "background"}
              value={Math.round(selected.x * 10) / 10}
              onChange={(e) =>
                onUpdateElement(selected.id, { x: Number(e.target.value) || 0 })
              }
              className="h-7 w-full rounded border border-slate-200 px-2 text-xs text-slate-800"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-slate-500">Y</span>
            <input
              type="number"
              disabled={selected.locked || selected.type === "background"}
              value={Math.round(selected.y * 10) / 10}
              onChange={(e) =>
                onUpdateElement(selected.id, { y: Number(e.target.value) || 0 })
              }
              className="h-7 w-full rounded border border-slate-200 px-2 text-xs text-slate-800"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-slate-500">Width</span>
            <input
              type="number"
              min={8}
              disabled={selected.locked || selected.type === "background"}
              value={Math.round(selected.width * 10) / 10}
              onChange={(e) =>
                onUpdateElement(selected.id, {
                  width: Math.max(8, Number(e.target.value) || 8),
                })
              }
              className="h-7 w-full rounded border border-slate-200 px-2 text-xs text-slate-800"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-slate-500">Height</span>
            <input
              type="number"
              min={8}
              disabled={selected.locked || selected.type === "background"}
              value={Math.round(selected.height * 10) / 10}
              onChange={(e) =>
                onUpdateElement(selected.id, {
                  height: Math.max(8, Number(e.target.value) || 8),
                })
              }
              className="h-7 w-full rounded border border-slate-200 px-2 text-xs text-slate-800"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-slate-500">Rotation (°)</span>
            <input
              type="number"
              disabled={selected.locked || selected.type === "background"}
              value={selected.rotation}
              onChange={(e) =>
                onUpdateElement(selected.id, {
                  rotation: Number(e.target.value) || 0,
                })
              }
              className="h-7 w-full rounded border border-slate-200 px-2 text-xs text-slate-800"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-slate-500">Opacity (%)</span>
            <input
              type="number"
              min={0}
              max={100}
              disabled={selected.locked}
              value={Math.round(selected.opacity * 100)}
              onChange={(e) =>
                onUpdateElement(selected.id, {
                  opacity: Math.max(
                    0,
                    Math.min(1, (Number(e.target.value) || 100) / 100),
                  ),
                })
              }
              className="h-7 w-full rounded border border-slate-200 px-2 text-xs text-slate-800"
            />
          </label>
        </div>
      </div>

      {/* Text Element Inspector */}
      {selected.type === "text" && (
        <TextInspectorSection
          doc={doc}
          element={selected}
          onUpdate={(patch) => onUpdateElement(selected.id, patch)}
          onApplyPreserved={(text) =>
            onApplyTextWithPreservation(selected.id, text)
          }
          onRestoreStyle={() => onRestoreOriginalTextStyle(selected.id)}
        />
      )}

      {/* Image Element Inspector */}
      {selected.type === "image" && (
        <div className="mt-3 space-y-2.5">
          <div className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Image Properties
          </div>
          <div className="rounded border border-slate-200 bg-slate-50 p-2 text-[11px] text-slate-600">
            <div>
              File: <b className="text-slate-800">{selected.fileName}</b>
            </div>
            <div>
              Intrinsic: {selected.intrinsicWidth} × {selected.intrinsicHeight}{" "}
              px
            </div>
          </div>

          <label className="flex items-center gap-2 text-[11px] text-slate-700">
            <input
              type="checkbox"
              checked={selected.preserveAspectRatio}
              onChange={(e) =>
                onUpdateElement(selected.id, {
                  preserveAspectRatio: e.target.checked,
                })
              }
            />
            Lock Aspect Ratio
          </label>

          <button
            type="button"
            disabled={selected.locked}
            onClick={() => replaceImgRef.current?.click()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45"
          >
            <UploadCloudIcon className="h-3.5 w-3.5" />
            Replace Image
          </button>
          <input
            ref={replaceImgRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onReplaceImageForElement(selected.id, f);
              e.currentTarget.value = "";
            }}
          />

          <div className="space-y-1.5 border-t border-slate-200 pt-2">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">
              Crop Region (0–100%)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(["x", "y", "width", "height"] as const).map((key) => {
                const crop = selected.cropRect ?? {
                  x: 0,
                  y: 0,
                  width: 1,
                  height: 1,
                };
                return (
                  <label key={key} className="space-y-0.5">
                    <span className="text-[10px] text-slate-500 uppercase">
                      {key}
                    </span>
                    <input
                      type="number"
                      min={key === "width" || key === "height" ? 10 : 0}
                      max={100}
                      value={Math.round(crop[key] * 100)}
                      onChange={(e) => {
                        const val = Math.max(
                          key === "width" || key === "height" ? 0.1 : 0,
                          Math.min(1, (Number(e.target.value) || 0) / 100),
                        );
                        onUpdateElement(selected.id, {
                          cropRect: { ...crop, [key]: val },
                        });
                      }}
                      className="h-7 w-full rounded border border-slate-200 px-2 text-xs text-slate-800"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Shape / Path Element Inspector */}
      {(selected.type === "shape" || selected.type === "path") && (
        <div className="mt-3 space-y-2.5">
          <div className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Vector Fill & Stroke
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5">
              <span className="text-[10px] text-slate-500">Fill Color</span>
              <div className="flex items-center gap-1">
                <input
                  type="color"
                  disabled={selected.locked}
                  value={
                    selected.fillColor === "none"
                      ? "#FFFFFF"
                      : selected.fillColor
                  }
                  onChange={(e) =>
                    onUpdateElement(selected.id, {
                      fillColor: e.target.value.toUpperCase(),
                      fillOpacity: 1,
                    })
                  }
                  className="h-7 w-8 cursor-pointer rounded border border-slate-200"
                />
                <input
                  type="text"
                  disabled={selected.locked}
                  value={selected.fillColor}
                  onChange={(e) =>
                    onUpdateElement(selected.id, { fillColor: e.target.value })
                  }
                  className="h-7 w-full rounded border border-slate-200 px-1.5 text-[11px]"
                />
              </div>
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-slate-500">Stroke Color</span>
              <div className="flex items-center gap-1">
                <input
                  type="color"
                  disabled={selected.locked}
                  value={
                    selected.strokeColor === "none"
                      ? "#000000"
                      : selected.strokeColor
                  }
                  onChange={(e) =>
                    onUpdateElement(selected.id, {
                      strokeColor: e.target.value.toUpperCase(),
                    })
                  }
                  className="h-7 w-8 cursor-pointer rounded border border-slate-200"
                />
                <input
                  type="text"
                  disabled={selected.locked}
                  value={selected.strokeColor}
                  onChange={(e) =>
                    onUpdateElement(selected.id, {
                      strokeColor: e.target.value,
                    })
                  }
                  className="h-7 w-full rounded border border-slate-200 px-1.5 text-[11px]"
                />
              </div>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5">
              <span className="text-[10px] text-slate-500">Stroke Width</span>
              <input
                type="number"
                min={0}
                step={0.5}
                disabled={selected.locked}
                value={selected.strokeWidth}
                onChange={(e) =>
                  onUpdateElement(selected.id, {
                    strokeWidth: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="h-7 w-full rounded border border-slate-200 px-2 text-xs"
              />
            </label>
            {selected.type === "shape" && selected.shapeKind === "rect" && (
              <label className="space-y-0.5">
                <span className="text-[10px] text-slate-500">Corner Radius</span>
                <input
                  type="number"
                  min={0}
                  disabled={selected.locked}
                  value={selected.cornerRadius}
                  onChange={(e) =>
                    onUpdateElement(selected.id, {
                      cornerRadius: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="h-7 w-full rounded border border-slate-200 px-2 text-xs"
                />
              </label>
            )}
          </div>
        </div>
      )}

      {/* Group Inspector */}
      {selected.type === "group" && (
        <div className="mt-3 space-y-2.5">
          <div className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Group ({selected.childIds.length} items)
          </div>
          <button
            type="button"
            onClick={() => onUngroup(selected.id)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Ungroup Elements
          </button>
          <ul className="space-y-1">
            {selected.childIds.map((cid) => {
              const child = page.elements.find((e) => e.id === cid);
              if (!child) return null;
              return (
                <li
                  key={cid}
                  onClick={() => onSelectElementById(cid)}
                  className="cursor-pointer rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] hover:bg-slate-100"
                >
                  {child.name}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </aside>
  );
}

function TextInspectorSection({
  doc,
  element,
  onUpdate,
  onApplyPreserved,
  onRestoreStyle,
}: {
  doc: EditableArtworkDocument;
  element: EditableTextElement;
  onUpdate: (patch: Partial<EditableTextElement>) => void;
  onApplyPreserved: (newContent: string) => void;
  onRestoreStyle: () => void;
}) {
  const fontOptions = [
    "Helvetica",
    "Arial",
    "Times New Roman",
    "Courier",
    ...doc.brandFonts.map((bf) => bf.fontFamily),
  ];
  if (
    element.fontFamily &&
    !fontOptions.some(
      (f) => f.toLowerCase() === element.fontFamily.toLowerCase(),
    )
  ) {
    fontOptions.unshift(element.fontFamily);
  }

  return (
    <div className="mt-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
          Typography & Copy
        </span>
        {element.originalStyleSnapshot && (
          <button
            type="button"
            title="Restore original PDF typography & dimensions"
            onClick={onRestoreStyle}
            className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600 hover:underline"
          >
            <RotateCcwIcon className="h-3 w-3" />
            Original Style
          </button>
        )}
      </div>

      {element.fontSubstitutionFlag && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-[10px] text-amber-900">
          <b>Original Font:</b> {element.originalFontFamily}
          {element.fontSubstitutionReason && (
            <p className="mt-0.5 text-amber-800">
              {element.fontSubstitutionReason}
            </p>
          )}
        </div>
      )}

      {element.isOverlayOnScanned && (
        <div className="rounded-md border border-rose-200 bg-rose-50 p-2 text-[10px] text-rose-900">
          <b>Scanned Raster Overlay:</b> Original ink is preserved underneath
          this patched overlay region.
        </div>
      )}

      <label className="block space-y-1">
        <span className="text-[10px] text-slate-500">Text Content</span>
        <textarea
          rows={3}
          disabled={element.locked}
          value={element.content}
          onChange={(e) => onApplyPreserved(e.target.value)}
          className="w-full rounded-md border border-slate-200 p-2 text-xs text-slate-800 focus:border-blue-400 focus:outline-none"
        />
      </label>

      <label className="block space-y-0.5">
        <span className="text-[10px] text-slate-500">Font Family</span>
        <select
          disabled={element.locked}
          value={element.fontFamily}
          onChange={(e) => onUpdate({ fontFamily: e.target.value })}
          className="h-7 w-full rounded border border-slate-200 bg-white px-1.5 text-xs text-slate-800"
        >
          {Array.from(new Set(fontOptions)).map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </label>

      <div className="grid grid-cols-3 gap-1.5">
        <label className="space-y-0.5">
          <span className="text-[10px] text-slate-500">Size (pt)</span>
          <input
            type="number"
            min={4}
            max={240}
            step={0.5}
            disabled={element.locked}
            value={element.fontSizePt}
            onChange={(e) =>
              onUpdate({ fontSizePt: Math.max(4, Number(e.target.value) || 10) })
            }
            className="h-7 w-full rounded border border-slate-200 px-1.5 text-xs"
          />
        </label>
        <label className="space-y-0.5">
          <span className="text-[10px] text-slate-500">Weight</span>
          <select
            disabled={element.locked}
            value={element.fontWeight}
            onChange={(e) => onUpdate({ fontWeight: e.target.value })}
            className="h-7 w-full rounded border border-slate-200 bg-white px-1 text-xs"
          >
            <option value="300">Light</option>
            <option value="400">Regular</option>
            <option value="500">Medium</option>
            <option value="600">SemiBold</option>
            <option value="700">Bold</option>
            <option value="800">Heavy</option>
          </select>
        </label>
        <label className="space-y-0.5">
          <span className="text-[10px] text-slate-500">Style</span>
          <select
            disabled={element.locked}
            value={element.fontStyle}
            onChange={(e) =>
              onUpdate({ fontStyle: e.target.value as "normal" | "italic" })
            }
            className="h-7 w-full rounded border border-slate-200 bg-white px-1 text-xs"
          >
            <option value="normal">Normal</option>
            <option value="italic">Italic</option>
          </select>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-0.5">
          <span className="text-[10px] text-slate-500">Text Color</span>
          <div className="flex items-center gap-1">
            <input
              type="color"
              disabled={element.locked}
              value={element.textColor}
              onChange={(e) =>
                onUpdate({ textColor: e.target.value.toUpperCase() })
              }
              className="h-7 w-8 cursor-pointer rounded border border-slate-200"
            />
            <input
              type="text"
              disabled={element.locked}
              value={element.textColor}
              onChange={(e) => onUpdate({ textColor: e.target.value })}
              className="h-7 w-full rounded border border-slate-200 px-1.5 text-[11px]"
            />
          </div>
        </label>
        <label className="space-y-0.5">
          <span className="text-[10px] text-slate-500">Alignment</span>
          <select
            disabled={element.locked}
            value={element.alignment}
            onChange={(e) =>
              onUpdate({ alignment: e.target.value as TextAlignment })
            }
            className="h-7 w-full rounded border border-slate-200 bg-white px-1.5 text-xs"
          >
            <option value="left">Left</option>
            <option value="center">Center</option>
            <option value="right">Right</option>
          </select>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-0.5">
          <span className="text-[10px] text-slate-500">Line Height</span>
          <input
            type="number"
            min={0.8}
            max={3}
            step={0.05}
            disabled={element.locked}
            value={element.lineHeight}
            onChange={(e) =>
              onUpdate({ lineHeight: Math.max(0.8, Number(e.target.value) || 1.2) })
            }
            className="h-7 w-full rounded border border-slate-200 px-2 text-xs"
          />
        </label>
        <label className="space-y-0.5">
          <span className="text-[10px] text-slate-500">Letter Spacing</span>
          <input
            type="number"
            min={-5}
            max={20}
            step={0.5}
            disabled={element.locked}
            value={element.letterSpacing}
            onChange={(e) =>
              onUpdate({ letterSpacing: Number(e.target.value) || 0 })
            }
            className="h-7 w-full rounded border border-slate-200 px-2 text-xs"
          />
        </label>
      </div>

      <label className="space-y-0.5">
        <span className="text-[10px] text-slate-500">
          Background Patch Mask
        </span>
        <div className="flex items-center gap-1">
          <input
            type="color"
            disabled={element.locked}
            value={element.backgroundPatchColor ?? "#FFFFFF"}
            onChange={(e) =>
              onUpdate({ backgroundPatchColor: e.target.value.toUpperCase() })
            }
            className="h-7 w-8 cursor-pointer rounded border border-slate-200"
          />
          <input
            type="text"
            disabled={element.locked}
            placeholder="None (transparent)"
            value={element.backgroundPatchColor ?? ""}
            onChange={(e) =>
              onUpdate({
                backgroundPatchColor: e.target.value.trim() || undefined,
              })
            }
            className="h-7 w-full rounded border border-slate-200 px-1.5 text-[11px]"
          />
        </div>
      </label>

      {element.editMetadata?.formattingChanges &&
        element.editMetadata.formattingChanges.length > 0 && (
          <div className="rounded-md border border-blue-200 bg-blue-50 p-2 text-[10px] text-blue-900">
            <b>Preservation Log:</b>
            <ul className="mt-0.5 list-disc pl-3.5">
              {element.editMetadata.formattingChanges.map((fc, i) => (
                <li key={i}>{fc}</li>
              ))}
            </ul>
          </div>
        )}
    </div>
  );
}
