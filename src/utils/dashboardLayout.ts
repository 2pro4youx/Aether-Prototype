import { DashboardCardInstance } from '../types';

export const CARD_GAP = 24;
export const GRID_COLS = 12;
export const MIN_CARD_COLS = 3;
export const MAX_CARD_COLS = 12;
export const MAX_CARD_HEIGHT = 4800;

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
  colStart: number;
  colSpan: number;
  colEnd: number;
  x: number;
  y: number;
  slotW: number;
  cardW: number;
  h: number;
  isOnLeftWall: boolean;
  isOnRightWall: boolean;
}

export interface SkylineLayoutResult {
  rects: PlacedCardRect[];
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
 * Column-Locked Skyline Gravity Layout Engine (12-Column Bento Grid).
 *
 * Solves BOTH problems simultaneously:
 * 1. Zero unused dead vertical space: Each card rests directly on the skyline of its own
 *    columns (`[colStart .. colStart + colSpan - 1]`), so a shorter left card lets the next
 *    left-column card tuck right underneath it with only a 24px gap—even beside a tall right card.
 * 2. Zero horizontal scrambling on resize: Cards with a persisted `gridX` stay locked to their
 *    column lane whenever cards above grow or shrink—they glide smoothly up/down without ever
 *    jumping across to another column.
 * 3. Cards without `gridX` yet (legacy layouts or freshly added cards) automatically pick the
 *    column lane with the lowest skyline height, immediately filling open vertical pockets.
 */
export function computeSkylineLayout(
  cards: DashboardCardInstance[],
  containerWidth: number
): SkylineLayoutResult {
  const virtualWidth = Math.max(320, containerWidth + CARD_GAP);
  const skyline = new Array<number>(GRID_COLS).fill(0);
  const rects: PlacedCardRect[] = new Array(cards.length);

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const colSpan = getCardColSpan(card);
    const maxStart = GRID_COLS - colSpan;

    let colStart: number;
    if (typeof card.gridX === 'number' && Number.isFinite(card.gridX)) {
      colStart = clampNum(Math.round(card.gridX), 0, maxStart);
    } else {
      // Auto-place into the lowest open column pocket (ties broken by leftmost column)
      let bestStart = 0;
      let bestY = Infinity;
      for (let candidate = 0; candidate <= maxStart; candidate++) {
        let peak = 0;
        for (let c = candidate; c < candidate + colSpan; c++) {
          if (skyline[c] > peak) peak = skyline[c];
        }
        if (peak < bestY - 0.5) {
          bestY = peak;
          bestStart = candidate;
        }
      }
      colStart = bestStart;
    }

    let y = 0;
    for (let c = colStart; c < colStart + colSpan; c++) {
      if (skyline[c] > y) y = skyline[c];
    }

    const slotW = (colSpan / GRID_COLS) * virtualWidth;
    const x = (colStart / GRID_COLS) * virtualWidth;
    const cardW = Math.max(200, slotW - CARD_GAP);
    const h = card.height;

    rects[i] = {
      card,
      cardIndex: i,
      colStart,
      colSpan,
      colEnd: colStart + colSpan,
      x,
      y,
      slotW,
      cardW,
      h,
      isOnLeftWall: colStart === 0,
      isOnRightWall: colStart + colSpan >= GRID_COLS,
    };

    const nextBottom = y + h + CARD_GAP;
    for (let c = colStart; c < colStart + colSpan; c++) {
      skyline[c] = nextBottom;
    }
  }

  let maxBottom = 0;
  for (let c = 0; c < GRID_COLS; c++) {
    if (skyline[c] > maxBottom) maxBottom = skyline[c];
  }

  return {
    rects,
    totalHeight: Math.max(0, maxBottom - CARD_GAP),
  };
}

function verticalOverlapPx(topA: number, bottomA: number, topB: number, bottomB: number): number {
  return Math.min(bottomA, bottomB) - Math.max(topA, topB);
}

