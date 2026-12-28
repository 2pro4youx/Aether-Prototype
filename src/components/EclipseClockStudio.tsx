import React, { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  ArrowLeft,
  Bell,
  Flag,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Trash2,
  Watch,
} from 'lucide-react';
import { ColorPalette } from '../types';
import {
  EclipseClockAlarm,
  EclipseClockState,
  EclipseClockTab,
  EclipseClockTimer,
  formatAlarmTimeLabel,
  formatClockTimerDigits,
  formatStopwatchDigits,
  getStopwatchElapsedMs,
  getTimerRemainingMs,
} from '../utils/eclipseClock';

interface EclipseClockStudioProps {
  clockState: EclipseClockState;
  activePalette: ColorPalette;
  darkMode: boolean;
  viewMode: 'default' | 'vertical' | 'horizontal';
  isWideLayout: boolean;
  isDesktop: boolean;
  dockBottomPadPx: number;
  onSelectTab: (tab: EclipseClockTab) => void;
  onStartTimer: (durationMs: number, label?: string) => void;
  onToggleTimerPause: (timerId: string) => void;
  onResetTimer: (timerId: string) => void;
  onExtendTimer: (timerId: string, addMs: number) => void;
  onDeleteTimer: (timerId: string) => void;
  onStopwatchStartPause: () => void;
  onStopwatchLap: () => void;
  onStopwatchReset: () => void;
  onAddAlarm: (hour: number, minute: number, label: string, recurrence: EclipseClockAlarm['recurrence']) => void;
  onToggleAlarm: (alarmId: string) => void;
  onDismissAlarm: (alarmId: string) => void;
  onDeleteAlarm: (alarmId: string) => void;
  onBackToChat: () => void;
}

const TIMER_QUICK_PRESETS = [
  { label: '1m', ms: 60_000 },
  { label: '3m', ms: 3 * 60_000 },
  { label: '5m', ms: 5 * 60_000 },
  { label: '15m', ms: 15 * 60_000 },
  { label: '25m', ms: 25 * 60_000 },
];

