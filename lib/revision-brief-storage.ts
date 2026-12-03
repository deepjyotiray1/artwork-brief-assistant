import { AssetStorageError } from "@/lib/asset-storage";
import {
  canApproveBrief,
  computeOverallBriefStatus,
  fingerprintsMatch,
} from "@/lib/revision-brief/approval-rules";
import type {
  RevisionBriefSourceFingerprint,
  StoredRevisionBrief,
} from "@/lib/revision-brief-types";

export { canApproveBrief, computeOverallBriefStatus, fingerprintsMatch };

const DB_NAME = "packchange_ai_revision_briefs_db";
const DB_VERSION = 1;
const STORE_REVISIONS = "brief_revisions";
const STORE_ACTIVE = "active_project_brief";

interface ActiveBriefPointer {
  projectId: string;
  revisionId: string;
}

export interface LoadedProjectBriefs {
  activeBrief: StoredRevisionBrief | null;
  history: StoredRevisionBrief[];
  isOutdated: boolean;
}

function openRevisionBriefDb(): Promise<IDBDatabase> {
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
      if (!db.objectStoreNames.contains(STORE_REVISIONS)) {
        const revStore = db.createObjectStore(STORE_REVISIONS, {
          keyPath: "revisionId",
        });
        revStore.createIndex("by_project", "projectId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_ACTIVE)) {
        db.createObjectStore(STORE_ACTIVE, { keyPath: "projectId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new AssetStorageError(
          "Could not open Revision Brief storage (IndexedDB).",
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

function sortHistoryNewestFirst(
  revisions: StoredRevisionBrief[],
): StoredRevisionBrief[] {
  return [...revisions].sort((a, b) => {
    if (b.versionNumber !== a.versionNumber) {
      return b.versionNumber - a.versionNumber;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export const revisionBriefStorage = {
  async loadProjectBriefs(
    projectId: string,
    currentFingerprint: RevisionBriefSourceFingerprint | null,
  ): Promise<LoadedProjectBriefs> {
    const db = await openRevisionBriefDb();
    try {
      const tx = db.transaction([STORE_REVISIONS, STORE_ACTIVE], "readonly");
      const revStore = tx.objectStore(STORE_REVISIONS);
      const activeStore = tx.objectStore(STORE_ACTIVE);

      const index = revStore.index("by_project");
      const [allForProject, activePtr] = await Promise.all([
        wrapRequest<StoredRevisionBrief[]>(
          index.getAll(projectId),
          "Failed to load revision brief history from storage.",
        ),
        wrapRequest<ActiveBriefPointer | undefined>(
          activeStore.get(projectId),
          "Failed to read active revision pointer from storage.",
        ),
      ]);

      await wrapTx(tx, "Failed to complete revision brief read.");

      const history = sortHistoryNewestFirst(
        (allForProject ?? []).filter((r) => r.projectId === projectId),
      );

      if (history.length === 0) {
        return { activeBrief: null, history: [], isOutdated: false };
      }

      const rawActive =
        (activePtr
          ? history.find((r) => r.revisionId === activePtr.revisionId)
          : undefined) ?? history[0];

      const fpMatches =
        currentFingerprint !== null &&
        fingerprintsMatch(rawActive.sourceFingerprint, currentFingerprint);

      const isOutdated = rawActive.isOutdated || !fpMatches;
      const activeBrief: StoredRevisionBrief = isOutdated
        ? { ...rawActive, isOutdated: true }
        : rawActive;

      return {
        activeBrief,
        history,
        isOutdated,
      };
    } finally {
      db.close();
    }
  },

  async saveNewRevision(brief: StoredRevisionBrief): Promise<void> {
    const db = await openRevisionBriefDb();
    try {
      const tx = db.transaction([STORE_REVISIONS, STORE_ACTIVE], "readwrite");
      tx.objectStore(STORE_REVISIONS).put(brief);
      tx.objectStore(STORE_ACTIVE).put({
        projectId: brief.projectId,
        revisionId: brief.revisionId,
      } satisfies ActiveBriefPointer);
      await wrapTx(tx, "Failed to save new revision brief version.");
    } finally {
      db.close();
    }
  },

  async updateDraftRevision(brief: StoredRevisionBrief): Promise<void> {
    const db = await openRevisionBriefDb();
    try {
      const tx = db.transaction(STORE_REVISIONS, "readwrite");
      const store = tx.objectStore(STORE_REVISIONS);
      const existing = await wrapRequest<StoredRevisionBrief | undefined>(
        store.get(brief.revisionId),
        "Failed to verify existing revision before updating.",
      );

      if (existing && existing.overallStatus === "Approved") {
        throw new AssetStorageError(
          `Revision ${existing.versionLabel} is already Approved and immutable. Generate or create a new revision version instead.`,
        );
      }

      store.put({
        ...brief,
        updatedAt: new Date().toISOString(),
      });
      await wrapTx(tx, "Failed to update draft revision brief.");
    } finally {
      db.close();
    }
  },

  async markProjectBriefsOutdated(projectId: string): Promise<void> {
    const db = await openRevisionBriefDb();
    try {
      const tx = db.transaction(STORE_REVISIONS, "readwrite");
      const store = tx.objectStore(STORE_REVISIONS);
      const index = store.index("by_project");
      const revisions = await wrapRequest<StoredRevisionBrief[]>(
        index.getAll(projectId),
        "Failed to read project revision briefs for invalidation.",
      );

      for (const rev of revisions ?? []) {
        // Keep finalized Approved snapshots untouched in the archive;
        // fingerprint mismatch surfaces outdated awareness dynamically on reload.
        if (rev.overallStatus !== "Approved" && !rev.isOutdated) {
          store.put({
            ...rev,
            isOutdated: true,
            updatedAt: new Date().toISOString(),
          });
        }
      }

      await wrapTx(tx, "Failed to mark revision briefs as outdated.");
    } finally {
      db.close();
    }
  },

  async loadAllProjectsHistory(): Promise<StoredRevisionBrief[]> {
    const db = await openRevisionBriefDb();
    try {
      const tx = db.transaction(STORE_REVISIONS, "readonly");
      const all = await wrapRequest<StoredRevisionBrief[]>(
        tx.objectStore(STORE_REVISIONS).getAll(),
        "Failed to load cross-project revision history.",
      );
      await wrapTx(tx, "Failed to complete cross-project history read.");
      return [...(all ?? [])].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    } finally {
      db.close();
    }
  },
};
