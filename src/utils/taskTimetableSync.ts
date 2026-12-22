import { TaskItem, TimetableSlot, WeekdayShort } from '../types';

export const WEEKDAY_ORDER: WeekdayShort[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function parseMinutes(hhmm?: string): number | null {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm.trim())) return null;
  const [h, m] = hhmm.trim().split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function formatMinutes(totalMins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMins)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function computeDefaultEndTime(startTime: string, durationMinutes = 60): string {
  const mins = parseMinutes(startTime);
  if (mins === null) return '';
  return formatMinutes(Math.min(23 * 60 + 59, mins + durationMinutes));
}

export function extractTimeFromDueAt(dueAt?: string | null): string {
  if (!dueAt) return '';
  const dt = new Date(dueAt);
  if (Number.isNaN(dt.getTime())) return '';
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function sortTimetableSlots(slots: TimetableSlot[]): TimetableSlot[] {
  return [...slots].sort((a, b) => {
    const dayCmp = WEEKDAY_ORDER.indexOf(a.day) - WEEKDAY_ORDER.indexOf(b.day);
    if (dayCmp !== 0) return dayCmp;
    return (a.startTime || '99:99').localeCompare(b.startTime || '99:99');
  });
}

function shallowSlotEquals(a: TimetableSlot, b: TimetableSlot): boolean {
  return (
    a.id === b.id &&
    a.day === b.day &&
    a.subject === b.subject &&
    (a.startTime || '') === (b.startTime || '') &&
    (a.endTime || '') === (b.endTime || '') &&
    (a.room || '') === (b.room || '') &&
    a.kind === b.kind &&
    Boolean(a.highlighted) === Boolean(b.highlighted) &&
    (a.seriesId || '') === (b.seriesId || '') &&
    (a.linkedTaskId || '') === (b.linkedTaskId || '') &&
    (a.notes || '') === (b.notes || '') &&
    (a.accentColor || '') === (b.accentColor || '')
  );
}

function resolveStartAndEndForTaskDay(
  task: TaskItem,
  day: WeekdayShort,
  existingSlot?: TimetableSlot
): { startTime: string; endTime: string } {
  const explicitDayTime = task.repeatTimes?.[day]?.trim() || '';
  const fallbackAnyRepeatTime =
    (task.repeatDays || [])
      .map((d) => task.repeatTimes?.[d]?.trim())
      .find((t): t is string => Boolean(t)) || '';
  const dueAtTime = extractTimeFromDueAt(task.dueAt);

  const startTime =
    explicitDayTime ||
    (existingSlot?.startTime?.trim() ? existingSlot.startTime.trim() : '') ||
    fallbackAnyRepeatTime ||
    dueAtTime ||
    '09:00';

  let endTime = '';
  const existingStartMin = parseMinutes(existingSlot?.startTime);
  const existingEndMin = parseMinutes(existingSlot?.endTime);
  const nextStartMin = parseMinutes(startTime);

  if (existingStartMin !== null && existingEndMin !== null && existingEndMin > existingStartMin && nextStartMin !== null) {
    const duration = existingEndMin - existingStartMin;
    endTime = formatMinutes(Math.min(23 * 60 + 59, nextStartMin + duration));
  } else if (existingSlot?.endTime?.trim() && (!explicitDayTime || explicitDayTime === existingSlot.startTime?.trim())) {
    endTime = existingSlot.endTime.trim();
  } else {
    endTime = computeDefaultEndTime(startTime, 60);
  }

  return { startTime, endTime };
}

/**
 * Synchronizes a single repeating Task into the TimetableSlot[] list.
 * - Creates or updates Timetable blocks for every weekday in `task.repeatDays`.
 * - Links previously unlinked matching `kind: 'Task'` slots so no duplicates are created.
 * - Removes linked slots for weekdays removed from `task.repeatDays`, or all linked slots if `repeatDays` is empty.
 */
export function syncSingleTaskIntoTimetable(
  task: TaskItem,
  slots: TimetableSlot[],
  previousTaskTitle?: string
): { slots: TimetableSlot[]; changed: boolean } {
  const targetDays = task.repeatDays
    ? WEEKDAY_ORDER.filter((d) => task.repeatDays!.includes(d))
    : [];
  const targetDaySet = new Set<WeekdayShort>(targetDays);
  const seriesIdForTask = `series-task-${task.id}`;
  const cleanNewTitle = task.title.trim() || 'Task';
  const prevNormTitle = (previousTaskTitle || '').trim().toLowerCase();
  const currNormTitle = cleanNewTitle.toLowerCase();

  let changed = false;
  const remaining: TimetableSlot[] = [];
  const matchedByDay = new Map<WeekdayShort, TimetableSlot>();

  for (const slot of slots) {
    const isDirectLinked = slot.linkedTaskId === task.id || slot.seriesId === seriesIdForTask;
    const isLegacyRepeatingMatch =
      !slot.linkedTaskId &&
      slot.kind === 'Task' &&
      (slot.subject.trim().toLowerCase() === currNormTitle ||
        (prevNormTitle.length > 0 && slot.subject.trim().toLowerCase() === prevNormTitle));

    if (isDirectLinked) {
      if (targetDaySet.has(slot.day) && !matchedByDay.has(slot.day)) {
        matchedByDay.set(slot.day, slot);
      } else {
        // Removed day or cleared repeatDays
        changed = true;
      }
      continue;
    }

    if (isLegacyRepeatingMatch && targetDaySet.has(slot.day) && !matchedByDay.has(slot.day)) {
      matchedByDay.set(slot.day, slot);
      changed = true;
      continue;
    }

    remaining.push(slot);
  }

  if (targetDays.length === 0) {
    return {
      slots: changed ? sortTimetableSlots(remaining) : slots,
      changed,
    };
  }

  const syncedForTask: TimetableSlot[] = [];
  const batchTs = Date.now();

  targetDays.forEach((day, idx) => {
    const existing = matchedByDay.get(day);
    const { startTime, endTime } = resolveStartAndEndForTaskDay(task, day, existing);
    const nextSlot: TimetableSlot = {
      id: existing?.id || `tt-task-${task.id}-${day}-${batchTs}-${idx}`,
      day,
      subject: cleanNewTitle,
      startTime,
      endTime,
      room: task.category?.trim() || existing?.room || undefined,
      kind: existing?.kind || 'Task',
      highlighted: Boolean(task.highlighted),
      ...(existing?.accentColor ? { accentColor: existing.accentColor } : {}),
      ...(existing?.notes ? { notes: existing.notes } : {}),
      ...(targetDays.length > 1 ? { seriesId: seriesIdForTask } : {}),
      linkedTaskId: task.id,
    };

    if (!existing || !shallowSlotEquals(existing, nextSlot)) {
      changed = true;
    }
    syncedForTask.push(nextSlot);
  });

  if (!changed) {
    return { slots, changed: false };
  }

  return {
    slots: sortTimetableSlots([...remaining, ...syncedForTask]),
    changed: true,
  };
}

/**
 * Removes all Timetable slots linked to a deleted task.
 */
export function removeTaskFromTimetable(
  taskId: string,
  slots: TimetableSlot[]
): { slots: TimetableSlot[]; changed: boolean } {
  const seriesIdForTask = `series-task-${taskId}`;
  const filtered = slots.filter(
    (slot) => slot.linkedTaskId !== taskId && slot.seriesId !== seriesIdForTask
  );
  return {
    slots: filtered.length !== slots.length ? filtered : slots,
    changed: filtered.length !== slots.length,
  };
}

/**
 * Reconciles every repeating Task in `tasks` with `slots`, adding missing day blocks,
 * updating changed titles/times/days, and removing orphaned `linkedTaskId` slots whose tasks
 * were deleted or had their repeat schedule cleared.
 */
export function reconcileAllRepeatingTasksToTimetable(
  tasks: TaskItem[],
  slots: TimetableSlot[]
): { slots: TimetableSlot[]; changed: boolean } {
  let working = slots;
  let anyChanged = false;
  const activeTaskIds = new Set(tasks.map((t) => t.id));

  // 1. Remove orphaned slots linked to deleted tasks
  const withoutOrphans = working.filter(
    (slot) => !slot.linkedTaskId || activeTaskIds.has(slot.linkedTaskId)
  );
  if (withoutOrphans.length !== working.length) {
    working = withoutOrphans;
    anyChanged = true;
  }

  // 2. Reconcile every task that repeats (or already has linked slots)
  for (const task of tasks) {
    const hasRepeat = Boolean(task.repeatDays && task.repeatDays.length > 0);
    const hasLinkedSlot = working.some(
      (s) => s.linkedTaskId === task.id || s.seriesId === `series-task-${task.id}`
    );
    if (!hasRepeat && !hasLinkedSlot) continue;

    const res = syncSingleTaskIntoTimetable(task, working);
    if (res.changed) {
      working = res.slots;
      anyChanged = true;
    }
  }

  return {
    slots: anyChanged ? sortTimetableSlots(working) : slots,
    changed: anyChanged,
  };
}