export const EclipseClockStudio: React.FC<EclipseClockStudioProps> = ({
  clockState,
  activePalette,
  darkMode,
  viewMode,
  isWideLayout,
  isDesktop,
  dockBottomPadPx,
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
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [customMins, setCustomMins] = useState<string>('10');
  const [customSecs, setCustomSecs] = useState<string>('00');
  const [timerLabel, setTimerLabel] = useState<string>('Focus');
  const [alarmTime, setAlarmTime] = useState<string>(() => {
    const d = new Date(Date.now() + 30 * 60_000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });
  const [alarmLabel, setAlarmLabel] = useState<string>('Study Session');
  const [alarmRecurrence, setAlarmRecurrence] =
    useState<EclipseClockAlarm['recurrence']>('once');

  const isStopwatchRunning = clockState.stopwatch.status === 'running';

  // Fast 50ms tick ONLY while stopwatch is actively running in this view; otherwise smooth 1s tick
  useEffect(() => {
    const intervalMs = isStopwatchRunning ? 50 : 1000;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isStopwatchRunning]);

  const tzMeta = useMemo(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local Time';
    const d = new Date(nowMs);
    const shortPart =
      new Intl.DateTimeFormat([], { timeZoneName: 'short' })
        .formatToParts(d)
        .find((p) => p.type === 'timeZoneName')?.value || '';
    const timeStr = d.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
    const dateStr = d.toLocaleDateString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    return { zone, shortPart, timeStr, dateStr };
  }, [nowMs]);

  const runningTimers = clockState.timers.filter((t) => t.status === 'running');
  const primaryTimer: EclipseClockTimer | null =
    runningTimers[0] || clockState.timers[0] || null;
  const stopwatchElapsed = getStopwatchElapsedMs(clockState.stopwatch, nowMs);
  const stopwatchDigits = formatStopwatchDigits(stopwatchElapsed);
  const enabledAlarms = clockState.alarms.filter((a) => a.enabled || a.status === 'triggered');
  const nextAlarm = enabledAlarms[0] || clockState.alarms[0] || null;

  const isTallVariant = viewMode === 'vertical' || viewMode === 'horizontal';
  const showAllHorizontalCardsExpanded = isWideLayout && viewMode === 'horizontal';

  const handleLaunchCustomTimer = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Math.max(0, Math.min(999, parseInt(customMins || '0', 10) || 0));
    const secs = Math.max(0, Math.min(59, parseInt(customSecs || '0', 10) || 0));
    const totalMs = mins * 60_000 + secs * 1000;
    if (totalMs < 1000) return;
    onStartTimer(totalMs, timerLabel.trim() || 'Timer');
  };

  const handleCreateAlarmSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const [hStr, mStr] = alarmTime.split(':');
    const h = Math.max(0, Math.min(23, parseInt(hStr || '7', 10) || 0));
    const m = Math.max(0, Math.min(59, parseInt(mStr || '0', 10) || 0));
    onAddAlarm(h, m, alarmLabel.trim() || 'Alarm', alarmRecurrence);
  };

  const cardSurface = darkMode
    ? 'bg-white/[0.045] border-white/10 text-slate-100'
    : 'bg-white/80 border-slate-200/85 text-slate-900 shadow-sm';

  const renderTimerBody = (compact = false) => (
    <div className="space-y-2.5">
      {/* Quick Presets Row */}
      <div className="flex items-center gap-1 flex-wrap">
        {TIMER_QUICK_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => onStartTimer(preset.ms, timerLabel.trim() || `${preset.label} Timer`)}
            className={`px-2 py-1 rounded-lg border text-[10px] font-mono font-semibold tabular-nums transition cursor-pointer hover:brightness-110 active:scale-95 ${
              darkMode
                ? 'bg-white/[0.05] border-white/12 text-slate-200 hover:bg-white/12'
                : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200/75'
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Custom Timer Builder */}
      <form onSubmit={handleLaunchCustomTimer} className="flex items-center gap-1.5">
        <input
          type="text"
          value={timerLabel}
          onChange={(e) => setTimerLabel(e.target.value)}
          placeholder="Label"
          className={`min-w-0 flex-1 px-2 py-1 rounded-lg border text-[11px] outline-none ${
            darkMode
              ? 'bg-white/[0.04] border-white/12 text-white placeholder:text-slate-500'
              : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'
          }`}
        />
        <div className="flex items-center gap-0.5 shrink-0 font-mono text-[11px]">
          <input
            type="number"
            min={0}
            max={999}
            value={customMins}
            onChange={(e) => setCustomMins(e.target.value)}
            aria-label="Timer minutes"
            className={`w-10 px-1.5 py-1 rounded-lg border text-center tabular-nums outline-none ${
              darkMode
                ? 'bg-white/[0.04] border-white/12 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          />
          <span className="opacity-50 text-[10px]">m</span>
          <input
            type="number"
            min={0}
            max={59}
            value={customSecs}
            onChange={(e) => setCustomSecs(e.target.value)}
            aria-label="Timer seconds"
            className={`w-10 px-1.5 py-1 rounded-lg border text-center tabular-nums outline-none ${
              darkMode
                ? 'bg-white/[0.04] border-white/12 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          />
          <span className="opacity-50 text-[10px]">s</span>
        </div>
        <button
          type="submit"
          className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold text-slate-950 inline-flex items-center gap-1 shrink-0 cursor-pointer hover:opacity-95 active:scale-95 transition"
          style={{
            background: activePalette.isSolid
              ? activePalette.primary
              : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
          }}
        >
          <Play className="w-2.5 h-2.5 fill-current" />
          <span>Start</span>
        </button>
      </form>

      {/* Active & Recent Timers List */}
      {clockState.timers.length > 0 ? (
        <div className={`space-y-1.5 ${compact ? 'max-h-36 overflow-y-auto custom-scrollbar pr-0.5' : ''}`}>
          {clockState.timers.map((tm) => {
            const remMs = getTimerRemainingMs(tm, nowMs);
            const pct = Math.max(0, Math.min(100, Math.round(((tm.totalMs - remMs) / Math.max(1, tm.totalMs)) * 100)));
            const isRunning = tm.status === 'running';
            const isDone = tm.status === 'completed';
            return (
              <div
                key={tm.id}
                className={`p-2 rounded-xl border transition ${cardSurface}`}
                style={
                  isRunning || isDone
                    ? { borderColor: `${activePalette.primary}55` }
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold truncate">{tm.label}</p>
                    <p
                      className="text-sm font-mono font-bold tabular-nums leading-tight"
                      style={{ color: isRunning || isDone ? activePalette.primary : undefined }}
                    >
                      {isDone ? '00:00 · Done' : formatClockTimerDigits(remMs)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!isDone && (
                      <button
                        type="button"
                        onClick={() => onToggleTimerPause(tm.id)}
                        className={`p-1.5 rounded-lg border transition cursor-pointer ${
                          darkMode
                            ? 'bg-white/[0.06] border-white/12 hover:bg-white/12'
                            : 'bg-slate-100 border-slate-200 hover:bg-slate-200'
                        }`}
                        title={isRunning ? 'Pause timer' : 'Resume timer'}
                      >
                        {isRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onExtendTimer(tm.id, 60_000)}
                      className={`px-1.5 py-1 rounded-lg border text-[9.5px] font-mono font-semibold transition cursor-pointer ${
                        darkMode
                          ? 'bg-white/[0.05] border-white/12 hover:bg-white/12'
                          : 'bg-slate-100 border-slate-200 hover:bg-slate-200'
                      }`}
                      title="Add 1 minute"
                    >
                      +1m
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetTimer(tm.id)}
                      className={`p-1 rounded-lg transition cursor-pointer ${
                        darkMode ? 'text-slate-400 hover:text-white hover:bg-white/10' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200'
                      }`}
                      title="Reset timer"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTimer(tm.id)}
                      className={`p-1 rounded-lg transition cursor-pointer ${
                        darkMode ? 'text-slate-400 hover:text-rose-300 hover:bg-rose-500/15' : 'text-slate-500 hover:text-rose-600 hover:bg-rose-500/10'
                      }`}
                      title="Remove timer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div className={`mt-1.5 h-1 rounded-full overflow-hidden ${darkMode ? 'bg-white/10' : 'bg-slate-200'}`}>
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{
                      width: `${pct}%`,
                      background: `linear-gradient(90deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className={`text-[10.5px] font-mono opacity-65 text-center py-2`}>
          Pick a preset or tell Eclipse &ldquo;set a 5m timer&rdquo;.
        </p>
      )}
    </div>
  );

  const renderStopwatchBody = (compact = false) => (
    <div className="space-y-2.5">
      <div className={`p-3 rounded-xl border text-center space-y-2 ${cardSurface}`}>
        <div
          className="font-mono font-bold tabular-nums tracking-tight leading-none flex items-baseline justify-center gap-0.5"
          style={{
            textShadow: isStopwatchRunning ? `0 0 18px ${activePalette.primary}50` : undefined,
          }}
        >
          <span className="text-2xl">{stopwatchDigits.main}</span>
          <span className="text-sm opacity-70" style={{ color: activePalette.primary }}>
            .{stopwatchDigits.centis}
          </span>
        </div>
        <div className="flex items-center justify-center gap-1.5">
          <button
            type="button"
            onClick={onStopwatchStartPause}
            className="px-3 py-1 rounded-lg text-[10.5px] font-bold text-slate-950 inline-flex items-center gap-1 cursor-pointer hover:opacity-95 transition"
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
          </button>
          <button
            type="button"
            disabled={stopwatchElapsed === 0}
            onClick={onStopwatchLap}
            className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              darkMode
                ? 'bg-white/[0.06] border-white/12 text-slate-200 hover:bg-white/12'
                : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Flag className="w-2.5 h-2.5" />
            <span>Lap</span>
          </button>
          <button
            type="button"
            disabled={stopwatchElapsed === 0 && clockState.stopwatch.laps.length === 0}
            onClick={onStopwatchReset}
            className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              darkMode
                ? 'bg-white/[0.06] border-white/12 text-slate-300 hover:bg-white/12'
                : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {clockState.stopwatch.laps.length > 0 && (
        <div
          className={`space-y-1 ${
            compact ? 'max-h-24 overflow-y-auto custom-scrollbar' : 'max-h-36 overflow-y-auto custom-scrollbar'
          }`}
        >
          {clockState.stopwatch.laps.map((lap, idx) => {
            const lapNum = clockState.stopwatch.laps.length - idx;
            const split = formatStopwatchDigits(lap.lapMs);
            const tot = formatStopwatchDigits(lap.totalMs);
            return (
              <div
                key={lap.id}
                className={`px-2.5 py-1 rounded-lg border flex items-center justify-between text-[10.5px] font-mono tabular-nums ${cardSurface}`}
              >
                <span className="opacity-70">Lap {lapNum}</span>
                <span>
                  +{split.main}.{split.centis}
                </span>
                <span className="font-semibold" style={{ color: activePalette.primary }}>
                  {tot.main}.{tot.centis}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderAlarmBody = (compact = false) => (
    <div className="space-y-2.5">
      <form onSubmit={handleCreateAlarmSubmit} className="flex items-center gap-1.5 flex-wrap">
        <input
          type="time"
          value={alarmTime}
          onChange={(e) => setAlarmTime(e.target.value)}
          aria-label="Alarm time"
          className={`px-2 py-1 rounded-lg border text-[11px] font-mono tabular-nums outline-none ${
            darkMode
              ? 'bg-white/[0.05] border-white/12 text-white [color-scheme:dark]'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        />
        <input
          type="text"
          value={alarmLabel}
          onChange={(e) => setAlarmLabel(e.target.value)}
          placeholder="Alarm label"
          className={`min-w-0 flex-1 px-2 py-1 rounded-lg border text-[11px] outline-none ${
            darkMode
              ? 'bg-white/[0.05] border-white/12 text-white placeholder:text-slate-500'
              : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'
          }`}
        />
        <button
          type="button"
          onClick={() =>
            setAlarmRecurrence((prev) =>
              prev === 'once' ? 'daily' : prev === 'daily' ? 'weekdays' : 'once'
            )
          }
          className={`px-2 py-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
            darkMode
              ? 'bg-white/[0.05] border-white/12 text-slate-300'
              : 'bg-slate-100 border-slate-200 text-slate-700'
          }`}
          title="Repeat cadence"
        >
          {alarmRecurrence === 'once' ? 'Once' : alarmRecurrence === 'daily' ? 'Daily' : 'Weekdays'}
        </button>
        <button
          type="submit"
          className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold text-slate-950 inline-flex items-center gap-1 cursor-pointer hover:opacity-95 transition"
          style={{
            background: activePalette.isSolid
              ? activePalette.primary
              : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
          }}
        >
          <Plus className="w-3 h-3" />
          <span>Add</span>
        </button>
      </form>

      {clockState.alarms.length > 0 ? (
        <div className={`space-y-1.5 ${compact ? 'max-h-32 overflow-y-auto custom-scrollbar' : ''}`}>
          {clockState.alarms.map((al) => {
            const isTriggered = al.status === 'triggered';
            return (
              <div
                key={al.id}
                className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 ${cardSurface}`}
                style={
                  isTriggered || al.enabled
                    ? { borderColor: `${activePalette.primary}${isTriggered ? '85' : '45'}` }
                    : undefined
                }
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="font-mono text-xs font-bold tabular-nums"
                      style={isTriggered || al.enabled ? { color: activePalette.primary } : undefined}
                    >
                      {formatAlarmTimeLabel(al.hour, al.minute)}
                    </span>
                    <span className="text-[9.5px] font-mono opacity-65">
                      {al.recurrence === 'once' ? 'Once' : al.recurrence === 'daily' ? 'Daily' : 'Weekdays'}
                    </span>
                  </div>
                  <p className="text-[11px] font-medium truncate opacity-85">{al.label}</p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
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
                      className={`px-2 py-0.5 rounded-lg border text-[10px] font-semibold cursor-pointer transition ${
                        al.enabled
                          ? 'text-slate-950 border-transparent'
                          : darkMode
                          ? 'bg-white/[0.05] border-white/12 text-slate-400'
                          : 'bg-slate-100 border-slate-200 text-slate-500'
                      }`}
                      style={al.enabled ? { backgroundColor: activePalette.primary } : undefined}
                    >
                      {al.enabled ? 'On' : 'Off'}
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
      ) : (
        <p className="text-[10.5px] font-mono opacity-65 text-center py-2">
          No alarms yet · Schedule one above or ask Eclipse.
        </p>
      )}
    </div>
  );

  const selectorCards: Array<{
    id: EclipseClockTab;
    title: string;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
    badge: string;
    activeGlow: boolean;
  }> = [
    {
      id: 'timer',
      title: 'Timer',
      icon: Timer,
      badge: primaryTimer
        ? primaryTimer.status === 'completed'
          ? 'Done'
          : formatClockTimerDigits(getTimerRemainingMs(primaryTimer, nowMs))
        : 'Ready',
      activeGlow: runningTimers.length > 0,
    },
    {
      id: 'stopwatch',
      title: 'Stopwatch',
      icon: Watch,
      badge:
        stopwatchElapsed > 0 || isStopwatchRunning
          ? `${stopwatchDigits.main}.${stopwatchDigits.centis}`
          : '00:00.00',
      activeGlow: isStopwatchRunning,
    },
    {
      id: 'alarm',
      title: 'Alarm',
      icon: AlarmClock,
      badge: nextAlarm
        ? `${formatAlarmTimeLabel(nextAlarm.hour, nextAlarm.minute)}`
        : `${clockState.alarms.length} set`,
      activeGlow: clockState.alarms.some((a) => a.enabled || a.status === 'triggered'),
    },
  ];

  return (
    <div
      className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 pt-3 text-xs custom-scrollbar eclipse-scroll-surface relative z-10"
      style={{ paddingBottom: `${dockBottomPadPx + 10}px` }}
    >
      {/* Top Studio Strip: Timezone & Return to Chat */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span
          className={`text-[10px] font-mono tracking-wide truncate ${
            darkMode ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          {tzMeta.zone}
          {tzMeta.shortPart ? ` · ${tzMeta.shortPart}` : ''}
        </span>
        <button
          type="button"
          onClick={onBackToChat}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-semibold shrink-0 transition cursor-pointer ${
            darkMode
              ? 'bg-white/[0.05] border-white/12 text-slate-300 hover:text-white hover:bg-white/10'
              : 'bg-white/85 border-slate-200 text-slate-700 hover:bg-white'
          }`}
        >
          <ArrowLeft className="w-2.5 h-2.5" />
          <span>Chat</span>
        </button>
      </div>

      {/* Centered Glowing Real-Time Code-Type Clock */}
      <div
        className={`relative rounded-2xl border overflow-hidden mb-3 ${
          isTallVariant ? 'py-5 px-4' : 'py-3.5 px-3'
        } ${
          darkMode
            ? 'bg-slate-950/60 border-white/12'
            : 'bg-white/85 border-slate-200/90 shadow-sm'
        }`}
      >
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at 50% 45%, ${activePalette.primary}22 0%, ${activePalette.accent}0a 42%, transparent 74%)`,
          }}
        />
        <div className="relative z-10 flex flex-col items-center text-center">
          <div
            className={`font-mono font-semibold tabular-nums tracking-tight leading-none select-none ${
              showAllHorizontalCardsExpanded
                ? 'text-3xl md:text-4xl'
                : isTallVariant
                ? 'text-3xl'
                : isDesktop
                ? 'text-[26px]'
                : 'text-2xl'
            } ${darkMode ? 'text-white' : 'text-slate-950'}`}
            style={{
              textShadow: darkMode
                ? `0 0 24px ${activePalette.primary}68, 0 0 8px ${activePalette.accent}42`
                : `0 0 14px ${activePalette.primary}30`,
            }}
          >
            {tzMeta.timeStr}
          </div>
          <p
            className={`mt-1.5 text-[10.5px] font-mono tracking-wider uppercase ${
              darkMode ? 'text-slate-300/80' : 'text-slate-600'
            }`}
          >
            {tzMeta.dateStr}
            {runningTimers.length > 0 && (
              <span style={{ color: activePalette.primary }}>
                {' '}
                · {runningTimers.length} timer{runningTimers.length > 1 ? 's' : ''} active
              </span>
            )}
          </p>
        </div>
      </div>

      {/* View Mode Variant 1: Wide Horizontal Split -> 3 Interactive Horizontal Cards Side-by-Side */}
      {showAllHorizontalCardsExpanded ? (
        <div className="grid grid-cols-3 gap-2.5 items-start">
          <div
            className={`p-3 rounded-2xl border space-y-2.5 ${cardSurface}`}
            style={
              runningTimers.length > 0
                ? { borderColor: `${activePalette.primary}55` }
                : undefined
            }
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="flex items-center gap-1.5 text-[11px] font-bold">
                <Timer className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                Timer
              </span>
              <span className="text-[10px] font-mono opacity-70 tabular-nums">
                {runningTimers.length} running
              </span>
            </div>
            {renderTimerBody(false)}
          </div>

          <div
            className={`p-3 rounded-2xl border space-y-2.5 ${cardSurface}`}
            style={
              isStopwatchRunning
                ? { borderColor: `${activePalette.primary}55` }
                : undefined
            }
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="flex items-center gap-1.5 text-[11px] font-bold">
                <Watch className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                Stopwatch
              </span>
              <span className="text-[10px] font-mono opacity-70 tabular-nums">
                {clockState.stopwatch.laps.length} laps
              </span>
            </div>
            {renderStopwatchBody(false)}
          </div>

          <div
            className={`p-3 rounded-2xl border space-y-2.5 ${cardSurface}`}
            style={
              enabledAlarms.length > 0
                ? { borderColor: `${activePalette.primary}55` }
                : undefined
            }
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="flex items-center gap-1.5 text-[11px] font-bold">
                <AlarmClock className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                Alarm
              </span>
              <span className="text-[10px] font-mono opacity-70 tabular-nums">
                {enabledAlarms.length} active
              </span>
            </div>
            {renderAlarmBody(false)}
          </div>
        </div>
      ) : (
        /* View Mode Variant 2 (Default Compact & Vertical Tall): 3 Horizontal Mode Cards Row + Interactive Tool Panel Below */
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            {selectorCards.map((card) => {
              const Icon = card.icon;
              const selected = clockState.activeTool === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onSelectTab(card.id)}
                  className={`p-2 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between gap-1 min-w-0 ${
                    selected
                      ? darkMode
                        ? 'bg-white/[0.09] text-white'
                        : 'bg-white text-slate-950 shadow-sm'
                      : darkMode
                      ? 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.06]'
                      : 'bg-white/60 border-slate-200/80 text-slate-700 hover:bg-white/90'
                  }`}
                  style={
                    selected
                      ? {
                          borderColor: `${activePalette.primary}85`,
                          boxShadow: `0 4px 18px -6px ${activePalette.primary}50`,
                        }
                      : undefined
                  }
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <Icon
                      className="w-3.5 h-3.5 shrink-0"
                      style={{
                        color: selected || card.activeGlow ? activePalette.primary : undefined,
                      }}
                    />
                    {card.activeGlow && (
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: activePalette.primary,
                          boxShadow: `0 0 6px ${activePalette.primary}`,
                        }}
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold leading-tight truncate">{card.title}</p>
                    <p
                      className={`text-[9.5px] font-mono tabular-nums truncate mt-0.5 ${
                        selected ? 'opacity-90' : 'opacity-65'
                      }`}
                    >
                      {card.badge}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div
            className={`p-2.5 rounded-2xl border ${
              darkMode
                ? 'bg-slate-900/55 border-white/10'
                : 'bg-white/75 border-slate-200/80'
            }`}
          >
            {clockState.activeTool === 'timer'
              ? renderTimerBody(!isTallVariant)
              : clockState.activeTool === 'stopwatch'
              ? renderStopwatchBody(!isTallVariant)
              : renderAlarmBody(!isTallVariant)}
          </div>

          {/* Vertical Tall Mode extra live summary card so Vertical View feels rich & balanced */}
          {viewMode === 'vertical' && (
            <div
              className={`px-3 py-2 rounded-xl border flex items-center justify-between text-[10px] font-mono ${cardSurface}`}
            >
              <span className="flex items-center gap-1.5 opacity-80">
                <Bell className="w-3 h-3" style={{ color: activePalette.primary }} />
                Automated popups active
              </span>
              <span className="tabular-nums opacity-70">
                ≤3m pinned · &gt;3m 3s
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
