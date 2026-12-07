import { DashboardCardInstance } from '../types';

export const CARD_GAP = 24;
export const GRID_COLS = 12;
export const MIN_CARD_COLS = 3;
export const MAX_CARD_COLS = 12;

export type ResizeDirection = 'n' | 's' | 'w' | 'e' | 'nw' | 'ne' | 'sw' | 'se';

export interface FreeCardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlacedCardRect {
  card: DashboardCardInstance;
  cardIndex: number;
  rowIndex: number;
  posInRow: number;
  rowCardCount: number;
  rowTotalCols: number;
  colStart: number;
  colSpan: number;
  x: number;
  y: number;
  slotW: number;
  cardW: number;
  h: number;
  rowY: number;
  rowHeight: number;
  isOnLeftWall: boolean;
  isOnRightWall: boolean;
}

export interface LayoutRowGroup {
  rowIndex: number;
  y: number;
  height: number;
  totalCols: number;
  rects: PlacedCardRect[];
}

export interface StableRowLayoutResult {
  rects: PlacedCardRect[];
  rows: LayoutRowGroup[];
  totalHeight: number;
}

export function clampNum(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function colSpanToWidthPct(cols: number): number {
  const clean = clampNum(Math.round(cols), MIN_CARD_COLS, MAX_CARD_COLS);
  return Math.round((clean / GRID_COLS) * 10000) / 100;
}

export function getCardColSpan(card: Pick<DashboardCardInstance, 'colSpan' | 'widthPct'>): number {
  if (typeof card.widthPct === 'number' && !Number.isNaN(card.widthPct)) {
    return clampNum(Math.round((card.widthPct / 100) * GRID_COLS), MIN_CARD_COLS, MAX_CARD_COLS);
  }
  return clampNum(Math.round(card.colSpan || 6), MIN_CARD_COLS, MAX_CARD_COLS);
}

export function getCardWidthPctClean(card: Pick<DashboardCardInstance, 'colSpan' | 'widthPct'>): number {
  return colSpanToWidthPct(getCardColSpan(card));
}

export function getMinCardHeight(card: Pick<DashboardCardInstance, 'type'>): number {
  return card.type === 'study_matrix' ? 220 : 260;
}

/**
 * Row-Stable 12-Column Dashboard Layout Engine.
 *
 * Unlike greedy 2D bin-packing (which teleports cards across columns and scrambles lower rows
 * whenever a card's height or width changes), this engine strictly preserves horizontal row groups:
 * - Cards are placed sequentially into rows up to 12 columns (respecting explicit `rowBreak`).
 * - Each row starts cleanly below the tallest card of the previous row.
 * - Resizing a card's height ONLY shifts rows below vertically together—zero column swapping.
 */
export function computeStableRowLayout(
  cards: DashboardCardInstance[],
  containerWidth: number
): StableRowLayoutResult {
  const virtualWidth = Math.max(320, containerWidth + CARD_GAP);
  const rows: LayoutRowGroup[] = [];
  const rects: PlacedCardRect[] = new Array(cards.length);

  interface DraftRowItem {
    card: DashboardCardInstance;
    cardIndex: number;
    colSpan: number;
  }

  const rawRows: DraftRowItem[][] = [];
  let currentRow: DraftRowItem[] = [];
  let currentRowCols = 0;

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const colSpan = getCardColSpan(card);
    const forceNewRow = currentRow.length > 0 && (Boolean(card.rowBreak) || currentRowCols + colSpan > GRID_COLS);

    if (forceNewRow) {
      rawRows.push(currentRow);
      currentRow = [];
      currentRowCols = 0;
    }

    currentRow.push({ card, cardIndex: i, colSpan });
    currentRowCols += colSpan;
  }

  if (currentRow.length > 0) {
    rawRows.push(currentRow);
  }

  let cursorY = 0;

  for (let rIdx = 0; rIdx < rawRows.length; rIdx++) {
    const items = rawRows[rIdx];
    const rowTotalCols = items.reduce((sum, item) => sum + item.colSpan, 0);
    const rowHeight = items.reduce((maxH, item) => Math.max(maxH, item.card.height), 0);
    const rowRects: PlacedCardRect[] = [];

    let colCursor = 0;
    for (let pos = 0; pos < items.length; pos++) {
      const { card, cardIndex, colSpan } = items[pos];
      const slotW = (colSpan / GRID_COLS) * virtualWidth;
      const x = (colCursor / GRID_COLS) * virtualWidth;
      const cardW = Math.max(200, slotW - CARD_GAP);

      const placed: PlacedCardRect = {
        card,
        cardIndex,
        rowIndex: rIdx,
        posInRow: pos,
        rowCardCount: items.length,
        rowTotalCols,
        colStart: colCursor,
        colSpan,
        x,
        y: cursorY,
        slotW,
        cardW,
        h: card.height,
        rowY: cursorY,
        rowHeight,
        isOnLeftWall: colCursor === 0,
        isOnRightWall: colCursor + colSpan >= GRID_COLS,
      };

      rects[cardIndex] = placed;
      rowRects.push(placed);
      colCursor += colSpan;
    }

    rows.push({
      rowIndex: rIdx,
      y: cursorY,
      height: rowHeight,
      totalCols: rowTotalCols,
      rects: rowRects,
    });

    cursorY += rowHeight + CARD_GAP;
  }

  return {
    rects,
    rows,
    totalHeight: Math.max(0, cursorY - CARD_GAP),
  };
}

