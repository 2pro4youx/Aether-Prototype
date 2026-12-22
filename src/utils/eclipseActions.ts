import {
  DashboardCardInstance,
  EclipseProposedAction,
  TaskItem,
  TimetableSlot,
  Workspace,
} from '../types';

export interface EclipseAppControlContext {
  tasks: TaskItem[];
  timetableSlots: TimetableSlot[];
  dashboardCards: DashboardCardInstance[];
  workspaces: Workspace[];
  folders: string[];
}

const ACTION_TAG_RE = /\[\[ECLIPSE_ACTION\]\]([\s\S]*?)\[\[\/ECLIPSE_ACTION\]\]/gi;
const STRAY_ACTION_TAG_RE = /\[\[\/?ECLIPSE_ACTION\]\]/gi;

export function detectExplicitWorkspaceActionIntent(userQuery: string): boolean {
  const q = userQuery.trim();
  if (!q) return false;

  const hasVerb =
    /\b(add|create|make|new|schedule|book|plan|set\s*up|put|insert|edit|update|change|modify|rename|move|assign|star|unstar|reschedule|resize|pin|unpin|mark|complete|finish|toggle|delete|remove|drop|clear|sync)\b/i.test(
      q
    );
  const hasTarget =
    /\b(task|tasks|todo|to-do|chore|reminder|timetable|slot|slots|schedule|class|lecture|session|time\s*table|dashboard|block|blocks|card|cards|widget|widgets|matrix|planner|syllabus|exam\s*schedule|scratchpad|calendar|workspace|workspaces|folder|folders|directory)\b/i.test(
      q
    );

  return hasVerb && hasTarget;
}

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
      ? ctx.workspaces.slice(0, 40).map(
          (w) =>
            `  - id: "${w.id}" | name: "${w.name}" | folder: "${w.folder || 'Assorted Workspaces'}" | mode: "${
              w.mode || 'full'
            }" | starred: ${Boolean(w.starred)} | closed: ${Boolean(w.isClosed)} | desc: "${(
              w.description || ''
            ).slice(0, 80)}"`
        )
      : ['  (no workspaces)'];

  const folderLines =
    ctx.folders.length > 0 ? ctx.folders.map((f) => `"${f}"`).join(', ') : '(none)';

  return [
    '[LIVE AETHER APP SNAPSHOT — Use EXACT IDs below when updating or deleting existing items]:',
    `Tasks (${ctx.tasks.length}):`,
    ...tasksLines,
    `Weekly Timetable Slots (${ctx.timetableSlots.length}):`,
    ...slotLines,
    `Dashboard Blocks (${ctx.dashboardCards.length}):`,
    ...cardLines,
    `Workspaces (${ctx.workspaces.length}):`,
    ...wsLines,
    `Library Folders (${ctx.folders.length}): ${folderLines}`,
  ].join('\n');
}

export const ECLIPSE_LIVE_WORKSPACE_ACTIONS_PROTOCOL = `[ECLIPSE LIVE WORKSPACE, DASHBOARD & SCHEDULE ACTION PROTOCOL]:
You can inspect the user's live Tasks, Weekly Timetable Slots, Dashboard Blocks, Workspaces, and Library Folders from the snapshot above, AND propose real changes for them.

CRITICAL SAFETY & CONFIRMATION RULE:
- NEVER claim changes have already been saved to the app. Every change below renders an interactive Confirmation Card that the user must approve before it is saved!
- In your conversational text, briefly explain the proposed changes and invite the user to click **Confirm & Save** on the confirmation card(s) below.
- Emit ONE \`[[ECLIPSE_ACTION]]...[[/ECLIPSE_ACTION]]\` block containing valid JSON per distinct action you propose.
- When updating or deleting an existing item, ALWAYS include its exact \`id\` from the Live Snapshot above (for folders, use exact \`folderPath\` or \`oldName\`).

Supported \`type\` values and exact JSON schemas:
1. \`create_task\`:
   { "type": "create_task", "title": "Add Task: ...", "summary": "...", "details": ["..."], "payload": { "title": string, "category": string, "priority": "low"|"medium"|"high", "dueAt": string|null, "highlighted": boolean, "repeatDays": ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"], "repeatTimes": { "Mon": "09:00" } } }
   Note: If \`repeatDays\` is provided, approving this task automatically syncs corresponding Weekly Timetable slots!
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
8. \`update_dashboard_card\`:
   { "type": "update_dashboard_card", "title": "Update Dashboard Block: ...", "summary": "...", "details": ["..."], "payload": { "cardId": string, "updates": { "title"?: string, "colSpan"?: number, "widthPct"?: number, "height"?: number, "pinned"?: boolean } } }
9. \`delete_dashboard_card\`:
   { "type": "delete_dashboard_card", "title": "Remove Dashboard Block: ...", "summary": "...", "details": ["..."], "payload": { "cardId": string } }
10. \`create_workspace\`:
   { "type": "create_workspace", "title": "Create Workspace: ...", "summary": "...", "details": ["..."], "payload": { "name": string, "description"?: string, "folder"?: string, "mode"?: "full"|"onenote-only", "starred"?: boolean, "openNow"?: boolean } }
11. \`update_workspace\`:
   { "type": "update_workspace", "title": "Update Workspace: ...", "summary": "...", "details": ["..."], "payload": { "workspaceId": string, "updates": { "name"?: string, "description"?: string, "folder"?: string, "starred"?: boolean, "color"?: string, "isClosed"?: boolean } } }
12. \`create_folder\`:
   { "type": "create_folder", "title": "Create Folder: ...", "summary": "...", "details": ["..."], "payload": { "name": string, "parentFolder"?: string } }
13. \`update_folder\`:
   { "type": "update_folder", "title": "Update Folder: ...", "summary": "...", "details": ["..."], "payload": { "oldFolderPath": string, "newLeafName": string, "newParentPath"?: string } }

Never emit fake or placeholder IDs for existing updates/deletes; only propose actions you intend the user to confirm. Keep JSON strictly valid inside each \`[[ECLIPSE_ACTION]] ... [[/ECLIPSE_ACTION]]\` block.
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
