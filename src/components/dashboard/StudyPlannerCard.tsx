import React, { useMemo, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Clock, Plus, X, Pencil, ArrowUpRight, GripVertical, ArrowUpDown } from 'lucide-react';
import { PlannerEntry, ColorPalette } from '../../types';
import { DashboardModal } from './DashboardModal';
import {
  CARD_ITEM_INITIAL,
  CARD_ITEM_ANIMATE,
  CARD_ITEM_EXIT,
  CARD_ITEM_TRANSITION,
} from './cardItemMotion';
import { useCardListDrag, applySubsetOrder } from './useCardListDrag';

type PlannerSortMode = 'progress-asc' | 'progress-desc' | 'custom';

interface StudyPlannerCardProps {
  planners: PlannerEntry[];
  onAddPlanner: (entry: Omit<PlannerEntry, 'id'>) => void;
  onUpdateProgress: (id: string, progress: number) => void;
  onUpdatePlanner?: (id: string, updates: Partial<Omit<PlannerEntry, 'id'>>) => void;
  onDeletePlanner: (id: string) => void;
  onReorderPlanners?: (next: PlannerEntry[]) => void;
  onOpenStudio?: () => void;
  activePalette: ColorPalette;
  darkMode: boolean;
  searchQuery?: string;
  cardTitle?: string;
  onEditTitle?: () => void;
}

