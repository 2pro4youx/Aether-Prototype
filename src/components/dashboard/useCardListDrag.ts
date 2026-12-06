import React, { useState, useRef, useCallback, useEffect } from 'react';

export interface CardDragGhostState {
  id: string;
  label: string;
  sublabel?: string;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  initialX: number;
  initialY: number;
}

export interface UseCardListDragOptions {
  axis?: 'y' | 'x';
  itemIds: string[];
  onReorder: (nextIds: string[]) => void;
  disabled?: boolean;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Reorders only a visible subset of IDs inside a full array while keeping
 * non-visible items anchored in their original slots.
 */
export function applySubsetOrder<T extends { id: string }>(
  allItems: T[],
  orderedSubsetIds: string[]
): T[] {
  const subsetSet = new Set(orderedSubsetIds);
  const byId = new Map(allItems.map((item) => [item.id, item]));
  const orderedSubset = orderedSubsetIds
    .map((id) => byId.get(id))
    .filter((item): item is T => Boolean(item));

  let cursor = 0;
  return allItems.map((item) => {
    if (!subsetSet.has(item.id)) return item;
    const next = orderedSubset[cursor];
    cursor += 1;
    return next ?? item;
  });
}

/**
 * Smooth, pointer-driven drag-to-reorder hook for items inside dashboard cards.
 * - Uses stable cached ref callbacks so React never detaches item DOM nodes mid-drag.
 * - Stops propagation to parent Dashboard card drag/free-drag handlers.
 * - Suppresses the trailing click event after a real drag so items never accidentally toggle.
 * - Uses a GPU-composited floating ghost, 5px drag threshold, edge auto-scroll, and anti-jitter throttling.
 */
export function useCardListDrag({
  axis = 'y',
  itemIds,
  onReorder,
  disabled = false,
  scrollContainerRef,
}: UseCardListDragOptions) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [ghost, setGhost] = useState<CardDragGhostState | null>(null);
  const ghostNodeRef = useRef<HTMLDivElement | null>(null);
  const itemNodeMapRef = useRef<Map<string, HTMLElement>>(new Map());
  const refCallbacksRef = useRef<Map<string, (node: HTMLElement | null) => void>>(new Map());
  const itemIdsRef = useRef<string[]>(itemIds);
  const onReorderRef = useRef(onReorder);
  const lastSwapAtRef = useRef(0);
  const lastDragEndAtRef = useRef(0);
  const activePointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    itemIdsRef.current = itemIds;
  }, [itemIds]);

  useEffect(() => {
    onReorderRef.current = onReorder;
  }, [onReorder]);

  // Stable cached ref callback per item ID so re-renders never unmount/detach registrations mid-drag
  const registerItem = useCallback((id: string) => {
    let cb = refCallbacksRef.current.get(id);
    if (!cb) {
      cb = (node: HTMLElement | null) => {
        if (node) {
          itemNodeMapRef.current.set(id, node);
        } else {
          itemNodeMapRef.current.delete(id);
        }
      };
      refCallbacksRef.current.set(id, cb);
    }
    return cb;
  }, []);

  const wasJustDragged = useCallback(() => {
    return performance.now() - lastDragEndAtRef.current < 260;
  }, []);

  const stopAutoScroll = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startDrag = useCallback(
    (
      e: React.PointerEvent,
      id: string,
      label: string,
      sublabel?: string
    ) => {
      if (disabled || e.button !== 0) return;

      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl &&
        targetEl.closest('input, textarea, select, [data-no-drag="true"]')
      ) {
        return;
      }

      // Always prevent parent Dashboard card drag / free-drag from hijacking sub-card drags
      e.stopPropagation();

      const sourceNode =
        itemNodeMapRef.current.get(id) ?? (e.currentTarget as HTMLElement | null);
      if (!sourceNode) return;

      const rect = sourceNode.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const offsetX = startX - rect.left;
      const offsetY = startY - rect.top;

      let dragActivated = false;

      const updateGhostTransform = (cx: number, cy: number) => {
        const node = ghostNodeRef.current;
        if (node) {
          node.style.transform = `translate3d(${cx - offsetX}px, ${cy - offsetY}px, 0) scale(1.015)`;
        }
      };

      const checkSwap = (cx: number, cy: number) => {
        const now = performance.now();
        if (now - lastSwapAtRef.current < 95) return;

        const currentIds = itemIdsRef.current;
        const fromIdx = currentIds.indexOf(id);
        if (fromIdx === -1) return;

        for (let i = 0; i < currentIds.length; i++) {
          const candidateId = currentIds[i];
          if (candidateId === id) continue;
          const node = itemNodeMapRef.current.get(candidateId);
          if (!node) continue;
          const r = node.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;

          if (axis === 'y') {
            const mid = r.top + r.height / 2;
            const movingDown = fromIdx < i && cy > mid;
            const movingUp = fromIdx > i && cy < mid;
            if (movingDown || movingUp) {
              const next = [...currentIds];
              const [moved] = next.splice(fromIdx, 1);
              next.splice(i, 0, moved);
              lastSwapAtRef.current = now;
              itemIdsRef.current = next;
              onReorderRef.current(next);
              break;
            }
          } else {
            const mid = r.left + r.width / 2;
            const movingRight = fromIdx < i && cx > mid;
            const movingLeft = fromIdx > i && cx < mid;
            if (movingRight || movingLeft) {
              const next = [...currentIds];
              const [moved] = next.splice(fromIdx, 1);
              next.splice(i, 0, moved);
              lastSwapAtRef.current = now;
              itemIdsRef.current = next;
              onReorderRef.current(next);
              break;
            }
          }
        }
      };

      const runAutoScroll = () => {
        const container = scrollContainerRef?.current;
        if (container) {
          const cr = container.getBoundingClientRect();
          const { x, y } = activePointerRef.current;
          const edge = 36;
          if (axis === 'y') {
            if (y < cr.top + edge) {
              container.scrollTop -= Math.ceil(((cr.top + edge - y) / edge) * 9);
            } else if (y > cr.bottom - edge) {
              container.scrollTop += Math.ceil(((y - (cr.bottom - edge)) / edge) * 9);
            }
          } else {
            if (x < cr.left + edge) {
              container.scrollLeft -= Math.ceil(((cr.left + edge - x) / edge) * 9);
            } else if (x > cr.right - edge) {
              container.scrollLeft += Math.ceil(((x - (cr.right - edge)) / edge) * 9);
            }
          }
        }
        rafRef.current = requestAnimationFrame(runAutoScroll);
      };

      const preventNativeDrag = (ev: DragEvent) => {
        ev.preventDefault();
      };

      const onPointerMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        activePointerRef.current = { x: ev.clientX, y: ev.clientY };

        if (!dragActivated) {
          if (Math.hypot(dx, dy) < 5) return;
          dragActivated = true;
          document.body.style.userSelect = 'none';
          document.body.style.cursor = 'grabbing';
          setDraggingId(id);
          setGhost({
            id,
            label,
            sublabel,
            width: Math.min(rect.width, 420),
            height: rect.height,
            offsetX,
            offsetY,
            initialX: ev.clientX - offsetX,
            initialY: ev.clientY - offsetY,
          });
          requestAnimationFrame(() => updateGhostTransform(ev.clientX, ev.clientY));
          if (scrollContainerRef?.current) {
            rafRef.current = requestAnimationFrame(runAutoScroll);
          }
        }

        ev.preventDefault();
        updateGhostTransform(ev.clientX, ev.clientY);
        checkSwap(ev.clientX, ev.clientY);
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', cleanup);
        window.removeEventListener('pointercancel', cleanup);
        window.removeEventListener('dragstart', preventNativeDrag, true);
        stopAutoScroll();
        if (dragActivated) {
          lastDragEndAtRef.current = performance.now();
          document.body.style.userSelect = '';
          document.body.style.cursor = '';
          setDraggingId(null);
          setGhost(null);
          // Swallow the immediate post-drag click so dragging a task/topic/chip never toggles it
          const swallowClick = (ev: MouseEvent) => {
            ev.stopPropagation();
            ev.preventDefault();
          };
          window.addEventListener('click', swallowClick, true);
          window.setTimeout(() => {
            window.removeEventListener('click', swallowClick, true);
          }, 80);
        }
      };

      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', cleanup);
      window.addEventListener('pointercancel', cleanup);
      window.addEventListener('dragstart', preventNativeDrag, true);
    },
    [axis, disabled, scrollContainerRef, stopAutoScroll]
  );

  useEffect(() => {
    return () => stopAutoScroll();
  }, [stopAutoScroll]);

  return {
    draggingId,
    ghost,
    ghostNodeRef,
    registerItem,
    startDrag,
    wasJustDragged,
  };
}
