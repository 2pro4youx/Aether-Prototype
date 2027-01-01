// ============================================================================
// Per-Workspace UI & Interaction Memory (Scroll Positions, Active Pages/Chats, Toggles)
// In-memory cache for zero-latency reads + debounced localStorage persistence.
// ============================================================================

import type { DiagramData } from '../types';
import type { SourceFaqSession } from '../types/faq';

export type OneNoteReadScope =
  | 'current_page'
  | 'current_section'
  | 'current_notebook'
  | 'all_notebooks';

export const ONENOTE_SELECTION_CHANGE_EVENT = 'aether-onenote-selection-change';

export interface OneNoteViewMemory {
  selectedNotebookId?: string;
  selectedSectionId?: string;
  selectedPageId?: string;
  sectionLastPageById?: Record<string, string>;
  pageScrollById?: Record<string, number>;
  pagesSidebarScrollTop?: number;
  isPagesSidebarCollapsed?: boolean;
  isReadMode?: boolean;
}

export type StudioGeneratorKind =
  | 'study_guide'
  | 'briefing_doc'
  | 'faq'
  | 'mindmap'
  | 'audio_overview'
  | 'topics_covered'
  | 'module_notes';

export type SynthesisWeightage = 'basic' | 'concept' | 'understanding';

export interface SavedStudioGeneratedItem {
  id: string;
  type: StudioGeneratorKind;
  weightage?: SynthesisWeightage;
  title: string;
  content: string;
  createdAt: number;
  sourceCount?: number;
  sourceNames?: string[];
  hasPdf?: boolean;
  modelUsed?: string;
  faqSession?: SourceFaqSession;
  diagramData?: DiagramData;
}

export interface NotebookLMViewMemory {
  chatScrollTop?: number;
  sourcesScrollTop?: number;
  studioScrollTop?: number;
  isSourcesMinimized?: boolean;
  isStudioMinimized?: boolean;
  mobileActivePane?: 'chat' | 'sources' | 'studio';
  inputDraft?: string;
  includeOneNoteNotes?: boolean;
  oneNoteReadScope?: OneNoteReadScope;
  unhingedMode?: boolean;
  savedStudioItems?: SavedStudioGeneratedItem[];
}

export interface GeminiViewMemory {
  selectedConvId?: string;
  convScrollById?: Record<string, number>;
  sidebarScrollTop?: number;
  isSidebarCollapsed?: boolean;
  inputDraft?: string;
  searchQuery?: string;
  enableThinking?: boolean;
  enableWebSearch?: boolean;
  includeOneNoteNotes?: boolean;
  oneNoteReadScope?: OneNoteReadScope;
}

export interface EclipseViewMemory {
  chatScrollTop?: number;
  includeOneNoteNotes?: boolean;
  oneNoteReadScope?: OneNoteReadScope;
}

export interface WorkspaceViewMemory {
  activeSurface?: 'notebooklm' | 'onenote' | 'gemini';
  oneNote?: OneNoteViewMemory;
  notebookLM?: NotebookLMViewMemory;
  gemini?: GeminiViewMemory;
  eclipse?: EclipseViewMemory;
  updatedAt?: number;
}

const STORAGE_KEY = 'aether_workspace_view_memory_v1';
const MAX_STORED_WORKSPACES = 40;
const MAX_SCROLL_ENTRIES_PER_MAP = 80;

let memoryCache: Record<string, WorkspaceViewMemory> | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let listenersBound = false;

function loadCache(): Record<string, WorkspaceViewMemory> {
  if (memoryCache !== null) return memoryCache;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        memoryCache = parsed as Record<string, WorkspaceViewMemory>;
        return memoryCache;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  memoryCache = {};
  return memoryCache;
}

function pruneRecord<T>(record: Record<string, T> | undefined): Record<string, T> | undefined {
  if (!record) return undefined;
  const keys = Object.keys(record);
  if (keys.length <= MAX_SCROLL_ENTRIES_PER_MAP) return record;
  const trimmed: Record<string, T> = {};
  for (const k of keys.slice(keys.length - MAX_SCROLL_ENTRIES_PER_MAP)) {
    trimmed[k] = record[k];
  }
  return trimmed;
}

export function flushWorkspaceViewMemoryNow(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!memoryCache) return;
  try {
    // Cap stored workspaces by recency to keep localStorage lean
    const entries = Object.entries(memoryCache);
    if (entries.length > MAX_STORED_WORKSPACES) {
      entries.sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
      memoryCache = Object.fromEntries(entries.slice(0, MAX_STORED_WORKSPACES));
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryCache));
  } catch {
    // Ignore storage quota errors
  }
}

