/**
 * Local IndexedDB + Bounded LRU In-Memory Binary Store for Uploaded Source Documents
 * Preserves full PDF / DOCX / PPTX / XLSX / image / media dataUrls locally across reloads
 * while capping JS heap usage so multi-MB binaries never pile up in RAM.
 */

import type { ChatAttachment, Workspace } from '../types';
import type { FloatingChatMessage } from './firebaseSync';

const DB_NAME = 'aether_local_files_v1';
const STORE_NAME = 'source_binaries';
const DB_VERSION = 1;

// Strict in-memory LRU bounds (~16MB chars max across at most 12 entries; larger blobs stream directly from IndexedDB)
const MAX_CACHE_ENTRIES = 12;
const MAX_CACHE_CHARS = 16_000_000;
const MAX_SINGLE_CACHED_CHARS = 6_000_000;

const memoryCache = new Map<string, string>();
const persistedInIdb = new Map<string, number>();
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
      tx.oncomplete = () => {
        persistedInIdb.set(sourceId, dataUrl.length);
        resolve();
      };
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function putMultipleSourceBinaries(
  entries: Array<[string, string]>,
  force: boolean = false
): Promise<void> {
  if (!entries.length) return;
  const toWrite: Array<[string, string]> = [];
  for (const [id, dataUrl] of entries) {
    if (!id || !dataUrl) continue;
    setMemoryCacheEntry(id, dataUrl);
    if (force || persistedInIdb.get(id) !== dataUrl.length) {
      toWrite.push([id, dataUrl]);
    }
  }
  if (!toWrite.length) return;

  const db = await openFileDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const [id, dataUrl] of toWrite) {
        store.put(dataUrl, id);
      }
      tx.oncomplete = () => {
        for (const [id, dataUrl] of toWrite) {
          persistedInIdb.set(id, dataUrl.length);
        }
        resolve();
      };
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
  persistedInIdb.delete(sourceId);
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

function collectAttachmentsEntries(
  attachments: Array<{ id?: string; dataUrl?: string }> | undefined,
  out: Array<[string, string]>
): void {
  if (!Array.isArray(attachments)) return;
  for (const att of attachments) {
    if (att?.id && typeof att.dataUrl === 'string' && att.dataUrl.length > 0) {
      out.push([att.id, att.dataUrl]);
    }
  }
}

export async function persistAllUploadedBinaries(
  workspaces: Workspace[],
  floatingMessages?: FloatingChatMessage[],
  floatingByWorkspace?: Record<string, FloatingChatMessage[]>,
  force: boolean = false
): Promise<void> {
  const entries: Array<[string, string]> = [];

  for (const ws of workspaces) {
    if (Array.isArray(ws.sources)) {
      for (const s of ws.sources) {
        if (!s.isExpired && s.id && typeof s.dataUrl === 'string' && s.dataUrl.length > 0) {
          entries.push([s.id, s.dataUrl]);
        }
      }
    }
    if (Array.isArray(ws.chatMessages)) {
      for (const msg of ws.chatMessages) {
        collectAttachmentsEntries(msg.attachments, entries);
      }
    }
    if (Array.isArray(ws.conversations)) {
      for (const conv of ws.conversations) {
        if (!Array.isArray(conv.messages)) continue;
        for (const msg of conv.messages) {
          collectAttachmentsEntries(msg.attachments, entries);
        }
      }
    }
  }

  if (Array.isArray(floatingMessages)) {
    for (const msg of floatingMessages) {
      collectAttachmentsEntries(msg.attachments, entries);
    }
  }
  if (floatingByWorkspace && typeof floatingByWorkspace === 'object') {
    for (const list of Object.values(floatingByWorkspace)) {
      if (!Array.isArray(list)) continue;
      for (const msg of list) {
        collectAttachmentsEntries(msg.attachments, entries);
      }
    }
  }

  if (entries.length > 0) {
    await putMultipleSourceBinaries(entries, force);
  }
}

