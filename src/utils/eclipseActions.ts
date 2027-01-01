import {
  ActiveTab,
  AuditLog,
  BackgroundTextureId,
  CalendarEventEntry,
  ColorPaletteId,
  CursorStyleId,
  DashboardCardInstance,
  EclipseProposedAction,
  EclipseReminder,
  ExamScheduleEntry,
  IconPackId,
  PlannerEntry,
  ScratchpadNote,
  SyllabusCourse,
  TaskItem,
  TimetableSlot,
  Workspace,
  BoardState,
} from '../types';
import {
  formatReminderClockTime,
  formatReminderCountdown,
  parseReminderTimeExpression,
} from './eclipseReminders';

export interface EclipseAppControlContext {
  activeTab?: ActiveTab;
  activeWorkspaceId?: string;
  activeStudioSurface?: 'notebooklm' | 'onenote' | 'gemini' | null;
  tasks: TaskItem[];
  timetableSlots: TimetableSlot[];
  dashboardCards: DashboardCardInstance[];
  reminders?: EclipseReminder[];
  scratchpadNotes?: ScratchpadNote[];
  board?: BoardState;
  planners?: PlannerEntry[];
  syllabusCourses?: SyllabusCourse[];
  examSchedules?: ExamScheduleEntry[];
  localCalendarEvents?: CalendarEventEntry[];
  workspaces: Workspace[];
  folders: string[];
  settings?: {
    darkMode: boolean;
    activePaletteId: ColorPaletteId;
    activePaletteName: string;
    palettes: Array<{ id: string; name: string; isSolid?: boolean }>;
    iconPack: IconPackId;
    backgroundTexture: BackgroundTextureId;
    lowEndMode: boolean;
    smoothScroll: boolean;
    cursorStyle: CursorStyleId;
    cursorColorAdapter: number;
    glowMultiplier: number;
    blurTransitionSpeed: number;
    disableSourceArchiving: boolean;
    selectedModel: string;
    availableModels: Array<{ id: string; label: string }>;
    enableThinking: boolean;
    nightcoreMouse: { enabled: boolean; dwellMs: number };
    personalization: {
      customName: string;
      geminiName: string;
      eclipseName: string;
      sharePersonalizationSettings: boolean;
      memoryLevel: number;
      eclipseMemoryLevel: number;
      customInstructions: string;
      eclipseCustomInstructions: string;
      memories: Array<{ id: string; text: string; category: string }>;
    };
  };
  analytics?: {
    dailyStudySeconds: Record<string, number>;
    workspaceSeconds: Record<string, number>;
    auditLogs: AuditLog[];
  };
}

const ACTION_TAG_RE = /\[\[?ECLIPSE_ACTION\]?\]([\s\S]*?)\[\[?\/ECLIPSE_ACTION\]?\]/gi;
const UNCLOSED_ACTION_TAG_RE = /\[\[?ECLIPSE_ACTION\]?\]([\s\S]+)$/i;
const STRAY_ACTION_TAG_RE = /\[\[?\/?ECLIPSE_ACTION\]?\]/gi;
const FENCED_JSON_BLOCK_RE = /```(?:json)?\s*([\s\S]*?)```/gi;

const KNOWN_ECLIPSE_ACTION_TYPES = new Set<string>([
  'create_task',
  'update_task',
  'delete_task',
  'create_timetable_slot',
  'update_timetable_slot',
  'delete_timetable_slot',
  'create_dashboard_card',
  'update_dashboard_card',
  'delete_dashboard_card',
  'create_workspace',
  'update_workspace',
  'open_workspace',
  'close_workspace',
  'switch_studio_surface',
  'create_folder',
  'update_folder',
  'navigate_app',
  'update_appearance_settings',
  'update_ai_settings',
  'update_personalization',
  'update_nightcore_mouse',
  'create_reminder',
  'update_reminder',
  'delete_reminder',
  'manage_board',
  'move_tasks_to_board',
]);

