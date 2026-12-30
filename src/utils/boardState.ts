import { BoardChecklistItem, BoardColumn, BoardState, BoardTaskItem } from '../types';

export const BOARD_STORAGE_KEY = 'aether_board_v1';

export const BOARD_COLOR_SWATCHES: Array<{ label: string; hex: string }> = [
  { label: 'Rose', hex: '#f43f5e' },
  { label: 'Sky', hex: '#38bdf8' },
  { label: 'Emerald', hex: '#10b981' },
  { label: 'Amber', hex: '#f59e0b' },
  { label: 'Violet', hex: '#8b5cf6' },
  { label: 'Indigo', hex: '#6366f1' },
  { label: 'Teal', hex: '#14b8a6' },
  { label: 'Coral', hex: '#fb7185' },
  { label: 'Slate', hex: '#64748b' },
];

export interface BoardCategoryPreset {
  id: 'kanban-classic' | 'agile-sprint' | 'priority-horizon';
  name: string;
  tagline: string;
  description: string;
  columns: Array<{ idSuffix: string; title: string; color: string }>;
}

export const BOARD_CATEGORY_PRESETS: BoardCategoryPreset[] = [
  {
    id: 'kanban-classic',
    name: 'Classic Flow',
    tagline: 'To-Do · In Progress · Done',
    description: 'Clean three-stage everyday workflow for steady task completion.',
    columns: [
      { idSuffix: 'todo', title: 'To-Do', color: '#f43f5e' },
      { idSuffix: 'in-progress', title: 'In Progress', color: '#38bdf8' },
      { idSuffix: 'done', title: 'Done', color: '#10b981' },
    ],
  },
  {
    id: 'agile-sprint',
    name: 'Sprint Pipeline',
    tagline: 'Backlog · To-Do · In Progress · Review · Done',
    description: 'Structured software & project delivery flow with backlog triage and review gates.',
    columns: [
      { idSuffix: 'backlog', title: 'Backlog', color: '#64748b' },
      { idSuffix: 'todo', title: 'To-Do', color: '#f43f5e' },
      { idSuffix: 'in-progress', title: 'In Progress', color: '#38bdf8' },
      { idSuffix: 'review', title: 'Review', color: '#f59e0b' },
      { idSuffix: 'done', title: 'Done', color: '#10b981' },
    ],
  },
  {
    id: 'priority-horizon',
    name: 'Now · Next · Later',
    tagline: 'Now · Next · Later · Done',
    description: 'Popular Notion-style horizon prioritization separating immediate focus from upcoming queue.',
    columns: [
      { idSuffix: 'now', title: 'Now', color: '#f43f5e' },
      { idSuffix: 'next', title: 'Next', color: '#8b5cf6' },
      { idSuffix: 'later', title: 'Later', color: '#38bdf8' },
      { idSuffix: 'done', title: 'Done', color: '#10b981' },
    ],
  },
];

export function createDefaultBoardColumns(): BoardColumn[] {
  return [
    { id: 'col-todo', title: 'To-Do', color: '#f43f5e', order: 0 },
    { id: 'col-in-progress', title: 'In Progress', color: '#38bdf8', order: 1 },
    { id: 'col-done', title: 'Done', color: '#10b981', order: 2 },
  ];
}

export function createDefaultBoardState(): BoardState {
  return {
    columns: createDefaultBoardColumns(),
    items: [],
  };
}

export function createBoardColumnsFromPreset(
  presetId: BoardCategoryPreset['id'] | string
): BoardColumn[] {
  const preset =
    BOARD_CATEGORY_PRESETS.find((p) => p.id === presetId) || BOARD_CATEGORY_PRESETS[0];
  return preset.columns.map((c, idx) => ({
    id: `col-${preset.id === 'kanban-classic' ? c.idSuffix : `${preset.id}-${c.idSuffix}`}`,
    title: c.title,
    color: c.color,
    order: idx,
  }));
}

