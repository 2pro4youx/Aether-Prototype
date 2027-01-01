export type ActiveTab = 'lander' | 'dashboard' | 'library' | 'notebooklm' | 'onenote' | 'gemini' | 'analytics' | 'settings';

export interface ChatAttachment {
  id: string;
  name: string;
  size: number;
  sizeFormatted: string;
  type: string;
  isImage: boolean;
  dataUrl?: string;
  textContent?: string;
}

export interface GeminiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  model?: string;
  thinking?: string;
  attachments?: ChatAttachment[];
  replyTo?: {
    id: string;
    role: 'user' | 'assistant';
    excerpt: string;
    fullContent?: string;
  };
  savedOneNotePages?: Array<{
    notebookId: string;
    sectionId: string;
    pageId: string;
    notebookName: string;
    sectionName: string;
    pageTitle: string;
    blockCount: number;
    action?: 'created' | 'appended' | 'updated';
  }>;
  pendingOneNoteSpecs?: Array<{
    title: string;
    notebookName?: string;
    sectionName?: string;
    targetNotebookId?: string;
    targetSectionId?: string;
    targetPageId?: string;
    mode?: 'create' | 'append' | 'update';
    markdown: string;
    sourceHint?: string;
    includeSourceBanner?: boolean;
  }>;
  actionProposals?: EclipseProposedAction[];
}

export type EclipseActionType =
  | 'create_task'
  | 'update_task'
  | 'delete_task'
  | 'create_timetable_slot'
  | 'update_timetable_slot'
  | 'delete_timetable_slot'
  | 'create_dashboard_card'
  | 'update_dashboard_card'
  | 'delete_dashboard_card'
  | 'create_workspace'
  | 'update_workspace'
  | 'open_workspace'
  | 'close_workspace'
  | 'switch_studio_surface'
  | 'create_folder'
  | 'update_folder'
  | 'navigate_app'
  | 'update_appearance_settings'
  | 'update_ai_settings'
  | 'update_personalization'
  | 'update_nightcore_mouse'
  | 'create_reminder'
  | 'update_reminder'
  | 'delete_reminder'
  | 'manage_board'
  | 'move_tasks_to_board';

export interface EclipseReminder {
  id: string;
  title: string;
  notes?: string;
  triggerAt: number;
  createdAt: number;
  triggeredAt?: number;
  completedAt?: number;
  status: 'scheduled' | 'triggered' | 'completed' | 'dismissed';
  workspaceId?: string;
  workspaceName?: string;
  recurrence?: 'none' | 'daily' | 'weekdays';
}

export interface EclipseProposedAction {
  id: string;
  type: EclipseActionType;
  title: string;
  summary: string;
  details?: string[];
  status: 'pending' | 'applied' | 'dismissed';
  autoApplied?: boolean;
  payload: Record<string, any>;
}

export interface GeminiConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: GeminiChatMessage[];
  model?: string;
  pinned?: boolean;
}

export interface StudyDay {
  date: string; // YYYY-MM-DD
  count: number; // 0 to 4 intensity
  hours: number;
}

export interface TaskItem {
  id: string;
  title: string;
  category: string;
  priority: 'low' | 'medium' | 'high';
  completed: boolean;
  dueDate: string;
  dueAt?: string | null; // ISO timestamp; null/undefined = No time until completion
  highlighted?: boolean;
  repeatDays?: WeekdayShort[]; // Recurring weekdays (all 7 = Every day)
  repeatTimes?: Partial<Record<WeekdayShort, string>>; // Optional per-day HH:MM times
  lastCompletedDateKey?: string; // YYYY-MM-DD of most recent completion
}

export interface PlannerEntry {
  id: string;
  title: string;
  subject: string;
  timeSlot: string;
  date: string;
  milestone: string;
  progress: number; // 0-100
}

export interface ScratchpadNote {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
  pinned?: boolean;
}

export interface BoardChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface BoardColumn {
  id: string;
  title: string;
  color: string; // hex accent color (e.g. #f43f5e, #38bdf8, #10b981)
  order: number;
  nextColumnId?: string; // custom destination column ID when ticking tasks complete in this column
}

export interface BoardTaskItem {
  id: string;
  columnId: string;
  title: string;
  notes?: string;
  color?: string; // optional override color bar; inherits column color if unset
  createdAt: number;
  order: number;
  checklist?: BoardChecklistItem[];
  targetColumnId?: string; // per-task override destination column ID when ticked complete
}

export interface BoardState {
  columns: BoardColumn[];
  items: BoardTaskItem[];
}

