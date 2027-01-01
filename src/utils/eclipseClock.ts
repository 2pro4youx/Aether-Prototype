export type EclipseClockTab = 'timer' | 'stopwatch' | 'alarm';

export interface EclipseClockTimer {
  id: string;
  label: string;
  totalMs: number;
  remainingMs: number;
  endsAt: number | null;
  startedAt: number | null;
  status: 'running' | 'paused' | 'completed';
  createdAt: number;
  completedAt?: number;
  lastMilestoneKey?: string;
}

export interface EclipseStopwatchLap {
  id: string;
  lapMs: number;
  totalMs: number;
}

export interface EclipseClockStopwatch {
  status: 'idle' | 'running' | 'paused';
  accumulatedMs: number;
  startedAt: number | null;
  laps: EclipseStopwatchLap[];
}

export interface EclipseClockAlarm {
  id: string;
  label: string;
  hour: number;
  minute: number;
  enabled: boolean;
  recurrence: 'once' | 'daily' | 'weekdays';
  nextTriggerAt: number | null;
  triggeredAt?: number;
  status: 'scheduled' | 'triggered' | 'off';
}

export interface EclipseClockMilestoneAlert {
  id: string;
  timerId: string;
  label: string;
  message: string;
  remainingMs: number;
  totalMs: number;
  createdAt: number;
  kind: 'checkpoint' | 'completed' | 'alarm';
}

export interface EclipseClockPreferences {
  hourFormat: '12' | '24';
  timezoneMode: 'system' | 'custom';
  customTimeZone: string;
}

export interface EclipseClockState {
  timers: EclipseClockTimer[];
  stopwatch: EclipseClockStopwatch;
  alarms: EclipseClockAlarm[];
  activeTool: EclipseClockTab;
  preferences: EclipseClockPreferences;
}

export const ECLIPSE_CLOCK_STORAGE_KEY = 'aether_eclipse_clock_v1';
export const ECLIPSE_CLOCK_CHANGE_EVENT = 'aether-eclipse-clock-changed';

export const SMALL_TIMER_THRESHOLD_MS = 3 * 60_000; // <= 3 minutes stays visible while running
export const FINAL_STRETCH_THRESHOLD_MS = 60_000; // pop back up in last 60s of long timers

export function getSystemTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function resolveEffectiveTimeZone(prefs?: Partial<EclipseClockPreferences>): string {
  if (prefs?.timezoneMode === 'custom' && typeof prefs.customTimeZone === 'string' && prefs.customTimeZone.trim()) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: prefs.customTimeZone.trim() }).format(new Date());
      return prefs.customTimeZone.trim();
    } catch {
      return getSystemTimeZone();
    }
  }
  return getSystemTimeZone();
}

export function createDefaultEclipseClockPreferences(): EclipseClockPreferences {
  return {
    hourFormat: '12',
    timezoneMode: 'system',
    customTimeZone: getSystemTimeZone(),
  };
}

export function createDefaultEclipseClockState(): EclipseClockState {
  return {
    timers: [],
    stopwatch: {
      status: 'idle',
      accumulatedMs: 0,
      startedAt: null,
      laps: [],
    },
    alarms: [],
    activeTool: 'timer',
    preferences: createDefaultEclipseClockPreferences(),
  };
}

export function computeNextAlarmTriggerAt(
  hour: number,
  minute: number,
  recurrence: EclipseClockAlarm['recurrence'],
  fromMs = Date.now()
): number {
  const now = new Date(fromMs);
  const candidate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    Math.max(0, Math.min(23, hour)),
    Math.max(0, Math.min(59, minute)),
    0,
    0
  );
  if (candidate.getTime() <= fromMs + 1000) {
    candidate.setDate(candidate.getDate() + 1);
  }
  if (recurrence === 'weekdays') {
    while (candidate.getDay() === 0 || candidate.getDay() === 6) {
      candidate.setDate(candidate.getDate() + 1);
    }
  }
  return candidate.getTime();
}

