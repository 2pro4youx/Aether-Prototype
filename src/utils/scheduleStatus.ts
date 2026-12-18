import {
  CalendarEventEntry,
  ExamScheduleEntry,
  TaskItem,
  TimetableSlot,
  WeekdayShort,
} from '../types';

export const SCHEDULE_WEEKDAYS: WeekdayShort[] = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
];

export const JS_DAY_TO_SCHEDULE_WEEKDAY: WeekdayShort[] = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];

export type ScheduleItemStatus = 'elapsed' | 'live' | 'upcoming' | 'tbd';

export function toLocalDateKey(dt: Date): string {
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getWeekdayShort(dt: Date): WeekdayShort {
  return JS_DAY_TO_SCHEDULE_WEEKDAY[dt.getDay()];
}

/**
 * Parses YYYY-MM-DD (or fallback date strings) strictly as local calendar midnight
 * so timezone offsets never shift date comparisons by a day.
 */
export function parseLocalDateKey(dateStr?: string | null): {
  year: number;
  month: number;
  day: number;
  localMidnightMs: number;
} | null {
  const raw = String(dateStr || '').trim();
  if (!raw || raw.toUpperCase() === 'TBD') return null;

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const dt = new Date(year, month - 1, day);
    if (
      dt.getFullYear() === year &&
      dt.getMonth() === month - 1 &&
      dt.getDate() === day
    ) {
      return { year, month, day, localMidnightMs: dt.getTime() };
    }
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  const localMidnight = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate()
  );
  return {
    year: localMidnight.getFullYear(),
    month: localMidnight.getMonth() + 1,
    day: localMidnight.getDate(),
    localMidnightMs: localMidnight.getTime(),
  };
}

/**
 * Parses a time token like "09:00", "9:30", "2:15 PM", "14:45", or "12:00 AM"
 * into minutes since local midnight [0..1440].
 */
export function parseTimeTokenToMinutes(token?: string | null): number | null {
  const raw = String(token || '').trim();
  if (!raw || raw.toUpperCase() === 'TBD') return null;

  const match = /\b(\d{1,2}):(\d{2})(?:\s*(AM|PM))?\b/i.exec(raw);
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();

  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }

  if (meridiem === 'AM') {
    if (hours === 12) hours = 0;
    else if (hours < 1 || hours > 12) return null;
  } else if (meridiem === 'PM') {
    if (hours < 12) hours += 12;
    else if (hours > 12) return null;
  } else if (hours === 24 && minutes === 0) {
    return 1440;
  } else if (hours < 0 || hours > 23) {
    return null;
  }

  return hours * 60 + minutes;
}

/**
 * Parses single times or ranges ("09:00 - 12:00", "09:00–10:30", "2:00 PM to 4:00 PM")
 * into start and end minutes since local midnight.
 */
export function parseTimeWindowMinutes(timeStr?: string | null): {
  startMin: number | null;
  endMin: number | null;
} {
  const raw = String(timeStr || '').trim();
  if (!raw || raw.toUpperCase() === 'TBD') {
    return { startMin: null, endMin: null };
  }

  const matches = [...raw.matchAll(/\b(\d{1,2}):(\d{2})(?:\s*(AM|PM))?\b/gi)];
  if (matches.length === 0) {
    return { startMin: null, endMin: null };
  }
  const startMin = parseTimeTokenToMinutes(matches[0][0]);
  const endMin = matches.length >= 2 ? parseTimeTokenToMinutes(matches[1][0]) : null;
  return { startMin, endMin };
}

