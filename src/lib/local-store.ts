const DB_NAME = "reelhouse-local-v1";
const FILES_STORE = "files";
const CACHE_STORE = "cache";
const MEDIA_EXTENSIONS = ["mp4", "webm", "mkv", "mov", "m4v", "ogv", "jpg", "jpeg", "png", "webp", "vtt", "srt"];

interface StoredFile {
  id: string;
  path: string;
  file: File;
}

function requestResult<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Lokale opslag is niet beschikbaar"));
  });
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("Deze browser ondersteunt geen IndexedDB"));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(FILES_STORE)) db.createObjectStore(FILES_STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(CACHE_STORE)) db.createObjectStore(CACHE_STORE, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Lokale opslag openen is mislukt"));
    request.onblocked = () => reject(new Error("Sluit andere Streamify-tabbladen en probeer opnieuw"));
  });
}

function transactionDone(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Lokale opslag bijwerken is mislukt"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Lokale opslag bijwerken is afgebroken"));
  });
}

const pathOf = (file: File) => (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
const extensionOf = (file: File) => file.name.split(".").pop()?.toLowerCase() ?? "";

export function isLibraryAsset(file: File) {
  return MEDIA_EXTENSIONS.includes(extensionOf(file));
}

/** Store local File blobs only in this browser. Nothing is sent to a media server. */
export async function replaceStoredLibrary(files: File[]) {
  const assets = files.filter(isLibraryAsset);
  const db = await openDatabase();
  try {
    const transaction = db.transaction(FILES_STORE, "readwrite");
    const store = transaction.objectStore(FILES_STORE);
    store.clear();
    for (const file of assets) {
      const path = pathOf(file);
      const record: StoredFile = { id: path, path, file };
      store.put(record);
    }
    await transactionDone(transaction);
    void navigator.storage?.persist().catch(() => false);
  } finally {
    db.close();
  }
  return assets.length;
}

export async function loadStoredLibrary() {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(FILES_STORE, "readonly");
    const records = await requestResult(transaction.objectStore(FILES_STORE).getAll() as IDBRequest<StoredFile[]>);
    return records.map((record) => {
      const file = record.file instanceof File
        ? record.file
        : new File([record.file], record.path.split("/").pop() ?? record.id, { lastModified: Date.now() });
      if (record.path && record.path !== file.name) {
        Object.defineProperty(file, "webkitRelativePath", { value: record.path, configurable: true });
      }
      return file;
    });
  } finally {
    db.close();
  }
}

export async function clearStoredLibrary() {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(FILES_STORE, "readwrite");
    transaction.objectStore(FILES_STORE).clear();
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}

export async function readLocalCache<T>(key: string): Promise<T | null> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(CACHE_STORE, "readonly");
    const record = await requestResult(transaction.objectStore(CACHE_STORE).get(key)) as { key: string; value: T } | undefined;
    return record?.value ?? null;
  } finally {
    db.close();
  }
}

export async function writeLocalCache<T>(key: string, value: T) {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(CACHE_STORE, "readwrite");
    transaction.objectStore(CACHE_STORE).put({ key, value });
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}

export async function clearLocalCache() {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(CACHE_STORE, "readwrite");
    transaction.objectStore(CACHE_STORE).clear();
    await transactionDone(transaction);
  } finally {
    db.close();
  }
  if ("caches" in window) {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.toLowerCase().startsWith("reelhouse")).map((name) => caches.delete(name)));
  }
}

export async function removeLocalCache(key: string) {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(CACHE_STORE, "readwrite");
    transaction.objectStore(CACHE_STORE).delete(key);
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}

export interface StorageInfo {
  usage: number;
  quota: number;
  persisted: boolean;
}

export async function getStorageInfo(): Promise<StorageInfo> {
  if (!navigator.storage?.estimate) return { usage: 0, quota: 0, persisted: false };
  const [estimate, persisted] = await Promise.all([
    navigator.storage.estimate(),
    navigator.storage.persisted?.() ?? Promise.resolve(false),
  ]);
  return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0, persisted };
}