/**
 * Deterministic, Row-Stable Horizontal & Vertical Resize Solver (Normal Mode).
 *
 * Always computes from `startCards` & `startLayout` captured at pointer-down so dragging back
 * and forth NEVER drifts or cumulatively corrupts siblings or lower rows.
 *
 * - Inner edges (between two cards on the same row) act as smooth split-pane dividers:
 *   growing one shrinks its neighbor, shrinking one grows its neighbor, keeping lower rows 100% still.
 * - Outer wall edges (right wall dragged rightwards, left wall dragged leftwards) smoothly
 *   extend the card by consuming free row space and yielding adjacent same-row siblings down to MIN_CARD_COLS,
 *   never locking up at the wall.
 * - Anchors the row immediately below with `rowBreak: true` so shrinking a card never pulls lower rows upward.
 */
export function computeRowStableResize(params: {
  startCards: DashboardCardInstance[];
  startLayout: StableRowLayoutResult;
  cardId: string;
  direction: ResizeDirection;
  targetCols: number;
  nextHeight: number;
  isCardPinnedFn: (card: DashboardCardInstance) => boolean;
}): DashboardCardInstance[] {
  const { startCards, startLayout, cardId, direction, targetCols, nextHeight, isCardPinnedFn } = params;

  const activeRect = startLayout.rects.find((r) => r?.card.id === cardId);
  if (!activeRect) return startCards;

  const isHorizontal = direction !== 'n' && direction !== 's';
  const clampedTargetCols = clampNum(Math.round(targetCols), MIN_CARD_COLS, MAX_CARD_COLS);

  // Pure vertical resize or unchanged column span: touch ONLY this card's height
  if (!isHorizontal || clampedTargetCols === activeRect.colSpan) {
    return startCards.map((c) =>
      c.id === cardId ? { ...c, height: nextHeight } : c
    );
  }

  const row = startLayout.rows[activeRect.rowIndex];
  if (!row) return startCards;

  const rowRects = row.rects;
  const posInRow = activeRect.posInRow;
  const startCols = activeRect.colSpan;
  const deltaCols = clampedTargetCols - startCols;

  const isEast = direction === 'e' || direction === 'ne' || direction === 'se';
  const isWest = direction === 'w' || direction === 'nw' || direction === 'sw';

  // Detect whether the dragged handle is an INNER divider edge touching a same-row sibling
  const innerSibling =
    isEast && posInRow < rowRects.length - 1
      ? rowRects[posInRow + 1]
      : isWest && posInRow > 0
      ? rowRects[posInRow - 1]
      : null;

  // Compute updated column spans for cards in this row
  const nextColById = new Map<string, number>();
  rowRects.forEach((r) => nextColById.set(r.card.id, r.colSpan));
  nextColById.set(cardId, clampedTargetCols);

  const rowBreakOverrides = new Map<string, boolean>();

  // Anchor the first card of the NEXT row so shrinking cards in this row never sucks lower rows up
  const nextRow = startLayout.rows[activeRect.rowIndex + 1];
  if (nextRow && nextRow.rects.length > 0) {
    const nextRowAnchor = nextRow.rects[0].card;
    if (!isCardPinnedFn(nextRowAnchor)) {
      rowBreakOverrides.set(nextRowAnchor.id, true);
    }
  }

  if (rowRects.length > 1) {
    // Order other siblings by proximity to the dragged card (closest neighbor yields first)
    const otherSiblings = rowRects
      .filter((r) => r.card.id !== cardId && !isCardPinnedFn(r.card))
      .sort((a, b) => {
        if (innerSibling) {
          if (a.card.id === innerSibling.card.id) return -1;
          if (b.card.id === innerSibling.card.id) return 1;
        }
        return Math.abs(a.posInRow - posInRow) - Math.abs(b.posInRow - posInRow);
      });

    if (deltaCols > 0) {
      // Growing wider: use free slack in this row first, then smoothly yield from same-row siblings
      const freeSlack = Math.max(0, GRID_COLS - row.totalCols);
      let neededFromSiblings = Math.max(0, deltaCols - freeSlack);

      const maxYieldable = otherSiblings.reduce(
        (sum, sib) => sum + Math.max(0, sib.colSpan - MIN_CARD_COLS),
        0
      );

      if (neededFromSiblings <= maxYieldable) {
        // Fits cleanly on the SAME row — zero wrap, zero lower-card movement!
        for (const sib of otherSiblings) {
          if (neededFromSiblings <= 0) break;
          const canGive = Math.max(0, (nextColById.get(sib.card.id) ?? sib.colSpan) - MIN_CARD_COLS);
          const take = Math.min(canGive, neededFromSiblings);
          if (take > 0) {
            nextColById.set(sib.card.id, (nextColById.get(sib.card.id) ?? sib.colSpan) - take);
            neededFromSiblings -= take;
          }
        }
      } else {
        // User intentionally pushed past max shared capacity (e.g. 10-12 cols in a 2-card row):
        // Let the card expand cleanly to `clampedTargetCols`, keep displaced siblings at their comfortable original width
        // (they flow right underneath while `nextRowAnchor` keeps lower rows 100% locked!).
      }
    } else if (deltaCols < 0 && innerSibling && !isCardPinnedFn(innerSibling.card)) {
      // Shrinking from an INNER divider edge: smoothly expand the adjacent sibling into the freed columns
      const freed = Math.abs(deltaCols);
      const currentRowSum = Array.from(nextColById.values()).reduce((s, v) => s + v, 0);
      const roomForSibling = Math.max(0, GRID_COLS - currentRowSum);
      const give = Math.min(freed, roomForSibling, MAX_CARD_COLS - innerSibling.colSpan);
      if (give > 0) {
        nextColById.set(innerSibling.card.id, innerSibling.colSpan + give);
      }
    }
    // Shrinking from an OUTER wall edge: shrink only this card; `nextRowAnchor` stays locked on the row below.
  }

  return startCards.map((c) => {
    const updatedCols = nextColById.get(c.id);
    const hasBreakOverride = rowBreakOverrides.has(c.id);
    if (c.id === cardId) {
      const cols = updatedCols ?? clampedTargetCols;
      return {
        ...c,
        colSpan: cols,
        widthPct: colSpanToWidthPct(cols),
        height: nextHeight,
      };
    }
    if (updatedCols !== undefined || hasBreakOverride) {
      return {
        ...c,
        ...(updatedCols !== undefined
          ? { colSpan: updatedCols, widthPct: colSpanToWidthPct(updatedCols) }
          : {}),
        ...(hasBreakOverride ? { rowBreak: rowBreakOverrides.get(c.id) } : {}),
      };
    }
    return c;
  });
}

