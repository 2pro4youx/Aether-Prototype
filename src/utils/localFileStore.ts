/**
 * Local IndexedDB + In-Memory Binary Store for Uploaded Source Documents
 * Preserves full PDF / DOCX / PPTX / XLSX / image / media dataUrls locally across reloads
 * and prevents Firebase document-size stripping or localStorage 5MB quota limits from
 * ever removing viewable uploaded files from the Sources tab.
 */

const DB_NAME = 'aether_local_files_v1';
const STORE_NAME = 'source_binaries';
const DB_VERSION = 1;

const memoryCache = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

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
  return memoryCache.get(sourceId);
}

export async function putSourceBinary(sourceId: string, dataUrl?: string): Promise<void> {
  if (!sourceId || !dataUrl) return;
  memoryCache.set(sourceId, dataUrl);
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
  const cached = memoryCache.get(sourceId);
  if (cached) return cached;

  const db = await openFileDb();
  if (!db) return undefined;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(sourceId);
      req.onsuccess = () => {
        const val = typeof req.result === 'string' ? req.result : undefined;
        if (val) memoryCache.set(sourceId, val);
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
    const cached = memoryCache.get(id);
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
                memoryCache.set(id, req.result);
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
  memoryCache.delete(sourceId);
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
