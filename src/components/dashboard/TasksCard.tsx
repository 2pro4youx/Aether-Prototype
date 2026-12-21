import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { AnimatePresence, Reorder } from 'motion/react';
import { Plus, CheckCircle2, Circle, X, Clock, Pencil, GripVertical, ArrowUpDown, Repeat } from 'lucide-react';
import confetti from 'canvas-confetti';
import { TaskItem, ColorPalette, WeekdayShort } from '../../types';
import { DashboardModal } from './DashboardModal';
import { applySubsetOrder } from './useCardListDrag';
import { SubCardReorderItem } from './SubCardReorderItem';

const WEEKDAYS: WeekdayShort[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_SUBSET: WeekdayShort[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const JS_DAY_TO_WEEKDAY: WeekdayShort[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getTodayDateKey(dt = new Date()): string {
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatRepeatLabel(repeatDays?: WeekdayShort[]): string | null {
  if (!repeatDays || repeatDays.length === 0) return null;
  const normalized = WEEKDAYS.filter((d) => repeatDays.includes(d));
  if (normalized.length === 0) return null;
  if (normalized.length === 7) return 'Every day';
  if (normalized.length === 5 && WEEKDAY_SUBSET.every((d) => normalized.includes(d))) {
    return 'Weekdays';
  }
  return normalized.join(', ');
}

const PRIORITY_RANK: Record<TaskItem['priority'], number> = {
  high: 0,
  medium: 1,
  low: 2,
};

interface TasksCardProps {
  tasks: TaskItem[];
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
  onDeleteTask: (taskId: string) => void;
  onUpdateTask?: (taskId: string, updates: Partial<Omit<TaskItem, 'id'>>) => void;
  onUpdateTaskDueAt?: (taskId: string, dueAt: string | null) => void;
  onReorderTasks?: (nextTasks: TaskItem[]) => void;
  activePalette: ColorPalette;
  darkMode: boolean;
  searchQuery?: string;
  cardTitle?: string;
  onEditTitle?: () => void;
}

function formatTimeRemaining(dueAt: string, nowMs: number, completed: boolean): {
  label: string;
  tone: 'normal' | 'soon' | 'overdue' | 'done';
} {
  const targetMs = new Date(dueAt).getTime();
  if (Number.isNaN(targetMs)) {
    return { label: 'No time until completion', tone: 'normal' };
  }
  if (completed) {
    return {
      label: `Target ${new Date(targetMs).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · Completed`,
      tone: 'done',
    };
  }
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    const overdueMin = Math.floor(Math.abs(diffMs) / 60000);
    if (overdueMin < 60) {
      return { label: `Overdue by ${Math.max(1, overdueMin)}m`, tone: 'overdue' };
    }
    const overdueHrs = Math.floor(overdueMin / 60);
    if (overdueHrs < 24) {
      return { label: `Overdue by ${overdueHrs}h ${overdueMin % 60}m`, tone: 'overdue' };
    }
    const overdueDays = Math.floor(overdueHrs / 24);
    return { label: `Overdue by ${overdueDays}d`, tone: 'overdue' };
  }

  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (days > 0) {
    return { label: `${days}d ${hrs}h left until completion`, tone: 'normal' };
  }
  if (hrs > 0) {
    return {
      label: `${hrs}h ${mins}m left until completion`,
      tone: hrs < 2 ? 'soon' : 'normal',
    };
  }
  return {
    label: `${mins}m ${String(secs).padStart(2, '0')}s left until completion`,
    tone: 'soon',
  };
}

export const TasksCard: React.FC<TasksCardProps> = React.memo(({
  tasks,
  onToggleTask,
  onAddTask,
  onDeleteTask,
  onUpdateTask,
  onReorderTasks,
  activePalette,
  darkMode,
  searchQuery = '',
  cardTitle,
  onEditTitle,
}) => {
  const [taskFilter, setTaskFilter] = useState<'all' | 'pending' | 'completed'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'pending' : 'all'
  );
  const [sortMode, setSortMode] = useState<'priority' | 'custom'>('priority');
  const [showAddTaskModal, setShowAddTaskModal] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskCategory, setNewTaskCategory] = useState('Study');
  const [newTaskPriority, setNewTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [newTaskHighlighted, setNewTaskHighlighted] = useState(false);
  const [newTaskRepeatDays, setNewTaskRepeatDays] = useState<WeekdayShort[]>([]);
  const [useCustomRepeatTimes, setUseCustomRepeatTimes] = useState(false);
  const [defaultRepeatTime, setDefaultRepeatTime] = useState('');
  const [newTaskRepeatTimes, setNewTaskRepeatTimes] = useState<Partial<Record<WeekdayShort, string>>>({});
  const [enableDeadline, setEnableDeadline] = useState(false);
  const [newTaskDueAt, setNewTaskDueAt] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const tasksScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const syncFilterForMobile = (matches: boolean) => {
      if (matches) {
        setTaskFilter((prev) => (prev === 'all' ? 'pending' : prev));
      }
    };
    syncFilterForMobile(mq.matches);
    const handler = (e: MediaQueryListEvent) => syncFilterForMobile(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const hasTimedTask = tasks.some((t) => Boolean(t.dueAt) && !t.completed);

  useEffect(() => {
    if (!hasTimedTask) return;
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [hasTimedTask]);

  // Automatically reset recurring tasks when a new scheduled day arrives
  useEffect(() => {
    if (!onUpdateTask) return;
    const now = new Date();
    const todayKey = getTodayDateKey(now);
    const todayWd = JS_DAY_TO_WEEKDAY[now.getDay()];
    tasks.forEach((task) => {
      if (
        task.completed &&
        task.repeatDays &&
        task.repeatDays.length > 0 &&
        task.repeatDays.includes(todayWd) &&
        task.lastCompletedDateKey &&
        task.lastCompletedDateKey !== todayKey
      ) {
        onUpdateTask(task.id, { completed: false });
      }
    });
  }, [tasks, onUpdateTask]);

  const completedTasks = tasks.filter((t) => t.completed).length;
  const taskProgress = tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0;

  const q = searchQuery.trim().toLowerCase();
  const filteredTasks = useMemo(() => {
    const base = tasks.filter((t) => {
      if (taskFilter === 'pending' && t.completed) return false;
      if (taskFilter === 'completed' && !t.completed) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    if (sortMode === 'priority') {
      return [...base].sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      });
    }
    return base;
  }, [tasks, taskFilter, q, sortMode]);

  const handleReorderTasks = useCallback(
    (nextFiltered: TaskItem[]) => {
      if (!onReorderTasks) return;
      if (sortMode !== 'custom') {
        setSortMode('custom');
      }
      onReorderTasks(
        applySubsetOrder(
          tasks,
          nextFiltered.map((t) => t.id)
        )
      );
    },
    [onReorderTasks, tasks, sortMode]
  );

  const canReorderTasks = Boolean(onReorderTasks) && filteredTasks.length >= 2;

  const handleTaskCheck = (taskId: string, wasCompleted: boolean) => {
    onToggleTask(taskId);
    const target = tasks.find((t) => t.id === taskId);
    if (!wasCompleted && target?.repeatDays && target.repeatDays.length > 0 && onUpdateTask) {
      onUpdateTask(taskId, { lastCompletedDateKey: getTodayDateKey(new Date()) });
    }
    if (!wasCompleted) {
      confetti({
        particleCount: 35,
        spread: 60,
        origin: { y: 0.8 },
        colors: [activePalette.primary, activePalette.accent, '#ffffff'],
      });
    }
  };

  const applyPresetHours = (hours: number) => {
    const dt = new Date(Date.now() + hours * 3600 * 1000);
    const localIso = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setEnableDeadline(true);
    setNewTaskDueAt(localIso);
  };

  const closeTaskModal = () => {
    setShowAddTaskModal(false);
    setEditingTaskId(null);
    setNewTaskTitle('');
    setNewTaskCategory('Study');
    setNewTaskPriority('medium');
    setNewTaskHighlighted(false);
    setNewTaskRepeatDays([]);
    setUseCustomRepeatTimes(false);
    setDefaultRepeatTime('');
    setNewTaskRepeatTimes({});
    setEnableDeadline(false);
    setNewTaskDueAt('');
  };

  const openAddTaskModal = () => {
    setEditingTaskId(null);
    setNewTaskTitle('');
    setNewTaskCategory('Study');
    setNewTaskPriority('medium');
    setNewTaskHighlighted(false);
    setNewTaskRepeatDays([]);
    setUseCustomRepeatTimes(false);
    setDefaultRepeatTime('');
    setNewTaskRepeatTimes({});
    setEnableDeadline(false);
    setNewTaskDueAt('');
    setShowAddTaskModal(true);
  };

  const openEditTaskModal = (task: TaskItem) => {
    setEditingTaskId(task.id);
    setNewTaskTitle(task.title);
    setNewTaskCategory(task.category || 'Study');
    setNewTaskPriority(task.priority);
    setNewTaskHighlighted(Boolean(task.highlighted));
    const orderedDays = task.repeatDays ? WEEKDAYS.filter((d) => task.repeatDays!.includes(d)) : [];
    setNewTaskRepeatDays(orderedDays);
    const savedTimes = task.repeatTimes || {};
    const populatedTimes: Partial<Record<WeekdayShort, string>> = {};
    orderedDays.forEach((d) => {
      if (savedTimes[d]) populatedTimes[d] = savedTimes[d];
    });
    const nonEmptyTimes = Object.values(populatedTimes).filter(Boolean) as string[];
    const uniqueTimes = new Set(nonEmptyTimes);
    setNewTaskRepeatTimes(populatedTimes);
    setDefaultRepeatTime(nonEmptyTimes[0] || '');
    setUseCustomRepeatTimes(orderedDays.length > 1 && uniqueTimes.size > 1);
    if (task.dueAt) {
      const dt = new Date(task.dueAt);
      if (!Number.isNaN(dt.getTime())) {
        const localIso = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16);
        setEnableDeadline(true);
        setNewTaskDueAt(localIso);
      } else {
        setEnableDeadline(false);
        setNewTaskDueAt('');
      }
    } else {
      setEnableDeadline(false);
      setNewTaskDueAt('');
    }
    setShowAddTaskModal(true);
  };

  const toggleRepeatDay = (wd: WeekdayShort) => {
    setNewTaskRepeatDays((prev) =>
      prev.includes(wd)
        ? prev.filter((d) => d !== wd)
        : WEEKDAYS.filter((d) => d === wd || prev.includes(d))
    );
  };

  const handleSaveTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    const finalDueAt =
      enableDeadline && newTaskDueAt ? new Date(newTaskDueAt).toISOString() : null;
    const orderedRepeatDays = WEEKDAYS.filter((d) => newTaskRepeatDays.includes(d));
    const resolvedRepeatTimes: Partial<Record<WeekdayShort, string>> = {};
    if (orderedRepeatDays.length > 0) {
      orderedRepeatDays.forEach((wd) => {
        const t =
          useCustomRepeatTimes && orderedRepeatDays.length > 1
            ? (newTaskRepeatTimes[wd] ?? defaultRepeatTime).trim()
            : orderedRepeatDays.length === 1
            ? (newTaskRepeatTimes[wd] ?? defaultRepeatTime).trim()
            : defaultRepeatTime.trim();
        if (t) resolvedRepeatTimes[wd] = t;
      });
    }
    const finalRepeatTimes =
      Object.keys(resolvedRepeatTimes).length > 0 ? resolvedRepeatTimes : undefined;

    if (editingTaskId && onUpdateTask) {
      onUpdateTask(editingTaskId, {
        title: newTaskTitle.trim(),
        category: newTaskCategory.trim() || 'General',
        priority: newTaskPriority,
        dueDate: finalDueAt ? 'Timed' : 'No time until completion',
        dueAt: finalDueAt,
        highlighted: newTaskHighlighted,
        repeatDays: orderedRepeatDays.length > 0 ? orderedRepeatDays : undefined,
        repeatTimes: finalRepeatTimes,
      });
    } else {
      onAddTask(
        newTaskTitle.trim(),
        newTaskCategory.trim() || 'General',
        newTaskPriority,
        finalDueAt,
        newTaskHighlighted,
        orderedRepeatDays.length > 0 ? orderedRepeatDays : undefined,
        finalRepeatTimes
      );
    }
    closeTaskModal();
  };

  return (
    <div className="flex flex-col gap-4 h-full min-h-0">
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />
            {onEditTitle ? (
              <button
                type="button"
                onClick={onEditTitle}
                title="Click to rename card"
                className="min-w-0 text-left cursor-pointer hover:opacity-80 transition"
              >
                <h3
                  className={`text-base font-bold truncate ${
                    darkMode ? 'text-slate-100' : 'text-slate-900'
                  }`}
                >
                  {cardTitle || 'Tasks'}
                </h3>
              </button>
            ) : (
              <h3
                className={`text-base font-bold truncate ${
                  darkMode ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                {cardTitle || 'Tasks'}
              </h3>
            )}
          </div>
          <p
            className={`text-xs tabular-nums ${
              darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {completedTasks} of {tasks.length} tasks completed ({taskProgress}%)
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSortMode((prev) => (prev === 'priority' ? 'custom' : 'priority'))}
            className={`flex adaptive-icon-btn h-7 px-2 rounded-lg border text-[11px] font-semibold items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 ${
              darkMode
                ? 'bg-slate-900/50 border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                : 'bg-white/70 border-slate-200 text-slate-700 hover:text-slate-900'
            }`}
            title={
              sortMode === 'priority'
                ? 'Sorted High → Low priority (drag any task to switch to Custom)'
                : 'Custom drag order · Click to sort High → Low priority'
            }
            aria-label={sortMode === 'priority' ? 'Priority sort' : 'Custom sort'}
          >
            <ArrowUpDown className="w-3 h-3 shrink-0" style={{ color: activePalette.primary }} />
            <span className="adaptive-icon-label">{sortMode === 'priority' ? 'Priority' : 'Custom'}</span>
          </button>

          <div
            className={`flex items-center gap-1 p-0.5 rounded-lg border text-xs ${
              darkMode ? 'bg-slate-900/20 border-white/10' : 'bg-white/20 border-slate-200/50'
            }`}
          >
            <button
              type="button"
              onClick={() => setTaskFilter('all')}
              className={`hidden md:inline-block px-2.5 py-1 rounded-md transition whitespace-nowrap ${
                taskFilter === 'all'
                  ? 'font-semibold'
                  : darkMode
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
              style={
                taskFilter === 'all'
                  ? { backgroundColor: `${activePalette.primary}25`, color: activePalette.primary }
                  : {}
              }
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setTaskFilter('pending')}
              className={`px-2.5 py-1 rounded-md transition whitespace-nowrap ${
                taskFilter === 'pending'
                  ? 'font-semibold'
                  : darkMode
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
              style={
                taskFilter === 'pending'
                  ? { backgroundColor: `${activePalette.primary}25`, color: activePalette.primary }
                  : {}
              }
            >
              Pending
            </button>
            <button
              type="button"
              onClick={() => setTaskFilter('completed')}
              className={`px-2.5 py-1 rounded-md transition whitespace-nowrap ${
                taskFilter === 'completed'
                  ? 'font-semibold'
                  : darkMode
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
              style={
                taskFilter === 'completed'
                  ? { backgroundColor: `${activePalette.primary}25`, color: activePalette.primary }
                  : {}
              }
            >
              Done
            </button>
          </div>

          <button
            type="button"
            onClick={openAddTaskModal}
            style={{
              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
            }}
            className="w-8 h-8 rounded-xl text-slate-950 flex items-center justify-center font-bold shadow-md hover:scale-105 active:scale-95 transition shrink-0"
            title="Add Chore or Study Task"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div
        className={`w-full h-1.5 rounded-full overflow-hidden shrink-0 ${
          darkMode ? 'bg-slate-800/80' : 'bg-slate-200'
        }`}
      >
        <div
          className="h-full transition-all duration-500"
          style={{
            width: `${taskProgress}%`,
            background: `linear-gradient(to right, ${activePalette.primary}, ${activePalette.accent})`,
          }}
        />
      </div>

      {/* Task List */}
      <div
        ref={tasksScrollRef}
        data-dashboard-scroll="true"
        className="flex flex-col relative flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-3.5 md:-mx-5 px-3.5 md:px-5 -my-2 py-2"
      >
        <Reorder.Group
          as="div"
          axis="y"
          values={filteredTasks}
          onReorder={handleReorderTasks}
          layoutScroll
          className="flex flex-col gap-2.5"
        >
          <AnimatePresence mode="popLayout" initial={false}>
            {filteredTasks.map((task) => {
              const countdown = task.dueAt
                ? formatTimeRemaining(task.dueAt, nowMs, task.completed)
                : { label: 'No time until completion', tone: 'normal' as const };
              const isHighlighted = Boolean(task.highlighted);
              const repeatLabel = formatRepeatLabel(task.repeatDays);

              return (
                <SubCardReorderItem
                  key={task.id}
                  value={task}
                  axis="y"
                  disabled={!canReorderTasks}
                  activePalette={activePalette}
                  darkMode={darkMode}
                >
                  {({ isDragging, wasJustDragged }) => (
                    <div
                      onClick={() => {
                        if (wasJustDragged()) return;
                        handleTaskCheck(task.id, task.completed);
                      }}
                      className={`group/item flex items-start justify-between gap-2.5 p-3.5 rounded-xl border transition-[border-color,background-color,box-shadow,opacity] duration-200 select-none liquid-glass-tile ${
                        isDragging
                          ? 'cursor-grabbing'
                          : canReorderTasks
                          ? 'cursor-grab active:cursor-grabbing'
                          : 'cursor-pointer'
                      } ${task.completed ? 'opacity-65' : ''}`}
                      style={
                        isHighlighted
                          ? {
                              borderColor: isDragging
                                ? activePalette.primary
                                : `${activePalette.primary}60`,
                              background: `linear-gradient(135deg, ${activePalette.primary}22, ${activePalette.accent}18)`,
                              boxShadow: `inset 0 1px 0 ${activePalette.primary}20`,
                            }
                          : isDragging
                          ? { borderColor: activePalette.primary }
                          : !task.completed
                          ? { borderColor: `${activePalette.primary}25` }
                          : {}
                      }
                    >
                      <div className="flex items-start gap-2.5 flex-1 min-w-0">
                        {onReorderTasks && (
                          <span
                            data-subcard-grip="true"
                            className={`mt-0.5 shrink-0 touch-none cursor-grab active:cursor-grabbing transition ${
                              isDragging
                                ? 'opacity-100'
                                : 'opacity-35 group-hover/item:opacity-85'
                            } ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}
                            title="Drag to reorder task"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                        )}
                        <button
                          type="button"
                          data-no-drag="true"
                          className="mt-0.5 shrink-0 transition"
                          style={{ color: activePalette.primary }}
                          aria-label={task.completed ? 'Mark incomplete' : 'Mark complete'}
                        >
                      {task.completed ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <Circle
                          className={`w-4 h-4 ${
                            isHighlighted
                              ? 'opacity-85'
                              : darkMode
                              ? 'text-slate-500'
                              : 'text-slate-400'
                          }`}
                          style={isHighlighted ? { color: activePalette.primary } : undefined}
                        />
                      )}
                    </button>

                    <div className="space-y-1 min-w-0 flex-1">
                      <p
                        className={`text-sm font-medium leading-snug truncate ${
                          task.completed
                            ? isHighlighted
                              ? darkMode
                                ? 'line-through text-slate-200/85'
                                : 'line-through text-slate-800/85'
                              : darkMode
                              ? 'line-through text-slate-500'
                              : 'line-through text-slate-400'
                            : darkMode
                            ? 'text-slate-200'
                            : 'text-slate-800'
                        }`}
                      >
                        {task.title}
                      </p>
                      <div
                        className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs ${
                          isHighlighted
                            ? darkMode
                              ? 'text-slate-300/90'
                              : 'text-slate-700/90'
                            : darkMode
                            ? 'text-slate-400'
                            : 'text-slate-500'
                        }`}
                      >
                        <span className="font-semibold" style={{ color: activePalette.primary }}>
                          {task.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock
                            className="w-3 h-3 shrink-0"
                            style={isHighlighted ? { color: activePalette.accent } : undefined}
                          />
                          <span
                            className={
                              countdown.tone === 'overdue'
                                ? 'text-red-400 font-medium'
                                : countdown.tone === 'soon'
                                ? 'text-amber-400 font-medium'
                                : countdown.tone === 'done'
                                ? 'font-medium opacity-85'
                                : ''
                            }
                            style={
                              countdown.tone === 'done'
                                ? { color: activePalette.primary }
                                : undefined
                            }
                          >
                            {countdown.label}
                          </span>
                        </span>
                        {repeatLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className="inline-flex items-center gap-1 font-medium"
                              style={{ color: activePalette.primary }}
                              title={
                                task.repeatTimes && Object.keys(task.repeatTimes).length > 0
                                  ? WEEKDAYS.filter((d) => task.repeatDays?.includes(d) && task.repeatTimes?.[d])
                                      .map((d) => `${d} ${task.repeatTimes![d]}`)
                                      .join(', ')
                                  : undefined
                              }
                            >
                              <Repeat className="w-3 h-3 shrink-0" />
                              <span>
                                {repeatLabel}
                                {(() => {
                                  if (!task.repeatTimes) return '';
                                  const todayWd = JS_DAY_TO_WEEKDAY[new Date(nowMs).getDay()];
                                  const todayTime = task.repeatTimes[todayWd];
                                  if (todayTime) return ` · ${todayTime}`;
                                  const firstCustom = WEEKDAYS.map((d) => task.repeatTimes?.[d]).find(Boolean);
                                  return firstCustom ? ` · ${firstCustom}` : '';
                                })()}
                              </span>
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center gap-1.5" data-no-drag="true">
                    <span
                      className={`text-[11px] font-semibold capitalize mr-0.5 ${
                        task.priority === 'high'
                          ? 'text-red-400'
                          : task.priority === 'medium'
                          ? 'text-amber-400'
                          : darkMode
                          ? 'text-slate-400'
                          : 'text-slate-500'
                      }`}
                    >
                      {task.priority}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteTask(task.id);
                      }}
                      className={`p-1 rounded-lg opacity-60 group-hover/item:opacity-100 transition ${
                        isHighlighted
                          ? 'hover:bg-white/10'
                          : darkMode
                          ? 'text-slate-400 hover:text-white hover:bg-white/10'
                          : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                      }`}
                      style={isHighlighted ? { color: activePalette.primary } : undefined}
                      title="Remove task"
                      aria-label="Remove task"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditTaskModal(task);
                      }}
                      className={`p-1 rounded-lg opacity-60 group-hover/item:opacity-100 transition ${
                        isHighlighted
                          ? 'hover:bg-white/10'
                          : darkMode
                          ? 'text-slate-400 hover:text-white hover:bg-white/10'
                          : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                      }`}
                      style={isHighlighted ? { color: activePalette.primary } : undefined}
                      title="Edit task"
                      aria-label="Edit task"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                    </div>
                  )}
                </SubCardReorderItem>
              );
            })}
          </AnimatePresence>
        </Reorder.Group>

        {filteredTasks.length === 0 && (
          <div className="flex flex-col items-center justify-center text-center py-10 px-4 gap-3">
            <p className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {tasks.length === 0
                ? 'No study tasks or chores yet. Add your first task with optional completion countdown.'
                : 'No tasks match the selected filter.'}
            </p>
            {tasks.length === 0 && (
              <button
                type="button"
                onClick={openAddTaskModal}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-950 transition hover:opacity-90"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                }}
              >
                Add First Task
              </button>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Chore / Task Full-Page Modal */}
      <DashboardModal
        isOpen={showAddTaskModal}
        onClose={closeTaskModal}
        title={editingTaskId ? 'Edit Chore / Study Task' : 'Add Chore / Study Task'}
        subtitle="Optionally attach a deadline countdown or keep no time until completion."
        icon={
          editingTaskId ? (
            <Pencil className="w-4 h-4" style={{ color: activePalette.primary }} />
          ) : (
            <Plus className="w-4 h-4" style={{ color: activePalette.primary }} />
          )
        }
        activePalette={activePalette}
        darkMode={darkMode}
      >
        <form onSubmit={handleSaveTask} className="space-y-3.5">
          <div>
            <label
              className={`block text-xs font-medium mb-1 ${
                darkMode ? 'text-slate-300' : 'text-slate-700'
              }`}
            >
              Task Title
            </label>
            <input
              type="text"
              required
              autoFocus
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="e.g. Derive Backpropagation for LayerNorm..."
              className={`w-full px-3 py-2 rounded-xl text-sm focus:outline-none border ${
                darkMode
                  ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                  : 'bg-slate-50 border-slate-300 text-slate-800 placeholder-slate-400'
              }`}
              style={{ borderColor: `${activePalette.primary}40` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                className={`block text-xs font-medium mb-1 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Subject / Category
              </label>
              <input
                type="text"
                value={newTaskCategory}
                onChange={(e) => setNewTaskCategory(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl text-xs focus:outline-none border ${
                  darkMode
                    ? 'bg-slate-950 border-white/10 text-slate-100'
                    : 'bg-slate-50 border-slate-300 text-slate-800'
                }`}
              />
            </div>

            <div>
              <label
                className={`block text-xs font-medium mb-1 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Priority
              </label>
              <select
                value={newTaskPriority}
                onChange={(e) =>
                  setNewTaskPriority(e.target.value as 'low' | 'medium' | 'high')
                }
                className={`w-full px-3 py-2 rounded-xl text-xs focus:outline-none border ${
                  darkMode
                    ? 'bg-slate-950 border-white/10 text-slate-100'
                    : 'bg-slate-50 border-slate-300 text-slate-800'
                }`}
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>

          {/* Time Until Completion (defaulted to No time until completion) */}
          <div
            className={`p-3 rounded-xl border space-y-2.5 ${
              darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs font-medium flex items-center gap-1.5 ${
                  darkMode ? 'text-slate-200' : 'text-slate-800'
                }`}
              >
                <Clock className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                <span>
                  Time until completion <span className="opacity-60">(Optional)</span>
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !enableDeadline;
                  setEnableDeadline(next);
                  if (next && !newTaskDueAt) {
                    applyPresetHours(2);
                  }
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border ${
                  enableDeadline
                    ? 'text-slate-950 border-transparent'
                    : darkMode
                    ? 'bg-slate-900 border-white/10 text-slate-300'
                    : 'bg-white border-slate-300 text-slate-700'
                }`}
                style={
                  enableDeadline
                    ? {
                        background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      }
                    : {}
                }
              >
                {enableDeadline ? 'Target Set' : 'No time until completion'}
              </button>
            </div>

            {enableDeadline && (
              <div className="space-y-2">
                <input
                  type="datetime-local"
                  value={newTaskDueAt}
                  onChange={(e) => setNewTaskDueAt(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded-lg text-xs focus:outline-none border ${
                    darkMode
                      ? 'bg-slate-900 border-white/15 text-slate-100'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '+1h', hrs: 1 },
                    { label: '+3h', hrs: 3 },
                    { label: '+24h', hrs: 24 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => applyPresetHours(p.hrs)}
                      className={`px-2 py-0.5 rounded-md text-[11px] border transition ${
                        darkMode
                          ? 'border-white/10 text-slate-300 hover:bg-white/10'
                          : 'border-slate-300 text-slate-700 hover:bg-slate-200/70'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Repeat Schedule (Specific Days or All Days) */}
          <div
            className={`p-3 rounded-xl border space-y-2.5 ${
              darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`text-xs font-medium flex items-center gap-1.5 ${
                  darkMode ? 'text-slate-200' : 'text-slate-800'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                <span>Repeat Schedule</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setNewTaskRepeatDays([])}
                  className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold border transition ${
                    newTaskRepeatDays.length === 0
                      ? 'text-slate-950 border-transparent'
                      : darkMode
                      ? 'bg-slate-900 border-white/10 text-slate-300 hover:text-white'
                      : 'bg-white border-slate-300 text-slate-600 hover:text-slate-900'
                  }`}
                  style={
                    newTaskRepeatDays.length === 0
                      ? { background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})` }
                      : undefined
                  }
                >
                  Once
                </button>
                <button
                  type="button"
                  onClick={() => setNewTaskRepeatDays([...WEEKDAY_SUBSET])}
                  className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold border transition ${
                    newTaskRepeatDays.length === 5 &&
                    WEEKDAY_SUBSET.every((d) => newTaskRepeatDays.includes(d))
                      ? 'text-slate-950 border-transparent'
                      : darkMode
                      ? 'bg-slate-900 border-white/10 text-slate-300 hover:text-white'
                      : 'bg-white border-slate-300 text-slate-600 hover:text-slate-900'
                  }`}
                  style={
                    newTaskRepeatDays.length === 5 &&
                    WEEKDAY_SUBSET.every((d) => newTaskRepeatDays.includes(d))
                      ? { background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})` }
                      : undefined
                  }
                >
                  Weekdays
                </button>
                <button
                  type="button"
                  onClick={() => setNewTaskRepeatDays([...WEEKDAYS])}
                  className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold border transition ${
                    newTaskRepeatDays.length === 7
                      ? 'text-slate-950 border-transparent'
                      : darkMode
                      ? 'bg-slate-900 border-white/10 text-slate-300 hover:text-white'
                      : 'bg-white border-slate-300 text-slate-600 hover:text-slate-900'
                  }`}
                  style={
                    newTaskRepeatDays.length === 7
                      ? { background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})` }
                      : undefined
                  }
                >
                  All Days
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((wd) => {
                const selected = newTaskRepeatDays.includes(wd);
                return (
                  <button
                    key={wd}
                    type="button"
                    onClick={() => toggleRepeatDay(wd)}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                      selected
                        ? 'text-slate-950 border-transparent shadow-sm'
                        : darkMode
                        ? 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                    style={
                      selected
                        ? { background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})` }
                        : undefined
                    }
                  >
                    {wd}
                  </button>
                );
              })}
            </div>

            {newTaskRepeatDays.length > 0 && (
              <div
                className={`pt-2.5 mt-1 border-t space-y-2 ${
                  darkMode ? 'border-white/10' : 'border-slate-200/80'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`text-[11px] font-medium flex items-center gap-1.5 ${
                      darkMode ? 'text-slate-300' : 'text-slate-700'
                    }`}
                  >
                    <Clock className="w-3 h-3" style={{ color: activePalette.primary }} />
                    <span>
                      {newTaskRepeatDays.length > 1
                        ? 'Repeat Time'
                        : `Time on ${newTaskRepeatDays[0]}`}
                    </span>
                  </span>
                  {newTaskRepeatDays.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = !useCustomRepeatTimes;
                        if (next) {
                          const seeded: Partial<Record<WeekdayShort, string>> = {};
                          newTaskRepeatDays.forEach((d) => {
                            seeded[d] = newTaskRepeatTimes[d] || defaultRepeatTime || '';
                          });
                          setNewTaskRepeatTimes(seeded);
                        }
                        setUseCustomRepeatTimes(next);
                      }}
                      className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold border transition cursor-pointer ${
                        useCustomRepeatTimes
                          ? 'text-slate-950 border-transparent'
                          : darkMode
                          ? 'bg-slate-900 border-white/10 text-slate-300 hover:text-white'
                          : 'bg-white border-slate-300 text-slate-700 hover:text-slate-900'
                      }`}
                      style={
                        useCustomRepeatTimes
                          ? {
                              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                            }
                          : undefined
                      }
                    >
                      {useCustomRepeatTimes ? 'Custom per day' : 'Different time per day'}
                    </button>
                  )}
                </div>

                {useCustomRepeatTimes && newTaskRepeatDays.length > 1 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-0.5">
                    {WEEKDAYS.filter((d) => newTaskRepeatDays.includes(d)).map((wd) => (
                      <div
                        key={wd}
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${
                          darkMode ? 'bg-slate-900/70 border-white/10' : 'bg-white border-slate-200'
                        }`}
                      >
                        <span
                          className="text-[11px] font-bold w-8 shrink-0"
                          style={{ color: activePalette.primary }}
                        >
                          {wd}
                        </span>
                        <input
                          type="time"
                          value={newTaskRepeatTimes[wd] ?? defaultRepeatTime}
                          onChange={(e) =>
                            setNewTaskRepeatTimes((prev) => ({ ...prev, [wd]: e.target.value }))
                          }
                          className={`flex-1 min-w-0 px-2 py-1 rounded-md text-xs border focus:outline-none ${
                            darkMode
                              ? 'bg-slate-950 border-white/10 text-slate-100'
                              : 'bg-slate-50 border-slate-300 text-slate-900'
                          }`}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <input
                    type="time"
                    value={
                      newTaskRepeatDays.length === 1
                        ? (newTaskRepeatTimes[newTaskRepeatDays[0]] ?? defaultRepeatTime)
                        : defaultRepeatTime
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      setDefaultRepeatTime(val);
                      if (newTaskRepeatDays.length === 1) {
                        setNewTaskRepeatTimes((prev) => ({
                          ...prev,
                          [newTaskRepeatDays[0]]: val,
                        }));
                      }
                    }}
                    className={`w-full px-3 py-1.5 rounded-lg text-xs border focus:outline-none ${
                      darkMode
                        ? 'bg-slate-900 border-white/15 text-slate-100'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                )}
              </div>
            )}
          </div>

          {/* Priority Highlight Toggle */}
          <div
            className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-3 ${
              darkMode ? 'bg-slate-950/60 border-white/10' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="min-w-0">
              <p
                className={`text-xs font-medium ${
                  darkMode ? 'text-slate-200' : 'text-slate-800'
                }`}
              >
                Priority Highlight
              </p>
              <p
                className={`text-[11px] ${
                  darkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Color this task with your active theme palette
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={newTaskHighlighted}
              aria-label="Toggle task priority highlight"
              onClick={() => setNewTaskHighlighted((prev) => !prev)}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-all duration-200 cursor-pointer ring-1 ring-inset ${
                newTaskHighlighted
                  ? 'ring-transparent'
                  : darkMode
                  ? 'bg-white/10 ring-white/15'
                  : 'bg-slate-900/12 ring-slate-300/80'
              }`}
              style={
                newTaskHighlighted
                  ? {
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      boxShadow: `0 0 12px -2px ${activePalette.primary}65`,
                    }
                  : undefined
              }
            >
              <span
                aria-hidden="true"
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                  newTaskHighlighted ? 'translate-x-[19px]' : 'translate-x-[3px]'
                }`}
              />
            </button>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={closeTaskModal}
              className={`px-4 py-2 rounded-xl text-xs transition ${
                darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cancel
            </button>
            <button
              type="submit"
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
              }}
              className="px-4 py-2 rounded-xl text-slate-950 font-bold text-xs shadow hover:opacity-90 transition"
            >
              {editingTaskId ? 'Save Changes' : 'Add Chore'}
            </button>
          </div>
        </form>
      </DashboardModal>
    </div>
  );
});
