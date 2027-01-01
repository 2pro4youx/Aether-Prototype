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
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  AuditLog,
  CalendarEventEntry,
  ColorPaletteId,
  CursorStyleId,
  CustomPaletteConfig,
  SavedCustomPalette,
  IconPackId,
  BackgroundTextureId,
  DashboardCardInstance,
  ExamScheduleEntry,
  LibraryItem,
  PlannerEntry,
  ScratchpadNote,
  BoardState,
  SyllabusCourse,
  TaskItem,
  TimetableSlot,
  Workspace,
} from '../types';
import type { LearnedMemoryItem } from './personalization';
import type { TimelineGraphViewState } from '../components/analytics/StudyTimelineGraph';

import type { EclipseProposedAction, EclipseReminder } from '../types';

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
    action?: 'created' | 'appended' | 'updated';
  }>;
  pendingOneNoteSpecs?: Array<{
    title: string;
    sectionName?: string;
    markdown: string;
    sourceHint?: string;
    includeSourceBanner?: boolean;
    mode?: 'create' | 'append' | 'update';
  }>;
  actionProposals?: EclipseProposedAction[];
  replyTo?: {
    id: string;
    role: 'user' | 'assistant';
    excerpt: string;
    fullContent?: string;
  };
}

export type AppStateKey = 'dashboard' | 'analytics' | 'preferences' | 'floatingChat';
export type SyncSliceKey = 'workspaces' | AppStateKey;

export interface DashboardStatePayload {
  cards: DashboardCardInstance[];
  tasks: TaskItem[];
  planners: PlannerEntry[];
  scratchpadNotes?: ScratchpadNote[];
  board?: BoardState;
  syllabusCourses: SyllabusCourse[];
  examSchedules: ExamScheduleEntry[];
  timetableSlots: TimetableSlot[];
  localCalendarEvents: CalendarEventEntry[];
}

export interface AnalyticsStatePayload {
  dailyStudySeconds: Record<string, number>;
  workspaceSeconds: Record<string, number>;
  studioSurfaceSeconds?: Record<string, number>;
  workspaceInteractions: Record<string, number>;
  auditLogs: AuditLog[];
  folders: string[];
  libraryItems: LibraryItem[];
  activeWorkspaceId: string;
  timelineGraphView?: TimelineGraphViewState;
  breakdownMode?: 'workspaces' | 'folders';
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
  savedCustomPalettes?: SavedCustomPalette[];
  customSolidPaletteConfig?: CustomPaletteConfig;
  savedCustomSolidPalettes?: SavedCustomPalette[];
  iconPack?: IconPackId;
  backgroundTexture?: BackgroundTextureId;
  selectedModel: string;
  enableThinking: boolean;
  cursorStyle: CursorStyleId;
  cursorColorAdapter: number;
  smoothScroll: boolean;
  glowMultiplier: number;
  disableSourceArchiving?: boolean;
  canvasQuality?: string;
  geminiApiKey?: string;
  customUserName?: string;
  geminiName?: string;
  eclipseName?: string;
  sharePersonalizationSettings?: boolean;
  geminiMemoryLevel?: number;
  geminiLearnedMemories?: LearnedMemoryItem[];
  geminiCustomInstructions?: string;
  eclipseMemoryLevel?: number;
  eclipseCustomInstructions?: string;
  syncMeta?: CloudSyncMeta;
}

export interface FloatingChatStatePayload {
  messages: FloatingChatMessage[];
  byWorkspace?: Record<string, FloatingChatMessage[]>;
  reminders?: EclipseReminder[];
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
  cloudUpdatedAtBySlice?: Partial<Record<AppStateKey, number>>;
  cloudUpdatedAtByWorkspaceId?: Record<string, number>;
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

const SDK_READ_TIMEOUT_MS = 8_000;
const SDK_WRITE_TIMEOUT_MS = 10_000;
const REST_READ_TIMEOUT_MS = 15_000;
const REST_WRITE_TIMEOUT_MS = 25_000;
const FIRESTORE_OP_TIMEOUT_MS = 15_000;

let preferRestTransport = false;

export function isUsingRestSyncTransport(): boolean {
  return preferRestTransport;
}

/**
 * Executes async tasks with bounded concurrency so large multi-workspace sync bursts
 * never saturate network sockets or push individual Firestore writes past their timeout.
 */
export async function runWithConcurrency<T>(
  tasks: Array<() => Promise<T>>,
  concurrency = 3
): Promise<T[]> {
  if (tasks.length === 0) return [];
  const limit = Math.max(1, Math.min(concurrency, tasks.length));
  const results = new Array<T>(tasks.length);
  let cursor = 0;

  const workers = Array.from({ length: limit }, async () => {
    while (cursor < tasks.length) {
      const idx = cursor++;
      results[idx] = await tasks[idx]();
    }
  });

  await Promise.all(workers);
  return results;
}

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
    msg.includes('failed to fetch') ||
    msg.includes('load failed')
  );
}

