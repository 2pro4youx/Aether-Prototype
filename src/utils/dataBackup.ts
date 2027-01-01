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
  SyllabusCourse,
  TaskItem,
  TimetableSlot,
  TimetableLunchWindow,
  TimetablePauseState,
  WeekdayShort,
  Workspace,
  EclipseReminder,
  BoardState,
} from '../types';
import type { FloatingChatMessage } from './firebaseSync';
import { normalizeReminderList } from './eclipseReminders';
import { normalizeBoardState } from './boardState';
import {
  sanitizePersonalizationConfig,
  type GeminiPersonalizationConfig,
} from './personalization';
import type { WorkspaceViewMemory } from './workspaceViewMemory';
import type { CustomOneNoteFont } from './onenoteFonts';
import type { AiResponseLength } from './geminiClient';
import {
  sanitizeTimelineGraphView,
  type TimelineGraphViewState,
} from '../components/analytics/StudyTimelineGraph';
import { sanitizeTimetablePauseState } from './scheduleStatus';
import { decodeAetPackage, encodeAetPackage, isAetBinaryBuffer } from './aetFormat';

export const BACKUP_FORMAT_ID = 'aether-studio-backup' as const;
export const BACKUP_FORMAT_VERSION = 1 as const;

export interface AetherBackupUserProfile {
  displayName?: string;
  accountName?: string;
  email?: string;
  photoURL?: string;
  authMode?: 'google' | 'guest';
}

export interface AetherBackupPreferences {
  darkMode?: boolean;
  activePaletteId?: ColorPaletteId;
  customPaletteConfig?: CustomPaletteConfig;
  savedCustomPalettes?: SavedCustomPalette[];
  customSolidPaletteConfig?: CustomPaletteConfig;
  savedCustomSolidPalettes?: SavedCustomPalette[];
  iconPack?: IconPackId;
  backgroundTexture?: BackgroundTextureId;
  selectedModel?: string;
  enableThinking?: boolean;
  cursorStyle?: CursorStyleId;
  cursorColorAdapter?: number;
  smoothScroll?: boolean;
  glowMultiplier?: number;
  disableSourceArchiving?: boolean;
  canvasQuality?: 'eco' | 'balanced' | 'high' | 'ultra';
  aiResponseLength?: AiResponseLength;
  customOneNoteFonts?: CustomOneNoteFont[];
  notebookIncludeOneNote?: boolean;
  notebookUnhingedMode?: boolean;
  notebookOneNoteScope?: string;
  notebookWebSearch?: boolean;
  eclipseIncludeOneNote?: boolean;
  eclipseOneNoteScope?: string;
  eclipseWebSearch?: boolean;
  eclipseSyncMode?: 'local' | 'global';
  geminiOneNoteScope?: string;
  drawingPressure?: {
    enabled?: boolean;
    sensitivity?: number;
  };
  assistantTucked?: boolean;
  assistantWasOpen?: boolean;
  personalization?: GeminiPersonalizationConfig;
}

export interface AetherBackupData {
  userProfile?: AetherBackupUserProfile;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  workspaceViewMemory?: Record<string, WorkspaceViewMemory>;
  folders: string[];
  libraryItems: LibraryItem[];
  dashboard: {
    cards: DashboardCardInstance[];
    studyMatrixDeleted?: boolean;
    tasks: TaskItem[];
    planners: PlannerEntry[];
    scratchpadNotes?: ScratchpadNote[];
    board?: BoardState;
    syllabusCourses: SyllabusCourse[];
    examSchedules: ExamScheduleEntry[];
    timetableSlots: TimetableSlot[];
    localCalendarEvents: CalendarEventEntry[];
    calendarViewMode?: 'compact' | 'legacy' | 'modern-left' | 'modern-right';
    timetableLunchWindow?: TimetableLunchWindow;
    timetablePause?: TimetablePauseState;
  };
  analytics: {
    dailyStudySeconds: Record<string, number>;
    workspaceSeconds: Record<string, number>;
    studioSurfaceSeconds?: Record<string, number>;
    workspaceInteractions: Record<string, number>;
    auditLogs: AuditLog[];
    timelineGraphView?: TimelineGraphViewState;
    breakdownMode?: 'workspaces' | 'folders';
  };
  floatingChat: {
    messages: FloatingChatMessage[];
    byWorkspace?: Record<string, FloatingChatMessage[]>;
    reminders?: EclipseReminder[];
  };
  preferences: AetherBackupPreferences;
}

