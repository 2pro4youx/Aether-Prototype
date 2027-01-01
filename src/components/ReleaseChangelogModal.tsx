import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  Bot,
  Cpu,
  Gauge,
  Keyboard,
  Layers,
  Sliders,
  Sparkles,
  X,
  CheckCircle2,
  BookOpen,
} from 'lucide-react';
import { ColorPalette } from '../types';
import { getBlurTransitionTimings, useBlurTransitionSpeed } from '../utils/blurTransitionSpeed';
import { useLowEndMode } from '../utils/lowEndMode';
import { getReadableAccentTextColor } from '../utils/contrastUtils';

interface ReleaseChangelogModalProps {
  isOpen: boolean;
  onClose: () => void;
  activePalette: ColorPalette;
  darkMode: boolean;
}

type ChangelogCategory =
  | 'all'
  | 'navigation'
  | 'performance'
  | 'appearance'
  | 'workspace'
  | 'ai';

interface ReleaseSection {
  id: string;
  category: Exclude<ChangelogCategory, 'all'>;
  releaseGroup: 'dec25-late' | 'dec25-core' | 'dec24-dec23';
  dateLabel: string;
  tag: string;
  title: string;
  summary: string;
  bullets: string[];
}

export const RELEASE_CHANGELOG_SECTIONS: ReleaseSection[] = [
  {
    id: 'rel-v280-quiz-fib-50q-inline-eclipse',
    category: 'ai',
    releaseGroup: 'dec25-late',
    dateLabel: 'Jan 1, 2027 · v2.80',
    tag: 'v2.80 Update',
    title: 'Quiz Lab Rename, Fill in the Blank Mode, 50-Question Scale & Floating Horizontal Eclipse Dock',
    summary:
      'Update (v2.80): renames Source FAQ to Quiz across Studio Generators and Saved Creations, adds interactive Fill in the Blank questions, expands Quiz sizes cleanly up to 50 questions with multi-batch generation, and launches Ask Eclipse inside an animated floating horizontal Aether liquid-glass dock directly below your open Quiz without closing it.',
    bullets: [
      'Source FAQ Renamed to Quiz — Updated Studio Generators, configurator controls, saved item tags, and exports cleanly from Source FAQ to Quiz.',
      'Fill in the Blank Question Type & 50-Question Scale — Added interactive Fill in the Blank recall questions (making 8 question formats in a balanced 4×2 grid) alongside incremental size presets (3–50) and reliable chunked generation up to 50 questions.',
      'Inline Floating Horizontal Eclipse Below Quiz — Clicking Ask Eclipse smoothly reveals a matching liquid-glass horizontal Eclipse panel directly beneath the active Quiz card—complete with Hint Only, Step-by-Step, and follow-up chat—while keeping the Quiz open above.',
    ],
  },
  {
    id: 'rel-v279-mindmap-diagram-ide-launch',
    category: 'ai',
    releaseGroup: 'dec25-late',
    dateLabel: 'Jan 1, 2027 · v2.79',
    tag: 'v2.79 Major Update',
    title: 'Dual-Mode Mindmap Chooser, Crossing-Free Multi-Port Diagrams & Zero-Ghost Open IDE Launch',
    summary:
      'Major Update (v2.79): adds a Mindmap style chooser (Roadmap of Topics vs. Concept Revision Mindmap with every topic abstracted in brief balanced phrases/sentences), reworks Diagram & Mindmap connectors with crossing-free staggered lanes, multi-port attachment sites, Card & Box defaults, hold-drag left-click marquee selection, OLED Exit contrast, and pinned non-wrapping toolbars, and upgrades Open IDE launch & file/folder creation with immediate blank rename focus and untitled (index).(ext) fallback.',
    bullets: [
      'Roadmap vs. Concept Revision Mindmap Chooser — Clicking Mindmap lets you choose a sequential Topic Roadmap or an abstracted Concept Revision Mindmap covering every topic proportionally with brief high-recall phrases and concise one-sentence takeaways, displayed purely as an interactive Diagram Map.',
      'Reworked Crossing-Free Diagram Connectors & Multi-Port Blocks — Upgraded DiagramBlock with multiple connection sites per edge, staggered horizontal/vertical routing lanes with rounded orthogonal or clamped Bezier curves, crossing halos, branch-matched colors, and Card/Box default block shapes.',
      'Fullscreen-Parity Non-Fullscreen Viewing, Marquee & Contrast — View generated diagrams cleanly without page scrollbars with working right-click hold-and-drag panning and scroll-to-zoom, hold-drag left click for rectangular marquee multi-select, keep shape/layout buttons grouped with Exit pinned top-right, and auto-adapt Exit/Close contrast on OLED & every theme.',
      'Single-File Creator Studio IDE Launch & Zero-Ghost Rename — Launching Open IDE via Creator Studio starts with a single root file prompting immediate inline rename; creating any new file or folder auto-focuses an empty rename box with zero filler/ghost text and falls back to untitled (index).(last_lang_ext) if skipped.',
    ],
  },
  {
    id: 'rel-v278-open-ide-alerts-board-notif-liquid-glass',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 31, 2026 · v2.78',
    tag: 'v2.78 Update',
    title: 'Standalone Liquid Glass Open IDE, Native Timer/Alarm/Timetable Alerts, Board Notifications & Mobile Refinement',
    summary:
      'Update (v2.78): turns Open IDE into a standalone Creator Studio Liquid Glass workspace with New Folder controls, drag-and-drop file import, internal tree rearrangement, and frosted animated right-click Download menus; adds live Board card previews inside Notification Center; dispatches native alerts for Timers, Reminders, Alarms, and Timetable classes; and keeps Eclipse accessible on mobile without desktop selection chrome.',
    bullets: [
      'Standalone Liquid Glass Open IDE (No Cross-Sync) — Moved Open IDE out of Studio Generators into Creator Studio as an independent VS Code Liquid Glass workspace with File & Folder creation buttons, external drag-and-drop file import, drag-and-drop file/folder rearrangement, and spring-animated right-click context menus with Download, Rename, Duplicate, and Move to Root.',
      'Board Card Preview in Notification Center — View live Board column summaries and task previews alongside Tasks directly inside the top Notification Center menu.',
      'Native Timer, Alarm, Reminder & Timetable Notifications — Fires instant notifications when countdown timers or reminders complete, when alarms ring, and ahead of scheduled Timetable sessions.',
      'Mobile Layout & Persistent Eclipse — Excludes desktop selection controls from mobile layouts while keeping Eclipse anchored cleanly and always accessible.',
    ],
  },
  {
    id: 'rel-v277-new-year-eclipse-perf-glow',
    category: 'ai',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 31, 2026 · v2.77',
    tag: 'v2.77 Update',
    title: '15s Eclipse New Year, Studio Weightage Profiles (15p/30p/55p), QnA Ask Eclipse & Clickable Source Tags',
    summary:
      'Update (v2.77): adds Basic (~15p), Concept (~30p), and Understanding (~55p) depth weightage profiles for Essential Notes & Briefing Docs, adds Studio Generator Stop controls, fixes QnA generation with an Ask Eclipse launcher, makes tagged sources clickable across all three AI agents, ships standalone Privacy Policy / Terms HTML pages & downloadable SVG/PNG logos, celebrates January 1 with a 15-second Eclipse show, and polishes Eclipse & Workspaces Studio animations.',
    bullets: [
      'Essential Notes & Briefing Doc Weightage Profiles — Pick Basic (~15 pages, ±5 SD default), Concept (~30 pages conceptual depth), or Understanding (~55 pages maximum-depth paragraphs, step-by-step walkthroughs & worked examples) via a responsive depth selector powered by multi-part expansion.',
      'Studio Generator Stop Controls, QnA Repair & Ask Eclipse — Stop long syntheses or FAQ builds anytime, generate complete QnA sets cleanly without broken JSON/truncated arrays, hide raw source text under questions, and tap Ask Eclipse to jump straight into Eclipse with that prompt.',
      'Clickable Tagged Source Redirection — Source tags cited across Eclipse, Gemini Workspace, and Aether Studio open the referenced source document directly in one click.',
      '15-Second Eclipse New Year, Legal Policies & Official Logo — Auto-plays the 4-act 15-second Eclipse celebration at 12:00 AM / throughout Jan 1, exposes standalone /privacy.html & /terms.html pages and SVG/PNG logo downloads in Settings & Auth, and smooths Eclipse & Workspaces Studio motion.',
    ],
  },
  {
    id: 'rel-v276-source-faq-lab-vscode-terminal-rework',
    category: 'ai',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 30, 2026 · v2.76',
    tag: 'v2.76 Major Update',
    title: 'Interactive Source FAQ Lab, Coding IDE with 12 Hidden Tests & VS Code Integrated PTY Terminal',
    summary:
      'Major Update (v2.76): completely reworks Source FAQ into a liquid-glass animated interactive lab (MCQ, MSQ, T/F, Assertion & Reason, QnA, Case Study, and Coding Questions with configurable FAQ size, an open VS Code IDE, 12 hidden sample test cases, and optimal solution reveal) while upgrading Aether-Note code blocks with 4-space Tab indent, language-aware bracket/quote auto-completion, local container runtime execution (eliminating 502/404 errors), and a real VS Code inline interactive PTY Terminal.',
    bullets: [
      'Reworked Source FAQ Pop-Up Lab & Configurable Size — Clicking Source FAQ launches a smooth liquid-glass configurator supporting MCQ, MSQ (multi-select), True/False, Assertion & Reason, QnA, Case Study, and Coding Questions alongside custom FAQ sizes (1–20 questions) and difficulty focus covering hard/vast cross-source topics and foundational essentials without repetition or out-of-context drift.',
      'Interactive Answer Modes, QnA/Case Study Reveal & Open Coding IDE — MCQ, MSQ, T/F, and A&R feature animated option cards with dual-coded feedback; QnA & Case Study provide structured Reveal Answer drawers right beneath each prompt; Coding Questions deliver Problem Spec, Input/Output format, Operations, Sample Tests, an embedded VS Code IDE, 12 hidden sample test cases checked via single-compile evaluation, and Optimal Answer reveal.',
      'VS Code Code Block Authoring Parity — Tab inserts 4 spaces (with Shift+Tab block outdent and Enter 3-line bracket/tag expansion) paired with language-aware bracket, quote, Python triple-quote docstring, C/C++ #include <>, and HTML closing tag auto-completion.',
      'Genuine VS Code Inline Terminal & Local Server PTY Execution — Replaced separate stdin boxes with a true inline terminal cursor wired to real streaming server PTY sessions (/api/code/session/start) for C, C++, Python 3, Bash, and Node.js, eliminating sandbox 502/404 errors and supporting live scanf/cin/input prompts in real time.',
    ],
  },
  {
    id: 'rel-v275-pro-trial-pdf-eclipse-generator-polish',
    category: 'ai',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 30, 2026 · v2.75',
    tag: 'v2.75 Update',
    title: 'Pro-Tier Essential Notes Failover, Overflow-Free PDF Covers, Clean Generator Cards & Eclipse Launch Fix',
    summary:
      'Update (v2.75): resolves Essential Notes synthesis timeouts on Pro Trial & mixed-tier keys with automatic best-available Gemini model failover, eliminates cover-page text overflows and redundant source lists on Reference PDFs, streamlines Studio Generator cards by removing Notes/PDF Book/Time tags, and fixes the Eclipse Agent chatbox glitch on launch.',
    bullets: [
      'Best-Available Pro-Tier Failover for Essential Notes — Automatically selects the strongest responsive model for your active key tier (cascading smoothly across Carbon, Neon, Argon, Hydrogen, Helium, and Flash Lite) with expanded timeout budgets to prevent Pro Trial stalls and 429 quota failures.',
      'Overflow-Free NotebookLM Cover & Starting Page — Cleaned starting cover metadata to remove noisy source/subject clutter, added dynamic multi-step cover title scaling, and clamped horizontal/vertical cover bounds so long titles never clip.',
      'Cleaner Studio Generator Grid — Removed redundant Notes, PDF Book, and Time corner tag pills from the Essential Notes, Briefing Doc, and Study Guide cards in Aether Studio.',
      'Eclipse Agent Launch Stability Fix — Scoped resize containment strictly to active view-mode transitions so opening or docking Eclipse never triggers layout glitches inside the floating chatbox.',
    ],
  },
  {
    id: 'rel-v274-studio-pdf-note-synthesis',
    category: 'ai',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 29, 2026 · v2.74',
    tag: 'v2.74 Major Update',
    title: 'Multi-Source Note Synthesis Algorithm, NotebookLM PDF Engine & Studio Generator Rework',
    summary:
      'Major Update (v2.74): introduces an intelligent multi-source note synthesis & interpretation algorithm across all three AIs (Essential Notes + automated Aether-Note Section/Page creation), upgrades PDF export to full Google NotebookLM Reference Book quality, reworks Studio Generators into a two-part layout with per-workspace Saved Studio Creations, upgrades Study Guides with all topics/subtopics and study times, temporarily disables Audio Overview (In Development), and adds Library folder nesting with Linux font parity.',
    bullets: [
      'Better Note Generation & Interpretation Algorithm (Essential Notes across All 3 AIs) — Fairly scans every active/attached source, retains authoritative bookish wording where clear, expands overly abstracted concepts into thorough pedagogical explanations, removes cross-source duplicates, merges complementary insights into unified Markdown, and can auto-create organized Aether-Note Sections & Pages.',
      'NotebookLM-Grade Reference PDF Generation — Rebuilt in-app PDF generation across Aether Studio, Gemini Workspace, and Eclipse with a dual-stripe Cover Page, dynamic 2-pass Table of Contents with exact page numbers, running headers/footers, navy/amber typography hierarchy, bordered zebra tables with repeating headers on overflow, shaded callout blocks, code frames, and crisp WinAnsi typography.',
      'Two-Part Studio Generator Rework & Saved Creations — Split Studio Generators cleanly into compact 1-click generators above (Essential Notes, Briefing Doc PDF, Study Guide, Topics Covered, Source FAQ) and a persisted Saved Studio Creations list below with 1-click Open, NotebookLM PDF Preview/Download, Aether-Note Export, and Delete.',
      'All-Topics Time-Budgeted Study Guide & Exhaustive Briefing PDFs — Study Guide now lists every topic and subtopic across all sources with estimated study time required for each item; Briefing Doc covers every portion across all sources and auto-compiles an instant NotebookLM Reference PDF.',
      'Audio Overview Paused (In Development) & Library Enhancements — Temporarily disabled Audio Overview with an In Dev badge while under active development, alongside Workspaces Studio spring physics in Library, folder-in-folder / header Back & breadcrumb drag-and-drop, and desktop Linux installed font parity.',
    ],
  },
  {
    id: 'rel-v273-mobile-cod-clock-smooth-eclipse',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 29, 2026 · v2.73',
    tag: 'v2.73 Update',
    title: 'Silky Aether-Note Spring Glides, COD Clock Telemetry, Mobile Vertical Workspace Studio & Scroll Locks',
    summary:
      'Update (v2.73): removes Aether-Note dock transition jitter via synchronous pre-paint spring interpolation, rolls back Eclipse open/close animations to stutter-free GPU springs, locks bottom-most message scroll across view-mode shifts, always opens Eclipse chats at the bottom, redesigns Clock Hub in full-height COD HUD style with seconds and a Liquid Glass format/timezone Settings popup, scales mobile container fonts +15%, and converts mobile Workspace Studio to vertical scroll with hold-to-drag reordering.',
    bullets: [
      'Buttery Aether-Note ⇄ Eclipse Mode Glides — Synchronized Aether-Note block canvas transforms directly before browser paint and matched spring stiffness/damping across Default, Vertical, and Horizontal Eclipse view modes with zero 1-frame snap.',
      'Pre-Clock Eclipse Open/Close & Bottom-Locked Chats — Removed heavy backdrop blur open/close stutter in favor of crisp GPU springs, always opens chats scrolled to the bottom, and keeps the bottom-most message pinned cleanly across every frame of view-mode resizing.',
      'Full-Height COD Clock HUD & Liquid Glass Settings — Removed the Clock Hub Back button so the tactical COD time container fills the top space with live seconds and a top-right Settings gear launching a Liquid Glass 12hr/24hr and system/custom timezone switcher.',
      'Mobile +15% Font Scale & Vertical Workspace Studio — Boosted container typography readability by 15% on mobile viewports and upgraded mobile Workspace Studio to smooth up/down vertical scrolling with press-and-hold card reordering.',
    ],
  },
  {
    id: 'rel-v272-clock-board-polish-fix',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 29, 2026 · v2.72',
    tag: 'v2.72 Minor Fix',
    title: '12hr Timer Dial, Percentage & Loop Clocks, Drag-Reorder Board Categories & Launcher Polish',
    summary:
      'Minor Fix (v2.72): extends the Eclipse radial Timer dial to 12 hours, calculates countdown progress by remaining percentage while removing extra second dots, loops Stopwatch fills clockwise every minute, enlarges clock graphics and expands Clock Hub 2×2 options to fill the container, adds Workspace Studio drag-reordering & direct delete on Board categories, and removes the extra launcher utility button.',
    bullets: [
      '12hr Timer Dial, Percentage Countdown & Clockwise Stopwatch Loop — Timer setup hour hand now scales cleanly up to 12hr; circular countdown arcs drain strictly by remaining percentage without redundant second indicators across clock modes; Stopwatch sweeps clockwise from 0 to 12 per completed minute and loops seamlessly; and clock graphics are larger with Clock Hub 2×2 options filling the full container.',
      'Board Category Drag-Reorder & Direct Delete — Reorder Board category columns via horizontal drag-and-drop powered by Workspace Studio card spring physics, and delete Board categories directly from each column header.',
      'Minimized Launcher Utility Cleanup — Removed the redundant utility chevron button from the minimized Eclipse capsule.',
      'Changelog & Documentation Reorganization — Updated changelog and README to v2.72 (Minor Fix) with only the latest update above Overview, a quick-jump navigation table, and synced previous updates archived below.',
    ],
  },
  {
    id: 'rel-v271-board-presets-clock-reminders-fix',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 28, 2026 · v2.71',
    tag: 'v2.71 Update',
    title: 'Board & Dashboard Presets, Clock-Integrated Reminders & Popup Retract Fixes',
    summary:
      'Bug Fixes & Content Addition Enhancement (v2.71): adds Board-equipped Dashboard layouts, two extra category presets inside Board, Eclipse Board & Tasks-to-Board controls, Clock-integrated vertical Reminders (removing the header Bell), and smooth popup retraction that fixes minimized launcher stretching.',
    bullets: [
      'Board & Dashboard Presets — Added Kanban Command and Sprint Flow Board Dashboard presets, plus Agile Sprint (Backlog · To-Do · In Progress · Review · Done) and Priority Horizon (Now · Next · Later · Done) category presets inside the Board header with smart item mapping.',
      'Eclipse Board Controls & Task Moving — Ask Eclipse to organize Board columns, add/move items, or move tasks directly from your Tasks card onto the Board card while keeping stages synced.',
      'Clock-Integrated Vertical Reminders — Removed the Eclipse header Bell icon and integrated Reminders into Clock Studio alongside Timer, Stopwatch, and Alarm in a clean top-to-bottom vertical card stack.',
      'Popup Stretch Fix & Smooth Content Retraction — Fixed the minimized Eclipse launcher container stretching bug on bubble close and added synchronized blur/fade/slide exit animations for all inner popup content while respecting timer stay-visible rules.',
    ],
  },
  {
    id: 'rel-v269-eclipse-clock-studio',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 28, 2026 · v2.69',
    tag: 'v2.69 Update',
    title: 'Eclipse Clock Studio, Circular Moon Dial Popups & Direct Reminder Engine',
    summary:
      'Moving Aether to v2.69 with a blur-animated Eclipse Clock Studio (live glowing timezone readout + Timer, Stopwatch & Alarm cards), an aesthetic minimized circular Moon clock popup with smart 3s/pinned visibility rules & automated progress alerts, and fixed app-side reminders with concise confirmations.',
    bullets: [
      'Eclipse Clock Studio — Tap the Clock button beside the voice waveform icon to blur-morph the message pane into a centered glowing real-time clock in your local timezone paired with responsive Timer, Stopwatch, and Alarm cards across Default, Vertical, and Horizontal view modes.',
      'Aesthetic Circular Moon Clock Popup — Minimized active timers and ringing alarms display a ticking circular progress dial with centered monospace digits over a dim palette-tinted Moon that grows dynamically as time elapses.',
      'Smart Timer Popup Rules & Automated Checkpoints — Small timers (≤3m) remain visible on the launcher while longer timers use the 3s auto-collapse fallback, surface non-AI automated checkpoint reminders as time passes, and pop back up continuously in the final 60 seconds.',
      'Fixed Reminder Engine & Concise Confirmations — Deterministic app-side parsing handles timers, alarms, and timed reminders reliably (even offline) with tighter scheduler precision and crisp "<activity> set for <time>" replies.',
    ],
  },
  {
    id: 'rel-v268-board-eclipse-reminders',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 28, 2026 · v2.68',
    tag: 'v2.68 Update',
    title: 'Kanban Board Card, Eclipse Timed Reminders & 3s Auto-Dismiss Glimpse Bubble',
    summary:
      'Moving Aether to v2.68 with a tactile Trello & Notion-inspired Dashboard Board featuring color-coded categories and one-click progression across columns, plus Eclipse timed reminders and a 3-second auto-dismissing minimized reply glimpse bubble.',
    bullets: [
      'New Dashboard Board Card — Organize tasks across custom color-coded categories (defaulting to To-Do, In Progress, Done) with header glow accents, column reordering, checklists, notes, and fluid drag-and-drop.',
      'One-Click Stage Progression — Clicking Done on a Board card advances it smoothly into the next category column (To-Do → In Progress → Done) with spring layout motion and celebration feedback upon reaching the final stage.',
      'Eclipse Timed Reminders — Ask Eclipse to schedule timed reminders directly in chat; track active countdowns inside the Eclipse popup header and acknowledge or snooze alerts when they fire.',
      'Minimized Eclipse Glimpse Bubble (3s Auto-Dismiss) — Fresh Eclipse responses and triggered reminders expand cleanly inside the minimized Eclipse launcher bubble and automatically collapse after 3 seconds unless hovered.',
    ],
  },
  {
    id: 'rel-v265-minor-camera-pdf-analytics-sidebar',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 28, 2026 · v2.65',
    tag: 'v2.65 Minor Update',
    title: 'Mobile Camera Multi-Photo Attach, Gemini Image-to-PDF, Analytics Workspace Type & Quiet Sidebar Switching',
    summary:
      'A focused minor update bringing a mobile Camera option for multi-photo uploads, direct Image-to-PDF compilation in Gemini Studio, Most Used Workspace Type tracking in Analytics, and distraction-free edge-sidebar window switching.',
    bullets: [
      'Mobile Camera Multi-Photo Attach — Pressing + Attach on mobile in Gemini Studio, Aether Studio, and Eclipse now offers a Camera option alongside Files & Gallery, plus a quick + Photo tray button to snap and queue multiple photos.',
      'Gemini Studio Image-to-PDF Export — Ask Gemini Studio to turn attached or recent photos into a PDF (or tap Make PDF in the attachment tray) to generate a real multi-page downloadable PDF document directly in chat.',
      'Analytics: Most Used Workspace Type — Replaced the top Audit Records KPI card with Most Used Workspace, tracking time and activity share across Aether-Note, Aether Studio, and Gemini Studio while preserving the Audit Ledger below.',
      'Quiet Edge-Sidebar Window Switching — Switching workspace windows using the edge sidebars no longer pops open the floating desktop top header bar automatically.',
    ],
  },
  {
    id: 'rel-v263-notifications-gestures-eclipse-theme',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 28, 2026 · v2.63',
    tag: 'v2.63 Update',
    title: 'Today/Tomorrow Schedule Alerts, Middle-Screen Gestures, Eclipse Glow & Cursor Themes',
    summary:
      'Aether moves to v2.63 with focused Today-highlighted & Tomorrow-normal Timetable and Calendar notifications, smoother middle-screen & back swipe gestures, restored Eclipse GPU hover glow, Custom Theme cursor color support, a floating Gemini sidebar, and reliable Aether-Note + bar controls.',
    bullets: [
      'Today/Tomorrow Timetable & Calendar Notifications — Timetable and Calendar notifications now display strictly Today (accent-highlighted, with live timers) and Tomorrow (calm, normal card styling), omitting rest-of-week noise and elapsed events.',
      'Middle-Screen & Back Workspace Gestures — Expanded mobile workspace horizontal swiping across the middle of the screen and fixed reliable swipe-back navigation.',
      'Eclipse Hover Glow & Custom Theme Cursor Colors — Restored pointer-tracked GPU hover glow across Eclipse cards without scroll lag and fixed Custom Theme cursor color pickers.',
      'Floating Gemini Sidebar & Aether-Note + Bar Fix — Floated the Gemini Workspace conversation sidebar cleanly like the workspace header and fixed intermittent + block insertion bar visibility in Aether-Note.',
    ],
  },
  {
    id: 'rel-v253-major-mobile-eclipse-comeback-reload',
    category: 'navigation',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 27, 2026 · v2.53',
    tag: 'Major Update',
    title: 'Mobile Eclipse Comeback, Unified Right-Anchored Studio Headers & Reload Fix',
    summary:
      'A major mobile and reliability release bringing Eclipse back inside mobile workspaces via an interactive top-header pull-down gesture, unifying every mobile workspace header with consistent right-aligned mode controls, and fixing empty screens on page reload.',
    bullets: [
      'Comeback of Eclipse on Mobile (Pull Header Down + On-Screen Tutorial) — Pull down on the compact top header bar inside Gemini Workspace, Aether Studio, or Aether Note to pop open Eclipse anytime, guided by an animated mobile gesture slide and dismissible on-screen pull hint.',
      'Unified Mobile Workspace Headers — Anchored the workspace mode switcher container consistently on the right across every studio window while preserving desktop toolbars.',
      'Focused Header Ergonomics per Window — Moved Read Mode and Search beside the section dropdown in Aether Note (removing the mobile header New Page button and section strip), grouped Sources and Studio beside the workspace name in Aether Studio, and removed the New Chat icon from Gemini Workspace mobile headers.',
      'Reload Blank-Screen Fix & Recovery — Disabled stale dev service worker navigation caching, hardened PWA asset fallback rules, added automatic chunk preload error retries, and wrapped the root app in a recovery boundary so reloads never render an empty screen.',
    ],
  },
  {
    id: 'rel-v252-major-ui-swipe-compact-bars',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 27, 2026 · v2.52',
    tag: 'Major UI Changes',
    title: 'Swipe Mode Navigation (Mobile, Touch & Drawing Pen), Compact Studio Top Bars & Chatboxes',
    summary:
      'A major UI overhaul introducing tactile workspace swipe navigation on mobile and pen/touch tablets & desktops, compact Aether-Note-inspired top bars, right-sized chatboxes across every workspace, and cleaner chrome.',
    bullets: [
      'Tactile Swipe Navigation & Gesture Onboarding — Removed mobile back/close buttons inside workspaces in favor of sleek horizontal swipe switching between Gemini Workspace, Aether Studio, and Aether Note, paired with a bottom swipe-up gesture to return to the main app and a narrative gesture walkthrough overlay.',
      'Touch & Drawing Pen Support on Tablet/Desktop — Automatically enables workspace swipe-toggle and bottom swipe-up return whenever touchscreens or styluses/drawing pens are used on tablet or desktop while leaving mouse interactions untouched.',
      'Compact Aether-Note-Style Workspace Headers & Right-Sized Chatboxes — Shrunk top toolbars uniformly across Gemini Workspace, Aether Studio, and Aether Note (plus a compact mobile Aether-Note strip), scaled down oversized chatboxes across Gemini Workspace, Aether Studio, and Eclipse, and abstracted desktop ghost placeholders.',
      'Cleaner Views & Event-Only Connectivity Toast — Removed redundant subtitles across Calendar, Matrix, Library, Analytics, and Workspaces Studio, and hid the persistent mobile Online/Offline pill except briefly when connectivity changes.',
    ],
  },
  {
    id: 'rel-v252-ai-card-fixes',
    category: 'ai',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 27, 2026 · v2.52',
    tag: 'AI & Card Fixes',
    title: 'Eclipse Card Content Preservation, Direct Card Updates & Orphan-Free Card Lifecycle',
    summary:
      'Fixed Eclipse losing generated or transcribed content when adding Dashboard blocks, eliminated phantom leftover info on newly added cards, and dropped forced factory silos on primary blocks.',
    bullets: [
      'Eclipse Card Content Preservation — Adding a Scratchpad (or Tasks, Planner, Syllabus, Exams, Timetable, Calendar) block via Eclipse now writes full transcribed/generated notes and items straight into the card on creation—including automatic extraction if placed inside the reply body.',
      'Live Eclipse Updates & Smart Card Targeting — Eclipse now inspects existing Dashboard card contents and prioritizes updating pre-existing cards instead of creating duplicates unless explicitly asked, while supporting multi-step card removal and updates together.',
      'Improved Eclipse Context, Memory & Empty Code Block Fix — Preserved emitted actions and attachments in Eclipse turn history, moved static protocols out of user messages to stop hallucinations, and stripped empty JSON code block artifacts from replies.',
      'Clean Primary Cards & Orphan Cleanup on Delete — Removed forced isolated factory flags on new primary cards and ensured deleting a primary card completely clears its underlying stored items, lunch windows, pause states, and hidden event IDs so newly created blocks start clean.',
    ],
  },
  {
    id: 'rel-v251-ui-dashboard-calendar-scroll',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 27, 2026 · v2.51',
    tag: 'UI Update',
    title: 'Calendar Split Expansion, Mobile Metaverse Resizing & Low-End Dashboard Scroll Polish',
    summary:
      'A focused UI refinement expanding side-by-side Calendar views to use full vertical space, locking accidental mobile card resizing behind Metaverse, and making Dashboard scrolling effortless on mobile and Low-End Mode.',
    bullets: [
      'Vertical Calendar Expansion (Split Modes) — Both side-by-side split layouts (Calendar Left and Calendar Right) now stretch evenly to fill the full card height with proportional day tiles, larger numerals and dot indicators, and zero dead top/bottom space (+3 minor alignment fixes).',
      'Mobile Dashboard Metaverse Gate — Disabled accidental corner and bottom-edge card resizing in normal mobile view and surfaced the Metaverse button directly in the mobile Dashboard toolbar for intentional resizing and rearranging (+2 layout clamp fixes).',
      'Low-End & Mobile Dashboard Scrolling — Added a lightweight zero-RAF wheel arbiter so page momentum glides cleanly past card lists in Low-End Mode, enabled natural scroll chaining across cards, and tuned touch panning over Task, Planner, and Syllabus rows (+4 scroll fixes).',
    ],
  },
  {
    id: 'rel-v250-minor-patch-autoconfirm-recap',
    category: 'ai',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 26, 2026 · v2.50',
    tag: 'Minor Patch',
    title: 'Eclipse Auto-Confirm, Monthly Recap Stability & Connectivity Tooltip Cleanup',
    summary:
      'A focused minor patch adding hands-free Eclipse action execution from Settings or natural-language prompts, fixing Monthly Recap auto-replay on exit, and cleaning up header/recap UI edge cases.',
    bullets: [
      'Auto-Confirm Eclipse Prompts (Settings) — Added a toggle inside Settings -> Gemini Model & API to automatically confirm and execute proposed Eclipse actions (with an Auto-Applied badge) instead of waiting on manual button clicks.',
      'Smart Prompt & Follow-Up Intention Reading — Saying phrases like "auto confirm", "just do it", or "without asking" auto-executes actions in the same prompt, while follow-ups like "confirm all", "apply all", or "yes do it" immediately confirm pending action cards.',
      'Monthly Recap Anti-Replay, Newbie Guard & Daily Rhythm Fix — Stabilized recap open/close callbacks so parent timer ticks never re-trigger the reveal sequence mid-view or after exiting, hid Eclipse Wrapped on brand-new accounts with no study activity yet, and removed the redundant Daily Rhythm Peak block from Wrapped.',
      'Minimal Online / Offline Moon Tooltip & Weekend Glow — Streamlined the top-header Moon hover tooltip across all header modes to show clean "Online" or "Offline" status text, and illuminated the Moon in glowing emerald green on weekends (Saturdays and Sundays).',
      'Low-End Background Glow & Textures — Kept the static palette ambient glow and Clean / Micro Dots / Topographic texture customizations active in Low-End Mode with translucent palette-tinted cards and zero blur lag.',
      'Secure Archive Wording & Expanded Fix History — Standardized backup and changelog descriptions around secure encrypted .aet archives and surfaced discrete historical bug fixes across prior releases.',
    ],
  },
  {
    id: 'rel-v249-minor-fixes-aisort-eclipse-prompts',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 26, 2026 · v2.49',
    tag: 'Bug Fixes & Revisions',
    title: 'Dashboard AI Sort, Icon Toolbar, Eclipse Prompt Card Fix, Recap & Theme Switch Restore',
    summary:
      'A minor bug-fix, feature-addition, and UX-revision release bringing intelligent Dashboard sorting, animated icon-only toolbar controls, Monthly Recap polish, restored Light/Dark blur choreography, and reliable Eclipse confirmation cards.',
    bullets: [
      'Dashboard AI Sort (Feature Addition) — Added a context-aware AI Sort control that ranks and packs Dashboard modules into balanced 12-column rows (using Gemini with a fast local heuristic fallback) while preserving pinned layout structure.',
      'Reordered Icon-Only Dashboard Toolbar (Feature Revision) — Reordered controls to Lock -> AI Sort -> Presets -> Metaverse, converted every control to uniform icon-only square buttons with frosted hover tooltips, and added matching SVG spring micro-animations.',
      'Monthly Recap Consistency & Seamless Exit (Feature Revision & Fix) — Moved Consistency directly below Focus Logged inside Eclipse Wrapped, replaced the abrupt portal exit with a coordinated fade-and-scale envelope, and restored the optical 0px -> 32px -> 0px Light/Dark Mode switch blur medallion.',
      'Eclipse Confirmation Card Reliability (Minor Bug Fix) — Kept live workspace action directives active across follow-up turns, hardened directive/JSON extraction, and added deterministic fallback card synthesis so Confirm & Apply / Open Now cards never go missing.',
      'Light Mode Settings Contrast Fix (Bug Fix) — Fixed active and hover text contrast on the Light Mode switch button while dark theme is active.',
    ],
  },
  {
    id: 'rel-metaverse-boot-short-cards',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 26, 2026 · v2.48',
    tag: 'Metaverse & Titles',
    title: 'Smooth Metaverse Spatial Transitions, Zero Dashboard Boot Flicker & Short Card Names',
    summary:
      'Polished Dashboard spatial layout transitions, eliminated boot loader flashes when already authenticated on Dashboard, and streamlined every card title.',
    bullets: [
      'Seamless Metaverse Enter & Exit — Cards now glide smoothly between their 12-column grid positions and elevated Metaverse freeform coordinates alongside an animated perspective floor grid.',
      'Instant Dashboard Hydration — Pre-paint boot detection bypasses the #aether-boot-loader on authenticated Dashboard loads so reload flashes disappear cleanly.',
      'Short, Abstracted Card Titles — Updated default and catalog module names to Matrix, Tasks, Planner, Syllabus, Exams, Timetable, Timeline, Scratchpad, and Calendar.',
      'Grid Drag Pointer Capture Guard — Prevented accidental edge-resize triggers while initiating card drags in packed mode.',
    ],
  },
  {
    id: 'rel-lowend-compact-eclipse-toggle',
    category: 'performance',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 26, 2026 · v2.47',
    tag: 'Speed & Controls',
    title: 'Fluid Low-End Optimization, Compact Settings Cards & Eclipse Copilot Toggle',
    summary:
      'Replaced stiff Low-End snaps with smooth GPU-composited micro-glides, cut scroll layer paints, compacted Settings cards, and added a master switch for Eclipse.',
    bullets: [
      'Smooth Low-End Scrolling & Glides — Added panel scroll containment, kept a static composited background layer for textures, removed software blur animations from Eclipse, and replaced 75–90ms cuts with silky 200ms compositor glides.',
      'Compact Settings Cards — Reduced spacing on top Appearance and Low-End Mode cards and streamlined Transition Speed, Source Archiving, and Eclipse Tips rows.',
      'Eclipse Floating Copilot Switch — Added a toggle inside Settings -> Gemini Model & API to completely hide or re-enable Eclipse floating chat while keeping Gemini Workspace active.',
      'Backdrop Root Isolation Fix — Eliminated stuck filter blur wrappers on resting panels so frosted translucency stays crisp without Chromium composite lag.',
    ],
  },
  {
    id: 'rel-live-moon-coronal-morph',
    category: 'appearance',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 26, 2026 · v2.46',
    tag: 'Moonlight Live',
    title: 'Live Lunar Cycle Updates, Coronal Connectivity Morph & Clean Eclipse Icon',
    summary:
      'Elevated the Moonlight indicator into a live-updating celestial centerpiece and removed cluttered status dots from Eclipse.',
    bullets: [
      'Real-Time Orbital Phase Refresh — Lunar cycle phase and daily moon size automatically re-sync across midnight rollovers, tab focus switches, and network changes without reloads.',
      'Multi-Stage Coronal Connectivity Morph — Online/offline flips trigger an expanding corona ring, counter-rotating astrolabe halo, totality diamond glint, and smooth phase transition on the Moon.',
      'Clean Eclipse Emblem — Removed the green/status dot badge from the Eclipse floating launcher and chat header.',
    ],
  },
  {
    id: 'rel-wrapped-presets-offline-fixes',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 26, 2026 · v2.45',
    tag: 'Major + Offline + Fixes',
    title: 'Eclipse Wrapped Monthly Recap, Dashboard Presets, Eclipse Suggestions & Offline First-Load + Bug Fixes',
    summary:
      'A major milestone pairing a single-page Spotify/YouTube-style Monthly Recap revealed by a multi-stage Eclipse totality animation, curated Dashboard card presets, 20s Eclipse Dashboard suggestions with a Settings toggle, zero-internet cold-start initialization, and three key reliability fixes.',
    bullets: [
      'Monthly Recap ("Eclipse Wrapped") — Accessible anytime from Analytics and surfaced automatically in Notification Center and via an auto-popup during the last 5 days of each month; unveils one compact single-page overview packed with focus metrics, 31-day equalizer skyline bars, top workspaces, activity mix, task completion ring, and Eclipse archetype via an orbital Moon convergence -> totality -> diamond-ring -> corona burst animation (with Skip & Replay).',
      'Dashboard Layout Presets & 20s Eclipse Suggestions — Switch instantly between 5 curated 12-column Bento presets (Balanced Command, Deep Focus Studio, Semester Planner, Exam Crunch Sprint, Minimal Sanctuary) inside the Dashboard "+ Add Module / Presets" modal; occasional 20-second Dashboard tips from Eclipse offer one-click prompts and can be toggled off anytime in Settings -> General.',
      'Offline First-Load Initialization & PWA Hardening — Cold browser launches with zero internet now enter local Guest workspaces cleanly straight from onboarding without waiting on Firebase auth persistence, Firestore network hydration, or lazy chunk fetches, backed by eager Workbox cache claiming.',
      'Critical Bug Fixes — Filtered deleted tasks out of Notification Center alerts, guaranteed Eclipse-created Dashboard cards start completely empty with clean starter lists, and ensured deleted or replaced calendar/timetable sessions never resurrect during startup repeating-task sync.',
    ],
  },
  {
    id: 'rel-moonlight',
    category: 'appearance',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 26, 2026 · v2.44',
    tag: 'Moonlight',
    title: 'Moonlight — Header Connectivity Moon, Living Daily Moon Sizes & Festival Coloring',
    summary:
      'An ambient celestial layer woven across every header mode, the Dashboard, and Eclipse—delivering instant zero-loading connectivity feedback, automatic daily lunar size & phase progression, festive calendar coloring, and a cleaner Dashboard header.',
    bullets: [
      'Placed an icon-only connectivity Moon (Full Moon online, Crescent Moon offline) on the left beside Aether/Workspace across every top header mode with frosted LiquidGlass hover tooltips; when status changes while docked, the top header pops down to showcase the Moon morph animation.',
      'Upgraded the 13-stage Astronomical Lunar & Eclipse Engine to advance moon phase and orbital apparent size automatically day-by-day (read-only across Dashboard & Eclipse), complete with Cormorant Garamond italic serif cycle labels.',
      'Removed redundant Dashboard subtitle lines and cycle sub-captions, and added calendar-aware Festival Moons: full crimson moon across Lunar New Year event weeks and full golden-yellow moon during New Year (Dec 31–Jan 3).',
    ],
  },
  {
    id: 'rel-pwa-offline-sync',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 25, 2026 · v2.43',
    tag: 'Offline PWA',
    title: 'Offline-First Progressive Web App, IndexedDB Auto-Sync & Graceful Offline Guards',
    summary:
      'Aether now installs cleanly as an offline-ready standalone PWA (#000000 pitch-black manifest, autoUpdate service worker, and IndexedDB sync queue) so you can create and edit notes offline and sync automatically when connectivity returns.',
    bullets: [
      'Configured vite-plugin-pwa with registerType: "autoUpdate", static asset precaching (JS, CSS, HTML, ICO, PNG, SVG, fonts), pitch-black #000000 standalone manifest, and an in-app Install button inside Settings -> Session.',
      'Mirrored uncompacted workspaces, folders, Aether-Note notebooks, library assets, dashboard state, and pending sync queues into IndexedDB with automatic Firestore reconciliation upon reconnect.',
      'Added live navigator.onLine / online / offline tracking with a subtle top-left Offline badge and clear disabled tooltips on AI/RAG chat, Gemini Workspace, Eclipse, AI image scans, Google Sign-In, and Google Calendar sync.',
    ],
  },
  {
    id: 'rel-boot-loader-simplified-gfx-note-blur',
    category: 'performance',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 25, 2026 · v2.42',
    tag: 'Speed & Polish',
    title: 'Theme-Matched Boot Loader, Simplified Graphics Setup & Lighter Aether-Note Drag Blur',
    summary:
      'Faster startup feedback matched cleanly to your palette, stripped-back Graphics & Low-End Mode settings without walls of text, and lighter translucent drag cards in Aether-Note.',
    bullets: [
      'Added a sleek GPU-composited boot loading animation synced immediately to your saved dark/light theme and active color palette while modules hydrate.',
      'Abstracted Graphics, Low-End Mode, and NASA PC tuning into a clean, scan-friendly control card inside Settings.',
      'Lightened the frosted blur behind dragged Aether-Note blocks back to crisp, subtle translucency.',
    ],
  },
  {
    id: 'rel-perf-gpu-fps-eclipse',
    category: 'performance',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 25, 2026 · v2.41',
    tag: 'Performance · UX',
    title: 'NASA PC GPU Prompt, Deep Low-End Optimization, FPS Overlay & Minimal Eclipse Icon',
    summary:
      'Prompt-guided GPU tuning paired with a deep Low-End Mode engine overhaul, toggleable FPS overlay HUD, minimal Eclipse icon, and automatic top header showcase reveals on workspace/window switches.',
    bullets: [
      'First-launch "NASA PC (Dedicated GPU) or nah?" hardware check dialog (re-openable anytime from Settings -> General) to set Low-End Mode cleanly.',
      'Rebuilt Low-End Mode from the ground up: detaches pointer spotlight listeners, throttles PolygonCanvas WebGL meshes, unmounts offscreen tabs/studios, disables continuous Framer Motion loops via MotionConfig, and removes SVG/software blur passes.',
      'Added a toggleable FPS & frame-time HUD overlay in Settings -> General, minimal matte Eclipse moon emblem, and top header reveal animation whenever switching workspaces or windows (Aether Studio, Aether-Note, Gemini Workspace).',
    ],
  },
  {
    id: 'rel-aet-encrypted-format',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 25, 2026 · v2.40',
    tag: 'Secure .aet',
    title: 'Native Secure .aet Archive Format for Every Export',
    summary:
      'Aether now exports all full backups, Library folders, selective workspaces, and standalone assets exclusively as compact, secure encrypted .aet archives—never plaintext JSON.',
    bullets: [
      'Produces compact, tamper-resistant secure archives with integrity verification and hardened header protection.',
      'Add an optional custom passphrase when exporting backups or individual workspaces, with instant unlock prompts during import.',
      'Preserves full backwards compatibility for importing legacy .json backups without data loss.',
      'Featured inside the Notification Center with one-tap navigation straight to Data Backup & Restore in Settings.',
    ],
  },

  {
    id: 'rel-hw-auto-low-end',
    category: 'performance',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 25, 2026 · v2.40',
    tag: 'Hardware Auto-Detect',
    title: 'Automatic Hardware Detection for Low-End Mode',
    summary:
      'Aether now inspects your CPU thread count, system memory, WebGL GPU renderer (including software/integrated profiles), Data Saver, and Reduced Motion preferences on first launch—turning on Low-End Mode (Beta) automatically when lower-spec hardware is detected without overriding manual user preferences.',
    bullets: [
      'Detects low-core CPUs, <= 4 GB memory profiles, SwiftShader/llvmpipe software WebGL, and prefers-reduced-motion automatically on initial setup.',
      'Replaces heavy backdrop-filter shaders, hover glows, ambient orbs, and smooth-scroll loops with crisp translucent study cards.',
      'Live hardware telemetry diagnostics displayed inline inside Settings -> General.',
    ],
  },
  {
    id: 'rel-zero-flicker-engine',
    category: 'performance',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 25, 2026 · v2.40',
    tag: 'Zero Flicker',
    title: 'Flicker-Free Page Load & Workspace Entry Transitions',
    summary:
      'Eliminated initial first-paint theme flashes and lazy-chunk frame pops when entering or switching workspaces.',
    bullets: [
      'Added synchronous pre-paint script in index.html to apply dark/light theme, active palette variables, background texture, glow opacity, and Low-End Mode before Frame 0 renders.',
      'Made Dashboard eagerly bundled, preloaded lazy Studio chunks inside blur transitions before revealing, and isolated every view inside its own Suspense boundary.',
      'Removed Chromium compositor transform isolation jumps and dark scrim blinks during Frost window transitions.',
    ],
  },
  {
    id: 'rel-studio-keyboard-nav',
    category: 'navigation',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 25, 2026 · v2.40',
    tag: 'Workspaces Studio',
    title: 'Workspaces Studio Alt+1..i, Alt+Arrow Navigation & Dynamic Glow Border',
    summary:
      'Navigate open workspaces directly inside Workspaces Studio using the keyboard while the accent border glow and Workspace Glimpse preview follow smoothly.',
    bullets: [
      'Press Alt + 1, Alt + 2, ..., Alt + i (indexed sequentially per open workspace card) to highlight cards and scroll them into center view.',
      'Use Alt + Left/Right (or Arrow keys) to cycle cleanly through workspaces, Enter to open the highlighted workspace, and Esc to close.',
      'Border glow and shadow halo track the currently navigated workspace card in real time.',
    ],
  },
  {
    id: 'rel-settings-blur-glow-shortcuts',
    category: 'appearance',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 25, 2026 · v2.40',
    tag: 'Settings & Hotkeys',
    title: 'Settings Subpage Blur Transitions, Pointer Glow Slider & Rebound Shortcuts',
    summary:
      'Switching subpages in Settings now animates with a smooth blur transition, Pointer Glow Opacity can be calibrated directly in Settings, and top-level hotkeys are streamlined.',
    bullets: [
      'Added smooth blur-out -> hold -> blur-in transitions when switching between General, Gemini Model, Personalisation, and Nightcore Mouse subpages.',
      'Added a dedicated Pointer Glow Opacity slider card (15%–250% with quick presets) synced live with right-click vertical drag HUD.',
      'Rebound outside-workspace Alt + 3 to Analytics and Alt + 4 to Settings; inside a focused workspace Alt + 1/2/3 still select Gemini Workspace, Aether Studio, and Aether Note.',
    ],
  },
  {
    id: 'rel-archiving-toggle',
    category: 'workspace',
    releaseGroup: 'dec25-late',
    dateLabel: 'Dec 25, 2026 · v2.40',
    tag: 'Storage Control',
    title: 'Disable Source Archiving Setting with Local Storage Warning',
    summary:
      'Keep uploaded documents and extracted payloads stored locally indefinitely by disabling the 14-day automatic inactivity archiver inside Settings -> General.',
    bullets: [
      'Added Disable Source Archiving toggle synchronized with cloud preferences and encrypted .aet backups.',
      'Includes an explicit warning that disabling archiving causes local storage usage to grow per uploaded document and workspace.',
      'Displays Always Kept status inside Aether Studio source cards when enabled.',
    ],
  },
  {
    id: 'rel-hold-esc-eclipse-moon',
    category: 'ai',
    releaseGroup: 'dec25-core',
    dateLabel: 'Dec 25, 2026',
    tag: 'Eclipse & Exit UX',
    title: 'Hold-Esc Workspace Exit Timer, Moon Eclipse Emblem & Full-App Control',
    summary:
      'Holding Esc inside any focused workspace shows a progressive circular exit ring while Eclipse gained its signature solar-lunar emblem and full app navigation/settings actions.',
    bullets: [
      'Hold Esc inside an active workspace to fill the circular HUD timer and exit cleanly back to your previous tab without breaking single-tap Esc modals.',
      'Designed a custom solar-lunar Eclipse icon across floating chat, onboarding, and Settings personalization.',
      'Eclipse can navigate views, check live Study Analytics, open/close/switch workspaces, create folders, update themes/palettes, toggle Low-End Mode, and adjust Personalization or Nightcore Mouse via confirmation cards.',
      'Removed the redundant source/canvas count subtitle line from Aether Studio.',
    ],
  },
  {
    id: 'rel-studio-rebrand-note-crop',
    category: 'workspace',
    releaseGroup: 'dec25-core',
    dateLabel: 'Dec 25, 2026',
    tag: 'Aether Studio & Note',
    title: 'Aether Studio Rebrand, Ctrl+V Image Paste & Crop, Smart Block Deletion',
    summary:
      'Unified Aether Notebook into Aether Studio and made Aether-Note faster for visual and structured note-taking.',
    bullets: [
      'Press Ctrl+V / Cmd+V anywhere inside Aether-Note to paste clipboard images with auto-fit framing and an interactive crop & rotation studio.',
      'Pressing Delete or Backspace on an empty bullet or empty block deletes it cleanly and moves cursor focus back to the previous bullet/block.',
      'Added Alt+/ alongside Cmd/Ctrl+/ for Keyboard Shortcuts, Alt+K for Notification Center, and Alt+N for Create New.',
    ],
  },
  {
    id: 'rel-prebeta-command-palette',
    category: 'navigation',
    releaseGroup: 'dec24-dec23',
    dateLabel: 'Dec 23–24, 2026',
    tag: 'Pre-Beta Nav',
    title: 'Command Palette (Cmd/Ctrl+K) & Quick Navigation Overlay',
    summary:
      'Unified app-wide search indexing workspaces, Aether-Note pages, Gemini chats, sources, and commands.',
    bullets: [
      'Liquid-glass Command Palette with spring height morphing and sliding selection highlights.',
      'Direct search triggers across every desktop and mobile top header beside Notification Center.',
      'Fixed keyboard ArrowDown wrap-around skipping the top pinned result in narrow palettes.',
      'Restored viewport scroll position reliably when dismissing modals with Esc.',
    ],
  },
  {
    id: 'rel-prebeta-themes-lowend',
    category: 'appearance',
    releaseGroup: 'dec24-dec23',
    dateLabel: 'Dec 23–24, 2026',
    tag: 'Pre-Beta Optics',
    title: 'Titanium Monochrome Default, OLED Modes & Beta Low-End Mode',
    summary:
      'Refined Liquid Glass aesthetics alongside GPU-free translucent cards and horizontal strata backgrounds.',
    bullets: [
      'Titanium Monochrome & Solid Titanium defaults alongside animated OLED Pitch and OLED Black themes.',
      'Low-End Mode (Beta) and laid-out offscreen tab pre-rendering for smooth integrated-GPU performance.',
      'Fixed light-mode Gemini user chat bubble contrast and Library card divider hairlines.',
      'Calibrated radial cursor spotlight bounds inside nested modal surfaces.',
      'Aligned Settings icon-only tab strip spacing across narrow viewports.',
    ],
  },
  {
    id: 'rel-prebeta-schedule-sync',
    category: 'workspace',
    releaseGroup: 'dec24-dec23',
    dateLabel: 'Dec 23–24, 2026',
    tag: 'Pre-Beta Sync',
    title: 'Repeating Task Sync, Weekly Timetable Pause & 120 FPS Note FLIP',
    summary:
      'Connected recurring tasks straight to Weekly Timetable blocks alongside silky canvas reordering.',
    bullets: [
      'Auto-syncing Repeating Tasks <-> Weekly Timetable with Pause schedules, per-day Lunch windows, and Dashboard Card Lock.',
      'Single-frame multi-slot traversal and GPU FLIP block/page drag-reordering inside Aether-Note.',
      'Fixed startup reconciliation duplicate block generation on overlapping weekday repeat rules.',
      'Preserved Aether-Note caret selection during live Discord Markdown and inline code toggles.',
    ],
  },
];

