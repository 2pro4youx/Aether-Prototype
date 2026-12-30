import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react';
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
  Link2,
  Unlink,
  RotateCcw,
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
  resolveBoardCompletionTarget,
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

    // Interactive Linking Arrows Mode (column -> column & task -> column completion routing)
    type ActiveLinkSource = {
      kind: 'column' | 'item';
      id: string;
      sourceColId: string;
      label: string;
      color: string;
    };
    type RenderedArrow = {
      id: string;
      kind: 'column' | 'item' | 'default';
      sourceId: string;
      targetId: string;
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      midX: number;
      midY: number;
      d: string;
      angleDeg: number;
      colorStart: string;
      colorEnd: string;
      label: string;
    };

    const [isLinkMode, setIsLinkMode] = useState(false);
    const [linkSource, setLinkSource] = useState<ActiveLinkSource | null>(null);
    const [isDraggingLink, setIsDraggingLink] = useState(false);
    const [linkPointerPos, setLinkPointerPos] = useState<{ x: number; y: number } | null>(null);
    const [hoveredTargetColId, setHoveredTargetColId] = useState<string | null>(null);
    const [hoveredArrowId, setHoveredArrowId] = useState<string | null>(null);
    const [justLinkedColId, setJustLinkedColId] = useState<string | null>(null);
    const [renderedArrows, setRenderedArrows] = useState<RenderedArrow[]>([]);
    const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

    const boardCanvasWrapRef = useRef<HTMLDivElement | null>(null);
    const portElMapRef = useRef<Map<string, HTMLElement>>(new Map());
    const linkDragOriginRef = useRef<{ x: number; y: number; didDrag: boolean } | null>(null);
    const linkMeasureRafRef = useRef<number | null>(null);
    const linkFlashTimerRef = useRef<number | null>(null);

    const registerPortEl = useCallback((key: string, el: HTMLElement | null) => {
      if (el) {
        portElMapRef.current.set(key, el);
      } else {
        portElMapRef.current.delete(key);
      }
    }, []);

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

    const customLinkCount = useMemo(() => {
      const colLinks = columns.filter((c) => Boolean(c.nextColumnId)).length;
      const itemLinks = items.filter((it) => Boolean(it.targetColumnId)).length;
      return colLinks + itemLinks;
    }, [columns, items]);

    const colByIdMap = useMemo(() => {
      return new Map(columns.map((c) => [c.id, c]));
    }, [columns]);

    const handleSetCompletionLink = useCallback(
      (source: ActiveLinkSource, targetColId: string) => {
        if (!targetColId || targetColId === source.sourceColId) return;
        if (!colByIdMap.has(targetColId)) return;

        if (source.kind === 'column') {
          const nextCols = columns.map((c) =>
            c.id === source.id ? { ...c, nextColumnId: targetColId } : c
          );
          commitState(nextCols, items);
        } else {
          const nextItems = items.map((it) =>
            it.id === source.id ? { ...it, targetColumnId: targetColId } : it
          );
          commitState(columns, nextItems);
        }

        setJustLinkedColId(targetColId);
        if (linkFlashTimerRef.current) window.clearTimeout(linkFlashTimerRef.current);
        linkFlashTimerRef.current = window.setTimeout(() => {
          setJustLinkedColId(null);
        }, 620);
      },
      [colByIdMap, columns, items]
    );

    const handleRemoveLink = useCallback(
      (kind: 'column' | 'item', sourceId: string) => {
        if (kind === 'column') {
          const nextCols = columns.map((c) => {
            if (c.id !== sourceId) return c;
            const { nextColumnId: _removed, ...rest } = c;
            return rest;
          });
          commitState(nextCols, items);
        } else {
          const nextItems = items.map((it) => {
            if (it.id !== sourceId) return it;
            const { targetColumnId: _removed, ...rest } = it;
            return rest;
          });
          commitState(columns, nextItems);
        }
        setHoveredArrowId(null);
      },
      [columns, items]
    );

    const handleClearAllLinks = useCallback(() => {
      const nextCols = columns.map(({ nextColumnId: _removed, ...rest }) => rest);
      const nextItems = items.map(({ targetColumnId: _removed, ...rest }) => rest);
      commitState(nextCols, nextItems);
      setLinkSource(null);
      setHoveredArrowId(null);
    }, [columns, items]);

    const recomputeArrowPositions = useCallback(() => {
      const wrap = boardCanvasWrapRef.current;
      if (!wrap || !isLinkMode) {
        setRenderedArrows([]);
        return;
      }

      const wrapRect = wrap.getBoundingClientRect();
      if (wrapRect.width <= 0 || wrapRect.height <= 0) return;
      setCanvasSize((prev) =>
        Math.abs(prev.w - wrapRect.width) < 1 && Math.abs(prev.h - wrapRect.height) < 1
          ? prev
          : { w: wrapRect.width, h: wrapRect.height }
      );

      const arrows: RenderedArrow[] = [];

      const getColumnBox = (colId: string) => {
        const colEl = portElMapRef.current.get(`col-box:${colId}`);
        if (!colEl) return null;
        const r = colEl.getBoundingClientRect();
        return {
          left: r.left - wrapRect.left,
          right: r.right - wrapRect.left,
          top: r.top - wrapRect.top,
          bottom: r.bottom - wrapRect.top,
          centerX: (r.left + r.right) / 2 - wrapRect.left,
        };
      };

      // 1. Column -> Column arrows (explicit custom links + subtle default sequence guides)
      columns.forEach((col, colIdx) => {
        const isCustom = Boolean(col.nextColumnId && colByIdMap.has(col.nextColumnId));
        const targetCol = isCustom
          ? colByIdMap.get(col.nextColumnId!)!
          : colIdx < columns.length - 1
          ? columns[colIdx + 1]
          : null;

        if (!targetCol || targetCol.id === col.id) return;

        const outEl = portElMapRef.current.get(`col-out:${col.id}`);
        const inEl = portElMapRef.current.get(`col-in:${targetCol.id}`);
        if (!outEl || !inEl) return;

        const outR = outEl.getBoundingClientRect();
        const inR = inEl.getBoundingClientRect();

        const fromX = (outR.left + outR.right) / 2 - wrapRect.left;
        const fromY = (outR.top + outR.bottom) / 2 - wrapRect.top;
        const toX = (inR.left + inR.right) / 2 - wrapRect.left;
        const toY = Math.max(8, inR.top - wrapRect.top + 3);

        // Skip if both endpoints sit cleanly offscreen horizontally
        if (
          (fromX < -40 && toX < -40) ||
          (fromX > wrapRect.width + 40 && toX > wrapRect.width + 40)
        ) {
          return;
        }

        const span = Math.abs(toX - fromX);
        const arcLift = isCustom
          ? Math.min(46, 20 + span * 0.08)
          : Math.min(26, 14 + span * 0.05);
        const ctrlY1 = Math.max(4, fromY - arcLift);
        const ctrlY2 = Math.max(4, toY - arcLift);
        const d = `M ${fromX.toFixed(1)} ${fromY.toFixed(1)} C ${fromX.toFixed(1)} ${ctrlY1.toFixed(
          1
        )}, ${toX.toFixed(1)} ${ctrlY2.toFixed(1)}, ${toX.toFixed(1)} ${toY.toFixed(1)}`;
        const midX = (fromX + toX) / 2;
        const midY = Math.max(10, (fromY + toY) / 2 - arcLift * 0.72);

        arrows.push({
          id: isCustom ? `col:${col.id}` : `default:${col.id}`,
          kind: isCustom ? 'column' : 'default',
          sourceId: col.id,
          targetId: targetCol.id,
          fromX,
          fromY,
          toX,
          toY,
          midX,
          midY,
          d,
          angleDeg: 90,
          colorStart: col.color,
          colorEnd: targetCol.color,
          label: `${col.title} → ${targetCol.title}`,
        });
      });

      // 2. Task -> Column arrows (per-task override routing)
      items.forEach((item) => {
        if (!item.targetColumnId || item.targetColumnId === item.columnId) return;
        const targetCol = colByIdMap.get(item.targetColumnId);
        if (!targetCol) return;

        const outEl = portElMapRef.current.get(`item-out:${item.id}`);
        const targetBox = getColumnBox(targetCol.id);
        const sourceBox = getColumnBox(item.columnId);
        if (!outEl || !targetBox) return;

        const outR = outEl.getBoundingClientRect();
        const rawFromX = (outR.left + outR.right) / 2 - wrapRect.left;
        const rawFromY = (outR.top + outR.bottom) / 2 - wrapRect.top;

        // Hide task arrow if card is scrolled outside its column's visible body
        if (sourceBox && (rawFromY < sourceBox.top + 38 || rawFromY > sourceBox.bottom - 6)) {
          return;
        }

        const goingRight = rawFromX < targetBox.centerX;
        const fromX = rawFromX;
        const fromY = rawFromY;
        const toX = goingRight ? targetBox.left + 4 : targetBox.right - 4;
        const toY = Math.max(targetBox.top + 46, Math.min(targetBox.bottom - 18, fromY));

        if (
          (fromX < -40 && toX < -40) ||
          (fromX > wrapRect.width + 40 && toX > wrapRect.width + 40)
        ) {
          return;
        }

        const dir = goingRight ? 1 : -1;
        const ctrlOffset = Math.max(38, Math.abs(toX - fromX) * 0.48);
        const d = `M ${fromX.toFixed(1)} ${fromY.toFixed(1)} C ${(fromX + ctrlOffset * dir).toFixed(
          1
        )} ${fromY.toFixed(1)}, ${(toX - ctrlOffset * dir).toFixed(1)} ${toY.toFixed(
          1
        )}, ${toX.toFixed(1)} ${toY.toFixed(1)}`;

        const sourceCol = colByIdMap.get(item.columnId);
        arrows.push({
          id: `item:${item.id}`,
          kind: 'item',
          sourceId: item.id,
          targetId: targetCol.id,
          fromX,
          fromY,
          toX,
          toY,
          midX: (fromX + toX) / 2,
          midY: (fromY + toY) / 2,
          d,
          angleDeg: goingRight ? 0 : 180,
          colorStart: item.color || sourceCol?.color || activePalette.primary,
          colorEnd: targetCol.color,
          label: `${item.title} → ${targetCol.title}`,
        });
      });

      setRenderedArrows(arrows);
    }, [isLinkMode, columns, items, colByIdMap, activePalette.primary]);

    const scheduleArrowMeasure = useCallback(() => {
      if (linkMeasureRafRef.current !== null) return;
      linkMeasureRafRef.current = requestAnimationFrame(() => {
        linkMeasureRafRef.current = null;
        recomputeArrowPositions();
      });
    }, [recomputeArrowPositions]);

    // Keep arrows synchronized with scroll, resize, Framer spring settle, and state updates
    useEffect(() => {
      if (!isLinkMode) {
        setRenderedArrows([]);
        setLinkSource(null);
        setIsDraggingLink(false);
        setLinkPointerPos(null);
        setHoveredTargetColId(null);
        setHoveredArrowId(null);
        return;
      }

      scheduleArrowMeasure();
      const settleTimers = [110, 260, 420].map((ms) =>
        window.setTimeout(() => scheduleArrowMeasure(), ms)
      );

      const wrap = boardCanvasWrapRef.current;
      let ro: ResizeObserver | null = null;
      if (wrap && typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => scheduleArrowMeasure());
        ro.observe(wrap);
      }

      const onCaptureScroll = () => scheduleArrowMeasure();
      wrap?.addEventListener('scroll', onCaptureScroll, { capture: true, passive: true });
      window.addEventListener('resize', scheduleArrowMeasure, { passive: true });

      return () => {
        settleTimers.forEach((t) => window.clearTimeout(t));
        if (linkMeasureRafRef.current !== null) {
          cancelAnimationFrame(linkMeasureRafRef.current);
          linkMeasureRafRef.current = null;
        }
        ro?.disconnect();
        wrap?.removeEventListener('scroll', onCaptureScroll, { capture: true });
        window.removeEventListener('resize', scheduleArrowMeasure);
      };
    }, [isLinkMode, columns, items, scheduleArrowMeasure]);

    // Escape cancels active link source first, or exits Link Mode
    useEffect(() => {
      if (!isLinkMode) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          if (linkSource) {
            setLinkSource(null);
            setIsDraggingLink(false);
            setLinkPointerPos(null);
            setHoveredTargetColId(null);
          } else {
            setIsLinkMode(false);
          }
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [isLinkMode, linkSource]);

    // Live rubber-band pointer tracking for both click-to-link preview & drag-to-link release
    useEffect(() => {
      if (!isLinkMode || !linkSource) return;

      const resolveColumnUnderPointer = (clientX: number, clientY: number): string | null => {
        for (const col of columns) {
          if (col.id === linkSource.sourceColId) continue;
          const boxEl = portElMapRef.current.get(`col-box:${col.id}`);
          if (!boxEl) continue;
          const r = boxEl.getBoundingClientRect();
          if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
            return col.id;
          }
        }
        return null;
      };

      const onPointerMove = (e: PointerEvent) => {
        const wrap = boardCanvasWrapRef.current;
        if (!wrap) return;
        const wrapRect = wrap.getBoundingClientRect();
        setLinkPointerPos({
          x: e.clientX - wrapRect.left,
          y: e.clientY - wrapRect.top,
        });

        if (linkDragOriginRef.current && !linkDragOriginRef.current.didDrag) {
          const dist = Math.hypot(
            e.clientX - linkDragOriginRef.current.x,
            e.clientY - linkDragOriginRef.current.y
          );
          if (dist > 6) {
            linkDragOriginRef.current.didDrag = true;
            setIsDraggingLink(true);
          }
        }

        const hitColId = resolveColumnUnderPointer(e.clientX, e.clientY);
        setHoveredTargetColId((prev) => (prev === hitColId ? prev : hitColId));
      };

      const onPointerUp = (e: PointerEvent) => {
        const dragOrigin = linkDragOriginRef.current;
        linkDragOriginRef.current = null;
        if (!dragOrigin || !dragOrigin.didDrag) {
          setIsDraggingLink(false);
          return;
        }
        const hitColId = resolveColumnUnderPointer(e.clientX, e.clientY);
        if (hitColId && hitColId !== linkSource.sourceColId) {
          handleSetCompletionLink(linkSource, hitColId);
        }
        setIsDraggingLink(false);
        setLinkSource(null);
        setLinkPointerPos(null);
        setHoveredTargetColId(null);
      };

      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerup', onPointerUp);
      return () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
      };
    }, [isLinkMode, linkSource, columns, handleSetCompletionLink]);

    const beginLinkSelection = useCallback(
      (source: ActiveLinkSource, clientX: number, clientY: number) => {
        const wrap = boardCanvasWrapRef.current;
        if (wrap) {
          const r = wrap.getBoundingClientRect();
          setLinkPointerPos({ x: clientX - r.left, y: clientY - r.top });
        }
        linkDragOriginRef.current = { x: clientX, y: clientY, didDrag: false };
        setLinkSource(source);
        setHoveredTargetColId(null);
      },
      []
    );

    const livePreviewArrow = useMemo(() => {
      if (!isLinkMode || !linkSource || !linkPointerPos) return null;
      const wrap = boardCanvasWrapRef.current;
      const outEl = portElMapRef.current.get(
        linkSource.kind === 'column' ? `col-out:${linkSource.id}` : `item-out:${linkSource.id}`
      );
      if (!wrap || !outEl) return null;

      const wrapRect = wrap.getBoundingClientRect();
      const outR = outEl.getBoundingClientRect();
      const fromX = (outR.left + outR.right) / 2 - wrapRect.left;
      const fromY = (outR.top + outR.bottom) / 2 - wrapRect.top;

      let toX = linkPointerPos.x;
      let toY = linkPointerPos.y;
      let colorEnd = activePalette.accent;

      if (hoveredTargetColId) {
        const targetCol = colByIdMap.get(hoveredTargetColId);
        const colBox = portElMapRef.current.get(`col-box:${hoveredTargetColId}`);
        const inEl = portElMapRef.current.get(`col-in:${hoveredTargetColId}`);
        if (targetCol) colorEnd = targetCol.color;
        if (linkSource.kind === 'column' && inEl) {
          const inR = inEl.getBoundingClientRect();
          toX = (inR.left + inR.right) / 2 - wrapRect.left;
          toY = Math.max(8, inR.top - wrapRect.top + 3);
        } else if (colBox) {
          const bR = colBox.getBoundingClientRect();
          const boxLeft = bR.left - wrapRect.left;
          const boxRight = bR.right - wrapRect.left;
          const boxTop = bR.top - wrapRect.top;
          const boxBottom = bR.bottom - wrapRect.top;
          const boxCenter = (boxLeft + boxRight) / 2;
          toX = fromX < boxCenter ? boxLeft + 4 : boxRight - 4;
          toY = Math.max(boxTop + 46, Math.min(boxBottom - 18, fromY));
        }
      }

      if (linkSource.kind === 'column') {
        const arcLift = Math.min(46, 20 + Math.abs(toX - fromX) * 0.08);
        const ctrlY1 = Math.max(4, fromY - arcLift);
        const ctrlY2 = Math.max(4, toY - arcLift);
        const angleDeg = hoveredTargetColId
          ? 90
          : toY > ctrlY2
          ? 90
          : (Math.atan2(toY - fromY, toX - fromX) * 180) / Math.PI;
        return {
          d: `M ${fromX.toFixed(1)} ${fromY.toFixed(1)} C ${fromX.toFixed(1)} ${ctrlY1.toFixed(
            1
          )}, ${toX.toFixed(1)} ${ctrlY2.toFixed(1)}, ${toX.toFixed(1)} ${toY.toFixed(1)}`,
          fromX,
          fromY,
          toX,
          toY,
          angleDeg,
          colorStart: linkSource.color,
          colorEnd,
          snapped: Boolean(hoveredTargetColId),
        };
      }

      const dir = toX >= fromX ? 1 : -1;
      const ctrlOffset = Math.max(36, Math.abs(toX - fromX) * 0.45);
      const ctrlX2 = toX - ctrlOffset * dir;
      const angleDeg = dir > 0 ? 0 : 180;
      return {
        d: `M ${fromX.toFixed(1)} ${fromY.toFixed(1)} C ${(fromX + ctrlOffset * dir).toFixed(
          1
        )} ${fromY.toFixed(1)}, ${ctrlX2.toFixed(1)} ${toY.toFixed(1)}, ${toX.toFixed(
          1
        )} ${toY.toFixed(1)}`,
        fromX,
        fromY,
        toX,
        toY,
        angleDeg,
        colorStart: linkSource.color,
        colorEnd,
        snapped: Boolean(hoveredTargetColId),
      };
    }, [isLinkMode, linkSource, linkPointerPos, hoveredTargetColId, colByIdMap, activePalette.accent]);

    const handleProgressTask = (item: BoardTaskItem, direction: 1 | -1 = 1) => {
      const colIndex = columns.findIndex((c) => c.id === item.columnId);
      if (colIndex === -1) return;

      let targetCol: BoardColumn | null = null;
      let usedTaskLink = false;

      if (direction === 1) {
        const resolved = resolveBoardCompletionTarget(item, columns);
        targetCol = resolved.targetColumn;
        usedTaskLink = resolved.source === 'task-link';
      } else {
        const prevIdx = colIndex - 1;
        if (prevIdx >= 0) {
          targetCol = columns[prevIdx];
        }
      }

      if (!targetCol || targetCol.id === item.columnId) return;

      const targetColIndex = columns.findIndex((c) => c.id === targetCol!.id);
      const targetOrder = itemsByColumn.get(targetCol.id)?.length ?? 0;
      const nextItems = items.map((it) => {
        if (it.id !== item.id) return it;
        const nextItem: BoardTaskItem = {
          ...it,
          columnId: targetCol!.id,
          order: targetOrder,
        };
        if (usedTaskLink) {
          delete nextItem.targetColumnId;
        }
        return nextItem;
      });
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

    // Task modal optional link override
    const [taskModalTargetColId, setTaskModalTargetColId] = useState<string>('');

    const openEditTaskModal = (item: BoardTaskItem) => {
      setEditingTaskItem(item);
      setTaskModalTitle(item.title);
      setTaskModalNotes(item.notes || '');
      setTaskModalColumnId(item.columnId);
      setTaskModalColor(item.color || '');
      setTaskModalTargetColId(item.targetColumnId || '');
      setTaskModalChecklist(item.checklist ? item.checklist.map((ch) => ({ ...ch })) : []);
      setNewChecklistLine('');
    };

    const handleSaveTaskModal = (e: React.FormEvent) => {
      e.preventDefault();
      if (!editingTaskItem || !taskModalTitle.trim()) return;
      const effectiveColId = taskModalColumnId || editingTaskItem.columnId;
      const validTarget =
        taskModalTargetColId &&
        taskModalTargetColId !== effectiveColId &&
        columns.some((c) => c.id === taskModalTargetColId)
          ? taskModalTargetColId
          : undefined;
      const nextItems = items.map((it) =>
        it.id === editingTaskItem.id
          ? {
              ...it,
              title: taskModalTitle.trim(),
              notes: taskModalNotes.trim() || undefined,
              columnId: effectiveColId,
              color: taskModalColor || undefined,
              checklist: taskModalChecklist.length > 0 ? taskModalChecklist : undefined,
              targetColumnId: validTarget,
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
            <button
              type="button"
              onClick={() => {
                setIsLinkMode((v) => !v);
                setShowPresetMenu(false);
                setColorMenuColId(null);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              title={
                isLinkMode
                  ? 'Exit arrow linking mode (Esc)'
                  : 'Link columns or tasks with arrows to choose where ticked tasks go'
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer whitespace-nowrap active:scale-[0.97] ${
                isLinkMode
                  ? 'text-slate-950 font-semibold border-transparent'
                  : darkMode
                  ? 'bg-white/[0.05] border-white/15 text-slate-200 hover:bg-white/10'
                  : 'bg-white/85 border-slate-300 text-slate-700 hover:bg-white'
              }`}
              style={
                isLinkMode
                  ? {
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      boxShadow: lowEndMode ? undefined : `0 0 18px ${activePalette.primary}55`,
                    }
                  : customLinkCount > 0
                  ? {
                      borderColor: `${activePalette.primary}66`,
                    }
                  : undefined
              }
            >
              <Link2
                className="w-3.5 h-3.5"
                style={{ color: isLinkMode ? '#020617' : activePalette.primary }}
              />
              <span>Link</span>
              {customLinkCount > 0 && (
                <span
                  className={`font-mono text-[10.5px] tabular-nums ${
                    isLinkMode
                      ? 'text-slate-900/80'
                      : darkMode
                      ? 'text-slate-400'
                      : 'text-slate-500'
                  }`}
                >
                  · {customLinkCount}
                </span>
              )}
            </button>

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

        {/* Link Mode Live Guidance Bar */}
        <AnimatePresence initial={false}>
          {isLinkMode && (
            <motion.div
              initial={{ opacity: 0, y: -6, height: 0 }}
              animate={{ opacity: 1, y: 0, height: 'auto' }}
              exit={{ opacity: 0, y: -6, height: 0 }}
              transition={itemSpring}
              onPointerDown={(e) => e.stopPropagation()}
              className="shrink-0 overflow-hidden"
            >
              <div
                className={`px-3 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                  darkMode
                    ? 'bg-slate-900/75 border-white/15 text-slate-200'
                    : 'bg-white/85 border-slate-200 text-slate-700 shadow-sm'
                }`}
                style={{
                  borderColor: linkSource ? `${linkSource.color}88` : `${activePalette.primary}45`,
                  boxShadow: lowEndMode
                    ? undefined
                    : `0 0 20px -6px ${linkSource ? linkSource.color : activePalette.primary}40`,
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: linkSource ? linkSource.color : activePalette.primary,
                      boxShadow: lowEndMode
                        ? undefined
                        : `0 0 10px ${linkSource ? linkSource.color : activePalette.primary}`,
                    }}
                  />
                  {linkSource ? (
                    <span className="truncate">
                      Pick a destination column for{' '}
                      <strong className={darkMode ? 'text-white' : 'text-slate-900'}>
                        {linkSource.label}
                      </strong>
                    </span>
                  ) : (
                    <span className="truncate">
                      Click or drag a{' '}
                      <strong className={darkMode ? 'text-white' : 'text-slate-900'}>
                        column
                      </strong>{' '}
                      or{' '}
                      <strong className={darkMode ? 'text-white' : 'text-slate-900'}>
                        task card
                      </strong>{' '}
                      to route where ticked tasks go
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {linkSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setLinkSource(null);
                        setLinkPointerPos(null);
                        setHoveredTargetColId(null);
                      }}
                      className={`px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition ${
                        darkMode
                          ? 'text-slate-300 hover:bg-white/10'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Cancel pick
                    </button>
                  )}
                  {customLinkCount > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllLinks}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition ${
                        darkMode
                          ? 'text-rose-300 hover:bg-rose-500/15'
                          : 'text-rose-600 hover:bg-rose-50'
                      }`}
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset links</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsLinkMode(false)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-950 cursor-pointer hover:opacity-90 transition"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                  >
                    Done
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Kanban Board Columns Canvas + Linking Arrows Overlay */}
        <div
          ref={boardCanvasWrapRef}
          className={`relative flex-1 min-h-0 flex flex-col ${
            isDraggingLink ? 'select-none cursor-crosshair' : ''
          }`}
        >
          <Reorder.Group
            as="div"
            axis="x"
            values={columns}
            onReorder={handleReorderColumns}
            layoutScroll
            data-card-scroll-area="true"
            className={`flex-1 min-h-0 flex items-stretch gap-3 overflow-x-auto overflow-y-hidden pb-1 pr-0.5 custom-scrollbar [scroll-behavior:auto] [overflow-anchor:none] transition-[padding] duration-200 ${
              isLinkMode ? 'pt-9' : 'pt-1.5'
            }`}
          >
            {columns.map((col, colIndex) => (
              <BoardCategoryColumn
                key={col.id}
                col={col}
                colIndex={colIndex}
                columns={columns}
                colByIdMap={colByIdMap}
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
                activePalette={activePalette}
                isLinkMode={isLinkMode}
                linkSource={linkSource}
                hoveredTargetColId={hoveredTargetColId}
                justLinkedColId={justLinkedColId}
                registerPortEl={registerPortEl}
                onBeginLinkSelection={beginLinkSelection}
                onSelectLinkTarget={(targetColId) => {
                  if (linkSource && linkSource.sourceColId !== targetColId) {
                    handleSetCompletionLink(linkSource, targetColId);
                    setLinkSource(null);
                    setLinkPointerPos(null);
                    setHoveredTargetColId(null);
                  }
                }}
                onHoverLinkTarget={(colId) => {
                  if (isLinkMode && linkSource && linkSource.sourceColId !== colId) {
                    setHoveredTargetColId(colId);
                  }
                }}
                onClearHoverLinkTarget={(colId) => {
                  setHoveredTargetColId((prev) => (prev === colId ? null : prev));
                }}
                onRemoveLink={handleRemoveLink}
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

          {/* Interactive SVG Linking Arrows Layer */}
          {isLinkMode && canvasSize.w > 0 && canvasSize.h > 0 && (
            <svg
              width={canvasSize.w}
              height={canvasSize.h}
              viewBox={`0 0 ${canvasSize.w} ${canvasSize.h}`}
              className="absolute inset-0 pointer-events-none z-30 overflow-visible"
              aria-hidden="true"
            >
              <defs>
                {renderedArrows.map((arr) => (
                  <linearGradient
                    key={`grad-${arr.id}`}
                    id={`board-link-grad-${arr.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`}
                    gradientUnits="userSpaceOnUse"
                    x1={arr.fromX}
                    y1={arr.fromY}
                    x2={arr.toX}
                    y2={arr.toY}
                  >
                    <stop offset="0%" stopColor={arr.colorStart} />
                    <stop offset="100%" stopColor={arr.colorEnd} />
                  </linearGradient>
                ))}
                {livePreviewArrow && (
                  <linearGradient
                    id="board-link-grad-live"
                    gradientUnits="userSpaceOnUse"
                    x1={livePreviewArrow.fromX}
                    y1={livePreviewArrow.fromY}
                    x2={livePreviewArrow.toX}
                    y2={livePreviewArrow.toY}
                  >
                    <stop offset="0%" stopColor={livePreviewArrow.colorStart} />
                    <stop offset="100%" stopColor={livePreviewArrow.colorEnd} />
                  </linearGradient>
                )}
              </defs>

              {renderedArrows.map((arr) => {
                const isDefault = arr.kind === 'default';
                const isHovered = hoveredArrowId === arr.id;
                const gradId = `board-link-grad-${arr.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

                if (isDefault) {
                  return (
                    <g key={arr.id} opacity={linkSource ? 0.25 : 0.45}>
                      <path
                        d={arr.d}
                        fill="none"
                        stroke={arr.colorEnd}
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        strokeLinecap="round"
                      />
                      <g transform={`translate(${arr.toX}, ${arr.toY}) rotate(${arr.angleDeg})`}>
                        <polygon points="-7,-4 1,0 -7,4" fill={arr.colorEnd} opacity={0.8} />
                      </g>
                    </g>
                  );
                }

                return (
                  <g
                    key={arr.id}
                    className="pointer-events-auto cursor-pointer"
                    onMouseEnter={() => setHoveredArrowId(arr.id)}
                    onMouseLeave={() => setHoveredArrowId((prev) => (prev === arr.id ? null : prev))}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveLink(arr.kind as 'column' | 'item', arr.sourceId);
                    }}
                  >
                    <title>{`${arr.label} — Click to unlink`}</title>

                    {/* Wide invisible hit target for easy hover & click */}
                    <path d={arr.d} fill="none" stroke="transparent" strokeWidth={16} />

                    {/* Outer ambient glow beam */}
                    {!lowEndMode && (
                      <motion.path
                        d={arr.d}
                        fill="none"
                        stroke={`url(#${gradId})`}
                        strokeWidth={isHovered ? 8 : 5.5}
                        strokeLinecap="round"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: isHovered ? 0.42 : 0.22 }}
                        transition={{ duration: 0.2 }}
                        style={{ filter: 'blur(4px)' }}
                      />
                    )}

                    {/* Foreground curved Bezier connector */}
                    <motion.path
                      d={arr.d}
                      fill="none"
                      stroke={`url(#${gradId})`}
                      strokeWidth={isHovered ? 3 : 2.25}
                      strokeLinecap="round"
                      initial={lowEndMode ? { opacity: 1 } : { pathLength: 0, opacity: 0 }}
                      animate={{ pathLength: 1, opacity: 1 }}
                      transition={
                        lowEndMode
                          ? { duration: 0.14 }
                          : { duration: 0.36, ease: [0.16, 1, 0.3, 1] }
                      }
                    />

                    {/* Subtle directional flow pulse */}
                    {!lowEndMode && (
                      <path
                        d={arr.d}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={1.25}
                        strokeLinecap="round"
                        strokeDasharray="6 18"
                        opacity={isHovered ? 0.78 : 0.42}
                      >
                        <animate
                          attributeName="stroke-dashoffset"
                          from="24"
                          to="0"
                          dur="1.4s"
                          repeatCount="indefinite"
                        />
                      </path>
                    )}

                    {/* Crisp arrowhead */}
                    <g transform={`translate(${arr.toX}, ${arr.toY}) rotate(${arr.angleDeg})`}>
                      <polygon
                        points="-9,-4.5 1.5,0 -9,4.5"
                        fill={arr.colorEnd}
                      />
                    </g>

                    {/* Midpoint quick-unlink pill/node */}
                    <g
                      transform={`translate(${arr.midX}, ${arr.midY})`}
                      opacity={isHovered ? 1 : 0.84}
                    >
                      <circle
                        r={isHovered ? 10 : 8.5}
                        fill={darkMode ? '#0f172a' : '#ffffff'}
                        stroke={isHovered ? '#fb7185' : arr.colorEnd}
                        strokeWidth={1.5}
                      />
                      <path
                        d="M -2.7 -2.7 L 2.7 2.7 M 2.7 -2.7 L -2.7 2.7"
                        stroke={isHovered ? '#fb7185' : darkMode ? '#e2e8f0' : '#334155'}
                        strokeWidth={1.5}
                        strokeLinecap="round"
                      />
                    </g>
                  </g>
                );
              })}

              {/* Live rubber-band arrow following cursor while selecting or dragging */}
              {livePreviewArrow && (
                <g className="pointer-events-none">
                  {!lowEndMode && (
                    <path
                      d={livePreviewArrow.d}
                      fill="none"
                      stroke="url(#board-link-grad-live)"
                      strokeWidth={livePreviewArrow.snapped ? 8 : 5}
                      strokeLinecap="round"
                      opacity={livePreviewArrow.snapped ? 0.45 : 0.25}
                      style={{ filter: 'blur(4px)' }}
                    />
                  )}
                  <path
                    d={livePreviewArrow.d}
                    fill="none"
                    stroke="url(#board-link-grad-live)"
                    strokeWidth={livePreviewArrow.snapped ? 2.75 : 2.25}
                    strokeDasharray={livePreviewArrow.snapped ? undefined : '6 5'}
                    strokeLinecap="round"
                  />
                  <g
                    transform={`translate(${livePreviewArrow.toX}, ${livePreviewArrow.toY}) rotate(${livePreviewArrow.angleDeg})`}
                  >
                    <polygon
                      points="-9,-4.5 1.5,0 -9,4.5"
                      fill={livePreviewArrow.colorEnd}
                    />
                  </g>
                </g>
              )}
            </svg>
          )}
        </div>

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

              {columns.length > 1 && (
                <div>
                  <label
                    className={`block text-xs font-medium mb-1.5 ${
                      darkMode ? 'text-slate-300' : 'text-slate-700'
                    }`}
                  >
                    On Tick Complete → Route To
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTaskModalTargetColId('')}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition ${
                        !taskModalTargetColId
                          ? darkMode
                            ? 'bg-white/12 border-white/30 text-white'
                            : 'bg-slate-900/5 border-slate-400 text-slate-950'
                          : darkMode
                          ? 'border-white/10 text-slate-400 hover:text-slate-200'
                          : 'border-slate-200 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Follow Column Route
                    </button>
                    {columns
                      .filter((c) => c.id !== (taskModalColumnId || editingTaskItem.columnId))
                      .map((c) => {
                        const active = taskModalTargetColId === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setTaskModalTargetColId(c.id)}
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border inline-flex items-center gap-1.5 cursor-pointer transition ${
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
              )}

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
  colByIdMap: Map<string, BoardColumn>;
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
  activePalette: ColorPalette;
  isLinkMode: boolean;
  linkSource: {
    kind: 'column' | 'item';
    id: string;
    sourceColId: string;
    label: string;
    color: string;
  } | null;
  hoveredTargetColId: string | null;
  justLinkedColId: string | null;
  registerPortEl: (key: string, el: HTMLElement | null) => void;
  onBeginLinkSelection: (
    source: {
      kind: 'column' | 'item';
      id: string;
      sourceColId: string;
      label: string;
      color: string;
    },
    clientX: number,
    clientY: number
  ) => void;
  onSelectLinkTarget: (targetColId: string) => void;
  onHoverLinkTarget: (colId: string) => void;
  onClearHoverLinkTarget: (colId: string) => void;
  onRemoveLink: (kind: 'column' | 'item', sourceId: string) => void;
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
  colByIdMap,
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
  activePalette,
  isLinkMode,
  linkSource,
  hoveredTargetColId,
  justLinkedColId,
  registerPortEl,
  onBeginLinkSelection,
  onSelectLinkTarget,
  onHoverLinkTarget,
  onClearHoverLinkTarget,
  onRemoveLink,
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
  const colLinkedTarget = col.nextColumnId ? colByIdMap.get(col.nextColumnId) || null : null;
  const nextColumn = colLinkedTarget || (!isFinalColumn ? columns[colIndex + 1] : null);
  const isDragTarget = dragOverColId === col.id && draggedItemId !== null;
  const isDraggingColumn = draggedColId === col.id;
  const isLinkSourceCol = isLinkMode && linkSource?.kind === 'column' && linkSource.id === col.id;
  const isValidLinkTarget = Boolean(
    isLinkMode && linkSource && linkSource.sourceColId !== col.id
  );
  const isHoveredLinkTarget = isValidLinkTarget && hoveredTargetColId === col.id;
  const isJustLinked = justLinkedColId === col.id;

  return (
    <Reorder.Item
      ref={(node: HTMLDivElement | null) => registerPortEl(`col-box:${col.id}`, node)}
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
      onPointerEnter={() => {
        if (isValidLinkTarget) onHoverLinkTarget(col.id);
      }}
      onPointerLeave={() => {
        if (isValidLinkTarget) onClearHoverLinkTarget(col.id);
      }}
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (isValidLinkTarget) {
          e.stopPropagation();
          onSelectLinkTarget(col.id);
        }
      }}
      onDragStart={() => {
        if (!isLinkMode) setDraggedColId(col.id);
      }}
      onDragEnd={() => setDraggedColId(null)}
      onDragOver={(e: React.DragEvent<HTMLDivElement>) => {
        if (isLinkMode) return;
        e.preventDefault();
        if (dragOverColId !== col.id) setDragOverColId(col.id);
      }}
      onDragLeave={(e: React.DragEvent<HTMLDivElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragOverColId(null);
        }
      }}
      onDrop={(e: React.DragEvent<HTMLDivElement>) => {
        if (isLinkMode) return;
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
        borderColor: isLinkSourceCol
          ? activePalette.primary
          : isHoveredLinkTarget || isJustLinked
          ? col.color
          : isValidLinkTarget
          ? `${col.color}88`
          : isDraggingColumn
          ? `${col.color}bb`
          : isDragTarget
          ? `${col.color}99`
          : `${col.color}36`,
        background: darkMode
          ? `linear-gradient(180deg, ${col.color}18 0%, rgba(15, 23, 42, 0.42) 48%, rgba(15, 23, 42, 0.52) 100%)`
          : `linear-gradient(180deg, ${col.color}16 0%, rgba(255, 255, 255, 0.72) 48%, rgba(248, 250, 252, 0.85) 100%)`,
        boxShadow: isLinkSourceCol
          ? `0 0 28px -4px ${col.color}70, inset 0 0 0 1px ${activePalette.primary}`
          : isHoveredLinkTarget || isJustLinked
          ? `0 0 32px -4px ${col.color}75, inset 0 0 0 1.5px ${col.color}`
          : isDraggingColumn
          ? `0 18px 40px -10px ${col.color}55, inset 0 1px 0 ${col.color}48`
          : isDragTarget
          ? `0 0 28px -4px ${col.color}55, inset 0 1px 0 ${col.color}40`
          : lowEndMode
          ? undefined
          : `0 6px 24px -12px ${col.color}38, inset 0 1px 0 ${col.color}28`,
      }}
      className={`relative flex flex-col min-w-[238px] flex-1 basis-[240px] max-h-full rounded-2xl border transition-[border-color,box-shadow,background] duration-200 overflow-hidden select-none ${
        isDraggingColumn ? 'z-50' : ''
      } ${isValidLinkTarget ? 'cursor-crosshair' : ''}`}
    >
      {/* Glowing Top Color Bar & Column Arrow Entry Anchor */}
      <div
        ref={(node) => registerPortEl(`col-in:${col.id}`, node)}
        className="h-1 w-full shrink-0"
        style={{
          backgroundColor: col.color,
          boxShadow: lowEndMode ? undefined : `0 2px 14px ${col.color}88`,
        }}
      />

      {/* Column Header (Drag Handle Strip or Link Target Trigger in Link Mode) */}
      <div
        onPointerDown={(e) => {
          if (isLinkMode) {
            const target = e.target as HTMLElement | null;
            if (target?.closest('button, input, textarea, a')) return;
            e.stopPropagation();
            if (isValidLinkTarget) {
              onSelectLinkTarget(col.id);
            } else if (!linkSource) {
              onBeginLinkSelection(
                { kind: 'column', id: col.id, sourceColId: col.id, label: col.title, color: col.color },
                e.clientX,
                e.clientY
              );
            }
            return;
          }
          const target = e.target as HTMLElement | null;
          if (target?.closest('button, input, textarea, a')) return;
          e.stopPropagation();
          dragControls.start(e);
        }}
        title={
          isLinkMode
            ? isValidLinkTarget
              ? `Click to route ticked tasks to ${col.title}`
              : `Click or drag to link ${col.title} to a destination column`
            : columns.length > 1
            ? 'Drag category to reorder'
            : undefined
        }
        className={`group/colhdr px-3 pt-2.5 pb-2 flex items-center justify-between gap-1.5 shrink-0 ${
          isLinkMode
            ? 'cursor-pointer'
            : columns.length > 1
            ? isDraggingColumn
              ? 'cursor-grabbing'
              : 'cursor-grab active:cursor-grabbing'
            : ''
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {!isLinkMode && columns.length > 1 && (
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

        {/* Quick Column Controls (Link Port in Link Mode, or Add Card + Delete Category) */}
        <div className="flex items-center gap-0.5 shrink-0">
          {isLinkMode ? (
            <>
              {colLinkedTarget && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveLink('column', col.id);
                  }}
                  title={`Unlink ${col.title} → ${colLinkedTarget.title}`}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[10px] font-medium transition cursor-pointer ${
                    darkMode
                      ? 'text-slate-300 hover:text-rose-300 hover:bg-rose-500/15'
                      : 'text-slate-600 hover:text-rose-600 hover:bg-rose-50'
                  }`}
                >
                  <span>→ {colLinkedTarget.title}</span>
                  <Unlink className="w-2.5 h-2.5" />
                </button>
              )}
              <button
                ref={(node) => registerPortEl(`col-out:${col.id}`, node)}
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (isValidLinkTarget) {
                    onSelectLinkTarget(col.id);
                  } else {
                    onBeginLinkSelection(
                      { kind: 'column', id: col.id, sourceColId: col.id, label: col.title, color: col.color },
                      e.clientX,
                      e.clientY
                    );
                  }
                }}
                title={
                  isValidLinkTarget
                    ? `Route to ${col.title}`
                    : `Click or drag to link ${col.title}`
                }
                style={{
                  borderColor: isLinkSourceCol ? activePalette.primary : col.color,
                  backgroundColor: isLinkSourceCol
                    ? activePalette.primary
                    : isHoveredLinkTarget
                    ? col.color
                    : `${col.color}22`,
                  color: isLinkSourceCol || isHoveredLinkTarget ? '#020617' : col.color,
                  boxShadow: lowEndMode
                    ? undefined
                    : `0 0 12px ${isLinkSourceCol ? activePalette.primary : col.color}70`,
                }}
                className="w-6 h-6 rounded-full border flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer"
              >
                <Link2 className="w-3 h-3" />
              </button>
            </>
          ) : (
            <>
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
            </>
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
        className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-2 space-y-2 custom-scrollbar [overflow-anchor:none]"
      >
        <AnimatePresence initial={false} mode="popLayout">
          {colItems.map((item) => {
            const barColor = item.color || col.color;
            const checklistTotal = item.checklist?.length || 0;
            const checklistDone = item.checklist?.filter((ch) => ch.done).length || 0;
            const resolvedCompletion = resolveBoardCompletionTarget(item, columns);
            const itemTargetCol = resolvedCompletion.targetColumn;
            const isItemCustomLinked = resolvedCompletion.source === 'task-link';
            const isLinkSourceItem =
              isLinkMode && linkSource?.kind === 'item' && linkSource.id === item.id;

            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: 8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.14 } }}
                transition={itemSpring}
                draggable={!isLinkMode}
                onDragStart={(e) => {
                  if (isLinkMode) return;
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
                onPointerDown={(e) => {
                  if (!isLinkMode) return;
                  const target = e.target as HTMLElement | null;
                  if (target?.closest('button, input, textarea, a')) return;
                  if (isValidLinkTarget) {
                    e.stopPropagation();
                    onSelectLinkTarget(col.id);
                    return;
                  }
                  e.stopPropagation();
                  onBeginLinkSelection(
                    {
                      kind: 'item',
                      id: item.id,
                      sourceColId: col.id,
                      label: item.title,
                      color: barColor,
                    },
                    e.clientX,
                    e.clientY
                  );
                }}
                style={{
                  borderColor: isLinkSourceItem
                    ? activePalette.primary
                    : draggedItemId === item.id
                    ? `${barColor}88`
                    : isItemCustomLinked
                    ? `${itemTargetCol?.color || barColor}66`
                    : darkMode
                    ? `${barColor}2a`
                    : `${barColor}30`,
                  boxShadow: isLinkSourceItem
                    ? `0 0 20px -2px ${activePalette.primary}65, inset 0 0 0 1px ${activePalette.primary}`
                    : lowEndMode
                    ? undefined
                    : `0 4px 14px -8px ${barColor}45`,
                }}
                className={`group/item relative rounded-xl border p-2.5 transition-[border-color,background-color,box-shadow] duration-200 select-text ${
                  darkMode ? 'bg-slate-900/75 hover:bg-slate-900/95' : 'bg-white/90 hover:bg-white'
                } ${draggedItemId === item.id ? 'opacity-65 scale-[0.98]' : ''} ${
                  isLinkMode ? (isValidLinkTarget ? 'cursor-crosshair' : 'cursor-pointer') : ''
                }`}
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
                  {isLinkMode ? (
                    <div className="flex items-center gap-1 shrink-0">
                      {isItemCustomLinked && itemTargetCol && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveLink('item', item.id);
                          }}
                          title={`Remove custom link → ${itemTargetCol.title}`}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                            darkMode
                              ? 'text-slate-300 hover:text-rose-300 hover:bg-rose-500/15'
                              : 'text-slate-600 hover:text-rose-600 hover:bg-rose-50'
                          }`}
                          style={{ color: itemTargetCol.color }}
                        >
                          <span>→ {itemTargetCol.title}</span>
                          <Unlink className="w-2.5 h-2.5" />
                        </button>
                      )}
                      <button
                        ref={(node) => registerPortEl(`item-out:${item.id}`, node)}
                        type="button"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (isValidLinkTarget) {
                            onSelectLinkTarget(col.id);
                          } else {
                            onBeginLinkSelection(
                              {
                                kind: 'item',
                                id: item.id,
                                sourceColId: col.id,
                                label: item.title,
                                color: barColor,
                              },
                              e.clientX,
                              e.clientY
                            );
                          }
                        }}
                        title={`Click or drag to choose where "${item.title}" goes when ticked`}
                        style={{
                          borderColor: isLinkSourceItem ? activePalette.primary : barColor,
                          backgroundColor: isLinkSourceItem
                            ? activePalette.primary
                            : `${barColor}22`,
                          color: isLinkSourceItem ? '#020617' : barColor,
                          boxShadow: lowEndMode
                            ? undefined
                            : `0 0 10px ${isLinkSourceItem ? activePalette.primary : barColor}65`,
                        }}
                        className="w-5 h-5 rounded-full border flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer"
                      >
                        <Link2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ) : (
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
                  )}
                </div>

                {/* Task Content + Primary "Done / Advance" Progression Button */}
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      if (isLinkMode) {
                        e.stopPropagation();
                        return;
                      }
                      onProgressTask(item, 1);
                    }}
                    title={
                      itemTargetCol
                        ? isFinalColumn && resolvedCompletion.source === 'sequence'
                          ? `Completed · Click to move back to ${itemTargetCol.title}`
                          : `Mark done → move to ${itemTargetCol.title}`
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
                            borderColor: itemTargetCol ? `${itemTargetCol.color}aa` : `${col.color}aa`,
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
                        style={{ color: itemTargetCol ? itemTargetCol.color : col.color }}
                      />
                    )}
                  </button>

                  <div
                    onClick={() => {
                      if (!isLinkMode) onEditTaskModal(item);
                    }}
                    className={`flex-1 min-w-0 ${isLinkMode ? '' : 'cursor-pointer'}`}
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

                      {itemTargetCol && (resolvedCompletion.source !== 'sequence' || nextColumn) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!isLinkMode) onProgressTask(item, 1);
                          }}
                          className={`${
                            isItemCustomLinked || resolvedCompletion.source === 'column-link'
                              ? 'opacity-90 group-hover/item:opacity-100'
                              : 'opacity-0 group-hover/item:opacity-100'
                          } transition-opacity inline-flex items-center gap-0.5 text-[10px] font-semibold cursor-pointer shrink-0 whitespace-nowrap`}
                          style={{ color: itemTargetCol.color }}
                          title={`Advance to ${itemTargetCol.title}`}
                        >
                          {isItemCustomLinked && <Link2 className="w-2.5 h-2.5" />}
                          <span>{itemTargetCol.title}</span>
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
