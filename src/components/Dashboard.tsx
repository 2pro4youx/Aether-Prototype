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
  GripHorizontal,
  RotateCcw,
  LayoutGrid,
  Columns3,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  CARD_GAP,
  GRID_COLS,
  MIN_CARD_COLS,
  MAX_CARD_COLS,
  MAX_CARD_HEIGHT,
  ResizeDirection,
  FreeCardRect,
  computeSkylineLayout,
  computeColumnStableResize,
  computeMetaverseFreeResize,
  computeMetaverseExitCards,
  getCardColSpan,
  getCardWidthPctClean,
  getMinCardHeight,
} from '../utils/dashboardLayout';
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
  WeekdayShort,
  CalendarEventEntry,
  ScratchpadNote,
  BoardState,
} from '../types';
import { TasksCard } from './dashboard/TasksCard';
import { StudyPlannerCard } from './dashboard/StudyPlannerCard';
import { SyllabusCard } from './dashboard/SyllabusCard';
import { ExamScheduleCard } from './dashboard/ExamScheduleCard';
import { TimetableCard } from './dashboard/TimetableCard';
import { CalendarCard } from './dashboard/CalendarCard';
import { ScratchpadCard } from './dashboard/ScratchpadCard';
import { BoardCard } from './dashboard/BoardCard';
import { BOARD_STORAGE_KEY, createDefaultBoardState, normalizeBoardState } from '../utils/boardState';
import { StudyTimelineGraph } from './analytics/StudyTimelineGraph';
import { DashboardModal } from './dashboard/DashboardModal';
import { generateCalendarYearStudyData } from '../data/mockData';
import { resizeLenis, getLenis } from '../hooks/useSmoothScroll';
import { extractFirstName } from '../utils/personalization';
import { setStoredTimetablePauseState } from '../utils/scheduleStatus';
import { clearHiddenGoogleEventIds } from '../utils/googleCalendarSync';
import { useLowEndMode } from '../utils/lowEndMode';
import { EclipseMoonIcon } from './EclipseMoonIcon';
import { LiquidGlassTooltip } from './LiquidGlassTooltip';
import { useEclipseCycle } from '../utils/eclipseCycles';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { aiSortDashboardCards } from '../utils/dashboardAiSort';
import {
  DEFAULT_STUDY_MATRIX_CARD,
  DEFAULT_DASHBOARD_CARDS,
  DASHBOARD_PRESETS,
  buildCardsFromPreset,
  normalizeDashboardCards,
} from '../utils/dashboardDefaults';

export { DEFAULT_STUDY_MATRIX_CARD, DEFAULT_DASHBOARD_CARDS, normalizeDashboardCards };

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
    dueAt?: string | null,
    highlighted?: boolean,
    repeatDays?: WeekdayShort[],
    repeatTimes?: Partial<Record<WeekdayShort, string>>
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
  boardState?: BoardState;
  onUpdateBoardState?: (next: BoardState) => void;
  userName?: string;
  isActive?: boolean;
}

const DEFAULT_CARD_TITLES: Record<DashboardCardType, string> = {
  study_matrix: 'Matrix',
  study_graph: 'Timeline',
  tasks: 'Tasks',
  planner: 'Planner',
  syllabus: 'Syllabus',
  exam_schedule: 'Exams',
  timetable: 'Timetable',
  calendar: 'Calendar',
  scratchpad: 'Scratchpad',
  board: 'Board',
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
  return getCardWidthPctClean(card);
}

