import { AssetStorageError } from "@/lib/asset-storage";
import type {
  ClarificationQuestion,
  ClarificationsSummary,
  StoredClarificationsState,
} from "@/lib/clarifications-types";

const DB_NAME = "packchange_ai_clarifications_db";
const DB_VERSION = 1;
const STORE_CLARIFICATIONS = "project_clarifications";

export interface LoadedClarifications {
  state: StoredClarificationsState | null;
  isOutdated: boolean;
}

export function recalculateClarificationStatuses(
  questions: ClarificationQuestion[],
): ClarificationQuestion[] {
  const byId = new Map(questions.map((q) => [q.id, q]));

  // Run until convergence (bounded by questions.length) to handle arbitrary-depth dependency chains
  let current = questions;
  const maxPasses = Math.max(1, questions.length);
  for (let pass = 0; pass < maxPasses; pass++) {
    let changed = false;
    const mapPass = new Map(current.map((q) => [q.id, q]));
    current = current.map((q) => {
      if (q.depends_on_question_ids.length === 0) {
        return q;
      }
      const hasUnresolvedPrereq = q.depends_on_question_ids.some((depId) => {
        const dep = mapPass.get(depId) ?? byId.get(depId);
        return dep ? dep.status !== "answered" : false;
      });

      if (hasUnresolvedPrereq) {
        if (q.status !== "blocked") {
          changed = true;
          return { ...q, status: "blocked" as const };
        }
        return q;
      }

      // Prerequisites satisfied: unblock if previously blocked and not marked unavailable
      if (q.status === "blocked" && !q.answer_unavailable) {
        changed = true;
        const nextStatus = q.answer_text.trim()
          ? q.validation_result?.recommended_status === "needs_review"
            ? ("needs_review" as const)
            : ("answered" as const)
          : ("pending" as const);
        return { ...q, status: nextStatus };
      }

      return q;
    });
    if (!changed) break;
  }

  return current;
}

export function computeClarificationsSummary(
  questions: ClarificationQuestion[],
): ClarificationsSummary {
  const total = questions.length;
  const answered = questions.filter((q) => q.status === "answered").length;
  const pending = questions.filter((q) => q.status === "pending").length;
  const needsReview = questions.filter(
    (q) => q.status === "needs_review",
  ).length;
  const blocked = questions.filter((q) => q.status === "blocked").length;

  const blockedFindingsSet = new Set<string>();
  for (const q of questions) {
    if (q.status !== "answered") {
      for (const fid of q.related_finding_ids) {
        blockedFindingsSet.add(fid);
      }
    }
  }

  const criticalUnresolved = questions.filter(
    (q) => q.is_critical && q.status !== "answered",
  ).length;

  return {
    total_questions: total,
    answered_questions: answered,
    pending_questions: pending,
    needs_review_questions: needsReview,
    blocked_questions: blocked,
    blocked_artwork_changes_count: blockedFindingsSet.size,
    critical_unresolved_count: criticalUnresolved,
    ready_for_next_stage:
      criticalUnresolved === 0 && pending === 0 && blocked === 0 && needsReview === 0,
  };
}

function openClarificationsDb(): Promise<IDBDatabase> {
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
      if (!db.objectStoreNames.contains(STORE_CLARIFICATIONS)) {
        db.createObjectStore(STORE_CLARIFICATIONS, { keyPath: "projectId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new AssetStorageError(
          "Could not open Clarifications storage (IndexedDB).",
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

export const clarificationsStorage = {
  async loadForProject(
    projectId: string,
    currentImpactId: string | null,
    currentImpactAnalyzedAt: string | null,
    impactOutdated: boolean,
  ): Promise<LoadedClarifications> {
    const db = await openClarificationsDb();
    try {
      const tx = db.transaction(STORE_CLARIFICATIONS, "readonly");
      const raw = await wrapRequest<StoredClarificationsState | undefined>(
        tx.objectStore(STORE_CLARIFICATIONS).get(projectId),
        "Failed to read clarifications from browser storage.",
      );
      await wrapTx(tx, "Failed to complete clarifications read.");

      if (!raw || raw.projectId !== projectId) {
        return { state: null, isOutdated: false };
      }

      const matchesImpact =
        Boolean(currentImpactId) &&
        !impactOutdated &&
        raw.sourceImpactId === currentImpactId &&
        raw.sourceImpactAnalyzedAt === currentImpactAnalyzedAt;

      const isOutdated = raw.status === "outdated" || !matchesImpact;
      return {
        state: isOutdated ? { ...raw, status: "outdated" } : raw,
        isOutdated,
      };
    } finally {
      db.close();
    }
  },

  async saveState(state: StoredClarificationsState): Promise<void> {
    const db = await openClarificationsDb();
    try {
      const recalculated = recalculateClarificationStatuses(state.questions);
      const nextState: StoredClarificationsState = {
        ...state,
        questions: recalculated,
        summary: computeClarificationsSummary(recalculated),
      };
      const tx = db.transaction(STORE_CLARIFICATIONS, "readwrite");
      tx.objectStore(STORE_CLARIFICATIONS).put(nextState);
      await wrapTx(tx, "Failed to save clarifications to browser storage.");
    } finally {
      db.close();
    }
  },

  async updateQuestions(
    projectId: string,
    updater: (questions: ClarificationQuestion[]) => ClarificationQuestion[],
  ): Promise<StoredClarificationsState | null> {
    const db = await openClarificationsDb();
    try {
      const tx = db.transaction(STORE_CLARIFICATIONS, "readwrite");
      const store = tx.objectStore(STORE_CLARIFICATIONS);
      const existing = await wrapRequest<StoredClarificationsState | undefined>(
        store.get(projectId),
        "Failed to load clarifications for update.",
      );

      if (!existing) {
        await wrapTx(tx, "Transaction finished.");
        return null;
      }

      const updatedRaw = updater(existing.questions);
      const recalculated = recalculateClarificationStatuses(updatedRaw);
      const next: StoredClarificationsState = {
        ...existing,
        questions: recalculated,
        summary: computeClarificationsSummary(recalculated),
      };
      store.put(next);
      await wrapTx(tx, "Failed to persist clarification update.");
      return next;
    } finally {
      db.close();
    }
  },

  async markOutdatedForProject(projectId: string): Promise<void> {
    const db = await openClarificationsDb();
    try {
      const tx = db.transaction(STORE_CLARIFICATIONS, "readwrite");
      const store = tx.objectStore(STORE_CLARIFICATIONS);
      const existing = await wrapRequest<StoredClarificationsState | undefined>(
        store.get(projectId),
        "Failed to load clarifications for invalidation.",
      );
      if (existing && existing.status !== "outdated") {
        store.put({ ...existing, status: "outdated" });
      }
      await wrapTx(tx, "Failed to mark clarifications outdated.");
    } finally {
      db.close();
    }
  },
};
