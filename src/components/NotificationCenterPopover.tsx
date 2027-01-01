import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  Circle,
  Clock,
  GraduationCap,
  Layers,
  Sparkles,
  Trash2,
  AlertTriangle,
  X,
  MousePointerClick,
  ArrowRight,
  TrendingUp,
  History,
  ChevronDown,
  Maximize2,
  Minimize2,
  Gauge,
  ShieldCheck,
  Kanban,
  ArrowRightCircle,
  AlarmClock,
  Timer,
  BellRing,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  NOTIFICATION_PERMISSION_CHANGE_EVENT,
  NOTIFICATION_PREFS_CHANGE_EVENT,
  NotificationPrefs,
  getNotificationPrefs,
  getSystemNotificationPermission,
  requestSystemNotificationPermission,
  saveNotificationPrefs,
  sendSystemNotification,
} from '../utils/systemNotifications';
import { EclipseMoonIcon } from './EclipseMoonIcon';
import { useEclipseCycle } from '../utils/eclipseCycles';
import {
  BoardState,
  CalendarEventEntry,
  ColorPalette,
  ExamScheduleEntry,
  TaskItem,
  TimetableSlot,
} from '../types';
import { resolveBoardCompletionTarget } from '../utils/boardState';
import { getBlurTransitionTimings, useBlurTransitionSpeed } from '../utils/blurTransitionSpeed';
import {
  TIMETABLE_PAUSE_EVENT,
  TIMETABLE_PAUSE_STORAGE_KEY,
  addDaysToLocalDateKey,
  evaluateCalendarEventStatus,
  evaluateExamScheduleStatus,
  evaluateTimetableSlotStatus,
  formatRelativeMinutesLabel,
  getStoredTimetablePauseState,
  getWeekdayShort,
  isTaskActiveForNotifications,
  isTimetablePausedForDay,
  parseLocalDateKey,
  parseTimeTokenToMinutes,
  toLocalDateKey,
} from '../utils/scheduleStatus';
import { useChatSmoothScroll } from '../hooks/useSmoothScroll';

export type NotificationTab = 'general' | 'timetable' | 'exams' | 'tasks' | 'board';

export interface AppNotificationItem {
  id: string;
  tab?: NotificationTab;
  kind: 'task' | 'exam' | 'calendar' | 'planner' | 'source' | 'activity' | 'feature' | 'timetable' | 'reminder' | 'board' | 'alarm' | 'timer';
  iconKind?: 'low-end' | 'encrypted-aet' | 'monthly-recap';
  title: string;
  subtitle: string;
  timeLabel?: string;
  urgent?: boolean;
  isLive?: boolean;
  highlightMode?: 'highlighted' | 'normal';
  badge?: string;
  featured?: boolean;
  taskId?: string;
  boardItemId?: string;
  ctaLabel?: string;
  onCtaClick?: () => void;
  secondaryCtaLabel?: string;
  onSecondaryCtaClick?: () => void;
  onAction?: () => void;
}

export interface NotificationScheduleFeed {
  dailyStudySeconds: Record<string, number>;
  timetableSlots: TimetableSlot[];
  calendarEvents?: CalendarEventEntry[];
  examSchedules: ExamScheduleEntry[];
  tasks: TaskItem[];
  boardState?: BoardState;
  onToggleTask?: (taskId: string) => void;
  onAdvanceBoardItem?: (itemId: string) => void;
  onJumpToDashboard?: () => void;
  onJumpToAnalytics?: () => void;
}

interface NotificationCenterPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  notifications: AppNotificationItem[];
  scheduleFeed?: NotificationScheduleFeed;
  readIds: Set<string>;
  dismissedIds: Set<string>;
  onMarkRead: (id: string) => void;
  onMarkAllRead: (ids?: string[]) => void;
  onDismiss: (id: string) => void;
  onClearAll: (ids?: string[]) => void;
  activePalette: ColorPalette;
  darkMode: boolean;
  smoothScroll?: boolean;
}

interface ChangelogEntry {
  id: string;
  tag: string;
  title: string;
  summary: string;
  changes?: string[];
  dateLabel: string;
}

