import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlarmClock,
  ArrowLeft,
  BellRing,
  Check,
  ChevronRight,
  Flag,
  Globe,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Timer,
  Trash2,
  Watch,
  X,
} from 'lucide-react';
import { ColorPalette, EclipseReminder } from '../types';
import {
  EclipseClockAlarm,
  EclipseClockPreferences,
  EclipseClockState,
  EclipseClockTab,
  EclipseClockTimer,
  formatAlarmTimeLabel,
  getStopwatchElapsedMs,
  getSystemTimeZone,
  getTimerRemainingMs,
  resolveEffectiveTimeZone,
} from '../utils/eclipseClock';
import { formatReminderCountdown } from '../utils/eclipseReminders';
import {
  NOTIFICATION_PERMISSION_CHANGE_EVENT,
  getSystemNotificationPermission,
  requestSystemNotificationPermission,
} from '../utils/systemNotifications';
import { EclipseCircularClockPopup } from './EclipseCircularClockPopup';
import { EclipseRadialClockDial } from './EclipseRadialClockDial';
import { EclipseRemindersPanel } from './EclipseRemindersPanel';

export type EclipseClockSubView = 'hub' | EclipseClockTab | 'reminders';

interface EclipseClockStudioProps {
  clockState: EclipseClockState;
  activePalette: ColorPalette;
  darkMode: boolean;
  lowEndMode?: boolean;
  viewMode: 'default' | 'vertical' | 'horizontal';
  isWideLayout: boolean;
  isDesktop: boolean;
  dockBottomPadPx: number;
  initialSubView?: EclipseClockSubView;
  subViewNonce?: number;
  reminders?: EclipseReminder[];
  workspaceId?: string;
  workspaceName?: string;
  onCreateReminder?: (input: {
    title: string;
    triggerAt: number;
    notes?: string;
    workspaceId?: string;
    workspaceName?: string;
    recurrence?: 'none' | 'daily' | 'weekdays';
  }) => EclipseReminder | void;
  onUpdateReminder?: (
    id: string,
    patch: Partial<EclipseReminder> & { snoozeMinutes?: number }
  ) => void;
  onDeleteReminder?: (id: string) => void;
  onSelectTab: (tab: EclipseClockTab) => void;
  onStartTimer: (durationMs: number, label?: string) => void;
  onToggleTimerPause: (timerId: string) => void;
  onResetTimer: (timerId: string) => void;
  onExtendTimer: (timerId: string, addMs: number) => void;
  onDeleteTimer: (timerId: string) => void;
  onStopwatchStartPause: () => void;
  onStopwatchLap: () => void;
  onStopwatchReset: () => void;
  onAddAlarm: (
    hour: number,
    minute: number,
    label: string,
    recurrence: EclipseClockAlarm['recurrence']
  ) => void;
  onToggleAlarm: (alarmId: string) => void;
  onDismissAlarm: (alarmId: string) => void;
  onSnoozeAlarm?: (alarmId: string, minutes?: number) => void;
  onDeleteAlarm: (alarmId: string) => void;
  onUpdatePreferences?: (patch: Partial<EclipseClockPreferences>) => void;
  onBackToChat: () => void;
}

