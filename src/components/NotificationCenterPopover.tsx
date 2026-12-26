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
} from 'lucide-react';
import { EclipseMoonIcon } from './EclipseMoonIcon';
import { useEclipseCycle } from '../utils/eclipseCycles';
import {
  CalendarEventEntry,
  ColorPalette,
  ExamScheduleEntry,
  TaskItem,
  TimetableSlot,
} from '../types';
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

export type NotificationTab = 'general' | 'timetable' | 'exams' | 'tasks';

export interface AppNotificationItem {
  id: string;
  tab?: NotificationTab;
  kind: 'task' | 'exam' | 'calendar' | 'planner' | 'source' | 'activity' | 'feature' | 'timetable';
  iconKind?: 'low-end' | 'encrypted-aet' | 'monthly-recap';
  title: string;
  subtitle: string;
  timeLabel?: string;
  urgent?: boolean;
  isLive?: boolean;
  badge?: string;
  featured?: boolean;
  taskId?: string;
  ctaLabel?: string;
  onCtaClick?: () => void;
  onAction?: () => void;
}

export interface NotificationScheduleFeed {
  dailyStudySeconds: Record<string, number>;
  timetableSlots: TimetableSlot[];
  calendarEvents?: CalendarEventEntry[];
  examSchedules: ExamScheduleEntry[];
  tasks: TaskItem[];
  onToggleTask?: (taskId: string) => void;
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
  dateLabel: string;
}

