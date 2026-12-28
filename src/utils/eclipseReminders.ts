import { EclipseReminder } from '../types';

export const ECLIPSE_REMINDERS_STORAGE_KEY = 'aether_eclipse_reminders_v1';

export interface ParsedReminderTime {
  triggerAt: number;
  label: string;
  durationLabel: string;
}

const WEEKDAY_TOKENS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

export function formatReminderDuration(msDelta: number): string {
  const absSecs = Math.max(0, Math.round(Math.abs(msDelta) / 1000));
  if (absSecs < 5) return 'now';
  const days = Math.floor(absSecs / 86400);
  const hours = Math.floor((absSecs % 86400) / 3600);
  const mins = Math.floor((absSecs % 3600) / 60);
  const secs = absSecs % 60;

  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  if (mins > 0) return secs > 0 && mins < 10 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${mins}m`;
  return `${secs}s`;
}

export function formatReminderCountdown(triggerAt: number, nowMs = Date.now()): string {
  const delta = triggerAt - nowMs;
  if (delta <= 1500 && delta >= -15000) return 'Now';
  const label = formatReminderDuration(delta);
  return delta >= 0 ? `in ${label}` : `${label} ago`;
}

export function formatReminderClockTime(triggerAt: number, nowMs = Date.now()): string {
  const target = new Date(triggerAt);
  const now = new Date(nowMs);
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const dayDiff = Math.round((startTarget - startToday) / 86_400_000);

  const timeStr = target.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

  if (dayDiff === 0) return `Today · ${timeStr}`;
  if (dayDiff === 1) return `Tomorrow · ${timeStr}`;
  if (dayDiff === -1) return `Yesterday · ${timeStr}`;
  const dateStr = target.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${dateStr} · ${timeStr}`;
}

/**
 * Parse natural language delays ("in 15 mins", "in 1h 30m", "after 45 seconds"),
 * clock times ("at 6:30 pm", "18:45", "tomorrow at 9am", "tonight at 8", "on Friday at 2:15 pm"),
 * or ISO datetime strings into an exact future epoch timestamp.
 */
