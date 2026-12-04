import { AssetStorageError } from "@/lib/asset-storage";
import { EditableArtworkDocumentSchema } from "@/lib/editable-artwork-schemas";
import type {
  EditableArtworkDocument,
  EditableArtworkExportRecord,
  EditableArtworkSessionState,
  StoredArtworkAssetBlob,
} from "@/lib/editable-artwork-types";

const DB_NAME = "packchange_ai_editable_artwork_db";
const DB_VERSION = 1;
const STORE_DOCS = "editable_documents";
const STORE_ACTIVE = "active_project_document";
const STORE_ASSETS = "artwork_assets";
const STORE_SESSIONS = "editing_sessions";
const STORE_EXPORTS = "export_snapshots";

const UI_PREFS_KEY = "packchange_editor_ui_prefs_v1";

interface ActiveDocPointer {
  projectId: string;
  documentId: string;
}

export interface LoadedProjectEditableDocs {
  activeDocument: EditableArtworkDocument | null;
  history: EditableArtworkDocument[];
}

export interface EditorUiPrefs {
  showLayersPanel?: boolean;
  showPropertiesPanel?: boolean;
  showGrid?: boolean;
  snapToGrid?: boolean;
  gridSizePt?: number;
  pageUnit?: "pt" | "mm" | "px";
}

function openEditableArtworkDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(
        new AssetStorageError(
          "Browser IndexedDB storage is unavailable in this environment.",
        ),
      );
      return;
    }

    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DOCS)) {
        const s = db.createObjectStore(STORE_DOCS, { keyPath: "documentId" });
        s.createIndex("by_project", "projectId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_ACTIVE)) {
        db.createObjectStore(STORE_ACTIVE, { keyPath: "projectId" });
      }
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        const s = db.createObjectStore(STORE_ASSETS, { keyPath: "assetId" });
        s.createIndex("by_project", "projectId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        db.createObjectStore(STORE_SESSIONS, { keyPath: "projectId" });
      }
      if (!db.objectStoreNames.contains(STORE_EXPORTS)) {
        const s = db.createObjectStore(STORE_EXPORTS, { keyPath: "exportId" });
        s.createIndex("by_project", "projectId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(
        new AssetStorageError(
          "Could not open Editable Artwork storage (IndexedDB).",
          req.error,
        ),
      );
  });
}

function wrapRequest<T>(req: IDBRequest<T>, errMsg: string): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new AssetStorageError(errMsg, req.error));
  });
}

function wrapTx(tx: IDBTransaction, errMsg: string): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new AssetStorageError(errMsg, tx.error));
    tx.onabort = () => reject(new AssetStorageError(errMsg, tx.error));
  });
}