export function applyBoardPresetToState(
  current: BoardState,
  presetId: BoardCategoryPreset['id'] | string
): BoardState {
  const oldCols = current.columns.length > 0 ? current.columns : createDefaultBoardColumns();
  const nextCols = createBoardColumnsFromPreset(presetId);

  const oldIndexByColId = new Map<string, number>();
  oldCols.forEach((c, idx) => oldIndexByColId.set(c.id, idx));

  const titleMatchByLower = new Map<string, string>();
  nextCols.forEach((c) => titleMatchByLower.set(c.title.trim().toLowerCase(), c.id));

  const mapColId = (oldColId?: string): string | undefined => {
    if (!oldColId) return undefined;
    const oldCol = oldCols.find((c) => c.id === oldColId);
    const oldTitleLower = oldCol?.title.trim().toLowerCase() || '';
    const sameTitleTarget = oldTitleLower ? titleMatchByLower.get(oldTitleLower) : undefined;
    if (sameTitleTarget) return sameTitleTarget;
    const oldIdx = oldIndexByColId.get(oldColId) ?? 0;
    if (oldCols.length > 1 && oldIdx === oldCols.length - 1) {
      return nextCols[nextCols.length - 1].id;
    }
    const ratio = oldCols.length > 1 ? oldIdx / (oldCols.length - 1) : 0;
    const mappedIdx = Math.min(
      nextCols.length - 1,
      Math.max(0, Math.round(ratio * (nextCols.length - 1)))
    );
    return nextCols[mappedIdx].id;
  };

  const nextItems = current.items.map((it) => {
    const mappedCol = mapColId(it.columnId) || nextCols[0].id;
    const mappedTarget = it.targetColumnId ? mapColId(it.targetColumnId) : undefined;
    return {
      ...it,
      columnId: mappedCol,
      ...(mappedTarget && mappedTarget !== mappedCol ? { targetColumnId: mappedTarget } : { targetColumnId: undefined }),
    };
  });

  return normalizeBoardState({
    columns: nextCols,
    items: nextItems,
  });
}

function sanitizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