interface FirestoreRestError extends Error {
  code?: string;
  httpStatus?: number;
}

function makeFirestoreError(message: string, code?: string, httpStatus?: number): FirestoreRestError {
  const err = new Error(message) as FirestoreRestError;
  if (code) err.code = code;
  if (httpStatus !== undefined) err.httpStatus = httpStatus;
  return err;
}

function getFirestoreRestContext(): {
  projectId: string;
  dbId: string;
  baseUrl: string;
  docPrefix: string;
} {
  const cfg = getFirebaseConfig();
  if (!cfg.projectId) {
    throw makeFirestoreError('Firebase projectId is missing.', 'failed-precondition');
  }
  const dbId =
    cfg.firestoreDatabaseId && cfg.firestoreDatabaseId !== '(default)'
      ? cfg.firestoreDatabaseId
      : '(default)';
  const dbSegment = dbId === '(default)' ? '(default)' : encodeURIComponent(dbId);
  const projectSegment = encodeURIComponent(cfg.projectId);
  return {
    projectId: cfg.projectId,
    dbId,
    baseUrl: `https://firestore.googleapis.com/v1/projects/${projectSegment}/databases/${dbSegment}/documents`,
    docPrefix: `projects/${cfg.projectId}/databases/${dbId}/documents`,
  };
}

async function getAuthBearerToken(explicitUser?: User | null, forceRefresh = false): Promise<string> {
  const targetUser = explicitUser || auth.currentUser;
  if (!targetUser) {
    throw makeFirestoreError('Not signed in to Firebase Auth.', 'unauthenticated', 401);
  }
  if (!forceRefresh) {
    return targetUser.getIdToken(false);
  }
  try {
    return await Promise.race([
      targetUser.getIdToken(true),
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error('Token refresh timed out')), 6_000)
      ),
    ]);
  } catch {
    return targetUser.getIdToken(false);
  }
}

function toFirestoreRestValue(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined) {
    return { nullValue: null };
  }
  const t = typeof value;
  if (t === 'boolean') {
    return { booleanValue: value };
  }
  if (t === 'number') {
    if (!Number.isFinite(value)) return { nullValue: null };
    if (Number.isInteger(value) && Number.isSafeInteger(value)) {
      return { integerValue: String(value) };
    }
    return { doubleValue: value };
  }
  if (t === 'string') {
    return { stringValue: value };
  }
  if (Array.isArray(value)) {
    return {
      arrayValue: {
        values: value.map((item) => toFirestoreRestValue(item)),
      },
    };
  }
  if (t === 'object') {
    return {
      mapValue: {
        fields: toFirestoreRestFields(value as Record<string, unknown>),
      },
    };
  }
  return { nullValue: null };
}

function toFirestoreRestFields(obj: Record<string, unknown>): Record<string, Record<string, unknown>> {
  const fields: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = toFirestoreRestValue(v);
    }
  }
  return fields;
}

