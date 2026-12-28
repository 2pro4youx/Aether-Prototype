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

  // 2. Relative duration ("in half an hour", "for 5 mins", "in 1 hour 20 mins", "45s from now", "25 min timer")
  if (
    /\b(?:half\s+an?\s+hour|half\s+hour)\b/i.test(lower) &&
    !/\b(?:at|@)\b/.test(lower)
  ) {
    const triggerAt = nowMs + 30 * 60_000;
    return {
      triggerAt,
      label: formatReminderClockTime(triggerAt, nowMs),
      durationLabel: formatReminderDuration(triggerAt - nowMs),
    };
  }
  if (
    /\b(?:in|after|for)\s+an?\s+hour\b/i.test(lower) &&
    !/\b\d+\s*(?:min|sec|m|s)\b/i.test(lower) &&
    !/\b(?:at|@)\b/.test(lower)
  ) {
    const triggerAt = nowMs + 3_600_000;
    return {
      triggerAt,
      label: formatReminderClockTime(triggerAt, nowMs),
      durationLabel: formatReminderDuration(triggerAt - nowMs),
    };
  }

  let totalRelativeMs = 0;
  const relUnitRe =
    /(\d+(?:\.\d+)?|an?|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|fifty|sixty)\s*(seconds?|secs?|sec|s|minutes?|mins?|min|m|hours?|hrs?|hr|h|days?|d)\b/gi;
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
    sixty: 60,
  };

  const hasDurationUnit =
    /\b\d+(?:\.\d+)?\s*(?:seconds?|secs?|sec|s|minutes?|mins?|min|m|hours?|hrs?|hr|h|days?|d)\b/i.test(
      lower
    ) ||
    /\b(?:a|an|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|fifty|sixty)\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)\b/i.test(
      lower
    );

  const hasRelativeCue =
    /\b(in|after|for|from\s+now|later|timer|countdown|remind|alarm|stopwatch|alert|notify|ping|set)\b/i.test(
      lower
    ) ||
    /^\s*\d+(?:\.\d+)?\s*(?:seconds?|secs?|sec|s|minutes?|mins?|min|m|hours?|hrs?|hr|h|days?|d)(?:\s+\d+(?:\.\d+)?\s*(?:seconds?|secs?|sec|s|minutes?|mins?|min|m|hours?|hrs?|hr|h))*\s*$/i.test(
      lower
    );

  if (
    hasDurationUnit &&
    hasRelativeCue &&
    !/\b\d{1,2}\s*(?:am|pm)\b/i.test(lower) &&
    !/\b(?:at|@)\s*\d{1,2}:\d{2}\b/i.test(lower)
  ) {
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

export interface DirectClockOrReminderCommand {
  kind: 'timer' | 'alarm' | 'reminder';
  activity: string;
  triggerAt: number;
  durationMs: number;
  recurrence: 'none' | 'daily' | 'weekdays';
  timeDisplay: string;
  confirmationReply: string;
}

/**
 * Deterministic direct parser executed locally by main app code before invoking Gemini.
 * Handles direct requests to set a timer, alarm, or reminder cleanly in <1ms without AI bloat.
 */
export function parseDirectClockOrReminderCommand(
  rawText: string,
  nowMs = Date.now()
): DirectClockOrReminderCommand | null {
  const q = (rawText || '').trim();
  if (!q || q.length > 220) return null;

  // Reject code/question/explanation requests
  if (
    /^(?:how|what|why|when|where|which|who|explain|describe|teach|write\s+(?:a\s+)?(?:code|function|script|component)|build\s+(?:a\s+)?component|compare)\b/i.test(
      q
    ) ||
    /\b(delete|remove|cancel|clear|stop|list|show|what\s+are)\b/i.test(q) ||
    /\b(and\s+(?:explain|summarize|tell\s+me|write|create\s+notes|annote))\b/i.test(q)
  ) {
    return null;
  }

  const isTimerCue = /\b(?:timer|countdown|pomodoro)\b/i.test(q);
  const isAlarmCue = /\b(?:alarm|wake\s+me(?:\s+up)?)\b/i.test(q);
  const isReminderCue =
    /\b(?:remind(?:\s+me)?|reminder|notify\s+me|alert\s+me|ping\s+me)\b/i.test(q);

  if (!isTimerCue && !isAlarmCue && !isReminderCue) {
    return null;
  }

  // Require an action/command framing (or short direct syntax like "5m timer", "alarm 7am")
  const hasCommandFraming =
    /\b(set|start|begin|create|add|make|put|run|schedule|remind|notify|alert|ping|wake)\b/i.test(
      q
    ) ||
    /^(?:a\s+)?(?:\d+|an?\s+(?:hour|minute|half)|timer|alarm|reminder)\b/i.test(q);

  if (!hasCommandFraming) {
    return null;
  }

  const parsedTime = parseReminderTimeExpression(q, nowMs);
  if (!parsedTime || parsedTime.triggerAt <= nowMs + 500) {
    return null;
  }

  const kind: DirectClockOrReminderCommand['kind'] = isTimerCue
    ? 'timer'
    : isAlarmCue
    ? 'alarm'
    : 'reminder';

  const recurrence: DirectClockOrReminderCommand['recurrence'] = /\bweekdays?\b/i.test(q)
    ? 'weekdays'
    : /\b(?:every\s*day|daily)\b/i.test(q)
    ? 'daily'
    : 'none';

  // Extract crisp activity label without filler command words or time expressions
  let cleaned = q
    .replace(/^(?:please\s+|hey\s+eclipse[,!]?\s+|can\s+you\s+|could\s+you\s+|yo\s+)/i, '')
    .replace(
      /\b(?:please\s+)?(?:set|start|begin|create|add|make|put|run|schedule)\s+(?:a\s+|an\s+|me\s+a\s+|up\s+a\s+)?(?:(?:study|focus|countdown|quick)?\s*)?(?:timer|alarm|reminder)\b/gi,
      ''
    )
    .replace(/\b(?:wake\s+me(?:\s+up)?|remind\s+me|notify\s+me|alert\s+me|ping\s+me)\b/gi, '')
    .replace(/\b(?:every\s*day|daily|on\s+weekdays|weekdays?)\b/gi, '')
    .replace(
      /\b(?:in|after|for)\s+(?:half\s+an?\s+hour|an?\s+hour|(?:\d+(?:\.\d+)?|an?|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|fifty|sixty)\s*(?:seconds?|secs?|sec|s|minutes?|mins?|min|m|hours?|hrs?|hr|h|days?|d)(?:\s+(?:and\s+)?(?:\d+(?:\.\d+)?|an?|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|fifty)\s*(?:seconds?|secs?|sec|s|minutes?|mins?|min|m|hours?|hrs?|hr|h))?)(?:\s+from\s+now)?\b/gi,
      ''
    )
    .replace(
      /\b(?:\d+(?:\.\d+)?)\s*(?:seconds?|secs?|sec|s|minutes?|mins?|min|m|hours?|hrs?|hr|h)\b/gi,
      ''
    )
    .replace(
      /\b(?:on\s+(?:sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?)|today|tomorrow|tmrw|tmr|tonight)\b/gi,
      ''
    )
    .replace(/\b(?:at|@|by|around|for)?\s*(?:\d{1,2}(?::\d{2})?\s*(?:am|pm)|noon|midnight)\b/gi, '')
    .replace(/\b(?:at|@)\s*\d{1,2}:\d{2}\b/gi, '')
    .replace(/^(?:\s*(?:timer|alarm|reminder|countdown|to|about|for|of|that|with|[-,:]))+\s+/i, '')
    .replace(/\s+(?:timer|alarm|reminder|to|about|for|please)[.!?]*$/i, '')
    .replace(/[.!?]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned) {
    cleaned = cleaned.replace(/^(?:to|for|of|about)\s+/i, '').trim();
  }

  const defaultLabel = kind === 'timer' ? 'Timer' : kind === 'alarm' ? 'Alarm' : 'Reminder';
  const activity =
    cleaned.length >= 2
      ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
      : defaultLabel;

  const durationMs = Math.max(1000, parsedTime.triggerAt - nowMs);
  const timeDisplay =
    kind === 'timer'
      ? parsedTime.durationLabel
      : kind === 'alarm'
      ? parsedTime.label
      : `${parsedTime.durationLabel} (${parsedTime.label})`;

  const nounPhrase =
    activity.toLowerCase() === defaultLabel.toLowerCase()
      ? activity
      : `${activity}`;

  const confirmationReply =
    kind === 'alarm'
      ? `${nounPhrase} set for ${parsedTime.label}`
      : kind === 'timer'
      ? `${nounPhrase} set for ${parsedTime.durationLabel}`
      : `${nounPhrase} set for ${parsedTime.durationLabel} (${parsedTime.label})`;

  return {
    kind,
    activity,
    triggerAt: parsedTime.triggerAt,
    durationMs,
    recurrence,
    timeDisplay,
    confirmationReply,
  };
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
