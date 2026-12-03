import { AssetStorageError } from "@/lib/asset-storage";
import type {
  ChangeImpactFinding,
  ChangeImpactSourceFingerprint,
  FindingHumanDecision,
  ImpactConflict,
  ImpactMissingInfo,
  StoredChangeImpactAnalysis,
} from "@/lib/change-impact-types";

const DB_NAME = "packchange_ai_change_impact_db";
const DB_VERSION = 1;
const STORE_IMPACTS = "change_impact_analyses";

export interface LoadedChangeImpact {
  analysis: StoredChangeImpactAnalysis | null;
  isOutdated: boolean;
}

export interface ChangeImpactStorage {
  loadForProject(
    projectId: string,
    currentFingerprint: ChangeImpactSourceFingerprint | null,
  ): Promise<LoadedChangeImpact>;
  saveAnalysis(analysis: StoredChangeImpactAnalysis): Promise<void>;
  updateFindingDecision(params: {
    projectId: string;
    findingId: string;
    decision: FindingHumanDecision;
    updatedValue?: string;
    reviewerNote?: string;
  }): Promise<StoredChangeImpactAnalysis | null>;
  updateConflictStatus(params: {
    projectId: string;
    conflictId: string;
    status: ImpactConflict["human_status"];
    resolutionNote?: string;
  }): Promise<StoredChangeImpactAnalysis | null>;
  updateMissingInfoAnswer(params: {
    projectId: string;
    missingId: string;
    status: ImpactMissingInfo["human_status"];
    userAnswer?: string;
  }): Promise<StoredChangeImpactAnalysis | null>;
  markOutdatedForProject(projectId: string): Promise<void>;
}