export type BackupExportScope = 'full' | 'folder' | 'workspace';

export interface WorkspaceExportOptions {
  includeGeminiChats: boolean;
  includeNotebookChats: boolean;
  includeNotebookSources: boolean;
  includeAetherNotes: boolean;
}

export interface AetherBackupFileV1 {
  format: typeof BACKUP_FORMAT_ID;
  version: typeof BACKUP_FORMAT_VERSION;
  appName: string;
  exportedAt: string;
  exportScope?: BackupExportScope;
  data: AetherBackupData;
}

export interface BackupSummary {
  exportedAt: string;
  workspaceCount: number;
  notebookCount: number;
  sourceCount: number;
  attachmentCount?: number;
  embeddedFileCount?: number;
  conversationCount: number;
  folderCount: number;
  libraryItemCount: number;
  cardLayoutCount: number;
  taskCount: number;
  plannerCount: number;
  scratchpadCount: number;
  calendarEventCount: number;
  studyDayCount: number;
  auditCount: number;
  profileName?: string;
  learnedMemoryCount: number;
  hasPersonalization: boolean;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function stripUnsafeKeys<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripUnsafeKeys(item)) as unknown as T;
  }
  if (input !== null && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      out[key] = stripUnsafeKeys(val);
    }
    return out as T;
  }
  return input;
}

function sanitizeNumberMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key) || !key) continue;
    const num = typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
    result[key] = num;
  }
  return result;
}

export function summarizeBackupData(
  data: AetherBackupData,
  exportedAt: string = new Date().toISOString()
): BackupSummary {
  const workspaces = Array.isArray(data.workspaces) ? data.workspaces : [];
  let notebookCount = 0;
  let sourceCount = 0;
  let attachmentCount = 0;
  let embeddedFileCount = 0;
  let conversationCount = 0;
  for (const ws of workspaces) {
    if (Array.isArray(ws.notebooks)) notebookCount += ws.notebooks.length;
    if (Array.isArray(ws.sources)) {
      sourceCount += ws.sources.length;
      for (const s of ws.sources) {
        if (!s.isExpired && s.dataUrl) embeddedFileCount += 1;
      }
    }
    if (Array.isArray(ws.chatMessages)) {
      for (const msg of ws.chatMessages) {
        if (!Array.isArray(msg.attachments)) continue;
        for (const att of msg.attachments) {
          attachmentCount += 1;
          if (att?.dataUrl) embeddedFileCount += 1;
        }
      }
    }
    if (Array.isArray(ws.conversations)) {
      conversationCount += ws.conversations.length;
      for (const conv of ws.conversations) {
        if (!Array.isArray(conv.messages)) continue;
        for (const msg of conv.messages) {
          if (!Array.isArray(msg.attachments)) continue;
          for (const att of msg.attachments) {
            attachmentCount += 1;
            if (att?.dataUrl) embeddedFileCount += 1;
          }
        }
      }
    }
  }
  const seenFloatAtt = new Set<string>();
  const countFloatList = (list: FloatingChatMessage[] | undefined) => {
    if (!Array.isArray(list)) return;
    for (const msg of list) {
      if (!Array.isArray(msg.attachments)) continue;
      for (const att of msg.attachments) {
        if (!att?.id || seenFloatAtt.has(att.id)) continue;
        seenFloatAtt.add(att.id);
        attachmentCount += 1;
        if (att.dataUrl) embeddedFileCount += 1;
      }
    }
  };
  countFloatList(data.floatingChat?.messages);
  if (data.floatingChat?.byWorkspace) {
    for (const list of Object.values(data.floatingChat.byWorkspace)) {
      countFloatList(list);
    }
  }

  const pers = data.preferences?.personalization;
  const profileName =
    (typeof pers?.customName === 'string' && pers.customName.trim()) ||
    (typeof data.userProfile?.displayName === 'string' && data.userProfile.displayName.trim()) ||
    (typeof data.userProfile?.accountName === 'string' && data.userProfile.accountName.trim()) ||
    undefined;
  const learnedMemoryCount = Array.isArray(pers?.memories) ? pers.memories.length : 0;
  const hasPersonalization = Boolean(
    pers &&
      (pers.customName?.trim() ||
        pers.customInstructions?.trim() ||
        pers.eclipseCustomInstructions?.trim() ||
        learnedMemoryCount > 0 ||
        (pers.geminiName && pers.geminiName !== 'Gemini') ||
        (pers.eclipseName && pers.eclipseName !== 'Eclipse') ||
        pers.sharePersonalizationSettings === false)
  );

  return {
    exportedAt,
    workspaceCount: workspaces.length,
    notebookCount,
    sourceCount,
    attachmentCount,
    embeddedFileCount,
    conversationCount,
    folderCount: Array.isArray(data.folders) ? data.folders.length : 0,
    libraryItemCount: Array.isArray(data.libraryItems) ? data.libraryItems.length : 0,
    cardLayoutCount: Array.isArray(data.dashboard?.cards) ? data.dashboard.cards.length : 0,
    taskCount: Array.isArray(data.dashboard?.tasks) ? data.dashboard.tasks.length : 0,
    plannerCount: Array.isArray(data.dashboard?.planners) ? data.dashboard.planners.length : 0,
    scratchpadCount: Array.isArray(data.dashboard?.scratchpadNotes)
      ? data.dashboard.scratchpadNotes.length
      : 0,
    calendarEventCount: Array.isArray(data.dashboard?.localCalendarEvents)
      ? data.dashboard.localCalendarEvents.length
      : 0,
    studyDayCount: Object.keys(data.analytics?.dailyStudySeconds || {}).length,
    auditCount: Array.isArray(data.analytics?.auditLogs) ? data.analytics.auditLogs.length : 0,
    ...(profileName ? { profileName } : {}),
    learnedMemoryCount,
    hasPersonalization,
  };
}