export type DashboardCardType =
  | 'study_matrix'
  | 'study_graph'
  | 'tasks'
  | 'planner'
  | 'syllabus'
  | 'exam_schedule'
  | 'timetable'
  | 'calendar'
  | 'scratchpad'
  | 'board';

export interface DashboardCardInstance {
  id: string;
  type: DashboardCardType;
  title?: string; // optional custom card display name
  colSpan: number; // 3 to 12 columns in 12-col desktop grid
  gridX?: number; // 0 to 9 column lane anchor so cards pack vertically with zero dead space and never jump columns
  widthPct?: number; // percentage width (25 to 100) aligned to 12-col grid
  height: number; // card height in px
  mobileHeight?: number; // independent card height on mobile viewports (< 768px)
  rowBreak?: boolean; // legacy optional field kept for export/import compatibility
  pinned?: boolean; // locks card position & size in place
  isolated?: boolean; // when true, card starts blank and stores items independently from primary cards
  notificationsEnabled?: boolean; // per-card notification toggle (effective for timetable & calendar cards)
  tasks?: TaskItem[];
  planners?: PlannerEntry[];
  syllabusCourses?: SyllabusCourse[];
  examSchedules?: ExamScheduleEntry[];
  timetableSlots?: TimetableSlot[];
  calendarEvents?: CalendarEventEntry[];
  scratchpadNotes?: ScratchpadNote[];
  boardState?: BoardState;
}

export interface SyllabusTopic {
  id: string;
  title: string;
  completed: boolean;
}

export interface SyllabusCourse {
  id: string;
  name: string;
  code?: string;
  topics: SyllabusTopic[];
}

export interface ExamScheduleEntry {
  id: string;
  course: string;
  title: string;
  date: string; // YYYY-MM-DD or descriptive date
  time: string;
  venue: string;
  notes?: string;
}

export type WeekdayShort = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export interface LunchDayWindow {
  startTime: string;
  endTime: string;
  enabled?: boolean;
}

export interface TimetableLunchWindow {
  startTime: string;
  endTime: string;
  enabled?: boolean;
  perDay?: Partial<Record<WeekdayShort, LunchDayWindow>>;
}

export interface TimetablePauseState {
  pausedAll?: boolean;
  pausedUntilDate?: string; // YYYY-MM-DD (inclusive)
  pausedDays?: WeekdayShort[];
  reason?: string;
}

export interface TimetableSlot {
  id: string;
  day: WeekdayShort;
  subject: string;
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
  room?: string;
  kind: 'Lecture' | 'Lab' | 'Tutorial' | 'Study' | 'Task' | 'Workshop' | 'Break';
  highlighted?: boolean;
  accentColor?: string;
  notes?: string;
  seriesId?: string;
  linkedTaskId?: string;
}

export interface CalendarEventEntry {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime?: string; // HH:MM
  endTime?: string; // HH:MM
  allDay?: boolean;
  location?: string;
  description?: string;
  source?: 'local' | 'google';
  googleEventId?: string;
  linkedTaskId?: string;
}

export interface NotebookSource {
  id: string;
  title: string;
  type: 'pdf' | 'text' | 'web' | 'notes';
  excerpt: string;
  fullContent: string;
  words: number;
  selected: boolean;
  dateAdded: string;
  lastInteractedAt?: number;
  isExpired?: boolean;
  expiredAt?: number;
  expiredReason?: 'inactivity' | 'manual';
  dataUrl?: string;
  mimeType?: string;
  isImage?: boolean;
  isGenerated?: boolean;
}

export type BlockType = 'h1' | 'h2' | 'h3' | 'h4' | 'paragraph' | 'todo' | 'bullet' | 'numbered' | 'code' | 'callout' | 'quote' | 'image' | 'table' | 'math' | 'diagram' | 'drawing' | 'divider';

export type DiagramShapeType = 'rect' | 'rounded' | 'diamond' | 'ellipse' | 'pill';
export type DiagramPortSide = 'top' | 'right' | 'bottom' | 'left';
export type DiagramEdgeRouteStyle = 'bezier' | 'orthogonal';

export interface DiagramNode {
  id: string;
  shape: DiagramShapeType;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  color: string;
}

export interface DiagramEdge {
  id: string;
  from: string;
  to: string;
  fromPort?: DiagramPortSide;
  toPort?: DiagramPortSide;
  fromOffset?: number;
  toOffset?: number;
  routeStyle?: DiagramEdgeRouteStyle;
  label?: string;
  dashed?: boolean;
  arrowEnd?: boolean;
  arrowStart?: boolean;
}

