import React, { useState, useRef, useCallback, useEffect } from 'react';

export interface CardDragGhostState {
  id: string;
  label: string;
  sublabel?: string;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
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
 * Uses a GPU-composited floating ghost, a 6px drag threshold (so clicks still work),
 * edge auto-scrolling inside the card's scroll container, and 115ms anti-jitter throttling.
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
  const itemIdsRef = useRef<string[]>(itemIds);
  const onReorderRef = useRef(onReorder);
  const lastSwapAtRef = useRef(0);
  const activePointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    itemIdsRef.current = itemIds;
  }, [itemIds]);

  useEffect(() => {
    onReorderRef.current = onReorder;
  }, [onReorder]);

  const registerItem = useCallback((id: string) => {
    return (node: HTMLElement | null) => {
      if (node) {
        itemNodeMapRef.current.set(id, node);
      } else {
        itemNodeMapRef.current.delete(id);
      }
    };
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

      const sourceNode = itemNodeMapRef.current.get(id);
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
        if (now - lastSwapAtRef.current < 115) return;

        const currentIds = itemIdsRef.current;
        const fromIdx = currentIds.indexOf(id);
        if (fromIdx === -1) return;

        for (let i = 0; i < currentIds.length; i++) {
          const candidateId = currentIds[i];
          if (candidateId === id) continue;
          const node = itemNodeMapRef.current.get(candidateId);
          if (!node) continue;
          const r = node.getBoundingClientRect();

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

      const onPointerMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        activePointerRef.current = { x: ev.clientX, y: ev.clientY };

        if (!dragActivated) {
          if (Math.hypot(dx, dy) < 6) return;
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
        stopAutoScroll();
        if (dragActivated) {
          document.body.style.userSelect = '';
          document.body.style.cursor = '';
          setDraggingId(null);
          setGhost(null);
        }
      };

      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', cleanup);
      window.addEventListener('pointercancel', cleanup);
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
  };
}