export function buildBackupFile(
  data: AetherBackupData,
  exportScope?: BackupExportScope
): {
  backup: AetherBackupFileV1;
  summary: BackupSummary;
} {
  const exportedAt = new Date().toISOString();
  const safeData = stripUnsafeKeys(data);
  // Explicitly guarantee no secrets are ever written into exported backups
  if (safeData.preferences && typeof safeData.preferences === 'object') {
    delete (safeData.preferences as Record<string, unknown>).geminiApiKey;
  }
  const backup: AetherBackupFileV1 = {
    format: BACKUP_FORMAT_ID,
    version: BACKUP_FORMAT_VERSION,
    appName: 'Aether Study OS',
    exportedAt,
    ...(exportScope ? { exportScope } : {}),
    data: safeData,
  };
  return {
    backup,
    summary: summarizeBackupData(safeData, exportedAt),
  };
}

function triggerBinaryDownload(bytes: Uint8Array, filename: string): number {
  const safeCopy = new Uint8Array(bytes);
  const blob = new Blob([safeCopy], { type: 'application/x-aether-archive' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return blob.size;
}

export async function downloadBackupAet(
  backup: AetherBackupFileV1,
  options?: { passphrase?: string }
): Promise<{
  filename: string;
  sizeBytes: number;
  encrypted: true;
  passphraseProtected: boolean;
}> {
  const passphrase = options?.passphrase?.trim() || '';
  const bytes = await encodeAetPackage(backup, {
    passphrase: passphrase || undefined,
    scope: backup.exportScope || 'full',
    kind: 'backup',
    exportedAt: backup.exportedAt,
  });
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const filename = `aether-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate()
  )}-${pad(now.getHours())}${pad(now.getMinutes())}.aet`;

  const sizeBytes = triggerBinaryDownload(bytes, filename);
  return {
    filename,
    sizeBytes,
    encrypted: true,
    passphraseProtected: Boolean(passphrase),
  };
}

export async function downloadScopedBackupAet(
  backup: AetherBackupFileV1,
  labelSlug: string,
  options?: { passphrase?: string }
): Promise<{
  filename: string;
  sizeBytes: number;
  encrypted: true;
  passphraseProtected: boolean;
}> {
  const passphrase = options?.passphrase?.trim() || '';
  const bytes = await encodeAetPackage(backup, {
    passphrase: passphrase || undefined,
    scope: backup.exportScope || 'workspace',
    kind: 'backup',
    exportedAt: backup.exportedAt,
  });
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const safeSlug =
    labelSlug
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'export';
  const filename = `aether-${safeSlug}-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate()
  )}.aet`;

  const sizeBytes = triggerBinaryDownload(bytes, filename);
  return {
    filename,
    sizeBytes,
    encrypted: true,
    passphraseProtected: Boolean(passphrase),
  };
}

export async function downloadLibraryAssetAet(
  item: LibraryItem,
  options?: { passphrase?: string }
): Promise<{
  filename: string;
  sizeBytes: number;
  encrypted: true;
  passphraseProtected: boolean;
}> {
  const passphrase = options?.passphrase?.trim() || '';
  const exportedAt = new Date().toISOString();
  const payload = {
    format: 'aether-library-asset',
    version: 1,
    exportedAt,
    item: stripUnsafeKeys(item),
  };
  const bytes = await encodeAetPackage(payload, {
    passphrase: passphrase || undefined,
    scope: 'asset',
    kind: 'asset',
    exportedAt,
  });
  const slug =
    item.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'asset';
  const filename = `aether-asset-${slug}.aet`;
  const sizeBytes = triggerBinaryDownload(bytes, filename);
  return {
    filename,
    sizeBytes,
    encrypted: true,
    passphraseProtected: Boolean(passphrase),
  };
}

export function formatBackupSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export type ParseImportBytesResult =
  | {
      ok: true;
      backup: AetherBackupFileV1;
      summary: BackupSummary;
      encrypted: boolean;
      passphraseProtected: boolean;
    }
  | {
      ok: false;
      error: string;
      needsPassphrase?: boolean;
      wrongPassphrase?: boolean;
      isAet?: boolean;
    };

export async function parseAndValidateImportBytes(
  bytes: Uint8Array,
  passphrase?: string
): Promise<ParseImportBytesResult> {
  if (!bytes || bytes.byteLength === 0) {
    return { ok: false, error: 'Selected file is empty.' };
  }

  if (isAetBinaryBuffer(bytes)) {
    const decoded = await decodeAetPackage(bytes, passphrase);
    if (!decoded.ok) {
      return {
        ok: false,
        error: decoded.error,
        needsPassphrase: decoded.needsPassphrase,
        wrongPassphrase: decoded.wrongPassphrase,
        isAet: true,
      };
    }

    if (decoded.kind === 'asset') {
      try {
        const parsedAsset = stripUnsafeKeys(JSON.parse(decoded.jsonText) as Record<string, unknown>);
        const assetItem = parsedAsset?.item as LibraryItem | undefined;
        if (assetItem && typeof assetItem === 'object' && typeof assetItem.title === 'string') {
          const syntheticBackup: AetherBackupFileV1 = {
            format: BACKUP_FORMAT_ID,
            version: BACKUP_FORMAT_VERSION,
            appName: 'Aether Study OS',
            exportedAt:
              typeof parsedAsset.exportedAt === 'string'
                ? parsedAsset.exportedAt
                : new Date().toISOString(),
            exportScope: 'folder',
            data: {
              workspaces: [],
              activeWorkspaceId: '',
              folders: [
                'Assorted Workspaces',
                ...(assetItem.folder && assetItem.folder !== 'Assorted Workspaces'
                  ? [assetItem.folder]
                  : []),
              ],
              libraryItems: [assetItem],
              dashboard: {
                cards: [],
                tasks: [],
                planners: [],
                syllabusCourses: [],
                examSchedules: [],
                timetableSlots: [],
                localCalendarEvents: [],
              },
              analytics: {
                dailyStudySeconds: {},
                workspaceSeconds: {},
                workspaceInteractions: {},
                auditLogs: [],
              },
              floatingChat: { messages: [] },
              preferences: {},
            },
          };
          return {
            ok: true,
            backup: syntheticBackup,
            summary: summarizeBackupData(syntheticBackup.data, syntheticBackup.exportedAt),
            encrypted: true,
            passphraseProtected: decoded.requiresPassphrase,
          };
        }
      } catch {
        return { ok: false, error: 'Corrupted .aet library asset payload.', isAet: true };
      }
    }

    const validated = parseAndValidateBackupFile(decoded.jsonText);
    if (!validated.ok) {
      return { ok: false, error: validated.error, isAet: true };
    }
    return {
      ok: true,
      backup: validated.backup,
      summary: validated.summary,
      encrypted: true,
      passphraseProtected: decoded.requiresPassphrase,
    };
  }

  // Legacy plaintext JSON backup fallback
  const text = new TextDecoder().decode(bytes);
  const validated = parseAndValidateBackupFile(text);
  if (!validated.ok) {
    return { ok: false, error: validated.error, isAet: false };
  }
  return {
    ok: true,
    backup: validated.backup,
    summary: validated.summary,
    encrypted: false,
    passphraseProtected: false,
  };
}

export function parseAndValidateBackupFile(rawText: string):
  | { ok: true; backup: AetherBackupFileV1; summary: BackupSummary }
  | { ok: false; error: string } {
  if (!rawText || typeof rawText !== 'string') {
    return { ok: false, error: 'Selected file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Unrecognized file format. Please choose a valid Aether archive (.aet) or legacy backup (.json).' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup file has an unrecognized root structure.' };
  }

  const root = stripUnsafeKeys(parsed as Record<string, unknown>);
  if (root.format !== BACKUP_FORMAT_ID) {
    return {
      ok: false,
      error: 'This file is not an Aether Studio backup (missing format signature).',
    };
  }
  if (typeof root.version !== 'number' || root.version > BACKUP_FORMAT_VERSION) {
    return {
      ok: false,
      error: `Unsupported backup version (${String(root.version)}). Please update the app first.`,
    };
  }

  const rawData = root.data as Record<string, unknown> | undefined;
  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
    return { ok: false, error: 'Backup file is missing its data payload.' };
  }

  const rawWorkspaces = Array.isArray(rawData.workspaces) ? rawData.workspaces : [];
  const workspaces: Workspace[] = rawWorkspaces
    .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object' && !Array.isArray(w)))
    .map((w, idx) => ({
      id: typeof w.id === 'string' && w.id.trim() ? w.id.trim() : `ws-imported-${Date.now()}-${idx}`,
      name: typeof w.name === 'string' && w.name.trim() ? w.name.trim() : `Imported Workspace ${idx + 1}`,
      description: typeof w.description === 'string' ? w.description : undefined,
      folder: typeof w.folder === 'string' && w.folder.trim() ? w.folder.trim() : 'Assorted Workspaces',
      mode: w.mode === 'onenote-only' ? 'onenote-only' : w.mode === 'ide-only' ? 'ide-only' : 'full',
      color: typeof w.color === 'string' ? w.color : undefined,
      starred: Boolean(w.starred),
      isClosed: Boolean(w.isClosed),
      lastOpenedAt: typeof w.lastOpenedAt === 'string' ? w.lastOpenedAt : undefined,
      createdAt: typeof w.createdAt === 'string' ? w.createdAt : 'Imported',
      updatedAt: typeof w.updatedAt === 'string' ? w.updatedAt : 'Just now',
      sources: Array.isArray(w.sources) ? (w.sources as Workspace['sources']) : [],
      notebooks: Array.isArray(w.notebooks) ? (w.notebooks as Workspace['notebooks']) : [],
      conversations: Array.isArray(w.conversations) ? (w.conversations as Workspace['conversations']) : [],
      chatMessages: Array.isArray(w.chatMessages) ? (w.chatMessages as Workspace['chatMessages']) : [],
      ...(w.ideProject && typeof w.ideProject === 'object'
        ? { ideProject: w.ideProject as Workspace['ideProject'] }
        : {}),
    }));

  const rawFolders = Array.isArray(rawData.folders)
    ? rawData.folders.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
    : [];
  const wsFolders = workspaces.map((w) => w.folder).filter(Boolean);
  const folders = Array.from(new Set(['Assorted Workspaces', ...rawFolders, ...wsFolders]));

  const rawDash = (rawData.dashboard && typeof rawData.dashboard === 'object'
    ? rawData.dashboard
    : {}) as Record<string, unknown>;
  const rawAnalytics = (rawData.analytics && typeof rawData.analytics === 'object'
    ? rawData.analytics
    : {}) as Record<string, unknown>;
  const rawFloating = (rawData.floatingChat && typeof rawData.floatingChat === 'object'
    ? rawData.floatingChat
    : {}) as Record<string, unknown>;
  const rawPrefsObj = (rawData.preferences && typeof rawData.preferences === 'object'
    ? { ...(rawData.preferences as Record<string, unknown>) }
    : {}) as Record<string, unknown>;

  // Strip any accidental secret fields if someone hand-edited the JSON
  delete rawPrefsObj.geminiApiKey;

  // Normalize & validate Gemini/Eclipse personalization (supports nested object or legacy flat fields)
  const rawPersCandidate =
    rawPrefsObj.personalization && typeof rawPrefsObj.personalization === 'object' && !Array.isArray(rawPrefsObj.personalization)
      ? (rawPrefsObj.personalization as Partial<GeminiPersonalizationConfig>)
      : typeof rawPrefsObj.customUserName === 'string' ||
        typeof rawPrefsObj.geminiName === 'string' ||
        typeof rawPrefsObj.eclipseName === 'string' ||
        typeof rawPrefsObj.geminiMemoryLevel === 'number' ||
        Array.isArray(rawPrefsObj.geminiLearnedMemories) ||
        typeof rawPrefsObj.geminiCustomInstructions === 'string'
      ? ({
          customName: typeof rawPrefsObj.customUserName === 'string' ? rawPrefsObj.customUserName : undefined,
          geminiName: typeof rawPrefsObj.geminiName === 'string' ? rawPrefsObj.geminiName : undefined,
          eclipseName: typeof rawPrefsObj.eclipseName === 'string' ? rawPrefsObj.eclipseName : undefined,
          sharePersonalizationSettings:
            typeof rawPrefsObj.sharePersonalizationSettings === 'boolean'
              ? rawPrefsObj.sharePersonalizationSettings
              : undefined,
          memoryLevel: typeof rawPrefsObj.geminiMemoryLevel === 'number' ? rawPrefsObj.geminiMemoryLevel : undefined,
          eclipseMemoryLevel:
            typeof rawPrefsObj.eclipseMemoryLevel === 'number' ? rawPrefsObj.eclipseMemoryLevel : undefined,
          memories: Array.isArray(rawPrefsObj.geminiLearnedMemories)
            ? (rawPrefsObj.geminiLearnedMemories as GeminiPersonalizationConfig['memories'])
            : undefined,
          customInstructions:
            typeof rawPrefsObj.geminiCustomInstructions === 'string'
              ? rawPrefsObj.geminiCustomInstructions
              : undefined,
          eclipseCustomInstructions:
            typeof rawPrefsObj.eclipseCustomInstructions === 'string'
              ? rawPrefsObj.eclipseCustomInstructions
              : undefined,
        } as Partial<GeminiPersonalizationConfig>)
      : null;

  const rawPrefs = rawPrefsObj as AetherBackupPreferences;
  if (rawPersCandidate) {
    rawPrefs.personalization = sanitizePersonalizationConfig(rawPersCandidate);
  }

  const rawExportScope =
    root.exportScope === 'workspace' || root.exportScope === 'folder' || root.exportScope === 'full'
      ? (root.exportScope as BackupExportScope)
      : undefined;

  const isStandaloneWorkspaceExport = rawExportScope === 'workspace';
  const normalizedWorkspaces: Workspace[] = isStandaloneWorkspaceExport
    ? workspaces.map((w) => ({ ...w, folder: 'Assorted Workspaces' }))
    : workspaces;
  const normalizedFolders: string[] = isStandaloneWorkspaceExport
    ? ['Assorted Workspaces']
    : folders;
  const normalizedLibraryItems: LibraryItem[] = Array.isArray(rawData.libraryItems)
    ? (rawData.libraryItems as LibraryItem[]).map((it) =>
        isStandaloneWorkspaceExport ? { ...it, folder: 'Assorted Workspaces' } : it
      )
    : [];

  const rawProfile =
    rawData.userProfile && typeof rawData.userProfile === 'object' && !Array.isArray(rawData.userProfile)
      ? (rawData.userProfile as Record<string, unknown>)
      : null;
  const normalizedProfile: AetherBackupUserProfile | undefined = rawProfile
    ? {
        ...(typeof rawProfile.displayName === 'string' ? { displayName: rawProfile.displayName } : {}),
        ...(typeof rawProfile.accountName === 'string' ? { accountName: rawProfile.accountName } : {}),
        ...(typeof rawProfile.email === 'string' ? { email: rawProfile.email } : {}),
        ...(typeof rawProfile.photoURL === 'string' ? { photoURL: rawProfile.photoURL } : {}),
        ...(rawProfile.authMode === 'google' || rawProfile.authMode === 'guest'
          ? { authMode: rawProfile.authMode }
          : {}),
      }
    : undefined;

  const normalizedViewMemory: Record<string, WorkspaceViewMemory> | undefined =
    !isStandaloneWorkspaceExport &&
    rawData.workspaceViewMemory &&
    typeof rawData.workspaceViewMemory === 'object' &&
    !Array.isArray(rawData.workspaceViewMemory)
      ? Object.fromEntries(
          Object.entries(rawData.workspaceViewMemory as Record<string, unknown>).filter(
            ([k, v]) => Boolean(k) && Boolean(v) && typeof v === 'object' && !Array.isArray(v)
          )
        ) as Record<string, WorkspaceViewMemory>
      : undefined;

  const rawCalendarViewMode = rawDash.calendarViewMode;
  const calendarViewMode =
    rawCalendarViewMode === 'compact' ||
    rawCalendarViewMode === 'legacy' ||
    rawCalendarViewMode === 'modern-left' ||
    rawCalendarViewMode === 'modern-right'
      ? rawCalendarViewMode
      : undefined;

  const rawLunch =
    rawDash.timetableLunchWindow &&
    typeof rawDash.timetableLunchWindow === 'object' &&
    !Array.isArray(rawDash.timetableLunchWindow)
      ? (rawDash.timetableLunchWindow as Record<string, unknown>)
      : null;
  const validWeekdays: WeekdayShort[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const sanitizedPerDay =
    rawLunch &&
    rawLunch.perDay &&
    typeof rawLunch.perDay === 'object' &&
    !Array.isArray(rawLunch.perDay)
      ? validWeekdays.reduce<NonNullable<TimetableLunchWindow['perDay']>>((acc, dayKey) => {
          const entry = (rawLunch.perDay as Record<string, unknown>)[dayKey];
          if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
            const rec = entry as Record<string, unknown>;
            if (typeof rec.startTime === 'string' && typeof rec.endTime === 'string') {
              acc[dayKey] = {
                startTime: rec.startTime,
                endTime: rec.endTime,
                ...(typeof rec.enabled === 'boolean' ? { enabled: rec.enabled } : {}),
              };
            }
          }
          return acc;
        }, {})
      : undefined;

  const timetableLunchWindow: TimetableLunchWindow | undefined =
    rawLunch && typeof rawLunch.startTime === 'string' && typeof rawLunch.endTime === 'string'
      ? {
          startTime: rawLunch.startTime,
          endTime: rawLunch.endTime,
          ...(typeof rawLunch.enabled === 'boolean' ? { enabled: rawLunch.enabled } : {}),
          ...(sanitizedPerDay && Object.keys(sanitizedPerDay).length > 0
            ? { perDay: sanitizedPerDay }
            : {}),
        }
      : undefined;

  const timelineGraphView =
    rawAnalytics.timelineGraphView &&
    typeof rawAnalytics.timelineGraphView === 'object' &&
    !Array.isArray(rawAnalytics.timelineGraphView)
      ? sanitizeTimelineGraphView(rawAnalytics.timelineGraphView)
      : undefined;

  const breakdownMode =
    rawAnalytics.breakdownMode === 'workspaces' || rawAnalytics.breakdownMode === 'folders'
      ? rawAnalytics.breakdownMode
      : undefined;

  const normalizedData: AetherBackupData = {
    ...(normalizedProfile ? { userProfile: normalizedProfile } : {}),
    workspaces: normalizedWorkspaces,
    activeWorkspaceId:
      typeof rawData.activeWorkspaceId === 'string'
        ? rawData.activeWorkspaceId
        : normalizedWorkspaces[0]?.id || '',
    ...(normalizedViewMemory ? { workspaceViewMemory: normalizedViewMemory } : {}),
    folders: normalizedFolders,
    libraryItems: normalizedLibraryItems,
    dashboard: {
      cards: Array.isArray(rawDash.cards) ? (rawDash.cards as DashboardCardInstance[]) : [],
      ...(typeof rawDash.studyMatrixDeleted === 'boolean'
        ? { studyMatrixDeleted: rawDash.studyMatrixDeleted }
        : {}),
      tasks: Array.isArray(rawDash.tasks) ? (rawDash.tasks as TaskItem[]) : [],
      planners: Array.isArray(rawDash.planners) ? (rawDash.planners as PlannerEntry[]) : [],
      scratchpadNotes: Array.isArray(rawDash.scratchpadNotes)
        ? (rawDash.scratchpadNotes as ScratchpadNote[])
        : [],
      ...(rawDash.board && typeof rawDash.board === 'object'
        ? { board: normalizeBoardState(rawDash.board) }
        : {}),
      syllabusCourses: Array.isArray(rawDash.syllabusCourses)
        ? (rawDash.syllabusCourses as SyllabusCourse[])
        : [],
      examSchedules: Array.isArray(rawDash.examSchedules)
        ? (rawDash.examSchedules as ExamScheduleEntry[])
        : [],
      timetableSlots: Array.isArray(rawDash.timetableSlots)
        ? (rawDash.timetableSlots as TimetableSlot[])
        : [],
      localCalendarEvents: Array.isArray(rawDash.localCalendarEvents)
        ? (rawDash.localCalendarEvents as CalendarEventEntry[])
        : [],
      ...(calendarViewMode ? { calendarViewMode } : {}),
      ...(timetableLunchWindow ? { timetableLunchWindow } : {}),
      ...(rawDash.timetablePause
        ? { timetablePause: sanitizeTimetablePauseState(rawDash.timetablePause) }
        : {}),
    },
    analytics: {
      dailyStudySeconds: sanitizeNumberMap(rawAnalytics.dailyStudySeconds),
      workspaceSeconds: sanitizeNumberMap(rawAnalytics.workspaceSeconds),
      ...(rawAnalytics.studioSurfaceSeconds
        ? { studioSurfaceSeconds: sanitizeNumberMap(rawAnalytics.studioSurfaceSeconds) }
        : {}),
      workspaceInteractions: sanitizeNumberMap(rawAnalytics.workspaceInteractions),
      auditLogs: Array.isArray(rawAnalytics.auditLogs)
        ? (rawAnalytics.auditLogs as AuditLog[])
        : [],
      ...(timelineGraphView ? { timelineGraphView } : {}),
      ...(breakdownMode ? { breakdownMode } : {}),
    },
    floatingChat: {
      messages: Array.isArray(rawFloating.messages) ? (rawFloating.messages as FloatingChatMessage[]) : [],
      ...(!isStandaloneWorkspaceExport &&
      rawFloating.byWorkspace &&
      typeof rawFloating.byWorkspace === 'object' &&
      !Array.isArray(rawFloating.byWorkspace)
        ? {
            byWorkspace: Object.fromEntries(
              Object.entries(rawFloating.byWorkspace as Record<string, unknown>)
                .filter(([, v]) => Array.isArray(v))
                .map(([k, v]) => [k, v as FloatingChatMessage[]])
            ),
          }
        : {}),
      ...(!isStandaloneWorkspaceExport && Array.isArray(rawFloating.reminders)
        ? { reminders: normalizeReminderList(rawFloating.reminders) }
        : {}),
    },
    preferences: rawPrefs,
  };

  const exportedAt =
    typeof root.exportedAt === 'string' && !Number.isNaN(Date.parse(root.exportedAt))
      ? root.exportedAt
      : new Date().toISOString();

  const backup: AetherBackupFileV1 = {
    format: BACKUP_FORMAT_ID,
    version: BACKUP_FORMAT_VERSION,
    appName: typeof root.appName === 'string' ? root.appName : 'Aether Study OS',
    exportedAt,
    ...(rawExportScope ? { exportScope: rawExportScope } : {}),
    data: normalizedData,
  };

  return {
    ok: true,
    backup,
    summary: summarizeBackupData(normalizedData, exportedAt),
  };
}

export function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of existing) {
    if (item && typeof item.id === 'string') {
      map.set(item.id, item);
    }
  }
  for (const item of incoming) {
    if (item && typeof item.id === 'string') {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

export function mergeNumberRecordMax(
  existing: Record<string, number>,
  incoming: Record<string, number>
): Record<string, number> {
  const out: Record<string, number> = { ...existing };
  for (const [k, v] of Object.entries(incoming)) {
    const prev = typeof out[k] === 'number' && Number.isFinite(out[k]) ? out[k] : 0;
    const next = typeof v === 'number' && Number.isFinite(v) ? v : 0;
    out[k] = Math.max(prev, next);
  }
  return out;
}