function fromFirestoreRestValue(fsVal: Record<string, unknown> | undefined): unknown {
  if (!fsVal || typeof fsVal !== 'object') return null;
  if ('nullValue' in fsVal) return null;
  if ('booleanValue' in fsVal) return Boolean(fsVal.booleanValue);
  if ('integerValue' in fsVal) {
    const n = Number(fsVal.integerValue);
    return Number.isFinite(n) ? n : 0;
  }
  if ('doubleValue' in fsVal) {
    const n = Number(fsVal.doubleValue);
    return Number.isFinite(n) ? n : 0;
  }
  if ('stringValue' in fsVal) return String(fsVal.stringValue ?? '');
  if ('timestampValue' in fsVal) return String(fsVal.timestampValue ?? '');
  if ('arrayValue' in fsVal) {
    const arr = fsVal.arrayValue as { values?: Array<Record<string, unknown>> } | undefined;
    if (!arr || !Array.isArray(arr.values)) return [];
    return arr.values.map((item) => fromFirestoreRestValue(item));
  }
  if ('mapValue' in fsVal) {
    const map = fsVal.mapValue as
      | { fields?: Record<string, Record<string, unknown>> }
      | undefined;
    return fromFirestoreRestFields(map?.fields);
  }
  return null;
}

function fromFirestoreRestFields(
  fields?: Record<string, Record<string, unknown>>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields || typeof fields !== 'object') return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreRestValue(v);
  }
  return out;
}

function mapRestStatusToCode(httpStatus: number, grpcStatus?: string): string {
  const s = (grpcStatus || '').toUpperCase();
  if (s === 'RESOURCE_EXHAUSTED' || httpStatus === 429) return 'resource-exhausted';
  if (s === 'PERMISSION_DENIED' || httpStatus === 403) return 'permission-denied';
  if (s === 'NOT_FOUND' || httpStatus === 404) return 'not-found';
  if (s === 'ALREADY_EXISTS' || httpStatus === 409) return 'already-exists';
  if (s === 'FAILED_PRECONDITION') return 'failed-precondition';
  if (s === 'UNAUTHENTICATED' || httpStatus === 401) return 'unauthenticated';
  if (s === 'DEADLINE_EXCEEDED' || httpStatus === 504) return 'deadline-exceeded';
  if (s === 'UNAVAILABLE' || httpStatus === 503 || httpStatus === 502) return 'unavailable';
  return s ? s.toLowerCase().replace(/_/g, '-') : 'unknown';
}

async function firestoreRestFetch<T>(
  url: string,
  init: { method: 'GET' | 'POST' | 'DELETE'; body?: unknown },
  opts: { label: string; timeoutMs: number; user?: User | null; keepalive?: boolean }
): Promise<T> {
  const attempt = async (forceRefreshToken: boolean): Promise<Response> => {
    const token = await getAuthBearerToken(opts.user, forceRefreshToken);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
      };
      let serializedBody: string | undefined;
      if (init.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        serializedBody = JSON.stringify(init.body);
      }
      const canUseKeepalive =
        Boolean(opts.keepalive) && (!serializedBody || utf8ByteLength(serializedBody) < 60_000);
      return await fetch(url, {
        method: init.method,
        headers,
        body: serializedBody,
        signal: controller.signal,
        ...(canUseKeepalive ? { keepalive: true } : {}),
      });
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        throw makeFirestoreError(
          `Cloud sync timed out (${opts.label}) — check your internet connection and click Retry Sync.`,
          'deadline-exceeded'
        );
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await attempt(false);
  if (res.status === 401) {
    res = await attempt(true);
  }

  if (!res.ok) {
    let errBody: { error?: { message?: string; status?: string } } | Array<{ error?: { message?: string; status?: string } }> | null = null;
    try {
      errBody = await res.json();
    } catch {
      errBody = null;
    }
    const errObj = Array.isArray(errBody) ? errBody[0]?.error : errBody?.error;
    const code = mapRestStatusToCode(res.status, errObj?.status);
    const message =
      errObj?.message || `Firestore REST ${opts.label} failed with HTTP ${res.status}`;
    throw makeFirestoreError(message, code, res.status);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

interface RestDocResult {
  exists: boolean;
  id: string;
  data: Record<string, unknown>;
  updateTimeMs: number;
}

async function restGetDocument(
  docPath: string,
  label: string,
  user?: User | null
): Promise<RestDocResult> {
  const { baseUrl } = getFirestoreRestContext();
  const id = docPath.split('/').pop() || '';
  try {
    const json = await firestoreRestFetch<{
      name?: string;
      fields?: Record<string, Record<string, unknown>>;
      updateTime?: string;
    }>(`${baseUrl}/${docPath}`, { method: 'GET' }, {
      label,
      timeoutMs: REST_READ_TIMEOUT_MS,
      user,
    });
    const updateTimeMs = json.updateTime ? Date.parse(json.updateTime) : 0;
    return {
      exists: true,
      id,
      data: fromFirestoreRestFields(json.fields),
      updateTimeMs: Number.isFinite(updateTimeMs) ? updateTimeMs : 0,
    };
  } catch (err) {
    if ((err as FirestoreRestError)?.code === 'not-found') {
      return { exists: false, id, data: {}, updateTimeMs: 0 };
    }
    throw err;
  }
}

async function restQueryCollectionByUid(
  parentDocPath: string,
  collectionId: string,
  uid: string,
  label: string,
  user?: User | null
): Promise<Array<{ id: string; data: Record<string, unknown>; updateTimeMs: number }>> {
  const { baseUrl } = getFirestoreRestContext();
  const rows = await firestoreRestFetch<
    Array<{
      document?: {
        name?: string;
        fields?: Record<string, Record<string, unknown>>;
        updateTime?: string;
      };
    }>
  >(
    `${baseUrl}/${parentDocPath}:runQuery`,
    {
      method: 'POST',
      body: {
        structuredQuery: {
          from: [{ collectionId }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'uid' },
              op: 'EQUAL',
              value: { stringValue: uid },
            },
          },
        },
      },
    },
    { label, timeoutMs: REST_READ_TIMEOUT_MS, user }
  );

  const docs: Array<{ id: string; data: Record<string, unknown>; updateTimeMs: number }> = [];
  if (!Array.isArray(rows)) return docs;
  for (const row of rows) {
    const docObj = row?.document;
    if (!docObj?.name) continue;
    const id = docObj.name.split('/').pop() || '';
    if (!id) continue;
    const parsedUpdateMs = docObj.updateTime ? Date.parse(docObj.updateTime) : 0;
    docs.push({
      id,
      data: fromFirestoreRestFields(docObj.fields),
      updateTimeMs: Number.isFinite(parsedUpdateMs) ? parsedUpdateMs : 0,
    });
  }
  return docs;
}

