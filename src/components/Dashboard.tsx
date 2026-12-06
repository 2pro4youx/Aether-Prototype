import React, { useState, useMemo, useRef, useEffect, useLayoutEffect } from 'react';
import {
  Box,
  Plus,
  Calendar,
  Flame,
  CheckCircle2,
  Clock,
  BookOpen,
  FileSpreadsheet,
  CalendarRange,
  Pencil,
  Trash2,
  Pin,
  PinOff,
  FilePenLine,
  TrendingUp,
  ChevronDown,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  StudyDay,
  TaskItem,
  PlannerEntry,
  ColorPalette,
  DashboardCardType,
  DashboardCardInstance,
  SyllabusCourse,
  ExamScheduleEntry,
  TimetableSlot,
  CalendarEventEntry,
  ScratchpadNote,
} from '../types';
import { TasksCard } from './dashboard/TasksCard';
import { StudyPlannerCard } from './dashboard/StudyPlannerCard';
import { SyllabusCard } from './dashboard/SyllabusCard';
import { ExamScheduleCard } from './dashboard/ExamScheduleCard';
import { TimetableCard } from './dashboard/TimetableCard';
import { CalendarCard } from './dashboard/CalendarCard';
import { ScratchpadCard } from './dashboard/ScratchpadCard';
import { StudyTimelineGraph } from './analytics/StudyTimelineGraph';
import { DashboardModal } from './dashboard/DashboardModal';
import { generateCalendarYearStudyData } from '../data/mockData';
import { resizeLenis, getLenis } from '../hooks/useSmoothScroll';
import { extractFirstName } from '../utils/personalization';

interface DashboardProps {
  studyDays: StudyDay[];
  dailyStudySeconds?: Record<string, number>;
  tasks: TaskItem[];
  planners: PlannerEntry[];
  onToggleTask: (taskId: string) => void;
  onAddTask: (
    title: string,
    category: string,
    priority: 'low' | 'medium' | 'high',
    dueAt?: string | null
  ) => void;
  onUpdateTask: (taskId: string, updates: Partial<Omit<TaskItem, 'id'>>) => void;
  onDeleteTask: (taskId: string) => void;
  onReorderTasks?: (nextTasks: TaskItem[]) => void;
  onAddPlanner: (entry: Omit<PlannerEntry, 'id'>) => void;
  onUpdatePlanner: (id: string, updates: Partial<Omit<PlannerEntry, 'id'>>) => void;
  onUpdatePlannerProgress: (id: string, progress: number) => void;
  onDeletePlanner: (id: string) => void;
  onReorderPlanners?: (nextPlanners: PlannerEntry[]) => void;
  onOpenNotebookLM: () => void;
  onOpenOneNote: () => void;
  onSearchSelect?: (query: string) => void;
  onMetaverseEditChange?: (active: boolean) => void;
  activePalette: ColorPalette;
  darkMode: boolean;
  cards?: DashboardCardInstance[];
  onUpdateCards?: (cards: DashboardCardInstance[]) => void;
  syllabusCourses?: SyllabusCourse[];
  onUpdateSyllabusCourses?: (courses: SyllabusCourse[]) => void;
  examSchedules?: ExamScheduleEntry[];
  onUpdateExamSchedules?: (entries: ExamScheduleEntry[]) => void;
  timetableSlots?: TimetableSlot[];
  onUpdateTimetableSlots?: (slots: TimetableSlot[]) => void;
  localCalendarEvents?: CalendarEventEntry[];
  onUpdateLocalCalendarEvents?: (events: CalendarEventEntry[]) => void;
  scratchpadNotes?: ScratchpadNote[];
  onUpdateScratchpadNotes?: (notes: ScratchpadNote[]) => void;
  userName?: string;
}

const DEFAULT_CARD_TITLES: Record<DashboardCardType, string> = {
  study_matrix: 'Annual Study Activity & Hours Matrix',
  study_graph: 'Work Timeline Graph',
  tasks: 'Tasks',
  planner: 'Study Planner',
  syllabus: 'Syllabus Tracker',
  exam_schedule: 'Exam Schedule',
  timetable: 'Weekly Timetable',
  calendar: 'Calendar',
  scratchpad: 'Scratchpad',
};

export function isCardPinned(card: Pick<DashboardCardInstance, 'type' | 'pinned'>): boolean {
  if (card.type === 'study_matrix') {
    return card.pinned !== false;
  }
  return Boolean(card.pinned);
}

function getCardDisplayTitle(card: DashboardCardInstance): string {
  return card.title?.trim() || DEFAULT_CARD_TITLES[card.type] || 'Dashboard Card';
}

function getCardWidthPct(card: DashboardCardInstance): number {
  if (typeof card.widthPct === 'number' && !Number.isNaN(card.widthPct)) {
    return clamp(card.widthPct, 25, 100);
  }
  return clamp(Math.floor(((card.colSpan || 6) / 12) * 10000) / 100, 25, 100);
}

function getMobileCardHeight(card: DashboardCardInstance): number {
  if (typeof card.mobileHeight === 'number' && !Number.isNaN(card.mobileHeight)) {
    return clamp(card.mobileHeight, 200, 920);
  }
  return Math.min(card.height, card.type === 'calendar' ? 400 : 325);
}

const CARD_CATALOG: Array<{
  type: DashboardCardType;
  title: string;
  description: string;
  defaultColSpan: number;
  defaultWidthPct: number;
  defaultHeight: number;
  icon: React.FC<{ className?: string; style?: React.CSSProperties }>;
}> = [
  {
    type: 'study_matrix',
    title: 'Annual Study Matrix',
    description: '365-day study hours heatmap with streak metrics and default position pin.',
    defaultColSpan: 12,
    defaultWidthPct: 100,
    defaultHeight: 290,
    icon: Calendar,
  },
  {
    type: 'tasks',
    title: 'Tasks',
    description: 'Track daily tasks and priorities with optional completion countdowns.',
    defaultColSpan: 6,
    defaultWidthPct: 50,
    defaultHeight: 460,
    icon: CheckCircle2,
  },
  {
    type: 'planner',
    title: 'Study Planner',
    description: 'Plan study sprints, time slots, milestones, and live progress.',
    defaultColSpan: 5,
    defaultWidthPct: 41.66,
    defaultHeight: 460,
    icon: Clock,
  },
  {
    type: 'syllabus',
    title: 'Syllabus Tracker',
    description: 'Organize courses, syllabus topics, and unit completion progress.',
    defaultColSpan: 6,
    defaultWidthPct: 50,
    defaultHeight: 440,
    icon: BookOpen,
  },
  {
    type: 'exam_schedule',
    title: 'Exam Schedule',
    description: 'Add exam dates manually or upload a schedule photo to decode automatically.',
    defaultColSpan: 6,
    defaultWidthPct: 50,
    defaultHeight: 440,
    icon: FileSpreadsheet,
  },
  {
    type: 'timetable',
    title: 'Timetable',
    description: 'Weekly class and study schedule sorted cleanly by day and time.',
    defaultColSpan: 6,
    defaultWidthPct: 50,
    defaultHeight: 440,
    icon: CalendarRange,
  },
  {
    type: 'study_graph',
    title: 'Work Timeline Graph',
    description: 'Smooth area curve of study hours across days, months, and years.',
    defaultColSpan: 6,
    defaultWidthPct: 50,
    defaultHeight: 320,
    icon: TrendingUp,
  },
  {
    type: 'scratchpad',
    title: 'Scratchpad',
    description: 'Fast multi-tab scratchpad for fleeting notes, formulas, and quick snippets.',
    defaultColSpan: 6,
    defaultWidthPct: 50,
    defaultHeight: 380,
    icon: FilePenLine,
  },
  {
    type: 'calendar',
    title: 'Calendar',
    description: 'Monthly schedule grid with local event creation and editing.',
    defaultColSpan: 6,
    defaultWidthPct: 50,
    defaultHeight: 500,
    icon: Calendar,
  },
];

export const DEFAULT_STUDY_MATRIX_CARD: DashboardCardInstance = {
  id: 'card-study-matrix-default',
  type: 'study_matrix',
  colSpan: 12,
  widthPct: 100,
  height: 290,
  pinned: true,
};

export const DEFAULT_DASHBOARD_CARDS: DashboardCardInstance[] = [
  DEFAULT_STUDY_MATRIX_CARD,
  {
    id: 'card-tasks-default',
    type: 'tasks',
    colSpan: 6,
    widthPct: 50,
    height: 460,
  },
  {
    id: 'card-timetable-default',
    type: 'timetable',
    colSpan: 6,
    widthPct: 50,
    height: 460,
  },
];

