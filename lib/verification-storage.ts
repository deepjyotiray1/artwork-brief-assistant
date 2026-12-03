import { AssetStorageError } from "@/lib/asset-storage";
import { qaFingerprintsMatch } from "@/lib/verification/qa-rules";
import type {
  QaSourceFingerprint,
  StoredQaHeatmapPage,
  StoredQualityVerification,
} from "@/lib/verification-types";

const DB_NAME = "packchange_ai_verification_db";
const DB_VERSION = 1;
const STORE_VERIFICATIONS = "verifications";
const STORE_ACTIVE = "active_project_verification";
const STORE_HEATMAPS = "heatmap_pages";

interface ActiveVerificationPointer {
  projectId: string;
  verificationId: string;
}

export interface LoadedProjectVerifications {
  activeVerification: StoredQualityVerification | null;
  history: StoredQualityVerification[];
  isOutdated: boolean;
}

function openVerificationDb(): Promise<IDBDatabase> {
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
      if (!db.objectStoreNames.contains(STORE_VERIFICATIONS)) {
        const s = db.createObjectStore(STORE_VERIFICATIONS, {
          keyPath: "verificationId",
        });
        s.createIndex("by_project", "projectId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_ACTIVE)) {
        db.createObjectStore(STORE_ACTIVE, { keyPath: "projectId" });
      }
      if (!db.objectStoreNames.contains(STORE_HEATMAPS)) {
        const s = db.createObjectStore(STORE_HEATMAPS, { keyPath: "id" });
        s.createIndex("by_verification", "verificationId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(
        new AssetStorageError(
          "Could not open Quality Verification storage (IndexedDB).",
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
  list: StoredQualityVerification[],
): StoredQualityVerification[] {
  return [...list].sort((a, b) => {
    if (b.versionNumber !== a.versionNumber) {
      return b.versionNumber - a.versionNumber;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export const verificationStorage = {
  async loadProjectVerifications(
    projectId: string,
    currentFingerprint: QaSourceFingerprint | null,
  ): Promise<LoadedProjectVerifications> {
    const db = await openVerificationDb();
    try {
      const tx = db.transaction([STORE_VERIFICATIONS, STORE_ACTIVE], "readonly");
      const vStore = tx.objectStore(STORE_VERIFICATIONS);
      const activeStore = tx.objectStore(STORE_ACTIVE);

      const [all, activePtr] = await Promise.all([
        wrapRequest<StoredQualityVerification[]>(
          vStore.index("by_project").getAll(projectId),
          "Failed to load quality verification history.",
        ),
        wrapRequest<ActiveVerificationPointer | undefined>(
          activeStore.get(projectId),
          "Failed to read active quality verification pointer.",
        ),
      ]);

      await wrapTx(tx, "Failed to finish quality verification read.");

      const history = sortHistoryNewestFirst(
        (all ?? []).filter((v) => v.projectId === projectId),
      );

      if (history.length === 0) {
        return { activeVerification: null, history: [], isOutdated: false };
      }

      const rawActive =
        (activePtr
          ? history.find((v) => v.verificationId === activePtr.verificationId)
          : undefined) ?? history[0];

      const matches =
        currentFingerprint !== null &&
        qaFingerprintsMatch(rawActive.sourceFingerprint, currentFingerprint);

      const isOutdated = rawActive.isOutdated || !matches;
      const activeVerification = isOutdated
        ? { ...rawActive, isOutdated: true }
        : rawActive;

      return { activeVerification, history, isOutdated };
    } finally {
      db.close();
    }
  },

  async saveNewVerification(params: {
    verification: StoredQualityVerification;
    heatmapPages: Omit<StoredQaHeatmapPage, "id">[];
  }): Promise<void> {
    const { verification, heatmapPages } = params;
    const db = await openVerificationDb();
    try {
      const tx = db.transaction(
        [STORE_VERIFICATIONS, STORE_ACTIVE, STORE_HEATMAPS],
        "readwrite",
      );
      tx.objectStore(STORE_VERIFICATIONS).put(verification);
      tx.objectStore(STORE_ACTIVE).put({
        projectId: verification.projectId,
        verificationId: verification.verificationId,
      } satisfies ActiveVerificationPointer);

      const hmStore = tx.objectStore(STORE_HEATMAPS);
      for (const page of heatmapPages) {
        hmStore.put({
          ...page,
          id: `${verification.projectId}::${verification.verificationId}::page::${page.pageNumber}`,
        } satisfies StoredQaHeatmapPage);
      }

      await wrapTx(tx, "Failed to save quality verification record.");
    } finally {
      db.close();
    }
  },

  async updateDraftVerification(
    verification: StoredQualityVerification,
  ): Promise<void> {
    const db = await openVerificationDb();
    try {
      const tx = db.transaction(STORE_VERIFICATIONS, "readwrite");
      const store = tx.objectStore(STORE_VERIFICATIONS);
      const existing = await wrapRequest<StoredQualityVerification | undefined>(
        store.get(verification.verificationId),
        "Failed to check existing verification record.",
      );

      if (existing && existing.signOff.status === "approved") {
        throw new AssetStorageError(
          "Approved Quality Verification report is immutable. Run a new QA verification cycle if changes occur.",
        );
      }

      store.put({
        ...verification,
        updatedAt: new Date().toISOString(),
      });
      await wrapTx(tx, "Failed to update quality verification.");
    } finally {
      db.close();
    }
  },

  async loadHeatmapPages(
    verificationId: string,
  ): Promise<StoredQaHeatmapPage[]> {
    const db = await openVerificationDb();
    try {
      const tx = db.transaction(STORE_HEATMAPS, "readonly");
      const list = await wrapRequest<StoredQaHeatmapPage[]>(
        tx
          .objectStore(STORE_HEATMAPS)
          .index("by_verification")
          .getAll(verificationId),
        "Failed to load pixel diff heatmaps.",
      );
      await wrapTx(tx, "Failed to finish heatmap read.");
      return [...(list ?? [])].sort((a, b) => a.pageNumber - b.pageNumber);
    } finally {
      db.close();
    }
  },

  async markProjectVerificationsOutdated(projectId: string): Promise<void> {
    const db = await openVerificationDb();
    try {
      const tx = db.transaction(STORE_VERIFICATIONS, "readwrite");
      const store = tx.objectStore(STORE_VERIFICATIONS);
      const all = await wrapRequest<StoredQualityVerification[]>(
        store.index("by_project").getAll(projectId),
        "Failed to read verifications for invalidation.",
      );
      for (const v of all ?? []) {
        if (v.signOff.status !== "approved" && !v.isOutdated) {
          store.put({
            ...v,
            isOutdated: true,
            updatedAt: new Date().toISOString(),
          });
        }
      }
      await wrapTx(tx, "Failed to mark quality verifications outdated.");
    } finally {
      db.close();
    }
  },
};