export function normalizeBoardState(raw: unknown): BoardState {
  if (!raw || typeof raw !== 'object') {
    return createDefaultBoardState();
  }
  const obj = raw as Partial<BoardState>;
  const rawCols = Array.isArray(obj.columns) ? obj.columns : [];
  const defaultCols = createDefaultBoardColumns();

  const seenColIds = new Set<string>();
  const prelimColumns: BoardColumn[] = rawCols
    .filter((c): c is BoardColumn => Boolean(c && typeof c === 'object' && typeof c.title === 'string'))
    .map((c, idx) => {
      const id =
        typeof c.id === 'string' && c.id.trim()
          ? c.id.trim()
          : `col-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      const rawNextId =
        typeof c.nextColumnId === 'string' && c.nextColumnId.trim()
          ? c.nextColumnId.trim()
          : undefined;
      return {
        id,
        title: c.title.trim() || `Stage ${idx + 1}`,
        color: sanitizeHexColor(c.color, BOARD_COLOR_SWATCHES[idx % BOARD_COLOR_SWATCHES.length].hex),
        order: typeof c.order === 'number' && Number.isFinite(c.order) ? c.order : idx,
        ...(rawNextId ? { nextColumnId: rawNextId } : {}),
      };
    })
    .filter((c) => {
      if (seenColIds.has(c.id)) return false;
      seenColIds.add(c.id);
      return true;
    })
    .sort((a, b) => a.order - b.order)
    .map((c, idx) => ({ ...c, order: idx }));

  const baseColumns = prelimColumns.length > 0 ? prelimColumns : defaultCols;
  const validColIds = new Set(baseColumns.map((c) => c.id));
  const finalColumns: BoardColumn[] = baseColumns.map((c) => {
    if (c.nextColumnId && validColIds.has(c.nextColumnId) && c.nextColumnId !== c.id) {
      return c;
    }
    const { nextColumnId: _dropped, ...rest } = c;
    return rest;
  });

  const fallbackColId = finalColumns[0].id;

  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const seenItemIds = new Set<string>();
  const items: BoardTaskItem[] = rawItems
    .filter((it): it is BoardTaskItem => Boolean(it && typeof it === 'object' && typeof it.title === 'string'))
    .map((it, idx) => {
      const id =
        typeof it.id === 'string' && it.id.trim()
          ? it.id.trim()
          : `bitem-${Date.now()}-${idx}`;
      const checklist: BoardChecklistItem[] | undefined = Array.isArray(it.checklist)
        ? it.checklist
            .filter((ch): ch is BoardChecklistItem => Boolean(ch && typeof ch === 'object' && typeof ch.text === 'string'))
            .map((ch, ci) => ({
              id: typeof ch.id === 'string' && ch.id.trim() ? ch.id.trim() : `chk-${idx}-${ci}`,
              text: ch.text.trim(),
              done: Boolean(ch.done),
            }))
            .filter((ch) => ch.text.length > 0)
        : undefined;

      const resolvedColId =
        typeof it.columnId === 'string' && validColIds.has(it.columnId)
          ? it.columnId
          : fallbackColId;
      const rawTargetId =
        typeof it.targetColumnId === 'string' && it.targetColumnId.trim()
          ? it.targetColumnId.trim()
          : undefined;
      const resolvedTargetId =
        rawTargetId && validColIds.has(rawTargetId) && rawTargetId !== resolvedColId
          ? rawTargetId
          : undefined;

      return {
        id,
        columnId: resolvedColId,
        title: it.title.trim() || 'Untitled Task',
        ...(typeof it.notes === 'string' && it.notes.trim() ? { notes: it.notes.trim() } : {}),
        ...(typeof it.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(it.color.trim())
          ? { color: it.color.trim() }
          : {}),
        createdAt:
          typeof it.createdAt === 'number' && Number.isFinite(it.createdAt)
            ? it.createdAt
            : Date.now(),
        order: typeof it.order === 'number' && Number.isFinite(it.order) ? it.order : idx,
        ...(checklist && checklist.length > 0 ? { checklist } : {}),
        ...(resolvedTargetId ? { targetColumnId: resolvedTargetId } : {}),
      };
    })
    .filter((it) => {
      if (seenItemIds.has(it.id)) return false;
      seenItemIds.add(it.id);
      return true;
    })
    .sort((a, b) => a.order - b.order);

  return { columns: finalColumns, items };
}

export function resolveBoardCompletionTarget(
  item: BoardTaskItem,
  columns: BoardColumn[]
): { targetColumn: BoardColumn | null; source: 'task-link' | 'column-link' | 'sequence' | null } {
  if (columns.length === 0) return { targetColumn: null, source: null };
  const colById = new Map(columns.map((c) => [c.id, c]));

  if (item.targetColumnId && item.targetColumnId !== item.columnId) {
    const linked = colById.get(item.targetColumnId);
    if (linked) return { targetColumn: linked, source: 'task-link' };
  }

  const colIndex = columns.findIndex((c) => c.id === item.columnId);
  if (colIndex === -1) return { targetColumn: null, source: null };

  const currentCol = columns[colIndex];
  if (currentCol.nextColumnId && currentCol.nextColumnId !== currentCol.id) {
    const colLinked = colById.get(currentCol.nextColumnId);
    if (colLinked) return { targetColumn: colLinked, source: 'column-link' };
  }

  if (colIndex < columns.length - 1) {
    return { targetColumn: columns[colIndex + 1], source: 'sequence' };
  }
  if (columns.length > 1) {
    return { targetColumn: columns[colIndex - 1], source: 'sequence' };
  }
  return { targetColumn: null, source: null };
}

export function mergeBoardStates(primary: BoardState, secondary?: BoardState | null): BoardState {
  const normA = normalizeBoardState(primary);
  if (!secondary) return normA;
  const normB = normalizeBoardState(secondary);

  const colMap = new Map<string, BoardColumn>();
  for (const col of normA.columns) colMap.set(col.id, col);
  for (const col of normB.columns) {
    if (!colMap.has(col.id)) colMap.set(col.id, col);
  }
  const columns = Array.from(colMap.values())
    .sort((a, b) => a.order - b.order)
    .map((c, idx) => ({ ...c, order: idx }));

  const itemMap = new Map<string, BoardTaskItem>();
  for (const item of normA.items) itemMap.set(item.id, item);
  for (const item of normB.items) {
    if (!itemMap.has(item.id)) itemMap.set(item.id, item);
  }
  const validColIds = new Set(columns.map((c) => c.id));
  const fallbackColId = columns[0]?.id || 'col-todo';
  const items = Array.from(itemMap.values()).map((it) =>
    validColIds.has(it.columnId) ? it : { ...it, columnId: fallbackColId }
  );

  return normalizeBoardState({ columns, items });
}

export function formatBoardItemTimestamp(ts: number): string {
  try {
    const d = new Date(ts);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (sameDay) return `Today · ${timeStr}`;
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday =
      d.getFullYear() === yesterday.getFullYear() &&
      d.getMonth() === yesterday.getMonth() &&
      d.getDate() === yesterday.getDate();
    if (isYesterday) return `Yesterday · ${timeStr}`;
    return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${timeStr}`;
  } catch {
    return 'Just now';
  }
}