export const EclipseClockStudio: React.FC<EclipseClockStudioProps> = ({
  clockState,
  activePalette,
  darkMode,
  lowEndMode = false,
  viewMode,
  isWideLayout,
  isDesktop,
  dockBottomPadPx,
  initialSubView = 'hub',
  subViewNonce = 0,
  reminders = [],
  workspaceId,
  workspaceName,
  onCreateReminder,
  onUpdateReminder,
  onDeleteReminder,
  onSelectTab,
  onStartTimer,
  onToggleTimerPause,
  onResetTimer,
  onExtendTimer,
  onDeleteTimer,
  onStopwatchStartPause,
  onStopwatchLap,
  onStopwatchReset,
  onAddAlarm,
  onToggleAlarm,
  onDismissAlarm,
  onSnoozeAlarm,
  onDeleteAlarm,
  onUpdatePreferences,
  onBackToChat,
}) => {
  const [subView, setSubView] = useState<EclipseClockSubView>(initialSubView);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [tzQuery, setTzQuery] = useState<string>('');
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getSystemNotificationPermission()
  );

  useEffect(() => {
    const syncPerm = () => setNotifPermission(getSystemNotificationPermission());
    window.addEventListener(NOTIFICATION_PERMISSION_CHANGE_EVENT, syncPerm);
    window.addEventListener('focus', syncPerm);
    return () => {
      window.removeEventListener(NOTIFICATION_PERMISSION_CHANGE_EVENT, syncPerm);
      window.removeEventListener('focus', syncPerm);
    };
  }, []);

  // 12hr Radial Timer setup state (hours12: 0..11, minutes: 0..59)
  const [timerHours12, setTimerHours12] = useState<number>(0);
  const [timerMinutes, setTimerMinutes] = useState<number>(15);
  const [timerLabel, setTimerLabel] = useState<string>('Focus');
  const [showNewTimerDial, setShowNewTimerDial] = useState<boolean>(false);

  // 12hr Radial iOS/COD Alarm setup state
  const [alarmHour12, setAlarmHour12] = useState<number>(() => {
    const d = new Date(Date.now() + 60 * 60_000);
    return d.getHours() % 12 || 12;
  });
  const [alarmMinute, setAlarmMinute] = useState<number>(() => {
    const d = new Date(Date.now() + 60 * 60_000);
    return d.getMinutes();
  });
  const [alarmMeridiem, setAlarmMeridiem] = useState<'AM' | 'PM'>(() =>
    new Date(Date.now() + 60 * 60_000).getHours() >= 12 ? 'PM' : 'AM'
  );
  const [alarmLabel, setAlarmLabel] = useState<string>('Alarm');

  const prefs = clockState.preferences || {
    hourFormat: '12' as const,
    timezoneMode: 'system' as const,
    customTimeZone: getSystemTimeZone(),
  };
  const systemTimeZone = useMemo(() => getSystemTimeZone(), []);
  const activeTimeZone = resolveEffectiveTimeZone(prefs);

  useEffect(() => {
    setSubView(initialSubView);
  }, [initialSubView, subViewNonce]);

  useEffect(() => {
    if (!isSettingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isSettingsOpen]);

  const isStopwatchRunning = clockState.stopwatch.status === 'running';

  // Fast 50ms tick ONLY while actively inside Stopwatch sub-container and running
  useEffect(() => {
    const intervalMs = subView === 'stopwatch' && isStopwatchRunning ? 50 : 1000;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [subView, isStopwatchRunning]);

  const availableTimeZones = useMemo(() => {
    const curated = [
      systemTimeZone,
      'UTC',
      'America/New_York',
      'America/Chicago',
      'America/Denver',
      'America/Los_Angeles',
      'Europe/London',
      'Europe/Paris',
      'Europe/Berlin',
      'Asia/Dubai',
      'Asia/Kolkata',
      'Asia/Singapore',
      'Asia/Tokyo',
      'Australia/Sydney',
    ];
    let all: string[] = [];
    try {
      const intlAny = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
      if (typeof intlAny.supportedValuesOf === 'function') {
        all = intlAny.supportedValuesOf('timeZone');
      }
    } catch {
      all = [];
    }
    const merged = Array.from(new Set([...curated, ...all]));
    const q = tzQuery.trim().toLowerCase();
    if (!q) return merged.slice(0, 80);
    return merged.filter((tz) => tz.toLowerCase().includes(q)).slice(0, 80);
  }, [systemTimeZone, tzQuery]);

  const tzMeta = useMemo(() => {
    const d = new Date(nowMs);
    const use12 = prefs.hourFormat !== '24';
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: activeTimeZone,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: use12,
        hourCycle: use12 ? 'h12' : 'h23',
      }).formatToParts(d);
      const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
      const hh = get('hour').padStart(2, '0');
      const mm = get('minute').padStart(2, '0');
      const ss = get('second').padStart(2, '0');
      const rawPeriod = get('dayPeriod').toUpperCase();
      const meridiem = use12 ? (rawPeriod || (d.getHours() >= 12 ? 'PM' : 'AM')) : '24H';
      const shortPart =
        new Intl.DateTimeFormat('en-US', {
          timeZone: activeTimeZone,
          timeZoneName: 'short',
        })
          .formatToParts(d)
          .find((p) => p.type === 'timeZoneName')?.value || '';
      const dateStr = new Intl.DateTimeFormat('en-US', {
        timeZone: activeTimeZone,
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }).format(d);
      return {
        zone: activeTimeZone,
        shortPart,
        hh,
        mm,
        ss,
        timeDigits: `${hh}:${mm}:${ss}`,
        meridiem,
        dateStr,
      };
    } catch {
      const h24 = d.getHours();
      const hh = use12 ? String(h24 % 12 || 12).padStart(2, '0') : String(h24).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const ss = String(d.getSeconds()).padStart(2, '0');
      return {
        zone: activeTimeZone,
        shortPart: 'LOCAL',
        hh,
        mm,
        ss,
        timeDigits: `${hh}:${mm}:${ss}`,
        meridiem: use12 ? (h24 >= 12 ? 'PM' : 'AM') : '24H',
        dateStr: d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }),
      };
    }
  }, [nowMs, activeTimeZone, prefs.hourFormat]);

  const runningTimers = clockState.timers.filter((t) => t.status === 'running');
  const activeOrPausedTimer: EclipseClockTimer | null =
    runningTimers[0] ||
    clockState.timers.find((t) => t.status === 'completed') ||
    clockState.timers.find((t) => t.status === 'paused') ||
    null;

  const stopwatchElapsed = getStopwatchElapsedMs(clockState.stopwatch, nowMs);
  const enabledAlarms = clockState.alarms.filter((a) => a.enabled || a.status === 'triggered');
  const nextAlarm = enabledAlarms[0] || clockState.alarms[0] || null;

  const dueReminders = reminders.filter((r) => r.status === 'triggered');
  const scheduledReminders = reminders
    .filter((r) => r.status === 'scheduled')
    .sort((a, b) => a.triggerAt - b.triggerAt);
  const nextScheduledReminder = scheduledReminders[0] || null;

  const openSubContainer = (tab: EclipseClockTab | 'reminders') => {
    if (tab !== 'reminders') {
      onSelectTab(tab);
    }
    setShowNewTimerDial(false);
    setSubView(tab);
  };

  const handleStartRadialTimer = () => {
    const totalMs = timerHours12 * 3_600_000 + timerMinutes * 60_000;
    const safeMs = totalMs >= 60_000 ? totalMs : 60_000;
    onStartTimer(safeMs, timerLabel.trim() || 'Timer');
    setShowNewTimerDial(false);
  };

  const handleCreateRadialAlarm = () => {
    let hour24 = alarmHour12 % 12;
    if (alarmMeridiem === 'PM') hour24 += 12;
    onAddAlarm(hour24, alarmMinute, alarmLabel.trim() || 'Alarm', 'once');
  };

  const subTransition = {
    duration: lowEndMode ? 0.16 : 0.24,
    ease: [0.22, 1, 0.36, 1] as const,
  };

  const glassCardClass = darkMode
    ? 'bg-white/[0.045] border-white/12 text-slate-100 hover:bg-white/[0.08] backdrop-blur-md'
    : 'bg-white/75 border-slate-200/90 text-slate-900 hover:bg-white shadow-sm backdrop-blur-md';

  const isHorizontalWide = isWideLayout && viewMode === 'horizontal';
  const isVerticalMode = viewMode === 'vertical';
  const dialSize = isHorizontalWide ? 228 : isDesktop ? 236 : 216;

  return (
    <div
      className={`flex-1 min-h-0 ${
        subView === 'hub' || subView === 'reminders' ? 'overflow-hidden' : 'overflow-y-auto'
      } overscroll-contain px-3.5 pt-2 text-xs custom-scrollbar eclipse-scroll-surface relative z-10 flex flex-col`}
      style={{ paddingBottom: `${dockBottomPadPx + (subView === 'hub' ? 4 : 8)}px` }}
    >
      <AnimatePresence mode="wait" initial={false}>
        {subView === 'hub' ? (
          <motion.div
            key="clock-sub-hub"
            initial={
              lowEndMode
                ? { opacity: 0, scale: 0.985 }
                : { opacity: 0, scale: 0.97, filter: 'blur(10px)' }
            }
            animate={{
              opacity: 1,
              scale: 1,
              ...(lowEndMode ? {} : { filter: 'blur(0px)', transitionEnd: { filter: 'none' } }),
            }}
            exit={
              lowEndMode
                ? { opacity: 0, scale: 0.985 }
                : { opacity: 0, scale: 0.97, filter: 'blur(10px)' }
            }
            transition={subTransition}
            className="flex-1 min-h-0 flex flex-col justify-between gap-2 py-0.5 overflow-hidden"
          >
            {/* Tactical COD Time Container Taking Full Top Space (Seconds + Top-Right Settings Trigger) */}
            <div
              className={`relative rounded-2xl border overflow-hidden shrink-0 ${
                isHorizontalWide || isVerticalMode
                  ? 'py-4 px-4'
                  : isDesktop
                  ? 'py-3 px-3.5'
                  : 'py-2.5 px-3'
              } ${
                darkMode
                  ? 'bg-slate-950/75 border-white/14 backdrop-blur-xl'
                  : 'bg-white/90 border-slate-200/95 shadow-sm backdrop-blur-xl'
              }`}
              style={{
                borderColor: `${activePalette.primary}45`,
                boxShadow: darkMode
                  ? `inset 0 0 24px ${activePalette.primary}12, 0 8px 24px -14px rgba(0,0,0,0.65)`
                  : `inset 0 0 20px ${activePalette.primary}0c`,
              }}
            >
              {/* Subtle COD Tactical Glow & Reticle Corner Brackets */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background: `radial-gradient(circle at 50% 48%, ${activePalette.primary}22 0%, ${activePalette.accent}0a 48%, transparent 78%)`,
                }}
              />
              <span
                className="pointer-events-none absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t border-l rounded-tl-[2px] opacity-65"
                style={{ borderColor: activePalette.primary }}
              />
              <span
                className="pointer-events-none absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b border-r rounded-br-[2px] opacity-65"
                style={{ borderColor: activePalette.primary }}
              />

              {/* Top Telemetry Bar Inside Time Container (Zone Tag + Settings Trigger) */}
              <div className="relative z-10 flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: activePalette.primary,
                      boxShadow: `0 0 8px ${activePalette.primary}`,
                    }}
                  />
                  <span
                    className={`font-mono text-[9.5px] uppercase tracking-[0.14em] truncate ${
                      darkMode ? 'text-slate-300/85' : 'text-slate-600'
                    }`}
                  >
                    {tzMeta.zone}
                    {tzMeta.shortPart ? ` · ${tzMeta.shortPart}` : ''}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  className={`p-1 rounded-lg border transition cursor-pointer shrink-0 ${
                    darkMode
                      ? 'bg-white/[0.05] border-white/12 text-slate-300 hover:text-white hover:bg-white/12'
                      : 'bg-slate-100/80 border-slate-200 text-slate-600 hover:text-slate-950 hover:bg-white'
                  }`}
                  style={{ borderColor: `${activePalette.primary}35` }}
                  title="Clock format & timezone settings"
                  aria-label="Clock format & timezone settings"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Centered COD Glowing Monospace Digits with Seconds */}
              <div className="relative z-10 flex flex-col items-center text-center pt-0.5 pb-1">
                <div
                  className={`font-mono font-bold tabular-nums tracking-[0.04em] leading-none flex items-baseline gap-1.5 select-none ${
                    isHorizontalWide
                      ? 'text-[34px]'
                      : isVerticalMode
                      ? 'text-[30px]'
                      : isDesktop
                      ? 'text-[26px]'
                      : 'text-[22px]'
                  } ${darkMode ? 'text-white' : 'text-slate-950'}`}
                  style={{
                    textShadow: darkMode
                      ? `0 0 22px ${activePalette.primary}70, 0 0 8px ${activePalette.accent}42`
                      : `0 0 12px ${activePalette.primary}2a`,
                  }}
                >
                  <span>{tzMeta.hh}:{tzMeta.mm}</span>
                  <span
                    className={`font-mono tabular-nums ${
                      isHorizontalWide
                        ? 'text-xl'
                        : isVerticalMode
                        ? 'text-lg'
                        : isDesktop
                        ? 'text-base'
                        : 'text-sm'
                    } opacity-85`}
                    style={{ color: activePalette.primary }}
                  >
                    :{tzMeta.ss}
                  </span>
                  <span
                    className={`text-[10px] font-mono font-bold tracking-[0.16em] px-1.5 py-0.5 rounded border ml-0.5 self-center ${
                      darkMode ? 'bg-white/[0.06] border-white/15' : 'bg-slate-100 border-slate-300/80'
                    }`}
                    style={{
                      color: activePalette.primary,
                      borderColor: `${activePalette.primary}45`,
                    }}
                  >
                    {tzMeta.meridiem}
                  </span>
                </div>
                <p
                  className={`font-mono tracking-[0.18em] uppercase ${
                    isHorizontalWide || isVerticalMode
                      ? 'mt-2 text-[10px]'
                      : 'mt-1.5 text-[9px]'
                  } ${darkMode ? 'text-slate-300/80' : 'text-slate-600'}`}
                >
                  {tzMeta.dateStr} · {prefs.timezoneMode === 'system' ? 'SYS SYNC' : 'CUSTOM TZ'}
                </p>
              </div>
            </div>

            {/* 2x2 Options (Timer, Stopwatch, Alarm, Reminders) — Fills Container Evenly With Zero Scrollbar */}
            <div className="flex-1 min-h-0 flex flex-col">
              <div
                className={`grid grid-cols-2 grid-rows-2 w-full h-full flex-1 min-h-0 ${
                  isHorizontalWide || isVerticalMode ? 'gap-2.5' : 'gap-2'
                }`}
              >
                {[
                  {
                    id: 'timer' as const,
                    title: 'Timer',
                    icon: Timer,
                    sub: activeOrPausedTimer
                      ? activeOrPausedTimer.status === 'running'
                        ? 'Active'
                        : activeOrPausedTimer.status === 'completed'
                        ? 'Done'
                        : 'Paused'
                      : '12hr Dial',
                    lit: runningTimers.length > 0,
                    badgeCount: runningTimers.length,
                  },
                  {
                    id: 'stopwatch' as const,
                    title: 'Stopwatch',
                    icon: Watch,
                    sub: isStopwatchRunning
                      ? 'Running'
                      : stopwatchElapsed > 0
                      ? 'Paused'
                      : '00:00.00',
                    lit: isStopwatchRunning || stopwatchElapsed > 0,
                    badgeCount: 0,
                  },
                  {
                    id: 'alarm' as const,
                    title: 'Alarm',
                    icon: AlarmClock,
                    sub: nextAlarm
                      ? formatAlarmTimeLabel(nextAlarm.hour, nextAlarm.minute, prefs.hourFormat)
                      : '12hr Dial',
                    lit: enabledAlarms.length > 0,
                    badgeCount: enabledAlarms.length,
                  },
                  {
                    id: 'reminders' as const,
                    title: 'Reminders',
                    icon: BellRing,
                    sub:
                      dueReminders.length > 0
                        ? `${dueReminders.length} due`
                        : nextScheduledReminder
                        ? formatReminderCountdown(nextScheduledReminder.triggerAt, nowMs)
                        : 'Timed Alerts',
                    lit: dueReminders.length > 0 || scheduledReminders.length > 0,
                    badgeCount: dueReminders.length + scheduledReminders.length,
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  const roomyCard = isHorizontalWide || isVerticalMode;
                  return (
                    <motion.button
                      key={card.id}
                      whileHover={{ y: -1.5, scale: 1.015 }}
                      whileTap={{ scale: 0.97 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      type="button"
                      onClick={() => openSubContainer(card.id)}
                      className={`w-full h-full min-h-0 rounded-2xl border text-left transition-colors cursor-pointer flex flex-col justify-between relative overflow-hidden ${
                        roomyCard ? 'p-3.5' : isDesktop ? 'p-3' : 'p-2.5'
                      } ${glassCardClass}`}
                      style={
                        card.lit
                          ? {
                              borderColor: `${activePalette.primary}75`,
                              boxShadow: `0 6px 20px -8px ${activePalette.primary}52`,
                              backgroundImage: `radial-gradient(circle at 86% 16%, ${activePalette.primary}1a 0%, transparent 66%)`,
                            }
                          : undefined
                      }
                    >
                      <div className="flex items-start justify-between gap-1.5 w-full">
                        <div
                          className={`${
                            roomyCard ? 'w-9 h-9' : 'w-8 h-8'
                          } rounded-xl border flex items-center justify-center shrink-0`}
                          style={{
                            backgroundColor: `${activePalette.primary}${card.lit ? '24' : '14'}`,
                            borderColor: `${activePalette.primary}${card.lit ? '60' : '30'}`,
                            color: activePalette.primary,
                          }}
                        >
                          <Icon className={roomyCard ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
                        </div>

                        {card.badgeCount > 0 ? (
                          <span
                            className="min-w-[18px] h-[18px] px-1 rounded-md font-mono text-[9.5px] font-bold tabular-nums text-slate-950 inline-flex items-center justify-center shrink-0"
                            style={{ backgroundColor: activePalette.primary }}
                          >
                            {card.badgeCount > 9 ? '9+' : card.badgeCount}
                          </span>
                        ) : (
                          <ChevronRight
                            className={`w-3.5 h-3.5 mt-0.5 shrink-0 opacity-60 ${
                              darkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          />
                        )}
                      </div>

                      <div className="min-w-0 w-full">
                        <p
                          className={`${
                            roomyCard ? 'text-[13px]' : 'text-xs'
                          } font-bold tracking-tight truncate leading-tight`}
                        >
                          {card.title}
                        </p>
                        <p
                          className={`text-[10px] font-mono tabular-nums truncate mt-0.5 ${
                            darkMode ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          {card.sub}
                        </p>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        ) : subView === 'timer' ? (
          <motion.div
            key="clock-sub-timer"
            initial={
              lowEndMode
                ? { opacity: 0, scale: 0.985 }
                : { opacity: 0, scale: 0.97, filter: 'blur(10px)' }
            }
            animate={{
              opacity: 1,
              scale: 1,
              ...(lowEndMode ? {} : { filter: 'blur(0px)', transitionEnd: { filter: 'none' } }),
            }}
            exit={
              lowEndMode
                ? { opacity: 0, scale: 0.985 }
                : { opacity: 0, scale: 0.97, filter: 'blur(10px)' }
            }
            transition={subTransition}
            className="flex-1 flex flex-col justify-between py-1"
          >
            {/* Minimal Sub-Container Top Header */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSubView('hub')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10.5px] font-semibold transition cursor-pointer ${glassCardClass}`}
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Clock</span>
              </button>
              <span
                className={`text-[10.5px] font-mono uppercase tracking-wider ${
                  darkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Timer
              </span>
              {activeOrPausedTimer && !showNewTimerDial ? (
                <button
                  type="button"
                  onClick={() => setShowNewTimerDial(true)}
                  className={`px-2 py-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${glassCardClass}`}
                >
                  New
                </button>
              ) : notifPermission === 'default' ? (
                <button
                  type="button"
                  onClick={() => void requestSystemNotificationPermission()}
                  className={`px-2 py-1 rounded-lg border text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap ${glassCardClass}`}
                  title="Enable system alerts when timers finish"
                >
                  <BellRing className="w-3 h-3" style={{ color: activePalette.primary }} />
                  <span>Alerts</span>
                </button>
              ) : (
                <span className="w-10" />
              )}
            </div>

            {/* Centered 12hr Radial Timer Dial (Before Setting) OR Centered Running Moon Clock */}
            <div className="flex-1 flex flex-col items-center justify-center py-2">
              {!activeOrPausedTimer || showNewTimerDial ? (
                <div className="flex flex-col items-center gap-3 w-full">
                  <EclipseRadialClockDial
                    mode="timer-setup"
                    hours12={timerHours12}
                    minutes={timerMinutes}
                    onChangeHours12={setTimerHours12}
                    onChangeMinutes={setTimerMinutes}
                    activePalette={activePalette}
                    darkMode={darkMode}
                    sizePx={dialSize}
                  />

                  <div className="flex items-center justify-center gap-2 w-full max-w-[230px]">
                    <input
                      type="text"
                      value={timerLabel}
                      onChange={(e) => setTimerLabel(e.target.value)}
                      placeholder="Activity"
                      aria-label="Timer label"
                      className={`min-w-0 flex-1 px-3 py-1.5 rounded-xl border text-[11px] font-mono text-center outline-none ${
                        darkMode
                          ? 'bg-white/[0.04] border-white/12 text-white placeholder:text-slate-500'
                          : 'bg-white/80 border-slate-200 text-slate-900 placeholder:text-slate-400'
                      }`}
                    />
                    <motion.button
                      whileHover={{ scale: 1.03 }}
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={handleStartRadialTimer}
                      className="px-4 py-1.5 rounded-xl text-[11px] font-bold text-slate-950 inline-flex items-center gap-1.5 cursor-pointer shadow-md shrink-0"
                      style={{
                        background: activePalette.isSolid
                          ? activePalette.primary
                          : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      }}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Start</span>
                    </motion.button>
                  </div>
                </div>
              ) : (
                (() => {
                  const tm = activeOrPausedTimer;
                  const remMs = getTimerRemainingMs(tm, nowMs);
                  const isRunning = tm.status === 'running';
                  const isDone = tm.status === 'completed';
                  return (
                    <div className="flex flex-col items-center gap-3 w-full">
                      <EclipseCircularClockPopup
                        activePalette={activePalette}
                        darkMode={darkMode}
                        label={tm.label}
                        remainingMs={remMs}
                        totalMs={tm.totalMs}
                        nowMs={nowMs}
                        isCompleted={isDone}
                        sizeOverridePx={dialSize - 4}
                      />
                      <div className="flex items-center justify-center gap-2">
                        {!isDone ? (
                          <motion.button
                            whileHover={{ scale: 1.04 }}
                            whileTap={{ scale: 0.96 }}
                            type="button"
                            onClick={() => onToggleTimerPause(tm.id)}
                            className="px-4 py-1.5 rounded-xl text-[11px] font-bold text-slate-950 inline-flex items-center gap-1.5 cursor-pointer shadow-md"
                            style={{
                              background: activePalette.isSolid
                                ? activePalette.primary
                                : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                            }}
                          >
                            {isRunning ? (
                              <>
                                <Pause className="w-3 h-3" />
                                <span>Pause</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3 fill-current" />
                                <span>Resume</span>
                              </>
                            )}
                          </motion.button>
                        ) : (
                          <motion.button
                            whileHover={{ scale: 1.04 }}
                            whileTap={{ scale: 0.96 }}
                            type="button"
                            onClick={() => onDeleteTimer(tm.id)}
                            className="px-4 py-1.5 rounded-xl text-[11px] font-bold text-slate-950 inline-flex items-center gap-1.5 cursor-pointer shadow-md"
                            style={{
                              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                            }}
                          >
                            <span>Done</span>
                          </motion.button>
                        )}
                        <button
                          type="button"
                          onClick={() => onExtendTimer(tm.id, 60_000)}
                          className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-mono font-semibold cursor-pointer ${glassCardClass}`}
                        >
                          +1m
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onResetTimer(tm.id);
                            onDeleteTimer(tm.id);
                          }}
                          className={`p-1.5 rounded-xl border cursor-pointer ${glassCardClass}`}
                          title="Cancel timer"
                          aria-label="Cancel timer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          </motion.div>
        ) : subView === 'stopwatch' ? (
          <motion.div
            key="clock-sub-stopwatch"
            initial={
              lowEndMode
                ? { opacity: 0, scale: 0.985 }
                : { opacity: 0, scale: 0.97, filter: 'blur(10px)' }
            }
            animate={{
              opacity: 1,
              scale: 1,
              ...(lowEndMode ? {} : { filter: 'blur(0px)', transitionEnd: { filter: 'none' } }),
            }}
            exit={
              lowEndMode
                ? { opacity: 0, scale: 0.985 }
                : { opacity: 0, scale: 0.97, filter: 'blur(10px)' }
            }
            transition={subTransition}
            className="flex-1 flex flex-col justify-between py-1"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSubView('hub')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10.5px] font-semibold transition cursor-pointer ${glassCardClass}`}
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Clock</span>
              </button>
              <span
                className={`text-[10.5px] font-mono uppercase tracking-wider ${
                  darkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Stopwatch
              </span>
              <span className="w-12" />
            </div>

            <div className="flex-1 flex flex-col items-center justify-center py-2 gap-3">
              <EclipseCircularClockPopup
                activePalette={activePalette}
                darkMode={darkMode}
                remainingMs={0}
                totalMs={60_000}
                nowMs={nowMs}
                isStopwatch
                stopwatchMs={stopwatchElapsed}
                isStopwatchPaused={clockState.stopwatch.status === 'paused' && stopwatchElapsed > 0}
                sizeOverridePx={dialSize - 4}
              />

              <div className="flex items-center justify-center gap-2">
                <motion.button
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={onStopwatchStartPause}
                  className="px-4 py-1.5 rounded-xl text-[11px] font-bold text-slate-950 inline-flex items-center gap-1.5 cursor-pointer shadow-md"
                  style={{
                    background: activePalette.isSolid
                      ? activePalette.primary
                      : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                >
                  {isStopwatchRunning ? (
                    <>
                      <Pause className="w-3 h-3" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3 fill-current" />
                      <span>{stopwatchElapsed > 0 ? 'Resume' : 'Start'}</span>
                    </>
                  )}
                </motion.button>
                <button
                  type="button"
                  disabled={stopwatchElapsed === 0}
                  onClick={onStopwatchLap}
                  className={`px-3 py-1.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${glassCardClass}`}
                >
                  <Flag className="w-3 h-3" />
                  <span>Lap</span>
                </button>
                <button
                  type="button"
                  disabled={stopwatchElapsed === 0 && clockState.stopwatch.laps.length === 0}
                  onClick={onStopwatchReset}
                  className={`p-1.5 rounded-xl border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${glassCardClass}`}
                  title="Reset stopwatch"
                  aria-label="Reset stopwatch"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              {clockState.stopwatch.laps.length > 0 && (
                <div className="w-full max-w-[260px] max-h-24 overflow-y-auto custom-scrollbar space-y-1 pt-1">
                  {clockState.stopwatch.laps.map((lap, idx) => {
                    const lapNum = clockState.stopwatch.laps.length - idx;
                    const secStr = `${String(Math.floor((lap.totalMs % 3_600_000) / 60_000)).padStart(
                      2,
                      '0'
                    )}:${String(Math.floor((lap.totalMs % 60_000) / 1000)).padStart(2, '0')}.${String(
                      Math.floor((lap.totalMs % 1000) / 10)
                    ).padStart(2, '0')}`;
                    const splitStr = `${String(Math.floor((lap.lapMs % 60_000) / 1000)).padStart(
                      2,
                      '0'
                    )}.${String(Math.floor((lap.lapMs % 1000) / 10)).padStart(2, '0')}s`;
                    return (
                      <div
                        key={lap.id}
                        className={`px-2.5 py-1 rounded-lg border flex items-center justify-between text-[10px] font-mono tabular-nums ${
                          darkMode ? 'bg-white/[0.03] border-white/10' : 'bg-white/60 border-slate-200'
                        }`}
                      >
                        <span className="opacity-65">Lap {lapNum}</span>
                        <span className="opacity-80">+{splitStr}</span>
                        <span className="font-semibold" style={{ color: activePalette.primary }}>
                          {secStr}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        ) : subView === 'alarm' ? (
          /* Minimal iOS + COD 12hr Alarm Container */
          <motion.div
            key="clock-sub-alarm"
            initial={
              lowEndMode
                ? { opacity: 0, scale: 0.985 }
                : { opacity: 0, scale: 0.97, filter: 'blur(10px)' }
            }
            animate={{
              opacity: 1,
              scale: 1,
              ...(lowEndMode ? {} : { filter: 'blur(0px)', transitionEnd: { filter: 'none' } }),
            }}
            exit={
              lowEndMode
                ? { opacity: 0, scale: 0.985 }
                : { opacity: 0, scale: 0.97, filter: 'blur(10px)' }
            }
            transition={subTransition}
            className="flex-1 flex flex-col justify-between py-1"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSubView('hub')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10.5px] font-semibold transition cursor-pointer ${glassCardClass}`}
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Clock</span>
              </button>
              <span
                className={`text-[10.5px] font-mono uppercase tracking-wider ${
                  darkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                12hr Alarm
              </span>
              {notifPermission === 'default' ? (
                <button
                  type="button"
                  onClick={() => void requestSystemNotificationPermission()}
                  className={`px-2 py-1 rounded-lg border text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap ${glassCardClass}`}
                  title="Enable system notifications for set alarms"
                >
                  <BellRing className="w-3 h-3" style={{ color: activePalette.primary }} />
                  <span>Alerts</span>
                </button>
              ) : (
                <span className="w-12" />
              )}
            </div>

            <div className="flex-1 flex flex-col items-center justify-center py-2 gap-3">
              <EclipseRadialClockDial
                mode="alarm-setup"
                hours12={alarmHour12}
                minutes={alarmMinute}
                meridiem={alarmMeridiem}
                onChangeHours12={setAlarmHour12}
                onChangeMinutes={setAlarmMinute}
                onChangeMeridiem={setAlarmMeridiem}
                activePalette={activePalette}
                darkMode={darkMode}
                sizePx={dialSize - 2}
              />

              <div className="flex items-center justify-center gap-2 w-full max-w-[235px]">
                <input
                  type="text"
                  value={alarmLabel}
                  onChange={(e) => setAlarmLabel(e.target.value)}
                  placeholder="Label"
                  aria-label="Alarm label"
                  className={`min-w-0 flex-1 px-3 py-1.5 rounded-xl border text-[11px] font-mono text-center outline-none ${
                    darkMode
                      ? 'bg-white/[0.04] border-white/12 text-white placeholder:text-slate-500'
                      : 'bg-white/80 border-slate-200 text-slate-900 placeholder:text-slate-400'
                  }`}
                />
                <motion.button
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={handleCreateRadialAlarm}
                  className="px-3.5 py-1.5 rounded-xl text-[11px] font-bold text-slate-950 inline-flex items-center gap-1 cursor-pointer shadow-md shrink-0"
                  style={{
                    background: activePalette.isSolid
                      ? activePalette.primary
                      : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                >
                  <Plus className="w-3 h-3" />
                  <span>Set Alarm</span>
                </motion.button>
              </div>

              {clockState.alarms.length > 0 && (
                <div className="w-full max-w-[268px] max-h-24 overflow-y-auto custom-scrollbar space-y-1.5 pt-1">
                  {clockState.alarms.map((al) => {
                    const timeStr = formatAlarmTimeLabel(al.hour, al.minute, prefs.hourFormat);
                    const isTriggered = al.status === 'triggered';
                    return (
                      <div
                        key={al.id}
                        className={`px-3 py-1.5 rounded-xl border flex items-center justify-between gap-2 ${
                          darkMode ? 'bg-white/[0.035] border-white/10' : 'bg-white/75 border-slate-200'
                        }`}
                        style={
                          isTriggered || al.enabled
                            ? { borderColor: `${activePalette.primary}${isTriggered ? '85' : '45'}` }
                            : undefined
                        }
                      >
                        <div className="min-w-0">
                          <span
                            className="font-mono text-xs font-bold tabular-nums"
                            style={isTriggered || al.enabled ? { color: activePalette.primary } : undefined}
                          >
                            {timeStr}
                          </span>
                          <p className="text-[10px] truncate opacity-75">{al.label}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isTriggered ? (
                            <>
                              {onSnoozeAlarm && (
                                <button
                                  type="button"
                                  onClick={() => onSnoozeAlarm(al.id, 5)}
                                  className={`px-2 py-0.5 rounded-lg border text-[10px] font-semibold cursor-pointer whitespace-nowrap ${glassCardClass}`}
                                  title="Snooze 5 minutes"
                                >
                                  +5m
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onDismissAlarm(al.id)}
                                className="px-2 py-0.5 rounded-lg text-[10px] font-bold text-slate-950 cursor-pointer whitespace-nowrap"
                                style={{ backgroundColor: activePalette.primary }}
                              >
                                Stop
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onToggleAlarm(al.id)}
                              aria-label={al.enabled ? 'Disable alarm' : 'Enable alarm'}
                              className={`w-8 h-4 rounded-full p-0.5 transition-colors cursor-pointer flex items-center ${
                                al.enabled
                                  ? 'justify-end'
                                  : darkMode
                                  ? 'justify-start bg-white/15'
                                  : 'justify-start bg-slate-300'
                              }`}
                              style={al.enabled ? { backgroundColor: activePalette.primary } : undefined}
                            >
                              <span className="w-3 h-3 rounded-full bg-white shadow-sm" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteAlarm(al.id)}
                            className={`p-1 rounded-lg transition cursor-pointer ${
                              darkMode ? 'text-slate-400 hover:text-rose-300' : 'text-slate-500 hover:text-rose-600'
                            }`}
                            title="Delete alarm"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        ) : (
          /* Integrated Reminders Container inside Clock Studio */
          <motion.div
            key="clock-sub-reminders"
            initial={
              lowEndMode
                ? { opacity: 0, scale: 0.985 }
                : { opacity: 0, scale: 0.97, filter: 'blur(10px)' }
            }
            animate={{
              opacity: 1,
              scale: 1,
              ...(lowEndMode ? {} : { filter: 'blur(0px)', transitionEnd: { filter: 'none' } }),
            }}
            exit={
              lowEndMode
                ? { opacity: 0, scale: 0.985 }
                : { opacity: 0, scale: 0.97, filter: 'blur(10px)' }
            }
            transition={subTransition}
            className="flex-1 min-h-0 flex flex-col py-1"
          >
            <div className="flex items-center justify-between gap-2 pb-1 shrink-0">
              <button
                type="button"
                onClick={() => setSubView('hub')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10.5px] font-semibold transition cursor-pointer ${glassCardClass}`}
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Clock</span>
              </button>
              <span
                className={`text-[10.5px] font-mono uppercase tracking-wider ${
                  darkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Reminders
              </span>
              <span className="w-12" />
            </div>

            <EclipseRemindersPanel
              embeddedInClock
              reminders={reminders}
              activePalette={activePalette}
              darkMode={darkMode}
              workspaceId={workspaceId}
              workspaceName={workspaceName}
              onCreateReminder={onCreateReminder}
              onUpdateReminder={onUpdateReminder}
              onDeleteReminder={onDeleteReminder}
              onBackToChat={onBackToChat}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sleek Liquid Glass Clock Format & Timezone Settings Popup */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isSettingsOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: lowEndMode ? 0.14 : 0.2 }}
                className="fixed inset-0 z-[260] flex items-center justify-center p-4 pointer-events-auto"
              >
                <div
                  className="fixed inset-0 bg-black/65 backdrop-blur-md"
                  onClick={() => setIsSettingsOpen(false)}
                />
                <motion.div
                  role="dialog"
                  aria-label="Clock Settings"
                  initial={
                    lowEndMode
                      ? { opacity: 0, scale: 0.96, y: 10 }
                      : { opacity: 0, scale: 0.93, y: 14, filter: 'blur(8px)' }
                  }
                  animate={{
                    opacity: 1,
                    scale: 1,
                    y: 0,
                    ...(lowEndMode ? {} : { filter: 'blur(0px)', transitionEnd: { filter: 'none' } }),
                  }}
                  exit={
                    lowEndMode
                      ? { opacity: 0, scale: 0.96, y: 8 }
                      : { opacity: 0, scale: 0.94, y: 10, filter: 'blur(8px)' }
                  }
                  transition={
                    lowEndMode
                      ? { duration: 0.16, ease: [0.22, 1, 0.36, 1] }
                      : { type: 'spring', stiffness: 300, damping: 27, mass: 0.8 }
                  }
                  className={`relative z-10 w-full max-w-sm rounded-3xl border p-5 shadow-2xl acrylic-glass-panel liquid-glass overflow-hidden space-y-4 ${
                    darkMode
                      ? 'bg-slate-900/92 border-white/18 text-slate-100'
                      : 'bg-white/95 border-slate-300/90 text-slate-900'
                  }`}
                  style={{
                    borderColor: `${activePalette.primary}68`,
                    boxShadow: `0 24px 64px -12px rgba(0,0,0,0.68), 0 0 32px ${activePalette.primary}25`,
                  }}
                >
                  <div className="liquidglass pointer-events-none" aria-hidden="true" />

                  <div className="relative z-10 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: `${activePalette.primary}20`,
                          borderColor: `${activePalette.primary}50`,
                          color: activePalette.primary,
                        }}
                      >
                        <Settings className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold tracking-tight">Clock Telemetry</h3>
                        <p className={`text-[11px] font-mono ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                          Format &amp; timezone synchronization
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsSettingsOpen(false)}
                      className={`p-1.5 rounded-xl border transition cursor-pointer ${
                        darkMode
                          ? 'border-white/12 text-slate-400 hover:text-white hover:bg-white/10'
                          : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                      aria-label="Close clock settings"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Hour Format (12hr / 24hr) */}
                  <div className="relative z-10 space-y-1.5">
                    <label className="block text-[10.5px] font-mono uppercase tracking-wider opacity-70">
                      Clock Format
                    </label>
                    <div
                      className={`grid grid-cols-2 gap-1.5 p-1 rounded-2xl border ${
                        darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-100/90 border-slate-200'
                      }`}
                    >
                      {(['12', '24'] as const).map((fmt) => {
                        const active = prefs.hourFormat === fmt;
                        return (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => onUpdatePreferences?.({ hourFormat: fmt })}
                            className={`py-2 px-3 rounded-xl text-xs font-mono font-bold transition cursor-pointer ${
                              active
                                ? 'text-slate-950 shadow-sm'
                                : darkMode
                                ? 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
                                : 'text-slate-600 hover:text-slate-950 hover:bg-white/70'
                            }`}
                            style={
                              active
                                ? {
                                    background: activePalette.isSolid
                                      ? activePalette.primary
                                      : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                  }
                                : undefined
                            }
                          >
                            {fmt === '12' ? '12-Hour (AM/PM)' : '24-Hour (MIL)'}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Timezone Source: Sync with System vs Custom */}
                  <div className="relative z-10 space-y-2">
                    <label className="block text-[10.5px] font-mono uppercase tracking-wider opacity-70">
                      Timezone Mode
                    </label>
                    <div
                      className={`grid grid-cols-2 gap-1.5 p-1 rounded-2xl border ${
                        darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-100/90 border-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePreferences?.({
                            timezoneMode: 'system',
                            customTimeZone: systemTimeZone,
                          })
                        }
                        className={`py-2 px-2.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                          prefs.timezoneMode === 'system'
                            ? 'text-slate-950 shadow-sm'
                            : darkMode
                            ? 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
                            : 'text-slate-600 hover:text-slate-950 hover:bg-white/70'
                        }`}
                        style={
                          prefs.timezoneMode === 'system'
                            ? {
                                background: activePalette.isSolid
                                  ? activePalette.primary
                                  : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                              }
                            : undefined
                        }
                      >
                        <RotateCcw className="w-3 h-3 shrink-0" />
                        <span>System Time</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdatePreferences?.({ timezoneMode: 'custom' })}
                        className={`py-2 px-2.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                          prefs.timezoneMode === 'custom'
                            ? 'text-slate-950 shadow-sm'
                            : darkMode
                            ? 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
                            : 'text-slate-600 hover:text-slate-950 hover:bg-white/70'
                        }`}
                        style={
                          prefs.timezoneMode === 'custom'
                            ? {
                                background: activePalette.isSolid
                                  ? activePalette.primary
                                  : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                              }
                            : undefined
                        }
                      >
                        <Globe className="w-3 h-3 shrink-0" />
                        <span>Custom Zone</span>
                      </button>
                    </div>

                    {prefs.timezoneMode === 'system' ? (
                      <div
                        className={`px-3 py-2.5 rounded-xl border text-[11px] font-mono flex items-center justify-between gap-2 ${
                          darkMode ? 'bg-white/[0.04] border-white/10 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <span className="truncate">Synced: {systemTimeZone}</span>
                        <span className="font-bold shrink-0" style={{ color: activePalette.primary }}>
                          {tzMeta.timeDigits}
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-55" />
                          <input
                            type="text"
                            value={tzQuery}
                            onChange={(e) => setTzQuery(e.target.value)}
                            placeholder="Search timezone (e.g. Tokyo, New_York, UTC)..."
                            className={`w-full pl-8 pr-3 py-2 rounded-xl border text-xs font-mono outline-none ${
                              darkMode
                                ? 'bg-slate-950/65 border-white/14 text-white placeholder:text-slate-500'
                                : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                            }`}
                            style={{ borderColor: `${activePalette.primary}45` }}
                          />
                        </div>
                        <div
                          className={`max-h-40 overflow-y-auto custom-scrollbar rounded-xl border p-1 space-y-1 ${
                            darkMode ? 'bg-slate-950/50 border-white/10' : 'bg-slate-50/80 border-slate-200'
                          }`}
                        >
                          {availableTimeZones.map((zone) => {
                            const selected = activeTimeZone === zone;
                            let preview = '';
                            try {
                              preview = new Intl.DateTimeFormat('en-US', {
                                timeZone: zone,
                                hour: '2-digit',
                                minute: '2-digit',
                                hour12: prefs.hourFormat !== '24',
                              }).format(new Date(nowMs));
                            } catch {
                              preview = '';
                            }
                            return (
                              <button
                                key={zone}
                                type="button"
                                onClick={() =>
                                  onUpdatePreferences?.({
                                    timezoneMode: 'custom',
                                    customTimeZone: zone,
                                  })
                                }
                                className={`w-full px-2.5 py-1.5 rounded-lg text-left text-[11px] font-mono flex items-center justify-between gap-2 transition cursor-pointer ${
                                  selected
                                    ? darkMode
                                      ? 'bg-white/12 text-white'
                                      : 'bg-white text-slate-950 shadow-xs'
                                    : darkMode
                                    ? 'text-slate-300 hover:bg-white/[0.06]'
                                    : 'text-slate-700 hover:bg-white/80'
                                }`}
                                style={selected ? { borderLeft: `2px solid ${activePalette.primary}` } : undefined}
                              >
                                <span className="truncate flex items-center gap-1.5">
                                  {selected && (
                                    <Check
                                      className="w-3 h-3 shrink-0"
                                      style={{ color: activePalette.primary }}
                                    />
                                  )}
                                  <span>{zone}</span>
                                </span>
                                {preview && (
                                  <span
                                    className="text-[10px] tabular-nums shrink-0 opacity-85"
                                    style={selected ? { color: activePalette.primary } : undefined}
                                  >
                                    {preview}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="relative z-10 flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setIsSettingsOpen(false)}
                      className="px-4 py-1.5 rounded-xl text-xs font-bold text-slate-950 shadow-md cursor-pointer transition hover:scale-[1.02] active:scale-[0.98]"
                      style={{
                        background: activePalette.isSolid
                          ? activePalette.primary
                          : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      }}
                    >
                      Done
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};
