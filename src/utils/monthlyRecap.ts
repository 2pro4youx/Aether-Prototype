import { AuditLog, TaskItem, Workspace } from '../types';
import { EclipseCycleSpec } from './eclipseCycles';

export const MONTHLY_RECAP_SEEN_KEY = 'aether_monthly_recap_seen_v1';
export const OPEN_MONTHLY_RECAP_EVENT = 'aether-open-monthly-recap';

export interface MonthlyRecapDailyBar {
  day: number;
  dateKey: string;
  seconds: number;
  hours: number;
  intensity: number; // 0..1 relative to month max
}

export interface MonthlyRecapWorkspaceStat {
  id: string;
  name: string;
  folder: string;
  color: string;
  seconds: number;
  interactions: number;
  percentage: number;
}

export interface MonthlyRecapMonthOption {
  monthKey: string; // YYYY-MM
  label: string; // December 2026
  shortLabel: string; // Dec '26
}

export interface MonthlyRecapStats {
  monthKey: string;
  monthName: string;
  year: number;
  shortMonthLabel: string;
  daysInMonth: number;
  daysRemainingInclusive: number;
  isCurrentMonth: boolean;
  isLastFiveDays: boolean;
  totalMonthSeconds: number;
  previousMonthSeconds: number;
  deltaVsPrevPercent: number | null;
  dailyAverageSeconds: number;
  activeDaysCount: number;
  consistencyPct: number;
  longestStreakDays: number;
  peakDay: {
    dateKey: string;
    label: string;
    seconds: number;
  } | null;
  dailyBars: MonthlyRecapDailyBar[];
  topWorkspaces: MonthlyRecapWorkspaceStat[];
  topFolder: {
    name: string;
    seconds: number;
    workspaceCount: number;
  } | null;
  totalAllTimeSeconds: number;
  totalInteractions: number;
  monthAuditCount: number;
  categoryCounts: {
    ai: number;
    note: number;
    source: number;
    task: number;
    system: number;
  };
  topAuditCategory: string;
  tasksCompleted: number;
  tasksTotal: number;
  taskCompletionPct: number;
  archetype: {
    title: string;
    subtitle: string;
  };
  lunarCycleName: string;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function getMonthlyRecapMonthKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getDaysInMonthForDate(date: Date = new Date()): number {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
}

/**
 * Returns how many calendar days remain in the month INCLUDING today.
 * e.g. On Dec 27 of a 31-day month => 5 days remaining (27, 28, 29, 30, 31).
 */
export function getDaysRemainingInMonthInclusive(date: Date = new Date()): number {
  const totalDays = getDaysInMonthForDate(date);
  return Math.max(1, totalDays - date.getDate() + 1);
}

/**
 * True during the last 5 calendar days of the month (e.g. 27–31 for a 31-day month,
 * 26–30 for a 30-day month, 24–28/25–29 for Feb).
 */
export function isLastFiveDaysOfMonth(date: Date = new Date()): boolean {
  const totalDays = getDaysInMonthForDate(date);
  return date.getDate() >= totalDays - 4;
}

export function hasSeenMonthlyRecap(monthKey: string): boolean {
  try {
    const raw = localStorage.getItem(MONTHLY_RECAP_SEEN_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Record<string, number>;
    return Boolean(parsed && parsed[monthKey]);
  } catch {
    return false;
  }
}

export function markMonthlyRecapSeen(monthKey: string): void {
  try {
    const raw = localStorage.getItem(MONTHLY_RECAP_SEEN_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const next = parsed && typeof parsed === 'object' ? { ...parsed } : {};
    next[monthKey] = Date.now();
    localStorage.setItem(MONTHLY_RECAP_SEEN_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Prevents Eclipse Wrapped / Monthly Recap from appearing for brand-new users
 * who have virtually no study time, completed tasks, or workspace activity yet.
 */
export function hasEligibleMonthlyRecapActivity(params: {
  dailyStudySeconds?: Record<string, number>;
  workspaceSeconds?: Record<string, number>;
  workspaceInteractions?: Record<string, number>;
  auditLogs?: AuditLog[];
  tasks?: TaskItem[];
  workspaces?: Workspace[];
}): boolean {
  const dailyMap = params.dailyStudySeconds || {};
  const wsSecMap = params.workspaceSeconds || {};
  const wsIntMap = params.workspaceInteractions || {};
  const logs = params.auditLogs || [];
  const tasks = params.tasks || [];
  const workspaces = params.workspaces || [];

  let totalDailySeconds = 0;
  let activeDays = 0;
  for (const secs of Object.values(dailyMap)) {
    const val = Math.max(0, secs || 0);
    if (val > 0) {
      totalDailySeconds += val;
      activeDays += 1;
    }
  }

  let totalWorkspaceSeconds = 0;
  for (const secs of Object.values(wsSecMap)) {
    totalWorkspaceSeconds += Math.max(0, secs || 0);
  }

  let totalInteractions = 0;
  for (const count of Object.values(wsIntMap)) {
    totalInteractions += Math.max(0, count || 0);
  }

  const completedTasksCount = tasks.filter((t) => Boolean(t.completed)).length;
  const meaningfulLogCount = logs.length;

  // Qualify if the user has logged >= 5 min total focus, studied across 2+ days,
  // completed 2+ tasks, or recorded meaningful workspace usage beyond initial setup.
  if (totalDailySeconds >= 300 || totalWorkspaceSeconds >= 300) return true;
  if (activeDays >= 2) return true;
  if (completedTasksCount >= 2) return true;
  if (workspaces.length >= 1 && (totalInteractions >= 8 || meaningfulLogCount >= 6)) return true;

  return false;
}

function parseMonthKey(monthKey: string): { year: number; monthIndex: number } {
  const [yStr, mStr] = monthKey.split('-');
  const y = parseInt(yStr || '', 10);
  const m = parseInt(mStr || '', 10);
  const now = new Date();
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  }
  return { year: y, monthIndex: m - 1 };
}

function extractAuditMonthKey(log: AuditLog): string | null {
  const raw = log.fullTimestamp || log.timestamp || '';
  if (!raw) return null;
  const isoMatch = raw.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}`;
  }
  const parsed = Date.parse(raw);
  if (Number.isFinite(parsed)) {
    const d = new Date(parsed);
    return getMonthlyRecapMonthKey(d);
  }
  return null;
}

export function getAvailableRecapMonths(
  dailyStudySeconds: Record<string, number>,
  auditLogs: AuditLog[],
  now: Date = new Date()
): MonthlyRecapMonthOption[] {
  const keys = new Set<string>([getMonthlyRecapMonthKey(now)]);
  for (const [dateKey, secs] of Object.entries(dailyStudySeconds || {})) {
    if (secs > 0 && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      keys.add(dateKey.slice(0, 7));
    }
  }
  for (const log of auditLogs || []) {
    const mk = extractAuditMonthKey(log);
    if (mk) keys.add(mk);
  }

  return Array.from(keys)
    .sort((a, b) => b.localeCompare(a))
    .map((mk) => {
      const { year, monthIndex } = parseMonthKey(mk);
      return {
        monthKey: mk,
        label: `${MONTH_NAMES[monthIndex]} ${year}`,
        shortLabel: `${SHORT_MONTH_NAMES[monthIndex]} '${String(year).slice(-2)}`,
      };
    });
}

export function formatRecapDurationCompact(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  if (hrs > 0) {
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  }
  if (mins > 0) return `${mins}m`;
  if (secs > 0) return `${secs}s`;
  return '0m';
}

export function computeMonthlyRecapStats(params: {
  monthKey?: string;
  dailyStudySeconds: Record<string, number>;
  workspaceSeconds: Record<string, number>;
  workspaceInteractions: Record<string, number>;
  workspaces: Workspace[];
  folders: string[];
  auditLogs: AuditLog[];
  tasks?: TaskItem[];
  activeCycle: EclipseCycleSpec;
  now?: Date;
}): MonthlyRecapStats {
  const now = params.now || new Date();
  const currentMonthKey = getMonthlyRecapMonthKey(now);
  const monthKey = params.monthKey || currentMonthKey;
  const { year, monthIndex } = parseMonthKey(monthKey);
  const monthName = MONTH_NAMES[monthIndex];
  const shortMonthLabel = SHORT_MONTH_NAMES[monthIndex];
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const isCurrentMonth = monthKey === currentMonthKey;
  const isLastFiveDays = isCurrentMonth && isLastFiveDaysOfMonth(now);
  const daysRemainingInclusive = isCurrentMonth ? getDaysRemainingInMonthInclusive(now) : 0;

  // Daily focus breakdown across this month
  const dailyMap = params.dailyStudySeconds || {};
  let totalMonthSeconds = 0;
  let activeDaysCount = 0;
  let longestStreakDays = 0;
  let currentRun = 0;
  let peakDayRaw: { dateKey: string; day: number; seconds: number } | null = null;
  const rawBars: Array<{ day: number; dateKey: string; seconds: number }> = [];

  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const secs = Math.max(0, Math.round(dailyMap[dateKey] || 0));
    rawBars.push({ day, dateKey, seconds: secs });
    totalMonthSeconds += secs;
    if (secs > 0) {
      activeDaysCount += 1;
      currentRun += 1;
      if (currentRun > longestStreakDays) longestStreakDays = currentRun;
      if (!peakDayRaw || secs > peakDayRaw.seconds) {
        peakDayRaw = { dateKey, day, seconds: secs };
      }
    } else {
      currentRun = 0;
    }
  }