function ensureFlushListeners(): void {
  if (!listenersBound && typeof window !== 'undefined') {
    listenersBound = true;
    window.addEventListener('pagehide', flushWorkspaceViewMemoryNow);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushWorkspaceViewMemoryNow();
      }
    });
  }
}

function scheduleFlush(delayMs = 350): void {
  ensureFlushListeners();
  if (flushTimer !== null) return;
  flushTimer = setTimeout(() => {
    flushWorkspaceViewMemoryNow();
  }, delayMs);
}

/**
 * Schedules persistence after an active animation window settles (instead of synchronously
 * stringifying localStorage mid-transition). In-memory cache reads remain 0ms immediate.
 */
export function scheduleWorkspaceViewMemoryFlush(delayMs = 600): void {
  ensureFlushListeners();
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
  }
  flushTimer = setTimeout(() => {
    flushWorkspaceViewMemoryNow();
  }, delayMs);
}

export function getWorkspaceViewMemory(workspaceId?: string | null): WorkspaceViewMemory {
  if (!workspaceId) return {};
  const cache = loadCache();
  return cache[workspaceId] || {};
}

export function patchWorkspaceViewMemory(
  workspaceId: string | null | undefined,
  patch: Partial<WorkspaceViewMemory>
): void {
  if (!workspaceId) return;
  const cache = loadCache();
  const prev = cache[workspaceId] || {};
  cache[workspaceId] = {
    ...prev,
    ...patch,
    updatedAt: Date.now(),
  };
  scheduleFlush();
}

export function patchOneNoteViewMemory(
  workspaceId: string | null | undefined,
  patch: Partial<OneNoteViewMemory>
): void {
  if (!workspaceId) return;
  const cache = loadCache();
  const prev = cache[workspaceId] || {};
  const prevOneNote = prev.oneNote || {};
  const nextPageScroll = patch.pageScrollById
    ? pruneRecord({ ...(prevOneNote.pageScrollById || {}), ...patch.pageScrollById })
    : prevOneNote.pageScrollById;
  const nextSectionLastPage = patch.sectionLastPageById
    ? pruneRecord({ ...(prevOneNote.sectionLastPageById || {}), ...patch.sectionLastPageById })
    : prevOneNote.sectionLastPageById;

  const prevSelectionChanged =
    (patch.selectedNotebookId !== undefined &&
      patch.selectedNotebookId !== prevOneNote.selectedNotebookId) ||
    (patch.selectedSectionId !== undefined &&
      patch.selectedSectionId !== prevOneNote.selectedSectionId) ||
    (patch.selectedPageId !== undefined &&
      patch.selectedPageId !== prevOneNote.selectedPageId);

  cache[workspaceId] = {
    ...prev,
    oneNote: {
      ...prevOneNote,
      ...patch,
      pageScrollById: nextPageScroll,
      sectionLastPageById: nextSectionLastPage,
    },
    updatedAt: Date.now(),
  };
  scheduleFlush();

  if (prevSelectionChanged && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(ONENOTE_SELECTION_CHANGE_EVENT, {
        detail: {
          workspaceId,
          notebookId: cache[workspaceId].oneNote?.selectedNotebookId,
          sectionId: cache[workspaceId].oneNote?.selectedSectionId,
          pageId: cache[workspaceId].oneNote?.selectedPageId,
        },
      })
    );
  }
}

export function setOneNoteSectionLastPage(
  workspaceId: string | null | undefined,
  sectionId: string | null | undefined,
  pageId: string | null | undefined
): void {
  if (!workspaceId || !sectionId || !pageId) return;
  const cache = loadCache();
  const prev = cache[workspaceId] || {};
  const prevOneNote = prev.oneNote || {};
  const prevMap = prevOneNote.sectionLastPageById || {};
  if (prevMap[sectionId] === pageId) return;

  cache[workspaceId] = {
    ...prev,
    oneNote: {
      ...prevOneNote,
      sectionLastPageById: pruneRecord({ ...prevMap, [sectionId]: pageId }),
    },
    updatedAt: Date.now(),
  };
  scheduleFlush();
}

export function setOneNotePageScroll(
  workspaceId: string | null | undefined,
  pageId: string | null | undefined,
  scrollTop: number
): void {
  if (!workspaceId || !pageId) return;
  const clamped = Math.max(0, Math.round(scrollTop));
  const cache = loadCache();
  let ws = cache[workspaceId];
  if (!ws) {
    ws = {};
    cache[workspaceId] = ws;
  }
  let oneNote = ws.oneNote;
  if (!oneNote) {
    oneNote = {};
    ws.oneNote = oneNote;
  }
  let map = oneNote.pageScrollById;
  if (!map) {
    map = {};
    oneNote.pageScrollById = map;
  }
  if (map[pageId] === clamped) return;

  const isNewKey = !(pageId in map);
  map[pageId] = clamped;
  if (isNewKey) {
    oneNote.pageScrollById = pruneRecord(map);
  }
  ws.updatedAt = Date.now();
  scheduleFlush();
}

