import { AssetStorageError } from "@/lib/asset-storage";
import { editFingerprintsMatch } from "@/lib/artwork-editing/version-helpers";
import type {
  ArtworkEditSourceFingerprint,
  RevisionReplacementAsset,
  StoredEditedArtworkVersion,
  StoredEditedPdfRecord,
  StoredEditedRenderedPage,
} from "@/lib/artwork-editing-types";

const DB_NAME = "packchange_ai_artwork_edits_db";
const DB_VERSION = 1;
const STORE_VERSIONS = "edit_versions";
const STORE_ACTIVE = "active_project_edit";
const STORE_PDF_BLOBS = "revised_pdf_blobs";
const STORE_RENDERED_PAGES = "revised_rendered_pages";
const STORE_REPLACEMENT_ASSETS = "replacement_assets";

interface ActiveEditPointer {
  projectId: string;
  editId: string;
}

interface ReplacementAssetRecord extends RevisionReplacementAsset {
  key: string; // `${projectId}::${instructionId}`
  projectId: string;
}

export interface LoadedProjectArtworkEdits {
  activeEdit: StoredEditedArtworkVersion | null;
  history: StoredEditedArtworkVersion[];
  isOutdated: boolean;
}

function openArtworkEditDb(): Promise<IDBDatabase> {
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
      if (!db.objectStoreNames.contains(STORE_VERSIONS)) {
        const s = db.createObjectStore(STORE_VERSIONS, { keyPath: "editId" });
        s.createIndex("by_project", "projectId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_ACTIVE)) {
        db.createObjectStore(STORE_ACTIVE, { keyPath: "projectId" });
      }
      if (!db.objectStoreNames.contains(STORE_PDF_BLOBS)) {
        const s = db.createObjectStore(STORE_PDF_BLOBS, { keyPath: "editId" });
        s.createIndex("by_project", "projectId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_RENDERED_PAGES)) {
        const s = db.createObjectStore(STORE_RENDERED_PAGES, { keyPath: "id" });
        s.createIndex("by_edit", "editId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_REPLACEMENT_ASSETS)) {
        const s = db.createObjectStore(STORE_REPLACEMENT_ASSETS, {
          keyPath: "key",
        });
        s.createIndex("by_project", "projectId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(
        new AssetStorageError(
          "Could not open Artwork Editing storage (IndexedDB).",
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

function sortHistoryNewestFirst(
  versions: StoredEditedArtworkVersion[],
): StoredEditedArtworkVersion[] {
  return [...versions].sort((a, b) => {
    if (b.versionNumber !== a.versionNumber) {
      return b.versionNumber - a.versionNumber;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export const artworkEditStorage = {
  async loadProjectEdits(
    projectId: string,
    currentFingerprint: ArtworkEditSourceFingerprint | null,
  ): Promise<LoadedProjectArtworkEdits> {
    const db = await openArtworkEditDb();
    try {
      const tx = db.transaction([STORE_VERSIONS, STORE_ACTIVE], "readonly");
      const versionStore = tx.objectStore(STORE_VERSIONS);
      const activeStore = tx.objectStore(STORE_ACTIVE);

      const [allForProject, activePtr] = await Promise.all([
        wrapRequest<StoredEditedArtworkVersion[]>(
          versionStore.index("by_project").getAll(projectId),
          "Failed to load edited artwork versions.",
        ),
        wrapRequest<ActiveEditPointer | undefined>(
          activeStore.get(projectId),
          "Failed to read active edited artwork pointer.",
        ),
      ]);

      await wrapTx(tx, "Failed to complete artwork edits read.");

      const history = sortHistoryNewestFirst(
        (allForProject ?? []).filter((v) => v.projectId === projectId),
      );

      if (history.length === 0) {
        return { activeEdit: null, history: [], isOutdated: false };
      }

      const rawActive =
        (activePtr
          ? history.find((v) => v.editId === activePtr.editId)
          : undefined) ?? history[0];

      const matches =
        currentFingerprint !== null &&
        editFingerprintsMatch(rawActive.sourceFingerprint, currentFingerprint);

      const isOutdated = rawActive.isOutdated || !matches;
      const activeEdit = isOutdated
        ? { ...rawActive, isOutdated: true }
        : rawActive;

      return {
        activeEdit,
        history,
        isOutdated,
      };
    } finally {
      db.close();
    }
  },

  async saveNewEditedVersion(params: {
    version: StoredEditedArtworkVersion;
    revisedPdfBlob: Blob;
    renderedPages: Omit<StoredEditedRenderedPage, "id">[];
  }): Promise<void> {
    const { version, revisedPdfBlob, renderedPages } = params;
    const db = await openArtworkEditDb();
    try {
      const tx = db.transaction(
        [STORE_VERSIONS, STORE_ACTIVE, STORE_PDF_BLOBS, STORE_RENDERED_PAGES],
        "readwrite",
      );
      tx.objectStore(STORE_VERSIONS).put(version);
      tx.objectStore(STORE_ACTIVE).put({
        projectId: version.projectId,
        editId: version.editId,
      } satisfies ActiveEditPointer);
      tx.objectStore(STORE_PDF_BLOBS).put({
        editId: version.editId,
        projectId: version.projectId,
        blob: revisedPdfBlob,
      } satisfies StoredEditedPdfRecord);

      const pageStore = tx.objectStore(STORE_RENDERED_PAGES);
      for (const page of renderedPages) {
        pageStore.put({
          ...page,
          id: `${version.projectId}::${version.editId}::page::${page.pageNumber}`,
        } satisfies StoredEditedRenderedPage);
      }

      await wrapTx(tx, "Failed to save revised PDF version.");
    } finally {
      db.close();
    }
  },

  async updateEditedVersionMetadata(
    version: StoredEditedArtworkVersion,
  ): Promise<void> {
    const db = await openArtworkEditDb();
    try {
      const tx = db.transaction(STORE_VERSIONS, "readwrite");
      tx.objectStore(STORE_VERSIONS).put({
        ...version,
        updatedAt: new Date().toISOString(),
      });
      await wrapTx(tx, "Failed to update edited artwork metadata.");
    } finally {
      db.close();
    }
  },

  async loadRevisedPdfBlob(editId: string): Promise<Blob | null> {
    const db = await openArtworkEditDb();
    try {
      const tx = db.transaction(STORE_PDF_BLOBS, "readonly");
      const rec = await wrapRequest<StoredEditedPdfRecord | undefined>(
        tx.objectStore(STORE_PDF_BLOBS).get(editId),
        "Failed to read revised PDF binary.",
      );
      await wrapTx(tx, "Failed to finish revised PDF read.");
      return rec?.blob ?? null;
    } finally {
      db.close();
    }
  },

  async loadRenderedPages(editId: string): Promise<StoredEditedRenderedPage[]> {
    const db = await openArtworkEditDb();
    try {
      const tx = db.transaction(STORE_RENDERED_PAGES, "readonly");
      const list = await wrapRequest<StoredEditedRenderedPage[]>(
        tx.objectStore(STORE_RENDERED_PAGES).index("by_edit").getAll(editId),
        "Failed to read rendered revised artwork pages.",
      );
      await wrapTx(tx, "Failed to finish rendered revised pages read.");
      return [...(list ?? [])].sort((a, b) => a.pageNumber - b.pageNumber);
    } finally {
      db.close();
    }
  },

  async saveReplacementAsset(
    projectId: string,
    asset: RevisionReplacementAsset,
  ): Promise<void> {
    const db = await openArtworkEditDb();
    try {
      const tx = db.transaction(STORE_REPLACEMENT_ASSETS, "readwrite");
      tx.objectStore(STORE_REPLACEMENT_ASSETS).put({
        ...asset,
        key: `${projectId}::${asset.instructionId}`,
        projectId,
      } satisfies ReplacementAssetRecord);
      await wrapTx(tx, "Failed to save replacement visual asset.");
    } finally {
      db.close();
    }
  },

  async loadReplacementAssets(
    projectId: string,
  ): Promise<RevisionReplacementAsset[]> {
    const db = await openArtworkEditDb();
    try {
      const tx = db.transaction(STORE_REPLACEMENT_ASSETS, "readonly");
      const list = await wrapRequest<ReplacementAssetRecord[]>(
        tx
          .objectStore(STORE_REPLACEMENT_ASSETS)
          .index("by_project")
          .getAll(projectId),
        "Failed to read replacement visual assets.",
      );
      await wrapTx(tx, "Failed to complete replacement asset read.");
      return (list ?? []).map((item) => ({
        instructionId: item.instructionId,
        fileName: item.fileName,
        mimeType: item.mimeType,
        fileSize: item.fileSize,
        uploadedAt: item.uploadedAt,
        blob: item.blob,
      }));
    } finally {
      db.close();
    }
  },

  async markProjectEditsOutdated(projectId: string): Promise<void> {
    const db = await openArtworkEditDb();
    try {
      const tx = db.transaction(STORE_VERSIONS, "readwrite");
      const store = tx.objectStore(STORE_VERSIONS);
      const versions = await wrapRequest<StoredEditedArtworkVersion[]>(
        store.index("by_project").getAll(projectId),
        "Failed to mark edited artwork versions outdated.",
      );
      for (const v of versions ?? []) {
        if (!v.isOutdated) {
          store.put({
            ...v,
            isOutdated: true,
            updatedAt: new Date().toISOString(),
          });
        }
      }
      await wrapTx(tx, "Failed to persist edit invalidation.");
    } finally {
      db.close();
    }
  },
};