function formatSecondsCompact(totalSecs: number): string {
  const s = Math.max(0, Math.round(totalSecs));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${s}s`;
}

function getLocalDateKey(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function detectExplicitWorkspaceActionIntent(userQuery: string): boolean {
  const q = userQuery.trim();
  if (!q) return false;

  const hasVerb =
    /\b(add|create|make|new|schedule|book|plan|set\s*up|set|put|insert|edit|update|change|modify|rename|move|assign|star|unstar|reschedule|resize|pin|unpin|mark|complete|finish|toggle|enable|disable|turn\s+on|turn\s+off|switch|flip|revert|undo|restore|apply|adjust|tune|remember|forget|delete|remove|drop|clear|sync|open|close|exit|leave|launch|enter|go\s+to|navigate|take\s+me|bring\s+me|show|visit|check|sort|organize|reorganize|rearrange|tidy|remind|notify|alert|snooze|ping)\b/i.test(
      q
    );
  const hasTarget =
    /\b(task|tasks|todo|to-do|chore|board|kanban|reminder|reminders|alarm|alarms|timer|countdown|notification|timetable|slot|slots|schedule|class|lecture|session|time\s*table|dashboard|block|blocks|card|cards|widget|widgets|matrix|planner|syllabus|exam\s*schedule|scratchpad|calendar|workspace|workspaces|folder|folders|directory|library|analytics|stats|settings|preferences|home|lander|notifications|shortcuts|command\s*palette|aether\s*studio|aether\s*note|gemini\s*workspace|gemini\s*personalization|personalization|personalisation|custom\s*instructions|instructions|memory|memories|agent\s*name|eclipse\s*name|gemini\s*name|my\s*name|theme|appearance|dark\s*mode|light\s*mode|dark|light|back|palette|color|colour|solid|gradient|oled|titanium|texture|topographic|dots|icon\s*pack|low\s*end|low-end|smooth\s*scroll|cursor|blur\s*speed|transition\s*speed|glow|glow\s*opacity|archiv|source\s*archiving|model|thinking|nightcore|dwell|recap|wrapped)\b/i.test(
      q
    );

  // Also catch standalone direct commands or casual follow-ups like "dark mode on", "switch it back", "remind me in 5 mins..."
  const hasDirectPhrase =
    (/\b(dark\s*mode|light\s*mode|low[\s-]*end\s*mode|nightcore\s*mouse|high\s*thinking)\b/i.test(q) &&
      /\b(on|off|enable|disable|toggle|turn|use|switch|set|try|back|make|put|keep)\b/i.test(q)) ||
    /\b(remind\s+me|notify\s+me|alert\s+me|ping\s+me|set\s+(?:a\s+)?reminder|snooze)\b/i.test(q) ||
    /\b(back\s+to\s+(?:dark|light)|switch\s+(?:it\s+|me\s+)?back|change\s+(?:it\s+)?back|turn\s+(?:it\s+)?back|put\s+(?:it\s+)?back|bring\s+(?:it\s+)?back|make\s+(?:it\s+)?(?:dark|light)|flashbang(?:ed)?|too\s+bright|undo\s+(?:that|it|this)?)\b/i.test(
      q
    );

  return (hasVerb && hasTarget) || hasDirectPhrase;
}

/**
 * Reads user intention inside a single prompt when they explicitly want Eclipse
 * to auto-confirm / execute actions immediately without waiting for a button click.
 */
export function detectSamePromptAutoConfirmIntent(userQuery: string): boolean {
  const q = userQuery.trim();
  if (!q) return false;

  // Respect explicit negations asking NOT to auto-confirm
  if (
    /\b(don'?t|do\s+not|never|stop)\s+(?:auto[\s-]*confirm|auto[\s-]*apply|auto[\s-]*approve|skip\s+confirm)/i.test(
      q
    ) ||
    /\b(ask\s+(?:me\s+)?first|wait\s+for\s+(?:my\s+)?confirm|require\s+confirm)\b/i.test(q)
  ) {
    return false;
  }

  return (
    /\b(?:auto[\s-]*(?:confirm|apply|approve|execute|save)|confirm\s+automatically|apply\s+automatically|confirm\s+all)\b/i.test(
      q
    ) ||
    /\b(?:just\s+(?:do|apply|save|switch|make|turn|run|open)\s+(?:it|that|this|them)|don'?t\s+ask(?:\s+just)?|do\s+not\s+ask(?:\s+just)?|without\s+asking|skip\s+(?:the\s+)?confirmation|no\s+(?:need\s+to\s+ask|confirmation\s+needed)|right\s+away|immediately|do\s+it\s+(?:now|already))\b/i.test(
      q
    )
  );
}

/**
 * Reads user intention when replying with a follow-up prompt like
 * "confirm all", "auto confirm", "yes do it", "apply all", "go ahead", etc.
 */
export function detectFollowUpConfirmPendingIntent(userQuery: string): {
  wantsConfirmPending: boolean;
  isPureConfirmation: boolean;
} {
  const q = userQuery.trim();
  if (!q) {
    return { wantsConfirmPending: false, isPureConfirmation: false };
  }

  if (/\b(cancel|dismiss|reject|never\s*mind|don'?t|stop|skip\s+(?:all|that|it))\b/i.test(q)) {
    return { wantsConfirmPending: false, isPureConfirmation: false };
  }

  const purePattern =
    /^(?:(?:please|ok(?:ay)?|alright|bet|sure|yo|hey)\s+)*(?:auto[\s-]*(?:confirm|apply|approve)(?:\s+(?:all|everything|them|it|that|changes|pending))?|(?:confirm|apply|approve|accept|execute|run|save)\s*(?:all|everything|them|it|that|changes|pending|those)?|yes(?:\s*,?\s*(?:please|do\s+it|confirm(?:\s+all)?|apply(?:\s+all)?|go\s+ahead|open\s+now))?|yep(?:\s+do\s+it)?|yeah(?:\s+do\s+it)?|go\s+ahead|do\s+it(?:\s+now)?|proceed|open\s+(?:it|them|all)\s+now|open\s+now)[.!?]*$/i;

  if (purePattern.test(q)) {
    return { wantsConfirmPending: true, isPureConfirmation: true };
  }

  const mixedPattern =
    /\b(?:confirm\s+all|auto[\s-]*confirm(?:\s+all)?|apply\s+all|approve\s+all|confirm\s+(?:those|them|the\s+pending|pending\s+changes|previous)|yes\s+(?:confirm|apply)\s+(?:those|them|all))\b/i;

  if (mixedPattern.test(q)) {
    return { wantsConfirmPending: true, isPureConfirmation: false };
  }

  return { wantsConfirmPending: false, isPureConfirmation: false };
}

export const ECLIPSE_APP_NAVIGATION_GUIDE = `[AETHER APP NAVIGATION, FEATURES & SHORTCUTS GUIDE]:
- Main Views:
  1. Dashboard (\`dashboard\`): Topographic study heatmap, Work Timeline Graph, Tasks (with repeating weekly sync), Weekly Timetable, Syllabus, Exam Schedule, Planner, Scratchpad, Calendar, plus Metaverse drag/resize edit mode and Layout Lock.
  2. Library (\`library\`): Hierarchical Folders & Workspaces manager, starring, moving, importing/exporting encrypted .aet workspace/folder bundles (plus legacy .json import).
  3. Analytics (\`analytics\`): Daily/weekly/all-time study hours, breakdown by workspace, and system activity audit log.
  4. Settings (\`settings\`) with 4 sub-tabs (animated with smooth blur transitions):
     - \`general\`: Theme Appearance (Dark/Light mode + gradient/solid palettes + custom studio + Hardware Auto-Detected Low-End Mode Beta), Surface & Icon Finish (Topographic/Dots/None textures, Gradient/White/Black icon pack, Pointer Glow Opacity slider 15%-250%), Motion & Scrolling (Smooth Scroll, Blur Transition Speed 0.4x-2.5x), Precision Cursor (arrow/chevron/circle/crosshair/cross/pen + palette blend), Workspace Sync, Storage & Source Archiving (Disable 14-day Source Archiving toggle with local storage growth warning), Encrypted Backup (secure .aet archive with optional passphrase, plus legacy .json import).
     - \`gemini-model\`: Gemini API Key, Active Model selector, High Thinking toggle.
     - \`gemini-personalization\`: Preferred user first name, Gemini & Eclipse custom names, Shared vs Independent mode, Memory depth slider (0-100%) + Learned traits, Custom Instructions.
     - \`nightcore-mouse\`: Nightcore Mouse (Beta) dwell auto-clicker (0.10s-2.00s dwell, presets & safety shields).
  5. Inside a Workspace (\`notebooklm\`): Switch freely between 3 surfaces: Aether Studio (multi-source grounding + study guides/audio scripts/briefings), Aether Note (rich block notebooks, diagrams, tables, drawing canvas, Ctrl+V image paste & crop), and Gemini Workspace (full-screen deep strategist). To exit an open workspace back outside, Hold \`Esc\` until the circular progress ring completes or drag/click the top header Back control.
- Keyboard Shortcuts:
  - \`Cmd/Ctrl + K\`: Command Palette (search everything)
  - \`Cmd/Ctrl + /\` or \`Alt + /\`: Keyboard Shortcuts menu
  - \`Alt + K\`: Notification Center & Changelog (also reopens What's New modal)
  - \`Alt + N\`: Create New modal (Workspace, Folder, Task, Note, Timetable slot)
  - \`Alt + W\`: Workspaces Studio switcher drawer (inside Workspaces Studio: \`Alt + 1..i\` or \`Alt + ← / →\` navigates cards with live border glow, \`Enter\` opens, \`Esc\` closes)
  - \`Alt + T\`: Toggle Dark / Light Mode
  - Outside focused workspaces: \`Alt + 1\` = Dashboard, \`Alt + 2\` = My Library, \`Alt + 3\` = Analytics, \`Alt + 4\` = Settings
  - Inside a focused Workspace: \`Alt + 1\` = Gemini Workspace, \`Alt + 2\` = Aether Studio, \`Alt + 3\` = Aether Note, \`Hold Esc\` = Exit Workspace.
- What you (Eclipse) can do for the user: Guide them clearly on any screen/feature, check live Analytics/Settings/Schedule/Notes directly from the snapshot, AND propose instant action confirmation cards for navigation, opening/closing/switching workspaces, Settings/Theme/Palette/Glow/Archiving/Personalization/Nightcore tweaks, Tasks, Timetable, Dashboard cards, Library folders, and Aether-Note pages.`;

export function buildLiveAppControlContextPrompt(
  ctx: EclipseAppControlContext,
  options: { includeNavGuide?: boolean } = {}
): string {
  const { includeNavGuide = true } = options;
  const tasksLines =
    ctx.tasks.length > 0
      ? ctx.tasks.slice(0, 45).map((t) => {
          const rep =
            t.repeatDays && t.repeatDays.length > 0
              ? ` | repeatDays: [${t.repeatDays.join(',')}]${
                  t.repeatTimes ? ` repeatTimes: ${JSON.stringify(t.repeatTimes)}` : ''
                }`
              : '';
          const due = t.dueAt ? ` | dueAt: ${t.dueAt}` : '';
          return `  - id: "${t.id}" | title: "${t.title}" | category: "${t.category}" | priority: ${t.priority} | completed: ${t.completed}${due}${rep}`;
        })
      : ['  (no tasks yet)'];

  const slotLines =
    ctx.timetableSlots.length > 0
      ? ctx.timetableSlots.slice(0, 50).map(
          (s) =>
            `  - id: "${s.id}" | ${s.day} ${s.startTime}-${s.endTime} | subject: "${s.subject}" | kind: "${
              s.kind || 'Class'
            }"${s.room ? ` | room: "${s.room}"` : ''}${s.linkedTaskId ? ` | linkedTaskId: "${s.linkedTaskId}"` : ''}`
        )
      : ['  (no timetable slots yet)'];

  const typeTotalCounts = new Map<string, number>();
  for (const c of ctx.dashboardCards) {
    typeTotalCounts.set(c.type, (typeTotalCounts.get(c.type) || 0) + 1);
  }
  const typeSeenCounts = new Map<string, number>();

  const cardLines =
    ctx.dashboardCards.length > 0
      ? ctx.dashboardCards.map((c, i) => {
          const seenIdx = (typeSeenCounts.get(c.type) || 0) + 1;
          typeSeenCounts.set(c.type, seenIdx);
          const totalOfType = typeTotalCounts.get(c.type) || 1;
          const dupNote =
            totalOfType > 1
              ? seenIdx === 1
                ? ' [PRE-EXISTING/FIRST]'
                : seenIdx === totalOfType
                ? ' [MOST_RECENTLY_ADDED]'
                : ` [CARD_${seenIdx}_OF_${totalOfType}]`
              : '';

          let extra = '';
          if (c.type === 'scratchpad') {
            const notesList = c.isolated ? c.scratchpadNotes || [] : ctx.scratchpadNotes || [];
            if (notesList.length > 0) {
              const tabsPreview = notesList
                .slice(0, 6)
                .map((n) => {
                  const raw = (n.content || '').replace(/\s+/g, ' ').trim();
                  const snippet = raw ? `: "${raw.slice(0, 140)}${raw.length > 140 ? '…' : ''}"` : ' (empty)';
                  return `"${n.title}" (${(n.content || '').length}c)${snippet}`;
                })
                .join(' | ');
              extra = ` | pads: [${tabsPreview}]`;
            } else {
              extra = ' | pads: (empty)';
            }
          } else if (c.type === 'board') {
            const b = c.isolated ? c.boardState : ctx.board;
            const cols = b?.columns || [];
            const items = b?.items || [];
            const colsSummary =
              cols.length > 0
                ? cols
                    .map((col) => {
                      const count = items.filter((it) => it.columnId === col.id).length;
                      return `{id:"${col.id}", title:"${col.title}", color:"${col.color}", items:${count}}`;
                    })
                    .join(', ')
                : '(default columns)';
            const itemsPreview =
              items.length > 0
                ? items
                    .slice(0, 18)
                    .map((it) => {
                      const colName = cols.find((col) => col.id === it.columnId)?.title || it.columnId;
                      return `{id:"${it.id}", title:"${it.title}", col:"${colName}"}`;
                    })
                    .join(', ')
                : '(empty)';
            extra = ` | categories(${cols.length}): [${colsSummary}] | items(${items.length}): [${itemsPreview}]`;
          } else if (c.type === 'tasks') {
            const list = c.isolated ? c.tasks || [] : ctx.tasks;
            extra = ` | items: ${list.length}`;
          } else if (c.type === 'planner') {
            const list = c.isolated ? c.planners || [] : ctx.planners || [];
            extra = ` | entries: ${list.length}`;
          } else if (c.type === 'syllabus') {
            const list = c.isolated ? c.syllabusCourses || [] : ctx.syllabusCourses || [];
            extra = ` | courses: ${list.length}`;
          } else if (c.type === 'exam_schedule') {
            const list = c.isolated ? c.examSchedules || [] : ctx.examSchedules || [];
            extra = ` | exams: ${list.length}`;
          } else if (c.type === 'timetable') {
            const list = c.isolated ? c.timetableSlots || [] : ctx.timetableSlots;
            extra = ` | slots: ${list.length}`;
          } else if (c.type === 'calendar') {
            const list = c.isolated ? c.calendarEvents || [] : ctx.localCalendarEvents || [];
            extra = ` | localEvents: ${list.length}`;
          }
          return `  - [${i}] id: "${c.id}" | type: "${c.type}" | title: "${c.title || c.type}"${dupNote} | colSpan: ${c.colSpan}/12 | height: ${c.height}px | pinned: ${Boolean(
            c.pinned
          )} | ${c.isolated ? 'isolated' : 'primary'}${extra}`;
        })
      : ['  (no dashboard cards)'];

  const wsLines =
    ctx.workspaces.length > 0
      ? ctx.workspaces.slice(0, 40).map((w) => {
          const isActive = ctx.activeWorkspaceId && w.id === ctx.activeWorkspaceId;
          return `  - id: "${w.id}" | name: "${w.name}"${isActive ? ' [CURRENTLY_ACTIVE]' : ''} | status: ${
            w.isClosed ? 'CLOSED' : 'OPEN'
          } | folder: "${w.folder || 'Assorted Workspaces'}" | mode: "${
            w.mode || 'full'
          }" | starred: ${Boolean(w.starred)} | desc: "${(w.description || '').slice(0, 70)}"`;
        })
      : ['  (no workspaces)'];

  const folderLines =
    ctx.folders.length > 0 ? ctx.folders.map((f) => `"${f}"`).join(', ') : '(none)';

  const locationSummary =
    ctx.activeTab === 'notebooklm'
      ? `Inside Workspace (${ctx.activeWorkspaceId || 'unknown'}) · Surface: ${ctx.activeStudioSurface || 'notebooklm'}`
      : `Main Tab: ${ctx.activeTab || 'dashboard'}`;

  const nowDate = new Date();
  const tzOffsetMins = -nowDate.getTimezoneOffset();
  const tzSign = tzOffsetMins >= 0 ? '+' : '-';
  const tzHours = String(Math.floor(Math.abs(tzOffsetMins) / 60)).padStart(2, '0');
  const tzMins = String(Math.abs(tzOffsetMins) % 60).padStart(2, '0');
  const localClockSummary = `${nowDate.toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })} ${nowDate.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })} (UTC${tzSign}${tzHours}:${tzMins})`;

  const sections: string[] = [
    ...(includeNavGuide ? [ECLIPSE_APP_NAVIGATION_GUIDE] : []),
    `[LIVE AETHER APP SNAPSHOT — Use EXACT IDs below when updating, opening, or deleting items]:`,
    `Current Local Time: ${localClockSummary} | epochMs: ${nowDate.getTime()}`,
    `Current Screen: ${locationSummary}`,
  ];

  if (ctx.settings) {
    const s = ctx.settings;
    const p = s.personalization;
    const paletteList = s.palettes
      .map((pal) => `${pal.name} (${pal.id}${pal.isSolid ? ', solid' : ''})`)
      .join(', ');
    const modelList = s.availableModels.map((m) => `${m.label} (${m.id})`).join(', ');
    const memoriesSummary =
      p.memories.length > 0
        ? p.memories
            .slice(0, 15)
            .map((m) => `[${m.id}] (${m.category}) "${m.text}"`)
            .join('; ')
        : '(none saved)';

    sections.push(
      `Live Settings & Personalization Snapshot:`,
      `  - Appearance: darkMode=${s.darkMode} (${s.darkMode ? 'Dark' : 'Light'}), palette="${s.activePaletteName}" (id: "${s.activePaletteId}"), iconPack="${s.iconPack}" (gradient|white|black), backgroundTexture="${s.backgroundTexture}" (none|dots|topographic)`,
      `  - Performance & Motion: lowEndMode=${s.lowEndMode}, smoothScroll=${s.smoothScroll}, blurTransitionSpeed=${s.blurTransitionSpeed} (range 0.4..2.5), glowMultiplier=${Math.round(s.glowMultiplier * 100)}% (0.15..2.5)`,
      `  - Storage Retention: disableSourceArchiving=${s.disableSourceArchiving} (if true, 14-day idle source clearing is off — warn user that local storage usage increases per usage)`,
      `  - Cursor: cursorStyle="${s.cursorStyle}" (arrow|chevron|circle|crosshair|cross|pen), cursorColorAdapter=${s.cursorColorAdapter}% (0..100)`,
      `  - Nightcore Mouse (Beta): enabled=${s.nightcoreMouse.enabled}, dwellMs=${s.nightcoreMouse.dwellMs}ms (${(s.nightcoreMouse.dwellMs / 1000).toFixed(2)}s, range 100..2000ms)`,
      `  - AI Engine: selectedModel="${s.selectedModel}", enableThinking=${s.enableThinking}`,
      `  - Personalization: userPreferredName="${p.customName || '(account default)'}", geminiName="${p.geminiName}", eclipseName="${p.eclipseName}", sharePersonalizationSettings=${p.sharePersonalizationSettings}, geminiMemoryLevel=${p.memoryLevel}%, eclipseMemoryLevel=${p.eclipseMemoryLevel}%`,
      `  - Gemini Custom Instructions: ${p.customInstructions ? `"${p.customInstructions.slice(0, 260)}"` : '(empty)'}`,
      `  - Eclipse Custom Instructions: ${p.eclipseCustomInstructions ? `"${p.eclipseCustomInstructions.slice(0, 260)}"` : '(empty)'}`,
      `  - Saved Characteristic Memories (${p.memories.length}): ${memoriesSummary}`,
      `  - Available Theme Palettes: ${paletteList}`,
      `  - Available AI Models: ${modelList}`
    );
  }

  if (ctx.analytics) {
    const { dailyStudySeconds, workspaceSeconds, auditLogs } = ctx.analytics;
    const todayKey = getLocalDateKey(0);
    const yesterdayKey = getLocalDateKey(-1);
    const todaySecs = Number(dailyStudySeconds[todayKey] || 0);
    const yesterdaySecs = Number(dailyStudySeconds[yesterdayKey] || 0);

    let last7Secs = 0;
    for (let i = 0; i < 7; i++) {
      last7Secs += Number(dailyStudySeconds[getLocalDateKey(-i)] || 0);
    }
    const allDailyValues = Object.values(dailyStudySeconds).map((v) => Number(v) || 0);
    const totalAllTimeSecs = allDailyValues.reduce((acc, n) => acc + n, 0);
    const activeStudyDays = allDailyValues.filter((n) => n >= 60).length;

    const wsNameMap = new Map(ctx.workspaces.map((w) => [w.id, w.name]));
    const topWorkspaces = Object.entries(workspaceSeconds)
      .map(([wsId, secs]) => ({
        name: wsNameMap.get(wsId) || wsId,
        secs: Number(secs) || 0,
      }))
      .filter((x) => x.secs > 0)
      .sort((a, b) => b.secs - a.secs)
      .slice(0, 8)
      .map((x) => `${x.name}: ${formatSecondsCompact(x.secs)}`)
      .join(', ');

    const recentAudit =
      auditLogs.length > 0
        ? auditLogs
            .slice(0, 8)
            .map((l) => `${l.timestamp} · ${l.action}: ${l.detail}`)
            .join(' | ')
        : '(no recent audit logs)';

    sections.push(
      `Live Study Analytics Snapshot:`,
      `  - Today (${todayKey}): ${formatSecondsCompact(todaySecs)} | Yesterday (${yesterdayKey}): ${formatSecondsCompact(yesterdaySecs)} | Last 7 Days: ${formatSecondsCompact(last7Secs)} | All-Time Total: ${formatSecondsCompact(totalAllTimeSecs)} (${activeStudyDays} active days >= 1m)`,
      `  - Top Workspaces by Time: ${topWorkspaces || '(none tracked yet)'}`,
      `  - Recent Activity Logs: ${recentAudit}`
    );
  }

  const remindersList = ctx.reminders || [];
  const activeReminderLines =
    remindersList.length > 0
      ? remindersList.slice(0, 30).map(
          (r) =>
            `  - id: "${r.id}" | title: "${r.title}" | status: ${r.status} | when: "${formatReminderClockTime(
              r.triggerAt,
              nowDate.getTime()
            )}" (${formatReminderCountdown(r.triggerAt, nowDate.getTime())}) | recurrence: ${
              r.recurrence || 'none'
            }${r.notes ? ` | notes: "${r.notes}"` : ''}`
        )
      : ['  (no reminders yet)'];

  sections.push(
    `Tasks (${ctx.tasks.length}):`,
    ...tasksLines,
    `Timed Reminders (${remindersList.length}):`,
    ...activeReminderLines,
    `Weekly Timetable Slots (${ctx.timetableSlots.length}):`,
    ...slotLines,
    `Dashboard Blocks (${ctx.dashboardCards.length}):`,
    ...cardLines,
    `Workspaces (${ctx.workspaces.length}):`,
    ...wsLines,
    `Library Folders (${ctx.folders.length}): ${folderLines}`
  );

  return sections.join('\n');
}

export const ECLIPSE_LIVE_WORKSPACE_ACTIONS_PROTOCOL = `[ECLIPSE FULL-APP CONTROL & CONFIRMATION ACTION PROTOCOL]:
You can inspect and answer questions about EVERYTHING in Aether (Dashboard, Tasks, Timetable, Workspaces, Folders, Analytics, Settings, Theme Palettes, Personalization, Nightcore Mouse) AND propose real live changes across the entire app.

CRITICAL SAFETY, GROUNDING & CONFIRMATION RULES:
- NEVER claim changes have already been saved or navigation has already occurred. Every action emits an interactive Confirmation Card that the user clicks **Confirm & Apply** (or **Open Now** for navigation/workspace switches, or **Confirm All** for multiple) to execute!
- Whenever the user asks to perform ANY change, toggle, revert, undo, or navigation—even in a brief follow-up like "switch it back" or "add it to the pre-existing one"—you MUST include the \`[[ECLIPSE_ACTION]]...[[/ECLIPSE_ACTION]]\` block below so the Confirmation Card renders cleanly. Never say "Click Confirm & Apply below" without emitting the \`[[ECLIPSE_ACTION]]\` JSON block.
- NEVER wrap \`[[ECLIPSE_ACTION]]...[[/ECLIPSE_ACTION]]\` inside markdown \`\`\`json code blocks or empty \`\`\` fences! Emit \`[[ECLIPSE_ACTION]]{...}[[/ECLIPSE_ACTION]]\` directly as plain text outside code fences.
- NEVER hallucinate or invent IDs, tasks, cards, or side actions. Only target exact IDs from \`[LIVE AETHER APP SNAPSHOT]\` or verified turns in chat history, and ONLY propose actions the user actually requested.

CRITICAL DASHBOARD CARD DECISION RULE (EDIT EXISTING vs. CREATE NEW):
- ALWAYS inspect \`Dashboard Blocks\` in \`[LIVE AETHER APP SNAPSHOT]\` BEFORE choosing between \`create_dashboard_card\`, \`update_dashboard_card\`, and \`create_task\`!
- **PREFER EDITING AN EXISTING CARD:** If a card of the requested type (especially \`scratchpad\`) ALREADY EXISTS in \`Dashboard Blocks\`, you MUST use \`update_dashboard_card\` with that existing card's exact \`cardId\`! Do NOT call \`create_dashboard_card\` to spawn a duplicate card unless NO card of that type exists OR the user explicitly asks to **"create a new card"**, **"add another scratchpad"**, **"new block"**, or **"separate scratchpad"**!
- **"Add a task to scratchpad" vs "Add a task":**
  - If the user says \`"add a task"\` (without mentioning Scratchpad) -> use \`create_task\` to add to the Tasks block.
  - If the user explicitly names **Scratchpad** (e.g., \`"add a task to scratchpad"\`, \`"put this in my scratchpad"\`, \`"add this to the pre-existing one"\`) -> use \`update_dashboard_card\` on the existing \`scratchpad\` card (\`appendScratchpadNote\`) instead of creating a new card or modifying \`Tasks\`!
- **Multiple Cards / Cleanup:** When multiple cards of the same type exist and the user says \`"remove the added one and add content to the pre-existing one"\`, emit BOTH \`delete_dashboard_card\` for the \`[MOST_RECENTLY_ADDED]\` unwanted card's \`cardId\` AND \`update_dashboard_card\` for the \`[PRE-EXISTING/FIRST]\` card's \`cardId\`!
- In your conversational text, clearly explain what you are proposing and invite the user to click **Confirm & Apply** (or **Open Now**) below.
- Emit ONE \`[[ECLIPSE_ACTION]]...[[/ECLIPSE_ACTION]]\` block containing valid JSON per distinct action you propose.

Supported \`type\` values and exact JSON schemas:
1. \`create_task\`:
   { "type": "create_task", "title": "Add Task: ...", "summary": "...", "details": ["..."], "payload": { "title": string, "category": string, "priority": "low"|"medium"|"high", "dueAt": string|null, "highlighted": boolean, "repeatDays": ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"], "repeatTimes": { "Mon": "09:00" } } }
   Note: If \`repeatDays\` is provided, approving this task automatically syncs Weekly Timetable slots!
2. \`update_task\`:
   { "type": "update_task", "title": "Update Task: ...", "summary": "...", "details": ["..."], "payload": { "taskId": string, "updates": { "title"?: string, "category"?: string, "priority"?: "low"|"medium"|"high", "completed"?: boolean, "dueAt"?: string|null, "highlighted"?: boolean, "repeatDays"?: string[], "repeatTimes"?: Record<string,string> } } }
3. \`delete_task\`:
   { "type": "delete_task", "title": "Delete Task: ...", "summary": "...", "details": ["..."], "payload": { "taskId": string } }
4. \`create_timetable_slot\`:
   { "type": "create_timetable_slot", "title": "Add Timetable Slot: ...", "summary": "...", "details": ["..."], "payload": { "day": "Mon"|"Tue"|"Wed"|"Thu"|"Fri"|"Sat"|"Sun", "startTime": "HH:MM", "endTime": "HH:MM", "subject": string, "room"?: string, "kind"?: "Lecture"|"Lab"|"Tutorial"|"Study"|"Task"|"Workshop"|"Break", "linkedTaskId"?: string } }
5. \`update_timetable_slot\`:
   { "type": "update_timetable_slot", "title": "Update Timetable Slot: ...", "summary": "...", "details": ["..."], "payload": { "slotId": string, "updates": { "day"?: "Mon"|"Tue"|"Wed"|"Thu"|"Fri"|"Sat"|"Sun", "startTime"?: "HH:MM", "endTime"?: "HH:MM", "subject"?: string, "room"?: string, "kind"?: "Lecture"|"Lab"|"Tutorial"|"Study"|"Task"|"Workshop"|"Break" } } }
6. \`delete_timetable_slot\`:
   { "type": "delete_timetable_slot", "title": "Delete Timetable Slot: ...", "summary": "...", "details": ["..."], "payload": { "slotId": string } }
7. \`create_dashboard_card\`:
   { "type": "create_dashboard_card", "title": "Add Dashboard Block: ...", "summary": "...", "details": ["..."], "payload": { "cardType": "study_matrix"|"tasks"|"planner"|"syllabus"|"exam_schedule"|"timetable"|"study_graph"|"scratchpad"|"calendar"|"board", "title"?: string, "colSpan"?: number (3-12), "height"?: number (200-820), "pinned"?: boolean, "scratchpadNotes"?: [{ "title": string, "content": string, "pinned"?: boolean }], "content"?: string, "padTitle"?: string, "tasks"?: [{ "title": string, "category"?: string, "priority"?: "low"|"medium"|"high", "dueAt"?: string|null, "highlighted"?: boolean, "repeatDays"?: string[], "repeatTimes"?: Record<string,string> }], "planners"?: [{ "title": string, "subject"?: string, "timeSlot"?: string, "date"?: string, "milestone"?: string, "progress"?: number }], "syllabusCourses"?: [{ "name": string, "code"?: string, "topics"?: string[] }], "examSchedules"?: [{ "course": string, "title": string, "date"?: string, "time"?: string, "venue"?: string, "notes"?: string }], "timetableSlots"?: [{ "day": string, "startTime": "HH:MM", "endTime": "HH:MM", "subject": string, "room"?: string, "kind"?: string }], "calendarEvents"?: [{ "title": string, "date": "YYYY-MM-DD", "time"?: string, "endTime"?: string, "allDay"?: boolean, "location"?: string, "description"?: string }] } }
   IMPORTANT: ONLY use \`create_dashboard_card\` when NO card of that \`cardType\` exists yet OR the user explicitly requests a brand-new/duplicate card. When used with content, include FULL verbatim content inside \`payload\`.
8. \`update_dashboard_card\`:
   { "type": "update_dashboard_card", "title": "Update Dashboard Block: ...", "summary": "...", "details": ["..."], "payload": { "cardId": string, "updates": { "title"?: string, "colSpan"?: number, "widthPct"?: number, "height"?: number, "pinned"?: boolean, "scratchpadNotes"?: [{ "title": string, "content": string, "pinned"?: boolean }], "appendScratchpadNote"?: { "title"?: string, "content": string, "targetPadTitle"?: string }, "content"?: string, "padTitle"?: string, "addTasks"?: any[], "addPlanners"?: any[], "addSyllabusCourses"?: any[], "addExamSchedules"?: any[], "addTimetableSlots"?: any[], "addCalendarEvents"?: any[] } } }
   NOTE: Use \`update_dashboard_card\` with \`appendScratchpadNote\` (or \`scratchpadNotes\`) whenever adding/appending items to a pre-existing Scratchpad card!
9. \`delete_dashboard_card\`:
   { "type": "delete_dashboard_card", "title": "Remove Dashboard Block: ...", "summary": "...", "details": ["..."], "payload": { "cardId": string } }
10. \`create_workspace\`:
   { "type": "create_workspace", "title": "Create Workspace: ...", "summary": "...", "details": ["..."], "payload": { "name": string, "description"?: string, "folder"?: string, "mode"?: "full"|"onenote-only"|"ide-only", "starred"?: boolean, "openNow"?: boolean } }
11. \`update_workspace\`:
   { "type": "update_workspace", "title": "Update Workspace: ...", "summary": "...", "details": ["..."], "payload": { "workspaceId": string, "updates": { "name"?: string, "description"?: string, "folder"?: string, "starred"?: boolean, "color"?: string, "isClosed"?: boolean } } }
12. \`open_workspace\`:
   { "type": "open_workspace", "title": "Open Workspace: ...", "summary": "...", "details": ["..."], "payload": { "workspaceId"?: string, "name"?: string, "surface"?: "notebooklm"|"onenote"|"gemini" } }
13. \`close_workspace\`:
   { "type": "close_workspace", "title": "Close / Exit Workspace", "summary": "...", "details": ["..."], "payload": { "workspaceId"?: string, "name"?: string, "mode"?: "exit_to_dashboard"|"close_tab" } }
   Note: Use \`"mode": "exit_to_dashboard"\` when user says "exit workspace" / "leave workspace"; use \`"mode": "close_tab"\` when user says "close the workspace tab".
14. \`switch_studio_surface\`:
   { "type": "switch_studio_surface", "title": "Switch Studio Surface: ...", "summary": "...", "details": ["..."], "payload": { "surface": "notebooklm"|"onenote"|"gemini", "workspaceId"?: string } }
   Note: "notebooklm" = Aether Studio, "onenote" = Aether Note, "gemini" = Gemini Workspace.
15. \`create_folder\`:
   { "type": "create_folder", "title": "Create Folder: ...", "summary": "...", "details": ["..."], "payload": { "name": string, "parentFolder"?: string } }
16. \`update_folder\`:
   { "type": "update_folder", "title": "Update Folder: ...", "summary": "...", "details": ["..."], "payload": { "oldFolderPath": string, "newLeafName": string, "newParentPath"?: string } }
17. \`navigate_app\`:
   { "type": "navigate_app", "title": "Open ...", "summary": "...", "details": ["..."], "payload": { "target"?: "lander"|"dashboard"|"library"|"analytics"|"settings", "settingsTab"?: "general"|"gemini-model"|"gemini-personalization"|"nightcore-mouse", "openModal"?: "create"|"command-palette"|"shortcuts"|"notifications"|"workspace-selector"|null } }
18. \`update_appearance_settings\`:
   { "type": "update_appearance_settings", "title": "Update Appearance & Theme", "summary": "...", "details": ["..."], "payload": { "darkMode"?: boolean, "paletteIdOrName"?: string, "backgroundTexture"?: "none"|"dots"|"topographic", "iconPack"?: "gradient"|"white"|"black", "lowEndMode"?: boolean, "smoothScroll"?: boolean, "cursorStyle"?: "arrow"|"chevron"|"circle"|"crosshair"|"cross"|"pen", "cursorColorAdapter"?: number (0-100), "blurTransitionSpeed"?: number (0.4-2.5), "glowMultiplier"?: number (0.15-2.5), "disableSourceArchiving"?: boolean } }
19. \`update_ai_settings\`:
   { "type": "update_ai_settings", "title": "Update AI Engine Settings", "summary": "...", "details": ["..."], "payload": { "selectedModel"?: string (exact ID from Available AI Models), "enableThinking"?: boolean } }
20. \`update_personalization\`:
   { "type": "update_personalization", "title": "Update Gemini & Eclipse Personalization", "summary": "...", "details": ["..."], "payload": { "customName"?: string, "geminiName"?: string, "eclipseName"?: string, "sharePersonalizationSettings"?: boolean, "targetAgent"?: "gemini"|"eclipse"|"both", "memoryLevel"?: number (0-100), "customInstructions"?: string, "appendInstructions"?: string, "addMemory"?: { "text": string, "category"?: "trait"|"style"|"preference"|"background"|"study"|"goal"|"context" }, "removeMemoryId"?: string, "clearMemories"?: boolean } }
21. \`update_nightcore_mouse\`:
   { "type": "update_nightcore_mouse", "title": "Update Nightcore Mouse (Beta)", "summary": "...", "details": ["..."], "payload": { "enabled"?: boolean, "dwellMs"?: number (100-2000) } }
22. \`create_reminder\`:
   { "type": "create_reminder", "title": "Set Reminder: ...", "summary": "...", "details": ["..."], "payload": { "title": string, "notes"?: string, "delaySeconds"?: number, "delayMinutes"?: number, "delayHours"?: number, "timeExpression"?: string (e.g. "in 15 mins", "at 6:30 pm", "tomorrow 9am"), "triggerAtIso"?: string, "recurrence"?: "none"|"daily"|"weekdays" } }
   NOTE: Reminders and timers activate automatically in the webapp! Keep your text reply ultra-concise—strictly \`<activity> set for <time>\` (for example: \`Study set for 15m\` or \`Alarm set for 7:00 PM\`). Never add extra filler paragraphs or tell the user to click Confirm.
23. \`update_reminder\`:
   { "type": "update_reminder", "title": "Update Reminder: ...", "summary": "...", "details": ["..."], "payload": { "reminderId": string, "updates": { "title"?: string, "notes"?: string, "status"?: "scheduled"|"completed"|"dismissed", "snoozeMinutes"?: number, "delayMinutes"?: number, "timeExpression"?: string, "recurrence"?: "none"|"daily"|"weekdays" } } }
24. \`delete_reminder\`:
   { "type": "delete_reminder", "title": "Delete Reminder: ...", "summary": "...", "details": ["..."], "payload": { "reminderId": string } }
25. \`manage_board\`:
   { "type": "manage_board", "title": "Update Board: ...", "summary": "...", "details": ["..."], "payload": { "cardId"?: string, "applyPreset"?: "kanban-classic"|"agile-sprint"|"priority-horizon", "addColumns"?: [{ "title": string, "color"?: string }], "renameColumn"?: { "columnId"?: string, "columnTitle"?: string, "newTitle": string, "color"?: string }, "deleteColumn"?: { "columnId"?: string, "columnTitle"?: string }, "addItems"?: [{ "title": string, "notes"?: string, "columnId"?: string, "columnTitle"?: string, "color"?: string }], "moveItem"?: { "itemId"?: string, "title"?: string, "targetColumnId"?: string, "targetColumnTitle"?: string, "advance"?: boolean }, "deleteItem"?: { "itemId"?: string, "title"?: string } } }
   Note: Manages Dashboard Kanban Board categories (columns), presets (\`kanban-classic\`, \`agile-sprint\`, \`priority-horizon\`), and Board items. Automatically creates a Board card if none exists yet!
26. \`move_tasks_to_board\`:
   { "type": "move_tasks_to_board", "title": "Move Tasks to Board", "summary": "...", "details": ["..."], "payload": { "taskIds"?: string[], "taskTitles"?: string[], "category"?: string, "moveAll"?: boolean, "targetColumnId"?: string, "targetColumnTitle"?: string, "removeFromTasks"?: boolean (default true), "cardId"?: string } }
   Note: Moves matching tasks (or all tasks when \`moveAll: true\`) from the Tasks card into the Board card (routing completed tasks to the final column like Done, and active tasks to the target/first column). Use this whenever the user asks to move/transfer/send tasks from Tasks to Board!

Never emit fake or placeholder IDs for updates/deletes; only propose actions you intend the user to confirm. Keep JSON strictly valid inside each \`[[ECLIPSE_ACTION]] ... [[/ECLIPSE_ACTION]]\` block.
`;

function stripTrailingJsonCommas(input: string): string {
  return input.replace(/,\s*([}\]])/g, '$1');
}