async function restCommitDocument(params: {
  docPath: string;
  fields: Record<string, unknown>;
  updateMaskPaths?: string[];
  serverTimestampFields: string[];
  existsPrecondition: boolean;
  label: string;
  user?: User | null;
  keepalive?: boolean;
}): Promise<void> {
  const { baseUrl, docPrefix } = getFirestoreRestContext();
  const writeEntry: Record<string, unknown> = {
    update: {
      name: `${docPrefix}/${params.docPath}`,
      fields: toFirestoreRestFields(params.fields),
    },
    updateTransforms: params.serverTimestampFields.map((fieldPath) => ({
      fieldPath,
      setToServerValue: 'REQUEST_TIME',
    })),
    currentDocument: {
      exists: params.existsPrecondition,
    },
  };
  if (params.updateMaskPaths) {
    writeEntry.updateMask = {
      fieldPaths: params.updateMaskPaths,
    };
  }
  await firestoreRestFetch(
    `${baseUrl}:commit`,
    {
      method: 'POST',
      body: { writes: [writeEntry] },
    },
    {
      label: params.label,
      timeoutMs: REST_WRITE_TIMEOUT_MS,
      user: params.user,
      keepalive: params.keepalive,
    }
  );
}

async function restDeleteDocument(
  docPath: string,
  label: string,
  user?: User | null,
  keepalive?: boolean
): Promise<void> {
  const { baseUrl } = getFirestoreRestContext();
  try {
    await firestoreRestFetch(
      `${baseUrl}/${docPath}`,
      { method: 'DELETE' },
      { label, timeoutMs: REST_WRITE_TIMEOUT_MS, user, keepalive }
    );
  } catch (err) {
    if ((err as FirestoreRestError)?.code === 'not-found') {
      return;
    }
    throw err;
  }
}

