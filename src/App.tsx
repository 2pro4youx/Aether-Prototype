/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback, useMemo, Suspense, lazy } from 'react';
import { MotionConfig } from 'motion/react';
import { Sliders, Sparkles, MoveVertical } from 'lucide-react';
import { getBlurTransitionTimings, setBlurTransitionSpeed, useBlurTransitionSpeed } from './utils/blurTransitionSpeed';
import { GoogleAuthProvider, onAuthStateChanged, signOut, signInWithPopup, User } from 'firebase/auth';
import { auth, ensureAuthPersistence, googleProvider } from './firebase';
import {
  AVAILABLE_GEMINI_MODELS,
  setActiveGeminiApiKey,
  getActiveGeminiApiKey,
  getRememberedGoogleApiKey,
  setRememberedGoogleApiKey,
  mapClientRestModel,
  getStoredResponseLength,
  setStoredResponseLength,
} from './utils/geminiClient';
import {
  clearHiddenGoogleEventIds,
  getGoogleCalendarAccessToken,
  markGoogleEventHiddenLocally,
  mergeGoogleAndLocalEvents,
  pullGoogleCalendarEvents,
  setGoogleCalendarAccessToken,
  subscribeGoogleCalendarToken,
} from './utils/googleCalendarSync';
import {
  AppStateKey,
  AnalyticsStatePayload,
  DashboardStatePayload,
  FloatingChatMessage,
  FloatingChatStatePayload,
  GENERAL_SESSION_KEY,
  LoadedCloudState,
  PreferencesStatePayload,
  clearSyncQuotaPause,
  deleteWorkspaceDoc,
  formatCloudSyncError,
  isQuotaExceededError,
  isSyncQuotaPaused,
  loadUserCloudData,
  markSyncQuotaExceeded,
  migrateAnalyticsRecord,
  runWithConcurrency,
  sanitizeFirestoreId,
  stableStringify,
  subscribeToUserCloudData,
  upsertAppStateDoc,
  upsertWorkspaceDoc,
} from './utils/firebaseSync';
import {
  AetherBackupFileV1,
  BackupSummary,
  WorkspaceExportOptions,
  buildBackupFile,
  downloadBackupAet,
  downloadScopedBackupAet,
  mergeById,
  mergeNumberRecordMax,
} from './utils/dataBackup';
import {
  ActiveTab,
  TaskItem,
  PlannerEntry,
  ScratchpadNote,
  NotebookSource,
  OneNoteNotebook,
  OneNoteSection,
  OneNotePage,
  GeminiConversation,
  LibraryItem,
  Workspace,
  AuditLog,
  ColorPaletteId,
  ColorPalette,
  CustomPaletteConfig,
  SavedCustomPalette,
  IconPackId,
  BackgroundTextureId,
  CursorStyleId,
  DashboardCardInstance,
  DashboardCardType,
  SyllabusCourse,
  ExamScheduleEntry,
  TimetableSlot,
  TimetableLunchWindow,
  WeekdayShort,
  CalendarEventEntry,
  EclipseProposedAction,
  EclipseReminder,
  BoardState,
  BoardColumn,
  BoardTaskItem,
  SyllabusTopic,
} from './types';
import {
  BOARD_STORAGE_KEY,
  BOARD_COLOR_SWATCHES,
  createDefaultBoardState,
  createBoardColumnsFromPreset,
  applyBoardPresetToState,
  normalizeBoardState,
  mergeBoardStates,
  resolveBoardCompletionTarget,
} from './utils/boardState';
import {
  syncSingleTaskIntoTimetable,
  removeTaskFromTimetable,
  reconcileAllRepeatingTasksToTimetable,
  sortTimetableSlots,
  computeDefaultEndTime,
  WEEKDAY_ORDER,
} from './utils/taskTimetableSync';
import {
  TIMETABLE_PAUSE_EVENT,
  evaluateTimetableSlotStatus,
  getStoredTimetablePauseState,
  getWeekdayShort,
  isTimetablePausedForDay,
  parseTimeTokenToMinutes,
  setStoredTimetablePauseState,
  toLocalDateKey,
} from './utils/scheduleStatus';
import type { EclipseAppControlContext } from './utils/eclipseActions';
import {
  ECLIPSE_CLOCK_CHANGE_EVENT,
  EclipseClockState,
  dismissCompletedTimerInStorage,
  dismissEclipseAlarmInStorage,
  formatAlarmTimeLabel,
  formatClockDurationShort,
  loadEclipseClockState,
  saveEclipseClockState,
  snoozeEclipseAlarmInStorage,
} from './utils/eclipseClock';
import {
  ECLIPSE_REMINDERS_STORAGE_KEY,
  computeNextRecurringTriggerAt,
  formatReminderClockTime,
  formatReminderCountdown,
  normalizeReminderList,
  parseReminderTimeExpression,
} from './utils/eclipseReminders';
import {
  NOTIFICATION_PREFS_CHANGE_EVENT,
  dismissInAppNotificationByTag,
  ensureNotificationPermissionOnUserIntent,
  getNotificationPrefs,
  sendSystemNotification,
  startAlarmRingLoop,
  stopAlarmRingLoop,
} from './utils/systemNotifications';
import { getCursorCss, getCursorGradient } from './utils/cursorUtils';
import {
  INITIAL_TASKS,
  INITIAL_SOURCES,
  INITIAL_ONENOTE_NOTEBOOKS,
  INITIAL_GEMINI_CONVERSATIONS,
  INITIAL_LIBRARY,
  INITIAL_WORKSPACES,
  INITIAL_AUDIT_LOGS,
  generateYearStudyData,
  PALETTES,
  SOLID_PALETTES,
  DEFAULT_CUSTOM_PALETTE_CONFIG,
  DEFAULT_CUSTOM_SOLID_PALETTE_CONFIG,
  buildCustomPalette,
} from './data/mockData';

import { Dashboard } from './components/Dashboard';
import { PolygonCanvas } from './components/PolygonCanvas';
import { Header } from './components/Header';
import type {
  AppNotificationItem,
  NotificationScheduleFeed,
} from './components/NotificationCenterPopover';
import { AetherNotificationToastStack } from './components/AetherNotificationToastStack';
import { WorkspaceSelectorBar } from './components/WorkspaceSelectorBar';
import { ReleaseChangelogModal } from './components/ReleaseChangelogModal';
import { MonthlyRecapModal } from './components/analytics/MonthlyRecapModal';
import {
  isJanFirstNewYear,
  msUntilNextLocalMidnight,
  NewYearEclipseCelebration,
} from './components/NewYearEclipseCelebration';
import { EclipseSuggestionToast } from './components/dashboard/EclipseSuggestionToast';
import {
  OPEN_ECLIPSE_ASSISTANT_EVENT,
  useEclipseEnabled,
} from './utils/eclipseSuggestions';
import {
  getDaysRemainingInMonthInclusive,
  getMonthlyRecapMonthKey,
  hasEligibleMonthlyRecapActivity,
  hasSeenMonthlyRecap,
  isLastFiveDaysOfMonth,
  markMonthlyRecapSeen,
  OPEN_MONTHLY_RECAP_EVENT,
} from './utils/monthlyRecap';
import { DEFAULT_DASHBOARD_CARDS, normalizeDashboardCards } from './utils/dashboardDefaults';
import { CreateModal, type CreationItemType } from './components/CreateModal';
import { AuthOnboardingModal } from './components/AuthOnboardingModal';
import type { SettingsTabId } from './components/SettingsView';
import {
  clampGlowMultiplier,
  GLOW_MULTIPLIER_CHANGE_EVENT,
  GLOW_MULTIPLIER_STORAGE_KEY,
  usePointerSpotlightEngine,
} from './hooks/usePointerSpotlightEngine';
import { CommandPalette, type CommandPaletteActionTarget } from './components/CommandPalette';

const loadNotebookLMView = () => import('./components/NotebookLMView').then((m) => ({ default: m.NotebookLMView }));
const loadOneNoteWorkspace = () => import('./components/OneNoteWorkspace').then((m) => ({ default: m.OneNoteWorkspace }));
const loadGeminiWorkspace = () => import('./components/GeminiWorkspace').then((m) => ({ default: m.GeminiWorkspace }));
const loadLibraryView = () => import('./components/LibraryView').then((m) => ({ default: m.LibraryView }));
const loadAnalyticsView = () => import('./components/AnalyticsView').then((m) => ({ default: m.AnalyticsView }));
const loadSettingsView = () => import('./components/SettingsView').then((m) => ({ default: m.SettingsView }));
const loadFloatingGeminiChat = () => import('./components/FloatingGeminiChat').then((m) => ({ default: m.FloatingGeminiChat }));
const loadAetherIdeModal = () => import('./components/AetherIdeModal').then((m) => ({ default: m.AetherIdeModal }));

const NotebookLMView = lazy(loadNotebookLMView);
const OneNoteWorkspace = lazy(loadOneNoteWorkspace);
const GeminiWorkspace = lazy(loadGeminiWorkspace);
const LibraryView = lazy(loadLibraryView);
const AnalyticsView = lazy(loadAnalyticsView);
const SettingsView = lazy(loadSettingsView);
const FloatingGeminiChat = lazy(loadFloatingGeminiChat);
const AetherIdeModal = lazy(loadAetherIdeModal);

import { SmoothCursor } from './components/SmoothCursor';
import { NightcoreMouseController } from './components/NightcoreMouseController';
import { WorkspaceHoldEscExitHud } from './components/WorkspaceHoldEscExitHud';
import { MobileWorkspaceSwipeController } from './components/MobileWorkspaceSwipeController';
import { WindowTransitionOverlay } from './components/WindowTransitionOverlay';
import { GpuHardwarePromptModal } from './components/GpuHardwarePromptModal';
import { FpsOverlayHud } from './components/FpsOverlayHud';
import {
  WindowBlurMotionMain,
  WindowBlurPreset,
  setWindowBlurSnapshot,
} from './components/WindowBlurStage';
import { ThemeTransitionOverlay, ThemeTransitionRequest } from './components/ThemeTransitionOverlay';
import { useSmoothScroll, getLenis, resizeLenis } from './hooks/useSmoothScroll';
import { formatNightcoreSeconds, useNightcoreMouseConfig } from './utils/nightcoreMouse';
import {
  GPU_PROMPT_OPEN_EVENT,
  GpuTierChoice,
  applyGpuPromptChoice,
  getLowEndMode,
  hasAnsweredGpuPrompt,
  initializeLowEndModeFromHardware,
  markGpuPromptAnswered,
  useLowEndMode,
} from './utils/lowEndMode';
import {
  DEFAULT_GEMINI_PERSONALIZATION,
  GeminiPersonalizationConfig,
  MemoryCategory,
  getGeminiPersonalization,
  PERSONALIZATION_EVENT,
  PERSONALIZATION_STORAGE_KEY,
  resolvePreferredNames,
  sanitizePersonalizationConfig,
  setActiveAccountBaseName,
  setGeminiPersonalization,
} from './utils/personalization';
import {
  getWorkspaceViewMemory,
  patchWorkspaceViewMemory,
  patchOneNoteViewMemory,
  removeWorkspaceViewMemory,
  getAllWorkspaceViewMemory,
  restoreWorkspaceViewMemory,
  clearAllWorkspaceViewMemory,
  scheduleWorkspaceViewMemoryFlush,
} from './utils/workspaceViewMemory';
import { loadSavedCustomFonts, saveCustomFonts } from './utils/onenoteFonts';
import {
  getStoredTimelineGraphView,
  setStoredTimelineGraphView,
} from './components/analytics/StudyTimelineGraph';
import {
  putSourceBinary,
  getMultipleSourceBinaries,
  getCachedSourceBinarySync,
  deleteSourceBinary,
  persistAllUploadedBinaries,
  hydrateWorkspacesWithLocalBinaries,
  hydrateFloatingChatWithLocalBinaries,
} from './utils/localFileStore';
import {
  MANUAL_DELETED_SOURCE_EXCERPT,
  pruneExpiredWorkspaceSources,
  RemovedExpiredSourceInfo,
  setSourceArchivingDisabled,
  SOURCE_TOUCH_DEBOUNCE_MS,
  useSourceArchivingDisabled,
} from './utils/sourceRetention';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  countPendingOfflineChanges,
  loadAllOfflineSnapshots,
  loadOfflineSyncQueue,
  persistOfflineSyncQueue,
  saveOfflineSnapshot,
} from './utils/offlineWorkspaceStore';

const EMPTY_SOURCES: NotebookSource[] = [];
const EMPTY_NOTEBOOKS: OneNoteNotebook[] = [];
const EMPTY_CONVERSATIONS: GeminiConversation[] = [];

class LazySectionBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch() {
    // Graceful fallback when an uncached lazy chunk cannot be fetched offline
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full flex items-center justify-center p-8 text-center">
          <div className="max-w-sm rounded-2xl border border-slate-500/25 bg-slate-900/75 text-slate-200 px-5 py-4 text-xs space-y-2 backdrop-blur-md">
            <p className="font-semibold text-sm">This view needs an internet connection on first open</p>
            <p className="text-slate-400 leading-relaxed">
              Your Dashboard, workspaces synced offline, and saved notes remain ready without internet.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const DEFAULT_FLOATING_MESSAGES: FloatingChatMessage[] = [
  {
    id: 'm-0',
    role: 'assistant',
    text: 'Hey! How can I help you today?',
    timestamp: 'Just now',
  },
];

function mergeFloatingChatByWorkspace(
  base?: Record<string, FloatingChatMessage[]>,
  incoming?: Record<string, FloatingChatMessage[]>
): Record<string, FloatingChatMessage[]> {
  const result: Record<string, FloatingChatMessage[]> = {};
  const keys = new Set([
    ...Object.keys(base || {}),
    ...Object.keys(incoming || {}),
  ]);
  for (const key of keys) {
    const a = Array.isArray(base?.[key]) ? base![key] : [];
    const b = Array.isArray(incoming?.[key]) ? incoming![key] : [];
    if (a.length > 0 && b.length > 0) {
      result[key] = mergeById(a, b);
    } else if (b.length > 0) {
      result[key] = [...b];
    } else if (a.length > 0) {
      result[key] = [...a];
    }
  }
  return result;
}

function mergeScratchpadNotesByUpdatedAt(
  cloudNotes: ScratchpadNote[],
  localNotes: ScratchpadNote[]
): ScratchpadNote[] {
  const byId = new Map<string, ScratchpadNote>();
  const orderedIds: string[] = [];

  for (const n of cloudNotes) {
    if (!n || !n.id) continue;
    byId.set(n.id, n);
    orderedIds.push(n.id);
  }
  for (const ln of localNotes) {
    if (!ln || !ln.id) continue;
    const existing = byId.get(ln.id);
    if (!existing) {
      byId.set(ln.id, ln);
      orderedIds.push(ln.id);
      continue;
    }
    const localTs = Date.parse(ln.updatedAt || '');
    const cloudTs = Date.parse(existing.updatedAt || '');
    const localIsNewerOrEqual =
      (!Number.isFinite(cloudTs) && Number.isFinite(localTs)) ||
      (Number.isFinite(localTs) && Number.isFinite(cloudTs) && localTs >= cloudTs) ||
      (!Number.isFinite(localTs) && !Number.isFinite(cloudTs));
    byId.set(ln.id, localIsNewerOrEqual ? ln : existing);
  }
  return orderedIds.map((id) => byId.get(id)!).filter(Boolean);
}

function mergeOneNotePagesNonDestructively(
  cloudPages: OneNotePage[],
  localPages: OneNotePage[]
): OneNotePage[] {
  const byId = new Map<string, OneNotePage>();
  const orderedIds: string[] = [];

  for (const cp of cloudPages) {
    if (!cp || !cp.id) continue;
    byId.set(cp.id, cp);
    orderedIds.push(cp.id);
  }
  for (const lp of localPages) {
    if (!lp || !lp.id) continue;
    const existing = byId.get(lp.id);
    if (!existing) {
      byId.set(lp.id, lp);
      orderedIds.push(lp.id);
      continue;
    }
    const localLen = (lp.blocks || []).reduce((acc, b) => acc + (b.content?.length || 0), 0);
    const cloudLen = (existing.blocks || []).reduce((acc, b) => acc + (b.content?.length || 0), 0);
    if ((lp.blocks?.length || 0) >= (existing.blocks?.length || 0) && localLen >= cloudLen) {
      byId.set(lp.id, lp);
    }
  }
  return orderedIds.map((id) => byId.get(id)!).filter(Boolean);
}

function mergeOneNoteSectionsNonDestructively(
  cloudSections: OneNoteSection[],
  localSections: OneNoteSection[]
): OneNoteSection[] {
  const byId = new Map<string, OneNoteSection>();
  const orderedIds: string[] = [];

  for (const cs of cloudSections) {
    if (!cs || !cs.id) continue;
    byId.set(cs.id, cs);
    orderedIds.push(cs.id);
  }
  for (const ls of localSections) {
    if (!ls || !ls.id) continue;
    const existing = byId.get(ls.id);
    if (!existing) {
      byId.set(ls.id, ls);
      orderedIds.push(ls.id);
      continue;
    }
    byId.set(ls.id, {
      ...existing,
      title: ls.title || existing.title,
      color: ls.color || existing.color,
      pages: mergeOneNotePagesNonDestructively(existing.pages || [], ls.pages || []),
    });
  }
  return orderedIds.map((id) => byId.get(id)!).filter(Boolean);
}

function mergeWorkspaceNotebooksNonDestructively(
  cloudNotebooks: OneNoteNotebook[],
  localNotebooks: OneNoteNotebook[]
): OneNoteNotebook[] {
  const byId = new Map<string, OneNoteNotebook>();
  const orderedIds: string[] = [];

  for (const cnb of cloudNotebooks) {
    if (!cnb || !cnb.id) continue;
    byId.set(cnb.id, cnb);
    orderedIds.push(cnb.id);
  }
  for (const lnb of localNotebooks) {
    if (!lnb || !lnb.id) continue;
    const existing = byId.get(lnb.id);
    if (!existing) {
      byId.set(lnb.id, lnb);
      orderedIds.push(lnb.id);
      continue;
    }
    byId.set(lnb.id, {
      ...existing,
      title: lnb.title || existing.title,
      description: lnb.description || existing.description,
      sections: mergeOneNoteSectionsNonDestructively(
        existing.sections || [],
        lnb.sections || []
      ),
    });
  }
  return orderedIds.map((id) => byId.get(id)!).filter(Boolean);
}

function mergeWorkspaceNonDestructively(cloudWs: Workspace, localWs: Workspace): Workspace {
  return {
    ...cloudWs,
    name: localWs.name || cloudWs.name,
    notebooks: mergeWorkspaceNotebooksNonDestructively(
      cloudWs.notebooks || [],
      localWs.notebooks || []
    ),
    sources: mergeById(cloudWs.sources || [], localWs.sources || []),
    conversations: mergeById(cloudWs.conversations || [], localWs.conversations || []),
    chatMessages: mergeById(cloudWs.chatMessages || [], localWs.chatMessages || []),
  };
}

interface SavedAuthProfile {
  email?: string;
  name?: string;
  isGuest?: boolean;
}

function getSavedAuthProfile(): SavedAuthProfile {
  try {
    const raw = localStorage.getItem('aether_auth_user');
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return {
      email: typeof parsed?.email === 'string' ? parsed.email : undefined,
      name: typeof parsed?.name === 'string' ? parsed.name : undefined,
      isGuest: Boolean(parsed?.isGuest),
    };
  } catch {
    return {};
  }
}

function safeSetLocalStorage(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function getSyncedWsStorageKey(uid: string): string {
  return `aether_synced_ws_ids_v1_${uid}`;
}

function getPreviouslySyncedWsIds(uid: string): Set<string> {
  try {
    const raw = localStorage.getItem(getSyncedWsStorageKey(uid));
    if (!raw) return new Set<string>();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((id): id is string => typeof id === 'string' && id.length > 0));
    }
  } catch {
    // ignore storage parse error
  }
  return new Set<string>();
}

function savePreviouslySyncedWsIds(uid: string, ids: Iterable<string>): void {
  const unique = Array.from(new Set(ids)).filter((id) => typeof id === 'string' && id.length > 0);
  safeSetLocalStorage(getSyncedWsStorageKey(uid), JSON.stringify(unique));
}

/**
 * Mounts fullscreen slide-over/studio workspaces synchronously on open,
 * warm-caches them while inside Studio for instant side-button switching,
 * and defers background unmount until after reveal finishes.
 */
function useDelayedPresence(
  isOpen: boolean,
  exitDelayMs = 340,
  keepWarm = false,
  trackSlideVisibility = false,
  idleWarmDelayMs = 0
) {
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [isVisible, setIsVisible] = useState(isOpen);
  const [isDormant, setIsDormant] = useState(false);

  useEffect(() => {
    let raf1: number | null = null;
    let raf2: number | null = null;
    let exitTimer: ReturnType<typeof setTimeout> | null = null;
    let prewarmTimer: ReturnType<typeof setTimeout> | null = null;

    if (isOpen) {
      setShouldRender(true);
      setIsDormant(false);
      if (trackSlideVisibility) {
        raf1 = requestAnimationFrame(() => {
          raf2 = requestAnimationFrame(() => {
            setIsVisible(true);
          });
        });
      }
    } else {
      if (trackSlideVisibility) {
        setIsVisible(false);
      }
      // Defer dormant/unmount state until outgoing reveal/settle finishes so no <App> re-render fires mid-transition
      exitTimer = setTimeout(() => {
        if (keepWarm) {
          setIsDormant(true);
        } else {
          setIsDormant(false);
          setShouldRender(false);
        }
      }, exitDelayMs);

      if (keepWarm && idleWarmDelayMs > 0 && !shouldRender) {
        prewarmTimer = setTimeout(() => {
          setShouldRender(true);
          setIsDormant(true);
        }, idleWarmDelayMs);
      }
    }

    return () => {
      if (raf1 !== null) cancelAnimationFrame(raf1);
      if (raf2 !== null) cancelAnimationFrame(raf2);
      if (exitTimer !== null) clearTimeout(exitTimer);
      if (prewarmTimer !== null) clearTimeout(prewarmTimer);
    };
  }, [isOpen, exitDelayMs, keepWarm, trackSlideVisibility, idleWarmDelayMs, shouldRender]);

  return {
    // Synchronous mount on open prevents 1-frame empty blackout while hiding main stage
    shouldRender: isOpen || shouldRender,
    isVisible: isOpen && isVisible,
    isDormant: !isOpen && isDormant,
  };
}

// Auto-detect hardware profile once on first launch before initial React state reads
if (typeof window !== 'undefined') {
  initializeLowEndModeFromHardware();
}

const RELEASE_CHANGELOG_SEEN_KEY = 'aether_release_changelog_dec30_v275_seen_v1';

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const firebaseUserRef = useRef<User | null>(firebaseUser);
  firebaseUserRef.current = firebaseUser;
  const [authProfile, setAuthProfile] = useState<SavedAuthProfile>(() => getSavedAuthProfile());
  const authProfileRef = useRef<SavedAuthProfile>(authProfile);
  authProfileRef.current = authProfile;
  const [isCloudSyncReady, setIsCloudSyncReady] = useState(false);
  const isCloudSyncReadyRef = useRef(isCloudSyncReady);
  isCloudSyncReadyRef.current = isCloudSyncReady;
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const cloudSyncStatusRef = useRef(cloudSyncStatus);
  cloudSyncStatusRef.current = cloudSyncStatus;
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('aether_auth_user');
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return Boolean(parsed && (parsed.email || parsed.name || parsed.uid));
    } catch {
      return false;
    }
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    try {
      const raw = localStorage.getItem('aether_auth_user');
      if (!raw) return 'lander';
      const parsed = JSON.parse(raw);
      return parsed && (parsed.email || parsed.name || parsed.uid) ? 'dashboard' : 'lander';
    } catch {
      return 'lander';
    }
  });
  const activeTabRef = useRef(activeTab);
  type WarmMainTab = 'dashboard' | 'library' | 'analytics' | 'settings';
  const [visitedMainTabs, setVisitedMainTabs] = useState<WarmMainTab[]>(() =>
    activeTab === 'dashboard' ||
    activeTab === 'library' ||
    activeTab === 'analytics' ||
    activeTab === 'settings'
      ? [activeTab]
      : []
  );
  const previousTabBeforeSettingsRef = useRef<ActiveTab>('dashboard');
  const previousTabBeforeWorkspaceRef = useRef<ActiveTab>('dashboard');

  type NavHistoryEntry =
    | {
        key: string;
        kind: 'tab';
        tab: 'lander' | 'dashboard' | 'library' | 'analytics' | 'settings';
        label: string;
      }
    | {
        key: string;
        kind: 'workspace';
        workspaceId: string;
        surface: 'notebooklm' | 'onenote' | 'gemini';
        label: string;
      };
  const navBackStackRef = useRef<NavHistoryEntry[]>([]);
  const navCurrentEntryRef = useRef<NavHistoryEntry | null>(null);
  const hasEnteredAppHistoryRef = useRef(false);
  const isApplyingNavBackRef = useRef(false);
  const [backNavTarget, setBackNavTarget] = useState<NavHistoryEntry | null>(null);
  const [outsideWorkspaceTarget, setOutsideWorkspaceTarget] = useState<{
    tab: 'lander' | 'dashboard' | 'library' | 'analytics' | 'settings';
    label: string;
  } | null>(null);

  const [lowEndMode, setLowEndMode] = useLowEndMode();
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const [isOneNoteOpen, setIsOneNoteOpen] = useState(false);
  const [isGeminiWorkspaceOpen, setIsGeminiWorkspaceOpen] = useState(false);
  const [isMobileEclipseOpen, setIsMobileEclipseOpen] = useState(false);
  const isGeminiWorkspaceOpenRef = useRef(isGeminiWorkspaceOpen);
  isGeminiWorkspaceOpenRef.current = isGeminiWorkspaceOpen;
  const handleEclipseOpenChange = useCallback((open: boolean) => {
    const isViewportDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    if (isViewportDesktop && !isGeminiWorkspaceOpenRef.current) {
      setIsMobileEclipseOpen((prev) => (prev ? false : prev));
      return;
    }
    setIsMobileEclipseOpen(open);
  }, []);
  const handleOpenEclipseFromHeader = useCallback(() => {
    setIsMobileEclipseOpen(true);
    window.dispatchEvent(new CustomEvent(OPEN_ECLIPSE_ASSISTANT_EVENT));
  }, []);
  const [surfaceTransitionMode, setSurfaceTransitionMode] = useState<'slide' | 'frost'>('frost');

  // Unified smooth blur-out -> hold -> blur-in state machine for every window & studio change
  const [blurTransitionSpeed] = useBlurTransitionSpeed();
  const windowBlurTimings = useMemo(
    () => getBlurTransitionTimings(blurTransitionSpeed),
    [blurTransitionSpeed]
  );
  const windowBlurTimingsRef = useRef(windowBlurTimings);
  windowBlurTimingsRef.current = windowBlurTimings;

  // Keep studio trees warm briefly in Normal Mode; release immediately in Low-End Mode
  const keepStudiosWarm = activeTab === 'notebooklm' && !lowEndMode;
  const delayedUnmountMs = lowEndMode ? 120 : Math.max(480, windowBlurTimings.inCleanupMs + 140);
  const oneNotePresence = useDelayedPresence(
    isOneNoteOpen,
    delayedUnmountMs,
    keepStudiosWarm,
    surfaceTransitionMode === 'slide',
    keepStudiosWarm ? 1050 : 0
  );
  const geminiPresence = useDelayedPresence(
    isGeminiWorkspaceOpen,
    delayedUnmountMs,
    keepStudiosWarm,
    surfaceTransitionMode === 'slide',
    keepStudiosWarm ? 1450 : 0
  );

  const windowBlurPhaseRef = useRef<'idle' | 'out' | 'hold' | 'in'>('idle');
  const blurTransitionSeqRef = useRef(0);
  const invalidateCachedRectsRef = useRef<(() => void) | null>(null);
  const flushStudyCountersRef = useRef<((persist?: boolean) => void) | null>(null);
  const [pendingHeaderTab, setPendingHeaderTab] = useState<ActiveTab | null>(null);
  const [pendingStudioSurface, setPendingStudioSurface] = useState<'gemini' | 'notebooklm' | 'onenote' | null>(null);
  const windowBlurTimersRef = useRef<{
    outTimer: number | null;
    holdTimer: number | null;
    inTimer: number | null;
    raf1: number | null;
    raf2: number | null;
  }>({ outTimer: null, holdTimer: null, inTimer: null, raf1: null, raf2: null });

  const clearWindowBlurTimers = useCallback(() => {
    const timers = windowBlurTimersRef.current;
    if (timers.outTimer !== null) {
      window.clearTimeout(timers.outTimer);
      timers.outTimer = null;
    }
    if (timers.holdTimer !== null) {
      window.clearTimeout(timers.holdTimer);
      timers.holdTimer = null;
    }
    if (timers.inTimer !== null) {
      window.clearTimeout(timers.inTimer);
      timers.inTimer = null;
    }
    if (timers.raf1 !== null) {
      window.cancelAnimationFrame(timers.raf1);
      timers.raf1 = null;
    }
    if (timers.raf2 !== null) {
      window.cancelAnimationFrame(timers.raf2);
      timers.raf2 = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearWindowBlurTimers();
      windowBlurPhaseRef.current = 'idle';
      setWindowBlurSnapshot('idle', windowBlurTimingsRef.current);
    };
  }, [clearWindowBlurTimers]);

  const scheduleWindowBlurCommit = useCallback(
    (
      commit: () => void,
      options?: {
        mode?: 'full' | 'reveal-only';
        nextTab?: ActiveTab | null;
        nextStudioSurface?: 'gemini' | 'notebooklm' | 'onenote' | null;
        timingPreset?: WindowBlurPreset;
      }
    ) => {
      clearWindowBlurTimers();
      const seq = ++blurTransitionSeqRef.current;
      const mode = options?.mode ?? 'full';
      const preset: WindowBlurPreset = options?.timingPreset ?? 'default';
      if (options?.nextTab !== undefined) {
        setPendingHeaderTab(options.nextTab);
      }
      if (options?.nextStudioSurface !== undefined) {
        setPendingStudioSurface(options.nextStudioSurface);
      }

      // Ensure target lazy JS chunks resolve during blur-out so Suspense never flashes an empty frame on reveal
      const preloadPromises: Promise<unknown>[] = [];
      if (options?.nextTab === 'notebooklm') {
        if (options.nextStudioSurface === 'onenote') {
          preloadPromises.push(loadOneNoteWorkspace());
        } else if (options.nextStudioSurface === 'gemini') {
          preloadPromises.push(loadGeminiWorkspace());
        } else {
          preloadPromises.push(loadNotebookLMView());
        }
      } else if (options?.nextTab === 'library') {
        preloadPromises.push(loadLibraryView());
      } else if (options?.nextTab === 'analytics') {
        preloadPromises.push(loadAnalyticsView());
      } else if (options?.nextTab === 'settings') {
        preloadPromises.push(loadSettingsView());
      }
      const chunksReadyPromise =
        preloadPromises.length > 0 ? Promise.all(preloadPromises).catch(() => {}) : null;

      const baseTimings = windowBlurTimingsRef.current;
      const isLowEnd = getLowEndMode();
      const timings = isLowEnd
        ? {
            ...baseTimings,
            outSec: 0.09,
            outDelayMs: 90,
            alreadyHiddenDelayMs: 30,
            inSec: 0.12,
            inCleanupMs: 145,
          }
        : preset === 'workspace-open'
        ? {
            ...baseTimings,
            outSec: +(baseTimings.outSec * 1.28).toFixed(3),
            outDelayMs: Math.round(baseTimings.outDelayMs * 1.28),
            alreadyHiddenDelayMs: Math.round(baseTimings.alreadyHiddenDelayMs * 1.2),
            inSec: +(baseTimings.inSec * 1.56).toFixed(3),
            inCleanupMs: Math.round(baseTimings.inSec * 1.56 * 1000) + 60,
          }
        : baseTimings;

      const startRevealFromMid = () => {
        if (blurTransitionSeqRef.current !== seq) return;
        windowBlurPhaseRef.current = 'hold';
        setWindowBlurSnapshot('hold', timings, preset);
        if (options?.nextTab === 'dashboard' || options?.nextTab === 'analytics') {
          flushStudyCountersRef.current?.(false);
        }
        commit();
        if (
          typeof window !== 'undefined' &&
          options?.nextTab &&
          options.nextTab !== 'lander' &&
          options.nextTab !== 'library'
        ) {
          const lenis = getLenis();
          if (lenis) {
            lenis.scrollTo(0, { immediate: true, force: true });
          }
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
        setPendingHeaderTab((prev) => (prev !== null ? null : prev));
        setPendingStudioSurface((prev) => (prev !== null ? null : prev));

        let enteredIn = false;
        const beginIn = () => {
          if (enteredIn || blurTransitionSeqRef.current !== seq) return;
          enteredIn = true;
          const timers = windowBlurTimersRef.current;
          if (timers.raf1 !== null) {
            window.cancelAnimationFrame(timers.raf1);
            timers.raf1 = null;
          }
          if (timers.raf2 !== null) {
            window.cancelAnimationFrame(timers.raf2);
            timers.raf2 = null;
          }
          if (timers.holdTimer !== null) {
            window.clearTimeout(timers.holdTimer);
            timers.holdTimer = null;
          }
          windowBlurPhaseRef.current = 'in';
          setWindowBlurSnapshot('in', timings, preset);
          timers.inTimer = window.setTimeout(() => {
            if (blurTransitionSeqRef.current !== seq) return;
            timers.inTimer = null;
            windowBlurPhaseRef.current = 'idle';
            setWindowBlurSnapshot('idle', baseTimings, 'default');
            window.requestAnimationFrame(() => invalidateCachedRectsRef.current?.());
          }, timings.inCleanupMs);
        };

        // Safety fallback so 'hold' can never stick even if RAF is background-throttled
        windowBlurTimersRef.current.holdTimer = window.setTimeout(beginIn, 64);
        windowBlurTimersRef.current.raf1 = window.requestAnimationFrame(() => {
          windowBlurTimersRef.current.raf1 = null;
          windowBlurTimersRef.current.raf2 = window.requestAnimationFrame(() => {
            windowBlurTimersRef.current.raf2 = null;
            beginIn();
          });
        });
      };

      const revealWhenChunksReady = () => {
        if (!chunksReadyPromise) {
          startRevealFromMid();
          return;
        }
        void chunksReadyPromise.finally(() => {
          startRevealFromMid();
        });
      };

      if (mode === 'reveal-only') {
        revealWhenChunksReady();
        return;
      }

      const alreadyHidden =
        windowBlurPhaseRef.current === 'out' || windowBlurPhaseRef.current === 'hold';
      if (!alreadyHidden) {
        windowBlurPhaseRef.current = 'out';
        setWindowBlurSnapshot('out', timings, preset);
      }
      windowBlurTimersRef.current.outTimer = window.setTimeout(
        () => {
          windowBlurTimersRef.current.outTimer = null;
          revealWhenChunksReady();
        },
        alreadyHidden ? timings.alreadyHiddenDelayMs : timings.outDelayMs
      );
    },
    [clearWindowBlurTimers]
  );
  const [isMetaverseEdit, setIsMetaverseEdit] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createModalTargetFolder, setCreateModalTargetFolder] = useState<string | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const isAuthModalOpenRef = useRef(isAuthModalOpen);
  isAuthModalOpenRef.current = isAuthModalOpen;
  const [isReleaseChangelogOpen, setIsReleaseChangelogOpen] = useState(false);
  const [isMonthlyRecapOpen, setIsMonthlyRecapOpen] = useState(false);
  const autoOpenedMonthlyRecapMonthRef = useRef<string | null>(null);
  const [recapDayKey, setRecapDayKey] = useState<string>(() => new Date().toDateString());
  const [newYearCelebrationState, setNewYearCelebrationState] = useState<{
    open: boolean;
    year: number;
  }>(() => ({
    open: false,
    year: new Date().getFullYear(),
  }));
  const celebratedNewYearRef = useRef<number | null>(null);
  const [isGpuPromptOpen, setIsGpuPromptOpen] = useState(false);
  const isOnline = useOnlineStatus();
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;
  const [pendingOfflineCount, setPendingOfflineCount] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('aether_durable_sync_ledger_v1');
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      return countPendingOfflineChanges(parsed);
    } catch {
      return 0;
    }
  });

  type SyncSliceKey = 'workspaces' | AppStateKey;
  const TAB_DIRTY_SLICES_KEY = 'aether_tab_dirty_slices_v1';
  const TAB_DIRTY_WS_IDS_KEY = 'aether_tab_dirty_ws_ids_v1';
  const TAB_DELETED_WS_IDS_KEY = 'aether_tab_deleted_ws_ids_v1';
  const DURABLE_SYNC_LEDGER_KEY = 'aether_durable_sync_ledger_v1';
  const LAST_SYNCED_UID_KEY = 'aether_last_synced_uid_v1';
  const SYNC_DEVICE_ID_KEY = 'aether_sync_device_id_v1';
  const LOCAL_MODIFIED_AT_KEY = 'aether_local_modified_at_v1';
  const LAST_CLOUD_SYNC_TS_KEY = 'aether_last_cloud_sync_ts_v1';
  const PENDING_BACKUP_IMPORT_KEY = 'aether_pending_backup_import_v1';

  interface DurableSyncLedger {
    uid: string;
    dirtySlices: Partial<Record<SyncSliceKey, number>>;
    dirtyWorkspaces: Record<string, number>;
    deletedWorkspaces: Record<string, number>;
    confirmedBySlice: Partial<Record<SyncSliceKey, number>>;
    confirmedByWs: Record<string, number>;
  }

  const readDurableSyncLedger = useCallback((): DurableSyncLedger => {
    const empty: DurableSyncLedger = {
      uid: '',
      dirtySlices: {},
      dirtyWorkspaces: {},
      deletedWorkspaces: {},
      confirmedBySlice: {},
      confirmedByWs: {},
    };
    try {
      const raw = localStorage.getItem(DURABLE_SYNC_LEDGER_KEY);
      if (!raw) return empty;
      const parsed = JSON.parse(raw) as Partial<DurableSyncLedger>;
      return {
        uid: typeof parsed.uid === 'string' ? parsed.uid : '',
        dirtySlices:
          parsed.dirtySlices && typeof parsed.dirtySlices === 'object' ? { ...parsed.dirtySlices } : {},
        dirtyWorkspaces:
          parsed.dirtyWorkspaces && typeof parsed.dirtyWorkspaces === 'object'
            ? { ...parsed.dirtyWorkspaces }
            : {},
        deletedWorkspaces:
          parsed.deletedWorkspaces && typeof parsed.deletedWorkspaces === 'object'
            ? { ...parsed.deletedWorkspaces }
            : {},
        confirmedBySlice:
          parsed.confirmedBySlice && typeof parsed.confirmedBySlice === 'object'
            ? { ...parsed.confirmedBySlice }
            : {},
        confirmedByWs:
          parsed.confirmedByWs && typeof parsed.confirmedByWs === 'object'
            ? { ...parsed.confirmedByWs }
            : {},
      };
    } catch {
      return empty;
    }
  }, []);

  const writeDurableSyncLedger = useCallback((ledger: DurableSyncLedger) => {
    try {
      localStorage.setItem(DURABLE_SYNC_LEDGER_KEY, JSON.stringify(ledger));
    } catch {
      // ignore storage quota errors
    }
    setPendingOfflineCount(countPendingOfflineChanges(ledger));
    void persistOfflineSyncQueue({
      uid: ledger.uid,
      dirtySlices: ledger.dirtySlices,
      dirtyWorkspaces: ledger.dirtyWorkspaces,
      deletedWorkspaces: ledger.deletedWorkspaces,
    });
  }, []);

  const getCurrentLedgerUid = useCallback((): string => {
    if (firebaseUserRef.current?.uid) return firebaseUserRef.current.uid;
    try {
      return localStorage.getItem(LAST_SYNCED_UID_KEY) || '';
    } catch {
      return '';
    }
  }, []);

  const getSyncDeviceId = useCallback((): string => {
    try {
      const existing = localStorage.getItem(SYNC_DEVICE_ID_KEY);
      if (existing && existing.length >= 6) return existing;
      const created = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(SYNC_DEVICE_ID_KEY, created);
      return created;
    } catch {
      return 'dev-ephemeral';
    }
  }, []);

  const getLocalModifiedAt = useCallback((): number => {
    try {
      const raw = Number(localStorage.getItem(LOCAL_MODIFIED_AT_KEY) || '0');
      return Number.isFinite(raw) && raw > 0 ? raw : 0;
    } catch {
      return 0;
    }
  }, []);

  const setLocalModifiedAt = useCallback((ts: number) => {
    try {
      if (ts > 0 && Number.isFinite(ts)) {
        localStorage.setItem(LOCAL_MODIFIED_AT_KEY, String(Math.floor(ts)));
      } else {
        localStorage.removeItem(LOCAL_MODIFIED_AT_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const touchLocalModifiedAt = useCallback((): number => {
    const next = Math.max(Date.now(), getLocalModifiedAt() + 1);
    setLocalModifiedAt(next);
    return next;
  }, [getLocalModifiedAt, setLocalModifiedAt]);

  const getLastCloudSyncTs = useCallback((): number => {
    try {
      const raw = Number(localStorage.getItem(LAST_CLOUD_SYNC_TS_KEY) || '0');
      return Number.isFinite(raw) && raw > 0 ? raw : 0;
    } catch {
      return 0;
    }
  }, []);

  const setLastCloudSyncTs = useCallback((ts: number) => {
    try {
      if (ts > 0 && Number.isFinite(ts)) {
        localStorage.setItem(LAST_CLOUD_SYNC_TS_KEY, String(Math.floor(ts)));
      } else {
        localStorage.removeItem(LAST_CLOUD_SYNC_TS_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const getPendingBackupImport = useCallback((): {
    importedAt: number;
    mode: 'merge' | 'replace';
  } | null => {
    try {
      const raw = localStorage.getItem(PENDING_BACKUP_IMPORT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { importedAt?: number; mode?: string };
      if (typeof parsed?.importedAt === 'number' && parsed.importedAt > 0) {
        return {
          importedAt: parsed.importedAt,
          mode: parsed.mode === 'merge' ? 'merge' : 'replace',
        };
      }
    } catch {
      // ignore parse errors
    }
    return null;
  }, []);

  const setPendingBackupImport = useCallback(
    (meta: { importedAt: number; mode: 'merge' | 'replace' } | null) => {
      try {
        if (meta) {
          localStorage.setItem(PENDING_BACKUP_IMPORT_KEY, JSON.stringify(meta));
        } else {
          localStorage.removeItem(PENDING_BACKUP_IMPORT_KEY);
        }
      } catch {
        // ignore storage errors
      }
    },
    []
  );

  // Clean up legacy shared-localStorage dirty key so multiple tabs never poison each other
  try {
    localStorage.removeItem('aether_local_dirty_slices_v1');
  } catch {
    // ignore storage error
  }

  const cloudUnsubRef = useRef<(() => void) | null>(null);
  const knownWorkspaceIdsRef = useRef<Set<string>>(new Set());
  const knownStateKeysRef = useRef<Set<AppStateKey>>(new Set());
  const writtenHashesRef = useRef<Map<string, string>>(new Map());
  const hydratingUidRef = useRef<string | null>(null);
  const hydratingPromiseRef = useRef<Promise<{ syncedGeminiKey?: string; error?: string } | void> | null>(null);
  const hydratingRunIdRef = useRef<number>(0);
  const lastAnalyticsCloudSyncAtRef = useRef<number>(0);
  const isSigningOutRef = useRef(false);
  const prevSyncedWorkspaceIdsRef = useRef<Set<string>>(new Set());
  const pendingSyncTimersRef = useRef<{
    workspaces?: ReturnType<typeof setTimeout>;
    dashboard?: ReturnType<typeof setTimeout>;
    analytics?: ReturnType<typeof setTimeout>;
    preferences?: ReturnType<typeof setTimeout>;
    floatingChat?: ReturnType<typeof setTimeout>;
  }>({});
  const inFlightSlicesRef = useRef<Record<SyncSliceKey, number>>({
    workspaces: 0,
    dashboard: 0,
    analytics: 0,
    preferences: 0,
    floatingChat: 0,
  });
  const inFlightWorkspaceIdsRef = useRef<Map<string, number>>(new Map());
  const deferredRemoteSlicesRef = useRef<Partial<Record<AppStateKey, unknown>>>({});
  const suppressNextSyncRef = useRef<Record<SyncSliceKey, boolean>>({
    workspaces: false,
    dashboard: false,
    analytics: false,
    preferences: false,
    floatingChat: false,
  });

  // Per-tab isolated dirty tracking via sessionStorage: survives refresh in the same tab (offline safety)
  // while remaining 100% isolated across multiple open tabs/sessions of the same account.
  const localDirtySlicesRef = useRef<Set<SyncSliceKey>>(
    (() => {
      try {
        const raw = sessionStorage.getItem(TAB_DIRTY_SLICES_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const valid = new Set<SyncSliceKey>([
              'workspaces',
              'dashboard',
              'analytics',
              'preferences',
              'floatingChat',
            ]);
            return new Set(parsed.filter((k): k is SyncSliceKey => valid.has(k as SyncSliceKey)));
          }
        }
      } catch {
        // ignore storage parse error
      }
      return new Set<SyncSliceKey>();
    })()
  );

  const dirtyWorkspaceIdsRef = useRef<Set<string>>(
    (() => {
      try {
        const raw = sessionStorage.getItem(TAB_DIRTY_WS_IDS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            return new Set(parsed.filter((id): id is string => typeof id === 'string' && id.length > 0));
          }
        }
      } catch {
        // ignore storage parse error
      }
      return new Set<string>();
    })()
  );

  const pendingDeletedWorkspaceIdsRef = useRef<Set<string>>(
    (() => {
      try {
        const raw = sessionStorage.getItem(TAB_DELETED_WS_IDS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            return new Set(parsed.filter((id): id is string => typeof id === 'string' && id.length > 0));
          }
        }
      } catch {
        // ignore storage parse error
      }
      return new Set<string>();
    })()
  );

  const lastLocalWsActivityAtRef = useRef<Map<string, number>>(new Map());
  const lastLocalDashboardActivityAtRef = useRef<number>(0);

  const persistDirtySlices = useCallback(() => {
    try {
      const slices = Array.from(localDirtySlicesRef.current);
      if (slices.length === 0) {
        sessionStorage.removeItem(TAB_DIRTY_SLICES_KEY);
      } else {
        sessionStorage.setItem(TAB_DIRTY_SLICES_KEY, JSON.stringify(slices));
      }

      const wsIds = Array.from(dirtyWorkspaceIdsRef.current);
      if (wsIds.length === 0) {
        sessionStorage.removeItem(TAB_DIRTY_WS_IDS_KEY);
      } else {
        sessionStorage.setItem(TAB_DIRTY_WS_IDS_KEY, JSON.stringify(wsIds));
      }

      const delIds = Array.from(pendingDeletedWorkspaceIdsRef.current);
      if (delIds.length === 0) {
        sessionStorage.removeItem(TAB_DELETED_WS_IDS_KEY);
      } else {
        sessionStorage.setItem(TAB_DELETED_WS_IDS_KEY, JSON.stringify(delIds));
      }
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const markSliceDirty = useCallback(
    (slice: SyncSliceKey) => {
      const now = touchLocalModifiedAt();
      if (slice === 'dashboard') {
        lastLocalDashboardActivityAtRef.current = now;
      }
      if (!localDirtySlicesRef.current.has(slice)) {
        localDirtySlicesRef.current.add(slice);
        persistDirtySlices();
      }
      const ledger = readDurableSyncLedger();
      const uid = getCurrentLedgerUid();
      if (uid && !ledger.uid) ledger.uid = uid;
      ledger.dirtySlices[slice] = now;
      writeDurableSyncLedger(ledger);
    },
    [
      getCurrentLedgerUid,
      persistDirtySlices,
      readDurableSyncLedger,
      touchLocalModifiedAt,
      writeDurableSyncLedger,
    ]
  );

  const markWorkspaceDirty = useCallback(
    (workspaceId: string) => {
      if (!workspaceId) return;
      const now = touchLocalModifiedAt();
      lastLocalWsActivityAtRef.current.set(workspaceId, now);
      lastLocalWsActivityAtRef.current.set(sanitizeFirestoreId(workspaceId, 'ws'), now);
      pendingDeletedWorkspaceIdsRef.current.delete(workspaceId);
      dirtyWorkspaceIdsRef.current.add(workspaceId);
      localDirtySlicesRef.current.add('workspaces');
      persistDirtySlices();
      const ledger = readDurableSyncLedger();
      const uid = getCurrentLedgerUid();
      if (uid && !ledger.uid) ledger.uid = uid;
      delete ledger.deletedWorkspaces[workspaceId];
      ledger.dirtyWorkspaces[workspaceId] = now;
      ledger.dirtySlices.workspaces = now;
      writeDurableSyncLedger(ledger);
    },
    [
      getCurrentLedgerUid,
      persistDirtySlices,
      readDurableSyncLedger,
      touchLocalModifiedAt,
      writeDurableSyncLedger,
    ]
  );

  const markWorkspaceDeleted = useCallback(
    (workspaceId: string) => {
      if (!workspaceId) return;
      const now = touchLocalModifiedAt();
      dirtyWorkspaceIdsRef.current.delete(workspaceId);
      pendingDeletedWorkspaceIdsRef.current.add(workspaceId);
      localDirtySlicesRef.current.add('workspaces');
      persistDirtySlices();
      const ledger = readDurableSyncLedger();
      const uid = getCurrentLedgerUid();
      if (uid && !ledger.uid) ledger.uid = uid;
      delete ledger.dirtyWorkspaces[workspaceId];
      ledger.deletedWorkspaces[workspaceId] = now;
      ledger.dirtySlices.workspaces = now;
      writeDurableSyncLedger(ledger);
    },
    [
      getCurrentLedgerUid,
      persistDirtySlices,
      readDurableSyncLedger,
      touchLocalModifiedAt,
      writeDurableSyncLedger,
    ]
  );

  const handleWorkspaceLocalActivity = useCallback(
    (workspaceId: string) => {
      if (!workspaceId) return;
      markWorkspaceDirty(workspaceId);
    },
    [markWorkspaceDirty]
  );

  const isWorkspaceLocallyBusy = useCallback((workspaceId: string): boolean => {
    const safeId = sanitizeFirestoreId(workspaceId, 'ws');
    if (
      dirtyWorkspaceIdsRef.current.has(workspaceId) ||
      dirtyWorkspaceIdsRef.current.has(safeId) ||
      pendingDeletedWorkspaceIdsRef.current.has(workspaceId) ||
      pendingDeletedWorkspaceIdsRef.current.has(safeId)
    ) {
      return true;
    }
    const now = Date.now();
    if (
      now - (lastLocalWsActivityAtRef.current.get(workspaceId) || 0) < 3000 ||
      now - (lastLocalWsActivityAtRef.current.get(safeId) || 0) < 3000
    ) {
      return true;
    }
    return (
      (inFlightWorkspaceIdsRef.current.get(workspaceId) || 0) > 0 ||
      (inFlightWorkspaceIdsRef.current.get(safeId) || 0) > 0
    );
  }, []);

  const clearSliceDirty = useCallback(
    (slice: SyncSliceKey, maxTimestampMs?: number) => {
      let changed = localDirtySlicesRef.current.delete(slice);
      if (slice === 'workspaces') {
        if (dirtyWorkspaceIdsRef.current.size > 0) {
          dirtyWorkspaceIdsRef.current.clear();
          changed = true;
        }
        if (pendingDeletedWorkspaceIdsRef.current.size > 0) {
          pendingDeletedWorkspaceIdsRef.current.clear();
          changed = true;
        }
      }
      if (changed) {
        persistDirtySlices();
      }
      const ledger = readDurableSyncLedger();
      let ledgerChanged = false;
      const recordedSliceTs = ledger.dirtySlices[slice] || 0;
      if (recordedSliceTs > 0 && (maxTimestampMs === undefined || recordedSliceTs <= maxTimestampMs)) {
        delete ledger.dirtySlices[slice];
        ledgerChanged = true;
      }
      if (slice === 'workspaces') {
        for (const [id, ts] of Object.entries(ledger.dirtyWorkspaces)) {
          if (maxTimestampMs === undefined || ts <= maxTimestampMs) {
            delete ledger.dirtyWorkspaces[id];
            ledgerChanged = true;
          }
        }
        for (const [id, ts] of Object.entries(ledger.deletedWorkspaces)) {
          if (maxTimestampMs === undefined || ts <= maxTimestampMs) {
            delete ledger.deletedWorkspaces[id];
            ledgerChanged = true;
          }
        }
      }
      if (ledgerChanged) {
        writeDurableSyncLedger(ledger);
      }
    },
    [persistDirtySlices, readDurableSyncLedger, writeDurableSyncLedger]
  );

  const clearAllDirtySlices = useCallback(
    (options?: {
      maxTimestampMs?: number;
      uid?: string;
      cloudUpdatedAtBySlice?: Partial<Record<AppStateKey, number>>;
      cloudUpdatedAtByWorkspaceId?: Record<string, number>;
    }) => {
      const hadAny =
        localDirtySlicesRef.current.size > 0 ||
        dirtyWorkspaceIdsRef.current.size > 0 ||
        pendingDeletedWorkspaceIdsRef.current.size > 0;
      if (hadAny) {
        localDirtySlicesRef.current.clear();
        dirtyWorkspaceIdsRef.current.clear();
        pendingDeletedWorkspaceIdsRef.current.clear();
        persistDirtySlices();
      }
      const ledger = readDurableSyncLedger();
      const maxTs = options?.maxTimestampMs;
      if (options?.uid) {
        ledger.uid = options.uid;
      }
      for (const slice of Object.keys(ledger.dirtySlices) as SyncSliceKey[]) {
        if (maxTs === undefined || (ledger.dirtySlices[slice] || 0) <= maxTs) {
          delete ledger.dirtySlices[slice];
        }
      }
      for (const [id, ts] of Object.entries(ledger.dirtyWorkspaces)) {
        if (maxTs === undefined || ts <= maxTs) {
          delete ledger.dirtyWorkspaces[id];
        }
      }
      for (const [id, ts] of Object.entries(ledger.deletedWorkspaces)) {
        if (maxTs === undefined || ts <= maxTs) {
          delete ledger.deletedWorkspaces[id];
        }
      }
      if (options?.cloudUpdatedAtBySlice) {
        for (const [k, ts] of Object.entries(options.cloudUpdatedAtBySlice) as Array<[AppStateKey, number]>) {
          if (typeof ts === 'number' && ts > 0) {
            ledger.confirmedBySlice[k] = ts;
          }
        }
      }
      if (options?.cloudUpdatedAtByWorkspaceId) {
        for (const [k, ts] of Object.entries(options.cloudUpdatedAtByWorkspaceId)) {
          if (typeof ts === 'number' && ts > 0) {
            ledger.confirmedByWs[k] = ts;
          }
        }
      }
      writeDurableSyncLedger(ledger);
    },
    [persistDirtySlices, readDurableSyncLedger, writeDurableSyncLedger]
  );

  const clearPendingSyncTimers = useCallback(() => {
    const timers = pendingSyncTimersRef.current;
    if (timers.workspaces) clearTimeout(timers.workspaces);
    if (timers.dashboard) clearTimeout(timers.dashboard);
    if (timers.analytics) clearTimeout(timers.analytics);
    if (timers.preferences) clearTimeout(timers.preferences);
    if (timers.floatingChat) clearTimeout(timers.floatingChat);
    pendingSyncTimersRef.current = {};
  }, []);

  const markCloudSyncOk = useCallback(
    (syncedAtMs?: number) => {
      const anchor = syncedAtMs ?? Math.max(Date.now(), getLocalModifiedAt());
      setLastCloudSyncTs(anchor);
      setCloudSyncStatus('synced');
      setCloudSyncError(null);
      setLastCloudSyncAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    },
    [getLocalModifiedAt, setLastCloudSyncTs]
  );

  const markCloudSyncError = useCallback(
    (err: unknown) => {
      const msg = formatCloudSyncError(err);
      console.error('Firestore cloud sync write error:', err);
      if (isQuotaExceededError(err)) {
        markSyncQuotaExceeded();
        clearPendingSyncTimers();
        if (cloudUnsubRef.current) {
          cloudUnsubRef.current();
          cloudUnsubRef.current = null;
        }
      }
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
    },
    [clearPendingSyncTimers]
  );

  const flushAllCloudSync = useCallback(
    async (
      explicitUid?: string,
      options?: { force?: boolean; includeAnalytics?: boolean; keepalive?: boolean }
    ): Promise<boolean> => {
      const uid = explicitUid || firebaseUserRef.current?.uid || auth.currentUser?.uid;
      if (!uid || !isCloudSyncReadyRef.current) return false;
      if (!options?.force && isSyncQuotaPaused()) return false;

      const flushStartedAt = Date.now();
      const forceAll = Boolean(options?.force);
      const pendingTimersSnapshot = { ...pendingSyncTimersRef.current };
      clearPendingSyncTimers();

      const includeAnalytics = options?.includeAnalytics !== false;
      const shouldFlushSlice = (slice: SyncSliceKey): boolean => {
        if (forceAll) return slice !== 'analytics' || includeAnalytics;
        if (slice === 'analytics') {
          return (
            includeAnalytics ||
            localDirtySlicesRef.current.has('analytics') ||
            Boolean(pendingTimersSnapshot.analytics)
          );
        }
        if (slice === 'workspaces') {
          return (
            localDirtySlicesRef.current.has('workspaces') ||
            dirtyWorkspaceIdsRef.current.size > 0 ||
            pendingDeletedWorkspaceIdsRef.current.size > 0 ||
            Boolean(pendingTimersSnapshot.workspaces)
          );
        }
        return localDirtySlicesRef.current.has(slice) || Boolean(pendingTimersSnapshot[slice]);
      };

      const flushedSlices = (
        ['workspaces', 'dashboard', 'analytics', 'preferences', 'floatingChat'] as SyncSliceKey[]
      ).filter(shouldFlushSlice);

      if (flushedSlices.length === 0) {
        return true;
      }

      setCloudSyncStatus('syncing');
      setCloudSyncError(null);

      const opOpts =
        forceAll || options?.keepalive
          ? {
              ...(forceAll ? { force: true } : {}),
              ...(options?.keepalive ? { keepalive: true } : {}),
            }
          : undefined;
      for (const s of flushedSlices) {
        inFlightSlicesRef.current[s] += 1;
      }

      const trackedInFlightWsIds: string[] = [];

      try {
        const currentWorkspaces = workspacesRef.current;
        const currentIds = new Set(currentWorkspaces.map((w) => w.id));
        const sliceTasks: Array<{
          slice: SyncSliceKey;
          promise: Promise<unknown>;
          pushedWsIds?: string[];
          deletedWsIds?: string[];
        }> = [];

        if (flushedSlices.includes('workspaces')) {
          const wsTasks: Array<() => Promise<unknown>> = [];
          // ONLY delete workspace IDs explicitly deleted by this user session — NEVER infer deletions
          // from stale local workspace lists, which previously deleted workspaces created in other sessions!
          const deletedWsIds = Array.from(pendingDeletedWorkspaceIdsRef.current);
          for (const delId of deletedWsIds) {
            if (!currentIds.has(delId)) {
              const safeId = sanitizeFirestoreId(delId, 'ws');
              inFlightWorkspaceIdsRef.current.set(
                safeId,
                (inFlightWorkspaceIdsRef.current.get(safeId) || 0) + 1
              );
              trackedInFlightWsIds.push(safeId);
              wsTasks.push(() =>
                deleteWorkspaceDoc(
                  uid,
                  delId,
                  knownWorkspaceIdsRef.current,
                  writtenHashesRef.current,
                  opOpts
                )
              );
            }
          }

          const targetWorkspaces = forceAll
            ? currentWorkspaces
            : currentWorkspaces.filter((w) => dirtyWorkspaceIdsRef.current.has(w.id));
          const pushedWsIds = targetWorkspaces.map((w) => w.id);

          for (const ws of targetWorkspaces) {
            const safeId = sanitizeFirestoreId(ws.id, 'ws');
            inFlightWorkspaceIdsRef.current.set(
              safeId,
              (inFlightWorkspaceIdsRef.current.get(safeId) || 0) + 1
            );
            trackedInFlightWsIds.push(safeId);
            wsTasks.push(() =>
              upsertWorkspaceDoc(
                uid,
                ws,
                knownWorkspaceIdsRef.current,
                writtenHashesRef.current,
                opOpts
              )
            );
          }

          sliceTasks.push({
            slice: 'workspaces',
            promise: runWithConcurrency(wsTasks, 3),
            pushedWsIds,
            deletedWsIds,
          });
        }

        if (flushedSlices.includes('dashboard')) {
          sliceTasks.push({
            slice: 'dashboard',
            promise: upsertAppStateDoc(
              uid,
              'dashboard',
              latestSlicesRef.current.dashboard,
              knownStateKeysRef.current,
              writtenHashesRef.current,
              opOpts
            ),
          });
        }

        if (flushedSlices.includes('preferences')) {
          const flushTs = Date.now();
          sliceTasks.push({
            slice: 'preferences',
            promise: upsertAppStateDoc(
              uid,
              'preferences',
              {
                ...latestSlicesRef.current.preferences,
                syncMeta: {
                  updatedAtMs: flushTs,
                  deviceId: getSyncDeviceId(),
                  revision: flushTs,
                  isBackupImport: false,
                },
              },
              knownStateKeysRef.current,
              writtenHashesRef.current,
              opOpts
            ),
          });
        }

        if (flushedSlices.includes('floatingChat')) {
          sliceTasks.push({
            slice: 'floatingChat',
            promise: upsertAppStateDoc(
              uid,
              'floatingChat',
              latestSlicesRef.current.floatingChat,
              knownStateKeysRef.current,
              writtenHashesRef.current,
              opOpts
            ),
          });
        }

        if (flushedSlices.includes('analytics')) {
          sliceTasks.push({
            slice: 'analytics',
            promise: upsertAppStateDoc(
              uid,
              'analytics',
              latestSlicesRef.current.analytics,
              knownStateKeysRef.current,
              writtenHashesRef.current,
              opOpts
            ).then(() => {
              lastAnalyticsCloudSyncAtRef.current = Date.now();
              studyMetricsDirtyRef.current = false;
            }),
          });
        }

        const results = await Promise.allSettled(sliceTasks.map((t) => t.promise));
        let firstError: unknown = null;

        results.forEach((res, idx) => {
          const task = sliceTasks[idx];
          const slice = task.slice;
          if (res.status === 'fulfilled') {
            if (slice === 'workspaces') {
              prevSyncedWorkspaceIdsRef.current = currentIds;
              if (!pendingSyncTimersRef.current.workspaces) {
                task.pushedWsIds?.forEach((id) => dirtyWorkspaceIdsRef.current.delete(id));
                task.deletedWsIds?.forEach((id) => pendingDeletedWorkspaceIdsRef.current.delete(id));
                if (
                  dirtyWorkspaceIdsRef.current.size === 0 &&
                  pendingDeletedWorkspaceIdsRef.current.size === 0
                ) {
                  localDirtySlicesRef.current.delete('workspaces');
                }
                persistDirtySlices();
              }
              const ledger = readDurableSyncLedger();
              let ledgerChanged = false;
              task.pushedWsIds?.forEach((id) => {
                if ((ledger.dirtyWorkspaces[id] || 0) <= flushStartedAt) {
                  if (id in ledger.dirtyWorkspaces) {
                    delete ledger.dirtyWorkspaces[id];
                    ledgerChanged = true;
                  }
                }
              });
              task.deletedWsIds?.forEach((id) => {
                if ((ledger.deletedWorkspaces[id] || 0) <= flushStartedAt) {
                  if (id in ledger.deletedWorkspaces) {
                    delete ledger.deletedWorkspaces[id];
                    ledgerChanged = true;
                  }
                }
              });
              if (
                Object.keys(ledger.dirtyWorkspaces).length === 0 &&
                Object.keys(ledger.deletedWorkspaces).length === 0 &&
                (ledger.dirtySlices.workspaces || 0) <= flushStartedAt
              ) {
                delete ledger.dirtySlices.workspaces;
                ledgerChanged = true;
              }
              if (ledgerChanged) writeDurableSyncLedger(ledger);
            } else if (!pendingSyncTimersRef.current[slice]) {
              clearSliceDirty(slice, flushStartedAt);
            }
          } else if (firstError === null) {
            firstError = res.reason;
          }
        });

        if (firstError !== null) {
          markCloudSyncError(firstError);
          return false;
        }
        savePreviouslySyncedWsIds(uid, currentIds);
        safeSetLocalStorage(LAST_SYNCED_UID_KEY, uid);
        markCloudSyncOk();
        return true;
      } catch (err) {
        markCloudSyncError(err);
        return false;
      } finally {
        for (const s of flushedSlices) {
          inFlightSlicesRef.current[s] = Math.max(0, inFlightSlicesRef.current[s] - 1);
        }
        for (const safeId of trackedInFlightWsIds) {
          const nextCount = (inFlightWorkspaceIdsRef.current.get(safeId) || 1) - 1;
          if (nextCount <= 0) {
            inFlightWorkspaceIdsRef.current.delete(safeId);
          } else {
            inFlightWorkspaceIdsRef.current.set(safeId, nextCount);
          }
        }
      }
    },
    [
      clearPendingSyncTimers,
      clearSliceDirty,
      getSyncDeviceId,
      markCloudSyncError,
      markCloudSyncOk,
      persistDirtySlices,
      readDurableSyncLedger,
      writeDurableSyncLedger,
    ]
  );

  const handleSignOut = useCallback(async () => {
    if (isSigningOutRef.current) return;
    isSigningOutRef.current = true;
    setIsSigningOut(true);

    try {
      clearPendingSyncTimers();

      // Flush every pending local workspace, folder, note, dashboard, and preference write to Firestore BEFORE signing out & clearing local cache
      const activeFbUser = firebaseUserRef.current || auth.currentUser;
      if (activeFbUser && !isSyncQuotaPaused()) {
        if (!isCloudSyncReadyRef.current) {
          // Ensure user profile & doc existence sets exist before flushing if hydration hadn't completed
          try {
            const preload = await loadUserCloudData(activeFbUser);
            knownWorkspaceIdsRef.current = preload.knownWorkspaceIds;
            knownStateKeysRef.current = preload.knownStateKeys;
            isCloudSyncReadyRef.current = true;
          } catch {
            // Proceed to attempt flush / sign out cleanly
          }
        }
        await flushAllCloudSync(activeFbUser.uid, { includeAnalytics: true });
      }

      if (cloudUnsubRef.current) {
        cloudUnsubRef.current();
        cloudUnsubRef.current = null;
      }
      hydratingUidRef.current = null;
      hydratingPromiseRef.current = null;
      knownWorkspaceIdsRef.current.clear();
      knownStateKeysRef.current.clear();
      writtenHashesRef.current.clear();
      prevSyncedWorkspaceIdsRef.current.clear();
      inFlightWorkspaceIdsRef.current.clear();
      deferredRemoteSlicesRef.current = {};
      clearAllDirtySlices();
      setPendingBackupImport(null);
      setLocalModifiedAt(0);
      setLastCloudSyncTs(0);
      inFlightSlicesRef.current = {
        workspaces: 0,
        dashboard: 0,
        analytics: 0,
        preferences: 0,
        floatingChat: 0,
      };
      setIsCloudSyncReady(false);
      setCloudSyncStatus('idle');
      setCloudSyncError(null);
      setLastCloudSyncAt(null);
      setGoogleCalendarAccessToken(null);
      setFirebaseUser(null);
      setAuthProfile({});

      await signOut(auth).catch(() => {});

      // Clear only local browser cache on sign-out so cloud Firestore data remains untouched across devices
      [
        'aether_auth_user',
        'aether_gemini_api_key',
        'aether_gemini_api_mode',
        'aether_workspaces_v2',
        'aether_active_workspace_v2',
        'aether_sources',
        'aether_onenote',
        'aether_gemini_conversations',
        'aether_tasks',
        'aether_planners_v1',
        'aether_scratchpad_notes_v1',
        'aether_dashboard_cards_v1',
        'aether_study_matrix_deleted_v1',
        'aether_syllabus_v1',
        'aether_exam_schedule_v1',
        'aether_timetable_v1',
        'aether_local_calendar_v1',
        'aether_daily_study_seconds_v1',
        'aether_workspace_seconds_v1',
        'aether_workspace_interactions_v1',
        'aether_audit_logs_v2',
        'aether_timeline_graph_view_v1',
        'aether_analytics_breakdown_mode_v1',
        'aether_folders_v3',
        'aether_library_v2',
        'aether_floating_chat_v1',
        'aether_floating_chat_by_workspace_v1',
        'aether_local_dirty_slices_v1',
        DURABLE_SYNC_LEDGER_KEY,
        LAST_SYNCED_UID_KEY,
        PERSONALIZATION_STORAGE_KEY,
      ].forEach((k) => localStorage.removeItem(k));
      clearAllWorkspaceViewMemory();
      void Promise.all([
        saveOfflineSnapshot('workspaces', []),
        saveOfflineSnapshot('libraryItems', []),
        saveOfflineSnapshot('folders', ['Assorted Workspaces']),
        saveOfflineSnapshot('dashboard', {
          cards: DEFAULT_DASHBOARD_CARDS,
          tasks: [],
          planners: [],
          scratchpadNotes: [],
          syllabusCourses: [],
          examSchedules: [],
          timetableSlots: [],
          localCalendarEvents: [],
        }),
        persistOfflineSyncQueue({
          uid: '',
          dirtySlices: {},
          dirtyWorkspaces: {},
          deletedWorkspaces: {},
        }),
      ]);

      setActiveGeminiApiKey('');
      setSyncedGeminiKey('');
      setGeminiPersonalization(DEFAULT_GEMINI_PERSONALIZATION, { silent: true });
      setGeminiPersonalizationState(DEFAULT_GEMINI_PERSONALIZATION);
      setActiveAccountBaseName('');
      setTasks([]);
      setPlanners([]);
      setScratchpadNotes([]);
      setDashboardCards(DEFAULT_DASHBOARD_CARDS);
      setSyllabusCourses([]);
      setExamSchedules([]);
      setTimetableSlots([]);
      setLocalCalendarEvents([]);
      liveDailyStudySecondsRef.current = {};
      studyMetricsDirtyRef.current = false;
      setDailyStudySeconds({});
      setWorkspaces([]);
      setExpiredSourcesNotice([]);
      setActiveWorkspaceId('');
      pendingClosedActiveWsIdRef.current = null;
      setLibraryItems([]);
      setFolders(['Assorted Workspaces']);
      liveWorkspaceSecondsRef.current = {};
      setWorkspaceSeconds({});
      setWorkspaceInteractions({});
      setAuditLogs([]);
      setFloatingChatMessages(DEFAULT_FLOATING_MESSAGES);
      setFloatingChatByWorkspace({});

      setIsAuthenticated(false);
      setActiveTab('lander');
      setIsWorkspaceSelectorOpen(false);
      setIsOneNoteOpen(false);
      setIsGeminiWorkspaceOpen(false);
    } finally {
      isSigningOutRef.current = false;
      setIsSigningOut(false);
    }
  }, [
    clearAllDirtySlices,
    clearPendingSyncTimers,
    flushAllCloudSync,
    setLastCloudSyncTs,
    setLocalModifiedAt,
    setPendingBackupImport,
  ]);

  // Optional nonce for transitions that don't change tab/workspace props (slide mode only)
  const [transitionNonce] = useState(0);

  // Sync ref, warm-cached main tab registry & reset scroll position when entering non-library views
  useEffect(() => {
    activeTabRef.current = activeTab;
    if (!isAuthenticated) {
      setVisitedMainTabs((prev) => (prev.length === 0 ? prev : []));
    } else if (
      activeTab === 'dashboard' ||
      activeTab === 'library' ||
      activeTab === 'analytics' ||
      activeTab === 'settings'
    ) {
      setVisitedMainTabs((prev) => (prev.includes(activeTab) ? prev : [...prev, activeTab]));
    }
    if (activeTab !== 'dashboard') {
      setIsMetaverseEdit(false);
    }
    if (activeTab !== 'lander' && activeTab !== 'library') {
      const lenis = getLenis();
      if (lenis) {
        lenis.resize();
        lenis.scrollTo(0, { immediate: true, force: true });
      }
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [activeTab, isAuthenticated]);

  // Core application data stores (zero dummy data; real-time study tracking)
  const [dailyStudySeconds, setDailyStudySeconds] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('aether_daily_study_seconds_v1');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const liveDailyStudySecondsRef = useRef<Record<string, number>>(dailyStudySeconds);
  const studyMetricsDirtyRef = useRef(false);

  const studyDays = useMemo(() => {
    const hoursMap: Record<string, number> = {};
    for (const [dateKey, secs] of Object.entries(dailyStudySeconds)) {
      hoursMap[dateKey] = Number(secs) / 3600;
    }
    return generateYearStudyData(hoursMap);
  }, [dailyStudySeconds]);

  const [tasks, setTasks] = useState<TaskItem[]>(() => {
    try {
      const isReset = localStorage.getItem('aether_dashboard_reset_v1');
      if (!isReset) return [];
      const saved = localStorage.getItem('aether_tasks');
      return saved ? JSON.parse(saved) : INITIAL_TASKS;
    } catch {
      return [];
    }
  });
  useEffect(() => {
    safeSetLocalStorage('aether_tasks', JSON.stringify(tasks));
  }, [tasks]);

  const [planners, setPlanners] = useState<PlannerEntry[]>(() => {
    try {
      const saved = localStorage.getItem('aether_planners_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    safeSetLocalStorage('aether_planners_v1', JSON.stringify(planners));
  }, [planners]);

  const [scratchpadNotes, setScratchpadNotes] = useState<ScratchpadNote[]>(() => {
    try {
      const saved = localStorage.getItem('aether_scratchpad_notes_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    safeSetLocalStorage('aether_scratchpad_notes_v1', JSON.stringify(scratchpadNotes));
  }, [scratchpadNotes]);

  const [boardState, setBoardState] = useState<BoardState>(() => {
    try {
      const saved = localStorage.getItem(BOARD_STORAGE_KEY);
      return saved ? normalizeBoardState(JSON.parse(saved)) : createDefaultBoardState();
    } catch {
      return createDefaultBoardState();
    }
  });
  useEffect(() => {
    safeSetLocalStorage(BOARD_STORAGE_KEY, JSON.stringify(boardState));
  }, [boardState]);

  // Lifted Dashboard Card Layout, Curriculum & Calendar states for unified cross-device cloud sync
  const [dashboardCards, setDashboardCards] = useState<DashboardCardInstance[]>(() => {
    try {
      const saved = localStorage.getItem('aether_dashboard_cards_v1');
      if (saved) {
        return normalizeDashboardCards(JSON.parse(saved));
      }
    } catch {
      // fallback
    }
    return DEFAULT_DASHBOARD_CARDS;
  });
  useEffect(() => {
    try {
      localStorage.setItem('aether_dashboard_cards_v1', JSON.stringify(dashboardCards));
    } catch {
      // ignore quota issues
    }
  }, [dashboardCards]);

  const [syllabusCourses, setSyllabusCourses] = useState<SyllabusCourse[]>(() => {
    try {
      const saved = localStorage.getItem('aether_syllabus_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    safeSetLocalStorage('aether_syllabus_v1', JSON.stringify(syllabusCourses));
  }, [syllabusCourses]);

  const [examSchedules, setExamSchedules] = useState<ExamScheduleEntry[]>(() => {
    try {
      const saved = localStorage.getItem('aether_exam_schedule_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    safeSetLocalStorage('aether_exam_schedule_v1', JSON.stringify(examSchedules));
  }, [examSchedules]);

  const [timetableSlots, setTimetableSlots] = useState<TimetableSlot[]>(() => {
    try {
      const saved = localStorage.getItem('aether_timetable_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    safeSetLocalStorage('aether_timetable_v1', JSON.stringify(timetableSlots));
  }, [timetableSlots]);

  const [localCalendarEvents, setLocalCalendarEvents] = useState<CalendarEventEntry[]>(() => {
    try {
      const saved = localStorage.getItem('aether_local_calendar_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    safeSetLocalStorage('aether_local_calendar_v1', JSON.stringify(localCalendarEvents));
  }, [localCalendarEvents]);

  // Lifted Floating Gemini Neural Assistant (Eclipse) conversation history — unique per workspace
  const [floatingChatMessages, setFloatingChatMessages] = useState<FloatingChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem('aether_floating_chat_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return DEFAULT_FLOATING_MESSAGES;
  });
  const [floatingChatByWorkspace, setFloatingChatByWorkspace] = useState<
    Record<string, FloatingChatMessage[]>
  >(() => {
    try {
      const savedMap = localStorage.getItem('aether_floating_chat_by_workspace_v1');
      if (savedMap) {
        const parsed = JSON.parse(savedMap);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, FloatingChatMessage[]>;
        }
      }
      // One-time migration: place legacy global Eclipse chat into the general non-workspace bucket
      // so individual workspaces always start with their own strictly isolated Eclipse history.
      const legacyRaw = localStorage.getItem('aether_floating_chat_v1');
      if (legacyRaw) {
        const legacyParsed = JSON.parse(legacyRaw);
        if (Array.isArray(legacyParsed) && legacyParsed.length > 1) {
          return { __general__: legacyParsed as FloatingChatMessage[] };
        }
      }
    } catch {
      // fallback
    }
    return {};
  });
  useEffect(() => {
    void persistAllUploadedBinaries([], floatingChatMessages, undefined);
    try {
      localStorage.setItem('aether_floating_chat_v1', JSON.stringify(floatingChatMessages));
    } catch {
      // Fallback: strip large inline base64 attachments so text always persists in localStorage
      const compact = floatingChatMessages.slice(-60).map((m) => ({
        ...m,
        attachments: m.attachments?.map((att) =>
          att?.dataUrl && att.dataUrl.length > 32_000 ? { ...att, dataUrl: undefined } : att
        ),
      }));
      safeSetLocalStorage('aether_floating_chat_v1', JSON.stringify(compact));
    }
  }, [floatingChatMessages]);
  useEffect(() => {
    void persistAllUploadedBinaries([], undefined, floatingChatByWorkspace);
    const saved = safeSetLocalStorage(
      'aether_floating_chat_by_workspace_v1',
      JSON.stringify(floatingChatByWorkspace)
    );
    if (!saved) {
      // Fallback: strip large inline base64 attachments so Eclipse workspace conversation text ALWAYS persists
      const compactMap: Record<string, FloatingChatMessage[]> = {};
      for (const [k, list] of Object.entries(floatingChatByWorkspace)) {
        if (!Array.isArray(list)) continue;
        compactMap[k] = list.slice(-60).map((m) => ({
          ...m,
          attachments: m.attachments?.map((att) =>
            att?.dataUrl && att.dataUrl.length > 32_000 ? { ...att, dataUrl: undefined } : att
          ),
        }));
      }
      safeSetLocalStorage('aether_floating_chat_by_workspace_v1', JSON.stringify(compactMap));
    }
  }, [floatingChatByWorkspace]);

  // Timed Eclipse Reminders — synced locally + with cloud floatingChat slice
  const [eclipseReminders, setEclipseReminders] = useState<EclipseReminder[]>(() => {
    try {
      const saved = localStorage.getItem(ECLIPSE_REMINDERS_STORAGE_KEY);
      if (saved) {
        return normalizeReminderList(JSON.parse(saved));
      }
    } catch {
      // fallback
    }
    return [];
  });
  const eclipseRemindersRef = useRef(eclipseReminders);
  eclipseRemindersRef.current = eclipseReminders;

  useEffect(() => {
    safeSetLocalStorage(ECLIPSE_REMINDERS_STORAGE_KEY, JSON.stringify(eclipseReminders));
  }, [eclipseReminders]);

  const logAuditRef = useRef<
    ((
      action: string,
      detail: string,
      category: AuditLog['category'],
      options?: {
        workspaceId?: string;
        workspaceName?: string;
        folderName?: string;
        targetContext?: AuditLog['targetContext'];
      }
    ) => void) | null
  >(null);

  const handleCreateEclipseReminder = useCallback(
    (input: {
      title: string;
      triggerAt: number;
      notes?: string;
      workspaceId?: string;
      workspaceName?: string;
      recurrence?: 'none' | 'daily' | 'weekdays';
    }): EclipseReminder => {
      const now = Date.now();
      const newReminder: EclipseReminder = {
        id: `rem-${now}-${Math.random().toString(36).slice(2, 7)}`,
        title: (input.title || 'Reminder').trim() || 'Reminder',
        notes: input.notes?.trim() ? input.notes.trim() : undefined,
        triggerAt: Math.max(now + 1000, Math.round(input.triggerAt)),
        createdAt: now,
        status: 'scheduled',
        workspaceId: input.workspaceId,
        workspaceName: input.workspaceName,
        recurrence:
          input.recurrence === 'daily' || input.recurrence === 'weekdays'
            ? input.recurrence
            : 'none',
      };
      void ensureNotificationPermissionOnUserIntent();
      setEclipseReminders((prev) => {
        const next = [newReminder, ...prev];
        eclipseRemindersRef.current = next;
        return next;
      });
      logAuditRef.current?.(
        'Reminder Scheduled',
        `"${newReminder.title}" scheduled for ${formatReminderClockTime(newReminder.triggerAt, now)}`,
        'system'
      );
      return newReminder;
    },
    []
  );

  const handleUpdateEclipseReminder = useCallback(
    (
      id: string,
      patch: Partial<EclipseReminder> & { snoozeMinutes?: number }
    ) => {
      if (
        typeof patch.snoozeMinutes === 'number' ||
        patch.status === 'completed' ||
        patch.status === 'dismissed' ||
        patch.status === 'scheduled'
      ) {
        dismissInAppNotificationByTag(`aether-reminder-${id}`);
      }
      setEclipseReminders((prev) => {
        const next = prev.map((rem) => {
          if (rem.id !== id) return rem;
          const now = Date.now();
          if (typeof patch.snoozeMinutes === 'number' && Number.isFinite(patch.snoozeMinutes)) {
            const nextTriggerAt = now + Math.max(1, Math.round(patch.snoozeMinutes)) * 60_000;
            return {
              ...rem,
              status: 'scheduled' as const,
              triggerAt: nextTriggerAt,
              triggeredAt: undefined,
            };
          }
          const nextStatus = patch.status ?? rem.status;
          // If completing a recurring reminder, automatically schedule next occurrence!
          if (
            nextStatus === 'completed' &&
            rem.recurrence &&
            rem.recurrence !== 'none' &&
            patch.recurrence !== 'none'
          ) {
            const nextTrigger = computeNextRecurringTriggerAt(rem, now);
            if (nextTrigger) {
              return {
                ...rem,
                ...patch,
                status: 'scheduled' as const,
                triggerAt: nextTrigger,
                triggeredAt: undefined,
                completedAt: undefined,
              };
            }
          }
          return {
            ...rem,
            ...patch,
            ...(nextStatus === 'completed' && !rem.completedAt ? { completedAt: now } : {}),
            ...(nextStatus === 'scheduled' ? { triggeredAt: undefined, completedAt: undefined } : {}),
          };
        });
        eclipseRemindersRef.current = next;
        return next;
      });
    },
    []
  );

  const handleDeleteEclipseReminder = useCallback((id: string) => {
    dismissInAppNotificationByTag(`aether-reminder-${id}`);
    setEclipseReminders((prev) => {
      const next = prev.filter((r) => r.id !== id);
      eclipseRemindersRef.current = next;
      return next;
    });
  }, []);

  // Precision real-time scheduler: wakes exactly on nearest scheduled reminder + 1s heartbeat when imminent
  useEffect(() => {
    const checkDueReminders = () => {
      const now = Date.now();
      const due = eclipseRemindersRef.current.filter(
        (r) => r.status === 'scheduled' && r.triggerAt <= now + 450
      );
      if (due.length === 0) return;

      const dueIds = new Set(due.map((d) => d.id));
      setEclipseReminders((prev) => {
        const next = prev.map((r) =>
          dueIds.has(r.id) && r.status === 'scheduled'
            ? { ...r, status: 'triggered' as const, triggeredAt: now }
            : r
        );
        eclipseRemindersRef.current = next;
        return next;
      });

      for (const d of due.slice(0, 3)) {
        void sendSystemNotification({
          category: 'reminders',
          title: `Reminder: ${d.title}`,
          body: d.notes || `Scheduled for ${formatReminderClockTime(d.triggerAt, now)}`,
          tag: `aether-reminder-${d.id}`,
          dedupeKey: `rem-due:${d.id}:${d.triggerAt}`,
          requireInteraction: true,
          renotify: true,
          badge: 'REMINDER DUE',
          urgent: true,
          sound: 'reminder',
          autoDismissMs: 18_000,
          primaryAction: {
            label: 'Mark Done',
            eventName: 'aether-reminder-complete',
            detail: { reminderId: d.id },
          },
          secondaryAction: {
            label: 'Snooze +10m',
            eventName: 'aether-reminder-snooze',
            detail: { reminderId: d.id, minutes: 10 },
          },
          onClickEvent: {
            eventName: 'aether-open-eclipse-reminders',
          },
        });
      }
    };

    checkDueReminders();

    const scheduledTimes = eclipseReminders
      .filter((r) => r.status === 'scheduled')
      .map((r) => r.triggerAt);

    let exactTimer: number | undefined;
    let heartbeatMs = 15_000;
    if (scheduledTimes.length > 0) {
      const nextTriggerAt = Math.min(...scheduledTimes);
      const delayMs = Math.max(0, Math.min(2_147_483_647, nextTriggerAt - Date.now() + 60));
      exactTimer = window.setTimeout(checkDueReminders, delayMs);
      if (nextTriggerAt - Date.now() <= 5 * 60_000) {
        heartbeatMs = 1000;
      }
    }

    const fallbackInterval = window.setInterval(checkDueReminders, heartbeatMs);
    const onVisibility = () => {
      if (!document.hidden) checkDueReminders();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (exactTimer !== undefined) window.clearTimeout(exactTimer);
      window.clearInterval(fallbackInterval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [eclipseReminders]);

  // Global Eclipse Clock state snapshot + background fallback scheduler + notification action handlers
  const [eclipseClockSnapshot, setEclipseClockSnapshot] = useState<EclipseClockState>(() =>
    loadEclipseClockState()
  );

  useEffect(() => {
    const syncSnapshot = () => {
      setEclipseClockSnapshot(loadEclipseClockState());
    };
    const onClockChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ state?: EclipseClockState }>).detail;
      if (detail?.state) {
        setEclipseClockSnapshot(detail.state);
      } else {
        syncSnapshot();
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'aether_eclipse_clock_v1' || e.key === null) syncSnapshot();
    };
    window.addEventListener(ECLIPSE_CLOCK_CHANGE_EVENT, onClockChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ECLIPSE_CLOCK_CHANGE_EVENT, onClockChanged);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Global custom event handlers from OS/In-App Notification action buttons
  useEffect(() => {
    const onDismissAlarm = (e: Event) => {
      const alarmId = (e as CustomEvent<{ alarmId?: string }>).detail?.alarmId;
      if (!alarmId) return;
      stopAlarmRingLoop(alarmId);
      dismissEclipseAlarmInStorage(alarmId, 'app-action');
    };
    const onSnoozeAlarm = (e: Event) => {
      const detail = (e as CustomEvent<{ alarmId?: string; minutes?: number }>).detail;
      if (!detail?.alarmId) return;
      stopAlarmRingLoop(detail.alarmId);
      snoozeEclipseAlarmInStorage(detail.alarmId, detail.minutes ?? 5, 'app-action');
    };
    const onDismissTimer = (e: Event) => {
      const timerId = (e as CustomEvent<{ timerId?: string }>).detail?.timerId;
      if (!timerId) return;
      dismissInAppNotificationByTag(`aether-timer-${timerId}`);
      dismissCompletedTimerInStorage(timerId, 'app-action');
    };
    const onCompleteReminder = (e: Event) => {
      const reminderId = (e as CustomEvent<{ reminderId?: string }>).detail?.reminderId;
      if (!reminderId) return;
      dismissInAppNotificationByTag(`aether-reminder-${reminderId}`);
      handleUpdateEclipseReminder(reminderId, { status: 'completed' });
    };
    const onSnoozeReminder = (e: Event) => {
      const detail = (e as CustomEvent<{ reminderId?: string; minutes?: number }>).detail;
      if (!detail?.reminderId) return;
      dismissInAppNotificationByTag(`aether-reminder-${detail.reminderId}`);
      handleUpdateEclipseReminder(detail.reminderId, { snoozeMinutes: detail.minutes ?? 10 });
    };

    window.addEventListener('aether-clock-dismiss-alarm', onDismissAlarm);
    window.addEventListener('aether-clock-snooze-alarm', onSnoozeAlarm);
    window.addEventListener('aether-clock-dismiss-timer', onDismissTimer);
    window.addEventListener('aether-reminder-complete', onCompleteReminder);
    window.addEventListener('aether-reminder-snooze', onSnoozeReminder);
    return () => {
      window.removeEventListener('aether-clock-dismiss-alarm', onDismissAlarm);
      window.removeEventListener('aether-clock-snooze-alarm', onSnoozeAlarm);
      window.removeEventListener('aether-clock-dismiss-timer', onDismissTimer);
      window.removeEventListener('aether-reminder-complete', onCompleteReminder);
      window.removeEventListener('aether-reminder-snooze', onSnoozeReminder);
    };
  }, [handleUpdateEclipseReminder]);

  // Fallback Timer & Alarm background watcher (covers when FloatingGeminiChat is unmounted or tab wakes up)
  useEffect(() => {
    const checkClockFallback = () => {
      const now = Date.now();
      const cur = loadEclipseClockState();
      let mutated = false;

      const updatedTimers = cur.timers.map((t) => {
        if (t.status !== 'running' || t.endsAt === null) return t;
        // Wait 1200ms past deadline so mounted FloatingGeminiChat handles immediate tick first without racing
        if (t.endsAt + 1200 <= now) {
          mutated = true;
          void sendSystemNotification({
            category: 'timers',
            title: `Timer Complete: ${t.label}`,
            body: `${formatClockDurationShort(t.totalMs)} countdown finished.`,
            tag: `aether-timer-${t.id}`,
            dedupeKey: `timer-done:${t.id}:${t.startedAt ?? t.createdAt}`,
            requireInteraction: true,
            renotify: true,
            badge: 'TIMER DONE',
            sound: 'timer',
            autoDismissMs: 14_000,
            primaryAction: {
              label: 'Clear Timer',
              eventName: 'aether-clock-dismiss-timer',
              detail: { timerId: t.id },
            },
            onClickEvent: {
              eventName: 'aether-open-eclipse-clock',
              detail: { subView: 'timer' },
            },
          });
          return {
            ...t,
            status: 'completed' as const,
            remainingMs: 0,
            completedAt: now,
          };
        }
        return t;
      });

      const updatedAlarms = cur.alarms.map((a) => {
        if (!a.enabled || a.status !== 'scheduled' || a.nextTriggerAt === null) return a;
        if (a.nextTriggerAt + 1200 <= now) {
          mutated = true;
          startAlarmRingLoop(a.id);
          const alarmTimeLabel = formatAlarmTimeLabel(
            a.hour,
            a.minute,
            cur.preferences?.hourFormat || '12'
          );
          void sendSystemNotification({
            category: 'alarms',
            title: `Alarm: ${a.label}`,
            body: `Set for ${alarmTimeLabel} · Ringing now`,
            tag: `aether-alarm-${a.id}`,
            dedupeKey: `alarm-ring:${a.id}:${a.nextTriggerAt}`,
            requireInteraction: true,
            renotify: true,
            badge: 'ALARM',
            urgent: true,
            persistent: true,
            sound: 'none',
            primaryAction: {
              label: 'Stop Alarm',
              eventName: 'aether-clock-dismiss-alarm',
              detail: { alarmId: a.id },
            },
            secondaryAction: {
              label: 'Snooze 5m',
              eventName: 'aether-clock-snooze-alarm',
              detail: { alarmId: a.id, minutes: 5 },
            },
            onClickEvent: {
              eventName: 'aether-open-eclipse-clock',
              detail: { subView: 'alarm' },
            },
          });
          return {
            ...a,
            status: 'triggered' as const,
            triggeredAt: now,
          };
        }
        return a;
      });

      if (mutated) {
        saveEclipseClockState(
          { ...cur, timers: updatedTimers, alarms: updatedAlarms },
          { source: 'app-scheduler' }
        );
      }
    };

    const upcomingTimestamps = [
      ...eclipseClockSnapshot.timers
        .filter((t) => t.status === 'running' && t.endsAt !== null)
        .map((t) => t.endsAt as number),
      ...eclipseClockSnapshot.alarms
        .filter((a) => a.enabled && a.status === 'scheduled' && a.nextTriggerAt !== null)
        .map((a) => a.nextTriggerAt as number),
    ];

    checkClockFallback();

    let exactTimer: number | undefined;
    if (upcomingTimestamps.length > 0) {
      const nextAt = Math.min(...upcomingTimestamps);
      const delay = Math.max(200, Math.min(2_147_483_647, nextAt - Date.now() + 1400));
      exactTimer = window.setTimeout(checkClockFallback, delay);
    }

    const fallbackInterval = window.setInterval(checkClockFallback, 10_000);
    const onVisibility = () => {
      if (!document.hidden) checkClockFallback();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (exactTimer !== undefined) window.clearTimeout(exactTimer);
      window.clearInterval(fallbackInterval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [eclipseClockSnapshot]);

  // Reactive Gemini API key tracker so Settings or Onboarding key updates sync to cloud preferences immediately
  const [syncedGeminiKey, setSyncedGeminiKey] = useState<string>(() => getActiveGeminiApiKey());
  useEffect(() => {
    const handleKeyUpdate = (e: Event) => {
      const custom = e as CustomEvent<string>;
      const nextKey = (typeof custom.detail === 'string' ? custom.detail : getActiveGeminiApiKey()).trim();
      setSyncedGeminiKey(nextKey);
      const currentUser = auth.currentUser;
      if (currentUser && nextKey) {
        setRememberedGoogleApiKey(currentUser.uid, nextKey);
        latestSlicesRef.current.preferences.geminiApiKey = nextKey;
        if (
          !isSyncQuotaPaused() &&
          (knownStateKeysRef.current.has('preferences') || hydratingUidRef.current === currentUser.uid)
        ) {
          void upsertAppStateDoc(
            currentUser.uid,
            'preferences',
            latestSlicesRef.current.preferences,
            knownStateKeysRef.current,
            writtenHashesRef.current
          ).catch((err) => {
            if (isQuotaExceededError(err)) {
              markCloudSyncError(err);
            }
          });
        }
      }
    };
    window.addEventListener('aether-gemini-key-updated', handleKeyUpdate);
    return () => window.removeEventListener('aether-gemini-key-updated', handleKeyUpdate);
  }, [markCloudSyncError]);

  // Reactive Gemini Personalization state (custom name, functional memory slider + learned facts, instructions)
  const [geminiPersonalization, setGeminiPersonalizationState] = useState<GeminiPersonalizationConfig>(() =>
    getGeminiPersonalization()
  );
  const geminiPersonalizationRef = useRef<GeminiPersonalizationConfig>(geminiPersonalization);
  geminiPersonalizationRef.current = geminiPersonalization;
  const lastLocalPersonalizationChangeAtRef = useRef<number>(0);

  useEffect(() => {
    const handlePersonalizationUpdated = (e: Event) => {
      const custom = e as CustomEvent<GeminiPersonalizationConfig>;
      const next = custom.detail || getGeminiPersonalization();
      if (stableStringify(next) === stableStringify(geminiPersonalizationRef.current)) return;
      geminiPersonalizationRef.current = next;
      setGeminiPersonalizationState(next);
    };
    window.addEventListener(PERSONALIZATION_EVENT, handlePersonalizationUpdated);
    return () => window.removeEventListener(PERSONALIZATION_EVENT, handlePersonalizationUpdated);
  }, []);

  const handleUpdatePersonalization = useCallback(
    (
      updater:
        | Partial<GeminiPersonalizationConfig>
        | ((prev: GeminiPersonalizationConfig) => GeminiPersonalizationConfig)
    ) => {
      const prev = geminiPersonalizationRef.current;
      const rawNext = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      lastLocalPersonalizationChangeAtRef.current = Date.now();
      const saved = setGeminiPersonalization(rawNext);
      geminiPersonalizationRef.current = saved;
      setGeminiPersonalizationState(saved);
    },
    []
  );

  // One-time reset of legacy seeded dummy dashboard tasks (never wipes active v2 user data)
  useEffect(() => {
    if (!localStorage.getItem('aether_dashboard_reset_v1')) {
      const hasExistingUserStore = Boolean(localStorage.getItem('aether_workspaces_v2'));
      if (!hasExistingUserStore) {
        localStorage.removeItem('aether_tasks');
        localStorage.removeItem('aether_planners_v1');
        setTasks([]);
        setPlanners([]);
      }
      localStorage.setItem('aether_dashboard_reset_v1', 'true');
    }
  }, []);

  // Synchronized Multi-Workspace Studio Store (auto-prunes sources inactive for >14 days)
  const [initialPruneState] = useState(() => {
    try {
      const saved = localStorage.getItem('aether_workspaces_v2');
      const parsed: Workspace[] = saved ? JSON.parse(saved) : INITIAL_WORKSPACES;
      return pruneExpiredWorkspaceSources(Array.isArray(parsed) ? parsed : INITIAL_WORKSPACES);
    } catch {
      return { workspaces: INITIAL_WORKSPACES, changed: false, normalized: false, removed: [] as RemovedExpiredSourceInfo[] };
    }
  });
  const [workspaces, setWorkspaces] = useState<Workspace[]>(() => initialPruneState.workspaces);
  const [expiredSourcesNotice, setExpiredSourcesNotice] = useState<RemovedExpiredSourceInfo[]>(
    () => initialPruneState.removed
  );
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(() => {
    return localStorage.getItem('aether_active_workspace_v2') || '';
  });
  const [isWorkspaceSelectorOpen, setIsWorkspaceSelectorOpen] = useState(false);
  const isWorkspaceSelectorOpenRef = useRef(isWorkspaceSelectorOpen);
  isWorkspaceSelectorOpenRef.current = isWorkspaceSelectorOpen;
  const pendingClosedActiveWsIdRef = useRef<string | null>(null);

  // Clean up legacy duplicate localStorage keys once on mount instead of on every save
  useEffect(() => {
    try {
      localStorage.removeItem('aether_sources');
      localStorage.removeItem('aether_onenote');
      localStorage.removeItem('aether_gemini_conversations');
    } catch {
      // ignore
    }
  }, []);

  const persistWorkspacesToLocalStorage = useCallback((wsList: Workspace[]) => {
    void persistAllUploadedBinaries(wsList);
    void saveOfflineSnapshot('workspaces', wsList);
    try {
      localStorage.setItem('aether_workspaces_v2', JSON.stringify(wsList));
      return;
    } catch {
      // Stage 2 fallback: strip large base64 source dataUrl payloads (>50KB)
    }

    try {
      const stage2 = wsList.map((w) => ({
        ...w,
        sources: w.sources.map((s) =>
          s.dataUrl && s.dataUrl.length > 50000 ? { ...s, dataUrl: undefined } : s
        ),
      }));
      localStorage.setItem('aether_workspaces_v2', JSON.stringify(stage2));
      return;
    } catch {
      // Stage 3 fallback: strip all inline data: media URLs so text notes, chats, and workspace structure ALWAYS persist locally
    }

    try {
      const stage3 = wsList.map((w) => ({
        ...w,
        sources: w.sources.map((s) => ({
          ...s,
          dataUrl: undefined,
        })),
        notebooks: w.notebooks.map((nb) => ({
          ...nb,
          sections: nb.sections.map((sec) => ({
            ...sec,
            pages: sec.pages.map((pg) => ({
              ...pg,
              blocks: pg.blocks.map((blk) => ({
                ...blk,
                imageUrl:
                  blk.imageUrl && blk.imageUrl.startsWith('data:') && blk.imageUrl.length > 4000
                    ? undefined
                    : blk.imageUrl,
                sideImageUrl:
                  blk.sideImageUrl && blk.sideImageUrl.startsWith('data:') && blk.sideImageUrl.length > 4000
                    ? undefined
                    : blk.sideImageUrl,
              })),
            })),
          })),
        })),
        conversations: w.conversations.map((conv) => ({
          ...conv,
          messages: conv.messages.map((m) => ({
            ...m,
            attachments: m.attachments?.map((a) => ({
              ...a,
              dataUrl: a.dataUrl && a.dataUrl.length > 4000 ? '' : a.dataUrl,
            })),
          })),
        })),
      }));
      localStorage.setItem('aether_workspaces_v2', JSON.stringify(stage3));
    } catch (err) {
      console.warn('Workspace localStorage quota exceeded even after media compaction.', err);
    }
  }, []);

  // Persist structural changes (page/section/notebook/workspace add or delete) immediately to localStorage,
  // and debounce high-frequency typing at 350ms while synchronously flushing on close/hide/reload.
  const pendingLocalPersistRef = useRef<Workspace[] | null>(null);
  const localPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFirstWorkspacePersistRef = useRef(true);
  const lastWorkspaceStructSigRef = useRef<string>('');

  const computeWorkspaceStructSig = useCallback((wsList: Workspace[]): string => {
    let nbCount = 0;
    let secCount = 0;
    let pageCount = 0;
    for (const w of wsList) {
      const nbs = w.notebooks || [];
      nbCount += nbs.length;
      for (const nb of nbs) {
        const secs = nb.sections || [];
        secCount += secs.length;
        for (const sec of secs) {
          pageCount += (sec.pages || []).length;
        }
      }
    }
    return `${wsList.length}:${nbCount}:${secCount}:${pageCount}`;
  }, []);

  useEffect(() => {
    const structSig = computeWorkspaceStructSig(workspaces);
    if (isFirstWorkspacePersistRef.current) {
      isFirstWorkspacePersistRef.current = false;
      lastWorkspaceStructSigRef.current = structSig;
      return;
    }
    const isStructuralChange = structSig !== lastWorkspaceStructSigRef.current;
    lastWorkspaceStructSigRef.current = structSig;

    if (isStructuralChange) {
      if (localPersistTimerRef.current) {
        clearTimeout(localPersistTimerRef.current);
        localPersistTimerRef.current = null;
      }
      pendingLocalPersistRef.current = null;
      persistWorkspacesToLocalStorage(workspaces);
      return;
    }

    pendingLocalPersistRef.current = workspaces;
    if (localPersistTimerRef.current) clearTimeout(localPersistTimerRef.current);
    localPersistTimerRef.current = setTimeout(() => {
      localPersistTimerRef.current = null;
      const latest = pendingLocalPersistRef.current;
      pendingLocalPersistRef.current = null;
      if (latest) {
        persistWorkspacesToLocalStorage(latest);
      }
    }, 350);
  }, [workspaces, persistWorkspacesToLocalStorage, computeWorkspaceStructSig]);

  useEffect(() => {
    const flushPendingLocalPersist = () => {
      if (localPersistTimerRef.current) {
        clearTimeout(localPersistTimerRef.current);
        localPersistTimerRef.current = null;
      }
      const latest = pendingLocalPersistRef.current;
      if (latest) {
        pendingLocalPersistRef.current = null;
        persistWorkspacesToLocalStorage(latest);
      }
    };
    const handleVisChange = () => {
      if (document.visibilityState === 'hidden') flushPendingLocalPersist();
    };
    window.addEventListener('pagehide', flushPendingLocalPersist);
    window.addEventListener('beforeunload', flushPendingLocalPersist);
    document.addEventListener('visibilitychange', handleVisChange);
    return () => {
      window.removeEventListener('pagehide', flushPendingLocalPersist);
      window.removeEventListener('beforeunload', flushPendingLocalPersist);
      document.removeEventListener('visibilitychange', handleVisChange);
      flushPendingLocalPersist();
    };
  }, [persistWorkspacesToLocalStorage]);

  // Backfill & hydrate ALL locally cached uploaded PDF/document/source binaries from IndexedDB on mount
  const hydratedBinariesRef = useRef(false);
  useEffect(() => {
    if (hydratedBinariesRef.current) return;
    hydratedBinariesRef.current = true;
    const snapshotWs = workspacesRef.current;
    const snapshotFloatMsgs = latestSlicesRef.current.floatingChat.messages;
    const snapshotFloatByWs = latestSlicesRef.current.floatingChat.byWorkspace;

    void persistAllUploadedBinaries(snapshotWs, snapshotFloatMsgs, snapshotFloatByWs).then(async () => {
      const wsResult = await hydrateWorkspacesWithLocalBinaries(workspacesRef.current);
      if (wsResult.changed) {
        const wsIdToData = new Map(wsResult.workspaces.map((w) => [w.id, w]));
        suppressNextSyncRef.current.workspaces = true;
        setWorkspaces((prev) =>
          prev.map((w) => {
            const hydrated = wsIdToData.get(w.id);
            if (!hydrated) return w;
            const srcMap = new Map(hydrated.sources.map((s) => [s.id, s.dataUrl]));
            const cmMap = new Map(
              (hydrated.chatMessages || []).flatMap((m) =>
                (m.attachments || []).filter((a) => a.dataUrl).map((a) => [a.id, a.dataUrl!])
              )
            );
            const convAttMap = new Map(
              (hydrated.conversations || []).flatMap((c) =>
                (c.messages || []).flatMap((m) =>
                  (m.attachments || []).filter((a) => a.dataUrl).map((a) => [a.id, a.dataUrl!])
                )
              )
            );
            let changed = false;
            const nextSources = w.sources.map((s) => {
              if (!s.dataUrl && !s.isExpired) {
                const url = srcMap.get(s.id);
                if (url) {
                  changed = true;
                  return { ...s, dataUrl: url };
                }
              }
              return s;
            });
            const nextChatMessages = (w.chatMessages || []).map((m) => {
              if (!m.attachments?.length) return m;
              let mChanged = false;
              const nextAtts = m.attachments.map((a) => {
                if (!a.dataUrl) {
                  const url = cmMap.get(a.id);
                  if (url) {
                    mChanged = true;
                    changed = true;
                    return { ...a, dataUrl: url };
                  }
                }
                return a;
              });
              return mChanged ? { ...m, attachments: nextAtts } : m;
            });
            const nextConvs = (w.conversations || []).map((c) => {
              let cChanged = false;
              const nextMsgs = (c.messages || []).map((m) => {
                if (!m.attachments?.length) return m;
                let mChanged = false;
                const nextAtts = m.attachments.map((a) => {
                  if (!a.dataUrl) {
                    const url = convAttMap.get(a.id);
                    if (url) {
                      mChanged = true;
                      cChanged = true;
                      changed = true;
                      return { ...a, dataUrl: url };
                    }
                  }
                  return a;
                });
                return mChanged ? { ...m, attachments: nextAtts } : m;
              });
              return cChanged ? { ...c, messages: nextMsgs } : c;
            });
            return changed
              ? { ...w, sources: nextSources, chatMessages: nextChatMessages, conversations: nextConvs }
              : w;
          })
        );
      }

      const floatResult = await hydrateFloatingChatWithLocalBinaries(
        latestSlicesRef.current.floatingChat.messages,
        latestSlicesRef.current.floatingChat.byWorkspace
      );
      if (floatResult.changed) {
        suppressNextSyncRef.current.floatingChat = true;
        setFloatingChatMessages(floatResult.messages);
        if (floatResult.byWorkspace) {
          setFloatingChatByWorkspace(floatResult.byWorkspace);
        }
      }
    });
  }, []);

  // Rehydrate fuller IndexedDB snapshots & queued offline sync ledger on cold boot if localStorage was empty or compacted
  const hydratedOfflineSnapshotRef = useRef(false);
  useEffect(() => {
    if (hydratedOfflineSnapshotRef.current) return;
    hydratedOfflineSnapshotRef.current = true;
    void (async () => {
      try {
        const [snapshots, queued] = await Promise.all([
          loadAllOfflineSnapshots(),
          loadOfflineSyncQueue(),
        ]);

        if (queued) {
          const ledger = readDurableSyncLedger();
          let mergedLedger = false;
          for (const [slice, ts] of Object.entries(queued.dirtySlices || {})) {
            if (typeof ts === 'number' && ts > (ledger.dirtySlices[slice as SyncSliceKey] || 0)) {
              ledger.dirtySlices[slice as SyncSliceKey] = ts;
              localDirtySlicesRef.current.add(slice as SyncSliceKey);
              mergedLedger = true;
            }
          }
          for (const [wsId, ts] of Object.entries(queued.dirtyWorkspaces || {})) {
            if (typeof ts === 'number' && ts > (ledger.dirtyWorkspaces[wsId] || 0)) {
              ledger.dirtyWorkspaces[wsId] = ts;
              dirtyWorkspaceIdsRef.current.add(wsId);
              mergedLedger = true;
            }
          }
          for (const [delId, ts] of Object.entries(queued.deletedWorkspaces || {})) {
            if (typeof ts === 'number' && ts > (ledger.deletedWorkspaces[delId] || 0)) {
              ledger.deletedWorkspaces[delId] = ts;
              pendingDeletedWorkspaceIdsRef.current.add(delId);
              mergedLedger = true;
            }
          }
          if (mergedLedger) {
            persistDirtySlices();
            writeDurableSyncLedger(ledger);
          }
        }

        if (
          snapshots.workspaces &&
          snapshots.workspaces.length > 0 &&
          workspacesRef.current.length === 0
        ) {
          suppressNextSyncRef.current.workspaces = true;
          setWorkspaces(snapshots.workspaces);
        }
        if (
          snapshots.libraryItems &&
          snapshots.libraryItems.length > 0 &&
          libraryItemsRef.current.length === 0
        ) {
          suppressNextSyncRef.current.analytics = true;
          setLibraryItems(snapshots.libraryItems);
        }
        if (
          snapshots.folders &&
          snapshots.folders.length > 1 &&
          foldersRef.current.length <= 1
        ) {
          suppressNextSyncRef.current.analytics = true;
          setFolders(snapshots.folders);
        }
        if (snapshots.dashboard) {
          const curDash = latestSlicesRef.current.dashboard;
          const snapDash = snapshots.dashboard;
          const localHasContent =
            curDash.tasks.length > 0 ||
            curDash.planners.length > 0 ||
            (curDash.scratchpadNotes || []).some((n) => Boolean(n.content?.trim()));
          const snapHasContent =
            (snapDash.tasks?.length || 0) > 0 ||
            (snapDash.planners?.length || 0) > 0 ||
            (snapDash.scratchpadNotes || []).some((n) => Boolean(n.content?.trim()));
          if (!localHasContent && snapHasContent) {
            applyDashboardRemote(snapDash);
          }
        }
      } catch {
        // Ignore IndexedDB snapshot hydration errors
      }
    })();
  }, [persistDirtySlices, readDurableSyncLedger, writeDurableSyncLedger]);

  useEffect(() => {
    if (!activeWorkspaceId && activeTab === 'notebooklm' && workspaces.length > 0) {
      const firstOpen = workspaces.find((w) => !w.isClosed);
      if (firstOpen) {
        setActiveWorkspaceId(firstOpen.id);
      }
    }
  }, [activeWorkspaceId, workspaces, activeTab]);

  const lastSavedActiveWsIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (lastSavedActiveWsIdRef.current === activeWorkspaceId) return;
    lastSavedActiveWsIdRef.current = activeWorkspaceId;
    safeSetLocalStorage('aether_active_workspace_v2', activeWorkspaceId);
  }, [activeWorkspaceId]);

  const activeWorkspace = useMemo(() => {
    if (!activeWorkspaceId) {
      return activeTab === 'notebooklm'
        ? workspaces.find((w) => !w.isClosed) || workspaces[0] || null
        : null;
    }
    return (
      workspaces.find((w) => w.id === activeWorkspaceId) ||
      (activeTab === 'notebooklm' ? workspaces.find((w) => !w.isClosed) || workspaces[0] || null : null)
    );
  }, [workspaces, activeWorkspaceId, activeTab]);

  const sources = activeWorkspace?.sources ?? EMPTY_SOURCES;
  const oneNoteNotebooks = activeWorkspace?.notebooks ?? EMPTY_NOTEBOOKS;
  const oneNoteNotebooksRef = useRef<OneNoteNotebook[]>(oneNoteNotebooks);
  oneNoteNotebooksRef.current = oneNoteNotebooks;
  const getOneNoteNotebooks = useCallback(() => oneNoteNotebooksRef.current, []);
  const hasGeminiApiKey = Boolean(syncedGeminiKey.trim());
  const handleOpenSettingsFromAi = useCallback(() => {
    setSurfaceTransitionMode('frost');
    scheduleWindowBlurCommit(
      () => {
        setIsOneNoteOpen(false);
        setIsGeminiWorkspaceOpen(false);
        setActiveTab('settings');
      },
      { mode: 'full', nextTab: 'settings', nextStudioSurface: null }
    );
  }, [scheduleWindowBlurCommit]);
  const [eclipseSyncMode, setEclipseSyncMode] = useState<'local' | 'global'>(() => {
    try {
      return localStorage.getItem('aether_eclipse_sync_mode_v1') === 'global' ? 'global' : 'local';
    } catch {
      return 'local';
    }
  });
  const lastSavedSyncModeRef = useRef<'local' | 'global'>(eclipseSyncMode);
  useEffect(() => {
    if (lastSavedSyncModeRef.current === eclipseSyncMode) return;
    lastSavedSyncModeRef.current = eclipseSyncMode;
    safeSetLocalStorage('aether_eclipse_sync_mode_v1', eclipseSyncMode);
  }, [eclipseSyncMode]);
  const handleToggleEclipseSyncMode = useCallback(() => {
    setEclipseSyncMode((prev) => (prev === 'local' ? 'global' : 'local'));
  }, []);

  const geminiConversations = activeWorkspace?.conversations ?? EMPTY_CONVERSATIONS;
  // In Local Workspace Mode, Eclipse is scoped individually to each workspace (and '__general__' outside workspaces).
  // In Global Mode, Eclipse shares a unified synced conversation thread ('__global__') everywhere while still
  // grounding against whichever workspace is currently active.
  const isInsideWorkspaceView = activeTab === 'notebooklm' || isOneNoteOpen || isGeminiWorkspaceOpen;
  const localEclipseScopeKey = isInsideWorkspaceView && activeWorkspace?.id ? activeWorkspace.id : '__general__';
  const eclipseScopeKey = eclipseSyncMode === 'global' ? '__global__' : localEclipseScopeKey;
  const eclipseScopeKeyRef = useRef<string>(eclipseScopeKey);
  eclipseScopeKeyRef.current = eclipseScopeKey;
  const activeFloatingChatMessages = useMemo(() => {
    const wsMsgs = floatingChatByWorkspace[eclipseScopeKey];
    return Array.isArray(wsMsgs) && wsMsgs.length > 0 ? wsMsgs : DEFAULT_FLOATING_MESSAGES;
  }, [eclipseScopeKey, floatingChatByWorkspace]);

  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>(() => {
    try {
      const saved = localStorage.getItem('aether_library_v2');
      return saved ? JSON.parse(saved) : INITIAL_LIBRARY;
    } catch {
      return INITIAL_LIBRARY;
    }
  });
  const [folders, setFolders] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('aether_folders_v3');
      return saved ? JSON.parse(saved) : ['Assorted Workspaces'];
    } catch {
      return ['Assorted Workspaces'];
    }
  });

  useEffect(() => {
    safeSetLocalStorage('aether_folders_v3', JSON.stringify(folders));
    void saveOfflineSnapshot('folders', folders);
  }, [folders]);

  // One-time clean slate migration: remove obsolete v1 duplicate keys without wiping existing v2 user workspaces
  useEffect(() => {
    localStorage.removeItem('aether_sources');
    localStorage.removeItem('aether_onenote');
    localStorage.removeItem('aether_gemini_conversations');
    const isCleaned = localStorage.getItem('aether_clean_slate_v6');
    if (!isCleaned) {
      localStorage.removeItem('aether_workspaces');
      localStorage.removeItem('aether_library');
      localStorage.removeItem('aether_active_workspace');
      localStorage.removeItem('aether_folders');
      localStorage.removeItem('aether_folders_v2');
      const existingV2 = localStorage.getItem('aether_workspaces_v2');
      let hasSavedWorkspaces = false;
      if (existingV2) {
        try {
          const parsed = JSON.parse(existingV2);
          hasSavedWorkspaces = Array.isArray(parsed) && parsed.length > 0;
        } catch {
          hasSavedWorkspaces = false;
        }
      }
      if (!hasSavedWorkspaces) {
        localStorage.removeItem('aether_workspaces_v2');
        localStorage.removeItem('aether_library_v2');
        localStorage.removeItem('aether_active_workspace_v2');
        localStorage.removeItem('aether_folders_v3');
        setWorkspaces([]);
        setActiveWorkspaceId('');
        setLibraryItems([]);
        setFolders(['Assorted Workspaces']);
      }
      localStorage.setItem('aether_clean_slate_v6', 'true');
    }
  }, []);

  // Real-time Workspace Analytics & Interaction Audit state (starts clean with 0 dummy entries)
  const [workspaceSeconds, setWorkspaceSeconds] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('aether_workspace_seconds_v1');
      return saved ? migrateAnalyticsRecord(JSON.parse(saved)) : {};
    } catch {
      return {};
    }
  });
  const liveWorkspaceSecondsRef = useRef<Record<string, number>>(workspaceSeconds);
  const [studioSurfaceSeconds, setStudioSurfaceSeconds] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('aether_studio_surface_seconds_v1');
      return saved ? migrateAnalyticsRecord(JSON.parse(saved)) : {};
    } catch {
      return {};
    }
  });
  const liveStudioSurfaceSecondsRef = useRef<Record<string, number>>(studioSurfaceSeconds);
  const [workspaceInteractions, setWorkspaceInteractions] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('aether_workspace_interactions_v1');
      return saved ? migrateAnalyticsRecord(JSON.parse(saved)) : {};
    } catch {
      return {};
    }
  });
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => {
    try {
      const isReset = localStorage.getItem('aether_analytics_reset_v1');
      if (!isReset) return [];
      const saved = localStorage.getItem('aether_audit_logs_v2');
      return saved ? JSON.parse(saved) : INITIAL_AUDIT_LOGS;
    } catch {
      return [];
    }
  });

  // One-time reset of legacy dummy analytics & audit logs
  useEffect(() => {
    if (!localStorage.getItem('aether_analytics_reset_v1')) {
      localStorage.removeItem('aether_workspace_seconds_v1');
      localStorage.removeItem('aether_studio_surface_seconds_v1');
      localStorage.removeItem('aether_workspace_interactions_v1');
      localStorage.removeItem('aether_audit_logs_v2');
      localStorage.setItem('aether_analytics_reset_v1', 'true');
      liveWorkspaceSecondsRef.current = {};
      liveStudioSurfaceSecondsRef.current = {};
      setWorkspaceSeconds({});
      setStudioSurfaceSeconds({});
      setWorkspaceInteractions({});
      setAuditLogs([]);
    }
  }, []);

  useEffect(() => {
    safeSetLocalStorage('aether_workspace_interactions_v1', JSON.stringify(workspaceInteractions));
  }, [workspaceInteractions]);

  useEffect(() => {
    safeSetLocalStorage('aether_audit_logs_v2', JSON.stringify(auditLogs));
  }, [auditLogs]);

  const [libraryFolderSignal, setLibraryFolderSignal] = useState<{ folder: string; nonce: number } | null>(null);

  // Settings, Theme & Palettes
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('aether_dark_mode');
    return saved !== null ? JSON.parse(saved) : true;
  });

  const lastLocalPaletteChangeAtRef = useRef<number>(0);
  const [themeTransition, setThemeTransition] = useState<ThemeTransitionRequest | null>(null);
  const themeSwapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const themeClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (themeSwapTimerRef.current) clearTimeout(themeSwapTimerRef.current);
      if (themeClearTimerRef.current) clearTimeout(themeClearTimerRef.current);
    };
  }, []);

  const handleToggleDarkMode = useCallback(
    (newDark: boolean) => {
      if (newDark === darkMode) return;
      lastLocalPaletteChangeAtRef.current = Date.now();

      if (themeSwapTimerRef.current) clearTimeout(themeSwapTimerRef.current);
      if (themeClearTimerRef.current) clearTimeout(themeClearTimerRef.current);

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      const reqId = Date.now();
      setThemeTransition({ id: reqId, fromDark: darkMode, toDark: newDark });

      // Flip light/dark theme at exact optical blur & Sun <-> Moon morph peak
      themeSwapTimerRef.current = setTimeout(() => {
        document.documentElement.dataset.themeSwitching = 'true';
        setDarkMode(newDark);
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            delete document.documentElement.dataset.themeSwitching;
          });
        });
        themeSwapTimerRef.current = null;
      }, prefersReducedMotion ? 70 : 270);

      // Unmount overlay cleanly after optical 32px -> 0px reveal finishes
      themeClearTimerRef.current = setTimeout(() => {
        delete document.documentElement.dataset.themeSwitching;
        setThemeTransition((cur) => (cur?.id === reqId ? null : cur));
        themeClearTimerRef.current = null;
      }, prefersReducedMotion ? 320 : 1060);
    },
    [darkMode]
  );

  const [activePaletteId, setActivePaletteId] = useState<ColorPaletteId>(() => {
    const saved = localStorage.getItem('aether_palette') as string | null;
    if (!saved || saved === 'atom') return 'titanium-mono';
    return saved as ColorPaletteId;
  });

  const [customPaletteConfig, setCustomPaletteConfig] = useState<CustomPaletteConfig>(() => {
    try {
      const saved = localStorage.getItem('aether_custom_palette');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed.primary === 'string' && typeof parsed.accent === 'string') {
          return { ...DEFAULT_CUSTOM_PALETTE_CONFIG, ...parsed };
        }
      }
    } catch {
      // ignore malformed saved custom palette
    }
    return DEFAULT_CUSTOM_PALETTE_CONFIG;
  });

  const SAVED_CUSTOM_PALETTES_STORAGE_KEY = 'aether_saved_custom_palettes_v1';

  const [savedCustomPalettes, setSavedCustomPalettes] = useState<SavedCustomPalette[]>(() => {
    try {
      const saved = localStorage.getItem(SAVED_CUSTOM_PALETTES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (item): item is SavedCustomPalette =>
              Boolean(
                item &&
                  typeof item.id === 'string' &&
                  item.id.trim() &&
                  typeof item.primary === 'string' &&
                  typeof item.accent === 'string'
              )
          );
        }
      }
    } catch {
      // ignore malformed saved custom palettes
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_CUSTOM_PALETTES_STORAGE_KEY, JSON.stringify(savedCustomPalettes));
    } catch {
      // ignore quota errors
    }
  }, [savedCustomPalettes]);

  useEffect(() => {
    localStorage.setItem('aether_custom_palette', JSON.stringify(customPaletteConfig));
  }, [customPaletteConfig]);

  const CUSTOM_SOLID_PALETTE_STORAGE_KEY = 'aether_custom_solid_palette_v1';
  const SAVED_CUSTOM_SOLID_PALETTES_STORAGE_KEY = 'aether_saved_custom_solid_palettes_v1';

  const [customSolidPaletteConfig, setCustomSolidPaletteConfig] = useState<CustomPaletteConfig>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_SOLID_PALETTE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed.primary === 'string') {
          return {
            ...DEFAULT_CUSTOM_SOLID_PALETTE_CONFIG,
            ...parsed,
            accent: parsed.primary,
            isSolid: true,
          };
        }
      }
    } catch {
      // ignore malformed saved solid custom palette
    }
    return DEFAULT_CUSTOM_SOLID_PALETTE_CONFIG;
  });

  const [savedCustomSolidPalettes, setSavedCustomSolidPalettes] = useState<SavedCustomPalette[]>(() => {
    try {
      const saved = localStorage.getItem(SAVED_CUSTOM_SOLID_PALETTES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed
            .filter(
              (item): item is SavedCustomPalette =>
                Boolean(item && typeof item.id === 'string' && item.id.trim() && typeof item.primary === 'string')
            )
            .map((item) => ({ ...item, accent: item.primary, isSolid: true }));
        }
      }
    } catch {
      // ignore malformed saved custom solid palettes
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_SOLID_PALETTE_STORAGE_KEY, JSON.stringify(customSolidPaletteConfig));
    } catch {
      // ignore storage quota errors
    }
  }, [customSolidPaletteConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_CUSTOM_SOLID_PALETTES_STORAGE_KEY, JSON.stringify(savedCustomSolidPalettes));
    } catch {
      // ignore storage quota errors
    }
  }, [savedCustomSolidPalettes]);

  const ICON_PACK_STORAGE_KEY = 'aether_icon_pack_v1';
  const BACKGROUND_TEXTURE_STORAGE_KEY = 'aether_background_texture_v1';

  const [iconPack, setIconPack] = useState<IconPackId>(() => {
    try {
      const saved = localStorage.getItem(ICON_PACK_STORAGE_KEY);
      if (saved === 'gradient' || saved === 'white' || saved === 'black') return saved;
    } catch {
      // ignore storage errors
    }
    return 'gradient';
  });

  const [backgroundTexture, setBackgroundTexture] = useState<BackgroundTextureId>(() => {
    try {
      const saved = localStorage.getItem(BACKGROUND_TEXTURE_STORAGE_KEY);
      if (saved === 'none' || saved === 'dots' || saved === 'topographic') return saved;
    } catch {
      // ignore storage errors
    }
    return 'none';
  });

  useEffect(() => {
    try {
      localStorage.setItem(ICON_PACK_STORAGE_KEY, iconPack);
    } catch {
      // ignore storage quota errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.iconPack = iconPack;
    }
  }, [iconPack]);

  useEffect(() => {
    try {
      localStorage.setItem(BACKGROUND_TEXTURE_STORAGE_KEY, backgroundTexture);
    } catch {
      // ignore storage quota errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.bgTexture = backgroundTexture;
    }
  }, [backgroundTexture]);

  const resolvePaletteById = useCallback(
    (
      id: ColorPaletteId,
      draft: CustomPaletteConfig,
      savedList: SavedCustomPalette[],
      solidDraft: CustomPaletteConfig = DEFAULT_CUSTOM_SOLID_PALETTE_CONFIG,
      savedSolidList: SavedCustomPalette[] = []
    ): ColorPalette => {
      if (id === 'custom') return buildCustomPalette(draft, 'custom');
      if (id.startsWith('custom:')) {
        const targetId = id.slice('custom:'.length);
        const found = savedList.find((item) => item.id === targetId);
        if (found) return buildCustomPalette(found, id);
        return buildCustomPalette(draft, 'custom');
      }
      if (id === 'custom-solid') return buildCustomPalette({ ...solidDraft, isSolid: true }, 'custom-solid');
      if (id.startsWith('custom-solid:')) {
        const targetId = id.slice('custom-solid:'.length);
        const found = savedSolidList.find((item) => item.id === targetId);
        if (found) return buildCustomPalette({ ...found, isSolid: true }, id);
        return buildCustomPalette({ ...solidDraft, isSolid: true }, 'custom-solid');
      }
      const solidMatch = SOLID_PALETTES.find((p) => p.id === id);
      if (solidMatch) return solidMatch;
      return PALETTES.find((p) => p.id === id) || PALETTES[0];
    },
    []
  );

  // Top-to-bottom glowing blur morph animation state on color theme palette change
  const [paletteMorph, setPaletteMorph] = useState<{
    id: number;
    palette: ColorPalette;
  } | null>(null);
  const paletteMorphTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSelectPalette = useCallback((id: ColorPaletteId) => {
    if (id === activePaletteId) return;
    lastLocalPaletteChangeAtRef.current = Date.now();
    const nextPalette = resolvePaletteById(
      id,
      customPaletteConfig,
      savedCustomPalettes,
      customSolidPaletteConfig,
      savedCustomSolidPalettes
    );

    // Play the signature Window Change animation + color wave morph whenever switching palettes/gradient-solid on live workspace tabs
    if (activeTabRef.current !== 'lander') {
      setPaletteMorph({
        id: Date.now(),
        palette: nextPalette,
      });

      scheduleWindowBlurCommit(
        () => {
          setActivePaletteId(id);
        },
        { mode: 'full' }
      );

      if (paletteMorphTimeoutRef.current) {
        clearTimeout(paletteMorphTimeoutRef.current);
      }
      paletteMorphTimeoutRef.current = setTimeout(() => {
        setPaletteMorph(null);
      }, 900);
    } else {
      setActivePaletteId(id);
    }
  }, [activePaletteId, customPaletteConfig, savedCustomPalettes, customSolidPaletteConfig, savedCustomSolidPalettes, resolvePaletteById, scheduleWindowBlurCommit]);

  const handleLanderPaletteChange = useCallback((id: ColorPaletteId) => {
    lastLocalPaletteChangeAtRef.current = Date.now();
    setActivePaletteId(id);
  }, []);

  const handleUpdateCustomPalette = useCallback(
    (updates: Partial<CustomPaletteConfig>, activate: boolean = true) => {
      lastLocalPaletteChangeAtRef.current = Date.now();
      setCustomPaletteConfig((prev) => ({ ...prev, ...updates }));
      if (activate && activePaletteId !== 'custom') {
        setActivePaletteId('custom');
      }
    },
    [activePaletteId]
  );

  const handleSaveCustomPalette = useCallback(
    (config: CustomPaletteConfig, existingId?: string): string => {
      lastLocalPaletteChangeAtRef.current = Date.now();
      const safeCursorColor =
        config.cursorColor && /^#[0-9A-Fa-f]{6}$/.test(config.cursorColor)
          ? config.cursorColor
          : undefined;
      const safeCursorAccent =
        config.cursorAccent && /^#[0-9A-Fa-f]{6}$/.test(config.cursorAccent)
          ? config.cursorAccent
          : undefined;
      const sanitized: CustomPaletteConfig = {
        name: (config.name || '').trim() || 'Custom Palette',
        primary: /^#[0-9A-Fa-f]{6}$/.test(config.primary) ? config.primary : DEFAULT_CUSTOM_PALETTE_CONFIG.primary,
        accent: /^#[0-9A-Fa-f]{6}$/.test(config.accent) ? config.accent : DEFAULT_CUSTOM_PALETTE_CONFIG.accent,
        bgDark: /^#[0-9A-Fa-f]{6}$/.test(config.bgDark) ? config.bgDark : DEFAULT_CUSTOM_PALETTE_CONFIG.bgDark,
        ...(safeCursorColor ? { cursorColor: safeCursorColor } : {}),
        ...(safeCursorAccent ? { cursorAccent: safeCursorAccent } : {}),
      };
      const targetId =
        existingId && savedCustomPalettes.some((p) => p.id === existingId)
          ? existingId
          : `pal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

      setSavedCustomPalettes((prev) => {
        const idx = prev.findIndex((p) => p.id === targetId);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...prev[idx], ...sanitized };
          return next;
        }
        return [
          {
            id: targetId,
            ...sanitized,
            createdAt: Date.now(),
          },
          ...prev,
        ];
      });
      setCustomPaletteConfig(sanitized);
      setActivePaletteId(`custom:${targetId}` as ColorPaletteId);
      return targetId;
    },
    [savedCustomPalettes]
  );

  const handleDeleteSavedCustomPalette = useCallback(
    (id: string) => {
      lastLocalPaletteChangeAtRef.current = Date.now();
      setSavedCustomPalettes((prev) => prev.filter((p) => p.id !== id));
      if (activePaletteId === `custom:${id}`) {
        setActivePaletteId('titanium-mono');
      }
    },
    [activePaletteId]
  );

  const handleUpdateCustomSolidPalette = useCallback(
    (updates: Partial<CustomPaletteConfig>, activate: boolean = true) => {
      lastLocalPaletteChangeAtRef.current = Date.now();
      setCustomSolidPaletteConfig((prev) => {
        const nextPrimary = updates.primary ?? prev.primary;
        return {
          ...prev,
          ...updates,
          primary: nextPrimary,
          accent: nextPrimary,
          isSolid: true,
        };
      });
      if (activate && activePaletteId !== 'custom-solid') {
        setActivePaletteId('custom-solid');
      }
    },
    [activePaletteId]
  );

  const handleSaveCustomSolidPalette = useCallback(
    (config: CustomPaletteConfig, existingId?: string): string => {
      lastLocalPaletteChangeAtRef.current = Date.now();
      const safePrimary = /^#[0-9A-Fa-f]{6}$/.test(config.primary)
        ? config.primary
        : DEFAULT_CUSTOM_SOLID_PALETTE_CONFIG.primary;
      const safeCursorColor =
        config.cursorColor && /^#[0-9A-Fa-f]{6}$/.test(config.cursorColor)
          ? config.cursorColor
          : undefined;
      const sanitized: CustomPaletteConfig = {
        name: (config.name || '').trim() || 'Solid Palette',
        primary: safePrimary,
        accent: safePrimary,
        bgDark: /^#[0-9A-Fa-f]{6}$/.test(config.bgDark)
          ? config.bgDark
          : DEFAULT_CUSTOM_SOLID_PALETTE_CONFIG.bgDark,
        ...(safeCursorColor ? { cursorColor: safeCursorColor } : {}),
        isSolid: true,
      };
      const targetId =
        existingId && savedCustomSolidPalettes.some((p) => p.id === existingId)
          ? existingId
          : `spal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

      setSavedCustomSolidPalettes((prev) => {
        const idx = prev.findIndex((p) => p.id === targetId);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...prev[idx], ...sanitized };
          return next;
        }
        return [
          {
            id: targetId,
            ...sanitized,
            createdAt: Date.now(),
          },
          ...prev,
        ];
      });
      setCustomSolidPaletteConfig(sanitized);
      setActivePaletteId(`custom-solid:${targetId}` as ColorPaletteId);
      return targetId;
    },
    [savedCustomSolidPalettes]
  );

  const handleDeleteSavedCustomSolidPalette = useCallback(
    (id: string) => {
      lastLocalPaletteChangeAtRef.current = Date.now();
      setSavedCustomSolidPalettes((prev) => prev.filter((p) => p.id !== id));
      if (activePaletteId === `custom-solid:${id}`) {
        setActivePaletteId('solid-titanium');
      }
    },
    [activePaletteId]
  );
  const LAST_AI_MODEL_STORAGE_KEY = 'aether_last_ai_model_v1';
  const lastLocalModelChangeAtRef = useRef<number>(0);
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(LAST_AI_MODEL_STORAGE_KEY);
      if (saved && saved.trim()) {
        const normalized = mapClientRestModel(saved.trim());
        if (AVAILABLE_GEMINI_MODELS.some((m) => m.id === normalized)) {
          return normalized;
        }
        return normalized;
      }
    } catch {
      // Ignore storage access errors
    }
    return 'gemini-3.5-flash-lite';
  });

  useEffect(() => {
    try {
      localStorage.setItem(LAST_AI_MODEL_STORAGE_KEY, selectedModel);
    } catch {
      // Ignore storage quota errors
    }
  }, [selectedModel]);
  const [enableThinking, setEnableThinking] = useState<boolean>(false);

  // Precision Cursor Style & Dynamic Color Adapter Slider (0 to 100)
  const [cursorStyle, setCursorStyle] = useState<CursorStyleId>(() => {
    const saved = localStorage.getItem('aether_cursor_style') as CursorStyleId;
    const migratedDefault = localStorage.getItem('aether_cursor_default_v3');
    if (!migratedDefault) {
      localStorage.setItem('aether_cursor_default_v3', '1');
      if (!saved || saved === 'chevron' || saved === 'circle' || saved === 'default') return 'arrow';
    }
    if (saved === 'default') return 'arrow';
    if (saved === 'white-circle') return 'circle';
    if (saved === 'white-plus' || saved === 'white-crosshair') return 'crosshair';
    if (saved === 'white-cross') return 'cross';
    if (saved === 'white-pen') return 'pen';
    return saved || 'arrow';
  });
  const [cursorColorAdapter, setCursorColorAdapter] = useState<number>(() => {
    const saved = localStorage.getItem('aether_cursor_adapter');
    return saved !== null ? Math.max(0, Math.min(100, parseInt(saved, 10))) : 70;
  });

  const activePalette = useMemo(
    () =>
      resolvePaletteById(
        activePaletteId,
        customPaletteConfig,
        savedCustomPalettes,
        customSolidPaletteConfig,
        savedCustomSolidPalettes
      ),
    [
      activePaletteId,
      customPaletteConfig,
      savedCustomPalettes,
      customSolidPaletteConfig,
      savedCustomSolidPalettes,
      resolvePaletteById,
    ]
  );

  useEffect(() => {
    localStorage.setItem('aether_cursor_style', cursorStyle);
  }, [cursorStyle]);

  useEffect(() => {
    const timer = setTimeout(() => {
      localStorage.setItem('aether_cursor_adapter', cursorColorAdapter.toString());
    }, 200);
    return () => clearTimeout(timer);
  }, [cursorColorAdapter]);

  // Smooth Scrolling Support (Default: ON, persisted in localStorage, bypassed in Low-End Mode)
  const [disableSourceArchiving] = useSourceArchivingDisabled();
  const [isEclipseEnabled] = useEclipseEnabled();
  const [smoothScroll, setSmoothScroll] = useState<boolean>(() => {
    const saved = localStorage.getItem('aether_smooth_scroll');
    return saved !== null ? JSON.parse(saved) : true;
  });

  useEffect(() => {
    localStorage.setItem('aether_smooth_scroll', JSON.stringify(smoothScroll));
  }, [smoothScroll]);

  const effectiveSmoothScroll = smoothScroll && !lowEndMode;

  // Activate Smooth Momentum Scrolling only on window-scrolling pages (skip fixed full-viewport canvases)
  const shouldEnableWindowSmoothScroll =
    effectiveSmoothScroll &&
    activeTab !== 'lander' &&
    activeTab !== 'notebooklm' &&
    !isOneNoteOpen &&
    !isGeminiWorkspaceOpen;
  useSmoothScroll(shouldEnableWindowSmoothScroll);

  // Sync CSS variables on :root and SVG stops for instantaneous hardware-accelerated cursor colors
  useEffect(() => {
    const { color1, color2 } = getCursorGradient(activePalette, cursorColorAdapter);
    document.documentElement.style.setProperty('--cursor-color-1', color1);
    document.documentElement.style.setProperty('--cursor-color-2', color2);
    const stop1 = document.getElementById('smoothCursorStop1');
    const stop2 = document.getElementById('smoothCursorStop2');
    if (stop1) stop1.setAttribute('stop-color', color1);
    if (stop2) stop2.setAttribute('stop-color', color2);
  }, [activePalette, cursorColorAdapter]);

  // Generate hardware-accelerated cursor CSS with dynamic gradient adaptation (falls back to OS arrow in Low-End Mode)
  const cursorCss = useMemo(() => {
    return getCursorCss(lowEndMode ? 'arrow' : cursorStyle, activePalette, cursorColorAdapter);
  }, [lowEndMode, cursorStyle, activePalette, cursorColorAdapter]);

  // Inject cursor stylesheet directly in document.head only when cursorCss actually changes
  useEffect(() => {
    let styleEl = document.getElementById('aether-custom-cursor') as HTMLStyleElement | null;
    if (!cursorCss) {
      if (styleEl) styleEl.remove();
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'aether-custom-cursor';
      document.head.appendChild(styleEl);
    }
    if (styleEl.textContent !== cursorCss) {
      styleEl.textContent = cursorCss;
    }
  }, [cursorCss]);

  // Extracted interactive pointer spotlight, ripple, 3D tilt, and opacity HUD engine
  const {
    glowMultiplier,
    glowMultiplierRef,
    setGlowMultiplier,
    updateGlowMultiplier,
    isHudMounted,
    isHudVisible,
    setIsHudVisible,
    isAdjustingGlow,
    setIsAdjustingGlow,
    isRightClickHeldRef,
    isHudMountedRef,
    hideHudTimerRef,
    unmountHudTimerRef,
    hudBadgeRef,
    hudInputRef,
    showHud,
    dismissHud,
  } = usePointerSpotlightEngine({
    activeTabRef,
    windowBlurPhaseRef,
    invalidateCachedRectsRef,
  });

  const handleChangeGlowMultiplier = useCallback(
    (val: number) => {
      const clamped = clampGlowMultiplier(val);
      glowMultiplierRef.current = clamped;
      setGlowMultiplier(clamped);
      updateGlowMultiplier(clamped);
      try {
        localStorage.setItem(GLOW_MULTIPLIER_STORAGE_KEY, String(clamped));
      } catch {
        // Ignore storage quota errors
      }
      window.dispatchEvent(
        new CustomEvent(GLOW_MULTIPLIER_CHANGE_EVENT, { detail: { value: clamped } })
      );
    },
    [glowMultiplierRef, setGlowMultiplier, updateGlowMultiplier]
  );

  // Dismiss initial pre-paint #aether-boot-loader smoothly after first layout/WebGL frames settle
  // When returning to Dashboard or when skip flag was set pre-paint, remove it immediately so it never flickers.
  useEffect(() => {
    const loader = document.getElementById('aether-boot-loader');
    if (!loader) return;
    if (
      document.documentElement.hasAttribute('data-skip-boot-loader') ||
      (isAuthenticated && activeTab === 'dashboard')
    ) {
      loader.remove();
      return;
    }
    let raf1 = 0;
    let raf2 = 0;
    let settleTimer: number | null = null;
    let removeTimer: number | null = null;
    let removed = false;
    const finishRemove = () => {
      if (removed) return;
      removed = true;
      loader.remove();
    };
    const onTransitionEnd = (e: TransitionEvent) => {
      if (e.target === loader && e.propertyName === 'opacity') {
        finishRemove();
      }
    };
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        settleTimer = window.setTimeout(() => {
          loader.addEventListener('transitionend', onTransitionEnd);
          loader.classList.add('aether-boot-exit');
          removeTimer = window.setTimeout(finishRemove, 560);
        }, 140);
      });
    });
    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      if (removeTimer !== null) window.clearTimeout(removeTimer);
      loader.removeEventListener('transitionend', onTransitionEnd);
    };
  }, []);

  // Hardware GPU Check ("NASA PC or Nah"): prompts once after initial setup, or anytime from Settings
  useEffect(() => {
    const onOpenGpuPrompt = () => setIsGpuPromptOpen(true);
    window.addEventListener(GPU_PROMPT_OPEN_EVENT, onOpenGpuPrompt);
    return () => window.removeEventListener(GPU_PROMPT_OPEN_EVENT, onOpenGpuPrompt);
  }, []);

  useEffect(() => {
    if (
      !isAuthenticated ||
      activeTab !== 'dashboard' ||
      hasAnsweredGpuPrompt() ||
      isAuthModalOpen ||
      isCreateModalOpen ||
      isReleaseChangelogOpen ||
      newYearCelebrationState.open
    ) {
      return;
    }
    const timerId = window.setTimeout(() => {
      if (!hasAnsweredGpuPrompt()) {
        setIsGpuPromptOpen(true);
      }
    }, 520);
    return () => window.clearTimeout(timerId);
  }, [
    isAuthModalOpen,
    isCreateModalOpen,
    isReleaseChangelogOpen,
    newYearCelebrationState.open,
    activeTab,
    isAuthenticated,
  ]);

  // First-launch-only What's New Changelog modal + Notification Center trigger listener
  useEffect(() => {
    if (
      !isAuthenticated ||
      activeTab === 'lander' ||
      isGpuPromptOpen ||
      newYearCelebrationState.open ||
      !hasAnsweredGpuPrompt()
    ) {
      return;
    }
    let timerId: number | null = null;
    try {
      const seen = localStorage.getItem(RELEASE_CHANGELOG_SEEN_KEY);
      if (!seen) {
        timerId = window.setTimeout(() => {
          try {
            localStorage.setItem(RELEASE_CHANGELOG_SEEN_KEY, 'true');
          } catch {
            // Ignore storage errors
          }
          setIsReleaseChangelogOpen(true);
        }, 420);
      }
    } catch {
      // Ignore storage errors
    }
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [isAuthenticated, activeTab, isGpuPromptOpen, newYearCelebrationState.open]);

  useEffect(() => {
    const handleOpenChangelog = () => {
      setIsReleaseChangelogOpen(true);
    };
    window.addEventListener('aether-open-release-changelog', handleOpenChangelog);
    return () => window.removeEventListener('aether-open-release-changelog', handleOpenChangelog);
  }, []);

  // Track calendar day transitions & auto-pop Monthly Recap ("Eclipse Wrapped") during the last 5 days of the month
  useEffect(() => {
    const syncDayKey = () => {
      const nextKey = new Date().toDateString();
      setRecapDayKey((prev) => (prev === nextKey ? prev : nextKey));
    };
    const interval = window.setInterval(syncDayKey, 60_000);
    window.addEventListener('visibilitychange', syncDayKey);
    window.addEventListener('focus', syncDayKey);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('visibilitychange', syncDayKey);
      window.removeEventListener('focus', syncDayKey);
    };
  }, []);

  useEffect(() => {
    const handleOpenMonthlyRecap = () => {
      setIsMonthlyRecapOpen(true);
    };
    window.addEventListener(OPEN_MONTHLY_RECAP_EVENT, handleOpenMonthlyRecap);
    return () => window.removeEventListener(OPEN_MONTHLY_RECAP_EVENT, handleOpenMonthlyRecap);
  }, []);

  const isEligibleForMonthlyRecap = useMemo(
    () =>
      hasEligibleMonthlyRecapActivity({
        dailyStudySeconds,
        workspaceSeconds,
        workspaceInteractions,
        auditLogs,
        tasks,
        workspaces,
      }),
    [dailyStudySeconds, workspaceSeconds, workspaceInteractions, auditLogs, tasks, workspaces]
  );

  // New Year Eclipse Celebration: plays automatically at launch throughout local Jan 1 and triggers live at 12:00 AM Jan 1
  useEffect(() => {
    let launchTimer: number | null = null;
    let midnightTimer: number | null = null;
    let cancelled = false;

    const triggerIfJanFirst = (now: Date = new Date()) => {
      if (!isJanFirstNewYear(now)) return;
      const targetYear = now.getFullYear();
      if (celebratedNewYearRef.current === targetYear) return;
      celebratedNewYearRef.current = targetYear;
      setNewYearCelebrationState({ open: true, year: targetYear });
    };

    const initNow = new Date();
    if (isJanFirstNewYear(initNow)) {
      const bootLoaderPending = Boolean(document.getElementById('aether-boot-loader'));
      launchTimer = window.setTimeout(
        () => {
          if (!cancelled) triggerIfJanFirst(new Date());
        },
        bootLoaderPending ? 620 : 120
      );
    }

    const scheduleMidnightRollover = () => {
      const delay = msUntilNextLocalMidnight(new Date());
      midnightTimer = window.setTimeout(() => {
        if (cancelled) return;
        triggerIfJanFirst(new Date());
        scheduleMidnightRollover();
      }, delay);
    };
    scheduleMidnightRollover();

    const onResumeCheck = () => {
      if (document.visibilityState === 'hidden') return;
      triggerIfJanFirst(new Date());
    };
    document.addEventListener('visibilitychange', onResumeCheck);
    window.addEventListener('focus', onResumeCheck);

    return () => {
      cancelled = true;
      if (launchTimer !== null) window.clearTimeout(launchTimer);
      if (midnightTimer !== null) window.clearTimeout(midnightTimer);
      document.removeEventListener('visibilitychange', onResumeCheck);
      window.removeEventListener('focus', onResumeCheck);
    };
  }, []);

  useEffect(() => {
    if (
      !isAuthenticated ||
      activeTab === 'lander' ||
      !hasAnsweredGpuPrompt() ||
      isGpuPromptOpen ||
      isAuthModalOpen ||
      isCreateModalOpen ||
      isReleaseChangelogOpen ||
      isMonthlyRecapOpen ||
      newYearCelebrationState.open ||
      !isEligibleForMonthlyRecap
    ) {
      return;
    }
    const now = new Date();
    if (!isLastFiveDaysOfMonth(now)) return;
    const monthKey = getMonthlyRecapMonthKey(now);
    if (autoOpenedMonthlyRecapMonthRef.current === monthKey || hasSeenMonthlyRecap(monthKey)) {
      return;
    }

    const timerId = window.setTimeout(() => {
      const freshNow = new Date();
      const freshKey = getMonthlyRecapMonthKey(freshNow);
      if (
        isLastFiveDaysOfMonth(freshNow) &&
        autoOpenedMonthlyRecapMonthRef.current !== freshKey &&
        !hasSeenMonthlyRecap(freshKey)
      ) {
        autoOpenedMonthlyRecapMonthRef.current = freshKey;
        markMonthlyRecapSeen(freshKey);
        setIsMonthlyRecapOpen(true);
      }
    }, 950);

    return () => window.clearTimeout(timerId);
  }, [
    isAuthenticated,
    activeTab,
    isGpuPromptOpen,
    isAuthModalOpen,
    isCreateModalOpen,
    isReleaseChangelogOpen,
    isMonthlyRecapOpen,
    newYearCelebrationState.open,
    isEligibleForMonthlyRecap,
    recapDayKey,
  ]);

  // Dynamically synchronize theme (dark/light) & palette variables
  useEffect(() => {
    localStorage.setItem('aether_dark_mode', JSON.stringify(darkMode));
    if (darkMode) {
      document.documentElement.classList.add('dark');
      document.documentElement.style.setProperty('--palette-bg', activePalette.bgDark);
      document.documentElement.style.setProperty('--card-bg', 'rgba(15, 23, 42, 0.08)');
      document.documentElement.style.setProperty('--card-border', 'rgba(255, 255, 255, 0.1)');
      document.documentElement.style.setProperty('--text-main', '#f8fafc');
      document.documentElement.style.setProperty('--text-muted', '#94a3b8');
      document.body.style.backgroundColor = activePalette.bgDark;
      document.body.style.color = '#f8fafc';
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.style.setProperty('--palette-bg', '#f8fafc');
      document.documentElement.style.setProperty('--card-bg', 'rgba(255, 255, 255, 0.65)');
      document.documentElement.style.setProperty('--card-border', 'rgba(226, 232, 240, 0.85)');
      document.documentElement.style.setProperty('--text-main', '#0f172a');
      document.documentElement.style.setProperty('--text-muted', '#475569');
      document.body.style.backgroundColor = '#f8fafc';
      document.body.style.color = '#0f172a';
    }
  }, [darkMode, activePalette]);

  useEffect(() => {
    localStorage.setItem('aether_palette', activePaletteId);

    document.documentElement.dataset.paletteFinish = activePalette.isSolid ? 'solid' : 'gradient';
    const isOledTheme = activePaletteId === 'oled-gradient' || activePaletteId === 'oled-solid';
    document.documentElement.dataset.oled = isOledTheme ? 'true' : 'false';
    document.documentElement.style.setProperty('--palette-primary', activePalette.primary);
    document.documentElement.style.setProperty('--palette-accent', activePalette.accent);
    document.documentElement.style.setProperty(
      '--palette-gradient',
      activePalette.isSolid
        ? activePalette.primary
        : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`
    );

    const hex = activePalette.primary.replace('#', '');
    const pr = parseInt(hex.substring(0, 2), 16);
    const pg = parseInt(hex.substring(2, 4), 16);
    const pb = parseInt(hex.substring(4, 6), 16);
    const r = Number.isNaN(pr) ? 245 : pr;
    const g = Number.isNaN(pg) ? 158 : pg;
    const b = Number.isNaN(pb) ? 11 : pb;
    const shadowColor = activePalette.id === 'black-night' || activePalette.id === 'oled-solid'
      ? 'rgba(0, 0, 0, 0.98)'
      : activePalette.id === 'oled-gradient'
      ? `rgba(56, 189, 248, ${darkMode ? 0.22 : 0.16})`
      : `rgba(${r}, ${g}, ${b}, ${darkMode ? 0.35 : 0.2})`;
    document.documentElement.style.setProperty('--palette-shadow', shadowColor);

    // Aaron Iker adaptive design tokens
    document.documentElement.style.setProperty(
      '--button-shine-left',
      activePalette.id === 'black-night' ? '#18181b' : activePalette.primary
    );
    document.documentElement.style.setProperty(
      '--button-shine-right',
      activePalette.id === 'black-night' ? '#09090b' : activePalette.accent
    );
    document.documentElement.style.setProperty(
      '--button-glow-start',
      activePalette.id === 'black-night' || activePalette.id === 'oled-solid' ? '#000000' : activePalette.primary
    );
    document.documentElement.style.setProperty(
      '--button-glow-end',
      activePalette.id === 'black-night' || activePalette.id === 'oled-solid' ? '#000000' : activePalette.accent
    );
    document.documentElement.style.setProperty('--button-shadow', shadowColor);

    if (darkMode) {
      document.documentElement.style.setProperty('--palette-bg', activePalette.bgDark);
      document.body.style.backgroundColor = activePalette.bgDark;
    }
  }, [activePaletteId, activePalette, darkMode]);

  // (Window transitioning attribute is managed synchronously by setWindowBlurSnapshot;
  //  pointer spotlight, ripples, 3D tilt, and HUD telemetry run inside usePointerSpotlightEngine)

  // Persist library items (sources, notebooks, and conversations live canonically inside aether_workspaces_v2)
  useEffect(() => {
    void saveOfflineSnapshot('libraryItems', libraryItems);
    try {
      localStorage.setItem('aether_library_v2', JSON.stringify(libraryItems));
    } catch (err) {
      console.warn('Library localStorage quota exceeded; keeping items in memory.', err);
    }
  }, [libraryItems]);

  // Refs to detect meaningful deltas in chats and OneNote for live audit logging
  const oneNoteAuditTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const workspacesRef = useRef(workspaces);
  workspacesRef.current = workspaces;
  const foldersRef = useRef(folders);
  foldersRef.current = folders;
  const libraryItemsRef = useRef(libraryItems);
  libraryItemsRef.current = libraryItems;
  const activeWorkspaceRef = useRef(activeWorkspace);
  activeWorkspaceRef.current = activeWorkspace;
  const activeWorkspaceIdRef = useRef(activeWorkspaceId);
  activeWorkspaceIdRef.current = activeWorkspaceId;
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const timetableSlotsRef = useRef(timetableSlots);
  timetableSlotsRef.current = timetableSlots;
  const localCalendarEventsRef = useRef(localCalendarEvents);
  localCalendarEventsRef.current = localCalendarEvents;
  const dashboardCardsRef = useRef(dashboardCards);
  dashboardCardsRef.current = dashboardCards;
  const plannersRef = useRef(planners);
  plannersRef.current = planners;
  const scratchpadNotesRef = useRef(scratchpadNotes);
  scratchpadNotesRef.current = scratchpadNotes;
  const boardStateRef = useRef(boardState);
  boardStateRef.current = boardState;
  const syllabusCoursesRef = useRef(syllabusCourses);
  syllabusCoursesRef.current = syllabusCourses;
  const examSchedulesRef = useRef(examSchedules);
  examSchedulesRef.current = examSchedules;
  const isGeminiOpenRef = useRef(isGeminiWorkspaceOpen);
  isGeminiOpenRef.current = isGeminiWorkspaceOpen;
  const isOneNoteOpenRef = useRef(isOneNoteOpen);
  isOneNoteOpenRef.current = isOneNoteOpen;

  const auditLogsRef = useRef(auditLogs);
  auditLogsRef.current = auditLogs;

  // Refs holding latest state slices for initial seeding upon first-ever Google sign-in
  const latestSlicesRef = useRef({
    dashboard: {
      cards: dashboardCards,
      tasks,
      planners,
      scratchpadNotes,
      board: boardState,
      syllabusCourses,
      examSchedules,
      timetableSlots,
      localCalendarEvents,
    } as DashboardStatePayload,
    analytics: {
      dailyStudySeconds: liveDailyStudySecondsRef.current,
      workspaceSeconds: liveWorkspaceSecondsRef.current,
      studioSurfaceSeconds: liveStudioSurfaceSecondsRef.current,
      workspaceInteractions,
      auditLogs: auditLogs.slice(0, 150),
      folders,
      libraryItems,
      activeWorkspaceId,
    } as AnalyticsStatePayload,
    preferences: {
      darkMode,
      activePaletteId,
      customPaletteConfig,
      savedCustomPalettes,
      customSolidPaletteConfig,
      savedCustomSolidPalettes,
      iconPack,
      backgroundTexture,
      selectedModel,
      enableThinking,
      cursorStyle,
      cursorColorAdapter,
      smoothScroll,
      glowMultiplier,
      disableSourceArchiving,
      geminiApiKey: syncedGeminiKey,
      customUserName: geminiPersonalization.customName,
      geminiName: geminiPersonalization.geminiName,
      eclipseName: geminiPersonalization.eclipseName,
      sharePersonalizationSettings: geminiPersonalization.sharePersonalizationSettings,
      geminiMemoryLevel: geminiPersonalization.memoryLevel,
      geminiLearnedMemories: geminiPersonalization.memories,
      geminiCustomInstructions: geminiPersonalization.customInstructions,
      eclipseMemoryLevel: geminiPersonalization.eclipseMemoryLevel,
      eclipseCustomInstructions: geminiPersonalization.eclipseCustomInstructions,
    } as PreferencesStatePayload,
    floatingChat: {
      messages: floatingChatMessages,
      byWorkspace: floatingChatByWorkspace,
      reminders: eclipseReminders,
    } as FloatingChatStatePayload,
  });
  latestSlicesRef.current = {
    dashboard: {
      cards: dashboardCards,
      tasks,
      planners,
      scratchpadNotes,
      board: boardState,
      syllabusCourses,
      examSchedules,
      timetableSlots,
      localCalendarEvents,
    },
    analytics: {
      dailyStudySeconds: liveDailyStudySecondsRef.current,
      workspaceSeconds: liveWorkspaceSecondsRef.current,
      studioSurfaceSeconds: liveStudioSurfaceSecondsRef.current,
      workspaceInteractions,
      auditLogs: auditLogs.slice(0, 150),
      folders,
      libraryItems,
      activeWorkspaceId,
    },
    preferences: {
      darkMode,
      activePaletteId,
      customPaletteConfig,
      savedCustomPalettes,
      customSolidPaletteConfig,
      savedCustomSolidPalettes,
      iconPack,
      backgroundTexture,
      selectedModel,
      enableThinking,
      cursorStyle,
      cursorColorAdapter,
      smoothScroll,
      glowMultiplier,
      disableSourceArchiving,
      geminiApiKey: syncedGeminiKey,
      customUserName: geminiPersonalization.customName,
      geminiName: geminiPersonalization.geminiName,
      eclipseName: geminiPersonalization.eclipseName,
      sharePersonalizationSettings: geminiPersonalization.sharePersonalizationSettings,
      geminiMemoryLevel: geminiPersonalization.memoryLevel,
      geminiLearnedMemories: geminiPersonalization.memories,
      geminiCustomInstructions: geminiPersonalization.customInstructions,
      eclipseMemoryLevel: geminiPersonalization.eclipseMemoryLevel,
      eclipseCustomInstructions: geminiPersonalization.eclipseCustomInstructions,
    },
    floatingChat: {
      messages: floatingChatMessages,
      byWorkspace: floatingChatByWorkspace,
      reminders: eclipseReminders,
    },
  };

  const applyDashboardRemote = useCallback((d: DashboardStatePayload) => {
    const cur = latestSlicesRef.current.dashboard;
    const nextCards =
      Array.isArray(d.cards) && d.cards.length > 0 ? normalizeDashboardCards(d.cards) : null;
    const cardsChanged =
      Boolean(nextCards) && stableStringify(nextCards) !== stableStringify(cur.cards);
    const tasksChanged =
      Array.isArray(d.tasks) && stableStringify(d.tasks) !== stableStringify(cur.tasks);
    const plannersChanged =
      Array.isArray(d.planners) && stableStringify(d.planners) !== stableStringify(cur.planners);
    const scratchpadChanged =
      Array.isArray(d.scratchpadNotes) &&
      stableStringify(d.scratchpadNotes) !== stableStringify(cur.scratchpadNotes || []);
    const incomingBoard = d.board && typeof d.board === 'object' ? normalizeBoardState(d.board) : null;
    const boardChanged =
      Boolean(incomingBoard) &&
      stableStringify(incomingBoard) !== stableStringify(cur.board || createDefaultBoardState());
    const syllabusChanged =
      Array.isArray(d.syllabusCourses) &&
      stableStringify(d.syllabusCourses) !== stableStringify(cur.syllabusCourses);
    const examsChanged =
      Array.isArray(d.examSchedules) &&
      stableStringify(d.examSchedules) !== stableStringify(cur.examSchedules);
    const timetableChanged =
      Array.isArray(d.timetableSlots) &&
      stableStringify(d.timetableSlots) !== stableStringify(cur.timetableSlots);
    const calendarChanged =
      Array.isArray(d.localCalendarEvents) &&
      stableStringify(d.localCalendarEvents) !== stableStringify(cur.localCalendarEvents);

    if (
      !cardsChanged &&
      !tasksChanged &&
      !plannersChanged &&
      !scratchpadChanged &&
      !boardChanged &&
      !syllabusChanged &&
      !examsChanged &&
      !timetableChanged &&
      !calendarChanged
    ) {
      return;
    }

    suppressNextSyncRef.current.dashboard = true;
    if (cardsChanged && nextCards) setDashboardCards(nextCards);
    if (tasksChanged && Array.isArray(d.tasks)) setTasks([...d.tasks]);
    if (plannersChanged && Array.isArray(d.planners)) setPlanners([...d.planners]);
    if (scratchpadChanged && Array.isArray(d.scratchpadNotes)) {
      setScratchpadNotes([...d.scratchpadNotes]);
    }
    if (boardChanged && incomingBoard) {
      setBoardState(incomingBoard);
    }
    if (syllabusChanged && Array.isArray(d.syllabusCourses)) {
      setSyllabusCourses([...d.syllabusCourses]);
    }
    if (examsChanged && Array.isArray(d.examSchedules)) setExamSchedules([...d.examSchedules]);
    if (timetableChanged && Array.isArray(d.timetableSlots)) {
      setTimetableSlots([...d.timetableSlots]);
    }
    if (calendarChanged && Array.isArray(d.localCalendarEvents)) {
      setLocalCalendarEvents([...d.localCalendarEvents]);
    }
  }, []);

  const applyAnalyticsRemote = useCallback(
    (a: AnalyticsStatePayload, options?: { isInitialHydration?: boolean }) => {
      const isInitial = Boolean(options?.isInitialHydration);
      const cur = latestSlicesRef.current.analytics;

      let willUpdateAnalyticsTrackedState = false;

      if (a.dailyStudySeconds && typeof a.dailyStudySeconds === 'object') {
        const migrated = migrateAnalyticsRecord(a.dailyStudySeconds);
        // Never regress study time counters backward when another open session ticks behind us
        const merged = isInitial
          ? migrated
          : mergeNumberRecordMax(liveDailyStudySecondsRef.current, migrated);
        if (stableStringify(merged) !== stableStringify(liveDailyStudySecondsRef.current)) {
          liveDailyStudySecondsRef.current = merged;
          setDailyStudySeconds({ ...merged });
          safeSetLocalStorage('aether_daily_study_seconds_v1', JSON.stringify(merged));
        }
      }
      if (a.workspaceSeconds && typeof a.workspaceSeconds === 'object') {
        const migrated = migrateAnalyticsRecord(a.workspaceSeconds);
        const merged = isInitial
          ? migrated
          : mergeNumberRecordMax(liveWorkspaceSecondsRef.current, migrated);
        if (stableStringify(merged) !== stableStringify(liveWorkspaceSecondsRef.current)) {
          liveWorkspaceSecondsRef.current = merged;
          setWorkspaceSeconds({ ...merged });
          safeSetLocalStorage('aether_workspace_seconds_v1', JSON.stringify(merged));
        }
      }
      if (a.studioSurfaceSeconds && typeof a.studioSurfaceSeconds === 'object') {
        const migrated = migrateAnalyticsRecord(a.studioSurfaceSeconds);
        const merged = isInitial
          ? migrated
          : mergeNumberRecordMax(liveStudioSurfaceSecondsRef.current, migrated);
        if (stableStringify(merged) !== stableStringify(liveStudioSurfaceSecondsRef.current)) {
          liveStudioSurfaceSecondsRef.current = merged;
          setStudioSurfaceSeconds({ ...merged });
          safeSetLocalStorage('aether_studio_surface_seconds_v1', JSON.stringify(merged));
        }
      }
      if (a.workspaceInteractions && typeof a.workspaceInteractions === 'object') {
        const migrated = migrateAnalyticsRecord(a.workspaceInteractions);
        const merged = isInitial ? migrated : mergeNumberRecordMax(cur.workspaceInteractions, migrated);
        if (stableStringify(merged) !== stableStringify(cur.workspaceInteractions)) {
          setWorkspaceInteractions({ ...merged });
        }
      }

      const nextAuditLogs = Array.isArray(a.auditLogs)
        ? isInitial
          ? [...a.auditLogs]
          : mergeById(cur.auditLogs, a.auditLogs).slice(0, 150)
        : null;
      if (nextAuditLogs && stableStringify(nextAuditLogs) !== stableStringify(cur.auditLogs)) {
        willUpdateAnalyticsTrackedState = true;
      }

      const nextFolders =
        Array.isArray(a.folders) && a.folders.length > 0
          ? isInitial
            ? [...a.folders]
            : Array.from(new Set(['Assorted Workspaces', ...a.folders, ...foldersRef.current]))
          : null;
      if (nextFolders && stableStringify(nextFolders) !== stableStringify(foldersRef.current)) {
        willUpdateAnalyticsTrackedState = true;
      }

      const nextLibrary = Array.isArray(a.libraryItems) ? [...a.libraryItems] : null;
      if (nextLibrary && stableStringify(nextLibrary) !== stableStringify(libraryItemsRef.current)) {
        willUpdateAnalyticsTrackedState = true;
      }

      // Active workspace is session-local navigation state: NEVER yank another active session out of
      // the workspace they're working in! Only adopt remote activeWorkspaceId on initial hydration
      // or when this session has no valid active workspace selected.
      const localActiveStillExists =
        Boolean(activeWorkspaceIdRef.current) &&
        workspacesRef.current.some((w) => w.id === activeWorkspaceIdRef.current);
      const shouldAdoptActiveWs =
        typeof a.activeWorkspaceId === 'string' &&
        a.activeWorkspaceId.length > 0 &&
        a.activeWorkspaceId !== activeWorkspaceIdRef.current &&
        (isInitial || !localActiveStillExists);
      if (shouldAdoptActiveWs) {
        willUpdateAnalyticsTrackedState = true;
      }

      if (willUpdateAnalyticsTrackedState) {
        suppressNextSyncRef.current.analytics = true;
      }
      if (nextAuditLogs && stableStringify(nextAuditLogs) !== stableStringify(cur.auditLogs)) {
        setAuditLogs(nextAuditLogs);
      }
      if (nextFolders && stableStringify(nextFolders) !== stableStringify(foldersRef.current)) {
        setFolders(nextFolders);
      }
      if (nextLibrary && stableStringify(nextLibrary) !== stableStringify(libraryItemsRef.current)) {
        setLibraryItems(nextLibrary);
      }
      if (shouldAdoptActiveWs && a.activeWorkspaceId) {
        setActiveWorkspaceId(a.activeWorkspaceId);
      }
      if (a.timelineGraphView && typeof a.timelineGraphView === 'object') {
        setStoredTimelineGraphView(a.timelineGraphView);
      }
      if (a.breakdownMode === 'workspaces' || a.breakdownMode === 'folders') {
        safeSetLocalStorage('aether_analytics_breakdown_mode_v1', a.breakdownMode);
        window.dispatchEvent(
          new CustomEvent<'workspaces' | 'folders'>('aether-analytics-breakdown-changed', {
            detail: a.breakdownMode,
          })
        );
      }
    },
    []
  );

  const applyPreferencesRemote = useCallback((p: PreferencesStatePayload) => {
    const cur = latestSlicesRef.current.preferences;
    const hasRecentLocalThemeEdit =
      Boolean(pendingSyncTimersRef.current.preferences) ||
      Date.now() - lastLocalPaletteChangeAtRef.current < 6000;

    const customPaletteChanged =
      !hasRecentLocalThemeEdit &&
      Boolean(p.customPaletteConfig && typeof p.customPaletteConfig.primary === 'string') &&
      stableStringify(p.customPaletteConfig) !== stableStringify(cur.customPaletteConfig);
    const savedCustomPalettesChanged =
      !hasRecentLocalThemeEdit &&
      Array.isArray(p.savedCustomPalettes) &&
      stableStringify(p.savedCustomPalettes) !== stableStringify(cur.savedCustomPalettes ?? []);

    const customSolidPaletteChanged =
      !hasRecentLocalThemeEdit &&
      Boolean(p.customSolidPaletteConfig && typeof p.customSolidPaletteConfig.primary === 'string') &&
      stableStringify(p.customSolidPaletteConfig) !== stableStringify(cur.customSolidPaletteConfig);
    const savedCustomSolidPalettesChanged =
      !hasRecentLocalThemeEdit &&
      Array.isArray(p.savedCustomSolidPalettes) &&
      stableStringify(p.savedCustomSolidPalettes) !== stableStringify(cur.savedCustomSolidPalettes ?? []);

    const hasIncomingPersonalization =
      typeof p.customUserName === 'string' ||
      typeof p.geminiName === 'string' ||
      typeof p.eclipseName === 'string' ||
      typeof p.sharePersonalizationSettings === 'boolean' ||
      typeof p.geminiMemoryLevel === 'number' ||
      Array.isArray(p.geminiLearnedMemories) ||
      typeof p.geminiCustomInstructions === 'string' ||
      typeof p.eclipseMemoryLevel === 'number' ||
      typeof p.eclipseCustomInstructions === 'string';
    const hasRecentLocalPersonalizationEdit =
      Boolean(pendingSyncTimersRef.current.preferences) ||
      Date.now() - lastLocalPersonalizationChangeAtRef.current < 15000;
    const personalizationChanged =
      !hasRecentLocalPersonalizationEdit &&
      hasIncomingPersonalization &&
      ((typeof p.customUserName === 'string' && p.customUserName !== cur.customUserName) ||
        (typeof p.geminiName === 'string' && p.geminiName !== cur.geminiName) ||
        (typeof p.eclipseName === 'string' && p.eclipseName !== cur.eclipseName) ||
        (typeof p.sharePersonalizationSettings === 'boolean' &&
          p.sharePersonalizationSettings !== cur.sharePersonalizationSettings) ||
        (typeof p.geminiMemoryLevel === 'number' && p.geminiMemoryLevel !== cur.geminiMemoryLevel) ||
        (Array.isArray(p.geminiLearnedMemories) &&
          stableStringify(p.geminiLearnedMemories) !== stableStringify(cur.geminiLearnedMemories)) ||
        (typeof p.geminiCustomInstructions === 'string' &&
          p.geminiCustomInstructions !== cur.geminiCustomInstructions) ||
        (typeof p.eclipseMemoryLevel === 'number' && p.eclipseMemoryLevel !== cur.eclipseMemoryLevel) ||
        (typeof p.eclipseCustomInstructions === 'string' &&
          p.eclipseCustomInstructions !== cur.eclipseCustomInstructions));

    let willUpdateState = false;
    if (!hasRecentLocalThemeEdit) {
      if (typeof p.darkMode === 'boolean' && p.darkMode !== cur.darkMode) willUpdateState = true;
      if (typeof p.activePaletteId === 'string' && p.activePaletteId !== cur.activePaletteId) willUpdateState = true;
      if (customPaletteChanged) willUpdateState = true;
      if (savedCustomPalettesChanged) willUpdateState = true;
      if (customSolidPaletteChanged) willUpdateState = true;
      if (savedCustomSolidPalettesChanged) willUpdateState = true;
      if (
        (p.iconPack === 'gradient' || p.iconPack === 'white' || p.iconPack === 'black') &&
        p.iconPack !== cur.iconPack
      ) {
        willUpdateState = true;
      }
      if (
        (p.backgroundTexture === 'none' || p.backgroundTexture === 'dots' || p.backgroundTexture === 'topographic') &&
        p.backgroundTexture !== cur.backgroundTexture
      ) {
        willUpdateState = true;
      }
    }
    const hasRecentLocalModelEdit = Date.now() - lastLocalModelChangeAtRef.current < 15000;
    if (!hasRecentLocalModelEdit && typeof p.selectedModel === 'string' && p.selectedModel) {
      const normalizedModel = mapClientRestModel(p.selectedModel);
      if (normalizedModel !== cur.selectedModel) willUpdateState = true;
    }
    if (typeof p.enableThinking === 'boolean' && p.enableThinking !== cur.enableThinking) willUpdateState = true;
    if (typeof p.cursorStyle === 'string' && p.cursorStyle !== cur.cursorStyle) willUpdateState = true;
    if (typeof p.cursorColorAdapter === 'number' && p.cursorColorAdapter !== cur.cursorColorAdapter) willUpdateState = true;
    if (typeof p.smoothScroll === 'boolean' && p.smoothScroll !== cur.smoothScroll) willUpdateState = true;
    if (typeof p.glowMultiplier === 'number' && p.glowMultiplier !== cur.glowMultiplier) willUpdateState = true;
    if (
      typeof p.disableSourceArchiving === 'boolean' &&
      p.disableSourceArchiving !== Boolean(cur.disableSourceArchiving)
    ) {
      willUpdateState = true;
    }
    if (personalizationChanged) willUpdateState = true;

    if (willUpdateState) {
      suppressNextSyncRef.current.preferences = true;
    }

    if (!hasRecentLocalThemeEdit) {
      if (typeof p.darkMode === 'boolean' && p.darkMode !== cur.darkMode) setDarkMode(p.darkMode);
      if (typeof p.activePaletteId === 'string' && p.activePaletteId !== cur.activePaletteId) {
        setActivePaletteId(p.activePaletteId);
      }
      if (customPaletteChanged && p.customPaletteConfig) {
        setCustomPaletteConfig({ ...p.customPaletteConfig });
      }
      if (savedCustomPalettesChanged && Array.isArray(p.savedCustomPalettes)) {
        setSavedCustomPalettes(
          p.savedCustomPalettes.filter(
            (item): item is SavedCustomPalette =>
              Boolean(item && typeof item.id === 'string' && typeof item.primary === 'string' && typeof item.accent === 'string')
          )
        );
      }
      if (customSolidPaletteChanged && p.customSolidPaletteConfig) {
        setCustomSolidPaletteConfig({
          ...p.customSolidPaletteConfig,
          accent: p.customSolidPaletteConfig.primary,
          isSolid: true,
        });
      }
      if (savedCustomSolidPalettesChanged && Array.isArray(p.savedCustomSolidPalettes)) {
        setSavedCustomSolidPalettes(
          p.savedCustomSolidPalettes
            .filter(
              (item): item is SavedCustomPalette =>
                Boolean(item && typeof item.id === 'string' && typeof item.primary === 'string')
            )
            .map((item) => ({ ...item, accent: item.primary, isSolid: true }))
        );
      }
      if (
        (p.iconPack === 'gradient' || p.iconPack === 'white' || p.iconPack === 'black') &&
        p.iconPack !== cur.iconPack
      ) {
        setIconPack(p.iconPack);
      }
      if (
        (p.backgroundTexture === 'none' || p.backgroundTexture === 'dots' || p.backgroundTexture === 'topographic') &&
        p.backgroundTexture !== cur.backgroundTexture
      ) {
        setBackgroundTexture(p.backgroundTexture);
      }
    }
    if (!hasRecentLocalModelEdit && typeof p.selectedModel === 'string' && p.selectedModel) {
      const normalizedModel = mapClientRestModel(p.selectedModel);
      if (normalizedModel !== cur.selectedModel) {
        setSelectedModel(normalizedModel);
        try {
          localStorage.setItem(LAST_AI_MODEL_STORAGE_KEY, normalizedModel);
        } catch {
          // Ignore storage quota errors
        }
      }
    }
    if (typeof p.enableThinking === 'boolean' && p.enableThinking !== cur.enableThinking) {
      setEnableThinking(p.enableThinking);
    }
    if (typeof p.cursorStyle === 'string' && p.cursorStyle !== cur.cursorStyle) {
      setCursorStyle(p.cursorStyle);
    }
    if (typeof p.cursorColorAdapter === 'number' && p.cursorColorAdapter !== cur.cursorColorAdapter) {
      setCursorColorAdapter(p.cursorColorAdapter);
    }
    if (typeof p.smoothScroll === 'boolean' && p.smoothScroll !== cur.smoothScroll) {
      setSmoothScroll(p.smoothScroll);
    }
    if (typeof p.glowMultiplier === 'number' && p.glowMultiplier !== cur.glowMultiplier) {
      setGlowMultiplier(p.glowMultiplier);
      updateGlowMultiplier(p.glowMultiplier);
    }
    if (
      typeof p.disableSourceArchiving === 'boolean' &&
      p.disableSourceArchiving !== Boolean(cur.disableSourceArchiving)
    ) {
      setSourceArchivingDisabled(p.disableSourceArchiving);
    }
    if (typeof p.geminiApiKey === 'string' && p.geminiApiKey.trim()) {
      setActiveGeminiApiKey(p.geminiApiKey.trim());
    }
    if (personalizationChanged) {
      const prev = geminiPersonalizationRef.current;
      const merged = setGeminiPersonalization({
        customName: typeof p.customUserName === 'string' ? p.customUserName : prev.customName,
        geminiName: typeof p.geminiName === 'string' ? p.geminiName : prev.geminiName,
        eclipseName: typeof p.eclipseName === 'string' ? p.eclipseName : prev.eclipseName,
        sharePersonalizationSettings:
          typeof p.sharePersonalizationSettings === 'boolean'
            ? p.sharePersonalizationSettings
            : prev.sharePersonalizationSettings,
        memoryLevel: typeof p.geminiMemoryLevel === 'number' ? p.geminiMemoryLevel : prev.memoryLevel,
        memories: Array.isArray(p.geminiLearnedMemories) ? p.geminiLearnedMemories : prev.memories,
        customInstructions:
          typeof p.geminiCustomInstructions === 'string'
            ? p.geminiCustomInstructions
            : prev.customInstructions,
        eclipseMemoryLevel:
          typeof p.eclipseMemoryLevel === 'number' ? p.eclipseMemoryLevel : prev.eclipseMemoryLevel,
        eclipseCustomInstructions:
          typeof p.eclipseCustomInstructions === 'string'
            ? p.eclipseCustomInstructions
            : prev.eclipseCustomInstructions,
      });
      geminiPersonalizationRef.current = merged;
      setGeminiPersonalizationState(merged);
    }
  }, []);

  const applyFloatingChatRemote = useCallback((f: FloatingChatStatePayload) => {
    const cur = latestSlicesRef.current.floatingChat;
    const msgsChanged =
      Array.isArray(f.messages) &&
      f.messages.length > 0 &&
      stableStringify(f.messages) !== stableStringify(cur.messages);
    const hasRemoteByWs = Boolean(f.byWorkspace && typeof f.byWorkspace === 'object' && !Array.isArray(f.byWorkspace));
    const byWsChanged =
      hasRemoteByWs &&
      stableStringify(f.byWorkspace) !== stableStringify(cur.byWorkspace || {});

    const remindersChanged =
      Array.isArray(f.reminders) &&
      stableStringify(f.reminders) !== stableStringify(cur.reminders || []);

    if (!msgsChanged && !byWsChanged && !remindersChanged) return;
    suppressNextSyncRef.current.floatingChat = true;
    if (msgsChanged) {
      setFloatingChatMessages([...f.messages]);
    }
    if (remindersChanged && f.reminders) {
      setEclipseReminders(normalizeReminderList(f.reminders));
    }
    if (byWsChanged && f.byWorkspace) {
      setFloatingChatByWorkspace((prev) => {
        const next: Record<string, FloatingChatMessage[]> = {};
        // Preserve any locally existing workspace threads that haven't synced to cloud yet
        for (const [k, localList] of Object.entries(prev)) {
          if (Array.isArray(localList) && localList.length > 1 && !(k in f.byWorkspace!)) {
            next[k] = [...localList];
          }
        }
        for (const [k, remoteList] of Object.entries(f.byWorkspace!)) {
          if (!Array.isArray(remoteList)) continue;
          const localList = prev[k];
          // If remote explicitly cleared the thread (1 welcome message), honor reset; otherwise merge non-destructively
          if (
            Array.isArray(localList) &&
            localList.length > remoteList.length &&
            remoteList.length > 1
          ) {
            next[k] = mergeById(remoteList, localList);
          } else {
            next[k] = [...remoteList];
          }
        }
        return next;
      });
    }
  }, []);

  const applyLoadedCloudState = useCallback(
    (
      loaded: LoadedCloudState,
      options?: {
        mergeLocal?: boolean;
        isGuestMigration?: boolean;
        dirtySlices?: Set<SyncSliceKey>;
        preservedLocalWorkspaces?: Workspace[];
        dirtyWorkspaceIds?: Set<string>;
        durableLedger?: DurableSyncLedger;
        localModAt?: number;
      }
    ): {
      workspaces: Workspace[];
      dashboard: DashboardStatePayload;
      analytics: AnalyticsStatePayload;
      preferences: PreferencesStatePayload;
      floatingChat: FloatingChatStatePayload;
    } => {
      const mergeLocal = Boolean(options?.mergeLocal);
      const isGuestMigration = Boolean(options?.isGuestMigration);
      const dirty = options?.dirtySlices || new Set<SyncSliceKey>();
      const dirtyWsIds = options?.dirtyWorkspaceIds || new Set<string>();
      const preservedLocals = options?.preservedLocalWorkspaces || [];
      const ledger = options?.durableLedger;
      const fallbackLocalModAt = options?.localModAt || 0;

      let finalWorkspaces: Workspace[] = loaded.workspaces;
      if (mergeLocal && workspacesRef.current.length > 0) {
        // Merge per-workspace: keep local version for workspaces with unsaved local edits
        // (even if cloud clock/other slices moved ahead), and merge pages non-destructively
        // when another device also edited the same workspace more recently.
        if (dirty.has('workspaces') && dirtyWsIds.size === 0) {
          finalWorkspaces = mergeById(loaded.workspaces, workspacesRef.current);
        } else {
          const cloudMap = new Map(loaded.workspaces.map((w) => [w.id, w]));
          const localMap = new Map(workspacesRef.current.map((w) => [w.id, w]));
          const merged: Workspace[] = [];
          const seen = new Set<string>();
          for (const cw of loaded.workspaces) {
            const safeId = sanitizeFirestoreId(cw.id, 'ws');
            const lw = localMap.get(cw.id);
            const isWsDirty = dirtyWsIds.has(cw.id) || dirtyWsIds.has(safeId);
            if (lw && isWsDirty) {
              const cloudWsTs =
                loaded.cloudUpdatedAtByWorkspaceId?.[cw.id] ||
                loaded.cloudUpdatedAtByWorkspaceId?.[safeId] ||
                0;
              const confirmedWsTs =
                ledger?.confirmedByWs?.[cw.id] || ledger?.confirmedByWs?.[safeId] || 0;
              const dirtyWsAt =
                ledger?.dirtyWorkspaces?.[cw.id] ||
                ledger?.dirtyWorkspaces?.[safeId] ||
                fallbackLocalModAt;
              const remoteAdvancedFromOtherSession =
                confirmedWsTs > 0 &&
                cloudWsTs > confirmedWsTs + 1500 &&
                cloudWsTs > dirtyWsAt + 30_000;
              merged.push(
                remoteAdvancedFromOtherSession ? mergeWorkspaceNonDestructively(cw, lw) : lw
              );
            } else {
              merged.push(cw);
            }
            seen.add(cw.id);
          }
          for (const lw of workspacesRef.current) {
            if (!seen.has(lw.id) && !cloudMap.has(lw.id)) {
              merged.push(lw);
              seen.add(lw.id);
            }
          }
          finalWorkspaces = merged;
        }
      } else if (preservedLocals.length > 0) {
        // Never wipe local workspaces that were never confirmed uploaded to Firestore
        // (e.g., created offline or previously blocked by a transient/serialization sync error).
        const seen = new Set(loaded.workspaces.map((w) => w.id));
        const unsyncedLocals = preservedLocals.filter((lw) => !seen.has(lw.id));
        finalWorkspaces =
          unsyncedLocals.length > 0 ? [...unsyncedLocals, ...loaded.workspaces] : loaded.workspaces;
      }

      suppressNextSyncRef.current.workspaces = true;
      setWorkspaces([...finalWorkspaces]);
      workspacesRef.current = finalWorkspaces;
      prevSyncedWorkspaceIdsRef.current = new Set(loaded.workspaces.map((w) => w.id));

      const wsDerivedFolders = finalWorkspaces
        .map((w) => w.folder)
        .filter((f): f is string => typeof f === 'string' && f.trim().length > 0);

      let finalAnalytics: AnalyticsStatePayload = latestSlicesRef.current.analytics;
      if (loaded.analytics) {
        const mergedFolders = Array.from(
          new Set([
            'Assorted Workspaces',
            ...(Array.isArray(loaded.analytics.folders) ? loaded.analytics.folders : []),
            ...(mergeLocal ? foldersRef.current : []),
            ...wsDerivedFolders,
          ])
        );

        const cloudLibrary = Array.isArray(loaded.analytics.libraryItems)
          ? loaded.analytics.libraryItems
          : [];
        const mergedLibrary = mergeLocal
          ? dirty.has('analytics')
            ? mergeById(cloudLibrary, libraryItemsRef.current)
            : mergeById(libraryItemsRef.current, cloudLibrary)
          : cloudLibrary;

        const cloudDaily = migrateAnalyticsRecord(loaded.analytics.dailyStudySeconds || {});
        const cloudWsSec = migrateAnalyticsRecord(loaded.analytics.workspaceSeconds || {});
        const cloudSurfaceSec = migrateAnalyticsRecord(loaded.analytics.studioSurfaceSeconds || {});
        const cloudInteractions = migrateAnalyticsRecord(loaded.analytics.workspaceInteractions || {});
        const mergedDaily = mergeLocal
          ? mergeNumberRecordMax(cloudDaily, liveDailyStudySecondsRef.current)
          : cloudDaily;
        const mergedWsSec = mergeLocal
          ? mergeNumberRecordMax(cloudWsSec, liveWorkspaceSecondsRef.current)
          : cloudWsSec;
        const mergedSurfaceSec = mergeLocal
          ? mergeNumberRecordMax(cloudSurfaceSec, liveStudioSurfaceSecondsRef.current)
          : cloudSurfaceSec;
        const mergedInteractions = mergeLocal
          ? mergeNumberRecordMax(cloudInteractions, latestSlicesRef.current.analytics.workspaceInteractions)
          : cloudInteractions;

        const cloudAudit = Array.isArray(loaded.analytics.auditLogs) ? loaded.analytics.auditLogs : [];
        const mergedAudit = mergeLocal
          ? mergeById(cloudAudit, latestSlicesRef.current.analytics.auditLogs).slice(0, 150)
          : cloudAudit;

        const preferredActiveId =
          mergeLocal &&
          activeWorkspaceIdRef.current &&
          finalWorkspaces.some((w) => w.id === activeWorkspaceIdRef.current)
            ? activeWorkspaceIdRef.current
            : loaded.analytics.activeWorkspaceId &&
              finalWorkspaces.some((w) => w.id === loaded.analytics?.activeWorkspaceId)
            ? loaded.analytics.activeWorkspaceId
            : finalWorkspaces[0]?.id || loaded.analytics.activeWorkspaceId || '';

        // Re-hydrate workspace starred flag from synced libraryItems so starring persists across devices
        const starredWsIds = new Set(
          mergedLibrary
            .filter((item) => item.star && item.workspaceId)
            .map((item) => item.workspaceId as string)
        );
        if (starredWsIds.size > 0) {
          let starredUpdated = false;
          finalWorkspaces = finalWorkspaces.map((ws) => {
            if (!ws.starred && starredWsIds.has(ws.id)) {
              starredUpdated = true;
              return { ...ws, starred: true };
            }
            return ws;
          });
          if (starredUpdated) {
            suppressNextSyncRef.current.workspaces = true;
            setWorkspaces([...finalWorkspaces]);
            workspacesRef.current = finalWorkspaces;
          }
        }

        finalAnalytics = {
          dailyStudySeconds: mergedDaily,
          workspaceSeconds: mergedWsSec,
          studioSurfaceSeconds: mergedSurfaceSec,
          workspaceInteractions: mergedInteractions,
          auditLogs: mergedAudit,
          folders: mergedFolders,
          libraryItems: mergedLibrary,
          activeWorkspaceId: preferredActiveId,
        };
        applyAnalyticsRemote(finalAnalytics, { isInitialHydration: true });
      } else {
        const mergedFolders = Array.from(
          new Set([
            'Assorted Workspaces',
            ...(mergeLocal ? foldersRef.current : []),
            ...wsDerivedFolders,
          ])
        );
        if (mergedFolders.length > 0) {
          suppressNextSyncRef.current.analytics = true;
          setFolders(mergedFolders);
        }
        const preferredActiveId =
          finalWorkspaces.some((w) => w.id === activeWorkspaceIdRef.current)
            ? activeWorkspaceIdRef.current
            : finalWorkspaces[0]?.id || '';
        if (preferredActiveId) {
          suppressNextSyncRef.current.analytics = true;
          setActiveWorkspaceId(preferredActiveId);
        }
        finalAnalytics = {
          ...latestSlicesRef.current.analytics,
          folders: mergedFolders,
          activeWorkspaceId: preferredActiveId,
        };
      }

      let finalDashboard: DashboardStatePayload = latestSlicesRef.current.dashboard;
      if (loaded.dashboard) {
        if (mergeLocal) {
          const localD = latestSlicesRef.current.dashboard;
          const cloudD = loaded.dashboard;
          const isDashDirty = dirty.has('dashboard');
          const cloudDashTs = loaded.cloudUpdatedAtBySlice?.dashboard || 0;
          const confirmedDashTs = ledger?.confirmedBySlice?.dashboard || 0;
          const dirtyDashAt = ledger?.dirtySlices?.dashboard || fallbackLocalModAt;
          const remoteDashAdvanced =
            confirmedDashTs > 0 &&
            cloudDashTs > confirmedDashTs + 1500 &&
            cloudDashTs > dirtyDashAt + 30_000;
          const localWins = isDashDirty && !remoteDashAdvanced;
          // Strictly honor local or cloud array directly unless migrating an offline guest account,
          // so deleted tasks, events, timetable slots, and exams are never resurrected from cloud/local union merges.
          const pickDashList = <T extends { id: string }>(localArr: T[], cloudArr: T[]): T[] => {
            if (isGuestMigration) {
              return localWins
                ? mergeById(cloudArr, localArr)
                : mergeById(localArr, cloudArr);
            }
            return localWins ? [...localArr] : [...cloudArr];
          };
          const nextScratchpadNotes = localWins
            ? [...(localD.scratchpadNotes || [])]
            : isDashDirty || isGuestMigration
            ? mergeScratchpadNotesByUpdatedAt(
                cloudD.scratchpadNotes || [],
                localD.scratchpadNotes || []
              )
            : [...(cloudD.scratchpadNotes || [])];
          const nextBoardState = localWins
            ? normalizeBoardState(localD.board || createDefaultBoardState())
            : isDashDirty || isGuestMigration
            ? mergeBoardStates(
                cloudD.board || createDefaultBoardState(),
                localD.board || createDefaultBoardState()
              )
            : normalizeBoardState(cloudD.board || createDefaultBoardState());
          finalDashboard = {
            cards:
              localWins && localD.cards.length > 0
                ? localD.cards
                : Array.isArray(cloudD.cards) && cloudD.cards.length > 0
                ? normalizeDashboardCards(cloudD.cards)
                : localD.cards,
            tasks: pickDashList(localD.tasks || [], cloudD.tasks || []),
            planners: pickDashList(localD.planners || [], cloudD.planners || []),
            scratchpadNotes: nextScratchpadNotes,
            board: nextBoardState,
            syllabusCourses: pickDashList(
              localD.syllabusCourses || [],
              cloudD.syllabusCourses || []
            ),
            examSchedules: pickDashList(localD.examSchedules || [], cloudD.examSchedules || []),
            timetableSlots: pickDashList(localD.timetableSlots || [], cloudD.timetableSlots || []),
            localCalendarEvents: pickDashList(
              localD.localCalendarEvents || [],
              cloudD.localCalendarEvents || []
            ),
          };
        } else {
          finalDashboard = loaded.dashboard;
        }
        applyDashboardRemote(finalDashboard);
      }

      let finalPreferences: PreferencesStatePayload = latestSlicesRef.current.preferences;
      if (loaded.preferences) {
        if (mergeLocal && dirty.has('preferences')) {
          // Keep unsaved local preferences (preserve cloud geminiApiKey only if local key is empty)
          const mergedPrefs: PreferencesStatePayload = {
            ...loaded.preferences,
            ...latestSlicesRef.current.preferences,
            geminiApiKey:
              latestSlicesRef.current.preferences.geminiApiKey?.trim() ||
              loaded.preferences.geminiApiKey?.trim() ||
              '',
          };
          finalPreferences = mergedPrefs;
          if (mergedPrefs.geminiApiKey && !latestSlicesRef.current.preferences.geminiApiKey?.trim()) {
            setActiveGeminiApiKey(mergedPrefs.geminiApiKey);
          }
        } else {
          finalPreferences = loaded.preferences;
          applyPreferencesRemote(loaded.preferences);
        }
      }

      let finalFloatingChat: FloatingChatStatePayload = latestSlicesRef.current.floatingChat;
      if (loaded.floatingChat) {
        const localByWs = latestSlicesRef.current.floatingChat.byWorkspace || {};
        const localRems = latestSlicesRef.current.floatingChat.reminders || [];
        const remoteRems = normalizeReminderList(loaded.floatingChat.reminders);
        const hasLocalWsThreads = Object.values(localByWs).some(
          (list) => Array.isArray(list) && list.length > 1
        );
        if ((mergeLocal && dirty.has('floatingChat')) || hasLocalWsThreads) {
          finalFloatingChat = {
            messages: mergeById(
              loaded.floatingChat.messages || [],
              latestSlicesRef.current.floatingChat.messages || []
            ),
            byWorkspace: mergeFloatingChatByWorkspace(
              loaded.floatingChat.byWorkspace,
              localByWs
            ),
            reminders: mergeById(remoteRems, localRems),
          };
          applyFloatingChatRemote(finalFloatingChat);
        } else {
          finalFloatingChat = {
            messages: loaded.floatingChat.messages || [],
            byWorkspace: loaded.floatingChat.byWorkspace || {},
            reminders: remoteRems,
          };
          applyFloatingChatRemote(finalFloatingChat);
        }
      }

      return {
        workspaces: finalWorkspaces,
        dashboard: finalDashboard,
        analytics: finalAnalytics,
        preferences: finalPreferences,
        floatingChat: finalFloatingChat,
      };
    },
    [applyAnalyticsRemote, applyDashboardRemote, applyPreferencesRemote, applyFloatingChatRemote]
  );

  const hydrateAndSubscribeUser = useCallback(
    async (
      user: User,
      options?: { force?: boolean; preserveLocal?: boolean; authoritativeLocal?: boolean }
    ): Promise<{ syncedGeminiKey?: string; error?: string } | void> => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsCloudSyncReady(false);
        setCloudSyncStatus('idle');
        setCloudSyncError(null);
        return {};
      }
      if (options?.force) {
        clearSyncQuotaPause();
      } else if (isSyncQuotaPaused()) {
        const msg = formatCloudSyncError(new Error('resource-exhausted'));
        setIsCloudSyncReady(false);
        setCloudSyncStatus('error');
        setCloudSyncError(msg);
        return { error: msg };
      }

      if (
        !options?.force &&
        !options?.authoritativeLocal &&
        hydratingUidRef.current === user.uid &&
        hydratingPromiseRef.current
      ) {
        return hydratingPromiseRef.current;
      }

      const runId = ++hydratingRunIdRef.current;
      hydratingUidRef.current = user.uid;
      const run = async () => {
        try {
          setIsCloudSyncReady(false);
          setCloudSyncStatus('syncing');
          setCloudSyncError(null);
          if (cloudUnsubRef.current) {
            cloudUnsubRef.current();
            cloudUnsubRef.current = null;
          }
          writtenHashesRef.current.clear();

          const loaded = await loadUserCloudData(user, writtenHashesRef.current);
          if (hydratingRunIdRef.current !== runId) return;
          knownWorkspaceIdsRef.current = loaded.knownWorkspaceIds;
          knownStateKeysRef.current = loaded.knownStateKeys;

          let lastSyncedUid: string | null = null;
          try {
            lastSyncedUid = localStorage.getItem(LAST_SYNCED_UID_KEY);
          } catch {
            lastSyncedUid = null;
          }
          const sameAccount = !lastSyncedUid || lastSyncedUid === user.uid;
          const durableLedger = readDurableSyncLedger();
          const canUseDurableLedger =
            sameAccount && (!durableLedger.uid || durableLedger.uid === user.uid);

          const dirtySnapshot = new Set<SyncSliceKey>(localDirtySlicesRef.current);
          const dirtyWsIdsSnapshot = new Set<string>(dirtyWorkspaceIdsRef.current);
          const deletedWsIdsSnapshot = new Set<string>(pendingDeletedWorkspaceIdsRef.current);

          if (canUseDurableLedger) {
            for (const slice of Object.keys(durableLedger.dirtySlices) as SyncSliceKey[]) {
              dirtySnapshot.add(slice);
              localDirtySlicesRef.current.add(slice);
            }
            for (const wsId of Object.keys(durableLedger.dirtyWorkspaces)) {
              dirtyWsIdsSnapshot.add(wsId);
              dirtyWorkspaceIdsRef.current.add(wsId);
            }
            for (const delId of Object.keys(durableLedger.deletedWorkspaces)) {
              deletedWsIdsSnapshot.add(delId);
              pendingDeletedWorkspaceIdsRef.current.add(delId);
            }
            persistDirtySlices();
          }

          const isMigratingGuest = Boolean(authProfileRef.current.isGuest);
          const pendingBackupImport = getPendingBackupImport();
          const isAuthoritativeBackupSync =
            Boolean(options?.authoritativeLocal) || Boolean(pendingBackupImport);

          const localScratchpadNotes = latestSlicesRef.current.dashboard.scratchpadNotes ?? [];
          const hasUnsyncedScratchpad =
            localScratchpadNotes.length > 1 ||
            localScratchpadNotes.some(
              (n) => (n.content && n.content.trim().length > 0) || (n.title && n.title !== 'Quick Pad')
            );

          const hasUnsyncedLocalData =
            workspacesRef.current.length > 0 ||
            foldersRef.current.some((f) => f && f !== 'Assorted Workspaces') ||
            latestSlicesRef.current.dashboard.tasks.length > 0 ||
            latestSlicesRef.current.dashboard.planners.length > 0 ||
            hasUnsyncedScratchpad ||
            latestSlicesRef.current.dashboard.syllabusCourses.length > 0 ||
            latestSlicesRef.current.dashboard.examSchedules.length > 0 ||
            latestSlicesRef.current.dashboard.timetableSlots.length > 0 ||
            latestSlicesRef.current.dashboard.localCalendarEvents.length > 0;

          const hasTabDirtyEdits =
            dirtySnapshot.size > 0 ||
            dirtyWsIdsSnapshot.size > 0 ||
            deletedWsIdsSnapshot.size > 0;

          const localModAt = getLocalModifiedAt();
          const lastSyncTs = getLastCloudSyncTs();
          const cloudLatestTs = loaded.cloudLatestUpdatedAtMs || 0;
          const deviceId = getSyncDeviceId();

          // CASE 1: Authoritative Backup Import — treat imported backup as the brand-new fresh sync!
          // Never merge or allow older cloud data to overwrite the imported backup.
          if (isAuthoritativeBackupSync) {
            const freshTs = Math.max(Date.now(), cloudLatestTs + 1000, localModAt + 1000);
            const currentWsList = workspacesRef.current;
            const currentSafeIds = new Set(
              currentWsList.map((w) => sanitizeFirestoreId(w.id, 'ws'))
            );

            const writeTasks: Array<() => Promise<unknown>> = [];

            // In Replace mode (default for fresh backup sync), remove any obsolete cloud workspaces not in the backup
            const shouldPruneRemoteWs =
              pendingBackupImport?.mode !== 'merge' || deletedWsIdsSnapshot.size > 0;
            if (shouldPruneRemoteWs) {
              const idsToDelete = new Set<string>(deletedWsIdsSnapshot);
              if (pendingBackupImport?.mode !== 'merge') {
                for (const remoteId of Array.from(loaded.knownWorkspaceIds)) {
                  if (!currentSafeIds.has(remoteId)) {
                    idsToDelete.add(remoteId);
                  }
                }
              }
              for (const delId of idsToDelete) {
                writeTasks.push(() =>
                  deleteWorkspaceDoc(
                    user.uid,
                    delId,
                    knownWorkspaceIdsRef.current,
                    writtenHashesRef.current,
                    { force: true }
                  )
                );
              }
            }

            for (const ws of currentWsList) {
              writeTasks.push(() =>
                upsertWorkspaceDoc(
                  user.uid,
                  ws,
                  knownWorkspaceIdsRef.current,
                  writtenHashesRef.current,
                  { force: true }
                )
              );
            }

            const prefsWithFreshMeta: PreferencesStatePayload = {
              ...latestSlicesRef.current.preferences,
              geminiApiKey:
                latestSlicesRef.current.preferences.geminiApiKey?.trim() ||
                loaded.preferences?.geminiApiKey?.trim() ||
                '',
              syncMeta: {
                updatedAtMs: freshTs,
                deviceId,
                revision: freshTs,
                isBackupImport: true,
              },
            };
            latestSlicesRef.current.preferences = prefsWithFreshMeta;

            writeTasks.push(
              () =>
                upsertAppStateDoc(
                  user.uid,
                  'dashboard',
                  latestSlicesRef.current.dashboard,
                  knownStateKeysRef.current,
                  writtenHashesRef.current,
                  { force: true }
                ),
              () =>
                upsertAppStateDoc(
                  user.uid,
                  'analytics',
                  latestSlicesRef.current.analytics,
                  knownStateKeysRef.current,
                  writtenHashesRef.current,
                  { force: true }
                ),
              () =>
                upsertAppStateDoc(
                  user.uid,
                  'preferences',
                  prefsWithFreshMeta,
                  knownStateKeysRef.current,
                  writtenHashesRef.current,
                  { force: true }
                ),
              () =>
                upsertAppStateDoc(
                  user.uid,
                  'floatingChat',
                  latestSlicesRef.current.floatingChat,
                  knownStateKeysRef.current,
                  writtenHashesRef.current,
                  { force: true }
                )
            );

            await runWithConcurrency(writeTasks, 3);

            prevSyncedWorkspaceIdsRef.current = new Set(currentWsList.map((w) => w.id));
            savePreviouslySyncedWsIds(user.uid, currentWsList.map((w) => w.id));
            setPendingBackupImport(null);
            setLocalModifiedAt(freshTs);
            setLastCloudSyncTs(freshTs);
            clearAllDirtySlices({
              uid: user.uid,
              cloudUpdatedAtBySlice: loaded.cloudUpdatedAtBySlice,
              cloudUpdatedAtByWorkspaceId: loaded.cloudUpdatedAtByWorkspaceId,
            });
          } else if (loaded.hasCloudData) {
            // CASE 2: Cloud has existing data — never allow clock skew or unrelated slices (e.g. analytics)
            // to clobber durable unconfirmed local page or quicknote edits.
            const hasOfflineNewerLocalEdits =
              sameAccount &&
              (hasTabDirtyEdits || (localModAt > cloudLatestTs && localModAt > lastSyncTs));

            const shouldKeepLocalAsNewer =
              Boolean(isMigratingGuest && hasUnsyncedLocalData) || hasOfflineNewerLocalEdits;

            const cloudPrune = pruneExpiredWorkspaceSources(loaded.workspaces);
            const cleanedLoaded: LoadedCloudState =
              cloudPrune.workspaces !== loaded.workspaces
                ? { ...loaded, workspaces: cloudPrune.workspaces }
                : loaded;

            if (!shouldKeepLocalAsNewer) {
              // LAST-USED DEVICE (CLOUD) WINS CLEANLY:
              // Replace local state directly with cloud state without union-merging stale/deleted local data!
              const applied = applyLoadedCloudState(cleanedLoaded, {
                mergeLocal: false,
              });

              if (cloudPrune.removed.length > 0) {
                setExpiredSourcesNotice((prev) => {
                  const existing = new Set(prev.map((r) => `${r.workspaceId}:${r.sourceId}`));
                  const fresh = cloudPrune.removed.filter(
                    (r) => !existing.has(`${r.workspaceId}:${r.sourceId}`)
                  );
                  return [...fresh, ...prev].slice(0, 20);
                });
              }

              if (cloudPrune.changed) {
                await runWithConcurrency(
                  applied.workspaces.map((ws) => () =>
                    upsertWorkspaceDoc(
                      user.uid,
                      ws,
                      knownWorkspaceIdsRef.current,
                      writtenHashesRef.current
                    )
                  ),
                  3
                );
              }

              const cloudSyncAnchor = cloudLatestTs > 0 ? cloudLatestTs : Date.now();
              setLocalModifiedAt(cloudSyncAnchor);
              setLastCloudSyncTs(cloudSyncAnchor);
              prevSyncedWorkspaceIdsRef.current = new Set(applied.workspaces.map((w) => w.id));
              savePreviouslySyncedWsIds(user.uid, applied.workspaces.map((w) => w.id));
              clearAllDirtySlices({
                uid: user.uid,
                cloudUpdatedAtBySlice: loaded.cloudUpdatedAtBySlice,
                cloudUpdatedAtByWorkspaceId: loaded.cloudUpdatedAtByWorkspaceId,
              });
            } else {
              // THIS device has strictly newer unsynced local edits (or durable unconfirmed edits, or guest data) ->
              // preserve local edits per-slice/per-workspace, push them up, and stamp fresh syncMeta so other devices fetch them!
              const pushStartedAt = Date.now();
              const previouslySyncedIds = sameAccount
                ? getPreviouslySyncedWsIds(user.uid)
                : new Set<string>();
              const cloudWorkspaceIds = new Set(loaded.workspaces.map((w) => w.id));
              const unsyncedLocalWorkspaces = sameAccount
                ? workspacesRef.current.filter(
                    (lw) =>
                      !cloudWorkspaceIds.has(lw.id) &&
                      !deletedWsIdsSnapshot.has(lw.id) &&
                      (dirtyWsIdsSnapshot.has(lw.id) ||
                        !previouslySyncedIds.has(lw.id) ||
                        loaded.workspaces.length === 0)
                  )
                : [];

              const applied = applyLoadedCloudState(cleanedLoaded, {
                mergeLocal: true,
                isGuestMigration: isMigratingGuest,
                dirtySlices: dirtySnapshot,
                preservedLocalWorkspaces: unsyncedLocalWorkspaces,
                dirtyWorkspaceIds: dirtyWsIdsSnapshot,
                durableLedger: canUseDurableLedger ? durableLedger : undefined,
                localModAt,
              });

              const effectiveWorkspaces =
                deletedWsIdsSnapshot.size > 0
                  ? applied.workspaces.filter((w) => !deletedWsIdsSnapshot.has(w.id))
                  : applied.workspaces;
              if (effectiveWorkspaces.length !== applied.workspaces.length) {
                suppressNextSyncRef.current.workspaces = true;
                setWorkspaces(effectiveWorkspaces);
                workspacesRef.current = effectiveWorkspaces;
              }

              const pushAll = isMigratingGuest || (dirtyWsIdsSnapshot.size === 0 && unsyncedLocalWorkspaces.length === 0);
              const unsyncedIdSet = new Set(unsyncedLocalWorkspaces.map((w) => w.id));
              const toPush = pushAll
                ? effectiveWorkspaces
                : effectiveWorkspaces.filter(
                    (w) => dirtyWsIdsSnapshot.has(w.id) || unsyncedIdSet.has(w.id)
                  );

              const pushTs = Math.max(Date.now(), localModAt);
              const prefsWithMeta: PreferencesStatePayload = {
                ...applied.preferences,
                syncMeta: {
                  updatedAtMs: pushTs,
                  deviceId,
                  revision: pushTs,
                },
              };

              const pushTasks: Array<() => Promise<unknown>> = [
                ...Array.from(deletedWsIdsSnapshot).map((delId) => () =>
                  deleteWorkspaceDoc(
                    user.uid,
                    delId,
                    knownWorkspaceIdsRef.current,
                    writtenHashesRef.current
                  )
                ),
                ...toPush.map((ws) => () =>
                  upsertWorkspaceDoc(
                    user.uid,
                    ws,
                    knownWorkspaceIdsRef.current,
                    writtenHashesRef.current
                  )
                ),
                () =>
                  upsertAppStateDoc(
                    user.uid,
                    'preferences',
                    prefsWithMeta,
                    knownStateKeysRef.current,
                    writtenHashesRef.current
                  ),
              ];

              if (pushAll || dirtySnapshot.has('dashboard')) {
                pushTasks.push(() =>
                  upsertAppStateDoc(
                    user.uid,
                    'dashboard',
                    applied.dashboard,
                    knownStateKeysRef.current,
                    writtenHashesRef.current
                  )
                );
              }
              if (pushAll || dirtySnapshot.has('analytics')) {
                pushTasks.push(() =>
                  upsertAppStateDoc(
                    user.uid,
                    'analytics',
                    applied.analytics,
                    knownStateKeysRef.current,
                    writtenHashesRef.current
                  )
                );
              }
              if (pushAll || dirtySnapshot.has('floatingChat')) {
                pushTasks.push(() =>
                  upsertAppStateDoc(
                    user.uid,
                    'floatingChat',
                    applied.floatingChat,
                    knownStateKeysRef.current,
                    writtenHashesRef.current
                  )
                );
              }

              await runWithConcurrency(pushTasks, 3);

              prevSyncedWorkspaceIdsRef.current = new Set(effectiveWorkspaces.map((w) => w.id));
              savePreviouslySyncedWsIds(user.uid, effectiveWorkspaces.map((w) => w.id));
              setLocalModifiedAt(pushTs);
              setLastCloudSyncTs(pushTs);
              clearAllDirtySlices({
                maxTimestampMs: pushStartedAt,
                uid: user.uid,
                cloudUpdatedAtBySlice: loaded.cloudUpdatedAtBySlice,
                cloudUpdatedAtByWorkspaceId: loaded.cloudUpdatedAtByWorkspaceId,
              });
            }
          } else {
            // First-ever cloud login for this Google user: upload local workspaces/notes/settings with bounded concurrency
            const seedTs = Math.max(Date.now(), localModAt || 0);
            await runWithConcurrency(
              [
                ...workspacesRef.current.map((ws) => () =>
                  upsertWorkspaceDoc(
                    user.uid,
                    ws,
                    knownWorkspaceIdsRef.current,
                    writtenHashesRef.current
                  )
                ),
                () =>
                  upsertAppStateDoc(
                    user.uid,
                    'dashboard',
                    latestSlicesRef.current.dashboard,
                    knownStateKeysRef.current,
                    writtenHashesRef.current
                  ),
                () =>
                  upsertAppStateDoc(
                    user.uid,
                    'analytics',
                    latestSlicesRef.current.analytics,
                    knownStateKeysRef.current,
                    writtenHashesRef.current
                  ),
                () =>
                  upsertAppStateDoc(
                    user.uid,
                    'preferences',
                    {
                      ...latestSlicesRef.current.preferences,
                      syncMeta: {
                        updatedAtMs: seedTs,
                        deviceId,
                        revision: seedTs,
                      },
                    },
                    knownStateKeysRef.current,
                    writtenHashesRef.current
                  ),
                () =>
                  upsertAppStateDoc(
                    user.uid,
                    'floatingChat',
                    latestSlicesRef.current.floatingChat,
                    knownStateKeysRef.current,
                    writtenHashesRef.current
                  ),
              ],
              3
            );
            prevSyncedWorkspaceIdsRef.current = new Set(workspacesRef.current.map((w) => w.id));
            savePreviouslySyncedWsIds(user.uid, workspacesRef.current.map((w) => w.id));
            setLocalModifiedAt(seedTs);
            setLastCloudSyncTs(seedTs);
            clearAllDirtySlices();
          }

          safeSetLocalStorage(LAST_SYNCED_UID_KEY, user.uid);
          lastAnalyticsCloudSyncAtRef.current = Date.now();
          studyMetricsDirtyRef.current = false;
          setIsCloudSyncReady(true);
          markCloudSyncOk(getLocalModifiedAt() || Date.now());

          // Real-time multi-session listener: per-workspace granular merging + deferred slice reconciliation
          cloudUnsubRef.current = subscribeToUserCloudData(
            user.uid,
            knownWorkspaceIdsRef.current,
            knownStateKeysRef.current,
            writtenHashesRef.current,
            {
              shouldAcceptRemoteSlice: (slice) =>
                !pendingSyncTimersRef.current[slice] &&
                inFlightSlicesRef.current[slice] === 0 &&
                !localDirtySlicesRef.current.has(slice) &&
                (slice !== 'dashboard' || Date.now() - lastLocalDashboardActivityAtRef.current >= 2500),
              isWorkspaceLocallyBusy,
              onDeferredRemoteSlice: (slice, payload) => {
                deferredRemoteSlicesRef.current[slice] = payload;
              },
              onWorkspacesRemoteChange: (changedWorkspaces, deletedIds) => {
                const { workspaces: cleanedChanged, removed } =
                  pruneExpiredWorkspaceSources(changedWorkspaces);
                const changedMap = new Map(cleanedChanged.map((w) => [w.id, w]));

                suppressNextSyncRef.current.workspaces = true;
                setWorkspaces((prev) => {
                  const nextList: Workspace[] = [];
                  const seen = new Set<string>();

                  for (const localWs of prev) {
                    const safeId = sanitizeFirestoreId(localWs.id, 'ws');
                    const isDeletedRemotely =
                      (deletedIds.has(localWs.id) || deletedIds.has(safeId)) &&
                      !isWorkspaceLocallyBusy(localWs.id);
                    if (isDeletedRemotely) {
                      continue;
                    }
                    const remoteUpdate = changedMap.get(localWs.id);
                    if (remoteUpdate && !isWorkspaceLocallyBusy(localWs.id)) {
                      // Preserve locally cached PDF/document dataUrls that Firestore stripped for size limits
                      const localSourceDataUrls = new Map(
                        localWs.sources
                          .filter((s) => Boolean(s.dataUrl))
                          .map((s) => [s.id, s.dataUrl as string])
                      );
                      const mergedSources = remoteUpdate.sources.map((s) => {
                        if (!s.isExpired && !s.dataUrl) {
                          const preserved =
                            localSourceDataUrls.get(s.id) || getCachedSourceBinarySync(s.id);
                          if (preserved) {
                            return { ...s, dataUrl: preserved };
                          }
                        }
                        return s;
                      });
                      nextList.push({ ...remoteUpdate, sources: mergedSources });
                    } else {
                      nextList.push(localWs);
                    }
                    seen.add(localWs.id);
                  }

                  // Append brand-new workspaces created in another session
                  for (const remoteWs of cleanedChanged) {
                    if (!seen.has(remoteWs.id) && !pendingDeletedWorkspaceIdsRef.current.has(remoteWs.id)) {
                      nextList.push(remoteWs);
                      seen.add(remoteWs.id);
                    }
                  }

                  prevSyncedWorkspaceIdsRef.current = new Set(nextList.map((w) => w.id));
                  return nextList;
                });

                if (removed.length > 0) {
                  setExpiredSourcesNotice((prev) => {
                    const existing = new Set(prev.map((r) => `${r.workspaceId}:${r.sourceId}`));
                    const fresh = removed.filter(
                      (r) => !existing.has(`${r.workspaceId}:${r.sourceId}`)
                    );
                    return [...fresh, ...prev].slice(0, 20);
                  });
                }
                const wsFolders = cleanedChanged
                  .map((w) => w.folder)
                  .filter((f): f is string => typeof f === 'string' && f.trim().length > 0);
                if (wsFolders.some((f) => !foldersRef.current.includes(f))) {
                  suppressNextSyncRef.current.analytics = true;
                  setFolders((prev) => Array.from(new Set([...prev, ...wsFolders])));
                }
              },
              onDashboardRemoteChange: applyDashboardRemote,
              onAnalyticsRemoteChange: applyAnalyticsRemote,
              onPreferencesRemoteChange: applyPreferencesRemote,
              onFloatingChatRemoteChange: applyFloatingChatRemote,
              onError: markCloudSyncError,
            }
          );

          const cloudKey = loaded.preferences?.geminiApiKey?.trim() || '';
          const rememberedLocalKey = getRememberedGoogleApiKey(user.uid);
          const effectiveGeminiKey = cloudKey || rememberedLocalKey;

          if (effectiveGeminiKey) {
            setRememberedGoogleApiKey(user.uid, effectiveGeminiKey);
            setActiveGeminiApiKey(effectiveGeminiKey);
            if (!cloudKey && loaded.hasCloudData && !isSyncQuotaPaused()) {
              await upsertAppStateDoc(
                user.uid,
                'preferences',
                {
                  ...(loaded.preferences || latestSlicesRef.current.preferences),
                  geminiApiKey: effectiveGeminiKey,
                },
                knownStateKeysRef.current,
                writtenHashesRef.current
              );
            }
          }

          return {
            syncedGeminiKey: effectiveGeminiKey || undefined,
          };
        } catch (err) {
          if (hydratingRunIdRef.current !== runId) return;
          console.error('Firebase cloud sync hydration error:', err);
          if (isQuotaExceededError(err)) {
            markSyncQuotaExceeded();
          }
          setIsCloudSyncReady(false);
          const msg = formatCloudSyncError(err);
          setCloudSyncStatus('error');
          setCloudSyncError(msg);
          return {
            error: msg,
          };
        } finally {
          // Always release the hydration lock once this run settles so future retries/syncs never stick on a stale promise
          if (hydratingRunIdRef.current === runId) {
            hydratingUidRef.current = null;
            hydratingPromiseRef.current = null;
          }
        }
      };

      const promise = run();
      hydratingPromiseRef.current = promise;
      return promise;
    },
    [
      applyLoadedCloudState,
      applyDashboardRemote,
      applyAnalyticsRemote,
      applyPreferencesRemote,
      applyFloatingChatRemote,
      clearAllDirtySlices,
      getLastCloudSyncTs,
      getLocalModifiedAt,
      getPendingBackupImport,
      getSyncDeviceId,
      isWorkspaceLocallyBusy,
      markCloudSyncError,
      markCloudSyncOk,
      persistDirtySlices,
      readDurableSyncLedger,
      setLastCloudSyncTs,
      setLocalModifiedAt,
      setPendingBackupImport,
    ]
  );

  // Firebase Auth listener: restores Google session & auto-syncs cloud data on startup/reload
  useEffect(() => {
    let isCancelled = false;
    let authReady = false;

    const waitForAuthReady = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return Promise.race([
          auth.authStateReady(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
        ]);
      }
      return auth.authStateReady();
    };

    void waitForAuthReady().finally(() => {
      authReady = true;
    });

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (isCancelled || isSigningOutRef.current) return;

      // Ignore any pre-hydration null emitted before Firebase finishes reading local persistence
      if (!user && !authReady) {
        await waitForAuthReady();
        if (isCancelled || isSigningOutRef.current || auth.currentUser) {
          return;
        }
      }

      setFirebaseUser(user);
      if (user) {
        const email = user.email || `${user.uid}@gmail.com`;
        const displayName = user.displayName || email.split('@')[0] || 'Aether Learner';
        const result = await hydrateAndSubscribeUser(user, { force: true });
        if (isCancelled || isSigningOutRef.current) return;

        safeSetLocalStorage(
          'aether_auth_user',
          JSON.stringify({
            uid: user.uid,
            email,
            name: displayName,
            photoURL: user.photoURL || undefined,
            isGuest: false,
          })
        );
        setAuthProfile({ email, name: displayName, isGuest: false });

        const restoredKey =
          result?.syncedGeminiKey?.trim() ||
          getRememberedGoogleApiKey(user.uid) ||
          getActiveGeminiApiKey();

        if (!isAuthModalOpenRef.current) {
          if (restoredKey) {
            setRememberedGoogleApiKey(user.uid, restoredKey);
            setActiveGeminiApiKey(restoredKey);
          }
          setIsAuthenticated(true);
          if (activeTabRef.current === 'lander') {
            setActiveTab('dashboard');
          }
        }
      } else {
        if (cloudUnsubRef.current) {
          cloudUnsubRef.current();
          cloudUnsubRef.current = null;
        }
        hydratingUidRef.current = null;
        hydratingPromiseRef.current = null;
        setIsCloudSyncReady(false);
        setGoogleCalendarAccessToken(null);

        // Keep the user inside their active workspace with all local data intact instead of
        // forcibly kicking them out to the Lander page after reload or idle browser suspension.
        const saved = getSavedAuthProfile();
        if (!saved.isGuest && saved.email) {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            setCloudSyncStatus('idle');
            setCloudSyncError(null);
          } else {
            setCloudSyncStatus('error');
            setCloudSyncError(
              'Cloud session paused after reload or idle. Your work is saved locally — click Retry Sync in Settings to reconnect Google.'
            );
          }
        } else {
          setCloudSyncStatus('idle');
          setCloudSyncError(null);
        }
      }
    });

    return () => {
      isCancelled = true;
      unsub();
      if (cloudUnsubRef.current) {
        cloudUnsubRef.current();
        cloudUnsubRef.current = null;
      }
    };
  }, [hydrateAndSubscribeUser]);

  // Automatic Google Calendar sync right after Google Sign-In (zero extra auth prompt)
  const [calendarOAuthToken, setCalendarOAuthToken] = useState<string | null>(() =>
    getGoogleCalendarAccessToken()
  );
  const autoSyncedCalendarTokenRef = useRef<string | null>(null);

  useEffect(() => {
    setCalendarOAuthToken(getGoogleCalendarAccessToken());
    return subscribeGoogleCalendarToken((token) => {
      setCalendarOAuthToken(token);
      if (!token) {
        autoSyncedCalendarTokenRef.current = null;
      }
    });
  }, []);

  useEffect(() => {
    if (!calendarOAuthToken) return;
    if (firebaseUser && !isCloudSyncReady) return;
    if (autoSyncedCalendarTokenRef.current === calendarOAuthToken) return;

    autoSyncedCalendarTokenRef.current = calendarOAuthToken;
    let cancelled = false;

    void pullGoogleCalendarEvents(calendarOAuthToken)
      .then((pulled) => {
        if (cancelled) return;
        setLocalCalendarEvents((prev) => mergeGoogleAndLocalEvents(prev, pulled));
      })
      .catch((err) => {
        console.warn('Automatic Google Calendar pull skipped:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [calendarOAuthToken, firebaseUser, isCloudSyncReady]);

  // Connect Google account directly from Settings while keeping current workspaces/folders
  const handleConnectGoogleFromSettings = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      await ensureAuthPersistence();
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        setGoogleCalendarAccessToken(credential.accessToken);
      }
      const user = result.user;
      const email = user.email || `${user.uid}@gmail.com`;
      const displayName = user.displayName || email.split('@')[0] || 'Aether Learner';
      setFirebaseUser(user);
      const hydration = await hydrateAndSubscribeUser(user, { force: true, preserveLocal: true });
      safeSetLocalStorage(
        'aether_auth_user',
        JSON.stringify({
          uid: user.uid,
          email,
          name: displayName,
          photoURL: user.photoURL || undefined,
          isGuest: false,
        })
      );
      setAuthProfile({ email, name: displayName, isGuest: false });
      const activeKey = getActiveGeminiApiKey();
      if (activeKey) {
        setRememberedGoogleApiKey(user.uid, activeKey);
      }
      if (hydration?.error) {
        return { ok: false, error: hydration.error };
      }
      return { ok: true };
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { ok: false, error: 'Google sign-in popup was closed before completing.' };
      }
      if (code === 'auth/popup-blocked') {
        return { ok: false, error: 'Pop-up was blocked by your browser. Please allow pop-ups and try again.' };
      }
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to connect Google account.',
      };
    }
  }, [hydrateAndSubscribeUser]);

  const handleForceCloudSync = useCallback(async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setCloudSyncStatus('idle');
      setCloudSyncError(null);
      return;
    }
    const activeFbUser = firebaseUserRef.current || auth.currentUser;
    if (!activeFbUser) {
      if (!authProfileRef.current.isGuest) {
        await handleConnectGoogleFromSettings();
      }
      return;
    }
    clearSyncQuotaPause();
    setCloudSyncStatus('syncing');
    setCloudSyncError(null);
    try {
      await Promise.race([
        activeFbUser.getIdToken(true),
        new Promise<void>((resolve) => setTimeout(resolve, 5_000)),
      ]);
    } catch {
      // Proceed to sync attempt even if token refresh fell back to cached token
    }

    const hasPendingImport = Boolean(getPendingBackupImport());
    const hasUnsavedLocal =
      localDirtySlicesRef.current.size > 0 ||
      dirtyWorkspaceIdsRef.current.size > 0 ||
      pendingDeletedWorkspaceIdsRef.current.size > 0;

    if (hasPendingImport || !isCloudSyncReadyRef.current || !cloudUnsubRef.current || !hasUnsavedLocal) {
      // Pull fresh state from the last-used device (or push authoritative backup import if pending)
      hydratingUidRef.current = null;
      hydratingPromiseRef.current = null;
      await hydrateAndSubscribeUser(activeFbUser, {
        force: true,
        authoritativeLocal: hasPendingImport,
      });
      return;
    }

    await flushAllCloudSync(activeFbUser.uid, { force: true, includeAnalytics: true });
  }, [flushAllCloudSync, getPendingBackupImport, handleConnectGoogleFromSettings, hydrateAndSubscribeUser]);

  // Safety watchdog: never allow the cloud sync indicator to spin infinitely on a stalled socket
  useEffect(() => {
    if (cloudSyncStatus !== 'syncing') return;
    const watchdog = setTimeout(() => {
      if (cloudSyncStatusRef.current === 'syncing') {
        hydratingUidRef.current = null;
        hydratingPromiseRef.current = null;
        setCloudSyncStatus('error');
        setCloudSyncError(
          'Cloud sync took too long to respond — changes are saved locally. Check your connection and click Retry Sync.'
        );
      }
    }, 45_000);
    return () => clearTimeout(watchdog);
  }, [cloudSyncStatus]);

  // Flush pending writes when hiding tab, keep Firebase ID token fresh across idle/sleep, & auto-retry sync on wake
  useEffect(() => {
    let lastTokenRefreshAt = Date.now();

    const maybeFlushOnHide = (useKeepalive = true) => {
      if (!firebaseUserRef.current || !isCloudSyncReadyRef.current || isSyncQuotaPaused()) return;
      const timers = pendingSyncTimersRef.current;
      const hasPendingOrDirty =
        localDirtySlicesRef.current.size > 0 ||
        dirtyWorkspaceIdsRef.current.size > 0 ||
        pendingDeletedWorkspaceIdsRef.current.size > 0 ||
        Boolean(
          timers.workspaces ||
            timers.dashboard ||
            timers.analytics ||
            timers.preferences ||
            timers.floatingChat
        );
      const analyticsDue =
        studyMetricsDirtyRef.current && Date.now() - lastAnalyticsCloudSyncAtRef.current >= 15_000;
      if (!hasPendingOrDirty && !analyticsDue) return;
      void flushAllCloudSync(firebaseUserRef.current.uid, {
        includeAnalytics:
          analyticsDue || localDirtySlicesRef.current.has('analytics') || Boolean(timers.analytics),
        keepalive: useKeepalive,
      });
    };

    const refreshAuthTokenIfStale = async (minAgeMs: number) => {
      const user = firebaseUserRef.current || auth.currentUser;
      if (!user || isSigningOutRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (Date.now() - lastTokenRefreshAt < minAgeMs) return;
      try {
        await user.getIdToken(true);
        lastTokenRefreshAt = Date.now();
      } catch {
        // Ignore transient offline refresh errors; next visibility/online event will retry
      }
    };

    const maybeRetryAutoSync = async (forceOnReconnect: boolean) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const user = firebaseUserRef.current || auth.currentUser;
      if (!user || isSigningOutRef.current) return;
      await refreshAuthTokenIfStale(forceOnReconnect ? 0 : 20 * 60 * 1000);
      if (!forceOnReconnect && isSyncQuotaPaused()) return;
      const hasDirty =
        localDirtySlicesRef.current.size > 0 ||
        dirtyWorkspaceIdsRef.current.size > 0 ||
        pendingDeletedWorkspaceIdsRef.current.size > 0 ||
        Boolean(getPendingBackupImport());
      if (!isCloudSyncReadyRef.current || cloudSyncStatusRef.current === 'error' || hasDirty) {
        if (forceOnReconnect) clearSyncQuotaPause();
        if (!isCloudSyncReadyRef.current || !cloudUnsubRef.current || Boolean(getPendingBackupImport())) {
          hydratingUidRef.current = null;
          hydratingPromiseRef.current = null;
          void hydrateAndSubscribeUser(user, { force: forceOnReconnect });
        } else if (hasDirty) {
          void flushAllCloudSync(user.uid, {
            includeAnalytics: localDirtySlicesRef.current.has('analytics'),
          });
        }
      }
    };

    const handleOffline = () => {
      clearPendingSyncTimers();
      setIsCloudSyncReady(false);
      if (cloudUnsubRef.current) {
        cloudUnsubRef.current();
        cloudUnsubRef.current = null;
      }
      setCloudSyncStatus('idle');
      setCloudSyncError(null);
    };

    // Proactively refresh the 1-hour Firebase ID token every 40 minutes while the tab stays open/idle
    const keepAliveTimer = window.setInterval(() => {
      void refreshAuthTokenIfStale(35 * 60 * 1000);
    }, 40 * 60 * 1000);

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        maybeFlushOnHide(true);
      } else if (document.visibilityState === 'visible') {
        void maybeRetryAutoSync(false);
      }
    };
    const handleOnline = () => {
      void maybeRetryAutoSync(true);
    };
    const handlePageHide = () => {
      maybeFlushOnHide(true);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    return () => {
      window.clearInterval(keepAliveTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    };
  }, [clearPendingSyncTimers, flushAllCloudSync, getPendingBackupImport, hydrateAndSubscribeUser]);

  // Track previous state values per slice so auth/readiness toggles alone never trigger false dirty flags
  const prevWorkspacesSyncRef = useRef(workspaces);
  const prevWorkspacesMapRef = useRef<Map<string, Workspace>>(
    new Map(workspaces.map((w) => [w.id, w]))
  );
  const prevDashboardSyncRef = useRef({
    dashboardCards,
    tasks,
    planners,
    scratchpadNotes,
    boardState,
    syllabusCourses,
    examSchedules,
    timetableSlots,
    localCalendarEvents,
  });
  const prevAnalyticsSyncRef = useRef({
    folders,
    libraryItems,
    auditLogs,
    activeWorkspaceId,
  });
  const prevPreferencesSyncRef = useRef({
    darkMode,
    activePaletteId,
    customPaletteConfig,
    savedCustomPalettes,
    customSolidPaletteConfig,
    savedCustomSolidPalettes,
    iconPack,
    backgroundTexture,
    selectedModel,
    enableThinking,
    cursorStyle,
    cursorColorAdapter,
    smoothScroll,
    glowMultiplier,
    disableSourceArchiving,
    syncedGeminiKey,
    geminiPersonalization,
  });
  const prevFloatingChatSyncRef = useRef({
    messages: floatingChatMessages,
    byWorkspace: floatingChatByWorkspace,
    reminders: eclipseReminders,
  });

  // Reconcile any remote slice payload that arrived while this session was mid-write
  const applyDeferredRemoteSliceIfIdle = useCallback(
    (slice: AppStateKey) => {
      if (pendingSyncTimersRef.current[slice] || inFlightSlicesRef.current[slice] > 0) return;
      const deferred = deferredRemoteSlicesRef.current[slice];
      if (!deferred) return;
      delete deferredRemoteSlicesRef.current[slice];
      const deferredHash = stableStringify(deferred);
      if (writtenHashesRef.current.get(`state:${slice}`) === deferredHash) return;
      if (slice === 'analytics') {
        applyAnalyticsRemote(deferred as AnalyticsStatePayload);
      }
      // For dashboard/preferences/floatingChat our just-committed local write is newer than
      // the snapshot that arrived during our in-flight request, so avoid rolling back our own write.
    },
    [applyAnalyticsRemote]
  );

  // Continuous debounced Cloud Sync: Workspaces (per-workspace granular sync — never clobbers or deletes other sessions' workspaces)
  useEffect(() => {
    const didChange = prevWorkspacesSyncRef.current !== workspaces;
    const prevMap = prevWorkspacesMapRef.current;
    const nextMap = new Map(workspaces.map((w) => [w.id, w]));
    prevWorkspacesSyncRef.current = workspaces;
    prevWorkspacesMapRef.current = nextMap;

    if (didChange) {
      if (suppressNextSyncRef.current.workspaces) {
        suppressNextSyncRef.current.workspaces = false;
        return;
      }
      if (!isSigningOutRef.current) {
        let markedAny = false;
        for (const ws of workspaces) {
          if (prevMap.get(ws.id) !== ws) {
            markWorkspaceDirty(ws.id);
            markedAny = true;
          }
        }
        if (markedAny || pendingDeletedWorkspaceIdsRef.current.size > 0) {
          markSliceDirty('workspaces');
        }
      }
    }

    const hasPendingWorkspaces =
      dirtyWorkspaceIdsRef.current.size > 0 || pendingDeletedWorkspaceIdsRef.current.size > 0;

    if (
      !isOnline ||
      !firebaseUser ||
      !isCloudSyncReady ||
      isSigningOutRef.current ||
      isSyncQuotaPaused() ||
      (!didChange && !localDirtySlicesRef.current.has('workspaces') && !hasPendingWorkspaces)
    ) {
      return;
    }

    const uid = firebaseUser.uid;
    const timer = setTimeout(() => {
      if (pendingSyncTimersRef.current.workspaces === timer) {
        pendingSyncTimersRef.current.workspaces = undefined;
      }
      if (isSyncQuotaPaused() || isSigningOutRef.current) return;

      const latestWorkspaces = workspacesRef.current;
      const latestMap = new Map(latestWorkspaces.map((w) => [w.id, w]));
      const currentIds = new Set(latestWorkspaces.map((w) => w.id));

      // Snapshot ONLY workspaces modified or explicitly deleted by THIS session
      const targetUpsertIds = Array.from(dirtyWorkspaceIdsRef.current).filter((id) => latestMap.has(id));
      const targetDeleteIds = Array.from(pendingDeletedWorkspaceIdsRef.current).filter((id) => !currentIds.has(id));
      const pushedRefs = new Map<string, Workspace>();
      const trackedSafeIds: string[] = [];
      const ops: Promise<unknown>[] = [];

      for (const delId of targetDeleteIds) {
        const safeId = sanitizeFirestoreId(delId, 'ws');
        inFlightWorkspaceIdsRef.current.set(
          safeId,
          (inFlightWorkspaceIdsRef.current.get(safeId) || 0) + 1
        );
        trackedSafeIds.push(safeId);
        ops.push(
          deleteWorkspaceDoc(uid, delId, knownWorkspaceIdsRef.current, writtenHashesRef.current)
        );
      }

      for (const wsId of targetUpsertIds) {
        const ws = latestMap.get(wsId);
        if (!ws) continue;
        pushedRefs.set(wsId, ws);
        const safeId = sanitizeFirestoreId(ws.id, 'ws');
        inFlightWorkspaceIdsRef.current.set(
          safeId,
          (inFlightWorkspaceIdsRef.current.get(safeId) || 0) + 1
        );
        trackedSafeIds.push(safeId);
        ops.push(
          upsertWorkspaceDoc(uid, ws, knownWorkspaceIdsRef.current, writtenHashesRef.current)
        );
      }

      if (ops.length === 0) {
        prevSyncedWorkspaceIdsRef.current = currentIds;
        if (!pendingSyncTimersRef.current.workspaces && inFlightSlicesRef.current.workspaces === 0) {
          clearSliceDirty('workspaces');
        }
        return;
      }

      const writeStartedAt = Date.now();
      inFlightSlicesRef.current.workspaces += 1;
      setCloudSyncStatus('syncing');
      void Promise.all(ops)
        .then(() => {
          prevSyncedWorkspaceIdsRef.current = currentIds;
          savePreviouslySyncedWsIds(uid, currentIds);
          safeSetLocalStorage(LAST_SYNCED_UID_KEY, uid);
          const ledger = readDurableSyncLedger();
          let ledgerChanged = false;
          // Clear ONLY workspace IDs that were not edited again while this request was in flight
          const newestMap = new Map(workspacesRef.current.map((w) => [w.id, w]));
          for (const [wsId, pushedWs] of pushedRefs.entries()) {
            if (newestMap.get(wsId) === pushedWs) {
              dirtyWorkspaceIdsRef.current.delete(wsId);
            }
            if ((ledger.dirtyWorkspaces[wsId] || 0) <= writeStartedAt && wsId in ledger.dirtyWorkspaces) {
              delete ledger.dirtyWorkspaces[wsId];
              ledgerChanged = true;
            }
          }
          for (const delId of targetDeleteIds) {
            if (!newestMap.has(delId)) {
              pendingDeletedWorkspaceIdsRef.current.delete(delId);
            }
            if ((ledger.deletedWorkspaces[delId] || 0) <= writeStartedAt && delId in ledger.deletedWorkspaces) {
              delete ledger.deletedWorkspaces[delId];
              ledgerChanged = true;
            }
          }
          if (
            dirtyWorkspaceIdsRef.current.size === 0 &&
            pendingDeletedWorkspaceIdsRef.current.size === 0 &&
            !pendingSyncTimersRef.current.workspaces &&
            inFlightSlicesRef.current.workspaces <= 1
          ) {
            localDirtySlicesRef.current.delete('workspaces');
          }
          if (
            Object.keys(ledger.dirtyWorkspaces).length === 0 &&
            Object.keys(ledger.deletedWorkspaces).length === 0 &&
            (ledger.dirtySlices.workspaces || 0) <= writeStartedAt &&
            'workspaces' in ledger.dirtySlices
          ) {
            delete ledger.dirtySlices.workspaces;
            ledgerChanged = true;
          }
          if (ledgerChanged) writeDurableSyncLedger(ledger);
          persistDirtySlices();
          if (!isSyncQuotaPaused()) {
            markCloudSyncOk();
          } else {
            markCloudSyncError(new Error('resource-exhausted'));
          }
        })
        .catch((err) => markCloudSyncError(err))
        .finally(() => {
          inFlightSlicesRef.current.workspaces = Math.max(0, inFlightSlicesRef.current.workspaces - 1);
          for (const safeId of trackedSafeIds) {
            const nextCount = (inFlightWorkspaceIdsRef.current.get(safeId) || 1) - 1;
            if (nextCount <= 0) {
              inFlightWorkspaceIdsRef.current.delete(safeId);
            } else {
              inFlightWorkspaceIdsRef.current.set(safeId, nextCount);
            }
          }
        });
    }, 1200);
    pendingSyncTimersRef.current.workspaces = timer;
    return () => {
      clearTimeout(timer);
      if (pendingSyncTimersRef.current.workspaces === timer) {
        pendingSyncTimersRef.current.workspaces = undefined;
      }
    };
  }, [
    workspaces,
    firebaseUser,
    isCloudSyncReady,
    isOnline,
    clearSliceDirty,
    markSliceDirty,
    markWorkspaceDirty,
    markCloudSyncError,
    markCloudSyncOk,
    persistDirtySlices,
    readDurableSyncLedger,
    writeDurableSyncLedger,
  ]);

  // Continuous debounced Cloud Sync: Dashboard cards, tasks, planners, scratchpad, syllabus, exams, timetable, calendar
  useEffect(() => {
    const prev = prevDashboardSyncRef.current;
    const didChange =
      prev.dashboardCards !== dashboardCards ||
      prev.tasks !== tasks ||
      prev.planners !== planners ||
      prev.scratchpadNotes !== scratchpadNotes ||
      prev.boardState !== boardState ||
      prev.syllabusCourses !== syllabusCourses ||
      prev.examSchedules !== examSchedules ||
      prev.timetableSlots !== timetableSlots ||
      prev.localCalendarEvents !== localCalendarEvents;
    prevDashboardSyncRef.current = {
      dashboardCards,
      tasks,
      planners,
      scratchpadNotes,
      boardState,
      syllabusCourses,
      examSchedules,
      timetableSlots,
      localCalendarEvents,
    };

    if (didChange) {
      if (suppressNextSyncRef.current.dashboard) {
        suppressNextSyncRef.current.dashboard = false;
        return;
      }
      if (!isSigningOutRef.current) {
        markSliceDirty('dashboard');
      }
    }

    void saveOfflineSnapshot('dashboard', {
      cards: dashboardCards,
      tasks,
      planners,
      scratchpadNotes,
      board: boardState,
      syllabusCourses,
      examSchedules,
      timetableSlots,
      localCalendarEvents,
    });

    if (
      !isOnline ||
      !firebaseUser ||
      !isCloudSyncReady ||
      isSigningOutRef.current ||
      isSyncQuotaPaused() ||
      (!didChange && !localDirtySlicesRef.current.has('dashboard'))
    ) {
      return;
    }

    const uid = firebaseUser.uid;
    const timer = setTimeout(() => {
      if (pendingSyncTimersRef.current.dashboard === timer) {
        pendingSyncTimersRef.current.dashboard = undefined;
      }
      if (isSyncQuotaPaused() || isSigningOutRef.current) return;
      const writeStartedAt = Date.now();
      inFlightSlicesRef.current.dashboard += 1;
      setCloudSyncStatus('syncing');
      void upsertAppStateDoc(
        uid,
        'dashboard',
        latestSlicesRef.current.dashboard,
        knownStateKeysRef.current,
        writtenHashesRef.current
      )
        .then(() => {
          safeSetLocalStorage(LAST_SYNCED_UID_KEY, uid);
          if (!pendingSyncTimersRef.current.dashboard && inFlightSlicesRef.current.dashboard <= 1) {
            clearSliceDirty('dashboard', writeStartedAt);
          } else {
            const ledger = readDurableSyncLedger();
            if ((ledger.dirtySlices.dashboard || 0) <= writeStartedAt && 'dashboard' in ledger.dirtySlices) {
              delete ledger.dirtySlices.dashboard;
              writeDurableSyncLedger(ledger);
            }
          }
          if (!isSyncQuotaPaused()) {
            markCloudSyncOk();
          } else {
            markCloudSyncError(new Error('resource-exhausted'));
          }
        })
        .catch((err) => markCloudSyncError(err))
        .finally(() => {
          inFlightSlicesRef.current.dashboard = Math.max(0, inFlightSlicesRef.current.dashboard - 1);
        });
    }, 1000);
    pendingSyncTimersRef.current.dashboard = timer;
    return () => {
      clearTimeout(timer);
      if (pendingSyncTimersRef.current.dashboard === timer) {
        pendingSyncTimersRef.current.dashboard = undefined;
      }
    };
  }, [
    dashboardCards,
    tasks,
    planners,
    scratchpadNotes,
    boardState,
    syllabusCourses,
    examSchedules,
    timetableSlots,
    localCalendarEvents,
    firebaseUser,
    isCloudSyncReady,
    isOnline,
    clearSliceDirty,
    markSliceDirty,
    markCloudSyncError,
    markCloudSyncOk,
  ]);

  // Continuous debounced Cloud Sync: Folders, Library & Study Analytics
  // (activeWorkspaceId is session-local navigation state and piggybacks on analytics writes rather than triggering cross-session writes)
  useEffect(() => {
    const prev = prevAnalyticsSyncRef.current;
    const didChange =
      prev.folders !== folders ||
      prev.libraryItems !== libraryItems ||
      prev.auditLogs !== auditLogs;
    prevAnalyticsSyncRef.current = {
      folders,
      libraryItems,
      auditLogs,
      activeWorkspaceId,
    };

    if (didChange) {
      if (suppressNextSyncRef.current.analytics) {
        suppressNextSyncRef.current.analytics = false;
        return;
      }
      if (!isSigningOutRef.current) {
        markSliceDirty('analytics');
      }
    }

    if (
      !isOnline ||
      !firebaseUser ||
      !isCloudSyncReady ||
      isSigningOutRef.current ||
      isSyncQuotaPaused() ||
      (!didChange && !localDirtySlicesRef.current.has('analytics'))
    ) {
      return;
    }

    const uid = firebaseUser.uid;
    const timer = setTimeout(() => {
      if (pendingSyncTimersRef.current.analytics === timer) {
        pendingSyncTimersRef.current.analytics = undefined;
      }
      if (isSyncQuotaPaused() || isSigningOutRef.current) return;
      inFlightSlicesRef.current.analytics += 1;
      setCloudSyncStatus('syncing');
      void upsertAppStateDoc(
        uid,
        'analytics',
        latestSlicesRef.current.analytics,
        knownStateKeysRef.current,
        writtenHashesRef.current
      )
        .then(() => {
          lastAnalyticsCloudSyncAtRef.current = Date.now();
          studyMetricsDirtyRef.current = false;
          safeSetLocalStorage(LAST_SYNCED_UID_KEY, uid);
          if (!pendingSyncTimersRef.current.analytics && inFlightSlicesRef.current.analytics <= 1) {
            clearSliceDirty('analytics');
          }
          if (!isSyncQuotaPaused()) {
            markCloudSyncOk();
          } else {
            markCloudSyncError(new Error('resource-exhausted'));
          }
        })
        .catch((err) => markCloudSyncError(err))
        .finally(() => {
          inFlightSlicesRef.current.analytics = Math.max(0, inFlightSlicesRef.current.analytics - 1);
          applyDeferredRemoteSliceIfIdle('analytics');
        });
    }, 2000);
    pendingSyncTimersRef.current.analytics = timer;
    return () => {
      clearTimeout(timer);
      if (pendingSyncTimersRef.current.analytics === timer) {
        pendingSyncTimersRef.current.analytics = undefined;
      }
    };
  }, [
    folders,
    libraryItems,
    auditLogs,
    activeWorkspaceId,
    firebaseUser,
    isCloudSyncReady,
    isOnline,
    clearSliceDirty,
    markSliceDirty,
    markCloudSyncError,
    markCloudSyncOk,
    applyDeferredRemoteSliceIfIdle,
  ]);

  // Study timer metrics synced every 60s to prevent continuous Firestore write amplification
  useEffect(() => {
    if (!firebaseUser || !isCloudSyncReady || isSyncQuotaPaused()) return;
    const uid = firebaseUser.uid;
    const interval = setInterval(() => {
      if (
        inFlightSlicesRef.current.analytics > 0 ||
        pendingSyncTimersRef.current.analytics ||
        isSigningOutRef.current ||
        isSyncQuotaPaused() ||
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      if (!studyMetricsDirtyRef.current) return;
      if (Date.now() - lastAnalyticsCloudSyncAtRef.current < 55_000) return;
      inFlightSlicesRef.current.analytics += 1;
      void upsertAppStateDoc(
        uid,
        'analytics',
        latestSlicesRef.current.analytics,
        knownStateKeysRef.current,
        writtenHashesRef.current
      )
        .then(() => {
          lastAnalyticsCloudSyncAtRef.current = Date.now();
          studyMetricsDirtyRef.current = false;
          if (!pendingSyncTimersRef.current.analytics && inFlightSlicesRef.current.analytics <= 1) {
            clearSliceDirty('analytics');
          }
        })
        .catch((err) => markCloudSyncError(err))
        .finally(() => {
          inFlightSlicesRef.current.analytics = Math.max(0, inFlightSlicesRef.current.analytics - 1);
          applyDeferredRemoteSliceIfIdle('analytics');
        });
    }, 60_000);
    return () => clearInterval(interval);
  }, [firebaseUser, isCloudSyncReady, clearSliceDirty, markCloudSyncError, applyDeferredRemoteSliceIfIdle]);

  // Continuous debounced Cloud Sync: Theme, Palette, Cursor, Model & API Key Preferences
  useEffect(() => {
    const prev = prevPreferencesSyncRef.current;
    const didChange =
      prev.darkMode !== darkMode ||
      prev.activePaletteId !== activePaletteId ||
      prev.customPaletteConfig !== customPaletteConfig ||
      prev.savedCustomPalettes !== savedCustomPalettes ||
      prev.customSolidPaletteConfig !== customSolidPaletteConfig ||
      prev.savedCustomSolidPalettes !== savedCustomSolidPalettes ||
      prev.iconPack !== iconPack ||
      prev.backgroundTexture !== backgroundTexture ||
      prev.selectedModel !== selectedModel ||
      prev.enableThinking !== enableThinking ||
      prev.cursorStyle !== cursorStyle ||
      prev.cursorColorAdapter !== cursorColorAdapter ||
      prev.smoothScroll !== smoothScroll ||
      prev.glowMultiplier !== glowMultiplier ||
      prev.disableSourceArchiving !== disableSourceArchiving ||
      prev.syncedGeminiKey !== syncedGeminiKey ||
      prev.geminiPersonalization !== geminiPersonalization;
    prevPreferencesSyncRef.current = {
      darkMode,
      activePaletteId,
      customPaletteConfig,
      savedCustomPalettes,
      customSolidPaletteConfig,
      savedCustomSolidPalettes,
      iconPack,
      backgroundTexture,
      selectedModel,
      enableThinking,
      cursorStyle,
      cursorColorAdapter,
      smoothScroll,
      glowMultiplier,
      disableSourceArchiving,
      syncedGeminiKey,
      geminiPersonalization,
    };

    if (didChange) {
      if (suppressNextSyncRef.current.preferences) {
        suppressNextSyncRef.current.preferences = false;
        return;
      }
      if (!isSigningOutRef.current) {
        markSliceDirty('preferences');
      }
    }

    if (
      !isOnline ||
      !firebaseUser ||
      !isCloudSyncReady ||
      isSigningOutRef.current ||
      isSyncQuotaPaused() ||
      (!didChange && !localDirtySlicesRef.current.has('preferences'))
    ) {
      return;
    }

    const uid = firebaseUser.uid;
    const timer = setTimeout(() => {
      if (pendingSyncTimersRef.current.preferences === timer) {
        pendingSyncTimersRef.current.preferences = undefined;
      }
      if (isSyncQuotaPaused() || isSigningOutRef.current) return;
      inFlightSlicesRef.current.preferences += 1;
      setCloudSyncStatus('syncing');
      void upsertAppStateDoc(
        uid,
        'preferences',
        latestSlicesRef.current.preferences,
        knownStateKeysRef.current,
        writtenHashesRef.current
      )
        .then(() => {
          safeSetLocalStorage(LAST_SYNCED_UID_KEY, uid);
          if (!pendingSyncTimersRef.current.preferences && inFlightSlicesRef.current.preferences <= 1) {
            clearSliceDirty('preferences');
          }
          if (!isSyncQuotaPaused()) {
            markCloudSyncOk();
          } else {
            markCloudSyncError(new Error('resource-exhausted'));
          }
        })
        .catch((err) => markCloudSyncError(err))
        .finally(() => {
          inFlightSlicesRef.current.preferences = Math.max(0, inFlightSlicesRef.current.preferences - 1);
        });
    }, 1000);
    pendingSyncTimersRef.current.preferences = timer;
    return () => {
      clearTimeout(timer);
      if (pendingSyncTimersRef.current.preferences === timer) {
        pendingSyncTimersRef.current.preferences = undefined;
      }
    };
  }, [
    darkMode,
    activePaletteId,
    customPaletteConfig,
    savedCustomPalettes,
    customSolidPaletteConfig,
    savedCustomSolidPalettes,
    iconPack,
    backgroundTexture,
    selectedModel,
    enableThinking,
    cursorStyle,
    cursorColorAdapter,
    smoothScroll,
    glowMultiplier,
    disableSourceArchiving,
    syncedGeminiKey,
    geminiPersonalization,
    firebaseUser,
    isCloudSyncReady,
    isOnline,
    clearSliceDirty,
    markSliceDirty,
    markCloudSyncError,
    markCloudSyncOk,
  ]);

  // Continuous debounced Cloud Sync: Floating Gemini Neural Assistant (Eclipse) chats & reminders
  useEffect(() => {
    const didChange =
      prevFloatingChatSyncRef.current.messages !== floatingChatMessages ||
      prevFloatingChatSyncRef.current.byWorkspace !== floatingChatByWorkspace ||
      prevFloatingChatSyncRef.current.reminders !== eclipseReminders;
    prevFloatingChatSyncRef.current = {
      messages: floatingChatMessages,
      byWorkspace: floatingChatByWorkspace,
      reminders: eclipseReminders,
    };

    if (didChange) {
      if (suppressNextSyncRef.current.floatingChat) {
        suppressNextSyncRef.current.floatingChat = false;
        return;
      }
      if (!isSigningOutRef.current) {
        markSliceDirty('floatingChat');
      }
    }

    if (
      !isOnline ||
      !firebaseUser ||
      !isCloudSyncReady ||
      isSigningOutRef.current ||
      isSyncQuotaPaused() ||
      (!didChange && !localDirtySlicesRef.current.has('floatingChat'))
    ) {
      return;
    }

    const uid = firebaseUser.uid;
    const timer = setTimeout(() => {
      if (pendingSyncTimersRef.current.floatingChat === timer) {
        pendingSyncTimersRef.current.floatingChat = undefined;
      }
      if (isSyncQuotaPaused() || isSigningOutRef.current) return;
      inFlightSlicesRef.current.floatingChat += 1;
      setCloudSyncStatus('syncing');
      void upsertAppStateDoc(
        uid,
        'floatingChat',
        latestSlicesRef.current.floatingChat,
        knownStateKeysRef.current,
        writtenHashesRef.current
      )
        .then(() => {
          safeSetLocalStorage(LAST_SYNCED_UID_KEY, uid);
          if (!pendingSyncTimersRef.current.floatingChat && inFlightSlicesRef.current.floatingChat <= 1) {
            clearSliceDirty('floatingChat');
          }
          if (!isSyncQuotaPaused()) {
            markCloudSyncOk();
          } else {
            markCloudSyncError(new Error('resource-exhausted'));
          }
        })
        .catch((err) => markCloudSyncError(err))
        .finally(() => {
          inFlightSlicesRef.current.floatingChat = Math.max(0, inFlightSlicesRef.current.floatingChat - 1);
        });
    }, 1200);
    pendingSyncTimersRef.current.floatingChat = timer;
    return () => {
      clearTimeout(timer);
      if (pendingSyncTimersRef.current.floatingChat === timer) {
        pendingSyncTimersRef.current.floatingChat = undefined;
      }
    };
  }, [
    floatingChatMessages,
    floatingChatByWorkspace,
    eclipseReminders,
    firebaseUser,
    isCloudSyncReady,
    isOnline,
    clearSliceDirty,
    markSliceDirty,
    markCloudSyncError,
    markCloudSyncOk,
  ]);

  // Clear any unconsumed remote-suppression flags at the end of each render commit so future local edits are never skipped
  useEffect(() => {
    suppressNextSyncRef.current.workspaces = false;
    suppressNextSyncRef.current.dashboard = false;
    suppressNextSyncRef.current.analytics = false;
    suppressNextSyncRef.current.preferences = false;
    suppressNextSyncRef.current.floatingChat = false;
  });

  // Zero-render study time accumulator: counts every second in refs and only flushes React state/storage
  // when needed (1s UI tick on Analytics, 30s batch on other tabs, plus instant flush on tab switch/hide/unload).
  const persistStudyCountersToStorage = useCallback(() => {
    safeSetLocalStorage('aether_workspace_seconds_v1', JSON.stringify(liveWorkspaceSecondsRef.current));
    safeSetLocalStorage('aether_studio_surface_seconds_v1', JSON.stringify(liveStudioSurfaceSecondsRef.current));
    safeSetLocalStorage('aether_daily_study_seconds_v1', JSON.stringify(liveDailyStudySecondsRef.current));
  }, []);

  const flushStudyCountersToState = useCallback(
    (persistStorage = false) => {
      setWorkspaceSeconds({ ...liveWorkspaceSecondsRef.current });
      setStudioSurfaceSeconds({ ...liveStudioSurfaceSecondsRef.current });
      setDailyStudySeconds({ ...liveDailyStudySecondsRef.current });
      if (persistStorage) {
        persistStudyCountersToStorage();
      }
    },
    [persistStudyCountersToStorage]
  );
  flushStudyCountersRef.current = flushStudyCountersToState;

  useEffect(() => {
    if (!isAuthenticated || activeTab === 'lander') return;

    let ticksSinceStateFlush = 0;
    let ticksSinceStorageFlush = 0;

    const interval = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const key = activeWorkspaceRef.current?.id || activeWorkspaceIdRef.current || GENERAL_SESSION_KEY;
      const nextWs = {
        ...liveWorkspaceSecondsRef.current,
        [key]: (liveWorkspaceSecondsRef.current[key] || 0) + 1,
      };
      liveWorkspaceSecondsRef.current = nextWs;

      const isInsideStudio =
        activeTabRef.current === 'notebooklm' ||
        isOneNoteOpenRef.current ||
        isGeminiOpenRef.current;
      let nextSurface = liveStudioSurfaceSecondsRef.current;
      if (isInsideStudio) {
        const surfaceKey =
          isOneNoteOpenRef.current || activeWorkspaceRef.current?.mode === 'onenote-only'
            ? 'onenote'
            : isGeminiOpenRef.current
            ? 'gemini'
            : 'notebooklm';
        nextSurface = {
          ...liveStudioSurfaceSecondsRef.current,
          [surfaceKey]: (liveStudioSurfaceSecondsRef.current[surfaceKey] || 0) + 1,
        };
        liveStudioSurfaceSecondsRef.current = nextSurface;
      }

      const now = new Date();
      const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}`;
      const nextDaily = {
        ...liveDailyStudySecondsRef.current,
        [todayKey]: (liveDailyStudySecondsRef.current[todayKey] || 0) + 1,
      };
      liveDailyStudySecondsRef.current = nextDaily;

      // Keep cloud sync slice pointing at exact second-accurate values
      latestSlicesRef.current.analytics.workspaceSeconds = nextWs;
      latestSlicesRef.current.analytics.studioSurfaceSeconds = nextSurface;
      latestSlicesRef.current.analytics.dailyStudySeconds = nextDaily;
      studyMetricsDirtyRef.current = true;

      ticksSinceStateFlush += 1;
      ticksSinceStorageFlush += 1;

      if (ticksSinceStateFlush >= 30) {
        ticksSinceStateFlush = 0;
        setWorkspaceSeconds(nextWs);
        setStudioSurfaceSeconds(nextSurface);
        setDailyStudySeconds(nextDaily);
      }

      if (ticksSinceStorageFlush >= 15) {
        ticksSinceStorageFlush = 0;
        persistStudyCountersToStorage();
      }
    }, 1000);

    const handleVisibilityOrUnload = () => {
      if (document.visibilityState === 'hidden') {
        persistStudyCountersToStorage();
      }
    };
    const handlePageHide = () => {
      persistStudyCountersToStorage();
    };

    document.addEventListener('visibilitychange', handleVisibilityOrUnload);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityOrUnload);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      persistStudyCountersToStorage();
    };
  }, [isAuthenticated, activeTab, persistStudyCountersToStorage]);

  // Log an audit action with workspace, folder, full timestamp, and jump navigation metadata
  const logAudit = useCallback(
    (
      action: string,
      detail: string,
      category: AuditLog['category'],
      options?: {
        workspaceId?: string;
        workspaceName?: string;
        folderName?: string;
        targetContext?: AuditLog['targetContext'];
      }
    ) => {
      const now = new Date();
      const wsId = options?.workspaceId ?? activeWorkspaceRef.current?.id ?? activeWorkspaceIdRef.current;
      const matchedWs = wsId
        ? workspacesRef.current.find((w) => w.id === wsId)
        : activeWorkspaceRef.current;
      const wsName = options?.workspaceName ?? matchedWs?.name;
      const folderName = options?.folderName ?? matchedWs?.folder;
      const defaultCtx: AuditLog['targetContext'] =
        category === 'source'
          ? 'notebooklm'
          : category === 'note'
          ? 'onenote'
          : category === 'ai'
          ? isGeminiOpenRef.current
            ? 'gemini'
            : 'notebooklm'
          : category === 'task'
          ? 'dashboard'
          : 'library';

      const newLog: AuditLog = {
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        fullTimestamp: now.toLocaleString([], {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        action,
        detail,
        category,
        workspaceId: wsId || undefined,
        workspaceName: wsName || undefined,
        folderName: folderName || undefined,
        targetContext: options?.targetContext || defaultCtx,
      };

      setAuditLogs((prev) => [newLog, ...prev].slice(0, 250));

      const trackKey = wsId || GENERAL_SESSION_KEY;
      setWorkspaceInteractions((prev) => ({
        ...prev,
        [trackKey]: (prev[trackKey] || 0) + 1,
      }));
    },
    []
  );
  logAuditRef.current = logAudit;

  const handleJumpToAudit = useCallback(
    (log: AuditLog) => {
      let targetWs = activeWorkspaceRef.current;
      const hasValidWorkspaceId = Boolean(
        log.workspaceId && workspacesRef.current.some((w) => w.id === log.workspaceId)
      );
      if (hasValidWorkspaceId) {
        targetWs = workspacesRef.current.find((w) => w.id === log.workspaceId) || targetWs;
      }
      const wasNotOpenInStudio = Boolean(hasValidWorkspaceId && targetWs?.isClosed);
      const rawCtx = log.targetContext || 'notebooklm';
      const ctx =
        wasNotOpenInStudio &&
        targetWs?.mode !== 'onenote-only' &&
        targetWs?.mode !== 'ide-only' &&
        (rawCtx === 'onenote' || rawCtx === 'gemini')
          ? 'notebooklm'
          : rawCtx;

      const outgoingId = activeWorkspaceIdRef.current;
      const outgoingWs = outgoingId
        ? workspacesRef.current.find((w) => w.id === outgoingId)
        : undefined;
      if (
        hasValidWorkspaceId &&
        log.workspaceId &&
        outgoingId &&
        outgoingId !== log.workspaceId &&
        outgoingWs &&
        !outgoingWs.isClosed &&
        outgoingWs.mode !== 'onenote-only' &&
        outgoingWs.mode !== 'ide-only' &&
        activeTabRef.current === 'notebooklm'
      ) {
        const outgoingSurface: 'notebooklm' | 'onenote' | 'gemini' = isOneNoteOpenRef.current
          ? 'onenote'
          : isGeminiOpenRef.current
          ? 'gemini'
          : 'notebooklm';
        patchWorkspaceViewMemory(outgoingId, { activeSurface: outgoingSurface });
      }
      if (
        hasValidWorkspaceId &&
        log.workspaceId &&
        wasNotOpenInStudio &&
        targetWs?.mode !== 'onenote-only' &&
        targetWs?.mode !== 'ide-only'
      ) {
        patchWorkspaceViewMemory(log.workspaceId, { activeSurface: 'notebooklm' });
      }
      scheduleWorkspaceViewMemoryFlush();

      setSurfaceTransitionMode('frost');
      scheduleWindowBlurCommit(
        () => {
          if (hasValidWorkspaceId && log.workspaceId) {
            if (targetWs?.isClosed) {
              setWorkspaces((prev) =>
                prev.map((w) =>
                  w.id === log.workspaceId
                    ? { ...w, isClosed: false, lastOpenedAt: 'Just now' }
                    : w
                )
              );
            }
            setActiveWorkspaceId(log.workspaceId);
          }

          if (ctx === 'onenote') {
            setIsGeminiWorkspaceOpen(false);
            if (targetWs?.mode === 'onenote-only' || targetWs?.mode === 'ide-only') {
              setIsOneNoteOpen(false);
              setActiveTab('notebooklm');
            } else {
              setActiveTab('notebooklm');
              setIsOneNoteOpen(true);
            }
          } else if (ctx === 'gemini') {
            setIsOneNoteOpen(false);
            setActiveTab('notebooklm');
            setIsGeminiWorkspaceOpen(true);
          } else {
            setIsOneNoteOpen(false);
            setIsGeminiWorkspaceOpen(false);
            setActiveTab(ctx);
          }
        },
        {
          mode: 'full',
          nextTab: ctx === 'onenote' || ctx === 'gemini' ? 'notebooklm' : ctx,
          nextStudioSurface:
            ctx === 'onenote' || ctx === 'gemini' || ctx === 'notebooklm' ? ctx : null,
        }
      );
    },
    [scheduleWindowBlurCommit]
  );

  const removeLinkedArtifactsForTaskIds = useCallback(
    (removedTaskIds: Set<string>) => {
      if (removedTaskIds.size === 0) return;
      const nextSlots = timetableSlotsRef.current.filter((slot) => {
        if (slot.linkedTaskId && removedTaskIds.has(slot.linkedTaskId)) return false;
        if (slot.seriesId && slot.seriesId.startsWith('series-task-')) {
          const idFromSeries = slot.seriesId.slice('series-task-'.length);
          if (removedTaskIds.has(idFromSeries)) return false;
        }
        return true;
      });
      if (nextSlots.length !== timetableSlotsRef.current.length) {
        timetableSlotsRef.current = nextSlots;
        setTimetableSlots(nextSlots);
        safeSetLocalStorage('aether_timetable_v1', JSON.stringify(nextSlots));
      }

      const nextEvents = localCalendarEventsRef.current.filter((ev) => {
        if (ev.linkedTaskId && removedTaskIds.has(ev.linkedTaskId)) {
          if (ev.googleEventId) {
            markGoogleEventHiddenLocally(ev.googleEventId);
          }
          return false;
        }
        return true;
      });
      if (nextEvents.length !== localCalendarEventsRef.current.length) {
        localCalendarEventsRef.current = nextEvents;
        setLocalCalendarEvents(nextEvents);
        safeSetLocalStorage('aether_local_calendar_v1', JSON.stringify(nextEvents));
      }
    },
    []
  );

  // Task actions
  const handleToggleTask = (taskId: string) => {
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const nextTasks = tasksRef.current.map((t) => {
      if (t.id !== taskId) return t;
      const updated = !t.completed;
      logAudit(
        updated ? 'Task Completed' : 'Task Reopened',
        `Status toggled for task "${t.title}"`,
        'task'
      );
      return {
        ...t,
        completed: updated,
        ...(updated && t.repeatDays && t.repeatDays.length > 0
          ? { lastCompletedDateKey: todayKey }
          : {}),
      };
    });
    tasksRef.current = nextTasks;
    setTasks(nextTasks);
    safeSetLocalStorage('aether_tasks', JSON.stringify(nextTasks));
    markSliceDirty('dashboard');
  };

  // One-time startup reconciliation: ensures pre-existing repeating tasks stay mirrored cleanly in Timetable
  const didInitialTaskTimetableSyncRef = useRef(false);
  useEffect(() => {
    if (didInitialTaskTimetableSyncRef.current) return;
    didInitialTaskTimetableSyncRef.current = true;
    const { slots: reconciled, changed } = reconcileAllRepeatingTasksToTimetable(
      tasksRef.current,
      timetableSlotsRef.current
    );
    if (changed) {
      timetableSlotsRef.current = reconciled;
      setTimetableSlots(reconciled);
      safeSetLocalStorage('aether_timetable_v1', JSON.stringify(reconciled));
    }

    const activeTaskIdSet = new Set<string>(tasksRef.current.map((t) => t.id));
    for (const c of dashboardCardsRef.current) {
      if (c.type === 'tasks' && c.isolated && c.tasks) {
        for (const t of c.tasks) activeTaskIdSet.add(t.id);
      }
    }
    const cleanedEvents = localCalendarEventsRef.current.filter((ev) => {
      if (ev.linkedTaskId && !activeTaskIdSet.has(ev.linkedTaskId)) {
        if (ev.googleEventId) markGoogleEventHiddenLocally(ev.googleEventId);
        return false;
      }
      return true;
    });
    if (cleanedEvents.length !== localCalendarEventsRef.current.length) {
      localCalendarEventsRef.current = cleanedEvents;
      setLocalCalendarEvents(cleanedEvents);
      safeSetLocalStorage('aether_local_calendar_v1', JSON.stringify(cleanedEvents));
    }
  }, []);

  const handleAddTask = (
    title: string,
    category: string,
    priority: 'low' | 'medium' | 'high',
    dueAt?: string | null,
    highlighted?: boolean,
    repeatDays?: WeekdayShort[],
    repeatTimes?: Partial<Record<WeekdayShort, string>>
  ) => {
    const newTask: TaskItem = {
      id: `task-${Date.now()}`,
      title,
      category,
      priority,
      completed: false,
      dueDate: dueAt ? 'Timed' : 'No time until completion',
      dueAt: dueAt || null,
      ...(highlighted ? { highlighted: true } : {}),
      ...(repeatDays && repeatDays.length > 0 ? { repeatDays } : {}),
      ...(repeatTimes && Object.keys(repeatTimes).length > 0 ? { repeatTimes } : {}),
    };
    const nextTasks = [newTask, ...tasksRef.current];
    tasksRef.current = nextTasks;
    setTasks(nextTasks);
    safeSetLocalStorage('aether_tasks', JSON.stringify(nextTasks));

    if (newTask.repeatDays && newTask.repeatDays.length > 0) {
      const { slots: syncedSlots, changed } = syncSingleTaskIntoTimetable(
        newTask,
        timetableSlotsRef.current
      );
      if (changed) {
        timetableSlotsRef.current = syncedSlots;
        setTimetableSlots(syncedSlots);
        safeSetLocalStorage('aether_timetable_v1', JSON.stringify(syncedSlots));
      }
    }

    markSliceDirty('dashboard');
    logAudit('Chore Added', `Created new task in category ${category}`, 'task');
  };

  const handleDeleteTask = (taskId: string) => {
    const nextTasks = tasksRef.current.filter((t) => t.id !== taskId);
    tasksRef.current = nextTasks;
    setTasks(nextTasks);
    safeSetLocalStorage('aether_tasks', JSON.stringify(nextTasks));

    const { slots: nextSlots, changed } = removeTaskFromTimetable(
      taskId,
      timetableSlotsRef.current
    );
    if (changed) {
      timetableSlotsRef.current = nextSlots;
      setTimetableSlots(nextSlots);
      safeSetLocalStorage('aether_timetable_v1', JSON.stringify(nextSlots));
    }
    removeLinkedArtifactsForTaskIds(new Set([taskId]));

    markSliceDirty('dashboard');
  };

  const handleUpdateTimetableSlotsImmediate = useCallback(
    (nextSlots: TimetableSlot[]) => {
      timetableSlotsRef.current = nextSlots;
      setTimetableSlots(nextSlots);
      safeSetLocalStorage('aether_timetable_v1', JSON.stringify(nextSlots));
      markSliceDirty('dashboard');
    },
    [markSliceDirty]
  );

  const handleUpdateLocalCalendarEventsImmediate = useCallback(
    (nextEvents: CalendarEventEntry[]) => {
      localCalendarEventsRef.current = nextEvents;
      setLocalCalendarEvents(nextEvents);
      safeSetLocalStorage('aether_local_calendar_v1', JSON.stringify(nextEvents));
      markSliceDirty('dashboard');
    },
    [markSliceDirty]
  );

  const handleUpdateScratchpadNotesImmediate = useCallback(
    (nextNotes: ScratchpadNote[]) => {
      scratchpadNotesRef.current = nextNotes;
      setScratchpadNotes(nextNotes);
      safeSetLocalStorage('aether_scratchpad_notes_v1', JSON.stringify(nextNotes));
      markSliceDirty('dashboard');
    },
    [markSliceDirty]
  );

  const handleUpdateBoardStateImmediate = useCallback(
    (nextBoard: BoardState) => {
      const normalized = normalizeBoardState(nextBoard);
      boardStateRef.current = normalized;
      setBoardState(normalized);
      safeSetLocalStorage(BOARD_STORAGE_KEY, JSON.stringify(normalized));
      markSliceDirty('dashboard');
    },
    [markSliceDirty]
  );

  const handleUpdateDashboardCardsImmediate = useCallback(
    (nextCards: DashboardCardInstance[]) => {
      dashboardCardsRef.current = nextCards;
      setDashboardCards(nextCards);
      safeSetLocalStorage('aether_dashboard_cards_v1', JSON.stringify(nextCards));
      markSliceDirty('dashboard');
    },
    [markSliceDirty]
  );

  const handleReorderTasks = (nextTasks: TaskItem[]) => {
    const nextIds = new Set(nextTasks.map((t) => t.id));
    const removedIds = new Set(
      tasksRef.current.filter((t) => !nextIds.has(t.id)).map((t) => t.id)
    );
    tasksRef.current = nextTasks;
    setTasks(nextTasks);
    safeSetLocalStorage('aether_tasks', JSON.stringify(nextTasks));
    if (removedIds.size > 0) {
      removeLinkedArtifactsForTaskIds(removedIds);
    }
    markSliceDirty('dashboard');
  };

  const handleUpdateTask = (
    taskId: string,
    updates: Partial<Omit<TaskItem, 'id'>>
  ) => {
    const prevTask = tasksRef.current.find((t) => t.id === taskId);
    let updatedTask: TaskItem | undefined;
    const nextTasks = tasksRef.current.map((t) => {
      if (t.id !== taskId) return t;
      updatedTask = { ...t, ...updates };
      return updatedTask;
    });
    tasksRef.current = nextTasks;
    setTasks(nextTasks);
    safeSetLocalStorage('aether_tasks', JSON.stringify(nextTasks));

    if (updatedTask) {
      const touchesRepeatOrMeta =
        'repeatDays' in updates ||
        'repeatTimes' in updates ||
        'title' in updates ||
        'category' in updates ||
        'highlighted' in updates ||
        'dueAt' in updates;
      const hasLinkedSlot = timetableSlotsRef.current.some(
        (s) => s.linkedTaskId === taskId || s.seriesId === `series-task-${taskId}`
      );
      if (
        touchesRepeatOrMeta &&
        (hasLinkedSlot || (updatedTask.repeatDays && updatedTask.repeatDays.length > 0))
      ) {
        const { slots: syncedSlots, changed } = syncSingleTaskIntoTimetable(
          updatedTask,
          timetableSlotsRef.current,
          prevTask?.title
        );
        if (changed) {
          timetableSlotsRef.current = syncedSlots;
          setTimetableSlots(syncedSlots);
          safeSetLocalStorage('aether_timetable_v1', JSON.stringify(syncedSlots));
        }
      }
    }

    markSliceDirty('dashboard');
  };

  const handleAddPlanner = (entry: Omit<PlannerEntry, 'id'>) => {
    const nextEntry: PlannerEntry = {
      ...entry,
      id: `plan-${Date.now()}`,
    };
    setPlanners((prev) => [nextEntry, ...prev]);
    logAudit('Study Plan Added', `Added planner "${entry.title}"`, 'task');
  };

  const handleUpdatePlanner = (
    id: string,
    updates: Partial<Omit<PlannerEntry, 'id'>>
  ) => {
    setPlanners((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...updates } : p))
    );
  };

  const handleUpdatePlannerProgress = (id: string, progress: number) => {
    setPlanners((prev) =>
      prev.map((p) => (p.id === id ? { ...p, progress } : p))
    );
  };

  const handleDeletePlanner = (id: string) => {
    setPlanners((prev) => prev.filter((p) => p.id !== id));
  };

  const handleReorderPlanners = (nextPlanners: PlannerEntry[]) => {
    setPlanners(nextPlanners);
  };

  // Periodic & foreground sweep to clear payload of NotebookLM sources inactive for > 14 days (keeps cards for reupload)
  const runExpiredSourceSweep = useCallback(() => {
    const current = workspacesRef.current;
    if (!current || current.length === 0) return;
    const { workspaces: cleaned, changed, removed } = pruneExpiredWorkspaceSources(current);
    if (!changed) return;
    setWorkspaces(cleaned);
    if (removed.length > 0) {
      setExpiredSourcesNotice((prev) => {
        const existing = new Set(prev.map((r) => `${r.workspaceId}:${r.sourceId}`));
        const fresh = removed.filter((r) => !existing.has(`${r.workspaceId}:${r.sourceId}`));
        return [...fresh, ...prev].slice(0, 20);
      });
      logAudit(
        'Expired Sources Archived',
        `Auto-cleared stored data for ${removed.length} Aether Studio source${
          removed.length === 1 ? '' : 's'
        } inactive for over 14 days`,
        'source'
      );
    }
  }, [logAudit]);

  useEffect(() => {
    const interval = setInterval(runExpiredSourceSweep, 60_000);
    const handleResumeCheck = () => {
      if (document.visibilityState === 'visible') {
        runExpiredSourceSweep();
      }
    };
    window.addEventListener('focus', handleResumeCheck);
    document.addEventListener('visibilitychange', handleResumeCheck);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleResumeCheck);
      document.removeEventListener('visibilitychange', handleResumeCheck);
    };
  }, [runExpiredSourceSweep]);

  const prevArchivingDisabledRef = useRef(disableSourceArchiving);
  useEffect(() => {
    const wasDisabled = prevArchivingDisabledRef.current;
    prevArchivingDisabledRef.current = disableSourceArchiving;
    if (wasDisabled && !disableSourceArchiving) {
      runExpiredSourceSweep();
    }
  }, [disableSourceArchiving, runExpiredSourceSweep]);

  const handleDismissExpiredNotice = useCallback((workspaceId?: string) => {
    if (!workspaceId) {
      setExpiredSourcesNotice([]);
      return;
    }
    setExpiredSourcesNotice((prev) => prev.filter((item) => item.workspaceId !== workspaceId));
  }, []);

  // Source actions (synchronized to active workspace)
  const handleToggleSource = useCallback(
    (id: string) => {
      const targetId = activeWorkspace?.id || activeWorkspaceId;
      const now = Date.now();
      setWorkspaces((prev) =>
        prev.map((w) =>
          w.id === targetId
            ? {
                ...w,
                updatedAt: 'Just now',
                sources: w.sources.map((s) =>
                  s.id === id && !s.isExpired
                    ? { ...s, selected: !s.selected, lastInteractedAt: now }
                    : s
                ),
              }
            : w
        )
      );
    },
    [activeWorkspace?.id, activeWorkspaceId]
  );

  const handleTouchSources = useCallback(
    (sourceIds: string[]) => {
      if (!Array.isArray(sourceIds) || sourceIds.length === 0) return;
      const idSet = new Set(sourceIds);
      const targetId = activeWorkspace?.id || activeWorkspaceId;
      const now = Date.now();
      setWorkspaces((prev) => {
        let anyUpdated = false;
        const next = prev.map((w) => {
          if (w.id !== targetId) return w;
          let wsUpdated = false;
          const nextSources = w.sources.map((s) => {
            if (!idSet.has(s.id) || s.isExpired) return s;
            const prevAt = s.lastInteractedAt || 0;
            if (prevAt > 0 && now - prevAt < SOURCE_TOUCH_DEBOUNCE_MS) {
              return s;
            }
            wsUpdated = true;
            anyUpdated = true;
            return { ...s, lastInteractedAt: now };
          });
          return wsUpdated ? { ...w, sources: nextSources } : w;
        });
        return anyUpdated ? next : prev;
      });
    },
    [activeWorkspace?.id, activeWorkspaceId]
  );

  const handleReuploadSource = useCallback(
    (id: string, restored: Omit<NotebookSource, 'id' | 'dateAdded'>) => {
      const targetId = activeWorkspace?.id || activeWorkspaceId;
      const now = Date.now();
      if (restored.dataUrl) {
        void putSourceBinary(id, restored.dataUrl);
      }
      setWorkspaces((prev) =>
        prev.map((w) =>
          w.id === targetId
            ? {
                ...w,
                updatedAt: 'Just now',
                sources: w.sources.map((s) =>
                  s.id === id
                    ? {
                        ...s,
                        ...restored,
                        id: s.id,
                        dateAdded: 'Just now',
                        lastInteractedAt: now,
                        isExpired: false,
                        expiredAt: undefined,
                        expiredReason: undefined,
                        selected: true,
                      }
                    : s
                ),
              }
            : w
        )
      );
      setExpiredSourcesNotice((prev) =>
        prev.filter((item) => !(item.workspaceId === targetId && item.sourceId === id))
      );
      logAudit(
        'Source Reuploaded',
        `Reuploaded "${restored.title}" (${restored.words} words)`,
        'source'
      );
    },
    [activeWorkspace?.id, activeWorkspaceId, logAudit]
  );

  const handleAddSource = useCallback(
    (sourceData: Omit<NotebookSource, 'id' | 'dateAdded'>): string => {
      const targetId = activeWorkspace?.id || activeWorkspaceId;
      const now = Date.now();
      const newSource: NotebookSource = {
        ...sourceData,
        id: `src-${now}-${Math.random().toString(36).slice(2, 6)}`,
        dateAdded: 'Just now',
        lastInteractedAt: sourceData.lastInteractedAt ?? now,
        isExpired: false,
      };
      if (newSource.dataUrl) {
        void putSourceBinary(newSource.id, newSource.dataUrl);
      }
      setWorkspaces((prev) =>
        prev.map((w) =>
          w.id === targetId
            ? {
                ...w,
                updatedAt: 'Just now',
                sources: [newSource, ...w.sources],
              }
            : w
        )
      );
      logAudit('Source Indexed', `Added "${newSource.title}" (${newSource.words} words)`, 'source');
      return newSource.id;
    },
    [activeWorkspace?.id, activeWorkspaceId, logAudit]
  );

  const handlePatchSource = useCallback(
    (id: string, patch: Partial<NotebookSource>) => {
      const targetId = activeWorkspace?.id || activeWorkspaceId;
      if (patch.dataUrl) {
        void putSourceBinary(id, patch.dataUrl);
      }
      setWorkspaces((prev) =>
        prev.map((w) =>
          w.id === targetId
            ? {
                ...w,
                sources: w.sources.map((s) => (s.id === id ? { ...s, ...patch } : s)),
              }
            : w
        )
      );
    },
    [activeWorkspace?.id, activeWorkspaceId]
  );

  const handleDeleteSource = useCallback(
    (id: string, permanent: boolean = false) => {
      const targetId = activeWorkspace?.id || activeWorkspaceId;
      const s = sources.find((item) => item.id === id);
      const shouldSoftDelete = Boolean(s && !s.isExpired && !permanent);
      const now = Date.now();
      void deleteSourceBinary(id);

      setWorkspaces((prev) =>
        prev.map((w) =>
          w.id === targetId
            ? {
                ...w,
                updatedAt: 'Just now',
                sources: shouldSoftDelete
                  ? w.sources.map((item) =>
                      item.id === id
                        ? {
                            ...item,
                            isExpired: true,
                            expiredAt: now,
                            expiredReason: 'manual',
                            selected: false,
                            dataUrl: undefined,
                            fullContent: '',
                            excerpt: MANUAL_DELETED_SOURCE_EXCERPT,
                          }
                        : item
                    )
                  : w.sources.filter((item) => item.id !== id),
              }
            : w
        )
      );

      if (!shouldSoftDelete) {
        setExpiredSourcesNotice((prev) =>
          prev.filter((item) => !(item.workspaceId === targetId && item.sourceId === id))
        );
      }

      if (s) {
        if (shouldSoftDelete) {
          logAudit(
            'Source Deleted',
            `Cleared stored content for "${s.title}" (card kept for reupload)`,
            'source'
          );
        } else {
          logAudit('Source Card Removed', `Permanently removed source "${s.title}"`, 'source');
        }
      }
    },
    [activeWorkspace?.id, activeWorkspaceId, sources, logAudit]
  );

  // Synchronized OneNote & Gemini handlers for active (or explicitly scoped) workspace
  const handleUpdateActiveNotebooks = useCallback(
    (updated: OneNoteNotebook[], targetWorkspaceId?: string) => {
      const targetId = targetWorkspaceId || activeWorkspace?.id || activeWorkspaceIdRef.current;
      if (!targetId) return;
      const ws = workspacesRef.current.find((w) => w.id === targetId);
      markWorkspaceDirty(targetId);
      setWorkspaces((prev) =>
        prev.map((w) =>
          w.id === targetId
            ? {
                ...w,
                updatedAt: 'Just now',
                notebooks: updated,
              }
            : w
        )
      );
      if (oneNoteAuditTimerRef.current) clearTimeout(oneNoteAuditTimerRef.current);
      oneNoteAuditTimerRef.current = setTimeout(() => {
        const nbCount = updated.length;
        const pageCount = updated.reduce(
          (sum, nb) => sum + nb.sections.reduce((sSum, sec) => sSum + sec.pages.length, 0),
          0
        );
        logAudit(
          'Aether-Note Canvas Updated',
          `Edited notes across ${nbCount} notebook${nbCount !== 1 ? 's' : ''} (${pageCount} page${pageCount !== 1 ? 's' : ''})`,
          'note',
          {
            workspaceId: targetId,
            workspaceName: ws?.name,
            folderName: ws?.folder,
            targetContext: 'onenote',
          }
        );
      }, 2200);
    },
    [activeWorkspace?.id, logAudit, markWorkspaceDirty]
  );

  const handleUpdateActiveConversations = useCallback(
    (updated: GeminiConversation[]) => {
      const targetId = activeWorkspace?.id || activeWorkspaceId;
      const ws = workspacesRef.current.find((w) => w.id === targetId);
      const prevMsgs = (ws?.conversations || []).reduce((s, c) => s + (c.messages?.length || 0), 0);
      const nextMsgs = updated.reduce((s, c) => s + (c.messages?.length || 0), 0);
      setWorkspaces((prev) =>
        prev.map((w) =>
          w.id === targetId
            ? {
                ...w,
                updatedAt: 'Just now',
                conversations: updated,
              }
            : w
        )
      );
      if (nextMsgs > prevMsgs) {
        const latestConv = updated.find((c) => (c.messages?.length || 0) > 0) || updated[0];
        const lastMsg = latestConv?.messages?.[latestConv.messages.length - 1];
        if (lastMsg) {
          logAudit(
            lastMsg.role === 'user' ? 'Gemini Workspace Prompt' : 'Gemini Workspace Reply',
            `${lastMsg.role === 'user' ? 'Sent prompt' : 'Generated reply'} in "${latestConv?.title || 'Gemini Dialog'}": ${lastMsg.content.slice(0, 90)}${lastMsg.content.length > 90 ? '…' : ''}`,
            'ai',
            {
              workspaceId: targetId,
              workspaceName: ws?.name,
              folderName: ws?.folder,
              targetContext: 'gemini',
            }
          );
        }
      }
    },
    [activeWorkspace?.id, activeWorkspaceId, logAudit]
  );

  const handleUpdateActiveChatMessages = useCallback(
    (updated: any[]) => {
      const targetId = activeWorkspace?.id || activeWorkspaceId;
      const ws = workspacesRef.current.find((w) => w.id === targetId);
      const prevCount = ws?.chatMessages?.length || 0;
      setWorkspaces((prev) =>
        prev.map((w) =>
          w.id === targetId
            ? {
                ...w,
                updatedAt: 'Just now',
                chatMessages: updated,
              }
            : w
        )
      );
      if (updated.length > prevCount) {
        const latest = updated[updated.length - 1];
        if (latest?.content) {
          logAudit(
            latest.role === 'user' ? 'Aether Studio Prompt Sent' : 'Aether Studio Grounded Synthesis',
            `${latest.role === 'user' ? 'Asked' : 'Synthesized'} (${ws?.sources?.filter((s) => s.selected).length || 0} active sources): ${String(latest.content).slice(0, 90)}${String(latest.content).length > 90 ? '…' : ''}`,
            'ai',
            {
              workspaceId: targetId,
              workspaceName: ws?.name,
              folderName: ws?.folder,
              targetContext: 'notebooklm',
            }
          );
        }
      }
    },
    [activeWorkspace?.id, activeWorkspaceId, logAudit]
  );

  const handleUpdateActiveFloatingMessages = useCallback(
    (
      updater: FloatingChatMessage[] | ((prev: FloatingChatMessage[]) => FloatingChatMessage[]),
      targetWorkspaceId?: string
    ) => {
      const wsId = targetWorkspaceId || eclipseScopeKeyRef.current || '__general__';
      setFloatingChatByWorkspace((prev) => {
        const existing =
          Array.isArray(prev[wsId]) && prev[wsId].length > 0
            ? prev[wsId]
            : DEFAULT_FLOATING_MESSAGES;
        const nextMsgs = typeof updater === 'function' ? updater(existing) : updater;
        return {
          ...prev,
          [wsId]: nextMsgs.length > 0 ? nextMsgs : DEFAULT_FLOATING_MESSAGES,
        };
      });
    },
    []
  );

  const handleUpdateWorkspace = useCallback((workspaceId: string, updates: Partial<Workspace>) => {
    setWorkspaces((prev) =>
      prev.map((w) => (w.id === workspaceId ? { ...w, ...updates, updatedAt: 'Just now' } : w))
    );
    logAudit('Workspace Updated', `Modified settings for workspace`, 'system');
  }, []);

  // Close workspace tab (saved in Library, not deleted — never auto-opens another workspace)
  const handleCloseWorkspace = useCallback((workspaceId: string) => {
    const currentList = workspacesRef.current;
    const closingWs = currentList.find((w) => w.id === workspaceId);
    if (closingWs?.mode !== 'onenote-only' && closingWs?.mode !== 'ide-only') {
      patchWorkspaceViewMemory(workspaceId, { activeSurface: 'notebooklm' });
    }

    setWorkspaces((prev) =>
      prev.map((w) => (w.id === workspaceId ? { ...w, isClosed: true } : w))
    );

    if (activeWorkspaceIdRef.current === workspaceId) {
      // Persist cleared active workspace immediately so reloads never reopen a closed tab
      lastSavedActiveWsIdRef.current = '';
      safeSetLocalStorage('aether_active_workspace_v2', '');

      if (isWorkspaceSelectorOpenRef.current) {
        // Defer background workspace teardown & Dashboard mount until Studio closes or switches
        // so card removal & Studio blur stay completely hitch-free.
        pendingClosedActiveWsIdRef.current = workspaceId;
      } else {
        pendingClosedActiveWsIdRef.current = null;
        setActiveWorkspaceId('');
        setIsOneNoteOpen(false);
        setIsGeminiWorkspaceOpen(false);
        if (activeTabRef.current === 'notebooklm') {
          setActiveTab('dashboard');
        }
      }
    }
    logAudit('Workspace Closed', `Closed workspace tab (saved in Library)`, 'system');
  }, [logAudit]);

  const handleReorderWorkspaces = useCallback((reorderedOpen: Workspace[]) => {
    setWorkspaces((prev) => {
      const closed = prev.filter((w) => w.isClosed);
      return [...reorderedOpen, ...closed];
    });
  }, []);

  // Reorder workspace & asset cards inside any Library folder while preserving all other folders and closed workspaces
  const handleReorderLibraryCards = useCallback((reorderedSubset: LibraryItem[]) => {
    if (reorderedSubset.length < 2) return;

    const orderedWsIds = reorderedSubset
      .map((item) => item.workspaceId)
      .filter((id): id is string => Boolean(id));

    if (orderedWsIds.length >= 2) {
      const wsIdSet = new Set(orderedWsIds);
      setWorkspaces((prev) => {
        const byId = new Map(prev.map((w) => [w.id, w]));
        const orderedExisting = orderedWsIds
          .map((id) => byId.get(id))
          .filter((w): w is Workspace => Boolean(w));
        if (orderedExisting.length < 2) return prev;
        let cursor = 0;
        return prev.map((ws) => (wsIdSet.has(ws.id) ? orderedExisting[cursor++] : ws));
      });
    }

    const orderedItemIds = reorderedSubset.map((it) => it.id);
    const itemIdSet = new Set(orderedItemIds);
    setLibraryItems((prev) => {
      const byId = new Map(prev.map((it) => [it.id, it]));
      const nextBase = [...prev];
      // Ensure synthesized workspace items have canonical libraryItems slots so mixed ordering persists
      reorderedSubset.forEach((it) => {
        if (!byId.has(it.id)) {
          byId.set(it.id, it);
          nextBase.push(it);
        }
      });
      const orderedEntries = orderedItemIds
        .map((id) => byId.get(id))
        .filter((it): it is LibraryItem => Boolean(it));
      let cursor = 0;
      return nextBase.map((it) => (itemIdSet.has(it.id) ? orderedEntries[cursor++] : it));
    });
  }, []);

  // Permanently delete workspace from Library
  const handleDeleteWorkspacePermanently = useCallback((workspaceId: string) => {
    markWorkspaceDeleted(workspaceId);
    removeWorkspaceViewMemory(workspaceId);
    const activeUid = firebaseUserRef.current?.uid || auth.currentUser?.uid;
    if (activeUid) {
      const prevSynced = getPreviouslySyncedWsIds(activeUid);
      if (prevSynced.delete(workspaceId)) {
        savePreviouslySyncedWsIds(activeUid, prevSynced);
      }
    }
    setWorkspaces((prev) => prev.filter((w) => w.id !== workspaceId));
    if (activeWorkspaceIdRef.current === workspaceId) {
      pendingClosedActiveWsIdRef.current = null;
      setActiveWorkspaceId('');
      setIsOneNoteOpen(false);
      setIsGeminiWorkspaceOpen(false);
      if (activeTabRef.current === 'notebooklm') {
        setActiveTab('dashboard');
      }
    }
    setLibraryItems((prev) => prev.filter((it) => it.workspaceId !== workspaceId));
    setFloatingChatByWorkspace((prev) => {
      if (!(workspaceId in prev)) return prev;
      const next = { ...prev };
      delete next[workspaceId];
      return next;
    });
    logAudit('Workspace Deleted', `Permanently deleted workspace from Library`, 'system');
  }, [markWorkspaceDeleted, logAudit]);

  // Remove workspace from folder (moves back to Assorted Workspaces)
  const handleRemoveWorkspaceFromFolder = useCallback((workspaceId: string) => {
    setWorkspaces((prev) =>
      prev.map((w) =>
        w.id === workspaceId ? { ...w, folder: 'Assorted Workspaces', updatedAt: 'Just now' } : w
      )
    );
    setLibraryItems((prev) =>
      prev.map((it) =>
        it.workspaceId === workspaceId ? { ...it, folder: 'Assorted Workspaces', updatedAt: 'Just now' } : it
      )
    );
    logAudit('Workspace Moved', `Moved workspace back to Assorted Workspaces`, 'system');
  }, []);

  // Delete folder (and any nested branch subfolders) permanently from Library
  const handleDeleteFolder = useCallback((folderName: string) => {
    if (!folderName || folderName === 'Assorted Workspaces' || folderName === 'Starred') return;
    const prefix = `${folderName} / `;
    const parts = folderName.split(' / ');
    const fallbackFolder = parts.length > 1 ? parts.slice(0, -1).join(' / ') : 'Assorted Workspaces';
    const isMatch = (f?: string) => Boolean(f && (f === folderName || f.startsWith(prefix)));

    setFolders((prev) => prev.filter((f) => !isMatch(f)));
    setWorkspaces((prev) =>
      prev.map((w) => (isMatch(w.folder) ? { ...w, folder: fallbackFolder, updatedAt: 'Just now' } : w))
    );
    setLibraryItems((prev) =>
      prev.map((it) => (isMatch(it.folder) ? { ...it, folder: fallbackFolder, updatedAt: 'Just now' } : it))
    );
    logAudit('Folder Deleted', `Deleted folder "${folderName}"`, 'system');
  }, []);

  // Rename or re-parent a folder (cascades cleanly to all nested branch subfolders, workspaces & library items)
  const handleRenameFolder = useCallback(
    (oldFolderPath: string, nextLeafName: string, nextParentPath?: string): string | null => {
      const trimmedLeaf = nextLeafName.trim().replace(/\s*\/\s*/g, ' - ');
      if (!trimmedLeaf || !oldFolderPath || oldFolderPath === 'Assorted Workspaces' || oldFolderPath === 'Starred') {
        return null;
      }

      const oldParts = oldFolderPath.split(' / ');
      const defaultParent = oldParts.length > 1 ? oldParts.slice(0, -1).join(' / ') : '';
      const resolvedParent = nextParentPath !== undefined ? nextParentPath.trim() : defaultParent;

      // Prevent moving a folder inside itself or its own descendant branch
      if (
        resolvedParent &&
        (resolvedParent === oldFolderPath ||
          resolvedParent.startsWith(`${oldFolderPath} / `) ||
          resolvedParent === 'Starred' ||
          resolvedParent === 'Assorted Workspaces')
      ) {
        return null;
      }

      const newFolderPath = resolvedParent ? `${resolvedParent} / ${trimmedLeaf}` : trimmedLeaf;
      if (newFolderPath === 'Assorted Workspaces' || newFolderPath === 'Starred') {
        return null;
      }
      if (newFolderPath === oldFolderPath) {
        return newFolderPath;
      }
      if (foldersRef.current.some((f) => f.toLowerCase() === newFolderPath.toLowerCase())) {
        return null;
      }

      const oldPrefix = `${oldFolderPath} / `;
      const remapPath = (p?: string): string => {
        if (!p) return 'Assorted Workspaces';
        if (p === oldFolderPath) return newFolderPath;
        if (p.startsWith(oldPrefix)) return `${newFolderPath} / ${p.slice(oldPrefix.length)}`;
        return p;
      };

      setFolders((prev) => {
        const mapped = prev.map((f) => remapPath(f));
        return Array.from(new Set(mapped));
      });
      setWorkspaces((prev) =>
        prev.map((w) =>
          w.folder === oldFolderPath || w.folder.startsWith(oldPrefix)
            ? { ...w, folder: remapPath(w.folder), updatedAt: 'Just now' }
            : w
        )
      );
      setLibraryItems((prev) =>
        prev.map((it) =>
          it.folder === oldFolderPath || it.folder.startsWith(oldPrefix)
            ? { ...it, folder: remapPath(it.folder), updatedAt: 'Just now' }
            : it
        )
      );
      logAudit('Folder Edited', `Renamed folder "${oldFolderPath}" to "${newFolderPath}"`, 'system');
      return newFolderPath;
    },
    []
  );

  // Workspace management & switching (preserves each workspace's active surface when already open in Studio;
  // workspaces not open in Studio always launch cleanly from the main Aether-Workspace view)
  const handleSelectWorkspace = useCallback((workspaceId: string) => {
    const outgoingId = activeWorkspaceIdRef.current;
    const outgoingWs = outgoingId
      ? workspacesRef.current.find((w) => w.id === outgoingId)
      : undefined;
    if (
      outgoingId &&
      outgoingId !== workspaceId &&
      outgoingWs &&
      !outgoingWs.isClosed &&
      outgoingWs.mode !== 'onenote-only' &&
      outgoingWs.mode !== 'ide-only' &&
      activeTabRef.current === 'notebooklm'
    ) {
      const outgoingSurface: 'notebooklm' | 'onenote' | 'gemini' = isOneNoteOpenRef.current
        ? 'onenote'
        : isGeminiOpenRef.current
        ? 'gemini'
        : 'notebooklm';
      patchWorkspaceViewMemory(outgoingId, { activeSurface: outgoingSurface });
    }

    // Only mutate workspace document in Firestore when reopening a closed workspace;
    // switching between already-open workspaces is session-local navigation and must not overwrite cloud state across sessions.
    const targetWs = workspacesRef.current.find((w) => w.id === workspaceId);
    const wasNotOpenInStudio = !targetWs || Boolean(targetWs.isClosed);
    const savedSurface: 'notebooklm' | 'onenote' | 'gemini' =
      targetWs?.mode === 'onenote-only'
        ? 'onenote'
        : targetWs?.mode === 'ide-only'
        ? 'notebooklm'
        : wasNotOpenInStudio
        ? 'notebooklm'
        : getWorkspaceViewMemory(workspaceId).activeSurface || 'notebooklm';

    if (wasNotOpenInStudio && targetWs?.mode !== 'onenote-only' && targetWs?.mode !== 'ide-only') {
      patchWorkspaceViewMemory(workspaceId, { activeSurface: 'notebooklm' });
    }
    scheduleWorkspaceViewMemoryFlush();

    if (
      !wasNotOpenInStudio &&
      outgoingId === workspaceId &&
      activeTabRef.current === 'notebooklm'
    ) {
      setIsWorkspaceSelectorOpen(false);
      return;
    }

    pendingClosedActiveWsIdRef.current = null;
    setSurfaceTransitionMode('frost');
    setIsWorkspaceSelectorOpen(false);
    // Smoothly fade out the outgoing stage first, commit heavy workspace switch invisibly behind hold, then glide in cleanly
    scheduleWindowBlurCommit(
      () => {
        setWorkspaces((prev) => {
          const target = prev.find((w) => w.id === workspaceId);
          if (!target || !target.isClosed) return prev;
          return prev.map((w) =>
            w.id === workspaceId
              ? { ...w, isClosed: false, lastOpenedAt: 'Just now', updatedAt: 'Just now' }
              : w
          );
        });
        setActiveWorkspaceId(workspaceId);
        setActiveTab('notebooklm');
        setIsWorkspaceSelectorOpen(false);

        if (targetWs?.mode === 'onenote-only' || targetWs?.mode === 'ide-only') {
          setIsOneNoteOpen(false);
          setIsGeminiWorkspaceOpen(false);
        } else {
          setIsOneNoteOpen(savedSurface === 'onenote');
          setIsGeminiWorkspaceOpen(savedSurface === 'gemini');
        }
      },
      {
        mode: 'full',
        nextTab: 'notebooklm',
        nextStudioSurface: savedSurface,
        timingPreset: 'workspace-open',
      }
    );
  }, [scheduleWindowBlurCommit]);

  const handleOpenFolderInLibrary = useCallback(
    (folderName: string) => {
      setSurfaceTransitionMode('frost');
      scheduleWindowBlurCommit(
        () => {
          setLibraryFolderSignal({ folder: folderName || 'all', nonce: Date.now() });
          setIsOneNoteOpen(false);
          setIsGeminiWorkspaceOpen(false);
          setIsWorkspaceSelectorOpen(false);
          setActiveTab('library');
        },
        { mode: 'full', nextTab: 'library', nextStudioSurface: null }
      );
    },
    [scheduleWindowBlurCommit]
  );

  const handleCreateNewWorkspace = useCallback(
    (
      targetFolder = 'Assorted Workspaces',
      customName?: string,
      customDesc?: string,
      mode: 'full' | 'onenote-only' | 'ide-only' = 'full'
    ) => {
      const nowTs = Date.now();
      const newId = `ws-${nowTs}`;
      const count = workspaces.length + 1;
      const isOneNoteOnly = mode === 'onenote-only';
      const isIdeOnly = mode === 'ide-only';
      const isStarredTarget = targetFolder === 'Starred';
      const resolvedFolder = isStarredTarget ? 'Assorted Workspaces' : targetFolder;
      const resolvedName =
        customName ||
        (isOneNoteOnly
          ? `Aether-Note Notebook ${count}`
          : isIdeOnly
          ? `Aether IDE ${count}`
          : `Assorted Workspace ${count}`);
      const starterBlocks: Workspace['notebooks'][number]['sections'][number]['pages'][number]['blocks'] = isIdeOnly
        ? [
            {
              id: `b-ide-${nowTs}`,
              type: 'code' as const,
              language: 'python',
              content: `# ${resolvedName}\n# Edits here sync live with Aether-Note code blocks across your workspace.\n\ndef main():\n    print("Hello from ${resolvedName}!")\n\nif __name__ == "__main__":\n    main()\n`,
            },
          ]
        : [
            { id: `b-${nowTs}`, type: 'paragraph', content: '' },
          ];
      const newWs: Workspace = {
        id: newId,
        name: resolvedName,
        description:
          customDesc ||
          (isOneNoteOnly
            ? 'Standalone multi-tab Aether-Note notebook workspace with rich block editing.'
            : isIdeOnly
            ? 'Standalone Aether Liquid Glass VS Code workspace with integrated PTY terminal and live note code sync.'
            : 'Synchronized workspace with exclusive Aether Studio sources, Aether-Note canvas, and Gemini AI.'),
        folder: resolvedFolder,
        mode,
        starred: isStarredTarget,
        createdAt: 'Just now',
        updatedAt: 'Just now',
        lastOpenedAt: 'Just now',
        isClosed: false,
        color: isIdeOnly ? '#38bdf8' : activePalette.primary,
        sources: [],
        notebooks: [
          {
            id: `nb-${nowTs}`,
            title: isIdeOnly ? 'IDE Synced Files' : 'Notebook 1',
            description: isOneNoteOnly
              ? 'Standalone multi-tab notebook'
              : isIdeOnly
              ? 'Live code blocks synced with Aether IDE'
              : 'Dedicated notebook for this workspace',
            sections: [
              {
                id: `sec-${nowTs}`,
                title: isIdeOnly ? '01. Workspace' : '01. Notes',
                color: isIdeOnly ? '#38bdf8' : activePalette.primary,
                pages: [
                  {
                    id: `p-${nowTs}`,
                    title: isIdeOnly ? 'main' : 'Untitled Page',
                    updatedAt: 'Just now',
                    blocks: starterBlocks,
                  },
                ],
              },
            ],
          },
        ],
        conversations: [],
      };

      const outgoingId = activeWorkspaceIdRef.current;
      const outgoingWs = outgoingId
        ? workspacesRef.current.find((w) => w.id === outgoingId)
        : undefined;
      if (
        outgoingId &&
        outgoingWs &&
        !outgoingWs.isClosed &&
        outgoingWs.mode !== 'onenote-only' &&
        outgoingWs.mode !== 'ide-only' &&
        activeTabRef.current === 'notebooklm'
      ) {
        const outgoingSurface: 'notebooklm' | 'onenote' | 'gemini' = isOneNoteOpenRef.current
          ? 'onenote'
          : isGeminiOpenRef.current
          ? 'gemini'
          : 'notebooklm';
        patchWorkspaceViewMemory(outgoingId, { activeSurface: outgoingSurface });
      }
      if (!isOneNoteOnly && !isIdeOnly) {
        patchWorkspaceViewMemory(newId, { activeSurface: 'notebooklm' });
      }
      scheduleWorkspaceViewMemoryFlush();

      pendingClosedActiveWsIdRef.current = null;
      setSurfaceTransitionMode('frost');
      setIsWorkspaceSelectorOpen(false);
      scheduleWindowBlurCommit(
        () => {
          setWorkspaces((prev) => [newWs, ...prev]);
          setActiveWorkspaceId(newId);
          setIsOneNoteOpen(false);
          setIsGeminiWorkspaceOpen(false);
          setActiveTab('notebooklm');
          setIsWorkspaceSelectorOpen(false);
        },
        {
          mode: 'full',
          nextTab: 'notebooklm',
          nextStudioSurface: isOneNoteOnly ? 'onenote' : 'notebooklm',
          timingPreset: 'workspace-open',
        }
      );
      logAudit(
        isOneNoteOnly ? 'Aether-Note Workspace Created' : 'Workspace Created',
        `Created ${newWs.name} in folder "${targetFolder}"`,
        isOneNoteOnly ? 'note' : 'system',
        {
          workspaceId: newId,
          workspaceName: newWs.name,
          folderName: targetFolder,
          targetContext: isOneNoteOnly ? 'onenote' : 'notebooklm',
        }
      );
    },
    [workspaces.length, activePalette.primary, logAudit, scheduleWindowBlurCommit]
  );

  const handleAssignWorkspaceToFolder = useCallback((workspaceId: string, folder: string) => {
    if (folder === 'Starred') {
      setWorkspaces((prev) =>
        prev.map((w) => (w.id === workspaceId ? { ...w, starred: true, updatedAt: 'Just now' } : w))
      );
      setLibraryItems((prev) =>
        prev.map((it) => (it.workspaceId === workspaceId ? { ...it, star: true } : it))
      );
      logAudit('Workspace Starred', `Added workspace to "Starred"`, 'system');
      return;
    }
    setWorkspaces((prev) =>
      prev.map((w) => (w.id === workspaceId ? { ...w, folder, updatedAt: 'Just now' } : w))
    );
    setLibraryItems((prev) =>
      prev.map((it) => (it.workspaceId === workspaceId ? { ...it, folder, updatedAt: 'Just now' } : it))
    );
    logAudit('Workspace Moved', `Moved workspace to "${folder}"`, 'system');
  }, []);

  // Folder actions (supports top-level and branch subfolder paths via "Parent / Child")
  const handleAddFolder = useCallback((name: string, parentFolder?: string) => {
    const cleanLeaf = name.trim().replace(/\s*\/\s*/g, ' - ');
    if (!cleanLeaf) return;
    const cleanParent =
      parentFolder && parentFolder !== 'all' && parentFolder !== 'Assorted Workspaces' && parentFolder !== 'Starred'
        ? parentFolder.trim()
        : '';
    const fullPath = cleanParent ? `${cleanParent} / ${cleanLeaf}` : cleanLeaf;
    if (fullPath.toLowerCase() === 'starred' || fullPath.toLowerCase() === 'assorted workspaces') {
      return;
    }
    setFolders((prev) => {
      if (prev.some((f) => f.toLowerCase() === fullPath.toLowerCase())) return prev;
      return [...prev, fullPath];
    });
    logAudit('Folder Created', `Added folder "${fullPath}" to Library`, 'system');
  }, []);

  const handleToggleStar = useCallback((id: string) => {
    const matchedLibraryItem = libraryItemsRef.current.find((i) => i.id === id);
    const derivedWsId =
      id.startsWith('item-ws-')
        ? id.slice('item-ws-'.length)
        : matchedLibraryItem?.workspaceId || (workspacesRef.current.some((w) => w.id === id) ? id : undefined);

    if (derivedWsId) {
      const existingWs = workspacesRef.current.find((w) => w.id === derivedWsId);
      const nextStarred = !Boolean(existingWs?.starred);
      setWorkspaces((prev) =>
        prev.map((w) => (w.id === derivedWsId ? { ...w, starred: nextStarred } : w))
      );
      setLibraryItems((prev) =>
        prev.map((i) =>
          i.id === id || i.workspaceId === derivedWsId ? { ...i, star: nextStarred } : i
        )
      );
      logAudit(
        nextStarred ? 'Workspace Starred' : 'Workspace Unstarred',
        `${nextStarred ? 'Added' : 'Removed'} "${existingWs?.name || 'Workspace'}" ${nextStarred ? 'to' : 'from'} Starred`,
        'system'
      );
      return;
    }

    setLibraryItems((prev) =>
      prev.map((i) => (i.id === id ? { ...i, star: !i.star } : i))
    );
  }, []);

  // Export a single Workspace (project) as a standalone, selective encrypted Aether (.aet) archive
  // - Never leaks the sender's folder hierarchy (imports cleanly as a standalone workspace)
  // - Filters strictly to the 4 user-chosen categories (Gemini chats, Aether Studio chats, sources, Aether-Notes)
  // - Eclipse chats stay strictly private and unsharable
  const handleExportWorkspace = useCallback(
    async (
      workspaceId: string,
      options?: WorkspaceExportOptions & { passphrase?: string }
    ): Promise<{ filename: string; sizeBytes: number } | null> => {
      const ws = workspacesRef.current.find((w) => w.id === workspaceId);
      if (!ws) return null;

      const opts: WorkspaceExportOptions = options ?? {
        includeGeminiChats: true,
        includeNotebookChats: true,
        includeNotebookSources: true,
        includeAetherNotes: true,
      };

      const filteredRawWorkspace: Workspace = {
        ...ws,
        folder: 'Assorted Workspaces',
        conversations: opts.includeGeminiChats ? ws.conversations || [] : [],
        chatMessages: opts.includeNotebookChats ? ws.chatMessages || [] : [],
        sources: opts.includeNotebookSources ? ws.sources || [] : [],
        notebooks: opts.includeAetherNotes ? ws.notebooks || [] : [],
      };
      const hydratedRes = await hydrateWorkspacesWithLocalBinaries([filteredRawWorkspace]);
      const filteredWorkspace = hydratedRes.workspaces[0] || filteredRawWorkspace;

      const matchingLibraryItems = libraryItemsRef.current
        .filter((it) => it.workspaceId === ws.id || it.id === `item-ws-${ws.id}`)
        .map((it) => ({
          ...it,
          folder: 'Assorted Workspaces',
        }));

      const { backup, summary } = buildBackupFile(
        {
          workspaces: [filteredWorkspace],
          activeWorkspaceId: ws.id,
          folders: ['Assorted Workspaces'],
          libraryItems: matchingLibraryItems,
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
            workspaceSeconds:
              liveWorkspaceSecondsRef.current[ws.id] !== undefined
                ? { [ws.id]: liveWorkspaceSecondsRef.current[ws.id] }
                : {},
            workspaceInteractions:
              latestSlicesRef.current.analytics.workspaceInteractions[ws.id] !== undefined
                ? { [ws.id]: latestSlicesRef.current.analytics.workspaceInteractions[ws.id] }
                : {},
            auditLogs: [],
          },
          // Eclipse chats stay strictly unsharable
          floatingChat: {
            messages: [],
          },
          preferences: {},
        },
        'workspace'
      );

      const includedParts: string[] = [];
      if (opts.includeGeminiChats) includedParts.push('Gemini Chats');
      if (opts.includeNotebookChats) includedParts.push('Aether Studio Chats');
      if (opts.includeNotebookSources) includedParts.push('Aether Studio Sources');
      if (opts.includeAetherNotes) includedParts.push('Aether-Notes');

      const res = await downloadScopedBackupAet(backup, `workspace-${ws.name}`, {
        passphrase: options?.passphrase,
      });
      logAudit(
        'Workspace Exported',
        `Exported encrypted .aet workspace "${ws.name}" (${includedParts.join(', ') || 'Metadata only'}${summary.embeddedFileCount ? `, ${summary.embeddedFileCount} embedded file(s)` : ''}${res.passphraseProtected ? ', passphrase-locked' : ''}) to ${res.filename}`,
        'system'
      );
      return res;
    },
    []
  );

  // Export an entire Folder (including all nested branch subfolders, workspaces, docs & assets) as an encrypted Aether (.aet) package
  const handleExportFolder = useCallback(
    async (
      folderName: string,
      options?: { passphrase?: string }
    ): Promise<{ filename: string; sizeBytes: number } | null> => {
      const isStarred = folderName === 'Starred';
      const prefix = `${folderName} / `;
      const matchesFolder = (f?: string) =>
        Boolean(f && (f === folderName || f.startsWith(prefix)));

      const rawFolderWorkspaces = isStarred
        ? workspacesRef.current.filter((w) => Boolean(w.starred))
        : workspacesRef.current.filter((w) => matchesFolder(w.folder || 'Assorted Workspaces'));
      const hydratedFolderRes = await hydrateWorkspacesWithLocalBinaries(rawFolderWorkspaces);
      const folderWorkspaces = hydratedFolderRes.workspaces;

      const wsIds = new Set(folderWorkspaces.map((w) => w.id));
      const folderLibraryItems = isStarred
        ? libraryItemsRef.current.filter((it) => Boolean(it.star) || (it.workspaceId && wsIds.has(it.workspaceId)))
        : libraryItemsRef.current.filter(
            (it) => matchesFolder(it.folder) || (it.workspaceId && wsIds.has(it.workspaceId))
          );

      const exportedFolders = isStarred
        ? Array.from(new Set(['Assorted Workspaces', ...folderWorkspaces.map((w) => w.folder).filter(Boolean)]))
        : Array.from(
            new Set([
              'Assorted Workspaces',
              folderName,
              ...foldersRef.current.filter((f) => matchesFolder(f)),
              ...folderWorkspaces.map((w) => w.folder).filter(Boolean),
            ])
          );

      const wsSeconds: Record<string, number> = {};
      const wsInteractions: Record<string, number> = {};
      for (const ws of folderWorkspaces) {
        if (liveWorkspaceSecondsRef.current[ws.id] !== undefined) {
          wsSeconds[ws.id] = liveWorkspaceSecondsRef.current[ws.id];
        }
        if (latestSlicesRef.current.analytics.workspaceInteractions[ws.id] !== undefined) {
          wsInteractions[ws.id] = latestSlicesRef.current.analytics.workspaceInteractions[ws.id];
        }
      }

      const { backup, summary } = buildBackupFile(
        {
          workspaces: folderWorkspaces,
          activeWorkspaceId: folderWorkspaces[0]?.id || '',
          folders: exportedFolders,
          libraryItems: folderLibraryItems,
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
            workspaceSeconds: wsSeconds,
            workspaceInteractions: wsInteractions,
            auditLogs: [],
          },
          // Eclipse chats remain private and unsharable across folder exports too
          floatingChat: {
            messages: [],
          },
          preferences: {},
        },
        'folder'
      );

      const res = await downloadScopedBackupAet(backup, `folder-${folderName}`, {
        passphrase: options?.passphrase,
      });
      logAudit(
        'Folder Exported',
        `Exported encrypted .aet folder "${folderName}" (${folderWorkspaces.length} workspace(s)${summary.embeddedFileCount ? `, ${summary.embeddedFileCount} embedded file(s)` : ''}) to ${res.filename}`,
        'system'
      );
      return res;
    },
    []
  );

  // Import exported folders & workspaces directly into the Library (preserves dashboard, tasks, preferences & API keys)
  const handleImportLibraryPackage = useCallback(
    async (
      backup: AetherBackupFileV1,
      options?: { targetFolder?: string; conflictMode?: 'merge' | 'duplicate' }
    ): Promise<{ ok: boolean; importedWorkspaces: number; importedFolders: number; error?: string }> => {
      try {
        const incoming = backup.data;
        const conflictMode = options?.conflictMode || 'merge';
        const targetFolder = options?.targetFolder?.trim() || '';
        const existingIds = new Set(workspacesRef.current.map((w) => w.id));

        const incomingCustomFoldersRaw = incoming.folders.filter(
          (f) => f && f !== 'Assorted Workspaces' && f !== 'Starred'
        );
        const isStandaloneWorkspacePkg =
          backup.exportScope === 'workspace' ||
          (incoming.workspaces.length === 1 && incomingCustomFoldersRaw.length === 0);

        const idMap = new Map<string, string>();
        const preparedWorkspaces: Workspace[] = incoming.workspaces.map((ws, idx) => {
          let nextId = ws.id;
          let nextName = ws.name;
          if (conflictMode === 'duplicate' && existingIds.has(ws.id)) {
            nextId = `ws-imp-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
            nextName = `${ws.name} (Imported)`;
          }
          idMap.set(ws.id, nextId);
          const resolvedFolder = isStandaloneWorkspacePkg
            ? targetFolder || 'Assorted Workspaces'
            : targetFolder
            ? ws.folder && ws.folder !== 'Assorted Workspaces' && ws.folder !== 'Starred'
              ? `${targetFolder} / ${ws.folder}`
              : targetFolder
            : ws.folder || 'Assorted Workspaces';
          return {
            ...ws,
            id: nextId,
            name: nextName,
            folder: resolvedFolder,
          };
        });

        const mappedFolders = isStandaloneWorkspacePkg
          ? targetFolder
            ? [targetFolder]
            : []
          : incomingCustomFoldersRaw.map((f) => (targetFolder ? `${targetFolder} / ${f}` : f));
        const importedFolderSet = new Set<string>([
          ...mappedFolders,
          ...(isStandaloneWorkspacePkg
            ? []
            : preparedWorkspaces
                .map((w) => w.folder)
                .filter((f): f is string => Boolean(f && f !== 'Assorted Workspaces' && f !== 'Starred'))),
        ]);

        const nextWorkspaces = mergeById(workspacesRef.current, preparedWorkspaces);
        const nextFolders = Array.from(
          new Set([
            'Assorted Workspaces',
            ...foldersRef.current,
            ...Array.from(importedFolderSet),
          ])
        );

        const preparedLibraryItems: LibraryItem[] = incoming.libraryItems.map((it, idx) => {
          const remappedWsId = it.workspaceId ? idMap.get(it.workspaceId) || it.workspaceId : undefined;
          const remappedId =
            remappedWsId && remappedWsId !== it.workspaceId
              ? `item-ws-${remappedWsId}`
              : it.id || `item-imp-${Date.now()}-${idx}`;
          const resolvedFolder = isStandaloneWorkspacePkg
            ? targetFolder || 'Assorted Workspaces'
            : targetFolder
            ? it.folder && it.folder !== 'Assorted Workspaces' && it.folder !== 'Starred'
              ? `${targetFolder} / ${it.folder}`
              : targetFolder
            : it.folder || 'Assorted Workspaces';
          return {
            ...it,
            id: remappedId,
            workspaceId: remappedWsId,
            folder: resolvedFolder,
          };
        });
        // Ensure every imported workspace has a Library card entry
        for (const ws of preparedWorkspaces) {
          const exists = preparedLibraryItems.some(
            (i) => i.workspaceId === ws.id || i.id === `item-ws-${ws.id}`
          );
          if (!exists) {
            preparedLibraryItems.push({
              id: `item-ws-${ws.id}`,
              title: ws.name,
              type: 'workspace',
              folder: ws.folder || 'Assorted Workspaces',
              updatedAt: ws.updatedAt || 'Just now',
              tags: ['Workspace', 'Imported'],
              description:
                ws.description || 'Synchronized Aether Studio, Aether-Note & Gemini research suite.',
              star: Boolean(ws.starred),
              workspaceId: ws.id,
            });
          }
        }
        const nextLibrary = mergeById(libraryItemsRef.current, preparedLibraryItems);

        // Eclipse chats stay unsharable — never import them from standalone workspace exports
        const remappedFloatingByWs: Record<string, FloatingChatMessage[]> = {};
        if (!isStandaloneWorkspacePkg && incoming.floatingChat?.byWorkspace) {
          for (const [oldWsId, msgs] of Object.entries(incoming.floatingChat.byWorkspace)) {
            const mappedId = idMap.get(oldWsId) || oldWsId;
            if (Array.isArray(msgs) && msgs.length > 0) {
              remappedFloatingByWs[mappedId] = msgs;
            }
          }
        }
        const nextFloatingByWs =
          Object.keys(remappedFloatingByWs).length > 0
            ? mergeFloatingChatByWorkspace(
                latestSlicesRef.current.floatingChat.byWorkspace,
                remappedFloatingByWs
              )
            : latestSlicesRef.current.floatingChat.byWorkspace;

        const remappedWsSec: Record<string, number> = {};
        for (const [oldWsId, sec] of Object.entries(incoming.analytics?.workspaceSeconds || {})) {
          const mappedId = idMap.get(oldWsId) || oldWsId;
          if (typeof sec === 'number' && Number.isFinite(sec)) {
            remappedWsSec[mappedId] = sec;
          }
        }
        const remappedWsInt: Record<string, number> = {};
        for (const [oldWsId, count] of Object.entries(incoming.analytics?.workspaceInteractions || {})) {
          const mappedId = idMap.get(oldWsId) || oldWsId;
          if (typeof count === 'number' && Number.isFinite(count)) {
            remappedWsInt[mappedId] = count;
          }
        }

        const nextWsSec = mergeNumberRecordMax(liveWorkspaceSecondsRef.current, remappedWsSec);
        const nextWsInt = mergeNumberRecordMax(
          latestSlicesRef.current.analytics.workspaceInteractions,
          remappedWsInt
        );

        // Persist all imported source & attachment binaries into IndexedDB local store first
        await persistAllUploadedBinaries(preparedWorkspaces, undefined, remappedFloatingByWs, true);

        // Persist immediately locally and update React state (which triggers normal cloud sync cleanly)
        workspacesRef.current = nextWorkspaces;
        foldersRef.current = nextFolders;
        libraryItemsRef.current = nextLibrary;
        liveWorkspaceSecondsRef.current = nextWsSec;

        persistWorkspacesToLocalStorage(nextWorkspaces);
        safeSetLocalStorage('aether_folders_v3', JSON.stringify(nextFolders));
        safeSetLocalStorage('aether_library_v2', JSON.stringify(nextLibrary));
        safeSetLocalStorage('aether_workspace_seconds_v1', JSON.stringify(nextWsSec));
        safeSetLocalStorage('aether_workspace_interactions_v1', JSON.stringify(nextWsInt));
        if (nextFloatingByWs) {
          safeSetLocalStorage('aether_floating_chat_by_workspace_v1', JSON.stringify(nextFloatingByWs));
        }

        setWorkspaces(nextWorkspaces);
        setFolders(nextFolders);
        setLibraryItems(nextLibrary);
        setWorkspaceSeconds(nextWsSec);
        setWorkspaceInteractions(nextWsInt);
        if (nextFloatingByWs) {
          setFloatingChatByWorkspace(nextFloatingByWs);
        }

        const importedFoldersCount = importedFolderSet.size;
        logAudit(
          'Library Imported',
          `Imported ${preparedWorkspaces.length} workspace(s) and ${importedFoldersCount} folder(s) into Library`,
          'system'
        );

        return {
          ok: true,
          importedWorkspaces: preparedWorkspaces.length,
          importedFolders: importedFoldersCount,
        };
      } catch (err: unknown) {
        return {
          ok: false,
          importedWorkspaces: 0,
          importedFolders: 0,
          error: err instanceof Error ? err.message : 'Unable to import Library package.',
        };
      }
    },
    []
  );

  const handleOpenLibraryItem = (item: LibraryItem) => {
    if (item.type === 'workspace' && item.workspaceId) {
      handleSelectWorkspace(item.workspaceId);
    } else if (item.type === 'notebook') {
      setSurfaceTransitionMode('frost');
      scheduleWindowBlurCommit(
        () => {
          setIsOneNoteOpen(false);
          setIsGeminiWorkspaceOpen(false);
          setActiveTab('notebooklm');
        },
        { mode: 'full', nextTab: 'notebooklm', nextStudioSurface: 'notebooklm' }
      );
    } else if (item.type === 'onenote') {
      setSurfaceTransitionMode('frost');
      scheduleWindowBlurCommit(
        () => {
          setActiveTab('notebooklm');
          setIsGeminiWorkspaceOpen(false);
          setIsOneNoteOpen(true);
        },
        { mode: 'full', nextTab: 'notebooklm', nextStudioSurface: 'onenote' }
      );
    } else {
      setSurfaceTransitionMode('frost');
      scheduleWindowBlurCommit(
        () => {
          setIsOneNoteOpen(false);
          setIsGeminiWorkspaceOpen(false);
          setActiveTab('dashboard');
        },
        { mode: 'full', nextTab: 'dashboard', nextStudioSurface: null }
      );
    }
    logAudit('Item Opened', `Accessed library asset "${item.title}"`, 'system');
  };

  const [ideModalState, setIdeModalState] = useState<{
    isOpen: boolean;
    blockId?: string | null;
  }>({ isOpen: false, blockId: null });

  const handleOpenIde = useCallback((blockId?: string | null) => {
    setIdeModalState({ isOpen: true, blockId: blockId ?? null });
  }, []);

  useEffect(() => {
    const onOpenIdeEvent = (evt: Event) => {
      const detail = (evt as CustomEvent<{ blockId?: string }>).detail;
      handleOpenIde(detail?.blockId ?? null);
    };
    window.addEventListener('aether-open-ide', onOpenIdeEvent);
    return () => window.removeEventListener('aether-open-ide', onOpenIdeEvent);
  }, [handleOpenIde]);

  const handleUpdateCodeBlockLive = useCallback(
    (
      workspaceId: string,
      notebookId: string,
      sectionId: string,
      pageId: string,
      blockId: string,
      patch: { content?: string; language?: string }
    ) => {
      markWorkspaceDirty(workspaceId);
      setWorkspaces((prev) =>
        prev.map((ws) => {
          if (ws.id !== workspaceId) return ws;
          return {
            ...ws,
            updatedAt: 'Just now',
            notebooks: (ws.notebooks || []).map((nb) => {
              if (nb.id !== notebookId) return nb;
              return {
                ...nb,
                sections: nb.sections.map((sec) => {
                  if (sec.id !== sectionId) return sec;
                  return {
                    ...sec,
                    pages: sec.pages.map((pg) => {
                      if (pg.id !== pageId) return pg;
                      return {
                        ...pg,
                        blocks: pg.blocks.map((blk) =>
                          blk.id === blockId ? { ...blk, ...patch } : blk
                        ),
                      };
                    }),
                  };
                }),
              };
            }),
          };
        })
      );
    },
    [markWorkspaceDirty]
  );

  const handleCreateCodeBlockLive = useCallback(
    (
      workspaceId: string,
      notebookId: string,
      sectionId: string,
      pageId: string,
      options?: { language?: string; initialContent?: string }
    ): string => {
      const newBlockId = `b-ide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      markWorkspaceDirty(workspaceId);
      setWorkspaces((prev) =>
        prev.map((ws) => {
          if (ws.id !== workspaceId) return ws;
          return {
            ...ws,
            updatedAt: 'Just now',
            notebooks: (ws.notebooks || []).map((nb) => {
              if (nb.id !== notebookId) return nb;
              return {
                ...nb,
                sections: nb.sections.map((sec) => {
                  if (sec.id !== sectionId) return sec;
                  return {
                    ...sec,
                    pages: sec.pages.map((pg) => {
                      if (pg.id !== pageId) return pg;
                      return {
                        ...pg,
                        blocks: [
                          ...pg.blocks,
                          {
                            id: newBlockId,
                            type: 'code' as const,
                            language: options?.language || 'python',
                            content: options?.initialContent ?? '',
                          },
                        ],
                      };
                    }),
                  };
                }),
              };
            }),
          };
        })
      );
      return newBlockId;
    },
    [markWorkspaceDirty]
  );

  const handleJumpToCodeBlockNote = useCallback(
    (
      workspaceId: string,
      notebookId: string,
      sectionId: string,
      pageId: string,
      _blockId: string
    ) => {
      const targetWs = workspacesRef.current.find((w) => w.id === workspaceId);
      if (!targetWs || targetWs.mode === 'ide-only') return;

      setIdeModalState((prev) => (prev.isOpen ? { ...prev, isOpen: false } : prev));
      patchOneNoteViewMemory(workspaceId, {
        selectedNotebookId: notebookId,
        selectedSectionId: sectionId,
        selectedPageId: pageId,
      });
      if (targetWs.mode !== 'onenote-only') {
        patchWorkspaceViewMemory(workspaceId, { activeSurface: 'onenote' });
      }
      scheduleWorkspaceViewMemoryFlush();

      setSurfaceTransitionMode('frost');
      scheduleWindowBlurCommit(
        () => {
          if (targetWs.isClosed) {
            setWorkspaces((prev) =>
              prev.map((w) =>
                w.id === workspaceId ? { ...w, isClosed: false, lastOpenedAt: 'Just now' } : w
              )
            );
          }
          setActiveWorkspaceId(workspaceId);
          setActiveTab('notebooklm');
          setIsGeminiWorkspaceOpen(false);
          setIsOneNoteOpen(targetWs.mode !== 'onenote-only');
        },
        {
          mode: 'full',
          nextTab: 'notebooklm',
          nextStudioSurface: 'onenote',
          timingPreset: 'workspace-open',
        }
      );
    },
    [scheduleWindowBlurCommit]
  );

  // Creation Studio router
  const handleCreateNewItem = useCallback(
    (
      type: CreationItemType,
      details?: { name?: string; description?: string; targetFolder?: string }
    ) => {
      const targetFolder =
        details?.targetFolder || createModalTargetFolder || 'Assorted Workspaces';
      const cleanName = details?.name?.trim() || undefined;
      const cleanDesc = details?.description?.trim() || undefined;
      if (type === 'ide') {
        handleCreateNewWorkspace(targetFolder, cleanName, cleanDesc, 'ide-only');
      } else if (type === 'note') {
        handleOpenIde(null);
      } else if (type === 'onenote') {
        handleCreateNewWorkspace(targetFolder, cleanName, cleanDesc, 'onenote-only');
      } else if (type === 'notebook') {
        handleCreateNewWorkspace(targetFolder, cleanName, cleanDesc, 'full');
      }
      setCreateModalTargetFolder(null);
    },
    [createModalTargetFolder, handleCreateNewWorkspace, handleOpenIde]
  );

  // Export complete local + synced user snapshot (including all IndexedDB PDFs, docs & sources) as an encrypted .aet archive (API keys excluded)
  const handleExportData = useCallback(async (options?: {
    passphrase?: string;
  }): Promise<{
    filename: string;
    sizeBytes: number;
    summary: BackupSummary;
  }> => {
    let studyMatrixDeleted = false;
    let calendarViewMode: 'compact' | 'legacy' | 'modern-left' | 'modern-right' | undefined;
    let timetableLunchWindow: TimetableLunchWindow | undefined;
    let breakdownMode: 'workspaces' | 'folders' | undefined;
    let canvasQuality: 'eco' | 'balanced' | 'high' | 'ultra' | undefined;
    let notebookIncludeOneNote: boolean | undefined;
    let notebookUnhingedMode: boolean | undefined;
    let notebookOneNoteScope: string | undefined;
    let notebookWebSearch: boolean | undefined;
    let eclipseIncludeOneNote: boolean | undefined;
    let eclipseOneNoteScope: string | undefined;
    let eclipseWebSearch: boolean | undefined;
    let eclipseSyncModePref: 'local' | 'global' | undefined;
    let geminiOneNoteScope: string | undefined;
    let drawingPressure: { enabled?: boolean; sensitivity?: number } | undefined;
    let assistantTucked: boolean | undefined;
    let assistantWasOpen: boolean | undefined;

    try {
      studyMatrixDeleted = localStorage.getItem('aether_study_matrix_deleted_v1') === '1';

      const savedCalMode = localStorage.getItem('aether_calendar_view_mode_v1');
      if (
        savedCalMode === 'compact' ||
        savedCalMode === 'legacy' ||
        savedCalMode === 'modern-left' ||
        savedCalMode === 'modern-right'
      ) {
        calendarViewMode = savedCalMode;
      }

      const rawLunch = localStorage.getItem('aether_timetable_lunch_window_v1');
      if (rawLunch) {
        const parsedLunch = JSON.parse(rawLunch);
        if (parsedLunch?.startTime && parsedLunch?.endTime) {
          const validDays: WeekdayShort[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
          const perDay: TimetableLunchWindow['perDay'] = {};
          if (parsedLunch.perDay && typeof parsedLunch.perDay === 'object') {
            for (const wd of validDays) {
              const entry = parsedLunch.perDay[wd];
              if (entry && typeof entry === 'object' && entry.startTime && entry.endTime) {
                perDay[wd] = {
                  startTime: String(entry.startTime),
                  endTime: String(entry.endTime),
                  ...(typeof entry.enabled === 'boolean' ? { enabled: entry.enabled } : {}),
                };
              }
            }
          }
          timetableLunchWindow = {
            startTime: String(parsedLunch.startTime),
            endTime: String(parsedLunch.endTime),
            ...(typeof parsedLunch.enabled === 'boolean' ? { enabled: parsedLunch.enabled } : {}),
            ...(Object.keys(perDay).length > 0 ? { perDay } : {}),
          };
        }
      }

      const savedBreakdown = localStorage.getItem('aether_analytics_breakdown_mode_v1');
      if (savedBreakdown === 'workspaces' || savedBreakdown === 'folders') {
        breakdownMode = savedBreakdown;
      }

      const savedQuality = localStorage.getItem('aether_canvas_quality');
      if (
        savedQuality === 'eco' ||
        savedQuality === 'balanced' ||
        savedQuality === 'high' ||
        savedQuality === 'ultra'
      ) {
        canvasQuality = savedQuality;
      }

      const savedIncludeNotes =
        localStorage.getItem('aether_notebooklm_include_onenote_v1') ??
        localStorage.getItem('aether_notebook_include_onenote_v1');
      if (savedIncludeNotes !== null) {
        notebookIncludeOneNote = savedIncludeNotes === 'true';
      }

      const savedUnhinged =
        localStorage.getItem('aether_notebooklm_unhinged_v1') ??
        localStorage.getItem('aether_notebook_unhinged_mode_v1');
      if (savedUnhinged !== null) {
        notebookUnhingedMode = savedUnhinged === 'true';
      }

      const savedNbScope = localStorage.getItem('aether_notebook_onenote_scope_v1');
      if (savedNbScope) notebookOneNoteScope = savedNbScope;

      const savedNbWeb = localStorage.getItem('aether_notebook_web_search_v1');
      if (savedNbWeb !== null) notebookWebSearch = savedNbWeb === 'true';

      const savedEclipseNotes = localStorage.getItem('aether_eclipse_include_onenote_v1');
      if (savedEclipseNotes !== null) eclipseIncludeOneNote = savedEclipseNotes === 'true';

      const savedEclipseScope = localStorage.getItem('aether_eclipse_onenote_scope_v1');
      if (savedEclipseScope) eclipseOneNoteScope = savedEclipseScope;

      const savedEclipseWeb = localStorage.getItem('aether_eclipse_web_search_v1');
      if (savedEclipseWeb !== null) eclipseWebSearch = savedEclipseWeb === 'true';

      const savedEclipseSyncMode = localStorage.getItem('aether_eclipse_sync_mode_v1');
      if (savedEclipseSyncMode === 'local' || savedEclipseSyncMode === 'global') {
        eclipseSyncModePref = savedEclipseSyncMode;
      }

      const savedGeminiScope = localStorage.getItem('aether_gemini_onenote_scope_v1');
      if (savedGeminiScope) geminiOneNoteScope = savedGeminiScope;

      const rawPressure = localStorage.getItem('aether_drawing_pressure_v1');
      if (rawPressure) {
        const parsedPressure = JSON.parse(rawPressure);
        if (parsedPressure && typeof parsedPressure === 'object') {
          drawingPressure = {
            ...(typeof parsedPressure.enabled === 'boolean' ? { enabled: parsedPressure.enabled } : {}),
            ...(typeof parsedPressure.sensitivity === 'number'
              ? { sensitivity: parsedPressure.sensitivity }
              : {}),
          };
        }
      }

      const savedTucked = localStorage.getItem('aether_assistant_tucked_v1');
      if (savedTucked !== null) {
        assistantTucked = savedTucked === 'true';
      }

      const savedWasOpen = localStorage.getItem('aether_assistant_was_open_v1');
      if (savedWasOpen !== null) {
        assistantWasOpen = savedWasOpen === 'true';
      }
    } catch {
      // Ignore storage read errors
    }

    // Always capture the freshest live personalization (user custom name, agent names, memories, instructions)
    const liveStoredPers = getGeminiPersonalization();
    const exportPersonalization = sanitizePersonalizationConfig({
      ...liveStoredPers,
      ...geminiPersonalization,
      memories:
        geminiPersonalization.memories.length >= liveStoredPers.memories.length
          ? geminiPersonalization.memories
          : liveStoredPers.memories,
    });

    const fbUser = firebaseUserRef.current || auth.currentUser;
    const savedProfile = authProfileRef.current;
    const accountName = fbUser?.displayName || savedProfile.name || undefined;
    const displayName =
      exportPersonalization.customName?.trim() ||
      accountName ||
      undefined;
    const email = fbUser?.email || (!savedProfile.isGuest ? savedProfile.email : undefined);
    const photoURL = fbUser?.photoURL || undefined;
    const authMode: 'google' | 'guest' = fbUser && !fbUser.isAnonymous ? 'google' : 'guest';

    const timelineGraphView = getStoredTimelineGraphView();
    const customOneNoteFonts = loadSavedCustomFonts();
    const workspaceViewMemory = getAllWorkspaceViewMemory();

    // Hydrate every uploaded PDF, document, image & source binary from local IndexedDB so exports carry everything with you
    const [hydratedWsResult, hydratedFloatResult] = await Promise.all([
      hydrateWorkspacesWithLocalBinaries(workspacesRef.current),
      hydrateFloatingChatWithLocalBinaries(
        latestSlicesRef.current.floatingChat.messages,
        latestSlicesRef.current.floatingChat.byWorkspace
      ),
    ]);

    const { backup, summary } = buildBackupFile(
      {
        userProfile: {
          ...(displayName ? { displayName } : {}),
          ...(accountName ? { accountName } : {}),
          ...(email ? { email } : {}),
          ...(photoURL ? { photoURL } : {}),
          authMode,
        },
        workspaces: hydratedWsResult.workspaces,
        activeWorkspaceId: activeWorkspaceIdRef.current,
        workspaceViewMemory,
        folders: foldersRef.current,
        libraryItems: libraryItemsRef.current,
        dashboard: {
          ...latestSlicesRef.current.dashboard,
          scratchpadNotes: latestSlicesRef.current.dashboard.scratchpadNotes || [],
          board: boardStateRef.current,
          studyMatrixDeleted,
          ...(calendarViewMode ? { calendarViewMode } : {}),
          ...(timetableLunchWindow ? { timetableLunchWindow } : {}),
          timetablePause: (() => {
            try {
              const raw = localStorage.getItem('aether_timetable_pause_v1');
              return raw ? JSON.parse(raw) : undefined;
            } catch {
              return undefined;
            }
          })(),
        },
        analytics: {
          dailyStudySeconds: liveDailyStudySecondsRef.current,
          workspaceSeconds: liveWorkspaceSecondsRef.current,
          studioSurfaceSeconds: liveStudioSurfaceSecondsRef.current,
          workspaceInteractions: latestSlicesRef.current.analytics.workspaceInteractions,
          auditLogs: auditLogsRef.current,
          timelineGraphView,
          ...(breakdownMode ? { breakdownMode } : {}),
        },
        floatingChat: {
          messages: hydratedFloatResult.messages,
          ...(hydratedFloatResult.byWorkspace ? { byWorkspace: hydratedFloatResult.byWorkspace } : {}),
          ...(eclipseRemindersRef.current.length > 0 ? { reminders: eclipseRemindersRef.current } : {}),
        },
        preferences: {
          darkMode: latestSlicesRef.current.preferences.darkMode,
          activePaletteId: latestSlicesRef.current.preferences.activePaletteId,
          customPaletteConfig: latestSlicesRef.current.preferences.customPaletteConfig,
          savedCustomPalettes: latestSlicesRef.current.preferences.savedCustomPalettes,
          customSolidPaletteConfig: latestSlicesRef.current.preferences.customSolidPaletteConfig,
          savedCustomSolidPalettes: latestSlicesRef.current.preferences.savedCustomSolidPalettes,
          iconPack: latestSlicesRef.current.preferences.iconPack,
          backgroundTexture: latestSlicesRef.current.preferences.backgroundTexture,
          selectedModel: latestSlicesRef.current.preferences.selectedModel,
          enableThinking: latestSlicesRef.current.preferences.enableThinking,
          cursorStyle: latestSlicesRef.current.preferences.cursorStyle,
          cursorColorAdapter: latestSlicesRef.current.preferences.cursorColorAdapter,
          smoothScroll: latestSlicesRef.current.preferences.smoothScroll,
          glowMultiplier: latestSlicesRef.current.preferences.glowMultiplier,
          disableSourceArchiving: latestSlicesRef.current.preferences.disableSourceArchiving,
          ...(canvasQuality ? { canvasQuality } : {}),
          aiResponseLength: getStoredResponseLength(),
          ...(customOneNoteFonts.length > 0 ? { customOneNoteFonts } : {}),
          ...(typeof notebookIncludeOneNote === 'boolean' ? { notebookIncludeOneNote } : {}),
          ...(typeof notebookUnhingedMode === 'boolean' ? { notebookUnhingedMode } : {}),
          ...(notebookOneNoteScope ? { notebookOneNoteScope } : {}),
          ...(typeof notebookWebSearch === 'boolean' ? { notebookWebSearch } : {}),
          ...(typeof eclipseIncludeOneNote === 'boolean' ? { eclipseIncludeOneNote } : {}),
          ...(eclipseOneNoteScope ? { eclipseOneNoteScope } : {}),
          ...(typeof eclipseWebSearch === 'boolean' ? { eclipseWebSearch } : {}),
          ...(eclipseSyncModePref ? { eclipseSyncMode: eclipseSyncModePref } : {}),
          ...(geminiOneNoteScope ? { geminiOneNoteScope } : {}),
          ...(drawingPressure ? { drawingPressure } : {}),
          ...(typeof assistantTucked === 'boolean' ? { assistantTucked } : {}),
          ...(typeof assistantWasOpen === 'boolean' ? { assistantWasOpen } : {}),
          personalization: exportPersonalization,
        },
      },
      'full'
    );
    const { filename, sizeBytes, passphraseProtected } = await downloadBackupAet(backup, {
      passphrase: options?.passphrase,
    });
    logAudit(
      'Data Backup Exported',
      `Exported encrypted .aet backup (${summary.workspaceCount} workspace(s), ${summary.sourceCount} source(s), ${summary.embeddedFileCount || 0} embedded doc(s)/file(s), ${summary.cardLayoutCount} dashboard card(s), ${summary.taskCount} task(s), ${summary.learnedMemoryCount} learned trait(s), profile & personalisations, settings & analytics${passphraseProtected ? ', passphrase-locked' : ''}) to ${filename}`,
      'system'
    );
    return { filename, sizeBytes, summary };
  }, [geminiPersonalization]);

  // Import validated JSON backup in Merge or Replace mode, saving immediately locally and to Firestore
  const handleImportData = useCallback(
    async (
      backup: AetherBackupFileV1,
      mode: 'merge' | 'replace'
    ): Promise<{ ok: boolean; syncedToCloud: boolean; error?: string }> => {
      try {
        const incoming = backup.data;
        const isMerge = mode === 'merge';

        const nextWorkspaces = isMerge
          ? mergeById(workspacesRef.current, incoming.workspaces)
          : [...incoming.workspaces];
        const nextFolders = Array.from(
          new Set([
            'Assorted Workspaces',
            ...(isMerge ? foldersRef.current : []),
            ...incoming.folders,
            ...nextWorkspaces.map((w) => w.folder).filter(Boolean),
          ])
        );
        const nextLibrary = isMerge
          ? mergeById(libraryItemsRef.current, incoming.libraryItems)
          : [...incoming.libraryItems];

        const nextActiveWorkspaceId = nextWorkspaces.some((w) => w.id === incoming.activeWorkspaceId)
          ? incoming.activeWorkspaceId
          : nextWorkspaces.some((w) => w.id === activeWorkspaceIdRef.current)
          ? activeWorkspaceIdRef.current
          : nextWorkspaces[0]?.id || '';

        // Restore studyMatrixDeleted flag BEFORE normalizing cards so deleted matrix layouts stay exact
        if (typeof incoming.dashboard.studyMatrixDeleted === 'boolean') {
          try {
            if (incoming.dashboard.studyMatrixDeleted) {
              localStorage.setItem('aether_study_matrix_deleted_v1', '1');
            } else {
              localStorage.removeItem('aether_study_matrix_deleted_v1');
            }
          } catch {
            // Ignore storage errors
          }
        } else if (
          incoming.dashboard.cards.length > 0 &&
          !incoming.dashboard.cards.some((c) => c?.type === 'study_matrix')
        ) {
          try {
            localStorage.setItem('aether_study_matrix_deleted_v1', '1');
          } catch {
            // Ignore storage errors
          }
        }

        const curDash = latestSlicesRef.current.dashboard;
        const incomingScratchpad = Array.isArray(incoming.dashboard.scratchpadNotes)
          ? incoming.dashboard.scratchpadNotes
          : [];
        const nextDashboard: DashboardStatePayload = {
          cards:
            incoming.dashboard.cards.length > 0
              ? normalizeDashboardCards(incoming.dashboard.cards)
              : isMerge
              ? curDash.cards
              : DEFAULT_DASHBOARD_CARDS,
          tasks: isMerge ? mergeById(curDash.tasks, incoming.dashboard.tasks) : [...incoming.dashboard.tasks],
          planners: isMerge
            ? mergeById(curDash.planners, incoming.dashboard.planners)
            : [...incoming.dashboard.planners],
          scratchpadNotes: isMerge
            ? mergeById(curDash.scratchpadNotes || [], incomingScratchpad)
            : [...incomingScratchpad],
          board: isMerge
            ? mergeBoardStates(curDash.board || createDefaultBoardState(), incoming.dashboard.board)
            : normalizeBoardState(incoming.dashboard.board || createDefaultBoardState()),
          syllabusCourses: isMerge
            ? mergeById(curDash.syllabusCourses, incoming.dashboard.syllabusCourses)
            : [...incoming.dashboard.syllabusCourses],
          examSchedules: isMerge
            ? mergeById(curDash.examSchedules, incoming.dashboard.examSchedules)
            : [...incoming.dashboard.examSchedules],
          timetableSlots: isMerge
            ? mergeById(curDash.timetableSlots, incoming.dashboard.timetableSlots)
            : [...incoming.dashboard.timetableSlots],
          localCalendarEvents: isMerge
            ? mergeById(curDash.localCalendarEvents, incoming.dashboard.localCalendarEvents)
            : [...incoming.dashboard.localCalendarEvents],
        };

        const nextDailySec = isMerge
          ? mergeNumberRecordMax(liveDailyStudySecondsRef.current, incoming.analytics.dailyStudySeconds)
          : { ...incoming.analytics.dailyStudySeconds };
        const nextWsSec = isMerge
          ? mergeNumberRecordMax(liveWorkspaceSecondsRef.current, incoming.analytics.workspaceSeconds)
          : { ...incoming.analytics.workspaceSeconds };
        const incomingSurfaceSec = incoming.analytics.studioSurfaceSeconds || {};
        const nextSurfaceSec = isMerge
          ? mergeNumberRecordMax(liveStudioSurfaceSecondsRef.current, incomingSurfaceSec)
          : { ...incomingSurfaceSec };
        const nextInteractions = isMerge
          ? mergeNumberRecordMax(
              latestSlicesRef.current.analytics.workspaceInteractions,
              incoming.analytics.workspaceInteractions
            )
          : { ...incoming.analytics.workspaceInteractions };
        const nextAuditLogs = (
          isMerge
            ? mergeById(auditLogsRef.current, incoming.analytics.auditLogs)
            : [...incoming.analytics.auditLogs]
        ).slice(0, 250);

        const nextFloatingMessages =
          incoming.floatingChat.messages.length > 0
            ? isMerge
              ? mergeById(latestSlicesRef.current.floatingChat.messages, incoming.floatingChat.messages)
              : [...incoming.floatingChat.messages]
            : isMerge
            ? latestSlicesRef.current.floatingChat.messages
            : DEFAULT_FLOATING_MESSAGES;

        const incomingByWs = incoming.floatingChat.byWorkspace;
        const nextFloatingByWorkspace: Record<string, FloatingChatMessage[]> = isMerge
          ? mergeFloatingChatByWorkspace(
              latestSlicesRef.current.floatingChat.byWorkspace,
              incomingByWs
            )
          : incomingByWs
          ? { ...incomingByWs }
          : {};
        const incomingReminders = normalizeReminderList(incoming.floatingChat.reminders);
        const nextFloatingReminders: EclipseReminder[] = isMerge
          ? normalizeReminderList(mergeById(eclipseRemindersRef.current, incomingReminders))
          : incomingReminders;

        // Apply preferences if provided (never overwrites user's Gemini API key)
        const p = incoming.preferences || {};
        const importedProfileName =
          incoming.userProfile?.displayName?.trim() ||
          incoming.userProfile?.accountName?.trim() ||
          '';

        // Compute restored personalization (handles both Replace & Merge cleanly, preserving name & traits)
        let resolvedPersonalization: GeminiPersonalizationConfig | null = null;
        if (p.personalization) {
          const incomingPers = sanitizePersonalizationConfig(p.personalization);
          if (isMerge) {
            const curPers = getGeminiPersonalization();
            const mergedMemories = mergeById(curPers.memories, incomingPers.memories).slice(0, 40);
            resolvedPersonalization = sanitizePersonalizationConfig({
              customName: incomingPers.customName.trim() || curPers.customName || importedProfileName,
              geminiName: incomingPers.geminiName || curPers.geminiName,
              eclipseName: incomingPers.eclipseName || curPers.eclipseName,
              sharePersonalizationSettings: incomingPers.sharePersonalizationSettings,
              memoryLevel: incomingPers.memoryLevel,
              eclipseMemoryLevel: incomingPers.eclipseMemoryLevel,
              memories: mergedMemories,
              customInstructions: incomingPers.customInstructions.trim() || curPers.customInstructions,
              eclipseCustomInstructions:
                incomingPers.eclipseCustomInstructions.trim() || curPers.eclipseCustomInstructions,
            });
          } else {
            resolvedPersonalization = sanitizePersonalizationConfig({
              ...incomingPers,
              customName: incomingPers.customName.trim() || importedProfileName,
            });
          }
        } else if (importedProfileName) {
          const curPers = getGeminiPersonalization();
          if (!curPers.customName.trim()) {
            resolvedPersonalization = sanitizePersonalizationConfig({
              ...curPers,
              customName: importedProfileName,
            });
          }
        }

        const nextPrefs: PreferencesStatePayload = {
          ...latestSlicesRef.current.preferences,
          ...(typeof p.darkMode === 'boolean' ? { darkMode: p.darkMode } : {}),
          ...(typeof p.activePaletteId === 'string' ? { activePaletteId: p.activePaletteId } : {}),
          ...(p.customPaletteConfig && typeof p.customPaletteConfig.primary === 'string'
            ? { customPaletteConfig: p.customPaletteConfig }
            : {}),
          ...(Array.isArray(p.savedCustomPalettes)
            ? { savedCustomPalettes: p.savedCustomPalettes }
            : {}),
          ...(p.customSolidPaletteConfig && typeof p.customSolidPaletteConfig.primary === 'string'
            ? { customSolidPaletteConfig: { ...p.customSolidPaletteConfig, accent: p.customSolidPaletteConfig.primary, isSolid: true } }
            : {}),
          ...(Array.isArray(p.savedCustomSolidPalettes)
            ? { savedCustomSolidPalettes: p.savedCustomSolidPalettes }
            : {}),
          ...(p.iconPack === 'gradient' || p.iconPack === 'white' || p.iconPack === 'black'
            ? { iconPack: p.iconPack }
            : {}),
          ...(p.backgroundTexture === 'none' || p.backgroundTexture === 'dots' || p.backgroundTexture === 'topographic'
            ? { backgroundTexture: p.backgroundTexture }
            : {}),
          ...(typeof p.selectedModel === 'string' && p.selectedModel ? { selectedModel: p.selectedModel } : {}),
          ...(typeof p.enableThinking === 'boolean' ? { enableThinking: p.enableThinking } : {}),
          ...(typeof p.cursorStyle === 'string' ? { cursorStyle: p.cursorStyle } : {}),
          ...(typeof p.cursorColorAdapter === 'number' ? { cursorColorAdapter: p.cursorColorAdapter } : {}),
          ...(typeof p.smoothScroll === 'boolean' ? { smoothScroll: p.smoothScroll } : {}),
          ...(typeof p.glowMultiplier === 'number' ? { glowMultiplier: p.glowMultiplier } : {}),
          ...(typeof p.disableSourceArchiving === 'boolean'
            ? { disableSourceArchiving: p.disableSourceArchiving }
            : {}),
          ...(typeof p.canvasQuality === 'string' ? { canvasQuality: p.canvasQuality } : {}),
          ...(resolvedPersonalization
            ? {
                customUserName: resolvedPersonalization.customName,
                geminiName: resolvedPersonalization.geminiName,
                eclipseName: resolvedPersonalization.eclipseName,
                sharePersonalizationSettings: resolvedPersonalization.sharePersonalizationSettings,
                geminiMemoryLevel: resolvedPersonalization.memoryLevel,
                geminiLearnedMemories: resolvedPersonalization.memories,
                geminiCustomInstructions: resolvedPersonalization.customInstructions,
                eclipseMemoryLevel: resolvedPersonalization.eclipseMemoryLevel,
                eclipseCustomInstructions: resolvedPersonalization.eclipseCustomInstructions,
              }
            : {}),
        };

        // Pause any pending debounced syncs and live snapshot echoes before applying the fresh backup
        clearPendingSyncTimers();
        if (cloudUnsubRef.current) {
          cloudUnsubRef.current();
          cloudUnsubRef.current = null;
        }

        const freshImportTs = Math.max(Date.now(), getLocalModifiedAt() + 1000);
        const nextPrefsWithSyncMeta: PreferencesStatePayload = {
          ...nextPrefs,
          syncMeta: {
            updatedAtMs: freshImportTs,
            deviceId: getSyncDeviceId(),
            revision: freshImportTs,
            isBackupImport: true,
          },
        };

        // Update live refs first so immediate localStorage & authoritative cloud flush read exact imported state
        workspacesRef.current = nextWorkspaces;
        foldersRef.current = nextFolders;
        libraryItemsRef.current = nextLibrary;
        activeWorkspaceIdRef.current = nextActiveWorkspaceId;
        liveDailyStudySecondsRef.current = nextDailySec;
        liveWorkspaceSecondsRef.current = nextWsSec;
        liveStudioSurfaceSecondsRef.current = nextSurfaceSec;
        auditLogsRef.current = nextAuditLogs;

        latestSlicesRef.current = {
          dashboard: nextDashboard,
          analytics: {
            dailyStudySeconds: nextDailySec,
            workspaceSeconds: nextWsSec,
            studioSurfaceSeconds: nextSurfaceSec,
            workspaceInteractions: nextInteractions,
            auditLogs: nextAuditLogs.slice(0, 150),
            folders: nextFolders,
            libraryItems: nextLibrary,
            activeWorkspaceId: nextActiveWorkspaceId,
            ...(incoming.analytics.timelineGraphView
              ? { timelineGraphView: incoming.analytics.timelineGraphView }
              : {}),
            ...(incoming.analytics.breakdownMode
              ? { breakdownMode: incoming.analytics.breakdownMode }
              : {}),
          },
          preferences: nextPrefsWithSyncMeta,
          floatingChat: {
            messages: nextFloatingMessages,
            byWorkspace: nextFloatingByWorkspace,
            reminders: nextFloatingReminders,
          },
        };

        // Mark this imported backup as the fresh authoritative sync BEFORE updating React state / pushing to cloud
        setLocalModifiedAt(freshImportTs);
        setPendingBackupImport({ importedAt: freshImportTs, mode });

        // Persist all imported source & attachment binaries into IndexedDB local store first
        await persistAllUploadedBinaries(
          nextWorkspaces,
          nextFloatingMessages,
          nextFloatingByWorkspace,
          true
        );

        // Immediately write all imported slices to localStorage
        persistWorkspacesToLocalStorage(nextWorkspaces);
        safeSetLocalStorage('aether_active_workspace_v2', nextActiveWorkspaceId);
        safeSetLocalStorage('aether_folders_v3', JSON.stringify(nextFolders));
        safeSetLocalStorage('aether_library_v2', JSON.stringify(nextLibrary));
        safeSetLocalStorage('aether_dashboard_cards_v1', JSON.stringify(nextDashboard.cards));
        safeSetLocalStorage('aether_tasks', JSON.stringify(nextDashboard.tasks));
        safeSetLocalStorage('aether_planners_v1', JSON.stringify(nextDashboard.planners));
        safeSetLocalStorage(
          'aether_scratchpad_notes_v1',
          JSON.stringify(nextDashboard.scratchpadNotes || [])
        );
        safeSetLocalStorage(
          BOARD_STORAGE_KEY,
          JSON.stringify(nextDashboard.board || createDefaultBoardState())
        );
        safeSetLocalStorage('aether_syllabus_v1', JSON.stringify(nextDashboard.syllabusCourses));
        safeSetLocalStorage('aether_exam_schedule_v1', JSON.stringify(nextDashboard.examSchedules));
        safeSetLocalStorage('aether_timetable_v1', JSON.stringify(nextDashboard.timetableSlots));
        safeSetLocalStorage('aether_local_calendar_v1', JSON.stringify(nextDashboard.localCalendarEvents));
        safeSetLocalStorage('aether_daily_study_seconds_v1', JSON.stringify(nextDailySec));
        safeSetLocalStorage('aether_workspace_seconds_v1', JSON.stringify(nextWsSec));
        safeSetLocalStorage('aether_studio_surface_seconds_v1', JSON.stringify(nextSurfaceSec));
        safeSetLocalStorage('aether_workspace_interactions_v1', JSON.stringify(nextInteractions));
        safeSetLocalStorage('aether_audit_logs_v2', JSON.stringify(nextAuditLogs));
        safeSetLocalStorage('aether_floating_chat_v1', JSON.stringify(nextFloatingMessages));
        safeSetLocalStorage(
          'aether_floating_chat_by_workspace_v1',
          JSON.stringify(nextFloatingByWorkspace)
        );
        safeSetLocalStorage(
          ECLIPSE_REMINDERS_STORAGE_KEY,
          JSON.stringify(nextFloatingReminders)
        );

        // Restore workspace view memory, graph analytic view mode, dashboard card view preferences, and auxiliary settings
        if (incoming.workspaceViewMemory || !isMerge) {
          restoreWorkspaceViewMemory(incoming.workspaceViewMemory, mode);
        }

        if (incoming.analytics.timelineGraphView) {
          setStoredTimelineGraphView(incoming.analytics.timelineGraphView);
        }

        if (incoming.analytics.breakdownMode) {
          safeSetLocalStorage('aether_analytics_breakdown_mode_v1', incoming.analytics.breakdownMode);
          window.dispatchEvent(
            new CustomEvent<'workspaces' | 'folders'>('aether-analytics-breakdown-changed', {
              detail: incoming.analytics.breakdownMode,
            })
          );
        }

        if (incoming.dashboard.calendarViewMode) {
          safeSetLocalStorage('aether_calendar_view_mode_v1', incoming.dashboard.calendarViewMode);
          window.dispatchEvent(
            new CustomEvent<string>('aether-calendar-view-mode-changed', {
              detail: incoming.dashboard.calendarViewMode,
            })
          );
        }

        if (incoming.dashboard.timetableLunchWindow) {
          safeSetLocalStorage(
            'aether_timetable_lunch_window_v1',
            JSON.stringify(incoming.dashboard.timetableLunchWindow)
          );
          window.dispatchEvent(
            new CustomEvent('aether-timetable-lunch-window-changed', {
              detail: incoming.dashboard.timetableLunchWindow,
            })
          );
        }

        if (incoming.dashboard.timetablePause) {
          safeSetLocalStorage(
            'aether_timetable_pause_v1',
            JSON.stringify(incoming.dashboard.timetablePause)
          );
          window.dispatchEvent(
            new CustomEvent('aether-timetable-pause-changed', {
              detail: incoming.dashboard.timetablePause,
            })
          );
        } else if (!isMerge) {
          try {
            localStorage.removeItem('aether_timetable_pause_v1');
          } catch {
            // ignore
          }
          window.dispatchEvent(new CustomEvent('aether-timetable-pause-changed', { detail: {} }));
        }

        if (p.canvasQuality) {
          safeSetLocalStorage('aether_canvas_quality', p.canvasQuality);
          window.dispatchEvent(
            new CustomEvent<string>('aether-canvas-quality-changed', { detail: p.canvasQuality })
          );
        }

        if (p.aiResponseLength) {
          setStoredResponseLength(p.aiResponseLength);
        }

        if (Array.isArray(p.customOneNoteFonts) && p.customOneNoteFonts.length > 0) {
          const nextFonts = isMerge
            ? mergeById(loadSavedCustomFonts(), p.customOneNoteFonts)
            : p.customOneNoteFonts;
          saveCustomFonts(nextFonts);
          loadSavedCustomFonts();
        } else if (!isMerge && Array.isArray(p.customOneNoteFonts)) {
          saveCustomFonts([]);
        }

        if (typeof p.notebookIncludeOneNote === 'boolean') {
          safeSetLocalStorage('aether_notebooklm_include_onenote_v1', String(p.notebookIncludeOneNote));
          safeSetLocalStorage('aether_notebook_include_onenote_v1', String(p.notebookIncludeOneNote));
        }

        if (typeof p.notebookUnhingedMode === 'boolean') {
          safeSetLocalStorage('aether_notebooklm_unhinged_v1', String(p.notebookUnhingedMode));
          safeSetLocalStorage('aether_notebook_unhinged_mode_v1', String(p.notebookUnhingedMode));
        }

        if (typeof p.notebookOneNoteScope === 'string' && p.notebookOneNoteScope) {
          safeSetLocalStorage('aether_notebook_onenote_scope_v1', p.notebookOneNoteScope);
        }

        if (typeof p.notebookWebSearch === 'boolean') {
          safeSetLocalStorage('aether_notebook_web_search_v1', String(p.notebookWebSearch));
        }

        if (typeof p.eclipseIncludeOneNote === 'boolean') {
          safeSetLocalStorage('aether_eclipse_include_onenote_v1', String(p.eclipseIncludeOneNote));
        }

        if (typeof p.eclipseOneNoteScope === 'string' && p.eclipseOneNoteScope) {
          safeSetLocalStorage('aether_eclipse_onenote_scope_v1', p.eclipseOneNoteScope);
        }

        if (typeof p.eclipseWebSearch === 'boolean') {
          safeSetLocalStorage('aether_eclipse_web_search_v1', String(p.eclipseWebSearch));
        }

        if (p.eclipseSyncMode === 'local' || p.eclipseSyncMode === 'global') {
          safeSetLocalStorage('aether_eclipse_sync_mode_v1', p.eclipseSyncMode);
          setEclipseSyncMode(p.eclipseSyncMode);
        }

        if (typeof p.geminiOneNoteScope === 'string' && p.geminiOneNoteScope) {
          safeSetLocalStorage('aether_gemini_onenote_scope_v1', p.geminiOneNoteScope);
        }

        if (p.drawingPressure && typeof p.drawingPressure === 'object') {
          safeSetLocalStorage('aether_drawing_pressure_v1', JSON.stringify(p.drawingPressure));
        }

        if (typeof p.assistantTucked === 'boolean' || typeof p.assistantWasOpen === 'boolean') {
          if (typeof p.assistantTucked === 'boolean') {
            safeSetLocalStorage('aether_assistant_tucked_v1', String(p.assistantTucked));
          }
          if (typeof p.assistantWasOpen === 'boolean') {
            safeSetLocalStorage('aether_assistant_was_open_v1', String(p.assistantWasOpen));
          }
          window.dispatchEvent(
            new CustomEvent('aether-assistant-tucked-changed', {
              detail: {
                tucked: p.assistantTucked,
                wasOpen: p.assistantWasOpen,
              },
            })
          );
        }

        // Restore exported profile name into local guest profile if present
        if (importedProfileName && (!firebaseUserRef.current || authProfileRef.current.isGuest)) {
          const nextProfile: SavedAuthProfile = {
            ...authProfileRef.current,
            name: importedProfileName,
          };
          setAuthProfile(nextProfile);
          try {
            const rawAuth = localStorage.getItem('aether_auth_user');
            const parsedAuth = rawAuth ? JSON.parse(rawAuth) : {};
            safeSetLocalStorage(
              'aether_auth_user',
              JSON.stringify({ ...parsedAuth, name: importedProfileName })
            );
          } catch {
            // Ignore auth storage update error
          }
        }

        // Suppress duplicate debounced pushes while our authoritative backup sync commits cleanly
        suppressNextSyncRef.current = {
          workspaces: true,
          dashboard: true,
          analytics: true,
          preferences: true,
          floatingChat: true,
        };

        // Update React UI states
        setWorkspaces(nextWorkspaces);
        setActiveWorkspaceId(nextActiveWorkspaceId);
        setFolders(nextFolders);
        setLibraryItems(nextLibrary);
        setDashboardCards(nextDashboard.cards);
        setTasks(nextDashboard.tasks);
        setPlanners(nextDashboard.planners);
        setScratchpadNotes(nextDashboard.scratchpadNotes || []);
        setBoardState(nextDashboard.board || createDefaultBoardState());
        setSyllabusCourses(nextDashboard.syllabusCourses);
        setExamSchedules(nextDashboard.examSchedules);
        setTimetableSlots(nextDashboard.timetableSlots);
        setLocalCalendarEvents(nextDashboard.localCalendarEvents);
        setDailyStudySeconds(nextDailySec);
        setWorkspaceSeconds(nextWsSec);
        setStudioSurfaceSeconds(nextSurfaceSec);
        setWorkspaceInteractions(nextInteractions);
        setAuditLogs(nextAuditLogs);
        setFloatingChatMessages(nextFloatingMessages);
        setFloatingChatByWorkspace(nextFloatingByWorkspace);
        setEclipseReminders(nextFloatingReminders);

        if (typeof nextPrefs.darkMode === 'boolean') setDarkMode(nextPrefs.darkMode);
        if (typeof nextPrefs.activePaletteId === 'string') setActivePaletteId(nextPrefs.activePaletteId);
        if (nextPrefs.customPaletteConfig && typeof nextPrefs.customPaletteConfig.primary === 'string') {
          setCustomPaletteConfig(nextPrefs.customPaletteConfig);
        }
        if (Array.isArray(nextPrefs.savedCustomPalettes)) {
          setSavedCustomPalettes(
            nextPrefs.savedCustomPalettes.filter(
              (item): item is SavedCustomPalette =>
                Boolean(item && typeof item.id === 'string' && typeof item.primary === 'string' && typeof item.accent === 'string')
            )
          );
        }
        if (nextPrefs.customSolidPaletteConfig && typeof nextPrefs.customSolidPaletteConfig.primary === 'string') {
          setCustomSolidPaletteConfig({
            ...nextPrefs.customSolidPaletteConfig,
            accent: nextPrefs.customSolidPaletteConfig.primary,
            isSolid: true,
          });
        }
        if (Array.isArray(nextPrefs.savedCustomSolidPalettes)) {
          setSavedCustomSolidPalettes(
            nextPrefs.savedCustomSolidPalettes
              .filter(
                (item): item is SavedCustomPalette =>
                  Boolean(item && typeof item.id === 'string' && typeof item.primary === 'string')
              )
              .map((item) => ({ ...item, accent: item.primary, isSolid: true }))
          );
        }
        if (nextPrefs.iconPack === 'gradient' || nextPrefs.iconPack === 'white' || nextPrefs.iconPack === 'black') {
          setIconPack(nextPrefs.iconPack);
        }
        if (
          nextPrefs.backgroundTexture === 'none' ||
          nextPrefs.backgroundTexture === 'dots' ||
          nextPrefs.backgroundTexture === 'topographic'
        ) {
          setBackgroundTexture(nextPrefs.backgroundTexture);
        }
        if (nextPrefs.selectedModel) setSelectedModel(mapClientRestModel(nextPrefs.selectedModel));
        if (typeof nextPrefs.enableThinking === 'boolean') setEnableThinking(nextPrefs.enableThinking);
        if (nextPrefs.cursorStyle) setCursorStyle(nextPrefs.cursorStyle);
        if (typeof nextPrefs.cursorColorAdapter === 'number') setCursorColorAdapter(nextPrefs.cursorColorAdapter);
        if (typeof nextPrefs.smoothScroll === 'boolean') setSmoothScroll(nextPrefs.smoothScroll);
        if (typeof nextPrefs.glowMultiplier === 'number') {
          setGlowMultiplier(nextPrefs.glowMultiplier);
          updateGlowMultiplier(nextPrefs.glowMultiplier);
        }
        if (typeof nextPrefs.disableSourceArchiving === 'boolean') {
          setSourceArchivingDisabled(nextPrefs.disableSourceArchiving);
        }
        if (resolvedPersonalization) {
          const savedPers = setGeminiPersonalization(resolvedPersonalization);
          setGeminiPersonalizationState(savedPers);
        }

        // Queue deletions for any previously synced workspaces removed in Replace mode
        if (!isMerge) {
          const nextIds = new Set(nextWorkspaces.map((w) => w.id));
          for (const prevId of prevSyncedWorkspaceIdsRef.current) {
            if (!nextIds.has(prevId)) {
              markWorkspaceDeleted(prevId);
            }
          }
        }

        let syncedToCloud = false;
        const activeFbUser = firebaseUserRef.current || auth.currentUser;
        if (activeFbUser) {
          clearSyncQuotaPause();
          hydratingUidRef.current = null;
          hydratingPromiseRef.current = null;
          const res = await hydrateAndSubscribeUser(activeFbUser, {
            force: true,
            authoritativeLocal: true,
          });
          syncedToCloud = !res?.error;
        }

        logAudit(
          'Data Backup Imported',
          `Imported backup (${mode === 'merge' ? 'merged' : 'replaced'} ${incoming.workspaces.length} workspace(s), ${nextDashboard.cards.length} dashboard card(s), ${incoming.dashboard.tasks.length} task(s), ${incoming.analytics.auditLogs.length} audit(s)) as fresh sync`,
          'system'
        );

        return { ok: true, syncedToCloud };
      } catch (err) {
        return {
          ok: false,
          syncedToCloud: false,
          error: err instanceof Error ? err.message : 'Failed to import backup data.',
        };
      }
    },
    [
      clearPendingSyncTimers,
      getLocalModifiedAt,
      getSyncDeviceId,
      hydrateAndSubscribeUser,
      markWorkspaceDeleted,
      persistWorkspacesToLocalStorage,
      setLocalModifiedAt,
      setPendingBackupImport,
    ]
  );

  // Reset data handler
  const handleResetData = () => {
    const preservedAuth = localStorage.getItem('aether_auth_user');
    const preservedKey = localStorage.getItem('aether_gemini_api_key');
    const preservedGoogleKeys = localStorage.getItem('aether_google_api_keys_v1');
    const preservedUid = localStorage.getItem(LAST_SYNCED_UID_KEY);
    localStorage.clear();
    clearAllWorkspaceViewMemory();
    clearHiddenGoogleEventIds();
    if (preservedAuth) localStorage.setItem('aether_auth_user', preservedAuth);
    if (preservedKey) localStorage.setItem('aether_gemini_api_key', preservedKey);
    if (preservedGoogleKeys) localStorage.setItem('aether_google_api_keys_v1', preservedGoogleKeys);
    if (preservedUid) localStorage.setItem(LAST_SYNCED_UID_KEY, preservedUid);
    localStorage.setItem('aether_clean_slate_v6', 'true');
    localStorage.setItem('aether_analytics_reset_v1', 'true');
    localStorage.setItem('aether_dashboard_reset_v1', 'true');
    liveDailyStudySecondsRef.current = {};
    liveWorkspaceSecondsRef.current = {};
    liveStudioSurfaceSecondsRef.current = {};
    tasksRef.current = [];
    timetableSlotsRef.current = [];
    localCalendarEventsRef.current = [];
    setTasks([]);
    setPlanners([]);
    setScratchpadNotes([]);
    setDashboardCards(DEFAULT_DASHBOARD_CARDS);
    setSyllabusCourses([]);
    setExamSchedules([]);
    setTimetableSlots([]);
    setLocalCalendarEvents([]);
    setDailyStudySeconds({});
    setWorkspaces([]);
    setExpiredSourcesNotice([]);
    setActiveWorkspaceId('');
    setLibraryItems([]);
    setFolders(['Assorted Workspaces']);
    setWorkspaceSeconds({});
    setStudioSurfaceSeconds({});
    setWorkspaceInteractions({});
    setAuditLogs([]);
    setFloatingChatMessages(DEFAULT_FLOATING_MESSAGES);
    setFloatingChatByWorkspace({});
    setStoredTimelineGraphView({ granularity: 'month' });
    setActivePaletteId('titanium-mono');
    setDarkMode(true);
    setCursorStyle('arrow');
    setCursorColorAdapter(70);
    setGeminiPersonalization(DEFAULT_GEMINI_PERSONALIZATION, { silent: true });
    setGeminiPersonalizationState(DEFAULT_GEMINI_PERSONALIZATION);
    setSourceArchivingDisabled(false);
    if (!preservedAuth) {
      setActiveTab('lander');
    }
  };

  const accountBaseName =
    firebaseUser?.displayName ||
    authProfile.name ||
    (firebaseUser?.email ? firebaseUser.email.split('@')[0] : undefined);
  const { effectiveFullName, firstName: activeFirstName } = resolvePreferredNames(
    accountBaseName,
    geminiPersonalization.customName
  );
  const activeUserName = activeFirstName || undefined;
  setActiveAccountBaseName(accountBaseName);
  useEffect(() => {
    setActiveAccountBaseName(accountBaseName);
  }, [accountBaseName]);
  const activeUserEmail =
    firebaseUser?.email || (!authProfile.isGuest ? authProfile.email : undefined);
  const isGuestSession = !firebaseUser && Boolean(authProfile.isGuest || !activeUserEmail);

  // Stabilized props & callbacks for React.memo views (prevents cascading re-renders on background sync/HUD updates)
  const activeWorkspaceExpiredNotice = useMemo(
    () =>
      expiredSourcesNotice.filter(
        (item) => !activeWorkspace?.id || item.workspaceId === activeWorkspace.id
      ),
    [expiredSourcesNotice, activeWorkspace?.id]
  );

  const finalizeWorkspaceSelectorClose = useCallback(() => {
    const closedActiveId = pendingClosedActiveWsIdRef.current;
    setIsWorkspaceSelectorOpen(false);
    if (!closedActiveId) return;
    pendingClosedActiveWsIdRef.current = null;
    if (
      activeTabRef.current === 'notebooklm' ||
      isOneNoteOpenRef.current ||
      isGeminiOpenRef.current
    ) {
      setSurfaceTransitionMode('frost');
      scheduleWindowBlurCommit(
        () => {
          setActiveWorkspaceId('');
          setIsOneNoteOpen(false);
          setIsGeminiWorkspaceOpen(false);
          if (activeTabRef.current === 'notebooklm') {
            setActiveTab('dashboard');
          }
        },
        { mode: 'full', nextTab: 'dashboard', nextStudioSurface: null }
      );
    } else {
      setActiveWorkspaceId('');
    }
  }, [scheduleWindowBlurCommit]);

  const handleCloseWorkspaceSelector = finalizeWorkspaceSelectorClose;
  const handleToggleWorkspaceSelector = useCallback(() => {
    if (isWorkspaceSelectorOpenRef.current) {
      finalizeWorkspaceSelectorClose();
    } else {
      void loadNotebookLMView();
      void loadOneNoteWorkspace();
      void loadGeminiWorkspace();
      setIsWorkspaceSelectorOpen(true);
    }
  }, [finalizeWorkspaceSelectorClose]);
  const handleOpenCreateModal = useCallback(() => {
    setIsWorkspaceSelectorOpen(false);
    setCreateModalTargetFolder(null);
    setIsCreateModalOpen(true);
  }, []);
  const handleOpenNotebookLMTab = useCallback(() => {
    setSurfaceTransitionMode('frost');
    scheduleWindowBlurCommit(
      () => {
        setIsOneNoteOpen(false);
        setIsGeminiWorkspaceOpen(false);
        setActiveTab('notebooklm');
      },
      {
        mode: 'full',
        nextTab: 'notebooklm',
        nextStudioSurface: 'notebooklm',
        timingPreset: 'workspace-open',
      }
    );
  }, [scheduleWindowBlurCommit]);
  const handleOpenOneNoteModal = useCallback(() => {
    if (isOneNoteOpenRef.current && windowBlurPhaseRef.current === 'idle') return;
    setSurfaceTransitionMode('frost');
    scheduleWindowBlurCommit(
      () => {
        setIsGeminiWorkspaceOpen(false);
        setIsOneNoteOpen(true);
        patchWorkspaceViewMemory(activeWorkspaceIdRef.current, { activeSurface: 'onenote' });
      },
      { mode: 'full', nextTab: 'notebooklm', nextStudioSurface: 'onenote' }
    );
  }, [scheduleWindowBlurCommit]);
  const handleCloseOneNoteModal = useCallback(() => {
    if (!isOneNoteOpenRef.current && windowBlurPhaseRef.current === 'idle') return;
    setSurfaceTransitionMode('frost');
    scheduleWindowBlurCommit(
      () => {
        setIsOneNoteOpen(false);
        patchWorkspaceViewMemory(activeWorkspaceIdRef.current, { activeSurface: 'notebooklm' });
      },
      { mode: 'full', nextTab: 'notebooklm', nextStudioSurface: 'notebooklm' }
    );
  }, [scheduleWindowBlurCommit]);
  const handleOpenGeminiModal = useCallback(() => {
    if (isGeminiOpenRef.current && windowBlurPhaseRef.current === 'idle') return;
    setSurfaceTransitionMode('frost');
    scheduleWindowBlurCommit(
      () => {
        setIsOneNoteOpen(false);
        setIsGeminiWorkspaceOpen(true);
        patchWorkspaceViewMemory(activeWorkspaceIdRef.current, { activeSurface: 'gemini' });
      },
      { mode: 'full', nextTab: 'notebooklm', nextStudioSurface: 'gemini' }
    );
  }, [scheduleWindowBlurCommit]);
  const handleCloseGeminiModal = useCallback(() => {
    if (!isGeminiOpenRef.current && windowBlurPhaseRef.current === 'idle') return;
    setSurfaceTransitionMode('frost');
    scheduleWindowBlurCommit(
      () => {
        setIsGeminiWorkspaceOpen(false);
        patchWorkspaceViewMemory(activeWorkspaceIdRef.current, { activeSurface: 'notebooklm' });
      },
      { mode: 'full', nextTab: 'notebooklm', nextStudioSurface: 'notebooklm' }
    );
  }, [scheduleWindowBlurCommit]);
  const handleSelectStudioSurface = useCallback(
    (surface: 'gemini' | 'notebooklm' | 'onenote') => {
      const activeWs = workspacesRef.current.find((w) => w.id === activeWorkspaceIdRef.current);
      const currentSurface: 'gemini' | 'notebooklm' | 'onenote' =
        activeWs?.mode === 'onenote-only'
          ? 'onenote'
          : activeWs?.mode === 'ide-only'
          ? 'notebooklm'
          : isGeminiOpenRef.current
          ? 'gemini'
          : isOneNoteOpenRef.current
          ? 'onenote'
          : 'notebooklm';

      if (
        currentSurface === surface &&
        activeTabRef.current === 'notebooklm' &&
        windowBlurPhaseRef.current === 'idle'
      ) {
        return;
      }

      setSurfaceTransitionMode('frost');

      scheduleWindowBlurCommit(
        () => {
          if (activeTabRef.current !== 'notebooklm') {
            setActiveTab('notebooklm');
          }
          if (activeWs?.mode === 'onenote-only') {
            setIsOneNoteOpen(false);
            setIsGeminiWorkspaceOpen(false);
            patchWorkspaceViewMemory(activeWorkspaceIdRef.current, { activeSurface: 'onenote' });
            return;
          }
          if (activeWs?.mode === 'ide-only') {
            setIsOneNoteOpen(false);
            setIsGeminiWorkspaceOpen(false);
            return;
          }
          if (surface === 'gemini') {
            setIsOneNoteOpen(false);
            setIsGeminiWorkspaceOpen(true);
          } else if (surface === 'onenote') {
            setIsGeminiWorkspaceOpen(false);
            setIsOneNoteOpen(true);
          } else {
            setIsOneNoteOpen(false);
            setIsGeminiWorkspaceOpen(false);
          }
          patchWorkspaceViewMemory(activeWorkspaceIdRef.current, { activeSurface: surface });
        },
        {
          mode: 'full',
          nextTab: 'notebooklm',
          nextStudioSurface:
            activeWs?.mode === 'onenote-only'
              ? 'onenote'
              : activeWs?.mode === 'ide-only'
              ? 'notebooklm'
              : surface,
        }
      );
    },
    [scheduleWindowBlurCommit]
  );
  const handleSlideExitWorkspace = useCallback(() => {
    const stack = navBackStackRef.current;
    let lastOutsideIdx = -1;
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i].kind === 'tab') {
        lastOutsideIdx = i;
        break;
      }
    }

    const fallbackTab = previousTabBeforeWorkspaceRef.current;
    const isOutsideTab = (
      tab: ActiveTab | undefined
    ): tab is 'lander' | 'dashboard' | 'library' | 'analytics' | 'settings' =>
      tab === 'lander' ||
      tab === 'dashboard' ||
      tab === 'library' ||
      tab === 'analytics' ||
      tab === 'settings';
    const destTab: 'lander' | 'dashboard' | 'library' | 'analytics' | 'settings' =
      lastOutsideIdx >= 0
        ? (stack[lastOutsideIdx] as Extract<NavHistoryEntry, { kind: 'tab' }>).tab
        : isOutsideTab(fallbackTab)
        ? fallbackTab
        : 'dashboard';

    const nextStack = lastOutsideIdx >= 0 ? stack.slice(0, lastOutsideIdx) : [];
    navBackStackRef.current = nextStack;

    const destKey = `tab:${destTab}`;
    const remainingTop =
      [...nextStack]
        .reverse()
        .find(
          (item) =>
            item.key !== destKey &&
            (item.kind !== 'workspace' ||
              workspacesRef.current.some((w) => w.id === item.workspaceId))
        ) || null;
    setBackNavTarget(remainingTop);

    const remainingOutside =
      [...nextStack]
        .reverse()
        .find((item): item is Extract<NavHistoryEntry, { kind: 'tab' }> => item.kind === 'tab') || null;
    setOutsideWorkspaceTarget(remainingOutside ? { tab: remainingOutside.tab, label: remainingOutside.label } : null);

    setSurfaceTransitionMode('frost');
    setIsWorkspaceSelectorOpen(false);
    scheduleWindowBlurCommit(
      () => {
        isApplyingNavBackRef.current = true;
        setIsOneNoteOpen(false);
        setIsGeminiWorkspaceOpen(false);
        setActiveTab(destTab);
        if (typeof window !== 'undefined' && destTab !== 'library') {
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
      },
      { mode: 'full', nextTab: destTab, nextStudioSurface: null }
    );
  }, [scheduleWindowBlurCommit]);

  const currentNavSurface: 'notebooklm' | 'onenote' | 'gemini' =
    activeWorkspace?.mode === 'onenote-only'
      ? 'onenote'
      : isGeminiWorkspaceOpen
      ? 'gemini'
      : isOneNoteOpen
      ? 'onenote'
      : 'notebooklm';

  useEffect(() => {
    if (!isAuthenticated) {
      navBackStackRef.current = [];
      navCurrentEntryRef.current = null;
      hasEnteredAppHistoryRef.current = false;
      isApplyingNavBackRef.current = false;
      setBackNavTarget(null);
      setOutsideWorkspaceTarget(null);
      return;
    }

    const resolveTabLabel = (tab: 'lander' | 'dashboard' | 'library' | 'analytics' | 'settings') => {
      switch (tab) {
        case 'dashboard':
          return 'Dashboard';
        case 'library':
          return 'Library';
        case 'analytics':
          return 'Analytics';
        case 'settings':
          return 'Settings';
        case 'lander':
          return 'Home';
      }
    };

    const currentEntry: NavHistoryEntry | null =
      isInsideWorkspaceView && activeWorkspace?.id
        ? {
            key: `ws:${activeWorkspace.id}`,
            kind: 'workspace',
            workspaceId: activeWorkspace.id,
            surface: currentNavSurface,
            label: activeWorkspace.name || 'Workspace',
          }
        : activeTab === 'lander' ||
          activeTab === 'dashboard' ||
          activeTab === 'library' ||
          activeTab === 'analytics' ||
          activeTab === 'settings'
        ? {
            key: `tab:${activeTab}`,
            kind: 'tab',
            tab: activeTab,
            label: resolveTabLabel(activeTab),
          }
        : null;

    if (!currentEntry) return;

    const prev = navCurrentEntryRef.current;
    if (!prev) {
      navCurrentEntryRef.current = currentEntry;
      if (currentEntry.kind !== 'tab' || currentEntry.tab !== 'lander') {
        hasEnteredAppHistoryRef.current = true;
      }
      return;
    }

    if (prev.key === currentEntry.key) {
      navCurrentEntryRef.current = currentEntry;
      return;
    }

    if (isApplyingNavBackRef.current) {
      isApplyingNavBackRef.current = false;
      navCurrentEntryRef.current = currentEntry;
    } else if (prev.kind === 'tab' && prev.tab === 'lander' && !hasEnteredAppHistoryRef.current) {
      hasEnteredAppHistoryRef.current = true;
      navCurrentEntryRef.current = currentEntry;
    } else {
      const stack = navBackStackRef.current;
      if (stack.length === 0 || stack[stack.length - 1].key !== prev.key) {
        navBackStackRef.current = [...stack.slice(-23), prev];
      }
      navCurrentEntryRef.current = currentEntry;
      if (currentEntry.kind !== 'tab' || currentEntry.tab !== 'lander') {
        hasEnteredAppHistoryRef.current = true;
      }
    }

    const validTop =
      [...navBackStackRef.current]
        .reverse()
        .find(
          (item) =>
            item.key !== currentEntry.key &&
            (item.kind !== 'workspace' ||
              workspacesRef.current.some((w) => w.id === item.workspaceId))
        ) || null;
    setBackNavTarget(validTop);
    const lastOutside =
      [...navBackStackRef.current]
        .reverse()
        .find((item): item is Extract<NavHistoryEntry, { kind: 'tab' }> => item.kind === 'tab') || null;
    setOutsideWorkspaceTarget(lastOutside ? { tab: lastOutside.tab, label: lastOutside.label } : null);
  }, [
    isAuthenticated,
    isInsideWorkspaceView,
    activeWorkspace?.id,
    activeWorkspace?.name,
    activeTab,
    currentNavSurface,
  ]);

  const handleDragHeaderBack = useCallback(() => {
    // When on a workspace, preserve exiting cleanly back to Dashboard
    if (
      activeTabRef.current === 'notebooklm' ||
      isOneNoteOpenRef.current ||
      isGeminiOpenRef.current
    ) {
      handleSlideExitWorkspace();
      return;
    }

    const curKey = navCurrentEntryRef.current?.key;
    const nextStack = [...navBackStackRef.current];
    let target: NavHistoryEntry | null = null;
    while (nextStack.length > 0) {
      const candidate = nextStack.pop()!;
      if (candidate.key === curKey) continue;
      if (
        candidate.kind === 'workspace' &&
        !workspacesRef.current.some((w) => w.id === candidate.workspaceId)
      ) {
        continue;
      }
      target = candidate;
      break;
    }

    if (!target) return;

    navBackStackRef.current = nextStack;
    const remainingTop =
      [...nextStack]
        .reverse()
        .find(
          (item) =>
            item.key !== target!.key &&
            (item.kind !== 'workspace' ||
              workspacesRef.current.some((w) => w.id === item.workspaceId))
        ) || null;
    setBackNavTarget(remainingTop);
    const remainingOutside =
      [...nextStack]
        .reverse()
        .find((item): item is Extract<NavHistoryEntry, { kind: 'tab' }> => item.kind === 'tab') || null;
    setOutsideWorkspaceTarget(remainingOutside ? { tab: remainingOutside.tab, label: remainingOutside.label } : null);

    setSurfaceTransitionMode('frost');
    setIsWorkspaceSelectorOpen(false);

    if (target.kind === 'workspace') {
      const targetWs = workspacesRef.current.find((w) => w.id === target!.workspaceId);
      const resumeSurface =
        targetWs?.mode === 'onenote-only'
          ? 'onenote'
          : targetWs?.mode === 'ide-only'
          ? 'notebooklm'
          : target.surface || getWorkspaceViewMemory(target.workspaceId).activeSurface || 'notebooklm';
      scheduleWindowBlurCommit(
        () => {
          isApplyingNavBackRef.current = true;
          setActiveWorkspaceId(target!.workspaceId);
          setActiveTab('notebooklm');
          if (targetWs?.mode === 'onenote-only' || targetWs?.mode === 'ide-only') {
            setIsOneNoteOpen(false);
            setIsGeminiWorkspaceOpen(false);
          } else {
            setIsOneNoteOpen(resumeSurface === 'onenote');
            setIsGeminiWorkspaceOpen(resumeSurface === 'gemini');
          }
        },
        {
          mode: 'full',
          nextTab: 'notebooklm',
          nextStudioSurface: resumeSurface,
          timingPreset: 'workspace-open',
        }
      );
    } else {
      const destTab = target.tab;
      scheduleWindowBlurCommit(
        () => {
          isApplyingNavBackRef.current = true;
          setIsOneNoteOpen(false);
          setIsGeminiWorkspaceOpen(false);
          setActiveTab(destTab);
          if (typeof window !== 'undefined' && destTab !== 'library') {
            window.scrollTo({ top: 0, behavior: 'auto' });
          }
        },
        {
          mode: 'full',
          nextTab: destTab,
          nextStudioSurface: null,
        }
      );
    }
  }, [handleSlideExitWorkspace, scheduleWindowBlurCommit]);

  // Native mobile/browser Back gesture support: push a history sentinel inside workspaces so hardware/edge Back returns to Dashboard instead of exiting the site
  const isHandlingPopstateBackRef = useRef(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isAuthenticated || !isInsideWorkspaceView) {
      if (window.history.state?.aetherWorkspaceSentinel) {
        if (isHandlingPopstateBackRef.current) {
          isHandlingPopstateBackRef.current = false;
        } else {
          try {
            window.history.replaceState(null, '');
          } catch {
            // Ignore history restrictions in sandboxed frames
          }
        }
      } else {
        isHandlingPopstateBackRef.current = false;
      }
      return;
    }

    if (!window.history.state?.aetherWorkspaceSentinel) {
      try {
        window.history.pushState(
          { aetherWorkspaceSentinel: true, workspaceId: activeWorkspace?.id || '' },
          ''
        );
      } catch {
        // Ignore history restrictions
      }
    }

    const handlePopState = () => {
      if (!isAuthenticated || !isInsideWorkspaceView) return;
      isHandlingPopstateBackRef.current = true;
      handleSlideExitWorkspace();
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isAuthenticated, isInsideWorkspaceView, activeWorkspace?.id, handleSlideExitWorkspace]);

  const handleBackToLibraryFromOneNote = useCallback(() => {
    setSurfaceTransitionMode('frost');
    scheduleWindowBlurCommit(
      () => {
        setIsOneNoteOpen(false);
        setIsGeminiWorkspaceOpen(false);
        setActiveTab('library');
      },
      { mode: 'full', nextTab: 'library', nextStudioSurface: null }
    );
  }, [scheduleWindowBlurCommit]);
  const handleBackFromNotebookLM = useCallback(() => {
    setSurfaceTransitionMode('frost');
    const prev = previousTabBeforeWorkspaceRef.current;
    const nextTab: ActiveTab = prev && prev !== 'notebooklm' ? prev : 'dashboard';
    scheduleWindowBlurCommit(
      () => {
        setIsOneNoteOpen(false);
        setIsGeminiWorkspaceOpen(false);
        setActiveTab(nextTab);
      },
      { mode: 'full', nextTab, nextStudioSurface: null }
    );
  }, [scheduleWindowBlurCommit]);
  const handleChangeModelGlobal = useCallback(
    (m: string) => {
      const normalized = mapClientRestModel(m);
      lastLocalModelChangeAtRef.current = Date.now();
      setSelectedModel(normalized);
      try {
        localStorage.setItem(LAST_AI_MODEL_STORAGE_KEY, normalized);
      } catch {
        // Ignore storage quota errors
      }
      logAudit('Model Changed', `Switched AI model to ${normalized}`, 'ai');
    },
    [logAudit]
  );
  const handleToggleThinkingGlobal = useCallback(
    (t: boolean) => {
      setEnableThinking(t);
      logAudit('Thinking Mode', `High thinking reasoning set to ${t ? 'ON' : 'OFF'}`, 'ai');
    },
    [logAudit]
  );
  const handleSelectHeaderTab = useCallback(
    (tab: ActiveTab) => {
      const cur = activeTabRef.current;
      setIsWorkspaceSelectorOpen(false);
      if (
        cur === tab &&
        !isOneNoteOpenRef.current &&
        !isGeminiOpenRef.current &&
        windowBlurPhaseRef.current === 'idle'
      ) {
        return;
      }
      const activeWs = workspacesRef.current.find((w) => w.id === activeWorkspaceIdRef.current);
      if (
        cur === 'notebooklm' &&
        tab !== 'notebooklm' &&
        activeWs &&
        !activeWs.isClosed &&
        activeWs.mode !== 'onenote-only' &&
        activeWs.mode !== 'ide-only'
      ) {
        const leavingSurface: 'notebooklm' | 'onenote' | 'gemini' = isOneNoteOpenRef.current
          ? 'onenote'
          : isGeminiOpenRef.current
          ? 'gemini'
          : 'notebooklm';
        patchWorkspaceViewMemory(activeWs.id, { activeSurface: leavingSurface });
        scheduleWorkspaceViewMemoryFlush();
      }
      const resumeSurface: 'notebooklm' | 'onenote' | 'gemini' =
        tab === 'notebooklm' && activeWs
          ? activeWs.mode === 'onenote-only'
            ? 'onenote'
            : activeWs.mode === 'ide-only'
            ? 'notebooklm'
            : activeWs.isClosed
            ? 'notebooklm'
            : getWorkspaceViewMemory(activeWs.id).activeSurface || 'notebooklm'
          : 'notebooklm';
      if (tab === 'settings' && cur !== 'settings') {
        previousTabBeforeSettingsRef.current = cur === 'lander' ? 'dashboard' : cur;
      }
      if (tab === 'notebooklm' && cur !== 'notebooklm') {
        previousTabBeforeWorkspaceRef.current =
          cur === 'lander' || cur === 'settings' ? 'dashboard' : cur;
      }
      const closedActiveId = pendingClosedActiveWsIdRef.current;
      pendingClosedActiveWsIdRef.current = null;
      setSurfaceTransitionMode('frost');
      scheduleWindowBlurCommit(
        () => {
          if (tab === 'library') {
            setLibraryFolderSignal(null);
          }
          if (closedActiveId && tab !== 'notebooklm') {
            setActiveWorkspaceId('');
          }
          setActiveTab(tab);
          if (tab === 'notebooklm') {
            if (activeWs?.mode === 'onenote-only' || activeWs?.mode === 'ide-only') {
              setIsOneNoteOpen(false);
              setIsGeminiWorkspaceOpen(false);
            } else {
              setIsOneNoteOpen(resumeSurface === 'onenote');
              setIsGeminiWorkspaceOpen(resumeSurface === 'gemini');
            }
          } else {
            if (tab !== 'onenote') setIsOneNoteOpen(false);
            if (tab !== 'gemini') setIsGeminiWorkspaceOpen(false);
          }
          if (typeof window !== 'undefined' && tab !== 'notebooklm' && tab !== 'library') {
            window.scrollTo({ top: 0, behavior: 'auto' });
          }
        },
        {
          mode: 'full',
          nextTab: tab,
          nextStudioSurface: tab === 'notebooklm' ? resumeSurface : null,
          timingPreset: tab === 'notebooklm' ? 'workspace-open' : 'default',
        }
      );
    },
    [scheduleWindowBlurCommit]
  );
  const handleToggleMobileSettingsTab = useCallback(() => {
    const cur = activeTabRef.current;
    const nextTab: ActiveTab =
      cur === 'settings'
        ? previousTabBeforeSettingsRef.current && previousTabBeforeSettingsRef.current !== 'settings'
          ? previousTabBeforeSettingsRef.current
          : 'dashboard'
        : 'settings';
    if (cur !== 'settings') {
      previousTabBeforeSettingsRef.current = cur === 'lander' ? 'dashboard' : cur;
    }
    setSurfaceTransitionMode('frost');
    setIsWorkspaceSelectorOpen(false);
    scheduleWindowBlurCommit(
      () => {
        setActiveTab(nextTab);
        setIsOneNoteOpen(false);
        setIsGeminiWorkspaceOpen(false);
      },
      { mode: 'full', nextTab, nextStudioSurface: null }
    );
  }, [scheduleWindowBlurCommit]);
  const handleDashboardSearchSelect = useCallback(
    (q: string) => {
      logAudit('Search Performed', `Queried for "${q}" across knowledge store`, 'system');
    },
    [logAudit]
  );
  const handleDashboardOpenOneNote = useCallback(() => {
    setSurfaceTransitionMode('frost');
    scheduleWindowBlurCommit(
      () => {
        if (activeWorkspace?.mode === 'onenote-only' || activeWorkspace?.mode === 'ide-only') {
          setIsOneNoteOpen(false);
          setIsGeminiWorkspaceOpen(false);
          setActiveTab('notebooklm');
        } else {
          setActiveTab('notebooklm');
          setIsGeminiWorkspaceOpen(false);
          setIsOneNoteOpen(true);
        }
      },
      {
        mode: 'full',
        nextTab: 'notebooklm',
        nextStudioSurface: 'onenote',
        timingPreset: 'workspace-open',
      }
    );
  }, [activeWorkspace?.mode, scheduleWindowBlurCommit]);
  const handleDismissActiveExpiredNotice = useCallback(
    () => handleDismissExpiredNotice(activeWorkspace?.id),
    [handleDismissExpiredNotice, activeWorkspace?.id]
  );
  const handleCreateAssortedWorkspace = useCallback(
    (name?: string, desc?: string) => handleCreateNewWorkspace('Assorted Workspaces', name, desc),
    [handleCreateNewWorkspace]
  );
  const handleReorderFoldersStable = useCallback((newFolders: string[]) => {
    setFolders(newFolders);
  }, []);
  const handleCreateWorkspaceInFolderStable = useCallback((folder: string) => {
    setCreateModalTargetFolder(folder);
    setIsCreateModalOpen(true);
  }, []);

  // Command Palette & Global Keyboard Shortcuts
  const [commandPaletteState, setCommandPaletteState] = useState<{
    open: boolean;
    mode: 'search' | 'shortcuts';
  }>({ open: false, mode: 'search' });

  const handleOpenCommandPalette = useCallback((mode: 'search' | 'shortcuts' = 'search') => {
    setIsWorkspaceSelectorOpen(false);
    setCommandPaletteState({ open: true, mode });
  }, []);

  const handleCloseCommandPalette = useCallback(() => {
    setCommandPaletteState((prev) => (prev.open ? { ...prev, open: false } : prev));
  }, []);

  const handleToggleDarkModePalette = useCallback(() => {
    handleToggleDarkMode(!darkMode);
  }, [darkMode, handleToggleDarkMode]);

  const handleJumpToWorkspaceTarget = useCallback(
    (target: CommandPaletteActionTarget) => {
      if (target.tab && !target.workspaceId) {
        handleSelectHeaderTab(target.tab);
        return;
      }

      const targetWsId = target.workspaceId || activeWorkspaceIdRef.current;
      if (!targetWsId) return;

      const outgoingId = activeWorkspaceIdRef.current;
      const outgoingWs = outgoingId
        ? workspacesRef.current.find((w) => w.id === outgoingId)
        : undefined;
      if (
        outgoingId &&
        outgoingId !== targetWsId &&
        outgoingWs &&
        !outgoingWs.isClosed &&
        outgoingWs.mode !== 'onenote-only' &&
        outgoingWs.mode !== 'ide-only' &&
        activeTabRef.current === 'notebooklm'
      ) {
        const outgoingSurface: 'notebooklm' | 'onenote' | 'gemini' = isOneNoteOpenRef.current
          ? 'onenote'
          : isGeminiOpenRef.current
          ? 'gemini'
          : 'notebooklm';
        patchWorkspaceViewMemory(outgoingId, { activeSurface: outgoingSurface });
      }

      const targetWs = workspacesRef.current.find((w) => w.id === targetWsId);
      const nextSurface: 'notebooklm' | 'onenote' | 'gemini' =
        targetWs?.mode === 'onenote-only'
          ? 'onenote'
          : targetWs?.mode === 'ide-only'
          ? 'notebooklm'
          : target.studioSurface || getWorkspaceViewMemory(targetWsId).activeSurface || 'notebooklm';

      patchWorkspaceViewMemory(targetWsId, { activeSurface: nextSurface });
      scheduleWorkspaceViewMemoryFlush();

      pendingClosedActiveWsIdRef.current = null;
      setSurfaceTransitionMode('frost');
      setIsWorkspaceSelectorOpen(false);

      const wasInWorkspace = activeTabRef.current === 'notebooklm';
      scheduleWindowBlurCommit(
        () => {
          setWorkspaces((prev) => {
            const found = prev.find((w) => w.id === targetWsId);
            if (!found || !found.isClosed) return prev;
            return prev.map((w) =>
              w.id === targetWsId
                ? { ...w, isClosed: false, lastOpenedAt: 'Just now', updatedAt: 'Just now' }
                : w
            );
          });
          setActiveWorkspaceId(targetWsId);
          setActiveTab('notebooklm');
          setIsWorkspaceSelectorOpen(false);

          if (targetWs?.mode === 'onenote-only' || targetWs?.mode === 'ide-only') {
            setIsOneNoteOpen(false);
            setIsGeminiWorkspaceOpen(false);
          } else {
            setIsOneNoteOpen(nextSurface === 'onenote');
            setIsGeminiWorkspaceOpen(nextSurface === 'gemini');
          }
        },
        {
          mode: 'full',
          nextTab: 'notebooklm',
          nextStudioSurface: nextSurface,
          timingPreset: wasInWorkspace ? 'default' : 'workspace-open',
        }
      );
    },
    [handleSelectHeaderTab, scheduleWindowBlurCommit]
  );

  // Sequential idle chunk pre-warming + offscreen pre-rendering of unvisited main tabs
  // so first-ever opens of Settings / Library / Analytics / Dashboard have zero mount spike.
  const isInActiveWorkspaceApp = isAuthenticated && activeTab !== 'lander';
  useEffect(() => {
    if (!isInActiveWorkspaceApp) return;
    let cancelled = false;
    const warmStages: Array<{ loader: () => Promise<unknown>; mountTab?: WarmMainTab }> = [
      { loader: loadSettingsView, mountTab: 'settings' },
      { loader: loadLibraryView, mountTab: 'library' },
      { loader: loadAnalyticsView, mountTab: 'analytics' },
      { loader: loadNotebookLMView },
      { loader: loadOneNoteWorkspace },
      { loader: loadGeminiWorkspace },
      { loader: loadFloatingGeminiChat },
    ];
    let idx = 0;
    let timerId: number | null = null;
    let idleId: number | null = null;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const enqueueIdle = (cb: () => void, delayMs: number, idleTimeoutMs: number) => {
      if (cancelled) return;
      timerId = window.setTimeout(() => {
        timerId = null;
        if (cancelled) return;
        if (typeof win.requestIdleCallback === 'function') {
          idleId = win.requestIdleCallback(
            () => {
              idleId = null;
              if (!cancelled) cb();
            },
            { timeout: idleTimeoutMs }
          );
        } else {
          cb();
        }
      }, delayMs);
    };

    const runNextStage = () => {
      if (cancelled || idx >= warmStages.length) return;
      // Never pre-mount while a window transition animation is running
      if (windowBlurPhaseRef.current !== 'idle') {
        enqueueIdle(runNextStage, 240, 800);
        return;
      }

      const stage = warmStages[idx++];
      stage
        .loader()
        .then(() => {
          if (cancelled) return;
          const targetTab = stage.mountTab;
          if (!targetTab || getLowEndMode()) return;
          const mountNow = () => {
            if (cancelled) return;
            if (windowBlurPhaseRef.current !== 'idle') {
              enqueueIdle(mountNow, 220, 700);
              return;
            }
            setVisitedMainTabs((prev) =>
              prev.includes(targetTab) ? prev : [...prev, targetTab]
            );
          };
          enqueueIdle(mountNow, 60, 900);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled && idx < warmStages.length) {
            const gapMs = stage.mountTab ? (getLowEndMode() ? 420 : 280) : 90;
            enqueueIdle(runNextStage, gapMs, 1100);
          }
        });
    };

    enqueueIdle(runNextStage, 350, 1000);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
      }
    };
  }, [isInActiveWorkspaceApp]);

  // Nightcore Mouse (Beta) global configuration & deep-link jump signal for SettingsView
  const [nightcoreMouseConfig, updateNightcoreMouseConfig] = useNightcoreMouseConfig();
  const [settingsTabSignal, setSettingsTabSignal] = useState<{
    tab: SettingsTabId;
    nonce: number;
  } | null>(null);

  const handleTryNightcoreMouse = useCallback(() => {
    updateNightcoreMouseConfig((prev) => ({ ...prev, enabled: true }));
    setSettingsTabSignal({ tab: 'nightcore-mouse', nonce: Date.now() });
    logAudit(
      'Nightcore Mouse (Beta)',
      `Activated hands-free dwell click (${formatNightcoreSeconds(nightcoreMouseConfig.dwellMs)}s)`,
      'system'
    );
    handleSelectHeaderTab('settings');
  }, [updateNightcoreMouseConfig, logAudit, nightcoreMouseConfig.dwellMs, handleSelectHeaderTab]);

  const handleEnableLowEndModeFromNotif = useCallback(() => {
    setLowEndMode(true);
    setSettingsTabSignal({ tab: 'general', nonce: Date.now() });
    logAudit('Low-End Mode (Beta)', 'Enabled Low-End Mode from Notification Center', 'system');
    handleSelectHeaderTab('settings');
  }, [setLowEndMode, logAudit, handleSelectHeaderTab]);

  const handleOpenEncryptedBackupFromNotif = useCallback(() => {
    setSettingsTabSignal({ tab: 'general', nonce: Date.now() });
    handleSelectHeaderTab('settings');
  }, [handleSelectHeaderTab]);

  const handleToggleNotifications = useCallback(() => {
    window.dispatchEvent(new CustomEvent('aether-toggle-notifications'));
  }, []);

  const handleSelectGpuPromptChoice = useCallback(
    (choice: GpuTierChoice) => {
      applyGpuPromptChoice(choice);
      setIsGpuPromptOpen(false);
      logAudit(
        'Hardware Profile Selected',
        choice === 'nasa-gpu'
          ? 'Selected NASA PC (Dedicated GPU) — full visuals enabled'
          : 'Selected Integrated / Study Laptop — Low-End Mode enabled',
        'system'
      );
    },
    [logAudit]
  );

  const handleDismissGpuPrompt = useCallback(() => {
    markGpuPromptAnswered();
    setIsGpuPromptOpen(false);
  }, []);

  const handleJumpToDashboard = useCallback(
    () => handleSelectHeaderTab('dashboard'),
    [handleSelectHeaderTab]
  );

  const handleJumpToAnalytics = useCallback(
    () => handleSelectHeaderTab('analytics'),
    [handleSelectHeaderTab]
  );

  const handleChangeIconPack = useCallback(
    (pack: IconPackId) => {
      setIconPack((prev) => {
        if (pack === prev) return prev;
        scheduleWindowBlurCommit(
          () => {
            setIconPack(pack);
            logAudit('Icon Pack Changed', `Switched icon pack to ${pack}`, 'system');
          },
          { mode: 'full' }
        );
        return prev;
      });
    },
    [logAudit, scheduleWindowBlurCommit]
  );

  const handleChangeBackgroundTexture = useCallback(
    (tex: BackgroundTextureId) => {
      setBackgroundTexture((prev) => {
        if (tex === prev) return prev;
        scheduleWindowBlurCommit(
          () => {
            setBackgroundTexture(tex);
            logAudit('Background Texture Changed', `Switched background texture to ${tex}`, 'system');
          },
          { mode: 'full' }
        );
        return prev;
      });
    },
    [logAudit, scheduleWindowBlurCommit]
  );

  const handleChangeCursorStyle = useCallback(
    (s: CursorStyleId) => {
      setCursorStyle(s);
      logAudit('Cursor Style Changed', `Set pointer cursor style to ${s}`, 'system');
    },
    [logAudit]
  );

  const handleToggleSmoothScrollSetting = useCallback(
    (val: boolean) => {
      setSmoothScroll(val);
      logAudit('Smooth Scrolling', `Smooth momentum scrolling set to ${val ? 'ON' : 'OFF'}`, 'system');
    },
    [logAudit]
  );

  const handleCloseCreateModal = useCallback(() => {
    setIsCreateModalOpen(false);
    setCreateModalTargetFolder(null);
  }, []);

  const handleEnterLanderApp = useCallback(() => {
    if (
      Boolean(firebaseUserRef.current) ||
      (authProfileRef.current && authProfileRef.current.isGuest)
    ) {
      setIsAuthenticated(true);
      scheduleWindowBlurCommit(
        () => {
          setActiveTab('dashboard');
        },
        { mode: 'full', nextTab: 'dashboard', nextStudioSurface: null }
      );
    } else {
      setIsAuthModalOpen(true);
    }
  }, [scheduleWindowBlurCommit]);

  const handleHoldEscExitWorkspace = useCallback(() => {
    if (
      activeWorkspaceRef.current?.mode === 'onenote-only' ||
      activeWorkspaceRef.current?.mode === 'ide-only'
    ) {
      handleBackToLibraryFromOneNote();
    } else {
      handleSlideExitWorkspace();
    }
  }, [handleBackToLibraryFromOneNote, handleSlideExitWorkspace]);

  const allAvailablePaletteMeta = useMemo(
    () => [
      ...PALETTES.map((p) => ({ id: p.id, name: p.name, isSolid: Boolean(p.isSolid) })),
      ...SOLID_PALETTES.map((p) => ({ id: p.id, name: p.name, isSolid: true })),
      ...savedCustomPalettes.map((p) => ({
        id: `custom:${p.id}`,
        name: p.name,
        isSolid: false,
      })),
      ...savedCustomSolidPalettes.map((p) => ({
        id: `custom-solid:${p.id}`,
        name: p.name,
        isSolid: true,
      })),
    ],
    [savedCustomPalettes, savedCustomSolidPalettes]
  );

  const activeStudioSurfaceForEclipse: 'notebooklm' | 'onenote' | 'gemini' | null =
    activeTab !== 'notebooklm'
      ? null
      : activeWorkspace?.mode === 'onenote-only'
      ? 'onenote'
      : isGeminiWorkspaceOpen
      ? 'gemini'
      : isOneNoteOpen
      ? 'onenote'
      : 'notebooklm';

  const eclipseControlContext = useMemo<EclipseAppControlContext>(
    () => ({
      activeTab,
      activeWorkspaceId,
      activeStudioSurface: activeStudioSurfaceForEclipse,
      tasks,
      timetableSlots,
      reminders: eclipseReminders,
      scratchpadNotes,
      board: boardState,
      planners,
      syllabusCourses,
      examSchedules,
      localCalendarEvents,
      dashboardCards,
      workspaces,
      folders,
      settings: {
        darkMode,
        activePaletteId,
        activePaletteName: activePalette.name,
        palettes: allAvailablePaletteMeta,
        iconPack,
        backgroundTexture,
        lowEndMode,
        smoothScroll,
        cursorStyle,
        cursorColorAdapter,
        glowMultiplier,
        blurTransitionSpeed,
        disableSourceArchiving,
        selectedModel,
        availableModels: AVAILABLE_GEMINI_MODELS.map((m) => ({ id: m.id, label: m.name })),
        enableThinking,
        nightcoreMouse: {
          enabled: nightcoreMouseConfig.enabled,
          dwellMs: nightcoreMouseConfig.dwellMs,
        },
        personalization: {
          customName: geminiPersonalization.customName,
          geminiName: geminiPersonalization.geminiName,
          eclipseName: geminiPersonalization.eclipseName,
          sharePersonalizationSettings: geminiPersonalization.sharePersonalizationSettings,
          memoryLevel: geminiPersonalization.memoryLevel,
          eclipseMemoryLevel: geminiPersonalization.eclipseMemoryLevel,
          customInstructions: geminiPersonalization.customInstructions,
          eclipseCustomInstructions: geminiPersonalization.eclipseCustomInstructions,
          memories: geminiPersonalization.memories.map((m) => ({
            id: m.id,
            text: m.text,
            category: m.category,
          })),
        },
      },
      analytics: {
        dailyStudySeconds,
        workspaceSeconds,
        auditLogs,
      },
    }),
    [
      activeTab,
      activeWorkspaceId,
      activeStudioSurfaceForEclipse,
      tasks,
      timetableSlots,
      eclipseReminders,
      scratchpadNotes,
      boardState,
      planners,
      syllabusCourses,
      examSchedules,
      localCalendarEvents,
      dashboardCards,
      workspaces,
      folders,
      darkMode,
      activePaletteId,
      activePalette.name,
      allAvailablePaletteMeta,
      iconPack,
      backgroundTexture,
      lowEndMode,
      smoothScroll,
      cursorStyle,
      cursorColorAdapter,
      glowMultiplier,
      blurTransitionSpeed,
      disableSourceArchiving,
      selectedModel,
      enableThinking,
      nightcoreMouseConfig.enabled,
      nightcoreMouseConfig.dwellMs,
      geminiPersonalization,
      dailyStudySeconds,
      workspaceSeconds,
      auditLogs,
    ]
  );

  const eclipseControlContextRef = useRef(eclipseControlContext);
  eclipseControlContextRef.current = eclipseControlContext;
  const getEclipseControlContext = useCallback(() => eclipseControlContextRef.current, []);

  const handleApplyEclipseAction = useCallback(
    async (proposal: EclipseProposedAction): Promise<{ ok: boolean; summary: string }> => {
      const p = proposal.payload || {};

      const normalizeDay = (val: unknown): WeekdayShort | null => {
        if (typeof val !== 'string') return null;
        const clean = val.trim().slice(0, 3).toLowerCase();
        const found = WEEKDAY_ORDER.find((d) => d.toLowerCase() === clean);
        return found || null;
      };

      const normalizeSlotKind = (val: unknown): TimetableSlot['kind'] => {
        const valid: TimetableSlot['kind'][] = [
          'Lecture',
          'Lab',
          'Tutorial',
          'Study',
          'Task',
          'Workshop',
          'Break',
        ];
        if (typeof val === 'string') {
          const matched = valid.find((k) => k.toLowerCase() === val.trim().toLowerCase());
          if (matched) return matched;
          if (/class|course/i.test(val)) return 'Lecture';
        }
        return 'Lecture';
      };

      const findWorkspaceMatch = (rawId?: unknown, rawName?: unknown): Workspace | undefined => {
        const wsId = typeof rawId === 'string' ? rawId.trim() : '';
        const wsName = typeof rawName === 'string' ? rawName.trim().toLowerCase() : '';
        if (wsId) {
          const byId = workspacesRef.current.find((w) => w.id === wsId);
          if (byId) return byId;
        }
        if (wsName) {
          const exact = workspacesRef.current.find((w) => w.name.toLowerCase() === wsName);
          if (exact) return exact;
          const partial = workspacesRef.current.find((w) => w.name.toLowerCase().includes(wsName));
          if (partial) return partial;
        }
        return undefined;
      };

      const CARD_DEFAULT_DIMENSIONS: Record<
        DashboardCardType,
        { colSpan: number; widthPct: number; height: number }
      > = {
        study_matrix: { colSpan: 12, widthPct: 100, height: 290 },
        tasks: { colSpan: 6, widthPct: 50, height: 460 },
        planner: { colSpan: 5, widthPct: 41.66, height: 460 },
        syllabus: { colSpan: 6, widthPct: 50, height: 440 },
        exam_schedule: { colSpan: 6, widthPct: 50, height: 440 },
        timetable: { colSpan: 6, widthPct: 50, height: 440 },
        study_graph: { colSpan: 6, widthPct: 50, height: 320 },
        scratchpad: { colSpan: 6, widthPct: 50, height: 380 },
        calendar: { colSpan: 6, widthPct: 50, height: 500 },
        board: { colSpan: 12, widthPct: 100, height: 480 },
      };

      try {
        switch (proposal.type) {
          case 'create_task': {
            const title = String(p.title || proposal.title || 'New Task').trim();
            const category = String(p.category || 'General').trim() || 'General';
            const priority: TaskItem['priority'] =
              p.priority === 'high' || p.priority === 'low' ? p.priority : 'medium';
            const dueAt = typeof p.dueAt === 'string' && p.dueAt.trim() ? p.dueAt.trim() : null;
            const highlighted = Boolean(p.highlighted);
            const repeatDays = Array.isArray(p.repeatDays)
              ? p.repeatDays
                  .map(normalizeDay)
                  .filter((d): d is WeekdayShort => Boolean(d))
              : undefined;
            const repeatTimes =
              p.repeatTimes && typeof p.repeatTimes === 'object'
                ? Object.entries(p.repeatTimes as Record<string, unknown>).reduce<
                    Partial<Record<WeekdayShort, string>>
                  >((acc, [k, v]) => {
                    const dayKey = normalizeDay(k);
                    if (dayKey && typeof v === 'string' && v.trim()) {
                      acc[dayKey] = v.trim();
                    }
                    return acc;
                  }, {})
                : undefined;

            handleAddTask(
              title,
              category,
              priority,
              dueAt,
              highlighted,
              repeatDays && repeatDays.length > 0 ? repeatDays : undefined,
              repeatTimes && Object.keys(repeatTimes).length > 0 ? repeatTimes : undefined
            );
            return {
              ok: true,
              summary:
                repeatDays && repeatDays.length > 0
                  ? `Created repeating task "${title}" (${repeatDays.join(', ')}) and synced to Timetable.`
                  : `Created task "${title}".`,
            };
          }

          case 'update_task': {
            const rawId = typeof p.taskId === 'string' ? p.taskId.trim() : '';
            const updatesObj =
              p.updates && typeof p.updates === 'object' ? (p.updates as Record<string, any>) : p;
            const match =
              tasksRef.current.find((t) => t.id === rawId) ||
              (typeof p.title === 'string'
                ? tasksRef.current.find(
                    (t) => t.title.toLowerCase() === String(p.title).trim().toLowerCase()
                  )
                : undefined);
            if (!match) {
              return { ok: false, summary: 'Could not find that task anymore.' };
            }
            const nextUpdates: Partial<Omit<TaskItem, 'id'>> = {};
            if (typeof updatesObj.title === 'string' && updatesObj.title.trim()) {
              nextUpdates.title = updatesObj.title.trim();
            }
            if (typeof updatesObj.category === 'string' && updatesObj.category.trim()) {
              nextUpdates.category = updatesObj.category.trim();
            }
            if (
              updatesObj.priority === 'low' ||
              updatesObj.priority === 'medium' ||
              updatesObj.priority === 'high'
            ) {
              nextUpdates.priority = updatesObj.priority;
            }
            if (typeof updatesObj.completed === 'boolean') {
              nextUpdates.completed = updatesObj.completed;
            }
            if (typeof updatesObj.highlighted === 'boolean') {
              nextUpdates.highlighted = updatesObj.highlighted;
            }
            if ('dueAt' in updatesObj) {
              nextUpdates.dueAt =
                typeof updatesObj.dueAt === 'string' && updatesObj.dueAt.trim()
                  ? updatesObj.dueAt.trim()
                  : null;
              nextUpdates.dueDate = nextUpdates.dueAt ? 'Timed' : 'No time until completion';
            }
            if (Array.isArray(updatesObj.repeatDays)) {
              nextUpdates.repeatDays = updatesObj.repeatDays
                .map(normalizeDay)
                .filter((d): d is WeekdayShort => Boolean(d));
            }
            if (updatesObj.repeatTimes && typeof updatesObj.repeatTimes === 'object') {
              nextUpdates.repeatTimes = Object.entries(
                updatesObj.repeatTimes as Record<string, unknown>
              ).reduce<Partial<Record<WeekdayShort, string>>>((acc, [k, v]) => {
                const dayKey = normalizeDay(k);
                if (dayKey && typeof v === 'string' && v.trim()) {
                  acc[dayKey] = v.trim();
                }
                return acc;
              }, {});
            }
            handleUpdateTask(match.id, nextUpdates);
            logAudit('Task Updated', `Eclipse updated "${nextUpdates.title || match.title}"`, 'task');
            return {
              ok: true,
              summary: `Updated task "${nextUpdates.title || match.title}".`,
            };
          }

          case 'delete_task': {
            const rawId = typeof p.taskId === 'string' ? p.taskId.trim() : '';
            const match =
              tasksRef.current.find((t) => t.id === rawId) ||
              (typeof p.title === 'string'
                ? tasksRef.current.find(
                    (t) => t.title.toLowerCase() === String(p.title).trim().toLowerCase()
                  )
                : undefined);
            if (!match) {
              return { ok: false, summary: 'Task was already removed or not found.' };
            }
            handleDeleteTask(match.id);
            logAudit('Task Deleted', `Eclipse deleted "${match.title}"`, 'task');
            return { ok: true, summary: `Deleted task "${match.title}".` };
          }

          case 'create_timetable_slot': {
            const day = normalizeDay(p.day) || 'Mon';
            const startTime =
              typeof p.startTime === 'string' && /^\d{1,2}:\d{2}$/.test(p.startTime.trim())
                ? p.startTime.trim().padStart(5, '0')
                : '09:00';
            const endTime =
              typeof p.endTime === 'string' && /^\d{1,2}:\d{2}$/.test(p.endTime.trim())
                ? p.endTime.trim().padStart(5, '0')
                : computeDefaultEndTime(startTime, 60);
            const subject = String(p.subject || proposal.title || 'Study Session').trim();
            const newSlot: TimetableSlot = {
              id: `tt-eclipse-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              day,
              startTime,
              endTime,
              subject,
              kind: normalizeSlotKind(p.kind),
              ...(typeof p.room === 'string' && p.room.trim() ? { room: p.room.trim() } : {}),
              ...(typeof p.linkedTaskId === 'string' && p.linkedTaskId.trim()
                ? { linkedTaskId: p.linkedTaskId.trim() }
                : {}),
            };
            const nextSlots = sortTimetableSlots([...timetableSlotsRef.current, newSlot]);
            handleUpdateTimetableSlotsImmediate(nextSlots);
            logAudit('Timetable Added', `Eclipse added ${day} ${startTime} "${subject}"`, 'task');
            return { ok: true, summary: `Added "${subject}" (${day} ${startTime}–${endTime}).` };
          }

          case 'update_timetable_slot': {
            const slotId = typeof p.slotId === 'string' ? p.slotId.trim() : '';
            const updatesObj =
              p.updates && typeof p.updates === 'object' ? (p.updates as Record<string, any>) : p;
            const match = timetableSlotsRef.current.find((s) => s.id === slotId);
            if (!match) {
              return { ok: false, summary: 'Timetable slot not found.' };
            }
            const nextSlots = sortTimetableSlots(
              timetableSlotsRef.current.map((s) => {
                if (s.id !== match.id) return s;
                const nextDay = normalizeDay(updatesObj.day) || s.day;
                const nextStart =
                  typeof updatesObj.startTime === 'string' && updatesObj.startTime.trim()
                    ? updatesObj.startTime.trim().padStart(5, '0')
                    : s.startTime;
                const nextEnd =
                  typeof updatesObj.endTime === 'string' && updatesObj.endTime.trim()
                    ? updatesObj.endTime.trim().padStart(5, '0')
                    : s.endTime;
                return {
                  ...s,
                  day: nextDay,
                  startTime: nextStart,
                  endTime: nextEnd,
                  subject:
                    typeof updatesObj.subject === 'string' && updatesObj.subject.trim()
                      ? updatesObj.subject.trim()
                      : s.subject,
                  room:
                    'room' in updatesObj
                      ? typeof updatesObj.room === 'string' && updatesObj.room.trim()
                        ? updatesObj.room.trim()
                        : undefined
                      : s.room,
                  kind: updatesObj.kind ? normalizeSlotKind(updatesObj.kind) : s.kind,
                };
              })
            );
            handleUpdateTimetableSlotsImmediate(nextSlots);
            logAudit('Timetable Updated', `Eclipse updated slot "${match.subject}"`, 'task');
            return { ok: true, summary: `Updated timetable block "${match.subject}".` };
          }

          case 'delete_timetable_slot': {
            const slotId = typeof p.slotId === 'string' ? p.slotId.trim() : '';
            const match = timetableSlotsRef.current.find((s) => s.id === slotId);
            if (!match) {
              return { ok: false, summary: 'Timetable slot already removed or not found.' };
            }
            handleUpdateTimetableSlotsImmediate(
              timetableSlotsRef.current.filter((s) => s.id !== match.id)
            );
            logAudit('Timetable Deleted', `Eclipse removed "${match.subject}"`, 'task');
            return { ok: true, summary: `Removed timetable block "${match.subject}".` };
          }

          case 'create_dashboard_card': {
            const rawType = String(p.cardType || p.type || 'tasks').trim() as DashboardCardType;
            const validType: DashboardCardType =
              rawType in CARD_DEFAULT_DIMENSIONS ? rawType : 'tasks';
            const dims = CARD_DEFAULT_DIMENSIONS[validType];
            const colSpan =
              typeof p.colSpan === 'number'
                ? Math.max(3, Math.min(12, Math.round(p.colSpan)))
                : dims.colSpan;
            const height =
              typeof p.height === 'number'
                ? Math.max(200, Math.min(820, Math.round(p.height)))
                : dims.height;
            if (validType === 'study_matrix') {
              try {
                localStorage.removeItem('aether_study_matrix_deleted_v1');
              } catch {
                // ignore
              }
            }

            const clearOrphanedPrimaryStore = (cardType: DashboardCardType) => {
              if (cardType === 'tasks') {
                handleReorderTasks([]);
              } else if (cardType === 'planner') {
                plannersRef.current = [];
                setPlanners([]);
                try {
                  localStorage.removeItem('aether_planners_v1');
                } catch {
                  // ignore
                }
              } else if (cardType === 'syllabus') {
                syllabusCoursesRef.current = [];
                setSyllabusCourses([]);
                try {
                  localStorage.removeItem('aether_syllabus_v1');
                } catch {
                  // ignore
                }
              } else if (cardType === 'exam_schedule') {
                examSchedulesRef.current = [];
                setExamSchedules([]);
                try {
                  localStorage.removeItem('aether_exam_schedule_v1');
                } catch {
                  // ignore
                }
              } else if (cardType === 'timetable') {
                handleUpdateTimetableSlotsImmediate([]);
                const defaultLunch = { startTime: '13:10', endTime: '13:15', enabled: true };
                try {
                  localStorage.removeItem('aether_timetable_v1');
                  localStorage.setItem(
                    'aether_timetable_lunch_window_v1',
                    JSON.stringify(defaultLunch)
                  );
                } catch {
                  // ignore
                }
                window.dispatchEvent(
                  new CustomEvent('aether-timetable-lunch-window-changed', { detail: defaultLunch })
                );
                setStoredTimetablePauseState({});
              } else if (cardType === 'calendar') {
                handleUpdateLocalCalendarEventsImmediate([]);
                clearHiddenGoogleEventIds();
                try {
                  localStorage.removeItem('aether_local_calendar_v1');
                } catch {
                  // ignore
                }
              } else if (cardType === 'scratchpad') {
                handleUpdateScratchpadNotesImmediate([]);
                try {
                  localStorage.removeItem('aether_scratchpad_notes_v1');
                } catch {
                  // ignore
                }
              } else if (cardType === 'board') {
                handleUpdateBoardStateImmediate(createDefaultBoardState());
                try {
                  localStorage.removeItem(BOARD_STORAGE_KEY);
                } catch {
                  // ignore
                }
              }
            };

            const nowMs = Date.now();
            const nowIso = new Date(nowMs).toISOString();
            const requestedCardTitle =
              typeof p.title === 'string' && p.title.trim() ? p.title.trim() : undefined;

            const parseScratchpadNotes = (
              src: Record<string, any>,
              fallbackTitle?: string
            ): ScratchpadNote[] => {
              const rawList = src.scratchpadNotes || src.notes || src.pads || src.tabs;
              if (Array.isArray(rawList) && rawList.length > 0) {
                const parsed = rawList
                  .map((item, idx): ScratchpadNote | null => {
                    if (typeof item === 'string') {
                      const text = item.trim();
                      if (!text) return null;
                      return {
                        id: `pad-eclipse-${nowMs}-${idx}`,
                        title:
                          (typeof src.padTitle === 'string' && src.padTitle.trim()) ||
                          fallbackTitle ||
                          (idx === 0 ? 'Quick Pad' : `Pad ${idx + 1}`),
                        content: text,
                        updatedAt: nowIso,
                      };
                    }
                    if (item && typeof item === 'object') {
                      const rawContent =
                        item.content ?? item.text ?? item.body ?? item.markdown ?? item.value ?? '';
                      const contentStr = typeof rawContent === 'string' ? rawContent : String(rawContent || '');
                      const padName =
                        (typeof item.title === 'string' && item.title.trim()) ||
                        (typeof item.name === 'string' && item.name.trim()) ||
                        fallbackTitle ||
                        (idx === 0 ? 'Quick Pad' : `Pad ${idx + 1}`);
                      if (!contentStr.trim() && !padName) return null;
                      return {
                        id:
                          typeof item.id === 'string' && item.id.trim()
                            ? item.id.trim()
                            : `pad-eclipse-${nowMs}-${idx}`,
                        title: padName,
                        content: contentStr,
                        updatedAt:
                          typeof item.updatedAt === 'string' && item.updatedAt.trim()
                            ? item.updatedAt.trim()
                            : nowIso,
                        ...(typeof item.pinned === 'boolean' ? { pinned: item.pinned } : {}),
                      };
                    }
                    return null;
                  })
                  .filter((n): n is ScratchpadNote => Boolean(n));
                if (parsed.length > 0) return parsed;
              }
              const singleContent =
                src.content ?? src.text ?? src.body ?? src.markdown ?? src.padContent ?? src.note ?? src.value;
              if (typeof singleContent === 'string' && singleContent.trim()) {
                const padName =
                  (typeof src.padTitle === 'string' && src.padTitle.trim()) ||
                  (typeof src.tabTitle === 'string' && src.tabTitle.trim()) ||
                  fallbackTitle ||
                  'Quick Pad';
                return [
                  {
                    id: `pad-eclipse-${nowMs}-0`,
                    title: padName,
                    content: singleContent.trim(),
                    updatedAt: nowIso,
                  },
                ];
              }
              return [];
            };

            const parseTasks = (rawArr: unknown): TaskItem[] => {
              if (!Array.isArray(rawArr)) return [];
              return rawArr
                .map((item, idx): TaskItem | null => {
                  if (typeof item === 'string') {
                    const t = item.trim();
                    if (!t) return null;
                    return {
                      id: `task-eclipse-${nowMs}-${idx}`,
                      title: t,
                      category: 'General',
                      priority: 'medium',
                      completed: false,
                      dueDate: 'No time until completion',
                      dueAt: null,
                    };
                  }
                  if (item && typeof item === 'object') {
                    const obj = item as Record<string, any>;
                    const title = String(obj.title || obj.name || '').trim();
                    if (!title) return null;
                    const dueAt =
                      typeof obj.dueAt === 'string' && obj.dueAt.trim() ? obj.dueAt.trim() : null;
                    const repeatDays = Array.isArray(obj.repeatDays)
                      ? obj.repeatDays
                          .map(normalizeDay)
                          .filter((d): d is WeekdayShort => Boolean(d))
                      : undefined;
                    const repeatTimes =
                      obj.repeatTimes && typeof obj.repeatTimes === 'object'
                        ? Object.entries(obj.repeatTimes as Record<string, unknown>).reduce<
                            Partial<Record<WeekdayShort, string>>
                          >((acc, [k, v]) => {
                            const dk = normalizeDay(k);
                            if (dk && typeof v === 'string' && v.trim()) acc[dk] = v.trim();
                            return acc;
                          }, {})
                        : undefined;
                    return {
                      id:
                        typeof obj.id === 'string' && obj.id.trim()
                          ? obj.id.trim()
                          : `task-eclipse-${nowMs}-${idx}`,
                      title,
                      category: String(obj.category || 'General').trim() || 'General',
                      priority:
                        obj.priority === 'high' || obj.priority === 'low' ? obj.priority : 'medium',
                      completed: Boolean(obj.completed),
                      dueDate: dueAt ? 'Timed' : 'No time until completion',
                      dueAt,
                      ...(obj.highlighted ? { highlighted: true } : {}),
                      ...(repeatDays && repeatDays.length > 0 ? { repeatDays } : {}),
                      ...(repeatTimes && Object.keys(repeatTimes).length > 0
                        ? { repeatTimes }
                        : {}),
                    };
                  }
                  return null;
                })
                .filter((t): t is TaskItem => Boolean(t));
            };

            const parsePlanners = (rawArr: unknown): PlannerEntry[] => {
              if (!Array.isArray(rawArr)) return [];
              return rawArr
                .map((item, idx): PlannerEntry | null => {
                  if (!item || typeof item !== 'object') return null;
                  const obj = item as Record<string, any>;
                  const title = String(obj.title || obj.milestone || '').trim();
                  if (!title) return null;
                  return {
                    id: `plan-eclipse-${nowMs}-${idx}`,
                    title,
                    subject: String(obj.subject || 'General').trim() || 'General',
                    timeSlot: String(obj.timeSlot || '').trim(),
                    date: String(obj.date || '').trim(),
                    milestone: String(obj.milestone || title).trim(),
                    progress:
                      typeof obj.progress === 'number'
                        ? Math.max(0, Math.min(100, Math.round(obj.progress)))
                        : 0,
                  };
                })
                .filter((entry): entry is PlannerEntry => Boolean(entry));
            };

            const parseSyllabusCourses = (rawArr: unknown): SyllabusCourse[] => {
              if (!Array.isArray(rawArr)) return [];
              return rawArr
                .map((item, idx): SyllabusCourse | null => {
                  if (!item || typeof item !== 'object') return null;
                  const obj = item as Record<string, any>;
                  const name = String(obj.name || obj.title || '').trim();
                  if (!name) return null;
                  const topics: SyllabusTopic[] = Array.isArray(obj.topics)
                    ? obj.topics
                        .map((t, tIdx): SyllabusTopic | null => {
                          if (typeof t === 'string' && t.trim()) {
                            return {
                              id: `topic-eclipse-${nowMs}-${idx}-${tIdx}`,
                              title: t.trim(),
                              completed: false,
                            };
                          }
                          if (t && typeof t === 'object') {
                            const tObj = t as Record<string, any>;
                            const tTitle = String(tObj.title || tObj.name || '').trim();
                            if (!tTitle) return null;
                            return {
                              id: `topic-eclipse-${nowMs}-${idx}-${tIdx}`,
                              title: tTitle,
                              completed: Boolean(tObj.completed),
                            };
                          }
                          return null;
                        })
                        .filter((t): t is SyllabusTopic => Boolean(t))
                    : [];
                  return {
                    id: `course-eclipse-${nowMs}-${idx}`,
                    name,
                    ...(typeof obj.code === 'string' && obj.code.trim()
                      ? { code: obj.code.trim() }
                      : {}),
                    topics,
                  };
                })
                .filter((c): c is SyllabusCourse => Boolean(c));
            };

            const parseExamSchedules = (rawArr: unknown): ExamScheduleEntry[] => {
              if (!Array.isArray(rawArr)) return [];
              return rawArr
                .map((item, idx): ExamScheduleEntry | null => {
                  if (!item || typeof item !== 'object') return null;
                  const obj = item as Record<string, any>;
                  const title = String(obj.title || obj.course || '').trim();
                  if (!title) return null;
                  return {
                    id: `exam-eclipse-${nowMs}-${idx}`,
                    course: String(obj.course || title).trim(),
                    title,
                    date: String(obj.date || '').trim(),
                    time: String(obj.time || '').trim(),
                    venue: String(obj.venue || '').trim(),
                    ...(typeof obj.notes === 'string' && obj.notes.trim()
                      ? { notes: obj.notes.trim() }
                      : {}),
                  };
                })
                .filter((e): e is ExamScheduleEntry => Boolean(e));
            };

            const parseTimetableSlots = (rawArr: unknown): TimetableSlot[] => {
              if (!Array.isArray(rawArr)) return [];
              return rawArr
                .map((item, idx): TimetableSlot | null => {
                  if (!item || typeof item !== 'object') return null;
                  const obj = item as Record<string, any>;
                  const subject = String(obj.subject || obj.title || '').trim();
                  if (!subject) return null;
                  const day = normalizeDay(obj.day) || 'Mon';
                  const startTime =
                    typeof obj.startTime === 'string' && /^\d{1,2}:\d{2}$/.test(obj.startTime.trim())
                      ? obj.startTime.trim().padStart(5, '0')
                      : '09:00';
                  const endTime =
                    typeof obj.endTime === 'string' && /^\d{1,2}:\d{2}$/.test(obj.endTime.trim())
                      ? obj.endTime.trim().padStart(5, '0')
                      : computeDefaultEndTime(startTime, 60);
                  return {
                    id: `tt-eclipse-${nowMs}-${idx}`,
                    day,
                    startTime,
                    endTime,
                    subject,
                    kind: normalizeSlotKind(obj.kind),
                    ...(typeof obj.room === 'string' && obj.room.trim()
                      ? { room: obj.room.trim() }
                      : {}),
                  };
                })
                .filter((s): s is TimetableSlot => Boolean(s));
            };

            const parseCalendarEvents = (rawArr: unknown): CalendarEventEntry[] => {
              if (!Array.isArray(rawArr)) return [];
              return rawArr
                .map((item, idx): CalendarEventEntry | null => {
                  if (!item || typeof item !== 'object') return null;
                  const obj = item as Record<string, any>;
                  const title = String(obj.title || '').trim();
                  if (!title) return null;
                  const date =
                    typeof obj.date === 'string' && obj.date.trim()
                      ? obj.date.trim()
                      : nowIso.slice(0, 10);
                  return {
                    id: `cal-eclipse-${nowMs}-${idx}`,
                    title,
                    date,
                    ...(typeof (obj.startTime || obj.time) === 'string' &&
                    String(obj.startTime || obj.time).trim()
                      ? { startTime: String(obj.startTime || obj.time).trim() }
                      : {}),
                    ...(typeof obj.endTime === 'string' && obj.endTime.trim()
                      ? { endTime: obj.endTime.trim() }
                      : {}),
                    ...(typeof obj.allDay === 'boolean' ? { allDay: obj.allDay } : {}),
                    ...(typeof obj.location === 'string' && obj.location.trim()
                      ? { location: obj.location.trim() }
                      : {}),
                    ...(typeof obj.description === 'string' && obj.description.trim()
                      ? { description: obj.description.trim() }
                      : {}),
                    source: 'local',
                  };
                })
                .filter((e): e is CalendarEventEntry => Boolean(e));
            };

            const parseBoardStateInput = (src: Record<string, any>): BoardState | null => {
              const rawPreset =
                typeof (src.boardPreset || src.applyPreset || src.preset) === 'string'
                  ? String(src.boardPreset || src.applyPreset || src.preset).trim()
                  : '';
              const rawCols = src.boardColumns || src.columns;
              const rawItems = src.boardItems || src.items;
              if (!rawPreset && !Array.isArray(rawCols) && !Array.isArray(rawItems)) {
                return null;
              }
              const baseCols: BoardColumn[] =
                Array.isArray(rawCols) && rawCols.length > 0
                  ? rawCols
                      .map((col: any, idx: number): BoardColumn | null => {
                        if (typeof col === 'string' && col.trim()) {
                          return {
                            id: `col-eclipse-${nowMs}-${idx}`,
                            title: col.trim(),
                            color: BOARD_COLOR_SWATCHES[idx % BOARD_COLOR_SWATCHES.length].hex,
                            order: idx,
                          };
                        }
                        if (col && typeof col === 'object' && typeof col.title === 'string' && col.title.trim()) {
                          return {
                            id:
                              typeof col.id === 'string' && col.id.trim()
                                ? col.id.trim()
                                : `col-eclipse-${nowMs}-${idx}`,
                            title: col.title.trim(),
                            color:
                              typeof col.color === 'string' && col.color.trim()
                                ? col.color.trim()
                                : BOARD_COLOR_SWATCHES[idx % BOARD_COLOR_SWATCHES.length].hex,
                            order: idx,
                          };
                        }
                        return null;
                      })
                      .filter((c): c is BoardColumn => Boolean(c))
                  : rawPreset
                  ? createBoardColumnsFromPreset(rawPreset)
                  : createDefaultBoardState().columns;

              const parsedItems: BoardTaskItem[] = Array.isArray(rawItems)
                ? rawItems
                    .map((it: any, idx: number): BoardTaskItem | null => {
                      const t =
                        typeof it === 'string'
                          ? it.trim()
                          : it && typeof it === 'object'
                          ? String(it.title || '').trim()
                          : '';
                      if (!t) return null;
                      const colLookupTitle =
                        it && typeof it === 'object' && typeof it.columnTitle === 'string'
                          ? it.columnTitle.trim().toLowerCase()
                          : '';
                      const colLookupId =
                        it && typeof it === 'object' && typeof it.columnId === 'string'
                          ? it.columnId.trim()
                          : '';
                      const resolvedCol =
                        baseCols.find((c) => c.id === colLookupId) ||
                        baseCols.find((c) => c.title.trim().toLowerCase() === colLookupTitle) ||
                        baseCols[0];
                      return {
                        id: `bitem-eclipse-${nowMs}-${idx}`,
                        columnId: resolvedCol.id,
                        title: t,
                        ...(it && typeof it === 'object' && typeof it.notes === 'string' && it.notes.trim()
                          ? { notes: it.notes.trim() }
                          : {}),
                        ...(it && typeof it === 'object' && typeof it.color === 'string' && it.color.trim()
                          ? { color: it.color.trim() }
                          : {}),
                        createdAt: nowMs + idx,
                        order: idx,
                      };
                    })
                    .filter((x): x is BoardTaskItem => Boolean(x))
                : [];

              return normalizeBoardState({ columns: baseCols, items: parsedItems });
            };

            const initialBoardState =
              validType === 'board' ? parseBoardStateInput(p) : null;

            const hasPrimaryCardOfType = dashboardCardsRef.current.some(
              (c) => c.type === validType && !c.isolated
            );
            const shouldIsolateDuplicate = hasPrimaryCardOfType;

            const initialScratchpadNotes =
              validType === 'scratchpad' ? parseScratchpadNotes(p, requestedCardTitle) : [];
            const initialTasks = validType === 'tasks' ? parseTasks(p.tasks) : [];
            const initialPlanners = validType === 'planner' ? parsePlanners(p.planners) : [];
            const initialCourses =
              validType === 'syllabus'
                ? parseSyllabusCourses(p.syllabusCourses || p.courses)
                : [];
            const initialExams =
              validType === 'exam_schedule'
                ? parseExamSchedules(p.examSchedules || p.exams)
                : [];
            const initialSlots =
              validType === 'timetable'
                ? sortTimetableSlots(parseTimetableSlots(p.timetableSlots || p.slots))
                : [];
            const initialEvents =
              validType === 'calendar'
                ? parseCalendarEvents(p.calendarEvents || p.events)
                : [];

            if (!hasPrimaryCardOfType) {
              clearOrphanedPrimaryStore(validType);
            }

            const nextCard: DashboardCardInstance = {
              id: `card-${validType}-${nowMs}`,
              type: validType,
              ...(requestedCardTitle ? { title: requestedCardTitle } : {}),
              colSpan,
              widthPct: Math.round((colSpan / 12) * 10000) / 100,
              height,
              ...(typeof p.pinned === 'boolean'
                ? { pinned: p.pinned }
                : validType === 'study_matrix'
                ? { pinned: true }
                : {}),
              ...(shouldIsolateDuplicate
                ? {
                    isolated: true,
                    ...(validType === 'tasks' ? { tasks: initialTasks } : {}),
                    ...(validType === 'planner' ? { planners: initialPlanners } : {}),
                    ...(validType === 'syllabus' ? { syllabusCourses: initialCourses } : {}),
                    ...(validType === 'exam_schedule' ? { examSchedules: initialExams } : {}),
                    ...(validType === 'timetable' ? { timetableSlots: initialSlots } : {}),
                    ...(validType === 'calendar' ? { calendarEvents: initialEvents } : {}),
                    ...(validType === 'scratchpad'
                      ? { scratchpadNotes: initialScratchpadNotes }
                      : {}),
                    ...(validType === 'board'
                      ? { boardState: initialBoardState || createDefaultBoardState() }
                      : {}),
                  }
                : {}),
            };

            if (!shouldIsolateDuplicate) {
              if (validType === 'scratchpad' && initialScratchpadNotes.length > 0) {
                handleUpdateScratchpadNotesImmediate(initialScratchpadNotes);
              } else if (validType === 'tasks' && initialTasks.length > 0) {
                handleReorderTasks(initialTasks);
                if (initialTasks.some((t) => t.repeatDays && t.repeatDays.length > 0)) {
                  const { slots: syncedSlots, changed } = reconcileAllRepeatingTasksToTimetable(
                    initialTasks,
                    timetableSlotsRef.current
                  );
                  if (changed) {
                    handleUpdateTimetableSlotsImmediate(syncedSlots);
                  }
                }
              } else if (validType === 'planner' && initialPlanners.length > 0) {
                plannersRef.current = initialPlanners;
                setPlanners(initialPlanners);
              } else if (validType === 'syllabus' && initialCourses.length > 0) {
                syllabusCoursesRef.current = initialCourses;
                setSyllabusCourses(initialCourses);
              } else if (validType === 'exam_schedule' && initialExams.length > 0) {
                examSchedulesRef.current = initialExams;
                setExamSchedules(initialExams);
              } else if (validType === 'timetable' && initialSlots.length > 0) {
                handleUpdateTimetableSlotsImmediate(initialSlots);
              } else if (validType === 'calendar' && initialEvents.length > 0) {
                handleUpdateLocalCalendarEventsImmediate(initialEvents);
              } else if (validType === 'board' && initialBoardState) {
                handleUpdateBoardStateImmediate(initialBoardState);
              }
            }

            handleUpdateDashboardCardsImmediate([...dashboardCardsRef.current, nextCard]);
            const initialItemCount =
              initialScratchpadNotes.length +
              initialTasks.length +
              initialPlanners.length +
              initialCourses.length +
              initialExams.length +
              initialSlots.length +
              initialEvents.length +
              (initialBoardState?.items.length || 0);
            logAudit(
              'Dashboard Block Added',
              `Eclipse added ${nextCard.title || validType} block`,
              'system'
            );
            return {
              ok: true,
              summary:
                initialItemCount > 0
                  ? `Added Dashboard block "${nextCard.title || validType}" with ${initialItemCount} ${
                      validType === 'scratchpad'
                        ? initialItemCount === 1
                          ? 'pad'
                          : 'pads'
                        : initialItemCount === 1
                        ? 'item'
                        : 'items'
                    }.`
                  : `Added Dashboard block "${nextCard.title || validType}".`,
            };
          }

          case 'update_dashboard_card': {
            const cardId = typeof p.cardId === 'string' ? p.cardId.trim() : '';
            const updatesOnly =
              p.updates && typeof p.updates === 'object' ? (p.updates as Record<string, any>) : null;
            const updatesObj: Record<string, any> = updatesOnly ? { ...p, ...updatesOnly } : p;
            const requestedTitle =
              typeof (p.cardTitle || updatesOnly?.title || p.title) === 'string'
                ? String(p.cardTitle || updatesOnly?.title || p.title)
                    .trim()
                    .toLowerCase()
                : '';
            const requestedType =
              typeof (p.cardType || p.type) === 'string'
                ? String(p.cardType || p.type).trim()
                : '';

            const match =
              (cardId ? dashboardCardsRef.current.find((c) => c.id === cardId) : undefined) ||
              (requestedTitle
                ? dashboardCardsRef.current.find(
                    (c) => (c.title || '').trim().toLowerCase() === requestedTitle
                  )
                : undefined) ||
              (requestedType
                ? dashboardCardsRef.current.find((c) => c.type === requestedType)
                : undefined) ||
              (updatesObj.appendScratchpadNote ||
              updatesObj.scratchpadNotes ||
              typeof updatesObj.content === 'string'
                ? dashboardCardsRef.current.find((c) => c.type === 'scratchpad')
                : undefined);
            if (!match) {
              return { ok: false, summary: 'Dashboard block not found.' };
            }

            const nowMs = Date.now();
            const nowIso = new Date(nowMs).toISOString();
            let didUpdateContent = false;

            const appendTextIntoScratchpad = (
              current: ScratchpadNote[],
              appendContent: string,
              newPadTitle: string,
              targetPadTitle = ''
            ): ScratchpadNote[] => {
              const targetKey = (targetPadTitle || '').trim().toLowerCase();
              if (targetKey) {
                const idx = current.findIndex((n) => n.title.trim().toLowerCase() === targetKey);
                if (idx >= 0) {
                  return current.map((n, i) =>
                    i === idx
                      ? {
                          ...n,
                          content: n.content.trim()
                            ? `${n.content.trim()}\n\n${appendContent}`
                            : appendContent,
                          updatedAt: nowIso,
                        }
                      : n
                  );
                }
              }

              const newTitleKey = newPadTitle.trim().toLowerCase();
              const sameTitleIdx = current.findIndex(
                (n) => n.title.trim().toLowerCase() === newTitleKey
              );
              if (sameTitleIdx >= 0) {
                return current.map((n, i) =>
                  i === sameTitleIdx
                    ? {
                        ...n,
                        content: n.content.trim()
                          ? `${n.content.trim()}\n\n${appendContent}`
                          : appendContent,
                        updatedAt: nowIso,
                      }
                    : n
                );
              }

              if (current.length === 1 && !current[0].content.trim()) {
                return [
                  {
                    ...current[0],
                    title: newPadTitle !== 'Quick Pad' ? newPadTitle : current[0].title,
                    content: appendContent,
                    updatedAt: nowIso,
                  },
                ];
              }

              if (
                current.length === 1 &&
                (newTitleKey === 'quick pad' ||
                  newTitleKey === 'scratchpad' ||
                  newTitleKey === (match.title || '').trim().toLowerCase())
              ) {
                return [
                  {
                    ...current[0],
                    content: current[0].content.trim()
                      ? `${current[0].content.trim()}\n\n${appendContent}`
                      : appendContent,
                    updatedAt: nowIso,
                  },
                ];
              }

              return [
                ...current,
                {
                  id: `pad-eclipse-${nowMs}`,
                  title: newPadTitle,
                  content: appendContent,
                  updatedAt: nowIso,
                },
              ];
            };

            const buildNextScratchpadNotes = (current: ScratchpadNote[]): ScratchpadNote[] | null => {
              const rawList =
                updatesObj.scratchpadNotes || updatesObj.notes || updatesObj.pads || updatesObj.tabs;
              if (Array.isArray(rawList)) {
                const parsed = rawList
                  .map((item, idx): ScratchpadNote | null => {
                    if (typeof item === 'string') {
                      const text = item.trim();
                      if (!text) return null;
                      return {
                        id: `pad-eclipse-${nowMs}-${idx}`,
                        title: idx === 0 ? 'Quick Pad' : `Pad ${idx + 1}`,
                        content: text,
                        updatedAt: nowIso,
                      };
                    }
                    if (item && typeof item === 'object') {
                      const contentStr = String(
                        item.content ?? item.text ?? item.body ?? item.markdown ?? ''
                      );
                      const padTitle =
                        (typeof item.title === 'string' && item.title.trim()) ||
                        (idx === 0 ? 'Quick Pad' : `Pad ${idx + 1}`);
                      return {
                        id:
                          typeof item.id === 'string' && item.id.trim()
                            ? item.id.trim()
                            : `pad-eclipse-${nowMs}-${idx}`,
                        title: padTitle,
                        content: contentStr,
                        updatedAt: nowIso,
                        ...(typeof item.pinned === 'boolean' ? { pinned: item.pinned } : {}),
                      };
                    }
                    return null;
                  })
                  .filter((n): n is ScratchpadNote => Boolean(n));
                return parsed;
              }
              if (
                updatesObj.appendScratchpadNote &&
                typeof updatesObj.appendScratchpadNote === 'object'
              ) {
                const app = updatesObj.appendScratchpadNote as Record<string, any>;
                const appendContent = String(app.content ?? app.text ?? '').trim();
                if (!appendContent) return null;
                const targetPadTitle =
                  typeof app.targetPadTitle === 'string' ? app.targetPadTitle.trim() : '';
                const newPadTitle =
                  (typeof app.title === 'string' && app.title.trim()) ||
                  (typeof updatesObj.padTitle === 'string' && updatesObj.padTitle.trim()) ||
                  'Quick Pad';
                return appendTextIntoScratchpad(current, appendContent, newPadTitle, targetPadTitle);
              }
              const rawContent =
                updatesObj.content ??
                updatesObj.text ??
                updatesObj.body ??
                updatesObj.markdown ??
                updatesObj.padContent;
              if (typeof rawContent === 'string' && rawContent.trim()) {
                const padTitle =
                  (typeof updatesObj.padTitle === 'string' && updatesObj.padTitle.trim()) ||
                  match.title ||
                  'Quick Pad';
                return appendTextIntoScratchpad(current, rawContent.trim(), padTitle);
              }
              return null;
            };

            let updatedIsolatedScratchpad: ScratchpadNote[] | null = null;
            if (match.type === 'scratchpad') {
              const baseNotes = match.isolated
                ? match.scratchpadNotes || []
                : scratchpadNotesRef.current;
              const nextNotes = buildNextScratchpadNotes(baseNotes);
              if (nextNotes) {
                didUpdateContent = true;
                if (match.isolated) {
                  updatedIsolatedScratchpad = nextNotes;
                } else {
                  handleUpdateScratchpadNotesImmediate(nextNotes);
                }
              }
            }

            let updatedIsolatedBoard: BoardState | null = null;
            if (match.type === 'board') {
              const presetArg =
                typeof (updatesObj.boardPreset || updatesObj.applyPreset || updatesObj.preset) === 'string'
                  ? String(updatesObj.boardPreset || updatesObj.applyPreset || updatesObj.preset).trim()
                  : '';
              if (presetArg) {
                const baseBoard = normalizeBoardState(
                  match.isolated ? match.boardState : boardStateRef.current
                );
                const nextBoard = applyBoardPresetToState(baseBoard, presetArg);
                didUpdateContent = true;
                if (match.isolated) {
                  updatedIsolatedBoard = nextBoard;
                } else {
                  handleUpdateBoardStateImmediate(nextBoard);
                }
              }
            }

            const explicitCardTitleUpdate = updatesOnly ? updatesOnly.title : p.title;
            const nextCards = dashboardCardsRef.current.map((c) => {
              if (c.id !== match.id) return c;
              const nextColSpan =
                typeof updatesObj.colSpan === 'number'
                  ? Math.max(3, Math.min(12, Math.round(updatesObj.colSpan)))
                  : c.colSpan;
              const nextHeight =
                typeof updatesObj.height === 'number'
                  ? Math.max(200, Math.min(820, Math.round(updatesObj.height)))
                  : c.height;
              return {
                ...c,
                ...(typeof explicitCardTitleUpdate === 'string' && explicitCardTitleUpdate.trim()
                  ? { title: explicitCardTitleUpdate.trim() }
                  : {}),
                colSpan: nextColSpan,
                widthPct:
                  typeof updatesObj.widthPct === 'number'
                    ? updatesObj.widthPct
                    : Math.round((nextColSpan / 12) * 10000) / 100,
                height: nextHeight,
                ...(typeof updatesObj.pinned === 'boolean' ? { pinned: updatesObj.pinned } : {}),
                ...(updatedIsolatedScratchpad ? { scratchpadNotes: updatedIsolatedScratchpad } : {}),
                ...(updatedIsolatedBoard ? { boardState: updatedIsolatedBoard } : {}),
              };
            });
            handleUpdateDashboardCardsImmediate(nextCards);
            logAudit(
              'Dashboard Block Updated',
              `Eclipse updated "${match.title || match.type}"`,
              'system'
            );
            return {
              ok: true,
              summary: didUpdateContent
                ? `Updated content inside "${updatesObj.title || match.title || match.type}".`
                : `Updated Dashboard block "${updatesObj.title || match.title || match.type}".`,
            };
          }

          case 'delete_dashboard_card': {
            const cardId = typeof p.cardId === 'string' ? p.cardId.trim() : '';
            const match = dashboardCardsRef.current.find((c) => c.id === cardId);
            if (!match) {
              return { ok: false, summary: 'Dashboard block not found.' };
            }
            if (match.type === 'study_matrix') {
              try {
                localStorage.setItem('aether_study_matrix_deleted_v1', '1');
              } catch {
                // ignore
              }
            }
            const nextCards = dashboardCardsRef.current.filter((c) => c.id !== match.id);
            handleUpdateDashboardCardsImmediate(nextCards);
            if (!match.isolated && !nextCards.some((c) => c.type === match.type && !c.isolated)) {
              if (match.type === 'tasks') {
                handleReorderTasks([]);
              } else if (match.type === 'planner') {
                plannersRef.current = [];
                setPlanners([]);
                try {
                  localStorage.removeItem('aether_planners_v1');
                } catch {
                  // ignore
                }
              } else if (match.type === 'syllabus') {
                syllabusCoursesRef.current = [];
                setSyllabusCourses([]);
                try {
                  localStorage.removeItem('aether_syllabus_v1');
                } catch {
                  // ignore
                }
              } else if (match.type === 'exam_schedule') {
                examSchedulesRef.current = [];
                setExamSchedules([]);
                try {
                  localStorage.removeItem('aether_exam_schedule_v1');
                } catch {
                  // ignore
                }
              } else if (match.type === 'timetable') {
                handleUpdateTimetableSlotsImmediate([]);
                const defaultLunch = { startTime: '13:10', endTime: '13:15', enabled: true };
                try {
                  localStorage.removeItem('aether_timetable_v1');
                  localStorage.setItem(
                    'aether_timetable_lunch_window_v1',
                    JSON.stringify(defaultLunch)
                  );
                } catch {
                  // ignore
                }
                window.dispatchEvent(
                  new CustomEvent('aether-timetable-lunch-window-changed', { detail: defaultLunch })
                );
                setStoredTimetablePauseState({});
              } else if (match.type === 'calendar') {
                handleUpdateLocalCalendarEventsImmediate([]);
                clearHiddenGoogleEventIds();
                try {
                  localStorage.removeItem('aether_local_calendar_v1');
                } catch {
                  // ignore
                }
              } else if (match.type === 'scratchpad') {
                handleUpdateScratchpadNotesImmediate([]);
                try {
                  localStorage.removeItem('aether_scratchpad_notes_v1');
                } catch {
                  // ignore
                }
              } else if (match.type === 'board') {
                handleUpdateBoardStateImmediate(createDefaultBoardState());
                try {
                  localStorage.removeItem(BOARD_STORAGE_KEY);
                } catch {
                  // ignore
                }
              }
            } else if (match.isolated && match.type === 'tasks' && match.tasks?.length) {
              removeLinkedArtifactsForTaskIds(new Set(match.tasks.map((t) => t.id)));
            }
            logAudit(
              'Dashboard Block Removed',
              `Eclipse removed "${match.title || match.type}"`,
              'system'
            );
            return {
              ok: true,
              summary: `Removed Dashboard block "${match.title || match.type}".`,
            };
          }

          case 'create_workspace': {
            const wsName = String(p.name || proposal.title || 'New Workspace').trim();
            const targetFolder =
              typeof p.folder === 'string' && p.folder.trim()
                ? p.folder.trim()
                : 'Assorted Workspaces';
            const wsDesc =
              typeof p.description === 'string' && p.description.trim()
                ? p.description.trim()
                : undefined;
            const mode: 'full' | 'onenote-only' | 'ide-only' =
              p.mode === 'onenote-only' ? 'onenote-only' : p.mode === 'ide-only' ? 'ide-only' : 'full';
            if (
              targetFolder !== 'Assorted Workspaces' &&
              targetFolder !== 'Starred' &&
              !foldersRef.current.some((f) => f.toLowerCase() === targetFolder.toLowerCase())
            ) {
              handleAddFolder(targetFolder);
            }
            if (p.openNow === true) {
              handleCreateNewWorkspace(targetFolder, wsName, wsDesc, mode);
            } else {
              const nowTs = Date.now();
              const newId = `ws-${nowTs}`;
              const newWs: Workspace = {
                id: newId,
                name: wsName,
                description:
                  wsDesc ||
                  (mode === 'onenote-only'
                    ? 'Standalone multi-tab Aether-Note notebook workspace with rich block editing.'
                    : mode === 'ide-only'
                    ? 'Standalone Aether Liquid Glass VS Code workspace with integrated PTY terminal and live note code sync.'
                    : 'Synchronized workspace with exclusive Aether Studio sources, Aether-Note canvas, and Gemini AI.'),
                folder: targetFolder === 'Starred' ? 'Assorted Workspaces' : targetFolder,
                mode,
                starred: Boolean(p.starred) || targetFolder === 'Starred',
                createdAt: 'Just now',
                updatedAt: 'Just now',
                lastOpenedAt: 'Just now',
                isClosed: false,
                color: mode === 'ide-only' ? '#38bdf8' : activePalette.primary,
                sources: [],
                notebooks: [
                  {
                    id: `nb-${nowTs}`,
                    title: mode === 'ide-only' ? 'IDE Synced Files' : 'Notebook 1',
                    description:
                      mode === 'ide-only'
                        ? 'Live code blocks synced with Aether IDE'
                        : 'Dedicated notebook for this workspace',
                    sections: [
                      {
                        id: `sec-${nowTs}`,
                        title: mode === 'ide-only' ? '01. Workspace' : '01. Notes',
                        color: mode === 'ide-only' ? '#38bdf8' : activePalette.primary,
                        pages: [
                          {
                            id: `p-${nowTs}`,
                            title: mode === 'ide-only' ? 'main' : 'Untitled Page',
                            updatedAt: 'Just now',
                            blocks:
                              mode === 'ide-only'
                                ? [
                                    {
                                      id: `b-ide-${nowTs}`,
                                      type: 'code' as const,
                                      language: 'python',
                                      content: `# ${wsName}\n\ndef main():\n    print("Hello from ${wsName}!")\n\nif __name__ == "__main__":\n    main()\n`,
                                    },
                                  ]
                                : [{ id: `b-${nowTs}`, type: 'paragraph', content: '' }],
                          },
                        ],
                      },
                    ],
                  },
                ],
                conversations: [],
              };
              setWorkspaces((prev) => [newWs, ...prev]);
              logAudit('Workspace Created', `Eclipse created "${wsName}"`, 'system');
            }
            return { ok: true, summary: `Created workspace "${wsName}".` };
          }

          case 'update_workspace': {
            const match =
              findWorkspaceMatch(p.workspaceId, p.name) || activeWorkspaceRef.current;
            const updatesObj =
              p.updates && typeof p.updates === 'object' ? (p.updates as Record<string, any>) : p;
            if (!match) {
              return { ok: false, summary: 'Workspace not found.' };
            }
            const nextUpdates: Partial<Workspace> = {};
            if (typeof updatesObj.name === 'string' && updatesObj.name.trim()) {
              nextUpdates.name = updatesObj.name.trim();
            }
            if (typeof updatesObj.description === 'string') {
              nextUpdates.description = updatesObj.description.trim();
            }
            if (typeof updatesObj.folder === 'string' && updatesObj.folder.trim()) {
              const targetFolder = updatesObj.folder.trim();
              if (
                targetFolder !== 'Assorted Workspaces' &&
                targetFolder !== 'Starred' &&
                !foldersRef.current.some((f) => f.toLowerCase() === targetFolder.toLowerCase())
              ) {
                handleAddFolder(targetFolder);
              }
              nextUpdates.folder =
                targetFolder === 'Starred' ? match.folder : targetFolder;
              if (targetFolder === 'Starred') {
                nextUpdates.starred = true;
              }
            }
            if (typeof updatesObj.starred === 'boolean') {
              nextUpdates.starred = updatesObj.starred;
            }
            if (typeof updatesObj.color === 'string' && updatesObj.color.trim()) {
              nextUpdates.color = updatesObj.color.trim();
            }
            if (typeof updatesObj.isClosed === 'boolean') {
              nextUpdates.isClosed = updatesObj.isClosed;
            }

            handleUpdateWorkspace(match.id, nextUpdates);
            setLibraryItems((prev) =>
              prev.map((it) =>
                it.workspaceId === match.id
                  ? {
                      ...it,
                      ...(nextUpdates.name ? { title: nextUpdates.name } : {}),
                      ...(nextUpdates.description !== undefined
                        ? { description: nextUpdates.description }
                        : {}),
                      ...(nextUpdates.folder ? { folder: nextUpdates.folder } : {}),
                      ...(typeof nextUpdates.starred === 'boolean'
                        ? { star: nextUpdates.starred }
                        : {}),
                      updatedAt: 'Just now',
                    }
                  : it
              )
            );
            return {
              ok: true,
              summary: `Updated workspace "${nextUpdates.name || match.name}".`,
            };
          }

          case 'open_workspace': {
            const match =
              findWorkspaceMatch(p.workspaceId, p.name) ||
              activeWorkspaceRef.current ||
              workspacesRef.current.find((w) => !w.isClosed) ||
              workspacesRef.current[0];
            if (!match) {
              return { ok: false, summary: 'No workspace found to open.' };
            }
            const rawSurface =
              p.surface === 'gemini' || p.surface === 'onenote' || p.surface === 'notebooklm'
                ? (p.surface as 'notebooklm' | 'onenote' | 'gemini')
                : undefined;
            handleJumpToWorkspaceTarget({
              workspaceId: match.id,
              studioSurface: rawSurface,
            });
            return {
              ok: true,
              summary: `Opened workspace "${match.name}".`,
            };
          }

          case 'close_workspace': {
            if (p.mode === 'close_tab') {
              const target =
                findWorkspaceMatch(p.workspaceId, p.name) || activeWorkspaceRef.current;
              if (!target) {
                return { ok: false, summary: 'Workspace tab not found.' };
              }
              handleCloseWorkspace(target.id);
              return {
                ok: true,
                summary: `Closed workspace tab "${target.name}" (saved in Library).`,
              };
            }
            if (activeTabRef.current === 'notebooklm') {
              handleHoldEscExitWorkspace();
              return { ok: true, summary: 'Exited workspace.' };
            }
            const target = findWorkspaceMatch(p.workspaceId, p.name);
            if (target) {
              handleCloseWorkspace(target.id);
              return {
                ok: true,
                summary: `Closed workspace tab "${target.name}" (saved in Library).`,
              };
            }
            return { ok: false, summary: 'No active workspace to exit or close.' };
          }

          case 'switch_studio_surface': {
            const rawSurface =
              p.surface === 'gemini' || p.surface === 'onenote' || p.surface === 'notebooklm'
                ? (p.surface as 'notebooklm' | 'onenote' | 'gemini')
                : 'notebooklm';
            const surfaceLabel =
              rawSurface === 'gemini'
                ? 'Gemini Workspace'
                : rawSurface === 'onenote'
                ? 'Aether Note'
                : 'Aether Studio';
            const targetWs =
              findWorkspaceMatch(p.workspaceId, p.name) ||
              activeWorkspaceRef.current ||
              workspacesRef.current.find((w) => !w.isClosed) ||
              workspacesRef.current[0];
            if (!targetWs) {
              return { ok: false, summary: 'No workspace available to switch surfaces.' };
            }
            if (
              activeTabRef.current !== 'notebooklm' ||
              activeWorkspaceIdRef.current !== targetWs.id
            ) {
              handleJumpToWorkspaceTarget({
                workspaceId: targetWs.id,
                studioSurface: rawSurface,
              });
            } else {
              handleSelectStudioSurface(rawSurface);
            }
            return {
              ok: true,
              summary: `Switched "${targetWs.name}" to ${surfaceLabel}.`,
            };
          }

          case 'create_folder': {
            const folderName = String(p.name || p.folder || '').trim();
            if (!folderName) {
              return { ok: false, summary: 'Folder name was empty.' };
            }
            const parentFolder =
              typeof p.parentFolder === 'string' && p.parentFolder.trim()
                ? p.parentFolder.trim()
                : undefined;
            handleAddFolder(folderName, parentFolder);
            return {
              ok: true,
              summary: `Created folder "${parentFolder ? `${parentFolder} / ${folderName}` : folderName}".`,
            };
          }

          case 'update_folder': {
            const oldFolderPath = String(p.oldFolderPath || p.oldName || '').trim();
            const newLeafName = String(p.newLeafName || p.newName || p.name || '').trim();
            const newParentPath =
              typeof p.newParentPath === 'string' ? p.newParentPath : undefined;
            if (!oldFolderPath || !newLeafName) {
              return { ok: false, summary: 'Missing source or destination folder name.' };
            }
            const renamed = handleRenameFolder(oldFolderPath, newLeafName, newParentPath);
            if (!renamed) {
              return {
                ok: false,
                summary: `Could not update folder "${oldFolderPath}" (it may not exist or already exists).`,
              };
            }
            return {
              ok: true,
              summary: `Updated folder "${oldFolderPath}" → "${renamed}".`,
            };
          }

          case 'navigate_app': {
            const modal = typeof p.openModal === 'string' ? p.openModal.trim() : '';
            if (modal === 'create') {
              handleOpenCreateModal();
              return { ok: true, summary: 'Opened Create New dialog.' };
            }
            if (modal === 'command-palette') {
              handleOpenCommandPalette('search');
              return { ok: true, summary: 'Opened Command Palette.' };
            }
            if (modal === 'shortcuts') {
              handleOpenCommandPalette('shortcuts');
              return { ok: true, summary: 'Opened Keyboard Shortcuts.' };
            }
            if (modal === 'notifications') {
              window.dispatchEvent(new CustomEvent('aether-open-notifications'));
              return { ok: true, summary: 'Opened Notification Center.' };
            }
            if (modal === 'workspace-selector') {
              if (!isWorkspaceSelectorOpenRef.current) {
                handleToggleWorkspaceSelector();
              }
              return { ok: true, summary: 'Opened Workspaces Studio.' };
            }

            const validSettingsTabs: SettingsTabId[] = [
              'general',
              'gemini-model',
              'gemini-personalization',
              'nightcore-mouse',
            ];
            const requestedSettingsTab = validSettingsTabs.includes(p.settingsTab as SettingsTabId)
              ? (p.settingsTab as SettingsTabId)
              : null;
            if (requestedSettingsTab) {
              setSettingsTabSignal({ tab: requestedSettingsTab, nonce: Date.now() });
            }

            const validTabs: Array<'lander' | 'dashboard' | 'library' | 'analytics' | 'settings'> = [
              'lander',
              'dashboard',
              'library',
              'analytics',
              'settings',
            ];
            const targetTab = validTabs.includes(p.target)
              ? (p.target as 'lander' | 'dashboard' | 'library' | 'analytics' | 'settings')
              : requestedSettingsTab
              ? 'settings'
              : null;

            if (!targetTab) {
              return { ok: false, summary: 'Unknown navigation target.' };
            }
            handleSelectHeaderTab(targetTab);
            const labelMap: Record<typeof targetTab, string> = {
              lander: 'Home',
              dashboard: 'Dashboard',
              library: 'Library',
              analytics: 'Analytics',
              settings: requestedSettingsTab
                ? `Settings (${requestedSettingsTab})`
                : 'Settings',
            };
            return { ok: true, summary: `Navigated to ${labelMap[targetTab]}.` };
          }

          case 'update_appearance_settings': {
            const changes: string[] = [];
            if (typeof p.darkMode === 'boolean') {
              handleToggleDarkMode(p.darkMode);
              changes.push(p.darkMode ? 'Dark Mode' : 'Light Mode');
            }
            const rawPal =
              typeof p.paletteIdOrName === 'string'
                ? p.paletteIdOrName.trim()
                : typeof p.palette === 'string'
                ? p.palette.trim()
                : '';
            if (rawPal) {
              const lower = rawPal.toLowerCase();
              const matched =
                allAvailablePaletteMeta.find((pal) => pal.id.toLowerCase() === lower) ||
                allAvailablePaletteMeta.find((pal) => pal.name.toLowerCase() === lower) ||
                allAvailablePaletteMeta.find(
                  (pal) =>
                    pal.name.toLowerCase().includes(lower) ||
                    pal.id.toLowerCase().includes(lower)
                );
              if (matched) {
                handleSelectPalette(matched.id as ColorPaletteId);
                changes.push(`Palette: ${matched.name}`);
              } else if (lower === 'custom' || lower === 'custom-solid') {
                handleSelectPalette(lower as ColorPaletteId);
                changes.push(`Palette: ${lower}`);
              }
            }
            if (
              p.backgroundTexture === 'none' ||
              p.backgroundTexture === 'dots' ||
              p.backgroundTexture === 'topographic'
            ) {
              const nextTex = p.backgroundTexture as BackgroundTextureId;
              scheduleWindowBlurCommit(
                () => {
                  setBackgroundTexture(nextTex);
                  logAudit('Background Texture Changed', `Eclipse set background texture to ${nextTex}`, 'system');
                },
                { mode: 'full' }
              );
              changes.push(`Texture: ${nextTex}`);
            }
            if (p.iconPack === 'gradient' || p.iconPack === 'white' || p.iconPack === 'black') {
              const nextPack = p.iconPack as IconPackId;
              scheduleWindowBlurCommit(
                () => {
                  setIconPack(nextPack);
                  logAudit('Icon Pack Changed', `Eclipse set icon pack to ${nextPack}`, 'system');
                },
                { mode: 'full' }
              );
              changes.push(`Icons: ${nextPack}`);
            }
            if (typeof p.lowEndMode === 'boolean') {
              setLowEndMode(p.lowEndMode);
              logAudit('Low-End Mode (Beta)', `Eclipse set Low-End Mode to ${p.lowEndMode ? 'ON' : 'OFF'}`, 'system');
              changes.push(`Low-End Mode: ${p.lowEndMode ? 'ON' : 'OFF'}`);
            }
            if (typeof p.smoothScroll === 'boolean') {
              setSmoothScroll(p.smoothScroll);
              logAudit('Smooth Scrolling', `Eclipse set smooth scrolling to ${p.smoothScroll ? 'ON' : 'OFF'}`, 'system');
              changes.push(`Smooth Scroll: ${p.smoothScroll ? 'ON' : 'OFF'}`);
            }
            if (
              p.cursorStyle === 'arrow' ||
              p.cursorStyle === 'chevron' ||
              p.cursorStyle === 'circle' ||
              p.cursorStyle === 'crosshair' ||
              p.cursorStyle === 'cross' ||
              p.cursorStyle === 'pen'
            ) {
              setCursorStyle(p.cursorStyle as CursorStyleId);
              logAudit('Cursor Style Changed', `Eclipse set cursor style to ${p.cursorStyle}`, 'system');
              changes.push(`Cursor: ${p.cursorStyle}`);
            }
            if (typeof p.cursorColorAdapter === 'number' && !Number.isNaN(p.cursorColorAdapter)) {
              const pct = Math.max(0, Math.min(100, Math.round(p.cursorColorAdapter)));
              setCursorColorAdapter(pct);
              changes.push(`Cursor Blend: ${pct}%`);
            }
            if (typeof p.blurTransitionSpeed === 'number' && !Number.isNaN(p.blurTransitionSpeed)) {
              const applied = setBlurTransitionSpeed(p.blurTransitionSpeed);
              changes.push(`Blur Speed: ${applied}x`);
            }
            if (typeof p.glowMultiplier === 'number' && !Number.isNaN(p.glowMultiplier)) {
              const applied = clampGlowMultiplier(p.glowMultiplier);
              handleChangeGlowMultiplier(applied);
              changes.push(`Glow Opacity: ${Math.round(applied * 100)}%`);
            }
            if (typeof p.disableSourceArchiving === 'boolean') {
              setSourceArchivingDisabled(p.disableSourceArchiving);
              logAudit(
                'Source Archiving Setting',
                `Eclipse ${p.disableSourceArchiving ? 'disabled' : 'enabled'} 14-day idle source archiving`,
                'system'
              );
              changes.push(`Source Archiving: ${p.disableSourceArchiving ? 'Disabled' : '14d Auto'}`);
            }
            if (changes.length === 0) {
              return { ok: false, summary: 'No recognized appearance settings were provided.' };
            }
            return {
              ok: true,
              summary: `Updated settings (${changes.join(' · ')}).`,
            };
          }

          case 'update_ai_settings': {
            const changes: string[] = [];
            if (typeof p.selectedModel === 'string' && p.selectedModel.trim()) {
              const rawModel = p.selectedModel.trim().toLowerCase();
              const matched =
                AVAILABLE_GEMINI_MODELS.find((m) => m.id.toLowerCase() === rawModel) ||
                AVAILABLE_GEMINI_MODELS.find((m) => m.name.toLowerCase() === rawModel) ||
                AVAILABLE_GEMINI_MODELS.find(
                  (m) =>
                    m.id.toLowerCase().includes(rawModel) ||
                    m.name.toLowerCase().includes(rawModel)
                );
              const nextModelId = matched ? matched.id : mapClientRestModel(p.selectedModel.trim());
              handleChangeModelGlobal(nextModelId);
              changes.push(`Model: ${matched?.name || nextModelId}`);
            }
            if (typeof p.enableThinking === 'boolean') {
              handleToggleThinkingGlobal(p.enableThinking);
              changes.push(`High Thinking: ${p.enableThinking ? 'ON' : 'OFF'}`);
            }
            if (changes.length === 0) {
              return { ok: false, summary: 'No recognized AI settings provided.' };
            }
            return { ok: true, summary: `Updated AI engine (${changes.join(' · ')}).` };
          }

          case 'update_personalization': {
            const cur = geminiPersonalizationRef.current;
            const patch: Partial<GeminiPersonalizationConfig> = {};
            const notes: string[] = [];
            const targetAgent: 'gemini' | 'eclipse' | 'both' =
              p.targetAgent === 'eclipse' || p.targetAgent === 'gemini' ? p.targetAgent : 'both';

            if (typeof p.customName === 'string') {
              patch.customName = p.customName.trim().slice(0, 80);
              notes.push(`Preferred Name: ${patch.customName || 'Cleared'}`);
            }
            if (typeof p.geminiName === 'string' && p.geminiName.trim()) {
              patch.geminiName = p.geminiName.trim().slice(0, 40);
              notes.push(`Gemini Name: ${patch.geminiName}`);
            }
            if (typeof p.eclipseName === 'string' && p.eclipseName.trim()) {
              patch.eclipseName = p.eclipseName.trim().slice(0, 40);
              notes.push(`Eclipse Name: ${patch.eclipseName}`);
            }
            if (typeof p.sharePersonalizationSettings === 'boolean') {
              patch.sharePersonalizationSettings = p.sharePersonalizationSettings;
              notes.push(
                p.sharePersonalizationSettings ? 'Shared agent profiles' : 'Independent agent profiles'
              );
            }
            if (typeof p.memoryLevel === 'number' && !Number.isNaN(p.memoryLevel)) {
              const clamped = Math.max(0, Math.min(100, Math.round(p.memoryLevel)));
              if (targetAgent === 'eclipse') {
                patch.eclipseMemoryLevel = clamped;
              } else if (targetAgent === 'gemini') {
                patch.memoryLevel = clamped;
              } else {
                patch.memoryLevel = clamped;
                patch.eclipseMemoryLevel = clamped;
              }
              notes.push(`Memory Level: ${clamped}%`);
            }
            if (typeof p.customInstructions === 'string') {
              const text = p.customInstructions.slice(0, 4000);
              if (targetAgent === 'eclipse') {
                patch.eclipseCustomInstructions = text;
              } else if (targetAgent === 'gemini') {
                patch.customInstructions = text;
              } else {
                patch.customInstructions = text;
                patch.eclipseCustomInstructions = text;
              }
              notes.push(text.trim() ? 'Updated Custom Instructions' : 'Cleared Custom Instructions');
            } else if (typeof p.appendInstructions === 'string' && p.appendInstructions.trim()) {
              const extra = p.appendInstructions.trim();
              if (targetAgent === 'eclipse' || targetAgent === 'both') {
                patch.eclipseCustomInstructions = (
                  cur.eclipseCustomInstructions.trim()
                    ? `${cur.eclipseCustomInstructions.trim()}\n${extra}`
                    : extra
                ).slice(0, 4000);
              }
              if (targetAgent === 'gemini' || targetAgent === 'both') {
                patch.customInstructions = (
                  cur.customInstructions.trim()
                    ? `${cur.customInstructions.trim()}\n${extra}`
                    : extra
                ).slice(0, 4000);
              }
              notes.push('Appended Custom Instructions');
            }

            let nextMemories = [...cur.memories];
            let memModified = false;
            if (p.clearMemories === true) {
              nextMemories = [];
              memModified = true;
              notes.push('Cleared saved memories');
            } else {
              if (typeof p.removeMemoryId === 'string' && p.removeMemoryId.trim()) {
                const beforeLen = nextMemories.length;
                nextMemories = nextMemories.filter((m) => m.id !== p.removeMemoryId.trim());
                if (nextMemories.length !== beforeLen) {
                  memModified = true;
                  notes.push('Removed memory');
                }
              }
              if (p.addMemory && typeof p.addMemory === 'object' && typeof p.addMemory.text === 'string') {
                const memText = p.addMemory.text.trim().slice(0, 220);
                if (memText.length >= 3) {
                  const validCats: MemoryCategory[] = [
                    'trait',
                    'style',
                    'preference',
                    'background',
                    'study',
                    'goal',
                    'context',
                  ];
                  const cat: MemoryCategory = validCats.includes(p.addMemory.category)
                    ? p.addMemory.category
                    : 'preference';
                  nextMemories = [
                    {
                      id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      text: memText,
                      category: cat,
                      createdAt: new Date().toISOString(),
                      source: 'manual' as const,
                    },
                    ...nextMemories,
                  ].slice(0, 40);
                  memModified = true;
                  notes.push(`Remembered "${memText}"`);
                }
              }
            }
            if (memModified) {
              patch.memories = nextMemories;
            }

            if (Object.keys(patch).length === 0) {
              return { ok: false, summary: 'No personalization updates were specified.' };
            }
            handleUpdatePersonalization(patch);
            logAudit('Personalization Updated', `Eclipse: ${notes.join(', ')}`, 'ai');
            return { ok: true, summary: `Saved personalization (${notes.join(' · ')}).` };
          }

          case 'update_nightcore_mouse': {
            const nextPatch: { enabled?: boolean; dwellMs?: number } = {};
            const parts: string[] = [];
            if (typeof p.enabled === 'boolean') {
              nextPatch.enabled = p.enabled;
              parts.push(p.enabled ? 'Enabled' : 'Disabled');
            }
            if (typeof p.dwellMs === 'number' && !Number.isNaN(p.dwellMs)) {
              nextPatch.dwellMs = Math.max(100, Math.min(2000, Math.round(p.dwellMs)));
              parts.push(`Dwell ${formatNightcoreSeconds(nextPatch.dwellMs)}`);
            }
            if (Object.keys(nextPatch).length === 0) {
              return { ok: false, summary: 'No Nightcore Mouse updates were provided.' };
            }
            updateNightcoreMouseConfig(nextPatch);
            logAudit('Nightcore Mouse Updated', `Eclipse updated Nightcore Mouse (${parts.join(', ')})`, 'system');
            return { ok: true, summary: `Updated Nightcore Mouse (${parts.join(' · ')}).` };
          }

          case 'create_reminder': {
            const now = Date.now();
            const title = String(p.title || proposal.title || 'Timed Reminder')
              .replace(/^Reminder:\s*/i, '')
              .trim();
            const notes = typeof p.notes === 'string' && p.notes.trim() ? p.notes.trim() : undefined;
            const recurrence: EclipseReminder['recurrence'] =
              p.recurrence === 'daily' || p.recurrence === 'weekdays' ? p.recurrence : 'none';

            let triggerAt: number | null = null;
            if (typeof p.triggerAt === 'number' && Number.isFinite(p.triggerAt) && p.triggerAt > now + 500) {
              triggerAt = p.triggerAt;
            } else {
              let relMs = 0;
              if (typeof p.delayHours === 'number' && Number.isFinite(p.delayHours)) {
                relMs += p.delayHours * 3_600_000;
              }
              if (typeof p.delayMinutes === 'number' && Number.isFinite(p.delayMinutes)) {
                relMs += p.delayMinutes * 60_000;
              }
              if (typeof p.delaySeconds === 'number' && Number.isFinite(p.delaySeconds)) {
                relMs += p.delaySeconds * 1000;
              }
              if (relMs >= 1000) {
                triggerAt = now + Math.round(relMs);
              }
            }
            if (!triggerAt && typeof p.triggerAtIso === 'string' && p.triggerAtIso.trim()) {
              const isoParsed = parseReminderTimeExpression(p.triggerAtIso.trim(), now);
              if (isoParsed) triggerAt = isoParsed.triggerAt;
            }
            if (!triggerAt && typeof p.timeExpression === 'string' && p.timeExpression.trim()) {
              const exprParsed = parseReminderTimeExpression(p.timeExpression.trim(), now);
              if (exprParsed) triggerAt = exprParsed.triggerAt;
            }
            if (!triggerAt || triggerAt <= now + 500) {
              triggerAt = now + 15 * 60_000;
            }

            const created = handleCreateEclipseReminder({
              title: title || 'Timed Reminder',
              triggerAt,
              notes,
              workspaceId: isInsideWorkspaceView && activeWorkspace?.id ? activeWorkspace.id : undefined,
              workspaceName: isInsideWorkspaceView && activeWorkspace?.name ? activeWorkspace.name : undefined,
              recurrence,
            });
            return {
              ok: true,
              summary: `Scheduled "${created.title}" for ${formatReminderClockTime(created.triggerAt)} (${formatReminderCountdown(created.triggerAt)}).`,
            };
          }

          case 'update_reminder': {
            const rawId = typeof p.reminderId === 'string' ? p.reminderId.trim() : '';
            const updatesObj =
              p.updates && typeof p.updates === 'object' ? (p.updates as Record<string, any>) : p;
            const match =
              eclipseRemindersRef.current.find((r) => r.id === rawId) ||
              (typeof updatesObj.title === 'string' || typeof p.title === 'string'
                ? eclipseRemindersRef.current.find((r) =>
                    r.title
                      .toLowerCase()
                      .includes(String(p.title || updatesObj.title || '').trim().toLowerCase())
                  )
                : undefined);
            if (!match) {
              return { ok: false, summary: 'Reminder not found.' };
            }
            const patch: Partial<EclipseReminder> & { snoozeMinutes?: number } = {};
            if (typeof updatesObj.title === 'string' && updatesObj.title.trim()) {
              patch.title = updatesObj.title.trim();
            }
            if (typeof updatesObj.notes === 'string') {
              patch.notes = updatesObj.notes.trim() || undefined;
            }
            if (
              updatesObj.status === 'scheduled' ||
              updatesObj.status === 'completed' ||
              updatesObj.status === 'dismissed'
            ) {
              patch.status = updatesObj.status;
            }
            if (updatesObj.recurrence === 'daily' || updatesObj.recurrence === 'weekdays' || updatesObj.recurrence === 'none') {
              patch.recurrence = updatesObj.recurrence;
            }
            if (typeof updatesObj.snoozeMinutes === 'number' && Number.isFinite(updatesObj.snoozeMinutes)) {
              patch.snoozeMinutes = updatesObj.snoozeMinutes;
            } else if (typeof updatesObj.delayMinutes === 'number' && Number.isFinite(updatesObj.delayMinutes)) {
              patch.snoozeMinutes = updatesObj.delayMinutes;
            } else if (typeof updatesObj.timeExpression === 'string' && updatesObj.timeExpression.trim()) {
              const parsed = parseReminderTimeExpression(updatesObj.timeExpression.trim());
              if (parsed) {
                patch.triggerAt = parsed.triggerAt;
                patch.status = 'scheduled';
              }
            }
            handleUpdateEclipseReminder(match.id, patch);
            return {
              ok: true,
              summary: patch.snoozeMinutes
                ? `Snoozed "${match.title}" by ${patch.snoozeMinutes}m.`
                : `Updated reminder "${patch.title || match.title}".`,
            };
          }

          case 'delete_reminder': {
            const rawId = typeof p.reminderId === 'string' ? p.reminderId.trim() : '';
            const match =
              eclipseRemindersRef.current.find((r) => r.id === rawId) ||
              (typeof p.title === 'string'
                ? eclipseRemindersRef.current.find((r) =>
                    r.title.toLowerCase().includes(String(p.title).trim().toLowerCase())
                  )
                : undefined);
            if (!match) {
              return { ok: false, summary: 'Reminder not found.' };
            }
            handleDeleteEclipseReminder(match.id);
            return { ok: true, summary: `Removed reminder "${match.title}".` };
          }

          case 'manage_board': {
            const requestedCardId = typeof p.cardId === 'string' ? p.cardId.trim() : '';
            let targetCard =
              (requestedCardId
                ? dashboardCardsRef.current.find((c) => c.id === requestedCardId && c.type === 'board')
                : undefined) ||
              dashboardCardsRef.current.find((c) => c.type === 'board' && !c.isolated) ||
              dashboardCardsRef.current.find((c) => c.type === 'board');

            let currentCards = [...dashboardCardsRef.current];
            const nowMs = Date.now();

            if (!targetCard) {
              const dims = CARD_DEFAULT_DIMENSIONS.board;
              const createdCard: DashboardCardInstance = {
                id: `card-board-${nowMs}`,
                type: 'board',
                title: 'Board',
                colSpan: dims.colSpan,
                widthPct: Math.round((dims.colSpan / 12) * 10000) / 100,
                height: dims.height,
              };
              currentCards = [...currentCards, createdCard];
              handleUpdateDashboardCardsImmediate(currentCards);
              targetCard = createdCard;
            }

            let nextBoard: BoardState = normalizeBoardState(
              targetCard.isolated ? targetCard.boardState : boardStateRef.current
            );
            const changeNotes: string[] = [];

            const presetToApply =
              typeof (p.applyPreset || p.boardPreset || p.preset) === 'string'
                ? String(p.applyPreset || p.boardPreset || p.preset).trim()
                : '';
            if (presetToApply) {
              nextBoard = applyBoardPresetToState(nextBoard, presetToApply);
              changeNotes.push(`Preset ${presetToApply}`);
            }

            if (Array.isArray(p.addColumns)) {
              let addedCols = 0;
              for (const rawCol of p.addColumns) {
                const title =
                  typeof rawCol === 'string'
                    ? rawCol.trim()
                    : rawCol && typeof rawCol === 'object'
                    ? String(rawCol.title || '').trim()
                    : '';
                if (!title) continue;
                const colIdx = nextBoard.columns.length;
                nextBoard = {
                  ...nextBoard,
                  columns: [
                    ...nextBoard.columns,
                    {
                      id: `col-eclipse-${nowMs}-${colIdx}`,
                      title,
                      color:
                        rawCol && typeof rawCol === 'object' && typeof rawCol.color === 'string' && rawCol.color.trim()
                          ? rawCol.color.trim()
                          : BOARD_COLOR_SWATCHES[colIdx % BOARD_COLOR_SWATCHES.length].hex,
                      order: colIdx,
                    },
                  ],
                };
                addedCols++;
              }
              if (addedCols > 0) changeNotes.push(`Added ${addedCols} categories`);
            }

            if (p.renameColumn && typeof p.renameColumn === 'object') {
              const rc = p.renameColumn as Record<string, any>;
              const targetColId = typeof rc.columnId === 'string' ? rc.columnId.trim() : '';
              const targetColTitle = typeof rc.columnTitle === 'string' ? rc.columnTitle.trim().toLowerCase() : '';
              const newTitle = typeof rc.newTitle === 'string' ? rc.newTitle.trim() : '';
              if (newTitle || (typeof rc.color === 'string' && rc.color.trim())) {
                nextBoard = {
                  ...nextBoard,
                  columns: nextBoard.columns.map((c) => {
                    const hit =
                      (targetColId && c.id === targetColId) ||
                      (targetColTitle && c.title.trim().toLowerCase() === targetColTitle);
                    if (!hit) return c;
                    return {
                      ...c,
                      ...(newTitle ? { title: newTitle } : {}),
                      ...(typeof rc.color === 'string' && rc.color.trim() ? { color: rc.color.trim() } : {}),
                    };
                  }),
                };
                changeNotes.push('Updated category');
              }
            }

            if (p.deleteColumn && typeof p.deleteColumn === 'object' && nextBoard.columns.length > 1) {
              const dc = p.deleteColumn as Record<string, any>;
              const delId = typeof dc.columnId === 'string' ? dc.columnId.trim() : '';
              const delTitle = typeof dc.columnTitle === 'string' ? dc.columnTitle.trim().toLowerCase() : '';
              const colMatch = nextBoard.columns.find(
                (c) => (delId && c.id === delId) || (delTitle && c.title.trim().toLowerCase() === delTitle)
              );
              if (colMatch) {
                const remainingCols = nextBoard.columns.filter((c) => c.id !== colMatch.id);
                const fallbackColId = remainingCols[0].id;
                nextBoard = {
                  columns: remainingCols.map((c, idx) => ({ ...c, order: idx })),
                  items: nextBoard.items.map((it) =>
                    it.columnId === colMatch.id ? { ...it, columnId: fallbackColId } : it
                  ),
                };
                changeNotes.push(`Removed category "${colMatch.title}"`);
              }
            }

            if (Array.isArray(p.addItems)) {
              let addedItems = 0;
              for (const rawItem of p.addItems) {
                const title =
                  typeof rawItem === 'string'
                    ? rawItem.trim()
                    : rawItem && typeof rawItem === 'object'
                    ? String(rawItem.title || '').trim()
                    : '';
                if (!title) continue;
                const colIdArg =
                  rawItem && typeof rawItem === 'object' && typeof rawItem.columnId === 'string'
                    ? rawItem.columnId.trim()
                    : '';
                const colTitleArg =
                  rawItem && typeof rawItem === 'object' && typeof rawItem.columnTitle === 'string'
                    ? rawItem.columnTitle.trim().toLowerCase()
                    : '';
                const targetCol =
                  nextBoard.columns.find((c) => c.id === colIdArg) ||
                  nextBoard.columns.find((c) => c.title.trim().toLowerCase() === colTitleArg) ||
                  nextBoard.columns[0];
                const newItem: BoardTaskItem = {
                  id: `bitem-eclipse-${nowMs}-${addedItems}`,
                  columnId: targetCol.id,
                  title,
                  ...(rawItem && typeof rawItem === 'object' && typeof rawItem.notes === 'string' && rawItem.notes.trim()
                    ? { notes: rawItem.notes.trim() }
                    : {}),
                  ...(rawItem && typeof rawItem === 'object' && typeof rawItem.color === 'string' && rawItem.color.trim()
                    ? { color: rawItem.color.trim() }
                    : {}),
                  createdAt: nowMs + addedItems,
                  order: nextBoard.items.length,
                };
                nextBoard = { ...nextBoard, items: [...nextBoard.items, newItem] };
                addedItems++;
              }
              if (addedItems > 0) changeNotes.push(`Added ${addedItems} item${addedItems === 1 ? '' : 's'}`);
            }

            if (p.moveItem && typeof p.moveItem === 'object') {
              const mv = p.moveItem as Record<string, any>;
              const itemId = typeof mv.itemId === 'string' ? mv.itemId.trim() : '';
              const itemTitle = typeof mv.title === 'string' ? mv.title.trim().toLowerCase() : '';
              const matchedItem = nextBoard.items.find(
                (it) =>
                  (itemId && it.id === itemId) ||
                  (itemTitle && it.title.trim().toLowerCase().includes(itemTitle))
              );
              if (matchedItem) {
                let targetColId = '';
                if (mv.advance === true) {
                  const curIdx = nextBoard.columns.findIndex((c) => c.id === matchedItem.columnId);
                  if (curIdx >= 0 && curIdx < nextBoard.columns.length - 1) {
                    targetColId = nextBoard.columns[curIdx + 1].id;
                  }
                } else {
                  const tId = typeof mv.targetColumnId === 'string' ? mv.targetColumnId.trim() : '';
                  const tTitle =
                    typeof mv.targetColumnTitle === 'string' ? mv.targetColumnTitle.trim().toLowerCase() : '';
                  const col =
                    nextBoard.columns.find((c) => c.id === tId) ||
                    nextBoard.columns.find((c) => c.title.trim().toLowerCase() === tTitle);
                  if (col) targetColId = col.id;
                }
                if (targetColId) {
                  nextBoard = {
                    ...nextBoard,
                    items: nextBoard.items.map((it) =>
                      it.id === matchedItem.id ? { ...it, columnId: targetColId } : it
                    ),
                  };
                  const colName =
                    nextBoard.columns.find((c) => c.id === targetColId)?.title || 'next stage';
                  changeNotes.push(`Moved "${matchedItem.title}" → ${colName}`);
                }
              }
            }

            if (p.deleteItem && typeof p.deleteItem === 'object') {
              const di = p.deleteItem as Record<string, any>;
              const itemId = typeof di.itemId === 'string' ? di.itemId.trim() : '';
              const itemTitle = typeof di.title === 'string' ? di.title.trim().toLowerCase() : '';
              const prevLen = nextBoard.items.length;
              nextBoard = {
                ...nextBoard,
                items: nextBoard.items.filter(
                  (it) =>
                    !(
                      (itemId && it.id === itemId) ||
                      (itemTitle && it.title.trim().toLowerCase() === itemTitle)
                    )
                ),
              };
              if (nextBoard.items.length !== prevLen) {
                changeNotes.push('Removed board item');
              }
            }

            const normalizedBoard = normalizeBoardState(nextBoard);
            if (targetCard.isolated) {
              handleUpdateDashboardCardsImmediate(
                currentCards.map((c) =>
                  c.id === targetCard!.id ? { ...c, boardState: normalizedBoard } : c
                )
              );
            } else {
              handleUpdateBoardStateImmediate(normalizedBoard);
            }
            logAudit(
              'Board Updated',
              `Eclipse updated Board (${changeNotes.join(', ') || 'layout synced'})`,
              'task'
            );
            return {
              ok: true,
              summary:
                changeNotes.length > 0
                  ? `Updated Board (${changeNotes.join(' · ')}).`
                  : 'Updated Kanban Board.',
            };
          }

          case 'move_tasks_to_board': {
            const sourceTasks = tasksRef.current;
            if (sourceTasks.length === 0) {
              return { ok: false, summary: 'No tasks are currently in your Tasks card.' };
            }

            const rawTaskIds = Array.isArray(p.taskIds)
              ? p.taskIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
              : [];
            const rawTaskTitles = Array.isArray(p.taskTitles)
              ? p.taskTitles
                  .filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
                  .map((s) => s.trim().toLowerCase())
              : [];
            const filterCategory =
              typeof p.category === 'string' && p.category.trim() ? p.category.trim().toLowerCase() : '';
            const moveAll = Boolean(p.moveAll) || (rawTaskIds.length === 0 && rawTaskTitles.length === 0 && !filterCategory);

            const matchedTasks = sourceTasks.filter((t) => {
              if (moveAll) return true;
              if (rawTaskIds.includes(t.id)) return true;
              if (rawTaskTitles.some((tt) => t.title.trim().toLowerCase().includes(tt))) return true;
              if (filterCategory && t.category.trim().toLowerCase() === filterCategory) return true;
              return false;
            });

            if (matchedTasks.length === 0) {
              return { ok: false, summary: 'No matching tasks found to move to Board.' };
            }

            const requestedCardId = typeof p.cardId === 'string' ? p.cardId.trim() : '';
            let targetCard =
              (requestedCardId
                ? dashboardCardsRef.current.find((c) => c.id === requestedCardId && c.type === 'board')
                : undefined) ||
              dashboardCardsRef.current.find((c) => c.type === 'board' && !c.isolated) ||
              dashboardCardsRef.current.find((c) => c.type === 'board');

            let currentCards = [...dashboardCardsRef.current];
            const nowMs = Date.now();
            if (!targetCard) {
              const dims = CARD_DEFAULT_DIMENSIONS.board;
              const createdCard: DashboardCardInstance = {
                id: `card-board-${nowMs}`,
                type: 'board',
                title: 'Board',
                colSpan: dims.colSpan,
                widthPct: Math.round((dims.colSpan / 12) * 10000) / 100,
                height: dims.height,
              };
              currentCards = [...currentCards, createdCard];
              handleUpdateDashboardCardsImmediate(currentCards);
              targetCard = createdCard;
            }

            const baseBoard = normalizeBoardState(
              targetCard.isolated ? targetCard.boardState : boardStateRef.current
            );
            const cols = baseBoard.columns;
            const targetColIdRaw = typeof p.targetColumnId === 'string' ? p.targetColumnId.trim() : '';
            const targetColTitleRaw =
              typeof p.targetColumnTitle === 'string' ? p.targetColumnTitle.trim().toLowerCase() : '';
            const explicitCol =
              cols.find((c) => c.id === targetColIdRaw) ||
              cols.find((c) => c.title.trim().toLowerCase() === targetColTitleRaw);
            const firstCol = cols[0];
            const doneCol = cols[cols.length - 1];

            const newBoardItems: BoardTaskItem[] = matchedTasks.map((t, idx) => {
              const destCol = explicitCol || (t.completed ? doneCol : firstCol);
              const metaParts = [
                t.category && t.category !== 'General' ? `Category: ${t.category}` : '',
                t.priority ? `Priority: ${t.priority}` : '',
                t.dueAt ? `Due: ${new Date(t.dueAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : '',
              ].filter(Boolean);
              const priorityColor =
                t.priority === 'high' ? '#f43f5e' : t.priority === 'low' ? '#38bdf8' : undefined;
              return {
                id: `bitem-moved-${nowMs}-${idx}`,
                columnId: destCol.id,
                title: t.title,
                ...(metaParts.length > 0 ? { notes: metaParts.join(' · ') } : {}),
                ...(priorityColor ? { color: priorityColor } : {}),
                createdAt: nowMs + idx,
                order: baseBoard.items.length + idx,
              };
            });

            const nextBoard = normalizeBoardState({
              columns: cols,
              items: [...baseBoard.items, ...newBoardItems],
            });

            if (targetCard.isolated) {
              handleUpdateDashboardCardsImmediate(
                currentCards.map((c) =>
                  c.id === targetCard!.id ? { ...c, boardState: nextBoard } : c
                )
              );
            } else {
              handleUpdateBoardStateImmediate(nextBoard);
            }

            const shouldRemoveFromTasks = p.removeFromTasks !== false;
            if (shouldRemoveFromTasks) {
              const movedIdSet = new Set(matchedTasks.map((t) => t.id));
              handleReorderTasks(sourceTasks.filter((t) => !movedIdSet.has(t.id)));
            }

            logAudit(
              'Tasks Moved to Board',
              `Eclipse ${shouldRemoveFromTasks ? 'moved' : 'copied'} ${matchedTasks.length} task${matchedTasks.length === 1 ? '' : 's'} to Board`,
              'task'
            );
            return {
              ok: true,
              summary: `${shouldRemoveFromTasks ? 'Moved' : 'Copied'} ${matchedTasks.length} task${matchedTasks.length === 1 ? '' : 's'} from Tasks into your Board.`,
            };
          }

          default:
            return { ok: false, summary: `Unsupported action type "${proposal.type}".` };
        }
      } catch (err) {
        console.error('Failed to apply Eclipse action:', err);
        return { ok: false, summary: 'Failed to apply change.' };
      }
    },
    [
      activePalette.primary,
      activeWorkspace,
      allAvailablePaletteMeta,
      handleAddFolder,
      handleAddTask,
      handleChangeModelGlobal,
      handleCloseWorkspace,
      handleCreateEclipseReminder,
      handleCreateNewWorkspace,
      handleDeleteEclipseReminder,
      handleDeleteTask,
      handleHoldEscExitWorkspace,
      handleJumpToWorkspaceTarget,
      handleOpenCommandPalette,
      handleOpenCreateModal,
      handleRenameFolder,
      handleSelectHeaderTab,
      handleSelectPalette,
      handleSelectStudioSurface,
      handleToggleDarkMode,
      handleToggleThinkingGlobal,
      handleToggleWorkspaceSelector,
      handleUpdateBoardStateImmediate,
      handleUpdateDashboardCardsImmediate,
      handleUpdateEclipseReminder,
      handleUpdatePersonalization,
      handleUpdateTask,
      handleUpdateTimetableSlotsImmediate,
      handleUpdateWorkspace,
      isInsideWorkspaceView,
      logAudit,
      scheduleWindowBlurCommit,
      setLowEndMode,
      updateNightcoreMouseConfig,
    ]
  );

  // General alerts (Ringing Alarms + Completed Timers + Eclipse Timed Reminders + Monthly Recap + Encrypted .aet + Low-End Mode + Nightcore Mouse + archived notebook source notices)
  const headerNotifications = useMemo<AppNotificationItem[]>(() => {
    const items: AppNotificationItem[] = [];
    const now = new Date();
    const hourFmt = eclipseClockSnapshot.preferences?.hourFormat || '12';

    const triggeredAlarms = eclipseClockSnapshot.alarms.filter((a) => a.status === 'triggered');
    for (const al of triggeredAlarms) {
      const timeLabel = formatAlarmTimeLabel(al.hour, al.minute, hourFmt);
      items.push({
        id: `eclipse-alarm-ring:${al.id}:${al.triggeredAt || al.hour}:${al.minute}`,
        tab: 'general',
        kind: 'alarm',
        badge: 'ALARM RINGING',
        title: al.label,
        subtitle: `Set for ${timeLabel} · Alarm is ringing`,
        timeLabel: 'Now',
        urgent: true,
        isLive: true,
        highlightMode: 'highlighted',
        ctaLabel: 'Stop Alarm',
        onCtaClick: () => {
          stopAlarmRingLoop(al.id);
          dismissEclipseAlarmInStorage(al.id, 'notif-center');
        },
        secondaryCtaLabel: 'Snooze 5m',
        onSecondaryCtaClick: () => {
          stopAlarmRingLoop(al.id);
          snoozeEclipseAlarmInStorage(al.id, 5, 'notif-center');
        },
        onAction: () => {
          window.dispatchEvent(
            new CustomEvent('aether-open-eclipse-clock', { detail: { subView: 'alarm' } })
          );
        },
      });
    }

    const completedTimers = eclipseClockSnapshot.timers.filter((t) => t.status === 'completed');
    for (const tm of completedTimers) {
      items.push({
        id: `eclipse-timer-done:${tm.id}:${tm.completedAt || tm.createdAt}`,
        tab: 'general',
        kind: 'timer',
        badge: 'TIMER DONE',
        title: `${tm.label} Timer Complete`,
        subtitle: `${formatClockDurationShort(tm.totalMs)} countdown finished`,
        timeLabel: 'Done',
        isLive: true,
        highlightMode: 'highlighted',
        ctaLabel: 'Clear Timer',
        onCtaClick: () => {
          dismissInAppNotificationByTag(`aether-timer-${tm.id}`);
          dismissCompletedTimerInStorage(tm.id, 'notif-center');
        },
        onAction: () => {
          window.dispatchEvent(
            new CustomEvent('aether-open-eclipse-clock', { detail: { subView: 'timer' } })
          );
        },
      });
    }

    const activeReminders = [...eclipseReminders]
      .filter((r) => r.status === 'triggered' || r.status === 'scheduled')
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'triggered' ? -1 : 1;
        return a.triggerAt - b.triggerAt;
      });

    for (const rem of activeReminders) {
      const isDue = rem.status === 'triggered';
      items.push({
        id: `eclipse-reminder:${rem.id}:${rem.triggerAt}`,
        tab: 'general',
        kind: 'reminder',
        badge: isDue ? 'DUE NOW' : 'REMINDER',
        title: rem.title,
        subtitle: rem.notes
          ? `${rem.notes} · ${formatReminderClockTime(rem.triggerAt, now.getTime())}`
          : `${isDue ? 'Triggered' : 'Scheduled'} for ${formatReminderClockTime(rem.triggerAt, now.getTime())}`,
        timeLabel: isDue ? 'Now' : formatReminderCountdown(rem.triggerAt, now.getTime()),
        urgent: isDue,
        isLive: isDue,
        highlightMode: isDue ? 'highlighted' : undefined,
        ctaLabel: isDue ? 'Mark Done' : undefined,
        onCtaClick: isDue
          ? () => handleUpdateEclipseReminder(rem.id, { status: 'completed' })
          : undefined,
        secondaryCtaLabel: isDue ? 'Snooze +10m' : undefined,
        onSecondaryCtaClick: isDue
          ? () => handleUpdateEclipseReminder(rem.id, { snoozeMinutes: 10 })
          : undefined,
        onAction: () => {
          window.dispatchEvent(new CustomEvent('aether-open-eclipse-reminders'));
        },
      });
    }

    if (isLastFiveDaysOfMonth(now) && isEligibleForMonthlyRecap) {
      const monthKey = getMonthlyRecapMonthKey(now);
      const daysLeft = getDaysRemainingInMonthInclusive(now);
      const monthName = now.toLocaleString('en-US', { month: 'long' });
      items.push({
        id: `monthly-recap:${monthKey}`,
        tab: 'general',
        kind: 'feature',
        iconKind: 'monthly-recap',
        featured: true,
        badge: `WRAPPED · ${daysLeft}D LEFT`,
        title: `${monthName} Eclipse Wrapped`,
        subtitle: `Your compact ${monthName} monthly recap is ready — focus hours, 31-day skyline bars, top workspaces & lunar persona with ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left in ${monthName}.`,
        timeLabel: 'Recap',
        ctaLabel: 'Open Recap',
        onCtaClick: () => setIsMonthlyRecapOpen(true),
        onAction: () => setIsMonthlyRecapOpen(true),
      });
    }

    // -1. Featured Selling Announcement: Native Encrypted .aet Format
    items.push({
      id: 'feature:encrypted-aet-format-v1',
      tab: 'general',
      kind: 'feature',
      iconKind: 'encrypted-aet',
      featured: true,
      badge: 'NEW · SECURE',
      title: 'Encrypted .aet Archives',
      subtitle:
        'Every backup, folder & workspace export now seals into a compact, secure encrypted .aet archive with optional passphrase locks.',
      timeLabel: '.aet v1',
      ctaLabel: 'Open Backup',
      onCtaClick: handleOpenEncryptedBackupFromNotif,
      onAction: handleOpenEncryptedBackupFromNotif,
    });

    // 0. Featured Beta Announcement: Low-End Mode (Beta)
    items.push({
      id: 'feature:low-end-mode-beta-v1',
      tab: 'general',
      kind: 'feature',
      iconKind: 'low-end',
      featured: true,
      badge: 'BETA',
      title: 'Low-End Mode',
      subtitle:
        'Study smoothly without a dedicated GPU — swaps liquid blur & hover glow for simple translucent cards, zero-shader canvases, and lightweight transitions.',
      timeLabel: lowEndMode ? 'Active' : 'Beta',
      ctaLabel: lowEndMode ? 'Configure' : 'Enable Now',
      onCtaClick: handleEnableLowEndModeFromNotif,
      onAction: () => {
        setSettingsTabSignal({ tab: 'general', nonce: Date.now() });
        handleSelectHeaderTab('settings');
      },
    });

    // 1. Featured Beta Announcement: Nightcore Mouse
    items.push({
      id: 'feature:nightcore-mouse-beta-v1',
      tab: 'general',
      kind: 'feature',
      featured: true,
      badge: 'BETA',
      title: 'Nightcore Mouse',
      subtitle:
        'Hands-free dwell auto-click is here in Beta: hover over any button, workspace block, or control to left-click automatically with smart failsafes.',
      timeLabel: nightcoreMouseConfig.enabled ? 'Active' : 'Beta',
      ctaLabel: nightcoreMouseConfig.enabled ? 'Configure' : 'Try Now',
      onCtaClick: handleTryNightcoreMouse,
      onAction: () => {
        setSettingsTabSignal({ tab: 'nightcore-mouse', nonce: Date.now() });
        handleSelectHeaderTab('settings');
      },
    });

    // 2. Expired notebook sources alerts
    expiredSourcesNotice.forEach((notice) => {
      items.push({
        id: `expired-src:${notice.workspaceId}:${notice.sourceId}`,
        tab: 'general',
        kind: 'source',
        title: `Source archived in ${notice.workspaceName}`,
        subtitle: `"${notice.sourceTitle}" was archived after ${notice.inactiveDays} days of inactivity.`,
        timeLabel: `${notice.inactiveDays}d idle`,
        urgent: true,
        onAction: () => handleSelectWorkspace(notice.workspaceId),
      });
    });

    return items;
  }, [
    eclipseClockSnapshot,
    eclipseReminders,
    handleUpdateEclipseReminder,
    recapDayKey,
    isEligibleForMonthlyRecap,
    expiredSourcesNotice,
    handleSelectWorkspace,
    handleSelectHeaderTab,
    lowEndMode,
    handleEnableLowEndModeFromNotif,
    handleOpenEncryptedBackupFromNotif,
    nightcoreMouseConfig.enabled,
    handleTryNightcoreMouse,
  ]);

  const handleToggleAnyTask = useCallback(
    (taskId: string) => {
      const now = new Date();
      const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const inPrimary = tasksRef.current.some((t) => t.id === taskId);
      if (inPrimary) {
        const nextTasks = tasksRef.current.map((t) => {
          if (t.id !== taskId) return t;
          const updated = !t.completed;
          logAudit(
            updated ? 'Task Completed' : 'Task Reopened',
            `Status toggled for task "${t.title}"`,
            'task'
          );
          return {
            ...t,
            completed: updated,
            ...(updated && t.repeatDays && t.repeatDays.length > 0
              ? { lastCompletedDateKey: todayKey }
              : {}),
          };
        });
        tasksRef.current = nextTasks;
        setTasks(nextTasks);
        safeSetLocalStorage('aether_tasks', JSON.stringify(nextTasks));
        markSliceDirty('dashboard');
        return;
      }
      const nextCards = dashboardCardsRef.current.map((card) => {
        if (card.type !== 'tasks' || !card.isolated || !card.tasks?.some((t) => t.id === taskId)) {
          return card;
        }
        return {
          ...card,
          tasks: card.tasks.map((t) => {
            if (t.id !== taskId) return t;
            const updated = !t.completed;
            return {
              ...t,
              completed: updated,
              ...(updated && t.repeatDays && t.repeatDays.length > 0
                ? { lastCompletedDateKey: todayKey }
                : {}),
            };
          }),
        };
      });
      handleUpdateDashboardCardsImmediate(nextCards);
    },
    [logAudit, markSliceDirty, handleUpdateDashboardCardsImmediate]
  );

  const handleAdvanceBoardItemNotification = useCallback(
    (itemId: string) => {
      const advanceInState = (state: BoardState): { changed: boolean; next: BoardState } => {
        const targetItem = state.items.find((it) => it.id === itemId);
        if (!targetItem) return { changed: false, next: state };
        const { targetColumn, source } = resolveBoardCompletionTarget(targetItem, state.columns);
        if (!targetColumn || targetColumn.id === targetItem.columnId) {
          return { changed: false, next: state };
        }
        const nextOrder = state.items.filter((it) => it.columnId === targetColumn.id).length;
        const nextItems = state.items.map((it) => {
          if (it.id !== itemId) return it;
          const updated = { ...it, columnId: targetColumn.id, order: nextOrder };
          if (source === 'task-link') {
            delete updated.targetColumnId;
          }
          return updated;
        });
        logAudit('Board Card Moved', `Moved "${targetItem.title}" to ${targetColumn.title}`, 'task');
        return {
          changed: true,
          next: normalizeBoardState({ columns: state.columns, items: nextItems }),
        };
      };

      const primaryAttempt = advanceInState(boardStateRef.current);
      if (primaryAttempt.changed) {
        handleUpdateBoardStateImmediate(primaryAttempt.next);
        return;
      }

      let touchedIsolated = false;
      const nextCards = dashboardCardsRef.current.map((card) => {
        if (card.type !== 'board' || !card.isolated || !card.boardState) return card;
        const attempt = advanceInState(card.boardState);
        if (!attempt.changed) return card;
        touchedIsolated = true;
        return { ...card, boardState: attempt.next };
      });
      if (touchedIsolated) {
        handleUpdateDashboardCardsImmediate(nextCards);
      }
    },
    [logAudit, handleUpdateBoardStateImmediate, handleUpdateDashboardCardsImmediate]
  );

  const notificationScheduleFeed = useMemo<NotificationScheduleFeed>(() => {
    const hasPrimaryTasks = dashboardCards.some((c) => c.type === 'tasks' && !c.isolated);
    const hasPrimaryExams = dashboardCards.some((c) => c.type === 'exam_schedule' && !c.isolated);
    const hasPrimaryBoard = dashboardCards.some((c) => c.type === 'board' && !c.isolated);
    const hasEnabledPrimaryTimetable = dashboardCards.some(
      (c) => c.type === 'timetable' && !c.isolated && c.notificationsEnabled !== false
    );
    const hasEnabledPrimaryCalendar = dashboardCards.some(
      (c) => c.type === 'calendar' && !c.isolated && c.notificationsEnabled !== false
    );

    const mergedTimetable = hasEnabledPrimaryTimetable ? [...timetableSlots] : [];
    const seenTt = new Set(mergedTimetable.map((s) => s.id));
    const mergedCalendar = hasEnabledPrimaryCalendar ? [...localCalendarEvents] : [];
    const seenCal = new Set(mergedCalendar.map((ev) => ev.id));
    const mergedExams = hasPrimaryExams ? [...examSchedules] : [];
    const seenExams = new Set(mergedExams.map((ex) => ex.id));
    const mergedTasks = hasPrimaryTasks ? [...tasks] : [];
    const seenTasks = new Set(mergedTasks.map((t) => t.id));
    let mergedBoard: BoardState | undefined = hasPrimaryBoard ? boardState : undefined;

    for (const card of dashboardCards) {
      if (!card.isolated) continue;
      if (card.type === 'timetable' && card.timetableSlots && card.notificationsEnabled !== false) {
        for (const s of card.timetableSlots) {
          if (!seenTt.has(s.id)) {
            seenTt.add(s.id);
            mergedTimetable.push(s);
          }
        }
      } else if (
        card.type === 'calendar' &&
        card.calendarEvents &&
        card.notificationsEnabled !== false
      ) {
        for (const ev of card.calendarEvents) {
          if (!seenCal.has(ev.id)) {
            seenCal.add(ev.id);
            mergedCalendar.push(ev);
          }
        }
      } else if (card.type === 'exam_schedule' && card.examSchedules) {
        for (const ex of card.examSchedules) {
          if (!seenExams.has(ex.id)) {
            seenExams.add(ex.id);
            mergedExams.push(ex);
          }
        }
      } else if (card.type === 'tasks' && card.tasks) {
        for (const t of card.tasks) {
          if (!seenTasks.has(t.id)) {
            seenTasks.add(t.id);
            mergedTasks.push(t);
          }
        }
      } else if (card.type === 'board' && card.boardState) {
        mergedBoard = mergedBoard
          ? mergeBoardStates(mergedBoard, card.boardState)
          : normalizeBoardState(card.boardState);
      }
    }

    return {
      dailyStudySeconds,
      timetableSlots: mergedTimetable,
      calendarEvents: mergedCalendar,
      examSchedules: mergedExams,
      tasks: mergedTasks,
      boardState: mergedBoard || boardState,
      onToggleTask: handleToggleAnyTask,
      onAdvanceBoardItem: handleAdvanceBoardItemNotification,
      onJumpToDashboard: handleJumpToDashboard,
      onJumpToAnalytics: handleJumpToAnalytics,
    };
  }, [
    dailyStudySeconds,
    timetableSlots,
    localCalendarEvents,
    examSchedules,
    tasks,
    boardState,
    dashboardCards,
    handleToggleAnyTask,
    handleAdvanceBoardItemNotification,
    handleJumpToDashboard,
    handleJumpToAnalytics,
  ]);

  // Listen to notification action buttons for tasks and timetable jumps
  useEffect(() => {
    const onCompleteTask = (e: Event) => {
      const taskId = (e as CustomEvent<{ taskId?: string }>).detail?.taskId;
      if (!taskId) return;
      const target = notificationScheduleFeed.tasks.find((t) => t.id === taskId);
      if (target && !target.completed) {
        handleToggleAnyTask(taskId);
      }
      dismissInAppNotificationByTag(`aether-task-${taskId}`);
    };
    const onOpenTimetable = () => {
      handleJumpToDashboard();
    };
    window.addEventListener('aether-task-complete', onCompleteTask);
    window.addEventListener('aether-open-dashboard-timetable', onOpenTimetable);
    return () => {
      window.removeEventListener('aether-task-complete', onCompleteTask);
      window.removeEventListener('aether-open-dashboard-timetable', onOpenTimetable);
    };
  }, [notificationScheduleFeed.tasks, handleToggleAnyTask, handleJumpToDashboard]);

  // Precision scheduler for Timetable Tasks & timed Task deadlines (respects paused days & completed tasks)
  useEffect(() => {
    if (!isAuthenticated) return;

    const checkTimetableTaskReminders = (): number | null => {
      const prefs = getNotificationPrefs();
      if (!prefs.enabled || !prefs.timetableTasks) return null;

      const now = new Date();
      const nowMs = now.getTime();
      const todayKey = toLocalDateKey(now);
      const todayWeekday = getWeekdayShort(now);
      const nowMinExact = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
      const pauseState = getStoredTimetablePauseState();
      const isPausedToday = isTimetablePausedForDay(pauseState, todayKey, todayWeekday, now);

      const tasksById = new Map(notificationScheduleFeed.tasks.map((t) => [t.id, t]));
      const coveredTaskIdsToday = new Set<string>();
      const upcomingDelaysMs: number[] = [];

      if (!isPausedToday) {
        for (const slot of notificationScheduleFeed.timetableSlots) {
          if (slot.day !== todayWeekday) continue;
          if (slot.linkedTaskId) {
            coveredTaskIdsToday.add(slot.linkedTaskId);
            const linkedTask = tasksById.get(slot.linkedTaskId);
            if (
              linkedTask &&
              (linkedTask.completed ||
                (linkedTask.repeatDays?.length && linkedTask.lastCompletedDateKey === todayKey))
            ) {
              continue;
            }
          }

          const ev = evaluateTimetableSlotStatus(slot, now);
          if (ev.status === 'elapsed') continue;
          const startMin = ev.startMin ?? parseTimeTokenToMinutes(slot.startTime);
          if (startMin === null) continue;

          const minsUntilStart = startMin - nowMinExact;
          const kindLabel = slot.kind === 'Task' ? 'Timetable Task' : slot.kind || 'Class';
          const roomSuffix = slot.room ? ` · ${slot.room}` : '';
          const timeWindow = slot.endTime ? `${slot.startTime}–${slot.endTime}` : slot.startTime;

          if (minsUntilStart <= 0 && minsUntilStart >= -2.5) {
            void sendSystemNotification({
              category: 'timetableTasks',
              dedupeKey: `tt-start:${todayKey}:${slot.id}:${slot.startTime}`,
              tag: `aether-tt-${slot.id}`,
              title: `Starting Now: ${slot.subject}`,
              body: `${kindLabel} (${timeWindow})${roomSuffix}`,
              badge: 'TIMETABLE NOW',
              urgent: true,
              sound: 'timetable',
              autoDismissMs: 12_000,
              primaryAction: slot.linkedTaskId
                ? {
                    label: 'Mark Done',
                    eventName: 'aether-task-complete',
                    detail: { taskId: slot.linkedTaskId },
                  }
                : {
                    label: 'Open Timetable',
                    eventName: 'aether-open-dashboard-timetable',
                  },
              onClickEvent: { eventName: 'aether-open-dashboard-timetable' },
            });
          } else if (
            prefs.timetableLeadMinutes > 0 &&
            minsUntilStart > 0 &&
            minsUntilStart <= prefs.timetableLeadMinutes
          ) {
            const minsRounded = Math.max(1, Math.ceil(minsUntilStart));
            void sendSystemNotification({
              category: 'timetableTasks',
              dedupeKey: `tt-soon:${todayKey}:${slot.id}:${slot.startTime}`,
              tag: `aether-tt-${slot.id}`,
              title: `${kindLabel} in ${minsRounded}m: ${slot.subject}`,
              body: `Starts at ${slot.startTime}${roomSuffix}`,
              badge: 'TIMETABLE',
              sound: 'timetable',
              autoDismissMs: 11_000,
              primaryAction: slot.linkedTaskId
                ? {
                    label: 'Mark Done',
                    eventName: 'aether-task-complete',
                    detail: { taskId: slot.linkedTaskId },
                  }
                : {
                    label: 'Open Timetable',
                    eventName: 'aether-open-dashboard-timetable',
                  },
              onClickEvent: { eventName: 'aether-open-dashboard-timetable' },
            });
          }

          if (minsUntilStart > 0) {
            const leadDelta = minsUntilStart - prefs.timetableLeadMinutes;
            if (prefs.timetableLeadMinutes > 0 && leadDelta > 0) {
              upcomingDelaysMs.push(leadDelta * 60_000 + 250);
            }
            upcomingDelaysMs.push(minsUntilStart * 60_000 + 250);
          }
        }
      }

      // Timed tasks with an explicit dueAt timestamp (not already covered by today's timetable slot)
      for (const task of notificationScheduleFeed.tasks) {
        if (
          task.completed ||
          (task.repeatDays?.length && task.lastCompletedDateKey === todayKey) ||
          !task.dueAt ||
          coveredTaskIdsToday.has(task.id)
        ) {
          continue;
        }
        const dueMs = Date.parse(task.dueAt);
        if (!Number.isFinite(dueMs)) continue;
        const minsUntilDue = (dueMs - nowMs) / 60_000;
        const dueClock = new Date(dueMs).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });

        if (minsUntilDue <= 0 && minsUntilDue >= -3) {
          void sendSystemNotification({
            category: 'timetableTasks',
            dedupeKey: `task-due-now:${todayKey}:${task.id}:${task.dueAt}`,
            tag: `aether-task-${task.id}`,
            title: `Task Due Now: ${task.title}`,
            body: `${task.category || 'Task'} · Due at ${dueClock}`,
            badge: 'TASK DUE',
            urgent: true,
            sound: 'timetable',
            autoDismissMs: 12_000,
            primaryAction: {
              label: 'Mark Done',
              eventName: 'aether-task-complete',
              detail: { taskId: task.id },
            },
            onClickEvent: { eventName: 'aether-open-dashboard-timetable' },
          });
        } else if (
          prefs.timetableLeadMinutes > 0 &&
          minsUntilDue > 0 &&
          minsUntilDue <= prefs.timetableLeadMinutes
        ) {
          const minsRounded = Math.max(1, Math.ceil(minsUntilDue));
          void sendSystemNotification({
            category: 'timetableTasks',
            dedupeKey: `task-due-soon:${todayKey}:${task.id}:${task.dueAt}`,
            tag: `aether-task-${task.id}`,
            title: `Task in ${minsRounded}m: ${task.title}`,
            body: `${task.category || 'Task'} · Due at ${dueClock}`,
            badge: 'TASK SOON',
            sound: 'timetable',
            autoDismissMs: 10_000,
            primaryAction: {
              label: 'Mark Done',
              eventName: 'aether-task-complete',
              detail: { taskId: task.id },
            },
            onClickEvent: { eventName: 'aether-open-dashboard-timetable' },
          });
        }

        if (minsUntilDue > 0 && minsUntilDue < 24 * 60) {
          const leadDelta = minsUntilDue - prefs.timetableLeadMinutes;
          if (prefs.timetableLeadMinutes > 0 && leadDelta > 0) {
            upcomingDelaysMs.push(leadDelta * 60_000 + 250);
          }
          upcomingDelaysMs.push(minsUntilDue * 60_000 + 250);
        }
      }

      if (upcomingDelaysMs.length === 0) return null;
      return Math.max(1000, Math.min(2_147_483_647, Math.min(...upcomingDelaysMs)));
    };

    let exactTimer: number | undefined;
    const scheduleNext = () => {
      if (exactTimer !== undefined) {
        window.clearTimeout(exactTimer);
        exactTimer = undefined;
      }
      const nextDelay = checkTimetableTaskReminders();
      if (nextDelay !== null) {
        exactTimer = window.setTimeout(scheduleNext, nextDelay);
      }
    };

    scheduleNext();
    const intervalId = window.setInterval(scheduleNext, 25_000);
    const onRefresh = () => scheduleNext();
    const onVisibility = () => {
      if (!document.hidden) scheduleNext();
    };
    window.addEventListener(TIMETABLE_PAUSE_EVENT, onRefresh);
    window.addEventListener(NOTIFICATION_PREFS_CHANGE_EVENT, onRefresh);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (exactTimer !== undefined) window.clearTimeout(exactTimer);
      window.clearInterval(intervalId);
      window.removeEventListener(TIMETABLE_PAUSE_EVENT, onRefresh);
      window.removeEventListener(NOTIFICATION_PREFS_CHANGE_EVENT, onRefresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    isAuthenticated,
    notificationScheduleFeed.timetableSlots,
    notificationScheduleFeed.tasks,
  ]);

  const handleCloseMonthlyRecap = useCallback(() => {
    const key = getMonthlyRecapMonthKey(new Date());
    autoOpenedMonthlyRecapMonthRef.current = key;
    markMonthlyRecapSeen(key);
    setIsMonthlyRecapOpen(false);
  }, []);

  const handleJumpToAnalyticsFromRecap = useCallback(() => {
    const key = getMonthlyRecapMonthKey(new Date());
    autoOpenedMonthlyRecapMonthRef.current = key;
    markMonthlyRecapSeen(key);
    setIsMonthlyRecapOpen(false);
    handleSelectHeaderTab('analytics');
  }, [handleSelectHeaderTab]);

  return (
    <MotionConfig
      reducedMotion="user"
      transition={lowEndMode ? { duration: 0.2, ease: [0.22, 1, 0.36, 1] } : undefined}
    >
    <div
      className={`relative ${
        activeTab === 'notebooklm' || activeTab === 'lander' ? 'h-[100dvh] md:h-screen overflow-hidden' : 'min-h-[100dvh] md:min-h-screen overflow-x-clip'
      } flex flex-col font-sans ${
        darkMode ? 'dark text-slate-100' : 'text-slate-900'
      }`}
      style={{
        backgroundColor: activeTab === 'lander' || darkMode ? activePalette.bgDark : '#f8fafc',
        color: activeTab === 'lander' || darkMode ? '#f8fafc' : '#0f172a',
      }}
    >
      {/* Dynamic theme-reactive Topographic Background Canvas Layer fitted to entire screen (skipped only on lander) */}
      {activeTab !== 'lander' && (
        <div className="fixed inset-0 pointer-events-none bg-topo z-0" aria-hidden="true" />
      )}

      {/* Physics-based SmoothCursor with smooth edges (disabled on touch devices) */}
      <SmoothCursor
        cursorStyle={cursorStyle}
        activePalette={activePalette}
        cursorColorAdapter={cursorColorAdapter}
        darkMode={darkMode}
      />

      {/* Nightcore Mouse (Beta): Dwell auto-click controller with global workspace failsafes */}
      <NightcoreMouseController
        config={nightcoreMouseConfig}
        activePalette={activePalette}
        darkMode={darkMode}
      />

      {/* Isolated GPU transition overlay — handles window, tab, workspace, and mode transitions */}
      <WindowTransitionOverlay
        activeTab={activeTab}
        isOneNoteOpen={isOneNoteOpen}
        isGeminiWorkspaceOpen={isGeminiWorkspaceOpen}
        activeWorkspaceId={activeWorkspaceId}
        transitionNonce={transitionNonce}
        transitionMode={surfaceTransitionMode}
      />

      {/* Seamless Light <-> Dark Celestial Blur Transition Overlay */}
      <ThemeTransitionOverlay
        transition={themeTransition}
        activePalette={activePalette}
      />

      {/* Top-to-Bottom Glowing Blur Morph Animation on Color Theme Change (Disabled on lander page) */}
      {paletteMorph && activeTab !== 'lander' && (
        <div
          key={`palette-morph-${paletteMorph.id}`}
          className="fixed inset-0 z-[75] pointer-events-none overflow-hidden palette-morph-container"
          aria-hidden="true"
        >
          {/* Top-to-bottom expanding aura curtain */}
          <div
            className="palette-morph-curtain"
            style={{
              ['--morph-primary' as any]: paletteMorph.palette.primary,
              ['--morph-accent' as any]: paletteMorph.palette.accent,
            }}
          />

          {/* Traveling Glowing Blur Beam Wave */}
          <div
            className="palette-morph-wave"
            style={{
              ['--morph-primary' as any]: paletteMorph.palette.primary,
              ['--morph-accent' as any]: paletteMorph.palette.accent,
            }}
          >
            {/* Upper ambient diffusion halo */}
            <div className="palette-morph-halo-top" />

            {/* Center Liquid Glass Frosted Blur Core */}
            <div className="palette-morph-blur-core" />

            {/* Intense Laser Beam Crest with Chromatic Glow */}
            <div className="palette-morph-crest" />

            {/* Lower forward glowing flare */}
            <div className="palette-morph-halo-bottom" />
          </div>
        </div>
      )}

      {/* Dedicated Sliding Workspace Selector Bar */}
      <WorkspaceSelectorBar
        isOpen={isWorkspaceSelectorOpen}
        onClose={handleCloseWorkspaceSelector}
        workspaces={workspaces}
        activeWorkspaceId={activeWorkspaceId}
        onSelectWorkspace={handleSelectWorkspace}
        onCreateWorkspace={handleCreateAssortedWorkspace}
        onUpdateWorkspace={handleUpdateWorkspace}
        onCloseWorkspace={handleCloseWorkspace}
        onDeleteWorkspace={handleDeleteWorkspacePermanently}
        onReorderWorkspaces={handleReorderWorkspaces}
        onOpenCreationStudio={handleOpenCreateModal}
        activePalette={activePalette}
        darkMode={darkMode}
      />

      {/* Primary Workspace Stage (Container below the Header & Workspaces Studio window tile) */}
      <div
        aria-hidden={
          surfaceTransitionMode === 'frost'
            ? isOneNoteOpen || isGeminiWorkspaceOpen
            : oneNotePresence.isVisible || geminiPresence.isVisible
        }
        className={`${
          activeTab === 'notebooklm' || activeTab === 'lander' ? 'h-[100dvh] md:h-screen overflow-hidden' : 'min-h-[100dvh] md:min-h-screen'
        } flex flex-col w-full ${
          surfaceTransitionMode === 'frost' ? '' : 'hyprland-slide'
        } relative z-10 origin-top ${
          (surfaceTransitionMode === 'frost' ? isOneNoteOpen : oneNotePresence.isVisible)
            ? `${
                surfaceTransitionMode === 'frost' ? 'translate-x-0' : '-translate-x-[100%]'
              } opacity-0 pointer-events-none select-none invisible`
            : (surfaceTransitionMode === 'frost' ? isGeminiWorkspaceOpen : geminiPresence.isVisible)
            ? `${
                surfaceTransitionMode === 'frost' ? 'translate-x-0' : 'translate-x-[100%]'
              } opacity-0 pointer-events-none select-none invisible`
            : 'translate-x-0 opacity-100 pointer-events-auto visible'
        }`}
      >
        {/* Top Floating Centered Header (Portaled above stage — stays sharp during window blur transitions) */}
        <Header
          isAuthenticated={isAuthenticated}
          activeTab={pendingHeaderTab ?? activeTab}
          onSelectTab={handleSelectHeaderTab}
          onSlideExitWorkspace={handleSlideExitWorkspace}
          onDragBack={handleDragHeaderBack}
          canDragBack={isInsideWorkspaceView || Boolean(backNavTarget)}
          dragBackLabel={
            isInsideWorkspaceView
              ? outsideWorkspaceTarget?.label ||
                (previousTabBeforeWorkspaceRef.current === 'library'
                  ? 'Library'
                  : previousTabBeforeWorkspaceRef.current === 'analytics'
                  ? 'Analytics'
                  : previousTabBeforeWorkspaceRef.current === 'settings'
                  ? 'Settings'
                  : previousTabBeforeWorkspaceRef.current === 'lander'
                  ? 'Home'
                  : 'Dashboard')
              : backNavTarget?.label
          }
          onToggleMobileSettings={handleToggleMobileSettingsTab}
          onOpenCreate={handleOpenCreateModal}
          onOpenNotebookLM={handleToggleWorkspaceSelector}
          darkMode={darkMode}
          activePalette={activePalette}
          isWorkspaceSelectorOpen={isWorkspaceSelectorOpen}
          isCreateStudioOpen={isCreateModalOpen}
          isStageHidden={isOneNoteOpen || isGeminiWorkspaceOpen || isMetaverseEdit || activeTab === 'notebooklm' || isCreateModalOpen}
          autoHideOnTopEdge={activeTab === 'notebooklm' || isOneNoteOpen || isGeminiWorkspaceOpen}
          isStudioMode={activeTab === 'notebooklm' || isOneNoteOpen || isGeminiWorkspaceOpen}
          workspaceMode={
            activeWorkspace?.mode === 'onenote-only'
              ? 'onenote-only'
              : activeWorkspace?.mode === 'ide-only'
              ? 'ide-only'
              : 'full'
          }
          activeWorkspaceId={activeWorkspace?.id || activeWorkspaceId}
          activeStudioSurface={
            pendingStudioSurface ??
            (activeWorkspace?.mode === 'onenote-only'
              ? 'onenote'
              : activeWorkspace?.mode === 'ide-only'
              ? 'notebooklm'
              : isGeminiWorkspaceOpen
              ? 'gemini'
              : isOneNoteOpen
              ? 'onenote'
              : 'notebooklm')
          }
          onSelectStudioSurface={handleSelectStudioSurface}
          notifications={headerNotifications}
          scheduleFeed={notificationScheduleFeed}
          smoothScroll={effectiveSmoothScroll}
          onOpenCommandPalette={handleOpenCommandPalette}
          isCommandPaletteOpen={commandPaletteState.open}
          isOnline={isOnline}
          pendingOfflineCount={pendingOfflineCount}
        />

        {/* Main Tab View Switcher — Unified Aether-Note smooth blur-out -> hold -> blur-in stage (strictly below Workspaces Studio tile) */}
        <WindowBlurMotionMain
          isOccluded={surfaceTransitionMode === 'frost' && (isOneNoteOpen || isGeminiWorkspaceOpen)}
          className={`flex-1 min-h-0 w-full ${activeTab === 'notebooklm' || activeTab === 'lander' ? 'h-full overflow-hidden flex flex-col' : 'min-h-[100dvh] md:min-h-screen'}`}
        >
              {activeTab === 'lander' && (
                <PolygonCanvas
                  isLoggedIn={Boolean(firebaseUser) || (isAuthenticated && Boolean(authProfile.isGuest))}
                  onEnterApp={handleEnterLanderApp}
                  activePalette={activePalette}
                  onPaletteChange={handleLanderPaletteChange}
                />
              )}

              {(activeTab === 'dashboard' || (!lowEndMode && isAuthenticated && visitedMainTabs.includes('dashboard'))) && (
                <div
                  style={
                    activeTab === 'dashboard'
                      ? undefined
                      : {
                          position: 'fixed',
                          top: 0,
                          left: 0,
                          width: '100%',
                          height: '100dvh',
                          overflow: 'hidden',
                          visibility: 'hidden',
                          opacity: 0,
                          pointerEvents: 'none',
                          zIndex: -20,
                          contain: 'strict',
                        }
                  }
                  aria-hidden={activeTab !== 'dashboard'}
                  inert={activeTab !== 'dashboard'}
                >
                  <Dashboard
                    isActive={activeTab === 'dashboard'}
                    studyDays={studyDays}
                    dailyStudySeconds={dailyStudySeconds}
                    tasks={tasks}
                    planners={planners}
                    onToggleTask={handleToggleTask}
                    onAddTask={handleAddTask}
                    onUpdateTask={handleUpdateTask}
                    onDeleteTask={handleDeleteTask}
                    onReorderTasks={handleReorderTasks}
                    onAddPlanner={handleAddPlanner}
                    onUpdatePlanner={handleUpdatePlanner}
                    onUpdatePlannerProgress={handleUpdatePlannerProgress}
                    onDeletePlanner={handleDeletePlanner}
                    onReorderPlanners={handleReorderPlanners}
                    onOpenNotebookLM={handleOpenNotebookLMTab}
                    onOpenOneNote={handleDashboardOpenOneNote}
                    onSearchSelect={handleDashboardSearchSelect}
                    onMetaverseEditChange={setIsMetaverseEdit}
                    activePalette={activePalette}
                    darkMode={darkMode}
                    cards={dashboardCards}
                    onUpdateCards={handleUpdateDashboardCardsImmediate}
                    syllabusCourses={syllabusCourses}
                    onUpdateSyllabusCourses={setSyllabusCourses}
                    examSchedules={examSchedules}
                    onUpdateExamSchedules={setExamSchedules}
                    timetableSlots={timetableSlots}
                    onUpdateTimetableSlots={handleUpdateTimetableSlotsImmediate}
                    localCalendarEvents={localCalendarEvents}
                    onUpdateLocalCalendarEvents={handleUpdateLocalCalendarEventsImmediate}
                    scratchpadNotes={scratchpadNotes}
                    onUpdateScratchpadNotes={handleUpdateScratchpadNotesImmediate}
                    boardState={boardState}
                    onUpdateBoardState={handleUpdateBoardStateImmediate}
                    userName={activeUserName}
                  />
                </div>
              )}

              {activeTab === 'notebooklm' &&
                (activeWorkspace?.mode === 'onenote-only' ? (
                  <LazySectionBoundary>
                    <Suspense fallback={null}>
                      <OneNoteWorkspace
                        workspaceId={activeWorkspace.id}
                        standalone={true}
                        isOpen={true}
                        notebooks={oneNoteNotebooks}
                        onCloseBack={handleBackToLibraryFromOneNote}
                        onUpdateNotebooks={handleUpdateActiveNotebooks}
                        onWorkspaceLocalActivity={handleWorkspaceLocalActivity}
                        activePalette={activePalette}
                        darkMode={darkMode}
                        smoothScroll={effectiveSmoothScroll}
                      />
                    </Suspense>
                  </LazySectionBoundary>
                ) : activeWorkspace?.mode === 'ide-only' ? (
                  <LazySectionBoundary>
                    <Suspense fallback={null}>
                      <AetherIdeModal
                        standalone={true}
                        isOpen={true}
                        onClose={handleBackToLibraryFromOneNote}
                        workspaces={workspaces}
                        activeWorkspaceId={activeWorkspace.id}
                        workspaceName={activeWorkspace.name}
                        onUpdateCodeBlock={handleUpdateCodeBlockLive}
                        onCreateCodeBlock={handleCreateCodeBlockLive}
                        onJumpToCodeBlockNote={handleJumpToCodeBlockNote}
                        darkMode={darkMode}
                        activePalette={activePalette}
                      />
                    </Suspense>
                  </LazySectionBoundary>
                ) : (
                  <LazySectionBoundary>
                    <Suspense fallback={null}>
                      <NotebookLMView
                        workspaceId={activeWorkspace?.id}
                        workspaceName={activeWorkspace?.name}
                        chatMessages={activeWorkspace?.chatMessages}
                        onUpdateChatMessages={handleUpdateActiveChatMessages}
                        sources={sources}
                        oneNoteNotebooks={oneNoteNotebooks}
                        onUpdateOneNoteNotebooks={handleUpdateActiveNotebooks}
                        onToggleSource={handleToggleSource}
                        onAddSource={handleAddSource}
                        onPatchSource={handlePatchSource}
                        onDeleteSource={handleDeleteSource}
                        onReuploadSource={handleReuploadSource}
                        onTouchSources={handleTouchSources}
                        expiredSourcesNotice={activeWorkspaceExpiredNotice}
                        onDismissExpiredNotice={handleDismissActiveExpiredNotice}
                        onOpenOneNoteNotes={handleOpenOneNoteModal}
                        onOpenGeminiWorkspace={handleOpenGeminiModal}
                        onBack={handleBackFromNotebookLM}
                        selectedModel={selectedModel}
                        onChangeModel={handleChangeModelGlobal}
                        enableThinking={enableThinking}
                        activePalette={activePalette}
                        darkMode={darkMode}
                        smoothScroll={effectiveSmoothScroll}
                        userName={activeUserName}
                        hasGeminiApiKey={hasGeminiApiKey}
                        onOpenSettings={handleOpenSettingsFromAi}
                        onSelectStudioSurface={handleSelectStudioSurface}
                      />
                    </Suspense>
                  </LazySectionBoundary>
                ))}

              {(activeTab === 'library' || (!lowEndMode && isAuthenticated && visitedMainTabs.includes('library'))) && (
                <div
                  style={
                    activeTab === 'library'
                      ? undefined
                      : {
                          position: 'fixed',
                          top: 0,
                          left: 0,
                          width: '100%',
                          height: '100dvh',
                          overflow: 'hidden',
                          visibility: 'hidden',
                          opacity: 0,
                          pointerEvents: 'none',
                          zIndex: -20,
                          contain: 'strict',
                        }
                  }
                  aria-hidden={activeTab !== 'library'}
                  inert={activeTab !== 'library'}
                >
                  <LazySectionBoundary>
                    <Suspense fallback={null}>
                      <LibraryView
                        isActive={activeTab === 'library'}
                        items={libraryItems}
                        folders={folders}
                        workspaces={workspaces}
                        onOpenItem={handleOpenLibraryItem}
                        onAddFolder={handleAddFolder}
                        onRenameFolder={handleRenameFolder}
                        onDeleteFolder={handleDeleteFolder}
                        onReorderFolders={handleReorderFoldersStable}
                        onReorderItems={handleReorderLibraryCards}
                        onToggleStar={handleToggleStar}
                        onSelectWorkspace={handleSelectWorkspace}
                        onAssignWorkspaceToFolder={handleAssignWorkspaceToFolder}
                        onRemoveWorkspaceFromFolder={handleRemoveWorkspaceFromFolder}
                        onUpdateWorkspace={handleUpdateWorkspace}
                        onDeleteWorkspacePermanently={handleDeleteWorkspacePermanently}
                        onCreateWorkspaceInFolder={handleCreateWorkspaceInFolderStable}
                        onExportWorkspace={handleExportWorkspace}
                        onExportFolder={handleExportFolder}
                        onImportLibraryPackage={handleImportLibraryPackage}
                        folderSignal={libraryFolderSignal}
                        activePalette={activePalette}
                        darkMode={darkMode}
                      />
                    </Suspense>
                  </LazySectionBoundary>
                </div>
              )}

              {(activeTab === 'analytics' || (!lowEndMode && isAuthenticated && visitedMainTabs.includes('analytics'))) && (
                <div
                  style={
                    activeTab === 'analytics'
                      ? undefined
                      : {
                          position: 'fixed',
                          top: 0,
                          left: 0,
                          width: '100%',
                          height: '100dvh',
                          overflow: 'hidden',
                          visibility: 'hidden',
                          opacity: 0,
                          pointerEvents: 'none',
                          zIndex: -20,
                          contain: 'strict',
                        }
                  }
                  aria-hidden={activeTab !== 'analytics'}
                  inert={activeTab !== 'analytics'}
                >
                  <LazySectionBoundary>
                    <Suspense fallback={null}>
                      <AnalyticsView
                        isActive={activeTab === 'analytics'}
                        workspaces={workspaces}
                        folders={folders}
                        activeWorkspaceId={activeWorkspace?.id || activeWorkspaceId}
                        workspaceSeconds={workspaceSeconds}
                        studioSurfaceSeconds={studioSurfaceSeconds}
                        workspaceInteractions={workspaceInteractions}
                        dailyStudySeconds={dailyStudySeconds}
                        auditLogs={auditLogs}
                        tasks={tasks}
                        onJumpToAudit={handleJumpToAudit}
                        onOpenFolderInLibrary={handleOpenFolderInLibrary}
                        onOpenMonthlyRecap={() => setIsMonthlyRecapOpen(true)}
                        activePalette={activePalette}
                        darkMode={darkMode}
                      />
                    </Suspense>
                  </LazySectionBoundary>
                </div>
              )}

              {(activeTab === 'settings' || (!lowEndMode && isAuthenticated && visitedMainTabs.includes('settings'))) && (
                <div
                  style={
                    activeTab === 'settings'
                      ? undefined
                      : {
                          position: 'fixed',
                          top: 0,
                          left: 0,
                          width: '100%',
                          height: '100dvh',
                          overflow: 'hidden',
                          visibility: 'hidden',
                          opacity: 0,
                          pointerEvents: 'none',
                          zIndex: -20,
                          contain: 'strict',
                        }
                  }
                  aria-hidden={activeTab !== 'settings'}
                  inert={activeTab !== 'settings'}
                >
                  <LazySectionBoundary>
                    <Suspense fallback={null}>
                      <SettingsView
                        isActive={activeTab === 'settings'}
                        darkMode={darkMode}
                        onToggleDarkMode={handleToggleDarkMode}
                        activePaletteId={activePaletteId}
                        activePalette={activePalette}
                        onSelectPalette={handleSelectPalette}
                        customPaletteConfig={customPaletteConfig}
                        onUpdateCustomPalette={handleUpdateCustomPalette}
                        savedCustomPalettes={savedCustomPalettes}
                        onSaveCustomPalette={handleSaveCustomPalette}
                        onDeleteSavedCustomPalette={handleDeleteSavedCustomPalette}
                        customSolidPaletteConfig={customSolidPaletteConfig}
                        onUpdateCustomSolidPalette={handleUpdateCustomSolidPalette}
                        savedCustomSolidPalettes={savedCustomSolidPalettes}
                        onSaveCustomSolidPalette={handleSaveCustomSolidPalette}
                        onDeleteSavedCustomSolidPalette={handleDeleteSavedCustomSolidPalette}
                        iconPack={iconPack}
                        onChangeIconPack={handleChangeIconPack}
                        backgroundTexture={backgroundTexture}
                        onChangeBackgroundTexture={handleChangeBackgroundTexture}
                        selectedModel={selectedModel}
                        onChangeModel={handleChangeModelGlobal}
                        enableThinking={enableThinking}
                        onToggleThinking={handleToggleThinkingGlobal}
                        onResetData={handleResetData}
                        cursorStyle={cursorStyle}
                        onChangeCursorStyle={handleChangeCursorStyle}
                        cursorColorAdapter={cursorColorAdapter}
                        onChangeCursorColorAdapter={setCursorColorAdapter}
                        smoothScroll={smoothScroll}
                        onToggleSmoothScroll={handleToggleSmoothScrollSetting}
                        onSignOut={handleSignOut}
                        authenticatedEmail={activeUserEmail}
                        authenticatedName={effectiveFullName || accountBaseName}
                        accountBaseName={accountBaseName}
                        isGuestSession={isGuestSession}
                        personalization={geminiPersonalization}
                        onUpdatePersonalization={handleUpdatePersonalization}
                        cloudSyncStatus={cloudSyncStatus}
                        cloudSyncError={cloudSyncError}
                        lastCloudSyncAt={lastCloudSyncAt}
                        onForceCloudSync={handleForceCloudSync}
                        onConnectGoogleAccount={handleConnectGoogleFromSettings}
                        isOnline={isOnline}
                        pendingOfflineCount={pendingOfflineCount}
                        isSigningOut={isSigningOut}
                        workspaceCount={workspaces.length}
                        nightcoreMouseConfig={nightcoreMouseConfig}
                        onUpdateNightcoreMouseConfig={updateNightcoreMouseConfig}
                        settingsTabSignal={settingsTabSignal}
                        glowMultiplier={glowMultiplier}
                        onChangeGlowMultiplier={handleChangeGlowMultiplier}
                        folderCount={folders.length}
                        taskCount={tasks.length}
                        onExportData={handleExportData}
                        onImportData={handleImportData}
                      />
                    </Suspense>
                  </LazySectionBoundary>
                </div>
              )}
        </WindowBlurMotionMain>
      </div>

      {/* Workspace Transition Scrim Curtain — slide mode only (omitted in frost mode so studio cross-dissolve has zero dark blink) */}
      {surfaceTransitionMode === 'slide' &&
        (oneNotePresence.shouldRender || geminiPresence.shouldRender) && (
          <div
            onClick={() => {
              setSurfaceTransitionMode('frost');
              scheduleWindowBlurCommit(
                () => {
                  setIsOneNoteOpen(false);
                  setIsGeminiWorkspaceOpen(false);
                },
                { mode: 'full', nextTab: 'notebooklm', nextStudioSurface: 'notebooklm' }
              );
            }}
            className={`fixed inset-0 z-40 bg-slate-950/35 transition-opacity duration-[200ms] ease-out ${
              isOneNoteOpen || isGeminiWorkspaceOpen
                ? 'opacity-100 pointer-events-auto'
                : 'opacity-0 pointer-events-none'
            }`}
          />
        )}

      {/* FULLSCREEN ONENOTE WORKSPACE (WARM-CACHED IN STUDIO FOR 0ms FRAME-LOCKED TRANSITIONS) */}
      {activeWorkspace?.mode !== 'onenote-only' &&
        activeWorkspace?.mode !== 'ide-only' &&
        oneNotePresence.shouldRender && (
        <LazySectionBoundary>
          <Suspense fallback={null}>
            <OneNoteWorkspace
              workspaceId={activeWorkspace?.id}
              notebooks={oneNoteNotebooks}
              isOpen={surfaceTransitionMode === 'frost' ? isOneNoteOpen : oneNotePresence.isVisible}
              transitionMode={surfaceTransitionMode}
              isDormant={oneNotePresence.isDormant}
              onCloseBack={handleCloseOneNoteModal}
              onUpdateNotebooks={handleUpdateActiveNotebooks}
              onWorkspaceLocalActivity={handleWorkspaceLocalActivity}
              activePalette={activePalette}
              darkMode={darkMode}
              smoothScroll={effectiveSmoothScroll}
              onSelectStudioSurface={handleSelectStudioSurface}
            />
          </Suspense>
        </LazySectionBoundary>
      )}

      {/* FULLSCREEN GEMINI WORKSPACE (WARM-CACHED IN STUDIO FOR 0ms FRAME-LOCKED TRANSITIONS) */}
      {activeWorkspace?.mode !== 'onenote-only' &&
        activeWorkspace?.mode !== 'ide-only' &&
        geminiPresence.shouldRender && (
        <LazySectionBoundary>
          <Suspense fallback={null}>
            <GeminiWorkspace
              workspaceId={activeWorkspace?.id}
              isOpen={surfaceTransitionMode === 'frost' ? isGeminiWorkspaceOpen : geminiPresence.isVisible}
              transitionMode={surfaceTransitionMode}
              isDormant={geminiPresence.isDormant}
              onCloseBack={handleCloseGeminiModal}
              activePalette={activePalette}
              darkMode={darkMode}
              conversations={geminiConversations}
              onUpdateConversations={handleUpdateActiveConversations}
              selectedModel={selectedModel}
              onChangeModel={handleChangeModelGlobal}
              smoothScroll={effectiveSmoothScroll}
              userName={activeUserName}
              hasGeminiApiKey={hasGeminiApiKey}
              onOpenSettings={handleOpenSettingsFromAi}
              oneNoteNotebooks={oneNoteNotebooks}
              getOneNoteNotebooks={getOneNoteNotebooks}
              onUpdateOneNoteNotebooks={handleUpdateActiveNotebooks}
              onOpenOneNoteNotes={handleOpenOneNoteModal}
              workspaceSources={activeWorkspace?.sources}
              onSelectStudioSurface={handleSelectStudioSurface}
            />
          </Suspense>
        </LazySectionBoundary>
      )}

      {/* Occasional 20s Eclipse Suggestion Toast on Dashboard */}
      {isAuthenticated && isEclipseEnabled && activeTab === 'dashboard' && (
        <EclipseSuggestionToast
          active={activeTab === 'dashboard'}
          blocked={
            isWorkspaceSelectorOpen ||
            isCreateModalOpen ||
            isAuthModalOpen ||
            isReleaseChangelogOpen ||
            isGpuPromptOpen ||
            isMonthlyRecapOpen ||
            isMetaverseEdit
          }
          isOnline={isOnline}
          activePalette={activePalette}
          darkMode={darkMode}
          onOpenSettings={() => {
            setSettingsTabSignal({ tab: 'general', nonce: Date.now() });
            handleSelectHeaderTab('settings');
          }}
        />
      )}

      {/* Floating Gemini Chatbox on the Right with Liquid Glass Accent (always mounted on mobile so Eclipse cannot be hidden) */}
      {isAuthenticated && (isEclipseEnabled || isMobileViewport) && (
        <LazySectionBoundary>
          <Suspense fallback={null}>
            <FloatingGeminiChat
              selectedModel={selectedModel}
              onChangeModel={handleChangeModelGlobal}
              enableThinking={enableThinking}
              activePalette={activePalette}
              darkMode={darkMode}
              hidden={
                (isGeminiWorkspaceOpen && !isMobileEclipseOpen) ||
                isWorkspaceSelectorOpen ||
                isCreateModalOpen ||
                activeTab === 'lander' ||
                isMetaverseEdit
              }
              windowKey={`${activeTab}:${activeWorkspace?.id || ''}:${
                isOneNoteOpen ? 'onenote' : isGeminiWorkspaceOpen ? 'gemini' : 'main'
              }`}
              settingsHiddenOnMobile={
                activeTab === 'notebooklm' || isOneNoteOpen || isGeminiWorkspaceOpen
              }
              onOpenChange={handleEclipseOpenChange}
              messages={activeFloatingChatMessages}
              onUpdateMessages={handleUpdateActiveFloatingMessages}
              userName={activeUserName}
              workspaceId={eclipseScopeKey}
              contextWorkspaceId={isInsideWorkspaceView && activeWorkspace?.id ? activeWorkspace.id : undefined}
              workspaceName={
                isInsideWorkspaceView && activeWorkspace?.name
                  ? activeWorkspace.name
                  : 'General'
              }
              eclipseSyncMode={eclipseSyncMode}
              onToggleEclipseSyncMode={handleToggleEclipseSyncMode}
              workspaceChatMessages={
                !isInsideWorkspaceView || !activeWorkspace ? undefined : activeWorkspace.chatMessages
              }
              workspaceConversations={
                !isInsideWorkspaceView || !activeWorkspace ? undefined : activeWorkspace.conversations
              }
              workspaceSources={
                !isInsideWorkspaceView || !activeWorkspace ? undefined : activeWorkspace.sources
              }
              getOneNoteNotebooks={getOneNoteNotebooks}
              onUpdateOneNoteNotebooks={!isInsideWorkspaceView || !activeWorkspace ? undefined : handleUpdateActiveNotebooks}
              onOpenOneNoteNotes={!isInsideWorkspaceView || !activeWorkspace ? undefined : handleOpenOneNoteModal}
              isOneNoteVisible={
                isOneNoteOpen ||
                (activeTab === 'notebooklm' && activeWorkspace?.mode === 'onenote-only')
              }
              hasGeminiApiKey={hasGeminiApiKey}
              onOpenSettings={handleOpenSettingsFromAi}
              getEclipseControlContext={getEclipseControlContext}
              onExecuteEclipseAction={handleApplyEclipseAction}
              reminders={eclipseReminders}
              onCreateReminder={handleCreateEclipseReminder}
              onUpdateReminder={handleUpdateEclipseReminder}
              onDeleteReminder={handleDeleteEclipseReminder}
            />
          </Suspense>
        </LazySectionBoundary>
      )}

      {/* Creation Modal Triggered by Dominant '+' Header Button or Folder Add Workspace */}
      {isCreateModalOpen && (
        <CreateModal
          isOpen={isCreateModalOpen}
          onClose={handleCloseCreateModal}
          onCreateItem={handleCreateNewItem}
          targetFolder={createModalTargetFolder}
          darkMode={darkMode}
          activePalette={activePalette}
        />
      )}

      {/* Aether VS Code IDE Modal with Two-Way Live Sync to Aether-Note Code Blocks */}
      {ideModalState.isOpen && (
        <LazySectionBoundary>
          <Suspense fallback={null}>
            <AetherIdeModal
              isOpen={ideModalState.isOpen}
              onClose={() => setIdeModalState((prev) => ({ ...prev, isOpen: false }))}
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspace?.id || activeWorkspaceId}
              initialBlockId={ideModalState.blockId}
              onUpdateCodeBlock={handleUpdateCodeBlockLive}
              onCreateCodeBlock={handleCreateCodeBlockLive}
              onJumpToCodeBlockNote={handleJumpToCodeBlockNote}
              darkMode={darkMode}
              activePalette={activePalette}
            />
          </Suspense>
        </LazySectionBoundary>
      )}

      {/* Google Auth & Gemini Key Onboarding Modal triggered by "Launch Aether" */}
      {isAuthModalOpen && (
        <AuthOnboardingModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          onGoogleAuthenticated={(user) => hydrateAndSubscribeUser(user, { force: true, preserveLocal: true })}
          onComplete={(authData) => {
            const cleanKey = authData?.apiKey?.trim() || '';
            if (cleanKey) {
              setSyncedGeminiKey(cleanKey);
              setActiveGeminiApiKey(cleanKey);
              latestSlicesRef.current.preferences.geminiApiKey = cleanKey;
              const targetUid = authData?.uid || firebaseUser?.uid || auth.currentUser?.uid;
              if (targetUid && !authData?.isGuest) {
                setRememberedGoogleApiKey(targetUid, cleanKey);
                void upsertAppStateDoc(
                  targetUid,
                  'preferences',
                  {
                    ...latestSlicesRef.current.preferences,
                    geminiApiKey: cleanKey,
                  },
                  knownStateKeysRef.current,
                  writtenHashesRef.current
                ).catch(() => {});
              }
            } else {
              setSyncedGeminiKey('');
              setActiveGeminiApiKey('');
              latestSlicesRef.current.preferences.geminiApiKey = '';
            }
            if (authData) {
              setAuthProfile({
                email: authData.email,
                name: authData.displayName,
                isGuest: Boolean(authData.isGuest),
              });
            } else {
              setAuthProfile(getSavedAuthProfile());
            }
            setIsAuthenticated(true);
            setIsAuthModalOpen(false);
            setActiveTab('dashboard');
          }}
          activePalette={activePalette}
          darkMode={darkMode}
        />
      )}

      {/* Monthly Recap ("Eclipse Wrapped") Modal with Multi-Stage Eclipse Reveal */}
      <MonthlyRecapModal
        isOpen={isMonthlyRecapOpen}
        onClose={handleCloseMonthlyRecap}
        workspaces={workspaces}
        folders={folders}
        workspaceSeconds={workspaceSeconds}
        workspaceInteractions={workspaceInteractions}
        dailyStudySeconds={dailyStudySeconds}
        auditLogs={auditLogs}
        tasks={tasks}
        activePalette={activePalette}
        darkMode={darkMode}
        onJumpToAnalytics={handleJumpToAnalyticsFromRecap}
      />

      {/* First-launch What's New Changelog Modal (reopenable anytime via Notification Center) */}
      <ReleaseChangelogModal
        isOpen={isReleaseChangelogOpen}
        onClose={() => setIsReleaseChangelogOpen(false)}
        activePalette={activePalette}
        darkMode={darkMode}
      />

      {/* Global Command Palette & Keyboard Shortcuts Overlay (Cmd/Ctrl+K, Cmd/Ctrl+/ or Alt+/, Alt+K) */}
      <CommandPalette
        isOpen={commandPaletteState.open}
        initialMode={commandPaletteState.mode}
        onOpenPalette={handleOpenCommandPalette}
        onClose={handleCloseCommandPalette}
        isAuthenticated={isAuthenticated}
        activeTab={activeTab}
        activeWorkspaceId={activeWorkspaceId}
        isWorkspaceFocused={
          activeTab === 'notebooklm' &&
          Boolean(activeWorkspace && !activeWorkspace.isClosed) &&
          !isWorkspaceSelectorOpen &&
          !isCreateModalOpen &&
          !isAuthModalOpen &&
          !isMetaverseEdit
        }
        isWorkspaceSelectorOpen={isWorkspaceSelectorOpen}
        workspaces={workspaces}
        darkMode={darkMode}
        activePalette={activePalette}
        onSelectTab={handleSelectHeaderTab}
        onSelectWorkspace={handleSelectWorkspace}
        onSelectStudioSurface={handleSelectStudioSurface}
        onToggleWorkspaceSelector={handleToggleWorkspaceSelector}
        onOpenCreate={handleOpenCreateModal}
        onToggleDarkMode={handleToggleDarkModePalette}
        onToggleNotifications={handleToggleNotifications}
        onJumpToWorkspaceTarget={handleJumpToWorkspaceTarget}
      />

      {/* Eclipse-Themed New Year Celebration Overlay (plays 15s at launch on Jan 1 & live at 12:00 AM Jan 1) */}
      <NewYearEclipseCelebration
        isOpen={newYearCelebrationState.open}
        year={newYearCelebrationState.year}
        activePalette={activePalette}
        onComplete={() =>
          setNewYearCelebrationState((prev) =>
            prev.open ? { ...prev, open: false } : prev
          )
        }
      />

      {/* Hold Escape in active workspace to fill timer ring & exit workspace cleanly */}
      <WorkspaceHoldEscExitHud
        enabled={
          isAuthenticated &&
          activeTab === 'notebooklm' &&
          Boolean(activeWorkspace && !activeWorkspace.isClosed) &&
          !isWorkspaceSelectorOpen &&
          !isCreateModalOpen &&
          !isAuthModalOpen &&
          !isMetaverseEdit &&
          !commandPaletteState.open &&
          !newYearCelebrationState.open
        }
        darkMode={darkMode}
        activePalette={activePalette}
        workspaceName={activeWorkspace?.name}
        onExitWorkspace={handleHoldEscExitWorkspace}
      />

      {/* Mobile Swipe Mode Toggle, Bottom Swipe-Up Exit & Narrative Onboarding Guide */}
      <MobileWorkspaceSwipeController
        isActive={
          isAuthenticated &&
          isInsideWorkspaceView &&
          Boolean(activeWorkspace && !activeWorkspace.isClosed)
        }
        blocked={
          isWorkspaceSelectorOpen ||
          isCreateModalOpen ||
          isAuthModalOpen ||
          isMetaverseEdit ||
          commandPaletteState.open ||
          isMonthlyRecapOpen ||
          isReleaseChangelogOpen ||
          newYearCelebrationState.open
        }
        darkMode={darkMode}
        activePalette={activePalette}
        workspaceMode={
          activeWorkspace?.mode === 'onenote-only'
            ? 'onenote-only'
            : activeWorkspace?.mode === 'ide-only'
            ? 'ide-only'
            : 'full'
        }
        activeSurface={
          pendingStudioSurface ??
          (activeWorkspace?.mode === 'onenote-only'
            ? 'onenote'
            : activeWorkspace?.mode === 'ide-only'
            ? 'notebooklm'
            : isGeminiWorkspaceOpen
            ? 'gemini'
            : isOneNoteOpen
            ? 'onenote'
            : 'notebooklm')
        }
        geminiName={geminiPersonalization.geminiName?.trim() || 'Gemini'}
        eclipseName={geminiPersonalization.eclipseName?.trim() || 'Eclipse'}
        isEclipseOpen={isMobileEclipseOpen}
        onSelectSurface={handleSelectStudioSurface}
        onExitWorkspace={handleSlideExitWorkspace}
        onOpenEclipse={(isEclipseEnabled || isMobileViewport) ? handleOpenEclipseFromHeader : undefined}
      />

      {/* Floating Dynamic Glow Opacity HUD & Slider */}
      {activeTab !== 'lander' && !isMetaverseEdit && isHudMounted && (
        <div
          className={`glow-hud-wrapper ${isHudVisible ? 'hud-visible' : 'hud-hidden'}`}
          onPointerEnter={() => {
            if (isHudMountedRef.current) {
              if (hideHudTimerRef.current) {
                clearTimeout(hideHudTimerRef.current);
                hideHudTimerRef.current = null;
              }
              if (unmountHudTimerRef.current) {
                clearTimeout(unmountHudTimerRef.current);
                unmountHudTimerRef.current = null;
              }
              setIsHudVisible(true);
            }
          }}
          onPointerLeave={() => {
            if (isHudMountedRef.current && !isRightClickHeldRef.current && !isAdjustingGlow) {
              dismissHud(1800);
            }
          }}
        >
          <div
            className={`liquid-glass no-lift px-3.5 py-2.5 md:px-5 md:py-3.5 rounded-2xl shadow-2xl backdrop-blur-md flex items-center gap-3 md:gap-4 border border-white/60 dark:border-white/15 bg-white/85 dark:bg-slate-900/90 text-xs shadow-black/20 transition-all duration-200 ease-out ${
              isAdjustingGlow
                ? 'scale-[1.05] shadow-2xl shadow-black/40 ring-1 ring-white/30 dark:ring-white/15'
                : 'scale-100'
            }`}
          >
            <div
              className="w-9 h-9 md:w-10 md:h-10 rounded-xl flex items-center justify-center text-white shadow-md shrink-0 transition-transform duration-150"
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                boxShadow: '0 4px 14px var(--palette-shadow)',
                transform: isAdjustingGlow ? 'scale(1.08)' : 'scale(1)',
              }}
            >
              <Sliders className="w-4 h-4 md:w-5 md:h-5 animate-pulse" />
            </div>

            <div className="flex flex-col gap-1.5 min-w-0 flex-1 md:flex-none md:min-w-[240px]">
              <div className="flex items-center justify-between font-semibold">
                <span className="flex items-center gap-1.5 text-slate-800 dark:text-slate-100 text-xs">
                  <Sparkles className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                  Glow Opacity
                </span>
                <span
                  ref={hudBadgeRef}
                  className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold border border-slate-200 dark:border-slate-700"
                >
                  {Math.round(glowMultiplier * 100)}%
                </span>
              </div>

              {/* Interactive Opacity Slider */}
              <div className="relative flex items-center w-full">
                <input
                  ref={hudInputRef}
                  type="range"
                  min="0.15"
                  max="2.5"
                  step="0.05"
                  value={glowMultiplier}
                  onPointerDown={() => {
                    // Temporarily disable card CSS transitions while adjusting slider
                    document.body.classList.add('glow-tuning-active');
                    setIsAdjustingGlow(true);
                    showHud();
                  }}
                  onInput={(e) => {
                    const val = parseFloat((e.target as HTMLInputElement).value);
                    const clamped = Math.max(0.15, Math.min(2.5, Math.round(val * 100) / 100));
                    glowMultiplierRef.current = clamped;
                    // Directly update root CSS variable for zero-lag GPU compositor updates
                    document.documentElement.style.setProperty('--glow-opacity-multiplier', String(clamped));
                    if (hudBadgeRef.current) {
                      hudBadgeRef.current.textContent = `${Math.round(clamped * 100)}%`;
                    }
                    const pct = Math.round(((clamped - 0.15) / 2.35) * 100);
                    (e.target as HTMLInputElement).style.background = `linear-gradient(to right, var(--palette-primary, #f59e0b) 0%, var(--palette-accent, #ef4444) ${pct}%, rgba(100, 116, 139, 0.25) ${pct}%)`;
                  }}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    const clamped = Math.max(0.15, Math.min(2.5, Math.round(val * 100) / 100));
                    setGlowMultiplier(clamped);
                  }}
                  onPointerUp={(e) => {
                    document.body.classList.remove('glow-tuning-active');
                    setIsAdjustingGlow(false);
                    const val = parseFloat((e.target as HTMLInputElement).value);
                    const clamped = Math.max(0.15, Math.min(2.5, Math.round(val * 100) / 100));
                    setGlowMultiplier(clamped);
                    // Persist to localStorage ONCE on release, eliminating blocking disk I/O during drag
                    localStorage.setItem('aether_glow_multiplier_v3', String(clamped));
                    dismissHud(2200);
                  }}
                  className="glow-opacity-slider w-full h-2 bg-slate-200/60 dark:bg-slate-700/60 rounded-full appearance-none cursor-pointer focus:outline-none"
                  style={{
                    background: `linear-gradient(to right, var(--palette-primary, #f59e0b) 0%, var(--palette-accent, #ef4444) ${Math.round(
                      ((glowMultiplier - 0.15) / 2.35) * 100
                    )}%, rgba(100, 116, 139, 0.25) ${Math.round(
                      ((glowMultiplier - 0.15) / 2.35) * 100
                    )}%)`,
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                <span className="flex items-center gap-0.5">▼ Softer (15%)</span>
                <span className="text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1">
                  <MoveVertical className="w-2.5 h-2.5" style={{ color: activePalette.primary }} /> Right-Click Drag ↕
                </span>
                <span className="flex items-center gap-0.5">▲ Brighter (250%)</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hardware GPU Tier Prompt ("NASA PC (Dedicated GPU) or nah") */}
      <GpuHardwarePromptModal
        isOpen={isGpuPromptOpen}
        onSelectChoice={handleSelectGpuPromptChoice}
        onDismissKeepCurrent={handleDismissGpuPrompt}
        activePalette={activePalette}
        darkMode={darkMode}
      />

      {/* Toggleable Live FPS & Frame-Time Overlay */}
      <FpsOverlayHud darkMode={darkMode} accentColor={activePalette.primary} />

      {/* Live Liquid Glass In-App Notification Toast Stack (Alarms, Timers, Reminders & Timetable Tasks) */}
      {isAuthenticated && (
        <AetherNotificationToastStack
          activePalette={activePalette}
          darkMode={darkMode}
          lowEndMode={lowEndMode}
        />
      )}
    </div>
    </MotionConfig>
  );
}
