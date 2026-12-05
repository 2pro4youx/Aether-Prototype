import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getFirebaseConfig, isFirebaseConfigured } from './firebaseConfig';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AuditLog,
  CalendarEventEntry,
  ColorPaletteId,
  CursorStyleId,
  CustomPaletteConfig,
  DashboardCardInstance,
  ExamScheduleEntry,
  LibraryItem,
  PlannerEntry,
  SyllabusCourse,
  TaskItem,
  TimetableSlot,
  Workspace,
} from '../types';
import type { LearnedMemoryItem } from './personalization';

export interface FloatingChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  attachments?: Array<{
    id: string;
    name: string;
    type: string;
    size: number;
    sizeFormatted: string;
    isImage: boolean;
    dataUrl?: string;
    textContent?: string;
  }>;
  savedOneNotePages?: Array<{
    notebookId: string;
    sectionId: string;
    pageId: string;
    notebookName: string;
    sectionName: string;
    pageTitle: string;
    blockCount: number;
  }>;
  pendingOneNoteSpecs?: Array<{
    title: string;
    sectionName?: string;
    markdown: string;
    sourceHint?: string;
    includeSourceBanner?: boolean;
    mode?: 'create' | 'append';
  }>;
  replyTo?: {
    id: string;
    role: 'user' | 'assistant';
    excerpt: string;
    fullContent?: string;
  };
}

export type AppStateKey = 'dashboard' | 'analytics' | 'preferences' | 'floatingChat';

export interface DashboardStatePayload {
  cards: DashboardCardInstance[];
  tasks: TaskItem[];
  planners: PlannerEntry[];
  syllabusCourses: SyllabusCourse[];
  examSchedules: ExamScheduleEntry[];
  timetableSlots: TimetableSlot[];
  localCalendarEvents: CalendarEventEntry[];
}

export interface AnalyticsStatePayload {
  dailyStudySeconds: Record<string, number>;
  workspaceSeconds: Record<string, number>;
  workspaceInteractions: Record<string, number>;
  auditLogs: AuditLog[];
  folders: string[];
  libraryItems: LibraryItem[];
  activeWorkspaceId: string;
}

export interface CloudSyncMeta {
  updatedAtMs: number;
  deviceId: string;
  revision: number;
  isBackupImport?: boolean;
}

export interface PreferencesStatePayload {
  darkMode: boolean;
  activePaletteId: ColorPaletteId;
  customPaletteConfig: CustomPaletteConfig;
  selectedModel: string;
  enableThinking: boolean;
  cursorStyle: CursorStyleId;
  cursorColorAdapter: number;
  smoothScroll: boolean;
  glowMultiplier: number;
  canvasQuality?: string;
  geminiApiKey?: string;
  customUserName?: string;
  geminiMemoryLevel?: number;
  geminiLearnedMemories?: LearnedMemoryItem[];
  geminiCustomInstructions?: string;
  syncMeta?: CloudSyncMeta;
}

export interface FloatingChatStatePayload {
  messages: FloatingChatMessage[];
}

export interface LoadedCloudState {
  hasCloudData: boolean;
  workspaces: Workspace[];
  dashboard?: DashboardStatePayload;
  analytics?: AnalyticsStatePayload;
  preferences?: PreferencesStatePayload;
  floatingChat?: FloatingChatStatePayload;
  knownWorkspaceIds: Set<string>;
  knownStateKeys: Set<AppStateKey>;
  cloudLatestUpdatedAtMs: number;
  cloudSyncMeta?: CloudSyncMeta;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function utf8ByteLength(str: string): number {
  if (textEncoder) {
    return textEncoder.encode(str).length;
  }
  return str.length * 2;
}

/**
 * Deterministic key-sorted JSON serializer.
 * Firestore returns map fields in lexicographical key order whereas JS objects use insertion order.
 * Canonicalizing keys guarantees write hashes match server snapshot echoes identically, preventing
 * false-positive remote rollbacks and redundant write loops.
 */
export function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  const t = typeof value;
  if (t === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  if (t === 'boolean' || t === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      parts.push(item === undefined ? 'null' : stableStringify(item));
    }
    return `[${parts.join(',')}]`;
  }
  if (t === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    const parts: string[] = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = obj[k];
      if (v !== undefined) {
        parts.push(`${JSON.stringify(k)}:${stableStringify(v)}`);
      }
    }
    return `{${parts.join(',')}}`;
  }
  return 'null';
}

const LEGACY_QUOTA_COOLDOWN_STORAGE_KEY = 'aether_firestore_quota_paused_until_v1';
const DEFAULT_QUOTA_COOLDOWN_MS = 15 * 60 * 1000;
let memoryQuotaPausedUntil = 0;

// Clear any legacy cross-reload cooldown so every app start/reload attempts fresh auto-sync
try {
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.removeItem(LEGACY_QUOTA_COOLDOWN_STORAGE_KEY);
  }
} catch {
  // ignore sessionStorage errors
}

function extractRawErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown sync error');
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed?.error) return String(parsed.error);
  } catch {
    // Plain error string
  }
  return raw;
}

