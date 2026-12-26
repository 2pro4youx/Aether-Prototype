import {
  ActiveTab,
  AuditLog,
  BackgroundTextureId,
  ColorPaletteId,
  CursorStyleId,
  DashboardCardInstance,
  EclipseProposedAction,
  IconPackId,
  TaskItem,
  TimetableSlot,
  Workspace,
} from '../types';

export interface EclipseAppControlContext {
  activeTab?: ActiveTab;
  activeWorkspaceId?: string;
  activeStudioSurface?: 'notebooklm' | 'onenote' | 'gemini' | null;
  tasks: TaskItem[];
  timetableSlots: TimetableSlot[];
  dashboardCards: DashboardCardInstance[];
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

const ACTION_TAG_RE = /\[\[ECLIPSE_ACTION\]\]([\s\S]*?)\[\[\/ECLIPSE_ACTION\]\]/gi;
const STRAY_ACTION_TAG_RE = /\[\[\/?ECLIPSE_ACTION\]\]/gi;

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
    /\b(add|create|make|new|schedule|book|plan|set\s*up|set|put|insert|edit|update|change|modify|rename|move|assign|star|unstar|reschedule|resize|pin|unpin|mark|complete|finish|toggle|enable|disable|turn\s+on|turn\s+off|switch|apply|adjust|tune|remember|forget|delete|remove|drop|clear|sync|open|close|exit|leave|launch|enter|go\s+to|navigate|take\s+me|bring\s+me|show|visit|check)\b/i.test(
      q
    );
  const hasTarget =
    /\b(task|tasks|todo|to-do|chore|reminder|timetable|slot|slots|schedule|class|lecture|session|time\s*table|dashboard|block|blocks|card|cards|widget|widgets|matrix|planner|syllabus|exam\s*schedule|scratchpad|calendar|workspace|workspaces|folder|folders|directory|library|analytics|stats|settings|preferences|home|lander|notifications|shortcuts|command\s*palette|aether\s*studio|aether\s*note|gemini\s*workspace|gemini\s*personalization|personalization|personalisation|custom\s*instructions|instructions|memory|memories|agent\s*name|eclipse\s*name|gemini\s*name|my\s*name|theme|dark\s*mode|light\s*mode|palette|color|colour|solid|gradient|oled|titanium|texture|topographic|dots|icon\s*pack|low\s*end|low-end|smooth\s*scroll|cursor|blur\s*speed|transition\s*speed|glow|glow\s*opacity|archiv|source\s*archiving|model|thinking|nightcore|dwell)\b/i.test(
      q
    );

  // Also catch standalone direct commands like "dark mode on", "light mode", "open settings", "close workspace"
  const hasDirectPhrase =
    /\b(dark\s*mode|light\s*mode|low[\s-]*end\s*mode|nightcore\s*mouse|high\s*thinking)\b/i.test(
      q
    ) && /\b(on|off|enable|disable|toggle|turn|use|switch|set|try)\b/i.test(q);

  return (hasVerb && hasTarget) || hasDirectPhrase;
}