const APP_CHANGELOGS: ChangelogEntry[] = [
  {
    id: 'chg-jan01-v280-quiz-fib-50q-inline-eclipse',
    tag: 'v2.80 Update',
    title: 'Quiz Rename, Fill in the Blank Mode, 50-Question Scale & Floating Horizontal Eclipse Dock',
    summary:
      'Update (v2.80): renames Source FAQ to Quiz, adds Fill in the Blank recall questions, scales Quiz size presets up to 50 questions with multi-batch generation, and opens Ask Eclipse inside a horizontal floating liquid-glass block directly below your Quiz without closing it.',
    changes: [
      'Renamed to Quiz & Added Fill in the Blank: Source FAQ is now Quiz across Studio Generators and Saved Creations, introducing an 8th interactive Fill in the Blank question type',
      'Incremental Sizes up to 50 Questions: Expanded size presets (3, 5, 8, 12, 15, 20, 25, 30, 40, 50) backed by automatic multi-batch generation',
      'Floating Horizontal Eclipse Below Quiz: Ask Eclipse animates in directly underneath the active Quiz modal with live topic sync, Hint/Step-by-Step triggers, and zero modal closing',
    ],
    dateLabel: 'Jan 1, 2027',
  },
  {
    id: 'chg-jan01-v279-mindmap-diagram-ide-launch',
    tag: 'v2.79 Major Update',
    title: 'Roadmap vs Revision Mindmaps, Crossing-Free Connectors & Open IDE Rename Focus',
    summary:
      'Major Update (v2.79): adds a Mindmap style chooser (Topic Roadmap vs. abstracted Concept Revision Mindmap covering every topic in brief balanced phrases/sentences), reworks Diagram connectors with staggered multi-port lanes & Card/Box defaults, restores non-wrapping toolbars with OLED Exit contrast & hold-drag multi-select, and opens Creator Studio Open IDE with a single zero-ghost renameable file plus untitled (index).(ext) skip fallback.',
    changes: [
      'Mindmap Style Chooser: Pick Roadmap of Topics or Concept Revision Mindmap covering every single topic evenly with crisp phrases and concise sentences in a map-only view',
      'Crossing-Free Connectors & Fullscreen-Parity Viewing: Multi-port staggered lanes, Card/Box defaults, zero-scrollbar non-fullscreen modal with right-click hold-and-drag pan & scroll-to-zoom, hold-left-click marquee selection, pinned Exit, and OLED-readable contrast',
      'Open IDE Instant Focus & Zero-Ghost Rename: Single root file on Creator Studio launch, immediate focus on blank inline rename for every new file/folder, and untitled (index).(last_lang_ext) naming when skipped',
    ],
    dateLabel: 'Jan 1, 2027',
  },
  {
    id: 'chg-dec31-v278-open-ide-alerts-board-notif',
    tag: 'v2.78 Update',
    title: 'Standalone Liquid Glass Open IDE, Native Alerts & Board Notification Previews',
    summary:
      'Update (v2.78): turns Open IDE into a standalone Creator Studio Liquid Glass workspace with New Folder, external file drop import, internal drag-and-drop rearrangement, and animated right-click Download menus; adds Board card previews in Notification Center; sends native notifications for Timers, Reminders, Alarms & Timetable classes; and refines mobile Eclipse layout.',
    changes: [
      'Standalone Liquid Glass Open IDE: Removed cross-sync, added Folder button beside File, drag-and-drop file import, internal tree drag reordering, and spring-animated right-click Explorer menu with Download',
      'Notification Menu & Native Alerts: Added live Board card preview alongside Tasks and native notifications for timer completions, alarms, reminders, and Timetable tasks',
      'Mobile Layout & Eclipse Access: Kept mobile clean of desktop selection chrome with Eclipse permanently accessible',
    ],
    dateLabel: 'Dec 31, 2026',
  },
  {
    id: 'chg-dec31-v277-new-year-eclipse-perf-glow',
    tag: 'v2.77 Update',
    title: '15s Eclipse New Year, Studio Weightage (15p/30p/55p), QnA Ask Eclipse & Source Links',
    summary:
      'Update (v2.77): choose Basic (~15p), Concept (~30p), or Understanding (~55p) depth when generating Essential Notes & Briefing Docs, cancel active runs with Stop controls, fixes QnA generation with an Ask Eclipse button, makes agent source tags clickable to open documents directly, adds standalone /privacy.html, /terms.html & downloadable logos, rings in January 1 with a 15-second Eclipse show, and polishes Eclipse & Workspaces Studio motion.',
    changes: [
      'Content Weightage Depth Selector: Choose Basic (~15 pages, ±5 SD), Concept (~30 pages), or Understanding (~55 pages, multi-paragraph & step-by-step worked examples) for Essential Notes and Briefing Docs',
      'Studio Generator Stop Controls, QnA Fix & Ask Eclipse: Cancel active synthesis or FAQ runs cleanly, generate full QnA sets reliably, and tap Ask Eclipse per question to open Eclipse directly',
      'Clickable Tagged Source Links: Clicking cited source tags or chips across Eclipse, Gemini Workspace, and Aether Studio opens the referenced document immediately',
      '15-Second Eclipse New Year, Standalone Legal Pages & Logo Downloads: Jan 1 & 12:00 AM celebration choreography, /privacy.html & /terms.html routes, .SVG/.PNG logo downloads in Settings, lag-free Eclipse transitions, and continuous stationary cursor glow in Workspaces Studio',
    ],
    dateLabel: 'Dec 31, 2026',
  },
  {
    id: 'chg-dec30-v276-source-faq-lab-vscode-terminal',
    tag: 'v2.76 Major Update',
    title: 'Interactive Source FAQ Lab, 12-Test Coding IDE & VS Code PTY Terminal',
    summary:
      'Major Update (v2.76): introduces the reworked Source FAQ Lab popup with MCQ/MSQ/T/F/A&R/QnA/Case Study & Coding Challenges (configurable size + 12 hidden tests + optimal reveal) alongside VS Code 4-space indentation, auto-closing brackets/tags, and a real inline streaming PTY Terminal fixing sandbox 502/404 errors.',
    changes: [
      'Source FAQ Interactive Lab: Liquid-glass popup configurator with 7 question formats (MCQ, MSQ, T/F, Assertion & Reason, QnA, Case Study, Coding), custom FAQ size (1–20), hard/vast + easy coverage, zero duplicate/off-topic prompts, and answer reveal drawers',
      'Coding Questions & 12 Hidden Test Cases: Problem spec, Operations, Sample Tests, Open VS Code IDE, compiled-once checking against 12 hidden sample test cases, and Optimal Solution reveal with IDE loading',
      'VS Code Code Block Authoring: 4-space Tab indent, Shift+Tab block outdent, and language-aware (), [], {}, "", \'\', """, #include <>, and HTML tag auto-completion',
      'Real VS Code Inline Terminal & Live PTY Sandbox: Local container execution for C, C++, Python 3, SQLite 3, Bash, and Node.js with true inline stdin/stdout streaming and zero 502/404 sandbox errors',
    ],
    dateLabel: 'Dec 30, 2026',
  },
  {
    id: 'chg-dec30-v275-pro-trial-pdf-eclipse-generator-polish',
    tag: 'v2.75 Update',
    title: 'Pro-Tier Essential Notes Failover, Clean Generator Cards & Eclipse Launch Fix',
    summary:
      'Update (v2.75): resolves Essential Notes synthesis timeouts on Pro Trial keys with automatic best-available Gemini model failover, makes Reference PDF covers overflow-free, removes Notes/PDF Book/Time tags from Studio Generator cards, and fixes the Eclipse Agent chatbox launch glitch.',
    changes: [
      'Best-Available Pro-Tier Model Failover: Automatically selects the strongest responsive Gemini model available for your key tier during Essential Notes synthesis and recovers seamlessly from quota limits or timeouts',
      'Clean Overflow-Free Reference Covers: Simplified PDF starting cover metadata and added dynamic title scaling/clamping so long titles never overflow',
      'Streamlined Studio Generator Grid: Removed the Notes, PDF Book, and Time corner tags on Essential Notes, Briefing Doc, and Study Guide cards in Aether Studio',
      'Eclipse Launch Stability Fix: Scoped layout containment strictly to live view-mode resizes so opening Eclipse animates cleanly without chatbox glitches',
    ],
    dateLabel: 'Dec 30, 2026',
  },
  {
    id: 'chg-dec29-v274-studio-pdf-note-synthesis',
    tag: 'v2.74 Major Update',
    title: 'Multi-Source Note Synthesis, NotebookLM PDF Engine & Studio Generator Rework',
    summary:
      'Major Update (v2.74): introduces deduplicated multi-source Essential Notes synthesis across all 3 AIs with automated Aether-Note Section/Page creation, NotebookLM Reference PDF exports, two-part Studio Generators with Saved Studio Creations, time-budgeted Study Guides, paused Audio Overview (In Dev), and Library folder nesting.',
    changes: [
      'Multi-Source Essential Notes Algorithm: Scans active sources fairly, keeps clear textbook definitions, expands abstracted concepts, deduplicates overlapping points into Markdown, and can auto-create Aether-Note Sections & Pages',
      'NotebookLM-Grade Vector PDFs: Generates Reference Book PDFs with dual-stripe cover pages, 2-pass Table of Contents, running headers/footers, bordered zebra tables, shaded callouts, and code frames',
      'Two-Part Studio Generator & Saved Creations: Compact generators above paired with a per-workspace Saved Studio Creations shelf below; Audio Overview paused as In Dev',
      'All-Topics Study Guides & Exhaustive Briefing Docs: Maps every topic and subtopic with study time estimates and auto-compiles Briefing Doc Reference PDFs',
    ],
    dateLabel: 'Dec 29, 2026',
  },
  {
    id: 'chg-dec29-v273-mobile-cod-clock-smooth-eclipse',
    tag: 'v2.73 Update',
    title: 'Silky Aether-Note Spring Glides, COD Clock Telemetry & Mobile Vertical Studio',
    summary:
      'Update (v2.73): removes Aether-Note dock transition jitter via synchronous pre-paint spring interpolation, restores crisp GPU springs for Eclipse open/close, keeps the bottom message locked on resize, redesigns Clock Hub in full-height COD HUD style, and boosts mobile container fonts +15%.',
    dateLabel: 'Dec 29, 2026',
  },
  {
    id: 'chg-dec29-v272-clock-board-polish-fix',
    tag: 'v2.72 Minor Fix',
    title: '12hr Timer Dial, Percentage & Loop Clocks, Drag-Reorder Board Categories',
    summary:
      'Minor Fix (v2.72): extends the Eclipse radial Timer dial to 12 hours, calculates countdown progress by remaining percentage, loops Stopwatch clockwise fills every minute, adds horizontal Board category drag-reordering & delete, and removes the extra launcher utility button.',
    dateLabel: 'Dec 29, 2026',
  },
  {
    id: 'chg-dec28-v271-board-clock-reminders-popup-fix',
    tag: 'v2.71 Update',
    title: 'Board & Dashboard Presets, Clock-Integrated Reminders & Popup Animation Fixes',
    summary:
      'Bug Fixes & Content Addition Enhancement (v2.71): adds Board Dashboard & category presets, Eclipse Task-to-Board controls, Clock-integrated vertical Reminders (removing the header Bell), and fixes minimized popup stretching with smooth inner retract animations.',
    changes: [
      'Dashboard & Board Presets: Added Kanban Command & Sprint Flow Board Dashboard presets, plus Agile Sprint and Priority Horizon category presets inside the Board header with smart item preservation',
      'Eclipse Board & Task Moving: Eclipse can now manage Board categories/cards and transfer tasks cleanly from the Tasks card into your Board columns',
      'Vertical Clock Reminders: Removed the standalone Bell button from the Eclipse header and integrated a Reminders card into Clock Studio alongside Timer, Stopwatch & Alarm stacked vertically top-to-bottom',
      'Fixed Minimized Popup Stretch & Retract Animations: Eliminated the minimized Eclipse launcher stretching bug on popup close and animated all inner popup contents smoothly as the bubble retracts (preserving timed visibility rules)',
    ],
    dateLabel: 'Dec 28, 2026',
  },
  {
    id: 'chg-dec28-v269-eclipse-clock-studio-reminders',
    tag: 'v2.69 Update',
    title: 'Eclipse Clock Studio, Circular Moon Timer Dial & Concise App-Side Reminders',
    summary:
      'Update v2.69 adds a Clock button beside the voice waveform icon opening a blur-animated Clock Studio (real-time timezone readout + Timer, Stopwatch & Alarm cards), a minimized circular Moon clock popup with smart 3s/pinned auto-collapse & automated progress alerts, and fixed concise reminders.',
    changes: [
      'Eclipse Clock Studio: Tap the new Clock button left of the waveform mic to blur-morph the chat pane into a glowing local-timezone real-time clock with responsive Timer, Stopwatch & Alarm cards across all view modes',
      'Circular Moon Timer Popup: Minimized timers render a ticking circular dial over a dim palette-colored Moon that grows as time elapses — small timers (≤3m) stay pinned continuously while longer timers use the 3s fallback, emit non-AI milestone popups, and pop back up below 60s',
      'Fixed Reminders & Concise Replies: Main app code handles timer, alarm, and reminder parsing directly (even offline), improving reminder reliability and trimming verbose AI replies down to crisp "<activity> set for <time>" confirmations',
    ],
    dateLabel: 'Dec 28, 2026',
  },
  {
    id: 'chg-dec28-v268-board-reminders-glimpse',
    tag: 'v2.68 Update',
    title: 'Kanban Board Card, Eclipse Timed Reminders & 3s Auto-Dismiss Glimpse Bubble',
    summary:
      'Update v2.68 introduces the Trello & Notion-inspired Board card on Dashboard with color-coded categories and progressive stage advancement, alongside Eclipse timed reminders and a 3-second auto-dismissing minimized reply glimpse bubble.',
    changes: [
      'New Dashboard Board Card: Create, rename, reorder, and color-code Kanban categories (defaulting to To-Do, In Progress, Done) with smooth spring animations and category header glow styling',
      'Progressive Stage Advancement: Click Done on any Board task card to advance it seamlessly to the next stage (e.g., To-Do → In Progress → Done) or drag cards across columns, with inline checklists and quick card colors',
      'Eclipse Timed Reminders: Ask Eclipse to set reminders in natural language (e.g., in 15m or at 6 PM) and receive timed inside-widget and due alert notifications with quick snooze or mark-done actions',
      'Eclipse Minimized Popup Glimpse (3s Auto-Dismiss): New Eclipse replies and due reminders surface in a sleek expanding glimpse bubble on the launcher and automatically collapse after 3 seconds',
    ],
    dateLabel: 'Dec 28, 2026',
  },
  {
    id: 'chg-dec28-v265-minor-camera-pdf-analytics',
    tag: 'v2.65 Minor Update',
    title: 'Mobile Camera Multi-Photo Attach, Gemini Image-to-PDF & Most Used Workspace Analytics',
    summary:
      'Minor update v2.65 adds a mobile Camera capture option when attaching files for multi-photo uploads, multi-image PDF generation inside Gemini Studio, Most Used Workspace Type analytics, and quiet sidebar window switching.',
    changes: [
      'Mobile + Attach now surfaces a Camera option (plus a + Photo tray shortcut) to click and queue multiple photos across Gemini Studio, Aether Studio, and Eclipse',
      'Gemini Studio compiles attached or recent photos into real multi-page downloadable PDFs via prompt or the 1-tap Make PDF tray action',
      'Analytics KPI strip now highlights Most Used Workspace (Aether-Note, Aether Studio, or Gemini Studio) instead of Audit Records while keeping the Audit Ledger intact',
      'Switching workspace windows via the edge sidebars no longer triggers the floating top header popup bar',
    ],
    dateLabel: 'Dec 28, 2026',
  },
  {
    id: 'chg-dec28-v263-notifications-gestures-eclipse',
    tag: 'v2.63 Update',
    title: 'Today/Tomorrow Schedule Notifications, Middle-Screen Gestures, Eclipse Glow & Gemini Float',
    summary:
      'Moved Aether to v2.63 with focused Today-highlighted & Tomorrow-normal Timetable and Calendar notifications, middle-screen mobile & back swipe gestures, restored Eclipse GPU hover glow, custom theme cursor color sync, a floating Gemini conversation sidebar, and reliable Aether-Note + bar insertion.',
    changes: [
      'Timetable & Calendar notifications now show strictly Today (highlighted with live/accent emphasis) and Tomorrow (calm normal styling) while automatically filtering out further-week days and elapsed items',
      'Expanded mobile workspace gestures into the middle screen area with reliable back-gesture support alongside header pull-down Eclipse and horizontal mode swiping',
      'Restored smooth pointer-tracked GPU hover glow in Eclipse without scroll lag and fixed Custom Theme cursor color customization',
      'Floated the Gemini Workspace conversation sidebar to match the floating workspace header and fixed intermittent + block insertion bar visibility in Aether-Note',
    ],
    dateLabel: 'Dec 28, 2026',
  },
  {
    id: 'chg-dec27-v253-major-mobile-eclipse-reload',
    tag: 'Major Update',
    title: 'Mobile Eclipse Comeback, Unified Workspace Headers & Reload Blank-Screen Fix',
    summary:
      'Pull down the top workspace header inside mobile workspaces to pop up Eclipse (with an on-screen mobile tutorial), enjoy right-aligned mode continuity across all 3 mobile headers, and reload reliably without empty screens.',
    changes: [
      'Pull-down top workspace header gesture pops open Eclipse across Aether Note, Aether Studio, and Gemini Workspace with an animated guide step and on-screen pull hint',
      'Right-aligned the workspace mode switcher container across all mobile workspace headers for continuity while keeping desktop bars untouched',
      'Decluttered mobile headers: moved Read & Search beside the sidebar dropdown and removed New Page & section strip in Aether Note; moved Sources & Studio near workspace name in Aether Studio; removed New Chat icon in Gemini Workspace',
      'Fixed page-reload empty screen bug by disabling stale dev SW navigation caching, filtering asset fallbacks, and adding preload retry + root recovery boundaries',
    ],
    dateLabel: 'Dec 27, 2026',
  },
  {
    id: 'chg-dec27-v252-major-ui-swipe-bars-chatboxes',
    tag: 'Major UI',
    title: 'Swipe Mode Switching (Mobile + Pen/Touch), Compact Workspace Bars & Chatboxes',
    summary:
      'Replaced mobile workspace back/close buttons with sleek horizontal swipe switching & swipe-up return (also enabled on tablets/desktops with touch or drawing pens), unified compact Aether-Note-style workspace top bars, scaled down chatboxes, and decluttered redundant view copy.',
    changes: [
      'Horizontal swipe-toggle between Gemini Workspace, Aether Studio, and Aether Note with edge-swipe animation, bottom swipe-up return gesture, and an animated first-use narrative gesture guide',
      'Enabled workspace touch and bottom-up gestures automatically on tablet/desktop whenever touchscreens or drawing pens are detected (while ignoring mouse pointers)',
      'Unified compact Aether-Note-style workspace top bars across all studio windows and scaled down chatboxes in Gemini Workspace, Aether Studio, and Eclipse with abstracted desktop placeholders',
      'Removed redundant view subtitles in Calendar, Matrix, Library, Analytics, and Workspaces Studio, and hid the mobile Online/Offline pill except during connectivity changes',
    ],
    dateLabel: 'Dec 27, 2026',
  },
  {
    id: 'chg-dec27-v252-ai-card-content-orphan-fix',
    tag: 'AI & Fixes',
    title: 'Eclipse Dashboard Card Content Preservation & Clean Card Deletion',
    summary:
      'Fixed Eclipse-created Dashboard cards dropping transcribed or generated content, added direct Eclipse content updates inside cards, removed forced isolated silos on primary cards, and wiped orphaned card data cleanly on delete.',
    changes: [
      'Fixed Eclipse Dashboard card creation losing transcribed lists or notes (such as image-to-scratchpad additions) and added content extraction fallback when model details or reply text carry the items',
      'Added Eclipse update support to populate or append scratchpad tabs inside existing Dashboard blocks and prioritize editing pre-existing cards over creating duplicates',
      'Preserved past actions and attachments in Eclipse conversation history, separated system protocols from user prompts to prevent hallucinations, and removed empty JSON code blocks from replies',
      'Stopped forcing primary Eclipse/Dashboard blocks into isolated factory containers; deleting any primary card now cleanly clears its stored items and settings so re-adding creates a clean card',
    ],
    dateLabel: 'Dec 27, 2026',
  },
  {
    id: 'chg-dec27-v251-calendar-split-ui',
    tag: 'UI Update',
    title: 'Calendar Split Vertical Expansion & Tile Proportions',
    summary:
      'Expanded the Calendar month grid in both side-by-side split modes so it fills available vertical space cleanly without awkward empty margins.',
    changes: [
      'Month grid rows expand evenly using responsive grid tracks in Calendar Left & Calendar Right modes',
      'Aligned the month header horizontally with the Agenda panel and scaled day numerals and event dots proportionally',
      'Cleared stale pixel height locks when switching between split and stacked views (+2 minor layout fixes)',
    ],
    dateLabel: 'Dec 27, 2026',
  },
  {
    id: 'chg-dec27-v251-mobile-lowend-dashboard-scroll',
    tag: 'UI Update',
    title: 'Mobile Metaverse Resize Gate & Smooth Low-End Dashboard Scroll',
    summary:
      'Prevented accidental touch resizing on mobile Dashboard cards until Metaverse is active and restored fluid scrolling across Low-End Mode and touchscreens.',
    changes: [
      'Disabled corner and bottom-edge resizing on mobile normal view; exposed Metaverse toggle in the mobile toolbar',
      'Added a zero-RAF wheel momentum pass-through and scroll-chaining fix for Dashboard cards in Low-End Mode',
      'Added vertical touch-panning support across idle reorder rows and Metaverse backdrops (+4 minor scroll fixes)',
    ],
    dateLabel: 'Dec 27, 2026',
  },
  {
    id: 'chg-dec26-v250-eclipse-autoconfirm-patch',
    tag: 'Minor Patch',
    title: 'Eclipse Auto-Confirm Mode & Intention Detection',
    summary:
      'Added an Auto-Confirm Eclipse Prompts setting alongside same-prompt and follow-up intention reading so actions execute hands-free when requested.',
    changes: [
      'Added Auto-Confirm Eclipse Prompts switch inside Settings -> Gemini Model & API',
      'Auto-applies same-turn requests like "just do it", "without asking", or "auto confirm"',
      'Handles follow-ups ("confirm all", "apply all", "yes do it") on pending action cards immediately',
      'Shows clear Auto-Applied badges on executed cards and normalizes response wording',
    ],
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec26-v250-recap-moon-aet-patch',
    tag: 'Minor Patch',
    title: 'Recap Anti-Replay Fix, Minimal Moon Tooltip & Changelog Hardening',
    summary:
      'Stopped Monthly Recap from replaying on exit, trimmed the header Moon hover text to Online / Offline, and sanitized secure .aet references.',
    changes: [
      'Stabilized MonthlyRecapModal open/close callbacks so parent ticks never re-run the reveal sequence',
      'Added one-shot per-month session guard and newbie activity gate so brand-new accounts never see empty Wrapped popups or alerts',
      'Removed the redundant Daily Rhythm Peak block from the Wrapped equalizer header',
      'Simplified the connectivity Moon hover tooltip cleanly to Online or Offline',
      'Added glowing emerald-green Moon styling automatically on Saturdays and Sundays',
      'Preserved static background ambient glows and Dots/Topographic texture customizations inside Low-End Mode with translucent tinted cards',
      'Standardized archive copy to secure encrypted .aet across docs and settings',
    ],
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec26-v249-minor-features-fixes',
    tag: 'Fixes & Features',
    title: 'Dashboard AI Sort, Icon Toolbar, Eclipse Prompt Fix & Theme Morph',
    summary:
      'Minor bug fixes, feature additions, and UI revisions across Dashboard layout controls, Recap consistency placement, Theme switching, and Eclipse action reliability.',
    changes: [
      'Added context-aware Dashboard AI Sort with automatic 12-column row packing & offline heuristic fallback',
      'Reordered Dashboard controls to Lock -> AI Sort -> Presets -> Metaverse with animated icon-only tooltips',
      'Moved Consistency below Focus Logged and smoothed Monthly Recap modal exit transitions',
      'Restored optical 0px -> 32px -> 0px Dark/Light mode transition veil and fixed Light button hover ink',
      'Fixed missing Eclipse Confirm & Apply cards on casual follow-ups via tightened parser & fallback recovery',
    ],
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec26-v248-metaverse-boot-titles',
    tag: 'UX & UI',
    title: 'Smooth Metaverse Spatial Transition, Zero Boot Flicker & Short Names',
    summary:
      'Entering and exiting Metaverse Edit now animates smoothly between packed bento positions and elevated spatial depth while authenticated Dashboard loads skip boot flashes.',
    changes: [
      'Synced spatial transform coordinates and animated horizon perspective grid on Metaverse enter/exit',
      'Bypassed pre-paint boot loader when hydrating straight into an authenticated Dashboard',
      'Shortened card titles cleanly to Matrix, Tasks, Planner, Syllabus, Exams, Timetable, Timeline, Scratchpad, Calendar',
      'Prevented accidental edge resize capture when initiating full-card drags',
    ],
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec26-v247-lowend-compact-eclipse-toggle',
    tag: 'Perf',
    title: 'Fluid Low-End Optimization, Compact Settings & Eclipse Master Switch',
    summary:
      'Replaced choppy Low-End transitions with GPU-composited micro-glides, cut redundant background layer paints, compacted Settings top cards, and added a toggle to hide Eclipse.',
    changes: [
      'Added CSS scroll layout containment across dense dashboard cards in Low-End Mode',
      'Removed stuck resting blur filters that broke Chromium live glass refraction on nested panels',
      'Compacted Appearance, Low-End Mode, Storage, and Eclipse Tips rows in Settings',
    ],
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec26-v246-live-moon-celestial-morph',
    tag: 'Moonlight',
    title: 'Live Lunar Cycle Updates, Coronal Connectivity Morph & Clean Icon',
    summary:
      'Moon phases and daily lunar sizes refresh live across midnight ticks, tab focus changes, and connectivity flips without page reloads.',
    changes: [
      'Added expanding corona shockwave, astrolabe halo, and diamond glint during online/offline flips',
      'Removed green circular status dot badge from Eclipse launcher and header emblem',
      'Synced live midnight tick and visibility listeners for automatic phase progression',
    ],
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec26-v245-wrapped-presets-offline-fixes',
    tag: 'Major',
    title: 'Eclipse Wrapped Recap, Dashboard Presets, 20s Tips & Offline Cold Init',
    summary:
      'Added single-page Monthly Recap revealed by a multi-stage totality Moon animation, 5 Dashboard Layout Presets, optional 20s Eclipse tips, instant offline onboarding, and critical sync fixes.',
    changes: [
      'Built Analytics & last-5-days Wrapped recap modal with Skip Reveal and Replay controls',
      'Added 5 curated 12-column Bento layout presets inside Dashboard Add/Presets menu',
      'Filtered deleted tasks out of Notification Center and kept Eclipse-created cards empty',
      'Fixed deleted or replaced repeating timetable blocks resurrecting during startup sync',
      'Enabled zero-internet cold boot directly into Guest Workspace without Firestore stalls',
    ],
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec26-v244-moonlight',
    tag: 'Moonlight',
    title: 'Moonlight — Header Connectivity Moon, Daily Sizes & Festival Moons',
    summary:
      'Placed an icon-only connectivity Moon beside the header anchor across every view alongside automatic daily Moon size progression and festival colorways.',
    changes: [
      'Full Moon online and crescent Moon offline across Dashboard, Library, Analytics, Settings & Workspaces',
      'Header bar pops down smoothly during connectivity transitions to highlight the lunar morph',
      'Automatic daily Moon cycle progression rendered in Cormorant Garamond italic serif',
      'Added red Lunar New Year weeks and golden-yellow New Year (Dec 31–Jan 3) Moon themes',
      'Removed redundant Dashboard subtitle captions for a cleaner command center header',
    ],
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec25-v243-pwa-offline-sync-guards',
    tag: 'PWA',
    title: 'Offline-First PWA, IndexedDB Auto-Sync & AI/Cloud Offline Guards',
    summary:
      'Added standalone offline PWA support with IndexedDB workspace mirrors, queued offline mutations that auto-reconcile on reconnect, and clean offline disabled states.',
    changes: [
      'Configured pitch-black #000000 standalone manifest and automatic precaching service worker',
      'Added in-app PWA Install trigger inside Settings -> Session',
      'Guarded AI/RAG chat, photo schedule scanners, and Google Calendar sync with offline tooltips',
    ],
    dateLabel: 'Dec 25, 2026',
  },
  {
    id: 'chg-dec25-v242-boot-loader-gfx-drag-blur',
    tag: 'Perf',
    title: 'Theme-Matched Boot Loader, Graphics Card & Lighter Note Drag Blur',
    summary:
      'Matched startup boot animation immediately to saved Dark/Light palettes, streamlined Graphics controls, and lightened frosted drag blur in Aether-Note.',
    changes: [
      'Rendered zero-flash theme CSS variables before initial React mount',
      'Reduced drag card backdrop blur weight for steadier 120Hz block dragging',
      'Abstracted Low-End Mode and GPU toggles into a scannable one-glance Settings row',
    ],
    dateLabel: 'Dec 25, 2026',
  },
  {
    id: 'chg-dec25-v241-nasa-pc-fps-minimal-eclipse-header',
    tag: 'Release',
    title: 'NASA PC GPU Prompt, Low-End Overhaul, FPS Overlay & Minimal Eclipse',
    summary:
      'Added first-launch GPU check prompt, deep Low-End WebGL/listener optimizations, toggleable FPS telemetry overlay, and top-header workspace showcase reveals.',
    changes: [
      'Detached spotlight pointer listeners and throttled WebGL polygon meshes in Low-End Mode',
      'Unmounted dormant offscreen tabs cleanly to reclaim GPU texture memory',
      'Added zero-rerender FPS & frame-time overlay toggle inside Settings -> General',
      'Animated desktop top header glide-down showcase on workspace and studio window switches',
    ],
    dateLabel: 'Dec 25, 2026',
  },
  {
    id: 'chg-dec25-v240-hw-flicker-shortcuts-glow-archive',
    tag: 'Release',
    title: 'Native Secure .aet Archives, Auto Low-End & Studio Keyboard Nav',
    summary:
      'All full backups, Library folders, workspaces, and asset exports now bundle into compact, secure encrypted .aet archives (with legacy .json import compatibility).',
    changes: [
      'Added optional custom passphrase locking on full and workspace .aet exports',
      'Added hardware auto-detection on first launch for Low-End Mode without overriding user choice',
      'Added Alt+1..i and Alt+Arrow Workspaces Studio navigation with live border glow tracking',
      'Rebound outside-workspace Alt+3 to Analytics and Alt+4 to Settings',
      'Added Disable Source Archiving toggle with clear local storage usage warnings',
    ],
    dateLabel: 'Dec 25, 2026',
  },
  {
    id: 'chg-dec25-hold-esc-eclipse-moon-navigation',
    tag: 'Release',
    title: 'Hold-Esc Exit Timer, Moon Eclipse Icon, Full-App Copilot & Alt+/ / Alt+K',
    summary:
      'Added a circular progress timer HUD when holding Esc inside an active workspace to exit cleanly; designed a custom solar-lunar Eclipse icon across Eclipse and Settings; removed the noisy source-count subtitle line from Aether Studio; added Alt+/ for Keyboard Shortcuts and Alt+K for Notifications; and upgraded Eclipse to guide users across Aether, inspect live Study Analytics, and apply Settings and Workspace actions directly.',
    dateLabel: 'Dec 25, 2026',
  },
  {
    id: 'chg-dec25-aether-studio-note-images-blocks',
    tag: 'Release',
    title: 'Aether Studio Rebrand, Note Image Paste & Smart Block Deletion',
    summary:
      'Rebranded Aether Notebook to Aether Studio across the suite; added instant Ctrl+V clipboard image pasting into Aether Note with auto-fit sizing and interactive cropping; and made Delete/Backspace on empty bullets or blocks remove them and step focus cleanly back to the previous item.',
    dateLabel: 'Dec 25, 2026',
  },
  {
    id: 'chg-dec25-keyboard-command-updates',
    tag: 'UX',
    title: 'Updated Keyboard Commands & Focused Workspace Switching',
    summary:
      'Bound Alt+N to open Create New, replaced standalone ? with Cmd/Ctrl+/ and Alt+/, added Alt+K for Notification Center, and made Alt+1, Alt+2, and Alt+3 switch directly between Gemini Workspace, Aether Studio, and Aether Note whenever a workspace is opened and focused.',
    dateLabel: 'Dec 25, 2026',
  },
  {
    id: 'chg-dec24-low-end-mode-beta',
    tag: 'Beta',
    title: 'Low-End Mode (Beta) GPU-Free Translucent Study Mode',
    summary:
      'Introduced Low-End Mode (Beta) inline beside Theme Appearance at the top of Settings and featured it in the Notification Center—switching cards to clean translucent surfaces without backdrop-filter blur, spotlight glow shaders, or WebGL overhead for ultrabooks and Chromebooks.',
    dateLabel: 'Dec 24, 2026',
  },
  {
    id: 'chg-dec24-prerender-offscreen-tabs',
    tag: 'Perf',
    title: 'Laid-Out Offscreen Tab Pre-Rendering',
    summary:
      'Replaced display-none pre-warming with offscreen strict-contained layout pre-rendering across Dashboard, Library, Analytics, and Settings so styles and metrics resolve cleanly before your first tab switch.',
    dateLabel: 'Dec 24, 2026',
  },
  {
    id: 'chg-dec24-studio-glide-double-blur-fix',
    tag: 'Fix',
    title: 'Window Double-Blur Elimination & Calmer Studio Glide',
    summary:
      'Removed double-composited fullscreen backdrop-filter passes and subpixel scaling during window transitions to fix first-open frame spikes, and slowed the Workspaces Studio opening drawer glide.',
    dateLabel: 'Dec 24, 2026',
  },
  {
    id: 'chg-dec23-ui-palette-animations-window-perf',
    tag: 'UI',
    title: 'Command Palette Animations, Workspaces Studio & Switch Smoothness',
    summary:
      'Added spring animations, smooth height morphing, and a sliding selection highlight to the Command Palette search and shortcuts menu; placed the search trigger beside the Notification bell across every top header; smoothed radial spotlight glow falloffs; trimmed redundant Settings banners and restored the frosted Workspaces Studio drawer.',
    dateLabel: 'Dec 23, 2026',
  },
  {
    id: 'chg-dec23-beta-perf-command-palette-motion',
    tag: 'Perf',
    title: 'Command Palette (⌘K), Global Shortcuts & Beta Frame-Rate Polish',
    summary:
      'Added a system-wide liquid-glass Command Palette (⌘K / Ctrl+K) and shortcuts overlay (?) to jump instantly to any workspace, Aether-Note page, Gemini conversation, source, or action; code-split all major views and vendor bundles with background idle pre-warming for faster startup.',
    dateLabel: 'Dec 23, 2026',
  },
  {
    id: 'chg-dec23-fix-glow-light-mode-chat-naming',
    tag: 'Fix',
    title: 'Displaced Glow Fix, Light Mode Bubbles & Auto Chat Naming',
    summary:
      'Fixed displaced cursor spotlight glows across workspace stages, creation modals, and nested cards; fixed light-mode Gemini user chat bubbles and Library/Settings card contrast; shortened workspace header auto-hide to 1s; and added automatic AI conversation naming in Gemini Workspace.',
    dateLabel: 'Dec 23, 2026',
  },
  {
    id: 'chg-dec23-titanium-default-oled-studio-span',
    tag: 'Latest',
    title: 'Titanium Monochrome Default, OLED Themes & Icon Finish Toggle',
    summary:
      'Set Titanium Monochrome as Aether’s default & primary theme alongside Solid Titanium, added animated OLED Pitch and OLED Black themes, introduced an icon-only gradient/solid finish switcher, and expanded Custom Studio and Solid Studio cards cleanly.',
    dateLabel: 'Dec 23, 2026',
  },
  {
    id: 'chg-dec23-topographic-solid-drag-frost',
    tag: 'Design',
    title: 'Horizontal Topographic Strata, Uniform Solids & Note Drag Frost',
    summary:
      'Reworked the topographic canvas background into sculpted horizontal strata contours, enforced strictly flat uniform solid theme backgrounds, restored frosted blur while drag-reordering Aether-Note blocks, and wired customization switches to the window blur transition.',
    dateLabel: 'Dec 23, 2026',
  },
  {
    id: 'chg-dec23-repeating-task-timetable-sync',
    tag: 'Sync',
    title: 'Auto-Syncing Repeating Tasks & Weekly Timetable',
    summary:
      'Creating, updating, toggling, or deleting a repeating Task now automatically creates, updates, and cleans up its linked Weekly Timetable slots—and reconciles stale repeating sessions cleanly on startup without duplicates.',
    dateLabel: 'Dec 23, 2026',
  },
  {
    id: 'chg-dec23-eclipse-live-control-confirm-cards',
    tag: 'AI',
    title: 'Eclipse Schedule, Dashboard & Workspace Controls with Confirm Cards',
    summary:
      'Eclipse can now propose creating, editing, updating, and removing Tasks, Weekly Timetable blocks, Dashboard cards, Workspaces, and Library folders directly from chat, presenting interactive Confirm & Save / Dismiss cards before writing any changes.',
    dateLabel: 'Dec 23, 2026',
  },
  {
    id: 'chg-dec23-eclipse-note-create-update',
    tag: 'Notes',
    title: 'Eclipse Aether-Note Page Creation & Live Editing',
    summary:
      'Enabled Eclipse to create brand-new Aether-Note pages in your chosen notebook section and edit or update existing note pages in place whenever asked from floating chat.',
    dateLabel: 'Dec 23, 2026',
  },
  {
    id: 'chg-dec23-smooth-workspace-open-header-exit',
    tag: 'Nav',
    title: 'Smoother Workspace Launches, Delayed Header Exit & Adaptive Tabs',
    summary:
      'Tuned workspace opening transitions for a silkier blurred reveal, kept the workspace top header visible before gliding upward off-screen, matched header branding ink in light mode, and switched narrow Settings navigation bars to clean single-row icon tabs.',
    dateLabel: 'Dec 23, 2026',
  },
  {
    id: 'chg-onenote-butter-reorder-custom-font-native-size',
    tag: 'Release',
    title: 'Butter-Smooth Aether-Note Reordering & Custom Font Native Sizing',
    summary:
      'Upgraded Aether-Note block, page, section tab, and notebook drag-reordering for fluid 120 FPS motion with single-frame multi-slot traversal and GPU FLIP animations. Added true glyph-level Native Font Size calibration (60%–200% via @font-face size-adjust) for custom uploaded and Google Fonts without stretching inline code or math.',
    dateLabel: 'Dec 22, 2026',
  },
  {
    id: 'chg-120fps-liquid-textures-studio-blur-sync',
    tag: 'Release',
    title: 'Workspaces Studio Polish, Sleek Blur Transitions & 120 FPS Pass',
    summary:
      'Restored frosted Liquid Glass subcard textures and silkier drag-reordering in Workspaces Studio, wired + New Workspace directly to Creation Studio, restored smooth window-change blur across Aether-Note navigation, preserved card translucency during Dashboard dragging, and eliminated synchronous layout reflows.',
    dateLabel: 'Dec 22, 2026',
  },
  {
    id: 'chg-mobile-canvas-repeat-prompts-card-reset',
    tag: 'Release',
    title: 'Mobile Block Studio, Timetable Animations, Card Lock & Factory Reset',
    summary:
      'Refined Aether-Note for small screens with touch press-and-hold controls, consolidated + Add block menu, responsive Table/Diagram/Drawing toolbars with 1-finger panning, spring-animated Timetable confirmation popups, a Dashboard Lock toggle beside Metaverse, and right-click Reset to Factory actions.',
    dateLabel: 'Dec 21, 2026',
  },
  {
    id: 'chg-timetable-pause-adaptive-mobile-archive',
    tag: 'Release',
    title: 'Timetable Multi-Day Pause, Adaptive Squeeze & Mobile Cleanups',
    summary:
      'Added multi-day Pause controls inside Weekly Timetable (Today, 3 Days, 7 Days, custom end dates, or specific weekdays) with Notification Center filtering, adaptive icon-only collapse across squeezed toolbars, mobile icon tightening, and historical November changelog grouping.',
    dateLabel: 'Dec 21, 2026',
  },
  {
    id: 'chg-weekly-lunch-recurring-customization',
    tag: 'Release',
    title: 'Weekly Lunch Schedule, Repeating Tasks & Theme-Matched Done Tags',
    summary:
      'Set daily Lunch times per weekday or across all days, customize Tasks and Timetable blocks with multi-day repeats, task presets, block types, and accent swatches, and align Done badges with your active theme.',
    dateLabel: 'Dec 21, 2026',
  },
  {
    id: 'chg-subcard-highlight-lunch',
    tag: 'UI',
    title: 'Sub-Card Priority Highlight & Removable Lunch',
    summary:
      'Tasks and Weekly Timetable sub-cards now feature a Priority Highlight toggle inside add/edit dialogs to color important blocks with your active theme even after completion, and the daily Lunch break can be removed or restored anytime.',
    dateLabel: 'Dec 21, 2026',
  },
  {
    id: 'chg-open-ws-close-glow-slider',
    tag: 'Perf',
    title: 'Lag-Free Workspace Closing & Accessible Glow Slider',
    summary:
      'Closing an open workspace from Workspaces Studio defers background teardown until leaving or switching studio contexts to eliminate lag, while the Glow Opacity slider floats cleanly inside Aether-Note and Gemini Workspace.',
    dateLabel: 'Dec 21, 2026',
  },
  {
    id: 'chg-eclipse-glass-glow-resize',
    tag: 'UI',
    title: 'Eclipse Liquid Glass, Header Glow & Independent Resize',
    summary:
      'Restored hover glow optics on Eclipse and Workspaces Studio backdrop, aligned header bar glow intensity, ported Liquid Glass texture to Eclipse, and decoupled Eclipse & Aether-Note resize states.',
    dateLabel: 'Dec 21, 2026',
  },
  {
    id: 'chg-dec20-header-outside-back',
    tag: 'Nav',
    title: 'Smart Header Pull-Down Navigation',
    summary:
      'Pulling down the floating header from inside any workspace now returns you directly to the last page you had open outside the workspace instead of always jumping to Dashboard.',
    changes: [
      'Preserved prior Analytics/Library/Settings scroll offset on exit',
      'Cleaned up edge swipe threshold conflicts near mobile notches',
    ],
    dateLabel: 'Dec 20, 2026',
  },
  {
    id: 'chg-dec20-studio-glide-safe-close',
    tag: 'Update',
    title: 'Workspaces Studio Slow Glide & Safe Close',
    summary:
      'Workspaces Studio now glides smoothly into view, and closing or deleting workspaces removes cards cleanly without lag or automatically opening another workspace.',
    changes: [
      'Fixed ghost border flash when deleting the last workspace in a folder',
      'Deferred heavy preview unmounts until close animation finishes',
      'Guarded duplicate close invocations on rapid double-clicks',
    ],
    dateLabel: 'Dec 20, 2026',
  },
  {
    id: 'chg-dec20-workspace-title-lander-bell',
    tag: 'UI',
    title: 'Dynamic Workspace Title & Lander Notifications',
    summary:
      'Aether Studio displays your active workspace name in the header alongside Notification Center bell visibility on the signed-in lander.',
    changes: [
      'Truncated long workspace titles cleanly without crowding header pills',
      'Synced notification badge unread counter live with lander bell',
    ],
    dateLabel: 'Dec 20, 2026',
  },
  {
    id: 'chg-dec20-modal-focus-escape-polish',
    tag: 'Fix',
    title: 'Modal Focus Traps & Header Z-Order Polish',
    summary:
      'Fixed Escape dismissal order across stacked dialogs so pressing Esc closes only the topmost overlay.',
    changes: [
      'Prevented background shortcut triggers while typing inside rename inputs',
      'Raised portal tooltip z-index above open drawers',
    ],
    dateLabel: 'Dec 20, 2026',
  },
  {
    id: 'chg-dec19-annote-notes-only',
    tag: 'AI',
    title: 'Text-Only Image Extraction with Annote',
    summary:
      'Using annote on images across Eclipse, Gemini, and Aether Studio transcribes structured Markdown notes straight to your open Aether-Note page without appending the raw image.',
    changes: [
      'Normalized multi-column OCR table output into clean Markdown lists',
      'Retained clipboard paste preview crops on explicit attachment uploads',
    ],
    dateLabel: 'Dec 19, 2026',
  },
  {
    id: 'chg-dec19-aethernote-sections-blur',
    tag: 'Notes',
    title: 'Distinct Section Colors & Page Tile Transitions',
    summary:
      'Every newly created Aether-Note section automatically picks a color distinct from prior sections, and page tiles smoothly blur-transition whenever switching sections.',
    changes: [
      'Avoided repeating adjacent accent hues across 8-color section cycles',
      'Fixed active section underline lagging behind fast keyboard switches',
    ],
    dateLabel: 'Dec 19, 2026',
  },
  {
    id: 'chg-dec19-note-paste-bounds-fix',
    tag: 'Fix',
    title: 'Clipboard Paste Hygiene & Section Switch Guard',
    summary:
      'Stripped noisy styling wrappers on rich-text pastes and ensured deleted empty pages clear cleanly from breadcrumb history.',
    changes: [
      'Sanitized external HTML font spans during Cmd/Ctrl+V paste',
      'Cleared stale selection rectangles when deleting an active page',
      'Improved touch hit targets on compact section tabs',
    ],
    dateLabel: 'Dec 19, 2026',
  },
  {
    id: 'chg-dec18-aethernote-editor-polish',
    tag: 'Perf',
    title: 'Jitter-Free Block Reorder & Faster Clipboard Flow',
    summary:
      'Eliminated block reorder jitter with subtle drag backdrop blur, sped up cut/paste/undo/redo feedback, and isolated the block-insert bar from custom page fonts.',
    changes: [
      'Debounced layout measurement callbacks during high-frequency drags',
      'Kept toolbar UI typography crisp when user uploads decorative page fonts',
    ],
    dateLabel: 'Dec 18, 2026',
  },
  {
    id: 'chg-dec18-aethernote-blur-focus-cleanup',
    tag: 'Fix',
    title: 'Instant Block Outline Fade & Caret Preservation',
    summary:
      'Resolved stale active block outlines lingering after clicking away in Aether-Note and hardened zero-caret-jump cursor placement across inline formatting toggles.',
    changes: [
      'Restored exact selection anchor after toggling bold, italic, and code spans',
      'Cleared leftover focus rings when clicking outside the note canvas',
      'Fixed Shift+Tab outdent skipping empty sibling bullet blocks',
    ],
    dateLabel: 'Dec 18, 2026',
  },
  {
    id: 'chg-dec18-table-keyboard-nav',
    tag: 'Notes',
    title: 'Tab Navigation & Cell Highlight Fixes in Tables',
    summary:
      'Smoothed Tab / Shift+Tab cell navigation and aligned Light Mode borders across Interactive Table blocks.',
    changes: [
      'Fixed cell tint bleed over rounded table corner borders',
      'Auto-grew bottom rows cleanly when pressing Tab inside the final cell',
    ],
    dateLabel: 'Dec 18, 2026',
  },
  {
    id: 'chg-dec16-local-docs-export-cache',
    tag: 'Release',
    title: 'IndexedDB Local Source & Attachment Binary Persistence',
    summary:
      'Uploaded PDFs, Office files, images, and Eclipse attachments persist in IndexedDB, restore reliably on preview, and bundle cleanly inside workspace exports.',
    changes: [
      'Deduped unchanged attachment hashes to reduce local browser disk usage',
      'Fixed preview modal download filenames retaining special characters',
    ],
    dateLabel: 'Dec 16, 2026',
  },
  {
    id: 'chg-dec16-local-docs-theme-bullets',
    tag: 'UI',
    title: 'Theme-Matched Note Bullets & Section Page Tinting',
    summary:
      'Aether-Note list bullets and checkmarks adapt automatically to your active accent palette while newly created note pages inherit subtle section tinting.',
    changes: [
      'Balanced checkbox border contrast in Light Mode solid themes',
      'Applied tactile click bounce consistently to nested checklist items',
    ],
    dateLabel: 'Dec 16, 2026',
  },
  {
    id: 'chg-dec16-local-docs-polish-scroll',
    tag: 'Perf',
    title: 'Fluid Studio Horizontal Track, Scratchpad & Notification Scrolling',
    summary:
      'Upgraded Workspaces Studio horizontal card wheel scrolling alongside Lenis momentum scrolling inside Scratchpad and Notification Center lists.',
    changes: [
      'Prevented nested wheel scroll chaining when scrolling inside Scratchpad textarea',
      'Smoothed horizontal trackpad inertia across wide Workspaces Studio lists',
      'Fixed faint seam artifact along bottom card glow borders',
    ],
    dateLabel: 'Dec 16, 2026',
  },
  {
    id: 'chg-dec16-attachment-viewer-zoom',
    tag: 'Fix',
    title: 'Document Viewer Zoom Clamp & PDF Pagination Fix',
    summary:
      'Clamped viewer zoom scaling cleanly and fixed stale page counters when switching directly between attached PDFs.',
    changes: [
      'Reset pan offset cleanly when rotating or refitting pasted images',
      'Fixed broken image thumbnail aspect ratio in tight attachment strips',
    ],
    dateLabel: 'Dec 16, 2026',
  },
  {
    id: 'chg-dec14-notif-center-4-tabs',
    tag: 'Update',
    title: '4-Tab Notification Center with Momentum Encouragement',
    summary:
      'Introduced the unified General, Timetable, Exam Schedule, and Tasks Notification Center popover with live daily study comparison insights and changelog history.',
    changes: [
      'Added tabular-nums countdown formatting for upcoming classes and exams',
      'Persisted dismissed alert IDs cleanly across page reloads',
    ],
    dateLabel: 'Dec 14, 2026',
  },
  {
    id: 'chg-dec14-notif-auto-done',
    tag: 'Sync',
    title: 'Auto-Done Past Schedules & Clean Past Alert Pruning',
    summary:
      'Timetable slots, Exam dates, and Calendar entries transition automatically to Done once their scheduled window elapses and clear outdated notification alerts.',
    changes: [
      'Evaluated local timezone boundaries accurately near midnight rollovers',
      'Fixed overdue banner flicker when completing the final task of the day',
      'Aligned live-now status dot pulse with active clock minute ticks',
    ],
    dateLabel: 'Dec 14, 2026',
  },
  {
    id: 'chg-dec14-task-badge-filtering',
    tag: 'Fix',
    title: 'Notification Unread Count & Popover Positioning Fixes',
    summary:
      'Stopped read alerts from inflating the header bell counter and clamped Notification Center popovers inside narrow mobile screens.',
    changes: [
      'Recalculated unread count immediately after Clear All / Mark All Read',
      'Pinned popover height within safe viewport bounds on landscape tablets',
    ],
    dateLabel: 'Dec 14, 2026',
  },
  {
    id: 'chg-dec12-liquid-studio-textures',
    tag: 'UI',
    title: 'Creator Studio Liquid Glass Optics & Scroll-Tracked Glows',
    summary:
      'Upgraded Creator Studio and Library modals with sculpted Liquid Glass depth and GPU-composited cursor glow tracking that stays locked during list scrolling.',
    changes: [
      'Recalibrated radial gradient radius so border beams align across curved corners',
      'Fixed bright border flash during modal enter opacity keyframes',
    ],
    dateLabel: 'Dec 12, 2026',
  },
  {
    id: 'chg-dec12-library-direct-edit',
    tag: 'UX',
    title: 'Direct Workspace Metadata Editing & Reordering in My Library',
    summary:
      'Rename workspaces, refine descriptions, reassign folder organization, and drag-reorder Library cards directly from the My Library grid.',
    changes: [
      'Validated duplicate folder names safely without overwriting existing directories',
      'Saved Library card drag order straight to local & cloud sync queues',
      'Preserved starred pinning filters when switching folder views',
    ],
    dateLabel: 'Dec 12, 2026',
  },
  {
    id: 'chg-dec12-library-folder-delete-guard',
    tag: 'Fix',
    title: 'Safe Folder Deletion & Starring Persistence Fixes',
    summary:
      'Reassigned contained workspaces cleanly when removing custom folders and synced star toggles across Library and Sidebar switchers.',
    changes: [
      'Moved orphaned workspaces to Assorted Workspaces instead of hiding them',
      'Fixed inline rename input losing focus on first keypress inside Library',
    ],
    dateLabel: 'Dec 12, 2026',
  },
  {
    id: 'chg-dec10-notebook-perf-columns',
    tag: 'Perf',
    title: 'Independent Studio Column Scrolling & Pinned Prompt Composer',
    summary:
      'Decoupled Sources, Chat, and Studio Outline column scrolling in Aether Studio and anchored the prompt composer reliably at the viewport floor.',
    changes: [
      'Stopped long source titles from pushing Studio Action buttons off-screen',
      'Kept multi-line prompt composers scrollable above keyboard on mobile',
    ],
    dateLabel: 'Dec 10, 2026',
  },
  {
    id: 'chg-dec10-notebook-perf-compositor',
    tag: 'Perf',
    title: '120 FPS Compositor Spotlight Layering & Reduced Paint Thrash',
    summary:
      'Moved dynamic hover spotlight layers onto dedicated GPU compositor layers to maintain smooth frame pacing across multi-panel study views.',
    changes: [
      'Batched pointer move reads via requestAnimationFrame to eliminate layout thrashing',
      'Fixed faint horizontal seam during rapid Studio tab switches',
    ],
    dateLabel: 'Dec 10, 2026',
  },
  {
    id: 'chg-dec10-studio-source-select-fix',
    tag: 'Fix',
    title: 'Source Selection Persistence & Grounding Citation Trim',
    summary:
      'Fixed checked/unchecked Studio source toggles resetting on tab switches and trimmed oversized citation excerpts cleanly.',
    changes: [
      'Preserved per-workspace source checkmarks across studio view toggles',
      'Improved empty-source helper callout visibility in Light Mode',
    ],
    dateLabel: 'Dec 10, 2026',
  },
  {
    id: 'chg-nov-eclipse-agent-launch',
    tag: 'AI',
    title: 'Floating Eclipse Copilot Across Dashboard & Workspaces',
    summary:
      'Introduced the resizable, edge-tuckable Eclipse floating sidekick for quick multi-turn Q&A, file analysis, and contextual study help from anywhere in Aether.',
    changes: [
      'Added corner/edge resize handles respecting safe viewport boundaries',
      'Persisted chat thread history cleanly per workspace key',
    ],
    dateLabel: 'Nov 29, 2026',
  },
  {
    id: 'chg-nov-workspaces-studio-memory',
    tag: 'Nav',
    title: 'Workspaces Studio Switcher & Per-Workspace View Memory',
    summary:
      'Launched the quick-access Workspaces Studio bar for reordering and switching open workspaces while restoring your exact active studio panel, note page, and scroll position.',
    changes: [
      'Remembered last visited note section & scroll offset per workspace',
      'Added quick edge hover and shortcut triggers to peek open workspaces',
    ],
    dateLabel: 'Nov 29, 2026',
  },
  {
    id: 'chg-nov29-eclipse-edge-tuck-fix',
    tag: 'Fix',
    title: 'Eclipse Edge-Tuck Reopen Geometry & Scroll Stickiness',
    summary:
      'Fixed tucked Eclipse pill drifting off-screen on window resize and restored auto-scroll to newest bot replies.',
    changes: [
      'Re-clamped floating panel geometry smoothly after browser window resizes',
      'Kept manual scroll-up intact when reading earlier replies while streaming',
    ],
    dateLabel: 'Nov 29, 2026',
  },
  {
    id: 'chg-nov-aethernote-canvas',
    tag: 'Notes',
    title: 'Block-Based Aether-Note Spatial Canvas & Live Markdown',
    summary:
      'Launched the block-based Aether-Note editor with real-time Discord Markdown rendering, H1–H4 structured headings, divider blocks, and fluid multi-notebook navigation.',
    changes: [
      'Added Enter split, Shift+Enter soft break, and *** divider auto-conversion',
      'Supported multi-level checklist and bullet indentation shortcuts',
    ],
    dateLabel: 'Nov 25, 2026',
  },
  {
    id: 'chg-nov-aethernote-diagrams-katex',
    tag: 'Notes',
    title: 'Mermaid Flow Diagrams, KaTeX Math & Runnable Code Blocks',
    summary:
      'Added interactive diagram canvases, crisp KaTeX mathematical equation blocks, and VS Code-themed multi-language code blocks inside Aether-Note.',
    changes: [
      'Auto-detected inline/block math formulas cleanly without double delimiters',
      'Added copy-code and language badge formatting on syntax-highlighted blocks',
    ],
    dateLabel: 'Nov 25, 2026',
  },
  {
    id: 'chg-nov-aethernote-ink-fonts',
    tag: 'Design',
    title: 'Pressure-Sensitive Ink Canvases, Highlighters & Custom Fonts',
    summary:
      'Integrated embedded freehand drawing canvases, rich text/highlight swatches, and custom .ttf/.otf/.woff font uploads alongside Google Fonts.',
    changes: [
      'Tuned pen stroke smoothing for responsive stylus and trackpad drawing',
      'Fixed custom font style flicker when switching note pages rapidly',
      'Added transparent eraser & ink stroke undo/redo stack persistence',
    ],
    dateLabel: 'Nov 25, 2026',
  },
  {
    id: 'chg-nov25-note-overflow-wrapping-fix',
    tag: 'Fix',
    title: 'Long Token Wrapping & Diagram Port Hitbox Fixes',
    summary:
      'Stopped long URLs and KaTeX blocks from causing horizontal overflow on mobile and enlarged node connector ports inside Diagram blocks.',
    changes: [
      'Applied break-words wrap guards across note viewports',
      'Doubled connector handle hit-area padding for reliable touch wiring',
    ],
    dateLabel: 'Nov 25, 2026',
  },
  {
    id: 'chg-nov-gcal-sync',
    tag: 'Sync',
    title: 'Google Calendar Two-Way Pull & Push Synchronization',
    summary:
      'Connected live Google Calendar event pull and push synchronization inside the Dashboard Calendar module so schedules stay unified across devices.',
    changes: [
      'Handled all-day vs timed event conversions consistently across local zones',
      'Added clear re-auth recovery if temporary OAuth tokens expire mid-session',
    ],
    dateLabel: 'Nov 21, 2026',
  },
  {
    id: 'chg-nov-ai-schedule-decoders',
    tag: 'AI',
    title: 'Gemini Vision Decoders for Timetable, Exams & Syllabi',
    summary:
      'Added photo and PDF schedule scanning powered by Gemini Vision to extract Weekly Timetable classes, Exam countdowns, and multi-course Syllabi in seconds.',
    changes: [
      'Normalized 12h/24h parsed lecture ranges cleanly into HH:MM timetable slots',
      'Highlighted ambiguous or overlapping parsed dates before final import confirmation',
    ],
    dateLabel: 'Nov 21, 2026',
  },
  {
    id: 'chg-nov21-timetable-overlap-layout-fix',
    tag: 'Fix',
    title: 'Timetable Weekday Filter & Exam Countdown Tie-Break Fix',
    summary:
      'Fixed weekend visibility toggles hiding custom Sunday study sessions and sorted same-day exams chronologically by start time.',
    changes: [
      'Aligned weekend show/hide toggle across desktop and mobile timetable views',
      'Corrected exam countdown off-by-one phrasing when exam day arrives',
    ],
    dateLabel: 'Nov 21, 2026',
  },
  {
    id: 'chg-nov-metaverse-dashboard',
    tag: 'Layout',
    title: '12-Column Modular Dashboard Grid & 4-Corner Resizing',
    summary:
      'Launched resizable dashboard cards with 4-corner/edge drag handles, row-stable 12-column packing, inline title renaming, and isolated card instances.',
    changes: [
      'Clamped minimum card dimensions to keep inner controls readable',
      'Fixed ghost grid preview offset when scrolling mid-resize',
    ],
    dateLabel: 'Nov 17, 2026',
  },
  {
    id: 'chg-nov-metaverse-freeform-mode',
    tag: 'Layout',
    title: 'Metaverse Freeform Canvas & Card Pinning',
    summary:
      'Added Metaverse spatial arrangement mode for dragging and stacking dashboard cards freely in Z-order alongside one-click pin locks.',
    changes: [
      'Preserved freeform coordinates cleanly across viewport width resizes',
      'Added click-to-front Z-index elevation during Metaverse editing',
    ],
    dateLabel: 'Nov 17, 2026',
  },
  {
    id: 'chg-nov17-dashboard-rename-blur-fix',
    tag: 'Fix',
    title: 'Inline Card Rename Enter Guard & Empty Grid Safety',
    summary:
      'Committed inline dashboard card renames cleanly on Enter/blur and prevented accidental deletion of the last pinned Matrix card.',
    changes: [
      'Reverted blank card titles back to defaults automatically',
      'Preserved isolated card local storage state across title renames',
    ],
    dateLabel: 'Nov 17, 2026',
  },
  {
    id: 'chg-nov-analytics-matrix',
    tag: 'Analytics',
    title: '365-Day Study Activity Matrix & Timeline Area Graph',
    summary:
      'Built live workspace study time tracking rendered across a multi-year GitHub-style heatmap and a luminous Day/Month/Year Study Timeline curve.',
    changes: [
      'Smoothed spline tangent tension to avoid false negative dips at zero-study days',
      'Added sticky hovered day tooltips across desktop and touch devices',
    ],
    dateLabel: 'Nov 12, 2026',
  },
  {
    id: 'chg-nov-audit-ledger-csv',
    tag: 'Analytics',
    title: 'Activity Breakdown & Exportable CSV Audit Ledger',
    summary:
      'Added per-workspace interaction distribution telemetry and a timestamped Activity Audit Ledger with one-click CSV report export inside Analytics.',
    changes: [
      'Escaped commas and quotes safely during CSV ledger serialization',
      'Filtered archived or empty workspaces neatly at the bottom of breakdowns',
    ],
    dateLabel: 'Nov 12, 2026',
  },
  {
    id: 'chg-nov12-timer-idle-accuracy-fix',
    tag: 'Fix',
    title: 'Study Timer Visibility Pause & Midnight Rollover Fix',
    summary:
      'Handled midnight date-key transitions cleanly so late-night study sessions credit the proper calendar day without losing ticks.',
    changes: [
      'Prevented negative elapsed deltas after laptop sleep wakeups',
      'Flushed active session seconds cleanly before switching workspaces',
    ],
    dateLabel: 'Nov 12, 2026',
  },
  {
    id: 'chg-nov-notebook-palettes',
    tag: 'Release',
    title: 'Multi-Source Aether Studio Knowledge Q&A',
    summary:
      'Released grounded document synthesis across PDFs, slides, and docs with automated study guides, FAQs, briefings, and audio overview scripts.',
    changes: [
      'Added one-click export of generated Study Guides & Briefings straight to notes',
      'Improved chunking tolerance for messy academic slide decks',
    ],
    dateLabel: 'Nov 8, 2026',
  },
  {
    id: 'chg-nov-palette-custom-studio',
    tag: 'Design',
    title: 'Theme Palette Studio & Custom Color Configurator',
    summary:
      'Introduced curated Liquid Glass themes, Custom Palette builders, and Light/Dark appearance synchronization across every panel and chart.',
    changes: [
      'Added hex validation & instant preview inside Custom Palette swatches',
      'Synced CSS accent variables smoothly across SVG charts and scrollbars',
    ],
    dateLabel: 'Nov 8, 2026',
  },
  {
    id: 'chg-nov8-palette-contrast-clamp',
    tag: 'Fix',
    title: 'Readable Accent Ink Contrast & Mobile Palette Picker Fix',
    summary:
      'Calculated automatic luminance contrast helpers so bright custom accent colors remain legible in Light Mode buttons and headers.',
    changes: [
      'Fixed dark-text contrast loss on pastel custom primary hexes',
      'Adjusted color input touch sizing on compact phones',
    ],
    dateLabel: 'Nov 8, 2026',
  },
  {
    id: 'chg-nov-foundation-glass',
    tag: 'Launch',
    title: 'Liquid Glass Architecture & Polygon Mesh WebGL Lander',
    summary:
      'First public release uniting frosted Liquid Glass optical surfaces with an interactive WebGL polygon simulation lander.',
    changes: [
      'Responsive canvas DPI scaling for sharp polygon edges on Retina displays',
      'Smooth onboarding CTA routing straight into Guest or signed-in workspaces',
    ],
    dateLabel: 'Nov 3, 2026',
  },
  {
    id: 'chg-nov-firebase-backups',
    tag: 'Sync',
    title: 'Firebase Cloud Persistence & Portable Backup Support',
    summary:
      'Connected multi-device Firebase Authentication & Cloud Firestore sync alongside complete portable archive backup and restore support.',
    changes: [
      'Added safe empty-collection guards against stale overwrite races on sign-in',
      'Auto-migrated legacy localStorage workspace records cleanly on upgrade',
    ],
    dateLabel: 'Nov 3, 2026',
  },
  {
    id: 'chg-nov3-auth-session-resilience',
    tag: 'Fix',
    title: 'Guest-to-Account Migration & Sign-Out State Reset Fix',
    summary:
      'Fixed residual Guest state leaking after signing out and preserved Guest notebooks cleanly if migrating onto a brand-new account.',
    changes: [
      'Cleared transient modal states reliably on account switches',
      'Fixed rare undefined workspace folder fallback during initial load',
    ],
    dateLabel: 'Nov 3, 2026',
  },
  {
    id: 'chg-nightcore-beta',
    tag: 'Beta',
    title: 'Nightcore Mouse Dwell Auto-Click & Radial HUD',
    summary:
      'Hands-free dwell clicking (0.10s–2.00s configurable threshold) with a theme-reactive radial charge ring and Fast/Nightcore/Relaxed timing presets.',
    changes: [
      'Added jitter-radius tolerance so slight cursor micro-drift preserves dwell charge',
      'Synced ring stroke glow dynamically with active palette primary tint',
    ],
    dateLabel: 'Experimental',
  },
  {
    id: 'chg-nightcore-safety-guards',
    tag: 'Safety',
    title: 'Smart Editor Failsafes & Global Escape Abort',
    summary:
      'Built automatic dwell-click pause guards over text inputs, rich-note editors, scrollbars, and drawing canvases alongside instant Escape cancellation.',
    changes: [
      'Bypassed dwell firing over disabled controls and drag-resize handles',
      'Suppressed repeated dwell triggers until the pointer moves to a new target',
    ],
    dateLabel: 'Experimental',
  },
  {
    id: 'chg-experimental-cursor-blend',
    tag: 'UI',
    title: 'Precision Custom Cursors & Color Blend Slider',
    summary:
      'Refined SVG precision pointer hotspots and added a 0–100% palette color blend slider for custom cursors.',
    changes: [
      'Aligned crosshair and pen-tip exact click hotspots at subpixel DPI scales',
      'Auto-hid custom cursor overlay cleanly during touch input events',
    ],
    dateLabel: 'Experimental',
  },
];

