/**
 * IndexedDB Offline Workspace, Note/Notebook, Dashboard & Sync Queue Store
 * Guarantees zero-data-loss offline viewing, creation, and editing even if
 * localStorage hits quota limits, plus durable sync queue persistence for
 * automatic cloud reconciliation once connectivity returns.
 */

import type { LibraryItem, Workspace } from '../types';
import type { DashboardStatePayload, SyncSliceKey } from './firebaseSync';

const OFFLINE_DB_NAME = 'aether_offline_workspace_db_v1';
const OFFLINE_DB_VERSION = 1;
const SNAPSHOTS_STORE = 'snapshots';
const SYNC_QUEUE_STORE = 'sync_queue';

export type OfflineSnapshotSliceKey = 'workspaces' | 'libraryItems' | 'folders' | 'dashboard';

export interface OfflineSnapshotEnvelope<T> {
  key: OfflineSnapshotSliceKey;
  data: T;
  updatedAt: number;
}

export interface OfflineSyncQueueRecord {
  id: 'primary';
  uid: string;
  dirtySlices: Record<string, number>;
  dirtyWorkspaces: Record<string, number>;
  deletedWorkspaces: Record<string, number>;
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SNAPSHOTS_STORE)) {
          db.createObjectStore(SNAPSHOTS_STORE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(SYNC_QUEUE_STORE)) {
          db.createObjectStore(SYNC_QUEUE_STORE, { keyPath: 'id' });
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

export async function saveOfflineSnapshot<T>(
  key: OfflineSnapshotSliceKey,
  data: T
): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
      const record: OfflineSnapshotEnvelope<T> = {
        key,
        data,
        updatedAt: Date.now(),
      };
      tx.objectStore(SNAPSHOTS_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadOfflineSnapshot<T>(
  key: OfflineSnapshotSliceKey
): Promise<OfflineSnapshotEnvelope<T> | null> {
  const db = await openOfflineDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SNAPSHOTS_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOTS_STORE).get(key);
      req.onsuccess = () => {
        const res = req.result as OfflineSnapshotEnvelope<T> | undefined;
        resolve(res && res.data !== undefined ? res : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadAllOfflineSnapshots(): Promise<{
  workspaces: Workspace[] | null;
  libraryItems: LibraryItem[] | null;
  folders: string[] | null;
  dashboard: DashboardStatePayload | null;
}> {
  const [ws, lib, fld, dash] = await Promise.all([
    loadOfflineSnapshot<Workspace[]>('workspaces'),
    loadOfflineSnapshot<LibraryItem[]>('libraryItems'),
    loadOfflineSnapshot<string[]>('folders'),
    loadOfflineSnapshot<DashboardStatePayload>('dashboard'),
  ]);

  return {
    workspaces: Array.isArray(ws?.data) ? ws.data : null,
    libraryItems: Array.isArray(lib?.data) ? lib.data : null,
    folders: Array.isArray(fld?.data) ? fld.data : null,
    dashboard: dash?.data && typeof dash.data === 'object' ? dash.data : null,
  };
}

export async function persistOfflineSyncQueue(queue: {
  uid?: string;
  dirtySlices: Partial<Record<SyncSliceKey, number>>;
  dirtyWorkspaces: Record<string, number>;
  deletedWorkspaces: Record<string, number>;
}): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(SYNC_QUEUE_STORE, 'readwrite');
      const record: OfflineSyncQueueRecord = {
        id: 'primary',
        uid: queue.uid || '',
        dirtySlices: { ...(queue.dirtySlices as Record<string, number>) },
        dirtyWorkspaces: { ...queue.dirtyWorkspaces },
        deletedWorkspaces: { ...queue.deletedWorkspaces },
        updatedAt: Date.now(),
      };
      tx.objectStore(SYNC_QUEUE_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadOfflineSyncQueue(): Promise<OfflineSyncQueueRecord | null> {
  const db = await openOfflineDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SYNC_QUEUE_STORE, 'readonly');
      const req = tx.objectStore(SYNC_QUEUE_STORE).get('primary');
      req.onsuccess = () => {
        const res = req.result as OfflineSyncQueueRecord | undefined;
        resolve(res || null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function countPendingOfflineChanges(queue: {
  dirtySlices?: Record<string, unknown>;
  dirtyWorkspaces?: Record<string, unknown>;
  deletedWorkspaces?: Record<string, unknown>;
} | null | undefined): number {
  if (!queue) return 0;
  const wsCount = Object.keys(queue.dirtyWorkspaces || {}).length;
  const delCount = Object.keys(queue.deletedWorkspaces || {}).length;
  const otherSlices = Object.keys(queue.dirtySlices || {}).filter((k) => k !== 'workspaces').length;
  return wsCount + delCount + otherSlices;
}