const CATEGORY_TABS: Array<{ id: ChangelogCategory; label: string }> = [
  { id: 'all', label: 'All Updates' },
  { id: 'performance', label: 'Hardware & Speed' },
  { id: 'navigation', label: 'Workspaces & Keys' },
  { id: 'appearance', label: 'Settings & Glow' },
  { id: 'workspace', label: 'Studio & Notes' },
  { id: 'ai', label: 'Eclipse AI' },
];

function getCategoryIcon(category: Exclude<ChangelogCategory, 'all'>) {
  switch (category) {
    case 'performance':
      return <Gauge className="w-3.5 h-3.5" />;
    case 'navigation':
      return <Keyboard className="w-3.5 h-3.5" />;
    case 'appearance':
      return <Sliders className="w-3.5 h-3.5" />;
    case 'workspace':
      return <BookOpen className="w-3.5 h-3.5" />;
    case 'ai':
      return <Bot className="w-3.5 h-3.5" />;
  }
}

export const ReleaseChangelogModal: React.FC<ReleaseChangelogModalProps> = React.memo(
  ({ isOpen, onClose, activePalette, darkMode }) => {
    const [lowEndMode] = useLowEndMode();
    const [blurSpeed] = useBlurTransitionSpeed();
    const blurTimings = useMemo(() => getBlurTransitionTimings(blurSpeed), [blurSpeed]);
    const [activeCategory, setActiveCategory] = useState<ChangelogCategory>('all');
    const accentText = getReadableAccentTextColor(activePalette.primary, darkMode);

    const visibleSections = useMemo(() => {
      if (activeCategory === 'all') return RELEASE_CHANGELOG_SECTIONS;
      return RELEASE_CHANGELOG_SECTIONS.filter((s) => s.category === activeCategory);
    }, [activeCategory]);

    if (typeof document === 'undefined') return null;

    return createPortal(
      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-[430] flex items-center justify-center p-3 sm:p-6 pointer-events-auto">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{
                opacity: 1,
                transition: { duration: lowEndMode ? 0.14 : Math.max(0.18, blurTimings.eclipseInSec * 0.65) },
              }}
              exit={{
                opacity: 0,
                transition: { duration: lowEndMode ? 0.12 : Math.max(0.14, blurTimings.eclipseOutSec * 0.65) },
              }}
              onClick={onClose}
              className={`fixed inset-0 ${lowEndMode ? '' : 'backdrop-blur-md'} ${
                darkMode ? 'bg-slate-950/72' : 'bg-slate-900/35'
              }`}
            />

            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Aether Release Changelog"
              data-lenis-prevent
              data-lenis-prevent-wheel
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                transition: { duration: lowEndMode ? 0.16 : 0.28, ease: [0.22, 1, 0.36, 1] },
              }}
              exit={{
                opacity: 0,
                y: 10,
                scale: 0.97,
                transition: { duration: lowEndMode ? 0.12 : 0.2, ease: [0.22, 1, 0.36, 1] },
              }}
              style={{
                borderColor: darkMode ? `${activePalette.primary}45` : `${activePalette.primary}55`,
                boxShadow: darkMode
                  ? `0 28px 72px -12px rgba(0,0,0,0.84), 0 0 36px -8px ${activePalette.primary}28`
                  : `0 28px 72px -12px rgba(15,23,42,0.22), 0 0 28px -8px ${activePalette.primary}18`,
              }}
              className={`relative z-10 w-full max-w-3xl max-h-[86dvh] flex flex-col rounded-3xl border overflow-hidden shadow-2xl liquid-glass no-lift ${
                darkMode ? 'bg-slate-950/92 text-slate-100' : 'bg-white/95 text-slate-900'
              }`}
            >
              {/* Modal Header */}
              <div
                className={`px-5 sm:px-6 py-4 border-b flex items-start justify-between gap-4 shrink-0 ${
                  darkMode ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200/90 bg-slate-50/80'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border"
                    style={{
                      backgroundColor: `${activePalette.primary}1f`,
                      borderColor: `${activePalette.primary}45`,
                      color: accentText,
                    }}
                  >
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className={`text-base sm:text-lg font-bold tracking-tight ${darkMode ? 'text-white' : 'text-slate-950'}`}>
                        What&apos;s New in Aether
                      </h2>
                      <span
                        className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border"
                        style={{
                          borderColor: `${activePalette.primary}50`,
                          backgroundColor: `${activePalette.primary}18`,
                          color: accentText,
                        }}
                      >
                        Dec 31 · v2.77 · Update
                      </span>
                    </div>
                    <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      Full changelog of performance, keyboard workflow, studio, and storage updates. Re-open anytime from Notification Center.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className={`p-1.5 rounded-xl border transition cursor-pointer shrink-0 ${
                    darkMode
                      ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                      : 'border-slate-200 text-slate-500 hover:text-slate-950 hover:bg-slate-100'
                  }`}
                  aria-label="Close changelog"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Filter Tabs */}
              <div
                className={`px-5 sm:px-6 py-2.5 border-b flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 ${
                  darkMode ? 'border-white/[0.07]' : 'border-slate-200/80'
                }`}
              >
                {CATEGORY_TABS.map((tab) => {
                  const selected = activeCategory === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveCategory(tab.id)}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border whitespace-nowrap transition cursor-pointer ${
                        selected
                          ? darkMode
                            ? 'text-white'
                            : 'text-slate-950'
                          : darkMode
                          ? 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:text-slate-950'
                      }`}
                      style={
                        selected
                          ? {
                              backgroundColor: `${activePalette.primary}22`,
                              borderColor: `${activePalette.primary}60`,
                              color: accentText,
                            }
                          : undefined
                      }
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Scrollable Changelog Timeline */}
              <div
                data-lenis-prevent
                data-lenis-prevent-wheel
                className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-3.5 overscroll-contain"
              >
                {visibleSections.map((sec) => {
                  const isHighlight = sec.releaseGroup === 'dec25-late';
                  return (
                    <div
                      key={sec.id}
                      className={`rounded-2xl border p-4 space-y-2.5 transition-colors ${
                        darkMode
                          ? isHighlight
                            ? 'bg-white/[0.045] border-white/15'
                            : 'bg-white/[0.02] border-white/[0.08]'
                          : isHighlight
                          ? 'bg-slate-50 border-slate-300/90'
                          : 'bg-white/75 border-slate-200/80'
                      }`}
                      style={
                        isHighlight
                          ? {
                              borderColor: `${activePalette.primary}45`,
                            }
                          : undefined
                      }
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: `${activePalette.primary}1c`,
                              color: accentText,
                            }}
                          >
                            {getCategoryIcon(sec.category)}
                          </span>
                          <span
                            className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border"
                            style={{
                              borderColor: isHighlight
                                ? `${activePalette.primary}50`
                                : darkMode
                                ? 'rgba(255,255,255,0.12)'
                                : 'rgba(148,163,184,0.35)',
                              backgroundColor: isHighlight
                                ? `${activePalette.primary}15`
                                : darkMode
                                ? 'rgba(255,255,255,0.04)'
                                : 'rgba(241,245,249,0.9)',
                              color: isHighlight ? accentText : undefined,
                            }}
                          >
                            {sec.tag}
                          </span>
                        </div>
                        <span
                          className={`text-[10.5px] font-mono tabular-nums ${
                            darkMode ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          {sec.dateLabel}
                        </span>
                      </div>

                      <h3 className={`text-sm font-bold leading-snug ${darkMode ? 'text-white' : 'text-slate-950'}`}>
                        {sec.title}
                      </h3>

                      <p className={`text-xs leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                        {sec.summary}
                      </p>

                      <ul className="space-y-1.5 pt-0.5">
                        {sec.bullets.map((b, bIdx) => (
                          <li
                            key={bIdx}
                            className={`flex items-start gap-2 text-[11.5px] leading-relaxed ${
                              darkMode ? 'text-slate-300/95' : 'text-slate-700'
                            }`}
                          >
                            <CheckCircle2
                              className="w-3.5 h-3.5 shrink-0 mt-0.5"
                              style={{ color: accentText }}
                            />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>

              {/* Footer */}
              <div
                className={`px-5 sm:px-6 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 shrink-0 ${
                  darkMode ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200/90 bg-slate-50/80'
                }`}
              >
                <div className={`flex items-center gap-2 text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  <Cpu className="w-3.5 h-3.5" style={{ color: accentText }} />
                  <span>
                    <strong className={darkMode ? 'text-slate-200' : 'text-slate-800'}>Tip:</strong> Open{' '}
                    <span className="font-mono font-semibold">Alt + K</span> Notification Center anytime to view this changelog again.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 shadow-md hover:opacity-95 active:scale-[0.98] transition cursor-pointer"
                >
                  Continue to Aether
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>,
      document.body
    );
  }
);

ReleaseChangelogModal.displayName = 'ReleaseChangelogModal';