function sortDocsNewestFirst(
  docs: EditableArtworkDocument[],
): EditableArtworkDocument[] {
  return [...docs].sort((a, b) => {
    if (b.versionNumber !== a.versionNumber) {
      return b.versionNumber - a.versionNumber;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function loadEditorUiPrefs(): EditorUiPrefs {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as EditorUiPrefs;
  } catch {
    return {};
  }
}

export function saveEditorUiPrefs(prefs: EditorUiPrefs): void {
  if (typeof window === "undefined") return;
  try {
    const existing = loadEditorUiPrefs();
    window.localStorage.setItem(
      UI_PREFS_KEY,
      JSON.stringify({ ...existing, ...prefs }),
    );
  } catch {
    // Non-fatal UI preference persistence
  }
}

export const editableArtworkStorage = {
  async loadProjectDocuments(
    projectId: string,
  ): Promise<LoadedProjectEditableDocs> {
    const db = await openEditableArtworkDb();
    try {
      const tx = db.transaction([STORE_DOCS, STORE_ACTIVE], "readonly");
      const docStore = tx.objectStore(STORE_DOCS);
      const activeStore = tx.objectStore(STORE_ACTIVE);

      const [allForProject, activePtr] = await Promise.all([
        wrapRequest<EditableArtworkDocument[]>(
          docStore.index("by_project").getAll(projectId),
          "Failed to load editable artwork versions.",
        ),
        wrapRequest<ActiveDocPointer | undefined>(
          activeStore.get(projectId),
          "Failed to read active editable artwork pointer.",
        ),
      ]);
      await wrapTx(tx, "Failed to complete editable artwork read.");

      const history = sortDocsNewestFirst(
        (allForProject ?? []).filter((d) => d.projectId === projectId),
      );
      if (history.length === 0) {
        return { activeDocument: null, history: [] };
      }

      const activeDocument =
        (activePtr
          ? history.find((d) => d.documentId === activePtr.documentId)
          : undefined) ?? history[0];

      return { activeDocument, history };
    } finally {
      db.close();
    }
  },

  async saveDocumentVersion(
    doc: EditableArtworkDocument,
    setAsActive = true,
  ): Promise<EditableArtworkDocument> {
    const validated = EditableArtworkDocumentSchema.parse(doc);
    const db = await openEditableArtworkDb();
    try {
      const stores = setAsActive ? [STORE_DOCS, STORE_ACTIVE] : [STORE_DOCS];
      const tx = db.transaction(stores, "readwrite");
      tx.objectStore(STORE_DOCS).put(validated);
      if (setAsActive) {
        tx.objectStore(STORE_ACTIVE).put({
          projectId: validated.projectId,
          documentId: validated.documentId,
        } satisfies ActiveDocPointer);
      }
      await wrapTx(tx, "Failed to save editable artwork document version.");
      return validated;
    } finally {
      db.close();
    }
  },

  async setActiveDocument(
    projectId: string,
    documentId: string,
  ): Promise<void> {
    const db = await openEditableArtworkDb();
    try {
      const tx = db.transaction(STORE_ACTIVE, "readwrite");
      tx.objectStore(STORE_ACTIVE).put({
        projectId,
        documentId,
      } satisfies ActiveDocPointer);
      await wrapTx(tx, "Failed to switch active editable artwork version.");
    } finally {
      db.close();
    }
  },

  async saveAssetBlob(asset: StoredArtworkAssetBlob): Promise<void> {
    const db = await openEditableArtworkDb();
    try {
      const tx = db.transaction(STORE_ASSETS, "readwrite");
      tx.objectStore(STORE_ASSETS).put(asset);
      await wrapTx(tx, "Failed to save editable artwork asset blob.");
    } finally {
      db.close();
    }
  },

  async saveAssetBlobsBatch(assets: StoredArtworkAssetBlob[]): Promise<void> {
    if (assets.length === 0) return;
    const db = await openEditableArtworkDb();
    try {
      const tx = db.transaction(STORE_ASSETS, "readwrite");
      const store = tx.objectStore(STORE_ASSETS);
      for (const asset of assets) {
        store.put(asset);
      }
      await wrapTx(tx, "Failed to batch save artwork asset blobs.");
    } finally {
      db.close();
    }
  },

  async loadAssetBlob(
    assetId: string,
  ): Promise<StoredArtworkAssetBlob | null> {
    const db = await openEditableArtworkDb();
    try {
      const tx = db.transaction(STORE_ASSETS, "readonly");
      const rec = await wrapRequest<StoredArtworkAssetBlob | undefined>(
        tx.objectStore(STORE_ASSETS).get(assetId),
        "Failed to load artwork asset blob.",
      );
      await wrapTx(tx, "Failed to read artwork asset blob.");
      return rec ?? null;
    } finally {
      db.close();
    }
  },

  async loadProjectAssets(
    projectId: string,
  ): Promise<StoredArtworkAssetBlob[]> {
    const db = await openEditableArtworkDb();
    try {
      const tx = db.transaction(STORE_ASSETS, "readonly");
      const list = await wrapRequest<StoredArtworkAssetBlob[]>(
        tx.objectStore(STORE_ASSETS).index("by_project").getAll(projectId),
        "Failed to load project artwork assets.",
      );
      await wrapTx(tx, "Failed to read project artwork assets.");
      return list ?? [];
    } finally {
      db.close();
    }
  },

  async saveEditingSession(
    session: EditableArtworkSessionState,
  ): Promise<void> {
    const db = await openEditableArtworkDb();
    try {
      const tx = db.transaction(STORE_SESSIONS, "readwrite");
      tx.objectStore(STORE_SESSIONS).put(session);
      await wrapTx(tx, "Failed to save artwork editing session.");
    } finally {
      db.close();
    }
  },

  async loadEditingSession(
    projectId: string,
  ): Promise<EditableArtworkSessionState | null> {
    const db = await openEditableArtworkDb();
    try {
      const tx = db.transaction(STORE_SESSIONS, "readonly");
      const rec = await wrapRequest<EditableArtworkSessionState | undefined>(
        tx.objectStore(STORE_SESSIONS).get(projectId),
        "Failed to read artwork editing session.",
      );
      await wrapTx(tx, "Failed to load artwork editing session.");
      return rec ?? null;
    } finally {
      db.close();
    }
  },

  async saveExportRecord(
    record: EditableArtworkExportRecord,
    blob?: Blob,
  ): Promise<void> {
    const db = await openEditableArtworkDb();
    try {
      const stores = blob ? [STORE_EXPORTS, STORE_ASSETS] : [STORE_EXPORTS];
      const tx = db.transaction(stores, "readwrite");
      tx.objectStore(STORE_EXPORTS).put(record);
      if (blob) {
        tx.objectStore(STORE_ASSETS).put({
          assetId: record.assetId,
          projectId: record.projectId,
          kind: record.format === "pdf" ? "export_pdf" : "export_svg",
          fileName: record.fileName,
          mimeType:
            record.format === "pdf"
              ? "application/pdf"
              : record.format === "svg"
                ? "image/svg+xml"
                : "application/json",
          fileSize: blob.size,
          createdAt: record.createdAt,
          blob,
        } satisfies StoredArtworkAssetBlob);
      }
      await wrapTx(tx, "Failed to persist export record.");
    } finally {
      db.close();
    }
  },

  async loadProjectExports(
    projectId: string,
  ): Promise<EditableArtworkExportRecord[]> {
    const db = await openEditableArtworkDb();
    try {
      const tx = db.transaction(STORE_EXPORTS, "readonly");
      const list = await wrapRequest<EditableArtworkExportRecord[]>(
        tx.objectStore(STORE_EXPORTS).index("by_project").getAll(projectId),
        "Failed to read export snapshots.",
      );
      await wrapTx(tx, "Failed to load export snapshots.");
      return [...(list ?? [])].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    } finally {
      db.close();
    }
  },

  async deleteForProject(projectId: string): Promise<void> {
    const db = await openEditableArtworkDb();
    try {
      const tx = db.transaction(
        [STORE_DOCS, STORE_ACTIVE, STORE_ASSETS, STORE_SESSIONS, STORE_EXPORTS],
        "readwrite",
      );
      tx.objectStore(STORE_ACTIVE).delete(projectId);
      tx.objectStore(STORE_SESSIONS).delete(projectId);

      for (const storeName of [STORE_DOCS, STORE_ASSETS, STORE_EXPORTS]) {
        const store = tx.objectStore(storeName);
        const keys = await wrapRequest<IDBValidKey[]>(
          store.index("by_project").getAllKeys(projectId),
          `Failed to enumerate ${storeName} for deletion.`,
        );
        for (const k of keys ?? []) {
          store.delete(k);
        }
      }

      await wrapTx(tx, "Failed to delete project editable artwork data.");
    } finally {
      db.close();
    }
  },
};