/**
 * Wall-Unlocked Freeform Resize for Metaverse Edit Mode.
 *
 * Fixes wall locking:
 * - Pulling the right edge (`e`/`ne`/`se`) rightwards on a right-wall card grows it by sliding `x` leftward.
 * - Pulling the left edge (`w`/`nw`/`sw`) leftwards on a left-wall card grows it by extending rightward.
 * - Pulling the top edge (`n`/`nw`/`ne`) upward on the top wall grows it downward.
 * - Softly snaps to 12-column boundaries within 10px (unless `disableSnap` is held via Alt).
 */
export function computeMetaverseFreeResize(params: {
  startRect: FreeCardRect;
  direction: ResizeDirection;
  dx: number;
  dy: number;
  maxW: number;
  minW: number;
  minH: number;
  maxH: number;
  disableSnap?: boolean;
}): FreeCardRect {
  const { startRect, direction, dx, dy, maxW, minW, minH, maxH, disableSnap = false } = params;
  const virtualW = Math.max(320, maxW + CARD_GAP);
  const colUnit = virtualW / GRID_COLS;
  const SNAP_THRESHOLD = 10;

  const snapEdgeX = (rawX: number): number => {
    if (disableSnap) return rawX;
    const nearestCol = Math.round(rawX / colUnit);
    const snapped = nearestCol * colUnit;
    return Math.abs(rawX - snapped) <= SNAP_THRESHOLD ? clampNum(snapped, 0, maxW) : rawX;
  };

  const snapRightEdge = (rawRight: number): number => {
    if (disableSnap) return rawRight;
    const nearestCol = Math.round((rawRight + CARD_GAP) / colUnit);
    const snappedRight = nearestCol * colUnit - CARD_GAP;
    if (Math.abs(rawRight - maxW) <= SNAP_THRESHOLD) return maxW;
    return Math.abs(rawRight - snappedRight) <= SNAP_THRESHOLD
      ? clampNum(snappedRight, minW, maxW)
      : rawRight;
  };

  let nextX = startRect.x;
  let nextY = startRect.y;
  let nextW = startRect.w;
  let nextH = startRect.h;

  if (direction === 'w' || direction === 'nw' || direction === 'sw') {
    const rawW = clampNum(startRect.w - dx, minW, maxW);
    const rawX = startRect.x + (startRect.w - rawW);
    if (rawX >= 0) {
      const snappedX = snapEdgeX(rawX);
      const anchorRight = startRect.x + startRect.w;
      nextW = clampNum(anchorRight - snappedX, minW, maxW);
      nextX = clampNum(anchorRight - nextW, 0, maxW - nextW);
    } else {
      // Flush with LEFT WALL: keep x = 0 and extend rightward so left-wall cards always grow freely!
      nextX = 0;
      const rightEdge = snapRightEdge(rawW);
      nextW = clampNum(rightEdge, minW, maxW);
    }
  } else if (direction === 'e' || direction === 'ne' || direction === 'se') {
    const rawW = clampNum(startRect.w + dx, minW, maxW);
    if (startRect.x + rawW <= maxW) {
      const snappedRight = snapRightEdge(startRect.x + rawW);
      nextX = startRect.x;
      nextW = clampNum(snappedRight - nextX, minW, maxW - nextX);
    } else {
      // Flush with RIGHT WALL: slide x leftward so right-wall cards always extend freely!
      nextW = rawW;
      const rawLeft = Math.max(0, maxW - nextW);
      const snappedLeft = snapEdgeX(rawLeft);
      nextX = clampNum(snappedLeft, 0, Math.max(0, maxW - minW));
      nextW = clampNum(maxW - nextX, minW, maxW);
    }
  }

  if (direction === 'n' || direction === 'nw' || direction === 'ne') {
    const rawH = clampNum(startRect.h - dy, minH, maxH);
    const rawY = startRect.y + (startRect.h - rawH);
    if (rawY >= 0) {
      nextY = rawY;
      nextH = rawH;
    } else {
      nextY = 0;
      nextH = rawH;
    }
  } else if (direction === 's' || direction === 'sw' || direction === 'se') {
    nextH = clampNum(startRect.h + dy, minH, maxH);
  }

  return {
    x: Math.round(nextX),
    y: Math.round(nextY),
    w: Math.round(nextW),
    h: Math.round(nextH),
  };
}