export async function hydrateWorkspacesWithLocalBinaries(
  workspaces: Workspace[]
): Promise<{ workspaces: Workspace[]; changed: boolean }> {
  const missingIds = new Set<string>();

  for (const ws of workspaces) {
    if (Array.isArray(ws.sources)) {
      for (const s of ws.sources) {
        if (!s.isExpired && !s.dataUrl && s.id && (s.type === 'pdf' || Boolean(s.mimeType) || s.isImage)) {
          missingIds.add(s.id);
        }
      }
    }
    if (Array.isArray(ws.chatMessages)) {
      for (const msg of ws.chatMessages) {
        if (!Array.isArray(msg.attachments)) continue;
        for (const att of msg.attachments) {
          if (att?.id && !att.dataUrl) missingIds.add(att.id);
        }
      }
    }
    if (Array.isArray(ws.conversations)) {
      for (const conv of ws.conversations) {
        if (!Array.isArray(conv.messages)) continue;
        for (const msg of conv.messages) {
          if (!Array.isArray(msg.attachments)) continue;
          for (const att of msg.attachments) {
            if (att?.id && !att.dataUrl) missingIds.add(att.id);
          }
        }
      }
    }
  }

  if (missingIds.size === 0) {
    return { workspaces, changed: false };
  }

  const binMap = await getMultipleSourceBinaries(Array.from(missingIds));
  if (binMap.size === 0) {
    return { workspaces, changed: false };
  }

  const hydrateAttList = (atts: ChatAttachment[] | undefined): { list: ChatAttachment[] | undefined; changed: boolean } => {
    if (!Array.isArray(atts) || atts.length === 0) return { list: atts, changed: false };
    let localChanged = false;
    const next = atts.map((att) => {
      if (att?.id && !att.dataUrl) {
        const cached = binMap.get(att.id);
        if (cached) {
          localChanged = true;
          return { ...att, dataUrl: cached };
        }
      }
      return att;
    });
    return { list: localChanged ? next : atts, changed: localChanged };
  };

  let anyChanged = false;
  const nextWorkspaces = workspaces.map((ws) => {
    let wsChanged = false;

    let nextSources = ws.sources;
    if (Array.isArray(ws.sources) && ws.sources.length > 0) {
      let srcChanged = false;
      const mapped = ws.sources.map((s) => {
        if (!s.isExpired && !s.dataUrl && s.id) {
          const cached = binMap.get(s.id);
          if (cached) {
            srcChanged = true;
            return { ...s, dataUrl: cached };
          }
        }
        return s;
      });
      if (srcChanged) {
        nextSources = mapped;
        wsChanged = true;
      }
    }

    let nextChatMessages = ws.chatMessages;
    if (Array.isArray(ws.chatMessages) && ws.chatMessages.length > 0) {
      let cmChanged = false;
      const mapped = ws.chatMessages.map((msg) => {
        const h = hydrateAttList(msg.attachments);
        if (h.changed) {
          cmChanged = true;
          return { ...msg, attachments: h.list };
        }
        return msg;
      });
      if (cmChanged) {
        nextChatMessages = mapped;
        wsChanged = true;
      }
    }

    let nextConversations = ws.conversations;
    if (Array.isArray(ws.conversations) && ws.conversations.length > 0) {
      let convsChanged = false;
      const mapped = ws.conversations.map((conv) => {
        if (!Array.isArray(conv.messages) || conv.messages.length === 0) return conv;
        let msgsChanged = false;
        const mappedMsgs = conv.messages.map((msg) => {
          const h = hydrateAttList(msg.attachments);
          if (h.changed) {
            msgsChanged = true;
            return { ...msg, attachments: h.list };
          }
          return msg;
        });
        if (msgsChanged) {
          convsChanged = true;
          return { ...conv, messages: mappedMsgs };
        }
        return conv;
      });
      if (convsChanged) {
        nextConversations = mapped;
        wsChanged = true;
      }
    }

    if (!wsChanged) return ws;
    anyChanged = true;
    return {
      ...ws,
      sources: nextSources,
      chatMessages: nextChatMessages,
      conversations: nextConversations,
    };
  });

  return { workspaces: anyChanged ? nextWorkspaces : workspaces, changed: anyChanged };
}

export async function hydrateFloatingChatWithLocalBinaries(
  messages: FloatingChatMessage[],
  byWorkspace?: Record<string, FloatingChatMessage[]>
): Promise<{
  messages: FloatingChatMessage[];
  byWorkspace?: Record<string, FloatingChatMessage[]>;
  changed: boolean;
}> {
  const missingIds = new Set<string>();
  const scanList = (list: FloatingChatMessage[] | undefined) => {
    if (!Array.isArray(list)) return;
    for (const msg of list) {
      if (!Array.isArray(msg.attachments)) continue;
      for (const att of msg.attachments) {
        if (att?.id && !att.dataUrl) missingIds.add(att.id);
      }
    }
  };

  scanList(messages);
  if (byWorkspace && typeof byWorkspace === 'object') {
    for (const list of Object.values(byWorkspace)) {
      scanList(list);
    }
  }

  if (missingIds.size === 0) {
    return { messages, byWorkspace, changed: false };
  }

  const binMap = await getMultipleSourceBinaries(Array.from(missingIds));
  if (binMap.size === 0) {
    return { messages, byWorkspace, changed: false };
  }

  const hydrateList = (list: FloatingChatMessage[]): { list: FloatingChatMessage[]; changed: boolean } => {
    let listChanged = false;
    const mapped = list.map((msg) => {
      if (!Array.isArray(msg.attachments) || msg.attachments.length === 0) return msg;
      let attChanged = false;
      const nextAtts = msg.attachments.map((att) => {
        if (att?.id && !att.dataUrl) {
          const cached = binMap.get(att.id);
          if (cached) {
            attChanged = true;
            return { ...att, dataUrl: cached };
          }
        }
        return att;
      });
      if (attChanged) {
        listChanged = true;
        return { ...msg, attachments: nextAtts };
      }
      return msg;
    });
    return { list: listChanged ? mapped : list, changed: listChanged };
  };

  const hMessages = hydrateList(messages);
  let anyChanged = hMessages.changed;
  let nextByWs = byWorkspace;

  if (byWorkspace && typeof byWorkspace === 'object') {
    let mapChanged = false;
    const mappedObj: Record<string, FloatingChatMessage[]> = {};
    for (const [k, list] of Object.entries(byWorkspace)) {
      if (!Array.isArray(list)) continue;
      const h = hydrateList(list);
      mappedObj[k] = h.list;
      if (h.changed) mapChanged = true;
    }
    if (mapChanged) {
      nextByWs = mappedObj;
      anyChanged = true;
    }
  }

  return {
    messages: hMessages.list,
    byWorkspace: nextByWs,
    changed: anyChanged,
  };
}
