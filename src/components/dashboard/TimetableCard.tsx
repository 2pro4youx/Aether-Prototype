import React, { useState, useRef, useMemo, useEffect, useId } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  CalendarRange,
  Calendar as CalendarIcon,
  Plus,
  Upload,
  Loader2,
  X,
  Pencil,
  MapPin,
  Download,
  RefreshCw,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  ScanLine,
  Tag,
  ArrowRight,
  Sparkles,
  Utensils,
  Bell,
  BellOff,
  Repeat,
  Palette,
  StickyNote,
  ListChecks,
  PauseCircle,
  PlayCircle,
  CalendarOff,
  Trash2,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../../firebase';
import { useChatSmoothScroll } from '../../hooks/useSmoothScroll';
import { useSmoothHoverHorizontalScroll } from '../../hooks/useSmoothHoverHorizontalScroll';
import {
  TimetableSlot,
  TimetableLunchWindow,
  LunchDayWindow,
  TimetablePauseState,
  WeekdayShort,
  ColorPalette,
  CalendarEventEntry,
  TaskItem,
} from '../../types';
import { DashboardModal } from './DashboardModal';
import { decodeTimetableImage, getActiveGeminiApiKey } from '../../utils/geminiClient';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import {
  extractTimedTasksForCalendar,
  getGoogleCalendarAccessToken,
  mergeGoogleAndLocalEvents,
  pullGoogleCalendarEvents,
  reauthorizeGoogleCalendar,
  subscribeGoogleCalendarToken,
} from '../../utils/googleCalendarSync';
import {
  CARD_ITEM_INITIAL,
  CARD_ITEM_ANIMATE,
  CARD_ITEM_EXIT,
  CARD_ITEM_TRANSITION,
} from './cardItemMotion';
import {
  TIMETABLE_PAUSE_EVENT,
  TIMETABLE_PAUSE_STORAGE_KEY,
  addDaysToLocalDateKey,
  evaluateCalendarEventStatus,
  evaluateTimetableSlotStatus,
  formatTimetablePauseSummary,
  getStoredTimetablePauseState,
  getWeekdayShort,
  hasActiveTimetablePause,
  isTimetablePausedForDay,
  setStoredTimetablePauseState,
} from '../../utils/scheduleStatus';

interface TimetableCardProps {
  slots: TimetableSlot[];
  onChangeSlots: (slots: TimetableSlot[]) => void;
  calendarEvents?: CalendarEventEntry[];
  onChangeCalendarEvents?: (events: CalendarEventEntry[]) => void;
  tasks?: TaskItem[];
  activePalette: ColorPalette;
  darkMode: boolean;
  searchQuery?: string;
  cardTitle?: string;
  onEditTitle?: () => void;
  notificationsEnabled?: boolean;
  onToggleNotifications?: () => void;
}

const WEEKDAYS: WeekdayShort[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_SUBSET: WeekdayShort[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const JS_DAY_TO_WEEKDAY: WeekdayShort[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SLOT_KINDS: TimetableSlot['kind'][] = [
  'Lecture',
  'Lab',
  'Tutorial',
  'Study',
  'Task',
  'Workshop',
  'Break',
];
const SLOT_ACCENT_SWATCHES = [
  '#38bdf8',
  '#34d399',
  '#a78bfa',
  '#f472b6',
  '#fb923c',
  '#facc15',
];

function resolveLunchForDay(
  lunch: TimetableLunchWindow,
  targetDay: WeekdayShort
): { startTime: string; endTime: string; enabled: boolean } {
  const override = lunch.perDay?.[targetDay];
  if (override && override.startTime && override.endTime) {
    return {
      startTime: override.startTime,
      endTime: override.endTime,
      enabled: override.enabled !== false,
    };
  }
  return {
    startTime: lunch.startTime || '13:10',
    endTime: lunch.endTime || '13:15',
    enabled: lunch.enabled !== false,
  };
}

function buildWeeklyDraftMap(
  lunch: TimetableLunchWindow
): Record<WeekdayShort, { startTime: string; endTime: string; enabled: boolean }> {
  const map = {} as Record<WeekdayShort, { startTime: string; endTime: string; enabled: boolean }>;
  for (const d of WEEKDAYS) {
    map[d] = resolveLunchForDay(lunch, d);
  }
  return map;
}

function sanitizeIncomingLunchWindow(raw: unknown): TimetableLunchWindow | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!obj.startTime || !obj.endTime) return null;
  const perDay: TimetableLunchWindow['perDay'] = {};
  if (obj.perDay && typeof obj.perDay === 'object' && !Array.isArray(obj.perDay)) {
    const rawMap = obj.perDay as Record<string, unknown>;
    for (const d of WEEKDAYS) {
      const item = rawMap[d];
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const entry = item as Record<string, unknown>;
        if (entry.startTime && entry.endTime) {
          perDay[d] = {
            startTime: String(entry.startTime),
            endTime: String(entry.endTime),
            enabled: entry.enabled !== false,
          };
        }
      }
    }
  }
  return {
    startTime: String(obj.startTime),
    endTime: String(obj.endTime),
    enabled: obj.enabled !== false,
    ...(Object.keys(perDay).length > 0 ? { perDay } : {}),
  };
}

function formatSeriesRepeatLabel(days: WeekdayShort[]): string | null {
  if (days.length <= 1) return null;
  const ordered = WEEKDAYS.filter((d) => days.includes(d));
  if (ordered.length === 7) return 'Every day';
  if (ordered.length === 5 && WEEKDAY_SUBSET.every((d) => ordered.includes(d))) {
    return 'Weekdays';
  }
  return ordered.join(', ');
}

function getTodayShort(): WeekdayShort {
  return JS_DAY_TO_WEEKDAY[new Date().getDay()];
}

function toLocalDateKey(dt: Date): string {
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Returns the exact YYYY-MM-DD date key for a weekday within the current Mon–Sun week
 * containing today. Today's weekday tab always resolves to today's exact local date.
 */
function getCurrentWeekDateKeyForWeekday(weekday: WeekdayShort): string {
  const now = new Date();
  const todayMonIdx = (now.getDay() + 6) % 7; // Mon=0 ... Sun=6
  const targetIdx = WEEKDAYS.indexOf(weekday);
  const diffDays = targetIdx - todayMonIdx;
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffDays);
  return toLocalDateKey(target);
}

function dateKeyToWeekday(dateKey: string): WeekdayShort {
  const parts = dateKey.split('-').map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    if (!Number.isNaN(dt.getTime())) {
      return JS_DAY_TO_WEEKDAY[dt.getDay()];
    }
  }
  return getTodayShort();
}

function normalizeWeekday(raw: unknown, fallback: WeekdayShort): WeekdayShort {
  const s = String(raw || '').trim().toLowerCase();
  if (s.startsWith('mon')) return 'Mon';
  if (s.startsWith('tue')) return 'Tue';
  if (s.startsWith('wed')) return 'Wed';
  if (s.startsWith('thu')) return 'Thu';
  if (s.startsWith('fri')) return 'Fri';
  if (s.startsWith('sat')) return 'Sat';
  if (s.startsWith('sun')) return 'Sun';
  return fallback;
}

function normalizeSlotKind(raw: unknown): TimetableSlot['kind'] {
  const s = String(raw || '').trim().toLowerCase();
  if (s.includes('lab') || s.includes('practical')) return 'Lab';
  if (s.includes('tut')) return 'Tutorial';
  if (s.includes('study') || s.includes('self') || s.includes('prep')) return 'Study';
  if (s.includes('task') || s.includes('chore') || s.includes('todo')) return 'Task';
  if (s.includes('work') || s.includes('seminar')) return 'Workshop';
  if (s.includes('break') || s.includes('rest')) return 'Break';
  return 'Lecture';
}

interface SyncableCandidate {
  key: string;
  itemType: 'event' | 'task';
  isGoogleEvent: boolean;
  day: WeekdayShort;
  date: string;
  title: string;
  startTime: string;
  endTime: string;
  room?: string;
  kind: TimetableSlot['kind'];
  metaLabel: string;
  linkedTaskId?: string;
}

const SmoothModalScrollBox: React.FC<{
  className?: string;
  contentClassName?: string;
  enabled?: boolean;
  deps?: unknown[];
  children: React.ReactNode;
}> = ({ className = '', contentClassName = '', enabled = true, deps = [], children }) => {
  const { wrapperRef, contentRef } = useChatSmoothScroll<HTMLDivElement, HTMLDivElement>({
    enabled,
    deps,
  });
  const [hasOverflow, setHasOverflow] = useState(false);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const check = () => {
      setHasOverflow(el.scrollHeight > el.clientHeight + 2);
    };
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (contentRef.current) ro.observe(contentRef.current);
    return () => ro.disconnect();
  }, [wrapperRef, contentRef, enabled, ...deps]);

  return (
    <div
      ref={wrapperRef}
      data-lenis-prevent={hasOverflow ? 'true' : undefined}
      className={className}
    >
      <div ref={contentRef} className={contentClassName}>
        {children}
      </div>
    </div>
  );
};

