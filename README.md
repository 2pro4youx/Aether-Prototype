# 🌌 Aether

**A fluid, flexible, and capable knowledge studio — uniting note-taking with artificial intelligence, topographic study tracking, and customizable liquid glass aesthetics.**

[![License: All Rights Reserved](https://img.shields.io/badge/License-All_Rights_Reserved-dc2626?style=for-the-badge&logo=lock&logoColor=white)](#-license--legal-notice)
[![Use Case: Educational & Local Only](https://img.shields.io/badge/Purpose-Educational_%26_Local_Only-f59e0b?style=for-the-badge&logo=bookstack&logoColor=white)](#-terms-of-use)
[![Redistribution: Prohibited](https://img.shields.io/badge/Redistribution_%26_Hosting-Strictly_Prohibited-991b1b?style=for-the-badge&logo=probot&logoColor=white)](#-terms-of-use)
[![Milestone: Major Pre-Beta](https://img.shields.io/badge/Milestone-Major_Pre--Beta_(Close_to_Beta)-8b5cf6?style=for-the-badge&logo=rocket&logoColor=white)](#-major-pre-beta-update--highlights)

[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Google Gemini API](https://img.shields.io/badge/Gemini_API-@google%2Fgenai-4285F4?style=flat-square&logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![Firebase](https://img.shields.io/badge/Firebase-Auth_%26_Firestore-FFCA28?style=flat-square&logo=firebase&logoColor=black)](https://firebase.google.com/)
[![Android & Mobile Ready](https://img.shields.io/badge/Android_%26_Mobile-Optimized-3DDC84?style=flat-square&logo=android&logoColor=white)](#-major-pre-beta-update--highlights)
[![Offline PWA Ready](https://img.shields.io/badge/PWA-Offline--First_IndexedDB-000000?style=flat-square&logo=pwa&logoColor=white)](#-december-25-update-highlights)
[![Encrypted .aet Archives](https://img.shields.io/badge/Exports-Secure_.aet_Archives-10B981?style=flat-square&logo=shield&logoColor=white)](#-december-25-update-highlights)

---

## 🚀 Major Pre-Beta Update & Highlights

> 🎯 **Road to Beta:** This **Major Pre-Beta Update** brings Aether to the doorstep of its official **Beta** release—delivering synchronized Eclipse + Aether-Note motion physics, Drawing & Diagram studio upgrades, lag-free right-click canvas navigation, and expanded rich-text & table formatting palettes.

### ✨ December 27 — **Calendar Split Expansion & Dashboard UI Polish** (`v2.51`)
* **Calendar Split Vertical Expansion, Mobile Metaverse Gate & Smooth Low-End / Mobile Scrolling (`v2.51` — Minor UI Update):** Expanded the **Calendar** month grid vertically inside both side-by-side split modes (**Calendar Left** and **Calendar Right**) to fill the full card height cleanly with balanced row tracks and proportional day tiles; disabled accidental card resizing in mobile normal view and enabled the **Metaverse** button on mobile toolbars for intentional resizing and rearranging; and restored fluid page scrolling across **Dashboard** cards in **Low-End Mode** and on touchscreens with scroll chaining and `touch-action: pan-y` row handling.

### 🚀 December 26 — **Moonlight, Wrapped, AI Sort & Minor Patch** (`v2.44 – v2.50`)
* **Eclipse Auto-Confirm, Recap Anti-Replay & Low-End Texture Support (`v2.50` — Minor Patch):** Added an **Auto-Confirm Eclipse Prompts** toggle inside **Settings → Gemini Model & API** alongside natural-language intent detection (auto-confirming actions requested in the same prompt or confirming pending cards on follow-up prompts like *"confirm all"*); restored the static palette ambient glow, **Clean / Micro Dots / Topographic** background texture customizations, and translucent card depth inside **Low-End Mode**; simplified the top-header connectivity Moon tooltip cleanly to **Online / Offline** and illuminated the Moon in **glowing green** on weekends (Sat–Sun); fixed **Eclipse Wrapped Monthly Recap** replaying on exit, gated Wrapped off for brand-new accounts without activity yet, and removed the duplicate Daily Rhythm peak block; expanded changelog entries with discrete distributed bug fixes; and generalized `.aet` archive references for security.
* **Dashboard AI Sort, Icon-Only Toolbar, Theme Transition Restore & Eclipse Confirmation Fix (`v2.49` — Minor Bug Fix, Feature Addition & Feature Revisions):** Added context-aware **AI Sort** to intelligently reorder and balance **Dashboard** blocks into 12-column rows; reordered Dashboard toolbar controls to **Lock → AI Sort → Presets → Metaverse** with icon-only animated buttons and hover tooltips; moved **Consistency** below the **Focus Logged** count and smoothed the **Eclipse Wrapped** modal exit animation; restored the optical fullscreen blur transition on **Light ↔ Dark Mode** switches; and fixed missing **Eclipse Confirm & Apply** action cards on casual/follow-up requests.
* **Smooth Metaverse Spatial Animation, Boot Bypass & Short Card Titles (`v2.48`):** Entering and exiting **Metaverse Edit** mode now smoothly interpolates every card between 12-column grid rects and elevated spatial Z-depth coordinates above an animated perspective horizon grid; authenticated **Dashboard** loads automatically skip the `#aether-boot-loader` screen to avoid reload flicker; and Dashboard card headings use crisp short names (**Matrix**, **Tasks**, **Planner**, **Syllabus**, **Exams**, **Timetable**, **Timeline**, **Scratchpad**, **Calendar**).
* **Smooth Low-End Optimization, Compact Settings & Eclipse Toggle (`v2.47`):** Overhauled **Low-End Mode** with GPU-composited opacity + `translate3d` micro-glides (`200ms cubic-bezier`), static background canvas compositing, CSS scroll layout containment on cards, and blur-free **Eclipse** transitions; shrunk top **Appearance** and **Low-End Mode** cards and abstracted Settings sub-panels; and added an **Eclipse Floating Copilot** toggle inside **Settings → Gemini Model & API** to completely hide Eclipse while keeping **Gemini Workspace** active.
* **Live Orbital Moon Updates, Coronal Connectivity Morph & Clean Eclipse Emblem (`v2.46`):** Lunar phase and orbital apparent size now update live across midnight transitions, tab refocuses, and connectivity changes without refreshes; online/offline switches trigger a multi-stage totality ring, diamond glint, astrolabe halo, and lunar mask sweep inside the top header; and removed the circular green/status dot from Eclipse launchers and headers.
* **Eclipse Wrapped Monthly Recap, Dashboard Presets, 20s Tips & Cold Offline Init + Fixes (`v2.45`):** Added the single-page **Monthly Recap** revealed by a multi-stage totality Moon animation (in **Analytics** and auto-surfaced during the **last 5 days of the month**), **5 curated Dashboard Presets**, optional **20-second Eclipse Dashboard tips**, instant cold-offline Guest initialization without network stalls, and fixes for deleted Notification Center tasks, blank Eclipse card creation, and repeating-task timetable deletion sync.
* **Moonlight — Header Connectivity Moon, Daily Lunar Sizes & Festival Moons (`v2.44`):** Placed an icon-only connectivity Moon beside the **Aether / Workspace** anchor in every top header mode (**Full Moon** online, **Crescent** offline with frosted **LiquidGlassTooltip** hover hints and docked pop-down animation), paired with read-only automatic daily Moon phase/size progression rendered in **Cormorant Garamond** italic serif and **red Lunar New Year** / **yellow New Year** festival moons.

### 📅 December 25 Update Highlights
* **Offline-First Progressive Web App (`v2.43`) — IndexedDB Sync Queue & Offline UI Guards:** Integrated `vite-plugin-pwa` (`registerType: 'autoUpdate'`) caching all static bundles, styles, icons, SVGs, and fonts with a pitch-black `#000000` standalone web manifest and an **Install App** trigger in **Settings**; mirrors workspaces, **Aether-Note** notebooks, library folders, and dashboard changes into **IndexedDB** (`aether_offline_workspace_db_v1`) so notes and workspaces remain viewable, creatable, and editable without internet and automatically reconcile with Firestore when connectivity returns; tracks `navigator.onLine` + `online`/`offline` events to render a subtle top-left **Offline** badge and gracefully disable AI/RAG chat, Gemini Workspace, Eclipse, AI photo scanners, and Google Sign-In/Calendar sync with clear tooltips instead of network errors.
* **Theme-Matched Startup Boot Loader, Simplified Graphics Card & Lighter Aether-Note Drag Blur (`v2.42`):** Added a GPU-composited `#aether-boot-loader` startup animation matched immediately to your saved dark/light theme and active palette while workspace modules load; abstracted Graphics & Low-End Mode settings into an uncluttered one-glance card; and dialled down dragged **Aether-Note** block blur for crisp, lighter translucency.
* **"NASA PC (GPU) or Nah" Hardware Prompt, Deep Low-End Mode Optimization & Toggleable FPS Overlay (`v2.41`):** Prompts on first launch (and anytime via **Settings → General → NASA PC Check**) asking whether you are running a dedicated GPU or an integrated study laptop to configure **Low-End Mode (`Beta`)**; deeply optimizes runtime performance by detaching pointer spotlight listeners, scaling down **PolygonCanvas** WebGL work, unmounting offscreen tabs/studios, wrapping animations in `MotionConfig reducedMotion="always"`, removing unused SVG displacement filters, and adding a zero-rerender **FPS Overlay** toggle right inside **Settings → General**.
* **Minimal Eclipse Icon & Top Header Workspace-Switch Animation:** Streamlined the **Eclipse** moon badge to a clean minimal silhouette across chat and Settings, and updated the floating desktop **Header** to glide down cleanly for `1s` with its active studio switcher pill whenever switching between workspaces or workspace windows (**Aether Studio**, **Aether-Note**, **Gemini Workspace**).
* **Native Secure `.aet` File Format — Featured in Notification Center:** Every full backup, Library folder export, selective Workspace export, and standalone asset export now saves exclusively as a compact, secure encrypted `.aet` archive with optional custom passphrase protection, showcased right inside the **Notification Center** while preserving seamless import support for legacy `.json` backups.
* **Hardware Auto-Detected Low-End Mode & Zero-Flicker Load Engine:** Automatically inspects CPU threads, device memory, WebGL GPU renderer, Reduced Motion, and Data Saver on initial setup to engage **Low-End Mode (`Beta`)** when appropriate (without overriding manual toggles), pairs it with a synchronous pre-paint style bootstrapper in `index.html`, eager **Dashboard** rendering, chunk-preloaded blur reveals, and isolated `Suspense` boundaries to eliminate load-time and workspace-entry flickers.
* **Workspaces Studio Keyboard Navigation & Dynamic Border Glow:** While **Workspaces Studio** is open, press `Alt + 1`, `Alt + 2`, ..., `Alt + i` (matching each open workspace card) or `Alt + ArrowLeft` / `Alt + ArrowRight` to navigate across workspaces as the active border glow and **Workspace Glimpse** drawer track your selection, then hit `Enter` to open.
* **Settings Subpage Blur Transitions, Pointer Glow Slider, Rebound Hotkeys & First-Launch Changelog:** Switching between Settings subpages now animates with a smooth frosted blur transition; **Settings → General** gains a dedicated **Pointer Glow Opacity** slider (`15%–250%`, synced live with right-click drag); outside-workspace `Alt+3` now opens **Analytics** and `Alt+4` opens **Settings**; and a comprehensive categorized **What's New** changelog modal launches automatically on first launch only and remains re-openable anytime from **Notification Center**.
* **Disable Source Archiving Setting (with Storage Warning):** Added a toggle inside **Settings → General** (synced across preferences & `.aet` backups) to disable the 14-day idle document archiver—keeping Aether Studio files stored indefinitely alongside a clear warning that local storage usage increases per usage.
* **Hold-`Esc` Workspace Exit Timer & Clean Aether Studio Header:** Holding `Esc` inside any focused workspace displays a smooth circular progress timer HUD that exits cleanly once completed without breaking quick single-tap `Esc` modal dismissals; also removed the redundant source/canvas count subtitle line from **Aether Studio**.
* **Minimal Eclipse Emblem & Full-App Eclipse Navigation/Settings Controls:** Replaced Eclipse's badge across chat and Settings with a crisp minimal masked-crescent **Eclipse** emblem, and upgraded **Eclipse** to guide users across every screen and shortcut, inspect live **Study Analytics**, and apply changes across **Workspaces** (open/close/switch studio), **Folders**, **Tasks**, **Timetable**, **Dashboard**, **Settings**, **Theme Appearance & Palettes**, **Low-End Mode**, **Pointer Glow Opacity**, **Source Archiving**, **Gemini/Eclipse Personalization**, **AI Model**, and **Nightcore Mouse** via interactive confirmation cards.
* **Aether Studio Rebrand, Aether-Note Image Paste & Cropping, and Smart Empty Block Deletion:** Rebranded **Aether Notebook** to **Aether Studio** across the entire suite; added instant `Ctrl+V` / `Cmd+V` clipboard image pasting inside **Aether-Note** with automatic fit-by-default framing and an interactive image crop studio (aspect presets, rotation, freehand handles); and updated `Delete` / `Backspace` on empty bullets or empty blocks so they delete cleanly and move cursor focus back to the previous bullet or block.
* **Updated Keyboard Commands (`Alt+N`, `Alt+/`, `Alt+K`, Workspace `Alt+1..3`):** Bound `Alt+N` to **Create New**, added `Alt+/` alongside `⌘/` (`Ctrl+/`) for **Keyboard Shortcuts** (replacing the standalone `?` trigger), added `Alt+K` to toggle the **Notification Center**, and enabled `Alt+1`, `Alt+2`, and `Alt+3` to switch directly between **Gemini Workspace**, **Aether Studio**, and **Aether Note** when a workspace is active and focused.

### 📅 December 24 Update Highlights
* **Low-End Mode (`Beta`) — GPU-Free Translucent Study Mode:** Added an inline **Low-End Mode (Beta)** toggle beside **Theme Appearance** in **Settings** and advertised it in the **Notification Center** bar so students on ultrabooks, Chromebooks, or integrated graphics can study smoothly without a dedicated GPU—replacing heavy `backdrop-filter` glass blurs, card hover glow highlights, spotlight shaders, ambient orbs, click ripples, smooth-scroll RAF loops, and custom cursor overlays with simple translucent cards and zero-glow hover surfaces.
* **Laid-Out Pre-Rendering, Zero Double-Blur & Slower Workspaces Studio Glide:** Replaced `display: none` pre-warming with laid-out offscreen pre-rendering across main views and dormant studios, eliminated double-composite `backdropFilter` and subpixel `scale()` passes during window transitions to fix first-open frame spikes, and slowed down the **Workspaces Studio** opening drawer glide for a calmer reveal.

### 📅 December 23 Update Highlights
* **Animated Command Palette, Spotlight Glow Polish & Settings Declutter:** Added spring-animated transitions, smooth height morphing, staggered shortcut rows, and a sliding selection highlight to the **Command Palette & Shortcuts** menu; anchored the search button beside the **Notification Center** across every desktop and mobile top header; refined radial cursor glow textures with localized border beams; decluttered **Settings** (removing the redundant active-theme banner, filler captions, and agent subtitles, plus a minimal `v2.30` footer); and retained hardware-optimized frosted blur window transitions.
* **Command Palette (`⌘K` / `Ctrl+K`), Global Shortcuts & Beta Frame-Rate Polish:** Introduced a liquid-glass **Command Palette** and shortcuts reference (`?` / `⌘/`) to jump straight to workspaces, Aether-Note pages, Gemini chats, sources, or app actions (`Alt+1..5`, `Alt+W/C/T`, `Alt+G/B/E`), modularized heavy views with `React.lazy` + background idle pre-warming and Vite vendor chunk splitting, and smoothed out Workspace Studio, Header morph, and spotlight glow frame rates.
* **Titanium Monochrome Default & Animated OLED Finish Switcher:** Promoted **Titanium Monochrome** (and **Solid Titanium**) to Aether's primary first/default theme, added animated **OLED Pitch** and **OLED Black** themes, introduced an icon-only gradient/solid toggle, and dynamically expanded Custom & Solid Studio cards across remaining grid columns.
* **Horizontal Topographic Strata & Uniform Solid Backgrounds:** Redesigned the topographic canvas texture with seamless horizontal contoured strata lines, enforced completely flat uniform solid canvas rendering with zero brightness falloffs, restored frosted drag blur on Aether-Note blocks, and connected icon pack, texture, and palette changes to window blur transitions.
* **Auto-Syncing Repeating Tasks ⇄ Weekly Timetable:** Adding, editing, completing, or removing repeating **Tasks** automatically synchronizes linked **Weekly Timetable** slots in real time and reconciles any drift cleanly at startup without duplicate blocks.
* **Eclipse Live Schedule, Dashboard & Workspace Controls:** Enabled **Eclipse** to create, edit, and remove **Tasks**, **Weekly Timetable** sessions, **Dashboard** cards, **Workspaces**, and **Library Folders** straight from chat via interactive **Confirm & Save / Dismiss** confirmation cards.
* **Eclipse Aether-Note Page Creation & Editing:** Granted **Eclipse** full ability to create new **Aether-Note** pages in any notebook section and update existing note pages directly when asked.
* **Displaced Glow Fix, Light Mode Chat Contrast & Smart Gemini Auto-Naming:** Fixed displaced cursor spotlight glows by isolating non-inheriting pointer coordinates and recalibrating GPU orb bounds, fixed Light Mode Gemini chat bubbles and Library/Settings card borders and dividers, shortened the workspace header auto-hide delay to **1 second**, and enabled automatic AI conversation naming in **Gemini Workspace**.
* **Smoother Workspace Reveal, Delayed Top Header Exit & Adaptive Settings Tabs:** Tuned workspace launches for a silkier, gently paced frosted blur reveal with a **1-second** workspace top header auto-exit reveal, matched header branding ink cleanly in light mode, and switched narrow **Settings** tabs to single-row responsive icons.

### ✨ What's New in This Pre-Beta Milestone
* **Weekly Timetable Studio Upgrades:** Smooth spring-animated customization windows with Lenis smooth modal scrolling, multi-day **Pause** schedules (Today, 3/7 Days, custom end date, or specific weekdays) with Notification Center filtering, per-day **Weekly Lunch** windows, custom per-day class timings, priority sub-card highlights, and animated **Only This vs. All Repeating** confirmation popups when editing or deleting repeating sessions.
* **Adaptive Mobile & Squeeze Ergonomics:** Container-aware adaptive icon-only button collapse across narrow cards and toolbars, touch press-and-hold **Aether-Note** block action drawers, consolidated `+ Add` block inserter, cleaner notebook/section headers, and mobile-tuned **Interactive Table**, **Diagram** (1-finger panning, enlarged ports, double-tap label edit), and **Drawing Canvas** blocks.
* **Eclipse 3-Stage View Mode & Animated Chat Reload:** Unified Eclipse sizing into a streamlined 3-mode cycle (**Default** → **Vertical Maximized** → **Vertical + 38% Horizontal Split**, preserving full vertical height alongside Aether-Note) with automatic window-switch hiding inside Workspaces Studio, plus an animated **Reload Chat** confirmation overlay and instant clean-slate resets.
* **Synchronized Spring-Bounce Motion & Zero-Lag Panning:** Tuned Eclipse spring-physics transitions with GPU-composited `translate3d` bounce glide on **Aether-Note**, alongside zero-lag canvas panning using overscanned offscreen ink buffers, batched calligraphy strokes, GPU dot grids, and zoom sliders (`50%–300%`) across **Diagram** and **Drawing Canvas** studios.
* **Dashboard Card Lock, Factory Reset & Color Suite:** Added a **Lock** toggle right next to **METAVERSE** to make all dashboard cards static (disabling dragging and resizing across desktop and mobile), plus a right-click **Reset to Factory** confirmation option, while Aether-Note formatting menus offer **14 text colors**, **12 text/drawing highlighters**, and **12 table cell tints**.

### 🧱 Core Pre-Beta Foundation
* **Zero-Spike Workspace Switching & Full Runtime Continuity:** Kept **Aether Studio** and standalone **Aether-Note** workspaces warm-mounted behind GPU-composited frosted blur transitions—preserving exact runtime state (active studio, active page/conversation, and scroll offsets across panes and canvases).
* **Silky Block Animations & GPU FLIP Reordering:** Eliminated frame drops when deleting or rearranging **Aether-Note** blocks using viewport-scoped GPU FLIP animations and memoized block props.
* **Immediate Personalization & Reliable AI Code Detection:** Personalization updates (preferred user name, agent nicknames, instructions) propagate immediately across prompts and chats, and user-submitted code blocks render with accurate syntax detection.
* **Nightcore Mouse (Beta), Notification Center & Liquid UI Polish:** Includes **Nightcore Mouse (Beta)** hands-free dwell auto-clicking (`0.10s–2.00s` range with **Fast**, **Nightcore**, and **Relaxed** presets, radial charge ring, and multi-layer failsafes), a context-aware dashboard **Notification Center** bell with changelog history, and refined liquid-glass overlays.
* **Column-Locked Skyline Dashboard & Card UX:** 12-column skyline bento grid with unlocked left/right wall resizing, up to `4800px` vertical card stretching, pointer drag-to-arrange, sub-card pop-outs, right-click factory reset/delete actions, and WYSIWYG Metaverse Edit Mode.
* **Full-Scope Aether-Note Grounding & Real-Time Web-Aware Agents:** Animated **Notes Scope** bar (`Current Page`, `Current Section`, `Current Notebook`, `All Notebooks`) across **Aether Studio**, Gemini, and Eclipse with live date/time awareness, Google Search grounding, and Gemini image generation.
* **Complete Portable Encrypted Backups & Cloud Sync:** Full encrypted `.aet` export/import (plus legacy `.json` restore) preserving all user data, Work Timeline Graph modes, and layouts, alongside multi-device Firestore sync.

---

## 📖 Overview

**Aether** is an interactive, AI-assisted academic workspace crafted to unify multi-source research synthesis, structured block-based note-taking, study analytics, and deep reasoning inside a responsive liquid-glass interface.

> ⚠️ **Important Notice:** This repository is published strictly for **educational inspection and local personal execution**. Please read the [Terms of Use](#-terms-of-use) and [License & Legal Notice](#-license--legal-notice) carefully before cloning or running this project.

---

## ✨ Key Modules & Features

* 🔺 **Interactive WebGL Lander (`PolygonCanvas`):** Real-time GPU-accelerated reactive polygon mesh simulation with customizable color palettes and cursor physics.
* 🧭 **Topographic Study Dashboard:** Column-locked 12-column skyline bento grid with unlocked wall resizing, up to `4800px` vertical card stretching, pointer drag-to-arrange, crisp short card titles (**Matrix**, **Tasks**, **Planner**, **Syllabus**, **Exams**, **Timetable**, **Timeline**, **Scratchpad**, **Calendar**), icon-only animated toolbar (**Lock → AI Sort → Presets → Metaverse**), context-aware **AI Sort**, **5 curated Dashboard Layout Presets**, right-click **Delete / Reset to Factory** card actions, smoothly animated **Metaverse** freeform layout mode, live daily auto-sized **Moonlight Lunar Cycle** readout synced with Eclipse in greyed-out editorial typography (including crimson Lunar New Year & golden-yellow New Year festival moons), optional 20s **Eclipse** suggestion cards (toggleable in Settings), annual study heatmap, Timeline area curve, and single-page **Eclipse Wrapped Monthly Recap** in **Analytics** & last-5-days notifications.
* 📚 **Grounded Aether Studio Workspace:** Multi-source grounding for PDFs, DOCX/PPTX, images, text files, and multi-scope Aether-Note access (`Page`, `Section`, `Notebook`, `All Notebooks`) with **Unhinged Mode**, study guides, briefings, FAQs, topics audits, audio overview scripts, and targeted multi-section note generation.
* 📓 **Aether-Note Rich Block Canvas:** Structured notebooks, color-coded sections, nested pages, GPU FLIP block deletion/reorder animations, mobile press-and-hold block controls, `Ctrl+V` clipboard image paste with auto-fit & interactive cropping, smart empty bullet/block deletion divergence, **14 text colors**, **12 highlight colors**, **12 table cell tints**, theme-accented glow & crossfade navigation, custom & Google Fonts, `H1`–`H4` headings with bidirectional bullets, zero-caret-jump live Discord Markdown, `***` divider blocks, `+ Add` block inserter, mobile-friendly **Interactive Table**, **Diagram**, and **Drawing Canvas** studios, KaTeX math rendering, and VS Code-themed multi-language runnable code blocks.
* 🤖 **Standalone Gemini & Cycle-Synced Eclipse Neural Assistant:** Minimal status-dot-free solar-lunar Eclipse emblem morphing live with astronomical cycles & sizes (with toggles in **Settings → Gemini Model & API** to hide Eclipse completely or **Auto-Confirm Eclipse Prompts** while keeping **Gemini Workspace** active), smart prompt & follow-up confirmation intent detection, immediate personalization sync, full-app navigation/settings/analytics guidance & interactive confirmation controls, real-time date/time & live web-search grounding, user code detection, Gemini image generation, extended reasoning mode (`ThinkingLevel.HIGH`), full-scope Aether-Note reading & page-targeted writing, multi-turn history with animated **Reload Chat** confirmation, 3-stage **View Mode**, direct document viewer for PDFs/Office files/images, and locally stored bring-your-own Gemini API key support.
* 🎨 **Liquid Glass Customization, Shortcuts & Accessibility Engine:** Zero-flicker warm-cached frosted blur workspace transitions with hold-`Esc` circular workspace exit timer, global **Command Palette** (`⌘K` / `Ctrl+K`), **Keyboard Shortcuts** (`⌘/` / `Alt+/`), `Alt+1..4` top-level navigation (`Dashboard`, `Library`, `Analytics`, `Settings`), Workspaces Studio `Alt+1..i` / `Alt+←/→` keyboard navigation with dynamic border glow, quick **Notification Center** (`Alt+K`) & **Create New** (`Alt+N`), Settings subpage blur transitions, compact Settings controls, **Pointer Glow Opacity** slider, Light/Dark themes, GPU-composited **Low-End Mode (Beta)** for low-power/non-GPU study laptops, configurable **Source Archiving**, **Nightcore Mouse (Beta)** hands-free dwell clicking, and smooth Lenis momentum scrolling.
* ☁️ **Offline-First PWA, IndexedDB Sync & Secure `.aet` Backups:** Installable standalone PWA (`#000000` theme) with eager Workbox precaching (`clientsClaim`, `skipWaiting`), cold offline first-load Guest initialization straight from onboarding, zero-boot-flicker Dashboard reload bypass alongside the top-header **Moonlight** connectivity Moon indicator (**Full Moon** online / **Crescent** offline with minimal **Online / Offline** hover tooltip & coronal totality morph animation), **IndexedDB** snapshots + local sync queues that auto-sync to Cloud Firestore upon reconnect, disabled tooltips for cloud/AI actions while disconnected, and complete user state export/import in secure encrypted `.aet` archives.

---

## 🛠️ Tech Stack

* 🖥️ **Frontend:** React 19, TypeScript, Tailwind CSS v4, `vite-plugin-pwa` (Workbox), Lucide Icons, KaTeX, Marked, Lenis, Motion
* ⚡ **Backend / Proxy:** Express (`server.ts`) + Vite middleware & `@google/genai` SDK
* 🗄️ **Storage & Cloud Sync:** IndexedDB + `localStorage` offline store, plus optional Firebase Authentication (Google Sign-In) & Cloud Firestore

---

## 💻 Running Locally (Educational Use)

To run Aether strictly on your local machine for personal educational study:

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Configure local environment variables**
   Copy `.env.example` to `.env.local` and set your own personal Gemini API key if desired (or enter your personal key inside the app's login/Settings flow):
   ```env
   GEMINI_API_KEY="YOUR_PERSONAL_GEMINI_API_KEY"
   ```
3. **Start the local development server**
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000` in your browser.

---

## 🚫 Terms of Use

This codebase is shared solely so learners and reviewers can inspect the implementation and run it **locally for educational purposes**.

* ✅ **Permitted:** Viewing the code and running the project locally on your own machine for personal, non-commercial educational study.
* ❌ **Strictly Prohibited Without Written Permission:**
  * Modifying, editing, or creating derivative versions of this codebase.
  * Re-uploading, mirroring, publishing, or redistributing the source code (in whole or in part) to any public or private repository, archive, or platform.
  * Hosting, deploying, or serving a live instance of this application anywhere online (publicly or commercially).

---

## 📜 License & Legal Notice

**Proprietary Educational Source — All Rights Reserved © `2pro4youx`**

*No open-source license (including MIT) applies to this repository.*

This software and its accompanying source files are made viewable strictly for **educational purposes** and **local personal execution**. **No license or permission is granted** to edit, copy, modify, redistribute, re-upload, sublicense, or host this software or any derivative work in any environment without explicit prior written authorization from the author.

⚖️ **Legal Warning:** Unauthorized editing, re-uploading, redistribution, or hosting of this project without the author's explicit permission constitutes copyright infringement / unauthorized use and **may subject the infringing party to legal action and liability**. Such actions are strictly prohibited and strongly unadvised.