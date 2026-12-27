import React, { useState, useMemo, useEffect, useRef, useLayoutEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  Pencil,
  RefreshCw,
  UploadCloud,
  CheckCircle2,
  Circle,
  Loader2,
  AlertCircle,
  PanelLeft,
  PanelRight,
  Rows2,
  Grid2x2,
  Bell,
  BellOff,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../../firebase';
import { CalendarEventEntry, ColorPalette, TaskItem } from '../../types';
import { DashboardModal } from './DashboardModal';
import {
  CARD_ITEM_INITIAL,
  CARD_ITEM_ANIMATE,
  CARD_ITEM_EXIT,
  CARD_ITEM_TRANSITION,
} from './cardItemMotion';
import {
  deleteGoogleCalendarEventById,
  extractTimedTasksForCalendar,
  getGoogleCalendarAccessToken,
  markGoogleEventHiddenLocally,
  mergeGoogleAndLocalEvents,
  pullGoogleCalendarEvents,
  pushDashboardItemsToGoogleCalendar,
  reauthorizeGoogleCalendar,
  subscribeGoogleCalendarToken,
} from '../../utils/googleCalendarSync';
import { getBlurTransitionTimings, useBlurTransitionSpeed } from '../../utils/blurTransitionSpeed';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import {
  evaluateCalendarEventStatus,
  evaluateTimedTaskForCalendarStatus,
  toLocalDateKey as toScheduleDateKey,
} from '../../utils/scheduleStatus';

interface CalendarCardProps {
  localEvents: CalendarEventEntry[];
  onChangeLocalEvents: (events: CalendarEventEntry[]) => void;
  tasks?: TaskItem[];
  onToggleTask?: (taskId: string) => void;
  activePalette: ColorPalette;
  darkMode: boolean;
  searchQuery?: string;
  cardTitle?: string;
  onEditTitle?: () => void;
  notificationsEnabled?: boolean;
  onToggleNotifications?: () => void;
}

const GoogleGIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
    />
  </svg>
);