export const StudyPlannerCard: React.FC<StudyPlannerCardProps> = React.memo(({
  planners,
  onAddPlanner,
  onUpdateProgress,
  onUpdatePlanner,
  onDeletePlanner,
  onReorderPlanners,
  onOpenStudio,
  activePalette,
  darkMode,
  searchQuery = '',
  cardTitle,
  onEditTitle,
}) => {
  const [showAdd, setShowAdd] = useState(false);
  const [editingPlannerId, setEditingPlannerId] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<PlannerSortMode>('progress-asc');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [timeSlot, setTimeSlot] = useState('');
  const [date, setDate] = useState('');
  const [milestone, setMilestone] = useState('');
  const plannerScrollRef = useRef<HTMLDivElement | null>(null);

  const q = searchQuery.trim().toLowerCase();
  const filtered = useMemo(() => {
    const base = planners.filter((p) =>
      !q
        ? true
        : p.title.toLowerCase().includes(q) ||
          p.subject.toLowerCase().includes(q) ||
          p.milestone.toLowerCase().includes(q)
    );
    if (sortMode === 'progress-asc') {
      return [...base].sort((a, b) => a.progress - b.progress);
    }
    if (sortMode === 'progress-desc') {
      return [...base].sort((a, b) => b.progress - a.progress);
    }
    return base;
  }, [planners, q, sortMode]);

  const handleReorder = useCallback(
    (nextIds: string[]) => {
      if (!onReorderPlanners) return;
      if (sortMode !== 'custom') {
        setSortMode('custom');
      }
      onReorderPlanners(applySubsetOrder(planners, nextIds));
    },
    [onReorderPlanners, planners, sortMode]
  );

  const plannerDrag = useCardListDrag({
    axis: 'y',
    itemIds: filtered.map((p) => p.id),
    onReorder: handleReorder,
    disabled: !onReorderPlanners || filtered.length < 2,
    scrollContainerRef: plannerScrollRef,
  });

  const cycleSortMode = () => {
    setSortMode((prev) =>
      prev === 'progress-asc'
        ? 'progress-desc'
        : prev === 'progress-desc'
        ? 'custom'
        : 'progress-asc'
    );
  };

  const sortLabel =
    sortMode === 'progress-asc'
      ? 'Low → High'
      : sortMode === 'progress-desc'
      ? 'High → Low'
      : 'Custom';

  const closePlannerModal = () => {
    setShowAdd(false);
    setEditingPlannerId(null);
    setTitle('');
    setSubject('');
    setTimeSlot('');
    setDate('');
    setMilestone('');
  };

  const openAddPlanner = () => {
    setEditingPlannerId(null);
    setTitle('');
    setSubject('');
    setTimeSlot('');
    setDate('');
    setMilestone('');
    setShowAdd(true);
  };

  const openEditPlanner = (p: PlannerEntry) => {
    setEditingPlannerId(p.id);
    setTitle(p.title);
    setSubject(p.subject);
    setTimeSlot(p.timeSlot === 'Flexible' ? '' : p.timeSlot);
    setDate(p.date === 'Ongoing' ? '' : p.date);
    setMilestone(p.milestone);
    setShowAdd(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (editingPlannerId && onUpdatePlanner) {
      onUpdatePlanner(editingPlannerId, {
        title: title.trim(),
        subject: subject.trim() || 'General',
        timeSlot: timeSlot.trim() || 'Flexible',
        date: date.trim() || 'Ongoing',
        milestone: milestone.trim() || 'Complete target review',
      });
    } else {
      onAddPlanner({
        title: title.trim(),
        subject: subject.trim() || 'General',
        timeSlot: timeSlot.trim() || 'Flexible',
        date: date.trim() || 'Ongoing',
        milestone: milestone.trim() || 'Complete target review',
        progress: 0,
      });
    }
    closePlannerModal();
  };

  return (
    <div className="flex flex-col gap-4 h-full min-h-0">
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />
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
                {cardTitle || 'Study Planner'}
              </h3>
            </button>
          ) : (
            <h3
              className={`text-base font-bold truncate ${
                darkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              {cardTitle || 'Study Planner'}
            </h3>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={cycleSortMode}
            className={`h-7 px-2 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 ${
              darkMode
                ? 'bg-slate-900/50 border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                : 'bg-white/70 border-slate-200 text-slate-700 hover:text-slate-900'
            }`}
            title="Switch priority order: Lowest % first, Highest % first, or Custom drag order"
          >
            <ArrowUpDown className="w-3 h-3 shrink-0" style={{ color: activePalette.primary }} />
            <span>{sortLabel}</span>
          </button>
          {onOpenStudio && (
            <button
              type="button"
              onClick={onOpenStudio}
              style={{ color: activePalette.primary }}
              className="text-xs font-semibold flex items-center gap-1 transition hover:opacity-80 whitespace-nowrap"
            >
              <span>Studio</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={openAddPlanner}
            style={{
              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
            }}
            className="w-8 h-8 rounded-xl text-slate-950 flex items-center justify-center font-bold shadow-md hover:scale-105 active:scale-95 transition shrink-0"
            title="Add study sprint or plan"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
          </button>
        </div>
      </div>

      <DashboardModal
        isOpen={showAdd}
        onClose={closePlannerModal}
        title={editingPlannerId ? 'Edit Study Sprint / Plan' : 'Add Study Sprint / Plan'}
        subtitle="Define a subject block, schedule window, and measurable target milestone."
        icon={
          editingPlannerId ? (
            <Pencil className="w-4 h-4" style={{ color: activePalette.primary }} />
          ) : (
            <Clock className="w-4 h-4" style={{ color: activePalette.primary }} />
          )
        }
        activePalette={activePalette}
        darkMode={darkMode}
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label
              className={`block text-xs font-medium mb-1 ${
                darkMode ? 'text-slate-300' : 'text-slate-700'
              }`}
            >
              Study Sprint / Plan Title
            </label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Transformer Architecture Revision"
              className={`w-full px-3 py-2 rounded-xl text-sm border focus:outline-none ${
                darkMode
                  ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                  : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
              }`}
              style={{ borderColor: `${activePalette.primary}40` }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                className={`block text-xs font-medium mb-1 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Subject
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject"
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none ${
                  darkMode
                    ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>
            <div>
              <label
                className={`block text-xs font-medium mb-1 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Time Slot <span className="opacity-60">(Optional)</span>
              </label>
              <input
                type="text"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                placeholder="Optional (e.g. 09:00 - 11:00)"
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none ${
                  darkMode
                    ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>
            <div>
              <label
                className={`block text-xs font-medium mb-1 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Target Date <span className="opacity-60">(Optional)</span>
              </label>
              <input
                type="text"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                placeholder="Optional (e.g. Nov 18)"
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none ${
                  darkMode
                    ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>
          </div>

          <div>
            <label
              className={`block text-xs font-medium mb-1 ${
                darkMode ? 'text-slate-300' : 'text-slate-700'
              }`}
            >
              Target Milestone
            </label>
            <input
              type="text"
              value={milestone}
              onChange={(e) => setMilestone(e.target.value)}
              placeholder="Specific outcome or problem set to finish..."
              className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none ${
                darkMode
                  ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                  : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
              }`}
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={closePlannerModal}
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
              {editingPlannerId ? 'Save Changes' : 'Save Study Plan'}
            </button>
          </div>
        </form>
      </DashboardModal>

      <div
        ref={plannerScrollRef}
        data-dashboard-scroll="true"
        className="flex flex-col gap-3 relative flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1"
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {filtered.map((p) => {
            const isDragging = plannerDrag.draggingId === p.id;
            return (
              <motion.div
                key={p.id}
                ref={plannerDrag.registerItem(p.id)}
                data-subcard-drag="true"
                draggable={false}
                onDragStart={(e) => e.preventDefault()}
                layout="position"
                initial={CARD_ITEM_INITIAL}
                animate={CARD_ITEM_ANIMATE}
                exit={CARD_ITEM_EXIT}
                transition={CARD_ITEM_TRANSITION}
                onPointerDown={(e) =>
                  plannerDrag.startDrag(e, p.id, p.title, `${p.subject} · ${p.progress}%`)
                }
                className={`dashboard-item-motion ${isDragging ? 'opacity-35' : ''}`}
              >
                <div className="p-4 rounded-xl border space-y-2.5 transition group/item liquid-glass-tile">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {onReorderPlanners && (
                        <span
                          className={`mt-0.5 shrink-0 opacity-35 group-hover/item:opacity-85 cursor-grab active:cursor-grabbing transition ${
                            darkMode ? 'text-slate-400' : 'text-slate-500'
                          }`}
                          title="Drag to rearrange"
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <div className="space-y-0.5 min-w-0">
                        <h4
                          className={`text-sm font-semibold truncate ${
                            darkMode ? 'text-slate-200' : 'text-slate-800'
                          }`}
                        >
                          {p.title}
                        </h4>
                        <p className="text-xs font-medium truncate" style={{ color: activePalette.primary }}>
                          {p.subject} · {p.timeSlot}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0" data-no-drag="true">
                      <span
                        className={`text-xs font-mono font-bold tabular-nums mr-0.5 ${
                          darkMode ? 'text-slate-300' : 'text-slate-700'
                        }`}
                      >
                        {p.progress}%
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeletePlanner(p.id)}
                        className={`p-1 rounded-lg opacity-60 group-hover/item:opacity-100 transition ${
                          darkMode
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                        }`}
                        title="Remove study plan"
                        aria-label="Remove study plan"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditPlanner(p)}
                        className={`p-1 rounded-lg opacity-60 group-hover/item:opacity-100 transition ${
                          darkMode
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                        }`}
                        title="Edit study plan"
                        aria-label="Edit study plan"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3" data-no-drag="true">
                    <div
                      className={`flex-1 h-1.5 rounded-full overflow-hidden ${
                        darkMode ? 'bg-slate-800' : 'bg-slate-200'
                      }`}
                    >
                      <div
                        className="h-full transition-all duration-300"
                        style={{
                          width: `${p.progress}%`,
                          background: `linear-gradient(to right, ${activePalette.primary}, ${activePalette.accent})`,
                        }}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={p.progress}
                      onChange={(e) => onUpdateProgress(p.id, Number(e.target.value))}
                      className="w-20 accent-current cursor-pointer"
                      style={{ color: activePalette.primary }}
                      aria-label={`Update progress for ${p.title}`}
                    />
                  </div>

                  <div
                    className={`flex items-center justify-between text-[11px] pt-0.5 ${
                      darkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    <span className="truncate max-w-[240px]">Target: {p.milestone}</span>
                    <span className="font-mono tabular-nums">{p.date}</span>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center text-center py-10 px-4 gap-3">
            <p className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              No active study plans yet. Create sprints with time slots and milestone tracking.
            </p>
            <button
              type="button"
              onClick={openAddPlanner}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-950 transition hover:opacity-90"
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
              }}
            >
              Create First Study Plan
            </button>
          </div>
        )}
      </div>

      {plannerDrag.ghost &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={plannerDrag.ghostNodeRef}
            className={`fixed top-0 left-0 z-[140] pointer-events-none rounded-xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-xl flex items-center gap-2 ${
              darkMode
                ? 'bg-slate-900/95 border-white/25 text-white'
                : 'bg-white/95 border-slate-300 text-slate-900'
            }`}
            style={{
              width: plannerDrag.ghost.width,
              borderColor: `${activePalette.primary}70`,
              transform: `translate3d(${plannerDrag.ghost.initialX}px, ${plannerDrag.ghost.initialY}px, 0) scale(1.015)`,
              willChange: 'transform',
            }}
          >
            <GripVertical className="w-3.5 h-3.5 shrink-0 opacity-70" />
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{plannerDrag.ghost.label}</div>
              {plannerDrag.ghost.sublabel && (
                <div className="text-[10px] font-mono opacity-70 truncate">
                  {plannerDrag.ghost.sublabel}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
});