export function isQuotaExceededError(err: unknown): boolean {
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  if (code.includes('resource-exhausted')) return true;
  const msg = extractRawErrorMessage(err).toLowerCase();
  return (
    msg.includes('quota exceeded') ||
    msg.includes('resource-exhausted') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota metric') ||
    msg.includes('free daily read units') ||
    msg.includes('free daily write units') ||
    msg.includes('too many requests')
  );
}

const FIRESTORE_OP_TIMEOUT_MS = 15_000;

export function withFirestoreTimeout<T>(
  promise: Promise<T>,
  label: string,
  timeoutMs = FIRESTORE_OP_TIMEOUT_MS
): Promise<T> {
  if (!isFirebaseConfigured()) {
    return Promise.reject(
      new Error('Firebase cloud sync is not configured in this environment (missing Firebase project settings).')
    );
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `Cloud sync timed out (${label}) — check your internet connection and click Retry Sync.`
        )
      );
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export function isOfflineSyncError(err: unknown): boolean {
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  if (code.includes('unavailable') || code.includes('network-request-failed') || code.includes('deadline-exceeded')) {
    return true;
  }
  const msg = extractRawErrorMessage(err).toLowerCase();
  return (
    msg.includes('offline') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('deadline-exceeded') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('network-request-failed') ||
    msg.includes('failed to fetch')
  );
}

export function getQuotaUpgradeUrl(): string {
  const cfg = getFirebaseConfig();
  const projectId = cfg.projectId;
  const dbId = cfg.firestoreDatabaseId || '(default)';
  if (!projectId) {
    return 'https://console.firebase.google.com/';
  }
  return `https://console.firebase.google.com/project/${encodeURIComponent(
    projectId
  )}/firestore/databases/${encodeURIComponent(dbId)}/data?openUpgradeDialog=true`;
}

export function getSyncQuotaPausedUntil(): number {
  return memoryQuotaPausedUntil;
}

export function isSyncQuotaPaused(): boolean {
  return Date.now() < memoryQuotaPausedUntil;
}

export function markSyncQuotaExceeded(cooldownMs = DEFAULT_QUOTA_COOLDOWN_MS): number {
  const until = Date.now() + cooldownMs;
  memoryQuotaPausedUntil = until;
  return until;
}

export function clearSyncQuotaPause(): void {
  memoryQuotaPausedUntil = 0;
}

export function formatCloudSyncError(err: unknown): string {
  if (isQuotaExceededError(err)) {
    return 'Firestore daily free-tier quota exceeded. Changes remain saved locally; cloud auto-sync is paused and quota resets tomorrow.';
  }
  if (isOfflineSyncError(err)) {
    const rawMsg = extractRawErrorMessage(err).toLowerCase();
    if (rawMsg.includes('timed out') || rawMsg.includes('timeout')) {
      return 'Cloud sync timed out — changes are saved locally. Check your network and click Retry Sync.';
    }
    return 'Device appears offline — changes are saved locally and will auto-sync when reconnected.';
  }
  const raw = err instanceof Error ? err.message : String(err || 'Unknown sync error');
  try {
    const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
    if (parsed?.error) {
      if (parsed.error.includes('permission-denied') || parsed.error.includes('Missing or insufficient permissions')) {
        return `Firestore permission denied on ${parsed.path || 'user data'}.`;
      }
      if (parsed.error.toLowerCase().includes('offline')) {
        return 'Device appears offline — changes are saved locally and will auto-sync when reconnected.';
      }
      return parsed.error;
    }
  } catch {
    // Plain error string
  }
  if (raw.toLowerCase().includes('offline')) {
    return 'Device appears offline — changes are saved locally and will auto-sync when reconnected.';
  }
  return raw.slice(0, 180);
}