export function parseReminderTimeExpression(
  rawExpr: string,
  nowMs = Date.now()
): ParsedReminderTime | null {
  const raw = (rawExpr || '').trim();
  if (!raw) return null;

  // 1. Strict ISO-like timestamp (e.g. "2026-12-28T14:30:00" or with timezone offset)
  if (/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/i.test(raw)) {
    const normalizedIso = raw.includes('T') ? raw : raw.replace(' ', 'T');
    const parsed = Date.parse(normalizedIso);
    if (!Number.isNaN(parsed)) {
      return {
        triggerAt: parsed,
        label: formatReminderClockTime(parsed, nowMs),
        durationLabel: formatReminderDuration(parsed - nowMs),
      };
    }
  }

  const lower = raw.toLowerCase();

  // 2. Relative duration ("in half an hour", "in a minute", "in 1 hour 20 mins", "45s from now")
  if (/\b(?:half\s+an?\s+hour|30\s*mins?)\b/i.test(lower) && !/\b(?:at|@)\b/.test(lower)) {
    const triggerAt = nowMs + 30 * 60_000;
    return {
      triggerAt,
      label: formatReminderClockTime(triggerAt, nowMs),
      durationLabel: formatReminderDuration(triggerAt - nowMs),
    };
  }
  if (/\b(?:an?\s+hour|1\s*h(?:our)?)\b/i.test(lower) && !/\b\d+\s*(?:min|sec|m|s)\b/i.test(lower) && !/\b(?:at|@)\b/.test(lower)) {
    const triggerAt = nowMs + 3_600_000;
    return {
      triggerAt,
      label: formatReminderClockTime(triggerAt, nowMs),
      durationLabel: formatReminderDuration(triggerAt - nowMs),
    };
  }

  let totalRelativeMs = 0;
  const relUnitRe =
    /(\d+(?:\.\d+)?|an?|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|fifty)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)\b/gi;
  const WORD_NUM: Record<string, number> = {
    a: 1,
    an: 1,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    ten: 10,
    fifteen: 15,
    twenty: 20,
    thirty: 30,
    forty: 40,
    fifty: 50,
  };

  const hasRelativeCue =
    /\b(in|after|from\s+now|later|timer|countdown)\b/i.test(lower) ||
    /^\s*\d+(?:\.\d+)?\s*(?:seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)(?:\s+\d+(?:\.\d+)?\s*(?:seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h))*\s*$/i.test(
      lower
    );

  if (hasRelativeCue && !/\b(?:am|pm)\b/i.test(lower) && !/\bat\s+\d{1,2}:\d{2}\b/i.test(lower)) {
    let m: RegExpExecArray | null;
    while ((m = relUnitRe.exec(lower)) !== null) {
      const token = m[1].toLowerCase();
      const num = WORD_NUM[token] ?? parseFloat(token);
      if (!Number.isFinite(num) || num <= 0) continue;
      const unit = m[2].toLowerCase();
      if (unit.startsWith('s')) totalRelativeMs += num * 1000;
      else if (unit.startsWith('m')) totalRelativeMs += num * 60_000;
      else if (unit.startsWith('h')) totalRelativeMs += num * 3_600_000;
      else if (unit.startsWith('d')) totalRelativeMs += num * 86_400_000;
    }
    if (totalRelativeMs >= 1000) {
      const triggerAt = nowMs + Math.round(totalRelativeMs);
      return {
        triggerAt,
        label: formatReminderClockTime(triggerAt, nowMs),
        durationLabel: formatReminderDuration(triggerAt - nowMs),
      };
    }
  }

  // 3. Explicit / Relative day + clock time ("tomorrow 9am", "at 6:30 pm", "tonight at 8:15", "noon", "midnight")
  const nowDate = new Date(nowMs);
  let targetDayOffset: number | null = null;

  if (/\btoday\b|\btonight\b|\bthis\s+(?:morning|afternoon|evening)\b/i.test(lower)) {
    targetDayOffset = 0;
  } else if (/\btomorrow\b|\btmrw\b|\btmr\b/i.test(lower)) {
    targetDayOffset = 1;
  } else {
    const weekdayMatch = lower.match(
      /\b(?:on|next|this)?\s*(sunday|sun|monday|mon|tuesday|tues?|wednesday|wed|thursday|thurs?|friday|fri|saturday|sat)\b/i
    );
    if (weekdayMatch) {
      const desiredDow = WEEKDAY_TOKENS[weekdayMatch[1].toLowerCase()];
      if (typeof desiredDow === 'number') {
        let diff = (desiredDow - nowDate.getDay() + 7) % 7;
        if (diff === 0 && /\bnext\b/i.test(lower)) diff = 7;
        targetDayOffset = diff;
      }
    }
  }

  let hours: number | null = null;
  let minutes = 0;

  if (/\bnoon\b/i.test(lower)) {
    hours = 12;
    minutes = 0;
  } else if (/\bmidnight\b/i.test(lower)) {
    hours = 0;
    minutes = 0;
    if (targetDayOffset === null) targetDayOffset = 1;
  } else {
    const clockMatch =
      lower.match(/\b(?:at|@|by|around|for)?\s*(\d{1,2}):(\d{2})\s*(am|pm)?\b/i) ||
      lower.match(/\b(?:at|@|by|around|for)\s*(\d{1,2})\s*(am|pm)?\b/i) ||
      lower.match(/\b(\d{1,2})\s*(am|pm)\b/i);

    if (clockMatch) {
      let h = parseInt(clockMatch[1], 10);
      const hasMinutes = clockMatch.length >= 4 && /^\d{2}$/.test(clockMatch[2] || '');
      const minsVal = hasMinutes ? parseInt(clockMatch[2], 10) : 0;
      const meridiem = (hasMinutes ? clockMatch[3] : clockMatch[2])?.toLowerCase();

      if (h >= 0 && h <= 23 && minsVal >= 0 && minsVal <= 59) {
        if (meridiem === 'pm') {
          if (h < 12) h += 12;
        } else if (meridiem === 'am') {
          if (h === 12) h = 0;
        } else if (/\btonight\b|\bthis\s+evening\b|\bthis\s+afternoon\b/i.test(lower) && h >= 1 && h <= 11) {
          h += 12;
        }
        hours = h;
        minutes = minsVal;
      }
    }
  }

  if (hours !== null) {
    const target = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate() + (targetDayOffset ?? 0),
      hours,
      minutes,
      0,
      0
    );
    // If no explicit date offset was given and time already elapsed today, roll cleanly to tomorrow
    if (targetDayOffset === null && target.getTime() <= nowMs + 5000) {
      target.setDate(target.getDate() + 1);
    }
    const triggerAt = target.getTime();
    return {
      triggerAt,
      label: formatReminderClockTime(triggerAt, nowMs),
      durationLabel: formatReminderDuration(triggerAt - nowMs),
    };
  }

  return null;
}