export interface DiagramData {
  title?: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  height?: number;
  defaultRouteStyle?: DiagramEdgeRouteStyle;
}

export type DrawingPenType = 'fountain' | 'ballpoint' | 'pencil' | 'highlighter';
export type DrawingPaperTemplate = 'blank' | 'dots' | 'grid' | 'ruled' | 'cornell';
export type DrawingSurfaceTheme = 'auto' | 'light' | 'dark' | 'cream';
export type DrawingShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse' | 'triangle';

export interface DrawingPoint {
  x: number;
  y: number;
  p?: number; // normalized pressure (0.1 .. 1.0)
}

export interface DrawingStroke {
  id: string;
  pen: DrawingPenType;
  color: string;
  size: number;
  opacity?: number;
  points: DrawingPoint[];
}

export interface DrawingShape {
  id: string;
  kind: DrawingShapeKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  size: number;
  fill?: string;
  opacity?: number;
}

export interface DrawingTextItem {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
}

export interface DrawingData {
  title?: string;
  height?: number;
  template?: DrawingPaperTemplate;
  surface?: DrawingSurfaceTheme;
  strokes: DrawingStroke[];
  shapes?: DrawingShape[];
  texts?: DrawingTextItem[];
}

export interface NoteBlock {
  id: string;
  type: BlockType;
  content: string;
  checked?: boolean;
  indent?: number; // 0, 1, 2, 3 levels of indentation / sub-bullets
  language?: string;
  tag?: string;
  // Math equation block properties
  mathDescription?: string;
  mathDisplayMode?: boolean;
  // Diagram block properties
  diagramData?: DiagramData;
  // Notewise-style Drawing Canvas block properties
  drawingData?: DrawingData;
  // Table block properties
  tableHeaders?: string[];
  tableRows?: string[][];
  tableCellColors?: Record<string, string>; // cell key (e.g. '0-1' or 'th-0') mapped to color theme ID
  tableColWidths?: number[]; // optional persisted column widths in px
  tableRowHeights?: number[]; // optional persisted body row heights in px
  tableHeaderHeight?: number; // optional persisted header row height in px
  todoItems?: Array<{ id: string; text: string; checked: boolean }>;
  bulletItems?: Array<{ id: string; text: string; indent: number }>;
  numberedItems?: Array<{ id: string; text: string; indent?: number }>;
  numberedStart?: number; // Custom 1-based starting index (e.g. 2 for "2.", 2 for "b.", 2 for "ii.")
  numberedStyle?: 'number' | 'alpha' | 'roman'; // Top-level numbering style (default 'number')
  bulleted?: boolean; // Optional bullet marker on headings (h1, h2, h3)
  textColor?: string;
  fontFamily?: string;
  fontSizeScale?: number; // e.g. 0.8 .. 2.0 (1 = 100%)
  letterSpacingEm?: number; // e.g. -0.06 .. 0.25 em
  wordSpacingEm?: number; // e.g. -0.15 .. 0.6 em
  imageUrl?: string;
  caption?: string;
  imageFitMode?: 'fit' | 'fill';
  sideImageFitMode?: 'fit' | 'fill';
  width?: number; // width percentage (20 to 100)
  height?: number; // vertical height in px (150 to 900)
  sideMode?: 'none' | 'left' | 'right'; // parallel side-by-side: 'left' (image on left), 'right' (image on right)
  sideBlockType?: BlockType; // type of parallel companion block: 'code' | 'paragraph' | 'todo' | 'callout' | 'quote' | 'h1' | 'h2' | 'image' | 'table'
  sideBlockName?: string; // custom editable name/label for parallel companion block
  sideImageUrl?: string;
  sideCaption?: string;
  sideContent?: string;
  sideTitle?: string;
  sideCitation?: string;
  sideCodeContent?: string;
  sideCodeLanguage?: string;
  sideChecked?: boolean;
  sideBulletItems?: Array<{ id: string; text: string; indent: number }>;
}

export interface OneNotePage {
  id: string;
  title: string;
  updatedAt: string;
  fontFamily?: string;
  fontSizeScale?: number; // e.g. 0.8 .. 2.0 (1 = 100%)
  letterSpacingEm?: number; // e.g. -0.06 .. 0.25 em
  wordSpacingEm?: number; // e.g. -0.15 .. 0.6 em
  pageMargin?: 'full' | 'narrow' | 'normal' | 'wide' | 'book';
  blocks: NoteBlock[];
}

