import {
  CalendarEventEntry,
  DashboardCardInstance,
  DashboardCardType,
  ExamScheduleEntry,
  PlannerEntry,
  ScratchpadNote,
  SyllabusCourse,
  TaskItem,
  TimetableSlot,
} from '../types';
import { callGeminiChat, getActiveGeminiApiKey } from './geminiClient';
import { colSpanToWidthPct, getCardColSpan } from './dashboardLayout';

export interface DashboardAiSortSignals {
  cards: DashboardCardInstance[];
  tasks: TaskItem[];
  examSchedules: ExamScheduleEntry[];
  timetableSlots: TimetableSlot[];
  planners: PlannerEntry[];
  syllabusCourses: SyllabusCourse[];
  calendarEvents: CalendarEventEntry[];
  scratchpadNotes: ScratchpadNote[];
  isOnline: boolean;
  isCardPinnedFn: (card: DashboardCardInstance) => boolean;
}

export interface DashboardAiSortResult {
  cards: DashboardCardInstance[];
  method: 'gemini' | 'heuristic';
  summary: string;
}

const WEEKDAY_TOKENS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function getIdealColSpanForType(type: DashboardCardType): number {
  switch (type) {
    case 'study_matrix':
    case 'study_graph':
    case 'board':
      return 12;
    case 'calendar':
      return 7;
    case 'scratchpad':
      return 5;
    case 'tasks':
    case 'timetable':
    case 'exam_schedule':
    case 'syllabus':
    case 'planner':
    default:
      return 6;
  }
}

function packSortedCardsIntoCleanGrid(
  orderedCards: DashboardCardInstance[],
  suggestedSpans: Map<string, number>,
  isCardPinnedFn: (card: DashboardCardInstance) => boolean
): DashboardCardInstance[] {
  const pinned: DashboardCardInstance[] = [];
  const flexible: DashboardCardInstance[] = [];

  for (const card of orderedCards) {
    if (isCardPinnedFn(card)) {
      pinned.push(card);
    } else {
      flexible.push(card);
    }
  }

  // Keep pinned matrix at column 0 full-width if present, and pack any other pinned cards cleanly
  const arrangedPinned = pinned.map((card) => {
    if (card.type === 'study_matrix') {
      return {
        ...card,
        gridX: 0,
        colSpan: 12,
        widthPct: 100,
      };
    }
    const span = getCardColSpan(card);
    return {
      ...card,
      gridX: span === 12 ? 0 : card.gridX,
    };
  });

  // Pack flexible cards into crisp rows summing to 12 columns so zero awkward whitespace appears
  const packedFlex: DashboardCardInstance[] = [];
  let idx = 0;

  while (idx < flexible.length) {
    const remaining = flexible.length - idx;
    const first = flexible[idx];
    const desiredFirst = suggestedSpans.get(first.id) ?? getIdealColSpanForType(first.type);

    // Wide full-row card or lone final card
    if (desiredFirst >= 11 || first.type === 'study_matrix' || remaining === 1) {
      const colSpan =
        remaining === 1 || desiredFirst >= 10 || first.type === 'study_matrix' || first.type === 'study_graph'
          ? 12
          : Math.max(6, Math.min(12, desiredFirst));
      packedFlex.push({
        ...first,
        gridX: 0,
        colSpan,
        widthPct: colSpanToWidthPct(colSpan),
      });
      idx += 1;
      continue;
    }

    const second = flexible[idx + 1];
    const desiredSecond = suggestedSpans.get(second.id) ?? getIdealColSpanForType(second.type);

    // Check if third card also fits comfortably as a 4 + 4 + 4 triple (when 3 compact cards remain and none want full-width)
    if (
      remaining === 3 &&
      desiredFirst <= 6 &&
      desiredSecond <= 6 &&
      first.type !== 'study_graph' &&
      second.type !== 'study_graph' &&
      flexible[idx + 2].type !== 'study_graph' &&
      flexible[idx + 2].type !== 'study_matrix'
    ) {
      const third = flexible[idx + 2];
      const avgH = Math.round(
        Math.max(360, Math.min(540, (first.height + second.height + third.height) / 3))
      );
      packedFlex.push(
        { ...first, gridX: 0, colSpan: 4, widthPct: colSpanToWidthPct(4), height: avgH },
        { ...second, gridX: 4, colSpan: 4, widthPct: colSpanToWidthPct(4), height: avgH },
        { ...third, gridX: 8, colSpan: 4, widthPct: colSpanToWidthPct(4), height: avgH }
      );
      idx += 3;
      continue;
    }

    // If the second card prefers full width (e.g. Timeline graph), give first its full 12 or pair smartly
    if (second.type === 'study_matrix' || desiredSecond >= 11) {
      packedFlex.push({
        ...first,
        gridX: 0,
        colSpan: 12,
        widthPct: 100,
      });
      idx += 1;
      continue;
    }

    // Balanced 2-card row summing strictly to 12 columns (5+7, 7+5, or 6+6)
    let leftSpan = 6;
    if (desiredFirst === 7 && desiredSecond <= 5) {
      leftSpan = 7;
    } else if (desiredFirst === 5 && desiredSecond >= 7) {
      leftSpan = 5;
    } else if (first.type === 'calendar' && second.type === 'scratchpad') {
      leftSpan = 7;
    } else if (first.type === 'scratchpad' && second.type === 'calendar') {
      leftSpan = 5;
    }
    const rightSpan = 12 - leftSpan;
    const syncedHeight = Math.round(
      Math.max(360, Math.min(560, (first.height + second.height) / 2))
    );

    packedFlex.push(
      {
        ...first,
        gridX: 0,
        colSpan: leftSpan,
        widthPct: colSpanToWidthPct(leftSpan),
        height: syncedHeight,
      },
      {
        ...second,
        gridX: leftSpan,
        colSpan: rightSpan,
        widthPct: colSpanToWidthPct(rightSpan),
        height: syncedHeight,
      }
    );
    idx += 2;
  }

  return [...arrangedPinned, ...packedFlex];
}

