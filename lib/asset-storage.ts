import type {
  ChangeRequestPrimarySource,
  ProjectAssetType,
  ProjectInputsSnapshot,
  StoredChangeRequestState,
  StoredProjectAsset,
} from "@/lib/asset-types";

const DB_NAME = "packchange_ai_assets_db";
const DB_VERSION = 1;
const STORE_ASSETS = "project_assets";
const STORE_CHANGE_REQUESTS = "project_change_requests";

export class AssetStorageError extends Error {
  readonly causeError?: unknown;

  constructor(message: string, causeError?: unknown) {
    super(message);
    this.name = "AssetStorageError";
    this.causeError = causeError;
  }
}

export function buildAssetRecordId(
  projectId: string,
  assetType: ProjectAssetType,
): string {
  return `${projectId}::${assetType}`;
}

export function defaultChangeRequestState(
  projectId: string,
): StoredChangeRequestState {
  return {
    projectId,
    pastedText: "",
    primarySource: "text",
    updatedAt: null,
  };
}

export interface ProjectAssetStorage {
  getProjectInputs(projectId: string): Promise<ProjectInputsSnapshot>;
  saveAsset(
    asset: Omit<StoredProjectAsset, "id">,
  ): Promise<StoredProjectAsset>;
  deleteAsset(projectId: string, assetType: ProjectAssetType): Promise<void>;
  saveChangeRequestState(
    state: StoredChangeRequestState,
  ): Promise<StoredChangeRequestState>;
}

function assertIndexedDbAvailable(): IDBFactory {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    throw new AssetStorageError(
      "Browser file storage (IndexedDB) is unavailable in this environment.",
    );
  }
  return window.indexedDB;
}

function openAssetsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let factory: IDBFactory;
    try {
      factory = assertIndexedDbAvailable();
    } catch (err) {
      reject(err);
      return;
    }

    const request = factory.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        const assetStore = db.createObjectStore(STORE_ASSETS, {
          keyPath: "id",
        });
        assetStore.createIndex("by_projectId", "projectId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_CHANGE_REQUESTS)) {
        db.createObjectStore(STORE_CHANGE_REQUESTS, {
          keyPath: "projectId",
        });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new AssetStorageError(
          "Could not open local browser storage (IndexedDB).",
          request.error,
        ),
      );
    request.onblocked = () =>
      reject(
        new AssetStorageError(
          "Local file storage is blocked by another open tab. Close other tabs and retry.",
        ),
      );
  });
}

function wrapRequest<T>(req: IDBRequest<T>, errorMsg: string): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new AssetStorageError(errorMsg, req.error));
  });
}

function wrapTransaction(tx: IDBTransaction, errorMsg: string): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new AssetStorageError(errorMsg, tx.error));
    tx.onabort = () => reject(new AssetStorageError(errorMsg, tx.error));
  });
}

class IndexedDbAssetStorage implements ProjectAssetStorage {
  async getProjectInputs(projectId: string): Promise<ProjectInputsSnapshot> {
    const db = await openAssetsDb();
    try {
      const tx = db.transaction(
        [STORE_ASSETS, STORE_CHANGE_REQUESTS],
        "readonly",
      );
      const assetStore = tx.objectStore(STORE_ASSETS);
      const projectIndex = assetStore.index("by_projectId");
      const crStore = tx.objectStore(STORE_CHANGE_REQUESTS);

      const [rawAssets, rawCr] = await Promise.all([
        wrapRequest<StoredProjectAsset[]>(
          projectIndex.getAll(IDBKeyRange.only(projectId)),
          "Failed to load saved project files from browser storage.",
        ),
        wrapRequest<StoredChangeRequestState | undefined>(
          crStore.get(projectId),
          "Failed to load saved change request instructions.",
        ),
      ]);

      await wrapTransaction(tx, "Failed to complete storage read.");

      // Defensive isolation guard: filter strictly by projectId
      const scopedAssets = (rawAssets ?? []).filter(
        (item) => item.projectId === projectId,
      );

      return {
        artworkAsset:
          scopedAssets.find((a) => a.assetType === "artwork_pdf") ?? null,
        specificationAsset:
          scopedAssets.find((a) => a.assetType === "specification_file") ??
          null,
        changeRequestFile:
          scopedAssets.find((a) => a.assetType === "change_request_file") ??
          null,
        changeRequestState:
          rawCr && rawCr.projectId === projectId
            ? rawCr
            : defaultChangeRequestState(projectId),
      };
    } finally {
      db.close();
    }
  }

  async saveAsset(
    asset: Omit<StoredProjectAsset, "id">,
  ): Promise<StoredProjectAsset> {
    const record: StoredProjectAsset = {
      ...asset,
      id: buildAssetRecordId(asset.projectId, asset.assetType),
    };

    const db = await openAssetsDb();
    try {
      const tx = db.transaction(STORE_ASSETS, "readwrite");
      const store = tx.objectStore(STORE_ASSETS);
      store.put(record);
      await wrapTransaction(
        tx,
        `Failed to save "${asset.fileName}" to local browser storage.`,
      );
      return record;
    } finally {
      db.close();
    }
  }

  async deleteAsset(
    projectId: string,
    assetType: ProjectAssetType,
  ): Promise<void> {
    const id = buildAssetRecordId(projectId, assetType);
    const db = await openAssetsDb();
    try {
      const tx = db.transaction(STORE_ASSETS, "readwrite");
      tx.objectStore(STORE_ASSETS).delete(id);
      await wrapTransaction(
        tx,
        "Failed to remove file from local browser storage.",
      );
    } finally {
      db.close();
    }
  }

  async saveChangeRequestState(
    state: StoredChangeRequestState,
  ): Promise<StoredChangeRequestState> {
    const db = await openAssetsDb();
    try {
      const tx = db.transaction(STORE_CHANGE_REQUESTS, "readwrite");
      tx.objectStore(STORE_CHANGE_REQUESTS).put(state);
      await wrapTransaction(
        tx,
        "Failed to save change request instructions to local browser storage.",
      );
      return state;
    } finally {
      db.close();
    }
  }
}

export const assetStorage: ProjectAssetStorage = new IndexedDbAssetStorage();

export function isChangeRequestComplete(
  changeRequestFile: StoredProjectAsset | null,
  changeRequestState: StoredChangeRequestState,
): boolean {
  const source: ChangeRequestPrimarySource = changeRequestState.primarySource;
  if (source === "file") {
    return Boolean(changeRequestFile);
  }
  return changeRequestState.pastedText.trim().length > 0;
}