export function normalizeDashboardCards(rawCards: unknown): DashboardCardInstance[] {
  if (!Array.isArray(rawCards) || rawCards.length === 0) {
    return DEFAULT_DASHBOARD_CARDS;
  }

  const parsed = rawCards as DashboardCardInstance[];
  const isLegacyDefault =
    parsed.length === 1 &&
    parsed[0]?.id === 'card-tasks-default' &&
    parsed[0]?.type === 'tasks' &&
    parsed[0]?.colSpan === 7 &&
    parsed[0]?.widthPct === 58.33 &&
    parsed[0]?.height === 460 &&
    !parsed[0]?.title;
  if (isLegacyDefault) {
    return DEFAULT_DASHBOARD_CARDS;
  }

  let matrixExplicitlyDeleted = false;
  try {
    matrixExplicitlyDeleted = localStorage.getItem('aether_study_matrix_deleted_v1') === '1';
  } catch {
    matrixExplicitlyDeleted = false;
  }

  const hasMatrix = parsed.some((c) => c?.type === 'study_matrix');
  if (!hasMatrix && !matrixExplicitlyDeleted) {
    return [DEFAULT_STUDY_MATRIX_CARD, ...parsed];
  }

  return parsed.map((c) =>
    c?.type === 'study_matrix' && typeof c.pinned !== 'boolean'
      ? { ...c, pinned: true }
      : c
  );
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

const CARD_GAP = 24;

type ResizeDirection = 'n' | 's' | 'w' | 'e' | 'nw' | 'ne' | 'sw' | 'se';

interface FreeCardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const CLEAN_WIDTH_RATIOS = [25, 33.33, 50, 66.67, 75, 100];

function snapToClosestRatio(rawPct: number): { widthPct: number; colSpan: number } {
  let best = CLEAN_WIDTH_RATIOS[0];
  let minDiff = Math.abs(rawPct - best);
  for (let i = 1; i < CLEAN_WIDTH_RATIOS.length; i++) {
    const diff = Math.abs(rawPct - CLEAN_WIDTH_RATIOS[i]);
    if (diff < minDiff) {
      minDiff = diff;
      best = CLEAN_WIDTH_RATIOS[i];
    }
  }
  return {
    widthPct: best,
    colSpan: clamp(Math.round((best / 100) * 12), 3, 12),
  };
}

interface PlacedCardRect {
  card: DashboardCardInstance;
  x: number;
  y: number;
  slotW: number;
  cardW: number;
  h: number;
}

function computeCornerPackedLayout(
  cards: DashboardCardInstance[],
  containerWidth: number
): { rects: PlacedCardRect[]; totalHeight: number } {
  const virtualWidth = Math.max(320, containerWidth + CARD_GAP);
  const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
  const rects: PlacedCardRect[] = [];
  const EPS = 0.75;
  let maxBottom = 0;

  for (const card of cards) {
    const widthPct = getCardWidthPct(card);
    const slotW = Math.min(virtualWidth, Math.max(240, (widthPct / 100) * virtualWidth));
    const slotH = card.height + CARD_GAP;

    const candidateXs = new Set<number>([0]);
    for (const p of placed) {
      candidateXs.add(p.x + p.w);
      if (p.x - slotW >= -EPS) {
        candidateXs.add(Math.max(0, p.x - slotW));
      }
    }
    if (virtualWidth - slotW >= 0) {
      candidateXs.add(virtualWidth - slotW);
    }

    const sortedByY = [...placed].sort((a, b) => a.y - b.y);

    let bestX = 0;
    let bestY = Infinity;

    for (const rawX of candidateXs) {
      const cx = Math.max(0, rawX);
      if (cx + slotW > virtualWidth + EPS) continue;

      let cy = 0;
      for (const r of sortedByY) {
        if (r.y >= cy + slotH - EPS) break;
        const overlapsX = cx < r.x + r.w - EPS && cx + slotW > r.x + EPS;
        const overlapsY = cy < r.y + r.h - EPS && cy + slotH > r.y + EPS;
        if (overlapsX && overlapsY) {
          cy = r.y + r.h;
        }
      }

      if (cy < bestY - EPS || (Math.abs(cy - bestY) <= EPS && cx < bestX)) {
        bestY = cy;
        bestX = cx;
      }
    }

    if (!Number.isFinite(bestY)) {
      bestX = 0;
      bestY = maxBottom;
    }

    placed.push({ x: bestX, y: bestY, w: slotW, h: slotH });
    maxBottom = Math.max(maxBottom, bestY + slotH);
    rects.push({
      card,
      x: bestX,
      y: bestY,
      slotW,
      cardW: Math.max(200, slotW - CARD_GAP),
      h: card.height,
    });
  }

  return {
    rects,
    totalHeight: Math.max(0, maxBottom - CARD_GAP),
  };
}

let lastKnownDashboardGridWidth = 0;

interface StudyMatrixHeatmapProps {
  studyDays: StudyDay[];
  darkMode: boolean;
  activePalette: ColorPalette;
  isPinned: boolean;
}

const MONTH_SHORT_NAMES = [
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
] as const;

const StudyMatrixHeatmap: React.FC<StudyMatrixHeatmapProps> = React.memo(
  ({ studyDays, darkMode, activePalette, isPinned }) => {
    const [hoveredDay, setHoveredDay] = useState<StudyDay | null>(null);

    const { totalCols, monthLabelsByCol } = useMemo(() => {
      const cols = Math.max(1, Math.ceil(studyDays.length / 7));
      const labels = new Map<number, string>();
      if (studyDays.length === 0) {
        return { totalCols: cols, monthLabelsByCol: labels };
      }

      const parseMonthDay = (dateStr: string) => {
        const parts = dateStr.split('-');
        const month = Number(parts[1]) - 1;
        const day = Number(parts[2]);
        return {
          month: Number.isFinite(month) && month >= 0 && month <= 11 ? month : 0,
          day: Number.isFinite(day) ? day : 1,
        };
      };

      const candidates: Array<{ col: number; label: string }> = [];
      let prevColMonth = -1;

      for (let col = 0; col < cols; col++) {
        const startIdx = col * 7;
        const endIdx = Math.min(studyDays.length, startIdx + 7);
        let firstOfMonthIdx = -1;
        let colFirstMonth = -1;

        for (let i = startIdx; i < endIdx; i++) {
          const { month, day } = parseMonthDay(studyDays[i].date);
          if (i === startIdx) colFirstMonth = month;
          if (day === 1) {
            firstOfMonthIdx = month;
            break;
          }
        }

        if (col === 0) {
          if (colFirstMonth >= 0) {
            candidates.push({ col: 0, label: MONTH_SHORT_NAMES[colFirstMonth] });
            prevColMonth = firstOfMonthIdx >= 0 ? firstOfMonthIdx : colFirstMonth;
          }
        } else if (firstOfMonthIdx >= 0) {
          candidates.push({ col, label: MONTH_SHORT_NAMES[firstOfMonthIdx] });
          prevColMonth = firstOfMonthIdx;
        } else if (colFirstMonth >= 0 && colFirstMonth !== prevColMonth) {
          candidates.push({ col, label: MONTH_SHORT_NAMES[colFirstMonth] });
          prevColMonth = colFirstMonth;
        }
      }

      // Apply GitHub-style spacing rules:
      // 1) If col 0 is immediately followed by another month within 2 columns, drop the cramped leading partial label.
      if (candidates.length >= 2 && candidates[0].col === 0 && candidates[1].col <= 2) {
        candidates.shift();
      }

      // 2) Keep at least 3 columns between labels and avoid clipping on the final trailing column.
      let lastPlacedCol = -10;
      for (const item of candidates) {
        if (item.col >= cols - 1) continue;
        if (item.col - lastPlacedCol < 3) continue;
        labels.set(item.col, item.label);
        lastPlacedCol = item.col;
      }

      return { totalCols: cols, monthLabelsByCol: labels };
    }, [studyDays]);

    const heatmapScrollRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      const el = heatmapScrollRef.current;
      if (!el) return;
      const handleWheel = (e: WheelEvent) => {
        if (el.scrollWidth <= el.clientWidth + 1) return;
        const isHorizontalIntent = Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey;
        if (!isHorizontalIntent) return;
        const primaryDelta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (primaryDelta === 0) return;
        e.preventDefault();
        e.stopPropagation();
        el.scrollLeft += primaryDelta;
      };
      el.addEventListener('wheel', handleWheel, { passive: false });
      return () => el.removeEventListener('wheel', handleWheel);
    }, [studyDays.length]);

    return (
      <div
        ref={heatmapScrollRef}
        className="overflow-x-auto overscroll-x-contain no-scrollbar pb-0.5 md:pb-1 pt-0.5 flex-1 min-h-0 flex flex-col justify-center"
      >
        <div className="min-w-[640px] md:min-w-[760px]">
          {/* GitHub-style Month Labels Row aligned to exact week columns */}
          <div
            className={`grid gap-0.5 md:gap-1 mb-1 md:mb-1.5 select-none ${
              darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
            style={{ gridTemplateColumns: `repeat(${totalCols}, minmax(0, 1fr))` }}
            aria-hidden="true"
          >
            {Array.from({ length: totalCols }, (_, colIdx) => {
              const monthLabel = monthLabelsByCol.get(colIdx);
              return (
                <div key={colIdx} className="relative h-3.5 md:h-4">
                  {monthLabel && (
                    <span className="absolute left-0 bottom-0 text-[9px] md:text-[11px] font-medium leading-none tracking-tight whitespace-nowrap">
                      {monthLabel}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div
            className="grid grid-flow-col grid-rows-7 gap-0.5 md:gap-1"
            style={{ gridTemplateColumns: `repeat(${totalCols}, minmax(0, 1fr))` }}
          >
            {studyDays.map((day) => {
              let cellStyle: React.CSSProperties = {
                backgroundColor: darkMode
                  ? 'rgba(255, 255, 255, 0.05)'
                  : 'rgba(0, 0, 0, 0.06)',
                borderColor: darkMode
                  ? 'rgba(255, 255, 255, 0.05)'
                  : 'rgba(0, 0, 0, 0.08)',
              };

              if (day.count === 1) {
                cellStyle = {
                  backgroundColor: `${activePalette.primary}35`,
                  borderColor: `${activePalette.primary}50`,
                };
              } else if (day.count === 2) {
                cellStyle = {
                  backgroundColor: `${activePalette.primary}70`,
                  borderColor: `${activePalette.primary}90`,
                };
              } else if (day.count === 3) {
                cellStyle = {
                  backgroundColor: activePalette.primary,
                  borderColor: activePalette.primary,
                  boxShadow: `0 0 8px ${activePalette.primary}40`,
                };
              } else if (day.count === 4) {
                cellStyle = {
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  borderColor: activePalette.accent,
                  boxShadow: `0 0 10px ${activePalette.accent}60`,
                };
              }

              return (
                <div
                  key={day.date}
                  onMouseEnter={() => setHoveredDay(day)}
                  onMouseLeave={() => setHoveredDay(null)}
                  className="w-2.5 h-2.5 md:w-3.5 md:h-3.5 rounded-[2px] md:rounded-[3px] border transition-transform duration-150 hover:scale-125 cursor-pointer"
                  style={cellStyle}
                  title={`${day.date}: ${day.hours} study hours`}
                />
              );
            })}
          </div>

          <div
            className={`flex items-center justify-between pt-2 md:pt-2.5 text-[10px] md:text-xs ${
              darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            <div className="min-h-[16px] md:min-h-[20px] font-mono">
              {hoveredDay ? (
                <span
                  style={{ color: activePalette.primary }}
                  className="font-medium tabular-nums"
                >
                  {hoveredDay.date} — {hoveredDay.hours} hours logged (
                  {hoveredDay.hours > 0 ? 'Active Session' : 'No Activity'})
                </span>
              ) : (
                <>
                  <span className="hidden md:inline">
                    {isPinned
                      ? 'Hover over any tile to inspect daily study hours · Unpin to move or resize'
                      : 'Card unlocked — drag to reposition or resize from corners'}
                  </span>
                  <span className="md:hidden">
                    Swipe horizontally · Tap tile for hours
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 md:gap-2">
              <span>Less</span>
              <span
                className="w-2.5 h-2.5 md:w-3 md:h-3 rounded-[2px] border"
                style={{
                  backgroundColor: darkMode
                    ? 'rgba(255, 255, 255, 0.05)'
                    : 'rgba(0, 0, 0, 0.06)',
                }}
              />
              <span
                className="w-2.5 h-2.5 md:w-3 md:h-3 rounded-[2px] border"
                style={{ backgroundColor: `${activePalette.primary}40` }}
              />
              <span
                className="w-2.5 h-2.5 md:w-3 md:h-3 rounded-[2px] border"
                style={{ backgroundColor: `${activePalette.primary}80` }}
              />
              <span
                className="w-2.5 h-2.5 md:w-3 md:h-3 rounded-[2px] border"
                style={{ backgroundColor: activePalette.primary }}
              />
              <span
                className="w-2.5 h-2.5 md:w-3 md:h-3 rounded-[2px] border"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                }}
              />
              <span>More</span>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

export const Dashboard: React.FC<DashboardProps> = React.memo(({
  studyDays,
  dailyStudySeconds = {},
  tasks,
  planners,
  onToggleTask,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onReorderTasks,
  onAddPlanner,
  onUpdatePlanner,
  onUpdatePlannerProgress,
  onDeletePlanner,
  onReorderPlanners,
  onOpenNotebookLM,
  onMetaverseEditChange,
  activePalette,
  darkMode,
  cards: controlledCards,
  onUpdateCards,
  syllabusCourses: controlledSyllabusCourses,
  onUpdateSyllabusCourses,
  examSchedules: controlledExamSchedules,
  onUpdateExamSchedules,
  timetableSlots: controlledTimetableSlots,
  onUpdateTimetableSlots,
  localCalendarEvents: controlledLocalCalendarEvents,
  onUpdateLocalCalendarEvents,
  scratchpadNotes: controlledScratchpadNotes,
  onUpdateScratchpadNotes,
  userName,
}) => {
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const [matrixYear, setMatrixYear] = useState<number>(currentYear);
  const [matrixYearMenuOpen, setMatrixYearMenuOpen] = useState(false);
  const matrixYearBtnRef = useRef<HTMLDivElement | null>(null);
  const [internalScratchpadNotes, setInternalScratchpadNotes] = useState<ScratchpadNote[]>(() => {
    try {
      const saved = localStorage.getItem('aether_scratchpad_notes_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const scratchpadNotes =
    controlledScratchpadNotes !== undefined ? controlledScratchpadNotes : internalScratchpadNotes;
  const setScratchpadNotes = (next: ScratchpadNote[]) => {
    if (onUpdateScratchpadNotes) {
      onUpdateScratchpadNotes(next);
    } else {
      setInternalScratchpadNotes(next);
      try {
        localStorage.setItem('aether_scratchpad_notes_v1', JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
    }
  };

  const matrixAvailableYears = useMemo(() => {
    const set = new Set<number>([currentYear, currentYear - 1, currentYear - 2, currentYear - 3]);
    for (const dateKey of Object.keys(dailyStudySeconds)) {
      const y = Number(dateKey.slice(0, 4));
      if (Number.isFinite(y) && y >= 2000 && y <= currentYear + 1) {
        set.add(y);
      }
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [dailyStudySeconds, currentYear]);

  useEffect(() => {
    if (!matrixYearMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (matrixYearBtnRef.current && !matrixYearBtnRef.current.contains(e.target as Node)) {
        setMatrixYearMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [matrixYearMenuOpen]);

  const activeMatrixStudyDays = useMemo(() => {
    if (matrixYear === currentYear) return studyDays;
    const hoursMap: Record<string, number> = {};
    for (const [dateKey, secs] of Object.entries(dailyStudySeconds)) {
      hoursMap[dateKey] = Number(secs) / 3600;
    }
    return generateCalendarYearStudyData(hoursMap, matrixYear);
  }, [matrixYear, currentYear, studyDays, dailyStudySeconds]);

  const [showAddCardModal, setShowAddCardModal] = useState(false);
  const [cardPendingDelete, setCardPendingDelete] = useState<DashboardCardInstance | null>(null);
  const [editingTitleCard, setEditingTitleCard] = useState<DashboardCardInstance | null>(null);
  const [draftCardTitle, setDraftCardTitle] = useState('');
  const [isMetaverseEdit, setIsMetaverseEdit] = useState(false);
  const [freeLayoutMap, setFreeLayoutMap] = useState<Record<string, FreeCardRect>>({});
  const [freeZOrder, setFreeZOrder] = useState<Record<string, number>>({});
  const [activeFreeDragId, setActiveFreeDragId] = useState<string | null>(null);
  const topZCounterRef = useRef<number>(10);

  useEffect(() => {
    return () => {
      onMetaverseEditChange?.(false);
    };
  }, [onMetaverseEditChange]);

  // Modular Dashboard Cards layout (default: Pinned Study Matrix, Tasks & Weekly Timetable)
  const [internalCards, setInternalCards] = useState<DashboardCardInstance[]>(() => {
    try {
      const saved = localStorage.getItem('aether_dashboard_cards_v1');
      if (saved) {
        return normalizeDashboardCards(JSON.parse(saved));
      }
    } catch {
      // fallback to default
    }
    return DEFAULT_DASHBOARD_CARDS;
  });
  const cards = controlledCards !== undefined ? controlledCards : internalCards;
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  const setCards = (
    updater: DashboardCardInstance[] | ((prev: DashboardCardInstance[]) => DashboardCardInstance[])
  ) => {
    const next = typeof updater === 'function' ? updater(cardsRef.current) : updater;
    if (onUpdateCards) {
      onUpdateCards(next);
    } else {
      setInternalCards(next);
    }
  };

  useEffect(() => {
    if (onUpdateCards) return;
    try {
      localStorage.setItem('aether_dashboard_cards_v1', JSON.stringify(cards));
    } catch {
      // ignore quota issues
    }
  }, [cards, onUpdateCards]);

  // Persistent Card Data Stores (zero dummy data)
  const [internalSyllabusCourses, setInternalSyllabusCourses] = useState<SyllabusCourse[]>(() => {
    try {
      const saved = localStorage.getItem('aether_syllabus_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const syllabusCourses =
    controlledSyllabusCourses !== undefined ? controlledSyllabusCourses : internalSyllabusCourses;
  const syllabusRef = useRef(syllabusCourses);
  syllabusRef.current = syllabusCourses;
  const setSyllabusCourses = (
    updater: SyllabusCourse[] | ((prev: SyllabusCourse[]) => SyllabusCourse[])
  ) => {
    const next = typeof updater === 'function' ? updater(syllabusRef.current) : updater;
    if (onUpdateSyllabusCourses) {
      onUpdateSyllabusCourses(next);
    } else {
      setInternalSyllabusCourses(next);
    }
  };
  useEffect(() => {
    if (onUpdateSyllabusCourses) return;
    try {
      localStorage.setItem('aether_syllabus_v1', JSON.stringify(syllabusCourses));
    } catch {
      // ignore quota issues
    }
  }, [syllabusCourses, onUpdateSyllabusCourses]);

  const [internalExamSchedules, setInternalExamSchedules] = useState<ExamScheduleEntry[]>(() => {
    try {
      const saved = localStorage.getItem('aether_exam_schedule_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const examSchedules =
    controlledExamSchedules !== undefined ? controlledExamSchedules : internalExamSchedules;
  const examSchedulesRef = useRef(examSchedules);
  examSchedulesRef.current = examSchedules;
  const setExamSchedules = (
    updater: ExamScheduleEntry[] | ((prev: ExamScheduleEntry[]) => ExamScheduleEntry[])
  ) => {
    const next = typeof updater === 'function' ? updater(examSchedulesRef.current) : updater;
    if (onUpdateExamSchedules) {
      onUpdateExamSchedules(next);
    } else {
      setInternalExamSchedules(next);
    }
  };
  useEffect(() => {
    if (onUpdateExamSchedules) return;
    try {
      localStorage.setItem('aether_exam_schedule_v1', JSON.stringify(examSchedules));
    } catch {
      // ignore quota issues
    }
  }, [examSchedules, onUpdateExamSchedules]);

  const [internalTimetableSlots, setInternalTimetableSlots] = useState<TimetableSlot[]>(() => {
    try {
      const saved = localStorage.getItem('aether_timetable_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const timetableSlots =
    controlledTimetableSlots !== undefined ? controlledTimetableSlots : internalTimetableSlots;
  const timetableSlotsRef = useRef(timetableSlots);
  timetableSlotsRef.current = timetableSlots;
  const setTimetableSlots = (
    updater: TimetableSlot[] | ((prev: TimetableSlot[]) => TimetableSlot[])
  ) => {
    const next = typeof updater === 'function' ? updater(timetableSlotsRef.current) : updater;
    if (onUpdateTimetableSlots) {
      onUpdateTimetableSlots(next);
    } else {
      setInternalTimetableSlots(next);
    }
  };
  useEffect(() => {
    if (onUpdateTimetableSlots) return;
    try {
      localStorage.setItem('aether_timetable_v1', JSON.stringify(timetableSlots));
    } catch {
      // ignore quota issues
    }
  }, [timetableSlots, onUpdateTimetableSlots]);

  const [internalLocalCalendarEvents, setInternalLocalCalendarEvents] = useState<CalendarEventEntry[]>(() => {
    try {
      const saved = localStorage.getItem('aether_local_calendar_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const localCalendarEvents =
    controlledLocalCalendarEvents !== undefined
      ? controlledLocalCalendarEvents
      : internalLocalCalendarEvents;
  const localCalendarEventsRef = useRef(localCalendarEvents);
  localCalendarEventsRef.current = localCalendarEvents;
  const setLocalCalendarEvents = (
    updater: CalendarEventEntry[] | ((prev: CalendarEventEntry[]) => CalendarEventEntry[])
  ) => {
    const next =
      typeof updater === 'function' ? updater(localCalendarEventsRef.current) : updater;
    if (onUpdateLocalCalendarEvents) {
      onUpdateLocalCalendarEvents(next);
    } else {
      setInternalLocalCalendarEvents(next);
    }
  };
  useEffect(() => {
    if (onUpdateLocalCalendarEvents) return;
    try {
      localStorage.setItem('aether_local_calendar_v1', JSON.stringify(localCalendarEvents));
    } catch {
      // ignore quota issues
    }
  }, [localCalendarEvents, onUpdateLocalCalendarEvents]);

  // Aggregate calendar events and timetable slots across both primary state and any isolated cards
  // so importing courses into any Syllabus Tracker card always sees all user schedules.
  const allCalendarEvents = useMemo<CalendarEventEntry[]>(() => {
    const seen = new Set<string>();
    const combined: CalendarEventEntry[] = [];
    const addEvents = (list?: CalendarEventEntry[]) => {
      if (!list) return;
      for (const ev of list) {
        if (!ev?.id || seen.has(ev.id)) continue;
        seen.add(ev.id);
        combined.push(ev);
      }
    };
    addEvents(localCalendarEvents);
    for (const c of cards) {
      if (c.type === 'calendar' && c.isolated && c.calendarEvents?.length) {
        addEvents(c.calendarEvents);
      }
    }
    return combined;
  }, [localCalendarEvents, cards]);

  const allTimetableSlots = useMemo<TimetableSlot[]>(() => {
    const seen = new Set<string>();
    const combined: TimetableSlot[] = [];
    const addSlots = (list?: TimetableSlot[]) => {
      if (!list) return;
      for (const slot of list) {
        if (!slot?.id || seen.has(slot.id)) continue;
        seen.add(slot.id);
        combined.push(slot);
      }
    };
    addSlots(timetableSlots);
    for (const c of cards) {
      if (c.type === 'timetable' && c.isolated && c.timetableSlots?.length) {
        addSlots(c.timetableSlots);
      }
    }
    return combined;
  }, [timetableSlots, cards]);

  // Drag-and-drop card reordering (no drag icon)
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);
  const [dragReadyCardId, setDragReadyCardId] = useState<string | null>(null);

  // Corner resizing & responsive 2D corner-packing layout measurement
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [resizingCardId, setResizingCardId] = useState<string | null>(null);
  const [gridWidth, setGridWidth] = useState<number>(() => lastKnownDashboardGridWidth);
  const [layoutTransitionReady, setLayoutTransitionReady] = useState<boolean>(false);
  const [isDesktopGrid, setIsDesktopGrid] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useLayoutEffect(() => {
    const updateMeasure = () => {
      if (gridRef.current) {
        const w = gridRef.current.clientWidth;
        if (w > 0) {
          lastKnownDashboardGridWidth = w;
          setGridWidth(w);
        }
      }
      setIsDesktopGrid(window.innerWidth >= 1024);
      setIsMobileViewport(window.innerWidth < 768);
    };
    updateMeasure();

    let settleRaf2 = 0;
    const settleRaf1 = window.requestAnimationFrame(() => {
      settleRaf2 = window.requestAnimationFrame(() => {
        setLayoutTransitionReady(true);
      });
    });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && gridRef.current) {
      ro = new ResizeObserver(() => {
        if (gridRef.current) {
          const w = gridRef.current.clientWidth;
          if (w > 0) {
            lastKnownDashboardGridWidth = w;
            setGridWidth(w);
          }
        }
        setIsDesktopGrid(window.innerWidth >= 1024);
        setIsMobileViewport(window.innerWidth < 768);
      });
      ro.observe(gridRef.current);
    }
    window.addEventListener('resize', updateMeasure);
    return () => {
      window.cancelAnimationFrame(settleRaf1);
      if (settleRaf2) window.cancelAnimationFrame(settleRaf2);
      ro?.disconnect();
      window.removeEventListener('resize', updateMeasure);
    };
  }, []);

  const packedLayout = useMemo(() => {
    if (!isDesktopGrid || gridWidth <= 0) return null;
    return computeCornerPackedLayout(cards, gridWidth);
  }, [cards, gridWidth, isDesktopGrid]);

  const metaverseTotalHeight = useMemo(() => {
    if (!isMetaverseEdit || cards.length === 0) return 0;
    let maxB = 0;
    for (const card of cards) {
      if (isMobileViewport && card.type === 'study_matrix') continue;
      const r = freeLayoutMap[card.id];
      if (r) {
        maxB = Math.max(maxB, r.y + r.h);
      }
    }
    return Math.max(240, maxB);
  }, [isMetaverseEdit, isMobileViewport, cards, freeLayoutMap]);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      resizeLenis();
    });
    const timer = window.setTimeout(() => {
      resizeLenis();
    }, 340);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [cards.length, packedLayout?.totalHeight, metaverseTotalHeight, isMetaverseEdit]);

  const bringCardToFront = (cardId: string) => {
    topZCounterRef.current += 1;
    const nextZ = topZCounterRef.current;
    setFreeZOrder((prev) => ({ ...prev, [cardId]: nextZ }));
  };

  const enterMetaverseEdit = () => {
    const cw = gridRef.current?.clientWidth || gridWidth || 1000;
    const initialMap: Record<string, FreeCardRect> = {};
    const initialZ: Record<string, number> = {};
    let fallbackY = 0;

    cards.forEach((card, index) => {
      if (isMobileViewport && card.type === 'study_matrix') return;
      const matched = packedLayout?.rects.find((r) => r.card.id === card.id);
      if (matched) {
        initialMap[card.id] = {
          x: Math.round(matched.x),
          y: Math.round(matched.y),
          w: Math.round(matched.cardW),
          h: Math.round(matched.h),
        };
      } else {
        const w = Math.max(240, Math.round(cw));
        const h = isMobileViewport ? getMobileCardHeight(card) : card.height;
        initialMap[card.id] = {
          x: 0,
          y: fallbackY,
          w,
          h,
        };
        fallbackY += h + CARD_GAP;
      }
      initialZ[card.id] = index + 1;
    });

    topZCounterRef.current = cards.length + 2;
    setFreeLayoutMap(initialMap);
    setFreeZOrder(initialZ);
    setDragReadyCardId(null);
    setDraggingCardId(null);
    setIsMetaverseEdit(true);
    onMetaverseEditChange?.(true);
  };

  const exitMetaverseEdit = () => {
    const cw = gridRef.current?.clientWidth || gridWidth || 1200;
    const virtualWidth = Math.max(320, cw + CARD_GAP);

    const movableWithRects: Array<{ card: DashboardCardInstance; rect: FreeCardRect }> = [];
    const pinnedAtIndex = new Map<number, DashboardCardInstance>();

    cards.forEach((card, idx) => {
      if (isCardPinned(card) || (isMobileViewport && card.type === 'study_matrix')) {
        pinnedAtIndex.set(idx, card);
        return;
      }
      const fallbackW = clamp((getCardWidthPct(card) / 100) * virtualWidth - CARD_GAP, 220, cw);
      const fallbackH = isMobileViewport ? getMobileCardHeight(card) : card.height;
      const rect = freeLayoutMap[card.id] ?? {
        x: 0,
        y: idx * (fallbackH + CARD_GAP),
        w: fallbackW,
        h: fallbackH,
      };
      movableWithRects.push({ card, rect });
    });

    movableWithRects.sort((a, b) => {
      const rowA = Math.round(a.rect.y / 48);
      const rowB = Math.round(b.rect.y / 48);
      if (rowA !== rowB) return rowA - rowB;
      if (Math.abs(a.rect.x - b.rect.x) > 12) return a.rect.x - b.rect.x;
      return a.rect.y - b.rect.y;
    });

    const fittedMovable: DashboardCardInstance[] = movableWithRects.map(({ card, rect }) => {
      if (isMobileViewport) {
        const snappedMobileHeight = clamp(Math.round(rect.h / 20) * 20, 200, 920);
        return {
          ...card,
          mobileHeight: snappedMobileHeight,
        };
      }
      const rawWidthPct = clamp(((rect.w + CARD_GAP) / virtualWidth) * 100, 25, 100);
      const { widthPct, colSpan } = snapToClosestRatio(rawWidthPct);
      const minH = card.type === 'study_matrix' ? 220 : 280;
      const snappedHeight = clamp(Math.round(rect.h / 20) * 20, minH, 920);
      return {
        ...card,
        widthPct,
        colSpan,
        height: snappedHeight,
      };
    });

    const fittedCards: DashboardCardInstance[] = [];
    let movableCursor = 0;
    for (let i = 0; i < cards.length; i++) {
      const pinnedCard = pinnedAtIndex.get(i);
      if (pinnedCard) {
        fittedCards.push(pinnedCard);
      } else if (movableCursor < fittedMovable.length) {
        fittedCards.push(fittedMovable[movableCursor++]);
      }
    }

    setCards(fittedCards);
    setIsMetaverseEdit(false);
    setActiveFreeDragId(null);
    setResizingCardId(null);
    onMetaverseEditChange?.(false);
  };

  const toggleMetaverseEdit = () => {
    if (isMetaverseEdit) {
      exitMetaverseEdit();
    } else {
      enterMetaverseEdit();
    }
  };

  const startResize = (
    e: React.PointerEvent<HTMLElement>,
    card: DashboardCardInstance,
    direction: ResizeDirection
  ) => {
    if ((e.pointerType === 'mouse' && e.button !== 0) || isCardPinned(card)) return;
    e.preventDefault();
    e.stopPropagation();

    const captureTarget = e.currentTarget;
    const pointerId = e.pointerId;
    try {
      captureTarget?.setPointerCapture?.(pointerId);
    } catch {
      // ignore if pointer capture is unsupported
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const rawGridW = gridRef.current?.clientWidth || gridWidth || 1200;
    const containerWidth = rawGridW + CARD_GAP;

    setResizingCardId(card.id);
    setDragReadyCardId(null);

    const prevBodyCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    const prevBodyTouchAction = document.body.style.touchAction;
    const prevHtmlTouchAction = document.documentElement.style.touchAction;
    document.body.style.cursor =
      direction === 'n' || direction === 's'
        ? 'ns-resize'
        : direction === 'w' || direction === 'e'
        ? 'ew-resize'
        : direction === 'ne' || direction === 'sw'
        ? 'nesw-resize'
        : 'nwse-resize';
    document.body.style.userSelect = 'none';
    document.body.style.touchAction = 'none';
    document.documentElement.style.touchAction = 'none';

    const lenis = getLenis();
    lenis?.stop();

    const preventTouchScroll = (touchEvent: TouchEvent) => {
      if (touchEvent.cancelable) {
        touchEvent.preventDefault();
      }
    };
    window.addEventListener('touchmove', preventTouchScroll, { passive: false });

    const cleanupCommon = () => {
      try {
        if (captureTarget?.hasPointerCapture?.(pointerId)) {
          captureTarget.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore
      }
      window.removeEventListener('touchmove', preventTouchScroll);
      document.body.style.cursor = prevBodyCursor;
      document.body.style.userSelect = prevUserSelect;
      document.body.style.touchAction = prevBodyTouchAction;
      document.documentElement.style.touchAction = prevHtmlTouchAction;
      lenis?.start();
      resizeLenis();
      setResizingCardId(null);
    };

    if (isMetaverseEdit) {
      bringCardToFront(card.id);
      const fallbackW = clamp((getCardWidthPct(card) / 100) * containerWidth - CARD_GAP, 220, rawGridW);
      const fallbackH = isMobileViewport ? getMobileCardHeight(card) : card.height;
      const startRect: FreeCardRect = freeLayoutMap[card.id] ?? {
        x: 0,
        y: 0,
        w: fallbackW,
        h: fallbackH,
      };
      const minW = 220;
      const maxW = Math.max(rawGridW, 320);
      const minH = 200;
      const maxH = 1100;

      let latestClientX = startX;
      let latestClientY = startY;
      let rafId: number | null = null;

      const applyFreeResize = () => {
        rafId = null;
        const dx = latestClientX - startX;
        const dy = latestClientY - startY;

        let nextW = startRect.w;
        let nextX = startRect.x;
        let nextH = startRect.h;
        let nextY = startRect.y;

        if (direction === 'w' || direction === 'nw' || direction === 'sw') {
          const maxLeftGrow = startRect.x + startRect.w;
          nextW = clamp(startRect.w - dx, minW, Math.min(maxW, maxLeftGrow));
          nextX = startRect.x + (startRect.w - nextW);
        } else if (direction === 'e' || direction === 'ne' || direction === 'se') {
          nextW = clamp(startRect.w + dx, minW, Math.max(minW, maxW - startRect.x));
        }

        if (direction === 'n' || direction === 'nw' || direction === 'ne') {
          const maxTopGrow = startRect.y + startRect.h;
          nextH = clamp(startRect.h - dy, minH, Math.min(maxH, maxTopGrow));
          nextY = startRect.y + (startRect.h - nextH);
        } else if (direction === 's' || direction === 'sw' || direction === 'se') {
          nextH = clamp(startRect.h + dy, minH, maxH);
        }

        setFreeLayoutMap((prev) => ({
          ...prev,
          [card.id]: {
            x: Math.round(nextX),
            y: Math.round(nextY),
            w: Math.round(nextW),
            h: Math.round(nextH),
          },
        }));
      };

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== pointerId) return;
        latestClientX = moveEvent.clientX;
        latestClientY = moveEvent.clientY;
        if (rafId === null) {
          rafId = window.requestAnimationFrame(applyFreeResize);
        }
      };

      const handlePointerUp = (upEvent: PointerEvent) => {
        if (upEvent.pointerId !== pointerId) return;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          applyFreeResize();
        }
        cleanupCommon();
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerUp);
      };

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerUp);
      return;
    }

    const startWidthPct = getCardWidthPct(card);
    const startWidthPx = (startWidthPct / 100) * containerWidth;
    const startHeightPx = isMobileViewport ? getMobileCardHeight(card) : card.height;

    let latestClientX = startX;
    let latestClientY = startY;
    let rafId: number | null = null;

    const applyResize = () => {
      rafId = null;
      const rawDx = latestClientX - startX;
      const rawDy = latestClientY - startY;

      const signedDx =
        direction === 'ne' || direction === 'se' || direction === 'e'
          ? rawDx
          : direction === 'nw' || direction === 'sw' || direction === 'w'
          ? -rawDx
          : 0;
      const signedDy =
        direction === 'se' || direction === 'sw' || direction === 's'
          ? rawDy
          : direction === 'nw' || direction === 'ne' || direction === 'n'
          ? -rawDy
          : 0;

      if (isMobileViewport) {
        const nextMobileHeight = clamp(Math.round(startHeightPx + signedDy), 200, 920);
        setCards((prev) =>
          prev.map((c) => (c.id === card.id ? { ...c, mobileHeight: nextMobileHeight } : c))
        );
        return;
      }

      const targetWidthPx = startWidthPx + signedDx;
      const nextWidthPct = clamp(
        Math.round(((targetWidthPx / containerWidth) * 100) * 100) / 100,
        25,
        100
      );
      const nextColSpan = clamp(Math.round((nextWidthPct / 100) * 12), 3, 12);
      const minHeight = card.type === 'study_matrix' ? 220 : 280;
      const nextHeight = clamp(Math.round(startHeightPx + signedDy), minHeight, 920);

      setCards((prev) =>
        prev.map((c) =>
          c.id === card.id
            ? { ...c, widthPct: nextWidthPct, colSpan: nextColSpan, height: nextHeight }
            : c
        )
      );
    };

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      latestClientX = moveEvent.clientX;
      latestClientY = moveEvent.clientY;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyResize);
      }
    };

    const handlePointerUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        applyResize();
      }
      cleanupCommon();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  const startFreeDrag = (e: React.PointerEvent, card: DashboardCardInstance) => {
    if (
      !isMetaverseEdit ||
      isCardPinned(card) ||
      resizingCardId !== null ||
      (e.pointerType === 'mouse' && e.button !== 0)
    ) {
      return;
    }
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'button, input, textarea, select, label, a, [data-resize-corner], [data-resize-edge], [data-no-drag]'
      )
    ) {
      return;
    }

    bringCardToFront(card.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;
    const rawGridW = gridRef.current?.clientWidth || gridWidth || 1200;
    const fallbackW = clamp((getCardWidthPct(card) / 100) * (rawGridW + CARD_GAP) - CARD_GAP, 220, rawGridW);
    const fallbackH = isMobileViewport ? getMobileCardHeight(card) : card.height;
    const startRect: FreeCardRect = freeLayoutMap[card.id] ?? {
      x: 0,
      y: 0,
      w: fallbackW,
      h: fallbackH,
    };

    let hasActivatedDrag = false;
    let latestClientX = startX;
    let latestClientY = startY;
    let rafId: number | null = null;
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    const prevBodyTouchAction = document.body.style.touchAction;
    const prevHtmlTouchAction = document.documentElement.style.touchAction;
    const lenis = getLenis();

    const preventTouchScroll = (touchEvent: TouchEvent) => {
      if (hasActivatedDrag && touchEvent.cancelable) {
        touchEvent.preventDefault();
      }
    };
    window.addEventListener('touchmove', preventTouchScroll, { passive: false });

    const applyFreeMove = () => {
      rafId = null;
      const dx = latestClientX - startX;
      const dy = latestClientY - startY;
      const maxX = Math.max(0, rawGridW - startRect.w);
      const nextX = clamp(Math.round(startRect.x + dx), 0, maxX);
      const nextY = Math.max(0, Math.round(startRect.y + dy));

      setFreeLayoutMap((prev) => ({
        ...prev,
        [card.id]: {
          ...startRect,
          x: nextX,
          y: nextY,
        },
      }));
    };

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      latestClientX = moveEvent.clientX;
      latestClientY = moveEvent.clientY;

      if (!hasActivatedDrag) {
        const dist = Math.hypot(latestClientX - startX, latestClientY - startY);
        if (dist < 4) return;
        hasActivatedDrag = true;
        setActiveFreeDragId(card.id);
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
        document.body.style.touchAction = 'none';
        document.documentElement.style.touchAction = 'none';
        lenis?.stop();
      }

      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyFreeMove);
      }
    };

    const handlePointerUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        if (hasActivatedDrag) applyFreeMove();
      }
      window.removeEventListener('touchmove', preventTouchScroll);
      if (hasActivatedDrag) {
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        document.body.style.touchAction = prevBodyTouchAction;
        document.documentElement.style.touchAction = prevHtmlTouchAction;
        lenis?.start();
        resizeLenis();
        setActiveFreeDragId(null);
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  const updateIsolatedCard = (
    cardId: string,
    updater: (card: DashboardCardInstance) => DashboardCardInstance
  ) => {
    setCards((prev) => prev.map((c) => (c.id === cardId ? updater(c) : c)));
  };

  const handleAddCard = (type: DashboardCardType) => {
    const meta = CARD_CATALOG.find((c) => c.type === type);
    if (!meta) return;
    if (type === 'study_matrix') {
      try {
        localStorage.removeItem('aether_study_matrix_deleted_v1');
      } catch {
        // ignore storage restrictions
      }
    }
    const nextCard: DashboardCardInstance = {
      id: `card-${type}-${Date.now()}`,
      type,
      colSpan: meta.defaultColSpan,
      widthPct: meta.defaultWidthPct,
      height: meta.defaultHeight,
      ...(type === 'study_matrix' ? { pinned: true } : {}),
      isolated: true,
      ...(type === 'tasks' ? { tasks: [] } : {}),
      ...(type === 'planner' ? { planners: [] } : {}),
      ...(type === 'syllabus' ? { syllabusCourses: [] } : {}),
      ...(type === 'exam_schedule' ? { examSchedules: [] } : {}),
      ...(type === 'timetable' ? { timetableSlots: [] } : {}),
      ...(type === 'calendar' ? { calendarEvents: [] } : {}),
      ...(type === 'scratchpad' ? { scratchpadNotes: [] } : {}),
    };
    if (isMetaverseEdit) {
      const cw = gridRef.current?.clientWidth || gridWidth || 1000;
      const virtualW = Math.max(320, cw + CARD_GAP);
      const cardW = clamp(Math.round((meta.defaultWidthPct / 100) * virtualW - CARD_GAP), 220, cw);
      let maxB = 0;
      let activeFreeCount = 0;
      cards.forEach((existingCard) => {
        const r = freeLayoutMap[existingCard.id];
        if (r) {
          activeFreeCount += 1;
          maxB = Math.max(maxB, r.y + r.h);
        }
      });
      const spawnY = activeFreeCount > 0 ? maxB + CARD_GAP : 0;
      topZCounterRef.current += 1;
      const nextZ = topZCounterRef.current;
      setFreeLayoutMap((prev) => ({
        ...prev,
        [nextCard.id]: {
          x: Math.max(0, Math.round((cw - cardW) / 2)),
          y: spawnY,
          w: cardW,
          h: meta.defaultHeight,
        },
      }));
      setFreeZOrder((prev) => ({ ...prev, [nextCard.id]: nextZ }));
    }
    setCards((prev) => [...prev, nextCard]);
    setShowAddCardModal(false);

    window.setTimeout(() => {
      resizeLenis();
      const addedEl = gridRef.current?.querySelector<HTMLElement>(
        `[data-card-id="${nextCard.id}"]`
      );
      addedEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 90);
  };

  const handleToggleCardPin = (cardId: string) => {
    setDragReadyCardId(null);
    setDraggingCardId(null);
    setCards((prev) =>
      prev.map((c) => {
        if (c.id !== cardId) return c;
        const currentlyPinned = isCardPinned(c);
        return { ...c, pinned: !currentlyPinned };
      })
    );
  };

  const handleConfirmDeleteCard = () => {
    if (!cardPendingDelete) return;
    const idToDelete = cardPendingDelete.id;
    const wasStudyMatrix = cardPendingDelete.type === 'study_matrix';
    setCardPendingDelete(null);
    setCards((prev) => {
      const next = prev.filter((c) => c.id !== idToDelete);
      if (wasStudyMatrix && !next.some((c) => c.type === 'study_matrix')) {
        try {
          localStorage.setItem('aether_study_matrix_deleted_v1', '1');
        } catch {
          // ignore storage restrictions
        }
      }
      return next;
    });
    setFreeLayoutMap((prev) => {
      if (!(idToDelete in prev)) return prev;
      const next = { ...prev };
      delete next[idToDelete];
      return next;
    });
    setFreeZOrder((prev) => {
      if (!(idToDelete in prev)) return prev;
      const next = { ...prev };
      delete next[idToDelete];
      return next;
    });
  };

  const handleOpenEditTitle = (card: DashboardCardInstance) => {
    setEditingTitleCard(card);
    setDraftCardTitle(getCardDisplayTitle(card));
  };

  const handleSaveCardTitle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTitleCard) return;
    const trimmed = draftCardTitle.trim();
    const defaultTitle = DEFAULT_CARD_TITLES[editingTitleCard.type];
    const nextTitle = trimmed && trimmed !== defaultTitle ? trimmed : undefined;
    setCards((prev) =>
      prev.map((c) => (c.id === editingTitleCard.id ? { ...c, title: nextTitle } : c))
    );
    setEditingTitleCard(null);
    setDraftCardTitle('');
  };

  // Real-time study hours summary calculations for the selected matrix year
  const { totalHours, currentStreak } = useMemo(() => {
    let hours = 0;
    let curStreak = 0;
    let bestStreak = 0;
    let run = 0;

    for (const d of activeMatrixStudyDays) {
      if (d.hours > 0) {
        hours += d.hours;
        run += 1;
        if (run > bestStreak) bestStreak = run;
      } else {
        run = 0;
      }
    }

    if (matrixYear === currentYear) {
      for (let i = activeMatrixStudyDays.length - 1; i >= 0; i--) {
        if (activeMatrixStudyDays[i].hours > 0) curStreak++;
        else break;
      }
    } else {
      curStreak = bestStreak;
    }

    return {
      totalHours: +hours.toFixed(1),
      currentStreak: curStreak,
    };
  }, [activeMatrixStudyDays, matrixYear, currentYear]);

  return (
    <div
      data-dashboard-root="true"
      className="relative min-h-[100dvh] md:min-h-screen pt-4 pb-24 md:pt-28 md:pb-16 px-3.5 md:px-8 lg:px-12 max-w-[1720px] w-full mx-auto space-y-4 md:space-y-8 transition-colors duration-300"
    >
      {/* Dark Spatial Metaverse Depth Scrim (dims entire background, header & heatmap cleanly) */}
      <AnimatePresence>
        {isMetaverseEdit && (
          <motion.div
            key="metaverse-spatial-void"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
            aria-hidden="true"
            className="fixed inset-0 z-[210] pointer-events-auto overflow-hidden"
            style={{
              background: `radial-gradient(ellipse 75% 58% at 50% 42%, ${activePalette.primary}12 0%, rgba(3, 6, 14, 0.90) 48%, rgba(1, 2, 6, 0.97) 100%)`,
              backdropFilter: 'blur(12px) saturate(0.7) brightness(0.42)',
              WebkitBackdropFilter: 'blur(12px) saturate(0.7) brightness(0.42)',
            }}
          >
            {/* Deep perspective floor grid for Z-axis spatial depth */}
            <div
              className="absolute inset-x-[-20%] bottom-[-10%] h-[62vh] pointer-events-none"
              style={{
                transform: 'perspective(900px) rotateX(68deg)',
                transformOrigin: 'center bottom',
                backgroundImage: `
                  linear-gradient(to right, ${activePalette.primary}1c 1px, transparent 1px),
                  linear-gradient(to bottom, ${activePalette.primary}14 1px, transparent 1px)
                `,
                backgroundSize: '56px 56px',
                maskImage: 'radial-gradient(ellipse 72% 80% at 50% 60%, black 0%, transparent 78%)',
                WebkitMaskImage: 'radial-gradient(ellipse 72% 80% at 50% 60%, black 0%, transparent 78%)',
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Welcome & Metaverse Edit Control */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5 md:gap-4">
        <div className="pr-28 md:pr-0">
          {(() => {
            const firstName = extractFirstName(userName);
            if (!firstName) return null;
            return (
              <div
                className="flex items-center gap-2 text-[11px] md:text-xs font-semibold uppercase tracking-wider mb-0.5 md:mb-1"
                style={{ color: activePalette.primary }}
              >
                <span>{`Welcome, ${firstName}`}</span>
              </div>
            );
          })()}
          <h1
            className={`text-2xl md:text-4xl font-extrabold tracking-tight ${
              darkMode ? 'text-slate-100' : 'text-slate-900'
            }`}
          >
            Dashboard
          </h1>
          <p
            className={`hidden md:block text-sm mt-1 ${
              darkMode ? 'text-slate-400' : 'text-slate-600'
            }`}
          >
            Modular study command center — resize any card from its corners and drag to reorder.
          </p>
        </div>

        {/* METAVERSE Freeform Edit Button */}
        <button
          type="button"
          onClick={toggleMetaverseEdit}
          aria-pressed={isMetaverseEdit}
          title={isMetaverseEdit ? 'Exit Metaverse mode and fit cards to closest ratio' : 'Enter Metaverse freeform layout mode'}
          className={`relative px-3 py-1.5 min-h-[34px] md:px-4 md:py-2.5 md:min-h-[42px] rounded-xl text-[11px] md:text-xs font-extrabold tracking-wider uppercase inline-flex items-center justify-center gap-1.5 md:gap-2 border shrink-0 self-start md:self-auto transition-all duration-300 cursor-pointer focus:outline-none ${
            isMetaverseEdit
              ? 'z-[220] text-white'
              : `liquid-glass shadow-inner ${
                  darkMode
                    ? 'bg-slate-950/20 border-white/10 text-slate-100 hover:bg-slate-900/40'
                    : 'bg-white/90 border-slate-300 text-slate-900 hover:bg-white'
                }`
          }`}
          style={
            isMetaverseEdit
              ? {
                  background: `linear-gradient(135deg, color-mix(in srgb, ${activePalette.primary} 34%, rgba(8, 12, 24, 0.94)), color-mix(in srgb, ${activePalette.accent} 28%, rgba(8, 12, 24, 0.96)))`,
                  borderColor: activePalette.primary,
                  boxShadow: `0 0 26px ${activePalette.primary}80, 0 0 60px ${activePalette.accent}42, 0 18px 36px -6px rgba(0, 0, 0, 0.92), inset 0 1px 0 rgba(255, 255, 255, 0.35)`,
                }
              : {
                  borderColor: `${activePalette.primary}45`,
                  boxShadow: `0 6px 20px -8px ${activePalette.primary}35`,
                }
          }
        >
          <Box
            className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0 transition-transform duration-300"
            style={{
              color: isMetaverseEdit ? '#ffffff' : activePalette.primary,
              filter: isMetaverseEdit ? `drop-shadow(0 0 8px ${activePalette.primary})` : undefined,
              transform: isMetaverseEdit ? 'scale(1.12) rotate(12deg)' : 'scale(1)',
            }}
          />
          <span>METAVERSE</span>
        </button>
      </div>

      {/* Modular Resizable & Drag-Reorderable Cards Grid (2D Corner-Fitting Packing in Normal Mode / Freeform Floating in Metaverse Edit) */}
      <div
        ref={gridRef}
        style={
          isMetaverseEdit
            ? { height: `${metaverseTotalHeight}px`, perspective: '1400px' }
            : packedLayout
            ? { height: `${packedLayout.totalHeight}px` }
            : undefined
        }
        className={`relative w-full ${
          isMetaverseEdit
            ? `z-[220]${layoutTransitionReady ? ' transition-[height] duration-300 ease-out' : ''}`
            : packedLayout
            ? layoutTransitionReady
              ? 'transition-[height] duration-300 ease-out'
              : ''
            : 'flex flex-col gap-3.5 md:gap-6'
        }`}
      >
        <AnimatePresence initial={false}>
          {cards.map((card, idx) => {
            if (isMobileViewport && card.type === 'study_matrix') {
              return null;
            }
            const rect = !isMetaverseEdit ? packedLayout?.rects[idx] : undefined;
            const freeRect = isMetaverseEdit ? freeLayoutMap[card.id] : undefined;
            const widthPct = getCardWidthPct(card);
            const isPinned = isCardPinned(card);
            const isDragging = draggingCardId === card.id || activeFreeDragId === card.id;
            const isResizing = resizingCardId === card.id;
            const isAnyResizing = resizingCardId !== null;
            const isActiveFreeAction = activeFreeDragId === card.id || (isMetaverseEdit && isResizing);
            const displayHeight = freeRect
              ? freeRect.h
              : rect
              ? rect.h
              : isMobileViewport
              ? getMobileCardHeight(card)
              : card.height;
            const cardZIndex = isMetaverseEdit ? (freeZOrder[card.id] ?? idx + 1) : undefined;

            const positionedStyle: React.CSSProperties = freeRect
              ? {
                  position: 'absolute',
                  left: `${freeRect.x}px`,
                  top: `${freeRect.y}px`,
                  width: `${freeRect.w}px`,
                  height: `${freeRect.h}px`,
                  zIndex: isActiveFreeAction ? topZCounterRef.current + 10 : cardZIndex,
                }
              : rect
              ? {
                  position: 'absolute',
                  left: `${rect.x}px`,
                  top: `${rect.y}px`,
                  width: `${rect.cardW}px`,
                  height: `${rect.h}px`,
                }
              : ({
                  '--card-width-pct': `${widthPct}%`,
                } as React.CSSProperties);

            const depthVisualStyle: React.CSSProperties = isMetaverseEdit
              ? {
                  height: `${displayHeight}px`,
                  background: darkMode
                    ? 'linear-gradient(145deg, rgba(22, 32, 54, 0.94) 0%, rgba(11, 17, 32, 0.94) 100%)'
                    : 'linear-gradient(145deg, rgba(255, 255, 255, 0.96) 0%, rgba(244, 247, 252, 0.94) 100%)',
                  borderColor: isActiveFreeAction
                    ? activePalette.primary
                    : `${activePalette.primary}55`,
                  boxShadow: isActiveFreeAction
                    ? `0 38px 90px -14px rgba(0, 0, 0, 0.95), 0 0 42px -4px ${activePalette.primary}60, inset 0 1px 0 rgba(255, 255, 255, 0.35)`
                    : `0 26px 64px -14px rgba(0, 0, 0, 0.88), 0 0 26px -8px ${activePalette.primary}38, inset 0 1px 0 rgba(255, 255, 255, 0.22)`,
                  transform: isActiveFreeAction
                    ? 'translateY(-4px) scale(1.012)'
                    : 'translateY(0px) scale(1)',
                }
              : {
                  height: `${displayHeight}px`,
                  ...(isDragging
                    ? {
                        borderColor: activePalette.primary,
                        opacity: 0.68,
                      }
                    : {}),
                };

            return (
              <motion.div
                key={card.id}
                data-dashboard-card="true"
                data-card-id={card.id}
                initial={{ opacity: 0, scale: 0.94, filter: 'blur(14px)' }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  filter: 'blur(0px)',
                  transitionEnd: { filter: 'none' },
                }}
                exit={{
                  opacity: 0,
                  scale: 0.9,
                  filter: 'blur(16px)',
                }}
                transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
                onContextMenu={(e) => {
                  if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) {
                    return;
                  }
                  e.preventDefault();
                  e.stopPropagation();
                  setCardPendingDelete(card);
                }}
                draggable={!isMetaverseEdit && !isPinned && dragReadyCardId === card.id && resizingCardId === null}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement | null)?.closest?.('[data-subcard-drag]')) {
                    return;
                  }
                  if (isMetaverseEdit && !isPinned) {
                    startFreeDrag(e, card);
                  }
                }}
                onPointerDownCapture={(e) => {
                  if (isMetaverseEdit || isPinned) {
                    setDragReadyCardId(null);
                    return;
                  }
                  const target = e.target as HTMLElement;
                  if (
                    target.closest(
                      'button, input, textarea, select, label, a, [data-resize-corner], [data-resize-edge], [data-no-drag], [data-subcard-drag]'
                    )
                  ) {
                    setDragReadyCardId(null);
                  } else {
                    setDragReadyCardId(card.id);
                  }
                }}
                onDragStart={(e: any) => {
                  if (
                    isMetaverseEdit ||
                    isPinned ||
                    resizingCardId !== null ||
                    (e.target as HTMLElement | null)?.closest?.('[data-subcard-drag]')
                  ) {
                    e.preventDefault();
                    return;
                  }
                  setDraggingCardId(card.id);
                  if (e.dataTransfer) {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', card.id);
                  }
                }}
                onDragOver={(e: any) => {
                  if (isMetaverseEdit || isPinned) return;
                  e.preventDefault();
                  if (!draggingCardId || draggingCardId === card.id) return;
                  setCards((prev) => {
                    const fromIdx = prev.findIndex((c) => c.id === draggingCardId);
                    const toIdx = prev.findIndex((c) => c.id === card.id);
                    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;
                    if (isCardPinned(prev[fromIdx]) || isCardPinned(prev[toIdx])) return prev;

                    // Keep pinned cards anchored at their exact indices while reordering unpinned cards
                    const pinnedAtIndex = new Map<number, DashboardCardInstance>();
                    const unpinned: DashboardCardInstance[] = [];
                    prev.forEach((item, index) => {
                      if (isCardPinned(item)) {
                        pinnedAtIndex.set(index, item);
                      } else {
                        unpinned.push(item);
                      }
                    });

                    const uFrom = unpinned.findIndex((c) => c.id === draggingCardId);
                    const uTo = unpinned.findIndex((c) => c.id === card.id);
                    if (uFrom === -1 || uTo === -1 || uFrom === uTo) return prev;
                    const [moved] = unpinned.splice(uFrom, 1);
                    unpinned.splice(uTo, 0, moved);

                    const next: DashboardCardInstance[] = [];
                    let uCursor = 0;
                    for (let i = 0; i < prev.length; i++) {
                      const pinnedItem = pinnedAtIndex.get(i);
                      if (pinnedItem) {
                        next.push(pinnedItem);
                      } else if (uCursor < unpinned.length) {
                        next.push(unpinned[uCursor++]);
                      }
                    }
                    return next;
                  });
                }}
                onDragEnd={() => {
                  setDraggingCardId(null);
                  setDragReadyCardId(null);
                }}
                style={positionedStyle}
                className={
                  isMetaverseEdit
                    ? isPinned
                      ? 'cursor-default'
                      : activeFreeDragId === card.id || isResizing
                      ? 'cursor-grabbing touch-none'
                      : 'cursor-grab touch-none'
                    : rect
                    ? isAnyResizing || !layoutTransitionReady
                      ? ''
                      : 'transition-[left,top,width,height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]'
                    : 'w-full shrink-0'
                }
              >
                <div
                  style={depthVisualStyle}
                  className={`w-full group/card relative liquid-glass perf-contain-panel rounded-2xl p-3.5 md:p-6 shadow-xl flex flex-col overflow-clip ${
                    isResizing || activeFreeDragId === card.id ? 'select-none no-tilt' : ''
                  }`}
                >
                  {/* All 4 Corner Resize Hitzones (disabled while card is pinned) */}
                  {!isPinned && (
                    <>
                      <div
                        data-resize-corner="true"
                        data-lenis-prevent="true"
                        onPointerDown={(e) => startResize(e, card, 'nw')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/corner absolute top-0 left-0 w-10 h-10 md:w-4 md:h-4 z-30 cursor-nwse-resize touch-none flex items-start justify-start p-1.5 md:p-1"
                        title="Drag corner to resize"
                      >
                        <span
                          className={`w-2.5 h-2.5 md:w-2 md:h-2 border-t-2 border-l-2 rounded-tl transition-opacity ${
                            isMetaverseEdit
                              ? 'opacity-55 group-hover/card:opacity-90'
                              : 'opacity-40 md:opacity-0 md:group-hover/corner:opacity-80'
                          }`}
                          style={{ borderColor: activePalette.primary }}
                        />
                      </div>
                      <div
                        data-resize-corner="true"
                        data-lenis-prevent="true"
                        onPointerDown={(e) => startResize(e, card, 'ne')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/corner absolute top-0 right-0 w-10 h-10 md:w-4 md:h-4 z-30 cursor-nesw-resize touch-none flex items-start justify-end p-1.5 md:p-1"
                        title="Drag corner to resize"
                      >
                        <span
                          className={`w-2.5 h-2.5 md:w-2 md:h-2 border-t-2 border-r-2 rounded-tr transition-opacity ${
                            isMetaverseEdit
                              ? 'opacity-55 group-hover/card:opacity-90'
                              : 'opacity-40 md:opacity-0 md:group-hover/corner:opacity-80'
                          }`}
                          style={{ borderColor: activePalette.primary }}
                        />
                      </div>
                      <div
                        data-resize-corner="true"
                        data-lenis-prevent="true"
                        onPointerDown={(e) => startResize(e, card, 'sw')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/corner absolute bottom-0 left-0 w-10 h-10 md:w-4 md:h-4 z-30 cursor-nesw-resize touch-none flex items-end justify-start p-1.5 md:p-1"
                        title="Drag corner to resize"
                      >
                        <span
                          className={`w-2.5 h-2.5 md:w-2 md:h-2 border-b-2 border-l-2 rounded-bl transition-opacity ${
                            isMetaverseEdit
                              ? 'opacity-55 group-hover/card:opacity-90'
                              : 'opacity-40 md:opacity-0 md:group-hover/corner:opacity-80'
                          }`}
                          style={{ borderColor: activePalette.primary }}
                        />
                      </div>
                      <div
                        data-resize-corner="true"
                        data-lenis-prevent="true"
                        onPointerDown={(e) => startResize(e, card, 'se')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/corner absolute bottom-0 right-0 w-10 h-10 md:w-4 md:h-4 z-30 cursor-nwse-resize touch-none flex items-end justify-end p-1.5 md:p-1"
                        title="Drag corner to resize"
                      >
                        <span
                          className={`w-2.5 h-2.5 md:w-2 md:h-2 border-b-2 border-r-2 rounded-br transition-opacity ${
                            isMetaverseEdit
                              ? 'opacity-55 group-hover/card:opacity-90'
                              : 'opacity-40 md:opacity-0 md:group-hover/corner:opacity-80'
                          }`}
                          style={{ borderColor: activePalette.primary }}
                        />
                      </div>
                    </>
                  )}

                  {/* Mobile Bottom-Edge Vertical Resize Handle in Normal Mode */}
                  {!isMetaverseEdit && isMobileViewport && !isPinned && (
                    <div
                      data-resize-edge="true"
                      data-lenis-prevent="true"
                      onPointerDown={(e) => startResize(e, card, 's')}
                      onTouchStart={(e) => e.stopPropagation()}
                      className="md:hidden absolute bottom-0 left-10 right-10 h-5 z-30 cursor-ns-resize touch-none flex items-end justify-center pb-1"
                      title="Drag bottom edge to resize height"
                    >
                      <span
                        className="w-10 h-1 rounded-full opacity-45"
                        style={{ backgroundColor: activePalette.primary }}
                      />
                    </div>
                  )}

                  {/* Pure Vertical & Horizontal Edge Resize Handles in Metaverse Edit (disabled while pinned) */}
                  {isMetaverseEdit && !isPinned && (
                    <>
                      <div
                        data-resize-edge="true"
                        data-lenis-prevent="true"
                        onPointerDown={(e) => startResize(e, card, 'n')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/edge absolute top-0 left-10 right-10 md:left-5 md:right-5 h-5 md:h-2.5 z-30 cursor-ns-resize touch-none flex items-start justify-center"
                        title="Drag top edge vertically"
                      >
                        <span
                          className="mt-1 md:mt-0.5 w-10 h-1 rounded-full opacity-45 md:opacity-0 md:group-hover/card:opacity-65 md:group-hover/edge:opacity-100 transition-opacity"
                          style={{ backgroundColor: activePalette.primary }}
                        />
                      </div>
                      <div
                        data-resize-edge="true"
                        data-lenis-prevent="true"
                        onPointerDown={(e) => startResize(e, card, 's')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/edge absolute bottom-0 left-10 right-10 md:left-5 md:right-5 h-5 md:h-2.5 z-30 cursor-ns-resize touch-none flex items-end justify-center"
                        title="Drag bottom edge vertically"
                      >
                        <span
                          className="mb-1 md:mb-0.5 w-10 h-1 rounded-full opacity-45 md:opacity-0 md:group-hover/card:opacity-65 md:group-hover/edge:opacity-100 transition-opacity"
                          style={{ backgroundColor: activePalette.primary }}
                        />
                      </div>
                      <div
                        data-resize-edge="true"
                        data-lenis-prevent="true"
                        onPointerDown={(e) => startResize(e, card, 'w')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/edge absolute left-0 top-10 bottom-10 md:top-5 md:bottom-5 w-5 md:w-2.5 z-30 cursor-ew-resize touch-none flex items-center justify-start"
                        title="Drag left edge horizontally"
                      >
                        <span
                          className="ml-1 md:ml-0.5 h-10 w-1 rounded-full opacity-45 md:opacity-0 md:group-hover/card:opacity-65 md:group-hover/edge:opacity-100 transition-opacity"
                          style={{ backgroundColor: activePalette.primary }}
                        />
                      </div>
                      <div
                        data-resize-edge="true"
                        data-lenis-prevent="true"
                        onPointerDown={(e) => startResize(e, card, 'e')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/edge absolute right-0 top-10 bottom-10 md:top-5 md:bottom-5 w-5 md:w-2.5 z-30 cursor-ew-resize touch-none flex items-center justify-end"
                        title="Drag right edge horizontally"
                      >
                        <span
                          className="mr-1 md:mr-0.5 h-10 w-1 rounded-full opacity-45 md:opacity-0 md:group-hover/card:opacity-65 md:group-hover/edge:opacity-100 transition-opacity"
                          style={{ backgroundColor: activePalette.primary }}
                        />
                      </div>
                    </>
                  )}

                  {card.type === 'study_matrix' && (
                    <div className="flex-1 min-h-0 flex flex-col justify-between gap-2.5 md:gap-4">
                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 md:gap-4 pr-9 sm:pr-0">
                        <div className="space-y-0.5 md:space-y-1 min-w-0">
                          <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
                            <Calendar
                              className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0"
                              style={{ color: activePalette.primary }}
                            />
                            <button
                              type="button"
                              onClick={() => handleOpenEditTitle(card)}
                              title="Click to rename card"
                              className="min-w-0 text-left cursor-pointer hover:opacity-80 transition"
                            >
                              <h2
                                className={`text-sm md:text-lg font-bold truncate ${
                                  darkMode ? 'text-slate-100' : 'text-slate-900'
                                }`}
                              >
                                {getCardDisplayTitle(card)}
                              </h2>
                            </button>

                            {/* Single small year switcher button for Matrix Analytic */}
                            <div ref={matrixYearBtnRef} className="relative shrink-0" data-no-drag="true">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMatrixYearMenuOpen((o) => !o);
                                }}
                                className={`h-6 px-2 rounded-lg border text-[11px] font-mono font-semibold tabular-nums flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 ${
                                  darkMode
                                    ? 'bg-white/[0.05] border-white/12 text-slate-200 hover:bg-white/[0.1]'
                                    : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                                }`}
                                title="Switch analytics year"
                              >
                                <span>{matrixYear}</span>
                                <ChevronDown
                                  className={`w-3 h-3 opacity-70 transition-transform ${
                                    matrixYearMenuOpen ? 'rotate-180' : ''
                                  }`}
                                />
                              </button>
                              <AnimatePresence>
                                {matrixYearMenuOpen && (
                                  <motion.div
                                    initial={{ opacity: 0, y: -4, scale: 0.96 }}
                                    animate={{ opacity: 1, y: 0, scale: 1 }}
                                    exit={{ opacity: 0, y: -4, scale: 0.96 }}
                                    transition={{ duration: 0.14 }}
                                    className={`absolute left-0 top-full mt-1.5 z-50 min-w-[78px] rounded-xl border p-1 shadow-xl backdrop-blur-xl ${
                                      darkMode
                                        ? 'bg-slate-950/95 border-white/15 text-slate-200'
                                        : 'bg-white/95 border-slate-200 text-slate-800'
                                    }`}
                                  >
                                    {matrixAvailableYears.map((yr) => {
                                      const isSelected = yr === matrixYear;
                                      return (
                                        <button
                                          key={yr}
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setMatrixYear(yr);
                                            setMatrixYearMenuOpen(false);
                                          }}
                                          className={`w-full px-2.5 py-1 rounded-lg text-[11px] font-mono tabular-nums text-left transition cursor-pointer ${
                                            isSelected
                                              ? 'font-bold'
                                              : darkMode
                                              ? 'hover:bg-white/10 text-slate-300'
                                              : 'hover:bg-slate-100 text-slate-700'
                                          }`}
                                          style={
                                            isSelected
                                              ? {
                                                  backgroundColor: `${activePalette.primary}22`,
                                                  color: darkMode ? '#ffffff' : activePalette.primary,
                                                }
                                              : undefined
                                          }
                                        >
                                          {yr}
                                        </button>
                                      );
                                    })}
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          </div>
                          <p
                            className={`hidden sm:block text-xs truncate ${
                              darkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            {matrixYear === currentYear
                              ? 'Live 365-day learning ledger recording real workspace and study activity.'
                              : `Archived ${matrixYear} study activity ledger (Jan–Dec ${matrixYear}).`}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 md:gap-2.5 text-[11px] md:text-xs font-mono shrink-0">
                          <div
                            className={`px-2 py-1 md:px-3 md:py-1.5 rounded-lg border flex items-center gap-1 ${
                              darkMode
                                ? 'bg-slate-900/20 border-white/10 text-slate-300'
                                : 'bg-white/25 border-slate-200/60 text-slate-700'
                            }`}
                          >
                            <span
                              className="font-bold tabular-nums"
                              style={{ color: activePalette.primary }}
                            >
                              {totalHours}h
                            </span>{' '}
                            Total
                          </div>
                          <div
                            className={`px-2 py-1 md:px-3 md:py-1.5 rounded-lg border flex items-center gap-1 ${
                              darkMode
                                ? 'bg-slate-900/20 border-white/10 text-slate-300'
                                : 'bg-white/25 border-slate-200/60 text-slate-700'
                            }`}
                          >
                            <Flame
                              className="w-3 h-3 md:w-3.5 md:h-3.5"
                              style={{ color: activePalette.accent }}
                            />
                            <span
                              className="font-bold tabular-nums"
                              style={{ color: activePalette.primary }}
                            >
                              {currentStreak}
                            </span>{' '}
                            Day Streak
                          </div>

                          {/* Desktop Pin Lock Toggle */}
                          <button
                            type="button"
                            data-no-drag="true"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleCardPin(card.id);
                            }}
                            aria-pressed={isPinned}
                            title={
                              isPinned
                                ? 'Pinned in place — click to unpin and move/resize'
                                : 'Unpinned — click to lock position in place'
                            }
                            className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-sans font-semibold transition cursor-pointer ${
                              isPinned
                                ? 'shadow-sm'
                                : darkMode
                                ? 'bg-slate-900/30 border-white/10 text-slate-400 hover:text-slate-200 hover:border-white/25'
                                : 'bg-white/40 border-slate-300/70 text-slate-500 hover:text-slate-800 hover:bg-white/70'
                            }`}
                            style={
                              isPinned
                                ? {
                                    backgroundColor: `${activePalette.primary}20`,
                                    borderColor: `${activePalette.primary}60`,
                                    color: activePalette.primary,
                                  }
                                : undefined
                            }
                          >
                            {isPinned ? (
                              <Pin className="w-3.5 h-3.5 shrink-0 fill-current" />
                            ) : (
                              <PinOff className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{isPinned ? 'Pinned' : 'Unlocked'}</span>
                          </button>
                        </div>

                        {/* Mobile Top-Right Pin Toggle */}
                        <button
                          type="button"
                          data-no-drag="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleCardPin(card.id);
                          }}
                          aria-pressed={isPinned}
                          title={
                            isPinned
                              ? 'Pinned in place — tap to unpin and move'
                              : 'Unpinned — tap to lock position'
                          }
                          className={`sm:hidden absolute top-3 right-3 z-20 w-7 h-7 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                            isPinned
                              ? 'shadow-sm'
                              : darkMode
                              ? 'bg-slate-900/35 border-white/10 text-slate-400'
                              : 'bg-white/50 border-slate-300/70 text-slate-500'
                          }`}
                          style={
                            isPinned
                              ? {
                                  backgroundColor: `${activePalette.primary}22`,
                                  borderColor: `${activePalette.primary}65`,
                                  color: activePalette.primary,
                                }
                              : undefined
                          }
                        >
                          {isPinned ? (
                            <Pin className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <PinOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <StudyMatrixHeatmap
                        studyDays={activeMatrixStudyDays}
                        darkMode={darkMode}
                        activePalette={activePalette}
                        isPinned={isPinned}
                      />
                    </div>
                  )}

                  {card.type === 'study_graph' && (
                    <div className="flex-1 min-h-0 flex flex-col">
                      <StudyTimelineGraph
                        dailyStudySeconds={dailyStudySeconds}
                        darkMode={darkMode}
                        activePalette={activePalette}
                        compact
                        title={getCardDisplayTitle(card)}
                      />
                    </div>
                  )}

                  {card.type === 'scratchpad' && (
                    <div className="flex-1 min-h-0 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenEditTitle(card)}
                          title="Click to rename card"
                          className="min-w-0 text-left cursor-pointer hover:opacity-80 transition"
                        >
                          <h3
                            className={`text-base font-bold truncate ${
                              darkMode ? 'text-slate-100' : 'text-slate-900'
                            }`}
                          >
                            {getCardDisplayTitle(card)}
                          </h3>
                        </button>
                      </div>
                      <div className="flex-1 min-h-0">
                        <ScratchpadCard
                          notes={card.isolated ? card.scratchpadNotes ?? [] : scratchpadNotes}
                          onChangeNotes={
                            card.isolated
                              ? (nextNotes) =>
                                  updateIsolatedCard(card.id, (c) => ({
                                    ...c,
                                    scratchpadNotes: nextNotes,
                                  }))
                              : setScratchpadNotes
                          }
                          darkMode={darkMode}
                          activePalette={activePalette}
                        />
                      </div>
                    </div>
                  )}

                  {card.type === 'tasks' && (
                    <TasksCard
                      tasks={card.isolated ? card.tasks ?? [] : tasks}
                      onToggleTask={
                        card.isolated
                          ? (taskId) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                tasks: (c.tasks ?? []).map((t) =>
                                  t.id === taskId ? { ...t, completed: !t.completed } : t
                                ),
                              }))
                          : onToggleTask
                      }
                      onAddTask={
                        card.isolated
                          ? (title, category, priority, dueAt) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                tasks: [
                                  {
                                    id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                    title,
                                    category,
                                    priority,
                                    completed: false,
                                    dueDate: dueAt ? 'Timed' : 'No time until completion',
                                    dueAt: dueAt ?? null,
                                  },
                                  ...(c.tasks ?? []),
                                ],
                              }))
                          : onAddTask
                      }
                      onUpdateTask={
                        card.isolated
                          ? (taskId, updates) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                tasks: (c.tasks ?? []).map((t) =>
                                  t.id === taskId ? { ...t, ...updates } : t
                                ),
                              }))
                          : onUpdateTask
                      }
                      onDeleteTask={
                        card.isolated
                          ? (taskId) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                tasks: (c.tasks ?? []).filter((t) => t.id !== taskId),
                              }))
                          : onDeleteTask
                      }
                      onReorderTasks={
                        card.isolated
                          ? (nextTasks) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                tasks: nextTasks,
                              }))
                          : onReorderTasks
                      }
                      activePalette={activePalette}
                      darkMode={darkMode}
                      searchQuery=""
                      cardTitle={card.title}
                      onEditTitle={() => handleOpenEditTitle(card)}
                    />
                  )}

                  {card.type === 'planner' && (
                    <StudyPlannerCard
                      planners={card.isolated ? card.planners ?? [] : planners}
                      onAddPlanner={
                        card.isolated
                          ? (entry) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                planners: [
                                  {
                                    id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                    ...entry,
                                  },
                                  ...(c.planners ?? []),
                                ],
                              }))
                          : onAddPlanner
                      }
                      onUpdatePlanner={
                        card.isolated
                          ? (id, updates) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                planners: (c.planners ?? []).map((p) =>
                                  p.id === id ? { ...p, ...updates } : p
                                ),
                              }))
                          : onUpdatePlanner
                      }
                      onUpdateProgress={
                        card.isolated
                          ? (id, progress) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                planners: (c.planners ?? []).map((p) =>
                                  p.id === id ? { ...p, progress } : p
                                ),
                              }))
                          : onUpdatePlannerProgress
                      }
                      onDeletePlanner={
                        card.isolated
                          ? (id) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                planners: (c.planners ?? []).filter((p) => p.id !== id),
                              }))
                          : onDeletePlanner
                      }
                      onReorderPlanners={
                        card.isolated
                          ? (nextPlanners) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                planners: nextPlanners,
                              }))
                          : onReorderPlanners
                      }
                      onOpenStudio={onOpenNotebookLM}
                      activePalette={activePalette}
                      darkMode={darkMode}
                      searchQuery=""
                      cardTitle={card.title}
                      onEditTitle={() => handleOpenEditTitle(card)}
                    />
                  )}

                  {card.type === 'syllabus' && (
                    <SyllabusCard
                      courses={card.isolated ? card.syllabusCourses ?? [] : syllabusCourses}
                      onChangeCourses={
                        card.isolated
                          ? (nextCourses) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                syllabusCourses: nextCourses,
                              }))
                          : setSyllabusCourses
                      }
                      calendarEvents={allCalendarEvents}
                      timetableSlots={allTimetableSlots}
                      onChangeCalendarEvents={setLocalCalendarEvents}
                      activePalette={activePalette}
                      darkMode={darkMode}
                      searchQuery=""
                      cardTitle={card.title}
                      onEditTitle={() => handleOpenEditTitle(card)}
                    />
                  )}

                  {card.type === 'exam_schedule' && (
                    <ExamScheduleCard
                      exams={card.isolated ? card.examSchedules ?? [] : examSchedules}
                      onChangeExams={
                        card.isolated
                          ? (nextExams) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                examSchedules: nextExams,
                              }))
                          : setExamSchedules
                      }
                      activePalette={activePalette}
                      darkMode={darkMode}
                      searchQuery=""
                      cardTitle={card.title}
                      onEditTitle={() => handleOpenEditTitle(card)}
                    />
                  )}

                  {card.type === 'timetable' && (
                    <TimetableCard
                      slots={card.isolated ? card.timetableSlots ?? [] : timetableSlots}
                      onChangeSlots={
                        card.isolated
                          ? (nextSlots) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                timetableSlots: nextSlots,
                              }))
                          : setTimetableSlots
                      }
                      calendarEvents={allCalendarEvents}
                      onChangeCalendarEvents={setLocalCalendarEvents}
                      tasks={card.isolated ? [] : tasks}
                      activePalette={activePalette}
                      darkMode={darkMode}
                      searchQuery=""
                      cardTitle={card.title}
                      onEditTitle={() => handleOpenEditTitle(card)}
                    />
                  )}

                  {card.type === 'calendar' && (
                    <CalendarCard
                      localEvents={card.isolated ? card.calendarEvents ?? [] : localCalendarEvents}
                      onChangeLocalEvents={
                        card.isolated
                          ? (nextEvents) =>
                              updateIsolatedCard(card.id, (c) => ({
                                ...c,
                                calendarEvents: nextEvents,
                              }))
                          : setLocalCalendarEvents
                      }
                      tasks={card.isolated ? [] : tasks}
                      onToggleTask={card.isolated ? undefined : onToggleTask}
                      activePalette={activePalette}
                      darkMode={darkMode}
                      searchQuery=""
                      cardTitle={card.title}
                      onEditTitle={() => handleOpenEditTitle(card)}
                    />
                  )}
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Outlined '+' Card Below to Add Dashboard Cards */}
      <button
        type="button"
        onClick={() => setShowAddCardModal(true)}
        style={
          isMetaverseEdit
            ? {
                borderColor: `${activePalette.primary}90`,
                background: darkMode
                  ? 'linear-gradient(145deg, rgba(16, 24, 42, 0.94), rgba(10, 15, 28, 0.96))'
                  : 'linear-gradient(145deg, rgba(255, 255, 255, 0.96), rgba(244, 247, 252, 0.94))',
                boxShadow: `0 24px 60px -12px rgba(0, 0, 0, 0.9), 0 0 28px -8px ${activePalette.primary}45`,
              }
            : {
                borderColor: `${activePalette.primary}45`,
              }
        }
        className={`relative w-full rounded-2xl border-2 border-dashed p-3 md:p-6 transition-[transform,box-shadow,border-color,background-color] duration-200 flex flex-row items-center justify-between gap-2.5 md:gap-4 text-left cursor-pointer group backdrop-blur-md hover:scale-[1.004] active:scale-[0.996] ${
          isMetaverseEdit ? 'z-[220]' : ''
        } ${
          darkMode
            ? 'bg-slate-900/30 hover:bg-slate-900/50'
            : 'bg-white/55 hover:bg-white/80 shadow-sm hover:shadow-md'
        }`}
      >
        <div className="flex items-center gap-2.5 md:gap-4 min-w-0">
          <div
            className="w-9 h-9 md:w-11 md:h-11 rounded-xl border-2 border-dashed flex items-center justify-center transition-transform duration-200 group-hover:scale-105 shrink-0"
            style={{
              borderColor: activePalette.primary,
              color: activePalette.primary,
            }}
          >
            <Plus className="w-4 h-4 md:w-5 md:h-5" />
          </div>
          <div className="min-w-0">
            <p
              className={`text-xs md:text-sm font-bold truncate ${
                darkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              Add Dashboard Card
            </p>
            <p className={`hidden sm:block text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Study Matrix · Tasks · Study Planner · Syllabus · Exam Schedule · Timetable · Calendar
            </p>
          </div>
        </div>

        <span
          className="text-[11px] md:text-xs font-semibold px-2.5 py-1.5 md:px-3.5 md:py-2 rounded-xl border transition shrink-0 group-hover:opacity-90"
          style={{
            borderColor: `${activePalette.primary}55`,
            backgroundColor: `${activePalette.primary}15`,
            color: activePalette.primary,
          }}
        >
          Choose Card
        </span>
      </button>

      {/* Card Picker Modal */}
      <DashboardModal
        isOpen={showAddCardModal}
        onClose={() => setShowAddCardModal(false)}
        title="Add Card to Dashboard"
        subtitle="Select a workspace module. Every card can be dragged to reorder and resized from any corner."
        icon={<Plus className="w-4 h-4" style={{ color: activePalette.primary }} />}
        activePalette={activePalette}
        darkMode={darkMode}
        maxWidthClass="max-w-2xl"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {CARD_CATALOG.filter((item) => !(isMobileViewport && item.type === 'study_matrix')).map((item) => {
            const Icon = item.icon;
            const countInGrid = cards.filter((c) => c.type === item.type).length;
            return (
              <button
                key={item.type}
                type="button"
                onClick={() => handleAddCard(item.type)}
                className={`p-4 rounded-2xl border text-left transition-all duration-150 flex items-start gap-3 cursor-pointer hover:scale-[1.01] active:scale-[0.985] ${
                  darkMode
                    ? 'border-white/15 bg-white/[0.04] hover:bg-white/[0.09] hover:border-white/30'
                    : 'border-slate-200/80 bg-white/60 hover:bg-white/90 hover:border-slate-300 shadow-sm'
                }`}
              >
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border"
                  style={{
                    backgroundColor: `${activePalette.primary}15`,
                    borderColor: `${activePalette.primary}35`,
                  }}
                >
                  <Icon className="w-4 h-4" style={{ color: activePalette.primary }} />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm font-bold truncate ${
                        darkMode ? 'text-slate-100' : 'text-slate-900'
                      }`}
                    >
                      {item.title}
                    </span>
                    {countInGrid > 0 && (
                      <span
                        className="text-[11px] font-mono tabular-nums shrink-0"
                        style={{ color: activePalette.primary }}
                      >
                        {countInGrid} active
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-xs leading-relaxed ${
                      darkMode ? 'text-slate-400' : 'text-slate-600'
                    }`}
                  >
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </DashboardModal>

      {/* Right-Click Card Delete Confirmation Modal */}
      <DashboardModal
        isOpen={Boolean(cardPendingDelete)}
        onClose={() => setCardPendingDelete(null)}
        title="Delete Dashboard Card"
        subtitle="Right-click confirmation"
        icon={<Trash2 className="w-4 h-4 text-red-400" />}
        activePalette={activePalette}
        darkMode={darkMode}
        maxWidthClass="max-w-md"
      >
        {cardPendingDelete && (
          <div className="space-y-4">
            <p className={`text-sm leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
              Do you want to remove the entire{' '}
              <span className={`font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                {getCardDisplayTitle(cardPendingDelete)}
              </span>{' '}
              card from your dashboard? Your underlying items stay saved, and you can re-add this module anytime from the <span className="font-semibold">+</span> card below.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCardPendingDelete(null)}
                className={`px-4 py-2 rounded-xl text-xs font-medium transition ${
                  darkMode ? 'text-slate-300 hover:text-white hover:bg-white/10' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteCard}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-red-500 text-white hover:bg-red-600 shadow transition"
              >
                Delete Card
              </button>
            </div>
          </div>
        )}
      </DashboardModal>

      {/* Edit Card Name Modal */}
      <DashboardModal
        isOpen={Boolean(editingTitleCard)}
        onClose={() => {
          setEditingTitleCard(null);
          setDraftCardTitle('');
        }}
        title="Edit Card Name"
        subtitle={
          editingTitleCard
            ? `Customize the heading displayed on this ${DEFAULT_CARD_TITLES[editingTitleCard.type]} card.`
            : undefined
        }
        icon={<Pencil className="w-4 h-4" style={{ color: activePalette.primary }} />}
        activePalette={activePalette}
        darkMode={darkMode}
        maxWidthClass="max-w-md"
      >
        {editingTitleCard && (
          <form onSubmit={handleSaveCardTitle} className="space-y-4">
            <div>
              <label
                className={`block text-xs font-medium mb-1.5 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Card Name
              </label>
              <input
                type="text"
                autoFocus
                value={draftCardTitle}
                onChange={(e) => setDraftCardTitle(e.target.value)}
                placeholder={DEFAULT_CARD_TITLES[editingTitleCard.type]}
                className={`w-full px-3 py-2 rounded-xl text-sm border focus:outline-none ${
                  darkMode
                    ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
                style={{ borderColor: `${activePalette.primary}45` }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDraftCardTitle(DEFAULT_CARD_TITLES[editingTitleCard.type])}
                className={`text-xs transition ${
                  darkMode ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Reset to default
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingTitleCard(null);
                    setDraftCardTitle('');
                  }}
                  className={`px-4 py-2 rounded-xl text-xs transition ${
                    darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 shadow hover:opacity-90 transition"
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                >
                  Save Name
                </button>
              </div>
            </div>
          </form>
        )}
      </DashboardModal>
    </div>
  );
});