  const maxDaySeconds = rawBars.reduce((acc, b) => Math.max(acc, b.seconds), 0);
  const dailyBars: MonthlyRecapDailyBar[] = rawBars.map((b) => ({
    day: b.day,
    dateKey: b.dateKey,
    seconds: b.seconds,
    hours: Number((b.seconds / 3600).toFixed(2)),
    intensity: maxDaySeconds > 0 ? b.seconds / maxDaySeconds : 0,
  }));

  // Previous month total for real comparison
  const prevMonthDate = new Date(year, monthIndex - 1, 1);
  const prevMonthPrefix = getMonthlyRecapMonthKey(prevMonthDate);
  let previousMonthSeconds = 0;
  for (const [dk, secs] of Object.entries(dailyMap)) {
    if (dk.startsWith(prevMonthPrefix) && secs > 0) {
      previousMonthSeconds += Math.round(secs);
    }
  }
  const deltaVsPrevPercent =
    previousMonthSeconds > 0
      ? Math.round(((totalMonthSeconds - previousMonthSeconds) / previousMonthSeconds) * 100)
      : null;

  const elapsedDaysInScope = isCurrentMonth ? Math.max(1, now.getDate()) : daysInMonth;
  const consistencyPct = Math.min(100, Math.round((activeDaysCount / elapsedDaysInScope) * 100));
  const dailyAverageSeconds = Math.round(totalMonthSeconds / Math.max(1, activeDaysCount || elapsedDaysInScope));