const APP_CHANGELOGS: ChangelogEntry[] = [
  {
    id: 'chg-dec26-v249-minor-features-fixes',
    tag: 'Fixes & Features',
    title: 'Dashboard AI Sort, Icon Toolbar, Eclipse Prompt Fix, Recap & Theme Morph Restore',
    summary:
      'Minor bug fixes, feature additions, and UI revisions: added intelligent Dashboard AI Sort (with 12-column row packing), reordered the toolbar to Lock -> AI Sort -> Presets -> Metaverse as icon-only animated controls with hover tooltips, moved Monthly Recap Consistency beneath Focus Logged with a seamless Eclipse Wrapped exit animation, restored the optical fullscreen blur transition on Light/Dark Mode switches, and fixed missing Eclipse Confirm & Apply action cards across casual follow-ups.',
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec26-v248-metaverse-boot-titles',
    tag: 'UX & UI',
    title: 'Smooth Metaverse Spatial Transition, Zero Dashboard Boot Flicker & Short Card Names',
    summary:
      'Entering and exiting Metaverse Edit mode now animates cards smoothly between the 12-column packed grid and elevated spatial coordinates alongside a sliding perspective floor grid; bypassing the pre-paint boot screen once signed into Dashboard eliminates reload flashes so connectivity changes celebrate cleanly on the Moon; and Dashboard cards use crisp, short titles (Matrix, Tasks, Planner, Syllabus, Exams, Timetable, Timeline, Scratchpad, Calendar).',
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec26-v247-lowend-compact-eclipse-toggle',
    tag: 'Perf',
    title: 'Fluid Low-End Optimization, Compact Settings Cards & Eclipse Copilot Toggle',
    summary:
      'Replaced choppy 75–90ms cuts in Low-End Mode with GPU-composited opacity + translate3d micro-glides, skipped full-viewport background layer compositing, added CSS scroll containment, and stripped software blur passes on Eclipse for smooth scrolling and window switches. Shrunk top Settings cards (Appearance & Low-End Mode) and abstracted Storage/Tips rows, plus added an Eclipse Floating Copilot toggle inside Settings -> Gemini Model & API.',
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec26-v246-live-moon-celestial-morph',
    tag: 'Moonlight',
    title: 'Live Lunar Cycle Updates, Coronal Connectivity Morph & Clean Eclipse Icon',
    summary:
      'Moon phases and daily lunar sizes now refresh live across midnight ticks, tab focus changes, and connectivity shifts without page reloads; header connectivity transitions trigger a dramatic multi-stage totality ring, diamond glint, astrolabe halo, and phase sweep; and the green circular status dot on Eclipse was removed for a pure astronomical silhouette.',
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec26-v245-wrapped-presets-offline-fixes',
    tag: 'Major',
    title: 'Eclipse Wrapped Monthly Recap, Dashboard Presets, 20s Tips & Offline Cold Init',
    summary:
      'Added the single-page Monthly Recap ("Eclipse Wrapped") revealed by a multi-stage totality Moon animation (in Analytics and auto-surfaced during the last 5 days of the month), 5 one-click Dashboard Layout Presets, toggleable 20-second Eclipse Dashboard suggestion tips, instant zero-internet offline onboarding, and fixes for deleted notifications, clean Eclipse card creation, and repeating-task timetable sync.',
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec26-v244-moonlight',
    tag: 'Moonlight',
    title: 'Moonlight — Header Connectivity Moon, Daily Lunar Sizes & Festival Moons',
    summary:
      'Every top header mode now hosts an icon-only connectivity Moon beside the Aether/Workspace anchor (Full Moon online, Crescent offline with frosted LiquidGlass hover tooltips and zero loading screens). Across Dashboard and Eclipse, moon phase and orbital size progress automatically as days pass, turning crimson across Lunar New Year weeks and golden-yellow over New Year (Dec 31–Jan 3).',
    dateLabel: 'Dec 26, 2026',
  },
  {
    id: 'chg-dec25-v243-pwa-offline-sync-guards',
    tag: 'PWA',
    title: 'Offline-First PWA, IndexedDB Auto-Sync, Offline Badge & AI/Cloud Guards',
    summary:
      'Added full Progressive Web App support via vite-plugin-pwa (autoUpdate service worker caching JS, CSS, HTML, icons, SVGs, and fonts with a pitch-black #000000 standalone manifest and Settings install prompt); built a local IndexedDB snapshot store and sync queue so notes, notebooks, workspaces, and dashboard edits work offline and automatically flush to Firestore when connectivity returns; and added navigator.onLine tracking with graceful disabled tooltips on AI/RAG chat, Eclipse, AI photo decoders, Google Sign-In, and Google Calendar sync.',
    dateLabel: 'Dec 25, 2026',
  },
  {
    id: 'chg-dec25-v242-boot-loader-gfx-drag-blur',
    tag: 'Perf',
    title: 'Theme-Matched Boot Loader, Simplified Graphics Setup & Lighter Note Drag Blur',
    summary:
      'Introduced a sleek GPU-composited startup loading animation matching your active theme & palette while workspace bundles hydrate cleanly; streamlined Graphics & Low-End Mode controls into an uncluttered one-glance card; and toned down the frosted backdrop blur on dragged Aether-Note blocks for lighter, crisper translucency.',
    dateLabel: 'Dec 25, 2026',
  },
  {
    id: 'chg-dec25-v241-nasa-pc-fps-minimal-eclipse-header',
    tag: 'Release',
    title: 'NASA PC GPU Prompt, Deep Low-End Mode Optimization, FPS Overlay & Minimal Eclipse Icon',
    summary:
      'Added a dedicated "NASA PC (GPU) or nah?" hardware prompt on first launch (re-openable in Settings); deeply optimized Low-End Mode by detaching spotlight pointer listeners, scaling down PolygonCanvas WebGL meshes, unmounting offscreen tabs, and removing heavy blur/SVG passes; added a toggleable FPS overlay HUD in Settings; simplified Eclipse into a minimal crescent icon; and animated the top header reveal whenever switching workspaces or studio windows.',
    dateLabel: 'Dec 25, 2026',
  },
  {
    id: 'chg-dec25-v240-hw-flicker-shortcuts-glow-archive',
    tag: 'Release',
    title: 'Native Encrypted .aet Format, Auto Low-End Mode, Zero-Flicker Engine & Studio Nav',
    summary:
      'Every backup, folder, workspace, and library asset export now compiles into a native binary .aet container encrypted with Web Crypto AES-256-GCM + gzip compression and optional passphrase protection (with seamless legacy .json import support); added automatic hardware detection on first launch for Low-End Mode (Beta); eliminated initial load and workspace-entry flickers; added Alt+1..i and Alt+Arrow Workspaces Studio navigation with dynamic border glow; rebound Alt+3 to Analytics and Alt+4 to Settings; and added Disable Source Archiving with storage warnings.',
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
    id: 'chg-header-outside-back',
    tag: 'Nav',
    title: 'Smart Header Pull-Down Navigation',
    summary:
      'Pulling down the floating header from inside any workspace now returns you directly to the last page you had open outside the workspace instead of always jumping to Dashboard.',
    dateLabel: 'Dec 20, 2026',
  },
  {
    id: 'chg-studio-glide-safe-close',
    tag: 'Update',
    title: 'Workspaces Studio Slow Glide & Safe Close',
    summary:
      'Workspaces Studio now glides smoothly into view, and closing or deleting workspaces removes cards cleanly without lag or automatically opening another workspace.',
    dateLabel: 'Dec 20, 2026',
  },
  {
    id: 'chg-workspace-title-lander-bell',
    tag: 'UI',
    title: 'Dynamic Workspace Title & Lander Notifications',
    summary:
      'Aether Studio now displays your active workspace name alongside Aether Studio in the header, and the Notification Center bell is available on the lander page when signed in.',
    dateLabel: 'Dec 20, 2026',
  },
  {
    id: 'chg-annote-notes-only',
    tag: 'AI',
    title: 'Text-Only Image Extraction with Annote',
    summary:
      'Using annote on images across Eclipse, Gemini, and Aether Studio transcribes structured Markdown notes straight to your open Aether-Note page without appending the raw image.',
    dateLabel: 'Dec 19, 2026',
  },
  {
    id: 'chg-aethernote-sections-blur',
    tag: 'Notes',
    title: 'Distinct Section Colors & Page Tile Transitions',
    summary:
      'Every newly created Aether-Note section automatically picks a color distinct from prior sections, and page tiles smoothly blur-transition whenever switching sections.',
    dateLabel: 'Dec 19, 2026',
  },
  {
    id: 'chg-aethernote-editor-polish',
    tag: 'Perf',
    title: 'Jitter-Free Block Reorder & Faster Clipboard Flow',
    summary:
      'Eliminated single/multi-block reorder jitter with a subtle drag backdrop blur, sped up cut, paste, undo, and redo animations, and isolated the block-insert bar from custom page fonts.',
    dateLabel: 'Dec 18, 2026',
  },
  {
    id: 'chg-aethernote-blur-focus-cleanup',
    tag: 'Fix',
    title: 'Instant Block Outline Fade & Caret Preservation',
    summary:
      'Resolved stale active block outlines lingering after clicking away in Aether-Note and hardened zero-caret-jump cursor placement across inline formatting toggles and bullet indentation.',
    dateLabel: 'Dec 18, 2026',
  },
  {
    id: 'chg-local-docs-export-cache',
    tag: 'Release',
    title: 'IndexedDB Local Source & Attachment Binary Persistence',
    summary:
      'Uploaded PDFs, Office files, images, and Eclipse attachments now persist in local IndexedDB storage, restore reliably on preview/download, and bundle cleanly inside workspace and folder exports.',
    dateLabel: 'Dec 16, 2026',
  },
  {
    id: 'chg-local-docs-theme-bullets',
    tag: 'UI',
    title: 'Theme-Matched Note Bullets & Section Page Tinting',
    summary:
      'Aether-Note list bullets and checkmarks now adapt automatically to your active accent palette while newly created note pages inherit crisp section tinting and tactile click animations.',
    dateLabel: 'Dec 16, 2026',
  },
  {
    id: 'chg-local-docs-polish-scroll',
    tag: 'Perf',
    title: 'Fluid Studio Horizontal Track, Scratchpad & Notification Scrolling',
    summary:
      'Upgraded Workspaces Studio horizontal card wheel scrolling alongside silky Lenis momentum scrolling inside Scratchpad and Notification Center lists with polished card rim glow seams.',
    dateLabel: 'Dec 16, 2026',
  },
  {
    id: 'chg-notif-center-4-tabs',
    tag: 'Update',
    title: '4-Tab Notification Center with Momentum Encouragement',
    summary:
      'Introduced the unified General, Timetable, Exam Schedule, and Tasks Notification Center popover with live daily study comparison insights and changelog history.',
    dateLabel: 'Dec 14, 2026',
  },
  {
    id: 'chg-notif-auto-done',
    tag: 'Sync',
    title: 'Auto-Done Past Schedules & Clean Past Alert Pruning',
    summary:
      'Timetable slots, Exam dates, and Calendar entries now transition automatically to Done once their scheduled window elapses and clear outdated notification alerts in real time.',
    dateLabel: 'Dec 14, 2026',
  },
  {
    id: 'chg-liquid-studio-textures',
    tag: 'UI',
    title: 'Creator Studio Liquid Glass Optics & Scroll-Tracked Glows',
    summary:
      'Upgraded Creator Studio and Library modals with sculpted Liquid Glass depth and GPU-composited cursor glow tracking that stays locked cleanly during list scrolling.',
    dateLabel: 'Dec 12, 2026',
  },
  {
    id: 'chg-library-direct-edit',
    tag: 'UX',
    title: 'Direct Workspace Metadata Editing & Reordering in My Library',
    summary:
      'Rename workspaces, refine descriptions, reassign folder organization, and drag-reorder Library cards directly from the My Library grid.',
    dateLabel: 'Dec 12, 2026',
  },
  {
    id: 'chg-notebook-perf-columns',
    tag: 'Perf',
    title: 'Independent Studio Column Scrolling & Pinned Prompt Composer',
    summary:
      'Decoupled Sources, Chat, and Studio Outline column scrolling in Aether Studio and anchored the prompt composer reliably at the viewport floor without overflow shifting.',
    dateLabel: 'Dec 10, 2026',
  },
  {
    id: 'chg-notebook-perf-compositor',
    tag: 'Perf',
    title: '120 FPS Compositor Spotlight Layering & Reduced Paint Thrash',
    summary:
      'Moved dynamic hover spotlight layers onto dedicated GPU compositor layers to maintain smooth frame pacing across multi-panel study views.',
    dateLabel: 'Dec 10, 2026',
  },
  {
    id: 'chg-nov-eclipse-agent-launch',
    tag: 'AI',
    title: 'Floating Eclipse Copilot Across Dashboard & Workspaces',
    summary:
      'Introduced the resizable, edge-tuckable Eclipse floating sidekick for quick multi-turn Q&A, file analysis, and contextual study help from anywhere in Aether.',
    dateLabel: 'Nov 29, 2026',
  },
  {
    id: 'chg-nov-workspaces-studio-memory',
    tag: 'Nav',
    title: 'Workspaces Studio Switcher & Per-Workspace View Memory',
    summary:
      'Launched the quick-access Workspaces Studio bar for reordering and switching open workspaces while restoring your exact active studio panel, note page, and scroll position.',
    dateLabel: 'Nov 29, 2026',
  },
  {
    id: 'chg-nov-aethernote-canvas',
    tag: 'Notes',
    title: 'Block-Based Aether-Note Spatial Canvas & Live Markdown',
    summary:
      'Launched the block-based Aether-Note editor with real-time Discord Markdown rendering, H1–H4 structured headings, divider blocks, and fluid multi-notebook navigation.',
    dateLabel: 'Nov 25, 2026',
  },
  {
    id: 'chg-nov-aethernote-diagrams-katex',
    tag: 'Notes',
    title: 'Mermaid Flow Diagrams, KaTeX Math & Runnable Code Blocks',
    summary:
      'Added interactive diagram canvases, crisp KaTeX mathematical equation blocks, and VS Code-themed multi-language code blocks inside Aether-Note.',
    dateLabel: 'Nov 25, 2026',
  },
  {
    id: 'chg-nov-aethernote-ink-fonts',
    tag: 'Design',
    title: 'Pressure-Sensitive Ink Canvases, Highlighters & Custom Fonts',
    summary:
      'Integrated embedded freehand drawing canvases, rich text/highlight swatches, and custom .ttf/.otf/.woff font uploads alongside Google Fonts.',
    dateLabel: 'Nov 25, 2026',
  },
  {
    id: 'chg-nov-gcal-sync',
    tag: 'Sync',
    title: 'Google Calendar Two-Way Pull & Push Synchronization',
    summary:
      'Connected live Google Calendar event pull and push synchronization inside the Dashboard Calendar module so schedules stay unified across devices.',
    dateLabel: 'Nov 21, 2026',
  },
  {
    id: 'chg-nov-ai-schedule-decoders',
    tag: 'AI',
    title: 'Gemini Vision Decoders for Timetable, Exams & Syllabi',
    summary:
      'Added photo and PDF schedule scanning powered by Gemini Vision to extract Weekly Timetable classes, Exam countdowns, and multi-course Syllabi in seconds.',
    dateLabel: 'Nov 21, 2026',
  },
  {
    id: 'chg-nov-metaverse-dashboard',
    tag: 'Layout',
    title: '12-Column Modular Dashboard Grid & 4-Corner Resizing',
    summary:
      'Launched resizable dashboard cards with 4-corner/edge drag handles, row-stable 12-column packing, inline title renaming, and isolated card instances.',
    dateLabel: 'Nov 17, 2026',
  },
  {
    id: 'chg-nov-metaverse-freeform-mode',
    tag: 'Layout',
    title: 'Metaverse Freeform Canvas & Card Pinning',
    summary:
      'Added Metaverse spatial arrangement mode for dragging and stacking dashboard cards freely in Z-order alongside one-click pin locks.',
    dateLabel: 'Nov 17, 2026',
  },
  {
    id: 'chg-nov-analytics-matrix',
    tag: 'Analytics',
    title: '365-Day Study Activity Matrix & Timeline Area Graph',
    summary:
      'Built live workspace study time tracking rendered across a multi-year GitHub-style heatmap and a luminous Day/Month/Year Study Timeline curve.',
    dateLabel: 'Nov 12, 2026',
  },
  {
    id: 'chg-nov-audit-ledger-csv',
    tag: 'Analytics',
    title: 'Activity Breakdown & Exportable CSV Audit Ledger',
    summary:
      'Added per-workspace interaction distribution telemetry and a timestamped Activity Audit Ledger with one-click CSV report export inside Analytics.',
    dateLabel: 'Nov 12, 2026',
  },
  {
    id: 'chg-nov-notebook-palettes',
    tag: 'Release',
    title: 'Multi-Source Aether Studio Knowledge Q&A',
    summary:
      'Released grounded document synthesis across PDFs, slides, and docs with automated study guides, FAQs, briefings, and audio overview scripts.',
    dateLabel: 'Nov 8, 2026',
  },
  {
    id: 'chg-nov-palette-custom-studio',
    tag: 'Design',
    title: 'Theme Palette Studio & Custom Color Configurator',
    summary:
      'Introduced curated Liquid Glass themes, Custom Palette builders, and Light/Dark appearance synchronization across every panel and chart.',
    dateLabel: 'Nov 8, 2026',
  },
  {
    id: 'chg-nov-foundation-glass',
    tag: 'Launch',
    title: 'Liquid Glass Architecture & Polygon Mesh WebGL Lander',
    summary:
      'First public release uniting frosted Liquid Glass optical surfaces with an interactive WebGL polygon simulation lander.',
    dateLabel: 'Nov 3, 2026',
  },
  {
    id: 'chg-nov-firebase-backups',
    tag: 'Sync',
    title: 'Firebase Cloud Persistence & Full Archive JSON Backups',
    summary:
      'Connected multi-device Firebase Authentication & Cloud Firestore sync alongside complete portable archive backup/restore support.',
    dateLabel: 'Nov 3, 2026',
  },
  {
    id: 'chg-nightcore-beta',
    tag: 'Beta',
    title: 'Nightcore Mouse Dwell Auto-Click & Radial HUD',
    summary:
      'Hands-free dwell clicking (0.10s–2.00s configurable threshold) with a theme-reactive radial charge ring and Fast/Nightcore/Relaxed timing presets.',
    dateLabel: 'Experimental',
  },
  {
    id: 'chg-nightcore-safety-guards',
    tag: 'Safety',
    title: 'Smart Editor Failsafes & Global Escape Abort',
    summary:
      'Built automatic dwell-click pause guards over text inputs, rich-note editors, scrollbars, and drawing canvases alongside instant Escape cancellation.',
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
} {
  if (!scheduleFeed) {
    return { timetableItems: [], examItems: [], taskItems: [] };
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

  // 1. Timetable & Calendar Schedule: Weekly updates in real time — old/elapsed events discarded
  const timetableEntries: Array<{
    sortDay: number;
    sortMin: number;
    item: AppNotificationItem;
  }> = [];
  const slotDedupeKeys = new Set<string>();

  const ttPause = getStoredTimetablePauseState();
  const todayDateKey = toLocalDateKey(now);
  const taskById = new Map<string, TaskItem>(tasks.map((t) => [t.id, t]));

  for (const slot of timetableSlots) {
    if (slot.linkedTaskId) {
      const linkedTask = taskById.get(slot.linkedTaskId);
      if (!linkedTask) continue;
      if (linkedTask.completed) {
        const evalCheck = evaluateTimetableSlotStatus(slot, now);
        if (!linkedTask.repeatDays?.length || evalCheck.dayDelta === 0) continue;
      }
    }
    slotDedupeKeys.add(
      `${slot.day}|${(slot.subject || '').trim().toLowerCase()}|${slot.startTime || ''}`
    );
    const evalInfo = evaluateTimetableSlotStatus(slot, now);
    if (evalInfo.status === 'elapsed') continue;
    const slotDateKey = addDaysToLocalDateKey(todayDateKey, evalInfo.dayDelta);
    if (isTimetablePausedForDay(ttPause, slotDateKey, slot.day, now)) continue;

    const isLive = evalInfo.status === 'live';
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
        evalInfo.minutesRemaining !== null && evalInfo.minutesRemaining > 0
          ? `Now · ${formatRelativeMinutesLabel(evalInfo.minutesRemaining)} left`
          : 'Live now';
    } else if (evalInfo.dayDelta === 0) {
      rightLabel =
        evalInfo.minutesUntilStart !== null && evalInfo.minutesUntilStart <= 360
          ? `In ${formatRelativeMinutesLabel(evalInfo.minutesUntilStart)}`
          : 'Today';
    } else if (evalInfo.dayDelta === 1) {
      rightLabel = 'Tomorrow';
    } else {
      rightLabel = slot.day;
    }

    const subtitleParts = [timeRange, slot.kind];
    if (slot.room) subtitleParts.push(slot.room);

    timetableEntries.push({
      sortDay: evalInfo.dayDelta,
      sortMin: evalInfo.startMin ?? 1440,
      item: {
        id: `tt:${slot.id}:${slot.day}:${slot.startTime}:${slot.endTime}`,
        tab: 'timetable',
        kind: 'timetable',
        title: slot.subject,
        subtitle: subtitleParts.join(' · '),
        timeLabel: rightLabel,
        isLive,
        urgent:
          isLive ||
          (evalInfo.dayDelta === 0 &&
            evalInfo.minutesUntilStart !== null &&
            evalInfo.minutesUntilStart <= 30),
        onAction: onJumpToDashboard,
      },
    });
  }

  // Merge today's active Calendar / Google Calendar events (enabled cards only; strictly 1-day window)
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
    if (diffDays !== 0) continue;

    const eventWeekday = getWeekdayShort(new Date(parsedDate.localMidnightMs));
    const startMin = ev.allDay ? null : parseTimeTokenToMinutes(ev.startTime);
    const endMin = ev.allDay ? null : parseTimeTokenToMinutes(ev.endTime);

    const dedupeKey = `${eventWeekday}|${(ev.title || '').trim().toLowerCase()}|${
      ev.allDay ? '' : ev.startTime || ''
    }`;
    if (slotDedupeKeys.has(dedupeKey)) continue;

    const isLive = evStatus === 'live';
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
    } else if (startMin !== null && startMin > nowMin && startMin - nowMin <= 360) {
      rightLabel = `In ${formatRelativeMinutesLabel(startMin - nowMin)}`;
    } else {
      rightLabel = ev.allDay ? 'Today · All day' : 'Today';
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
        urgent:
          isLive ||
          (diffDays === 0 && startMin !== null && startMin >= nowMin && startMin - nowMin <= 30),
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

  return {
    timetableItems: timetableEntries.map((e) => e.item),
    examItems: examEntries.map((e) => e.item),
    taskItems: taskEntries.map((e) => e.item),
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
        const order: NotificationTab[] = ['general', 'timetable', 'exams', 'tasks'];
        const prevIdx = order.indexOf(prevTab);
        const nextIdx = order.indexOf(nextTab);
        setTabDirection(nextIdx >= prevIdx ? 1 : -1);
        return nextTab;
      });
    }, []);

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

    const { timetableItems, examItems, taskItems } = useMemo(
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

    const activeList = useMemo(() => {
      switch (activeTab) {
        case 'timetable':
          return visibleTimetable;
        case 'exams':
          return visibleExams;
        case 'tasks':
          return visibleTasks;
        default:
          return generalItems;
      }
    }, [activeTab, generalItems, visibleTimetable, visibleExams, visibleTasks]);

    const allTabItems = useMemo(
      () => [...generalItems, ...visibleTimetable, ...visibleExams, ...visibleTasks],
      [generalItems, visibleTimetable, visibleExams, visibleTasks]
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
      { id: 'exams', label: 'Exam Schedule', count: visibleExams.length },
      { id: 'tasks', label: 'Tasks', count: visibleTasks.length },
    ];

    if (typeof document === 'undefined') return null;

    const renderNotificationRow = (item: AppNotificationItem) => {
      const isUnread = !readIds.has(item.id);
      const isFeatured = Boolean(item.featured);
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
                item.urgent && !item.isLive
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
                  className={`text-xs font-bold truncate ${
                    darkMode ? 'text-slate-100' : 'text-slate-900'
                  }`}
                >
                  {item.title}
                </p>
                {item.badge && (
                  <span
                    className="text-[9.5px] font-mono font-bold uppercase tracking-wider shrink-0"
                    style={{ color: activePalette.primary }}
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              {item.timeLabel && (
                <span
                  className={`text-[10px] font-mono tabular-nums shrink-0 ${
                    item.isLive
                      ? 'font-bold'
                      : item.urgent
                      ? 'text-rose-400 font-semibold'
                      : isFeatured
                      ? darkMode
                        ? 'text-slate-200 font-semibold'
                        : 'text-slate-700 font-semibold'
                      : darkMode
                      ? 'text-slate-400'
                      : 'text-slate-500'
                  }`}
                  style={item.isLive ? { color: activePalette.primary } : undefined}
                >
                  {item.timeLabel}
                </span>
              )}
            </div>
            <p
              className={`text-[11px] leading-snug mt-0.5 tabular-nums ${
                isFeatured ? 'line-clamp-3' : 'line-clamp-2'
              } ${darkMode ? 'text-slate-300/90' : 'text-slate-600'}`}
            >
              {item.subtitle}
            </p>

            {item.ctaLabel && item.onCtaClick && (
              <div className="mt-2.5 flex items-center gap-2">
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
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0 mt-0.5">
            {isUnread && (
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{
                  backgroundColor:
                    item.urgent && !item.isLive ? '#f43f5e' : activePalette.primary,
                  boxShadow: `0 0 8px ${
                    item.urgent && !item.isLive ? '#f43f5e' : activePalette.primary
                  }`,
                }}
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
                className="relative overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y"
                style={{
                  height: bodyHeight !== null ? '100%' : 'auto',
                  maxHeight: `${maxBodyHeight}px`,
                  WebkitOverflowScrolling: 'touch',
                }}
              >
                <div ref={smoothContentRef} className="relative overflow-hidden">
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
                                                <motion.p
                                                  key={`chg-desc-${entry.id}`}
                                                  initial={{ height: 0, opacity: 0 }}
                                                  animate={{ height: 'auto', opacity: 1 }}
                                                  exit={{ height: 0, opacity: 0 }}
                                                  transition={{ duration: 0.15, ease: 'easeOut' }}
                                                  className={`overflow-hidden text-[11px] leading-snug mt-1 ${
                                                    darkMode ? 'text-slate-400' : 'text-slate-600'
                                                  }`}
                                                >
                                                  {entry.summary}
                                                </motion.p>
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
              ) : activeList.length === 0 ? (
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
                      ? 'Weekly timetable is clear'
                      : activeTab === 'exams'
                      ? 'No upcoming exams'
                      : 'No pending tasks'}
                  </p>
                  <p className="text-[11px] opacity-80">
                    {activeTab === 'timetable'
                      ? 'Remaining classes for this week appear here in real time. Past blocks are automatically discarded.'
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
                        ? 'Live & remaining this week'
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