export function computeNextRecurringTriggerAt(reminder: EclipseReminder, fromMs = Date.now()): number | null {
  if (!reminder.recurrence || reminder.recurrence === 'none') return null;
  const base = new Date(Math.max(reminder.triggerAt, fromMs));
  const target = new Date(reminder.triggerAt);
  const hour = target.getHours();
  const minute = target.getMinutes();

  const candidate = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hour, minute, 0, 0);
  if (candidate.getTime() <= fromMs + 5000) {
    candidate.setDate(candidate.getDate() + 1);
  }
  if (reminder.recurrence === 'weekdays') {
    while (candidate.getDay() === 0 || candidate.getDay() === 6) {
      candidate.setDate(candidate.getDate() + 1);
    }
  }
  return candidate.getTime();
}

export function normalizeReminderList(raw: unknown): EclipseReminder[] {
  if (!Array.isArray(raw)) return [];
  const validStatuses = new Set(['scheduled', 'triggered', 'completed', 'dismissed']);
  const out: EclipseReminder[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<EclipseReminder>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
    const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : '';
    const triggerAt = typeof obj.triggerAt === 'number' && Number.isFinite(obj.triggerAt) ? obj.triggerAt : NaN;
    if (!id || !title || Number.isNaN(triggerAt) || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title,
      notes: typeof obj.notes === 'string' && obj.notes.trim() ? obj.notes.trim() : undefined,
      triggerAt,
      createdAt:
        typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
          ? obj.createdAt
          : Date.now(),
      triggeredAt:
        typeof obj.triggeredAt === 'number' && Number.isFinite(obj.triggeredAt)
          ? obj.triggeredAt
          : undefined,
      completedAt:
        typeof obj.completedAt === 'number' && Number.isFinite(obj.completedAt)
          ? obj.completedAt
          : undefined,
      status: validStatuses.has(String(obj.status))
        ? (obj.status as EclipseReminder['status'])
        : 'scheduled',
      workspaceId: typeof obj.workspaceId === 'string' ? obj.workspaceId : undefined,
      workspaceName: typeof obj.workspaceName === 'string' ? obj.workspaceName : undefined,
      recurrence:
        obj.recurrence === 'daily' || obj.recurrence === 'weekdays' ? obj.recurrence : 'none',
    });
  }
  return out;
}

export function stripMarkdownForGlimpse(rawText: string, maxLen = 135): string {
  const cleaned = (rawText || '')
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`~>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

export function playReminderAlertChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, dur: number, peakGain: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.03);
    };

    playTone(587.33, 0, 0.24, 0.065); // D5
    playTone(880.0, 0.14, 0.36, 0.075); // A5
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore audio context autoplay restrictions cleanly
  }
}