interface ChangelogDateGroup {
  dateLabel: string;
  entries: ChangelogEntry[];
}

const CHANGELOG_DATE_GROUPS: ChangelogDateGroup[] = APP_CHANGELOGS.reduce<ChangelogDateGroup[]>(
  (groups, entry) => {
    const existing = groups.find((g) => g.dateLabel === entry.dateLabel);
    if (existing) {
      existing.entries.push(entry);
    } else {
      groups.push({ dateLabel: entry.dateLabel, entries: [entry] });
    }
    return groups;
  },
  []
);

function formatShortStudyDuration(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  if (hrs > 0) {
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  }
  if (mins > 0) {
    return `${mins}m`;
  }
  if (secs > 0) {
    return `${secs}s`;
  }
  return '0m';
}

function computeActiveStreakDays(dailyStudySeconds: Record<string, number>, now: Date): number {
  let streak = 0;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = toLocalDateKey(cursor);
  if ((dailyStudySeconds[todayKey] || 0) <= 0) {
    cursor.setDate(cursor.getDate() - 1);
  }
  for (let i = 0; i < 365; i += 1) {
    const key = toLocalDateKey(cursor);
    if ((dailyStudySeconds[key] || 0) > 0) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

function buildEncouragementCopy(params: {
  todaySecs: number;
  yesterdaySecs: number;
  completedTasks: number;
  totalTasks: number;
  streakDays: number;
}): { headline: string; body: string } {
  const { todaySecs, yesterdaySecs, completedTasks, totalTasks, streakDays } = params;
  const todayLabel = formatShortStudyDuration(todaySecs);
  const yesterdayLabel = formatShortStudyDuration(yesterdaySecs);

  if (todaySecs > 0 && yesterdaySecs > 0) {
    const diff = todaySecs - yesterdaySecs;
    if (diff > 60) {
      return {
        headline: `Ahead by ${formatShortStudyDuration(diff)} today`,
        body: `You have topped yesterday's ${yesterdayLabel}. Keep this steady focus rolling.`,
      };
    }
    if (diff >= -60) {
      return {
        headline: `Matching yesterday's ${yesterdayLabel}`,
        body: 'Right on pace — a short extra sprint puts today ahead.',
      };
    }
    const toMatch = formatShortStudyDuration(yesterdaySecs - todaySecs);
    return {
      headline: `${todayLabel} logged so far`,
      body: `Only ${toMatch} away from beating yesterday's ${yesterdayLabel}. Keep going!`,
    };
  }

  if (todaySecs > 0 && yesterdaySecs === 0) {
    return {
      headline: `${todayLabel} focused today`,
      body:
        streakDays > 1
          ? `${streakDays}-day study rhythm active. Every focused minute compounds.`
          : 'Great start today — stay locked in at your own pace.',
    };
  }

  if (todaySecs === 0 && yesterdaySecs > 0) {
    return {
      headline: `Yesterday: ${yesterdayLabel}`,
      body: `Strong work yesterday. Start one focused block today to keep your momentum going.`,
    };
  }

  if (totalTasks > 0 && completedTasks === totalTasks) {
    return {
      headline: 'Every task cleared',
      body: 'Clean sweep on your task list — dive into notes or set up tomorrow early.',
    };
  }

  return {
    headline: 'Ready for today',
    body: 'Open a workspace or check off your first task to start building today’s progress.',
  };
}

export function buildLiveTabNotifications(
  scheduleFeed: NotificationScheduleFeed | undefined,
  now: Date
): {
  timetableItems: AppNotificationItem[];
  examItems: AppNotificationItem[];
  taskItems: AppNotificationItem[];
  boardNotifItems: AppNotificationItem[];
} {
  if (!scheduleFeed) {
    return { timetableItems: [], examItems: [], taskItems: [], boardNotifItems: [] };
  }

  const {
    timetableSlots,
    calendarEvents = [],
    examSchedules,
    tasks,
    onJumpToDashboard,
  } = scheduleFeed;
  const nowMs = now.getTime();
  const PRIORITY_ORDER: Record<TaskItem['priority'], number> = {
    high: 0,
    medium: 1,
    low: 2,
  };

  // 1. Timetable & Calendar Schedule: Strictly Today (highlighted) and Tomorrow (normal)
  const timetableEntries: Array<{
    sortDay: number;
    sortMin: number;
    item: AppNotificationItem;
  }> = [];
  const slotDedupeKeys = new Set<string>();

  const ttPause = getStoredTimetablePauseState();
  const todayDateKey = toLocalDateKey(now);
  const todayWeekday = getWeekdayShort(now);
  const tomorrowDateObj = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowWeekday = getWeekdayShort(tomorrowDateObj);
  const tomorrowDateKey = toLocalDateKey(tomorrowDateObj);
  const taskById = new Map<string, TaskItem>(tasks.map((t) => [t.id, t]));

  for (const slot of timetableSlots) {
    const effectiveDayDelta =
      slot.day === todayWeekday ? 0 : slot.day === tomorrowWeekday ? 1 : -1;
    if (effectiveDayDelta === -1) continue;

    if (slot.linkedTaskId) {
      const linkedTask = taskById.get(slot.linkedTaskId);
      if (!linkedTask) continue;
      if (linkedTask.completed) {
        if (!linkedTask.repeatDays?.length || effectiveDayDelta === 0) continue;
      }
    }

    slotDedupeKeys.add(
      `${slot.day}|${(slot.subject || '').trim().toLowerCase()}|${slot.startTime || ''}`
    );

    let isLive = false;
    let sortMin = parseTimeTokenToMinutes(slot.startTime) ?? 1440;
    let minutesRemaining: number | null = null;
    let minutesUntilStart: number | null = null;

    if (effectiveDayDelta === 0) {
      const evalInfo = evaluateTimetableSlotStatus(slot, now);
      if (evalInfo.status === 'elapsed') continue;
      if (isTimetablePausedForDay(ttPause, todayDateKey, slot.day, now)) continue;
      isLive = evalInfo.status === 'live';
      sortMin = evalInfo.startMin ?? 1440;
      minutesRemaining = evalInfo.minutesRemaining;
      minutesUntilStart = evalInfo.minutesUntilStart;
    } else {
      if (isTimetablePausedForDay(ttPause, tomorrowDateKey, slot.day, now)) continue;
    }

    const timeRange =
      slot.startTime && slot.endTime
        ? `${slot.startTime}–${slot.endTime}`
        : slot.startTime
        ? `From ${slot.startTime}`
        : slot.endTime
        ? `Until ${slot.endTime}`
        : 'Flexible';

    let rightLabel: string;
    if (isLive) {
      rightLabel =
        minutesRemaining !== null && minutesRemaining > 0
          ? `Now · ${formatRelativeMinutesLabel(minutesRemaining)} left`
          : 'Live now';
    } else if (effectiveDayDelta === 0) {
      rightLabel =
        minutesUntilStart !== null && minutesUntilStart <= 360
          ? `In ${formatRelativeMinutesLabel(minutesUntilStart)}`
          : 'Today';
    } else {
      rightLabel = 'Tomorrow';
    }

    const subtitleParts = [timeRange, slot.kind];
    if (slot.room) subtitleParts.push(slot.room);

    timetableEntries.push({
      sortDay: effectiveDayDelta,
      sortMin,
      item: {
        id: `tt:${slot.id}:${slot.day}:${slot.startTime}:${slot.endTime}`,
        tab: 'timetable',
        kind: 'timetable',
        title: slot.subject,
        subtitle: subtitleParts.join(' · '),
        timeLabel: rightLabel,
        isLive,
        highlightMode: effectiveDayDelta === 0 ? 'highlighted' : 'normal',
        urgent:
          effectiveDayDelta === 0 &&
          (isLive || (minutesUntilStart !== null && minutesUntilStart <= 30)),
        onAction: onJumpToDashboard,
      },
    });
  }

  // Merge Today (highlighted) & Tomorrow (normal) active Calendar / Google Calendar events
  const todayMidnight = parseLocalDateKey(toLocalDateKey(now))!;
  const nowMin = now.getHours() * 60 + now.getMinutes();

  for (const ev of calendarEvents) {
    if (ev.linkedTaskId || /^\s*\[Task\]\s+/i.test(ev.title || '')) continue;
    const evStatus = evaluateCalendarEventStatus(ev, now);
    if (evStatus === 'elapsed') continue;

    const parsedDate = parseLocalDateKey(ev.date);
    if (!parsedDate) continue;
    const diffDays = Math.round(
      (parsedDate.localMidnightMs - todayMidnight.localMidnightMs) / 86400000
    );
    if (diffDays !== 0 && diffDays !== 1) continue;

    const eventWeekday = getWeekdayShort(new Date(parsedDate.localMidnightMs));
    const startMin = ev.allDay ? null : parseTimeTokenToMinutes(ev.startTime);
    const endMin = ev.allDay ? null : parseTimeTokenToMinutes(ev.endTime);

    const dedupeKey = `${eventWeekday}|${(ev.title || '').trim().toLowerCase()}|${
      ev.allDay ? '' : ev.startTime || ''
    }`;
    if (slotDedupeKeys.has(dedupeKey)) continue;

    const isLive = diffDays === 0 && evStatus === 'live';
    const timeRange = ev.allDay
      ? 'All day'
      : ev.startTime && ev.endTime
      ? `${ev.startTime}–${ev.endTime}`
      : ev.startTime
      ? `From ${ev.startTime}`
      : ev.endTime
      ? `Until ${ev.endTime}`
      : 'Scheduled';

    let rightLabel: string;
    if (isLive) {
      const rem = endMin !== null ? endMin - nowMin : null;
      rightLabel =
        rem !== null && rem > 0 ? `Now · ${formatRelativeMinutesLabel(rem)} left` : 'Live now';
    } else if (diffDays === 0) {
      if (startMin !== null && startMin > nowMin && startMin - nowMin <= 360) {
        rightLabel = `In ${formatRelativeMinutesLabel(startMin - nowMin)}`;
      } else {
        rightLabel = ev.allDay ? 'Today · All day' : 'Today';
      }
    } else {
      rightLabel = ev.allDay ? 'Tomorrow · All day' : 'Tomorrow';
    }

    const subtitleParts = [
      timeRange,
      ev.source === 'google' ? 'Google Calendar' : 'Calendar Event',
    ];
    if (ev.location) subtitleParts.push(ev.location);

    timetableEntries.push({
      sortDay: diffDays,
      sortMin: startMin ?? (ev.allDay ? 0 : 1440),
      item: {
        id: `cal:${ev.id}:${ev.date}:${ev.startTime || ''}:${ev.endTime || ''}`,
        tab: 'timetable',
        kind: 'calendar',
        title: ev.title,
        subtitle: subtitleParts.join(' · '),
        timeLabel: rightLabel,
        badge: ev.source === 'google' ? 'Google' : undefined,
        isLive,
        highlightMode: diffDays === 0 ? 'highlighted' : 'normal',
        urgent:
          diffDays === 0 &&
          (isLive || (startMin !== null && startMin >= nowMin && startMin - nowMin <= 30)),
        onAction: onJumpToDashboard,
      },
    });
  }

  timetableEntries.sort((a, b) => {
    if (a.sortDay !== b.sortDay) return a.sortDay - b.sortDay;
    return a.sortMin - b.sortMin;
  });

  // 2. Exam Schedule: Real-time updates — old/elapsed exams discarded
  const examEntries: Array<{ sortMs: number; item: AppNotificationItem }> = [];
  for (const exam of examSchedules) {
    const evalInfo = evaluateExamScheduleStatus(exam, now);
    if (evalInfo.status === 'elapsed') continue;

    const isLive = evalInfo.status === 'live';
    const nowMin = now.getHours() * 60 + now.getMinutes();
    let timeLabel: string;
    if (isLive) {
      const rem = evalInfo.endMin !== null ? evalInfo.endMin - nowMin : null;
      timeLabel =
        rem !== null && rem > 0
          ? `Now · ${formatRelativeMinutesLabel(rem)} left`
          : 'Live now';
    } else if (evalInfo.status === 'tbd' || evalInfo.diffDays === null) {
      timeLabel = 'TBD';
    } else if (evalInfo.diffDays === 0) {
      if (evalInfo.startMin !== null && evalInfo.startMin > nowMin) {
        const until = evalInfo.startMin - nowMin;
        timeLabel = until <= 360 ? `In ${formatRelativeMinutesLabel(until)}` : 'Today';
      } else {
        timeLabel = 'Today';
      }
    } else if (evalInfo.diffDays === 1) {
      timeLabel = 'Tomorrow';
    } else {
      timeLabel = `In ${evalInfo.diffDays}d`;
    }

    const subtitleParts = [
      exam.date !== 'TBD' ? exam.date : 'Date TBD',
      exam.time && exam.time !== 'TBD' ? exam.time : null,
      exam.venue || null,
    ].filter(Boolean);

    examEntries.push({
      sortMs: evalInfo.sortKeyMs,
      item: {
        id: `exam:${exam.id}:${exam.date}:${exam.time}`,
        tab: 'exams',
        kind: 'exam',
        title: `${exam.course ? `${exam.course}: ` : ''}${exam.title}`,
        subtitle: subtitleParts.join(' · ') || 'Scheduled exam',
        timeLabel,
        isLive,
        urgent: isLive || (evalInfo.diffDays !== null && evalInfo.diffDays <= 2),
        onAction: onJumpToDashboard,
      },
    });
  }

  examEntries.sort((a, b) => a.sortMs - b.sortMs);

  // 3. Tasks: Active real-time tasks — completed & elapsed old timed tasks discarded
  const taskEntries: Array<{ dueRank: number; prioRank: number; item: AppNotificationItem }> = [];
  for (const task of tasks) {
    if (!isTaskActiveForNotifications(task, nowMs)) continue;

    let timeLabel = task.priority.charAt(0).toUpperCase() + task.priority.slice(1);
    let dueRank = Number.MAX_SAFE_INTEGER;
    let subtitleDetail = 'Pending';
    let urgent = task.priority === 'high';

    if (task.dueAt) {
      const dueMs = Date.parse(task.dueAt);
      if (Number.isFinite(dueMs)) {
        dueRank = dueMs;
        const diffMins = Math.max(1, Math.round((dueMs - nowMs) / 60000));
        if (diffMins < 120) {
          timeLabel = `In ${formatRelativeMinutesLabel(diffMins)}`;
          subtitleDetail = 'Due soon';
          urgent = true;
        } else if (diffMins < 24 * 60) {
          timeLabel = `In ${formatRelativeMinutesLabel(diffMins)}`;
          subtitleDetail = 'Due today';
        } else {
          const dueDateObj = new Date(dueMs);
          const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
          const dueDayStart = new Date(
            dueDateObj.getFullYear(),
            dueDateObj.getMonth(),
            dueDateObj.getDate()
          ).getTime();
          const daysDiff = Math.round((dueDayStart - todayStart) / 86400000);
          timeLabel = daysDiff === 1 ? 'Tomorrow' : `In ${daysDiff}d`;
          subtitleDetail = dueDateObj.toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
          });
        }
      }
    }

    taskEntries.push({
      dueRank,
      prioRank: PRIORITY_ORDER[task.priority],
      item: {
        id: `task:${task.id}:${task.dueAt || task.priority}`,
        tab: 'tasks',
        kind: 'task',
        taskId: task.id,
        title: task.title,
        subtitle: `${task.category || 'Task'} · ${subtitleDetail} · ${
          task.priority.charAt(0).toUpperCase() + task.priority.slice(1)
        } priority`,
        timeLabel,
        urgent,
        onAction: onJumpToDashboard,
      },
    });
  }

  taskEntries.sort((a, b) => {
    if (a.dueRank !== b.dueRank) return a.dueRank - b.dueRank;
    return a.prioRank - b.prioRank;
  });

  // 4. Board: Kanban columns & non-final items for Notification Bar badge + search
  const boardColumns = scheduleFeed?.boardState?.columns || [];
  const boardRawItems = scheduleFeed?.boardState?.items || [];
  const lastBoardColId = boardColumns.length > 0 ? boardColumns[boardColumns.length - 1].id : '';
  const colById = new Map(boardColumns.map((c) => [c.id, c]));
  const boardNotifItems: AppNotificationItem[] = boardRawItems
    .filter((it) => (boardColumns.length > 1 ? it.columnId !== lastBoardColId : true))
    .map((it) => {
      const col = colById.get(it.columnId);
      return {
        id: `board:${it.id}:${it.columnId}`,
        tab: 'board',
        kind: 'board',
        boardItemId: it.id,
        title: it.title,
        subtitle: `${col?.title || 'Board'}${it.notes ? ` · ${it.notes}` : ''}`,
        timeLabel: col?.title || 'Stage',
        onAction: onJumpToDashboard,
      };
    });

  return {
    timetableItems: timetableEntries.map((e) => e.item),
    examItems: examEntries.map((e) => e.item),
    taskItems: taskEntries.map((e) => e.item),
    boardNotifItems,
  };
}