function computeHeuristicCardOrder(signals: DashboardAiSortSignals): DashboardCardInstance[] {
  const todayToken = WEEKDAY_TOKENS[new Date().getDay()];
  const pendingTasks = signals.tasks.filter((t) => !t.completed).length;
  const highPriorityTasks = signals.tasks.filter((t) => !t.completed && t.priority === 'high').length;
  const todaySlots = signals.timetableSlots.filter((s) => s.day === todayToken).length;
  const nowMs = Date.now();
  const upcomingExamsSoon = signals.examSchedules.filter((ex) => {
    const dt = Date.parse(ex.date || '');
    return Number.isFinite(dt) && dt >= nowMs - 86_400_000 && dt <= nowMs + 14 * 86_400_000;
  }).length;
  const activePlanners = signals.planners.filter((p) => (p.progress ?? 0) < 100).length;

  const basePriority: Record<DashboardCardType, number> = {
    study_matrix: 100,
    tasks: 90 + Math.min(18, pendingTasks * 2 + highPriorityTasks * 4),
    board: 86,
    timetable: 84 + Math.min(18, todaySlots * 4 + (signals.timetableSlots.length > 0 ? 4 : 0)),
    exam_schedule: 78 + (upcomingExamsSoon > 0 ? 18 : signals.examSchedules.length > 0 ? 5 : 0),
    planner: 72 + Math.min(12, activePlanners * 3),
    calendar: 66 + Math.min(10, signals.calendarEvents.length * 2),
    syllabus: 60 + Math.min(10, signals.syllabusCourses.length * 2),
    scratchpad: 56 + Math.min(10, signals.scratchpadNotes.length * 2),
    study_graph: 42,
  };

  return [...signals.cards].sort((a, b) => {
    const scoreA = basePriority[a.type] ?? 50;
    const scoreB = basePriority[b.type] ?? 50;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Intelligently reorders and packs all Dashboard cards into a convenient, gap-free
 * 12-column Bento layout using Gemini when online with an API key, with an instant
 * smart workflow heuristic fallback offline or without a key.
 */
export async function aiSortDashboardCards(
  signals: DashboardAiSortSignals
): Promise<DashboardAiSortResult> {
  if (signals.cards.length <= 1) {
    return {
      cards: signals.cards,
      method: 'heuristic',
      summary: 'Layout already streamlined.',
    };
  }

  const todayToken = WEEKDAY_TOKENS[new Date().getDay()];
  const suggestedSpans = new Map<string, number>();

  const apiKey = signals.isOnline ? getActiveGeminiApiKey() : '';
  if (apiKey) {
    try {
      const cardBriefs = signals.cards.map((c) => ({
        id: c.id,
        type: c.type,
        title: c.title || c.type,
        pinned: signals.isCardPinnedFn(c),
        colSpan: getCardColSpan(c),
        height: c.height,
      }));

      const contextBrief = {
        todayWeekday: todayToken,
        pendingTasks: signals.tasks.filter((t) => !t.completed).length,
        highPriorityTasks: signals.tasks.filter((t) => !t.completed && t.priority === 'high').length,
        todayTimetableClasses: signals.timetableSlots.filter((s) => s.day === todayToken).length,
        totalTimetableSlots: signals.timetableSlots.length,
        examCount: signals.examSchedules.length,
        activePlanners: signals.planners.filter((p) => (p.progress ?? 0) < 100).length,
        syllabusCourses: signals.syllabusCourses.length,
        calendarEvents: signals.calendarEvents.length,
        scratchpadNotes: signals.scratchpadNotes.length,
      };

      const prompt = [
        'Organize these Aether study Dashboard cards into the most convenient, balanced 12-column workflow layout for the student right now.',
        'Rules:',
        '- Keep pinned cards at their top priority position.',
        '- Group actionable daily drivers near the top (high-urgency tasks, today schedule/timetable, upcoming exams) and analytics/notes in ergonomic companion pairs.',
        '- Suggest clean colSpan values (12, 7, 6, 5, or 4) so adjacent cards pack neatly into 12-column rows.',
        '- Return ONLY valid JSON in the exact format: {"order":[{"id":"...","colSpan":6}]} containing every card ID exactly once.',
        `Context: ${JSON.stringify(contextBrief)}`,
        `Cards: ${JSON.stringify(cardBriefs)}`,
      ].join('\n');

      const res = await Promise.race([
        callGeminiChat({
          message: prompt,
          model: 'gemini-3.5-flash-lite',
          enableThinking: false,
          enableWebSearch: false,
          skipMemoryLearning: true,
          isolateConversation: true,
          skipResponseLengthCap: true,
          apiKey,
        }),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 8500)),
      ]);

      if (res && res.success && res.reply && !res.reply.trim().startsWith('⚠️')) {
        const jsonMatch = res.reply.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]) as {
            order?: Array<{ id?: string; colSpan?: number }>;
          };
          if (Array.isArray(parsed.order) && parsed.order.length > 0) {
            const byId = new Map(signals.cards.map((c) => [c.id, c]));
            const seen = new Set<string>();
            const ordered: DashboardCardInstance[] = [];

            for (const entry of parsed.order) {
              const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
              const card = id ? byId.get(id) : undefined;
              if (!card || seen.has(id)) continue;
              seen.add(id);
              if (typeof entry.colSpan === 'number' && Number.isFinite(entry.colSpan)) {
                suggestedSpans.set(id, Math.max(4, Math.min(12, Math.round(entry.colSpan))));
              }
              ordered.push(card);
            }
            for (const card of signals.cards) {
              if (!seen.has(card.id)) {
                ordered.push(card);
              }
            }

            if (ordered.length === signals.cards.length) {
              return {
                cards: packSortedCardsIntoCleanGrid(ordered, suggestedSpans, signals.isCardPinnedFn),
                method: 'gemini',
                summary: 'AI-sorted Dashboard by live study priority.',
              };
            }
          }
        }
      }
    } catch {
      // Silently fall back to local heuristic sort
    }
  }

  const heuristicOrdered = computeHeuristicCardOrder(signals);
  return {
    cards: packSortedCardsIntoCleanGrid(heuristicOrdered, suggestedSpans, signals.isCardPinnedFn),
    method: 'heuristic',
    summary: 'Smart-sorted Dashboard into balanced rows.',
  };
}