export function normalizeEclipseClockState(raw: unknown): EclipseClockState {
  const base = createDefaultEclipseClockState();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<EclipseClockState>;

  const timers: EclipseClockTimer[] = Array.isArray(obj.timers)
    ? obj.timers
        .filter((t): t is EclipseClockTimer => Boolean(t && typeof t === 'object' && t.id))
        .slice(0, 12)
        .map((t) => ({
          id: String(t.id),
          label: typeof t.label === 'string' && t.label.trim() ? t.label.trim() : 'Timer',
          totalMs: Math.max(1000, Number(t.totalMs) || 60_000),
          remainingMs: Math.max(0, Number(t.remainingMs) || 0),
          endsAt: typeof t.endsAt === 'number' && Number.isFinite(t.endsAt) ? t.endsAt : null,
          startedAt:
            typeof t.startedAt === 'number' && Number.isFinite(t.startedAt) ? t.startedAt : null,
          status:
            t.status === 'running' || t.status === 'paused' || t.status === 'completed'
              ? t.status
              : 'paused',
          createdAt: typeof t.createdAt === 'number' ? t.createdAt : Date.now(),
          completedAt: typeof t.completedAt === 'number' ? t.completedAt : undefined,
          lastMilestoneKey: typeof t.lastMilestoneKey === 'string' ? t.lastMilestoneKey : undefined,
        }))
    : [];

  const sw = obj.stopwatch && typeof obj.stopwatch === 'object' ? obj.stopwatch : base.stopwatch;
  const stopwatch: EclipseClockStopwatch = {
    status: sw.status === 'running' || sw.status === 'paused' ? sw.status : 'idle',
    accumulatedMs: Math.max(0, Number(sw.accumulatedMs) || 0),
    startedAt: typeof sw.startedAt === 'number' && Number.isFinite(sw.startedAt) ? sw.startedAt : null,
    laps: Array.isArray(sw.laps)
      ? sw.laps
          .filter((l) => l && typeof l === 'object' && l.id)
          .slice(0, 50)
          .map((l) => ({
            id: String(l.id),
            lapMs: Math.max(0, Number(l.lapMs) || 0),
            totalMs: Math.max(0, Number(l.totalMs) || 0),
          }))
      : [],
  };

  const alarms: EclipseClockAlarm[] = Array.isArray(obj.alarms)
    ? obj.alarms
        .filter((a): a is EclipseClockAlarm => Boolean(a && typeof a === 'object' && a.id))
        .slice(0, 20)
        .map((a) => ({
          id: String(a.id),
          label: typeof a.label === 'string' && a.label.trim() ? a.label.trim() : 'Alarm',
          hour: Math.max(0, Math.min(23, Math.floor(Number(a.hour) || 0))),
          minute: Math.max(0, Math.min(59, Math.floor(Number(a.minute) || 0))),
          enabled: Boolean(a.enabled),
          recurrence:
            a.recurrence === 'daily' || a.recurrence === 'weekdays' ? a.recurrence : 'once',
          nextTriggerAt:
            typeof a.nextTriggerAt === 'number' && Number.isFinite(a.nextTriggerAt)
              ? a.nextTriggerAt
              : null,
          triggeredAt: typeof a.triggeredAt === 'number' ? a.triggeredAt : undefined,
          status:
            a.status === 'scheduled' || a.status === 'triggered' || a.status === 'off'
              ? a.status
              : a.enabled
              ? 'scheduled'
              : 'off',
        }))
    : [];

  const activeTool: EclipseClockTab =
    obj.activeTool === 'stopwatch' || obj.activeTool === 'alarm' ? obj.activeTool : 'timer';

  const rawPrefs =
    obj.preferences && typeof obj.preferences === 'object' ? obj.preferences : base.preferences;
  const preferences: EclipseClockPreferences = {
    hourFormat: rawPrefs.hourFormat === '24' ? '24' : '12',
    timezoneMode: rawPrefs.timezoneMode === 'custom' ? 'custom' : 'system',
    customTimeZone:
      typeof rawPrefs.customTimeZone === 'string' && rawPrefs.customTimeZone.trim()
        ? rawPrefs.customTimeZone.trim()
        : getSystemTimeZone(),
  };

  return { timers, stopwatch, alarms, activeTool, preferences };
}

