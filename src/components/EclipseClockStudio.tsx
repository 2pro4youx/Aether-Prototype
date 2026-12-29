import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlarmClock,
  ArrowLeft,
  BellRing,
  ChevronRight,
  Flag,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Trash2,
  Watch,
} from 'lucide-react';
import { ColorPalette, EclipseReminder } from '../types';
import {
  EclipseClockAlarm,
  EclipseClockState,
  EclipseClockTab,
  EclipseClockTimer,
  getStopwatchElapsedMs,
  getTimerRemainingMs,
} from '../utils/eclipseClock';
import { formatReminderCountdown } from '../utils/eclipseReminders';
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
  onDeleteAlarm: (alarmId: string) => void;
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
  onDeleteAlarm,
  onBackToChat,
}) => {
  const [subView, setSubView] = useState<EclipseClockSubView>(initialSubView);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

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

  useEffect(() => {
    setSubView(initialSubView);
  }, [initialSubView, subViewNonce]);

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

  const tzMeta = useMemo(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local Time';
    const d = new Date(nowMs);
    const shortPart =
      new Intl.DateTimeFormat([], { timeZoneName: 'short' })
        .formatToParts(d)
        .find((p) => p.type === 'timeZoneName')?.value || '';
    const h24 = d.getHours();
    const h12 = h24 % 12 || 12;
    const min = String(d.getMinutes()).padStart(2, '0');
    const sec = String(d.getSeconds()).padStart(2, '0');
    const timeDigits = `${String(h12).padStart(2, '0')}:${min}:${sec}`;
    const meridiem = h24 >= 12 ? 'PM' : 'AM';
    const dateStr = d.toLocaleDateString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    return { zone, shortPart, timeDigits, meridiem, dateStr };
  }, [nowMs]);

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
  const dialSize = isHorizontalWide ? 196 : isDesktop ? 210 : 196;
  const hubGridWidthPx = isHorizontalWide ? 276 : isVerticalMode ? 248 : isDesktop ? 196 : 154;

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
            {/* Minimal Top Bar */}
            <div className="flex items-center justify-between gap-2 shrink-0">
              <span
                className={`text-[10px] font-mono truncate ${
                  darkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                {tzMeta.zone}
                {tzMeta.shortPart ? ` · ${tzMeta.shortPart}` : ''}
              </span>
              <button
                type="button"
                onClick={onBackToChat}
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[10px] font-semibold shrink-0 transition cursor-pointer ${
                  darkMode
                    ? 'bg-white/[0.05] border-white/12 text-slate-300 hover:text-white hover:bg-white/10'
                    : 'bg-white/85 border-slate-200 text-slate-700 hover:bg-white'
                }`}
              >
                <ArrowLeft className="w-2.5 h-2.5" />
                <span>Chat</span>
              </button>
            </div>

            {/* Centered Glowing 12hr Local Real-Time Code-Type Clock */}
            <div
              className={`relative rounded-2xl border overflow-hidden shrink-0 ${
                isHorizontalWide || isVerticalMode
                  ? 'py-4 px-4'
                  : isDesktop
                  ? 'py-2.5 px-3'
                  : 'py-2 px-3'
              } ${
                darkMode
                  ? 'bg-slate-950/60 border-white/12 backdrop-blur-xl'
                  : 'bg-white/85 border-slate-200/90 shadow-sm backdrop-blur-xl'
              }`}
            >
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background: `radial-gradient(circle at 50% 45%, ${activePalette.primary}26 0%, ${activePalette.accent}0c 44%, transparent 74%)`,
                }}
              />
              <div className="relative z-10 flex flex-col items-center text-center">
                <div
                  className={`font-mono font-bold tabular-nums tracking-tight leading-none flex items-baseline gap-1.5 select-none ${
                    isHorizontalWide
                      ? 'text-4xl'
                      : isVerticalMode
                      ? 'text-3xl'
                      : isDesktop
                      ? 'text-2xl'
                      : 'text-xl'
                  } ${darkMode ? 'text-white' : 'text-slate-950'}`}
                  style={{
                    textShadow: darkMode
                      ? `0 0 24px ${activePalette.primary}68, 0 0 8px ${activePalette.accent}42`
                      : `0 0 14px ${activePalette.primary}28`,
                  }}
                >
                  <span>{tzMeta.timeDigits}</span>
                  <span
                    className="text-[11px] font-semibold tracking-widest"
                    style={{ color: activePalette.primary }}
                  >
                    {tzMeta.meridiem}
                  </span>
                </div>
                <p
                  className={`font-mono tracking-wider uppercase ${
                    isHorizontalWide || isVerticalMode
                      ? 'mt-1.5 text-[10.5px]'
                      : 'mt-1 text-[9.5px]'
                  } ${darkMode ? 'text-slate-300/80' : 'text-slate-600'}`}
                >
                  {tzMeta.dateStr}
                </p>
              </div>
            </div>

            {/* 2x2 Square Subcards (Timer, Stopwatch, Alarm, Reminders) — Fits Zero Scrollbar */}
            <div className="flex-1 min-h-0 flex items-center justify-center">
              <div
                className={`grid grid-cols-2 w-full mx-auto ${
                  isHorizontalWide || isVerticalMode ? 'gap-2.5' : 'gap-2'
                }`}
                style={{ maxWidth: `${hubGridWidthPx}px` }}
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
                      ? `${String(nextAlarm.hour % 12 || 12).padStart(2, '0')}:${String(
                          nextAlarm.minute
                        ).padStart(2, '0')} ${nextAlarm.hour >= 12 ? 'PM' : 'AM'}`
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
                  const roomySquare = isHorizontalWide || isVerticalMode;
                  return (
                    <motion.button
                      key={card.id}
                      whileHover={{ y: -1.5, scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      type="button"
                      onClick={() => openSubContainer(card.id)}
                      className={`aspect-square w-full rounded-2xl border text-left transition-colors cursor-pointer flex flex-col justify-between relative overflow-hidden ${
                        roomySquare ? 'p-3' : isDesktop ? 'p-2.5' : 'p-2'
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
                            roomySquare ? 'w-8 h-8' : 'w-7 h-7'
                          } rounded-xl border flex items-center justify-center shrink-0`}
                          style={{
                            backgroundColor: `${activePalette.primary}${card.lit ? '24' : '14'}`,
                            borderColor: `${activePalette.primary}${card.lit ? '60' : '30'}`,
                            color: activePalette.primary,
                          }}
                        >
                          <Icon className={roomySquare ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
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
                            roomySquare ? 'text-xs' : 'text-[11px]'
                          } font-bold tracking-tight truncate leading-tight`}
                        >
                          {card.title}
                        </p>
                        <p
                          className={`text-[9.5px] font-mono tabular-nums truncate mt-0.5 ${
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
                        sizeOverridePx={dialSize - 16}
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
                sizeOverridePx={dialSize - 16}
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
              <span className="w-12" />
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
                sizePx={dialSize - 10}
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
                    const h12 = al.hour % 12 || 12;
                    const mer = al.hour >= 12 ? 'PM' : 'AM';
                    const timeStr = `${String(h12).padStart(2, '0')}:${String(al.minute).padStart(
                      2,
                      '0'
                    )} ${mer}`;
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
                            <button
                              type="button"
                              onClick={() => onDismissAlarm(al.id)}
                              className="px-2 py-0.5 rounded-lg text-[10px] font-bold text-slate-950 cursor-pointer"
                              style={{ backgroundColor: activePalette.primary }}
                            >
                              Stop
                            </button>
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
    </div>
  );
};
