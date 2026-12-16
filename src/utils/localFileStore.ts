/**
 * Local IndexedDB + Bounded LRU In-Memory Binary Store for Uploaded Source Documents
 * Preserves full PDF / DOCX / PPTX / XLSX / image / media dataUrls locally across reloads
 * while capping JS heap usage so multi-MB binaries never pile up in RAM.
 */

const DB_NAME = 'aether_local_files_v1';
const STORE_NAME = 'source_binaries';
const DB_VERSION = 1;

// Strict in-memory LRU bounds (~16MB chars max across at most 12 entries; larger blobs stream directly from IndexedDB)
const MAX_CACHE_ENTRIES = 12;
const MAX_CACHE_CHARS = 16_000_000;
const MAX_SINGLE_CACHED_CHARS = 6_000_000;

const memoryCache = new Map<string, string>();
let memoryCacheChars = 0;
let dbPromise: Promise<IDBDatabase | null> | null = null;

function setMemoryCacheEntry(key: string, value: string): void {
  const existing = memoryCache.get(key);
  if (existing !== undefined) {
    memoryCacheChars -= existing.length;
    memoryCache.delete(key);
  }
  // Very large binaries (>6MB) stay in IndexedDB only instead of pinning JS heap
  if (value.length > MAX_SINGLE_CACHED_CHARS) return;

  memoryCache.set(key, value);
  memoryCacheChars += value.length;

  while (
    memoryCache.size > MAX_CACHE_ENTRIES ||
    (memoryCacheChars > MAX_CACHE_CHARS && memoryCache.size > 1)
  ) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldestVal = memoryCache.get(oldestKey);
    memoryCache.delete(oldestKey);
    if (oldestVal) memoryCacheChars = Math.max(0, memoryCacheChars - oldestVal.length);
  }
}

function getMemoryCacheEntry(key: string): string | undefined {
  const val = memoryCache.get(key);
  if (val === undefined) return undefined;
  // Refresh LRU recency
  memoryCache.delete(key);
  memoryCache.set(key, val);
  return val;
}

function deleteMemoryCacheEntry(key: string): void {
  const existing = memoryCache.get(key);
  if (existing !== undefined) {
    memoryCacheChars = Math.max(0, memoryCacheChars - existing.length);
    memoryCache.delete(key);
  }
}

export function clearSourceBinaryMemoryCache(): void {
  memoryCache.clear();
  memoryCacheChars = 0;
}

function openFileDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export function getCachedSourceBinarySync(sourceId: string): string | undefined {
  return getMemoryCacheEntry(sourceId);
}

export async function putSourceBinary(sourceId: string, dataUrl?: string): Promise<void> {
  if (!sourceId || !dataUrl) return;
  setMemoryCacheEntry(sourceId, dataUrl);
  const db = await openFileDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(dataUrl, sourceId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getSourceBinary(sourceId: string): Promise<string | undefined> {
  if (!sourceId) return undefined;
  const cached = getMemoryCacheEntry(sourceId);
  if (cached) return cached;

  const db = await openFileDb();
  if (!db) return undefined;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(sourceId);
      req.onsuccess = () => {
        const val = typeof req.result === 'string' ? req.result : undefined;
        if (val) setMemoryCacheEntry(sourceId, val);
        resolve(val);
      };
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function getMultipleSourceBinaries(
  sourceIds: string[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const missing: string[] = [];

  for (const id of sourceIds) {
    const cached = getMemoryCacheEntry(id);
    if (cached) {
      result.set(id, cached);
    } else if (id) {
      missing.push(id);
    }
  }

  if (missing.length === 0) return result;

  const db = await openFileDb();
  if (!db) return result;

  await Promise.all(
    missing.map(
      (id) =>
        new Promise<void>((resolve) => {
          try {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const req = tx.objectStore(STORE_NAME).get(id);
            req.onsuccess = () => {
              if (typeof req.result === 'string' && req.result) {
                setMemoryCacheEntry(id, req.result);
                result.set(id, req.result);
              }
              resolve();
            };
            req.onerror = () => resolve();
          } catch {
            resolve();
          }
        })
    )
  );

  return result;
}

export async function deleteSourceBinary(sourceId: string): Promise<void> {
  if (!sourceId) return;
  deleteMemoryCacheEntry(sourceId);
  const db = await openFileDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(sourceId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