export function loadEclipseClockState(): EclipseClockState {
  if (typeof window === 'undefined') return createDefaultEclipseClockState();
  try {
    const raw = localStorage.getItem(ECLIPSE_CLOCK_STORAGE_KEY);
    if (!raw) return createDefaultEclipseClockState();
    return normalizeEclipseClockState(JSON.parse(raw));
  } catch {
    return createDefaultEclipseClockState();
  }
}

export function saveEclipseClockState(
  state: EclipseClockState,
  options?: { silent?: boolean; source?: string }
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ECLIPSE_CLOCK_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
  if (!options?.silent) {
    window.dispatchEvent(
      new CustomEvent<{ state: EclipseClockState; source?: string }>(ECLIPSE_CLOCK_CHANGE_EVENT, {
        detail: { state, source: options?.source },
      })
    );
  }
}

export function dismissEclipseAlarmInStorage(alarmId: string, source = 'app'): EclipseClockState {
  const cur = loadEclipseClockState();
  const now = Date.now();
  const next: EclipseClockState = {
    ...cur,
    alarms: cur.alarms.map((a) => {
      if (a.id !== alarmId) return a;
      if (a.recurrence !== 'once') {
        return {
          ...a,
          enabled: true,
          status: 'scheduled',
          triggeredAt: undefined,
          nextTriggerAt: computeNextAlarmTriggerAt(a.hour, a.minute, a.recurrence, now + 60_000),
        };
      }
      return { ...a, enabled: false, status: 'off', nextTriggerAt: null, triggeredAt: undefined };
    }),
  };
  saveEclipseClockState(next, { source });
  return next;
}

export function snoozeEclipseAlarmInStorage(
  alarmId: string,
  minutes = 5,
  source = 'app'
): EclipseClockState {
  const cur = loadEclipseClockState();
  const now = Date.now();
  const snoozeMs = Math.max(1, Math.round(minutes)) * 60_000;
  const next: EclipseClockState = {
    ...cur,
    alarms: cur.alarms.map((a) => {
      if (a.id !== alarmId) return a;
      return {
        ...a,
        enabled: true,
        status: 'scheduled',
        triggeredAt: undefined,
        nextTriggerAt: now + snoozeMs,
      };
    }),
  };
  saveEclipseClockState(next, { source });
  return next;
}

export function dismissCompletedTimerInStorage(timerId: string, source = 'app'): EclipseClockState {
  const cur = loadEclipseClockState();
  const next: EclipseClockState = {
    ...cur,
    timers: cur.timers.filter((t) => t.id !== timerId),
  };
  saveEclipseClockState(next, { source });
  return next;
}