export function sanitizeFirestoreId(raw: string, prefix = 'id'): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_\-]/g, '-')
    .slice(0, 120);
  if (cleaned && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${prefix}-${Date.now()}`;
}

export const GENERAL_SESSION_KEY = 'general_session';

export function migrateAnalyticsRecord(record: unknown): Record<string, number> {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return {};
  const result: Record<string, number> = {};
  for (const [rawKey, rawVal] of Object.entries(record as Record<string, unknown>)) {
    const num = typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : 0;
    const safeKey =
      rawKey === '__general__'
        ? GENERAL_SESSION_KEY
        : rawKey.startsWith('__') && rawKey.endsWith('__')
        ? rawKey.replace(/^_+/, '').replace(/_+$/, '') || 'field'
        : rawKey || 'empty_key';
    result[safeKey] = (result[safeKey] || 0) + num;
  }
  return result;
}

const NESTED_ARRAY_WRAPPER_KEY = '_fsNestedArray';

function sanitizeFirestoreObjectKey(key: string): string {
  if (!key) return 'empty_key';
  if (key === '__general__') return GENERAL_SESSION_KEY;
  if (key.startsWith('__') && key.endsWith('__')) {
    const trimmed = key.replace(/^_+/, '').replace(/_+$/, '');
    return trimmed || 'reserved_field';
  }
  return key;
}

export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        const safeKey = sanitizeFirestoreObjectKey(k);
        const sanitizedVal = stripUndefined(v);
        if (
          safeKey !== k &&
          typeof out[safeKey] === 'number' &&
          typeof sanitizedVal === 'number'
        ) {
          out[safeKey] = (out[safeKey] as number) + sanitizedVal;
        } else if (!(safeKey in out) || safeKey === k) {
          out[safeKey] = sanitizedVal;
        }
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Prepares arbitrary JS data for Firestore writes:
 * - Strips undefined properties (Firestore rejects undefined)
 * - Replaces non-finite numbers (NaN/Infinity) with null
 * - Sanitizes reserved __key__ field names
 * - Transparently wraps nested arrays (e.g. OneNote tableRows: string[][]) in { _fsNestedArray: [...] }
 *   because Firestore forbids direct arrays-inside-arrays.
 */
export function encodeForFirestore<T>(value: T, insideArray = false): T {
  if (value === undefined) return null as unknown as T;
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : null) as unknown as T;
  }
  if (Array.isArray(value)) {
    const encodedItems = value.map((item) =>
      encodeForFirestore(item === undefined ? null : item, true)
    );
    if (insideArray) {
      return { [NESTED_ARRAY_WRAPPER_KEY]: encodedItems } as unknown as T;
    }
    return encodedItems as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        const safeKey = sanitizeFirestoreObjectKey(k);
        const encodedVal = encodeForFirestore(v, false);
        if (
          safeKey !== k &&
          typeof out[safeKey] === 'number' &&
          typeof encodedVal === 'number'
        ) {
          out[safeKey] = (out[safeKey] as number) + encodedVal;
        } else if (!(safeKey in out) || safeKey === k) {
          out[safeKey] = encodedVal;
        }
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Symmetrically restores any Firestore-encoded nested arrays ({ _fsNestedArray: [...] })
 * back into native JS arrays (e.g. OneNote tableRows: string[][]).
 */
export function decodeFromFirestore<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => decodeFromFirestore(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (
      keys.length === 1 &&
      keys[0] === NESTED_ARRAY_WRAPPER_KEY &&
      Array.isArray(obj[NESTED_ARRAY_WRAPPER_KEY])
    ) {
      return decodeFromFirestore(obj[NESTED_ARRAY_WRAPPER_KEY]) as unknown as T;
    }
    const out: Record<string, unknown> = {};
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = obj[k];
      if (v !== undefined) {
        out[k] = decodeFromFirestore(v);
      }
    }
    return out as T;
  }
  return value;
}

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  const str = typeof val === 'string' ? val : fallback;
  return str.slice(0, maxLen);
}

function trimAttachmentDataUrls<T extends { dataUrl?: string }>(
  attachments: T[] | undefined,
  maxDataUrlLen: number
): T[] | undefined {
  if (!Array.isArray(attachments)) return attachments;
  return attachments.map((att) =>
    att?.dataUrl && att.dataUrl.length > maxDataUrlLen
      ? { ...att, dataUrl: undefined }
      : att
  );
}

export function serializeWorkspaceForFirestore(uid: string, ws: Workspace) {
  const safeId = sanitizeFirestoreId(ws.id, 'ws');
  const safeName = clampString(ws.name?.trim() || 'Untitled Workspace', 200, 'Untitled Workspace');
  const safeFolder = clampString(ws.folder?.trim() || 'Assorted Workspaces', 160, 'Assorted Workspaces');

  let sources = Array.isArray(ws.sources) ? encodeForFirestore(ws.sources).slice(0, 200) : [];
  let notebooks = Array.isArray(ws.notebooks) ? encodeForFirestore(ws.notebooks).slice(0, 50) : [];
  let conversations = Array.isArray(ws.conversations) ? encodeForFirestore(ws.conversations).slice(0, 100) : [];
  let chatMessages = Array.isArray(ws.chatMessages) ? encodeForFirestore(ws.chatMessages).slice(-300) : [];

  const buildPayload = () => {
    const base: Record<string, unknown> = {
      uid,
      id: safeId,
      name: safeName,
      folder: safeFolder,
      mode: ws.mode === 'onenote-only' ? 'onenote-only' : 'full',
      isClosed: Boolean(ws.isClosed),
      sources,
      notebooks,
      conversations,
      chatMessages,
    };

    if (typeof ws.description === 'string') {
      base.description = clampString(ws.description, 1000);
    }
    if (typeof ws.color === 'string' && ws.color.length > 0) {
      base.color = clampString(ws.color, 64);
    }
    if (typeof ws.lastOpenedAt === 'string' && ws.lastOpenedAt.length > 0) {
      base.lastOpenedAt = clampString(ws.lastOpenedAt, 64);
    }
    if (typeof ws.createdAt === 'string' && ws.createdAt.length > 0) {
      base.createdAtLabel = clampString(ws.createdAt, 64);
    }
    if (typeof ws.updatedAt === 'string' && ws.updatedAt.length > 0) {
      base.updatedAtLabel = clampString(ws.updatedAt, 64);
    }
    return base;
  };

  let payload = buildPayload();
  // Stage 1: Trim large inline binary dataUrl blobs when approaching Firestore's 1 MiB document limit
  if (utf8ByteLength(JSON.stringify(payload)) > 800_000) {
    sources = stripUndefined(
      sources.map((s) =>
        s.dataUrl && s.dataUrl.length > 50_000 ? { ...s, dataUrl: undefined } : s
      )
    );
    chatMessages = stripUndefined(
      chatMessages.map((msg) => ({
        ...msg,
        attachments: trimAttachmentDataUrls(msg.attachments, 35_000),
      }))
    );
    conversations = stripUndefined(
      conversations.map((conv) => ({
        ...conv,
        messages: (conv.messages || []).map((msg) => ({
          ...msg,
          attachments: trimAttachmentDataUrls(msg.attachments, 35_000),
        })),
      }))
    );
    notebooks = stripUndefined(
      notebooks.map((nb) => ({
        ...nb,
        sections: (nb.sections || []).map((sec) => ({
          ...sec,
          pages: (sec.pages || []).map((page) => ({
            ...page,
            blocks: (page.blocks || []).map((b) => ({
              ...b,
              imageUrl: b.imageUrl && b.imageUrl.length > 100_000 ? undefined : b.imageUrl,
              sideImageUrl: b.sideImageUrl && b.sideImageUrl.length > 100_000 ? undefined : b.sideImageUrl,
            })),
          })),
        })),
      }))
    );
    payload = buildPayload();
  }

  // Stage 2: If many medium dataUrls still keep payload > 850KB, strip remaining base64 blobs
  if (utf8ByteLength(JSON.stringify(payload)) > 850_000) {
    sources = stripUndefined(
      sources.map((s) => (s.dataUrl ? { ...s, dataUrl: undefined } : s))
    );
    chatMessages = stripUndefined(
      chatMessages.map((msg) => ({
        ...msg,
        attachments: trimAttachmentDataUrls(msg.attachments, 0),
      }))
    );
    conversations = stripUndefined(
      conversations.map((conv) => ({
        ...conv,
        messages: (conv.messages || []).map((msg) => ({
          ...msg,
          attachments: trimAttachmentDataUrls(msg.attachments, 0),
        })),
      }))
    );
    notebooks = stripUndefined(
      notebooks.map((nb) => ({
        ...nb,
        sections: (nb.sections || []).map((sec) => ({
          ...sec,
          pages: (sec.pages || []).map((page) => ({
            ...page,
            blocks: (page.blocks || []).map((b) => ({
              ...b,
              imageUrl: b.imageUrl?.startsWith('data:') ? undefined : b.imageUrl,
              sideImageUrl: b.sideImageUrl?.startsWith('data:') ? undefined : b.sideImageUrl,
            })),
          })),
        })),
      }))
    );
    payload = buildPayload();
  }

  // Stage 3: If pure text/history still exceeds 880KB, clamp verbose source fullContent & oldest messages
  if (utf8ByteLength(JSON.stringify(payload)) > 880_000) {
    sources = stripUndefined(
      sources.map((s) => ({
        ...s,
        fullContent: typeof s.fullContent === 'string' ? s.fullContent.slice(0, 12_000) : s.fullContent,
      }))
    );
    chatMessages = chatMessages.slice(-120);
    conversations = conversations.slice(0, 50).map((conv) => ({
      ...conv,
      messages: (conv.messages || []).slice(-80),
    }));
    payload = buildPayload();
  }

  return { safeId, payload: encodeForFirestore(payload) };
}

export function deserializeWorkspaceFromFirestore(data: Record<string, unknown>): Workspace {
  const decoded = decodeFromFirestore(data);
  return {
    id: String(decoded.id || ''),
    name: String(decoded.name || 'Untitled Workspace'),
    description: typeof decoded.description === 'string' ? decoded.description : undefined,
    folder: String(decoded.folder || 'Assorted Workspaces'),
    mode: decoded.mode === 'onenote-only' ? 'onenote-only' : 'full',
    color: typeof decoded.color === 'string' ? decoded.color : undefined,
    isClosed: Boolean(decoded.isClosed),
    lastOpenedAt: typeof decoded.lastOpenedAt === 'string' ? decoded.lastOpenedAt : undefined,
    createdAt: typeof decoded.createdAtLabel === 'string' ? decoded.createdAtLabel : 'Just now',
    updatedAt: typeof decoded.updatedAtLabel === 'string' ? decoded.updatedAtLabel : 'Just now',
    sources: Array.isArray(decoded.sources) ? (decoded.sources as Workspace['sources']) : [],
    notebooks: Array.isArray(decoded.notebooks) ? (decoded.notebooks as Workspace['notebooks']) : [],
    conversations: Array.isArray(decoded.conversations) ? (decoded.conversations as Workspace['conversations']) : [],
    chatMessages: Array.isArray(decoded.chatMessages) ? (decoded.chatMessages as Workspace['chatMessages']) : [],
  };
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const email = clampString(user.email || `${user.uid}@gmail.com`, 320);
  const displayName = clampString(user.displayName || email.split('@')[0] || 'Aether Learner', 160);
  const photoURL = user.photoURL ? clampString(user.photoURL, 1000) : undefined;

  let existingSnap;
  try {
    existingSnap = await withFirestoreTimeout(getDoc(userRef), 'read profile');
  } catch (error) {
    if (isQuotaExceededError(error)) markSyncQuotaExceeded();
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existingSnap.exists()) {
    const profileCreate: Record<string, unknown> = {
      uid: user.uid,
      email,
      displayName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoURL) {
      profileCreate.photoURL = photoURL;
    }
    try {
      await withFirestoreTimeout(setDoc(userRef, profileCreate), 'create profile');
    } catch (error) {
      if (isQuotaExceededError(error)) markSyncQuotaExceeded();
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    const existingData = existingSnap.data() as Record<string, unknown> | undefined;
    const needsProfileUpdate =
      existingData?.email !== email ||
      existingData?.displayName !== displayName ||
      (photoURL ? existingData?.photoURL !== photoURL : false);

    if (!needsProfileUpdate) {
      return;
    }

    const profileUpdate: Record<string, unknown> = {
      email,
      displayName,
      updatedAt: serverTimestamp(),
    };
    if (photoURL) {
      profileUpdate.photoURL = photoURL;
    }
    try {
      await withFirestoreTimeout(updateDoc(userRef, profileUpdate), 'update profile');
    } catch (error) {
      if (isQuotaExceededError(error)) markSyncQuotaExceeded();
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function loadUserCloudData(
  user: User,
  writtenHashes?: Map<string, string>
): Promise<LoadedCloudState> {
  await ensureUserProfile(user);

  const workspacesPath = `users/${user.uid}/workspaces`;
  const appStatePath = `users/${user.uid}/appState`;

  const wsQuery = query(
    collection(db, 'users', user.uid, 'workspaces'),
    where('uid', '==', user.uid)
  );
  const stateQuery = query(
    collection(db, 'users', user.uid, 'appState'),
    where('uid', '==', user.uid)
  );

  // Fetch workspaces and appState shards in parallel so cloud hydration is fast and bounded
  const [wsResult, stateResult] = await Promise.allSettled([
    withFirestoreTimeout(getDocs(wsQuery), 'load workspaces'),
    withFirestoreTimeout(getDocs(stateQuery), 'load app state'),
  ]);

  if (wsResult.status === 'rejected') {
    if (isQuotaExceededError(wsResult.reason)) markSyncQuotaExceeded();
    handleFirestoreError(wsResult.reason, OperationType.LIST, workspacesPath);
  }
  if (stateResult.status === 'rejected') {
    if (isQuotaExceededError(stateResult.reason)) markSyncQuotaExceeded();
    handleFirestoreError(stateResult.reason, OperationType.LIST, appStatePath);
  }

  const wsSnap = wsResult.value;
  const stateSnap = stateResult.value;

  const extractTimestampMs = (rawTs: unknown): number => {
    if (!rawTs) return 0;
    if (typeof rawTs === 'number' && Number.isFinite(rawTs)) return rawTs;
    if (typeof rawTs === 'object') {
      const obj = rawTs as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
      if (typeof obj.toMillis === 'function') {
        const ms = obj.toMillis();
        return Number.isFinite(ms) ? ms : 0;
      }
      if (typeof obj.seconds === 'number') {
        return obj.seconds * 1000 + Math.floor((obj.nanoseconds || 0) / 1_000_000);
      }
    }
    return 0;
  };

  let cloudLatestUpdatedAtMs = 0;
  const knownWorkspaceIds = new Set<string>();
  const workspaces: Workspace[] = [];
  wsSnap.forEach((docSnap) => {
    knownWorkspaceIds.add(docSnap.id);
    const rawData = docSnap.data() as Record<string, unknown>;
    const docTs = extractTimestampMs(rawData.updatedAt);
    if (docTs > cloudLatestUpdatedAtMs) {
      cloudLatestUpdatedAtMs = docTs;
    }
    const ws = deserializeWorkspaceFromFirestore(rawData);
    workspaces.push(ws);
    if (writtenHashes) {
      const { safeId, payload } = serializeWorkspaceForFirestore(user.uid, ws);
      writtenHashes.set(`ws:${safeId}`, stableStringify(payload));
    }
  });

  const knownStateKeys = new Set<AppStateKey>();
  let dashboard: DashboardStatePayload | undefined;
  let analytics: AnalyticsStatePayload | undefined;
  let preferences: PreferencesStatePayload | undefined;
  let floatingChat: FloatingChatStatePayload | undefined;
  let cloudSyncMeta: CloudSyncMeta | undefined;

  stateSnap.forEach((docSnap) => {
    const key = docSnap.id as AppStateKey;
    const raw = docSnap.data() as Record<string, unknown>;
    const docTs = extractTimestampMs(raw.updatedAt);
    if (docTs > cloudLatestUpdatedAtMs) {
      cloudLatestUpdatedAtMs = docTs;
    }
    const payload = decodeFromFirestore(stripUndefined((raw.payload || {}) as Record<string, unknown>));
    knownStateKeys.add(key);

    if (writtenHashes) {
      writtenHashes.set(`state:${key}`, stableStringify(encodeForFirestore(payload)));
    }

    if (key === 'dashboard') {
      dashboard = payload as unknown as DashboardStatePayload;
    } else if (key === 'analytics') {
      analytics = payload as unknown as AnalyticsStatePayload;
    } else if (key === 'preferences') {
      preferences = payload as unknown as PreferencesStatePayload;
      if (preferences?.syncMeta && typeof preferences.syncMeta.updatedAtMs === 'number') {
        cloudSyncMeta = preferences.syncMeta;
        if (preferences.syncMeta.updatedAtMs > cloudLatestUpdatedAtMs) {
          cloudLatestUpdatedAtMs = preferences.syncMeta.updatedAtMs;
        }
      }
    } else if (key === 'floatingChat') {
      floatingChat = payload as unknown as FloatingChatStatePayload;
    }
  });

  const hasCloudData = workspaces.length > 0 || knownStateKeys.size > 0;

  return {
    hasCloudData,
    workspaces,
    dashboard,
    analytics,
    preferences,
    floatingChat,
    knownWorkspaceIds,
    knownStateKeys,
    cloudLatestUpdatedAtMs,
    cloudSyncMeta,
  };
}

export async function upsertWorkspaceDoc(
  uid: string,
  ws: Workspace,
  knownWorkspaceIds: Set<string>,
  writtenHashes?: Map<string, string>,
  options?: { force?: boolean }
): Promise<void> {
  if (!options?.force && isSyncQuotaPaused()) {
    return;
  }

  const { safeId, payload } = serializeWorkspaceForFirestore(uid, ws);
  const hash = stableStringify(payload);
  if (!options?.force && writtenHashes && writtenHashes.get(`ws:${safeId}`) === hash) {
    return;
  }

  const path = `users/${uid}/workspaces/${safeId}`;
  const docRef = doc(db, 'users', uid, 'workspaces', safeId);
  const { uid: _u, id: _i, ...mutableFields } = payload;

  // Register hash optimistically BEFORE awaiting Firestore so server-confirmed onSnapshot echoes
  // arriving before the await continuation resumes are never mistaken for foreign remote mutations.
  const hadPrevHash = Boolean(writtenHashes?.has(`ws:${safeId}`));
  const prevHash = writtenHashes?.get(`ws:${safeId}`);
  const restoreHash = () => {
    if (!writtenHashes) return;
    if (hadPrevHash && prevHash !== undefined) {
      writtenHashes.set(`ws:${safeId}`, prevHash);
    } else {
      writtenHashes.delete(`ws:${safeId}`);
    }
  };
  if (writtenHashes) {
    writtenHashes.set(`ws:${safeId}`, hash);
  }

  if (knownWorkspaceIds.has(safeId)) {
    try {
      await withFirestoreTimeout(
        updateDoc(docRef, {
          ...mutableFields,
          updatedAt: serverTimestamp(),
        }),
        `update workspace ${safeId}`
      );
      return;
    } catch (error: unknown) {
      if (isQuotaExceededError(error)) {
        restoreHash();
        markSyncQuotaExceeded();
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      const code = (error as { code?: string })?.code;
      if (code !== 'not-found') {
        restoreHash();
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }

  try {
    await withFirestoreTimeout(
      setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      `save workspace ${safeId}`
    );
    knownWorkspaceIds.add(safeId);
  } catch (error: unknown) {
    if (isQuotaExceededError(error)) {
      restoreHash();
      markSyncQuotaExceeded();
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    const code = (error as { code?: string })?.code;
    // If doc already existed on server (stale knownWorkspaceIds from another session), setDoc hits update rule and rejects createdAt change; fallback cleanly to updateDoc
    if (code === 'permission-denied' || code === 'already-exists') {
      try {
        await withFirestoreTimeout(
          updateDoc(docRef, {
            ...mutableFields,
            updatedAt: serverTimestamp(),
          }),
          `update workspace ${safeId}`
        );
        knownWorkspaceIds.add(safeId);
        return;
      } catch (updateErr) {
        restoreHash();
        if (isQuotaExceededError(updateErr)) markSyncQuotaExceeded();
        handleFirestoreError(updateErr, OperationType.UPDATE, path);
      }
    }
    restoreHash();
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteWorkspaceDoc(
  uid: string,
  workspaceId: string,
  knownWorkspaceIds: Set<string>,
  writtenHashes?: Map<string, string>,
  options?: { force?: boolean }
): Promise<void> {
  if (!options?.force && isSyncQuotaPaused()) {
    return;
  }
  const safeId = sanitizeFirestoreId(workspaceId, 'ws');
  const path = `users/${uid}/workspaces/${safeId}`;
  try {
    await withFirestoreTimeout(
      deleteDoc(doc(db, 'users', uid, 'workspaces', safeId)),
      `delete workspace ${safeId}`
    );
    knownWorkspaceIds.delete(safeId);
    writtenHashes?.delete(`ws:${safeId}`);
  } catch (error) {
    if (isQuotaExceededError(error)) markSyncQuotaExceeded();
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertAppStateDoc(
  uid: string,
  stateKey: AppStateKey,
  rawPayload: unknown,
  knownStateKeys: Set<AppStateKey>,
  writtenHashes?: Map<string, string>,
  options?: { force?: boolean }
): Promise<void> {
  if (!options?.force && isSyncQuotaPaused()) {
    return;
  }

  let sanitizedPayload = encodeForFirestore(rawPayload) as Record<string, unknown>;
  let hash = stableStringify(sanitizedPayload);

  if (utf8ByteLength(hash) > 850_000) {
    if (stateKey === 'analytics' && Array.isArray(sanitizedPayload.auditLogs)) {
      sanitizedPayload = {
        ...sanitizedPayload,
        auditLogs: (sanitizedPayload.auditLogs as unknown[]).slice(0, 40),
      };
      hash = stableStringify(sanitizedPayload);
    } else if (stateKey === 'floatingChat' && Array.isArray(sanitizedPayload.messages)) {
      sanitizedPayload = {
        ...sanitizedPayload,
        messages: (sanitizedPayload.messages as unknown[]).slice(-60),
      };
      hash = stableStringify(sanitizedPayload);
    }
  }

  if (!options?.force && writtenHashes && writtenHashes.get(`state:${stateKey}`) === hash) {
    return;
  }

  const path = `users/${uid}/appState/${stateKey}`;
  const docRef = doc(db, 'users', uid, 'appState', stateKey);

  // Optimistically record hash before awaiting Firestore so onSnapshot echoes never loop back
  const hadPrevHash = Boolean(writtenHashes?.has(`state:${stateKey}`));
  const prevHash = writtenHashes?.get(`state:${stateKey}`);
  const restoreHash = () => {
    if (!writtenHashes) return;
    if (hadPrevHash && prevHash !== undefined) {
      writtenHashes.set(`state:${stateKey}`, prevHash);
    } else {
      writtenHashes.delete(`state:${stateKey}`);
    }
  };
  if (writtenHashes) {
    writtenHashes.set(`state:${stateKey}`, hash);
  }

  if (knownStateKeys.has(stateKey)) {
    try {
      await withFirestoreTimeout(
        updateDoc(docRef, {
          payload: sanitizedPayload,
          updatedAt: serverTimestamp(),
        }),
        `update ${stateKey}`
      );
      return;
    } catch (error: unknown) {
      if (isQuotaExceededError(error)) {
        restoreHash();
        markSyncQuotaExceeded();
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      const code = (error as { code?: string })?.code;
      if (code !== 'not-found') {
        restoreHash();
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }

  try {
    await withFirestoreTimeout(
      setDoc(docRef, {
        uid,
        stateKey,
        payload: sanitizedPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      `save ${stateKey}`
    );
    knownStateKeys.add(stateKey);
  } catch (error: unknown) {
    if (isQuotaExceededError(error)) {
      restoreHash();
      markSyncQuotaExceeded();
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    const code = (error as { code?: string })?.code;
    // Fallback to updateDoc if doc already existed on server despite stale knownStateKeys
    if (code === 'permission-denied' || code === 'already-exists') {
      try {
        await withFirestoreTimeout(
          updateDoc(docRef, {
            payload: sanitizedPayload,
            updatedAt: serverTimestamp(),
          }),
          `update ${stateKey}`
        );
        knownStateKeys.add(stateKey);
        return;
      } catch (updateErr) {
        restoreHash();
        if (isQuotaExceededError(updateErr)) markSyncQuotaExceeded();
        handleFirestoreError(updateErr, OperationType.UPDATE, path);
      }
    }
    restoreHash();
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToUserCloudData(
  uid: string,
  knownWorkspaceIds: Set<string>,
  knownStateKeys: Set<AppStateKey>,
  writtenHashes: Map<string, string>,
  callbacks: {
    onWorkspacesRemoteChange: (changedWorkspaces: Workspace[], deletedIds: Set<string>) => void;
    onDashboardRemoteChange: (data: DashboardStatePayload) => void;
    onAnalyticsRemoteChange: (data: AnalyticsStatePayload) => void;
    onPreferencesRemoteChange: (data: PreferencesStatePayload) => void;
    onFloatingChatRemoteChange: (data: FloatingChatStatePayload) => void;
    shouldAcceptRemoteSlice?: (slice: 'workspaces' | AppStateKey) => boolean;
    isWorkspaceLocallyBusy?: (workspaceId: string) => boolean;
    onDeferredRemoteSlice?: (slice: AppStateKey, payload: unknown) => void;
    onError?: (err: Error) => void;
  }
): Unsubscribe {
  const wsPath = `users/${uid}/workspaces`;
  const statePath = `users/${uid}/appState`;

  const wsQuery = query(
    collection(db, 'users', uid, 'workspaces'),
    where('uid', '==', uid)
  );
  let hasReceivedInitialWsSnapshot = false;
  const unsubWorkspaces = onSnapshot(
    wsQuery,
    (snapshot) => {
      // Ignore unconfirmed local writes and stale/incomplete local cache snapshots so multi-session
      // reconnects or offline caches never wipe live state or falsely mark workspaces deleted.
      if (snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return;

      const changedWorkspaces: Workspace[] = [];

      snapshot.forEach((docSnap) => {
        knownWorkspaceIds.add(docSnap.id);
        const ws = deserializeWorkspaceFromFirestore(docSnap.data() as Record<string, unknown>);
        const { safeId, payload } = serializeWorkspaceForFirestore(uid, ws);

        // Per-workspace concurrency guard: if THIS specific workspace has unsaved/in-flight local edits
        // in this session, protect the user's active typing while still applying updates to all OTHER workspaces!
        const isBusy =
          callbacks.isWorkspaceLocallyBusy
            ? callbacks.isWorkspaceLocallyBusy(ws.id) || callbacks.isWorkspaceLocallyBusy(safeId)
            : Boolean(callbacks.shouldAcceptRemoteSlice && !callbacks.shouldAcceptRemoteSlice('workspaces'));

        if (isBusy) {
          return;
        }

        const nextHash = stableStringify(payload);
        if (writtenHashes.get(`ws:${safeId}`) !== nextHash) {
          writtenHashes.set(`ws:${safeId}`, nextHash);
          changedWorkspaces.push(ws);
        }
      });

      // Only treat a workspace as remotely deleted when Firestore explicitly emits a 'removed'
      // docChange AFTER the initial server snapshot (never infer deletions by diffing knownWorkspaceIds,
      // which could falsely delete newly created or failed-to-sync local workspaces).
      const deletedIds = new Set<string>();
      if (hasReceivedInitialWsSnapshot) {
        for (const change of snapshot.docChanges()) {
          if (change.type === 'removed') {
            const removedDocId = change.doc.id;
            const removedData = change.doc.data() as Record<string, unknown> | undefined;
            const removedDataId = typeof removedData?.id === 'string' && removedData.id ? removedData.id : removedDocId;
            const isBusy = callbacks.isWorkspaceLocallyBusy
              ? callbacks.isWorkspaceLocallyBusy(removedDocId) || callbacks.isWorkspaceLocallyBusy(removedDataId)
              : Boolean(callbacks.shouldAcceptRemoteSlice && !callbacks.shouldAcceptRemoteSlice('workspaces'));
            if (isBusy) continue;
            knownWorkspaceIds.delete(removedDocId);
            knownWorkspaceIds.delete(removedDataId);
            writtenHashes.delete(`ws:${removedDocId}`);
            writtenHashes.delete(`ws:${removedDataId}`);
            deletedIds.add(removedDocId);
            deletedIds.add(removedDataId);
          }
        }
      }
      hasReceivedInitialWsSnapshot = true;

      if (changedWorkspaces.length > 0 || deletedIds.size > 0) {
        callbacks.onWorkspacesRemoteChange(changedWorkspaces, deletedIds);
      }
    },
    (error) => {
      if (isQuotaExceededError(error)) markSyncQuotaExceeded();
      try {
        handleFirestoreError(error, OperationType.LIST, wsPath);
      } catch (wrapped) {
        callbacks.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const stateQuery = query(
    collection(db, 'users', uid, 'appState'),
    where('uid', '==', uid)
  );
  const unsubState = onSnapshot(
    stateQuery,
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return;

      snapshot.forEach((docSnap) => {
        const key = docSnap.id as AppStateKey;
        knownStateKeys.add(key);

        const raw = docSnap.data() as Record<string, unknown>;
        const payload = decodeFromFirestore(stripUndefined((raw.payload || {}) as Record<string, unknown>));
        const nextHash = stableStringify(encodeForFirestore(payload));
        if (writtenHashes.get(`state:${key}`) === nextHash) {
          return;
        }

        // If this slice has unsaved/in-flight local edits, defer the remote payload instead of
        // either clobbering active work OR permanently dropping updates from other sessions.
        if (callbacks.shouldAcceptRemoteSlice && !callbacks.shouldAcceptRemoteSlice(key)) {
          callbacks.onDeferredRemoteSlice?.(key, payload);
          return;
        }

        writtenHashes.set(`state:${key}`, nextHash);

        if (key === 'dashboard') {
          callbacks.onDashboardRemoteChange(payload as unknown as DashboardStatePayload);
        } else if (key === 'analytics') {
          callbacks.onAnalyticsRemoteChange(payload as unknown as AnalyticsStatePayload);
        } else if (key === 'preferences') {
          callbacks.onPreferencesRemoteChange(payload as unknown as PreferencesStatePayload);
        } else if (key === 'floatingChat') {
          callbacks.onFloatingChatRemoteChange(payload as unknown as FloatingChatStatePayload);
        }
      });
    },
    (error) => {
      if (isQuotaExceededError(error)) markSyncQuotaExceeded();
      try {
        handleFirestoreError(error, OperationType.LIST, statePath);
      } catch (wrapped) {
        callbacks.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  return () => {
    unsubWorkspaces();
    unsubState();
  };
}