export function patchNotebookLMViewMemory(
  workspaceId: string | null | undefined,
  patch: Partial<NotebookLMViewMemory>
): void {
  if (!workspaceId) return;
  const cache = loadCache();
  const prev = cache[workspaceId] || {};
  const nextSavedStudioItems = Array.isArray(patch.savedStudioItems)
    ? patch.savedStudioItems.slice(0, 18).map((item) => ({
        ...item,
        content: typeof item.content === 'string' ? item.content.slice(0, 140_000) : '',
      }))
    : prev.notebookLM?.savedStudioItems;
  cache[workspaceId] = {
    ...prev,
    notebookLM: {
      ...(prev.notebookLM || {}),
      ...patch,
      savedStudioItems: nextSavedStudioItems,
    },
    updatedAt: Date.now(),
  };
  scheduleFlush();
}

export function patchGeminiViewMemory(
  workspaceId: string | null | undefined,
  patch: Partial<GeminiViewMemory>
): void {
  if (!workspaceId) return;
  const cache = loadCache();
  const prev = cache[workspaceId] || {};
  const prevGemini = prev.gemini || {};
  const nextConvScroll = patch.convScrollById
    ? pruneRecord({ ...(prevGemini.convScrollById || {}), ...patch.convScrollById })
    : prevGemini.convScrollById;

  cache[workspaceId] = {
    ...prev,
    gemini: {
      ...prevGemini,
      ...patch,
      convScrollById: nextConvScroll,
    },
    updatedAt: Date.now(),
  };
  scheduleFlush();
}

export function setGeminiConvScroll(
  workspaceId: string | null | undefined,
  convId: string | null | undefined,
  scrollTop: number
): void {
  if (!workspaceId || !convId) return;
  const clamped = Math.max(0, Math.round(scrollTop));
  const cache = loadCache();
  let ws = cache[workspaceId];
  if (!ws) {
    ws = {};
    cache[workspaceId] = ws;
  }
  let gemini = ws.gemini;
  if (!gemini) {
    gemini = {};
    ws.gemini = gemini;
  }
  let map = gemini.convScrollById;
  if (!map) {
    map = {};
    gemini.convScrollById = map;
  }
  if (map[convId] === clamped) return;

  const isNewKey = !(convId in map);
  map[convId] = clamped;
  if (isNewKey) {
    gemini.convScrollById = pruneRecord(map);
  }
  ws.updatedAt = Date.now();
  scheduleFlush();
}

export function patchEclipseViewMemory(
  workspaceId: string | null | undefined,
  patch: Partial<EclipseViewMemory>
): void {
  if (!workspaceId) return;
  const cache = loadCache();
  const prev = cache[workspaceId] || {};
  cache[workspaceId] = {
    ...prev,
    eclipse: {
      ...(prev.eclipse || {}),
      ...patch,
    },
    updatedAt: Date.now(),
  };
  scheduleFlush();
}

export function removeWorkspaceViewMemory(workspaceId: string): void {
  const cache = loadCache();
  if (cache[workspaceId]) {
    delete cache[workspaceId];
    scheduleFlush();
  }
}

export function getAllWorkspaceViewMemory(): Record<string, WorkspaceViewMemory> {
  const cache = loadCache();
  try {
    return JSON.parse(JSON.stringify(cache)) as Record<string, WorkspaceViewMemory>;
  } catch {
    return { ...cache };
  }
}

export function restoreWorkspaceViewMemory(
  incoming: Record<string, WorkspaceViewMemory> | undefined,
  mode: 'merge' | 'replace'
): void {
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
    if (mode === 'replace') {
      clearAllWorkspaceViewMemory();
    }
    return;
  }
  const current = mode === 'merge' ? loadCache() : {};
  const next: Record<string, WorkspaceViewMemory> = { ...current };
  for (const [wsId, mem] of Object.entries(incoming)) {
    if (!wsId || !mem || typeof mem !== 'object' || Array.isArray(mem)) continue;
    next[wsId] = mem;
  }
  memoryCache = next;
  flushWorkspaceViewMemoryNow();
}

export function clearAllWorkspaceViewMemory(): void {
  memoryCache = {};
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
