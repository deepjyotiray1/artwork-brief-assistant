import type {
  DetectedArtworkElement,
  HumanReviewStatus,
  StoredArtworkAnalysis,
  StoredRenderedPage,
} from "@/lib/artwork-intelligence-types";
import { AssetStorageError } from "@/lib/asset-storage";
import type { StoredProjectAsset } from "@/lib/asset-types";

const DB_NAME = "packchange_ai_analysis_db";
const DB_VERSION = 1;
const STORE_ANALYSES = "artwork_analyses";
const STORE_PAGES = "artwork_rendered_pages";

export interface LoadedArtworkAnalysis {
  analysis: StoredArtworkAnalysis | null;
  renderedPages: StoredRenderedPage[];
  isOutdated: boolean;
}

export interface ArtworkAnalysisStorage {
  loadForProject(
    projectId: string,
    currentArtwork: StoredProjectAsset | null,
  ): Promise<LoadedArtworkAnalysis>;
  saveAnalysis(
    analysis: StoredArtworkAnalysis,
    renderedPages: Omit<StoredRenderedPage, "id">[],
  ): Promise<void>;
  updateElementReview(
    projectId: string,
    elementId: string,
    status: HumanReviewStatus,
    note?: string,
  ): Promise<StoredArtworkAnalysis | null>;
  markOutdatedForProject(projectId: string): Promise<void>;
  deleteForProject(projectId: string): Promise<void>;
}

function openAnalysisDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(
        new AssetStorageError(
          "Browser IndexedDB storage is unavailable in this environment.",
        ),
      );
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_ANALYSES)) {
        db.createObjectStore(STORE_ANALYSES, { keyPath: "projectId" });
      }
      if (!db.objectStoreNames.contains(STORE_PAGES)) {
        const pageStore = db.createObjectStore(STORE_PAGES, { keyPath: "id" });
        pageStore.createIndex("by_projectId", "projectId", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new AssetStorageError(
          "Could not open artwork analysis storage (IndexedDB).",
          request.error,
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

export function doesAnalysisMatchArtwork(
  analysis: StoredArtworkAnalysis,
  artwork: StoredProjectAsset | null,
): boolean {
  if (!artwork) return false;
  return (
    analysis.sourceAssetId === artwork.id &&
    analysis.sourceFileName === artwork.fileName &&
    analysis.sourceFileSize === artwork.fileSize &&
    analysis.sourceUploadedAt === artwork.uploadedAt
  );
}

class IndexedDbArtworkAnalysisStorage implements ArtworkAnalysisStorage {
  async loadForProject(
    projectId: string,
    currentArtwork: StoredProjectAsset | null,
  ): Promise<LoadedArtworkAnalysis> {
    const db = await openAnalysisDb();
    try {
      const tx = db.transaction([STORE_ANALYSES, STORE_PAGES], "readonly");
      const analysisStore = tx.objectStore(STORE_ANALYSES);
      const pageStore = tx.objectStore(STORE_PAGES);
      const pageIndex = pageStore.index("by_projectId");

      const [rawAnalysis, rawPages] = await Promise.all([
        wrapRequest<StoredArtworkAnalysis | undefined>(
          analysisStore.get(projectId),
          "Failed to read artwork analysis from browser storage.",
        ),
        wrapRequest<StoredRenderedPage[]>(
          pageIndex.getAll(IDBKeyRange.only(projectId)),
          "Failed to read rendered artwork pages from browser storage.",
        ),
      ]);

      await wrapTx(tx, "Failed to complete analysis storage read.");

      if (!rawAnalysis || rawAnalysis.projectId !== projectId) {
        return { analysis: null, renderedPages: [], isOutdated: false };
      }

      const matchesCurrent = doesAnalysisMatchArtwork(rawAnalysis, currentArtwork);
      const isOutdated =
        rawAnalysis.status === "outdated" || !matchesCurrent;

      const scopedPages = (rawPages ?? [])
        .filter(
          (p) =>
            p.projectId === projectId && p.analysisId === rawAnalysis.analysisId,
        )
        .sort((a, b) => a.pageNumber - b.pageNumber);

      return {
        analysis: isOutdated
          ? { ...rawAnalysis, status: "outdated" }
          : rawAnalysis,
        renderedPages: scopedPages,
        isOutdated,
      };
    } finally {
      db.close();
    }
  }

  async saveAnalysis(
    analysis: StoredArtworkAnalysis,
    renderedPages: Omit<StoredRenderedPage, "id">[],
  ): Promise<void> {
    const db = await openAnalysisDb();
    try {
      const tx = db.transaction([STORE_ANALYSES, STORE_PAGES], "readwrite");
      const analysisStore = tx.objectStore(STORE_ANALYSES);
      const pageStore = tx.objectStore(STORE_PAGES);
      const pageIndex = pageStore.index("by_projectId");

      // Remove previous rendered pages for this project so stale blobs don't accumulate
      const existingPages = await wrapRequest<StoredRenderedPage[]>(
        pageIndex.getAll(IDBKeyRange.only(analysis.projectId)),
        "Failed to inspect existing rendered pages.",
      );
      for (const oldPage of existingPages ?? []) {
        pageStore.delete(oldPage.id);
      }

      analysisStore.put(analysis);
      for (const page of renderedPages) {
        const record: StoredRenderedPage = {
          ...page,
          id: `${page.projectId}::${page.analysisId}::page::${page.pageNumber}`,
        };
        pageStore.put(record);
      }

      await wrapTx(tx, "Failed to save artwork analysis to browser storage.");
    } finally {
      db.close();
    }
  }

  async updateElementReview(
    projectId: string,
    elementId: string,
    status: HumanReviewStatus,
    note?: string,
  ): Promise<StoredArtworkAnalysis | null> {
    const db = await openAnalysisDb();
    try {
      const tx = db.transaction(STORE_ANALYSES, "readwrite");
      const store = tx.objectStore(STORE_ANALYSES);
      const existing = await wrapRequest<StoredArtworkAnalysis | undefined>(
        store.get(projectId),
        "Failed to load analysis for review update.",
      );

      if (!existing) {
        await wrapTx(tx, "Transaction finished.");
        return null;
      }

      const updatedElements: DetectedArtworkElement[] = existing.elements.map(
        (el) => {
          if (el.id !== elementId) return el;
          return {
            ...el,
            human_status: status,
            review_required: status === "needs_review",
            ...(note !== undefined ? { human_note: note } : {}),
          };
        },
      );

      const updated: StoredArtworkAnalysis = {
        ...existing,
        elements: updatedElements,
        summary: {
          ...existing.summary,
          review_required_count: updatedElements.filter(
            (el) => el.review_required,
          ).length,
        },
      };

      store.put(updated);
      await wrapTx(tx, "Failed to save review correction.");
      return updated;
    } finally {
      db.close();
    }
  }

  async markOutdatedForProject(projectId: string): Promise<void> {
    const db = await openAnalysisDb();
    try {
      const tx = db.transaction(STORE_ANALYSES, "readwrite");
      const store = tx.objectStore(STORE_ANALYSES);
      const existing = await wrapRequest<StoredArtworkAnalysis | undefined>(
        store.get(projectId),
        "Failed to read analysis for invalidation.",
      );
      if (existing && existing.status !== "outdated") {
        store.put({ ...existing, status: "outdated" });
      }
      await wrapTx(tx, "Failed to mark old analysis outdated.");
    } finally {
      db.close();
    }
  }

  async deleteForProject(projectId: string): Promise<void> {
    const db = await openAnalysisDb();
    try {
      const tx = db.transaction([STORE_ANALYSES, STORE_PAGES], "readwrite");
      tx.objectStore(STORE_ANALYSES).delete(projectId);
      const pageStore = tx.objectStore(STORE_PAGES);
      const pageIndex = pageStore.index("by_projectId");
      const pages = await wrapRequest<StoredRenderedPage[]>(
        pageIndex.getAll(IDBKeyRange.only(projectId)),
        "Failed to list rendered pages for cleanup.",
      );
      for (const p of pages ?? []) {
        pageStore.delete(p.id);
      }
      await wrapTx(tx, "Failed to delete project analysis data.");
    } finally {
      db.close();
    }
  }
}

export const artworkAnalysisStorage: ArtworkAnalysisStorage =
  new IndexedDbArtworkAnalysisStorage();