export function formatClockDurationShort(ms: number): string {
  const totalSecs = Math.max(1, Math.round(ms / 1000));
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  if (hrs > 0) {
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  }
  if (mins > 0) {
    return secs > 0 && mins < 5 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  return `${secs}s`;
}

export function getTimerRemainingMs(timer: EclipseClockTimer, nowMs = Date.now()): number {
  if (timer.status === 'completed') return 0;
  if (timer.status === 'running' && timer.endsAt !== null) {
    return Math.max(0, timer.endsAt - nowMs);
  }
  return Math.max(0, timer.remainingMs);
}

export function getStopwatchElapsedMs(sw: EclipseClockStopwatch, nowMs = Date.now()): number {
  if (sw.status === 'running' && sw.startedAt !== null) {
    return Math.max(0, sw.accumulatedMs + Math.max(0, nowMs - sw.startedAt));
  }
  return Math.max(0, sw.accumulatedMs);
}

export function formatClockTimerDigits(ms: number): string {
  const totalSecs = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatStopwatchDigits(ms: number): { main: string; centis: string } {
  const clamped = Math.max(0, Math.floor(ms));
  const totalSecs = Math.floor(clamped / 1000);
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  const cs = Math.floor((clamped % 1000) / 10);
  const main =
    hrs > 0
      ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return {
    main,
    centis: String(cs).padStart(2, '0'),
  };
}

export function formatAlarmTimeLabel(
  hour: number,
  minute: number,
  hourFormat: '12' | '24' = '12'
): string {
  const h24 = Math.max(0, Math.min(23, Math.floor(hour)));
  const min = Math.max(0, Math.min(59, Math.floor(minute)));
  if (hourFormat === '24') {
    return `${String(h24).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  const h12 = h24 % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(min).padStart(2, '0')} ${h24 >= 12 ? 'PM' : 'AM'}`;
}

export function isSmallTimerDuration(totalMs: number): boolean {
  return totalMs <= SMALL_TIMER_THRESHOLD_MS;
}

/**
 * Evaluate non-AI automated checkpoint reminder messages as a long timer counts down.
 * Returns null if no new milestone crossed, or { milestoneKey, message } once per threshold.
 */
export function evaluateTimerAutomatedMilestone(
  timer: EclipseClockTimer,
  nowMs = Date.now()
): { milestoneKey: string; message: string } | null {
  if (timer.status !== 'running' || timer.endsAt === null) return null;
  const remaining = Math.max(0, timer.endsAt - nowMs);
  if (remaining <= 0) return null;

  const total = Math.max(1000, timer.totalMs);
  const elapsed = total - remaining;
  const progress = elapsed / total;

  // Avoid noisy checkpoints for very short timers (which stay pinned live anyway)
  if (total <= SMALL_TIMER_THRESHOLD_MS) return null;

  const label = timer.label || 'Timer';

  // Priority ordered from closest to completion backwards so a tab resume never double-fires stale checkpoints
  if (remaining <= 60_000 && remaining > 50_000 && total >= 120_000) {
    return {
      milestoneKey: `${timer.id}:final-1m`,
      message: `${label} · Less than 1m left`,
    };
  }
  if (remaining <= 5 * 60_000 && remaining > 4 * 60_000 + 45_000 && total >= 10 * 60_000) {
    return {
      milestoneKey: `${timer.id}:left-5m`,
      message: `${label} · 5 minutes remaining`,
    };
  }
  if (progress >= 0.75 && progress < 0.79 && remaining > 70_000) {
    return {
      milestoneKey: `${timer.id}:pct-75`,
      message: `${label} · 25% left (${formatClockTimerDigits(remaining)})`,
    };
  }
  if (progress >= 0.5 && progress < 0.54 && remaining > 90_000) {
    return {
      milestoneKey: `${timer.id}:pct-50`,
      message: `${label} · Halfway (${formatClockTimerDigits(remaining)} left)`,
    };
  }

  return null;
}

export function playSoftTickOrAlarmChime(kind: 'checkpoint' | 'completed' | 'alarm' = 'completed'): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const note = (freq: number, offset: number, dur: number, gainPeak: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'checkpoint' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.03);
    };

    if (kind === 'checkpoint') {
      note(659.25, 0, 0.14, 0.028);
    } else if (kind === 'alarm') {
      note(587.33, 0, 0.22, 0.06);
      note(783.99, 0.16, 0.24, 0.065);
      note(1046.5, 0.34, 0.42, 0.075);
    } else {
      note(523.25, 0, 0.2, 0.055);
      note(783.99, 0.14, 0.32, 0.068);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1000);
  } catch {
    // Ignore WebAudio restrictions cleanly
  }
}