  const peakDay = peakDayRaw
    ? {
        dateKey: peakDayRaw.dateKey,
        label: `${shortMonthLabel} ${peakDayRaw.day}`,
        seconds: peakDayRaw.seconds,
      }
    : null;

  // Workspaces & Folders breakdown
  const wsSeconds = params.workspaceSeconds || {};
  const wsInteractions = params.workspaceInteractions || {};
  const totalAllTimeSeconds = Object.values(wsSeconds).reduce((acc, s) => acc + Math.max(0, s || 0), 0);
  const totalInteractions = Object.values(wsInteractions).reduce((acc, n) => acc + Math.max(0, n || 0), 0);

  const wsList = (params.workspaces || [])
    .map((ws) => {
      const secs = Math.max(0, wsSeconds[ws.id] || 0);
      const interactions = Math.max(0, wsInteractions[ws.id] || 0);
      const pct =
        totalAllTimeSeconds > 0 ? Math.max(secs > 0 ? 1 : 0, Math.round((secs / totalAllTimeSeconds) * 100)) : 0;
      return {
        id: ws.id,
        name: ws.name,
        folder: ws.folder || 'Assorted Workspaces',
        color: ws.color || '#38bdf8',
        seconds: secs,
        interactions,
        percentage: pct,
      };
    })
    .filter((w) => w.seconds > 0 || w.interactions > 0)
    .sort((a, b) => (b.seconds !== a.seconds ? b.seconds - a.seconds : b.interactions - a.interactions));

  const topWorkspaces = wsList.slice(0, 3);