async function runWithRestFallback<T>(
  sdkOp: () => Promise<T>,
  restOp: () => Promise<T>
): Promise<T> {
  if (!isFirebaseConfigured()) {
    throw new Error(
      'Firebase cloud sync is not configured in this environment (missing Firebase project settings).'
    );
  }
  if (preferRestTransport) {
    return restOp();
  }
  try {
    return await sdkOp();
  } catch (sdkErr) {
    if (isQuotaExceededError(sdkErr) || !isOfflineSyncError(sdkErr)) {
      throw sdkErr;
    }
    // Firestore JS SDK transport stalled or timed out (common in sandboxed iframes/proxies):
    // immediately fall back to plain HTTPS Firestore REST API v1 and latch REST mode on success.
    const restResult = await restOp();
    preferRestTransport = true;
    return restResult;
  }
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
    const rawMsg = extractRawErrorMessage(err);
    const lowerMsg = rawMsg.toLowerCase();
    if (lowerMsg.includes('timed out') || lowerMsg.includes('timeout')) {
      const stepMatch = rawMsg.match(/timed out\s*\(([^)]+)\)/i);
      const stepLabel = stepMatch?.[1]?.trim();
      return stepLabel
        ? `Cloud sync timed out during ${stepLabel} — changes are saved locally. Check your network and click Retry Sync.`
        : 'Cloud sync timed out — changes are saved locally. Check your network and click Retry Sync.';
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
      mode: ws.mode === 'onenote-only' ? 'onenote-only' : ws.mode === 'ide-only' ? 'ide-only' : 'full',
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
    if (ws.ideProject && typeof ws.ideProject === 'object') {
      base.ideProject = encodeForFirestore(ws.ideProject);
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
    mode: decoded.mode === 'onenote-only' ? 'onenote-only' : decoded.mode === 'ide-only' ? 'ide-only' : 'full',
    color: typeof decoded.color === 'string' ? decoded.color : undefined,
    starred: Boolean(decoded.starred),
    isClosed: Boolean(decoded.isClosed),
    lastOpenedAt: typeof decoded.lastOpenedAt === 'string' ? decoded.lastOpenedAt : undefined,
    createdAt: typeof decoded.createdAtLabel === 'string' ? decoded.createdAtLabel : 'Just now',
    updatedAt: typeof decoded.updatedAtLabel === 'string' ? decoded.updatedAtLabel : 'Just now',
    sources: Array.isArray(decoded.sources) ? (decoded.sources as Workspace['sources']) : [],
    notebooks: Array.isArray(decoded.notebooks) ? (decoded.notebooks as Workspace['notebooks']) : [],
    conversations: Array.isArray(decoded.conversations) ? (decoded.conversations as Workspace['conversations']) : [],
    chatMessages: Array.isArray(decoded.chatMessages) ? (decoded.chatMessages as Workspace['chatMessages']) : [],
    ...(decoded.ideProject && typeof decoded.ideProject === 'object'
      ? { ideProject: decoded.ideProject as Workspace['ideProject'] }
      : {}),
  };
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const email = clampString(user.email || `${user.uid}@gmail.com`, 320);
  const displayName = clampString(user.displayName || email.split('@')[0] || 'Aether Learner', 160);
  const photoURL = user.photoURL ? clampString(user.photoURL, 1000) : undefined;

  let existing: { exists: boolean; data?: Record<string, unknown> };
  try {
    existing = await runWithRestFallback(
      async () => {
        const snap = await withFirestoreTimeout(
          getDoc(userRef),
          'read profile',
          SDK_READ_TIMEOUT_MS
        );
        return {
          exists: snap.exists(),
          data: snap.exists() ? (snap.data() as Record<string, unknown>) : undefined,
        };
      },
      async () => {
        const res = await restGetDocument(path, 'read profile', user);
        return {
          exists: res.exists,
          data: res.exists ? res.data : undefined,
        };
      }
    );
  } catch (error) {
    if (isQuotaExceededError(error)) markSyncQuotaExceeded();
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existing.exists) {
    const baseProfileFields: Record<string, unknown> = {
      uid: user.uid,
      email,
      displayName,
    };
    if (photoURL) {
      baseProfileFields.photoURL = photoURL;
    }
    try {
      await runWithRestFallback(
        () =>
          withFirestoreTimeout(
            setDoc(userRef, {
              ...baseProfileFields,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            'create profile',
            SDK_WRITE_TIMEOUT_MS
          ),
        () =>
          restCommitDocument({
            docPath: path,
            fields: baseProfileFields,
            serverTimestampFields: ['createdAt', 'updatedAt'],
            existsPrecondition: false,
            label: 'create profile',
            user,
          })
      );
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === 'already-exists' || code === 'failed-precondition') {
        return;
      }
      if (isQuotaExceededError(error)) markSyncQuotaExceeded();
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    const existingData = existing.data;
    const needsProfileUpdate =
      existingData?.email !== email ||
      existingData?.displayName !== displayName ||
      (photoURL ? existingData?.photoURL !== photoURL : false);

    if (!needsProfileUpdate) {
      return;
    }

    const mutableProfileFields: Record<string, unknown> = {
      email,
      displayName,
    };
    if (photoURL) {
      mutableProfileFields.photoURL = photoURL;
    }
    try {
      await runWithRestFallback(
        () =>
          withFirestoreTimeout(
            updateDoc(userRef, {
              ...mutableProfileFields,
              updatedAt: serverTimestamp(),
            }),
            'update profile',
            SDK_WRITE_TIMEOUT_MS
          ),
        () =>
          restCommitDocument({
            docPath: path,
            fields: mutableProfileFields,
            updateMaskPaths: Object.keys(mutableProfileFields),
            serverTimestampFields: ['updatedAt'],
            existsPrecondition: true,
            label: 'update profile',
            user,
          })
      );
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

  const userDocPath = `users/${user.uid}`;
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

  type NormalizedDoc = { id: string; data: Record<string, unknown>; updateTimeMs: number };

  // Fetch workspaces and appState shards in parallel, automatically falling back to REST on SDK stall
  const [wsResult, stateResult] = await Promise.allSettled([
    runWithRestFallback<NormalizedDoc[]>(
      async () => {
        const snap = await withFirestoreTimeout(
          getDocs(wsQuery),
          'load workspaces',
          SDK_READ_TIMEOUT_MS
        );
        const list: NormalizedDoc[] = [];
        snap.forEach((docSnap) => {
          list.push({
            id: docSnap.id,
            data: docSnap.data() as Record<string, unknown>,
            updateTimeMs: 0,
          });
        });
        return list;
      },
      () => restQueryCollectionByUid(userDocPath, 'workspaces', user.uid, 'load workspaces', user)
    ),
    runWithRestFallback<NormalizedDoc[]>(
      async () => {
        const snap = await withFirestoreTimeout(
          getDocs(stateQuery),
          'load app state',
          SDK_READ_TIMEOUT_MS
        );
        const list: NormalizedDoc[] = [];
        snap.forEach((docSnap) => {
          list.push({
            id: docSnap.id,
            data: docSnap.data() as Record<string, unknown>,
            updateTimeMs: 0,
          });
        });
        return list;
      },
      () => restQueryCollectionByUid(userDocPath, 'appState', user.uid, 'load app state', user)
    ),
  ]);

  if (wsResult.status === 'rejected') {
    if (isQuotaExceededError(wsResult.reason)) markSyncQuotaExceeded();
    handleFirestoreError(wsResult.reason, OperationType.LIST, workspacesPath);
  }
  if (stateResult.status === 'rejected') {
    if (isQuotaExceededError(stateResult.reason)) markSyncQuotaExceeded();
    handleFirestoreError(stateResult.reason, OperationType.LIST, appStatePath);
  }

  const wsDocs = wsResult.value;
  const stateDocs = stateResult.value;

  const extractTimestampMs = (rawTs: unknown, fallbackMs = 0): number => {
    if (rawTs) {
      if (typeof rawTs === 'number' && Number.isFinite(rawTs)) return rawTs;
      if (typeof rawTs === 'string') {
        const parsed = Date.parse(rawTs);
        if (Number.isFinite(parsed)) return parsed;
      }
      if (typeof rawTs === 'object') {
        const obj = rawTs as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
        if (typeof obj.toMillis === 'function') {
          const ms = obj.toMillis();
          return Number.isFinite(ms) ? ms : fallbackMs;
        }
        if (typeof obj.seconds === 'number') {
          return obj.seconds * 1000 + Math.floor((obj.nanoseconds || 0) / 1_000_000);
        }
      }
    }
    return fallbackMs;
  };

  let cloudLatestUpdatedAtMs = 0;
  const cloudUpdatedAtByWorkspaceId: Record<string, number> = {};
  const cloudUpdatedAtBySlice: Partial<Record<AppStateKey, number>> = {};
  const knownWorkspaceIds = new Set<string>();
  const workspaces: Workspace[] = [];
  wsDocs.forEach((docItem) => {
    knownWorkspaceIds.add(docItem.id);
    const rawData = docItem.data;
    const docTs = extractTimestampMs(rawData.updatedAt, docItem.updateTimeMs);
    if (docTs > cloudLatestUpdatedAtMs) {
      cloudLatestUpdatedAtMs = docTs;
    }
    const ws = deserializeWorkspaceFromFirestore(rawData);
    if (docTs > 0) {
      cloudUpdatedAtByWorkspaceId[docItem.id] = docTs;
      if (ws.id) cloudUpdatedAtByWorkspaceId[ws.id] = docTs;
    }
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

  stateDocs.forEach((docItem) => {
    const key = docItem.id as AppStateKey;
    const raw = docItem.data;
    const docTs = extractTimestampMs(raw.updatedAt, docItem.updateTimeMs);
    if (docTs > cloudLatestUpdatedAtMs) {
      cloudLatestUpdatedAtMs = docTs;
    }
    if (docTs > 0) {
      cloudUpdatedAtBySlice[key] = docTs;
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
    cloudUpdatedAtBySlice,
    cloudUpdatedAtByWorkspaceId,
    cloudSyncMeta,
  };
}

export async function upsertWorkspaceDoc(
  uid: string,
  ws: Workspace,
  knownWorkspaceIds: Set<string>,
  writtenHashes?: Map<string, string>,
  options?: { force?: boolean; keepalive?: boolean }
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

  const runUpdate = () => {
    const restOp = () =>
      restCommitDocument({
        docPath: path,
        fields: mutableFields,
        updateMaskPaths: Object.keys(mutableFields),
        serverTimestampFields: ['updatedAt'],
        existsPrecondition: true,
        label: `update workspace ${safeId}`,
        keepalive: options?.keepalive,
      });
    if (options?.keepalive) return restOp();
    return runWithRestFallback(
      () =>
        withFirestoreTimeout(
          updateDoc(docRef, {
            ...mutableFields,
            updatedAt: serverTimestamp(),
          }),
          `update workspace ${safeId}`,
          SDK_WRITE_TIMEOUT_MS
        ),
      restOp
    );
  };

  const runCreate = () => {
    const restOp = () =>
      restCommitDocument({
        docPath: path,
        fields: payload,
        serverTimestampFields: ['createdAt', 'updatedAt'],
        existsPrecondition: false,
        label: `save workspace ${safeId}`,
        keepalive: options?.keepalive,
      });
    if (options?.keepalive) return restOp();
    return runWithRestFallback(
      () =>
        withFirestoreTimeout(
          setDoc(docRef, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          `save workspace ${safeId}`,
          SDK_WRITE_TIMEOUT_MS
        ),
      restOp
    );
  };

  if (knownWorkspaceIds.has(safeId)) {
    try {
      await runUpdate();
      return;
    } catch (error: unknown) {
      if (isQuotaExceededError(error)) {
        restoreHash();
        markSyncQuotaExceeded();
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      const code = (error as { code?: string })?.code;
      if (code !== 'not-found' && code !== 'failed-precondition') {
        restoreHash();
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }

  try {
    await runCreate();
    knownWorkspaceIds.add(safeId);
  } catch (error: unknown) {
    if (isQuotaExceededError(error)) {
      restoreHash();
      markSyncQuotaExceeded();
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    const code = (error as { code?: string })?.code;
    // If doc already existed on server (stale knownWorkspaceIds from another session), fallback cleanly to update
    if (
      code === 'permission-denied' ||
      code === 'already-exists' ||
      code === 'failed-precondition'
    ) {
      try {
        await runUpdate();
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
  options?: { force?: boolean; keepalive?: boolean }
): Promise<void> {
  if (!options?.force && isSyncQuotaPaused()) {
    return;
  }
  const safeId = sanitizeFirestoreId(workspaceId, 'ws');
  const path = `users/${uid}/workspaces/${safeId}`;
  try {
    const restOp = () => restDeleteDocument(path, `delete workspace ${safeId}`, undefined, options?.keepalive);
    if (options?.keepalive) {
      await restOp();
    } else {
      await runWithRestFallback(
        () =>
          withFirestoreTimeout(
            deleteDoc(doc(db, 'users', uid, 'workspaces', safeId)),
            `delete workspace ${safeId}`,
            SDK_WRITE_TIMEOUT_MS
          ),
        restOp
      );
    }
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
  options?: { force?: boolean; keepalive?: boolean }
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
    } else if (stateKey === 'floatingChat') {
      const trimmedMessages = Array.isArray(sanitizedPayload.messages)
        ? (sanitizedPayload.messages as FloatingChatMessage[]).slice(-40).map((m) => ({
            ...m,
            attachments: trimAttachmentDataUrls(m.attachments, 0),
          }))
        : [];
      const rawByWs = sanitizedPayload.byWorkspace;
      let trimmedByWs: Record<string, unknown[]> | undefined;
      if (rawByWs && typeof rawByWs === 'object' && !Array.isArray(rawByWs)) {
        trimmedByWs = {};
        for (const [wsKey, list] of Object.entries(rawByWs as Record<string, unknown>)) {
          if (Array.isArray(list)) {
            trimmedByWs[wsKey] = (list as FloatingChatMessage[]).slice(-40).map((m) => ({
              ...m,
              attachments: trimAttachmentDataUrls(m.attachments, 0),
            }));
          }
        }
      }
      sanitizedPayload = stripUndefined({
        ...sanitizedPayload,
        messages: trimmedMessages,
        ...(trimmedByWs ? { byWorkspace: trimmedByWs } : {}),
      });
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

  const runUpdate = () => {
    const restOp = () =>
      restCommitDocument({
        docPath: path,
        fields: { payload: sanitizedPayload },
        updateMaskPaths: ['payload'],
        serverTimestampFields: ['updatedAt'],
        existsPrecondition: true,
        label: `update ${stateKey}`,
        keepalive: options?.keepalive,
      });
    if (options?.keepalive) return restOp();
    return runWithRestFallback(
      () =>
        withFirestoreTimeout(
          updateDoc(docRef, {
            payload: sanitizedPayload,
            updatedAt: serverTimestamp(),
          }),
          `update ${stateKey}`,
          SDK_WRITE_TIMEOUT_MS
        ),
      restOp
    );
  };

  const runCreate = () => {
    const restOp = () =>
      restCommitDocument({
        docPath: path,
        fields: {
          uid,
          stateKey,
          payload: sanitizedPayload,
        },
        serverTimestampFields: ['createdAt', 'updatedAt'],
        existsPrecondition: false,
        label: `save ${stateKey}`,
        keepalive: options?.keepalive,
      });
    if (options?.keepalive) return restOp();
    return runWithRestFallback(
      () =>
        withFirestoreTimeout(
          setDoc(docRef, {
            uid,
            stateKey,
            payload: sanitizedPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          `save ${stateKey}`,
          SDK_WRITE_TIMEOUT_MS
        ),
      restOp
    );
  };

  if (knownStateKeys.has(stateKey)) {
    try {
      await runUpdate();
      return;
    } catch (error: unknown) {
      if (isQuotaExceededError(error)) {
        restoreHash();
        markSyncQuotaExceeded();
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      const code = (error as { code?: string })?.code;
      if (code !== 'not-found' && code !== 'failed-precondition') {
        restoreHash();
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }

  try {
    await runCreate();
    knownStateKeys.add(stateKey);
  } catch (error: unknown) {
    if (isQuotaExceededError(error)) {
      restoreHash();
      markSyncQuotaExceeded();
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    const code = (error as { code?: string })?.code;
    // Fallback to update if doc already existed on server despite stale knownStateKeys
    if (
      code === 'permission-denied' ||
      code === 'already-exists' ||
      code === 'failed-precondition'
    ) {
      try {
        await runUpdate();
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
      if (preferRestTransport && isOfflineSyncError(error) && !isQuotaExceededError(error)) {
        return;
      }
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
      if (preferRestTransport && isOfflineSyncError(error) && !isQuotaExceededError(error)) {
        return;
      }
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