function getMobileCardHeight(card: DashboardCardInstance): number {
  if (typeof card.mobileHeight === 'number' && !Number.isNaN(card.mobileHeight)) {
    return clamp(card.mobileHeight, 200, MAX_CARD_HEIGHT);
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
    title: 'Matrix',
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
    title: 'Planner',
    description: 'Plan study sprints, time slots, milestones, and live progress.',
    defaultColSpan: 5,
    defaultWidthPct: 41.66,
    defaultHeight: 460,
    icon: Clock,
  },
  {
    type: 'syllabus',
    title: 'Syllabus',
    description: 'Organize courses, syllabus topics, and unit completion progress.',
    defaultColSpan: 6,
    defaultWidthPct: 50,
    defaultHeight: 440,
    icon: BookOpen,
  },
  {
    type: 'exam_schedule',
    title: 'Exams',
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
    title: 'Timeline',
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
  {
    type: 'board',
    title: 'Board',
    description: 'Color-coded Kanban board to organize and advance tasks through stages.',
    defaultColSpan: 12,
    defaultWidthPct: 100,
    defaultHeight: 480,
    icon: Columns3,
  },
];

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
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
        <div className="min-w-[640px] md:min-w-[760px] dashboard-heatmap-grid">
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
                  onMouseEnter={() => {
                    if (!document.documentElement.hasAttribute('data-aether-scrolling')) {
                      setHoveredDay(day);
                    }
                  }}
                  onMouseLeave={() => setHoveredDay((prev) => (prev === null ? prev : null))}
                  className="dashboard-heatmap-cell w-2.5 h-2.5 md:w-3.5 md:h-3.5 rounded-[2px] md:rounded-[3px] border transition-transform duration-150 hover:scale-125 cursor-pointer"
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

interface CardContentHandlers {
  updateIsolatedCard: (
    cardId: string,
    updater: (c: DashboardCardInstance) => DashboardCardInstance
  ) => void;
  handleOpenEditTitle: (card: DashboardCardInstance) => void;
  handleToggleCardPin: (cardId: string) => void;
  handleToggleCardNotifications: (cardId: string) => void;
  getCardDisplayTitle: (card: DashboardCardInstance) => string;
  setMatrixYear: (yr: number) => void;
  setMatrixYearMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setScratchpadNotes: (next: ScratchpadNote[]) => void;
  setBoardState: (next: BoardState) => void;
  onToggleTask: (taskId: string) => void;
  onAddTask: DashboardProps['onAddTask'];
  onUpdateTask: DashboardProps['onUpdateTask'];
  onDeleteTask: DashboardProps['onDeleteTask'];
  onReorderTasks?: DashboardProps['onReorderTasks'];
  onAddPlanner: DashboardProps['onAddPlanner'];
  onUpdatePlanner: DashboardProps['onUpdatePlanner'];
  onUpdatePlannerProgress: DashboardProps['onUpdatePlannerProgress'];
  onDeletePlanner: DashboardProps['onDeletePlanner'];
  onReorderPlanners?: DashboardProps['onReorderPlanners'];
  onOpenNotebookLM: () => void;
  setSyllabusCourses: (next: SyllabusCourse[]) => void;
  setExamSchedules: (next: ExamScheduleEntry[]) => void;
  setTimetableSlots: (next: TimetableSlot[]) => void;
  setLocalCalendarEvents: (next: CalendarEventEntry[]) => void;
}

interface MemoizedDashboardCardContentProps {
  card: DashboardCardInstance;
  isPinned: boolean;
  darkMode: boolean;
  activePalette: ColorPalette;
  matrixYear: number;
  matrixYearMenuOpen: boolean;
  matrixAvailableYears: number[];
  currentYear: number;
  totalHours: number;
  currentStreak: number;
  activeMatrixStudyDays: StudyDay[];
  matrixYearBtnRef: React.RefObject<HTMLDivElement | null>;
  dailyStudySeconds: Record<string, number>;
  scratchpadNotes: ScratchpadNote[];
  boardState: BoardState;
  tasks: TaskItem[];
  planners: PlannerEntry[];
  syllabusCourses: SyllabusCourse[];
  examSchedules: ExamScheduleEntry[];
  timetableSlots: TimetableSlot[];
  localCalendarEvents: CalendarEventEntry[];
  allCalendarEvents: CalendarEventEntry[];
  allTimetableSlots: TimetableSlot[];
  handlersRef: React.MutableRefObject<CardContentHandlers>;
}

const EMPTY_TASKS: TaskItem[] = [];
const EMPTY_STUDY_DAYS: StudyDay[] = [];
const EMPTY_DAILY_SECONDS: Record<string, number> = {};
const EMPTY_SCRATCHPAD: ScratchpadNote[] = [];
const EMPTY_BOARD_STATE: BoardState = createDefaultBoardState();
const EMPTY_PLANNERS: PlannerEntry[] = [];
const EMPTY_SYLLABUS: SyllabusCourse[] = [];
const EMPTY_EXAMS: ExamScheduleEntry[] = [];
const EMPTY_TIMETABLE: TimetableSlot[] = [];
const EMPTY_CALENDAR: CalendarEventEntry[] = [];
const EMPTY_YEARS: number[] = [];

const MemoizedDashboardCardContent = React.memo<MemoizedDashboardCardContentProps>(
  ({
    card,
    isPinned,
    darkMode,
    activePalette,
    matrixYear,
    matrixYearMenuOpen,
    matrixAvailableYears,
    currentYear,
    totalHours,
    currentStreak,
    activeMatrixStudyDays,
    matrixYearBtnRef,
    dailyStudySeconds,
    scratchpadNotes,
    boardState,
    tasks,
    planners,
    syllabusCourses,
    examSchedules,
    timetableSlots,
    localCalendarEvents,
    allCalendarEvents,
    allTimetableSlots,
    handlersRef,
  }) => {
    if (card.type === 'study_matrix') {
      return (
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
                  onClick={() => handlersRef.current.handleOpenEditTitle(card)}
                  title="Click to rename card"
                  className="min-w-0 text-left cursor-pointer hover:opacity-80 transition"
                >
                  <h2
                    className={`text-sm md:text-lg font-bold truncate ${
                      darkMode ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    {handlersRef.current.getCardDisplayTitle(card)}
                  </h2>
                </button>

                {/* Single small year switcher button for Matrix Analytic */}
                <div ref={matrixYearBtnRef} className="relative shrink-0" data-no-drag="true">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlersRef.current.setMatrixYearMenuOpen((o) => !o);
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
                                handlersRef.current.setMatrixYear(yr);
                                handlersRef.current.setMatrixYearMenuOpen(false);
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
            </div>

            <div className="flex items-center gap-1.5 md:gap-2.5 text-[11px] md:text-xs font-mono shrink-0">
              <div
                className={`px-2 py-1 md:px-3 md:py-1.5 rounded-lg border flex items-center gap-1 ${
                  darkMode
                    ? 'bg-slate-900/20 border-white/10 text-slate-300'
                    : 'bg-white/25 border-slate-200/60 text-slate-700'
                }`}
              >
                <span className="font-bold tabular-nums" style={{ color: activePalette.primary }}>
                  {totalHours}h
                </span>{' '}
                Total
              </div>
              <div
                className={`adaptive-icon-btn px-2 py-1 md:px-3 md:py-1.5 rounded-lg border flex items-center gap-1 ${
                  darkMode
                    ? 'bg-slate-900/20 border-white/10 text-slate-300'
                    : 'bg-white/25 border-slate-200/60 text-slate-700'
                }`}
              >
                <Flame
                  className="w-3 h-3 md:w-3.5 md:h-3.5 shrink-0"
                  style={{ color: activePalette.accent }}
                />
                <span className="font-bold tabular-nums" style={{ color: activePalette.primary }}>
                  {currentStreak}
                </span>
                <span className="adaptive-icon-label">Day Streak</span>
              </div>

              {/* Desktop Pin Lock Toggle */}
              <button
                type="button"
                data-no-drag="true"
                onClick={(e) => {
                  e.stopPropagation();
                  handlersRef.current.handleToggleCardPin(card.id);
                }}
                aria-pressed={isPinned}
                title={
                  isPinned
                    ? 'Pinned in place — click to unpin and move/resize'
                    : 'Unpinned — click to lock position in place'
                }
                className={`hidden sm:inline-flex adaptive-icon-btn items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-sans font-semibold transition cursor-pointer ${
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
                <span className="adaptive-icon-label">{isPinned ? 'Pinned' : 'Unlocked'}</span>
              </button>
            </div>

            {/* Mobile Top-Right Pin Toggle */}
            <button
              type="button"
              data-no-drag="true"
              onClick={(e) => {
                e.stopPropagation();
                handlersRef.current.handleToggleCardPin(card.id);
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
      );
    }

    if (card.type === 'study_graph') {
      return (
        <div className="flex-1 min-h-0 flex flex-col">
          <StudyTimelineGraph
            dailyStudySeconds={dailyStudySeconds}
            darkMode={darkMode}
            activePalette={activePalette}
            compact
            title={handlersRef.current.getCardDisplayTitle(card)}
          />
        </div>
      );
    }

    if (card.type === 'scratchpad') {
      return (
        <div className="flex-1 min-h-0 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handlersRef.current.handleOpenEditTitle(card)}
              title="Click to rename card"
              className="min-w-0 text-left cursor-pointer hover:opacity-80 transition"
            >
              <h3
                className={`text-base font-bold truncate ${
                  darkMode ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                {handlersRef.current.getCardDisplayTitle(card)}
              </h3>
            </button>
          </div>
          <div className="flex-1 min-h-0">
            <ScratchpadCard
              notes={card.isolated ? card.scratchpadNotes ?? [] : scratchpadNotes}
              onChangeNotes={
                card.isolated
                  ? (nextNotes) =>
                      handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                        ...c,
                        scratchpadNotes: nextNotes,
                      }))
                  : (nextNotes) => handlersRef.current.setScratchpadNotes(nextNotes)
              }
              darkMode={darkMode}
              activePalette={activePalette}
            />
          </div>
        </div>
      );
    }

    if (card.type === 'board') {
      return (
        <BoardCard
          boardState={card.isolated ? card.boardState ?? createDefaultBoardState() : boardState}
          onChangeBoardState={
            card.isolated
              ? (nextBoard) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    boardState: nextBoard,
                  }))
              : (nextBoard) => handlersRef.current.setBoardState(nextBoard)
          }
          activePalette={activePalette}
          darkMode={darkMode}
          cardTitle={handlersRef.current.getCardDisplayTitle(card)}
          onEditTitle={() => handlersRef.current.handleOpenEditTitle(card)}
        />
      );
    }

    if (card.type === 'tasks') {
      return (
        <TasksCard
          tasks={card.isolated ? card.tasks ?? [] : tasks}
          onToggleTask={
            card.isolated
              ? (taskId) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    tasks: (c.tasks ?? []).map((t) =>
                      t.id === taskId ? { ...t, completed: !t.completed } : t
                    ),
                  }))
              : (taskId) => handlersRef.current.onToggleTask(taskId)
          }
          onAddTask={
            card.isolated
              ? (title, category, priority, dueAt, highlighted, repeatDays, repeatTimes) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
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
                        ...(highlighted ? { highlighted: true } : {}),
                        ...(repeatDays && repeatDays.length > 0 ? { repeatDays } : {}),
                        ...(repeatTimes && Object.keys(repeatTimes).length > 0
                          ? { repeatTimes }
                          : {}),
                      },
                      ...(c.tasks ?? []),
                    ],
                  }))
              : (...args) => handlersRef.current.onAddTask(...args)
          }
          onUpdateTask={
            card.isolated
              ? (taskId, updates) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    tasks: (c.tasks ?? []).map((t) =>
                      t.id === taskId ? { ...t, ...updates } : t
                    ),
                  }))
              : (taskId, updates) => handlersRef.current.onUpdateTask(taskId, updates)
          }
          onDeleteTask={
            card.isolated
              ? (taskId) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    tasks: (c.tasks ?? []).filter((t) => t.id !== taskId),
                  }))
              : (taskId) => handlersRef.current.onDeleteTask(taskId)
          }
          onReorderTasks={
            card.isolated
              ? (nextTasks) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    tasks: nextTasks,
                  }))
              : (nextTasks) => handlersRef.current.onReorderTasks?.(nextTasks)
          }
          activePalette={activePalette}
          darkMode={darkMode}
          searchQuery=""
          cardTitle={card.title}
          onEditTitle={() => handlersRef.current.handleOpenEditTitle(card)}
        />
      );
    }

    if (card.type === 'planner') {
      return (
        <StudyPlannerCard
          planners={card.isolated ? card.planners ?? [] : planners}
          onAddPlanner={
            card.isolated
              ? (entry) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    planners: [
                      {
                        id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        ...entry,
                      },
                      ...(c.planners ?? []),
                    ],
                  }))
              : (entry) => handlersRef.current.onAddPlanner(entry)
          }
          onUpdatePlanner={
            card.isolated
              ? (id, updates) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    planners: (c.planners ?? []).map((p) =>
                      p.id === id ? { ...p, ...updates } : p
                    ),
                  }))
              : (id, updates) => handlersRef.current.onUpdatePlanner(id, updates)
          }
          onUpdateProgress={
            card.isolated
              ? (id, progress) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    planners: (c.planners ?? []).map((p) =>
                      p.id === id ? { ...p, progress } : p
                    ),
                  }))
              : (id, progress) => handlersRef.current.onUpdatePlannerProgress(id, progress)
          }
          onDeletePlanner={
            card.isolated
              ? (id) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    planners: (c.planners ?? []).filter((p) => p.id !== id),
                  }))
              : (id) => handlersRef.current.onDeletePlanner(id)
          }
          onReorderPlanners={
            card.isolated
              ? (nextPlanners) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    planners: nextPlanners,
                  }))
              : (nextPlanners) => handlersRef.current.onReorderPlanners?.(nextPlanners)
          }
          onOpenStudio={() => handlersRef.current.onOpenNotebookLM()}
          activePalette={activePalette}
          darkMode={darkMode}
          searchQuery=""
          cardTitle={card.title}
          onEditTitle={() => handlersRef.current.handleOpenEditTitle(card)}
        />
      );
    }

    if (card.type === 'syllabus') {
      return (
        <SyllabusCard
          courses={card.isolated ? card.syllabusCourses ?? [] : syllabusCourses}
          onChangeCourses={
            card.isolated
              ? (nextCourses) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    syllabusCourses: nextCourses,
                  }))
              : (nextCourses) => handlersRef.current.setSyllabusCourses(nextCourses)
          }
          calendarEvents={allCalendarEvents}
          timetableSlots={allTimetableSlots}
          onChangeCalendarEvents={(nextEvents) =>
            handlersRef.current.setLocalCalendarEvents(nextEvents)
          }
          activePalette={activePalette}
          darkMode={darkMode}
          searchQuery=""
          cardTitle={card.title}
          onEditTitle={() => handlersRef.current.handleOpenEditTitle(card)}
        />
      );
    }

    if (card.type === 'exam_schedule') {
      return (
        <ExamScheduleCard
          exams={card.isolated ? card.examSchedules ?? [] : examSchedules}
          onChangeExams={
            card.isolated
              ? (nextExams) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    examSchedules: nextExams,
                  }))
              : (nextExams) => handlersRef.current.setExamSchedules(nextExams)
          }
          activePalette={activePalette}
          darkMode={darkMode}
          searchQuery=""
          cardTitle={card.title}
          onEditTitle={() => handlersRef.current.handleOpenEditTitle(card)}
        />
      );
    }

    if (card.type === 'timetable') {
      return (
        <TimetableCard
          slots={card.isolated ? card.timetableSlots ?? [] : timetableSlots}
          onChangeSlots={
            card.isolated
              ? (nextSlots) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    timetableSlots: nextSlots,
                  }))
              : (nextSlots) => handlersRef.current.setTimetableSlots(nextSlots)
          }
          calendarEvents={allCalendarEvents}
          onChangeCalendarEvents={(nextEvents) =>
            handlersRef.current.setLocalCalendarEvents(nextEvents)
          }
          tasks={card.isolated ? EMPTY_TASKS : tasks}
          activePalette={activePalette}
          darkMode={darkMode}
          searchQuery=""
          cardTitle={card.title}
          onEditTitle={() => handlersRef.current.handleOpenEditTitle(card)}
          notificationsEnabled={card.notificationsEnabled !== false}
          onToggleNotifications={() => handlersRef.current.handleToggleCardNotifications(card.id)}
        />
      );
    }

    if (card.type === 'calendar') {
      return (
        <CalendarCard
          localEvents={card.isolated ? card.calendarEvents ?? [] : localCalendarEvents}
          onChangeLocalEvents={
            card.isolated
              ? (nextEvents) =>
                  handlersRef.current.updateIsolatedCard(card.id, (c) => ({
                    ...c,
                    calendarEvents: nextEvents,
                  }))
              : (nextEvents) => handlersRef.current.setLocalCalendarEvents(nextEvents)
          }
          tasks={card.isolated ? EMPTY_TASKS : tasks}
          onToggleTask={
            card.isolated ? undefined : (taskId) => handlersRef.current.onToggleTask(taskId)
          }
          activePalette={activePalette}
          darkMode={darkMode}
          searchQuery=""
          cardTitle={card.title}
          onEditTitle={() => handlersRef.current.handleOpenEditTitle(card)}
          notificationsEnabled={card.notificationsEnabled !== false}
          onToggleNotifications={() => handlersRef.current.handleToggleCardNotifications(card.id)}
        />
      );
    }

    return null;
  },
  (prev, next) => {
    if (
      prev.card.id !== next.card.id ||
      prev.card.type !== next.card.type ||
      prev.card.title !== next.card.title ||
      prev.card.isolated !== next.card.isolated ||
      prev.card.notificationsEnabled !== next.card.notificationsEnabled ||
      prev.isPinned !== next.isPinned ||
      prev.darkMode !== next.darkMode ||
      prev.activePalette !== next.activePalette
    ) {
      return false;
    }

    switch (next.card.type) {
      case 'study_matrix':
        return (
          prev.matrixYear === next.matrixYear &&
          prev.matrixYearMenuOpen === next.matrixYearMenuOpen &&
          prev.matrixAvailableYears === next.matrixAvailableYears &&
          prev.currentYear === next.currentYear &&
          prev.totalHours === next.totalHours &&
          prev.currentStreak === next.currentStreak &&
          prev.activeMatrixStudyDays === next.activeMatrixStudyDays
        );
      case 'study_graph':
        return prev.dailyStudySeconds === next.dailyStudySeconds;
      case 'scratchpad':
        return next.card.isolated
          ? prev.card.scratchpadNotes === next.card.scratchpadNotes
          : prev.scratchpadNotes === next.scratchpadNotes;
      case 'board':
        return next.card.isolated
          ? prev.card.boardState === next.card.boardState
          : prev.boardState === next.boardState;
      case 'tasks':
        return next.card.isolated
          ? prev.card.tasks === next.card.tasks
          : prev.tasks === next.tasks;
      case 'planner':
        return next.card.isolated
          ? prev.card.planners === next.card.planners
          : prev.planners === next.planners;
      case 'syllabus':
        return (
          (next.card.isolated
            ? prev.card.syllabusCourses === next.card.syllabusCourses
            : prev.syllabusCourses === next.syllabusCourses) &&
          prev.allCalendarEvents === next.allCalendarEvents &&
          prev.allTimetableSlots === next.allTimetableSlots
        );
      case 'exam_schedule':
        return next.card.isolated
          ? prev.card.examSchedules === next.card.examSchedules
          : prev.examSchedules === next.examSchedules;
      case 'timetable':
        return (
          (next.card.isolated
            ? prev.card.timetableSlots === next.card.timetableSlots
            : prev.timetableSlots === next.timetableSlots) &&
          prev.allCalendarEvents === next.allCalendarEvents &&
          prev.tasks === next.tasks
        );
      case 'calendar':
        return (
          (next.card.isolated
            ? prev.card.calendarEvents === next.card.calendarEvents
            : prev.localCalendarEvents === next.localCalendarEvents) && prev.tasks === next.tasks
        );
      default:
        return true;
    }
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
  boardState: controlledBoardState,
  onUpdateBoardState,
  userName,
  isActive = true,
}) => {
  const [lowEndMode] = useLowEndMode();
  const isOnline = useOnlineStatus();
  const {
    cycle: eclipseCycle,
    festivalTheme,
    dashboardMoonSizePx,
  } = useEclipseCycle();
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
  const [internalBoardState, setInternalBoardState] = useState<BoardState>(() => {
    try {
      const saved = localStorage.getItem(BOARD_STORAGE_KEY);
      return saved ? normalizeBoardState(JSON.parse(saved)) : createDefaultBoardState();
    } catch {
      return createDefaultBoardState();
    }
  });
  const boardState = controlledBoardState !== undefined ? controlledBoardState : internalBoardState;
  const setBoardState = (next: BoardState) => {
    const normalized = normalizeBoardState(next);
    if (onUpdateBoardState) {
      onUpdateBoardState(normalized);
    } else {
      setInternalBoardState(normalized);
      try {
        localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(normalized));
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
  const [addCardModalTab, setAddCardModalTab] = useState<'modules' | 'presets'>('modules');
  const [cardPendingDelete, setCardPendingDelete] = useState<DashboardCardInstance | null>(null);
  const [confirmFactoryReset, setConfirmFactoryReset] = useState(false);
  const [editingTitleCard, setEditingTitleCard] = useState<DashboardCardInstance | null>(null);
  const [draftCardTitle, setDraftCardTitle] = useState('');
  const [isMetaverseEdit, setIsMetaverseEdit] = useState(false);
  const [isCardsLocked, setIsCardsLocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem('aether_dashboard_cards_locked_v1') === '1';
    } catch {
      return false;
    }
  });
  const [isAiSorting, setIsAiSorting] = useState(false);
  const [aiSortPulseCount, setAiSortPulseCount] = useState(0);
  const [isAiSortHovered, setIsAiSortHovered] = useState(false);
  const [isPresetsHovered, setIsPresetsHovered] = useState(false);
  const [isMetaverseHovered, setIsMetaverseHovered] = useState(false);
  const [freeLayoutMap, setFreeLayoutMap] = useState<Record<string, FreeCardRect>>({});
  const [freeZOrder, setFreeZOrder] = useState<Record<string, number>>({});
  const [activeFreeDragId, setActiveFreeDragId] = useState<string | null>(null);
  const topZCounterRef = useRef<number>(10);

  useEffect(() => {
    try {
      localStorage.setItem('aether_dashboard_cards_locked_v1', isCardsLocked ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
  }, [isCardsLocked]);

  useEffect(() => {
    if (!isActive) {
      document.documentElement.removeAttribute('data-dashboard-active');
      setIsMetaverseEdit(false);
      onMetaverseEditChange?.(false);
      return;
    }
    document.documentElement.setAttribute('data-dashboard-active', 'true');
    return () => {
      document.documentElement.removeAttribute('data-dashboard-active');
      onMetaverseEditChange?.(false);
    };
  }, [isActive, onMetaverseEditChange]);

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
    cardsRef.current = next;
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
    const hasPrimaryCalendar = cards.some((c) => c.type === 'calendar' && !c.isolated);
    if (hasPrimaryCalendar) {
      addEvents(localCalendarEvents);
    }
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
    const hasPrimaryTimetable = cards.some((c) => c.type === 'timetable' && !c.isolated);
    if (hasPrimaryTimetable) {
      addSlots(timetableSlots);
    }
    for (const c of cards) {
      if (c.type === 'timetable' && c.isolated && c.timetableSlots?.length) {
        addSlots(c.timetableSlots);
      }
    }
    return combined;
  }, [timetableSlots, cards]);

  // Smooth pointer-driven card drag-and-drop state (Normal Mode)
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);
  const [normalDragVisual, setNormalDragVisual] = useState<{
    cardId: string;
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const dropSettleTimersRef = useRef<Map<string, number>>(new Map());

  // Corner & edge resizing + row-stable 12-column layout measurement
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [resizingCardId, setResizingCardId] = useState<string | null>(null);
  const [activeResizeHud, setActiveResizeHud] = useState<{
    cardId: string;
    cols: number;
    height: number;
    direction: ResizeDirection;
  } | null>(null);
  const [gridWidth, setGridWidth] = useState<number>(() => lastKnownDashboardGridWidth);
  const [isDesktopGrid, setIsDesktopGrid] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useLayoutEffect(() => {
    if (!isActive) return;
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
        if (gridRef.current) {
          gridRef.current.dataset.layoutReady = 'true';
        }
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
  }, [isActive]);

  const packedLayout = useMemo(() => {
    if (!isDesktopGrid || gridWidth <= 0) return null;
    return computeSkylineLayout(cards, gridWidth);
  }, [cards, gridWidth, isDesktopGrid]);
  const packedLayoutRef = useRef(packedLayout);
  packedLayoutRef.current = packedLayout;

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
    if (!isActive) return;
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
  }, [isActive, cards.length, packedLayout?.totalHeight, metaverseTotalHeight, isMetaverseEdit]);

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
    setDraggingCardId(null);
    setNormalDragVisual(null);
    setIsMetaverseEdit(true);
    onMetaverseEditChange?.(true);
  };

  const exitMetaverseEdit = () => {
    const cw = gridRef.current?.clientWidth || gridWidth || 1200;
    const fittedCards = computeMetaverseExitCards({
      cards,
      freeLayoutMap,
      containerWidth: cw,
      isMobileViewport,
      getMobileHeightFn: getMobileCardHeight,
      isCardPinnedFn: isCardPinned,
    });

    setCards(fittedCards);
    setIsMetaverseEdit(false);
    setActiveFreeDragId(null);
    setResizingCardId(null);
    setActiveResizeHud(null);
    onMetaverseEditChange?.(false);
  };

  const toggleMetaverseEdit = () => {
    if (isMetaverseEdit) {
      exitMetaverseEdit();
    } else {
      if (isCardsLocked) return;
      enterMetaverseEdit();
    }
  };

  const toggleCardsLocked = () => {
    setIsCardsLocked((prev) => {
      const next = !prev;
      if (next) {
        setNormalDragVisual(null);
        setDraggingCardId(null);
        setActiveFreeDragId(null);
        setResizingCardId(null);
        setActiveResizeHud(null);
        if (isMetaverseEdit) {
          exitMetaverseEdit();
        }
      }
      return next;
    });
  };

  const handleAiSortDashboard = async () => {
    if (isCardsLocked || isMetaverseEdit || isAiSorting || cardsRef.current.length === 0) {
      return;
    }
    setIsAiSorting(true);
    setNormalDragVisual(null);
    setDraggingCardId(null);
    try {
      const result = await aiSortDashboardCards({
        cards: cardsRef.current,
        tasks,
        examSchedules,
        timetableSlots,
        planners,
        syllabusCourses,
        calendarEvents: localCalendarEvents,
        scratchpadNotes,
        isOnline,
        isCardPinnedFn: isCardPinned,
      });
      setCards(result.cards);
      setAiSortPulseCount((c) => c + 1);
      window.setTimeout(() => {
        resizeLenis();
      }, 420);
    } finally {
      setIsAiSorting(false);
    }
  };

  const startResize = (
    e: React.PointerEvent<HTMLElement>,
    card: DashboardCardInstance,
    direction: ResizeDirection
  ) => {
    if (
      isCardsLocked ||
      (isMobileViewport && !isMetaverseEdit) ||
      (e.pointerType === 'mouse' && e.button !== 0) ||
      isCardPinned(card)
    ) {
      return;
    }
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
    const startScrollY = window.scrollY;
    const gridRect = gridRef.current?.getBoundingClientRect();
    const rawGridW = gridRect?.width || gridWidth || 1200;
    const gridLeftEdge = gridRect?.left ?? 0;
    const gridRightEdge = gridRect?.right ?? window.innerWidth;
    const containerWidth = rawGridW + CARD_GAP;

    setResizingCardId(card.id);
    setDraggingCardId(null);
    setNormalDragVisual(null);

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

    const isEastDir = direction === 'e' || direction === 'ne' || direction === 'se';
    const isWestDir = direction === 'w' || direction === 'nw' || direction === 'sw';
    const isSouthDir = direction === 's' || direction === 'se' || direction === 'sw';
    const EDGE_PUSH_ZONE = 28;
    const BOTTOM_PUSH_ZONE = 54;

    let wallBoostPx = 0;
    let bottomBoostPx = 0;
    let wallTickRaf: number | null = null;
    let lastWallTickTime = 0;

    const stopWallBoost = () => {
      if (wallTickRaf !== null) {
        window.cancelAnimationFrame(wallTickRaf);
        wallTickRaf = null;
      }
      lastWallTickTime = 0;
    };

    const cleanupCommon = () => {
      stopWallBoost();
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
      setActiveResizeHud(null);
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
      const minW = Math.min(220, Math.max(160, rawGridW));
      const maxW = Math.max(rawGridW, 320);
      const minH = 200;
      const maxH = MAX_CARD_HEIGHT;

      let latestClientX = startX;
      let latestClientY = startY;
      let latestAltKey = e.altKey;
      let rafId: number | null = null;
      let latestComputedW = startRect.w;
      let latestComputedH = startRect.h;

      setActiveResizeHud({
        cardId: card.id,
        cols: clamp(Math.round(((startRect.w + CARD_GAP) / containerWidth) * GRID_COLS), MIN_CARD_COLS, MAX_CARD_COLS),
        height: Math.round(startRect.h),
        direction,
      });

      const applyFreeResize = () => {
        rafId = null;
        let rawDx = latestClientX - startX;
        const dy = latestClientY - startY + (window.scrollY - startScrollY) + bottomBoostPx;

        // Amplify outward pull past the grid walls and add smooth bezel-push boost
        if (isEastDir) {
          const pastRightWall = Math.max(0, latestClientX - gridRightEdge);
          rawDx += pastRightWall * 0.65 + wallBoostPx;
        } else if (isWestDir) {
          const pastLeftWall = Math.max(0, gridLeftEdge - latestClientX);
          rawDx -= pastLeftWall * 0.65 + wallBoostPx;
        }

        const nextRect = computeMetaverseFreeResize({
          startRect,
          direction,
          dx: rawDx,
          dy,
          maxW,
          minW,
          minH,
          maxH,
          disableSnap: latestAltKey,
        });
        latestComputedW = nextRect.w;
        latestComputedH = nextRect.h;

        setFreeLayoutMap((prev) => ({
          ...prev,
          [card.id]: nextRect,
        }));
        setActiveResizeHud({
          cardId: card.id,
          cols: clamp(Math.round(((nextRect.w + CARD_GAP) / containerWidth) * GRID_COLS), MIN_CARD_COLS, MAX_CARD_COLS),
          height: nextRect.h,
          direction,
        });
      };

      const checkWallPush = () => {
        const pushingRight = isEastDir && latestClientX >= window.innerWidth - EDGE_PUSH_ZONE && latestClientX >= startX - 6 && latestComputedW < maxW - 2;
        const pushingLeft = isWestDir && latestClientX <= EDGE_PUSH_ZONE && latestClientX <= startX + 6 && latestComputedW < maxW - 2;
        const pushingBottom = isSouthDir && latestClientY >= window.innerHeight - BOTTOM_PUSH_ZONE && latestClientY >= startY - 6 && latestComputedH < maxH - 2;

        if (pushingRight || pushingLeft || pushingBottom) {
          if (wallTickRaf === null) {
            lastWallTickTime = performance.now();
            const tick = (now: number) => {
              const dt = Math.min(0.06, Math.max(0, (now - lastWallTickTime) / 1000));
              lastWallTickTime = now;
              const nowPushRight = isEastDir && latestClientX >= window.innerWidth - EDGE_PUSH_ZONE && latestComputedW < maxW - 2;
              const nowPushLeft = isWestDir && latestClientX <= EDGE_PUSH_ZONE && latestComputedW < maxW - 2;
              const nowPushBottom = isSouthDir && latestClientY >= window.innerHeight - BOTTOM_PUSH_ZONE && latestComputedH < maxH - 2;
              if (nowPushRight || nowPushLeft) {
                wallBoostPx = Math.min(maxW, wallBoostPx + dt * 320);
              }
              if (nowPushBottom) {
                const step = Math.round(dt * 380);
                const prevScrollY = window.scrollY;
                window.scrollBy(0, step);
                const actualScrolled = window.scrollY - prevScrollY;
                if (actualScrolled < step) {
                  bottomBoostPx = Math.min(maxH, bottomBoostPx + (step - actualScrolled));
                }
              }
              applyFreeResize();
              if (nowPushRight || nowPushLeft || nowPushBottom) {
                wallTickRaf = window.requestAnimationFrame(tick);
              } else {
                wallTickRaf = null;
              }
            };
            wallTickRaf = window.requestAnimationFrame(tick);
          }
        } else {
          stopWallBoost();
        }
      };

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== pointerId) return;
        latestClientX = moveEvent.clientX;
        latestClientY = moveEvent.clientY;
        latestAltKey = moveEvent.altKey;
        checkWallPush();
        if (rafId === null) {
          rafId = window.requestAnimationFrame(applyFreeResize);
        }
      };

      const handlePointerUp = (upEvent: PointerEvent) => {
        if (upEvent.pointerId !== pointerId) return;
        stopWallBoost();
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

    // Normal Mode: Deterministic, Column-Locked & Wall-Unlocked Skyline Resize from pointer-down snapshot
    const startCardsSnapshot = cardsRef.current;
    const startLayoutSnapshot = computeSkylineLayout(startCardsSnapshot, rawGridW);
    const activeStartRect = startLayoutSnapshot.rects.find((r) => r?.card.id === card.id);
    const startCols = activeStartRect ? activeStartRect.colSpan : getCardColSpan(card);
    const colUnitPx = containerWidth / GRID_COLS;
    const startHeightPx = isMobileViewport ? getMobileCardHeight(card) : card.height;
    const minHeight = getMinCardHeight(card);

    let latestClientX = startX;
    let latestClientY = startY;
    let rafId: number | null = null;
    let lastAppliedCols = startCols;
    let lastAppliedHeight = startHeightPx;

    setActiveResizeHud({
      cardId: card.id,
      cols: startCols,
      height: startHeightPx,
      direction,
    });

    const applyResize = (snapFinalHeight = false) => {
      rafId = null;
      const rawDx = latestClientX - startX;
      const rawDy = latestClientY - startY + (window.scrollY - startScrollY) + bottomBoostPx;

      let signedDx = isEastDir ? rawDx : isWestDir ? -rawDx : 0;
      const signedDy =
        direction === 'se' || direction === 'sw' || direction === 's'
          ? rawDy
          : direction === 'nw' || direction === 'ne' || direction === 'n'
          ? -rawDy
          : 0;

      if (isMobileViewport) {
        const nextMobileHeight = clamp(Math.round(startHeightPx + signedDy), 200, MAX_CARD_HEIGHT);
        if (nextMobileHeight !== lastAppliedHeight) {
          lastAppliedHeight = nextMobileHeight;
          setCards((prev) =>
            prev.map((c) => (c.id === card.id ? { ...c, mobileHeight: nextMobileHeight } : c))
          );
          setActiveResizeHud({
            cardId: card.id,
            cols: startCols,
            height: nextMobileHeight,
            direction,
          });
        }
        return;
      }

      // Smooth wall leverage + bezel-push extension so right-wall and left-wall cards always extend effortlessly
      if (isEastDir) {
        const pastRightWall = Math.max(0, latestClientX - gridRightEdge);
        signedDx += pastRightWall * 0.75 + wallBoostPx;
      } else if (isWestDir) {
        const pastLeftWall = Math.max(0, gridLeftEdge - latestClientX);
        signedDx += pastLeftWall * 0.75 + wallBoostPx;
      }

      const deltaCols = isEastDir || isWestDir ? Math.round(signedDx / colUnitPx) : 0;
      const targetCols = clamp(startCols + deltaCols, MIN_CARD_COLS, MAX_CARD_COLS);
      const rawNextHeight = clamp(Math.round(startHeightPx + signedDy), minHeight, MAX_CARD_HEIGHT);
      const nextHeight = snapFinalHeight
        ? clamp(Math.round(rawNextHeight / 10) * 10, minHeight, MAX_CARD_HEIGHT)
        : rawNextHeight;

      if (targetCols !== lastAppliedCols || nextHeight !== lastAppliedHeight) {
        lastAppliedCols = targetCols;
        lastAppliedHeight = nextHeight;
        const nextCards = computeColumnStableResize({
          startCards: startCardsSnapshot,
          startLayout: startLayoutSnapshot,
          cardId: card.id,
          direction,
          targetCols,
          nextHeight,
          isCardPinnedFn: isCardPinned,
        });
        setCards(nextCards);
        setActiveResizeHud({
          cardId: card.id,
          cols: targetCols,
          height: nextHeight,
          direction,
        });
      }
    };

    const checkNormalWallPush = () => {
      const pushingRight =
        !isMobileViewport &&
        isEastDir &&
        latestClientX >= window.innerWidth - EDGE_PUSH_ZONE &&
        latestClientX >= startX - 6 &&
        lastAppliedCols < MAX_CARD_COLS;
      const pushingLeft =
        !isMobileViewport &&
        isWestDir &&
        latestClientX <= EDGE_PUSH_ZONE &&
        latestClientX <= startX + 6 &&
        lastAppliedCols < MAX_CARD_COLS;
      const pushingBottom =
        isSouthDir &&
        latestClientY >= window.innerHeight - BOTTOM_PUSH_ZONE &&
        latestClientY >= startY - 6 &&
        lastAppliedHeight < MAX_CARD_HEIGHT;

      if (pushingRight || pushingLeft || pushingBottom) {
        if (wallTickRaf === null) {
          lastWallTickTime = performance.now();
          const tick = (now: number) => {
            const dt = Math.min(0.06, Math.max(0, (now - lastWallTickTime) / 1000));
            lastWallTickTime = now;
            const nowPushRight =
              !isMobileViewport &&
              isEastDir &&
              latestClientX >= window.innerWidth - EDGE_PUSH_ZONE &&
              lastAppliedCols < MAX_CARD_COLS;
            const nowPushLeft =
              !isMobileViewport &&
              isWestDir &&
              latestClientX <= EDGE_PUSH_ZONE &&
              lastAppliedCols < MAX_CARD_COLS;
            const nowPushBottom =
              isSouthDir &&
              latestClientY >= window.innerHeight - BOTTOM_PUSH_ZONE &&
              lastAppliedHeight < MAX_CARD_HEIGHT;

            if (nowPushRight || nowPushLeft) {
              wallBoostPx = Math.min(containerWidth, wallBoostPx + dt * 310);
            }
            if (nowPushBottom) {
              const step = Math.round(dt * 380);
              const prevScrollY = window.scrollY;
              window.scrollBy(0, step);
              const actualScrolled = window.scrollY - prevScrollY;
              if (actualScrolled < step) {
                bottomBoostPx = Math.min(MAX_CARD_HEIGHT, bottomBoostPx + (step - actualScrolled));
              }
            }
            applyResize(false);
            if (nowPushRight || nowPushLeft || nowPushBottom) {
              wallTickRaf = window.requestAnimationFrame(tick);
            } else {
              wallTickRaf = null;
            }
          };
          wallTickRaf = window.requestAnimationFrame(tick);
        }
      } else {
        stopWallBoost();
      }
    };

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      latestClientX = moveEvent.clientX;
      latestClientY = moveEvent.clientY;
      checkNormalWallPush();
      if (rafId === null) {
        rafId = window.requestAnimationFrame(() => applyResize(false));
      }
    };

    const handlePointerUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      stopWallBoost();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      applyResize(true);
      cleanupCommon();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  // Smooth, zero-jitter pointer-driven drag-to-arrange in Normal Mode (replaces HTML5 native drag)
  const startNormalCardDrag = (e: React.PointerEvent, card: DashboardCardInstance) => {
    if (
      isCardsLocked ||
      isMetaverseEdit ||
      isCardPinned(card) ||
      resizingCardId !== null ||
      (e.pointerType === 'mouse' && e.button !== 0)
    ) {
      return;
    }
    const target = e.target as HTMLElement | null;
    if (e.pointerType === 'touch' && !target?.closest('[data-card-drag-handle]')) {
      return;
    }
    if (
      target?.closest(
        'button, input, textarea, select, label, a, [contenteditable="true"], [data-resize-corner], [data-resize-edge], [data-no-drag], [data-subcard-drag]'
      )
    ) {
      return;
    }

    const pointerId = e.pointerId;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const cardEl = e.currentTarget as HTMLElement;
    const moverEl = (cardEl.querySelector('[data-card-mover="true"]') as HTMLElement | null) || cardEl;

    const prevSettleTimer = dropSettleTimersRef.current.get(card.id);
    if (prevSettleTimer !== undefined) {
      window.clearTimeout(prevSettleTimer);
      dropSettleTimersRef.current.delete(card.id);
    }
    cardEl.style.transition = '';
    moverEl.style.transition = 'none';
    moverEl.style.transform = '';

    const initialCardDomRect = cardEl.getBoundingClientRect();
    const initialGridDomRect = gridRef.current?.getBoundingClientRect();
    const anchorX = Math.round(initialGridDomRect ? initialCardDomRect.left - initialGridDomRect.left : 0);
    const anchorY = Math.round(initialGridDomRect ? initialCardDomRect.top - initialGridDomRect.top : 0);
    const anchorW = Math.round(initialCardDomRect.width);
    const anchorH = Math.round(initialCardDomRect.height);
    const pointerOffsetInCardX = startClientX - initialCardDomRect.left;
    const pointerOffsetInCardY = startClientY - initialCardDomRect.top;

    let hasActivated = false;
    let latestClientX = startClientX;
    let latestClientY = startClientY;
    let lastAppliedDx = 0;
    let lastAppliedDy = 0;
    let rafId: number | null = null;
    let autoScrollRaf: number | null = null;
    let lastSwapTime = 0;
    let lastOpenLaneGridX: number | null = null;

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    const prevBodyTouchAction = document.body.style.touchAction;
    const prevHtmlTouchAction = document.documentElement.style.touchAction;
    const lenis = getLenis();

    const preventTouchScroll = (touchEvent: TouchEvent) => {
      if (hasActivated && touchEvent.cancelable) {
        touchEvent.preventDefault();
      }
    };
    window.addEventListener('touchmove', preventTouchScroll, { passive: false });

    const stopAutoScroll = () => {
      if (autoScrollRaf !== null) {
        window.cancelAnimationFrame(autoScrollRaf);
        autoScrollRaf = null;
      }
    };

    const reorderToTargetCard = (targetCardId: string) => {
      const now = performance.now();
      if (now - lastSwapTime < 175) return;

      const prev = cardsRef.current;
      const fromIdx = prev.findIndex((c) => c.id === card.id);
      const toIdx = prev.findIndex((c) => c.id === targetCardId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
      if (isCardPinned(prev[fromIdx]) || isCardPinned(prev[toIdx])) return;

      const liveLayout = packedLayoutRef.current;
      const colStartById = new Map<string, number>();
      if (liveLayout) {
        for (const r of liveLayout.rects) {
          if (r) colStartById.set(r.card.id, r.colStart);
        }
      }

      const draggedColSpan = getCardColSpan(prev[fromIdx]);
      const targetColSpan = getCardColSpan(prev[toIdx]);
      const draggedPrevX = colStartById.get(card.id) ?? prev[fromIdx].gridX ?? 0;
      const targetPrevX = colStartById.get(targetCardId) ?? prev[toIdx].gridX ?? 0;

      const pinnedAtIndex = new Map<number, DashboardCardInstance>();
      const unpinned: DashboardCardInstance[] = [];
      prev.forEach((item, index) => {
        if (isCardPinned(item)) {
          pinnedAtIndex.set(index, item);
        } else {
          // Lock resolved gridX on bystanders so nothing jumps columns unexpectedly
          const resolvedX = colStartById.get(item.id);
          unpinned.push(
            resolvedX !== undefined && item.gridX !== resolvedX
              ? { ...item, gridX: resolvedX, rowBreak: undefined }
              : item
          );
        }
      });

      const uFrom = unpinned.findIndex((c) => c.id === card.id);
      const uTo = unpinned.findIndex((c) => c.id === targetCardId);
      if (uFrom === -1 || uTo === -1 || uFrom === uTo) return;

      const [movedRaw] = unpinned.splice(uFrom, 1);
      const nextMovedX = clamp(targetPrevX, 0, GRID_COLS - draggedColSpan);
      const moved: DashboardCardInstance = {
        ...movedRaw,
        gridX: nextMovedX,
        rowBreak: undefined,
      };
      unpinned.splice(uTo, 0, moved);

      // Give the displaced card the dragged card's previous column lane if they were in different columns
      const targetAfterIdx = unpinned.findIndex((c) => c.id === targetCardId);
      if (targetAfterIdx !== -1 && targetPrevX !== draggedPrevX) {
        const nextTargetX = clamp(draggedPrevX, 0, GRID_COLS - targetColSpan);
        unpinned[targetAfterIdx] = {
          ...unpinned[targetAfterIdx],
          gridX: nextTargetX,
          rowBreak: undefined,
        };
      }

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

      lastSwapTime = now;
      lastOpenLaneGridX = nextMovedX;
      setCards(next);
    };

    const moveToOpenColumnLane = (targetGridX: number) => {
      if (targetGridX === lastOpenLaneGridX) return;
      const now = performance.now();
      if (now - lastSwapTime < 185) return;

      const prev = cardsRef.current;
      const liveLayout = packedLayoutRef.current;
      const activeIdx = prev.findIndex((c) => c.id === card.id);
      if (activeIdx === -1 || isCardPinned(prev[activeIdx])) return;

      const activeRect = liveLayout?.rects.find((r) => r?.card.id === card.id);
      const currentX = activeRect ? activeRect.colStart : prev[activeIdx].gridX ?? 0;
      if (targetGridX === currentX) {
        lastOpenLaneGridX = targetGridX;
        return;
      }

      const colStartById = new Map<string, number>();
      if (liveLayout) {
        for (const r of liveLayout.rects) {
          if (r) colStartById.set(r.card.id, r.colStart);
        }
      }

      const next = prev.map((item) => {
        if (item.id === card.id) {
          return { ...item, gridX: targetGridX, rowBreak: undefined };
        }
        if (!isCardPinned(item)) {
          const resolvedX = colStartById.get(item.id);
          if (resolvedX !== undefined && item.gridX !== resolvedX) {
            return { ...item, gridX: resolvedX, rowBreak: undefined };
          }
        }
        return item;
      });

      lastSwapTime = now;
      lastOpenLaneGridX = targetGridX;
      setCards(next);
    };

    const applyDragFrame = () => {
      rafId = null;
      const gridEl = gridRef.current;
      if (!gridEl) return;
      const liveGridRect = gridEl.getBoundingClientRect();

      const pointerInGridX = latestClientX - liveGridRect.left;
      const pointerInGridY = latestClientY - liveGridRect.top;
      const visualX = clamp(
        pointerInGridX - pointerOffsetInCardX,
        -24,
        Math.max(0, liveGridRect.width - anchorW + 24)
      );
      const visualY = Math.max(-20, pointerInGridY - pointerOffsetInCardY);

      const liveLayout = packedLayoutRef.current;

      // Compute delta using fixed anchor on Desktop, or layout offsetTop on Mobile flex flow
      if (liveLayout) {
        lastAppliedDx = Math.round(visualX - anchorX);
        lastAppliedDy = Math.round(visualY - anchorY);

        // Desktop column-locked skyline hit-testing (swap over cards OR drop into open column pockets)
        const DEAD_ZONE = 20;
        let hitOtherCard = false;
        for (const r of liveLayout.rects) {
          if (!r || r.card.id === card.id || isCardPinned(r.card)) continue;
          const insideX =
            pointerInGridX >= r.x + DEAD_ZONE &&
            pointerInGridX <= r.x + r.cardW - DEAD_ZONE;
          const insideY =
            pointerInGridY >= r.y + DEAD_ZONE &&
            pointerInGridY <= r.y + r.h - DEAD_ZONE;
          if (insideX && insideY) {
            reorderToTargetCard(r.card.id);
            hitOtherCard = true;
            break;
          }
        }

        if (!hitOtherCard) {
          const activeCardNow = cardsRef.current.find((c) => c.id === card.id);
          if (activeCardNow) {
            const activeSpan = getCardColSpan(activeCardNow);
            const virtualW = Math.max(320, liveGridRect.width + CARD_GAP);
            const colUnit = virtualW / GRID_COLS;
            const targetGridX = clamp(Math.round(visualX / colUnit), 0, GRID_COLS - activeSpan);
            moveToOpenColumnLane(targetGridX);
          }
        }
      } else {
        // Mobile vertical stack: read layout offsetTop before writing transform
        lastAppliedDx = 0;
        lastAppliedDy = Math.round(visualY - cardEl.offsetTop);

        const cardEls = gridEl.querySelectorAll<HTMLElement>('[data-dashboard-card="true"]');
        for (const el of Array.from(cardEls)) {
          const targetId = el.getAttribute('data-card-id');
          if (!targetId || targetId === card.id) continue;
          const rect = el.getBoundingClientRect();
          if (latestClientY >= rect.top + 18 && latestClientY <= rect.bottom - 18) {
            reorderToTargetCard(targetId);
            break;
          }
        }
      }

      // Pure GPU compositor transform — zero React state updates per frame
      moverEl.style.transform = `translate3d(${lastAppliedDx}px, ${lastAppliedDy}px, 0)`;
    };

    const runAutoScroll = () => {
      const SCROLL_ZONE = 76;
      let deltaY = 0;
      if (latestClientY < SCROLL_ZONE) {
        deltaY = -Math.round(((SCROLL_ZONE - latestClientY) / SCROLL_ZONE) * 14);
      } else if (latestClientY > window.innerHeight - SCROLL_ZONE) {
        deltaY = Math.round(((latestClientY - (window.innerHeight - SCROLL_ZONE)) / SCROLL_ZONE) * 14);
      }

      if (deltaY !== 0) {
        window.scrollBy(0, deltaY);
        applyDragFrame();
        autoScrollRaf = window.requestAnimationFrame(runAutoScroll);
      } else {
        autoScrollRaf = null;
      }
    };

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      latestClientX = moveEvent.clientX;
      latestClientY = moveEvent.clientY;

      if (!hasActivated) {
        const dist = Math.hypot(latestClientX - startClientX, latestClientY - startClientY);
        if (dist < 7) return;
        hasActivated = true;
        gridRef.current?.setAttribute('data-cards-dragging', 'true');
        moverEl.style.willChange = 'transform';
        setDraggingCardId(card.id);
        setNormalDragVisual({
          cardId: card.id,
          x: anchorX,
          y: anchorY,
          w: anchorW,
          h: anchorH,
        });
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
        document.body.style.touchAction = 'none';
        document.documentElement.style.touchAction = 'none';
        lenis?.stop();
      }

      if (
        (latestClientY < 76 || latestClientY > window.innerHeight - 76) &&
        autoScrollRaf === null
      ) {
        autoScrollRaf = window.requestAnimationFrame(runAutoScroll);
      }

      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyDragFrame);
      }
    };

    const handlePointerUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      stopAutoScroll();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener('touchmove', preventTouchScroll);
      if (hasActivated) {
        gridRef.current?.removeAttribute('data-cards-dragging');
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        document.body.style.touchAction = prevBodyTouchAction;
        document.documentElement.style.touchAction = prevHtmlTouchAction;
        lenis?.start();
        resizeLenis();

        const targetRect = packedLayoutRef.current?.rects.find((r) => r?.card.id === card.id);
        if (targetRect) {
          const dropOffsetX = Math.round(anchorX + lastAppliedDx - targetRect.x);
          const dropOffsetY = Math.round(anchorY + lastAppliedDy - targetRect.y);
          cardEl.style.transition = 'none';
          moverEl.style.transition = 'none';
          moverEl.style.transform = `translate3d(${dropOffsetX}px, ${dropOffsetY}px, 0)`;
          setDraggingCardId(null);
          setNormalDragVisual(null);
          window.requestAnimationFrame(() => {
            cardEl.style.transition = '';
            moverEl.style.transition = 'transform 190ms cubic-bezier(0.22, 1, 0.36, 1)';
            moverEl.style.transform = 'translate3d(0px, 0px, 0)';
            const timerId = window.setTimeout(() => {
              moverEl.style.transition = '';
              moverEl.style.transform = '';
              moverEl.style.willChange = '';
              dropSettleTimersRef.current.delete(card.id);
            }, 200);
            dropSettleTimersRef.current.set(card.id, timerId);
          });
        } else {
          moverEl.style.transition = '';
          moverEl.style.transform = '';
          moverEl.style.willChange = '';
          setDraggingCardId(null);
          setNormalDragVisual(null);
        }
      }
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
      isCardsLocked ||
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

    const cardEl = e.currentTarget as HTMLElement;
    const moverEl = (cardEl.querySelector('[data-card-mover="true"]') as HTMLElement | null) || cardEl;
    const prevSettleTimer = dropSettleTimersRef.current.get(card.id);
    if (prevSettleTimer !== undefined) {
      window.clearTimeout(prevSettleTimer);
      dropSettleTimersRef.current.delete(card.id);
    }
    cardEl.style.transition = '';
    moverEl.style.transition = 'none';
    moverEl.style.transform = '';

    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;
    const rawGridW = gridRef.current?.clientWidth || gridWidth || 1200;
    const virtualW = Math.max(320, rawGridW + CARD_GAP);
    const colUnit = virtualW / GRID_COLS;
    const fallbackW = clamp((getCardWidthPct(card) / 100) * virtualW - CARD_GAP, 220, rawGridW);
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
    let latestAltKey = e.altKey;
    let latestNextX = startRect.x;
    let latestNextY = startRect.y;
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
      let nextX = clamp(startRect.x + dx, 0, maxX);

      // Soft magnetic snap to 12-column tracks in Metaverse mode (hold Alt to free-glide)
      if (!latestAltKey && !isMobileViewport) {
        const nearestColX = Math.round(nextX / colUnit) * colUnit;
        if (Math.abs(nextX - nearestColX) <= 10) {
          nextX = clamp(nearestColX, 0, maxX);
        } else if (Math.abs(nextX - maxX) <= 10) {
          nextX = maxX;
        }
      }

      latestNextX = Math.round(nextX);
      latestNextY = Math.max(0, Math.round(startRect.y + dy));

      // Pure GPU compositor translation during drag — commit React state once on drop
      moverEl.style.transform = `translate3d(${latestNextX - startRect.x}px, ${latestNextY - startRect.y}px, 0)`;
    };

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      latestClientX = moveEvent.clientX;
      latestClientY = moveEvent.clientY;
      latestAltKey = moveEvent.altKey;

      if (!hasActivatedDrag) {
        const dist = Math.hypot(latestClientX - startX, latestClientY - startY);
        if (dist < 4) return;
        hasActivatedDrag = true;
        gridRef.current?.setAttribute('data-cards-dragging', 'true');
        moverEl.style.willChange = 'transform';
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
        gridRef.current?.removeAttribute('data-cards-dragging');
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        document.body.style.touchAction = prevBodyTouchAction;
        document.documentElement.style.touchAction = prevHtmlTouchAction;
        lenis?.start();
        resizeLenis();

        cardEl.style.transition = 'none';
        moverEl.style.transition = '';
        moverEl.style.transform = '';
        moverEl.style.willChange = '';
        setFreeLayoutMap((prev) => ({
          ...prev,
          [card.id]: {
            ...startRect,
            x: latestNextX,
            y: latestNextY,
          },
        }));
        setActiveFreeDragId(null);
        window.requestAnimationFrame(() => {
          cardEl.style.transition = '';
        });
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

  const clearPrimaryStoreForCardType = (type: DashboardCardType) => {
    if (type === 'tasks') {
      const removedIds = new Set(tasks.map((t) => t.id));
      if (onReorderTasks) {
        onReorderTasks([]);
      } else {
        tasks.forEach((t) => onDeleteTask(t.id));
      }
      if (removedIds.size > 0) {
        const nextSlots = timetableSlotsRef.current.filter(
          (slot) => !slot.linkedTaskId || !removedIds.has(slot.linkedTaskId)
        );
        if (nextSlots.length !== timetableSlotsRef.current.length) {
          setTimetableSlots(nextSlots);
        }
        const nextEvents = localCalendarEventsRef.current.filter(
          (ev) => !ev.linkedTaskId || !removedIds.has(ev.linkedTaskId)
        );
        if (nextEvents.length !== localCalendarEventsRef.current.length) {
          setLocalCalendarEvents(nextEvents);
        }
      }
    } else if (type === 'planner') {
      if (onReorderPlanners) {
        onReorderPlanners([]);
      } else {
        planners.forEach((p) => onDeletePlanner(p.id));
      }
      try {
        localStorage.removeItem('aether_planners_v1');
      } catch {
        // ignore storage restrictions
      }
    } else if (type === 'syllabus') {
      setSyllabusCourses([]);
      try {
        localStorage.removeItem('aether_syllabus_v1');
      } catch {
        // ignore storage restrictions
      }
    } else if (type === 'exam_schedule') {
      setExamSchedules([]);
      try {
        localStorage.removeItem('aether_exam_schedule_v1');
      } catch {
        // ignore storage restrictions
      }
    } else if (type === 'timetable') {
      setTimetableSlots([]);
      const defaultLunch = { startTime: '13:10', endTime: '13:15', enabled: true };
      try {
        localStorage.removeItem('aether_timetable_v1');
        localStorage.setItem('aether_timetable_lunch_window_v1', JSON.stringify(defaultLunch));
      } catch {
        // ignore storage restrictions
      }
      window.dispatchEvent(
        new CustomEvent('aether-timetable-lunch-window-changed', { detail: defaultLunch })
      );
      setStoredTimetablePauseState({});
    } else if (type === 'calendar') {
      setLocalCalendarEvents([]);
      clearHiddenGoogleEventIds();
      try {
        localStorage.removeItem('aether_local_calendar_v1');
      } catch {
        // ignore storage restrictions
      }
    } else if (type === 'scratchpad') {
      setScratchpadNotes([]);
      try {
        localStorage.removeItem('aether_scratchpad_notes_v1');
      } catch {
        // ignore storage restrictions
      }
    } else if (type === 'board') {
      setBoardState(createDefaultBoardState());
      try {
        localStorage.removeItem(BOARD_STORAGE_KEY);
      } catch {
        // ignore storage restrictions
      }
    }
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
    const hasPrimaryCardOfType = cardsRef.current.some((c) => c.type === type && !c.isolated);
    if (!hasPrimaryCardOfType) {
      clearPrimaryStoreForCardType(type);
    }
    const shouldIsolateDuplicate = hasPrimaryCardOfType;
    const nextCard: DashboardCardInstance = {
      id: `card-${type}-${Date.now()}`,
      type,
      colSpan: meta.defaultColSpan,
      widthPct: meta.defaultWidthPct,
      height: meta.defaultHeight,
      ...(type === 'study_matrix' ? { pinned: true } : {}),
      ...(shouldIsolateDuplicate
        ? {
            isolated: true,
            ...(type === 'tasks' ? { tasks: [] } : {}),
            ...(type === 'planner' ? { planners: [] } : {}),
            ...(type === 'syllabus' ? { syllabusCourses: [] } : {}),
            ...(type === 'exam_schedule' ? { examSchedules: [] } : {}),
            ...(type === 'timetable' ? { timetableSlots: [] } : {}),
            ...(type === 'calendar' ? { calendarEvents: [] } : {}),
            ...(type === 'scratchpad' ? { scratchpadNotes: [] } : {}),
            ...(type === 'board' ? { boardState: createDefaultBoardState() } : {}),
          }
        : {}),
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
    setNormalDragVisual(null);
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
    const targetCard = cardPendingDelete;
    const idToDelete = targetCard.id;
    const wasStudyMatrix = targetCard.type === 'study_matrix';
    setCardPendingDelete(null);
    setConfirmFactoryReset(false);
    const nextCards = cardsRef.current.filter((c) => c.id !== idToDelete);
    if (wasStudyMatrix && !nextCards.some((c) => c.type === 'study_matrix')) {
      try {
        localStorage.setItem('aether_study_matrix_deleted_v1', '1');
      } catch {
        // ignore storage restrictions
      }
    }
    setCards(nextCards);

    if (!targetCard.isolated && !nextCards.some((c) => c.type === targetCard.type && !c.isolated)) {
      clearPrimaryStoreForCardType(targetCard.type);
    } else if (targetCard.isolated && targetCard.type === 'tasks' && targetCard.tasks?.length) {
      const removedIds = new Set(targetCard.tasks.map((t) => t.id));
      const nextSlots = timetableSlotsRef.current.filter(
        (slot) => !slot.linkedTaskId || !removedIds.has(slot.linkedTaskId)
      );
      if (nextSlots.length !== timetableSlotsRef.current.length) {
        setTimetableSlots(nextSlots);
      }
      const nextEvents = localCalendarEventsRef.current.filter(
        (ev) => !ev.linkedTaskId || !removedIds.has(ev.linkedTaskId)
      );
      if (nextEvents.length !== localCalendarEventsRef.current.length) {
        setLocalCalendarEvents(nextEvents);
      }
    }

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

  const handleFactoryResetCard = () => {
    if (!cardPendingDelete) return;
    const target = cardPendingDelete;
    const meta = CARD_CATALOG.find((item) => item.type === target.type);
    setCardPendingDelete(null);
    setConfirmFactoryReset(false);

    setCards((prev) =>
      prev.map((c) => {
        if (c.id !== target.id) return c;
        const resetCard: DashboardCardInstance = {
          id: c.id,
          type: c.type,
          colSpan: meta?.defaultColSpan ?? c.colSpan,
          widthPct: meta?.defaultWidthPct ?? getCardWidthPct(c),
          height: meta?.defaultHeight ?? c.height,
          ...(c.type === 'study_matrix' ? { pinned: true } : {}),
          notificationsEnabled: true,
          ...(c.isolated ? { isolated: true } : {}),
          ...(c.isolated && c.type === 'tasks' ? { tasks: [] } : {}),
          ...(c.isolated && c.type === 'planner' ? { planners: [] } : {}),
          ...(c.isolated && c.type === 'syllabus' ? { syllabusCourses: [] } : {}),
          ...(c.isolated && c.type === 'exam_schedule' ? { examSchedules: [] } : {}),
          ...(c.isolated && c.type === 'timetable' ? { timetableSlots: [] } : {}),
          ...(c.isolated && c.type === 'calendar' ? { calendarEvents: [] } : {}),
          ...(c.isolated && c.type === 'scratchpad' ? { scratchpadNotes: [] } : {}),
          ...(c.isolated && c.type === 'board' ? { boardState: createDefaultBoardState() } : {}),
        };
        return resetCard;
      })
    );

    setFreeLayoutMap((prev) => {
      const existing = prev[target.id];
      if (!existing) return prev;
      const cw = gridRef.current?.clientWidth || gridWidth || 1000;
      const virtualW = Math.max(320, cw + CARD_GAP);
      const defaultW = meta
        ? clamp(Math.round((meta.defaultWidthPct / 100) * virtualW - CARD_GAP), 220, cw)
        : existing.w;
      const defaultH = meta?.defaultHeight ?? existing.h;
      return {
        ...prev,
        [target.id]: {
          ...existing,
          w: defaultW,
          h: defaultH,
        },
      };
    });

    if (target.type === 'study_matrix') {
      setMatrixYear(currentYear);
    }

    if (!target.isolated) {
      if (target.type === 'tasks') {
        if (onReorderTasks) {
          onReorderTasks([]);
        } else {
          tasks.forEach((t) => onDeleteTask(t.id));
        }
      } else if (target.type === 'planner') {
        if (onReorderPlanners) {
          onReorderPlanners([]);
        } else {
          planners.forEach((p) => onDeletePlanner(p.id));
        }
      } else if (target.type === 'syllabus') {
        setSyllabusCourses([]);
      } else if (target.type === 'exam_schedule') {
        setExamSchedules([]);
      } else if (target.type === 'timetable') {
        setTimetableSlots([]);
        const defaultLunch = { startTime: '13:10', endTime: '13:15', enabled: true };
        try {
          localStorage.setItem('aether_timetable_lunch_window_v1', JSON.stringify(defaultLunch));
        } catch {
          // ignore storage restrictions
        }
        window.dispatchEvent(
          new CustomEvent('aether-timetable-lunch-window-changed', { detail: defaultLunch })
        );
        setStoredTimetablePauseState({});
      } else if (target.type === 'calendar') {
        setLocalCalendarEvents([]);
      } else if (target.type === 'scratchpad') {
        setScratchpadNotes([]);
      } else if (target.type === 'board') {
        setBoardState(createDefaultBoardState());
      }
    }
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

  const handleToggleCardNotifications = (cardId: string) => {
    setCards((prev) =>
      prev.map((c) => {
        if (c.id !== cardId || (c.type !== 'timetable' && c.type !== 'calendar')) {
          return c;
        }
        const currentlyEnabled = c.notificationsEnabled !== false;
        return { ...c, notificationsEnabled: !currentlyEnabled };
      })
    );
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

  const cardHandlersRef = useRef<CardContentHandlers>(null!);
  cardHandlersRef.current = {
    updateIsolatedCard,
    handleOpenEditTitle,
    handleToggleCardPin,
    handleToggleCardNotifications,
    getCardDisplayTitle,
    setMatrixYear,
    setMatrixYearMenuOpen,
    setScratchpadNotes,
    setBoardState,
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
    setSyllabusCourses,
    setExamSchedules,
    setTimetableSlots,
    setLocalCalendarEvents,
  };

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
            transition={{ duration: lowEndMode ? 0.22 : 0.42, ease: [0.22, 1, 0.36, 1] }}
            aria-hidden="true"
            className="fixed inset-0 z-[210] pointer-events-auto overflow-hidden touch-pan-y"
            style={{
              background: `radial-gradient(ellipse 75% 58% at 50% 42%, ${activePalette.primary}14 0%, rgba(3, 6, 14, ${lowEndMode ? '0.94' : '0.90'}) 48%, rgba(1, 2, 6, 0.97) 100%)`,
              ...(lowEndMode
                ? {}
                : {
                    backdropFilter: 'blur(12px) saturate(0.7) brightness(0.42)',
                    WebkitBackdropFilter: 'blur(12px) saturate(0.7) brightness(0.42)',
                  }),
            }}
          >
            {/* Deep perspective floor grid for Z-axis spatial depth */}
            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.97 }}
              transition={{ duration: lowEndMode ? 0.22 : 0.46, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-x-[-20%] bottom-[-10%] h-[62vh] pointer-events-none"
            >
              <div
                className="w-full h-full"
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
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Welcome & Metaverse Edit Control */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5 md:gap-4">
        <div className="pr-28 md:pr-0 min-w-0">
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
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <h1
              className={`text-2xl md:text-4xl font-extrabold tracking-tight ${
                darkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              Dashboard
            </h1>

            {/* Read-Only Daily Astronomical Moon & Greyed-Out Stylish Cycle Title (synced with Eclipse Agent) */}
            <div
              title={`${eclipseCycle.name} — ${eclipseCycle.description}`}
              aria-label={`Lunar cycle: ${eclipseCycle.name}`}
              className="inline-flex items-center gap-2.5 py-0.5 select-none"
            >
              <span
                className="relative rounded-full flex items-center justify-center shrink-0 transition-all duration-500 border"
                style={{
                  width: `${dashboardMoonSizePx + 10}px`,
                  height: `${dashboardMoonSizePx + 10}px`,
                  background:
                    festivalTheme === 'weekend'
                      ? 'radial-gradient(circle at 35% 35%, #0b2e1b, #04120a)'
                      : darkMode
                      ? 'radial-gradient(circle at 35% 35%, #161b29, #070910)'
                      : 'radial-gradient(circle at 35% 35%, #1e2436, #0b0f18)',
                  borderColor:
                    festivalTheme === 'weekend'
                      ? 'rgba(74, 222, 128, 0.72)'
                      : `${eclipseCycle.rimColor}45`,
                  boxShadow:
                    festivalTheme === 'weekend'
                      ? '0 0 18px -1px rgba(74, 222, 128, 0.72), 0 0 8px rgba(34, 197, 94, 0.45)'
                      : isOnline
                      ? `0 0 14px -3px ${eclipseCycle.rimColor}45`
                      : 'none',
                }}
              >
                <EclipseMoonIcon
                  size={dashboardMoonSizePx}
                  cycleId={eclipseCycle.id}
                  festivalTheme={festivalTheme}
                  dimmed={!isOnline}
                />
              </span>
              <span
                style={{ fontFamily: "var(--font-serif, 'Cormorant Garamond', 'Noto Serif', 'Liberation Serif', Georgia, serif)" }}
                className={`text-lg md:text-[22px] font-semibold italic tracking-[0.04em] leading-none ${
                  darkMode ? 'text-slate-400/75' : 'text-slate-500/80'
                }`}
              >
                {eclipseCycle.name}
              </span>
            </div>
          </div>
        </div>

        {/* Icon-Only Toolbar Controls: Lock -> AI Sort -> Presets -> Metaverse (hover reveals name) */}
        <div className="flex items-center gap-2 shrink-0 self-start md:self-auto">
          {/* 1. Lock Cards */}
          <LiquidGlassTooltip
            title={isCardsLocked ? 'Unlock' : 'Lock'}
            meta={isCardsLocked ? 'Locked' : undefined}
            darkMode={darkMode}
            accentColor={activePalette.primary}
            isActive={isCardsLocked}
            side="bottom"
          >
            <motion.button
              type="button"
              onClick={toggleCardsLocked}
              aria-pressed={isCardsLocked}
              aria-label={isCardsLocked ? 'Unlock dashboard cards' : 'Lock dashboard cards'}
              whileHover={{ scale: 1.07, y: -1 }}
              whileTap={{ scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
              className={`relative w-[34px] h-[34px] md:w-[42px] md:h-[42px] rounded-xl inline-flex items-center justify-center overflow-hidden border shrink-0 transition-[background,border-color,box-shadow] duration-300 cursor-pointer focus:outline-none ${
                isCardsLocked
                  ? 'text-white'
                  : `liquid-glass shadow-inner ${
                      darkMode
                        ? 'bg-slate-950/20 border-white/10 text-slate-100 hover:bg-slate-900/40'
                        : 'bg-white/90 border-slate-300 text-slate-900 hover:bg-white'
                    }`
              }`}
              style={
                isCardsLocked
                  ? {
                      background: `linear-gradient(135deg, color-mix(in srgb, ${activePalette.primary} 34%, rgba(8, 12, 24, 0.94)), color-mix(in srgb, ${activePalette.accent} 28%, rgba(8, 12, 24, 0.96)))`,
                      borderColor: activePalette.primary,
                      boxShadow: `0 0 22px ${activePalette.primary}55, inset 0 1px 0 rgba(255, 255, 255, 0.35)`,
                    }
                  : {
                      borderColor: `${activePalette.primary}45`,
                      boxShadow: `0 6px 20px -8px ${activePalette.primary}35`,
                    }
              }
            >
              {/* Kinetic pulse ring on state toggle */}
              <motion.span
                key={isCardsLocked ? 'pulse-locked' : 'pulse-unlocked'}
                aria-hidden="true"
                initial={{ scale: 0.4, opacity: 0.85 }}
                animate={{ scale: 1.75, opacity: 0 }}
                transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-none absolute inset-1 rounded-lg border"
                style={{ borderColor: activePalette.primary }}
              />

              {/* Diagonal light sweep when locking */}
              <motion.span
                key={isCardsLocked ? 'sweep-locked' : 'sweep-unlocked'}
                aria-hidden="true"
                initial={{ x: '-130%', opacity: 0.7 }}
                animate={{ x: '150%', opacity: 0 }}
                transition={{ duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12"
                style={{
                  background: `linear-gradient(90deg, transparent, ${activePalette.primary}55, transparent)`,
                }}
              />

              {/* Mechanical Animated Padlock SVG */}
              <motion.svg
                data-ui-icon="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.15"
                strokeLinecap="round"
                strokeLinejoin="round"
                overflow="visible"
                className="relative z-10 w-4 h-4 md:w-[18px] md:h-[18px]"
                animate={
                  isCardsLocked
                    ? {
                        y: [0, -1.5, 1.5, 0],
                        rotate: [0, -9, 5, 0],
                        scale: [1, 1.15, 0.94, 1],
                      }
                    : {
                        y: 0,
                        rotate: [0, 8, -4, 0],
                        scale: [1, 1.08, 1],
                      }
                }
                transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  color: isCardsLocked ? '#ffffff' : activePalette.primary,
                  filter: isCardsLocked ? `drop-shadow(0 0 8px ${activePalette.primary})` : undefined,
                }}
              >
                <motion.path
                  d="M7.5 11V7.5a4.5 4.5 0 0 1 9 0V11"
                  initial={false}
                  animate={
                    isCardsLocked
                      ? { rotate: 0, y: 0 }
                      : { rotate: 26, y: -1.6 }
                  }
                  transition={{ type: 'spring', stiffness: 480, damping: 20 }}
                  style={{ transformOrigin: '16.5px 11px' }}
                />
                <rect x="4" y="11" width="16" height="10" rx="2.5" />
                <motion.circle
                  cx="12"
                  cy="16"
                  r="1.15"
                  fill="currentColor"
                  stroke="none"
                  animate={{
                    scale: isCardsLocked ? 1.2 : 0.75,
                    opacity: isCardsLocked ? 1 : 0.55,
                  }}
                  transition={{ duration: 0.2 }}
                />
              </motion.svg>
            </motion.button>
          </LiquidGlassTooltip>

          {/* 2. AI Sort */}
          <LiquidGlassTooltip
            title="AI Sort"
            meta={isCardsLocked ? 'Unlock to sort' : isAiSorting ? 'Sorting...' : undefined}
            darkMode={darkMode}
            accentColor={activePalette.primary}
            isActive={isAiSorting}
            side="bottom"
          >
            <motion.button
              type="button"
              disabled={isCardsLocked || isMetaverseEdit || isAiSorting}
              onClick={() => void handleAiSortDashboard()}
              onMouseEnter={() => setIsAiSortHovered(true)}
              onMouseLeave={() => setIsAiSortHovered(false)}
              aria-label="AI Sort Dashboard"
              whileHover={isCardsLocked || isMetaverseEdit ? undefined : { scale: 1.07, y: -1 }}
              whileTap={isCardsLocked || isMetaverseEdit ? undefined : { scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
              className={`relative w-[34px] h-[34px] md:w-[42px] md:h-[42px] rounded-xl inline-flex items-center justify-center overflow-hidden border shrink-0 transition-[background,border-color,box-shadow] duration-300 focus:outline-none ${
                isCardsLocked || isMetaverseEdit
                  ? 'opacity-45 cursor-not-allowed liquid-glass'
                  : isAiSorting
                  ? 'text-white cursor-wait'
                  : `liquid-glass shadow-inner cursor-pointer ${
                      darkMode
                        ? 'bg-slate-950/20 border-white/10 text-slate-100 hover:bg-slate-900/40'
                        : 'bg-white/90 border-slate-300 text-slate-900 hover:bg-white'
                    }`
              }`}
              style={
                isAiSorting
                  ? {
                      background: `linear-gradient(135deg, color-mix(in srgb, ${activePalette.primary} 32%, rgba(8, 12, 24, 0.94)), color-mix(in srgb, ${activePalette.accent} 28%, rgba(8, 12, 24, 0.96)))`,
                      borderColor: activePalette.primary,
                      boxShadow: `0 0 22px ${activePalette.primary}55, inset 0 1px 0 rgba(255, 255, 255, 0.35)`,
                    }
                  : {
                      borderColor: `${activePalette.primary}45`,
                      boxShadow: `0 6px 20px -8px ${activePalette.primary}35`,
                    }
              }
            >
              {/* Completion pulse ring & sweep after sorting */}
              {aiSortPulseCount > 0 && (
                <>
                  <motion.span
                    key={`aisort-ring-${aiSortPulseCount}`}
                    aria-hidden="true"
                    initial={{ scale: 0.45, opacity: 0.85 }}
                    animate={{ scale: 1.8, opacity: 0 }}
                    transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
                    className="pointer-events-none absolute inset-1 rounded-lg border"
                    style={{ borderColor: activePalette.primary }}
                  />
                  <motion.span
                    key={`aisort-sweep-${aiSortPulseCount}`}
                    aria-hidden="true"
                    initial={{ x: '-130%', opacity: 0.75 }}
                    animate={{ x: '150%', opacity: 0 }}
                    transition={{ duration: 0.56, ease: [0.16, 1, 0.3, 1] }}
                    className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12"
                    style={{
                      background: `linear-gradient(90deg, transparent, ${activePalette.primary}60, transparent)`,
                    }}
                  />
                </>
              )}

              {/* Animated Staggered-Bars + Celestial Sparkle SVG */}
              <motion.svg
                data-ui-icon="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                overflow="visible"
                className="relative z-10 w-4 h-4 md:w-[18px] md:h-[18px]"
                animate={
                  isAiSorting
                    ? { scale: [1, 1.12, 0.96, 1], rotate: [0, -8, 8, 0] }
                    : isAiSortHovered
                    ? { scale: 1.05 }
                    : { scale: 1, rotate: 0 }
                }
                transition={
                  isAiSorting
                    ? { duration: 0.85, repeat: Infinity, ease: 'easeInOut' }
                    : { type: 'spring', stiffness: 460, damping: 24 }
                }
                style={{
                  color: isAiSorting ? '#ffffff' : activePalette.primary,
                  filter: isAiSorting ? `drop-shadow(0 0 8px ${activePalette.primary})` : undefined,
                }}
              >
                <motion.line
                  x1="3"
                  y1="7"
                  x2="13"
                  y2="7"
                  animate={isAiSortHovered || isAiSorting ? { x2: 11, y1: 6.5, y2: 6.5 } : { x2: 13, y1: 7, y2: 7 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                />
                <motion.line
                  x1="3"
                  y1="12"
                  x2="10"
                  y2="12"
                  animate={isAiSortHovered || isAiSorting ? { x2: 14 } : { x2: 10 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                />
                <motion.line
                  x1="3"
                  y1="17"
                  x2="14"
                  y2="17"
                  animate={isAiSortHovered || isAiSorting ? { x2: 9, y1: 17.5, y2: 17.5 } : { x2: 14, y1: 17, y2: 17 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                />
                {/* Celestial 4-point Sparkle */}
                <motion.path
                  d="M18 5L19.1 8.4L22.5 9.5L19.1 10.6L18 14L16.9 10.6L13.5 9.5L16.9 8.4Z"
                  fill="currentColor"
                  stroke="none"
                  style={{ transformOrigin: '18px 9.5px' }}
                  animate={
                    isAiSorting
                      ? { rotate: 360, scale: [1, 1.22, 1] }
                      : isAiSortHovered
                      ? { rotate: 45, scale: 1.15 }
                      : { rotate: 0, scale: 1 }
                  }
                  transition={
                    isAiSorting
                      ? { rotate: { duration: 1.1, repeat: Infinity, ease: 'linear' }, scale: { duration: 0.7, repeat: Infinity } }
                      : { type: 'spring', stiffness: 360, damping: 20 }
                  }
                />
              </motion.svg>
            </motion.button>
          </LiquidGlassTooltip>

          {/* 3. Presets */}
          <LiquidGlassTooltip
            title="Presets"
            meta={isCardsLocked ? 'Unlock to switch' : undefined}
            darkMode={darkMode}
            accentColor={activePalette.primary}
            isActive={showAddCardModal && addCardModalTab === 'presets'}
            side="bottom"
          >
            <motion.button
              type="button"
              disabled={isCardsLocked || isMetaverseEdit}
              onClick={() => {
                setAddCardModalTab('presets');
                setShowAddCardModal(true);
              }}
              onMouseEnter={() => setIsPresetsHovered(true)}
              onMouseLeave={() => setIsPresetsHovered(false)}
              aria-label="Dashboard Presets"
              whileHover={isCardsLocked || isMetaverseEdit ? undefined : { scale: 1.07, y: -1 }}
              whileTap={isCardsLocked || isMetaverseEdit ? undefined : { scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
              className={`relative w-[34px] h-[34px] md:w-[42px] md:h-[42px] rounded-xl inline-flex items-center justify-center overflow-hidden border shrink-0 transition-[background,border-color,box-shadow] duration-300 focus:outline-none ${
                isCardsLocked || isMetaverseEdit
                  ? 'opacity-45 cursor-not-allowed liquid-glass'
                  : `liquid-glass shadow-inner cursor-pointer ${
                      darkMode
                        ? 'bg-slate-950/20 border-white/10 text-slate-100 hover:bg-slate-900/40'
                        : 'bg-white/90 border-slate-300 text-slate-900 hover:bg-white'
                    }`
              }`}
              style={{
                borderColor: `${activePalette.primary}45`,
                boxShadow: `0 6px 20px -8px ${activePalette.primary}35`,
              }}
            >
              {/* Subtle shimmer sweep on hover */}
              {isPresetsHovered && !isCardsLocked && !isMetaverseEdit && (
                <motion.span
                  aria-hidden="true"
                  initial={{ x: '-130%', opacity: 0.55 }}
                  animate={{ x: '150%', opacity: 0 }}
                  transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                  className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12"
                  style={{
                    background: `linear-gradient(90deg, transparent, ${activePalette.primary}45, transparent)`,
                  }}
                />
              )}

              {/* Morphing Bento 4-Tile SVG */}
              <svg
                data-ui-icon="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="relative z-10 w-4 h-4 md:w-[18px] md:h-[18px]"
                style={{ color: activePalette.primary }}
              >
                <motion.rect
                  x="3"
                  y="3"
                  rx="2"
                  initial={false}
                  animate={{
                    width: isPresetsHovered ? 10 : 7,
                    height: isPresetsHovered ? 7 : 8,
                  }}
                  transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                />
                <motion.rect
                  y="3"
                  rx="2"
                  initial={false}
                  animate={{
                    x: isPresetsHovered ? 16 : 14,
                    width: isPresetsHovered ? 5 : 7,
                    height: isPresetsHovered ? 10 : 7,
                  }}
                  transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                />
                <motion.rect
                  x="3"
                  rx="2"
                  initial={false}
                  animate={{
                    y: isPresetsHovered ? 13 : 14,
                    width: isPresetsHovered ? 6 : 7,
                    height: isPresetsHovered ? 8 : 7,
                  }}
                  transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                />
                <motion.rect
                  rx="2"
                  initial={false}
                  animate={{
                    x: isPresetsHovered ? 12 : 14,
                    y: isPresetsHovered ? 16 : 14,
                    width: isPresetsHovered ? 9 : 7,
                    height: isPresetsHovered ? 5 : 7,
                  }}
                  transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                />
              </svg>
            </motion.button>
          </LiquidGlassTooltip>

          {/* 4. Metaverse Freeform Edit Button */}
          <LiquidGlassTooltip
            title={isMetaverseEdit ? 'Exit Metaverse' : 'Metaverse'}
            meta={isCardsLocked ? 'Unlock to edit' : undefined}
            darkMode={darkMode}
            accentColor={activePalette.primary}
            isActive={isMetaverseEdit}
            side="bottom"
            className="relative inline-flex items-center justify-center shrink-0"
          >
            <motion.button
              type="button"
              disabled={isCardsLocked}
              onClick={toggleMetaverseEdit}
              onMouseEnter={() => setIsMetaverseHovered(true)}
              onMouseLeave={() => setIsMetaverseHovered(false)}
              aria-pressed={isMetaverseEdit}
              aria-label={isMetaverseEdit ? 'Exit Metaverse mode' : 'Enter Metaverse mode'}
              whileHover={isCardsLocked ? undefined : { scale: 1.07, y: -1 }}
              whileTap={isCardsLocked ? undefined : { scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
              className={`relative w-[34px] h-[34px] md:w-[42px] md:h-[42px] rounded-xl inline-flex items-center justify-center overflow-hidden border shrink-0 transition-[background,border-color,box-shadow] duration-300 focus:outline-none ${
                isCardsLocked
                  ? 'opacity-45 cursor-not-allowed liquid-glass'
                  : isMetaverseEdit
                  ? 'z-[220] text-white cursor-pointer'
                  : `liquid-glass shadow-inner cursor-pointer ${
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
              {/* Kinetic pulse & light sweep on Metaverse state switch */}
              <motion.span
                key={isMetaverseEdit ? 'meta-pulse-on' : 'meta-pulse-off'}
                aria-hidden="true"
                initial={{ scale: 0.4, opacity: 0.85 }}
                animate={{ scale: 1.75, opacity: 0 }}
                transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-none absolute inset-1 rounded-lg border"
                style={{ borderColor: activePalette.primary }}
              />
              <motion.span
                key={isMetaverseEdit ? 'meta-sweep-on' : 'meta-sweep-off'}
                aria-hidden="true"
                initial={{ x: '-130%', opacity: 0.7 }}
                animate={{ x: '150%', opacity: 0 }}
                transition={{ duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12"
                style={{
                  background: `linear-gradient(90deg, transparent, ${activePalette.primary}55, transparent)`,
                }}
              />

              <motion.div
                className="relative z-10 flex items-center justify-center"
                animate={
                  isMetaverseEdit
                    ? { scale: 1.12, rotate: 14 }
                    : isMetaverseHovered
                    ? { scale: 1.08, rotate: -10 }
                    : { scale: 1, rotate: 0 }
                }
                transition={{ type: 'spring', stiffness: 420, damping: 22 }}
              >
                <Box
                  className="w-4 h-4 md:w-[18px] md:h-[18px] shrink-0"
                  style={{
                    color: isMetaverseEdit ? '#ffffff' : activePalette.primary,
                    filter: isMetaverseEdit ? `drop-shadow(0 0 8px ${activePalette.primary})` : undefined,
                  }}
                />
              </motion.div>
            </motion.button>
          </LiquidGlassTooltip>
        </div>
      </div>

      {/* Modular Resizable & Drag-Reorderable Cards Grid (Row-Stable 12-Col Grid in Normal Mode / Freeform in Metaverse Edit) */}
      <div
        ref={gridRef}
        style={
          isMetaverseEdit
            ? { height: `${metaverseTotalHeight}px`, perspective: '1400px' }
            : packedLayout
            ? { height: `${packedLayout.totalHeight}px` }
            : undefined
        }
        className={`relative w-full dashboard-grid-layout ${
          isMetaverseEdit
            ? 'z-[220] transition-[height] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
            : packedLayout
            ? 'transition-[height] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
            : 'flex flex-col gap-3.5 md:gap-6'
        }`}
      >
        {/* Subtle 12-Column Alignment Guides (visible ONLY while actively resizing or dragging on desktop) */}
        {isDesktopGrid && (resizingCardId !== null || draggingCardId !== null || activeFreeDragId !== null) && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 grid grid-cols-12 gap-6"
          >
            {Array.from({ length: GRID_COLS }).map((_, colIdx) => (
              <div
                key={colIdx}
                className="h-full rounded-xl border border-dashed transition-opacity duration-200"
                style={{
                  borderColor: darkMode
                    ? `${activePalette.primary}1c`
                    : `${activePalette.primary}26`,
                  backgroundColor: darkMode
                    ? `${activePalette.primary}05`
                    : `${activePalette.primary}06`,
                }}
              />
            ))}
          </div>
        )}

        {/* Crisp Drop Destination Silhouette while dragging a card in Normal Mode */}
        {!isMetaverseEdit && normalDragVisual && packedLayout && (() => {
          const targetRect = packedLayout.rects.find((r) => r?.card.id === normalDragVisual.cardId);
          if (!targetRect) return null;
          return (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute rounded-2xl border-2 border-dashed transition-[left,top,width,height] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] z-10"
              style={{
                left: `${targetRect.x}px`,
                top: `${targetRect.y}px`,
                width: `${targetRect.cardW}px`,
                height: `${targetRect.h}px`,
                borderColor: `${activePalette.primary}75`,
                backgroundColor: `${activePalette.primary}10`,
                boxShadow: `inset 0 0 24px ${activePalette.primary}14`,
              }}
            />
          );
        })()}

        <AnimatePresence initial={false}>
          {cards.map((card, idx) => {
            if (isMobileViewport && card.type === 'study_matrix') {
              return null;
            }
            const rect = !isMetaverseEdit ? packedLayout?.rects[idx] : undefined;
            const freeRect = isMetaverseEdit ? freeLayoutMap[card.id] : undefined;
            const widthPct = getCardWidthPct(card);
            const isPinned = isCardPinned(card);
            const isNormalDragging = !isMetaverseEdit && normalDragVisual?.cardId === card.id;
            const isDragging = draggingCardId === card.id || activeFreeDragId === card.id;
            const isResizing = resizingCardId === card.id;
            const isAnyResizing = resizingCardId !== null;
            const isActiveFreeAction = activeFreeDragId === card.id || (isMetaverseEdit && isResizing);
            const displayHeight = freeRect
              ? freeRect.h
              : isNormalDragging && normalDragVisual
              ? normalDragVisual.h
              : rect
              ? rect.h
              : isMobileViewport
              ? getMobileCardHeight(card)
              : card.height;
            const cardZIndex = isMetaverseEdit
              ? freeZOrder[card.id] ?? idx + 1
              : isNormalDragging
              ? 70
              : isResizing
              ? 40
              : undefined;

            const positionedStyle: React.CSSProperties = freeRect
              ? {
                  position: 'absolute',
                  left: `${freeRect.x}px`,
                  top: `${freeRect.y}px`,
                  width: `${freeRect.w}px`,
                  height: `${freeRect.h}px`,
                  zIndex: isActiveFreeAction ? topZCounterRef.current + 10 : cardZIndex,
                }
              : isNormalDragging && normalDragVisual && rect
              ? {
                  position: 'absolute',
                  left: `${normalDragVisual.x}px`,
                  top: `${normalDragVisual.y}px`,
                  width: `${normalDragVisual.w}px`,
                  height: `${normalDragVisual.h}px`,
                  zIndex: 70,
                }
              : rect
              ? {
                  position: 'absolute',
                  left: `${rect.x}px`,
                  top: `${rect.y}px`,
                  width: `${rect.cardW}px`,
                  height: `${rect.h}px`,
                  zIndex: cardZIndex,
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
                  ...(isNormalDragging
                    ? {
                        borderColor: activePalette.primary,
                        boxShadow: `0 28px 64px -12px rgba(0, 0, 0, 0.52), 0 0 28px -6px ${activePalette.primary}45`,
                        transform: 'scale(1.012)',
                      }
                    : isResizing
                    ? {
                        borderColor: `${activePalette.primary}90`,
                        boxShadow: `0 20px 48px -12px rgba(0, 0, 0, 0.42), 0 0 20px -4px ${activePalette.primary}35`,
                      }
                    : {}),
                };

            return (
              <motion.div
                key={card.id}
                data-dashboard-card="true"
                data-card-id={card.id}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                }}
                exit={{
                  opacity: 0,
                  scale: 0.94,
                }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                onContextMenu={(e) => {
                  if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) {
                    return;
                  }
                  e.preventDefault();
                  e.stopPropagation();
                  setConfirmFactoryReset(false);
                  setCardPendingDelete(card);
                }}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement | null)?.closest?.('[data-subcard-drag]')) {
                    return;
                  }
                  if (!isCardsLocked && isMetaverseEdit && !isPinned) {
                    startFreeDrag(e, card);
                  } else if (!isCardsLocked && !isMetaverseEdit && !isPinned) {
                    startNormalCardDrag(e, card);
                  }
                }}
                style={positionedStyle}
                className={
                  isMetaverseEdit
                    ? `${
                        isPinned || isCardsLocked
                          ? 'cursor-default'
                          : activeFreeDragId === card.id || isResizing
                          ? 'cursor-grabbing touch-none'
                          : 'cursor-grab touch-none'
                      } ${
                        activeFreeDragId === card.id || isResizing
                          ? ''
                          : 'transition-[left,top,width,height] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
                      }`
                    : rect
                    ? isNormalDragging
                      ? 'cursor-grabbing touch-none'
                      : isAnyResizing
                      ? 'transition-[left,top,width,height] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]'
                      : draggingCardId !== null
                      ? 'transition-[left,top,width,height] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]'
                      : 'transition-[left,top,width,height] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
                    : 'w-full shrink-0'
                }
              >
                <div data-card-mover="true" className="w-full h-full">
                  <div
                    style={depthVisualStyle}
                    className={`w-full group/card relative liquid-glass perf-contain-panel dashboard-card-cq rounded-2xl p-3 md:p-6 shadow-xl flex flex-col overflow-hidden ${
                      isResizing || isDragging
                        ? 'transition-[border-color] duration-100 select-none no-tilt'
                        : 'transition-[border-color,box-shadow,background,transform] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
                    }`}
                  >
                  {/* Quiet top-center drag affordance on hover for unlocked, unpinned cards */}
                  {!isPinned && !isCardsLocked && !isMobileViewport && (
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 z-20 flex items-center justify-center transition-opacity duration-150 ${
                        isDragging
                          ? 'opacity-90'
                          : isMetaverseEdit
                          ? 'opacity-50 group-hover/card:opacity-85'
                          : 'opacity-0 group-hover/card:opacity-45'
                      }`}
                    >
                      <GripHorizontal
                        className="w-4 h-3.5"
                        style={{ color: isDragging ? activePalette.primary : undefined }}
                      />
                    </div>
                  )}

                  {/* Crisp Live Dimension Readout (shown ONLY while actively resizing this card) */}
                  {isResizing && activeResizeHud?.cardId === card.id && (
                    <div
                      aria-live="polite"
                      className={`pointer-events-none absolute top-2.5 right-3 z-40 px-2 py-0.5 rounded-lg border text-[10px] font-mono font-semibold tabular-nums backdrop-blur-md shadow-sm ${
                        darkMode
                          ? 'bg-slate-950/88 border-white/15 text-slate-100'
                          : 'bg-white/92 border-slate-300 text-slate-900'
                      }`}
                      style={{ borderColor: `${activePalette.primary}65` }}
                    >
                      <span style={{ color: activePalette.primary }}>
                        {activeResizeHud.cols}/{GRID_COLS} cols
                      </span>
                      <span className="opacity-50 mx-1">·</span>
                      <span>{activeResizeHud.height}px</span>
                    </div>
                  )}

                  {/* All 4 Corner Resize Hitzones (desktop Always-On when unlocked/unpinned; mobile ONLY in Metaverse Edit Mode) */}
                  {(!isMobileViewport || isMetaverseEdit) && !isPinned && !isCardsLocked && (
                    <>
                      <div
                        data-resize-corner="true"
                        data-lenis-prevent-touch="true"
                        onPointerDown={(e) => startResize(e, card, 'nw')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/corner absolute top-0 left-0 w-10 h-10 md:w-5 md:h-5 z-30 cursor-nwse-resize touch-none flex items-start justify-start p-1.5 md:p-1"
                        title="Drag corner to resize"
                      >
                        <span
                          className={`w-2.5 h-2.5 md:w-2.5 md:h-2.5 border-t-2 border-l-2 rounded-tl transition-opacity duration-150 ${
                            isMetaverseEdit
                              ? 'opacity-55 group-hover/card:opacity-90'
                              : 'opacity-40 md:opacity-0 md:group-hover/card:opacity-45 md:group-hover/corner:opacity-100'
                          }`}
                          style={{ borderColor: activePalette.primary }}
                        />
                      </div>
                      <div
                        data-resize-corner="true"
                        data-lenis-prevent-touch="true"
                        onPointerDown={(e) => startResize(e, card, 'ne')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/corner absolute top-0 right-0 w-10 h-10 md:w-5 md:h-5 z-30 cursor-nesw-resize touch-none flex items-start justify-end p-1.5 md:p-1"
                        title="Drag corner to resize"
                      >
                        <span
                          className={`w-2.5 h-2.5 md:w-2.5 md:h-2.5 border-t-2 border-r-2 rounded-tr transition-opacity duration-150 ${
                            isMetaverseEdit
                              ? 'opacity-55 group-hover/card:opacity-90'
                              : 'opacity-40 md:opacity-0 md:group-hover/card:opacity-45 md:group-hover/corner:opacity-100'
                          }`}
                          style={{ borderColor: activePalette.primary }}
                        />
                      </div>
                      <div
                        data-resize-corner="true"
                        data-lenis-prevent-touch="true"
                        onPointerDown={(e) => startResize(e, card, 'sw')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/corner absolute bottom-0 left-0 w-10 h-10 md:w-5 md:h-5 z-30 cursor-nesw-resize touch-none flex items-end justify-start p-1.5 md:p-1"
                        title="Drag corner to resize"
                      >
                        <span
                          className={`w-2.5 h-2.5 md:w-2.5 md:h-2.5 border-b-2 border-l-2 rounded-bl transition-opacity duration-150 ${
                            isMetaverseEdit
                              ? 'opacity-55 group-hover/card:opacity-90'
                              : 'opacity-40 md:opacity-0 md:group-hover/card:opacity-45 md:group-hover/corner:opacity-100'
                          }`}
                          style={{ borderColor: activePalette.primary }}
                        />
                      </div>
                      <div
                        data-resize-corner="true"
                        data-lenis-prevent-touch="true"
                        onPointerDown={(e) => startResize(e, card, 'se')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/corner absolute bottom-0 right-0 w-10 h-10 md:w-5 md:h-5 z-30 cursor-nwse-resize touch-none flex items-end justify-end p-1.5 md:p-1"
                        title="Drag corner to resize"
                      >
                        <span
                          className={`w-2.5 h-2.5 md:w-2.5 md:h-2.5 border-b-2 border-r-2 rounded-br transition-opacity duration-150 ${
                            isMetaverseEdit
                              ? 'opacity-55 group-hover/card:opacity-90'
                              : 'opacity-40 md:opacity-0 md:group-hover/card:opacity-45 md:group-hover/corner:opacity-100'
                          }`}
                          style={{ borderColor: activePalette.primary }}
                        />
                      </div>
                    </>
                  )}


                  {/* All 4 Edge Resize Handles (available on desktop in BOTH Normal Mode & Metaverse Mode, plus Metaverse mobile) */}
                  {(!isMobileViewport || isMetaverseEdit) && !isPinned && !isCardsLocked && (
                    <>
                      <div
                        data-resize-edge="true"
                        data-lenis-prevent-touch="true"
                        onPointerDown={(e) => startResize(e, card, 'n')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/edge absolute top-0 left-10 right-10 md:left-6 md:right-6 h-5 md:h-2.5 z-30 cursor-ns-resize touch-none flex items-start justify-center"
                        title="Drag top edge vertically"
                      >
                        <span
                          className={`mt-1 md:mt-0.5 w-10 h-1 rounded-full transition-opacity duration-150 ${
                            isResizing && activeResizeHud?.direction === 'n'
                              ? 'opacity-100'
                              : isMetaverseEdit
                              ? 'opacity-45 md:opacity-0 md:group-hover/card:opacity-65 md:group-hover/edge:opacity-100'
                              : 'opacity-0 md:group-hover/card:opacity-35 md:group-hover/edge:opacity-100'
                          }`}
                          style={{ backgroundColor: activePalette.primary }}
                        />
                      </div>
                      <div
                        data-resize-edge="true"
                        data-lenis-prevent-touch="true"
                        onPointerDown={(e) => startResize(e, card, 's')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/edge absolute bottom-0 left-10 right-10 md:left-6 md:right-6 h-5 md:h-2.5 z-30 cursor-ns-resize touch-none flex items-end justify-center"
                        title="Drag bottom edge vertically"
                      >
                        <span
                          className={`mb-1 md:mb-0.5 w-10 h-1 rounded-full transition-opacity duration-150 ${
                            isResizing && activeResizeHud?.direction === 's'
                              ? 'opacity-100'
                              : isMetaverseEdit
                              ? 'opacity-45 md:opacity-0 md:group-hover/card:opacity-65 md:group-hover/edge:opacity-100'
                              : 'opacity-0 md:group-hover/card:opacity-40 md:group-hover/edge:opacity-100'
                          }`}
                          style={{ backgroundColor: activePalette.primary }}
                        />
                      </div>
                      <div
                        data-resize-edge="true"
                        data-lenis-prevent-touch="true"
                        onPointerDown={(e) => startResize(e, card, 'w')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/edge absolute left-0 top-10 bottom-10 md:top-6 md:bottom-6 w-5 md:w-3 z-30 cursor-ew-resize touch-none flex items-center justify-start"
                        title="Drag left edge horizontally (push against wall to keep extending)"
                      >
                        <span
                          className={`ml-1 md:ml-0.5 h-10 w-1 rounded-full transition-opacity duration-150 ${
                            isResizing && activeResizeHud?.direction === 'w'
                              ? 'opacity-100'
                              : isMetaverseEdit
                              ? 'opacity-45 md:opacity-0 md:group-hover/card:opacity-65 md:group-hover/edge:opacity-100'
                              : 'opacity-0 md:group-hover/card:opacity-40 md:group-hover/edge:opacity-100'
                          }`}
                          style={{ backgroundColor: activePalette.primary }}
                        />
                      </div>
                      <div
                        data-resize-edge="true"
                        data-lenis-prevent-touch="true"
                        onPointerDown={(e) => startResize(e, card, 'e')}
                        onTouchStart={(e) => e.stopPropagation()}
                        className="group/edge absolute right-0 top-10 bottom-10 md:top-6 md:bottom-6 w-5 md:w-3 z-30 cursor-ew-resize touch-none flex items-center justify-end"
                        title="Drag right edge horizontally (push against wall to keep extending)"
                      >
                        <span
                          className={`mr-1 md:mr-0.5 h-10 w-1 rounded-full transition-opacity duration-150 ${
                            isResizing && activeResizeHud?.direction === 'e'
                              ? 'opacity-100'
                              : isMetaverseEdit
                              ? 'opacity-45 md:opacity-0 md:group-hover/card:opacity-65 md:group-hover/edge:opacity-100'
                              : 'opacity-0 md:group-hover/card:opacity-40 md:group-hover/edge:opacity-100'
                          }`}
                          style={{ backgroundColor: activePalette.primary }}
                        />
                      </div>
                    </>
                  )}

                  <MemoizedDashboardCardContent
                    card={card}
                    isPinned={isPinned}
                    darkMode={darkMode}
                    activePalette={activePalette}
                    matrixYear={card.type === 'study_matrix' ? matrixYear : 0}
                    matrixYearMenuOpen={card.type === 'study_matrix' ? matrixYearMenuOpen : false}
                    matrixAvailableYears={
                      card.type === 'study_matrix' ? matrixAvailableYears : EMPTY_YEARS
                    }
                    currentYear={currentYear}
                    totalHours={card.type === 'study_matrix' ? totalHours : 0}
                    currentStreak={card.type === 'study_matrix' ? currentStreak : 0}
                    activeMatrixStudyDays={
                      card.type === 'study_matrix' ? activeMatrixStudyDays : EMPTY_STUDY_DAYS
                    }
                    matrixYearBtnRef={matrixYearBtnRef}
                    dailyStudySeconds={
                      card.type === 'study_graph' ? dailyStudySeconds : EMPTY_DAILY_SECONDS
                    }
                    scratchpadNotes={
                      card.type === 'scratchpad' && !card.isolated
                        ? scratchpadNotes
                        : EMPTY_SCRATCHPAD
                    }
                    boardState={
                      card.type === 'board' && !card.isolated
                        ? boardState
                        : EMPTY_BOARD_STATE
                    }
                    tasks={
                      (card.type === 'tasks' || card.type === 'timetable' || card.type === 'calendar') &&
                      !card.isolated
                        ? tasks
                        : EMPTY_TASKS
                    }
                    planners={
                      card.type === 'planner' && !card.isolated ? planners : EMPTY_PLANNERS
                    }
                    syllabusCourses={
                      card.type === 'syllabus' && !card.isolated
                        ? syllabusCourses
                        : EMPTY_SYLLABUS
                    }
                    examSchedules={
                      card.type === 'exam_schedule' && !card.isolated
                        ? examSchedules
                        : EMPTY_EXAMS
                    }
                    timetableSlots={
                      card.type === 'timetable' && !card.isolated
                        ? timetableSlots
                        : EMPTY_TIMETABLE
                    }
                    localCalendarEvents={
                      card.type === 'calendar' && !card.isolated
                        ? localCalendarEvents
                        : EMPTY_CALENDAR
                    }
                    allCalendarEvents={
                      card.type === 'syllabus' || card.type === 'timetable'
                        ? allCalendarEvents
                        : EMPTY_CALENDAR
                    }
                    allTimetableSlots={card.type === 'syllabus' ? allTimetableSlots : EMPTY_TIMETABLE}
                    handlersRef={cardHandlersRef}
                  />
                  </div>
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
        className={`relative transform-gpu w-full rounded-2xl border-2 border-dashed p-3 md:p-6 transition-[transform,box-shadow,border-color,background-color] duration-200 flex flex-row items-center justify-between gap-2.5 md:gap-4 text-left cursor-pointer group backdrop-blur-md hover:scale-[1.004] active:scale-[0.996] ${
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
              Add Dashboard Card or Apply Preset
            </p>
            <p className={`hidden sm:block text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Matrix · Tasks · Planner · Syllabus · Exams · Timetable · Calendar · Presets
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

      {/* Card & Presets Picker Modal */}
      <DashboardModal
        isOpen={showAddCardModal}
        onClose={() => setShowAddCardModal(false)}
        title={addCardModalTab === 'presets' ? 'Dashboard Layout Presets' : 'Add Card to Dashboard'}
        subtitle={
          addCardModalTab === 'presets'
            ? 'Switch to a curated multi-card workspace arrangement in one click. Existing items stay preserved.'
            : 'Select a workspace module. Every card can be dragged to reorder and resized from any corner.'
        }
        icon={
          addCardModalTab === 'presets' ? (
            <LayoutGrid className="w-4 h-4" style={{ color: activePalette.primary }} />
          ) : (
            <Plus className="w-4 h-4" style={{ color: activePalette.primary }} />
          )
        }
        activePalette={activePalette}
        darkMode={darkMode}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <div
            className={`inline-flex items-center p-1 rounded-xl border ${
              darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-100 border-slate-200'
            }`}
          >
            {(
              [
                { id: 'modules', label: 'Add Module' },
                { id: 'presets', label: 'Layout Presets' },
              ] as const
            ).map((tab) => {
              const selected = addCardModalTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAddCardModalTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    selected
                      ? darkMode
                        ? 'text-white shadow-sm'
                        : 'text-slate-950 shadow-xs'
                      : darkMode
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  style={
                    selected
                      ? {
                          backgroundColor: `${activePalette.primary}26`,
                          color: darkMode ? '#ffffff' : activePalette.primary,
                        }
                      : undefined
                  }
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {addCardModalTab === 'modules' ? (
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
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {DASHBOARD_PRESETS.map((preset) => {
                const isExactMatch =
                  cards.length === preset.cards.length &&
                  preset.cards.every((spec, idx) => cards[idx]?.type === spec.type);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      const nextCards = buildCardsFromPreset(preset.id);
                      setCards(nextCards);
                      setShowAddCardModal(false);
                      window.setTimeout(() => {
                        resizeLenis();
                      }, 80);
                    }}
                    className={`p-4 rounded-2xl border text-left transition-all duration-150 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 cursor-pointer hover:scale-[1.006] active:scale-[0.99] ${
                      darkMode
                        ? 'border-white/15 bg-white/[0.04] hover:bg-white/[0.08] hover:border-white/30'
                        : 'border-slate-200/80 bg-white/75 hover:bg-white hover:border-slate-300 shadow-sm'
                    }`}
                    style={
                      isExactMatch
                        ? {
                            borderColor: `${activePalette.primary}80`,
                            backgroundColor: `${activePalette.primary}14`,
                          }
                        : undefined
                    }
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div
                        className={`w-16 h-12 rounded-xl border p-1.5 grid grid-cols-12 gap-0.5 shrink-0 ${
                          darkMode
                            ? 'bg-slate-950/75 border-white/12'
                            : 'bg-slate-100 border-slate-200'
                        }`}
                        aria-hidden="true"
                      >
                        {preset.cards.slice(0, 6).map((c, idx) => (
                          <div
                            key={idx}
                            className="rounded-[3px]"
                            style={{
                              gridColumn: `span ${Math.max(2, Math.min(12, c.colSpan))} / span ${Math.max(2, Math.min(12, c.colSpan))}`,
                              minHeight: '7px',
                              backgroundColor:
                                idx === 0
                                  ? `${activePalette.primary}90`
                                  : darkMode
                                  ? 'rgba(255,255,255,0.22)'
                                  : 'rgba(15,23,42,0.18)',
                            }}
                          />
                        ))}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`text-sm font-bold ${
                              darkMode ? 'text-slate-100' : 'text-slate-900'
                            }`}
                          >
                            {preset.name}
                          </span>
                          <span
                            className={`text-[10.5px] font-mono ${
                              darkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            · {preset.tagline}
                          </span>
                        </div>
                        <p
                          className={`text-xs leading-relaxed ${
                            darkMode ? 'text-slate-400' : 'text-slate-600'
                          }`}
                        >
                          {preset.summary}
                        </p>
                      </div>
                    </div>

                    <span
                      className="px-3 py-1.5 rounded-xl border text-[11px] font-semibold shrink-0 self-end sm:self-center"
                      style={{
                        backgroundColor: isExactMatch
                          ? `${activePalette.primary}28`
                          : `${activePalette.primary}15`,
                        borderColor: `${activePalette.primary}55`,
                        color: darkMode ? '#ffffff' : activePalette.primary,
                      }}
                    >
                      {isExactMatch ? 'Active Layout' : 'Apply Preset'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </DashboardModal>

      {/* Right-Click Card Actions (Delete / Factory Reset) Modal */}
      <DashboardModal
        isOpen={Boolean(cardPendingDelete)}
        onClose={() => {
          setCardPendingDelete(null);
          setConfirmFactoryReset(false);
        }}
        title={confirmFactoryReset ? 'Reset Card to Factory' : 'Dashboard Card Options'}
        subtitle={confirmFactoryReset ? 'Restore default layout & clear card data' : 'Right-click confirmation'}
        icon={
          confirmFactoryReset ? (
            <RotateCcw className="w-4 h-4" style={{ color: activePalette.primary }} />
          ) : (
            <Trash2 className="w-4 h-4 text-red-400" />
          )
        }
        activePalette={activePalette}
        darkMode={darkMode}
        maxWidthClass="max-w-md"
      >
        {cardPendingDelete && (
          <AnimatePresence mode="wait" initial={false}>
            {!confirmFactoryReset ? (
              <motion.div
                key="card-context-actions"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-4"
              >
                <p className={`text-sm leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                  Manage the{' '}
                  <span className={`font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    {getCardDisplayTitle(cardPendingDelete)}
                  </span>{' '}
                  card. Deleting it removes the card and its unshared items from your dashboard, or you can reset its layout and entries.
                </p>
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCardPendingDelete(null);
                      setConfirmFactoryReset(false);
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                      darkMode ? 'text-slate-300 hover:text-white hover:bg-white/10' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmFactoryReset(true)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
                      darkMode
                        ? 'bg-slate-900 border-white/15 text-slate-100 hover:bg-white/10'
                        : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                    <span>Reset to Factory</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteCard}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-red-500 text-white hover:bg-red-600 shadow transition cursor-pointer"
                  >
                    Delete Card
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="card-factory-reset-confirm"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-4"
              >
                <p className={`text-sm leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                  Reset{' '}
                  <span className={`font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    {getCardDisplayTitle(cardPendingDelete)}
                  </span>{' '}
                  back to factory defaults? This restores its original title, size, pin, and notification settings, and clears entries inside this card.
                </p>
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setConfirmFactoryReset(false)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                      darkMode ? 'text-slate-300 hover:text-white hover:bg-white/10' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleFactoryResetCard}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 shadow transition hover:opacity-95 flex items-center gap-1.5 cursor-pointer"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Confirm Reset</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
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