/**
 * WYSIWYG Metaverse Exit Clustering:
 * Preserves the exact visual rows & side-by-side pairings crafted in Metaverse mode,
 * snapping cleanly to 12 columns and trimming minor rounding overflows so paired cards
 * stay on the same row instead of wrapping unexpectedly.
 */
export function computeMetaverseExitCards(params: {
  cards: DashboardCardInstance[];
  freeLayoutMap: Record<string, FreeCardRect>;
  containerWidth: number;
  isMobileViewport: boolean;
  getMobileHeightFn: (card: DashboardCardInstance) => number;
  isCardPinnedFn: (card: DashboardCardInstance) => boolean;
}): DashboardCardInstance[] {
  const { cards, freeLayoutMap, containerWidth, isMobileViewport, getMobileHeightFn, isCardPinnedFn } = params;
  const virtualWidth = Math.max(320, containerWidth + CARD_GAP);

  const pinnedAtIndex = new Map<number, DashboardCardInstance>();
  const movable: Array<{ card: DashboardCardInstance; rect: FreeCardRect }> = [];

  cards.forEach((card, idx) => {
    if (isCardPinnedFn(card) || (isMobileViewport && card.type === 'study_matrix')) {
      pinnedAtIndex.set(idx, card);
      return;
    }
    const fallbackW = clampNum((getCardWidthPctClean(card) / 100) * virtualWidth - CARD_GAP, 220, containerWidth);
    const fallbackH = isMobileViewport ? getMobileHeightFn(card) : card.height;
    const rect = freeLayoutMap[card.id] ?? {
      x: 0,
      y: idx * (fallbackH + CARD_GAP),
      w: fallbackW,
      h: fallbackH,
    };
    movable.push({ card, rect });
  });

  if (isMobileViewport) {
    movable.sort((a, b) => a.rect.y - b.rect.y);
    const fittedMobile = movable.map(({ card, rect }) => ({
      ...card,
      mobileHeight: clampNum(Math.round(rect.h / 20) * 20, 200, 920),
    }));
    const out: DashboardCardInstance[] = [];
    let cursor = 0;
    for (let i = 0; i < cards.length; i++) {
      const pinned = pinnedAtIndex.get(i);
      if (pinned) out.push(pinned);
      else if (cursor < fittedMobile.length) out.push(fittedMobile[cursor++]);
    }
    return out;
  }

  // Sort top-to-bottom by vertical center first, then group horizontally overlapping bands into visual rows
  const byTop = [...movable].sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);
  const visualRows: Array<{
    bandTop: number;
    bandBottom: number;
    items: Array<{ card: DashboardCardInstance; rect: FreeCardRect; colSpan: number }>;
  }> = [];

  for (const entry of byTop) {
    const rawCols = clampNum(
      Math.round(((entry.rect.w + CARD_GAP) / virtualWidth) * GRID_COLS),
      MIN_CARD_COLS,
      MAX_CARD_COLS
    );
    const entryTop = entry.rect.y;
    const entryBottom = entry.rect.y + entry.rect.h;

    let bestRow: (typeof visualRows)[number] | null = null;
    let bestOverlap = 0;

    for (const row of visualRows) {
      const overlap = Math.min(row.bandBottom, entryBottom) - Math.max(row.bandTop, entryTop);
      const minBandH = Math.min(row.bandBottom - row.bandTop, entry.rect.h);
      const horizConflict = row.items.some(
        (it) => entry.rect.x < it.rect.x + it.rect.w - 36 && entry.rect.x + entry.rect.w > it.rect.x + 36
      );
      if (!horizConflict && overlap >= minBandH * 0.3 && overlap > bestOverlap) {
        bestOverlap = overlap;
        bestRow = row;
      }
    }

    if (bestRow) {
      bestRow.items.push({ card: entry.card, rect: entry.rect, colSpan: rawCols });
      bestRow.bandTop = Math.min(bestRow.bandTop, entryTop);
      bestRow.bandBottom = Math.max(bestRow.bandBottom, entryBottom);
    } else {
      visualRows.push({
        bandTop: entryTop,
        bandBottom: entryBottom,
        items: [{ card: entry.card, rect: entry.rect, colSpan: rawCols }],
      });
    }
  }

  visualRows.sort((a, b) => a.bandTop - b.bandTop);

  const fittedMovable: DashboardCardInstance[] = [];
  visualRows.forEach((row, rowIdx) => {
    row.items.sort((a, b) => a.rect.x - b.rect.x);

    // If side-by-side cards in a visual row exceed 12 cols slightly from rounding, trim widest cards down cleanly
    let sumCols = row.items.reduce((s, it) => s + it.colSpan, 0);
    while (sumCols > GRID_COLS && row.items.some((it) => it.colSpan > MIN_CARD_COLS)) {
      let widest = row.items[0];
      for (const it of row.items) {
        if (it.colSpan > widest.colSpan) widest = it;
      }
      if (widest.colSpan <= MIN_CARD_COLS) break;
      widest.colSpan -= 1;
      sumCols -= 1;
    }

    row.items.forEach((item, posInRow) => {
      const minH = getMinCardHeight(item.card);
      const snappedH = clampNum(Math.round(item.rect.h / 20) * 20, minH, 920);
      fittedMovable.push({
        ...item.card,
        colSpan: item.colSpan,
        widthPct: colSpanToWidthPct(item.colSpan),
        height: snappedH,
        rowBreak: rowIdx > 0 && posInRow === 0 ? true : undefined,
      });
    });
  });

  const fittedCards: DashboardCardInstance[] = [];
  let cursor = 0;
  for (let i = 0; i < cards.length; i++) {
    const pinnedCard = pinnedAtIndex.get(i);
    if (pinnedCard) {
      fittedCards.push(pinnedCard);
    } else if (cursor < fittedMovable.length) {
      fittedCards.push(fittedMovable[cursor++]);
    }
  }

  return fittedCards;
}
