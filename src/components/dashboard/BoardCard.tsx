import React, { useMemo, useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence, Reorder, useDragControls } from 'motion/react';
import confetti from 'canvas-confetti';
import {
  Columns3,
  Plus,
  Check,
  ArrowRight,
  ChevronLeft,
  Pencil,
  Trash2,
  X,
  ListChecks,
  Palette,
  GripVertical,
  Sparkles,
} from 'lucide-react';
import {
  BoardChecklistItem,
  BoardColumn,
  BoardState,
  BoardTaskItem,
  ColorPalette,
} from '../../types';
import {
  BOARD_CATEGORY_PRESETS,
  BOARD_COLOR_SWATCHES,
  applyBoardPresetToState,
  createDefaultBoardState,
  formatBoardItemTimestamp,
  normalizeBoardState,
} from '../../utils/boardState';
import { useLowEndMode } from '../../utils/lowEndMode';
import { DashboardModal } from './DashboardModal';

interface BoardCardProps {
  boardState: BoardState;
  onChangeBoardState: (next: BoardState) => void;
  activePalette: ColorPalette;
  darkMode: boolean;
  cardTitle?: string;
  onEditTitle?: () => void;
}

export const BoardCard: React.FC<BoardCardProps> = React.memo(
  ({ boardState, onChangeBoardState, activePalette, darkMode, cardTitle, onEditTitle }) => {
    const [lowEndMode] = useLowEndMode();
    const normalized = useMemo(() => normalizeBoardState(boardState), [boardState]);
    const { columns, items } = normalized;

    // Inline quick-add per column (Notion / Trello style)
    const [quickAddColumnId, setQuickAddColumnId] = useState<string | null>(null);
    const [quickAddTitle, setQuickAddTitle] = useState('');
    const quickAddInputRef = useRef<HTMLInputElement | null>(null);

    // Drag-and-drop state (items across columns + Workspace-Studio category reorder)
    const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
    const [dragOverColId, setDragOverColId] = useState<string | null>(null);
    const [draggedColId, setDraggedColId] = useState<string | null>(null);

    // Category / Column modal
    const [showCategoryModal, setShowCategoryModal] = useState(false);
    const [editingColumnId, setEditingColumnId] = useState<string | null>(null);
    const [catTitleInput, setCatTitleInput] = useState('');
    const [catColorInput, setCatColorInput] = useState(BOARD_COLOR_SWATCHES[3].hex);

    // Task detail / checklist modal
    const [editingTaskItem, setEditingTaskItem] = useState<BoardTaskItem | null>(null);
    const [taskModalTitle, setTaskModalTitle] = useState('');
    const [taskModalNotes, setTaskModalNotes] = useState('');
    const [taskModalColumnId, setTaskModalColumnId] = useState('');
    const [taskModalColor, setTaskModalColor] = useState<string>('');
    const [taskModalChecklist, setTaskModalChecklist] = useState<BoardChecklistItem[]>([]);
    const [newChecklistLine, setNewChecklistLine] = useState('');

    // Inline color swatch popover per column + board category presets popover
    const [colorMenuColId, setColorMenuColId] = useState<string | null>(null);
    const [showPresetMenu, setShowPresetMenu] = useState(false);

    useEffect(() => {
      if (quickAddColumnId) {
        const t = window.setTimeout(() => quickAddInputRef.current?.focus(), 40);
        return () => window.clearTimeout(t);
      }
    }, [quickAddColumnId]);

    useEffect(() => {
      if (!colorMenuColId && !showPresetMenu) return;
      const handleClose = () => {
        setColorMenuColId(null);
        setShowPresetMenu(false);
      };
      window.addEventListener('pointerdown', handleClose);
      return () => window.removeEventListener('pointerdown', handleClose);
    }, [colorMenuColId, showPresetMenu]);

    const itemsByColumn = useMemo(() => {
      const map = new Map<string, BoardTaskItem[]>();
      columns.forEach((col) => map.set(col.id, []));
      const fallbackId = columns[0]?.id;
      items.forEach((item) => {
        const targetId = map.has(item.columnId) ? item.columnId : fallbackId;
        if (targetId) {
          map.get(targetId)!.push(item);
        }
      });
      for (const list of map.values()) {
        list.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
      }
      return map;
    }, [columns, items]);

    const lastColumnId = columns[columns.length - 1]?.id;
    const doneCount = lastColumnId ? (itemsByColumn.get(lastColumnId)?.length ?? 0) : 0;
    const activeCount = Math.max(0, items.length - doneCount);

    const commitState = (nextCols: BoardColumn[], nextItems: BoardTaskItem[]) => {
      onChangeBoardState(
        normalizeBoardState({
          columns: nextCols.length > 0 ? nextCols : createDefaultBoardState().columns,
          items: nextItems,
        })
      );
    };

    const handleQuickAddSubmit = (colId: string, e?: React.FormEvent) => {
      e?.preventDefault();
      const cleaned = quickAddTitle.trim();
      if (!cleaned) {
        setQuickAddColumnId(null);
        return;
      }
      const existingInCol = itemsByColumn.get(colId) || [];
      const newItem: BoardTaskItem = {
        id: `bitem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        columnId: colId,
        title: cleaned,
        createdAt: Date.now(),
        order: existingInCol.length,
      };
      commitState(columns, [...items, newItem]);
      setQuickAddTitle('');
      requestAnimationFrame(() => quickAddInputRef.current?.focus());
    };

    const handleProgressTask = (item: BoardTaskItem, direction: 1 | -1 = 1) => {
      const colIndex = columns.findIndex((c) => c.id === item.columnId);
      if (colIndex === -1) return;

      let targetColIndex = colIndex + direction;
      if (direction === 1 && colIndex === columns.length - 1) {
        // Already in the final ("Done") category: clicking toggles back one step if available
        if (columns.length <= 1) return;
        targetColIndex = colIndex - 1;
      }
      if (targetColIndex < 0 || targetColIndex >= columns.length) return;

      const targetCol = columns[targetColIndex];
      const targetOrder = (itemsByColumn.get(targetCol.id)?.length ?? 0);
      const nextItems = items.map((it) =>
        it.id === item.id ? { ...it, columnId: targetCol.id, order: targetOrder } : it
      );
      commitState(columns, nextItems);

      // Subtle celebration when reaching the final category
      if (direction === 1 && targetColIndex === columns.length - 1 && !lowEndMode) {
        confetti({
          particleCount: 28,
          spread: 52,
          origin: { y: 0.78 },
          colors: [targetCol.color, activePalette.primary, activePalette.accent, '#ffffff'],
        });
      }
    };

    const handleMoveTaskToColumn = (itemId: string, targetColumnId: string) => {
      if (!columns.some((c) => c.id === targetColumnId)) return;
      const current = items.find((i) => i.id === itemId);
      if (!current || current.columnId === targetColumnId) return;
      const targetColIndex = columns.findIndex((c) => c.id === targetColumnId);
      const targetOrder = itemsByColumn.get(targetColumnId)?.length ?? 0;
      const nextItems = items.map((it) =>
        it.id === itemId ? { ...it, columnId: targetColumnId, order: targetOrder } : it
      );
      commitState(columns, nextItems);
      if (targetColIndex === columns.length - 1 && !lowEndMode) {
        confetti({
          particleCount: 24,
          spread: 48,
          origin: { y: 0.78 },
          colors: [columns[targetColIndex].color, activePalette.primary, '#ffffff'],
        });
      }
    };

    const handleDeleteItem = (itemId: string) => {
      commitState(
        columns,
        items.filter((it) => it.id !== itemId)
      );
    };

    const openAddCategory = () => {
      setEditingColumnId(null);
      setCatTitleInput('');
      setCatColorInput(BOARD_COLOR_SWATCHES[columns.length % BOARD_COLOR_SWATCHES.length].hex);
      setShowCategoryModal(true);
    };

    const openEditCategory = (col: BoardColumn) => {
      setEditingColumnId(col.id);
      setCatTitleInput(col.title);
      setCatColorInput(col.color);
      setShowCategoryModal(true);
    };

    const handleSaveCategory = (e: React.FormEvent) => {
      e.preventDefault();
      const title = catTitleInput.trim();
      if (!title) return;

      if (editingColumnId) {
        const nextCols = columns.map((c) =>
          c.id === editingColumnId ? { ...c, title, color: catColorInput } : c
        );
        commitState(nextCols, items);
      } else {
        const newCol: BoardColumn = {
          id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          title,
          color: catColorInput,
          order: columns.length,
        };
        commitState([...columns, newCol], items);
      }
      setShowCategoryModal(false);
    };

    const handleColumnColorQuickChange = (colId: string, hex: string) => {
      commitState(
        columns.map((c) => (c.id === colId ? { ...c, color: hex } : c)),
        items
      );
      setColorMenuColId(null);
    };

    const handleReorderColumns = (nextColumns: BoardColumn[]) => {
      commitState(
        nextColumns.map((c, idx) => ({ ...c, order: idx })),
        items
      );
    };

    const handleDeleteColumn = (colId: string) => {
      if (columns.length <= 1) return;
      const remainingCols = columns
        .filter((c) => c.id !== colId)
        .map((c, idx) => ({ ...c, order: idx }));
      const fallbackColId = remainingCols[0].id;
      const nextItems = items.map((it) =>
        it.columnId === colId ? { ...it, columnId: fallbackColId } : it
      );
      commitState(remainingCols, nextItems);
    };

    const openEditTaskModal = (item: BoardTaskItem) => {
      setEditingTaskItem(item);
      setTaskModalTitle(item.title);
      setTaskModalNotes(item.notes || '');
      setTaskModalColumnId(item.columnId);
      setTaskModalColor(item.color || '');
      setTaskModalChecklist(item.checklist ? item.checklist.map((ch) => ({ ...ch })) : []);
      setNewChecklistLine('');
    };

    const handleSaveTaskModal = (e: React.FormEvent) => {
      e.preventDefault();
      if (!editingTaskItem || !taskModalTitle.trim()) return;
      const nextItems = items.map((it) =>
        it.id === editingTaskItem.id
          ? {
              ...it,
              title: taskModalTitle.trim(),
              notes: taskModalNotes.trim() || undefined,
              columnId: taskModalColumnId || it.columnId,
              color: taskModalColor || undefined,
              checklist: taskModalChecklist.length > 0 ? taskModalChecklist : undefined,
            }
          : it
      );
      commitState(columns, nextItems);
      setEditingTaskItem(null);
    };

    const handleAddChecklistLine = () => {
      const cleaned = newChecklistLine.trim();
      if (!cleaned) return;
      setTaskModalChecklist((prev) => [
        ...prev,
        { id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, text: cleaned, done: false },
      ]);
      setNewChecklistLine('');
    };

    const itemSpring = lowEndMode
      ? { duration: 0.16, ease: [0.22, 1, 0.36, 1] as const }
      : { type: 'spring' as const, stiffness: 420, damping: 32, mass: 0.72 };

    return (
      <div className="flex flex-col gap-3.5 h-full min-h-0">
        {/* Card Header (Aligned to Aether Dashboard card pattern) */}
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Columns3 className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />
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
                  {cardTitle || 'Board'}
                </h3>
              </button>
            ) : (
              <h3
                className={`text-base font-bold truncate ${
                  darkMode ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                {cardTitle || 'Board'}
              </h3>
            )}
            <div
              className={`hidden sm:flex items-center gap-1.5 text-xs tabular-nums ${
                darkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              <span aria-hidden="true">·</span>
              <span>{activeCount} active</span>
              <span aria-hidden="true">/</span>
              <span>{doneCount} done</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="relative" onPointerDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setShowPresetMenu((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                  darkMode
                    ? 'bg-white/[0.05] border-white/15 text-slate-200 hover:bg-white/10'
                    : 'bg-white/85 border-slate-300 text-slate-700 hover:bg-white'
                }`}
                style={
                  showPresetMenu
                    ? {
                        borderColor: `${activePalette.primary}80`,
                        color: activePalette.primary,
                      }
                    : undefined
                }
                title="Switch Board category preset"
              >
                <Sparkles className="w-3 h-3" style={{ color: activePalette.primary }} />
                <span>Presets</span>
              </button>

              <AnimatePresence>
                {showPresetMenu && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.96 }}
                    transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                    className={`absolute right-0 top-full mt-1.5 w-64 rounded-2xl border p-1.5 shadow-2xl backdrop-blur-xl z-40 space-y-1 ${
                      darkMode
                        ? 'bg-slate-950/95 border-white/15 text-slate-100'
                        : 'bg-white/95 border-slate-200 text-slate-900'
                    }`}
                  >
                    <p
                      className={`px-2.5 pt-1 pb-0.5 text-[10px] font-mono uppercase tracking-wider ${
                        darkMode ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      Category Presets
                    </p>
                    {BOARD_CATEGORY_PRESETS.map((preset) => {
                      const isActivePreset =
                        columns.length === preset.columns.length &&
                        preset.columns.every(
                          (pc, idx) =>
                            columns[idx]?.title.trim().toLowerCase() ===
                            pc.title.trim().toLowerCase()
                        );
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            onChangeBoardState(applyBoardPresetToState(normalized, preset.id));
                            setShowPresetMenu(false);
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-xl border transition cursor-pointer space-y-1 ${
                            isActivePreset
                              ? darkMode
                                ? 'bg-white/[0.08]'
                                : 'bg-slate-100/90'
                              : darkMode
                              ? 'border-transparent hover:bg-white/[0.06]'
                              : 'border-transparent hover:bg-slate-100'
                          }`}
                          style={
                            isActivePreset
                              ? { borderColor: `${activePalette.primary}70` }
                              : undefined
                          }
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold">{preset.name}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              {preset.columns.map((pc) => (
                                <span
                                  key={pc.idSuffix}
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: pc.color }}
                                />
                              ))}
                            </div>
                          </div>
                          <p
                            className={`text-[10px] font-mono truncate ${
                              darkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            {preset.tagline}
                          </p>
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={openAddCategory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-950 transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0"
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                boxShadow: lowEndMode ? undefined : `0 4px 16px ${activePalette.primary}40`,
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Category</span>
            </button>
          </div>
        </div>

        {/* Kanban Board Columns Canvas (Workspace Studio horizontal drag-reorder physics) */}
        <Reorder.Group
          as="div"
          axis="x"
          values={columns}
          onReorder={handleReorderColumns}
          layoutScroll
          data-card-scroll-area="true"
          className="flex-1 min-h-0 flex items-stretch gap-3 overflow-x-auto overflow-y-hidden pt-1.5 pb-1 pr-0.5 custom-scrollbar [scroll-behavior:auto]"
        >
          {columns.map((col, colIndex) => (
            <BoardCategoryColumn
              key={col.id}
              col={col}
              colIndex={colIndex}
              columns={columns}
              colItems={itemsByColumn.get(col.id) || []}
              draggedItemId={draggedItemId}
              setDraggedItemId={setDraggedItemId}
              dragOverColId={dragOverColId}
              setDragOverColId={setDragOverColId}
              draggedColId={draggedColId}
              setDraggedColId={setDraggedColId}
              colorMenuColId={colorMenuColId}
              setColorMenuColId={setColorMenuColId}
              quickAddColumnId={quickAddColumnId}
              setQuickAddColumnId={setQuickAddColumnId}
              quickAddTitle={quickAddTitle}
              setQuickAddTitle={setQuickAddTitle}
              quickAddInputRef={quickAddInputRef}
              darkMode={darkMode}
              lowEndMode={lowEndMode}
              itemSpring={itemSpring}
              onDropItem={handleMoveTaskToColumn}
              onEditCategory={openEditCategory}
              onDeleteCategory={handleDeleteColumn}
              onColumnColorQuickChange={handleColumnColorQuickChange}
              onQuickAddSubmit={handleQuickAddSubmit}
              onProgressTask={handleProgressTask}
              onEditTaskModal={openEditTaskModal}
              onDeleteItem={handleDeleteItem}
            />
          ))}
        </Reorder.Group>

        {/* Add / Edit Category Modal */}
        <DashboardModal
          isOpen={showCategoryModal}
          onClose={() => setShowCategoryModal(false)}
          title={editingColumnId ? 'Customize Category' : 'New Board Category'}
          subtitle="Categories sort tasks left-to-right as you advance them"
          icon={<Palette className="w-4 h-4" />}
          activePalette={activePalette}
          darkMode={darkMode}
        >
          <form onSubmit={handleSaveCategory} className="space-y-4">
            <div>
              <label
                className={`block text-xs font-medium mb-1.5 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Category Name
              </label>
              <input
                type="text"
                autoFocus
                required
                value={catTitleInput}
                onChange={(e) => setCatTitleInput(e.target.value)}
                placeholder="e.g., Backlog, Review, Testing"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${
                  darkMode
                    ? 'bg-slate-900/75 border-white/15 text-white placeholder:text-slate-500'
                    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                }`}
              />
            </div>

            <div>
              <label
                className={`block text-xs font-medium mb-2 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Color Code
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {BOARD_COLOR_SWATCHES.map((sw) => {
                  const selected = catColorInput.toLowerCase() === sw.hex.toLowerCase();
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => setCatColorInput(sw.hex)}
                      title={sw.label}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                        selected ? 'ring-2 ring-offset-2 ring-slate-400' : ''
                      }`}
                      style={{
                        backgroundColor: sw.hex,
                        boxShadow: lowEndMode ? undefined : `0 0 12px ${sw.hex}75`,
                      }}
                    >
                      {selected && <Check className="w-3.5 h-3.5 text-white" />}
                    </button>
                  );
                })}
                <label
                  title="Pick any custom hex color"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs cursor-pointer ${
                    darkMode
                      ? 'border-white/15 bg-white/5 text-slate-300'
                      : 'border-slate-300 bg-slate-50 text-slate-700'
                  }`}
                >
                  <input
                    type="color"
                    value={catColorInput}
                    onChange={(e) => setCatColorInput(e.target.value)}
                    className="w-4 h-4 rounded border-0 bg-transparent cursor-pointer"
                  />
                  <span className="font-mono text-[11px]">{catColorInput}</span>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              {editingColumnId && columns.length > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    handleDeleteColumn(editingColumnId);
                    setShowCategoryModal(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-400 hover:bg-rose-500/10 cursor-pointer transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Category</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCategoryModal(false)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                    darkMode
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 cursor-pointer hover:opacity-90 transition"
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                >
                  {editingColumnId ? 'Save Category' : 'Add Category'}
                </button>
              </div>
            </div>
          </form>
        </DashboardModal>

        {/* Edit Task & Checklist Modal */}
        <DashboardModal
          isOpen={Boolean(editingTaskItem)}
          onClose={() => setEditingTaskItem(null)}
          title="Edit Board Card"
          subtitle="Adjust stage, color bar, notes, or checklist items"
          icon={<GripVertical className="w-4 h-4" />}
          activePalette={activePalette}
          darkMode={darkMode}
        >
          {editingTaskItem && (
            <form onSubmit={handleSaveTaskModal} className="space-y-4">
              <div>
                <label
                  className={`block text-xs font-medium mb-1.5 ${
                    darkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  Task Title
                </label>
                <input
                  type="text"
                  required
                  value={taskModalTitle}
                  onChange={(e) => setTaskModalTitle(e.target.value)}
                  className={`w-full px-3.5 py-2 rounded-xl border text-sm focus:outline-none ${
                    darkMode
                      ? 'bg-slate-900/75 border-white/15 text-white'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label
                  className={`block text-xs font-medium mb-1.5 ${
                    darkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  Stage Category
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {columns.map((c) => {
                    const active = taskModalColumnId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setTaskModalColumnId(c.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium border inline-flex items-center gap-1.5 cursor-pointer transition ${
                          active
                            ? darkMode
                              ? 'bg-white/12 text-white'
                              : 'bg-slate-900/5 text-slate-950'
                            : darkMode
                            ? 'border-white/10 text-slate-400 hover:text-slate-200'
                            : 'border-slate-200 text-slate-600 hover:text-slate-900'
                        }`}
                        style={
                          active
                            ? {
                                borderColor: c.color,
                                boxShadow: lowEndMode ? undefined : `0 0 12px ${c.color}40`,
                              }
                            : undefined
                        }
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: c.color }}
                        />
                        <span>{c.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  className={`block text-xs font-medium mb-1.5 ${
                    darkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={taskModalNotes}
                  onChange={(e) => setTaskModalNotes(e.target.value)}
                  placeholder="Optional details or links..."
                  className={`w-full px-3.5 py-2 rounded-xl border text-xs focus:outline-none resize-none ${
                    darkMode
                      ? 'bg-slate-900/75 border-white/15 text-white placeholder:text-slate-500'
                      : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                  }`}
                />
              </div>

              <div>
                <label
                  className={`block text-xs font-medium mb-1.5 ${
                    darkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  Card Accent Bar
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTaskModalColor('')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                      !taskModalColor
                        ? darkMode
                          ? 'border-white/40 bg-white/10 text-white'
                          : 'border-slate-700 bg-slate-100 text-slate-900'
                        : darkMode
                        ? 'border-white/10 text-slate-400'
                        : 'border-slate-200 text-slate-500'
                    }`}
                  >
                    Match Column
                  </button>
                  {BOARD_COLOR_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => setTaskModalColor(sw.hex)}
                      title={sw.label}
                      className={`w-5 h-5 rounded-full flex items-center justify-center cursor-pointer transition-transform hover:scale-110 ${
                        taskModalColor.toLowerCase() === sw.hex.toLowerCase()
                          ? 'ring-2 ring-offset-1 ring-slate-400'
                          : ''
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    >
                      {taskModalColor.toLowerCase() === sw.hex.toLowerCase() && (
                        <Check className="w-2.5 h-2.5 text-white" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  className={`block text-xs font-medium mb-1.5 ${
                    darkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  Checklist
                </label>
                <div className="space-y-1.5">
                  {taskModalChecklist.map((ch) => (
                    <div key={ch.id} className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setTaskModalChecklist((prev) =>
                            prev.map((x) => (x.id === ch.id ? { ...x, done: !x.done } : x))
                          )
                        }
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                          ch.done
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : darkMode
                            ? 'border-white/25'
                            : 'border-slate-300'
                        }`}
                      >
                        {ch.done && <Check className="w-2.5 h-2.5" />}
                      </button>
                      <span
                        className={`text-xs flex-1 ${
                          ch.done
                            ? 'line-through text-slate-400'
                            : darkMode
                            ? 'text-slate-200'
                            : 'text-slate-800'
                        }`}
                      >
                        {ch.text}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setTaskModalChecklist((prev) => prev.filter((x) => x.id !== ch.id))
                        }
                        className="text-slate-400 hover:text-rose-400 p-0.5 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={newChecklistLine}
                      onChange={(e) => setNewChecklistLine(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddChecklistLine();
                        }
                      }}
                      placeholder="Add checklist step..."
                      className={`flex-1 px-3 py-1.5 rounded-xl border text-xs focus:outline-none ${
                        darkMode
                          ? 'bg-slate-900/60 border-white/15 text-white placeholder:text-slate-500'
                          : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={handleAddChecklistLine}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
                        darkMode
                          ? 'border-white/15 text-slate-200 hover:bg-white/10'
                          : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    handleDeleteItem(editingTaskItem.id);
                    setEditingTaskItem(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingTaskItem(null)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                      darkMode
                        ? 'text-slate-300 hover:bg-white/10'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 cursor-pointer hover:opacity-90 transition"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                  >
                    Save Changes
                  </button>
                </div>
              </div>
            </form>
          )}
        </DashboardModal>
      </div>
    );
  }
);

interface BoardCategoryColumnProps {
  col: BoardColumn;
  colIndex: number;
  columns: BoardColumn[];
  colItems: BoardTaskItem[];
  draggedItemId: string | null;
  setDraggedItemId: React.Dispatch<React.SetStateAction<string | null>>;
  dragOverColId: string | null;
  setDragOverColId: React.Dispatch<React.SetStateAction<string | null>>;
  draggedColId: string | null;
  setDraggedColId: React.Dispatch<React.SetStateAction<string | null>>;
  colorMenuColId: string | null;
  setColorMenuColId: React.Dispatch<React.SetStateAction<string | null>>;
  quickAddColumnId: string | null;
  setQuickAddColumnId: React.Dispatch<React.SetStateAction<string | null>>;
  quickAddTitle: string;
  setQuickAddTitle: React.Dispatch<React.SetStateAction<string>>;
  quickAddInputRef: React.RefObject<HTMLInputElement | null>;
  darkMode: boolean;
  lowEndMode: boolean;
  itemSpring:
    | { duration: number; ease: readonly [number, number, number, number] }
    | { type: 'spring'; stiffness: number; damping: number; mass: number };
  onDropItem: (itemId: string, colId: string) => void;
  onEditCategory: (col: BoardColumn) => void;
  onDeleteCategory: (colId: string) => void;
  onColumnColorQuickChange: (colId: string, hex: string) => void;
  onQuickAddSubmit: (colId: string, e?: React.FormEvent) => void;
  onProgressTask: (item: BoardTaskItem, dir: 1 | -1) => void;
  onEditTaskModal: (item: BoardTaskItem) => void;
  onDeleteItem: (itemId: string) => void;
}

const BoardCategoryColumn: React.FC<BoardCategoryColumnProps> = React.memo(({
  col,
  colIndex,
  columns,
  colItems,
  draggedItemId,
  setDraggedItemId,
  dragOverColId,
  setDragOverColId,
  draggedColId,
  setDraggedColId,
  colorMenuColId,
  setColorMenuColId,
  quickAddColumnId,
  setQuickAddColumnId,
  quickAddTitle,
  setQuickAddTitle,
  quickAddInputRef,
  darkMode,
  lowEndMode,
  itemSpring,
  onDropItem,
  onEditCategory,
  onDeleteCategory,
  onColumnColorQuickChange,
  onQuickAddSubmit,
  onProgressTask,
  onEditTaskModal,
  onDeleteItem,
}) => {
  const dragControls = useDragControls();
  const isFinalColumn = colIndex === columns.length - 1;
  const nextColumn = !isFinalColumn ? columns[colIndex + 1] : null;
  const isDragTarget = dragOverColId === col.id && draggedItemId !== null;
  const isDraggingColumn = draggedColId === col.id;

  return (
    <Reorder.Item
      as="div"
      key={col.id}
      value={col}
      layout="position"
      dragListener={false}
      dragControls={dragControls}
      data-subcard-drag="true"
      transition={{
        layout: {
          type: 'spring',
          stiffness: 220,
          damping: 26,
          mass: 0.9,
        },
      }}
      dragTransition={{
        bounceStiffness: 240,
        bounceDamping: 26,
        power: 0.18,
        timeConstant: 240,
      }}
      whileHover={
        lowEndMode
          ? undefined
          : {
              y: -4,
              scale: 1.015,
              transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] },
            }
      }
      whileDrag={{
        scale: 1.03,
        y: -6,
        zIndex: 60,
        transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] },
      }}
      onDragStart={() => setDraggedColId(col.id)}
      onDragEnd={() => setDraggedColId(null)}
      onDragOver={(e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        if (dragOverColId !== col.id) setDragOverColId(col.id);
      }}
      onDragLeave={(e: React.DragEvent<HTMLDivElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragOverColId(null);
        }
      }}
      onDrop={(e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        const droppedId = e.dataTransfer.getData('text/plain') || draggedItemId;
        if (droppedId) {
          onDropItem(droppedId, col.id);
        }
        setDraggedItemId(null);
        setDragOverColId(null);
      }}
      style={{
        willChange: 'transform',
        borderColor: isDraggingColumn
          ? `${col.color}bb`
          : isDragTarget
          ? `${col.color}99`
          : `${col.color}36`,
        background: darkMode
          ? `linear-gradient(180deg, ${col.color}18 0%, rgba(15, 23, 42, 0.42) 48%, rgba(15, 23, 42, 0.52) 100%)`
          : `linear-gradient(180deg, ${col.color}16 0%, rgba(255, 255, 255, 0.72) 48%, rgba(248, 250, 252, 0.85) 100%)`,
        boxShadow: isDraggingColumn
          ? `0 18px 40px -10px ${col.color}55, inset 0 1px 0 ${col.color}48`
          : isDragTarget
          ? `0 0 28px -4px ${col.color}55, inset 0 1px 0 ${col.color}40`
          : lowEndMode
          ? undefined
          : `0 6px 24px -12px ${col.color}38, inset 0 1px 0 ${col.color}28`,
      }}
      className={`relative flex flex-col min-w-[238px] flex-1 basis-[240px] max-h-full rounded-2xl border transition-[border-color,box-shadow,background] duration-200 overflow-hidden select-none ${
        isDraggingColumn ? 'z-50' : ''
      }`}
    >
      {/* Glowing Top Color Bar */}
      <div
        className="h-1 w-full shrink-0"
        style={{
          backgroundColor: col.color,
          boxShadow: lowEndMode ? undefined : `0 2px 14px ${col.color}88`,
        }}
      />

      {/* Column Header (Drag Handle Strip for Workspace Studio Column Reordering) */}
      <div
        onPointerDown={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('button, input, textarea, a')) return;
          e.stopPropagation();
          dragControls.start(e);
        }}
        title={columns.length > 1 ? 'Drag category to reorder' : undefined}
        className={`group/colhdr px-3 pt-2.5 pb-2 flex items-center justify-between gap-1.5 shrink-0 ${
          columns.length > 1
            ? isDraggingColumn
              ? 'cursor-grabbing'
              : 'cursor-grab active:cursor-grabbing'
            : ''
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {columns.length > 1 && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                dragControls.start(e);
              }}
              title="Drag category to reorder"
              aria-label={`Drag ${col.title} to reorder`}
              className={`p-0.5 -ml-1 rounded transition-opacity cursor-grab active:cursor-grabbing shrink-0 ${
                darkMode
                  ? 'text-slate-500 opacity-60 group-hover/colhdr:opacity-100 hover:text-slate-200'
                  : 'text-slate-400 opacity-65 group-hover/colhdr:opacity-100 hover:text-slate-700'
              }`}
            >
              <GripVertical className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setColorMenuColId((prev) => (prev === col.id ? null : col.id));
            }}
            title="Change category color"
            className="w-3 h-3 rounded-full shrink-0 transition-transform hover:scale-125 cursor-pointer"
            style={{
              backgroundColor: col.color,
              boxShadow: lowEndMode ? undefined : `0 0 10px ${col.color}aa`,
            }}
          />
          <button
            type="button"
            onClick={() => onEditCategory(col)}
            title="Rename or customize category"
            className="min-w-0 text-left cursor-pointer group/coltitle"
          >
            <span
              className={`text-xs font-bold tracking-tight truncate block group-hover/coltitle:underline decoration-dotted underline-offset-2 ${
                darkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              {col.title}
            </span>
          </button>
          <span
            className={`text-[11px] font-mono tabular-nums ${
              darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {colItems.length}
          </span>
        </div>

        {/* Quick Column Controls (Add Card + Direct Category Delete) */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setQuickAddColumnId(col.id);
              setQuickAddTitle('');
            }}
            title={`Add card to ${col.title}`}
            className={`p-1 rounded-lg transition cursor-pointer ${
              darkMode
                ? 'text-slate-400 hover:text-white hover:bg-white/10'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-900/5'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          {columns.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteCategory(col.id);
              }}
              title={`Delete ${col.title} category`}
              aria-label={`Delete ${col.title} category`}
              className={`p-1 rounded-lg transition cursor-pointer ${
                darkMode
                  ? 'text-slate-500 hover:text-rose-400 hover:bg-rose-500/12'
                  : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Color Picker Popover */}
      <AnimatePresence>
        {colorMenuColId === col.id && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            transition={{ duration: 0.14 }}
            onPointerDown={(e) => e.stopPropagation()}
            className={`mx-2.5 mb-2 p-2 rounded-xl border flex flex-wrap items-center gap-1.5 z-20 ${
              darkMode
                ? 'bg-slate-950/95 border-white/15 shadow-xl'
                : 'bg-white/95 border-slate-200 shadow-lg'
            }`}
          >
            {BOARD_COLOR_SWATCHES.map((sw) => (
              <button
                key={sw.hex}
                type="button"
                onClick={() => onColumnColorQuickChange(col.id, sw.hex)}
                title={sw.label}
                className={`w-5 h-5 rounded-full transition-transform hover:scale-110 cursor-pointer flex items-center justify-center ${
                  col.color.toLowerCase() === sw.hex.toLowerCase()
                    ? 'ring-2 ring-offset-1 ring-white/80'
                    : ''
                }`}
                style={{
                  backgroundColor: sw.hex,
                  boxShadow: lowEndMode ? undefined : `0 0 8px ${sw.hex}66`,
                }}
              >
                {col.color.toLowerCase() === sw.hex.toLowerCase() && (
                  <Check className="w-2.5 h-2.5 text-white drop-shadow" />
                )}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Scrollable Cards List Inside Column */}
      <div
        data-card-scroll-area="true"
        className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-2 space-y-2 custom-scrollbar"
      >
        <AnimatePresence initial={false} mode="popLayout">
          {colItems.map((item) => {
            const barColor = item.color || col.color;
            const checklistTotal = item.checklist?.length || 0;
            const checklistDone = item.checklist?.filter((ch) => ch.done).length || 0;

            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: 8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.14 } }}
                transition={itemSpring}
                draggable
                onDragStart={(e) => {
                  const dt = (e as unknown as React.DragEvent<HTMLDivElement>).dataTransfer;
                  if (dt) {
                    dt.setData('text/plain', item.id);
                    dt.effectAllowed = 'move';
                  }
                  setDraggedItemId(item.id);
                }}
                onDragEnd={() => {
                  setDraggedItemId(null);
                  setDragOverColId(null);
                }}
                style={{
                  borderColor:
                    draggedItemId === item.id
                      ? `${barColor}88`
                      : darkMode
                      ? `${barColor}2a`
                      : `${barColor}30`,
                  boxShadow: lowEndMode ? undefined : `0 4px 14px -8px ${barColor}45`,
                }}
                className={`group/item relative rounded-xl border p-2.5 transition-[border-color,background-color,box-shadow] duration-200 select-text ${
                  darkMode ? 'bg-slate-900/75 hover:bg-slate-900/95' : 'bg-white/90 hover:bg-white'
                } ${draggedItemId === item.id ? 'opacity-65 scale-[0.98]' : ''}`}
              >
                {/* Subtle Trello Color Bar + Row Controls */}
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div
                    className="w-8 h-1 rounded-full shrink-0"
                    style={{
                      backgroundColor: barColor,
                      boxShadow: lowEndMode ? undefined : `0 0 8px ${barColor}80`,
                    }}
                  />
                  <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover/item:opacity-100 transition-opacity">
                    {colIndex > 0 && (
                      <button
                        type="button"
                        onClick={() => onProgressTask(item, -1)}
                        title={`Move back to ${columns[colIndex - 1].title}`}
                        className={`p-1 rounded-md transition cursor-pointer ${
                          darkMode
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        <ChevronLeft className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditTaskModal(item)}
                      title="Edit task & checklist"
                      className={`p-1 rounded-md transition cursor-pointer ${
                        darkMode
                          ? 'text-slate-400 hover:text-white hover:bg-white/10'
                          : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      title="Delete card"
                      className={`p-1 rounded-md transition cursor-pointer ${
                        darkMode
                          ? 'text-slate-500 hover:text-rose-400 hover:bg-rose-500/10'
                          : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                      }`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Task Content + Primary "Done / Advance" Progression Button */}
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => onProgressTask(item, 1)}
                    title={
                      nextColumn
                        ? `Mark done → move to ${nextColumn.title}`
                        : columns.length > 1
                        ? `Completed · Click to move back to ${columns[colIndex - 1].title}`
                        : 'Completed'
                    }
                    style={
                      isFinalColumn
                        ? {
                            backgroundColor: col.color,
                            borderColor: col.color,
                            boxShadow: lowEndMode ? undefined : `0 0 12px ${col.color}70`,
                          }
                        : {
                            borderColor: nextColumn ? `${nextColumn.color}aa` : `${col.color}aa`,
                          }
                    }
                    className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all duration-150 cursor-pointer group/done active:scale-90 ${
                      isFinalColumn
                        ? 'text-white'
                        : darkMode
                        ? 'bg-slate-950/60 hover:bg-white/10'
                        : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    {isFinalColumn ? (
                      <Check className="w-3 h-3 stroke-[3]" />
                    ) : (
                      <Check
                        className="w-2.5 h-2.5 opacity-35 group-hover/done:opacity-100 transition-opacity stroke-[2.75]"
                        style={{ color: nextColumn ? nextColumn.color : col.color }}
                      />
                    )}
                  </button>

                  <div
                    onClick={() => onEditTaskModal(item)}
                    className="flex-1 min-w-0 cursor-pointer"
                  >
                    <p
                      className={`text-[13px] font-medium leading-snug break-words ${
                        isFinalColumn
                          ? darkMode
                            ? 'text-slate-400 line-through decoration-slate-500/70'
                            : 'text-slate-500 line-through decoration-slate-400'
                          : darkMode
                          ? 'text-slate-100'
                          : 'text-slate-900'
                      }`}
                    >
                      {item.title}
                    </p>

                    {item.notes && (
                      <p
                        className={`mt-1 text-[11px] leading-snug line-clamp-2 ${
                          darkMode ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        {item.notes}
                      </p>
                    )}

                    {/* Clean unboxed Notion/Trello metadata footer */}
                    <div
                      className={`mt-1.5 flex items-center justify-between gap-2 text-[10.5px] tabular-nums ${
                        darkMode ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="truncate">{formatBoardItemTimestamp(item.createdAt)}</span>
                        {checklistTotal > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className="inline-flex items-center gap-1 font-medium shrink-0"
                              style={checklistDone === checklistTotal ? { color: '#10b981' } : undefined}
                            >
                              <ListChecks className="w-3 h-3" />
                              <span>
                                {checklistDone}/{checklistTotal}
                              </span>
                            </span>
                          </>
                        )}
                      </div>

                      {nextColumn && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onProgressTask(item, 1);
                          }}
                          className="opacity-0 group-hover/item:opacity-100 transition-opacity inline-flex items-center gap-0.5 text-[10px] font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                          style={{ color: nextColumn.color }}
                          title={`Advance to ${nextColumn.title}`}
                        >
                          <span>{nextColumn.title}</span>
                          <ArrowRight className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {/* Empty state for a blank column */}
        {colItems.length === 0 && quickAddColumnId !== col.id && (
          <div
            className={`py-5 px-3 text-center text-[11px] rounded-xl border border-dashed ${
              darkMode ? 'border-white/10 text-slate-500' : 'border-slate-300/70 text-slate-400'
            }`}
          >
            Drop cards here or add below
          </div>
        )}

        {/* Inline Quick-Add Form */}
        {quickAddColumnId === col.id && (
          <form
            onSubmit={(e) => onQuickAddSubmit(col.id, e)}
            className={`p-2 rounded-xl border space-y-2 ${
              darkMode ? 'bg-slate-900/90 border-white/15' : 'bg-white border-slate-300 shadow-sm'
            }`}
          >
            <input
              ref={quickAddInputRef}
              type="text"
              value={quickAddTitle}
              onChange={(e) => setQuickAddTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setQuickAddColumnId(null);
                  setQuickAddTitle('');
                }
              }}
              placeholder={`Add to ${col.title}...`}
              className={`w-full bg-transparent text-xs focus:outline-none ${
                darkMode
                  ? 'text-white placeholder:text-slate-500'
                  : 'text-slate-900 placeholder:text-slate-400'
              }`}
            />
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setQuickAddColumnId(null);
                  setQuickAddTitle('');
                }}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                  darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer hover:opacity-90 transition"
                style={{ backgroundColor: col.color }}
              >
                Add card
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Trello-style "+ Add a card" Footer */}
      {quickAddColumnId !== col.id && (
        <button
          type="button"
          onClick={() => {
            setQuickAddColumnId(col.id);
            setQuickAddTitle('');
          }}
          className={`mx-2.5 mb-2.5 px-2.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap ${
            darkMode
              ? 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.06]'
              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-900/[0.05]'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add a card</span>
        </button>
      )}
    </Reorder.Item>
  );
});
BoardCategoryColumn.displayName = 'BoardCategoryColumn';
