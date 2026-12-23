import { DashboardCardInstance } from '../types';

export const DEFAULT_STUDY_MATRIX_CARD: DashboardCardInstance = {
  id: 'card-study-matrix-default',
  type: 'study_matrix',
  colSpan: 12,
  widthPct: 100,
  height: 290,
  pinned: true,
};

export const DEFAULT_DASHBOARD_CARDS: DashboardCardInstance[] = [
  DEFAULT_STUDY_MATRIX_CARD,
  {
    id: 'card-tasks-default',
    type: 'tasks',
    colSpan: 6,
    widthPct: 50,
    height: 460,
  },
  {
    id: 'card-timetable-default',
    type: 'timetable',
    colSpan: 6,
    widthPct: 50,
    height: 460,
  },
];

export function normalizeDashboardCards(rawCards: unknown): DashboardCardInstance[] {
  if (!Array.isArray(rawCards) || rawCards.length === 0) {
    return DEFAULT_DASHBOARD_CARDS;
  }

  const parsed = rawCards as DashboardCardInstance[];
  const isLegacyDefault =
    parsed.length === 1 &&
    parsed[0]?.id === 'card-tasks-default' &&
    parsed[0]?.type === 'tasks' &&
    parsed[0]?.colSpan === 7 &&
    parsed[0]?.widthPct === 58.33 &&
    parsed[0]?.height === 460 &&
    !parsed[0]?.title;
  if (isLegacyDefault) {
    return DEFAULT_DASHBOARD_CARDS;
  }

  let matrixExplicitlyDeleted = false;
  try {
    matrixExplicitlyDeleted = localStorage.getItem('aether_study_matrix_deleted_v1') === '1';
  } catch {
    matrixExplicitlyDeleted = false;
  }

  const hasMatrix = parsed.some((c) => c?.type === 'study_matrix');
  if (!hasMatrix && !matrixExplicitlyDeleted) {
    return [DEFAULT_STUDY_MATRIX_CARD, ...parsed];
  }

  return parsed.map((c) =>
    c?.type === 'study_matrix' && typeof c.pinned !== 'boolean'
      ? { ...c, pinned: true }
      : c
  );
}