  const folderTotals = new Map<string, { seconds: number; workspaceCount: number }>();
  for (const ws of params.workspaces || []) {
    const fName = ws.folder || 'Assorted Workspaces';
    const cur = folderTotals.get(fName) || { seconds: 0, workspaceCount: 0 };
    cur.seconds += Math.max(0, wsSeconds[ws.id] || 0);
    cur.workspaceCount += 1;
    folderTotals.set(fName, cur);
  }
  const sortedFolders = Array.from(folderTotals.entries()).sort((a, b) => b[1].seconds - a[1].seconds);
  const topFolder =
    sortedFolders.length > 0 && sortedFolders[0][1].seconds > 0
      ? {
          name: sortedFolders[0][0],
          seconds: sortedFolders[0][1].seconds,
          workspaceCount: sortedFolders[0][1].workspaceCount,
        }
      : null;

  // Monthly Audit Logs
  const monthLogs = (params.auditLogs || []).filter((l) => {
    const mk = extractAuditMonthKey(l);
    return mk ? mk === monthKey : isCurrentMonth;
  });

  const categoryCounts = { ai: 0, note: 0, source: 0, task: 0, system: 0 };
  for (const log of monthLogs) {
    if (log.category in categoryCounts) {
      categoryCounts[log.category] += 1;
    }
  }
  const categoryLabels: Record<keyof typeof categoryCounts, string> = {
    ai: 'AI Synthesis',
    note: 'Aether-Note',
    source: 'Sources & Docs',
    task: 'Tasks & Schedule',
    system: 'Studio Flow',
  };
  const topCatKey = (Object.entries(categoryCounts) as Array<[keyof typeof categoryCounts, number]>)
    .sort((a, b) => b[1] - a[1])[0]?.[0];
  const topAuditCategory = monthLogs.length > 0 && topCatKey ? categoryLabels[topCatKey] : 'Ready to track';

  // Tasks completion
  const taskList = params.tasks || [];
  const tasksTotal = taskList.length;
  const tasksCompleted = taskList.filter((t) => t.completed).length;
  const taskCompletionPct = tasksTotal > 0 ? Math.round((tasksCompleted / tasksTotal) * 100) : 0;

  // Honest, behavior-driven Eclipse Persona
  let archetype: { title: string; subtitle: string };
  if (totalMonthSeconds >= 3600 * 25 && longestStreakDays >= 7) {
    archetype = {
      title: 'Totality Architect',
      subtitle: `${longestStreakDays}-day streak locked in with sustained deep focus blocks across the month.`,
    };
  } else if (peakDay && peakDay.seconds >= 3600 * 3 && activeDaysCount >= 3) {
    archetype = {
      title: 'Solar Flare Sprinter',
      subtitle: `High-output bursts led by ${peakDay.label} at ${formatRecapDurationCompact(peakDay.seconds)}.`,
    };
  } else if (categoryCounts.ai + categoryCounts.note >= 6 && topWorkspaces.length >= 2) {
    archetype = {
      title: 'Syzygy Synthesizer',
      subtitle: `Balanced synthesis weaving workspaces, notes, and AI research in tight orbit.`,
    };
  } else if (totalMonthSeconds > 0 || monthLogs.length > 0 || tasksCompleted > 0) {
    archetype = {
      title: 'Waxing Crescent Explorer',
      subtitle: `Steady orbit building across ${activeDaysCount || 1} active ${activeDaysCount === 1 ? 'day' : 'days'} this month.`,
    };
  } else {
    archetype = {
      title: 'New Moon Horizon',
      subtitle: `A clean celestial slate ready for your first deep study sprint in ${monthName}.`,
    };
  }

  return {
    monthKey,
    monthName,
    year,
    shortMonthLabel,
    daysInMonth,
    daysRemainingInclusive,
    isCurrentMonth,
    isLastFiveDays,
    totalMonthSeconds,
    previousMonthSeconds,
    deltaVsPrevPercent,
    dailyAverageSeconds,
    activeDaysCount,
    consistencyPct,
    longestStreakDays,
    peakDay,
    dailyBars,
    topWorkspaces,
    topFolder,
    totalAllTimeSeconds,
    totalInteractions,
    monthAuditCount: monthLogs.length,
    categoryCounts,
    topAuditCategory,
    tasksCompleted,
    tasksTotal,
    taskCompletionPct,
    archetype,
    lunarCycleName: params.activeCycle.name,
  };
}