/**
 * Deterministic, Column-Locked & Wall-Unlocked Resize Solver (Normal Mode).
 *
 * Always solves from `startCards` & `startLayout` captured at pointer-down so dragging back
 * and forth NEVER drifts or cumulatively corrupts other cards.
 *
 * - Locks resolved `gridX` for all unpinned cards so vertical height changes NEVER cause
 *   lower cards to jump sideways across columns.
 * - Right-wall cards dragged rightward grow smoothly leftward (sliding `gridX` left) while
 *   compressing adjacent left-side peers in the same vertical band down to `MIN_CARD_COLS`.
 * - Left-wall cards dragged leftward grow smoothly rightward while compressing right-side peers.
 * - Inner divider edges act as smooth split-panes when shrinking—expanding flush side-by-side
 *   peers ONLY if no other card in that peer's vertical band would be collided with.
 */
export function computeColumnStableResize(params: {
  startCards: DashboardCardInstance[];
  startLayout: SkylineLayoutResult;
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

  // Stamp resolved `gridX` on all unpinned cards so skyline gravity stays column-locked
  const lockedGridX = new Map<string, number>();
  const lockedColSpan = new Map<string, number>();
  for (const r of startLayout.rects) {
    if (!r) continue;
    lockedGridX.set(r.card.id, r.colStart);
    lockedColSpan.set(r.card.id, r.colSpan);
  }

  // Pure vertical resize or unchanged column span: update ONLY this card's height while locking lanes
  if (!isHorizontal || clampedTargetCols === activeRect.colSpan) {
    return startCards.map((c) => {
      const gx = lockedGridX.get(c.id);
      if (c.id === cardId) {
        return {
          ...c,
          height: nextHeight,
          gridX: gx ?? c.gridX,
          rowBreak: undefined,
        };
      }
      if (!isCardPinnedFn(c) && gx !== undefined && c.gridX !== gx) {
        return { ...c, gridX: gx, rowBreak: undefined };
      }
      return c;
    });
  }

  const startColStart = activeRect.colStart;
  const startColSpan = activeRect.colSpan;
  const startColEnd = activeRect.colEnd;
  const deltaCols = clampedTargetCols - startColSpan;

  const isEast = direction === 'e' || direction === 'ne' || direction === 'se';
  const isWest = direction === 'w' || direction === 'nw' || direction === 'sw';

  let nextColStart = startColStart;
  let nextColEnd = startColEnd;

  if (isEast) {
    nextColStart = startColStart;
    nextColEnd = startColStart + clampedTargetCols;
    // Right-wall unlock: when pulling right edge past col 12, keep right edge pinned to col 12 and grow leftward!
    if (nextColEnd > GRID_COLS) {
      nextColEnd = GRID_COLS;
      nextColStart = GRID_COLS - clampedTargetCols;
    }
  } else if (isWest) {
    nextColEnd = startColEnd;
    nextColStart = startColEnd - clampedTargetCols;
    // Left-wall unlock: when pulling left edge past col 0, keep left edge pinned to col 0 and grow rightward!
    if (nextColStart < 0) {
      nextColStart = 0;
      nextColEnd = clampedTargetCols;
    }
  }

  lockedGridX.set(cardId, nextColStart);
  lockedColSpan.set(cardId, clampedTargetCols);

  const activeTop = activeRect.y;
  const activeBottom = activeRect.y + Math.max(activeRect.h, nextHeight);

  // Only consider unpinned peers that actually share a horizontal band with the resized card
  const bandPeers = startLayout.rects.filter((r) => {
    if (!r || r.card.id === cardId || isCardPinnedFn(r.card)) return false;
    return verticalOverlapPx(activeTop, activeBottom, r.y, r.y + r.h) > 20;
  });

  // 1) Active card expanded RIGHTWARD into right-side peers
  if (nextColEnd > startColEnd) {
    const rightPeers = bandPeers.filter((r) => r.colStart >= startColEnd && r.colStart < nextColEnd);
    for (const peer of rightPeers) {
      const remainingInSlot = peer.colEnd - nextColEnd;
      if (remainingInSlot >= MIN_CARD_COLS) {
        lockedGridX.set(peer.card.id, nextColEnd);
        lockedColSpan.set(peer.card.id, remainingInSlot);
      } else {
        // Check if peer can shift right into free wall space while staying >= MIN_CARD_COLS
        const freeRightEdge = GRID_COLS;
        const maxPossibleSpan = freeRightEdge - nextColEnd;
        const blockedByOtherRight = bandPeers.some(
          (other) =>
            other.card.id !== peer.card.id &&
            other.colStart >= peer.colEnd &&
            verticalOverlapPx(peer.y, peer.y + peer.h, other.y, other.y + other.h) > 12
        );
        if (!blockedByOtherRight && maxPossibleSpan >= MIN_CARD_COLS) {
          lockedGridX.set(peer.card.id, nextColEnd);
          lockedColSpan.set(peer.card.id, Math.min(peer.colSpan, maxPossibleSpan));
        }
        // Otherwise leave peer at its comfortable original width/lane; skyline drops it cleanly below!
      }
    }
  }

  // 2) Active card expanded LEFTWARD into left-side peers (west handle OR right-wall unlock!)
  if (nextColStart < startColStart) {
    const leftPeers = bandPeers.filter((r) => r.colEnd <= startColStart && r.colEnd > nextColStart);
    for (const peer of leftPeers) {
      const remainingInSlot = nextColStart - peer.colStart;
      if (remainingInSlot >= MIN_CARD_COLS) {
        lockedGridX.set(peer.card.id, peer.colStart);
        lockedColSpan.set(peer.card.id, remainingInSlot);
      } else {
        const blockedByOtherLeft = bandPeers.some(
          (other) =>
            other.card.id !== peer.card.id &&
            other.colEnd <= peer.colStart &&
            verticalOverlapPx(peer.y, peer.y + peer.h, other.y, other.y + other.h) > 12
        );
        if (!blockedByOtherLeft && nextColStart >= MIN_CARD_COLS) {
          const nextPeerSpan = Math.min(peer.colSpan, nextColStart);
          lockedGridX.set(peer.card.id, Math.max(0, nextColStart - nextPeerSpan));
          lockedColSpan.set(peer.card.id, nextPeerSpan);
        }
        // Otherwise leave peer at its original width/lane; skyline drops it cleanly below!
      }
    }
  }

  // 3) Active card SHRUNK from an inner divider edge: smoothly expand flush peers if unobstructed
  if (deltaCols < 0) {
    if (isEast && nextColEnd < startColEnd) {
      const flushRightPeers = bandPeers.filter((r) => r.colStart === startColEnd);
      const flushIds = new Set(flushRightPeers.map((r) => r.card.id));
      for (const peer of flushRightPeers) {
        const hasBlocker = startLayout.rects.some((other) => {
          if (!other || other.card.id === cardId || flushIds.has(other.card.id)) return false;
          const vOverlap = verticalOverlapPx(peer.y, peer.y + peer.h, other.y, other.y + other.h) > 12;
          const hOverlap = other.colStart < startColEnd && other.colEnd > nextColEnd;
          return vOverlap && hOverlap;
        });
        if (!hasBlocker) {
          const expandedSpan = clampNum(peer.colEnd - nextColEnd, MIN_CARD_COLS, MAX_CARD_COLS);
          lockedGridX.set(peer.card.id, nextColEnd);
          lockedColSpan.set(peer.card.id, expandedSpan);
        }
      }
    } else if (isWest && nextColStart > startColStart) {
      const flushLeftPeers = bandPeers.filter((r) => r.colEnd === startColStart);
      const flushIds = new Set(flushLeftPeers.map((r) => r.card.id));
      for (const peer of flushLeftPeers) {
        const hasBlocker = startLayout.rects.some((other) => {
          if (!other || other.card.id === cardId || flushIds.has(other.card.id)) return false;
          const vOverlap = verticalOverlapPx(peer.y, peer.y + peer.h, other.y, other.y + other.h) > 12;
          const hOverlap = other.colStart < nextColStart && other.colEnd > startColStart;
          return vOverlap && hOverlap;
        });
        if (!hasBlocker) {
          const expandedSpan = clampNum(nextColStart - peer.colStart, MIN_CARD_COLS, MAX_CARD_COLS);
          lockedGridX.set(peer.card.id, peer.colStart);
          lockedColSpan.set(peer.card.id, expandedSpan);
        }
      }
    }
  }

  return startCards.map((c) => {
    const gx = lockedGridX.get(c.id);
    const cols = lockedColSpan.get(c.id);
    if (c.id === cardId) {
      const finalCols = cols ?? clampedTargetCols;
      return {
        ...c,
        colSpan: finalCols,
        widthPct: colSpanToWidthPct(finalCols),
        gridX: gx ?? nextColStart,
        height: nextHeight,
        rowBreak: undefined,
      };
    }
    if (!isCardPinnedFn(c) && (gx !== undefined || cols !== undefined)) {
      const finalCols = cols ?? getCardColSpan(c);
      return {
        ...c,
        colSpan: finalCols,
        widthPct: colSpanToWidthPct(finalCols),
        gridX: gx ?? c.gridX,
        rowBreak: undefined,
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
 * WYSIWYG Metaverse Exit Placement for Column-Locked Skyline Layout.
 *
 * Preserves asymmetric bento arrangements (e.g., 2 stacked left cards beside 1 tall right card)
 * by snapping each card's `gridX` and `colSpan` directly to the 12-column grid, trimming minor
 * rounding overlaps between side-by-side cards, and ordering top-to-bottom so skyline gravity
 * reproduces the exact layout with ZERO wasted vertical space.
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
  const colUnit = virtualWidth / GRID_COLS;

  const pinnedAtIndex = new Map<number, DashboardCardInstance>();
  const movable: Array<{
    card: DashboardCardInstance;
    rect: FreeCardRect;
    gridX: number;
    colSpan: number;
    snappedH: number;
  }> = [];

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
    const colSpan = clampNum(Math.round((rect.w + CARD_GAP) / colUnit), MIN_CARD_COLS, MAX_CARD_COLS);
    const gridX = clampNum(Math.round(rect.x / colUnit), 0, GRID_COLS - colSpan);
    const minH = getMinCardHeight(card);
    const snappedH = clampNum(Math.round(rect.h / 20) * 20, minH, MAX_CARD_HEIGHT);
    movable.push({ card, rect, gridX, colSpan, snappedH });
  });

  if (isMobileViewport) {
    movable.sort((a, b) => a.rect.y - b.rect.y);
    const fittedMobile = movable.map(({ card, rect }) => ({
      ...card,
      mobileHeight: clampNum(Math.round(rect.h / 20) * 20, 200, MAX_CARD_HEIGHT),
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

  // Sort top-to-bottom (quantized slightly so side-by-side pairs stay ordered left-to-right)
  movable.sort((a, b) => {
    const yDiff = a.rect.y - b.rect.y;
    if (Math.abs(yDiff) > 28) return yDiff;
    return a.rect.x - b.rect.x;
  });

  // Resolve minor rounding overlaps between cards that were genuinely side-by-side in Metaverse
  for (let i = 0; i < movable.length; i++) {
    for (let j = i + 1; j < movable.length; j++) {
      const a = movable[i];
      const b = movable[j];
      const vOverlap = verticalOverlapPx(a.rect.y, a.rect.y + a.rect.h, b.rect.y, b.rect.y + b.rect.h);
      const minH = Math.min(a.rect.h, b.rect.h);
      if (vOverlap < minH * 0.28) continue;

      const left = a.rect.x <= b.rect.x ? a : b;
      const right = left === a ? b : a;

      // Only treat as side-by-side if their pixel rects were clearly horizontally separated
      const pixelOverlapX = left.rect.x + left.rect.w - right.rect.x;
      if (pixelOverlapX > Math.min(left.rect.w, right.rect.w) * 0.35) continue;

      let overlapCols = left.gridX + left.colSpan - right.gridX;
      while (overlapCols > 0) {
        if (right.gridX + right.colSpan < GRID_COLS) {
          right.gridX += 1;
        } else if (left.colSpan >= right.colSpan && left.colSpan > MIN_CARD_COLS) {
          left.colSpan -= 1;
        } else if (right.colSpan > MIN_CARD_COLS) {
          right.gridX += 1;
          right.colSpan -= 1;
        } else {
          break;
        }
        overlapCols = left.gridX + left.colSpan - right.gridX;
      }
    }
  }

  const fittedMovable: DashboardCardInstance[] = movable.map((item) => ({
    ...item.card,
    colSpan: item.colSpan,
    widthPct: colSpanToWidthPct(item.colSpan),
    gridX: clampNum(item.gridX, 0, GRID_COLS - item.colSpan),
    height: item.snappedH,
    rowBreak: undefined,
  }));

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
