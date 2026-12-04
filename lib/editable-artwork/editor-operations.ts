import type {
  EditableArtworkDocument,
  EditableArtworkElement,
  EditableArtworkPage,
  EditableGroupElement,
  EditableImageElement,
  EditableShapeElement,
  EditableTextElement,
  VectorShapeKind,
} from "@/lib/editable-artwork-types";

export interface EditorHistoryStack {
  past: EditableArtworkDocument[];
  present: EditableArtworkDocument;
  future: EditableArtworkDocument[];
}

const MAX_HISTORY = 50;

export function createEditorHistory(
  initial: EditableArtworkDocument,
): EditorHistoryStack {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function pushEditorHistory(
  stack: EditorHistoryStack,
  next: EditableArtworkDocument,
): EditorHistoryStack {
  if (next === stack.present) return stack;
  const past = [...stack.past, stack.present];
  if (past.length > MAX_HISTORY) {
    past.shift();
  }
  return {
    past,
    present: next,
    future: [],
  };
}

export function undoEditorHistory(
  stack: EditorHistoryStack,
): EditorHistoryStack {
  if (stack.past.length === 0) return stack;
  const previous = stack.past[stack.past.length - 1];
  return {
    past: stack.past.slice(0, -1),
    present: previous,
    future: [stack.present, ...stack.future],
  };
}

export function redoEditorHistory(
  stack: EditorHistoryStack,
): EditorHistoryStack {
  if (stack.future.length === 0) return stack;
  const [next, ...rest] = stack.future;
  return {
    past: [...stack.past, stack.present],
    present: next,
    future: rest,
  };
}

function mapPage(
  doc: EditableArtworkDocument,
  pageNumber: number,
  fn: (page: EditableArtworkPage) => EditableArtworkPage,
): EditableArtworkDocument {
  const now = new Date().toISOString();
  return {
    ...doc,
    updatedAt: now,
    pages: doc.pages.map((p) => (p.pageNumber === pageNumber ? fn(p) : p)),
  };
}

export function getEditablePage(
  doc: EditableArtworkDocument,
  pageNumber: number,
): EditableArtworkPage {
  return (
    doc.pages.find((p) => p.pageNumber === pageNumber) ?? doc.pages[0]
  );
}

export function getMaxZIndex(page: EditableArtworkPage): number {
  return page.elements.reduce((max, el) => Math.max(max, el.zIndex), 0);
}

export function updateElementOnPage(
  doc: EditableArtworkDocument,
  pageNumber: number,
  elementId: string,
  updater: (el: EditableArtworkElement) => EditableArtworkElement,
): EditableArtworkDocument {
  return mapPage(doc, pageNumber, (page) => ({
    ...page,
    elements: page.elements.map((el) =>
      el.id === elementId ? updater(el) : el,
    ),
  }));
}

export function moveElementsOnPage(
  doc: EditableArtworkDocument,
  pageNumber: number,
  elementIds: string[],
  dxPt: number,
  dyPt: number,
): EditableArtworkDocument {
  const targetSet = new Set(elementIds);
  if (targetSet.size === 0) return doc;

  return mapPage(doc, pageNumber, (page) => {
    // Expand groups cleanly so children move together
    const expandedSet = new Set(targetSet);
    for (const el of page.elements) {
      if (el.type === "group" && expandedSet.has(el.id)) {
        for (const cid of el.childIds) expandedSet.add(cid);
      }
    }

    return {
      ...page,
      elements: page.elements.map((el) => {
        if (!expandedSet.has(el.id) || el.locked || el.type === "background") {
          return el;
        }
        return {
          ...el,
          x: Math.round((el.x + dxPt) * 100) / 100,
          y: Math.round((el.y + dyPt) * 100) / 100,
          editMetadata: {
            ...el.editMetadata,
            isModifiedByUser: true,
          },
        };
      }),
    };
  });
}

export function resizeElementOnPage(
  doc: EditableArtworkDocument,
  pageNumber: number,
  elementId: string,
  nextBox: { x: number; y: number; width: number; height: number },
): EditableArtworkDocument {
  return updateElementOnPage(doc, pageNumber, elementId, (el) => {
    if (el.locked || el.type === "background") return el;
    return {
      ...el,
      x: Math.round(nextBox.x * 100) / 100,
      y: Math.round(nextBox.y * 100) / 100,
      width: Math.max(8, Math.round(nextBox.width * 100) / 100),
      height: Math.max(8, Math.round(nextBox.height * 100) / 100),
      editMetadata: {
        ...el.editMetadata,
        isModifiedByUser: true,
      },
    };
  });
}

export function createNewTextElement(
  doc: EditableArtworkDocument,
  pageNumber: number,
  opts?: { x?: number; y?: number; content?: string },
): { doc: EditableArtworkDocument; newElementId: string } {
  const page = getEditablePage(doc, pageNumber);
  const overlayLayer =
    page.layers.find((l) => l.kind === "overlays") ??
    page.layers.find((l) => l.kind === "artwork") ??
    page.layers[0];
  const id = `TXT-USR-${Date.now().toString(36).toUpperCase()}`;
  const content = opts?.content ?? "Double-click to edit copy";

  const el: EditableTextElement = {
    id,
    name: "Text Layer",
    type: "text",
    layerId: overlayLayer?.id ?? `layer-p${pageNumber}-overlays`,
    parentGroupId: null,
    x: opts?.x ?? Math.round(page.widthPt * 0.25),
    y: opts?.y ?? Math.round(page.heightPt * 0.25),
    width: 140,
    height: 28,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: getMaxZIndex(page) + 1,
    content,
    fontFamily: "Helvetica",
    originalFontFamily: "Helvetica",
    fontSizePt: 12,
    fontWeight: "400",
    fontStyle: "normal",
    textColor: "#111827",
    alignment: "left",
    lineHeight: 1.25,
    letterSpacing: 0,
    isFontEmbedded: false,
    fontSubstitutionFlag: false,
    sourceRef: {
      extractionMethod: "USER_CREATED",
    },
    editMetadata: {
      isModifiedByUser: true,
      preservationStatus: "exact",
    },
  };

  const nextDoc = mapPage(doc, pageNumber, (p) => ({
    ...p,
    elements: [...p.elements, el],
  }));

  return { doc: nextDoc, newElementId: id };
}

export function createNewShapeElement(
  doc: EditableArtworkDocument,
  pageNumber: number,
  shapeKind: VectorShapeKind = "rect",
  opts?: { x?: number; y?: number },
): { doc: EditableArtworkDocument; newElementId: string } {
  const page = getEditablePage(doc, pageNumber);
  const targetLayer =
    page.layers.find((l) => l.kind === "artwork") ?? page.layers[0];
  const id = `SHP-USR-${Date.now().toString(36).toUpperCase()}`;

  const el: EditableShapeElement = {
    id,
    name:
      shapeKind === "ellipse"
        ? "Ellipse Shape"
        : shapeKind === "line"
          ? "Line Element"
          : "Rectangle Shape",
    type: "shape",
    layerId: targetLayer?.id ?? `layer-p${pageNumber}-artwork`,
    parentGroupId: null,
    x: opts?.x ?? Math.round(page.widthPt * 0.3),
    y: opts?.y ?? Math.round(page.heightPt * 0.3),
    width: 110,
    height: shapeKind === "line" ? 8 : 64,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: getMaxZIndex(page) + 1,
    shapeKind,
    fillColor: shapeKind === "line" ? "none" : "#E2E8F0",
    fillOpacity: shapeKind === "line" ? 0 : 1,
    strokeColor: "#334155",
    strokeWidth: 1.5,
    cornerRadius: shapeKind === "rect" ? 4 : 0,
    sourceRef: {
      extractionMethod: "USER_CREATED",
    },
    editMetadata: {
      isModifiedByUser: true,
    },
  };

  const nextDoc = mapPage(doc, pageNumber, (p) => ({
    ...p,
    elements: [...p.elements, el],
  }));

  return { doc: nextDoc, newElementId: id };
}

export function createNewImageElement(
  doc: EditableArtworkDocument,
  pageNumber: number,
  params: {
    assetId: string;
    fileName: string;
    mimeType: string;
    intrinsicWidth: number;
    intrinsicHeight: number;
    x?: number;
    y?: number;
  },
): { doc: EditableArtworkDocument; newElementId: string } {
  const page = getEditablePage(doc, pageNumber);
  const targetLayer =
    page.layers.find((l) => l.kind === "artwork") ?? page.layers[0];
  const id = `IMG-USR-${Date.now().toString(36).toUpperCase()}`;

  const maxW = Math.min(180, page.widthPt * 0.45);
  const ratio =
    params.intrinsicHeight / Math.max(1, params.intrinsicWidth);

  const el: EditableImageElement = {
    id,
    name: params.fileName,
    type: "image",
    layerId: targetLayer?.id ?? `layer-p${pageNumber}-artwork`,
    parentGroupId: null,
    x: params.x ?? Math.round(page.widthPt * 0.25),
    y: params.y ?? Math.round(page.heightPt * 0.25),
    width: Math.round(maxW),
    height: Math.round(maxW * ratio),
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: getMaxZIndex(page) + 1,
    assetId: params.assetId,
    mimeType: params.mimeType,
    fileName: params.fileName,
    intrinsicWidth: params.intrinsicWidth,
    intrinsicHeight: params.intrinsicHeight,
    preserveAspectRatio: true,
    sourceRef: {
      extractionMethod: "USER_CREATED",
    },
    editMetadata: {
      isModifiedByUser: true,
    },
  };

  const nextDoc = mapPage(doc, pageNumber, (p) => ({
    ...p,
    elements: [...p.elements, el],
  }));

  return { doc: nextDoc, newElementId: id };
}

export function duplicateElementsOnPage(
  doc: EditableArtworkDocument,
  pageNumber: number,
  elementIds: string[],
  offsetPt = 14,
): { doc: EditableArtworkDocument; createdIds: string[] } {
  const page = getEditablePage(doc, pageNumber);
  let nextZ = getMaxZIndex(page) + 1;
  const created: EditableArtworkElement[] = [];
  const createdIds: string[] = [];

  for (const id of elementIds) {
    const src = page.elements.find((e) => e.id === id);
    if (!src || src.type === "background" || src.type === "group") continue;
    const newId = `${src.id}-COPY-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    createdIds.push(newId);
    created.push({
      ...src,
      id: newId,
      name: `${src.name} Copy`,
      parentGroupId: null,
      x: Math.round((src.x + offsetPt) * 100) / 100,
      y: Math.round((src.y + offsetPt) * 100) / 100,
      locked: false,
      zIndex: nextZ++,
      editMetadata: {
        ...src.editMetadata,
        isModifiedByUser: true,
      },
    });
  }

  if (created.length === 0) return { doc, createdIds: [] };

  return {
    doc: mapPage(doc, pageNumber, (p) => ({
      ...p,
      elements: [...p.elements, ...created],
    })),
    createdIds,
  };
}

export function pasteClonedElementsOnPage(
  doc: EditableArtworkDocument,
  pageNumber: number,
  clipboard: EditableArtworkElement[],
): { doc: EditableArtworkDocument; createdIds: string[] } {
  if (clipboard.length === 0) return { doc, createdIds: [] };
  const page = getEditablePage(doc, pageNumber);
  let nextZ = getMaxZIndex(page) + 1;
  const createdIds: string[] = [];
  const clones = clipboard
    .filter((e) => e.type !== "background" && e.type !== "group")
    .map((src) => {
      const newId = `${src.type.toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      createdIds.push(newId);
      return {
        ...src,
        id: newId,
        name: `${src.name} (Paste)`,
        parentGroupId: null,
        x: Math.round((src.x + 16) * 100) / 100,
        y: Math.round((src.y + 16) * 100) / 100,
        locked: false,
        zIndex: nextZ++,
        editMetadata: {
          ...src.editMetadata,
          isModifiedByUser: true,
        },
      };
    });

  return {
    doc: mapPage(doc, pageNumber, (p) => ({
      ...p,
      elements: [...p.elements, ...clones],
    })),
    createdIds,
  };
}

export function deleteElementsOnPage(
  doc: EditableArtworkDocument,
  pageNumber: number,
  elementIds: string[],
): EditableArtworkDocument {
  const delSet = new Set(elementIds);
  return mapPage(doc, pageNumber, (page) => {
    const filtered = page.elements
      .filter((el) => {
        if (!delSet.has(el.id)) return true;
        if (el.locked || el.type === "background") return true;
        return false;
      })
      .map((el) => {
        if (el.type === "group") {
          return {
            ...el,
            childIds: el.childIds.filter((cid) => !delSet.has(cid)),
          };
        }
        return el;
      });
    return { ...page, elements: filtered };
  });
}

export function groupElementsOnPage(
  doc: EditableArtworkDocument,
  pageNumber: number,
  elementIds: string[],
): { doc: EditableArtworkDocument; groupId: string | null } {
  const page = getEditablePage(doc, pageNumber);
  const candidates = page.elements.filter(
    (e) =>
      elementIds.includes(e.id) &&
      e.type !== "background" &&
      e.type !== "group" &&
      !e.locked,
  );
  if (candidates.length < 2) return { doc, groupId: null };

  const minX = Math.min(...candidates.map((c) => c.x));
  const minY = Math.min(...candidates.map((c) => c.y));
  const maxX = Math.max(...candidates.map((c) => c.x + c.width));
  const maxY = Math.max(...candidates.map((c) => c.y + c.height));
  const groupId = `GRP-${Date.now().toString(36).toUpperCase()}`;
  const childIds = candidates.map((c) => c.id);

  const groupEl: EditableGroupElement = {
    id: groupId,
    name: `Group (${candidates.length})`,
    type: "group",
    layerId: candidates[0].layerId,
    parentGroupId: null,
    x: minX,
    y: minY,
    width: Math.max(8, maxX - minX),
    height: Math.max(8, maxY - minY),
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: Math.max(...candidates.map((c) => c.zIndex)),
    childIds,
  };

  const childSet = new Set(childIds);
  return {
    doc: mapPage(doc, pageNumber, (p) => ({
      ...p,
      elements: [
        ...p.elements.map((e) =>
          childSet.has(e.id) ? { ...e, parentGroupId: groupId } : e,
        ),
        groupEl,
      ],
    })),
    groupId,
  };
}

export function ungroupElementOnPage(
  doc: EditableArtworkDocument,
  pageNumber: number,
  groupId: string,
): EditableArtworkDocument {
  return mapPage(doc, pageNumber, (page) => ({
    ...page,
    elements: page.elements
      .filter((e) => e.id !== groupId)
      .map((e) =>
        e.parentGroupId === groupId ? { ...e, parentGroupId: null } : e,
      ),
  }));
}

export function reorderElementZIndex(
  doc: EditableArtworkDocument,
  pageNumber: number,
  elementId: string,
  direction: "up" | "down" | "top" | "bottom",
): EditableArtworkDocument {
  return mapPage(doc, pageNumber, (page) => {
    const ordered = [...page.elements].sort((a, b) => a.zIndex - b.zIndex);
    const idx = ordered.findIndex((e) => e.id === elementId);
    if (idx === -1 || ordered[idx].type === "background") return page;

    const minAllowed = ordered.some((e) => e.type === "background") ? 1 : 0;
    let nextIdx = idx;
    if (direction === "up") nextIdx = Math.min(ordered.length - 1, idx + 1);
    else if (direction === "down") nextIdx = Math.max(minAllowed, idx - 1);
    else if (direction === "top") nextIdx = ordered.length - 1;
    else if (direction === "bottom") nextIdx = minAllowed;

    if (nextIdx === idx) return page;
    const [item] = ordered.splice(idx, 1);
    ordered.splice(nextIdx, 0, item);

    return {
      ...page,
      elements: ordered.map((el, i) => ({ ...el, zIndex: i + 1 })),
    };
  });
}

export function alignElementsOnPage(
  doc: EditableArtworkDocument,
  pageNumber: number,
  elementIds: string[],
  align: "left" | "center" | "right" | "top" | "middle" | "bottom",
): EditableArtworkDocument {
  const page = getEditablePage(doc, pageNumber);
  const targets = page.elements.filter(
    (e) => elementIds.includes(e.id) && !e.locked && e.type !== "background",
  );
  if (targets.length === 0) return doc;

  // Single selected element aligns relative to the artwork page bounds;
  // Multi-selected elements align relative to their shared selection bounds.
  const refBox =
    targets.length === 1
      ? { x: 0, y: 0, width: page.widthPt, height: page.heightPt }
      : {
          x: Math.min(...targets.map((t) => t.x)),
          y: Math.min(...targets.map((t) => t.y)),
          width:
            Math.max(...targets.map((t) => t.x + t.width)) -
            Math.min(...targets.map((t) => t.x)),
          height:
            Math.max(...targets.map((t) => t.y + t.height)) -
            Math.min(...targets.map((t) => t.y)),
        };

  const targetSet = new Set(targets.map((t) => t.id));
  return mapPage(doc, pageNumber, (p) => ({
    ...p,
    elements: p.elements.map((el) => {
      if (!targetSet.has(el.id)) return el;
      let nextX = el.x;
      let nextY = el.y;
      if (align === "left") nextX = refBox.x;
      else if (align === "center")
        nextX = refBox.x + (refBox.width - el.width) / 2;
      else if (align === "right") nextX = refBox.x + refBox.width - el.width;
      else if (align === "top") nextY = refBox.y;
      else if (align === "middle")
        nextY = refBox.y + (refBox.height - el.height) / 2;
      else if (align === "bottom") nextY = refBox.y + refBox.height - el.height;

      return {
        ...el,
        x: Math.round(nextX * 100) / 100,
        y: Math.round(nextY * 100) / 100,
        editMetadata: { ...el.editMetadata, isModifiedByUser: true },
      };
    }),
  }));
}

export function bumpDocumentVersion(
  doc: EditableArtworkDocument,
  summary: string,
  action: string,
  affectedElementIds: string[],
  actor = "Packaging Designer",
): EditableArtworkDocument {
  const nextVersionNumber = doc.versionNumber + 1;
  const now = new Date().toISOString();
  return {
    ...doc,
    documentId: `eddoc-${doc.projectId}-v${nextVersionNumber}-${Date.now().toString(36)}`,
    versionNumber: nextVersionNumber,
    versionLabel: `v1.${nextVersionNumber - 1}`,
    previousDocumentId: doc.documentId,
    updatedAt: now,
    editMetadata: {
      ...doc.editMetadata,
      lastEditedBy: actor,
    },
    revisionHistory: [
      {
        timestamp: now,
        actor,
        action,
        summary,
        affectedElementIds,
      },
      ...doc.revisionHistory,
    ],
  };
}