export const ECLIPSE_APP_NAVIGATION_GUIDE = `[AETHER APP NAVIGATION, FEATURES & SHORTCUTS GUIDE]:
- Main Views:
  1. Dashboard (\`dashboard\`): Topographic study heatmap, Work Timeline Graph, Tasks (with repeating weekly sync), Weekly Timetable, Syllabus, Exam Schedule, Planner, Scratchpad, Calendar, plus Metaverse drag/resize edit mode and Layout Lock.
  2. Library (\`library\`): Hierarchical Folders & Workspaces manager, starring, moving, importing/exporting encrypted .aet workspace/folder bundles (plus legacy .json import).
  3. Analytics (\`analytics\`): Daily/weekly/all-time study hours, breakdown by workspace, and system activity audit log.
  4. Settings (\`settings\`) with 4 sub-tabs (animated with smooth blur transitions):
     - \`general\`: Theme Appearance (Dark/Light mode + gradient/solid palettes + custom studio + Hardware Auto-Detected Low-End Mode Beta), Surface & Icon Finish (Topographic/Dots/None textures, Gradient/White/Black icon pack, Pointer Glow Opacity slider 15%-250%), Motion & Scrolling (Smooth Scroll, Blur Transition Speed 0.4x-2.5x), Precision Cursor (arrow/chevron/circle/crosshair/cross/pen + palette blend), Workspace Sync, Storage & Source Archiving (Disable 14-day Source Archiving toggle with local storage growth warning), Encrypted Backup (.aet with AES-256-GCM & optional passphrase, plus legacy .json import).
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

export function buildLiveAppControlContextPrompt(ctx: EclipseAppControlContext): string {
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

  const cardLines =
    ctx.dashboardCards.length > 0
      ? ctx.dashboardCards.map(
          (c, i) =>
            `  - [${i}] id: "${c.id}" | type: "${c.type}" | title: "${c.title || c.type}" | colSpan: ${c.colSpan}/12 | height: ${c.height}px | pinned: ${Boolean(
              c.pinned
            )} | isolated: ${Boolean(c.isolated)}`
        )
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

  const sections: string[] = [
    ECLIPSE_APP_NAVIGATION_GUIDE,
    `[LIVE AETHER APP SNAPSHOT — Use EXACT IDs below when updating, opening, or deleting items]:`,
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

  sections.push(
    `Tasks (${ctx.tasks.length}):`,
    ...tasksLines,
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

CRITICAL SAFETY & CONFIRMATION RULE:
- NEVER claim changes have already been saved or navigation has already occurred. Every action emits an interactive Confirmation Card that the user clicks **Confirm & Apply** (or **Confirm All**) to execute!
- In your conversational text, clearly explain what you are proposing and invite the user to click **Confirm & Apply** below.
- Emit ONE \`[[ECLIPSE_ACTION]]...[[/ECLIPSE_ACTION]]\` block containing valid JSON per distinct action you propose.
- Always use exact IDs from the Live Snapshot above when targeting existing items.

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
   { "type": "create_dashboard_card", "title": "Add Dashboard Block: ...", "summary": "...", "details": ["..."], "payload": { "cardType": "study_matrix"|"tasks"|"planner"|"syllabus"|"exam_schedule"|"timetable"|"study_graph"|"scratchpad"|"calendar", "title"?: string, "colSpan"?: number (3-12), "height"?: number (200-820), "pinned"?: boolean } }
   Note: Newly created Dashboard blocks always start completely empty and isolated.
8. \`update_dashboard_card\`:
   { "type": "update_dashboard_card", "title": "Update Dashboard Block: ...", "summary": "...", "details": ["..."], "payload": { "cardId": string, "updates": { "title"?: string, "colSpan"?: number, "widthPct"?: number, "height"?: number, "pinned"?: boolean } } }
9. \`delete_dashboard_card\`:
   { "type": "delete_dashboard_card", "title": "Remove Dashboard Block: ...", "summary": "...", "details": ["..."], "payload": { "cardId": string } }
10. \`create_workspace\`:
   { "type": "create_workspace", "title": "Create Workspace: ...", "summary": "...", "details": ["..."], "payload": { "name": string, "description"?: string, "folder"?: string, "mode"?: "full"|"onenote-only", "starred"?: boolean, "openNow"?: boolean } }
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

Never emit fake or placeholder IDs for updates/deletes; only propose actions you intend the user to confirm. Keep JSON strictly valid inside each \`[[ECLIPSE_ACTION]] ... [[/ECLIPSE_ACTION]]\` block.
`;

export function extractEclipseActionDirectives(rawReply: string): {
  cleanedText: string;
  proposals: EclipseProposedAction[];
} {
  if (!rawReply) {
    return { cleanedText: '', proposals: [] };
  }

  const proposals: EclipseProposedAction[] = [];
  let idx = 0;

  const withoutBlocks = rawReply.replace(ACTION_TAG_RE, (_full, innerRaw: string) => {
    const trimmed = (innerRaw || '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    if (!trimmed) return '';
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of list) {
        if (!item || typeof item !== 'object' || typeof item.type !== 'string') continue;
        const payload =
          item.payload && typeof item.payload === 'object' ? item.payload : {};
        const title =
          typeof item.title === 'string' && item.title.trim()
            ? item.title.trim()
            : item.type.replace(/_/g, ' ');
        const summary =
          typeof item.summary === 'string' && item.summary.trim()
            ? item.summary.trim()
            : 'Review details and confirm to apply change.';
        const details = Array.isArray(item.details)
          ? item.details.filter((d: unknown): d is string => typeof d === 'string' && d.trim().length > 0)
          : undefined;
        proposals.push({
          id: `act-${Date.now()}-${idx++}-${Math.random().toString(36).slice(2, 6)}`,
          type: item.type,
          title,
          summary,
          ...(details && details.length > 0 ? { details } : {}),
          status: 'pending',
          payload,
        });
      }
    } catch (err) {
      console.warn('Skipped malformed ECLIPSE_ACTION JSON block:', err);
    }
    return '';
  });

  const cleanedText = withoutBlocks
    .replace(STRAY_ACTION_TAG_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanedText, proposals };
}