export function formatMinutesAsHHMM(totalMin: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.floor(totalMin)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatRelativeMinutesLabel(diffMinutes: number): string {
  const abs = Math.max(0, Math.round(diffMinutes));
  if (abs < 1) return 'Now';
  if (abs < 60) return `${abs}m`;
  const hrs = Math.floor(abs / 60);
  const mins = abs % 60;
  if (hrs < 24) {
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  }
  const days = Math.floor(hrs / 24);
  return `${days}d`;
}

export interface TimetableSlotEvaluation {
  status: 'elapsed' | 'live' | 'upcoming';
  dayDelta: number; // <0 earlier this Mon-Sun week, 0 today, >0 later this week
  startMin: number | null;
  endMin: number | null;
  minutesRemaining: number | null;
  minutesUntilStart: number | null;
}

export function evaluateTimetableSlotStatus(
  slot: Pick<TimetableSlot, 'day' | 'startTime' | 'endTime'>,
  now: Date
): TimetableSlotEvaluation {
  const todayMonIdx = (now.getDay() + 6) % 7; // Mon=0 .. Sun=6
  const slotIdx = SCHEDULE_WEEKDAYS.indexOf(slot.day);
  const dayDelta = slotIdx - todayMonIdx;
  const startMin = parseTimeTokenToMinutes(slot.startTime);
  const endMin = parseTimeTokenToMinutes(slot.endTime);

  if (dayDelta < 0) {
    return {
      status: 'elapsed',
      dayDelta,
      startMin,
      endMin,
      minutesRemaining: null,
      minutesUntilStart: null,
    };
  }

  const nowMin = now.getHours() * 60 + now.getMinutes();

  if (dayDelta > 0) {
    const minutesUntilStart =
      startMin !== null ? dayDelta * 1440 + startMin - nowMin : dayDelta * 1440;
    return {
      status: 'upcoming',
      dayDelta,
      startMin,
      endMin,
      minutesRemaining: null,
      minutesUntilStart,
    };
  }

  // Same weekday (Today)
  if (startMin !== null && endMin !== null) {
    if (nowMin >= endMin) {
      return {
        status: 'elapsed',
        dayDelta,
        startMin,
        endMin,
        minutesRemaining: 0,
        minutesUntilStart: null,
      };
    }
    if (nowMin >= startMin) {
      return {
        status: 'live',
        dayDelta,
        startMin,
        endMin,
        minutesRemaining: endMin - nowMin,
        minutesUntilStart: 0,
      };
    }
    return {
      status: 'upcoming',
      dayDelta,
      startMin,
      endMin,
      minutesRemaining: null,
      minutesUntilStart: startMin - nowMin,
    };
  }

  if (endMin !== null) {
    if (nowMin >= endMin) {
      return {
        status: 'elapsed',
        dayDelta,
        startMin,
        endMin,
        minutesRemaining: 0,
        minutesUntilStart: null,
      };
    }
    return {
      status: 'upcoming',
      dayDelta,
      startMin,
      endMin,
      minutesRemaining: endMin - nowMin,
      minutesUntilStart: null,
    };
  }

  if (startMin !== null) {
    if (nowMin > startMin) {
      return {
        status: 'elapsed',
        dayDelta,
        startMin,
        endMin,
        minutesRemaining: 0,
        minutesUntilStart: null,
      };
    }
    if (nowMin === startMin) {
      return {
        status: 'live',
        dayDelta,
        startMin,
        endMin,
        minutesRemaining: 1,
        minutesUntilStart: 0,
      };
    }
    return {
      status: 'upcoming',
      dayDelta,
      startMin,
      endMin,
      minutesRemaining: null,
      minutesUntilStart: startMin - nowMin,
    };
  }

  return {
    status: 'upcoming',
    dayDelta,
    startMin,
    endMin,
    minutesRemaining: null,
    minutesUntilStart: null,
  };
}

export interface ExamEvaluation {
  status: ScheduleItemStatus;
  diffDays: number | null;
  startMin: number | null;
  endMin: number | null;
  sortKeyMs: number;
}

export function evaluateExamScheduleStatus(
  exam: Pick<ExamScheduleEntry, 'date' | 'time'>,
  now: Date
): ExamEvaluation {
  const parsedDate = parseLocalDateKey(exam.date);
  const { startMin, endMin } = parseTimeWindowMinutes(exam.time);

  if (!parsedDate) {
    return {
      status: 'tbd',
      diffDays: null,
      startMin,
      endMin,
      sortKeyMs: Number.MAX_SAFE_INTEGER,
    };
  }

  const todayDate = parseLocalDateKey(toLocalDateKey(now))!;
  const diffDays = Math.round(
    (parsedDate.localMidnightMs - todayDate.localMidnightMs) / 86400000
  );
  const sortKeyMs =
    parsedDate.localMidnightMs + (startMin !== null ? startMin * 60000 : 12 * 3600000);

  if (diffDays < 0) {
    return { status: 'elapsed', diffDays, startMin, endMin, sortKeyMs };
  }

  if (diffDays > 0) {
    return { status: 'upcoming', diffDays, startMin, endMin, sortKeyMs };
  }

  const nowMin = now.getHours() * 60 + now.getMinutes();

  if (startMin !== null && endMin !== null) {
    if (nowMin >= endMin) {
      return { status: 'elapsed', diffDays, startMin, endMin, sortKeyMs };
    }
    if (nowMin >= startMin) {
      return { status: 'live', diffDays, startMin, endMin, sortKeyMs };
    }
    return { status: 'upcoming', diffDays, startMin, endMin, sortKeyMs };
  }

  if (endMin !== null) {
    return {
      status: nowMin >= endMin ? 'elapsed' : 'upcoming',
      diffDays,
      startMin,
      endMin,
      sortKeyMs,
    };
  }

  if (startMin !== null) {
    if (nowMin > startMin) {
      return { status: 'elapsed', diffDays, startMin, endMin, sortKeyMs };
    }
    if (nowMin === startMin) {
      return { status: 'live', diffDays, startMin, endMin, sortKeyMs };
    }
    return { status: 'upcoming', diffDays, startMin, endMin, sortKeyMs };
  }

  return { status: 'upcoming', diffDays, startMin, endMin, sortKeyMs };
}

export function evaluateCalendarEventStatus(
  ev: Pick<CalendarEventEntry, 'date' | 'startTime' | 'endTime' | 'allDay'>,
  now: Date
): 'elapsed' | 'live' | 'upcoming' {
  const parsedDate = parseLocalDateKey(ev.date);
  if (!parsedDate) return 'upcoming';

  const todayDate = parseLocalDateKey(toLocalDateKey(now))!;
  const diffDays = Math.round(
    (parsedDate.localMidnightMs - todayDate.localMidnightMs) / 86400000
  );

  if (diffDays < 0) return 'elapsed';
  if (diffDays > 0) return 'upcoming';
  if (ev.allDay) return 'upcoming';

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const startMin = parseTimeTokenToMinutes(ev.startTime);
  const endMin = parseTimeTokenToMinutes(ev.endTime);

  if (startMin !== null && endMin !== null) {
    if (nowMin >= endMin) return 'elapsed';
    if (nowMin >= startMin) return 'live';
    return 'upcoming';
  }
  if (endMin !== null) {
    return nowMin >= endMin ? 'elapsed' : 'upcoming';
  }
  if (startMin !== null) {
    if (nowMin > startMin) return 'elapsed';
    if (nowMin === startMin) return 'live';
    return 'upcoming';
  }
  return 'upcoming';
}

export function evaluateTimedTaskForCalendarStatus(
  dateStr: string,
  startTime: string,
  now: Date
): 'elapsed' | 'live' | 'upcoming' {
  return evaluateCalendarEventStatus(
    { date: dateStr, startTime, allDay: false },
    now
  );
}

export function isTaskActiveForNotifications(task: TaskItem, nowMs: number): boolean {
  if (task.completed) return false;
  if (task.dueAt) {
    const dueMs = Date.parse(task.dueAt);
    if (Number.isFinite(dueMs) && dueMs <= nowMs) {
      return false;
    }
  }
  return true;
}