export function hashTextSimple(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function doesChangeImpactMatchFingerprint(
  stored: StoredChangeImpactAnalysis,
  current: ChangeImpactSourceFingerprint | null,
): boolean {
  if (!current) return false;
  const a = stored.fingerprint;
  return (
    a.artworkAnalysisId === current.artworkAnalysisId &&
    a.artworkUploadedAt === current.artworkUploadedAt &&
    a.specificationFileName === current.specificationFileName &&
    a.specificationUploadedAt === current.specificationUploadedAt &&
    a.changeRequestUpdatedAt === current.changeRequestUpdatedAt &&
    a.changeRequestPrimarySource === current.changeRequestPrimarySource &&
    a.changeRequestTextHash === current.changeRequestTextHash
  );
}

function openImpactDb(): Promise<IDBDatabase> {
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
      if (!db.objectStoreNames.contains(STORE_IMPACTS)) {
        db.createObjectStore(STORE_IMPACTS, { keyPath: "projectId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new AssetStorageError(
          "Could not open Change Impact storage (IndexedDB).",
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

function recomputeSummary(analysis: StoredChangeImpactAnalysis) {
  return {
    ...analysis.summary,
    direct_changes_count: analysis.findings.filter(
      (f) => f.change_type === "direct",
    ).length,
    implied_changes_count: analysis.findings.filter(
      (f) => f.change_type === "implied",
    ).length,
    conflicts_count: analysis.conflicts.length,
    missing_info_count: analysis.missingInfo.length,
    human_review_required_count: analysis.findings.filter(
      (f) =>
        f.human_decision === "needs_clarification" ||
        (f.requires_human_verification &&
          f.human_decision !== "confirmed" &&
          f.human_decision !== "rejected" &&
          f.human_decision !== "edited"),
    ).length,
  };
}

class IndexedDbChangeImpactStorage implements ChangeImpactStorage {
  async loadForProject(
    projectId: string,
    currentFingerprint: ChangeImpactSourceFingerprint | null,
  ): Promise<LoadedChangeImpact> {
    const db = await openImpactDb();
    try {
      const tx = db.transaction(STORE_IMPACTS, "readonly");
      const raw = await wrapRequest<StoredChangeImpactAnalysis | undefined>(
        tx.objectStore(STORE_IMPACTS).get(projectId),
        "Failed to load change impact analysis.",
      );
      await wrapTx(tx, "Failed to complete change impact read.");

      if (!raw || raw.projectId !== projectId) {
        return { analysis: null, isOutdated: false };
      }

      const matches = doesChangeImpactMatchFingerprint(raw, currentFingerprint);
      const isOutdated = raw.status === "outdated" || !matches;

      return {
        analysis: isOutdated ? { ...raw, status: "outdated" } : raw,
        isOutdated,
      };
    } finally {
      db.close();
    }
  }

  async saveAnalysis(analysis: StoredChangeImpactAnalysis): Promise<void> {
    const db = await openImpactDb();
    try {
      const tx = db.transaction(STORE_IMPACTS, "readwrite");
      tx.objectStore(STORE_IMPACTS).put(analysis);
      await wrapTx(tx, "Failed to save change impact analysis.");
    } finally {
      db.close();
    }
  }

  async updateFindingDecision(params: {
    projectId: string;
    findingId: string;
    decision: FindingHumanDecision;
    updatedValue?: string;
    reviewerNote?: string;
  }): Promise<StoredChangeImpactAnalysis | null> {
    const db = await openImpactDb();
    try {
      const tx = db.transaction(STORE_IMPACTS, "readwrite");
      const store = tx.objectStore(STORE_IMPACTS);
      const existing = await wrapRequest<
        StoredChangeImpactAnalysis | undefined
      >(store.get(params.projectId), "Failed to load change impact record.");

      if (!existing) {
        await wrapTx(tx, "Transaction finished.");
        return null;
      }

      const nowIso = new Date().toISOString();
      const updatedFindings: ChangeImpactFinding[] = existing.findings.map(
        (f) => {
          if (f.id !== params.findingId) return f;
          return {
            ...f,
            human_decision: params.decision,
            previous_ai_suggestion: f.previous_ai_suggestion || f.requested_value,
            updated_value:
              params.updatedValue !== undefined
                ? params.updatedValue
                : f.updated_value,
            reviewer_note:
              params.reviewerNote !== undefined
                ? params.reviewerNote
                : f.reviewer_note,
            reviewed_at: nowIso,
          };
        },
      );

      const next: StoredChangeImpactAnalysis = {
        ...existing,
        findings: updatedFindings,
      };
      next.summary = recomputeSummary(next);
      store.put(next);
      await wrapTx(tx, "Failed to persist finding review decision.");
      return next;
    } finally {
      db.close();
    }
  }

  async updateConflictStatus(params: {
    projectId: string;
    conflictId: string;
    status: ImpactConflict["human_status"];
    resolutionNote?: string;
  }): Promise<StoredChangeImpactAnalysis | null> {
    const db = await openImpactDb();
    try {
      const tx = db.transaction(STORE_IMPACTS, "readwrite");
      const store = tx.objectStore(STORE_IMPACTS);
      const existing = await wrapRequest<
        StoredChangeImpactAnalysis | undefined
      >(store.get(params.projectId), "Failed to load change impact record.");

      if (!existing) {
        await wrapTx(tx, "Transaction finished.");
        return null;
      }

      const nowIso = new Date().toISOString();
      const next: StoredChangeImpactAnalysis = {
        ...existing,
        conflicts: existing.conflicts.map((c) =>
          c.id === params.conflictId
            ? {
                ...c,
                human_status: params.status,
                resolution_note:
                  params.resolutionNote !== undefined
                    ? params.resolutionNote
                    : c.resolution_note,
                resolved_at: nowIso,
              }
            : c,
        ),
      };
      store.put(next);
      await wrapTx(tx, "Failed to save conflict resolution.");
      return next;
    } finally {
      db.close();
    }
  }

  async updateMissingInfoAnswer(params: {
    projectId: string;
    missingId: string;
    status: ImpactMissingInfo["human_status"];
    userAnswer?: string;
  }): Promise<StoredChangeImpactAnalysis | null> {
    const db = await openImpactDb();
    try {
      const tx = db.transaction(STORE_IMPACTS, "readwrite");
      const store = tx.objectStore(STORE_IMPACTS);
      const existing = await wrapRequest<
        StoredChangeImpactAnalysis | undefined
      >(store.get(params.projectId), "Failed to load change impact record.");

      if (!existing) {
        await wrapTx(tx, "Transaction finished.");
        return null;
      }

      const nowIso = new Date().toISOString();
      const next: StoredChangeImpactAnalysis = {
        ...existing,
        missingInfo: existing.missingInfo.map((m) =>
          m.id === params.missingId
            ? {
                ...m,
                human_status: params.status,
                user_answer:
                  params.userAnswer !== undefined
                    ? params.userAnswer
                    : m.user_answer,
                answered_at: nowIso,
              }
            : m,
        ),
      };
      store.put(next);
      await wrapTx(tx, "Failed to save missing info answer.");
      return next;
    } finally {
      db.close();
    }
  }

  async markOutdatedForProject(projectId: string): Promise<void> {
    const db = await openImpactDb();
    try {
      const tx = db.transaction(STORE_IMPACTS, "readwrite");
      const store = tx.objectStore(STORE_IMPACTS);
      const existing = await wrapRequest<
        StoredChangeImpactAnalysis | undefined
      >(store.get(projectId), "Failed to load change impact record.");
      if (existing && existing.status !== "outdated") {
        store.put({ ...existing, status: "outdated" });
      }
      await wrapTx(tx, "Failed to mark change impact analysis outdated.");
    } finally {
      db.close();
    }
  }
}

export const changeImpactStorage: ChangeImpactStorage =
  new IndexedDbChangeImpactStorage();