function toDateKey(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const CalendarCard: React.FC<CalendarCardProps> = React.memo(({
  localEvents,
  onChangeLocalEvents,
  tasks = [],
  onToggleTask,
  activePalette,
  darkMode,
  searchQuery = '',
  cardTitle,
  onEditTitle,
  notificationsEnabled = true,
  onToggleNotifications,
}) => {
  const isOnline = useOnlineStatus();
  const [now, setNow] = useState<Date>(() => new Date());
  const todayKey = toScheduleDateKey(now);

  useEffect(() => {
    const syncClock = () => setNow(new Date());
    const interval = window.setInterval(syncClock, 15000);
    window.addEventListener('focus', syncClock);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncClock);
    };
  }, []);

  const [viewMonth, setViewMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [monthDirection, setMonthDirection] = useState<1 | -1>(1);
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [blurTransitionSpeed] = useBlurTransitionSpeed();
  const blurTimings = useMemo(
    () => getBlurTransitionTimings(blurTransitionSpeed),
    [blurTransitionSpeed]
  );
  const monthGridInnerRef = useRef<HTMLDivElement | null>(null);
  const [monthGridHeight, setMonthGridHeight] = useState<number | null>(null);
  const viewMonthKey = `${viewMonth.getFullYear()}-${String(viewMonth.getMonth() + 1).padStart(2, '0')}`;

  const viewMonthRef = useRef(viewMonth);
  viewMonthRef.current = viewMonth;

  const navigateMonth = useCallback((targetMonth: Date) => {
    const normalized = new Date(targetMonth.getFullYear(), targetMonth.getMonth(), 1);
    const prev = viewMonthRef.current;
    const prevIndex = prev.getFullYear() * 12 + prev.getMonth();
    const nextIndex = normalized.getFullYear() * 12 + normalized.getMonth();
    if (prevIndex === nextIndex) return;
    viewMonthRef.current = normalized;
    setMonthDirection(nextIndex > prevIndex ? 1 : -1);
    setViewMonth(normalized);
  }, []);
  const [viewMode, setViewMode] = useState<'compact' | 'legacy' | 'modern-left' | 'modern-right'>(() => {
    try {
      const saved = window.localStorage.getItem('aether_calendar_view_mode_v1');
      if (
        saved === 'compact' ||
        saved === 'legacy' ||
        saved === 'modern-left' ||
        saved === 'modern-right'
      ) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'legacy';
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('aether_calendar_view_mode_v1', viewMode);
    } catch {
      // ignore storage errors
    }
  }, [viewMode]);

  useEffect(() => {
    const onViewModeSync = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      if (
        next === 'compact' ||
        next === 'legacy' ||
        next === 'modern-left' ||
        next === 'modern-right'
      ) {
        setViewMode(next);
      }
    };
    window.addEventListener('aether-calendar-view-mode-changed', onViewModeSync);
    return () => window.removeEventListener('aether-calendar-view-mode-changed', onViewModeSync);
  }, []);

  const [showAddForm, setShowAddForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEventEntry | null>(null);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftDate, setDraftDate] = useState<string>(todayKey);
  const [draftTime, setDraftTime] = useState('');
  const [draftEndTime, setDraftEndTime] = useState('');
  const [draftAllDay, setDraftAllDay] = useState(false);
  const [draftLocation, setDraftLocation] = useState('');

  // Google Calendar sync state
  const [calendarToken, setCalendarToken] = useState<string | null>(() =>
    getGoogleCalendarAccessToken()
  );
  const [isFirebaseGoogleUser, setIsFirebaseGoogleUser] = useState<boolean>(() =>
    Boolean(auth.currentUser && !auth.currentUser.isAnonymous)
  );
  const [isSyncingCalendar, setIsSyncingCalendar] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Explicit user confirmation modals before mutating Google Calendar
  const [showPushConfirm, setShowPushConfirm] = useState(false);
  const [pendingDeleteGoogleEvent, setPendingDeleteGoogleEvent] =
    useState<CalendarEventEntry | null>(null);
  const [isDeletingRemote, setIsDeletingRemote] = useState(false);

  useEffect(() => {
    setCalendarToken(getGoogleCalendarAccessToken());
    const unsubToken = subscribeGoogleCalendarToken((token) => {
      setCalendarToken(token);
    });
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setIsFirebaseGoogleUser(Boolean(user && !user.isAnonymous));
    });
    return () => {
      unsubToken();
      unsubAuth();
    };
  }, []);

  const closeEventModal = () => {
    setShowAddForm(false);
    setEditingEvent(null);
    setDraftTitle('');
    setDraftTime('');
    setDraftEndTime('');
    setDraftLocation('');
  };

  const openAddEvent = () => {
    setEditingEvent(null);
    setDraftTitle('');
    setDraftDate(selectedDate);
    setDraftTime('');
    setDraftEndTime('');
    setDraftAllDay(false);
    setDraftLocation('');
    setShowAddForm(true);
  };

  const openEditEvent = (ev: CalendarEventEntry) => {
    setEditingEvent(ev);
    setDraftTitle(ev.title);
    setDraftDate(ev.date);
    setDraftTime(ev.startTime || '');
    setDraftEndTime(ev.endTime || '');
    setDraftAllDay(Boolean(ev.allDay));
    setDraftLocation(ev.location || '');
    setShowAddForm(true);
  };

  const focusMonthForDateKey = (dateKey: string) => {
    const parts = dateKey.split('-').map(Number);
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      navigateMonth(new Date(parts[0], parts[1] - 1, 1));
    }
  };

  const handleEventSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim()) return;
    const targetDate = draftDate || selectedDate;

    const draftPayload = {
      title: draftTitle.trim(),
      date: targetDate,
      startTime: draftAllDay ? undefined : draftTime.trim() || undefined,
      endTime: draftAllDay ? undefined : draftEndTime.trim() || undefined,
      allDay: draftAllDay,
      location: draftLocation.trim() || undefined,
    };

    if (editingEvent) {
      onChangeLocalEvents(
        localEvents.map((item) =>
          item.id === editingEvent.id
            ? {
                ...item,
                ...draftPayload,
              }
            : item
        )
      );
      setSelectedDate(targetDate);
      focusMonthForDateKey(targetDate);
      closeEventModal();
      return;
    }

    const newLocal: CalendarEventEntry = {
      id: `loc-cal-${Date.now()}`,
      ...draftPayload,
      source: 'local',
    };
    onChangeLocalEvents([...localEvents, newLocal]);
    setSelectedDate(targetDate);
    focusMonthForDateKey(targetDate);
    closeEventModal();
  };

  const handleDeleteEvent = (ev: CalendarEventEntry) => {
    if (ev.source === 'google' && ev.googleEventId) {
      setPendingDeleteGoogleEvent(ev);
      return;
    }
    onChangeLocalEvents(localEvents.filter((item) => item.id !== ev.id));
  };

  const handleConfirmDeleteRemoteEvent = async (removeLocalOnly: boolean) => {
    if (!pendingDeleteGoogleEvent) return;
    const target = pendingDeleteGoogleEvent;

    if (removeLocalOnly || !target.googleEventId) {
      if (target.googleEventId) {
        markGoogleEventHiddenLocally(target.googleEventId);
      }
      onChangeLocalEvents(localEvents.filter((item) => item.id !== target.id));
      setPendingDeleteGoogleEvent(null);
      return;
    }

    setSyncError(null);
    setIsDeletingRemote(true);
    try {
      const token = calendarToken || (await reauthorizeGoogleCalendar());
      await deleteGoogleCalendarEventById(token, target.googleEventId);
      markGoogleEventHiddenLocally(target.googleEventId);
      onChangeLocalEvents(localEvents.filter((item) => item.id !== target.id));
      setSyncMessage(`Removed "${target.title}" from Google Calendar.`);
      setPendingDeleteGoogleEvent(null);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to delete Google Calendar event.');
    } finally {
      setIsDeletingRemote(false);
    }
  };

  const handlePullFromGoogle = async () => {
    if (!isOnline) {
      setSyncError('Offline — syncing with Google Calendar requires an internet connection.');
      return;
    }
    setSyncError(null);
    setSyncMessage(null);
    setIsSyncingCalendar(true);
    try {
      const token = calendarToken || (await reauthorizeGoogleCalendar());
      const pulled = await pullGoogleCalendarEvents(token);
      onChangeLocalEvents(mergeGoogleAndLocalEvents(localEvents, pulled));
      setSyncMessage(
        `Synced ${pulled.length} Google Calendar ${pulled.length === 1 ? 'event' : 'events'}.`
      );
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Google Calendar sync failed.');
    } finally {
      setIsSyncingCalendar(false);
    }
  };

  const localDraftEvents = useMemo(
    () => localEvents.filter((ev) => ev.source !== 'google'),
    [localEvents]
  );

  const timedTasksForSync = useMemo(
    () => extractTimedTasksForCalendar(tasks).filter((t) => !t.task.completed),
    [tasks]
  );

  const handleConfirmPushToGoogle = async () => {
    if (!isOnline) {
      setShowPushConfirm(false);
      setSyncError('Offline — pushing events to Google Calendar requires an internet connection.');
      return;
    }
    setShowPushConfirm(false);
    setSyncError(null);
    setSyncMessage(null);
    setIsSyncingCalendar(true);

    try {
      const token = calendarToken || (await reauthorizeGoogleCalendar());
      const { created, updated, mappedGoogleIds } = await pushDashboardItemsToGoogleCalendar({
        accessToken: token,
        localEvents,
        tasks,
      });

      const updatedLocal = localEvents.map((ev) => {
        const mappedId = mappedGoogleIds.get(ev.id);
        return mappedId ? { ...ev, googleEventId: mappedId } : ev;
      });
      const pulled = await pullGoogleCalendarEvents(token);
      onChangeLocalEvents(mergeGoogleAndLocalEvents(updatedLocal, pulled));

      setSyncMessage(
        `Synced to Google Calendar (${created} added, ${updated} updated).`
      );
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to push items to Google Calendar.');
    } finally {
      setIsSyncingCalendar(false);
    }
  };

  const visibleEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return localEvents.filter((ev) =>
      !q
        ? true
        : ev.title.toLowerCase().includes(q) ||
          (ev.location || '').toLowerCase().includes(q)
    );
  }, [localEvents, searchQuery]);

  const visibleTimedTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return extractTimedTasksForCalendar(tasks).filter(({ task }) =>
      !q
        ? true
        : task.title.toLowerCase().includes(q) ||
          task.category.toLowerCase().includes(q)
    );
  }, [tasks, searchQuery]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEventEntry[]> = {};
    for (const ev of visibleEvents) {
      if (!map[ev.date]) map[ev.date] = [];
      map[ev.date].push(ev);
    }
    return map;
  }, [visibleEvents]);

  const tasksByDate = useMemo(() => {
    const map: Record<string, Array<{ task: TaskItem; date: string; startTime: string }>> = {};
    for (const item of visibleTimedTasks) {
      if (!map[item.date]) map[item.date] = [];
      map[item.date].push(item);
    }
    return map;
  }, [visibleTimedTasks]);

  const monthCells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateKey: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ dateKey: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        dateKey: `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        dayNum: d,
      });
    }
    return cells;
  }, [viewMonth]);

  const monthRowCount = Math.max(4, Math.ceil(monthCells.length / 7));

  useLayoutEffect(() => {
    if (viewMode === 'modern-left' || viewMode === 'modern-right') {
      setMonthGridHeight(null);
      return;
    }
    const node = monthGridInnerRef.current;
    if (!node) return;
    const syncHeight = () => {
      const next = Math.ceil(node.offsetHeight);
      if (next > 0) {
        setMonthGridHeight((prev) => (prev !== null && Math.abs(prev - next) <= 1 ? prev : next));
      }
    };
    syncHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncHeight);
    ro.observe(node);
    return () => ro.disconnect();
  }, [viewMonthKey, viewMode]);

  const selectedDayEvents = eventsByDate[selectedDate] || [];
  const selectedDayTasks = tasksByDate[selectedDate] || [];
  const googleEventCount = localEvents.filter((ev) => ev.source === 'google').length;

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      {/* Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <CalendarIcon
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
                  className={`text-base font-bold truncate ${
                    darkMode ? 'text-slate-100' : 'text-slate-900'
                  }`}
                >
                  {cardTitle || 'Calendar'}
                </h3>
              </button>
            ) : (
              <h3
                className={`text-base font-bold truncate ${
                  darkMode ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                {cardTitle || 'Calendar'}
              </h3>
            )}
          </div>
          <p className={`text-xs truncate tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {selectedDayEvents.length}{' '}
            {selectedDate === todayKey ? 'today' : 'on day'}
            {localEvents.length !== selectedDayEvents.length
              ? ` · ${localEvents.length} synced`
              : ''}
            {visibleTimedTasks.length > 0
              ? ` · ${visibleTimedTasks.length} timed ${
                  visibleTimedTasks.length === 1 ? 'task' : 'tasks'
                }`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
          {/* 4-Mode View Switcher: Compact, Legacy, Modern (Cal Left), Modern (Cal Right) */}
          <div
            className={`inline-flex items-center p-0.5 rounded-xl border ${
              darkMode ? 'bg-slate-900/50 border-white/12' : 'bg-white/75 border-slate-200'
            }`}
            role="group"
            aria-label="Calendar layout view"
          >
            {(
              [
                { id: 'compact', label: 'Compact Calendar', Icon: Grid2x2 },
                { id: 'legacy', label: 'Legacy Stacked View', Icon: Rows2 },
                { id: 'modern-left', label: 'Modern: Calendar Left · Agenda Right', Icon: PanelLeft },
                { id: 'modern-right', label: 'Modern: Agenda Left · Calendar Right', Icon: PanelRight },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = viewMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewMode(id)}
                  title={label}
                  aria-label={label}
                  aria-pressed={active}
                  style={
                    active
                      ? {
                          backgroundColor: `${activePalette.primary}28`,
                          color: darkMode ? '#ffffff' : activePalette.primary,
                        }
                      : undefined
                  }
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    active
                      ? 'font-bold shadow-xs'
                      : darkMode
                      ? 'text-slate-400 hover:text-white hover:bg-white/5'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon
                    className="w-3.5 h-3.5"
                    style={active ? { color: activePalette.primary } : undefined}
                  />
                </button>
              );
            })}
          </div>

          {isFirebaseGoogleUser && (
            <>
              <button
                type="button"
                onClick={handlePullFromGoogle}
                disabled={isSyncingCalendar || !isOnline}
                className={`adaptive-icon-btn-wide px-2 py-1.5 rounded-xl text-[11px] font-semibold border flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  darkMode
                    ? 'bg-slate-900/40 border-white/15 text-slate-200 hover:bg-white/10'
                    : 'bg-white/75 border-slate-300 text-slate-800 hover:bg-white'
                }`}
                title={
                  !isOnline
                    ? 'Offline — Google Calendar sync requires an internet connection'
                    : 'Refresh events from Google Calendar'
                }
                aria-label="Refresh events from Google Calendar"
              >
                {isSyncingCalendar ? (
                  <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" style={{ color: activePalette.primary }} />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                )}
                <span className="adaptive-icon-label-wide">{calendarToken || googleEventCount > 0 ? 'Google Synced' : 'Sync'}</span>
              </button>

              {(localDraftEvents.length > 0 || timedTasksForSync.length > 0) && (
                <button
                  type="button"
                  onClick={() => isOnline && setShowPushConfirm(true)}
                  disabled={isSyncingCalendar || !isOnline}
                  className={`adaptive-icon-btn-wide px-2 py-1.5 rounded-xl text-[11px] font-semibold border flex items-center gap-1 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    darkMode
                      ? 'bg-slate-900/40 border-white/15 text-slate-200 hover:bg-white/10'
                      : 'bg-white/75 border-slate-300 text-slate-800 hover:bg-white'
                  }`}
                  title={
                    !isOnline
                      ? 'Offline — pushing to Google Calendar requires an internet connection'
                      : 'Push dashboard events and timed tasks to Google Calendar'
                  }
                  aria-label="Push to Google Calendar"
                >
                  <UploadCloud className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                  <span className="adaptive-icon-label-wide">Push</span>
                </button>
              )}
            </>
          )}

          {onToggleNotifications && (
            <button
              type="button"
              onClick={onToggleNotifications}
              className={`w-8 h-8 rounded-xl text-xs font-semibold border flex items-center justify-center transition cursor-pointer shrink-0 active:scale-95 ${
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
                  ? 'Notifications ON for this calendar — click to mute'
                  : 'Notifications OFF for this calendar — click to enable'
              }
              aria-label={
                notificationsEnabled
                  ? 'Turn off notifications for this calendar card'
                  : 'Turn on notifications for this calendar card'
              }
              aria-pressed={notificationsEnabled}
            >
              {notificationsEnabled ? (
                <Bell className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <BellOff className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={openAddEvent}
            style={{
              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
            }}
            className="w-8 h-8 rounded-xl text-slate-950 flex items-center justify-center font-bold shadow-md hover:scale-105 active:scale-95 transition shrink-0"
            title="Add calendar event"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
          </button>
        </div>
      </div>

      {syncError && (
        <div className="px-3 py-1.5 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 text-[11px] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{syncError}</span>
          </div>
          <button type="button" onClick={() => setSyncError(null)} aria-label="Dismiss sync error">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {syncMessage && (
        <div
          className="px-3 py-1.5 rounded-xl border text-[11px] flex items-center justify-between gap-2 shrink-0"
          style={{
            borderColor: `${activePalette.primary}45`,
            backgroundColor: `${activePalette.primary}15`,
            color: activePalette.primary,
          }}
        >
          <span className="truncate">{syncMessage}</span>
          <button type="button" onClick={() => setSyncMessage(null)} aria-label="Dismiss sync message">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Calendar + Agenda Layout Engine (4 Modes: Compact, Legacy, Modern-Left, Modern-Right) */}
      {(() => {
        const isModernSplit = viewMode === 'modern-left' || viewMode === 'modern-right';
        const isCompactGrid = viewMode === 'compact' || isModernSplit;

        const calendarGridBlock = (
          <div
            className={`flex flex-col ${
              isModernSplit
                ? 'gap-2.5 flex-1 min-h-0 h-full'
                : isCompactGrid
                ? 'gap-2 shrink-0'
                : 'gap-2.5 shrink-0'
            }`}
          >
            {/* Month Controls */}
            <div className="flex items-center justify-between gap-2 px-0.5 shrink-0">
              <div className="relative overflow-hidden min-w-0 flex-1 py-0.5">
                <AnimatePresence mode="popLayout" initial={false} custom={monthDirection}>
                  <motion.span
                    key={viewMonthKey}
                    custom={monthDirection}
                    variants={{
                      enter: (dir: number) => ({
                        opacity: 0,
                        x: dir * 12,
                        filter: 'blur(6px)',
                      }),
                      center: {
                        opacity: 1,
                        x: 0,
                        filter: 'blur(0px)',
                        transitionEnd: { filter: 'none' },
                      },
                      exit: (dir: number) => ({
                        opacity: 0,
                        x: dir * -12,
                        filter: 'blur(6px)',
                      }),
                    }}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{
                      duration: Math.max(0.18, blurTimings.inSec * 0.56),
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    style={{ willChange: 'opacity, transform, filter' }}
                    className={`block whitespace-nowrap truncate ${
                      viewMode === 'compact' ? 'text-[13px]' : 'text-sm'
                    } font-bold tracking-tight ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}
                  >
                    {viewMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
                  </motion.span>
                </AnimatePresence>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    navigateMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))
                  }
                  className={`p-1 rounded-lg border transition active:scale-90 cursor-pointer ${
                    darkMode
                      ? 'border-white/10 text-slate-300 hover:bg-white/10'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const liveNow = new Date();
                    const liveKey = toDateKey(liveNow);
                    setNow(liveNow);
                    navigateMonth(new Date(liveNow.getFullYear(), liveNow.getMonth(), 1));
                    setSelectedDate(liveKey);
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition active:scale-95 cursor-pointer ${
                    darkMode
                      ? 'border-white/10 text-slate-300 hover:bg-white/10'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigateMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))
                  }
                  className={`p-1 rounded-lg border transition active:scale-90 cursor-pointer ${
                    darkMode
                      ? 'border-white/10 text-slate-300 hover:bg-white/10'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                  aria-label="Next month"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Weekday Header + Blurred Month Grid */}
            <div className={`flex flex-col ${isModernSplit ? 'flex-1 min-h-0' : 'shrink-0'}`}>
              <div
                className={`grid grid-cols-7 ${
                  isModernSplit ? 'gap-1 sm:gap-1.5' : isCompactGrid ? 'gap-0.5' : 'gap-1'
                } text-center shrink-0`}
              >
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((wd, idx) => (
                  <div
                    key={idx}
                    className={`${
                      isModernSplit ? 'text-[11px] pb-1.5' : 'text-[10px] pb-1'
                    } font-semibold ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}
                  >
                    {wd}
                  </div>
                ))}
              </div>

              <motion.div
                initial={false}
                animate={
                  !isModernSplit && monthGridHeight !== null
                    ? { height: monthGridHeight }
                    : undefined
                }
                transition={{
                  height: {
                    type: 'spring',
                    stiffness: 320,
                    damping: 32,
                    mass: 0.78,
                  },
                }}
                className={`relative overflow-hidden -mx-1 px-1 -my-0.5 py-0.5 ${
                  isModernSplit ? 'flex-1 min-h-0 flex flex-col' : ''
                }`}
              >
                <div
                  ref={monthGridInnerRef}
                  className={`relative ${isModernSplit ? 'flex-1 min-h-0 flex flex-col' : ''}`}
                >
                  <AnimatePresence mode="popLayout" initial={false} custom={monthDirection}>
                    <motion.div
                      key={viewMonthKey}
                      custom={monthDirection}
                      variants={{
                        enter: (dir: number) => ({
                          opacity: 0,
                          x: dir * 16,
                          scale: 0.985,
                          filter: 'blur(9px)',
                        }),
                        center: {
                          opacity: 1,
                          x: 0,
                          scale: 1,
                          filter: 'blur(0px)',
                          transitionEnd: { filter: 'none' },
                        },
                        exit: (dir: number) => ({
                          opacity: 0,
                          x: dir * -16,
                          scale: 0.985,
                          filter: 'blur(9px)',
                          pointerEvents: 'none',
                        }),
                      }}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={{
                        duration: Math.max(0.2, blurTimings.inSec * 0.62),
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      style={{
                        willChange: 'opacity, transform, filter',
                        ...(isModernSplit
                          ? { gridTemplateRows: `repeat(${monthRowCount}, minmax(26px, 1fr))` }
                          : {}),
                      }}
                      className={`grid grid-cols-7 ${
                        isModernSplit
                          ? 'gap-1 sm:gap-1.5 flex-1 min-h-0 h-full'
                          : isCompactGrid
                          ? 'gap-0.5'
                          : 'gap-1'
                      } text-center w-full`}
                    >
                      {monthCells.map((cell, idx) => {
                        if (!cell.dateKey || !cell.dayNum) {
                          return (
                            <div
                              key={`empty-${idx}`}
                              className={isModernSplit ? 'h-full min-h-[26px]' : 'h-8'}
                            />
                          );
                        }
                        const isSelected = cell.dateKey === selectedDate;
                        const isToday = cell.dateKey === todayKey;
                        const dayEventCount = (eventsByDate[cell.dateKey] || []).length;
                        const dayTaskCount = (tasksByDate[cell.dateKey] || []).length;
                        const hasAnyItem = dayEventCount + dayTaskCount > 0;

                        return (
                          <button
                            key={cell.dateKey}
                            type="button"
                            onClick={() => setSelectedDate(cell.dateKey!)}
                            className={`relative ${
                              isModernSplit
                                ? 'h-full min-h-[26px] rounded-xl text-[13px]'
                                : isCompactGrid
                                ? 'h-8 rounded-xl text-xs'
                                : 'h-8 rounded-lg text-xs'
                            } font-mono tabular-nums flex flex-col items-center justify-center transition border cursor-pointer ${
                              isSelected
                                ? 'text-slate-950 font-bold border-transparent shadow-sm'
                                : isToday
                                ? darkMode
                                  ? 'font-bold bg-white/10 border-white/15 text-white'
                                  : 'font-bold bg-slate-900/10 border-slate-300 text-slate-900'
                                : darkMode
                                ? 'border-transparent text-slate-300 hover:bg-white/10'
                                : 'border-transparent text-slate-700 hover:bg-slate-200/60'
                            }`}
                            style={
                              isSelected
                                ? {
                                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                  }
                                : isToday && !isCompactGrid
                                ? { color: activePalette.primary }
                                : {}
                            }
                          >
                            <span className="leading-none">{cell.dayNum}</span>
                            {hasAnyItem && (
                              <span
                                className={`flex items-center ${
                                  isModernSplit ? 'gap-1 mt-1.5' : 'gap-0.5 mt-1'
                                }`}
                              >
                                {dayEventCount > 0 && (
                                  <span
                                    className={`${
                                      isModernSplit ? 'w-1.5 h-1.5' : 'w-1 h-1'
                                    } rounded-full`}
                                    style={{
                                      backgroundColor: isSelected ? '#020617' : activePalette.primary,
                                    }}
                                  />
                                )}
                                {dayTaskCount > 0 && (
                                  <span
                                    className={`${
                                      isModernSplit ? 'w-1.5 h-1.5' : 'w-1 h-1'
                                    } rounded-full`}
                                    style={{
                                      backgroundColor: isSelected ? '#020617' : activePalette.accent,
                                    }}
                                  />
                                )}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </motion.div>
            </div>
          </div>
        );

        const agendaListBlock = (
          <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
            {isModernSplit && (
              <div
                className={`flex items-center justify-between px-1 pb-1 border-b shrink-0 ${
                  darkMode ? 'border-white/10' : 'border-slate-200/80'
                }`}
              >
                <span
                  className={`text-[11px] font-bold uppercase tracking-wider truncate ${
                    darkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  {selectedDate === todayKey ? 'Today · Agenda' : selectedDate}
                </span>
                <span
                  className="text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded-md"
                  style={{
                    backgroundColor: `${activePalette.primary}20`,
                    color: activePalette.primary,
                  }}
                >
                  {selectedDayEvents.length + selectedDayTasks.length}
                </span>
              </div>
            )}

            <div data-dashboard-scroll="true" className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1.5 relative pr-1">
              <AnimatePresence mode="popLayout" initial={false}>
                {selectedDayEvents.map((ev) => {
                  const evStatus = evaluateCalendarEventStatus(ev, now);
                  const evDone = evStatus === 'elapsed';
                  const evLive = evStatus === 'live';
                  return (
                  <motion.div
                    key={ev.id}
                    layout="position"
                    initial={CARD_ITEM_INITIAL}
                    animate={CARD_ITEM_ANIMATE}
                    exit={CARD_ITEM_EXIT}
                    transition={CARD_ITEM_TRANSITION}
                    className="dashboard-item-motion"
                  >
                    <div
                      className={`group/item p-2.5 rounded-xl border transition liquid-glass-tile flex items-center justify-between gap-2 ${
                        evDone ? 'opacity-60' : ''
                      }`}
                      style={evLive ? { borderColor: activePalette.primary } : undefined}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {evDone && (
                          <CheckCircle2
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: activePalette.primary }}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {ev.source === 'google' && (
                              <GoogleGIcon className="w-3 h-3 shrink-0" />
                            )}
                            <span
                              className={`text-xs font-semibold truncate ${
                                evDone ? 'line-through' : ''
                              }`}
                            >
                              {ev.title}
                            </span>
                            {evLive && (
                              <span
                                className="text-[10px] font-bold shrink-0"
                                style={{ color: activePalette.primary }}
                              >
                                Now
                              </span>
                            )}
                            {evDone && (
                              <span
                                className={`text-[10px] font-semibold shrink-0 ${
                                  darkMode ? 'text-slate-400' : 'text-slate-500'
                                }`}
                              >
                                Done
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-[11px] tabular-nums flex items-center gap-1.5 ${
                              darkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            <span>
                              {ev.allDay
                                ? 'All day'
                                : ev.startTime
                                ? `${ev.startTime}${ev.endTime ? `–${ev.endTime}` : ''}`
                                : ev.endTime
                                ? `Until ${ev.endTime}`
                                : 'No time set'}
                            </span>
                            {ev.location && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate max-w-[140px]">{ev.location}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDeleteEvent(ev)}
                          className={`p-1 rounded-lg opacity-60 group-hover/item:opacity-100 transition ${
                            darkMode
                              ? 'text-slate-400 hover:text-white hover:bg-white/10'
                              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                          }`}
                          title="Remove event"
                          aria-label="Remove event"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditEvent(ev)}
                          className={`p-1 rounded-lg opacity-60 group-hover/item:opacity-100 transition ${
                            darkMode
                              ? 'text-slate-400 hover:text-white hover:bg-white/10'
                              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                          }`}
                          title="Edit event"
                          aria-label="Edit event"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                  );
                })}

                {selectedDayTasks.map(({ task, date, startTime }) => {
                  const timedTaskStatus = evaluateTimedTaskForCalendarStatus(date, startTime, now);
                  const isDone = task.completed || timedTaskStatus === 'elapsed';
                  const isLive = !task.completed && timedTaskStatus === 'live';
                  return (
                  <motion.div
                    key={`cal-task-${task.id}`}
                    layout="position"
                    initial={CARD_ITEM_INITIAL}
                    animate={CARD_ITEM_ANIMATE}
                    exit={CARD_ITEM_EXIT}
                    transition={CARD_ITEM_TRANSITION}
                    className="dashboard-item-motion"
                  >
                    <div
                      onClick={() => onToggleTask?.(task.id)}
                      className={`p-2.5 rounded-xl border transition liquid-glass-tile flex items-center justify-between gap-2 ${
                        onToggleTask ? 'cursor-pointer' : ''
                      } ${isDone ? 'opacity-60' : ''}`}
                      style={{
                        borderColor: isLive ? activePalette.primary : `${activePalette.accent}35`,
                      }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isDone ? (
                          <CheckCircle2
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: activePalette.primary }}
                          />
                        ) : (
                          <Circle
                            className={`w-3.5 h-3.5 shrink-0 ${
                              darkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-xs font-semibold truncate ${
                                isDone ? 'line-through' : ''
                              }`}
                            >
                              {task.title}
                            </span>
                            {isLive && (
                              <span
                                className="text-[10px] font-bold shrink-0"
                                style={{ color: activePalette.primary }}
                              >
                                Now
                              </span>
                            )}
                            {isDone && (
                              <span
                                className={`text-[10px] font-semibold shrink-0 ${
                                  darkMode ? 'text-slate-400' : 'text-slate-500'
                                }`}
                              >
                                Done
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-[11px] tabular-nums flex items-center gap-1.5 ${
                              darkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            <span>{startTime}</span>
                            <span aria-hidden="true">·</span>
                            <span style={!isDone ? { color: activePalette.primary } : undefined}>
                              Task · {task.category}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                  );
                })}
              </AnimatePresence>

              {selectedDayEvents.length === 0 && selectedDayTasks.length === 0 && (
                <div className="text-center py-4 text-xs text-slate-500">
                  No events or timed tasks on {selectedDate}.
                </div>
              )}
            </div>
          </div>
        );

        if (viewMode === 'compact') {
          return (
            <div className="flex flex-col gap-2 flex-1 min-h-0 justify-between">
              {calendarGridBlock}
              {(selectedDayEvents.length > 0 || selectedDayTasks.length > 0) && (
                <button
                  type="button"
                  onClick={() => setViewMode('modern-left')}
                  className={`mt-auto px-2.5 py-1.5 rounded-xl border text-[11px] flex items-center justify-between gap-2 transition cursor-pointer ${
                    darkMode
                      ? 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                      : 'bg-slate-100/80 border-slate-200 text-slate-700 hover:bg-slate-200/70'
                  }`}
                  title="Switch to Modern Split view to see full agenda"
                >
                  <span className="truncate font-medium">
                    {selectedDayEvents[0]?.title || selectedDayTasks[0]?.task.title}
                  </span>
                  <span
                    className="shrink-0 font-mono text-[10px] font-bold"
                    style={{ color: activePalette.primary }}
                  >
                    {selectedDayEvents.length + selectedDayTasks.length}{' '}
                    {selectedDayEvents.length + selectedDayTasks.length === 1 ? 'item' : 'items'}
                  </span>
                </button>
              )}
            </div>
          );
        }

        if (viewMode === 'modern-left') {
          return (
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[minmax(215px,0.95fr)_minmax(0,1.05fr)] gap-3 items-stretch">
              <div
                className={`p-3 sm:p-3.5 rounded-2xl border flex flex-col min-h-0 overflow-hidden ${
                  darkMode ? 'bg-slate-950/35 border-white/10' : 'bg-white/50 border-slate-200/80'
                }`}
              >
                {calendarGridBlock}
              </div>
              {agendaListBlock}
            </div>
          );
        }

        if (viewMode === 'modern-right') {
          return (
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[minmax(0,1.05fr)_minmax(215px,0.95fr)] gap-3 items-stretch">
              {agendaListBlock}
              <div
                className={`p-3 sm:p-3.5 rounded-2xl border flex flex-col min-h-0 overflow-hidden ${
                  darkMode ? 'bg-slate-950/35 border-white/10' : 'bg-white/50 border-slate-200/80'
                }`}
              >
                {calendarGridBlock}
              </div>
            </div>
          );
        }

        // Default: Legacy vertical stacked view
        return (
          <>
            {calendarGridBlock}
            {agendaListBlock}
          </>
        );
      })()}

      {/* Add / Edit Event Modal */}
      <DashboardModal
        isOpen={showAddForm}
        onClose={closeEventModal}
        title={
          editingEvent
            ? `Edit Event · ${draftDate || selectedDate}`
            : `New Event · ${draftDate || selectedDate}`
        }
        subtitle={
          editingEvent
            ? 'Update details for this calendar event.'
            : 'Add a calendar event for the selected date.'
        }
        icon={
          editingEvent ? (
            <Pencil className="w-4 h-4" style={{ color: activePalette.primary }} />
          ) : (
            <CalendarIcon className="w-4 h-4" style={{ color: activePalette.primary }} />
          )
        }
        activePalette={activePalette}
        darkMode={darkMode}
      >
        <form onSubmit={handleEventSubmit} className="space-y-3.5">
          <div className="flex items-center justify-between text-xs">
            <label
              className={`font-medium ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}
            >
              Event Title
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={draftAllDay}
                onChange={(e) => setDraftAllDay(e.target.checked)}
              />
              <span>All day</span>
            </label>
          </div>

          <input
            type="text"
            required
            autoFocus
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder="e.g. Linear Algebra Review Session"
            className={`w-full px-3 py-2 rounded-xl text-sm border focus:outline-none ${
              darkMode
                ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
            }`}
            style={{ borderColor: `${activePalette.primary}40` }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                className={`block text-xs font-medium mb-1 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Date
              </label>
              <input
                type="date"
                required
                value={draftDate}
                onChange={(e) => setDraftDate(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none ${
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
                Location
              </label>
              <input
                type="text"
                value={draftLocation}
                onChange={(e) => setDraftLocation(e.target.value)}
                placeholder="Optional"
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none ${
                  darkMode
                    ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>
          </div>

          {!draftAllDay && (
            <div className="grid grid-cols-2 gap-3">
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
                  value={draftTime}
                  onChange={(e) => setDraftTime(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none ${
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
                  value={draftEndTime}
                  onChange={(e) => setDraftEndTime(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none ${
                    darkMode
                      ? 'bg-slate-950 border-white/10 text-slate-100'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeEventModal}
              className={`px-4 py-2 rounded-xl text-xs transition ${
                darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 shadow hover:opacity-90 transition"
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
              }}
            >
              {editingEvent ? 'Save Changes' : 'Add Event'}
            </button>
          </div>
        </form>
      </DashboardModal>

      {/* Push to Google Calendar Confirmation Modal */}
      <DashboardModal
        isOpen={showPushConfirm}
        onClose={() => setShowPushConfirm(false)}
        title="Sync Tasks & Events to Google Calendar"
        subtitle="Review items that will be added or updated in your primary Google Calendar."
        icon={<UploadCloud className="w-4 h-4" style={{ color: activePalette.primary }} />}
        activePalette={activePalette}
        darkMode={darkMode}
      >
        <div className="space-y-3 text-xs">
          <div
            className={`p-3 rounded-xl border space-y-1.5 ${
              darkMode ? 'bg-slate-950/60 border-white/10 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            <p className="font-semibold">
              {localDraftEvents.length} dashboard {localDraftEvents.length === 1 ? 'event' : 'events'} &{' '}
              {timedTasksForSync.length} timed {timedTasksForSync.length === 1 ? 'task' : 'tasks'} ready to sync:
            </p>
            <ul className="space-y-1 max-h-40 overflow-y-auto pl-1">
              {localDraftEvents.slice(0, 5).map((ev) => (
                <li key={ev.id} className="truncate">
                  • Event: {ev.title} ({ev.date})
                </li>
              ))}
              {timedTasksForSync.slice(0, 5).map(({ task, date, startTime }) => (
                <li key={task.id} className="truncate">
                  • Task: {task.title} ({date} at {startTime})
                </li>
              ))}
              {localDraftEvents.length + timedTasksForSync.length > 10 && (
                <li className="opacity-70">
                  + {localDraftEvents.length + timedTasksForSync.length - 10} more items
                </li>
              )}
            </ul>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowPushConfirm(false)}
              className={`px-4 py-2 rounded-xl text-xs transition ${
                darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmPushToGoogle}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 shadow hover:opacity-90 transition"
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
              }}
            >
              Confirm Sync
            </button>
          </div>
        </div>
      </DashboardModal>

      {/* Delete Google Calendar Event Confirmation Modal */}
      <DashboardModal
        isOpen={Boolean(pendingDeleteGoogleEvent)}
        onClose={() => !isDeletingRemote && setPendingDeleteGoogleEvent(null)}
        title="Delete Google Calendar Event"
        subtitle="Confirm whether to delete this synced event from your Google Calendar."
        icon={<CalendarIcon className="w-4 h-4" style={{ color: activePalette.primary }} />}
        activePalette={activePalette}
        darkMode={darkMode}
      >
        {pendingDeleteGoogleEvent && (
          <div className="space-y-3 text-xs">
            <div
              className={`p-3 rounded-xl border ${
                darkMode ? 'bg-slate-950/60 border-white/10 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <p className="font-semibold">{pendingDeleteGoogleEvent.title}</p>
              <p className="opacity-75 mt-0.5">{pendingDeleteGoogleEvent.date}</p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDeletingRemote}
                onClick={() => setPendingDeleteGoogleEvent(null)}
                className={`px-3 py-2 rounded-xl text-xs transition ${
                  darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingRemote}
                onClick={() => handleConfirmDeleteRemoteEvent(true)}
                className={`px-3 py-2 rounded-xl text-xs border transition ${
                  darkMode
                    ? 'border-white/15 text-slate-200 hover:bg-white/10'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                Hide Locally
              </button>
              <button
                type="button"
                disabled={isDeletingRemote}
                onClick={() => handleConfirmDeleteRemoteEvent(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 shadow hover:opacity-90 transition flex items-center gap-1.5"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                }}
              >
                {isDeletingRemote && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete from Google</span>
              </button>
            </div>
          </div>
        )}
      </DashboardModal>

    </div>
  );
});