export interface OneNoteSection {
  id: string;
  title: string;
  color: string;
  pages: OneNotePage[];
}

export interface OneNoteNotebook {
  id: string;
  title: string;
  description: string;
  icon?: string;
  sections: OneNoteSection[];
}

export interface LibraryItem {
  id: string;
  title: string;
  type: 'project' | 'notebook' | 'document' | 'planner' | 'onenote' | 'workspace';
  folder: string;
  updatedAt: string;
  tags: string[];
  description: string;
  star?: boolean;
  workspaceId?: string;
}

export interface IdeFolder {
  id: string;
  name: string;
  parentId: string | null;
  order: number;
}

export interface IdeFile {
  id: string;
  name: string;
  folderId: string | null;
  language: string;
  content: string;
  order: number;
  updatedAt?: string;
  needsInitialRename?: boolean;
}

export interface IdeEditorPane {
  id: string;
  tabIds: string[];
  activeFileId: string | null;
}

export type IdeLayoutNode =
  | { type: 'leaf'; paneId: string }
  | {
      type: 'split';
      id: string;
      direction: 'horizontal' | 'vertical';
      ratio: number;
      first: IdeLayoutNode;
      second: IdeLayoutNode;
    };

export interface IdeProjectData {
  folders: IdeFolder[];
  files: IdeFile[];
  openTabIds?: string[];
  activeFileId?: string | null;
  panes?: IdeEditorPane[];
  layoutTree?: IdeLayoutNode | null;
  activePaneId?: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  description?: string;
  folder: string; // e.g. 'Assorted Workspaces', 'NotebookLM Research', etc.
  mode?: 'full' | 'onenote-only' | 'ide-only';
  createdAt: string;
  updatedAt: string;
  color?: string;
  sources: NotebookSource[];
  notebooks: OneNoteNotebook[];
  conversations: GeminiConversation[];
  chatMessages?: GeminiChatMessage[];
  ideProject?: IdeProjectData;
  starred?: boolean;
  isClosed?: boolean;
  lastOpenedAt?: string;
}

export interface SubjectAnalytics {
  subject: string;
  minutes: number;
  percentage: number;
  color: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  fullTimestamp?: string;
  action: string;
  detail: string;
  category: 'system' | 'note' | 'source' | 'ai' | 'task';
  workspaceId?: string;
  workspaceName?: string;
  folderName?: string;
  targetContext?: 'notebooklm' | 'onenote' | 'gemini' | 'library' | 'dashboard' | 'settings';
}

export type SolidColorPaletteId =
  | 'solid-amber'
  | 'solid-crimson'
  | 'solid-cyan'
  | 'solid-emerald'
  | 'solid-gold'
  | 'solid-sapphire'
  | 'solid-terracotta'
  | 'solid-amethyst'
  | 'solid-magenta'
  | 'solid-titanium'
  | 'solid-sienna'
  | 'oled-solid';

export type ColorPaletteId =
  | 'gold-obsidian'
  | 'crimson-velvet'
  | 'nordic-frost'
  | 'emerald-solarium'
  | 'cyberpunk-amber'
  | 'midnight-sapphire'
  | 'travertine-minimal'
  | 'amethyst-royal'
  | 'tokyo-neon'
  | 'titanium-mono'
  | 'autumn'
  | 'oled-gradient'
  | 'black-night'
  | SolidColorPaletteId
  | 'custom'
  | `custom:${string}`
  | 'custom-solid'
  | `custom-solid:${string}`;

export interface CustomPaletteConfig {
  name: string;
  primary: string;
  accent: string;
  bgDark: string;
  cursorColor?: string;
  cursorAccent?: string;
  isSolid?: boolean;
}

export interface SavedCustomPalette extends CustomPaletteConfig {
  id: string;
  createdAt?: number;
}

export interface ColorPalette {
  id: ColorPaletteId;
  name: string;
  description: string;
  primary: string;
  accent: string;
  gradient: string;
  bgDark: string;
  textAccent: string;
  cursorColor?: string;
  cursorAccent?: string;
  isSolid?: boolean;
}

export type IconPackId = 'gradient' | 'white' | 'black';

export type BackgroundTextureId = 'none' | 'dots' | 'topographic';

export type CursorStyleId =
  | 'arrow'
  | 'chevron'
  | 'circle'
  | 'crosshair'
  | 'cross'
  | 'pen'
  | 'default'
  | 'white-circle'
  | 'white-plus'
  | 'white-pen'
  | 'white-crosshair'
  | 'white-cross';