export const TimetableCard: React.FC<TimetableCardProps> = React.memo(({
  slots,
  onChangeSlots,
  calendarEvents = [],
  onChangeCalendarEvents,
  tasks = [],
  activePalette,
  darkMode,
  searchQuery = '',
  cardTitle,
  onEditTitle,
  notificationsEnabled = true,
  onToggleNotifications,
}) => {
  const instanceId = useId();
  const [now, setNow] = useState<Date>(() => new Date());
  const todayShort = getWeekdayShort(now);
  const [selectedDay, setSelectedDay] = useState<WeekdayShort>(todayShort);
  const [showAdd, setShowAdd] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);

  useEffect(() => {
    const syncClock = () => setNow(new Date());
    const interval = window.setInterval(syncClock, 15000);
    window.addEventListener('focus', syncClock);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncClock);
    };
  }, []);

  const [selectedSlotDays, setSelectedSlotDays] = useState<WeekdayShort[]>([todayShort]);
  const [editingSeriesId, setEditingSeriesId] = useState<string | null>(null);
  const [editingSiblingIds, setEditingSiblingIds] = useState<string[] | null>(null);
  const [repeatActionPrompt, setRepeatActionPrompt] = useState<{
    mode: 'delete' | 'edit';
    slot: TimetableSlot;
    siblings: TimetableSlot[];
  } | null>(null);
  const [subject, setSubject] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [useCustomTimePerDay, setUseCustomTimePerDay] = useState(false);
  const [perDayTimes, setPerDayTimes] = useState<
    Partial<Record<WeekdayShort, { startTime: string; endTime: string }>>
  >({});
  const [room, setRoom] = useState('');
  const [kind, setKind] = useState<TimetableSlot['kind']>('Lecture');
  const [notes, setNotes] = useState('');
  const [accentColor, setAccentColor] = useState<string | undefined>(undefined);
  const [highlighted, setHighlighted] = useState(false);

  const [isDecoding, setIsDecoding] = useState(false);
  const [decodingPhaseIdx, setDecodingPhaseIdx] = useState(0);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [decodeInfo, setDecodeInfo] = useState<string | null>(null);
  const [pendingDecodedSlots, setPendingDecodedSlots] = useState<TimetableSlot[] | null>(null);
  const [courseAliases, setCourseAliases] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const quickFillStripRef = useRef<HTMLDivElement | null>(null);

  const [lunchWindow, setLunchWindow] = useState<TimetableLunchWindow>(() => {
    try {
      const raw = localStorage.getItem('aether_timetable_lunch_window_v1');
      if (raw) {
        const parsed = sanitizeIncomingLunchWindow(JSON.parse(raw));
        if (parsed) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return { startTime: '13:10', endTime: '13:15', enabled: true };
  });
  const [showEditLunchModal, setShowEditLunchModal] = useState(false);
  const [lunchSyncPulse, setLunchSyncPulse] = useState(0);
  const [draftLunchStart, setDraftLunchStart] = useState(lunchWindow.startTime);
  const [draftLunchEnd, setDraftLunchEnd] = useState(lunchWindow.endTime);
  const [draftLunchPerDay, setDraftLunchPerDay] = useState<
    Record<WeekdayShort, { startTime: string; endTime: string; enabled: boolean }>
  >(() => buildWeeklyDraftMap(lunchWindow));

  useEffect(() => {
    try {
      localStorage.setItem('aether_timetable_lunch_window_v1', JSON.stringify(lunchWindow));
    } catch {
      // Ignore storage errors
    }
  }, [lunchWindow]);

  useEffect(() => {
    const onLunchWindowSync = (e: Event) => {
      const next = sanitizeIncomingLunchWindow((e as CustomEvent).detail);
      if (next) {
        setLunchWindow(next);
      }
    };
    window.addEventListener('aether-timetable-lunch-window-changed', onLunchWindowSync);
    return () => window.removeEventListener('aether-timetable-lunch-window-changed', onLunchWindowSync);
  }, []);

  // Multi-day & weekday Timetable Pause State (synchronized across cards & Notification Center)
  const [pauseState, setPauseState] = useState<TimetablePauseState>(() =>
    getStoredTimetablePauseState()
  );
  const [showPauseModal, setShowPauseModal] = useState(false);
  const [draftPausedAll, setDraftPausedAll] = useState(false);
  const [draftPausedUntil, setDraftPausedUntil] = useState('');
  const [draftPausedDays, setDraftPausedDays] = useState<WeekdayShort[]>([]);
  const [draftPauseReason, setDraftPauseReason] = useState('');

  useEffect(() => {
    const syncPause = (e: Event) => {
      if (e instanceof CustomEvent && e.detail) {
        setPauseState(getStoredTimetablePauseState());
      } else {
        setPauseState(getStoredTimetablePauseState());
      }
    };
    const syncStorage = (e: StorageEvent) => {
      if (e.key === TIMETABLE_PAUSE_STORAGE_KEY || e.key === null) {
        setPauseState(getStoredTimetablePauseState());
      }
    };
    window.addEventListener(TIMETABLE_PAUSE_EVENT, syncPause);
    window.addEventListener('storage', syncStorage);
    return () => {
      window.removeEventListener(TIMETABLE_PAUSE_EVENT, syncPause);
      window.removeEventListener('storage', syncStorage);
    };
  }, []);

  const applyAndSavePauseState = (next: TimetablePauseState) => {
    const saved = setStoredTimetablePauseState(next);
    setPauseState(saved);
  };

  const openPauseModal = () => {
    setDraftPausedAll(Boolean(pauseState.pausedAll));
    setDraftPausedUntil(pauseState.pausedUntilDate || '');
    setDraftPausedDays(pauseState.pausedDays ? [...pauseState.pausedDays] : []);
    setDraftPauseReason(pauseState.reason || '');
    setShowPauseModal(true);
  };

  const toggleDraftPauseDay = (day: WeekdayShort) => {
    setDraftPausedDays((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : WEEKDAYS.filter((wd) => wd === day || prev.includes(wd))
    );
  };

  const handleResumeTimetable = () => {
    applyAndSavePauseState({});
    setShowPauseModal(false);
  };

  // Google Calendar & Tasks sync menu state
  // Unimported Google Calendar sessions stay hidden by default until explicitly enabled
  const isOnline = useOnlineStatus();
  const [showCalendarSyncModal, setShowCalendarSyncModal] = useState(false);
  const [syncTab, setSyncTab] = useState<'all' | 'events' | 'tasks'>('all');
  const [showSyncedInTimetable, setShowSyncedInTimetable] = useState<boolean>(false);
  const [selectedImportKeys, setSelectedImportKeys] = useState<Set<string>>(new Set());
  const [isRefreshingGoogle, setIsRefreshingGoogle] = useState(false);
  const [isFirebaseGoogleUser, setIsFirebaseGoogleUser] = useState<boolean>(() =>
    Boolean(auth.currentUser && !auth.currentUser.isAnonymous)
  );
  const [calendarToken, setCalendarToken] = useState<string | null>(() =>
    getGoogleCalendarAccessToken()
  );

  useEffect(() => {
    try {
      localStorage.removeItem('aether_timetable_show_synced_v1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    setCalendarToken(getGoogleCalendarAccessToken());
    const unsubToken = subscribeGoogleCalendarToken((token) => setCalendarToken(token));
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setIsFirebaseGoogleUser(Boolean(user && !user.isAnonymous));
    });
    return () => {
      unsubToken();
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (!isDecoding) {
      setDecodingPhaseIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setDecodingPhaseIdx((prev) => (prev + 1) % 4);
    }, 1350);
    return () => window.clearInterval(timer);
  }, [isDecoding]);

  const openEditLunchModal = () => {
    const currentDayLunch = resolveLunchForDay(lunchWindow, selectedDay);
    setDraftLunchStart(currentDayLunch.startTime);
    setDraftLunchEnd(currentDayLunch.endTime);
    setDraftLunchPerDay(buildWeeklyDraftMap(lunchWindow));
    setShowEditLunchModal(true);
  };

  const getRepeatingSiblings = (slot: TimetableSlot): TimetableSlot[] => {
    if (slot.seriesId) {
      const seriesMatches = slots.filter((s) => s.seriesId === slot.seriesId);
      if (seriesMatches.length > 1) {
        return [...seriesMatches].sort(
          (a, b) => WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day)
        );
      }
    }
    const normSubj = slot.subject.trim().toLowerCase();
    const normRoom = (slot.room || '').trim().toLowerCase();
    const signatureMatches = slots.filter(
      (s) =>
        s.subject.trim().toLowerCase() === normSubj &&
        s.kind === slot.kind &&
        (s.startTime || '') === (slot.startTime || '') &&
        (s.endTime || '') === (slot.endTime || '') &&
        (s.room || '').trim().toLowerCase() === normRoom
    );
    if (signatureMatches.length > 1) {
      return [...signatureMatches].sort(
        (a, b) => WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day)
      );
    }
    return [slot];
  };

  const closeSlotModal = () => {
    setShowAdd(false);
    setEditingSlotId(null);
    setEditingSeriesId(null);
    setEditingSiblingIds(null);
    setSubject('');
    setRoom('');
    setStartTime('');
    setEndTime('');
    setUseCustomTimePerDay(false);
    setPerDayTimes({});
    setKind('Lecture');
    setNotes('');
    setAccentColor(undefined);
    setHighlighted(false);
  };

  const openAddSlot = () => {
    setEditingSlotId(null);
    setEditingSeriesId(null);
    setEditingSiblingIds(null);
    setSelectedSlotDays([selectedDay || todayShort]);
    setSubject('');
    setStartTime('');
    setEndTime('');
    setUseCustomTimePerDay(false);
    setPerDayTimes({});
    setRoom('');
    setKind('Lecture');
    setNotes('');
    setAccentColor(undefined);
    setHighlighted(false);
    setShowAdd(true);
  };

  const openEditSlot = (slot: TimetableSlot, scope: 'single' | 'series' = 'series') => {
    setEditingSlotId(slot.id);
    if (scope === 'series') {
      const siblings = getRepeatingSiblings(slot);
      if (siblings.length > 1) {
        setEditingSeriesId(slot.seriesId || null);
        setEditingSiblingIds(siblings.map((s) => s.id));
        const siblingDays = WEEKDAYS.filter((d) => siblings.some((s) => s.day === d));
        setSelectedSlotDays(siblingDays.length > 0 ? siblingDays : [slot.day]);
        const dayTimeMap: Partial<Record<WeekdayShort, { startTime: string; endTime: string }>> = {};
        const timeSignatures = new Set<string>();
        siblings.forEach((s) => {
          dayTimeMap[s.day] = { startTime: s.startTime || '', endTime: s.endTime || '' };
          timeSignatures.add(`${s.startTime || ''}|${s.endTime || ''}`);
        });
        setPerDayTimes(dayTimeMap);
        setUseCustomTimePerDay(siblingDays.length > 1 && timeSignatures.size > 1);
      } else {
        setEditingSeriesId(slot.seriesId || null);
        setEditingSiblingIds(null);
        setSelectedSlotDays([slot.day]);
        setPerDayTimes({ [slot.day]: { startTime: slot.startTime || '', endTime: slot.endTime || '' } });
        setUseCustomTimePerDay(false);
      }
    } else {
      setEditingSeriesId(null);
      setEditingSiblingIds(null);
      setSelectedSlotDays([slot.day]);
      setPerDayTimes({ [slot.day]: { startTime: slot.startTime || '', endTime: slot.endTime || '' } });
      setUseCustomTimePerDay(false);
    }
    setSubject(slot.subject);
    setStartTime(slot.startTime || '');
    setEndTime(slot.endTime || '');
    setRoom(slot.room || '');
    setKind(slot.kind);
    setNotes(slot.notes || '');
    setAccentColor(slot.accentColor);
    setHighlighted(Boolean(slot.highlighted));
    setShowAdd(true);
  };

  const toggleSelectedSlotDay = (targetDay: WeekdayShort) => {
    setSelectedSlotDays((prev) => {
      const exists = prev.includes(targetDay);
      if (exists) {
        if (prev.length === 1) return prev;
        return prev.filter((d) => d !== targetDay);
      }
      setPerDayTimes((cur) =>
        cur[targetDay] ? cur : { ...cur, [targetDay]: { startTime, endTime } }
      );
      return WEEKDAYS.filter((d) => d === targetDay || prev.includes(d));
    });
  };

  const applyTaskPresetToSlot = (task: TaskItem) => {
    setSubject(task.title);
    setRoom(task.category || '');
    setKind('Task');
    setHighlighted(Boolean(task.highlighted));
    if (task.repeatDays && task.repeatDays.length > 0) {
      const orderedDays = WEEKDAYS.filter((d) => task.repeatDays!.includes(d));
      setSelectedSlotDays(orderedDays);
      if (task.repeatTimes) {
        const nextMap: Partial<Record<WeekdayShort, { startTime: string; endTime: string }>> = {};
        const sigs = new Set<string>();
        orderedDays.forEach((d) => {
          const t = task.repeatTimes?.[d] || '';
          nextMap[d] = { startTime: t, endTime: '' };
          if (t) sigs.add(t);
        });
        const firstT = orderedDays.map((d) => task.repeatTimes?.[d]).find(Boolean) || '';
        setStartTime(firstT);
        setPerDayTimes(nextMap);
        setUseCustomTimePerDay(orderedDays.length > 1 && sigs.size > 1);
      }
    } else if (task.dueAt) {
      const dt = new Date(task.dueAt);
      if (!Number.isNaN(dt.getTime())) {
        setSelectedSlotDays([JS_DAY_TO_WEEKDAY[dt.getDay()]]);
        const hh = String(dt.getHours()).padStart(2, '0');
        const mm = String(dt.getMinutes()).padStart(2, '0');
        setStartTime(`${hh}:${mm}`);
        setUseCustomTimePerDay(false);
      }
    }
  };

  const sortTimetableSlots = (list: TimetableSlot[]): TimetableSlot[] =>
    [...list].sort((a, b) => {
      const dayDiff = WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day);
      if (dayDiff !== 0) return dayDiff;
      return (a.startTime || '99:99').localeCompare(b.startTime || '99:99');
    });

  const handleAddOrUpdateSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) return;
    const targetDays =
      selectedSlotDays.length > 0
        ? WEEKDAYS.filter((d) => selectedSlotDays.includes(d))
        : [selectedDay];
    const resolvedSeriesId =
      targetDays.length > 1
        ? editingSeriesId || `series-${Date.now()}`
        : undefined;

    const resolveTimesForDay = (dayKey: WeekdayShort) => {
      if (useCustomTimePerDay && targetDays.length > 1) {
        const entry = perDayTimes[dayKey];
        return {
          startTime: (entry?.startTime ?? startTime).trim(),
          endTime: (entry?.endTime ?? endTime).trim(),
        };
      }
      return {
        startTime: startTime.trim(),
        endTime: endTime.trim(),
      };
    };

    const sharedFields = {
      subject: subject.trim(),
      room: room.trim() || undefined,
      kind,
      notes: notes.trim() || undefined,
      accentColor: accentColor || undefined,
      highlighted: highlighted ? true : undefined,
      ...(resolvedSeriesId ? { seriesId: resolvedSeriesId } : {}),
    };

    const sanitizeSlotFields = (s: TimetableSlot): TimetableSlot => {
      const copy: TimetableSlot = { ...s };
      if (!highlighted) delete copy.highlighted;
      if (!accentColor) delete copy.accentColor;
      if (!notes.trim()) delete copy.notes;
      if (!resolvedSeriesId) delete copy.seriesId;
      return copy;
    };

    let nextList: TimetableSlot[];
    if (editingSlotId) {
      if (editingSeriesId || (editingSiblingIds && editingSiblingIds.length > 1)) {
        const siblingSet = new Set(editingSiblingIds || []);
        const isInGroup = (s: TimetableSlot) =>
          editingSeriesId ? s.seriesId === editingSeriesId : siblingSet.has(s.id);
        const remaining = slots.filter((s) => !isInGroup(s));
        const existingSeriesSlots = slots.filter((s) => isInGroup(s));
        const updatedSeriesSlots = targetDays.map((d, idx) => {
          const prevForDay = existingSeriesSlots.find((s) => s.day === d);
          return sanitizeSlotFields({
            ...(prevForDay || {}),
            id: prevForDay?.id || `tt-${Date.now()}-${idx}`,
            day: d,
            ...resolveTimesForDay(d),
            ...sharedFields,
          });
        });
        nextList = [...remaining, ...updatedSeriesSlots];
      } else {
        const editedPrimaryDay = targetDays[0];
        const updatedSlots = slots.map((s) =>
          s.id === editingSlotId
            ? sanitizeSlotFields({ ...s, day: editedPrimaryDay, ...resolveTimesForDay(editedPrimaryDay), ...sharedFields })
            : s
        );
        const extraSlots = targetDays.slice(1).map((d, idx) =>
          sanitizeSlotFields({
            id: `tt-${Date.now()}-${idx + 1}`,
            day: d,
            ...resolveTimesForDay(d),
            ...sharedFields,
          })
        );
        nextList = [...updatedSlots, ...extraSlots];
      }
    } else {
      const createdSlots = targetDays.map((d, idx) =>
        sanitizeSlotFields({
          id: `tt-${Date.now()}-${idx}`,
          day: d,
          ...resolveTimesForDay(d),
          ...sharedFields,
        })
      );
      nextList = [...slots, ...createdSlots];
    }

    onChangeSlots(sortTimetableSlots(nextList));
    closeSlotModal();
    if (!targetDays.includes(selectedDay) && targetDays[0]) {
      setSelectedDay(targetDays[0]);
    }
  };

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setDecodeError(null);
    setDecodeInfo(null);
    if (!isOnline) {
      setDecodeError('Offline — AI timetable photo scanning requires an internet connection.');
      return;
    }
    if (!getActiveGeminiApiKey().trim()) {
      setDecodeError('AI timetable scanning is disabled because no Gemini API key is configured. Add your key in Settings to enable AI scan.');
      return;
    }
    setIsDecoding(true);

    try {
      const dataUrl: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read selected image file.'));
        reader.readAsDataURL(file);
      });

      const payload = await decodeTimetableImage({
        imageDataUrl: dataUrl,
        mimeType: file.type || 'image/png',
      });

      const decodedList = Array.isArray(payload.slots) ? payload.slots : [];
      if (decodedList.length === 0) {
        setDecodeError(
          'No timetable blocks could be detected in that photo. Try a clearer crop or add manually.'
        );
      } else {
        const existingKeys = new Set(
          slots.map((s) => `${s.day}|${s.startTime}|${s.endTime}|${s.subject.trim().toUpperCase()}`)
        );
        const created: TimetableSlot[] = decodedList
          .map((item: any, idx: number) => ({
            id: `tt-${Date.now()}-${idx}`,
            day: normalizeWeekday(item.day, selectedDay),
            subject: String(item.subject || 'Class').trim() || 'Class',
            startTime: String(item.startTime || '').trim(),
            endTime: String(item.endTime || '').trim(),
            room: item.room ? String(item.room).trim() || undefined : undefined,
            kind: normalizeSlotKind(item.kind),
          }))
          .filter(
            (s) =>
              !existingKeys.has(
                `${s.day}|${s.startTime}|${s.endTime}|${s.subject.trim().toUpperCase()}`
              )
          );

        if (created.length === 0) {
          setDecodeInfo('All decoded courses from this photo are already in your timetable.');
        } else {
          // Add all decoded courses directly, then ask for optional aliases across all unique courses altogether
          onChangeSlots(sortTimetableSlots([...slots, ...created]));
          if (!created.some((s) => s.day === selectedDay) && created[0]) {
            setSelectedDay(created[0].day);
          }
          const uniqueCourseCount = new Set(created.map((s) => s.subject)).size;
          setDecodeInfo(
            `Decoded & added ${created.length} ${created.length === 1 ? 'session' : 'sessions'} across ${uniqueCourseCount} ${uniqueCourseCount === 1 ? 'course' : 'courses'}.`
          );
          setPendingDecodedSlots(created);
          setCourseAliases({});
        }
      }
    } catch (err: any) {
      setDecodeError(err?.message || 'Error decoding timetable image.');
    } finally {
      setIsDecoding(false);
    }
  };

  const decodedCourseSummaries = useMemo(() => {
    if (!pendingDecodedSlots || pendingDecodedSlots.length === 0) return [];
    const byCode = new Map<
      string,
      { code: string; sessionCount: number; days: WeekdayShort[]; rooms: string[] }
    >();

    for (const slot of pendingDecodedSlots) {
      const code = slot.subject;
      const existing = byCode.get(code) || {
        code,
        sessionCount: 0,
        days: [],
        rooms: [],
      };
      existing.sessionCount += 1;
      if (!existing.days.includes(slot.day)) existing.days.push(slot.day);
      if (slot.room && !existing.rooms.includes(slot.room)) existing.rooms.push(slot.room);
      byCode.set(code, existing);
    }

    return Array.from(byCode.values()).map((entry) => ({
      ...entry,
      days: [...entry.days].sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b)),
    }));
  }, [pendingDecodedSlots]);

  const applyAliasesToAddedCourses = (applyAliases: boolean) => {
    if (!pendingDecodedSlots || pendingDecodedSlots.length === 0) {
      setPendingDecodedSlots(null);
      setCourseAliases({});
      return;
    }

    if (applyAliases) {
      const targetIds = new Set(pendingDecodedSlots.map((s) => s.id));
      const renamedCodes = new Set<string>();
      const updatedSlots = slots.map((slot) => {
        if (!targetIds.has(slot.id)) return slot;
        const alias = (courseAliases[slot.subject] || '').trim();
        if (alias && alias !== slot.subject) {
          renamedCodes.add(slot.subject);
          return { ...slot, subject: alias };
        }
        return slot;
      });

      if (renamedCodes.size > 0) {
        onChangeSlots(sortTimetableSlots(updatedSlots));
        setDecodeInfo(
          `Applied ${renamedCodes.size} custom course ${renamedCodes.size === 1 ? 'alias' : 'aliases'} to your timetable.`
        );
      }
    }

    setPendingDecodedSlots(null);
    setCourseAliases({});
  };

  const handleDeleteSlot = (id: string) => {
    onChangeSlots(slots.filter((s) => s.id !== id));
  };

  const handleRequestDeleteSlot = (slot: TimetableSlot) => {
    const siblings = getRepeatingSiblings(slot);
    if (siblings.length > 1) {
      setRepeatActionPrompt({ mode: 'delete', slot, siblings });
      return;
    }
    handleDeleteSlot(slot.id);
  };

  const handleRequestEditSlot = (slot: TimetableSlot) => {
    const siblings = getRepeatingSiblings(slot);
    if (siblings.length > 1) {
      setRepeatActionPrompt({ mode: 'edit', slot, siblings });
      return;
    }
    openEditSlot(slot, 'single');
  };

  // Build syncable candidates from Calendar events and Tasks.
  // Deduplicate recurring weekly calendar events (same weekday + title + time) so an 8-month
  // Google Calendar sync doesn't inflate 3 classes into 19+ repeated entries.
  const syncableCandidates = useMemo<SyncableCandidate[]>(() => {
    const items: SyncableCandidate[] = [];
    const todayKey = toLocalDateKey(new Date());
    const eventGroups = new Map<string, { candidate: SyncableCandidate; occurrences: number }>();

    for (const ev of calendarEvents) {
      if (ev.linkedTaskId || /^\s*\[Task\]\s+/i.test(ev.title || '')) continue;
      if (!ev.date || ev.date < todayKey) continue;
      const weekday = dateKeyToWeekday(ev.date);
      const start = ev.allDay ? '' : ev.startTime || '';
      const end = ev.allDay ? '' : ev.endTime || '';
      const normTitle = (ev.title || '').trim().toLowerCase();
      const groupKey = `${weekday}|${normTitle}|${start}|${end}`;

      const candidate: SyncableCandidate = {
        key: `ev:${ev.id}`,
        itemType: 'event',
        isGoogleEvent: ev.source === 'google',
        day: weekday,
        date: ev.date,
        title: ev.title,
        startTime: start,
        endTime: end,
        room: ev.location || undefined,
        kind: 'Lecture',
        metaLabel: ev.source === 'google' ? 'Google Event' : 'Calendar Event',
      };

      const existing = eventGroups.get(groupKey);
      if (!existing) {
        eventGroups.set(groupKey, { candidate, occurrences: 1 });
      } else {
        existing.occurrences += 1;
        // Prefer the occurrence on today's date, otherwise the nearest upcoming date >= today
        const prevDate = existing.candidate.date;
        const currDate = candidate.date;
        const prevUpcoming = prevDate >= todayKey;
        const currUpcoming = currDate >= todayKey;
        if (
          currDate === todayKey ||
          (currUpcoming && !prevUpcoming) ||
          (currUpcoming && prevUpcoming && currDate < prevDate) ||
          (!currUpcoming && !prevUpcoming && currDate > prevDate)
        ) {
          existing.candidate = candidate;
        }
      }
    }

    for (const { candidate, occurrences } of eventGroups.values()) {
      items.push({
        ...candidate,
        metaLabel:
          occurrences > 1
            ? `${candidate.metaLabel} · Weekly (${occurrences}×)`
            : candidate.metaLabel,
      });
    }

    const timedTasks = extractTimedTasksForCalendar(tasks);
    const timedIds = new Set(timedTasks.map((t) => t.task.id));

    for (const { task, date, startTime: taskStart } of timedTasks) {
      if (task.completed) continue;
      items.push({
        key: `task:${task.id}`,
        itemType: 'task',
        isGoogleEvent: false,
        day: dateKeyToWeekday(date),
        date,
        title: task.title,
        startTime: taskStart,
        endTime: '',
        room: task.category || undefined,
        kind: 'Study',
        metaLabel: `Task · ${task.category}`,
        linkedTaskId: task.id,
      });
    }

    // Also surface pending untimed & recurring tasks in the import modal
    for (const task of tasks) {
      if (task.completed || timedIds.has(task.id)) continue;
      if (task.repeatDays && task.repeatDays.length > 0) {
        const repeatLabel = formatSeriesRepeatLabel(task.repeatDays) || task.repeatDays[0];
        for (const repeatDay of WEEKDAYS.filter((d) => task.repeatDays!.includes(d))) {
          items.push({
            key: `task:${task.id}:${repeatDay}`,
            itemType: 'task',
            isGoogleEvent: false,
            day: repeatDay,
            date: repeatLabel,
            title: task.title,
            startTime: task.repeatTimes?.[repeatDay] || '',
            endTime: '',
            room: task.category || undefined,
            kind: 'Task',
            metaLabel: `Task · ${task.category}`,
            linkedTaskId: task.id,
          });
        }
      } else {
        items.push({
          key: `task:${task.id}`,
          itemType: 'task',
          isGoogleEvent: false,
          day: selectedDay,
          date: 'No due date',
          title: task.title,
          startTime: '',
          endTime: '',
          room: task.category || undefined,
          kind: 'Task',
          metaLabel: `Task · ${task.category}`,
          linkedTaskId: task.id,
        });
      }
    }

    return items.sort((a, b) => {
      if (a.date === 'No due date' && b.date !== 'No due date') return 1;
      if (b.date === 'No due date' && a.date !== 'No due date') return -1;
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return (a.startTime || '99:99').localeCompare(b.startTime || '99:99');
    });
  }, [calendarEvents, tasks, selectedDay]);

  const modalFilteredCandidates = useMemo(() => {
    return syncableCandidates.filter((item) => {
      if (syncTab === 'events' && item.itemType !== 'event') return false;
      if (syncTab === 'tasks' && item.itemType !== 'task') return false;
      return true;
    });
  }, [syncableCandidates, syncTab]);

  const isAlreadyInTimetable = (item: SyncableCandidate) =>
    slots.some(
      (s) =>
        s.day === item.day &&
        ((item.linkedTaskId && s.linkedTaskId === item.linkedTaskId) ||
          (s.subject.trim().toLowerCase() === item.title.trim().toLowerCase() &&
            (s.startTime || '') === (item.startTime || '')))
    );

  const importCandidatesToTimetable = (items: SyncableCandidate[]) => {
    const newSlots: TimetableSlot[] = [];
    const batchTs = Date.now();
    const taskDayGroups = new Map<string, number>();
    for (const item of items) {
      const taskPrefix = item.key.startsWith('task:') ? item.key.split(':').slice(0, 2).join(':') : '';
      if (taskPrefix) {
        taskDayGroups.set(taskPrefix, (taskDayGroups.get(taskPrefix) || 0) + 1);
      }
    }

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const duplicateInExisting = isAlreadyInTimetable(item);
      const duplicateInBatch = newSlots.some(
        (s) =>
          s.day === item.day &&
          s.subject.trim().toLowerCase() === item.title.trim().toLowerCase() &&
          (s.startTime || '') === (item.startTime || '')
      );
      if (duplicateInExisting || duplicateInBatch) continue;

      const taskPrefix = item.key.startsWith('task:') ? item.key.split(':').slice(0, 2).join(':') : '';
      const groupCount = taskPrefix ? taskDayGroups.get(taskPrefix) || 0 : 0;

      newSlots.push({
        id: `tt-imp-${batchTs}-${i}`,
        day: item.day,
        subject: item.title,
        startTime: item.startTime,
        endTime: item.endTime,
        room: item.room,
        kind: item.kind,
        ...(item.linkedTaskId ? { linkedTaskId: item.linkedTaskId } : {}),
        ...(groupCount > 1
          ? {
              seriesId: item.linkedTaskId
                ? `series-task-${item.linkedTaskId}`
                : `series-imp-${batchTs}-${taskPrefix}`,
            }
          : {}),
      });
    }

    if (newSlots.length === 0) {
      setDecodeInfo('Selected events/tasks are already in your weekly timetable.');
      return;
    }

    onChangeSlots(sortTimetableSlots([...slots, ...newSlots]));
    setSelectedImportKeys(new Set());
    if (!newSlots.some((s) => s.day === selectedDay) && newSlots[0]) {
      setSelectedDay(newSlots[0].day);
    }
    setDecodeInfo(
      `Imported ${newSlots.length} ${newSlots.length === 1 ? 'item' : 'items'} into your weekly timetable.`
    );
  };

  const handleRefreshGoogleInModal = async () => {
    if (!onChangeCalendarEvents) return;
    if (!isOnline) {
      setDecodeError('Offline — syncing Google Calendar requires an internet connection.');
      return;
    }
    setDecodeError(null);
    setDecodeInfo(null);
    setIsRefreshingGoogle(true);
    try {
      const token = calendarToken || (await reauthorizeGoogleCalendar());
      const pulled = await pullGoogleCalendarEvents(token);
      onChangeCalendarEvents(mergeGoogleAndLocalEvents(calendarEvents, pulled));
      setDecodeInfo(
        `Refreshed ${pulled.length} Google Calendar ${pulled.length === 1 ? 'event' : 'events'}.`
      );
    } catch (err) {
      setDecodeError(err instanceof Error ? err.message : 'Unable to refresh Google Calendar.');
    } finally {
      setIsRefreshingGoogle(false);
    }
  };

  const toggleSelectImportKey = (key: string) => {
    setSelectedImportKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredSlots = slots.filter((s) => {
    if (s.day !== selectedDay) return false;
    if (
      q &&
      !s.subject.toLowerCase().includes(q) &&
      !(s.room || '').toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const selectedWeekdayDateKey = useMemo(
    () => getCurrentWeekDateKeyForWeekday(selectedDay),
    [selectedDay]
  );

  // Optional inline overlay items strictly for THIS week's exact date of the selected weekday,
  // shown ONLY when the user explicitly toggles Show Calendar Overlay on.
  const inlineSyncedForSelectedDay = useMemo(() => {
    if (!showSyncedInTimetable) return [];

    const exactDateItems: SyncableCandidate[] = [];
    const seenKeys = new Set<string>();

    for (const ev of calendarEvents) {
      if (ev.date !== selectedWeekdayDateKey) continue;
      if (ev.linkedTaskId || /^\s*\[Task\]\s+/i.test(ev.title || '')) continue;
      const start = ev.allDay ? '' : ev.startTime || '';
      const end = ev.allDay ? '' : ev.endTime || '';
      const dedupKey = `ev|${ev.title.trim().toLowerCase()}|${start}|${end}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      const candidate: SyncableCandidate = {
        key: `ev:${ev.id}`,
        itemType: 'event',
        isGoogleEvent: ev.source === 'google',
        day: selectedDay,
        date: ev.date,
        title: ev.title,
        startTime: start,
        endTime: end,
        room: ev.location || undefined,
        kind: 'Lecture',
        metaLabel: ev.source === 'google' ? 'Google Event' : 'Calendar Event',
      };

      if (isAlreadyInTimetable(candidate)) continue;
      if (q && !candidate.title.toLowerCase().includes(q) && !(candidate.room || '').toLowerCase().includes(q)) {
        continue;
      }
      exactDateItems.push(candidate);
    }

    const timedTasks = extractTimedTasksForCalendar(tasks);
    const timedIds = new Set(timedTasks.map((t) => t.task.id));

    for (const { task, date, startTime: taskStart } of timedTasks) {
      if (task.completed || date !== selectedWeekdayDateKey) continue;
      const candidate: SyncableCandidate = {
        key: `task:${task.id}`,
        itemType: 'task',
        isGoogleEvent: false,
        day: selectedDay,
        date,
        title: task.title,
        startTime: taskStart,
        endTime: '',
        room: task.category || undefined,
        kind: 'Task',
        metaLabel: `Task · ${task.category}`,
      };
      if (isAlreadyInTimetable(candidate)) continue;
      if (q && !candidate.title.toLowerCase().includes(q) && !(candidate.room || '').toLowerCase().includes(q)) {
        continue;
      }
      exactDateItems.push(candidate);
    }

    for (const task of tasks) {
      if (task.completed || timedIds.has(task.id)) continue;
      if (!task.repeatDays || !task.repeatDays.includes(selectedDay)) continue;
      const candidate: SyncableCandidate = {
        key: `task:${task.id}:${selectedDay}`,
        itemType: 'task',
        isGoogleEvent: false,
        day: selectedDay,
        date: selectedWeekdayDateKey,
        title: task.title,
        startTime: task.repeatTimes?.[selectedDay] || '',
        endTime: '',
        room: task.category || undefined,
        kind: 'Task',
        metaLabel: `Repeating Task · ${task.category}`,
      };
      if (isAlreadyInTimetable(candidate)) continue;
      if (q && !candidate.title.toLowerCase().includes(q) && !(candidate.room || '').toLowerCase().includes(q)) {
        continue;
      }
      exactDateItems.push(candidate);
    }

    return exactDateItems.sort((a, b) =>
      (a.startTime || '99:99').localeCompare(b.startTime || '99:99')
    );
  }, [showSyncedInTimetable, calendarEvents, tasks, selectedWeekdayDateKey, selectedDay, slots, q]);

  const seriesDaysById = useMemo(() => {
    const map = new Map<string, WeekdayShort[]>();
    for (const s of slots) {
      if (!s.seriesId) continue;
      const arr = map.get(s.seriesId) || [];
      if (!arr.includes(s.day)) arr.push(s.day);
      map.set(s.seriesId, arr);
    }
    return map;
  }, [slots]);

  const activeDayLunch = useMemo(
    () => resolveLunchForDay(lunchWindow, selectedDay),
    [lunchWindow, selectedDay]
  );

  const hasAnyPause = useMemo(
    () => hasActiveTimetablePause(pauseState, now),
    [pauseState, now]
  );

  const pauseSummary = useMemo(
    () => formatTimetablePauseSummary(pauseState, now),
    [pauseState, now]
  );

  const isSelectedDayPaused = useMemo(
    () => isTimetablePausedForDay(pauseState, selectedWeekdayDateKey, selectedDay, now),
    [pauseState, selectedWeekdayDateKey, selectedDay, now]
  );

  const pendingTaskSuggestions = useMemo(
    () => tasks.filter((t) => !t.completed).slice(0, 8),
    [tasks]
  );

  useSmoothHoverHorizontalScroll(quickFillStripRef, {
    enabled: showAdd && !editingSlotId && pendingTaskSuggestions.length > 0,
  });

  // Live clock drives real-time Now / Done state without rearranging slots

  return (
    <div className="flex flex-col gap-3 sm:gap-4 h-full min-h-0">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handlePhotoSelected}
      />

      <div className="flex items-center justify-between gap-2 shrink-0 min-w-0">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <CalendarRange
              className="w-4 h-4 shrink-0"
              style={{ color: activePalette.primary }}
            />
            {onEditTitle ? (
              <button
                type="button"
                onClick={onEditTitle}
                title="Click to rename card"
                className="min-w-0 text-left cursor-pointer hover:opacity-80 transition"
              >
                <h3
                  className={`text-sm sm:text-base font-bold truncate ${
                    darkMode ? 'text-slate-100' : 'text-slate-900'
                  }`}
                >
                  {cardTitle || 'Weekly Timetable'}
                </h3>
              </button>
            ) : (
              <h3
                className={`text-sm sm:text-base font-bold truncate ${
                  darkMode ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                {cardTitle || 'Weekly Timetable'}
              </h3>
            )}
          </div>
          <p
            className={`text-[11px] sm:text-xs tabular-nums truncate ${
              darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            <span className="sm:hidden">
              {slots.length} {slots.length === 1 ? 'session' : 'sessions'} · {todayShort}
            </span>
            <span className="hidden sm:inline">
              {slots.length} {slots.length === 1 ? 'session' : 'sessions'} · Today is {todayShort}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <motion.button
            type="button"
            onClick={openPauseModal}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 480, damping: 30 }}
            className={`adaptive-icon-btn h-8 px-2 sm:px-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              hasAnyPause
                ? 'border-current'
                : darkMode
                ? 'bg-slate-900/40 border-white/15 text-slate-200 hover:bg-white/10'
                : 'bg-white/70 border-slate-300 text-slate-800 hover:bg-white'
            }`}
            style={
              hasAnyPause
                ? {
                    borderColor: `${activePalette.primary}70`,
                    backgroundColor: `${activePalette.primary}20`,
                    color: activePalette.primary,
                  }
                : undefined
            }
            title={
              hasAnyPause
                ? `Timetable paused (${pauseSummary || 'Active'}) — click to adjust or resume`
                : 'Pause timetable for selected days or a date range'
            }
            aria-label={hasAnyPause ? 'Timetable paused — configure pause' : 'Pause timetable'}
            aria-pressed={hasAnyPause}
          >
            <PauseCircle
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: activePalette.primary }}
            />
            <span className="adaptive-icon-label">{hasAnyPause ? 'Paused' : 'Pause'}</span>
          </motion.button>

          <motion.button
            type="button"
            onClick={() => setShowCalendarSyncModal(true)}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 480, damping: 30 }}
            className={`adaptive-icon-btn-wide h-8 px-2 sm:px-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              showSyncedInTimetable
                ? 'border-current'
                : darkMode
                ? 'bg-slate-900/40 border-white/15 text-slate-200 hover:bg-white/10'
                : 'bg-white/70 border-slate-300 text-slate-800 hover:bg-white'
            }`}
            style={
              showSyncedInTimetable
                ? {
                    borderColor: `${activePalette.primary}60`,
                    backgroundColor: `${activePalette.primary}18`,
                    color: activePalette.primary,
                  }
                : {}
            }
            title="Sync, view, or import Google Calendar events and tasks"
            aria-label="Google Calendar Sync"
          >
            <CalendarIcon className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
            <span className="adaptive-icon-label-wide">Google Sync</span>
          </motion.button>

          <motion.button
            type="button"
            onClick={() => isOnline && fileInputRef.current?.click()}
            disabled={isDecoding || !isOnline}
            whileHover={isOnline ? { y: -1 } : undefined}
            whileTap={isOnline ? { scale: 0.94 } : undefined}
            transition={{ type: 'spring', stiffness: 480, damping: 30 }}
            className={`adaptive-icon-btn-wide h-8 px-2 sm:px-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              darkMode
                ? 'bg-slate-900/40 border-white/15 text-slate-200 hover:bg-white/10'
                : 'bg-white/70 border-slate-300 text-slate-800 hover:bg-white'
            }`}
            title={
              !isOnline
                ? 'Offline — AI photo decoding requires an internet connection'
                : 'Upload timetable photo to decode automatically'
            }
            aria-label="Upload Timetable Photo"
          >
            {isDecoding ? (
              <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" style={{ color: activePalette.primary }} />
            ) : (
              <Upload className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
            )}
            <span className="adaptive-icon-label-wide">{isDecoding ? 'Decoding...' : 'Upload Photo'}</span>
          </motion.button>

          {onToggleNotifications && (
            <motion.button
              type="button"
              onClick={onToggleNotifications}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.92 }}
              transition={{ type: 'spring', stiffness: 500, damping: 30 }}
              className={`w-8 h-8 rounded-xl text-xs font-semibold border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                notificationsEnabled
                  ? ''
                  : darkMode
                  ? 'bg-slate-900/40 border-white/10 text-slate-500 hover:text-slate-300 hover:bg-white/10'
                  : 'bg-white/60 border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-white'
              }`}
              style={
                notificationsEnabled
                  ? {
                      borderColor: `${activePalette.primary}55`,
                      backgroundColor: `${activePalette.primary}18`,
                      color: activePalette.primary,
                    }
                  : undefined
              }
              title={
                notificationsEnabled
                  ? 'Notifications ON for this timetable — click to mute'
                  : 'Notifications OFF for this timetable — click to enable'
              }
              aria-label={
                notificationsEnabled
                  ? 'Turn off notifications for this timetable card'
                  : 'Turn on notifications for this timetable card'
              }
              aria-pressed={notificationsEnabled}
            >
              {notificationsEnabled ? (
                <Bell className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <BellOff className="w-3.5 h-3.5 shrink-0" />
              )}
            </motion.button>
          )}

          <motion.button
            type="button"
            onClick={openAddSlot}
            whileHover={{ scale: 1.06, y: -1 }}
            whileTap={{ scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 500, damping: 28 }}
            style={{
              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
            }}
            className="w-8 h-8 rounded-xl text-slate-950 flex items-center justify-center font-bold shadow-md shrink-0 cursor-pointer"
            title="Add timetable block"
            aria-label="Add timetable block"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
          </motion.button>
        </div>
      </div>

      {decodeError && (
        <div className="px-3 py-2 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 text-xs flex items-center justify-between gap-2 shrink-0">
          <span>{decodeError}</span>
          <button type="button" onClick={() => setDecodeError(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {decodeInfo && (
        <div
          className="px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 shrink-0"
          style={{
            borderColor: `${activePalette.primary}45`,
            backgroundColor: `${activePalette.primary}15`,
            color: activePalette.primary,
          }}
        >
          <span>{decodeInfo}</span>
          <button type="button" onClick={() => setDecodeInfo(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Day Filter Tabs with sliding spring glass indicator */}
      <div
        className={`grid grid-cols-7 gap-0.5 sm:gap-1 p-1 rounded-xl border shrink-0 ${
          darkMode ? 'bg-slate-900/20 border-white/10' : 'bg-white/25 border-slate-200/60'
        }`}
      >
        {WEEKDAYS.map((d) => {
          const active = selectedDay === d;
          const countForDay = slots.filter((s) => s.day === d).length;
          const dayDateKey = getCurrentWeekDateKeyForWeekday(d);
          const dayPaused = isTimetablePausedForDay(pauseState, dayDateKey, d, now);
          return (
            <motion.button
              key={d}
              type="button"
              onClick={() => setSelectedDay(d)}
              whileTap={{ scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 520, damping: 32 }}
              className={`relative overflow-hidden px-0.5 sm:px-1 py-1.5 sm:py-1 rounded-lg text-[10px] sm:text-xs font-semibold transition-colors flex flex-col sm:flex-row items-center justify-center gap-0.5 min-w-0 leading-none cursor-pointer ${
                dayPaused ? 'opacity-65' : ''
              } ${
                active
                  ? ''
                  : darkMode
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              style={active ? { color: activePalette.primary } : undefined}
              title={dayPaused ? `${d} — Timetable paused` : d}
            >
              {active && (
                <motion.span
                  layoutId={`tt-day-pill-${instanceId}`}
                  transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                  className="absolute inset-0 rounded-lg pointer-events-none"
                  style={{
                    backgroundColor: `${activePalette.primary}25`,
                    boxShadow: `inset 0 0 0 1px ${activePalette.primary}45`,
                  }}
                />
              )}
              <span className="relative z-10 truncate">{d}</span>
              {dayPaused ? (
                <PauseCircle
                  className="relative z-10 w-2.5 h-2.5 shrink-0"
                  style={{ color: activePalette.primary }}
                />
              ) : (
                countForDay > 0 && (
                  <>
                    <span
                      className="relative z-10 sm:hidden w-1 h-1 rounded-full"
                      style={{ backgroundColor: active ? activePalette.primary : 'currentColor', opacity: 0.75 }}
                    />
                    <span className="relative z-10 hidden sm:inline text-[10px] opacity-80 tabular-nums">({countForDay})</span>
                  </>
                )
              )}
            </motion.button>
          );
        })}
      </div>

      {/* Add / Edit Slot Modal */}
      <DashboardModal
        isOpen={showAdd}
        onClose={closeSlotModal}
        title={editingSlotId ? 'Edit Timetable Block' : 'Add Timetable Block'}
        subtitle="Customize days, schedule type, notes, linked tasks, and theme colors."
        icon={
          editingSlotId ? (
            <Pencil className="w-4 h-4" style={{ color: activePalette.primary }} />
          ) : (
            <CalendarRange className="w-4 h-4" style={{ color: activePalette.primary }} />
          )
        }
        activePalette={activePalette}
        darkMode={darkMode}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleAddOrUpdateSlot} className="space-y-3.5">
          {!editingSlotId && pendingTaskSuggestions.length > 0 && (
            <div
              className={`p-2.5 rounded-xl border space-y-1.5 ${
                darkMode ? 'bg-slate-950/50 border-white/10' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <p
                className={`text-[11px] font-medium flex items-center gap-1.5 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                <span>Quick Fill from Tasks</span>
              </p>
              <div
                ref={quickFillStripRef}
                data-lenis-prevent-horizontal="true"
                className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
              >
                {pendingTaskSuggestions.map((t) => {
                  const selected = subject.trim().toLowerCase() === t.title.trim().toLowerCase();
                  return (
                    <motion.button
                      key={t.id}
                      type="button"
                      onClick={() => applyTaskPresetToSlot(t)}
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.94 }}
                      transition={{ type: 'spring', stiffness: 480, damping: 30 }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap transition-colors cursor-pointer ${
                        selected
                          ? 'text-slate-950 border-transparent font-semibold shadow-sm'
                          : darkMode
                          ? 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/25'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                      style={
                        selected
                          ? {
                              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                            }
                          : undefined
                      }
                    >
                      {t.title}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label
              className={`block text-xs font-medium mb-1 ${
                darkMode ? 'text-slate-300' : 'text-slate-700'
              }`}
            >
              Title / Subject
            </label>
            <input
              type="text"
              required
              autoFocus
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Quantum Mechanics II or Daily Review"
              className={`w-full px-3 py-2 rounded-xl text-sm border focus:outline-none ${
                darkMode
                  ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                  : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
              }`}
              style={{ borderColor: `${activePalette.primary}40` }}
            />
          </div>

          {/* Repeat / Active Days Selection */}
          <div
            className={`p-3 rounded-xl border space-y-2 ${
              darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`text-xs font-medium flex items-center gap-1.5 ${
                  darkMode ? 'text-slate-200' : 'text-slate-800'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                <span>Days</span>
              </span>
              <div className="flex items-center gap-1">
                {(
                  [
                    {
                      label: `Only ${selectedDay}`,
                      days: [selectedDay] as WeekdayShort[],
                      active:
                        selectedSlotDays.length === 1 && selectedSlotDays[0] === selectedDay,
                    },
                    {
                      label: 'Weekdays',
                      days: WEEKDAY_SUBSET,
                      active:
                        selectedSlotDays.length === 5 &&
                        WEEKDAY_SUBSET.every((d) => selectedSlotDays.includes(d)),
                    },
                    {
                      label: 'All Days',
                      days: WEEKDAYS,
                      active: selectedSlotDays.length === 7,
                    },
                  ] as const
                ).map((preset) => (
                  <motion.button
                    key={preset.label}
                    type="button"
                    onClick={() => setSelectedSlotDays([...preset.days])}
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                    className={`relative overflow-hidden px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors border cursor-pointer ${
                      preset.active
                        ? 'text-slate-950 border-transparent'
                        : darkMode
                        ? 'bg-slate-900 border-white/10 text-slate-300 hover:text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    {preset.active && (
                      <motion.span
                        layoutId={`tt-days-preset-${instanceId}`}
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                        className="absolute inset-0 rounded-md pointer-events-none"
                        style={{
                          background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        }}
                      />
                    )}
                    <span className="relative z-10">{preset.label}</span>
                  </motion.button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((wd) => {
                const active = selectedSlotDays.includes(wd);
                return (
                  <motion.button
                    key={wd}
                    type="button"
                    onClick={() => toggleSelectedSlotDay(wd)}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.91 }}
                    animate={{ scale: active ? 1.02 : 1 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      active
                        ? ''
                        : darkMode
                        ? 'bg-slate-900/50 border-white/10 text-slate-400 hover:text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                    style={
                      active
                        ? {
                            borderColor: `${activePalette.primary}70`,
                            backgroundColor: `${activePalette.primary}22`,
                            color: activePalette.primary,
                            boxShadow: `0 0 12px -4px ${activePalette.primary}55`,
                          }
                        : undefined
                    }
                  >
                    {wd}
                  </motion.button>
                );
              })}
            </div>

            <AnimatePresence initial={false}>
            {selectedSlotDays.length > 1 && (
              <motion.div
                key="tt-perday-bar"
                initial={{ opacity: 0, height: 0, y: -4, filter: 'blur(4px)' }}
                animate={{ opacity: 1, height: 'auto', y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, height: 0, y: -4, filter: 'blur(4px)' }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div
                  className={`pt-2 border-t flex items-center justify-between gap-2 ${
                    darkMode ? 'border-white/10' : 'border-slate-200/80'
                  }`}
                >
                  <span className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    {useCustomTimePerDay
                      ? 'Set a separate time for each selected day'
                      : 'Same time on all selected days'}
                  </span>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                    onClick={() => {
                      const next = !useCustomTimePerDay;
                      if (next) {
                        const seeded: Partial<Record<WeekdayShort, { startTime: string; endTime: string }>> = {};
                        selectedSlotDays.forEach((d) => {
                          seeded[d] = perDayTimes[d] || { startTime, endTime };
                        });
                        setPerDayTimes(seeded);
                      }
                      setUseCustomTimePerDay(next);
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold border transition-all cursor-pointer ${
                      useCustomTimePerDay
                        ? 'text-slate-950 border-transparent shadow-sm'
                        : darkMode
                        ? 'bg-slate-900 border-white/10 text-slate-300 hover:text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:text-slate-900'
                    }`}
                    style={
                      useCustomTimePerDay
                        ? {
                            background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                          }
                        : undefined
                    }
                  >
                    {useCustomTimePerDay ? 'Custom per day' : 'Different time per day'}
                  </motion.button>
                </div>
              </motion.div>
            )}
            </AnimatePresence>
          </div>

          <AnimatePresence mode="wait" initial={false}>
          {useCustomTimePerDay && selectedSlotDays.length > 1 ? (
            <motion.div
              key="tt-perday-times"
              initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -6, filter: 'blur(4px)' }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-2.5"
            >
              <SmoothModalScrollBox
                enabled={showAdd && useCustomTimePerDay && selectedSlotDays.length > 1}
                deps={[selectedSlotDays.length, useCustomTimePerDay]}
                className={`p-2.5 rounded-xl border max-h-44 overflow-y-auto ${
                  darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-50 border-slate-200'
                }`}
                contentClassName="space-y-1.5"
              >
                <AnimatePresence initial={false}>
                {WEEKDAYS.filter((d) => selectedSlotDays.includes(d)).map((wd, rowIdx) => {
                  const times = perDayTimes[wd] || { startTime, endTime };
                  return (
                    <motion.div
                      key={wd}
                      layout="position"
                      initial={{ opacity: 0, x: -8, scale: 0.97 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      exit={{ opacity: 0, x: 8, scale: 0.96 }}
                      transition={{ duration: 0.18, delay: Math.min(rowIdx * 0.025, 0.14), ease: [0.22, 1, 0.36, 1] }}
                      className="grid grid-cols-[2.75rem_1fr_1fr] items-center gap-2"
                    >
                      <span
                        className="text-xs font-bold"
                        style={{ color: activePalette.primary }}
                      >
                        {wd}
                      </span>
                      <input
                        type="time"
                        aria-label={`${wd} Start Time`}
                        value={times.startTime}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPerDayTimes((prev) => ({
                            ...prev,
                            [wd]: { startTime: val, endTime: prev[wd]?.endTime ?? endTime },
                          }));
                        }}
                        className={`w-full px-2 py-1.5 rounded-lg text-xs border focus:outline-none transition-colors ${
                          darkMode
                            ? 'bg-slate-900 border-white/10 text-slate-100 focus:border-white/25'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-slate-500'
                        }`}
                      />
                      <input
                        type="time"
                        aria-label={`${wd} End Time`}
                        value={times.endTime}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPerDayTimes((prev) => ({
                            ...prev,
                            [wd]: { startTime: prev[wd]?.startTime ?? startTime, endTime: val },
                          }));
                        }}
                        className={`w-full px-2 py-1.5 rounded-lg text-xs border focus:outline-none transition-colors ${
                          darkMode
                            ? 'bg-slate-900 border-white/10 text-slate-100 focus:border-white/25'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-slate-500'
                        }`}
                      />
                    </motion.div>
                  );
                })}
                </AnimatePresence>
              </SmoothModalScrollBox>
              <div>
                <label
                  className={`block text-xs font-medium mb-1 ${
                    darkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  Room / Tag
                </label>
                <input
                  type="text"
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  placeholder="Room or Category"
                  className={`w-full px-2.5 py-2 rounded-xl text-xs border focus:outline-none ${
                    darkMode
                      ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                      : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="tt-uniform-times"
              initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -6, filter: 'blur(4px)' }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="grid grid-cols-2 sm:grid-cols-3 gap-3"
            >
              <div>
                <label
                  className={`block text-xs font-medium mb-1 ${
                    darkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  Start Time <span className="opacity-60">(Optional)</span>
                </label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className={`w-full px-2.5 py-2 rounded-xl text-xs border focus:outline-none ${
                    darkMode
                      ? 'bg-slate-950 border-white/10 text-slate-100'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>
              <div>
                <label
                  className={`block text-xs font-medium mb-1 ${
                    darkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  End Time <span className="opacity-60">(Optional)</span>
                </label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className={`w-full px-2.5 py-2 rounded-xl text-xs border focus:outline-none ${
                    darkMode
                      ? 'bg-slate-950 border-white/10 text-slate-100'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label
                  className={`block text-xs font-medium mb-1 ${
                    darkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  Room / Tag
                </label>
                <input
                  type="text"
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  placeholder="Room or Category"
                  className={`w-full px-2.5 py-2 rounded-xl text-xs border focus:outline-none ${
                    darkMode
                      ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                      : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>
            </motion.div>
          )}
          </AnimatePresence>

          {/* Block Type */}
          <div>
            <label
              className={`block text-xs font-medium mb-1.5 ${
                darkMode ? 'text-slate-300' : 'text-slate-700'
              }`}
            >
              Block Type
            </label>
            <div className="flex flex-wrap gap-1.5">
              {SLOT_KINDS.map((k) => {
                const active = kind === k;
                return (
                  <motion.button
                    key={k}
                    type="button"
                    onClick={() => setKind(k)}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                    className={`relative overflow-hidden px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'text-slate-950 border-transparent'
                        : darkMode
                        ? 'bg-slate-950/60 border-white/10 text-slate-300 hover:text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={`tt-slot-kind-${instanceId}`}
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                        className="absolute inset-0 rounded-lg pointer-events-none"
                        style={{
                          background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        }}
                      />
                    )}
                    <span className="relative z-10">{k}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Optional Notes + Color Accent */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                className={`block text-xs font-medium mb-1 flex items-center gap-1 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                <StickyNote className="w-3 h-3" style={{ color: activePalette.primary }} />
                <span>Notes / Details <span className="opacity-60">(Optional)</span></span>
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Bring lab manual, focus sprint"
                className={`w-full px-3 py-1.5 rounded-xl text-xs border focus:outline-none ${
                  darkMode
                    ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>

            <div>
              <label
                className={`block text-xs font-medium mb-1 flex items-center gap-1 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                <Palette className="w-3 h-3" style={{ color: activePalette.primary }} />
                <span>Accent Color</span>
              </label>
              <div
                className={`px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 ${
                  darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <motion.button
                  type="button"
                  onClick={() => setAccentColor(undefined)}
                  whileTap={{ scale: 0.92 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition border cursor-pointer ${
                    !accentColor
                      ? 'border-transparent text-slate-950 shadow-sm'
                      : darkMode
                      ? 'border-white/10 text-slate-300 hover:text-white'
                      : 'border-slate-300 text-slate-600 hover:text-slate-900'
                  }`}
                  style={
                    !accentColor
                      ? {
                          background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        }
                      : undefined
                  }
                >
                  Theme
                </motion.button>
                {SLOT_ACCENT_SWATCHES.map((swatch) => {
                  const selected = accentColor === swatch;
                  return (
                    <motion.button
                      key={swatch}
                      type="button"
                      onClick={() => setAccentColor(selected ? undefined : swatch)}
                      whileHover={{ scale: 1.22 }}
                      whileTap={{ scale: 0.88 }}
                      animate={{
                        scale: selected ? 1.18 : 1,
                        opacity: selected ? 1 : 0.78,
                      }}
                      transition={{ type: 'spring', stiffness: 500, damping: 28 }}
                      className={`w-4 h-4 rounded-full cursor-pointer ${
                        selected ? 'ring-2 ring-white/90' : ''
                      }`}
                      style={{
                        backgroundColor: swatch,
                        boxShadow: selected ? `0 0 10px ${swatch}80` : undefined,
                      }}
                      aria-label={`Select accent color ${swatch}`}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* Priority Highlight Toggle */}
          <motion.div
            animate={
              highlighted
                ? {
                    borderColor: `${accentColor || activePalette.primary}65`,
                    backgroundColor: darkMode
                      ? `${accentColor || activePalette.primary}14`
                      : `${accentColor || activePalette.primary}10`,
                  }
                : {
                    borderColor: darkMode ? 'rgba(255,255,255,0.1)' : 'rgba(226,232,240,1)',
                    backgroundColor: darkMode ? 'rgba(2,6,23,0.6)' : 'rgba(248,250,252,1)',
                  }
            }
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="px-3 py-2.5 rounded-xl border flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p
                className={`text-xs font-medium ${
                  darkMode ? 'text-slate-200' : 'text-slate-800'
                }`}
              >
                Priority Highlight
              </p>
              <p
                className={`text-[11px] ${
                  darkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Color this class block with your active theme palette
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={highlighted}
              aria-label="Toggle priority highlight"
              onClick={() => setHighlighted((prev) => !prev)}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer ring-1 ring-inset ${
                highlighted
                  ? 'ring-transparent'
                  : darkMode
                  ? 'bg-white/10 ring-white/15'
                  : 'bg-slate-900/12 ring-slate-300/80'
              }`}
              style={
                highlighted
                  ? {
                      background: `linear-gradient(135deg, ${accentColor || activePalette.primary}, ${accentColor || activePalette.accent})`,
                      boxShadow: `0 0 12px -2px ${accentColor || activePalette.primary}65`,
                    }
                  : undefined
              }
            >
              <motion.span
                aria-hidden="true"
                initial={false}
                animate={{ x: highlighted ? 19 : 3 }}
                transition={{ type: 'spring', stiffness: 520, damping: 32 }}
                className="inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm"
              />
            </button>
          </motion.div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {!editingSlotId && !activeDayLunch.enabled && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => {
                    setLunchWindow((prev) => ({
                      ...prev,
                      enabled: true,
                      perDay: {
                        ...(prev.perDay || {}),
                        [selectedDay]: {
                          startTime: activeDayLunch.startTime,
                          endTime: activeDayLunch.endTime,
                          enabled: true,
                        },
                      },
                    }));
                    closeSlotModal();
                  }}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-white/15 text-slate-200 hover:bg-white/10'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Utensils className="w-3 h-3" style={{ color: activePalette.primary }} />
                  <span>Restore Lunch ({selectedDay})</span>
                </motion.button>
              )}
              {!editingSlotId && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => {
                    closeSlotModal();
                    openEditLunchModal();
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-white/15 text-slate-300 hover:text-white hover:bg-white/10'
                      : 'border-slate-300 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Utensils className="w-3 h-3" style={{ color: activePalette.primary }} />
                  <span>Weekly Lunch</span>
                </motion.button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeSlotModal}
                className={`px-4 py-2 rounded-xl text-xs transition cursor-pointer ${
                  darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cancel
              </button>
              <motion.button
                type="submit"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 shadow hover:opacity-95 transition-opacity cursor-pointer"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                }}
              >
                {editingSlotId ? 'Save Changes' : 'Save Block'}
              </motion.button>
            </div>
          </div>
        </form>
      </DashboardModal>

      {/* Edit Weekly Lunch Time Modal */}
      <DashboardModal
        isOpen={showEditLunchModal}
        onClose={() => setShowEditLunchModal(false)}
        title="Weekly Lunch Schedule"
        subtitle="Customize lunch per day or apply one lunch window to every day."
        icon={<Utensils className="w-4 h-4" style={{ color: activePalette.primary }} />}
        activePalette={activePalette}
        darkMode={darkMode}
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fallbackStart = draftLunchStart.trim() || '13:10';
            const fallbackEnd = draftLunchEnd.trim() || '13:15';
            const nextPerDay: Partial<Record<WeekdayShort, LunchDayWindow>> = {};
            let anyEnabled = false;
            for (const wd of WEEKDAYS) {
              const entry = draftLunchPerDay[wd];
              const isEnabled = entry ? entry.enabled !== false : true;
              if (isEnabled) anyEnabled = true;
              nextPerDay[wd] = {
                startTime: entry?.startTime?.trim() || fallbackStart,
                endTime: entry?.endTime?.trim() || fallbackEnd,
                enabled: isEnabled,
              };
            }
            setLunchWindow({
              startTime: fallbackStart,
              endTime: fallbackEnd,
              enabled: anyEnabled,
              perDay: nextPerDay,
            });
            setShowEditLunchModal(false);
          }}
          className="space-y-3.5"
        >
          {/* Quick Set + Apply to Every Day */}
          <div
            className={`p-3 rounded-xl border space-y-2.5 ${
              darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 items-end">
              <div>
                <label
                  className={`block text-[11px] font-medium mb-1 ${
                    darkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  Start Time
                </label>
                <input
                  type="time"
                  value={draftLunchStart}
                  onChange={(e) => setDraftLunchStart(e.target.value)}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs border focus:outline-none ${
                    darkMode
                      ? 'bg-slate-950 border-white/10 text-slate-100'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                  style={{ borderColor: `${activePalette.primary}45` }}
                />
              </div>
              <div>
                <label
                  className={`block text-[11px] font-medium mb-1 ${
                    darkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  End Time
                </label>
                <input
                  type="time"
                  value={draftLunchEnd}
                  onChange={(e) => setDraftLunchEnd(e.target.value)}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs border focus:outline-none ${
                    darkMode
                      ? 'bg-slate-950 border-white/10 text-slate-100'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                  style={{ borderColor: `${activePalette.primary}45` }}
                />
              </div>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                onClick={() => {
                  const s = draftLunchStart.trim() || '13:10';
                  const end = draftLunchEnd.trim() || '13:15';
                  const uniform = {} as Record<
                    WeekdayShort,
                    { startTime: string; endTime: string; enabled: boolean }
                  >;
                  for (const wd of WEEKDAYS) {
                    uniform[wd] = { startTime: s, endTime: end, enabled: true };
                  }
                  setDraftLunchPerDay(uniform);
                  setLunchSyncPulse((c) => c + 1);
                }}
                className="col-span-2 sm:col-span-1 px-3 py-2 rounded-xl text-[11px] font-bold text-slate-950 shadow hover:opacity-95 transition-opacity whitespace-nowrap cursor-pointer"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                }}
              >
                Apply to Every Day
              </motion.button>
            </div>
          </div>

          {/* Per-Day Weekly Schedule */}
          <SmoothModalScrollBox
            enabled={showEditLunchModal}
            deps={[draftLunchPerDay]}
            className="max-h-64 overflow-y-auto pr-1"
            contentClassName="space-y-1.5"
          >
            {WEEKDAYS.map((wd, idx) => {
              const entry = draftLunchPerDay[wd];
              const dayEnabled = entry.enabled !== false;
              const isSelected = wd === selectedDay;
              return (
                <motion.div
                  key={wd}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: dayEnabled ? 1 : 0.55, y: 0 }}
                  transition={{
                    duration: 0.2,
                    delay: idx * 0.025,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className={`relative overflow-hidden px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                    darkMode
                      ? 'bg-slate-950/50 border-white/10'
                      : 'bg-white border-slate-200'
                  }`}
                  style={
                    isSelected
                      ? {
                          borderColor: `${activePalette.primary}65`,
                          backgroundColor: darkMode
                            ? `${activePalette.primary}12`
                            : `${activePalette.primary}0d`,
                        }
                      : undefined
                  }
                >
                  {lunchSyncPulse > 0 && (
                    <motion.span
                      key={`lunch-wave-${lunchSyncPulse}`}
                      aria-hidden="true"
                      initial={{ opacity: 0.42 }}
                      animate={{ opacity: 0 }}
                      transition={{ duration: 0.48, delay: idx * 0.035, ease: [0.22, 1, 0.36, 1] }}
                      className="pointer-events-none absolute inset-0 rounded-xl"
                      style={{
                        background: `linear-gradient(90deg, ${activePalette.primary}30, ${activePalette.accent}18, transparent)`,
                      }}
                    />
                  )}
                  <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={dayEnabled}
                      aria-label={`Toggle lunch on ${wd}`}
                      onClick={() =>
                        setDraftLunchPerDay((prev) => ({
                          ...prev,
                          [wd]: { ...prev[wd], enabled: !dayEnabled },
                        }))
                      }
                      className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer ring-1 ring-inset ${
                        dayEnabled
                          ? 'ring-transparent'
                          : darkMode
                          ? 'bg-white/10 ring-white/15'
                          : 'bg-slate-900/12 ring-slate-300/80'
                      }`}
                      style={
                        dayEnabled
                          ? {
                              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                            }
                          : undefined
                      }
                    >
                      <motion.span
                        aria-hidden="true"
                        initial={false}
                        animate={{ x: dayEnabled ? 14 : 2 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 32 }}
                        className="inline-block h-3 w-3 rounded-full bg-white shadow-sm"
                      />
                    </button>
                    <span
                      className={`text-xs font-semibold w-8 ${
                        isSelected ? '' : darkMode ? 'text-slate-200' : 'text-slate-800'
                      }`}
                      style={isSelected ? { color: activePalette.primary } : undefined}
                    >
                      {wd}
                    </span>
                  </div>

                  <div className="relative z-10 flex items-center gap-1.5 shrink-0">
                    <input
                      type="time"
                      disabled={!dayEnabled}
                      value={entry.startTime}
                      onChange={(e) =>
                        setDraftLunchPerDay((prev) => ({
                          ...prev,
                          [wd]: { ...prev[wd], startTime: e.target.value },
                        }))
                      }
                      className={`px-2 py-1 rounded-lg text-[11px] border focus:outline-none ${
                        darkMode
                          ? 'bg-slate-900 border-white/10 text-slate-100'
                          : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                    <span className="text-[11px] opacity-50">–</span>
                    <input
                      type="time"
                      disabled={!dayEnabled}
                      value={entry.endTime}
                      onChange={(e) =>
                        setDraftLunchPerDay((prev) => ({
                          ...prev,
                          [wd]: { ...prev[wd], endTime: e.target.value },
                        }))
                      }
                      className={`px-2 py-1 rounded-lg text-[11px] border focus:outline-none ${
                        darkMode
                          ? 'bg-slate-900 border-white/10 text-slate-100'
                          : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                </motion.div>
              );
            })}
          </SmoothModalScrollBox>

          <div className="pt-1 flex items-center justify-between gap-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => {
                setDraftLunchStart('13:10');
                setDraftLunchEnd('13:15');
                const resetMap = {} as Record<
                  WeekdayShort,
                  { startTime: string; endTime: string; enabled: boolean }
                >;
                for (const wd of WEEKDAYS) {
                  resetMap[wd] = { startTime: '13:10', endTime: '13:15', enabled: true };
                }
                setDraftLunchPerDay(resetMap);
                setLunchSyncPulse((c) => c + 1);
              }}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-medium transition cursor-pointer ${
                darkMode
                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              Reset (13:10–13:15)
            </motion.button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowEditLunchModal(false)}
                className={`px-3.5 py-2 rounded-xl text-xs transition cursor-pointer ${
                  darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cancel
              </button>
              <motion.button
                type="submit"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 shadow hover:opacity-95 transition-opacity cursor-pointer"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                }}
              >
                Save Weekly Lunch
              </motion.button>
            </div>
          </div>
        </form>
      </DashboardModal>

      {/* Pause Timetable Modal */}
      <DashboardModal
        isOpen={showPauseModal}
        onClose={() => setShowPauseModal(false)}
        title="Pause Weekly Timetable"
        subtitle="Temporarily pause class alerts, active highlights, and notifications for chosen days or dates."
        icon={<PauseCircle className="w-4 h-4" style={{ color: activePalette.primary }} />}
        activePalette={activePalette}
        darkMode={darkMode}
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            applyAndSavePauseState({
              pausedAll: draftPausedAll || undefined,
              pausedUntilDate: !draftPausedAll && draftPausedUntil ? draftPausedUntil : undefined,
              pausedDays:
                !draftPausedAll && draftPausedDays.length > 0 ? draftPausedDays : undefined,
              reason: draftPauseReason.trim() || undefined,
            });
            setShowPauseModal(false);
          }}
          className="space-y-3.5"
        >
          {/* Quick Duration Presets */}
          <div
            className={`p-3 rounded-xl border space-y-2 ${
              darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <span
              className={`block text-xs font-medium ${
                darkMode ? 'text-slate-200' : 'text-slate-800'
              }`}
            >
              Quick Pause Presets
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  {
                    label: 'Today Only',
                    until: toLocalDateKey(now),
                    all: false,
                  },
                  {
                    label: '3 Days',
                    until: addDaysToLocalDateKey(toLocalDateKey(now), 2),
                    all: false,
                  },
                  {
                    label: '7 Days',
                    until: addDaysToLocalDateKey(toLocalDateKey(now), 6),
                    all: false,
                  },
                  {
                    label: 'Until Resumed',
                    until: '',
                    all: true,
                  },
                ] as const
              ).map((preset) => {
                const isSelected = preset.all
                  ? draftPausedAll
                  : !draftPausedAll && draftPausedUntil === preset.until;
                return (
                  <motion.button
                    key={preset.label}
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                    onClick={() => {
                      setDraftPausedAll(preset.all);
                      setDraftPausedUntil(preset.until);
                    }}
                    className={`relative overflow-hidden px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      isSelected
                        ? 'text-slate-950 border-transparent'
                        : darkMode
                        ? 'bg-slate-900 border-white/10 text-slate-300 hover:text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId={`tt-pause-preset-${instanceId}`}
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                        className="absolute inset-0 rounded-lg pointer-events-none"
                        style={{
                          background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        }}
                      />
                    )}
                    <span className="relative z-10">{preset.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Custom Date Range End */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                className={`block text-xs font-medium mb-1 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Pause Through Date <span className="opacity-60">(Inclusive)</span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  min={toLocalDateKey(now)}
                  value={draftPausedUntil}
                  disabled={draftPausedAll}
                  onChange={(e) => {
                    setDraftPausedAll(false);
                    setDraftPausedUntil(e.target.value);
                  }}
                  className={`flex-1 px-2.5 py-1.5 rounded-xl text-xs border focus:outline-none disabled:opacity-45 ${
                    darkMode
                      ? 'bg-slate-950 border-white/10 text-slate-100'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
                <AnimatePresence initial={false}>
                {draftPausedUntil && !draftPausedAll && (
                  <motion.button
                    key="tt-clear-pause-date"
                    type="button"
                    initial={{ opacity: 0, scale: 0.75 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.75 }}
                    whileTap={{ scale: 0.9 }}
                    transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                    onClick={() => setDraftPausedUntil('')}
                    className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
                      darkMode
                        ? 'border-white/10 text-slate-400 hover:text-white'
                        : 'border-slate-300 text-slate-500 hover:text-slate-900'
                    }`}
                    title="Clear date"
                  >
                    <X className="w-3.5 h-3.5" />
                  </motion.button>
                )}
                </AnimatePresence>
              </div>
            </div>

            <div>
              <label
                className={`block text-xs font-medium mb-1 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Reason / Note <span className="opacity-60">(Optional)</span>
              </label>
              <input
                type="text"
                value={draftPauseReason}
                onChange={(e) => setDraftPauseReason(e.target.value)}
                placeholder="e.g. Exam week, Holiday break"
                className={`w-full px-3 py-1.5 rounded-xl text-xs border focus:outline-none ${
                  darkMode
                    ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>
          </div>

          {/* Specific Recurring Weekdays */}
          <div
            className={`p-3 rounded-xl border space-y-2 ${
              darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs font-medium ${
                  darkMode ? 'text-slate-200' : 'text-slate-800'
                }`}
              >
                Pause Specific Weekdays
              </span>
              <AnimatePresence initial={false}>
              {draftPausedDays.length > 0 && (
                <motion.button
                  key="tt-clear-pause-days"
                  type="button"
                  initial={{ opacity: 0, x: 6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 6 }}
                  whileTap={{ scale: 0.94 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  onClick={() => setDraftPausedDays([])}
                  className="text-[11px] font-semibold opacity-80 hover:opacity-100 cursor-pointer"
                  style={{ color: activePalette.primary }}
                >
                  Clear days
                </motion.button>
              )}
              </AnimatePresence>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((wd) => {
                const active = draftPausedDays.includes(wd);
                return (
                  <motion.button
                    key={wd}
                    type="button"
                    disabled={draftPausedAll}
                    whileHover={draftPausedAll ? undefined : { y: -1 }}
                    whileTap={draftPausedAll ? undefined : { scale: 0.91 }}
                    animate={{ scale: active ? 1.02 : 1 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                    onClick={() => toggleDraftPauseDay(wd)}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold border transition-colors disabled:opacity-45 cursor-pointer ${
                      active
                        ? ''
                        : darkMode
                        ? 'bg-slate-900/50 border-white/10 text-slate-400 hover:text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                    style={
                      active
                        ? {
                            borderColor: `${activePalette.primary}70`,
                            backgroundColor: `${activePalette.primary}22`,
                            color: activePalette.primary,
                            boxShadow: `0 0 12px -4px ${activePalette.primary}55`,
                          }
                        : undefined
                    }
                  >
                    {wd}
                  </motion.button>
                );
              })}
            </div>
          </div>

          <div className="pt-1 flex items-center justify-between gap-2">
            {hasAnyPause ? (
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.95 }}
                onClick={handleResumeTimetable}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition cursor-pointer ${
                  darkMode
                    ? 'border-white/15 text-slate-200 hover:bg-white/10'
                    : 'border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <PlayCircle className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                <span>Resume All</span>
              </motion.button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPauseModal(false)}
                className={`px-3.5 py-2 rounded-xl text-xs transition cursor-pointer ${
                  darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cancel
              </button>
              <motion.button
                type="submit"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 shadow hover:opacity-95 transition-opacity cursor-pointer"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                }}
              >
                Apply Pause
              </motion.button>
            </div>
          </div>
        </form>
      </DashboardModal>

      {/* Google Calendar Events & Tasks Sync Modal */}
      <DashboardModal
        isOpen={showCalendarSyncModal}
        onClose={() => setShowCalendarSyncModal(false)}
        title="Google Calendar & Tasks"
        subtitle="View your synced calendar events and tasks, display them inside the timetable, or import them."
        icon={<CalendarIcon className="w-4 h-4" style={{ color: activePalette.primary }} />}
        activePalette={activePalette}
        darkMode={darkMode}
      >
        <div className="space-y-3.5 text-xs">
          {/* Show Inline Toggle & Refresh Controls */}
          <div
            className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
              darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <button
              type="button"
              onClick={() => setShowSyncedInTimetable((prev) => !prev)}
              className="flex items-center gap-2.5 text-left font-medium flex-1 min-w-0"
            >
              {showSyncedInTimetable ? (
                <Eye className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />
              ) : (
                <EyeOff
                  className={`w-4 h-4 shrink-0 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}
                />
              )}
              <div className="min-w-0 flex-1">
                <div className={darkMode ? 'text-slate-100' : 'text-slate-900'}>
                  {showSyncedInTimetable
                    ? 'Showing this week’s Calendar events in Timetable'
                    : 'Unimported Calendar sessions are hidden'}
                </div>
                <div className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  {showSyncedInTimetable
                    ? 'Click to hide non-imported Google Calendar events from the timetable'
                    : 'Toggle on to preview this week’s Calendar events alongside your classes'}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                  showSyncedInTimetable
                    ? 'text-slate-950'
                    : darkMode
                    ? 'bg-white/10 text-slate-400'
                    : 'bg-slate-200 text-slate-600'
                }`}
                style={
                  showSyncedInTimetable ? { backgroundColor: activePalette.primary } : undefined
                }
              >
                {showSyncedInTimetable ? 'Visible' : 'Hidden'}
              </span>
            </button>

            {isFirebaseGoogleUser && onChangeCalendarEvents && (
              <button
                type="button"
                onClick={handleRefreshGoogleInModal}
                disabled={isRefreshingGoogle || !isOnline}
                title={
                  !isOnline
                    ? 'Offline — refreshing Google Calendar requires an internet connection'
                    : 'Refresh Google Calendar events'
                }
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  darkMode
                    ? 'border-white/15 text-slate-200 hover:bg-white/10'
                    : 'border-slate-300 text-slate-800 hover:bg-white'
                }`}
              >
                {isRefreshingGoogle ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: activePalette.primary }} />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                )}
                <span>Refresh</span>
              </button>
            )}
          </div>

          {/* Filter Tabs: All / Events / Tasks */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className={`inline-flex items-center gap-1 p-1 rounded-xl border ${
                darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-100 border-slate-200'
              }`}
            >
              {(
                [
                  { id: 'all', label: `All (${syncableCandidates.length})` },
                  {
                    id: 'events',
                    label: `Events (${syncableCandidates.filter((c) => c.itemType === 'event').length})`,
                  },
                  {
                    id: 'tasks',
                    label: `Tasks (${syncableCandidates.filter((c) => c.itemType === 'task').length})`,
                  },
                ] as const
              ).map((tab) => {
                const active = syncTab === tab.id;
                return (
                  <motion.button
                    key={tab.id}
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    onClick={() => setSyncTab(tab.id)}
                    className={`relative overflow-hidden px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? ''
                        : darkMode
                        ? 'text-slate-400 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    style={active ? { color: activePalette.primary } : undefined}
                  >
                    {active && (
                      <motion.span
                        layoutId={`tt-sync-tab-${instanceId}`}
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                        className="absolute inset-0 rounded-lg pointer-events-none"
                        style={{
                          backgroundColor: `${activePalette.primary}25`,
                          boxShadow: `inset 0 0 0 1px ${activePalette.primary}40`,
                        }}
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </motion.button>
                );
              })}
            </div>

            {selectedImportKeys.size > 0 && (
              <button
                type="button"
                onClick={() =>
                  importCandidatesToTimetable(
                    syncableCandidates.filter((item) => selectedImportKeys.has(item.key))
                  )
                }
                className="px-3 py-1.5 rounded-xl text-[11px] font-bold text-slate-950 flex items-center gap-1.5 shadow"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                }}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Import Selected ({selectedImportKeys.size})</span>
              </button>
            )}
          </div>

          {/* List of Events & Tasks */}
          <SmoothModalScrollBox
            enabled={showCalendarSyncModal}
            deps={[modalFilteredCandidates.length, syncTab]}
            className="max-h-64 overflow-y-auto pr-1"
            contentClassName="space-y-1.5"
          >
            {modalFilteredCandidates.length === 0 ? (
              <div
                className={`py-8 text-center rounded-xl border ${
                  darkMode
                    ? 'border-white/10 text-slate-400'
                    : 'border-slate-200 text-slate-500'
                }`}
              >
                No synced calendar events or pending tasks found yet.
              </div>
            ) : (
              modalFilteredCandidates.map((item) => {
                const imported = isAlreadyInTimetable(item);
                const checked = selectedImportKeys.has(item.key);
                return (
                  <div
                    key={item.key}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition ${
                      darkMode
                        ? 'bg-slate-950/40 border-white/10'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        disabled={imported}
                        onClick={() => toggleSelectImportKey(item.key)}
                        className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition ${
                          imported
                            ? 'opacity-40 cursor-not-allowed'
                            : checked
                            ? 'border-transparent text-slate-950'
                            : darkMode
                            ? 'border-white/25 hover:border-white/50'
                            : 'border-slate-300 hover:border-slate-500'
                        }`}
                        style={
                          checked && !imported
                            ? { backgroundColor: activePalette.primary }
                            : {}
                        }
                        aria-label={`Select ${item.title}`}
                      >
                        {(checked || imported) && <Check className="w-3 h-3 stroke-[3]" />}
                      </button>

                      <div className="min-w-0">
                        <p
                          className={`font-semibold truncate ${
                            darkMode ? 'text-slate-100' : 'text-slate-900'
                          }`}
                        >
                          {item.title}
                        </p>
                        <div
                          className={`text-[11px] flex flex-wrap items-center gap-x-1.5 ${
                            darkMode ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          <span style={{ color: activePalette.primary }}>{item.day}</span>
                          <span>·</span>
                          <span>{item.date}</span>
                          {item.startTime && (
                            <>
                              <span>·</span>
                              <span className="tabular-nums">
                                {item.startTime}
                                {item.endTime ? `–${item.endTime}` : ''}
                              </span>
                            </>
                          )}
                          <span>·</span>
                          <span>{item.metaLabel}</span>
                        </div>
                      </div>
                    </div>

                    {imported ? (
                      <span
                        className="text-[11px] font-semibold flex items-center gap-1 shrink-0"
                        style={{ color: activePalette.primary }}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Added</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => importCandidatesToTimetable([item])}
                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition shrink-0 flex items-center gap-1 ${
                          darkMode
                            ? 'border-white/15 text-slate-200 hover:bg-white/10'
                            : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Download className="w-3 h-3" style={{ color: activePalette.primary }} />
                        <span>Import</span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </SmoothModalScrollBox>

          {/* Bulk Import Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={
                  syncableCandidates.filter((c) => c.itemType === 'event' && !isAlreadyInTimetable(c))
                    .length === 0
                }
                onClick={() =>
                  importCandidatesToTimetable(
                    syncableCandidates.filter((c) => c.itemType === 'event')
                  )
                }
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition disabled:opacity-40 ${
                  darkMode
                    ? 'border-white/15 text-slate-200 hover:bg-white/10'
                    : 'border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                Import All Events
              </button>
              <button
                type="button"
                disabled={
                  syncableCandidates.filter((c) => c.itemType === 'task' && !isAlreadyInTimetable(c))
                    .length === 0
                }
                onClick={() =>
                  importCandidatesToTimetable(
                    syncableCandidates.filter((c) => c.itemType === 'task')
                  )
                }
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition disabled:opacity-40 ${
                  darkMode
                    ? 'border-white/15 text-slate-200 hover:bg-white/10'
                    : 'border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                Import All Tasks
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowCalendarSyncModal(false)}
              className={`px-4 py-1.5 rounded-xl text-xs font-semibold ${
                darkMode ? 'text-slate-300 hover:text-white' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Done
            </button>
          </div>
        </div>
      </DashboardModal>

      {/* Post-Decode Course Alias Setup Modal */}
      <DashboardModal
        isOpen={Boolean(pendingDecodedSlots && pendingDecodedSlots.length > 0)}
        onClose={() => applyAliasesToAddedCourses(false)}
        title="Set Course Aliases?"
        subtitle={
          pendingDecodedSlots
            ? `Added ${pendingDecodedSlots.length} ${
                pendingDecodedSlots.length === 1 ? 'session' : 'sessions'
              } across ${decodedCourseSummaries.length} ${
                decodedCourseSummaries.length === 1 ? 'course' : 'courses'
              }. Optionally rename any course codes below.`
            : undefined
        }
        icon={<Tag className="w-4 h-4" style={{ color: activePalette.primary }} />}
        activePalette={activePalette}
        darkMode={darkMode}
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            applyAliasesToAddedCourses(true);
          }}
          className="space-y-3"
        >
          <div
            className={`px-3 py-2 rounded-xl border text-[11px] sm:text-xs flex items-start gap-2 ${
              darkMode
                ? 'bg-slate-950/60 border-white/10 text-slate-300'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: activePalette.primary }} />
            <span>
              All extracted courses have been added. Give any course code (like <strong className="font-mono">MAT3003</strong>) a friendly alias, or skip to keep the course codes as-is.
            </span>
          </div>

          <SmoothModalScrollBox
            enabled={Boolean(pendingDecodedSlots && pendingDecodedSlots.length > 0)}
            deps={[decodedCourseSummaries.length]}
            className="max-h-[45vh] overflow-y-auto pr-1"
            contentClassName="space-y-2"
          >
            {decodedCourseSummaries.map((course) => (
              <div
                key={course.code}
                className={`p-2.5 sm:p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 ${
                  darkMode ? 'bg-slate-950/70 border-white/10' : 'bg-white border-slate-200'
                }`}
              >
                <div className="min-w-0 sm:w-44 shrink-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="text-xs sm:text-sm font-mono font-bold truncate"
                      style={{ color: activePalette.primary }}
                    >
                      {course.code}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                        darkMode ? 'bg-white/10 text-slate-300' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {course.sessionCount}x
                    </span>
                  </div>
                  <p
                    className={`text-[10px] sm:text-[11px] truncate mt-0.5 ${
                      darkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {[course.rooms[0], course.days.join(', ')].filter(Boolean).join(' · ')}
                  </p>
                </div>

                <input
                  type="text"
                  value={courseAliases[course.code] ?? ''}
                  onChange={(e) =>
                    setCourseAliases((prev) => ({
                      ...prev,
                      [course.code]: e.target.value,
                    }))
                  }
                  placeholder={`Alias (leave blank for ${course.code})`}
                  className={`flex-1 min-w-0 px-3 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm border focus:outline-none ${
                    darkMode
                      ? 'bg-slate-900 border-white/10 text-slate-100 placeholder-slate-500'
                      : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                  style={
                    (courseAliases[course.code] || '').trim()
                      ? { borderColor: `${activePalette.primary}70` }
                      : {}
                  }
                />
              </div>
            ))}
          </SmoothModalScrollBox>

          <div
            className={`pt-2 border-t flex flex-wrap items-center justify-end gap-2 ${
              darkMode ? 'border-white/10' : 'border-slate-200'
            }`}
          >
            <button
              type="button"
              onClick={() => applyAliasesToAddedCourses(false)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                darkMode
                  ? 'border-white/15 text-slate-200 hover:bg-white/10'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              No, Keep Course Codes
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 transition hover:opacity-90 flex items-center gap-1.5"
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
              }}
            >
              <span>Save Aliases</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </DashboardModal>

      {/* Repeating Timetable Session Action Confirmation Modal (Delete / Edit Scope) */}
      <DashboardModal
        isOpen={Boolean(repeatActionPrompt)}
        onClose={() => setRepeatActionPrompt(null)}
        title={
          repeatActionPrompt?.mode === 'delete'
            ? 'Remove Repeating Block'
            : 'Edit Repeating Block'
        }
        subtitle={
          repeatActionPrompt
            ? `Repeats on ${repeatActionPrompt.siblings.map((s) => s.day).join(', ')}`
            : undefined
        }
        icon={
          repeatActionPrompt?.mode === 'delete' ? (
            <Trash2 className="w-4 h-4 text-red-400" />
          ) : (
            <Pencil className="w-4 h-4" style={{ color: activePalette.primary }} />
          )
        }
        activePalette={activePalette}
        darkMode={darkMode}
        maxWidthClass="max-w-md"
      >
        {repeatActionPrompt && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            <div
              className={`p-3 rounded-xl border space-y-1.5 ${
                darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-sm font-bold truncate ${
                    darkMode ? 'text-slate-100' : 'text-slate-900'
                  }`}
                >
                  {repeatActionPrompt.slot.subject}
                </span>
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md shrink-0"
                  style={{
                    backgroundColor: `${activePalette.primary}1f`,
                    color: activePalette.primary,
                  }}
                >
                  <Repeat className="w-3 h-3" />
                  <span>{repeatActionPrompt.siblings.length} days</span>
                </span>
              </div>
              <p className={`text-xs leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                {repeatActionPrompt.mode === 'delete'
                  ? `Do you want to remove only ${repeatActionPrompt.slot.day}'s occurrence, or delete all ${repeatActionPrompt.siblings.length} repeating occurrences across your week?`
                  : `Do you want to edit only ${repeatActionPrompt.slot.day}'s occurrence independently, or edit all ${repeatActionPrompt.siblings.length} repeating occurrences together?`}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => setRepeatActionPrompt(null)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                  darkMode
                    ? 'text-slate-300 hover:text-white hover:bg-white/10'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                Cancel
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                onClick={() => {
                  const { mode, slot } = repeatActionPrompt;
                  setRepeatActionPrompt(null);
                  if (mode === 'delete') {
                    handleDeleteSlot(slot.id);
                  } else {
                    openEditSlot(slot, 'single');
                  }
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  darkMode
                    ? 'bg-slate-900 border-white/15 text-slate-100 hover:bg-white/10'
                    : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                {repeatActionPrompt.mode === 'delete'
                  ? `Delete Only ${repeatActionPrompt.slot.day}`
                  : `Edit Only ${repeatActionPrompt.slot.day}`}
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                onClick={() => {
                  const { mode, slot, siblings } = repeatActionPrompt;
                  setRepeatActionPrompt(null);
                  if (mode === 'delete') {
                    const siblingIdSet = new Set(siblings.map((s) => s.id));
                    onChangeSlots(slots.filter((s) => !siblingIdSet.has(s.id)));
                  } else {
                    openEditSlot(slot, 'series');
                  }
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold shadow transition cursor-pointer ${
                  repeatActionPrompt.mode === 'delete'
                    ? 'bg-red-500 text-white hover:bg-red-600'
                    : 'text-slate-950 hover:opacity-95'
                }`}
                style={
                  repeatActionPrompt.mode === 'edit'
                    ? {
                        background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      }
                    : undefined
                }
              >
                {repeatActionPrompt.mode === 'delete'
                  ? `Delete All (${repeatActionPrompt.siblings.length})`
                  : `Edit All (${repeatActionPrompt.siblings.length})`}
              </motion.button>
            </div>
          </motion.div>
        )}
      </DashboardModal>

      <div data-dashboard-scroll="true" className="flex flex-col gap-2 relative flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1">
        {isDecoding ? (
          <motion.div
            key="timetable-decoding-overlay"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="relative flex-1 min-h-[190px] sm:min-h-[220px] rounded-2xl border p-3 sm:p-4 overflow-hidden flex flex-col justify-between gap-3"
            style={{
              borderColor: `${activePalette.primary}45`,
              background: darkMode
                ? `linear-gradient(160deg, ${activePalette.primary}14, rgba(15, 23, 42, 0.55))`
                : `linear-gradient(160deg, ${activePalette.primary}12, rgba(255, 255, 255, 0.72))`,
            }}
          >
            {/* Sweeping optical scan beam */}
            <motion.div
              aria-hidden="true"
              animate={{ top: ['6%', '88%', '6%'] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-x-0 h-0.5 z-10"
              style={{
                background: `linear-gradient(90deg, transparent, ${activePalette.primary}, ${activePalette.accent}, transparent)`,
                boxShadow: `0 0 14px 2px ${activePalette.primary}80`,
              }}
            />

            <div className="flex items-center justify-between gap-2 relative z-20">
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: `${activePalette.primary}24`,
                    color: activePalette.primary,
                  }}
                >
                  <ScanLine className="w-4 h-4 animate-pulse" />
                </div>
                <div className="min-w-0">
                  <p
                    className={`text-xs sm:text-sm font-bold truncate ${
                      darkMode ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    Decoding Timetable Matrix
                  </p>
                  <p
                    className="text-[11px] font-medium truncate"
                    style={{ color: activePalette.primary }}
                  >
                    {
                      [
                        'Scanning weekly grid & time headers…',
                        'Filtering empty slots (B13, A23, Lunch)…',
                        'Extracting course codes & room numbers…',
                        'Building your weekly class schedule…',
                      ][decodingPhaseIdx]
                    }
                  </p>
                </div>
              </div>
              <Loader2
                className="w-4 h-4 animate-spin shrink-0"
                style={{ color: activePalette.primary }}
              />
            </div>

            {/* Live token-unpacking visual hint */}
            <div
              className={`px-2.5 py-1.5 rounded-xl border text-[10px] sm:text-[11px] font-mono flex items-center justify-between gap-2 relative z-20 ${
                darkMode
                  ? 'bg-slate-950/60 border-white/10 text-slate-400'
                  : 'bg-white/75 border-slate-200 text-slate-600'
              }`}
            >
              <span className="truncate opacity-75">A11-MAT3003-LT-AB02-418-ALL</span>
              <ArrowRight className="w-3 h-3 shrink-0" style={{ color: activePalette.primary }} />
              <span className="font-bold shrink-0" style={{ color: activePalette.primary }}>
                MAT3003 · AB02-418
              </span>
            </div>

            {/* Pulsing skeleton rows */}
            <div className="space-y-1.5 relative z-20">
              {[0, 1, 2].map((row) => (
                <motion.div
                  key={row}
                  animate={{ opacity: [0.35, 0.85, 0.35] }}
                  transition={{
                    duration: 1.4,
                    repeat: Infinity,
                    delay: row * 0.22,
                    ease: 'easeInOut',
                  }}
                  className={`p-2 rounded-xl border flex items-center justify-between gap-2 ${
                    darkMode
                      ? 'bg-slate-900/45 border-white/10'
                      : 'bg-white/65 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div
                      className="h-3 w-14 sm:w-16 rounded-md shrink-0"
                      style={{ backgroundColor: `${activePalette.primary}30` }}
                    />
                    <div
                      className={`h-3 rounded-md ${row === 1 ? 'w-32 sm:w-44' : 'w-24 sm:w-36'} ${
                        darkMode ? 'bg-white/15' : 'bg-slate-300/70'
                      }`}
                    />
                  </div>
                  <div
                    className={`h-2.5 w-12 sm:w-16 rounded-md shrink-0 ${
                      darkMode ? 'bg-white/10' : 'bg-slate-200'
                    }`}
                  />
                </motion.div>
              ))}
            </div>
          </motion.div>
        ) : (
        <>
        <AnimatePresence mode="popLayout" initial={false}>
          {isSelectedDayPaused && (
            <motion.div
              key={`tt-paused-banner-${selectedDay}`}
              layout="position"
              initial={CARD_ITEM_INITIAL}
              animate={CARD_ITEM_ANIMATE}
              exit={CARD_ITEM_EXIT}
              transition={CARD_ITEM_TRANSITION}
              className="dashboard-item-motion"
            >
              <div
                className="px-3 py-2 rounded-xl border flex items-center justify-between gap-2.5 liquid-glass-tile"
                style={{
                  borderColor: `${activePalette.primary}55`,
                  background: `linear-gradient(135deg, ${activePalette.primary}18, ${activePalette.accent}10)`,
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CalendarOff
                    className="w-4 h-4 shrink-0"
                    style={{ color: activePalette.primary }}
                  />
                  <div className="min-w-0">
                    <p
                      className="text-xs font-bold truncate"
                      style={{ color: activePalette.primary }}
                    >
                      Timetable Paused{pauseSummary ? ` · ${pauseSummary}` : ''}
                    </p>
                    {pauseState.reason && (
                      <p
                        className={`text-[11px] truncate ${
                          darkMode ? 'text-slate-300' : 'text-slate-700'
                        }`}
                      >
                        {pauseState.reason}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleResumeTimetable}
                  className="adaptive-icon-btn px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-950 flex items-center gap-1 shrink-0 shadow-sm hover:opacity-90 transition cursor-pointer"
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                  title="Resume timetable alerts"
                  aria-label="Resume timetable"
                >
                  <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                  <span className="adaptive-icon-label">Resume</span>
                </button>
              </div>
            </motion.div>
          )}
          {(() => {
            const showLunchBar =
              activeDayLunch.enabled &&
              filteredSlots.length > 0 &&
              (!q || 'lunch break'.includes(q) || activeDayLunch.startTime.includes(q));
            const rawInsertIdx = filteredSlots.findIndex(
              (s) => (s.startTime || '99:99') >= activeDayLunch.startTime
            );
            const lunchInsertIdx = rawInsertIdx === -1 ? filteredSlots.length : rawInsertIdx;
            const lunchEval = evaluateTimetableSlotStatus(
              {
                day: selectedDay,
                startTime: activeDayLunch.startTime,
                endTime: activeDayLunch.endTime,
              },
              now
            );
            const isLunchNow = !isSelectedDayPaused && lunchEval.status === 'live';
            const isLunchDone = !isSelectedDayPaused && lunchEval.status === 'elapsed';

            const renderLunchBar = () => (
              <motion.div
                key={`tt-lunch-${selectedDay}`}
                layout="position"
                initial={CARD_ITEM_INITIAL}
                animate={CARD_ITEM_ANIMATE}
                exit={CARD_ITEM_EXIT}
                transition={CARD_ITEM_TRANSITION}
                className="dashboard-item-motion"
              >
                <div
                  className={`group/item p-2.5 sm:p-3 rounded-xl border transition liquid-glass-tile flex items-center justify-between gap-2 sm:gap-3 ${
                    isSelectedDayPaused ? 'opacity-50' : isLunchDone ? 'opacity-60' : ''
                  }`}
                  style={{
                    borderColor: isLunchNow
                      ? activePalette.primary
                      : `${activePalette.primary}60`,
                    background: `linear-gradient(135deg, ${activePalette.primary}22, ${activePalette.accent}18)`,
                    boxShadow: isLunchNow
                      ? `0 0 16px -4px ${activePalette.primary}55`
                      : `inset 0 1px 0 ${activePalette.primary}20`,
                  }}
                >
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    <div className="text-[11px] sm:text-xs font-mono font-semibold tabular-nums shrink-0 w-[68px] sm:w-24">
                      <div
                        style={{ color: activePalette.primary }}
                        className="truncate"
                      >
                        {activeDayLunch.startTime}–{activeDayLunch.endTime}
                      </div>
                      <div
                        className="hidden md:block text-[10px] sm:text-[11px] font-medium opacity-80"
                        style={{ color: activePalette.accent }}
                      >
                        Break
                      </div>
                    </div>

                    <div className="min-w-0 flex items-center gap-1.5 sm:gap-2">
                      {isLunchDone ? (
                        <CheckCircle2
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: activePalette.primary }}
                        />
                      ) : (
                        <Utensils
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: activePalette.primary }}
                        />
                      )}
                      <p
                        className={`text-xs sm:text-sm font-semibold truncate ${
                          isLunchDone
                            ? darkMode
                              ? 'line-through text-slate-200/85'
                              : 'line-through text-slate-800/85'
                            : darkMode
                            ? 'text-slate-100'
                            : 'text-slate-900'
                        }`}
                      >
                        Lunch
                      </p>
                      {isLunchNow && (
                        <span
                          className="text-[10px] sm:text-[11px] font-bold shrink-0"
                          style={{ color: activePalette.primary }}
                        >
                          Now
                        </span>
                      )}
                      {isLunchDone && (
                        <span
                          className="text-[10px] sm:text-[11px] font-semibold shrink-0 opacity-85"
                          style={{ color: activePalette.primary }}
                        >
                          Done
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setLunchWindow((prev) => {
                          const nextPerDay: Partial<Record<WeekdayShort, LunchDayWindow>> = {
                            ...(prev.perDay || {}),
                            [selectedDay]: {
                              startTime: activeDayLunch.startTime,
                              endTime: activeDayLunch.endTime,
                              enabled: false,
                            },
                          };
                          const anyDayActive = WEEKDAYS.some((wd) =>
                            wd === selectedDay
                              ? false
                              : nextPerDay[wd]
                              ? nextPerDay[wd]!.enabled !== false
                              : prev.enabled !== false
                          );
                          return {
                            ...prev,
                            enabled: anyDayActive,
                            perDay: nextPerDay,
                          };
                        })
                      }
                      className="p-1 rounded-lg opacity-65 group-hover/item:opacity-100 hover:bg-white/10 transition"
                      style={{ color: activePalette.primary }}
                      title={`Remove lunch on ${selectedDay}`}
                      aria-label={`Remove lunch on ${selectedDay}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={openEditLunchModal}
                      className="p-1 rounded-lg opacity-80 hover:opacity-100 hover:bg-white/10 transition"
                      style={{ color: activePalette.primary }}
                      title="Edit weekly lunch schedule"
                      aria-label="Edit weekly lunch schedule"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </motion.div>
            );

            const items: React.ReactNode[] = [];
            filteredSlots.forEach((slot, idx) => {
              if (showLunchBar && idx === lunchInsertIdx) {
                items.push(renderLunchBar());
              }

              const slotEval = evaluateTimetableSlotStatus(slot, now);
              const isNow = !isSelectedDayPaused && slotEval.status === 'live';
              const isDone = !isSelectedDayPaused && slotEval.status === 'elapsed';
              const isHighlighted = Boolean(slot.highlighted);
              const slotPrimary = slot.accentColor || activePalette.primary;
              const slotSecondary = slot.accentColor || activePalette.accent;
              const repeatDaysForSlot = slot.seriesId
                ? seriesDaysById.get(slot.seriesId) || []
                : [];
              const repeatBadge = formatSeriesRepeatLabel(repeatDaysForSlot);
              const timeLabel =
                slot.startTime && slot.endTime
                  ? `${slot.startTime}–${slot.endTime}`
                  : slot.startTime
                  ? `From ${slot.startTime}`
                  : slot.endTime
                  ? `Until ${slot.endTime}`
                  : 'Flexible';

              items.push(
                <motion.div
                  key={slot.id}
                  layout="position"
                  initial={CARD_ITEM_INITIAL}
                  animate={CARD_ITEM_ANIMATE}
                  exit={CARD_ITEM_EXIT}
                  transition={CARD_ITEM_TRANSITION}
                  className="dashboard-item-motion"
                >
                  <div
                    className={`group/item p-2.5 sm:p-3 rounded-xl border transition liquid-glass-tile flex items-center justify-between gap-2 sm:gap-3 ${
                      isSelectedDayPaused ? 'opacity-50' : isDone ? 'opacity-60' : ''
                    }`}
                    style={
                      isHighlighted
                        ? {
                            borderColor: isNow ? slotPrimary : `${slotPrimary}60`,
                            background: `linear-gradient(135deg, ${slotPrimary}22, ${slotSecondary}18)`,
                            boxShadow: isNow
                              ? `0 0 16px -4px ${slotPrimary}55`
                              : `inset 0 1px 0 ${slotPrimary}20`,
                          }
                        : isNow
                        ? { borderColor: slotPrimary }
                        : slot.accentColor
                        ? { borderColor: `${slot.accentColor}45` }
                        : {}
                    }
                  >
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                      <div className="text-[11px] sm:text-xs font-mono font-semibold tabular-nums shrink-0 w-[68px] sm:w-24">
                        <div
                          style={
                            !isDone || isHighlighted || slot.accentColor
                              ? { color: slotPrimary }
                              : undefined
                          }
                          className={`truncate ${
                            isDone && !isHighlighted && !slot.accentColor
                              ? darkMode
                                ? 'text-slate-400'
                                : 'text-slate-500'
                              : ''
                          }`}
                        >
                          {timeLabel}
                        </div>
                        <div
                          className={`hidden md:block ${
                            isHighlighted || slot.accentColor
                              ? 'text-[10px] sm:text-[11px] font-medium opacity-80'
                              : darkMode
                              ? 'text-slate-500'
                              : 'text-slate-400'
                          }`}
                          style={isHighlighted || slot.accentColor ? { color: slotSecondary } : undefined}
                        >
                          {slot.kind}
                        </div>
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 sm:gap-2">
                          {isDone && (
                            <CheckCircle2
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: slotPrimary }}
                            />
                          )}
                          <p
                            className={`text-xs sm:text-sm font-semibold truncate ${
                              isDone
                                ? isHighlighted
                                  ? darkMode
                                    ? 'line-through text-slate-200/85'
                                    : 'line-through text-slate-800/85'
                                  : darkMode
                                  ? 'line-through text-slate-400'
                                  : 'line-through text-slate-500'
                                : darkMode
                                ? 'text-slate-100'
                                : 'text-slate-900'
                            }`}
                          >
                            {slot.subject}
                          </p>
                          {isNow && (
                            <span
                              className="text-[10px] sm:text-[11px] font-bold shrink-0"
                              style={{ color: slotPrimary }}
                            >
                              Now
                            </span>
                          )}
                          {isDone && (
                            <span
                              className="text-[10px] sm:text-[11px] font-semibold shrink-0 opacity-85"
                              style={{ color: slotPrimary }}
                            >
                              Done
                            </span>
                          )}
                        </div>
                        {(slot.room || slot.notes || repeatBadge) && (
                          <div
                            className={`text-[11px] sm:text-xs flex flex-wrap items-center gap-x-2 gap-y-0.5 truncate ${
                              isHighlighted
                                ? 'opacity-85'
                                : darkMode
                                ? 'text-slate-400'
                                : 'text-slate-500'
                            }`}
                            style={isHighlighted ? { color: slotSecondary } : undefined}
                          >
                            {slot.room && (
                              <span className="inline-flex items-center gap-1 truncate max-w-full">
                                <MapPin className="w-3 h-3 shrink-0" />
                                <span className="truncate">{slot.room}</span>
                              </span>
                            )}
                            {slot.notes && (
                              <span className="inline-flex items-center gap-1 truncate max-w-full opacity-90">
                                <StickyNote className="w-3 h-3 shrink-0" />
                                <span className="truncate">{slot.notes}</span>
                              </span>
                            )}
                            {repeatBadge && (
                              <span
                                className="inline-flex items-center gap-1 text-[10px] font-medium shrink-0"
                                style={{ color: slotPrimary }}
                              >
                                <Repeat className="w-2.5 h-2.5 shrink-0" />
                                <span>{repeatBadge}</span>
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRequestDeleteSlot(slot)}
                        className={`p-1 rounded-lg opacity-60 group-hover/item:opacity-100 transition ${
                          isHighlighted
                            ? 'hover:bg-white/10'
                            : darkMode
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                        }`}
                        style={isHighlighted ? { color: slotPrimary } : undefined}
                        title="Remove class block"
                        aria-label="Remove class block"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRequestEditSlot(slot)}
                        className={`p-1 rounded-lg opacity-60 group-hover/item:opacity-100 transition ${
                          isHighlighted
                            ? 'hover:bg-white/10'
                            : darkMode
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                        }`}
                        style={isHighlighted ? { color: slotPrimary } : undefined}
                        title="Edit class block"
                        aria-label="Edit class block"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            });

            if (showLunchBar && lunchInsertIdx === filteredSlots.length) {
              items.push(renderLunchBar());
            }

            return items;
          })()}

          {showSyncedInTimetable && inlineSyncedForSelectedDay.length > 0 && (
            <motion.div
              key={`tt-inline-header-${selectedWeekdayDateKey}`}
              layout="position"
              initial={CARD_ITEM_INITIAL}
              animate={CARD_ITEM_ANIMATE}
              exit={CARD_ITEM_EXIT}
              transition={CARD_ITEM_TRANSITION}
              className="dashboard-item-motion"
            >
              <div className="flex items-center justify-between gap-2 px-1 pt-1">
                <span
                  className={`text-[10px] font-semibold uppercase tracking-wider ${
                    darkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  Calendar preview · {selectedWeekdayDateKey} ({inlineSyncedForSelectedDay.length})
                </span>
                <button
                  type="button"
                  onClick={() => setShowSyncedInTimetable(false)}
                  className={`adaptive-icon-btn text-[10px] font-semibold flex items-center gap-1 px-2 py-0.5 rounded-md transition ${
                    darkMode
                      ? 'text-slate-400 hover:text-white hover:bg-white/10'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                  }`}
                  title="Hide calendar preview"
                  aria-label="Hide calendar preview"
                >
                  <EyeOff className="w-3 h-3 shrink-0" />
                  <span className="adaptive-icon-label">Hide</span>
                </button>
              </div>
            </motion.div>
          )}

          {showSyncedInTimetable && inlineSyncedForSelectedDay.map((item) => {
            const inlineStatus = evaluateCalendarEventStatus(
              {
                date: item.date,
                startTime: item.startTime || undefined,
                endTime: item.endTime || undefined,
                allDay: !item.startTime && !item.endTime,
              },
              now
            );
            const inlineDone = !isSelectedDayPaused && inlineStatus === 'elapsed';
            return (
            <motion.div
              key={`tt-inline-${item.key}`}
              layout="position"
              initial={CARD_ITEM_INITIAL}
              animate={CARD_ITEM_ANIMATE}
              exit={CARD_ITEM_EXIT}
              transition={CARD_ITEM_TRANSITION}
              className="dashboard-item-motion"
            >
              <div
                className={`p-2.5 sm:p-3 rounded-xl border border-dashed transition liquid-glass-tile flex items-center justify-between gap-2 sm:gap-3 ${
                  isSelectedDayPaused ? 'opacity-50' : inlineDone ? 'opacity-60' : ''
                }`}
                style={{ borderColor: `${activePalette.primary}45` }}
              >
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <div className="text-[11px] sm:text-xs font-mono font-semibold tabular-nums shrink-0 w-[68px] sm:w-24">
                    <div
                      style={!inlineDone ? { color: activePalette.primary } : undefined}
                      className={`truncate ${inlineDone ? (darkMode ? 'text-slate-400' : 'text-slate-500') : ''}`}
                    >
                      {item.startTime
                        ? item.endTime
                          ? `${item.startTime}–${item.endTime}`
                          : item.startTime
                        : 'All day'}
                    </div>
                    <div className={`hidden md:block ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                      {item.itemType === 'event' ? 'Event' : 'Task'}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {inlineDone && (
                        <CheckCircle2
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: activePalette.primary }}
                        />
                      )}
                      <p
                        className={`text-xs sm:text-sm font-semibold truncate ${
                          inlineDone
                            ? darkMode
                              ? 'line-through text-slate-400'
                              : 'line-through text-slate-500'
                            : darkMode
                            ? 'text-slate-200'
                            : 'text-slate-800'
                        }`}
                      >
                        {item.title}
                      </p>
                      {inlineDone && (
                        <span
                          className="text-[10px] font-semibold shrink-0 opacity-85"
                          style={{ color: activePalette.primary }}
                        >
                          Done
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-[10px] sm:text-[11px] truncate ${
                        darkMode ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      {item.metaLabel} · {item.date}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => importCandidatesToTimetable([item])}
                  className={`adaptive-icon-btn px-2 py-1 rounded-lg text-[11px] font-semibold border transition shrink-0 flex items-center gap-1 ${
                    darkMode
                      ? 'border-white/15 text-slate-200 hover:bg-white/10'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                  title="Import into weekly timetable"
                  aria-label="Import into weekly timetable"
                >
                  <Download className="w-3 h-3 shrink-0" style={{ color: activePalette.primary }} />
                  <span className="adaptive-icon-label">Import</span>
                </button>
              </div>
            </motion.div>
            );
          })}
        </AnimatePresence>

        <AnimatePresence mode="wait" initial={false}>
        {filteredSlots.length === 0 && inlineSyncedForSelectedDay.length === 0 && (
          <motion.div
            key={`tt-empty-${selectedDay}`}
            initial={{ opacity: 0, y: 6, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -4, filter: 'blur(4px)' }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center justify-center text-center py-6 sm:py-10 px-3"
          >
            <p className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {`No timetable sessions for ${selectedDay} yet.`}
            </p>
          </motion.div>
        )}
        </AnimatePresence>
        </>
        )}
      </div>
    </div>
  );
});
