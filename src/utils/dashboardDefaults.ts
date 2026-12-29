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

export interface DashboardPresetCardSpec {
  type: DashboardCardInstance['type'];
  title?: string;
  colSpan: number;
  widthPct: number;
  height: number;
  pinned?: boolean;
}

export interface DashboardPreset {
  id: string;
  name: string;
  tagline: string;
  summary: string;
  cards: DashboardPresetCardSpec[];
}

export const DASHBOARD_PRESETS: DashboardPreset[] = [
  {
    id: 'balanced-command',
    name: 'Balanced Command',
    tagline: 'Matrix + Tasks + Timetable',
    summary: 'Default daily driver uniting your 365-day matrix, priority tasks, and weekly schedule.',
    cards: [
      { type: 'study_matrix', colSpan: 12, widthPct: 100, height: 290, pinned: true },
      { type: 'tasks', colSpan: 6, widthPct: 50, height: 460 },
      { type: 'timetable', colSpan: 6, widthPct: 50, height: 460 },
    ],
  },
  {
    id: 'deep-focus-studio',
    name: 'Deep Focus Studio',
    tagline: 'Tasks + Scratchpad + Timeline',
    summary: 'Built for uninterrupted desk sessions with fast scratchpad notes and study velocity curves.',
    cards: [
      { type: 'study_matrix', colSpan: 12, widthPct: 100, height: 280, pinned: true },
      { type: 'tasks', colSpan: 5, widthPct: 41.66, height: 440 },
      { type: 'scratchpad', colSpan: 7, widthPct: 58.33, height: 440 },
      { type: 'study_graph', colSpan: 12, widthPct: 100, height: 320 },
    ],
  },
  {
    id: 'semester-planner',
    name: 'Semester Planner',
    tagline: 'Timetable + Exams + Syllabus',
    summary: 'Full academic overview connecting classes, exam countdowns, syllabus milestones, and plans.',
    cards: [
      { type: 'timetable', colSpan: 6, widthPct: 50, height: 440 },
      { type: 'exam_schedule', colSpan: 6, widthPct: 50, height: 440 },
      { type: 'syllabus', colSpan: 6, widthPct: 50, height: 430 },
      { type: 'planner', colSpan: 6, widthPct: 50, height: 430 },
      { type: 'tasks', colSpan: 12, widthPct: 100, height: 360 },
    ],
  },
  {
    id: 'exam-crunch-sprint',
    name: 'Exam Crunch Sprint',
    tagline: 'Exams + Tasks + Calendar + Pad',
    summary: 'High-urgency exam countdowns paired with monthly calendar dates and revision checklists.',
    cards: [
      { type: 'exam_schedule', colSpan: 6, widthPct: 50, height: 440 },
      { type: 'tasks', colSpan: 6, widthPct: 50, height: 440 },
      { type: 'calendar', colSpan: 7, widthPct: 58.33, height: 480 },
      { type: 'scratchpad', colSpan: 5, widthPct: 41.66, height: 480 },
    ],
  },
  {
    id: 'kanban-command',
    name: 'Kanban Command',
    tagline: 'Matrix + Board + Tasks',
    summary: 'Execution-first workspace pairing your 365-day heatmap, Kanban Board, and priority checklist.',
    cards: [
      { type: 'study_matrix', colSpan: 12, widthPct: 100, height: 280, pinned: true },
      { type: 'board', colSpan: 8, widthPct: 66.66, height: 480 },
      { type: 'tasks', colSpan: 4, widthPct: 33.34, height: 480 },
    ],
  },
  {
    id: 'sprint-flow-board',
    name: 'Sprint & Flow Studio',
    tagline: 'Board + Scratchpad + Timetable',
    summary: 'Dedicated visual board paired with rapid Scratchpad notes and weekly schedule blocks.',
    cards: [
      { type: 'board', colSpan: 12, widthPct: 100, height: 500 },
      { type: 'scratchpad', colSpan: 6, widthPct: 50, height: 410 },
      { type: 'timetable', colSpan: 6, widthPct: 50, height: 410 },
    ],
  },
  {
    id: 'minimal-sanctuary',
    name: 'Minimal Sanctuary',
    tagline: 'Tasks + Quick Scratchpad',
    summary: 'Distraction-free two-card sanctuary keeping only what needs attention right now.',
    cards: [
      { type: 'tasks', colSpan: 6, widthPct: 50, height: 500 },
      { type: 'scratchpad', colSpan: 6, widthPct: 50, height: 500 },
    ],
  },
];

export function buildCardsFromPreset(presetId: string): DashboardCardInstance[] {
  const preset = DASHBOARD_PRESETS.find((p) => p.id === presetId) || DASHBOARD_PRESETS[0];
  const hasMatrix = preset.cards.some((c) => c.type === 'study_matrix');
  try {
    if (hasMatrix) {
      localStorage.removeItem('aether_study_matrix_deleted_v1');
    } else {
      localStorage.setItem('aether_study_matrix_deleted_v1', '1');
    }
  } catch {
    // Ignore storage errors
  }

  const stamp = Date.now();
  return preset.cards.map((spec, idx) => ({
    id:
      preset.id === 'balanced-command' && idx === 0 && spec.type === 'study_matrix'
        ? 'card-study-matrix-default'
        : preset.id === 'balanced-command' && idx === 1 && spec.type === 'tasks'
        ? 'card-tasks-default'
        : preset.id === 'balanced-command' && idx === 2 && spec.type === 'timetable'
        ? 'card-timetable-default'
        : `card-${spec.type}-${preset.id}-${idx}-${stamp}`,
    type: spec.type,
    ...(spec.title ? { title: spec.title } : {}),
    colSpan: spec.colSpan,
    widthPct: spec.widthPct,
    height: spec.height,
    ...(spec.pinned ? { pinned: true } : {}),
  }));
}