export const NotificationCenterPopover: React.FC<NotificationCenterPopoverProps> = React.memo(
  ({
    isOpen,
    onClose,
    anchorRef,
    notifications,
    scheduleFeed,
    readIds,
    dismissedIds,
    onMarkRead,
    onMarkAllRead,
    onDismiss,
    onClearAll,
    activePalette,
    darkMode,
    smoothScroll = true,
  }) => {
    const panelRef = useRef<HTMLDivElement | null>(null);
    const scrollContainerRef = useRef<HTMLDivElement | null>(null);
    const [scrollContainerNode, setScrollContainerNode] = useState<HTMLDivElement | null>(null);
    const [activeTab, setActiveTab] = useState<NotificationTab>('general');
    const [tabDirection, setTabDirection] = useState<number>(1);
    const activeTabRef = useRef<NotificationTab>(activeTab);
    activeTabRef.current = activeTab;

    const panelNodesRef = useRef<Partial<Record<NotificationTab, HTMLDivElement | null>>>({});
    const [activePanelEl, setActivePanelEl] = useState<HTMLDivElement | null>(null);
    const [bodyHeight, setBodyHeight] = useState<number | null>(null);
    const [heightAnimReady, setHeightAnimReady] = useState<boolean>(false);
    const hasInitialMeasureRef = useRef<boolean>(false);

    const [pos, setPos] = useState<{
      top: number;
      left: number;
      width: number;
      viewportHeight: number;
    } | null>(null);
    const [liveNow, setLiveNow] = useState<Date>(() => new Date());
    const [isChangelogsMaximized, setIsChangelogsMaximized] = useState<boolean>(true);
    const [expandedChangelogDates, setExpandedChangelogDates] = useState<Record<string, boolean>>(() => {
      const latestDate = CHANGELOG_DATE_GROUPS[0]?.dateLabel;
      return latestDate ? { [latestDate]: true } : {};
    });
    const [minimizedChangelogIds, setMinimizedChangelogIds] = useState<Record<string, boolean>>({});
    const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
      getSystemNotificationPermission()
    );
    const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(() => getNotificationPrefs());
    const [isAlertsSettingsOpen, setIsAlertsSettingsOpen] = useState<boolean>(false);

    useEffect(() => {
      const syncPerm = () => setNotifPermission(getSystemNotificationPermission());
      const syncPrefs = () => setNotifPrefs(getNotificationPrefs());
      window.addEventListener(NOTIFICATION_PERMISSION_CHANGE_EVENT, syncPerm);
      window.addEventListener(NOTIFICATION_PREFS_CHANGE_EVENT, syncPrefs);
      window.addEventListener('focus', syncPerm);
      return () => {
        window.removeEventListener(NOTIFICATION_PERMISSION_CHANGE_EVENT, syncPerm);
        window.removeEventListener(NOTIFICATION_PREFS_CHANGE_EVENT, syncPrefs);
        window.removeEventListener('focus', syncPerm);
      };
    }, []);

    const areAllChangelogGroupsExpanded = useMemo(
      () =>
        isChangelogsMaximized &&
        CHANGELOG_DATE_GROUPS.every((g) => Boolean(expandedChangelogDates[g.dateLabel])) &&
        Object.values(minimizedChangelogIds).every((v) => !v),
      [isChangelogsMaximized, expandedChangelogDates, minimizedChangelogIds]
    );

    const handleToggleAllChangelogs = useCallback(() => {
      if (areAllChangelogGroupsExpanded) {
        setIsChangelogsMaximized(true);
        setExpandedChangelogDates({});
        setMinimizedChangelogIds({});
      } else {
        const allOpen: Record<string, boolean> = {};
        CHANGELOG_DATE_GROUPS.forEach((g) => {
          allOpen[g.dateLabel] = true;
        });
        setIsChangelogsMaximized(true);
        setExpandedChangelogDates(allOpen);
        setMinimizedChangelogIds({});
      }
    }, [areAllChangelogGroupsExpanded]);

    const handleToggleChangelogDate = useCallback((dateLabel: string) => {
      setExpandedChangelogDates((prev) => ({
        ...prev,
        [dateLabel]: !prev[dateLabel],
      }));
    }, []);

    const handleToggleChangelogEntry = useCallback((entryId: string) => {
      setMinimizedChangelogIds((prev) => ({
        ...prev,
        [entryId]: !prev[entryId],
      }));
    }, []);

    const [blurTransitionSpeed] = useBlurTransitionSpeed();
    const blurTimings = useMemo(
      () => getBlurTransitionTimings(blurTransitionSpeed),
      [blurTransitionSpeed]
    );

    const maxBodyHeight = useMemo(() => {
      if (typeof window === 'undefined') return 430;
      const vh = pos?.viewportHeight ?? window.innerHeight;
      const top = pos?.top ?? 64;
      const chromeAllowance = 114;
      return Math.max(180, Math.min(430, Math.round(vh * 0.62), vh - top - chromeAllowance - 14));
    }, [pos]);

    const handleSelectTab = useCallback((nextTab: NotificationTab) => {
      setActiveTab((prevTab) => {
        if (prevTab === nextTab) return prevTab;
        const order: NotificationTab[] = ['general', 'timetable', 'exams', 'tasks', 'board'];
        const prevIdx = order.indexOf(prevTab);
        const nextIdx = order.indexOf(nextTab);
        setTabDirection(nextIdx >= prevIdx ? 1 : -1);
        return nextTab;
      });
    }, []);
    const [selectedBoardStageFilter, setSelectedBoardStageFilter] = useState<string>('all');

    const handleTabPanelRef = useCallback((node: HTMLDivElement | null) => {
      if (!node) return;
      const tabId = node.dataset.notificationTab as NotificationTab | undefined;
      if (tabId) {
        panelNodesRef.current[tabId] = node;
        if (tabId === activeTabRef.current) {
          setActivePanelEl(node);
        }
      }
    }, []);

    // Real-time 10-second tick while popover is open so countdowns & auto-discard stay live
    useEffect(() => {
      if (!isOpen) return;
      setLiveNow(new Date());
      const interval = window.setInterval(() => {
        setLiveNow(new Date());
      }, 10000);
      return () => window.clearInterval(interval);
    }, [isOpen]);

    // Position the popover directly below the header bell icon, clamped inside the viewport
    useEffect(() => {
      if (!isOpen) return;

      const updatePosition = (event?: Event) => {
        if (
          event?.type === 'scroll' &&
          event.target instanceof Node &&
          panelRef.current?.contains(event.target)
        ) {
          return;
        }
        const anchor = anchorRef.current;
        const rect = anchor ? anchor.getBoundingClientRect() : null;
        const hasVisibleAnchor = Boolean(
          rect &&
            rect.width > 0 &&
            rect.height > 0 &&
            rect.bottom > 0 &&
            rect.top < window.innerHeight
        );
        const width = Math.min(448, window.innerWidth - 20);
        const margin = 10;
        let left =
          hasVisibleAnchor && rect
            ? rect.right - width + 14
            : Math.round((window.innerWidth - width) / 2);
        left = Math.max(margin, Math.min(window.innerWidth - width - margin, left));
        const top =
          hasVisibleAnchor && rect ? Math.max(margin, rect.bottom + 14) : 84;
        const viewportHeight = window.innerHeight;
        setPos((prev) =>
          prev &&
          prev.top === top &&
          prev.left === left &&
          prev.width === width &&
          prev.viewportHeight === viewportHeight
            ? prev
            : { top, left, width, viewportHeight }
        );
      };

      updatePosition();

      const handleOutsidePointerDown = (e: MouseEvent) => {
        const target = e.target as Node | null;
        if (
          target &&
          !panelRef.current?.contains(target) &&
          !anchorRef.current?.contains(target)
        ) {
          onClose();
        }
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      };

      window.addEventListener('resize', updatePosition, { passive: true });
      window.addEventListener('scroll', updatePosition, { passive: true, capture: true });
      document.addEventListener('mousedown', handleOutsidePointerDown);
      window.addEventListener('keydown', handleKeyDown, true);
      return () => {
        window.removeEventListener('resize', updatePosition);
        window.removeEventListener('scroll', updatePosition, { capture: true });
        document.removeEventListener('mousedown', handleOutsidePointerDown);
        window.removeEventListener('keydown', handleKeyDown, true);
      };
    }, [isOpen, anchorRef, onClose]);

    const [pauseRevision, setPauseRevision] = useState(0);

    useEffect(() => {
      const bump = () => setPauseRevision((v) => v + 1);
      const onStorage = (e: StorageEvent) => {
        if (e.key === TIMETABLE_PAUSE_STORAGE_KEY || e.key === null) bump();
      };
      window.addEventListener(TIMETABLE_PAUSE_EVENT, bump);
      window.addEventListener('storage', onStorage);
      return () => {
        window.removeEventListener(TIMETABLE_PAUSE_EVENT, bump);
        window.removeEventListener('storage', onStorage);
      };
    }, []);

    const { timetableItems, examItems, taskItems, boardNotifItems } = useMemo(
      () => buildLiveTabNotifications(scheduleFeed, liveNow),
      [scheduleFeed, liveNow, pauseRevision]
    );

    const generalItems = useMemo(
      () =>
        notifications.filter(
          (item) => (!item.tab || item.tab === 'general') && !dismissedIds.has(item.id)
        ),
      [notifications, dismissedIds]
    );

    const visibleTimetable = useMemo(
      () => timetableItems.filter((item) => !dismissedIds.has(item.id)),
      [timetableItems, dismissedIds]
    );

    const visibleExams = useMemo(
      () => examItems.filter((item) => !dismissedIds.has(item.id)),
      [examItems, dismissedIds]
    );

    const visibleTasks = useMemo(
      () => taskItems.filter((item) => !dismissedIds.has(item.id)),
      [taskItems, dismissedIds]
    );

    const visibleBoardItems = useMemo(
      () => boardNotifItems.filter((item) => !dismissedIds.has(item.id)),
      [boardNotifItems, dismissedIds]
    );

    const activeList = useMemo(() => {
      switch (activeTab) {
        case 'timetable':
          return visibleTimetable;
        case 'exams':
          return visibleExams;
        case 'tasks':
          return visibleTasks;
        case 'board':
          return visibleBoardItems;
        default:
          return generalItems;
      }
    }, [activeTab, generalItems, visibleTimetable, visibleExams, visibleTasks, visibleBoardItems]);

    const allTabItems = useMemo(
      () => [...generalItems, ...visibleTimetable, ...visibleExams, ...visibleTasks, ...visibleBoardItems],
      [generalItems, visibleTimetable, visibleExams, visibleTasks, visibleBoardItems]
    );

    const unreadCount = useMemo(
      () => allTabItems.filter((n) => !readIds.has(n.id)).length,
      [allTabItems, readIds]
    );

    const dailyStats = useMemo(() => {
      const map = scheduleFeed?.dailyStudySeconds || {};
      const todayKey = toLocalDateKey(liveNow);
      const yesterday = new Date(
        liveNow.getFullYear(),
        liveNow.getMonth(),
        liveNow.getDate() - 1
      );
      const yesterdayKey = toLocalDateKey(yesterday);
      const todaySecs = map[todayKey] || 0;
      const yesterdaySecs = map[yesterdayKey] || 0;
      const allTasks = scheduleFeed?.tasks || [];
      const completedTasks = allTasks.filter((t) => t.completed).length;
      const streakDays = computeActiveStreakDays(map, liveNow);
      const copy = buildEncouragementCopy({
        todaySecs,
        yesterdaySecs,
        completedTasks,
        totalTasks: allTasks.length,
        streakDays,
      });

      return {
        todayLabel: formatShortStudyDuration(todaySecs),
        yesterdayLabel: formatShortStudyDuration(yesterdaySecs),
        todaySecs,
        yesterdaySecs,
        completedTasks,
        totalTasks: allTasks.length,
        streakDays,
        copy,
      };
    }, [scheduleFeed?.dailyStudySeconds, scheduleFeed?.tasks, liveNow]);

    const enterDuration = Math.max(0.18, blurTimings.eclipseInSec * 0.8);
    const exitDuration = Math.max(0.14, blurTimings.eclipseOutSec);

    const {
      wrapperRef: smoothWrapperRef,
      contentRef: smoothContentRef,
      scrollToPosition,
    } = useChatSmoothScroll<HTMLDivElement, HTMLDivElement>({
      enabled: Boolean(smoothScroll && isOpen && pos && scrollContainerNode),
      deps: [
        activeTab,
        bodyHeight,
        generalItems.length,
        visibleTimetable.length,
        visibleExams.length,
        visibleTasks.length,
        isChangelogsMaximized,
        expandedChangelogDates,
        minimizedChangelogIds,
      ],
      resetKey: `${isOpen ? 'open' : 'closed'}:${activeTab}`,
    });

    const handleScrollContainerRef = useCallback(
      (node: HTMLDivElement | null) => {
        scrollContainerRef.current = node;
        smoothWrapperRef.current = node;
        setScrollContainerNode(node);
      },
      [smoothWrapperRef]
    );

    // Reset scroll position strictly when opening or changing category tab
    useLayoutEffect(() => {
      if (!isOpen) return;
      scrollToPosition(0, true);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    }, [isOpen, activeTab, scrollToPosition]);

    // Keep track of the currently visible tab panel node and measure its unscaled height
    useLayoutEffect(() => {
      if (!isOpen || !pos) return;
      const node = panelNodesRef.current[activeTab];
      if (node) {
        setActivePanelEl(node);
        const naturalHeight = Math.ceil(Math.max(node.offsetHeight, node.scrollHeight));
        const clamped = Math.min(naturalHeight, maxBodyHeight);
        if (clamped > 0) {
          setBodyHeight((prev) => (prev === clamped ? prev : clamped));
          if (!hasInitialMeasureRef.current) {
            hasInitialMeasureRef.current = true;
            requestAnimationFrame(() => {
              setHeightAnimReady(true);
            });
          }
        }
      }
    }, [isOpen, pos, activeTab, maxBodyHeight]);

    useEffect(() => {
      if (!isOpen || !activePanelEl) return;

      const syncMeasuredHeight = () => {
        const naturalHeight = Math.ceil(
          Math.max(activePanelEl.offsetHeight, activePanelEl.scrollHeight)
        );
        const clamped = Math.min(naturalHeight, maxBodyHeight);
        if (clamped > 0) {
          setBodyHeight((prev) => (prev === clamped ? prev : clamped));
        }
      };

      syncMeasuredHeight();

      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(syncMeasuredHeight);
      observer.observe(activePanelEl);
      return () => observer.disconnect();
    }, [isOpen, activePanelEl, maxBodyHeight]);

    const tabSlideVariants = useMemo(
      () => ({
        enter: (dir: number) => ({
          opacity: 0,
          x: dir * 14,
        }),
        center: {
          opacity: 1,
          x: 0,
        },
        exit: (dir: number) => ({
          opacity: 0,
          x: dir * -14,
        }),
      }),
      []
    );

    const { cycle: activeCycle, festivalTheme } = useEclipseCycle();

    const renderKindIcon = (item: AppNotificationItem) => {
      switch (item.kind) {
        case 'exam':
          return <GraduationCap className="w-3.5 h-3.5" />;
        case 'timetable':
          return <Clock className="w-3.5 h-3.5" />;
        case 'calendar':
          return <CalendarClock className="w-3.5 h-3.5" />;
        case 'planner':
          return <Clock className="w-3.5 h-3.5" />;
        case 'source':
          return <AlertTriangle className="w-3.5 h-3.5" />;
        case 'task':
          return <CheckCircle2 className="w-3.5 h-3.5" />;
        case 'reminder':
          return <BellRing className="w-3.5 h-3.5" />;
        case 'alarm':
          return <AlarmClock className="w-3.5 h-3.5" />;
        case 'timer':
          return <Timer className="w-3.5 h-3.5" />;
        case 'feature':
          if (item.iconKind === 'monthly-recap') {
            return (
              <EclipseMoonIcon
                size={15}
                cycleId={activeCycle.id}
                festivalTheme={festivalTheme}
              />
            );
          }
          if (item.iconKind === 'low-end') {
            return <Gauge className="w-3.5 h-3.5" />;
          }
          if (item.iconKind === 'encrypted-aet') {
            return <ShieldCheck className="w-3.5 h-3.5" />;
          }
          return <MousePointerClick className="w-3.5 h-3.5" />;
        case 'board':
          return <Kanban className="w-3.5 h-3.5" />;
        default:
          return <Layers className="w-3.5 h-3.5" />;
      }
    };

    const filterTabs: Array<{
      id: NotificationTab;
      label: string;
      count: number;
    }> = [
      { id: 'general', label: 'General', count: generalItems.length },
      { id: 'timetable', label: 'Timetable', count: visibleTimetable.length },
      { id: 'exams', label: 'Exams', count: visibleExams.length },
      { id: 'tasks', label: 'Tasks', count: visibleTasks.length },
      { id: 'board', label: 'Board', count: scheduleFeed?.boardState?.items?.length || visibleBoardItems.length },
    ];

    if (typeof document === 'undefined') return null;

    const renderNotificationRow = (item: AppNotificationItem) => {
      const isUnread = !readIds.has(item.id);
      const isFeatured = Boolean(item.featured);
      const isScheduleHighlighted = item.highlightMode === 'highlighted';
      const isScheduleNormal = item.highlightMode === 'normal';
      const canToggleTask = item.kind === 'task' && Boolean(item.taskId) && Boolean(scheduleFeed?.onToggleTask);

      return (
        <motion.div
          key={item.id}
          layout="position"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, x: 14, transition: { duration: 0.15 } }}
          onClick={() => {
            onMarkRead(item.id);
            if (item.onAction) {
              item.onAction();
              onClose();
            }
          }}
          className={`group relative w-full text-left px-3 py-2.5 rounded-2xl border transition-colors flex items-start gap-2.5 ${
            item.onAction ? 'cursor-pointer' : 'cursor-default'
          } ${
            isFeatured
              ? darkMode
                ? 'bg-white/[0.07] hover:bg-white/[0.1]'
                : 'bg-white/90 hover:bg-white'
              : isScheduleNormal
              ? darkMode
                ? 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.06]'
                : 'bg-white/65 border-slate-200/80 hover:bg-white/90'
              : isScheduleHighlighted
              ? darkMode
                ? 'bg-white/[0.07] hover:bg-white/[0.1]'
                : 'bg-white/85 hover:bg-white'
              : isUnread
              ? darkMode
                ? 'bg-white/[0.06] border-white/12 hover:bg-white/[0.09]'
                : 'bg-white/75 border-slate-200/90 hover:bg-white'
              : darkMode
              ? 'bg-transparent border-transparent hover:bg-white/[0.04] hover:border-white/[0.08]'
              : 'bg-transparent border-transparent hover:bg-slate-900/[0.035] hover:border-slate-200/70'
          }`}
          style={
            isFeatured
              ? {
                  background: darkMode
                    ? `linear-gradient(135deg, ${activePalette.primary}1c, ${activePalette.accent}12)`
                    : `linear-gradient(135deg, ${activePalette.primary}18, ${activePalette.accent}10)`,
                  borderColor: `${activePalette.primary}58`,
                  boxShadow: darkMode
                    ? `0 10px 24px -14px ${activePalette.primary}66, inset 0 1px 0 rgba(255,255,255,0.14)`
                    : `0 10px 22px -14px ${activePalette.primary}45, inset 0 1px 0 rgba(255,255,255,0.92)`,
                }
              : isScheduleNormal
              ? undefined
              : isScheduleHighlighted
              ? item.isLive
                ? {
                    background: darkMode
                      ? `linear-gradient(135deg, ${activePalette.primary}20, ${activePalette.accent}12)`
                      : `linear-gradient(135deg, ${activePalette.primary}16, ${activePalette.accent}0c)`,
                    borderColor: `${activePalette.primary}85`,
                    boxShadow: darkMode
                      ? `0 8px 22px -12px ${activePalette.primary}70, inset 0 1px 0 rgba(255,255,255,0.12)`
                      : `0 8px 20px -12px ${activePalette.primary}45, inset 0 1px 0 rgba(255,255,255,0.85)`,
                  }
                : {
                    backgroundColor: darkMode
                      ? `${activePalette.primary}14`
                      : `${activePalette.primary}0d`,
                    borderColor: item.urgent
                      ? 'rgba(244, 63, 94, 0.48)'
                      : `${activePalette.primary}58`,
                    boxShadow: darkMode
                      ? `0 6px 18px -14px ${activePalette.primary}55`
                      : `0 6px 16px -14px ${activePalette.primary}38`,
                  }
              : item.isLive
              ? {
                  borderColor: `${activePalette.primary}70`,
                  backgroundColor: darkMode
                    ? `${activePalette.primary}12`
                    : `${activePalette.primary}0d`,
                }
              : isUnread
              ? {
                  borderColor: item.urgent
                    ? 'rgba(244, 63, 94, 0.34)'
                    : `${activePalette.primary}40`,
                }
              : undefined
          }
        >
          {canToggleTask ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMarkRead(item.id);
                if (item.taskId) {
                  scheduleFeed?.onToggleTask?.(item.taskId);
                }
              }}
              className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 transition cursor-pointer ${
                darkMode
                  ? 'bg-white/[0.05] border-white/15 text-slate-300 hover:border-white/35 hover:text-white'
                  : 'bg-slate-900/[0.04] border-slate-200 text-slate-600 hover:border-slate-400 hover:text-slate-900'
              }`}
              style={
                item.urgent
                  ? {
                      borderColor: 'rgba(244, 63, 94, 0.4)',
                      color: darkMode ? '#fda4af' : '#e11d48',
                    }
                  : { color: activePalette.primary }
              }
              title="Mark task done"
              aria-label={`Mark ${item.title} done`}
            >
              <Circle className="w-3.5 h-3.5" />
            </button>
          ) : (
            <div
              className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                isScheduleNormal
                  ? darkMode
                    ? 'bg-white/[0.045] border-white/10 text-slate-400'
                    : 'bg-slate-900/[0.04] border-slate-200/90 text-slate-500'
                  : item.urgent && !item.isLive
                  ? darkMode
                    ? 'bg-rose-500/15 border-rose-400/35 text-rose-300'
                    : 'bg-rose-50 border-rose-200 text-rose-600'
                  : darkMode
                  ? 'bg-white/[0.05] border-white/10 text-slate-300'
                  : 'bg-slate-900/[0.04] border-slate-200/90 text-slate-600'
              }`}
              style={
                isFeatured
                  ? {
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      borderColor: 'transparent',
                      color: '#0f172a',
                      boxShadow: `0 4px 12px -4px ${activePalette.primary}85`,
                    }
                  : isScheduleNormal
                  ? undefined
                  : isScheduleHighlighted
                  ? item.urgent && !item.isLive
                    ? undefined
                    : {
                        backgroundColor: `${activePalette.primary}24`,
                        borderColor: `${activePalette.primary}58`,
                        color: activePalette.primary,
                      }
                  : item.isLive || (!item.urgent && isUnread)
                  ? {
                      backgroundColor: `${activePalette.primary}1c`,
                      borderColor: `${activePalette.primary}45`,
                      color: activePalette.primary,
                    }
                  : undefined
              }
            >
              {renderKindIcon(item)}
            </div>
          )}

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <p
                  className={`text-xs truncate ${
                    isScheduleNormal
                      ? darkMode
                        ? 'font-semibold text-slate-200'
                        : 'font-semibold text-slate-800'
                      : darkMode
                      ? 'font-bold text-slate-100'
                      : 'font-bold text-slate-900'
                  }`}
                >
                  {item.title}
                </p>
                {item.badge && (
                  <span
                    className={`text-[9.5px] font-mono font-bold uppercase tracking-wider shrink-0 ${
                      isScheduleNormal
                        ? darkMode
                          ? 'text-slate-400'
                          : 'text-slate-500'
                        : ''
                    }`}
                    style={isScheduleNormal ? undefined : { color: activePalette.primary }}
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              {item.timeLabel && (
                <span
                  className={`text-[10px] font-mono tabular-nums shrink-0 ${
                    isScheduleNormal
                      ? darkMode
                        ? 'text-slate-400'
                        : 'text-slate-500'
                      : item.isLive
                      ? 'font-bold'
                      : item.urgent
                      ? 'text-rose-400 font-semibold'
                      : isScheduleHighlighted
                      ? 'font-bold'
                      : isFeatured
                      ? darkMode
                        ? 'text-slate-200 font-semibold'
                        : 'text-slate-700 font-semibold'
                      : darkMode
                      ? 'text-slate-400'
                      : 'text-slate-500'
                  }`}
                  style={
                    isScheduleNormal
                      ? undefined
                      : item.isLive || (isScheduleHighlighted && !item.urgent)
                      ? { color: activePalette.primary }
                      : undefined
                  }
                >
                  {item.timeLabel}
                </span>
              )}
            </div>
            <p
              className={`text-[11px] leading-snug mt-0.5 tabular-nums ${
                isFeatured ? 'line-clamp-3' : 'line-clamp-2'
              } ${
                isScheduleNormal
                  ? darkMode
                    ? 'text-slate-400'
                    : 'text-slate-500'
                  : darkMode
                  ? 'text-slate-300/90'
                  : 'text-slate-600'
              }`}
            >
              {item.subtitle}
            </p>

            {(item.ctaLabel && item.onCtaClick) || (item.secondaryCtaLabel && item.onSecondaryCtaClick) ? (
              <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                {item.ctaLabel && item.onCtaClick && (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMarkRead(item.id);
                      item.onCtaClick?.();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold text-slate-950 shadow-md cursor-pointer transition-all whitespace-nowrap"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      boxShadow: `0 6px 16px -6px ${activePalette.primary}85`,
                    }}
                  >
                    <span>{item.ctaLabel}</span>
                    <ArrowRight className="w-3 h-3" />
                  </motion.button>
                )}
                {item.secondaryCtaLabel && item.onSecondaryCtaClick && (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMarkRead(item.id);
                      item.onSecondaryCtaClick?.();
                      onClose();
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border cursor-pointer transition-all whitespace-nowrap ${
                      darkMode
                        ? 'bg-white/[0.06] border-white/15 text-slate-200 hover:bg-white/12'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>{item.secondaryCtaLabel}</span>
                  </motion.button>
                )}
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-1 shrink-0 mt-0.5">
            {isUnread && (
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isScheduleNormal
                    ? darkMode
                      ? 'bg-slate-400/70'
                      : 'bg-slate-400'
                    : ''
                }`}
                style={
                  isScheduleNormal
                    ? undefined
                    : {
                        backgroundColor:
                          item.urgent && !item.isLive ? '#f43f5e' : activePalette.primary,
                        boxShadow: `0 0 8px ${
                          item.urgent && !item.isLive ? '#f43f5e' : activePalette.primary
                        }`,
                      }
                }
              />
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDismiss(item.id);
              }}
              className={`w-5 h-5 rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ${
                darkMode
                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                  : 'text-slate-400 hover:text-slate-800 hover:bg-slate-900/[0.06]'
              }`}
              title="Dismiss"
              aria-label={`Dismiss ${item.title}`}
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </motion.div>
      );
    };

    const currentTabItemIds = activeList.map((i) => i.id);

    return createPortal(
      <AnimatePresence
        onExitComplete={() => {
          hasInitialMeasureRef.current = false;
          setHeightAnimReady(false);
          setBodyHeight(null);
          setActivePanelEl(null);
          setScrollContainerNode(null);
          panelNodesRef.current = {};
        }}
      >
        {isOpen && pos && (
          <motion.div
            ref={panelRef}
            key="header-notification-center"
            data-lenis-prevent
            data-lenis-prevent-wheel
            initial={{ opacity: 0, filter: 'blur(16px)', scale: 0.93, y: -10 }}
            animate={{ opacity: 1, filter: 'blur(0px)', scale: 1, y: 0 }}
            exit={{
              opacity: 0,
              filter: 'blur(14px)',
              scale: 0.95,
              y: -8,
              transition: { duration: exitDuration, ease: [0.32, 0, 0.24, 1] },
            }}
            transition={{ duration: enterDuration, ease: [0.16, 1, 0.3, 1] }}
            style={{
              position: 'fixed',
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              width: `${pos.width}px`,
              transformOrigin: 'top right',
              zIndex: 380,
              borderColor: darkMode
                ? `${activePalette.primary}45`
                : `${activePalette.primary}38`,
              boxShadow: darkMode
                ? `0 28px 64px -16px rgba(0, 0, 0, 0.85), 0 0 34px -10px ${activePalette.primary}38, inset 0 1px 0 rgba(255, 255, 255, 0.16)`
                : `0 24px 56px -14px rgba(15, 23, 42, 0.22), 0 0 26px -10px ${activePalette.primary}26, inset 0 1px 0 rgba(255, 255, 255, 0.96)`,
            }}
            className={`rounded-3xl border overflow-hidden flex flex-col backdrop-blur-2xl select-none ${
              darkMode
                ? 'bg-[#0b101d]/88 text-slate-100 border-white/15'
                : 'bg-white/92 text-slate-900 border-slate-200/90'
            }`}
            role="dialog"
            aria-label="Notifications"
          >
            {/* Liquid Glass Specular Rim & Ambient Accent Aura */}
            <div
              className="pointer-events-none absolute inset-x-6 top-0 h-px opacity-85 z-20"
              style={{
                background: `linear-gradient(90deg, transparent, rgba(255,255,255,0.52), ${activePalette.primary}75, transparent)`,
              }}
            />
            <div
              className="pointer-events-none absolute -top-14 -right-10 w-36 h-36 rounded-full blur-3xl opacity-25"
              style={{
                background: `radial-gradient(circle, ${activePalette.primary} 0%, ${activePalette.accent} 70%, transparent 100%)`,
              }}
            />

            {/* Header Row */}
            <div
              className={`relative z-10 flex items-center justify-between gap-2 px-4 py-3 border-b ${
                darkMode
                  ? 'border-white/10 bg-white/[0.025]'
                  : 'border-slate-200/80 bg-white/45'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-7 h-7 rounded-xl border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: `${activePalette.primary}20`,
                    borderColor: `${activePalette.primary}52`,
                    color: activePalette.primary,
                    boxShadow: darkMode
                      ? `0 0 14px -4px ${activePalette.primary}55, inset 0 1px 0 rgba(255,255,255,0.16)`
                      : `0 4px 10px -4px ${activePalette.primary}38`,
                  }}
                >
                  <Bell className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-bold tracking-tight whitespace-nowrap">
                      Notification Center
                    </h3>
                    {unreadCount > 0 && (
                      <span
                        className="text-[10.5px] font-mono font-bold tabular-nums"
                        style={{ color: activePalette.primary }}
                      >
                        {unreadCount} unread
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {unreadCount > 0 && (
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.94 }}
                    type="button"
                    onClick={() => onMarkAllRead(allTabItems.map((n) => n.id))}
                    className={`adaptive-icon-btn h-7 px-2 rounded-xl text-[10.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                      darkMode
                        ? 'text-slate-300 hover:text-white hover:bg-white/10'
                        : 'text-slate-600 hover:text-slate-950 hover:bg-slate-900/[0.06]'
                    }`}
                    title="Mark all as read"
                    aria-label="Mark all as read"
                  >
                    <CheckCheck className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                    <span className="mobile-hide-icon-text">Read all</span>
                  </motion.button>
                )}

                {currentTabItemIds.length > 0 && (
                  <motion.button
                    whileHover={{ scale: 1.07 }}
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={() => onClearAll(currentTabItemIds)}
                    className={`w-7 h-7 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                      darkMode
                        ? 'text-slate-400 hover:text-rose-300 hover:bg-rose-500/15'
                        : 'text-slate-500 hover:text-rose-600 hover:bg-rose-500/10'
                    }`}
                    title={`Clear ${activeTab} alerts`}
                    aria-label={`Clear ${activeTab} alerts`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </motion.button>
                )}

                <motion.button
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  type="button"
                  onClick={onClose}
                  className={`w-7 h-7 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                    darkMode
                      ? 'text-slate-400 hover:text-white hover:bg-white/10'
                      : 'text-slate-500 hover:text-slate-950 hover:bg-slate-900/[0.06]'
                  }`}
                  title="Close notifications"
                  aria-label="Close notifications"
                >
                  <X className="w-3.5 h-3.5" />
                </motion.button>
              </div>
            </div>

            {/* 4-Tab Segmented Navigation */}
            <div
              className={`relative z-10 px-2.5 py-2 border-b ${
                darkMode ? 'border-white/10' : 'border-slate-200/80'
              }`}
            >
              <div
                className={`flex items-center gap-0.5 p-0.5 rounded-xl border ${
                  darkMode
                    ? 'bg-white/[0.035] border-white/10 shadow-inner'
                    : 'bg-slate-900/[0.04] border-slate-200/90'
                }`}
                role="tablist"
                aria-label="Notification tabs"
              >
                {filterTabs.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => handleSelectTab(tab.id)}
                      className={`relative flex-auto min-w-0 px-2 py-1.5 text-[10.5px] font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-center gap-1 ${
                        isActive
                          ? darkMode
                            ? 'text-white'
                            : 'text-slate-950'
                          : darkMode
                          ? 'text-slate-400 hover:text-slate-200'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="header-notification-tab-pill"
                          transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                          className="absolute inset-0 rounded-lg border"
                          style={{
                            backgroundColor: `${activePalette.primary}24`,
                            borderColor: `${activePalette.primary}58`,
                            boxShadow: darkMode
                              ? `inset 0 1px 0 rgba(255,255,255,0.16), 0 0 12px -4px ${activePalette.primary}45`
                              : `inset 0 1px 0 rgba(255,255,255,0.9), 0 2px 8px -4px ${activePalette.primary}30`,
                          }}
                        />
                      )}
                      <span className="relative z-10 truncate">{tab.label}</span>
                      {tab.count > 0 && tab.id !== 'general' && (
                        <span
                          className="relative z-10 font-mono text-[9.5px] tabular-nums opacity-85"
                          style={isActive ? { color: activePalette.primary } : undefined}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Tab Body (Spring-animated length across categories) */}
            <motion.div
              className="relative z-10 overflow-hidden"
              initial={false}
              animate={bodyHeight !== null ? { height: bodyHeight } : undefined}
              transition={
                heightAnimReady
                  ? { type: 'spring', stiffness: 360, damping: 32, mass: 0.78 }
                  : { duration: 0 }
              }
            >
              <div
                ref={handleScrollContainerRef}
                data-chat-scroll-container="true"
                data-lenis-prevent
                className="relative overflow-y-auto overflow-x-hidden overscroll-contain [overflow-anchor:none] [scroll-behavior:auto] touch-pan-y"
                style={{
                  height: bodyHeight !== null ? '100%' : 'auto',
                  maxHeight: `${maxBodyHeight}px`,
                  WebkitOverflowScrolling: 'touch',
                }}
              >
                <div ref={smoothContentRef} className="relative overflow-hidden [overflow-anchor:none]">
                  <AnimatePresence mode="popLayout" initial={false} custom={tabDirection}>
                    <motion.div
                      key={activeTab}
                      data-notification-tab={activeTab}
                      ref={handleTabPanelRef}
                      custom={tabDirection}
                      variants={tabSlideVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={{ duration: 0.21, ease: [0.22, 1, 0.36, 1] }}
                      className="w-full p-2.5 space-y-2.5"
                    >
                      {activeTab === 'general' ? (
                <>
                  {/* Short Previous & Current Day Stats + Encouragement */}
                  <div
                    onClick={() => {
                      if (scheduleFeed?.onJumpToAnalytics) {
                        scheduleFeed.onJumpToAnalytics();
                        onClose();
                      }
                    }}
                    className={`rounded-2xl border p-3 transition-colors ${
                      scheduleFeed?.onJumpToAnalytics ? 'cursor-pointer' : ''
                    } ${
                      darkMode
                        ? 'bg-white/[0.045] border-white/10 hover:bg-white/[0.07]'
                        : 'bg-white/80 border-slate-200/90 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <TrendingUp
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: activePalette.primary }}
                          />
                          <p className="text-xs font-bold truncate">{dailyStats.copy.headline}</p>
                        </div>
                        <p
                          className={`text-[11px] leading-snug mt-0.5 ${
                            darkMode ? 'text-slate-300/90' : 'text-slate-600'
                          }`}
                        >
                          {dailyStats.copy.body}
                        </p>
                      </div>
                      {dailyStats.streakDays > 0 && (
                        <span
                          className="text-[10.5px] font-mono font-bold tabular-nums shrink-0 whitespace-nowrap"
                          style={{ color: activePalette.primary }}
                        >
                          {dailyStats.streakDays}d streak
                        </span>
                      )}
                    </div>

                    <div
                      className={`mt-2.5 pt-2.5 border-t grid grid-cols-3 gap-2 ${
                        darkMode ? 'border-white/10' : 'border-slate-200/80'
                      }`}
                    >
                      <div>
                        <p
                          className={`text-[10px] ${
                            darkMode ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          Yesterday
                        </p>
                        <p className="text-xs font-mono font-bold tabular-nums mt-0.5">
                          {dailyStats.yesterdayLabel}
                        </p>
                      </div>
                      <div>
                        <p
                          className={`text-[10px] ${
                            darkMode ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          Today
                        </p>
                        <p
                          className="text-xs font-mono font-bold tabular-nums mt-0.5"
                          style={{ color: activePalette.primary }}
                        >
                          {dailyStats.todayLabel}
                        </p>
                      </div>
                      <div>
                        <p
                          className={`text-[10px] ${
                            darkMode ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          Tasks
                        </p>
                        <p className="text-xs font-mono font-bold tabular-nums mt-0.5">
                          {dailyStats.completedTasks}/{dailyStats.totalTasks} done
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* System Alerts, Timers, Timetable Tasks & Alarm Notification Controls */}
                  <div
                    className={`rounded-2xl border p-2.5 transition-colors ${
                      darkMode
                        ? 'bg-white/[0.04] border-white/10'
                        : 'bg-white/80 border-slate-200/90'
                    }`}
                    style={
                      notifPermission === 'default'
                        ? { borderColor: `${activePalette.primary}55` }
                        : undefined
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setIsAlertsSettingsOpen((v) => !v)}
                        className="flex items-center gap-2 min-w-0 text-left cursor-pointer hover:opacity-85 transition"
                        aria-expanded={isAlertsSettingsOpen}
                      >
                        <BellRing
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: activePalette.primary }}
                        />
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold truncate">
                            {notifPermission === 'granted'
                              ? notifPrefs.enabled
                                ? 'Live Alerts Active'
                                : 'Live Alerts Paused'
                              : notifPermission === 'denied'
                              ? 'Browser Alerts Blocked (In-App Active)'
                              : 'Enable Timer, Alarm & Timetable Alerts'}
                          </p>
                          <p className={`text-[10px] truncate ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                            Timers · Reminders · Alarms · Timetable ({notifPrefs.timetableLeadMinutes}m lead)
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {notifPermission === 'default' && (
                          <button
                            type="button"
                            onClick={() => void requestSystemNotificationPermission()}
                            className="px-2.5 py-1 rounded-xl text-[10px] font-bold text-slate-950 cursor-pointer shadow-xs whitespace-nowrap"
                            style={{
                              background: activePalette.isSolid
                                ? activePalette.primary
                                : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                            }}
                          >
                            Allow Alerts
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsAlertsSettingsOpen((v) => !v)}
                          className={`p-1 rounded-lg transition cursor-pointer ${
                            darkMode
                              ? 'text-slate-400 hover:text-white hover:bg-white/10'
                              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                          }`}
                          aria-label="Configure alert preferences"
                          title="Configure alerts"
                        >
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-150 ${
                              isAlertsSettingsOpen ? 'rotate-0' : '-rotate-90'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    <AnimatePresence initial={false}>
                      {isAlertsSettingsOpen && (
                        <motion.div
                          key="notif-prefs-drawer"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.16, ease: 'easeOut' }}
                          className={`overflow-hidden mt-2.5 pt-2.5 border-t space-y-2 ${
                            darkMode ? 'border-white/10' : 'border-slate-200/80'
                          }`}
                        >
                          <div className="grid grid-cols-2 gap-1.5">
                            {(
                              [
                                { key: 'timers', label: 'Timers' },
                                { key: 'reminders', label: 'Reminders' },
                                { key: 'timetableTasks', label: 'Timetable Tasks' },
                                { key: 'alarms', label: 'Alarms' },
                              ] as const
                            ).map((opt) => {
                              const active = notifPrefs.enabled && notifPrefs[opt.key];
                              return (
                                <button
                                  key={opt.key}
                                  type="button"
                                  onClick={() =>
                                    saveNotificationPrefs({
                                      enabled: true,
                                      [opt.key]: !notifPrefs[opt.key],
                                    })
                                  }
                                  className={`px-2.5 py-1.5 rounded-xl border text-[10.5px] font-semibold flex items-center justify-between gap-2 transition cursor-pointer ${
                                    active
                                      ? darkMode
                                        ? 'bg-white/[0.07] text-white'
                                        : 'bg-white text-slate-950 shadow-2xs'
                                      : darkMode
                                      ? 'bg-white/[0.02] border-white/10 text-slate-400'
                                      : 'bg-slate-50 border-slate-200 text-slate-500'
                                  }`}
                                  style={active ? { borderColor: `${activePalette.primary}60` } : undefined}
                                >
                                  <span className="truncate">{opt.label}</span>
                                  <span
                                    className="text-[9.5px] font-mono font-bold"
                                    style={active ? { color: activePalette.primary } : undefined}
                                  >
                                    {active ? 'ON' : 'OFF'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                            <div className="flex items-center gap-1">
                              <span className={`text-[10px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                                Timetable lead
                              </span>
                              {[5, 10, 15].map((mins) => {
                                const selected = notifPrefs.timetableLeadMinutes === mins;
                                return (
                                  <button
                                    key={mins}
                                    type="button"
                                    onClick={() => saveNotificationPrefs({ timetableLeadMinutes: mins })}
                                    className={`px-1.5 py-0.5 rounded-md border text-[10px] font-mono tabular-nums cursor-pointer transition ${
                                      selected
                                        ? 'font-bold text-slate-950'
                                        : darkMode
                                        ? 'border-white/12 text-slate-300 hover:bg-white/10'
                                        : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                                    }`}
                                    style={
                                      selected
                                        ? {
                                            backgroundColor: activePalette.primary,
                                            borderColor: activePalette.primary,
                                          }
                                        : undefined
                                    }
                                  >
                                    {mins}m
                                  </button>
                                );
                              })}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  saveNotificationPrefs({ soundEnabled: !notifPrefs.soundEnabled })
                                }
                                className={`px-2 py-1 rounded-lg border text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition ${
                                  darkMode
                                    ? 'bg-white/[0.04] border-white/12 text-slate-200 hover:bg-white/10'
                                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                                }`}
                                title="Toggle chime sounds"
                              >
                                {notifPrefs.soundEnabled ? (
                                  <Volume2 className="w-3 h-3" style={{ color: activePalette.primary }} />
                                ) : (
                                  <VolumeX className="w-3 h-3" />
                                )}
                                <span>{notifPrefs.soundEnabled ? 'Sound On' : 'Muted'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  if (notifPermission === 'default') {
                                    void requestSystemNotificationPermission().then(() => {
                                      void sendSystemNotification({
                                        category: 'reminders',
                                        title: 'Aether Alerts Ready',
                                        body: 'Timers, reminders, alarms, and timetable task alerts will notify you here.',
                                        badge: 'TEST ALERT',
                                        sound: 'reminder',
                                        tag: 'aether-test-alert',
                                      });
                                    });
                                  } else {
                                    void sendSystemNotification({
                                      category: 'reminders',
                                      title: 'Aether Alerts Ready',
                                      body: 'Timers, reminders, alarms, and timetable task alerts will notify you here.',
                                      badge: 'TEST ALERT',
                                      sound: 'reminder',
                                      tag: 'aether-test-alert',
                                    });
                                  }
                                }}
                                className={`px-2 py-1 rounded-lg border text-[10px] font-semibold cursor-pointer transition ${
                                  darkMode
                                    ? 'bg-white/[0.04] border-white/12 text-slate-200 hover:bg-white/10'
                                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                Test Alert
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Active System Notices / Featured Highlights */}
                  {generalItems.length > 0 && (
                    <div className="space-y-1">
                      <AnimatePresence initial={false}>
                        {generalItems.map(renderNotificationRow)}
                      </AnimatePresence>
                    </div>
                  )}

                  {/* Update Changelogs — Separated by Date Added, Minimizable & Maximizable */}
                  <div
                    className={`rounded-2xl border p-3 ${
                      darkMode
                        ? 'bg-white/[0.03] border-white/10'
                        : 'bg-slate-50/80 border-slate-200/80'
                    }`}
                  >
                    <div className={`flex items-center justify-between gap-2 ${isChangelogsMaximized ? 'pb-2.5' : ''}`}>
                      <button
                        type="button"
                        onClick={() => setIsChangelogsMaximized((prev) => !prev)}
                        className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer hover:opacity-85 transition"
                        aria-expanded={isChangelogsMaximized}
                        title={isChangelogsMaximized ? 'Minimize changelogs' : 'Maximize changelogs'}
                      >
                        <History
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: activePalette.primary }}
                        />
                        <h4 className="text-[11px] font-bold tracking-tight">
                          Update Changelogs
                        </h4>
                        <span
                          className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                            darkMode
                              ? 'bg-white/[0.06] text-slate-300'
                              : 'bg-slate-200/70 text-slate-700'
                          }`}
                        >
                          {APP_CHANGELOGS.length}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            window.dispatchEvent(new CustomEvent('aether-open-release-changelog'));
                            onClose();
                          }}
                          className={`adaptive-icon-btn px-2 py-0.5 rounded-lg border text-[10px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                            darkMode
                              ? 'bg-white/[0.04] border-white/10 text-slate-200 hover:text-white hover:bg-white/[0.09]'
                              : 'bg-white/80 border-slate-200 text-slate-700 hover:text-slate-950 hover:bg-white'
                          }`}
                          style={{ borderColor: `${activePalette.primary}45` }}
                          title="Open full What's New Changelog popup"
                          aria-label="Open full What's New Changelog popup"
                        >
                          <Sparkles className="w-2.5 h-2.5 shrink-0" style={{ color: activePalette.primary }} />
                          <span className="mobile-hide-icon-text">Full Log</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleToggleAllChangelogs}
                          className={`adaptive-icon-btn px-2 py-0.5 rounded-lg border text-[10px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                            darkMode
                              ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:bg-white/[0.09]'
                              : 'bg-white/80 border-slate-200 text-slate-700 hover:text-slate-950 hover:bg-white'
                          }`}
                          title={
                            areAllChangelogGroupsExpanded
                              ? 'Minimize all changelog dates'
                              : 'Maximize all changelog dates'
                          }
                          aria-label={
                            areAllChangelogGroupsExpanded
                              ? 'Minimize all changelog dates'
                              : 'Maximize all changelog dates'
                          }
                        >
                          {areAllChangelogGroupsExpanded ? (
                            <>
                              <Minimize2 className="w-2.5 h-2.5 shrink-0" style={{ color: activePalette.primary }} />
                              <span className="mobile-hide-icon-text">Minimize All</span>
                            </>
                          ) : (
                            <>
                              <Maximize2 className="w-2.5 h-2.5 shrink-0" style={{ color: activePalette.primary }} />
                              <span className="mobile-hide-icon-text">Maximize All</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsChangelogsMaximized((prev) => !prev)}
                          className={`p-1 rounded-lg transition cursor-pointer ${
                            darkMode
                              ? 'text-slate-400 hover:text-white hover:bg-white/10'
                              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                          }`}
                          aria-label={
                            isChangelogsMaximized ? 'Minimize update changelogs' : 'Maximize update changelogs'
                          }
                          title={isChangelogsMaximized ? 'Minimize section' : 'Maximize section'}
                        >
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${
                              isChangelogsMaximized ? 'rotate-0' : '-rotate-90'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    <AnimatePresence initial={false}>
                      {isChangelogsMaximized && (
                        <motion.div
                          key="changelogs-body"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                          className="overflow-hidden space-y-2"
                        >
                          {CHANGELOG_DATE_GROUPS.map((group, groupIdx) => {
                            const isDateExpanded = Boolean(expandedChangelogDates[group.dateLabel]);
                            const isLatestDate = groupIdx === 0;
                            return (
                              <div
                                key={group.dateLabel}
                                className={`rounded-xl border transition-colors ${
                                  darkMode
                                    ? 'bg-slate-950/35 border-white/[0.08]'
                                    : 'bg-white/75 border-slate-200/80'
                                }`}
                                style={
                                  isLatestDate
                                    ? {
                                        borderColor: `${activePalette.primary}45`,
                                        boxShadow: `inset 0 1px 0 ${activePalette.primary}18`,
                                      }
                                    : undefined
                                }
                              >
                                <button
                                  type="button"
                                  onClick={() => handleToggleChangelogDate(group.dateLabel)}
                                  className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:opacity-90 transition"
                                  aria-expanded={isDateExpanded}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border shrink-0"
                                      style={
                                        isLatestDate
                                          ? {
                                              borderColor: `${activePalette.primary}55`,
                                              backgroundColor: `${activePalette.primary}18`,
                                              color: activePalette.primary,
                                            }
                                          : darkMode
                                          ? {
                                              borderColor: 'rgba(255,255,255,0.12)',
                                              backgroundColor: 'rgba(255,255,255,0.05)',
                                              color: '#cbd5e1',
                                            }
                                          : {
                                              borderColor: 'rgba(148,163,184,0.35)',
                                              backgroundColor: 'rgba(241,245,249,0.9)',
                                              color: '#334155',
                                            }
                                      }
                                    >
                                      {group.dateLabel}
                                    </span>
                                    <span
                                      className={`text-[10.5px] font-semibold truncate ${
                                        darkMode ? 'text-slate-300' : 'text-slate-700'
                                      }`}
                                    >
                                      {group.entries.length}{' '}
                                      {group.entries.length === 1 ? 'update added' : 'updates added'}
                                    </span>
                                  </div>

                                  <span
                                    className={`inline-flex items-center gap-1 text-[10px] font-medium shrink-0 ${
                                      darkMode ? 'text-slate-400' : 'text-slate-500'
                                    }`}
                                  >
                                    <span>{isDateExpanded ? 'Minimize' : 'Maximize'}</span>
                                    <ChevronDown
                                      className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                        isDateExpanded ? 'rotate-0' : '-rotate-90'
                                      }`}
                                    />
                                  </span>
                                </button>

                                <AnimatePresence initial={false}>
                                  {isDateExpanded && (
                                    <motion.div
                                      key={`date-group-${group.dateLabel}`}
                                      initial={{ height: 0, opacity: 0 }}
                                      animate={{ height: 'auto', opacity: 1 }}
                                      exit={{ height: 0, opacity: 0 }}
                                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                                      className={`overflow-hidden border-t divide-y ${
                                        darkMode
                                          ? 'border-white/[0.08] divide-white/[0.07]'
                                          : 'border-slate-200/80 divide-slate-200/70'
                                      }`}
                                    >
                                      {group.entries.map((entry) => {
                                        const isEntryMinimized = Boolean(minimizedChangelogIds[entry.id]);
                                        return (
                                          <div key={entry.id} className="px-2.5 py-2">
                                            <button
                                              type="button"
                                              onClick={() => handleToggleChangelogEntry(entry.id)}
                                              className="w-full flex items-center justify-between gap-2 text-left cursor-pointer group/chg"
                                              aria-expanded={!isEntryMinimized}
                                              title={
                                                isEntryMinimized
                                                  ? 'Maximize changelog item'
                                                  : 'Minimize changelog item'
                                              }
                                            >
                                              <p
                                                className={`text-[11.5px] font-semibold truncate ${
                                                  darkMode ? 'text-slate-100' : 'text-slate-900'
                                                }`}
                                              >
                                                {entry.title}
                                              </p>
                                              <div className="flex items-center gap-1.5 shrink-0">
                                                <span
                                                  className="text-[10px] font-mono tabular-nums whitespace-nowrap"
                                                  style={
                                                    entry.tag === 'Latest'
                                                      ? { color: activePalette.primary }
                                                      : undefined
                                                  }
                                                >
                                                  {entry.tag}
                                                </span>
                                                <ChevronDown
                                                  className={`w-3 h-3 transition-transform duration-150 ${
                                                    darkMode
                                                      ? 'text-slate-400 group-hover/chg:text-white'
                                                      : 'text-slate-500 group-hover/chg:text-slate-900'
                                                  } ${isEntryMinimized ? '-rotate-90' : 'rotate-0'}`}
                                                />
                                              </div>
                                            </button>

                                            <AnimatePresence initial={false}>
                                              {!isEntryMinimized && (
                                                <motion.div
                                                  key={`chg-desc-${entry.id}`}
                                                  initial={{ height: 0, opacity: 0 }}
                                                  animate={{ height: 'auto', opacity: 1 }}
                                                  exit={{ height: 0, opacity: 0 }}
                                                  transition={{ duration: 0.15, ease: 'easeOut' }}
                                                  className={`overflow-hidden text-[11px] leading-snug mt-1 ${
                                                    darkMode ? 'text-slate-400' : 'text-slate-600'
                                                  }`}
                                                >
                                                  <p>{entry.summary}</p>
                                                  {entry.changes && entry.changes.length > 0 && (
                                                    <ul className="mt-1.5 space-y-0.5 pl-3.5 list-disc text-[10.5px] opacity-90">
                                                      {entry.changes.map((item, idx) => (
                                                        <li key={idx}>{item}</li>
                                                      ))}
                                                    </ul>
                                                  )}
                                                </motion.div>
                                              )}
                                            </AnimatePresence>
                                          </div>
                                        );
                                      })}
                                    </motion.div>
                                  )}
                                </AnimatePresence>
                              </div>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </>
              ) : activeTab === 'board' ? (() => {
                const boardCols = scheduleFeed?.boardState?.columns || [];
                const boardItemsAll = scheduleFeed?.boardState?.items || [];
                const activeCols =
                  selectedBoardStageFilter === 'all'
                    ? boardCols
                    : boardCols.filter((c) => c.id === selectedBoardStageFilter);
                return (
                  <div className="space-y-2.5">
                    {/* Compact Liquid Glass Mock of the Dashboard Kanban Board Card */}
                    <div
                      className={`rounded-2xl border p-3 space-y-2.5 ${
                        darkMode
                          ? 'bg-white/[0.045] border-white/12'
                          : 'bg-white/85 border-slate-200/90 shadow-xs'
                      }`}
                    >
                      {/* Board Card Header */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className="w-6 h-6 rounded-lg border flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: `${activePalette.primary}18`,
                              borderColor: `${activePalette.primary}45`,
                              color: activePalette.primary,
                            }}
                          >
                            <Kanban className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">Kanban Board Overview</p>
                            <p className={`text-[10px] font-mono tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                              {boardCols.length} stages · {boardItemsAll.length} {boardItemsAll.length === 1 ? 'card' : 'cards'}
                            </p>
                          </div>
                        </div>

                        {scheduleFeed?.onJumpToDashboard && (
                          <button
                            type="button"
                            onClick={() => {
                              scheduleFeed.onJumpToDashboard?.();
                              onClose();
                            }}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 transition cursor-pointer shrink-0 ${
                              darkMode
                                ? 'bg-white/[0.06] border-white/12 text-slate-200 hover:bg-white/12'
                                : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            <span>Open Board</span>
                            <ArrowRight className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>

                      {/* Stage Pipeline Filter Strip */}
                      {boardCols.length > 0 && (
                        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                          <button
                            type="button"
                            onClick={() => setSelectedBoardStageFilter('all')}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold whitespace-nowrap transition cursor-pointer ${
                              selectedBoardStageFilter === 'all'
                                ? darkMode
                                  ? 'bg-white/15 border-white/25 text-white'
                                  : 'bg-slate-900 text-white border-slate-900'
                                : darkMode
                                ? 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            All ({boardItemsAll.length})
                          </button>
                          {boardCols.map((col) => {
                            const count = boardItemsAll.filter((it) => it.columnId === col.id).length;
                            const isSelected = selectedBoardStageFilter === col.id;
                            return (
                              <button
                                key={col.id}
                                type="button"
                                onClick={() => setSelectedBoardStageFilter(col.id)}
                                style={
                                  isSelected
                                    ? {
                                        borderColor: col.color,
                                        backgroundColor: `${col.color}22`,
                                      }
                                    : undefined
                                }
                                className={`px-2 py-1 rounded-lg border text-[10px] font-semibold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                                  isSelected
                                    ? darkMode
                                      ? 'text-white'
                                      : 'text-slate-950'
                                    : darkMode
                                    ? 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-white/20'
                                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                                }`}
                              >
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: col.color }}
                                />
                                <span>{col.title}</span>
                                <span className="font-mono text-[9px] opacity-75 tabular-nums">{count}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Horizontal Mini Kanban Column Board Mock Preview */}
                      {boardCols.length > 0 && (
                        <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                          {boardCols.slice(0, 3).map((col) => {
                            const colCards = boardItemsAll.filter((it) => it.columnId === col.id);
                            return (
                              <div
                                key={`mini-col-${col.id}`}
                                onClick={() => setSelectedBoardStageFilter(col.id)}
                                className={`rounded-xl border p-2 space-y-1.5 cursor-pointer transition ${
                                  darkMode
                                    ? 'bg-slate-950/55 border-white/10 hover:border-white/20'
                                    : 'bg-slate-50/90 border-slate-200/80 hover:border-slate-300'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <div className="flex items-center gap-1 min-w-0">
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{ backgroundColor: col.color }}
                                    />
                                    <span className="text-[10px] font-bold truncate">{col.title}</span>
                                  </div>
                                  <span className={`text-[9.5px] font-mono tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {colCards.length}
                                  </span>
                                </div>
                                <div className="space-y-1">
                                  {colCards.length === 0 ? (
                                    <div className={`text-[9px] italic opacity-55 py-1`}>
                                      Empty
                                    </div>
                                  ) : (
                                    colCards.slice(0, 2).map((card) => (
                                      <div
                                        key={`mini-card-${card.id}`}
                                        className={`rounded-md px-1.5 py-1 border-l-2 text-[9.5px] font-medium truncate ${
                                          darkMode
                                            ? 'bg-white/[0.05] text-slate-200'
                                            : 'bg-white text-slate-800 shadow-2xs'
                                        }`}
                                        style={{ borderLeftColor: card.color || col.color }}
                                      >
                                        {card.title}
                                      </div>
                                    ))
                                  )}
                                  {colCards.length > 2 && (
                                    <div className={`text-[9px] font-mono opacity-65 pl-1`}>
                                      +{colCards.length - 2} more
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Interactive Board Items List matching the Tasks Notification Feed */}
                    {boardItemsAll.length === 0 ? (
                      <div
                        className={`px-4 py-5 text-center space-y-1.5 rounded-2xl border border-dashed ${
                          darkMode ? 'border-white/10 text-slate-400' : 'border-slate-200 text-slate-500'
                        }`}
                      >
                        <p className="text-xs font-semibold">Your board has no cards yet</p>
                        <p className="text-[11px] opacity-80">
                          Add cards inside the Dashboard Board widget and track or advance stages live here.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {activeCols.map((col) => {
                          const colItems = boardItemsAll.filter((it) => it.columnId === col.id);
                          if (colItems.length === 0) return null;
                          return colItems.map((bItem) => {
                            const accent = bItem.color || col.color;
                            const checklistTotal = bItem.checklist?.length || 0;
                            const checklistDone = bItem.checklist?.filter((ch) => ch.done).length || 0;
                            const nextTarget = resolveBoardCompletionTarget(bItem, boardCols).targetColumn;
                            return (
                              <div
                                key={`board-mock-row-${bItem.id}`}
                                onClick={() => {
                                  if (scheduleFeed?.onJumpToDashboard) {
                                    scheduleFeed.onJumpToDashboard();
                                    onClose();
                                  }
                                }}
                                style={{
                                  borderColor: `${accent}40`,
                                }}
                                className={`group rounded-2xl border px-3 py-2.5 flex items-center justify-between gap-2.5 transition cursor-pointer ${
                                  darkMode
                                    ? 'bg-white/[0.045] hover:bg-white/[0.08]'
                                    : 'bg-white/85 hover:bg-white shadow-2xs'
                                }`}
                              >
                                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                  <span
                                    className="w-1 self-stretch rounded-full shrink-0 my-0.5"
                                    style={{ backgroundColor: accent }}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <p className={`text-xs font-bold truncate ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                                        {bItem.title}
                                      </p>
                                      <span
                                        className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-md border shrink-0"
                                        style={{
                                          borderColor: `${col.color}55`,
                                          backgroundColor: `${col.color}18`,
                                          color: col.color,
                                        }}
                                      >
                                        {col.title}
                                      </span>
                                    </div>
                                    {(bItem.notes || checklistTotal > 0) && (
                                      <p className={`text-[10.5px] mt-0.5 truncate ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {checklistTotal > 0 ? `Checklist ${checklistDone}/${checklistTotal}` : ''}
                                        {checklistTotal > 0 && bItem.notes ? ' · ' : ''}
                                        {bItem.notes || ''}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                {nextTarget && scheduleFeed?.onAdvanceBoardItem && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      scheduleFeed.onAdvanceBoardItem?.(bItem.id);
                                    }}
                                    className={`px-2 py-1 rounded-xl border text-[10px] font-semibold flex items-center gap-1 shrink-0 transition cursor-pointer ${
                                      darkMode
                                        ? 'bg-white/[0.06] border-white/12 text-slate-200 hover:bg-white/14'
                                        : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                                    }`}
                                    title={`Move card to ${nextTarget.title}`}
                                  >
                                    <ArrowRightCircle className="w-3 h-3" style={{ color: nextTarget.color }} />
                                    <span className="truncate max-w-[78px]">{nextTarget.title}</span>
                                  </button>
                                )}
                              </div>
                            );
                          });
                        })}
                      </div>
                    )}
                  </div>
                );
              })() : activeList.length === 0 ? (
                <div
                  className={`px-4 py-8 text-center space-y-2 ${
                    darkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  <div
                    className={`w-10 h-10 mx-auto rounded-2xl border flex items-center justify-center ${
                      darkMode
                        ? 'bg-white/[0.04] border-white/10 text-slate-400'
                        : 'bg-slate-900/[0.04] border-slate-200/80 text-slate-500'
                    }`}
                  >
                    <Sparkles className="w-4 h-4" style={{ color: activePalette.primary }} />
                  </div>
                  <p className="text-xs font-semibold">
                    {activeTab === 'timetable'
                      ? 'Today & tomorrow are clear'
                      : activeTab === 'exams'
                      ? 'No upcoming exams'
                      : 'No pending tasks'}
                  </p>
                  <p className="text-[11px] opacity-80">
                    {activeTab === 'timetable'
                      ? 'Classes and calendar events for today (highlighted) and tomorrow appear here. Past items are automatically discarded.'
                      : activeTab === 'exams'
                      ? 'Upcoming and active exams appear here in real time. Past exams are automatically discarded.'
                      : 'Active and upcoming tasks appear here in real time. Completed and past-due tasks are cleared.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <div
                    className={`flex items-center justify-between px-1 pb-1 text-[10px] font-mono tabular-nums ${
                      darkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    <span>
                      {activeTab === 'timetable'
                        ? 'Today (highlighted) & tomorrow'
                        : activeTab === 'exams'
                        ? 'Live & upcoming exams'
                        : 'Active & upcoming tasks'}
                    </span>
                    <span>Elapsed items discarded</span>
                  </div>
                  <AnimatePresence initial={false}>
                    {activeList.map(renderNotificationRow)}
                  </AnimatePresence>
                </div>
              )}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body
    );
  }
);