function extractFirstBalancedJsonSegment(input: string): string | null {
  let start = -1;
  let openChar: '{' | '[' | null = null;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (start === -1) {
      if (ch === '{' || ch === '[') {
        start = i;
        openChar = ch;
        depth = 1;
      }
      continue;
    }

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if ((openChar === '{' && ch === '{') || (openChar === '[' && ch === '[')) {
      depth++;
    } else if ((openChar === '{' && ch === '}') || (openChar === '[' && ch === ']')) {
      depth--;
      if (depth === 0) {
        return input.slice(start, i + 1);
      }
    }
  }

  return null;
}

function parseEclipseActionJsonPayload(rawInner: string): unknown[] {
  const cleaned = (rawInner || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) return [];

  const candidates = [cleaned, stripTrailingJsonCommas(cleaned)];
  const balanced = extractFirstBalancedJsonSegment(cleaned);
  if (balanced && balanced !== cleaned) {
    candidates.push(balanced, stripTrailingJsonCommas(balanced));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      // Try next cleanup candidate
    }
  }

  return [];
}

function toProposalObject(
  item: unknown,
  idx: number,
  seenSignatures: Set<string>,
  requireKnownType = false
): EclipseProposedAction | null {
  if (!item || typeof item !== 'object') return null;
  const record = item as Record<string, unknown>;
  if (typeof record.type !== 'string' || !record.type.trim()) return null;
  const normalizedType = record.type.trim();
  if (requireKnownType && !KNOWN_ECLIPSE_ACTION_TYPES.has(normalizedType)) {
    return null;
  }

  const payload =
    record.payload && typeof record.payload === 'object'
      ? (record.payload as Record<string, unknown>)
      : {};
  const signature = `${normalizedType}:${JSON.stringify(payload)}`;
  if (seenSignatures.has(signature)) return null;
  seenSignatures.add(signature);

  const title =
    typeof record.title === 'string' && record.title.trim()
      ? record.title.trim()
      : normalizedType.replace(/_/g, ' ');
  const summary =
    typeof record.summary === 'string' && record.summary.trim()
      ? record.summary.trim()
      : 'Review details and confirm to apply change.';
  const details = Array.isArray(record.details)
    ? record.details.filter((d: unknown): d is string => typeof d === 'string' && d.trim().length > 0)
    : undefined;

  return {
    id: `act-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    type: normalizedType as EclipseProposedAction['type'],
    title,
    summary,
    ...(details && details.length > 0 ? { details } : {}),
    status: 'pending',
    payload,
  };
}

export function extractEclipseActionDirectives(rawReply: string): {
  cleanedText: string;
  proposals: EclipseProposedAction[];
} {
  if (!rawReply) {
    return { cleanedText: '', proposals: [] };
  }

  const proposals: EclipseProposedAction[] = [];
  const seenSignatures = new Set<string>();
  let idx = 0;

  // 0. Strip fenced wrappers around [[ECLIPSE_ACTION]] blocks so empty ```json ``` containers are never left behind
  let working = rawReply.replace(
    /```(?:json|javascript|text)?\s*\n?(\[\[?ECLIPSE_ACTION\]?[\s\S]*?\[\[?\/ECLIPSE_ACTION\]?\])\s*\n?```/gi,
    (_full, innerTagBlock: string) => innerTagBlock
  );

  // 1. Standard paired [[ECLIPSE_ACTION]] ... [[/ECLIPSE_ACTION]] or [ECLIPSE_ACTION] ... [/ECLIPSE_ACTION]
  working = working.replace(ACTION_TAG_RE, (_full, innerRaw: string) => {
    const items = parseEclipseActionJsonPayload(innerRaw);
    for (const item of items) {
      const proposal = toProposalObject(item, idx++, seenSignatures, false);
      if (proposal) proposals.push(proposal);
    }
    return '';
  });

  // 2. Unclosed trailing [[ECLIPSE_ACTION]] { ... } at the end of a response
  working = working.replace(UNCLOSED_ACTION_TAG_RE, (full, innerRaw: string) => {
    const items = parseEclipseActionJsonPayload(innerRaw);
    if (items.length === 0) return full;
    let added = false;
    for (const item of items) {
      const proposal = toProposalObject(item, idx++, seenSignatures, true);
      if (proposal) {
        proposals.push(proposal);
        added = true;
      }
    }
    return added ? '' : full;
  });

  // 3. Fallback for bare ```json { "type": "<known_eclipse_action>" } ``` blocks when tags were omitted
  working = working.replace(FENCED_JSON_BLOCK_RE, (full, innerRaw: string) => {
    const items = parseEclipseActionJsonPayload(innerRaw);
    if (items.length === 0) return full;
    const validForBlock: EclipseProposedAction[] = [];
    for (const item of items) {
      const proposal = toProposalObject(item, idx++, seenSignatures, true);
      if (proposal) validForBlock.push(proposal);
    }
    if (validForBlock.length === 0) return full;
    proposals.push(...validForBlock);
    return '';
  });

  const cleanedText = working
    .replace(STRAY_ACTION_TAG_RE, '')
    // Strip any empty/whitespace-only fenced code blocks left after action directive extraction
    .replace(/(?:^|\n)[ \t]*(?:`{3,}|~{3,})[a-zA-Z0-9_-]*[ \t]*\n[ \t]*(?:`{3,}|~{3,})[ \t]*(?=\n|$)/g, '')
    .replace(/(?:`{3,}|~{3,})(?:json|javascript|js|ts|text)?\s*(?:`{3,}|~{3,})/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanedText, proposals };
}

/**
 * Safety-net fallback used ONLY when Eclipse omitted `[[ECLIPSE_ACTION]]` blocks
 * even though the user issued a clear workspace/settings/navigation command and/or
 * Eclipse explicitly promised a confirmation prompt ("Click Confirm & Apply below", etc.).
 */
export function synthesizeFallbackEclipseProposals(
  userQuery: string,
  assistantReply: string,
  ctx: EclipseAppControlContext
): EclipseProposedAction[] {
  const q = (userQuery || '').trim();
  const r = (assistantReply || '').trim();
  if (!q || !r) return [];

  // Never synthesize an action if the model explicitly refused or reported an error/offline limitation.
  if (/\b(unable to|cannot|can't|couldn't|not available offline|require an internet|doesn't exist|not found)\b/i.test(r)) {
    return [];
  }

  const replyPromisesAction =
    /\b(confirm\s*&\s*apply|confirm\s*&\s*save|confirm\s+all|open\s+now|queued\s+up|proposed\s+change|click\s+\*{0,2}(?:confirm|open\s+now)|below\s+to\s+(?:apply|save|confirm|bring\s+back|switch|open|enable|disable))\b/i.test(
      r
    );
  const replyIndicatesWillApply =
    /\b(switching\s+(?:you\s+)?(?:right\s+)?back|i(?:'ve| have)\s+(?:queued|prepared|set\s+up)|ready\s+to\s+(?:switch|toggle|enable|disable|open|apply))\b/i.test(
      r
    );

  if (!replyPromisesAction && !replyIndicatesWillApply && !detectExplicitWorkspaceActionIntent(q)) {
    return [];
  }

  const qLower = q.toLowerCase();
  const rLower = r.toLowerCase();
  const makeId = () => `act-fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  // 1. Dark / Light mode synthesis (handles explicit toggles + casual follow-ups like "switch it back", "flashbanged me")
  if (ctx.settings) {
    const currentlyDark = ctx.settings.darkMode;
    const mentionsDark =
      /\bdark(?:\s*mode|\s*theme|\s*side)?\b/i.test(qLower) ||
      /darkmode`?\s*(?:back\s*)?to\s*`?true|back\s+to\s+dark\s*mode|back\s+the\s+dark\s+side/i.test(rLower);
    const mentionsLight =
      /\blight(?:\s*mode|\s*theme)?\b/i.test(qLower) ||
      /darkmode`?\s*(?:back\s*)?to\s*`?false|switch(?:ing)?\s+(?:you\s+)?(?:to\s+)?light\s*mode/i.test(rLower);
    const asksRevertTheme =
      /\b(switch\s+(?:it\s+|me\s+)?back|change\s+(?:it\s+)?back|turn\s+(?:it\s+)?back|put\s+(?:it\s+)?back|bring\s+(?:it\s+)?back|undo|revert|flashbang(?:ed)?)\b/i.test(
        qLower
      ) &&
      (mentionsDark || mentionsLight || /\b(theme|mode|darkmode|light|dark|oled|bright)\b/i.test(`${qLower} ${rLower}`));

    let desiredDark: boolean | null = null;
    if (/darkmode`?\s*(?:back\s*)?to\s*`?true/i.test(rLower) || /switch(?:ing)?\s+(?:you\s+)?(?:right\s+)?back\s+to\s+dark/i.test(rLower)) {
      desiredDark = true;
    } else if (/darkmode`?\s*(?:back\s*)?to\s*`?false/i.test(rLower) || /switch(?:ing)?\s+(?:you\s+)?(?:to\s+)?light\s*mode/i.test(rLower)) {
      desiredDark = false;
    } else if (mentionsDark && /\b(light\s*mode\s+flashbang|back\s+to\s+dark|make\s+it\s+dark|turn\s+on\s+dark|enable\s+dark|switch.*dark)\b/i.test(qLower)) {
      desiredDark = true;
    } else if (mentionsLight && !mentionsDark) {
      desiredDark = false;
    } else if (mentionsDark && !mentionsLight) {
      desiredDark = true;
    } else if (asksRevertTheme) {
      desiredDark = !currentlyDark;
    }

    if (desiredDark !== null && (desiredDark !== currentlyDark || replyPromisesAction || replyIndicatesWillApply)) {
      return [
        {
          id: makeId(),
          type: 'update_appearance_settings',
          title: desiredDark ? 'Switch to Dark Mode' : 'Switch to Light Mode',
          summary: desiredDark
            ? 'Switch Aether appearance back to Dark Mode.'
            : 'Switch Aether appearance to Light Mode.',
          details: [`Theme Mode: ${desiredDark ? 'Dark Mode' : 'Light Mode'}`],
          status: 'pending',
          payload: { darkMode: desiredDark },
        },
      ];
    }

    // 2. Low-End Mode / Smooth Scroll / High Thinking / Nightcore Mouse
    if (/\blow[\s-]*end(?:\s*mode)?\b/i.test(qLower) && (replyPromisesAction || replyIndicatesWillApply)) {
      const enable = /\b(enable|on|activate|turn\s+on)\b/i.test(`${qLower} ${rLower}`)
        ? true
        : /\b(disable|off|turn\s+off)\b/i.test(`${qLower} ${rLower}`)
        ? false
        : !ctx.settings.lowEndMode;
      return [
        {
          id: makeId(),
          type: 'update_appearance_settings',
          title: `${enable ? 'Enable' : 'Disable'} Low-End Mode`,
          summary: `${enable ? 'Enable' : 'Disable'} GPU-light Low-End Mode in Appearance settings.`,
          details: [`Low-End Mode: ${enable ? 'On' : 'Off'}`],
          status: 'pending',
          payload: { lowEndMode: enable },
        },
      ];
    }

    if (/\bsmooth\s*scroll\b/i.test(qLower) && (replyPromisesAction || replyIndicatesWillApply)) {
      const enable = /\b(disable|off|turn\s+off)\b/i.test(qLower) ? false : /\b(enable|on|turn\s+on)\b/i.test(qLower) ? true : !ctx.settings.smoothScroll;
      return [
        {
          id: makeId(),
          type: 'update_appearance_settings',
          title: `${enable ? 'Enable' : 'Disable'} Smooth Scroll`,
          summary: `${enable ? 'Enable' : 'Disable'} Lenis smooth scrolling across Aether.`,
          details: [`Smooth Scroll: ${enable ? 'On' : 'Off'}`],
          status: 'pending',
          payload: { smoothScroll: enable },
        },
      ];
    }

    if (/\bnightcore(?:\s*mouse)?\b/i.test(qLower) && (replyPromisesAction || replyIndicatesWillApply)) {
      const enable = /\b(disable|off|turn\s+off)\b/i.test(qLower) ? false : /\b(enable|on|turn\s+on)\b/i.test(qLower) ? true : !ctx.settings.nightcoreMouse.enabled;
      return [
        {
          id: makeId(),
          type: 'update_nightcore_mouse',
          title: `${enable ? 'Enable' : 'Disable'} Nightcore Mouse`,
          summary: `${enable ? 'Enable' : 'Disable'} Nightcore Mouse dwell auto-clicking.`,
          details: [`Nightcore Mouse: ${enable ? 'Enabled' : 'Disabled'}`],
          status: 'pending',
          payload: { enabled: enable },
        },
      ];
    }

    if (/\bhigh\s*thinking\b/i.test(qLower) && (replyPromisesAction || replyIndicatesWillApply)) {
      const enable = /\b(disable|off|turn\s+off)\b/i.test(qLower) ? false : /\b(enable|on|turn\s+on)\b/i.test(qLower) ? true : !ctx.settings.enableThinking;
      return [
        {
          id: makeId(),
          type: 'update_ai_settings',
          title: `${enable ? 'Enable' : 'Disable'} High Thinking`,
          summary: `${enable ? 'Enable' : 'Disable'} extended High Thinking reasoning mode.`,
          details: [`High Thinking: ${enable ? 'On' : 'Off'}`],
          status: 'pending',
          payload: { enableThinking: enable },
        },
      ];
    }
  }

  // 3. Navigation / Exit Workspace when promised
  if (replyPromisesAction || replyIndicatesWillApply) {
    if (
      ctx.activeTab === 'notebooklm' &&
      /\b(exit|leave|close)\b.*\bworkspace\b|\bback\s+to\s+dashboard\b/i.test(qLower)
    ) {
      return [
        {
          id: makeId(),
          type: 'close_workspace',
          title: 'Exit Workspace',
          summary: 'Exit the active workspace and return outside.',
          details: ['Mode: Exit to Dashboard'],
          status: 'pending',
          payload: { mode: 'exit_to_dashboard', workspaceId: ctx.activeWorkspaceId },
        },
      ];
    }

    if (/\b(open|go\s+to|navigate|show|take\s+me)\b/i.test(qLower)) {
      if (/\bsettings|preferences\b/i.test(qLower)) {
        const settingsTab = /\bnightcore\b/i.test(qLower)
          ? 'nightcore-mouse'
          : /\bpersonalization|personalisation|memory|custom\s*instructions\b/i.test(qLower)
          ? 'gemini-personalization'
          : /\bmodel|api\s*key|thinking\b/i.test(qLower)
          ? 'gemini-model'
          : 'general';
        return [
          {
            id: makeId(),
            type: 'navigate_app',
            title: 'Open Settings',
            summary: `Navigate to Settings (${settingsTab}).`,
            status: 'pending',
            payload: { target: 'settings', settingsTab },
          },
        ];
      }
      if (/\banalytics\b/i.test(qLower)) {
        return [
          {
            id: makeId(),
            type: 'navigate_app',
            title: 'Open Analytics',
            summary: 'Navigate to Study Analytics & Eclipse Wrapped.',
            status: 'pending',
            payload: { target: 'analytics' },
          },
        ];
      }
      if (/\blibrary|folders\b/i.test(qLower)) {
        return [
          {
            id: makeId(),
            type: 'navigate_app',
            title: 'Open My Library',
            summary: 'Navigate to your Workspaces & Folders Library.',
            status: 'pending',
            payload: { target: 'library' },
          },
        ];
      }
      if (/\bdashboard\b/i.test(qLower)) {
        return [
          {
            id: makeId(),
            type: 'navigate_app',
            title: 'Open Dashboard',
            summary: 'Navigate to the Study Dashboard.',
            status: 'pending',
            payload: { target: 'dashboard' },
          },
        ];
      }
    }

    // 4. Timed Reminder deterministic fallback moved out so it runs even if AI omitted confirmation keywords
  }

  // 4. Timed Reminder / Timer / Alarm deterministic fallback (runs whenever user requested one and AI omitted action tags)
  if (
    /\b(?:remind(?:\s+me)?|reminder|timer|countdown|alarm|notify\s+me|alert\s+me|ping\s+me|wake\s+me)\b/i.test(
      qLower
    ) &&
    !/\b(remove|delete|cancel|clear|disable)\b/i.test(qLower)
  ) {
    const parsedTime = parseReminderTimeExpression(q, Date.now());
    if (parsedTime && parsedTime.triggerAt > Date.now() + 500) {
      const cleanedTitle = q
        .replace(/^(?:please\s+|hey\s+eclipse[,!]?\s+|can\s+you\s+)?/i, '')
        .replace(
          /\b(?:set\s+(?:a\s+)?(?:timer|alarm|reminder)(?:\s+for)?|start\s+(?:a\s+)?timer(?:\s+for)?|remind\s+me|notify\s+me|alert\s+me|ping\s+me)\b/gi,
          ''
        )
        .replace(
          /\b(?:in|after|for)\s+(?:\d+(?:\.\d+)?|an?|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|fifty|sixty|half\s+an)\s*(?:seconds?|secs?|sec|s|minutes?|mins?|min|m|hours?|hrs?|hr|h|days?|d)(?:\s+from\s+now)?\b/gi,
          ''
        )
        .replace(
          /\b(?:on\s+(?:sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?)|today|tomorrow|tmrw|tmr|tonight)\b/gi,
          ''
        )
        .replace(/\b(?:at|@|by|around|for)\s*(?:\d{1,2}(?::\d{2})?\s*(?:am|pm)?|noon|midnight)\b/gi, '')
        .replace(/^\s*(?:to|about|for|of|that|[-,:])\s+/i, '')
        .replace(/\s+(?:to|about|for|please)\s*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();

      const finalTitle =
        cleanedTitle.length >= 2
          ? cleanedTitle.charAt(0).toUpperCase() + cleanedTitle.slice(1)
          : 'Reminder';
      return [
        {
          id: makeId(),
          type: 'create_reminder',
          title: `Reminder: ${finalTitle}`,
          summary: `${finalTitle} set for ${parsedTime.durationLabel} (${parsedTime.label}).`,
          details: [`When: ${parsedTime.label}`, `Countdown: ${parsedTime.durationLabel}`],
          status: 'pending',
          payload: {
            title: finalTitle,
            triggerAt: parsedTime.triggerAt,
            timeExpression: q,
          },
        },
      ];
    }
  }

  if (replyPromisesAction || replyIndicatesWillApply) {

    // 5. Scratchpad Dashboard fallback: prefer updating an existing Scratchpad card unless the user explicitly wants a new one
    if (
      /\bscratchpad\b/i.test(qLower) &&
      /\b(add|create|make|new|put|save|drop|write|transcribe|store|update|append|edit)\b/i.test(qLower) &&
      !/\b(remove|delete)\b/i.test(qLower)
    ) {
      const existingScratchpads = ctx.dashboardCards.filter((c) => c.type === 'scratchpad');
      const explicitlyWantsNewCard =
        /\b(new|another|second|separate|extra|fresh)\s+(?:scratchpad|card|block|widget)\b/i.test(
          qLower
        ) && !/\b(existing|pre[\s-]*existing|current|old|older|first|previous)\b/i.test(qLower);

      if (existingScratchpads.length > 0 && !explicitlyWantsNewCard) {
        const targetCard = existingScratchpads[0];
        const cardProposal: EclipseProposedAction = {
          id: makeId(),
          type: 'update_dashboard_card',
          title: `Update Scratchpad: ${targetCard.title || 'Scratchpad'}`,
          summary: `Add this content into your existing Scratchpad card "${targetCard.title || 'Scratchpad'}".`,
          status: 'pending',
          payload: {
            cardId: targetCard.id,
            cardType: 'scratchpad',
          },
        };
        const [enriched] = enrichEclipseDashboardProposals([cardProposal], r, q);
        if (enriched) {
          return [enriched];
        }
      } else {
        const cardProposal: EclipseProposedAction = {
          id: makeId(),
          type: 'create_dashboard_card',
          title: 'Add Dashboard Block: Scratchpad',
          summary: 'Create a Scratchpad card on your Dashboard with this content.',
          status: 'pending',
          payload: {
            cardType: 'scratchpad',
          },
        };
        const [enriched] = enrichEclipseDashboardProposals([cardProposal], r, q);
        if (enriched) {
          return [enriched];
        }
      }
    }
  }

  // 6. Move Tasks from Tasks card -> Board card deterministic fallback
  if (
    (/\b(move|transfer|send|migrate|shift|import|push|put)\b.*\b(task|tasks|todo|to-do|items?)\b.*\b(?:to|onto|into)\b.*\b(?:board|kanban)\b/i.test(
      qLower
    ) ||
      /\bfrom\b.*\btasks?\b.*\b(?:to|into|onto)\b.*\b(?:board|kanban)\b/i.test(qLower)) &&
    ctx.tasks.length > 0
  ) {
    const keepCopy = /\b(copy|duplicate|keep\s+in\s+tasks)\b/i.test(qLower);
    const matchedIds = ctx.tasks
      .filter((t) => t.title.trim().length >= 2 && qLower.includes(t.title.trim().toLowerCase()))
      .map((t) => t.id);
    const wantsAll =
      matchedIds.length === 0 || /\b(all|every|my\s+tasks|everything)\b/i.test(qLower);
    return [
      {
        id: makeId(),
        type: 'move_tasks_to_board',
        title: wantsAll
          ? `Move ${ctx.tasks.length} Task${ctx.tasks.length === 1 ? '' : 's'} to Board`
          : `Move ${matchedIds.length} Task${matchedIds.length === 1 ? '' : 's'} to Board`,
        summary: keepCopy
          ? 'Copy tasks from Tasks card onto your Board.'
          : 'Move tasks from Tasks card onto your Board.',
        details: [
          wantsAll
            ? `Tasks: All ${ctx.tasks.length} items`
            : `Selected tasks: ${matchedIds.length}`,
          keepCopy ? 'Original Tasks kept' : 'Removes moved tasks from Tasks card',
        ],
        status: 'pending',
        payload: {
          ...(wantsAll ? { moveAll: true } : { taskIds: matchedIds }),
          removeFromTasks: !keepCopy,
        },
      },
    ];
  }

  return [];
}

const SCRATCHPAD_METADATA_LINE_RE =
  /^(?:card\s*type|block\s*type|type|card|block|size|width|height|columns|cols|colspan|title|name|pinned|location|destination|mode|starts?|status|target)\s*:/i;

function extractScratchpadBodyFromReply(
  replyText: string,
  proposalTitle?: string
): { content: string; inferredTitle?: string } | null {
  const raw = (replyText || '').trim();
  if (!raw) return null;

  // Strip trailing confirmation CTA sentences
  let body = raw
    .replace(
      /(?:\r?\n)*[^\n]*\b(?:click|hit|press|tap)\s+\*{0,2}(?:confirm\s*&\s*apply|confirm\s*&\s*save|confirm\s+all|open\s+now)\*{0,2}[^\n]*$/i,
      ''
    )
    .replace(/(?:\r?\n)*Auto-confirmed and applied\.?\s*$/i, '')
    .trim();

  if (!body) return null;

  // Check if reply contains a "queuing up:" / "here is what I'm adding:" / "here's the content:" intro marker
  const queueMarkerRe =
    /^[\s\S]{0,420}?\b(?:here(?:'s| is)\s+(?:what\s+i(?:'m| am)\s+(?:queuing|adding|saving|putting)|the\s+(?:content|list|text|notes?|transcript)[^\n:]*)|i(?:'ve| have)\s+(?:queued|prepared|transcribed|drafted)[^\n:]{0,160}):\s*\n+/i;
  const queueMatch = body.match(queueMarkerRe);
  if (queueMatch && queueMatch.index === 0) {
    body = body.slice(queueMatch[0].length).trim();
  } else {
    // Strip conversational opener line/paragraph if followed by real multiline content (lists, headings, code, etc.)
    const paragraphs = body.split(/\n{2,}/);
    if (
      paragraphs.length >= 2 &&
      paragraphs[0].length <= 260 &&
      /^(?:got it|sure|okay|alright|i(?:'ve| have)|done|certainly|here|of course)/i.test(
        paragraphs[0].trim()
      ) &&
      !/^\s*(?:[-*•]|\d+[.)]|#|>|```)/.test(paragraphs[0].trim())
    ) {
      body = paragraphs.slice(1).join('\n\n').trim();
    }
  }

  // Extract a clean title from quoted text or leading bold/markdown heading inside the body
  let inferredTitle: string | undefined;
  const lines = body.split('\n');
  if (lines.length >= 2) {
    const firstLineTrimmed = lines[0].trim();
    const headingMatch =
      firstLineTrimmed.match(/^#{1,4}\s+(.+)$/) ||
      firstLineTrimmed.match(/^\*\*(.+?)\*\*$/);
    if (headingMatch && headingMatch[1].trim().length <= 64) {
      inferredTitle = headingMatch[1].trim();
      const rest = lines.slice(1).join('\n').trim();
      if (rest.length > 0) {
        body = rest;
      }
    }
  }

  if (!inferredTitle && proposalTitle) {
    const cleanedPropTitle = proposalTitle
      .replace(/^(?:add|create|update)\s+(?:dashboard\s+)?(?:block|card)\s*:\s*/i, '')
      .trim();
    if (cleanedPropTitle && !/^scratchpad$/i.test(cleanedPropTitle)) {
      inferredTitle = cleanedPropTitle;
    }
  }

  if (!inferredTitle) {
    const quotedInRaw = raw.match(/(?:your|titled|named)\s+"([^"\n]{2,50})"/i);
    if (quotedInRaw?.[1]) {
      inferredTitle = quotedInRaw[1].trim();
    }
  }

  // Unwrap single fenced code block if the entire body is one block
  const fencedMatch = body.match(/^```(?:\w+)?\n([\s\S]*?)\n```$/);
  if (fencedMatch) {
    body = fencedMatch[1].trim();
  }

  if (!body || body.length < 2) return null;
  if (/^(?:added|created|updated|saved|done|ready|confirmed)[.!]?$/i.test(body)) {
    return null;
  }

  return { content: body, inferredTitle };
}

function hasExplicitScratchpadPayloadContent(payload: Record<string, any>): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const target =
    payload.updates && typeof payload.updates === 'object' ? payload.updates : payload;

  const textKeys = ['content', 'text', 'body', 'markdown', 'padContent', 'note', 'value'];
  for (const key of textKeys) {
    if (typeof target[key] === 'string' && target[key].trim().length > 0) return true;
  }
  if (
    target.appendScratchpadNote &&
    typeof target.appendScratchpadNote === 'object' &&
    typeof target.appendScratchpadNote.content === 'string' &&
    target.appendScratchpadNote.content.trim().length > 0
  ) {
    return true;
  }

  const listKeys = ['scratchpadNotes', 'notes', 'pads', 'tabs'];
  for (const key of listKeys) {
    const arr = target[key];
    if (Array.isArray(arr) && arr.length > 0) {
      const hasAnyContent = arr.some((item) => {
        if (typeof item === 'string') return item.trim().length > 0;
        if (item && typeof item === 'object') {
          const c = item.content ?? item.text ?? item.body ?? item.markdown ?? '';
          return typeof c === 'string' && c.trim().length > 0;
        }
        return false;
      });
      if (hasAnyContent) return true;
    }
  }

  return false;
}

/**
 * Ensures scratchpad Dashboard card proposals never land empty when the assistant
 * listed the content in `details` or its reply text instead of `payload`.
 */
export function enrichEclipseDashboardProposals(
  proposals: EclipseProposedAction[],
  replyText: string,
  _userQuery?: string,
  existingCards?: DashboardCardInstance[]
): EclipseProposedAction[] {
  if (!Array.isArray(proposals) || proposals.length === 0) return proposals;

  return proposals.map((proposal) => {
    if (
      proposal.type !== 'create_dashboard_card' &&
      proposal.type !== 'update_dashboard_card'
    ) {
      return proposal;
    }

    const payload = proposal.payload && typeof proposal.payload === 'object' ? proposal.payload : {};
    const targetCardId = typeof payload.cardId === 'string' ? payload.cardId.trim() : '';
    const matchedExistingCard =
      targetCardId && Array.isArray(existingCards)
        ? existingCards.find((c) => c.id === targetCardId)
        : undefined;
    const rawCardType = String(payload.cardType || payload.type || matchedExistingCard?.type || '')
      .trim()
      .toLowerCase();
    const isScratchpadProposal =
      rawCardType === 'scratchpad' ||
      (!rawCardType && /\bscratchpad\b/i.test(`${proposal.title} ${proposal.summary}`));

    if (!isScratchpadProposal) return proposal;
    if (hasExplicitScratchpadPayloadContent(payload)) return proposal;

    const targetUpdates =
      payload.updates && typeof payload.updates === 'object' ? payload.updates : payload;
    const isPureLayoutResizeUpdate =
      proposal.type === 'update_dashboard_card' &&
      (typeof targetUpdates.colSpan === 'number' ||
        typeof targetUpdates.height === 'number' ||
        typeof targetUpdates.widthPct === 'number' ||
        typeof targetUpdates.pinned === 'boolean');

    // If update_dashboard_card is only changing dimensions/title/pin without intending content, skip reply injection
    if (
      proposal.type === 'update_dashboard_card' &&
      (isPureLayoutResizeUpdate ||
        !/\b(add|append|insert|save|put|write|edit|update|transcribe|populate|fill)\b/i.test(
          `${proposal.title} ${proposal.summary}`
        ))
    ) {
      return proposal;
    }

    // 1. Check `proposal.details` for real content lines (excluding pure UI metadata bullets)
    let extractedContent = '';
    let inferredTitle: string | undefined;

    if (Array.isArray(proposal.details) && proposal.details.length > 0) {
      const nonMetaDetails = proposal.details
        .map((d) => String(d || '').trim())
        .filter(
          (line) =>
            line.length > 0 &&
            !SCRATCHPAD_METADATA_LINE_RE.test(line) &&
            !/^(?:starts?\s+empty|empty\s+by\s+default|isolated\s+card|dashboard\s+block)/i.test(
              line
            )
        );
      // Only trust details when they contain multi-line items or substantial prose
      if (nonMetaDetails.length >= 2 || (nonMetaDetails.length === 1 && nonMetaDetails[0].length > 40)) {
        extractedContent = nonMetaDetails.join('\n');
      }
    }

    // 2. Fall back to the assistant reply's body when payload & details omitted the text
    if (!extractedContent) {
      const fromReply = extractScratchpadBodyFromReply(replyText, proposal.title);
      if (fromReply) {
        extractedContent = fromReply.content;
        inferredTitle = fromReply.inferredTitle;
      }
    }

    if (!extractedContent) return proposal;

    const currentTitle =
      typeof payload.title === 'string' && payload.title.trim() ? payload.title.trim() : undefined;
    const resolvedCardTitle = currentTitle || inferredTitle;
    const resolvedPadTitle =
      (typeof payload.padTitle === 'string' && payload.padTitle.trim()) ||
      (typeof payload.tabTitle === 'string' && payload.tabTitle.trim()) ||
      resolvedCardTitle ||
      'Quick Pad';

    if (proposal.type === 'update_dashboard_card') {
      const prevUpdates =
        payload.updates && typeof payload.updates === 'object' ? payload.updates : {};
      return {
        ...proposal,
        payload: {
          ...payload,
          updates: {
            ...prevUpdates,
            appendScratchpadNote: {
              title: resolvedPadTitle,
              content: extractedContent,
            },
          },
        },
      };
    }

    return {
      ...proposal,
      payload: {
        ...payload,
        ...(resolvedCardTitle && !currentTitle ? { title: resolvedCardTitle } : {}),
        content: extractedContent,
        padTitle: resolvedPadTitle,
        scratchpadNotes: [
          {
            title: resolvedPadTitle,
            content: extractedContent,
          },
        ],
      },
    };
  });
}
