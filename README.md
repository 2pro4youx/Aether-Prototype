# 🌌 Aether

**A fluid, flexible, and capable knowledge studio — uniting note-taking with artificial intelligence, topographic study tracking, and customizable liquid glass aesthetics.**

[![License: All Rights Reserved](https://img.shields.io/badge/License-All_Rights_Reserved-dc2626?style=for-the-badge&logo=lock&logoColor=white)](#-license--legal-notice)
[![Use Case: Educational & Local Only](https://img.shields.io/badge/Purpose-Educational_%26_Local_Only-f59e0b?style=for-the-badge&logo=bookstack&logoColor=white)](#-terms-of-use)
[![Redistribution: Prohibited](https://img.shields.io/badge/Redistribution_%26_Hosting-Strictly_Prohibited-991b1b?style=for-the-badge&logo=probot&logoColor=white)](#-terms-of-use)

[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Google Gemini API](https://img.shields.io/badge/Gemini_API-@google%2Fgenai-4285F4?style=flat-square&logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![Firebase](https://img.shields.io/badge/Firebase-Auth_%26_Firestore-FFCA28?style=flat-square&logo=firebase&logoColor=black)](https://firebase.google.com/)
[![Android & Mobile Ready](https://img.shields.io/badge/Android_%26_Mobile-Optimized-3DDC84?style=flat-square&logo=android&logoColor=white)](#-whats-new--update-notes)

---

## 🚀 What's New & Update Notes

> **Latest Update — Compact Studio Header (`Back | Workspaces | Open Studios`), GPU-Composited 120 FPS Hover Glow & Scrolling, Aether-Note `H4` / Cursor-Jump / `***` Divider Fixes, Eclipse Corner & Edge Enlarger, Limit-Ordered Gemini Models & NotebookLM-Grade Note Generation**

### ✨ New Features & Upgrades
* **Compact Studio Header (`Back | Workspaces | Open Studios`) & Universal Workspace Bar Access:** Replaced the side-edge switcher bars in **Aether-Note** and **Gemini Workspace** with a streamlined studio header showing **Back** (reveals the full legacy navigation bar with a quick **Studios** toggle to switch back), **Workspaces** (now portaled above every studio so it works seamlessly inside Aether-Note, Aether-Notebook, and Gemini Workspace), and **Open Studios** (contextual window switcher showing **Gemini Workspace**, **Aether-Notebook**, and **Aether-Note** for standard workspaces, or **Aether-Note** only for standalone notebooks).
* **Non-Editable `***` Divider Blocks in Aether-Note:** Added a dedicated **Divider** block to the **Insert Block** toolbar, inline `+` block picker, and Markdown paste/AI parser. Typing `***` (or `---` / `___`) on a line and pressing `Enter` converts it into a clean, non-editable horizontal divider that can only be deleted (`Delete`/`Backspace`, hover button, or context menu) and immediately focuses a fresh text block below.
* **Active Gemini Flash & Pro Models Ordered by Available Limits:** Reordered the active Gemini model picker from highest to lowest available quota/rate limits (**Gemini 3.1 Flash Lite** → **Gemini 2.5 Flash Lite** → **Gemini 2.5 Flash** → **Gemini 4 Hydrogen** → **Gemini 4 Carbon** → **Gemini 4 Neon** → **Gemini 4 Argon**) with clear limit tier badges in the model dropdown and resilient multi-Flash fallback chains.
* **NotebookLM-Grade Depth for Aether-Notebook Note Generation:** Upgraded Aether-Notebook note generation and Studio synthesis (`Study Guide`, `Briefing Doc`, `FAQ`, `Topics Covered`, `Audio Overview`) to produce thorough, multi-section, source-grounded study notes with rich `##`/`###`/`####` hierarchy, definitions, mechanisms, formulas, and comparison tables—eliminating shallow 5-block stubs while keeping notes focused on the requested topic.

### ⚡ Zero-Compromise GPU Performance Optimization
* **Zero-Repaint GPU Spotlight Glow (`translate3d`):** Converted per-frame `radial-gradient` hover spotlight repaints across clipped glass cards, studio panels, tiles, headers, and the Gemini Workspace stage into pre-rasterized GPU-composited spotlight discs moved strictly via `transform: translate3d(...)`, eliminating hover lag in **Aether-Notebook** and **Gemini Workspace** with zero compromise to visual animations.
* **Single-Pass Blur & Smooth Transitions / Scrolling:** Eliminated double-pass `backdrop-filter` stacking on `.liquidglass` overlays inside already-frosted panels, tuned heavy blur radii (`28px–32px` → `12px–16px`), replaced full-page `filter: blur(...)` entrance animations with pure GPU `opacity` + `translate3d` reveals, removed duplicate component `pointermove` RAF loops, suspended pointer glow updates during active scrolling and window slides, and tuned Lenis smooth scrolling (`lerp: 0.14` + debounced chat resize) for snappy 120 FPS responsiveness.

### 🛠️ Bug Fixes
* **Aether-Note `####` Headings & Heading Bulleting Fixes:** Added full `####`–`######` (`H4`) support across live typing, inline Markdown rendering, paste parsing, and context serialization, and fixed heading bulleting in both orders (`## - Title`, `- ### Title`, and typing `# `–`#### ` inside bullet items) without caret jumps.
* **Fixed Cursor Jumping to Start After Inline Markdown:** Kept an invariant DOM wrapper and mounted `<textarea>`/`<input>` across live Markdown overlay toggles so typing `**bold**`, `*italic*`, `` `code` ``, `~~strike~~`, or `==highlight==` never unmounts the field or resets the cursor to index `0`.
* **Restored & Enhanced Eclipse Drag Enlarger:** Made the top-left corner drag handle visibly hinted and brightly illuminated on hover/drag, added dedicated top-edge and left-edge resize strips, and wired pointer capture (`setPointerCapture`) so enlarging Eclipse never drops mid-drag.
* **Direct Document Viewer Restored:** Re-enabled direct in-app viewing for uploaded PDFs, DOCX, PPTX, and other documents across studio attachments and sources.

---

> **Previous Release — Aether-Note & Aether-Notebook Rebrand, Eclip5e Note Writing & Resizable Overlay, Gemini Flash Quality Upgrades, Custom Fonts, Diagram Fullscreen, Heading Bullets & Security Hardening**

### ✨ New Features
* **Aether-Note & Aether-Notebook Rebrand:** Renamed user-facing **OneNote** and **NotebookLM** workspaces across the studio to **Aether-Note** and **Aether-Notebook** while preserving full compatibility with existing local and cloud data.
* **Eclip5e Neural Assistant Note Writing & Top-Left Drag-to-Resize:** Eclip5e can now create and append structured notes directly into **Aether-Note** with interactive **"Saved to Aether-Note"** jump cards and 1-click **Save Note** buttons. Hovering the top-left corner of Eclip5e reveals a subtle drag-to-resize enlarger that expands up to the full area beneath the Insert Block bar while dynamically shifting Aether-Note notes so they stay completely visible on screen—complete with a 1-click **Reset** button and strict minimum size protection.
* **Strict AI Note Scope (Ask Before Adding Extras):** Both **Aether-Notebook** and **Eclip5e** now write strictly what you ask for into Aether-Note (no unrequested quizzes, summaries, or provenance banners) and explicitly ask in chat before adding extra details.
* **Heading Bullets (`H1`, `H2`, `H3`):** Added native bullet markers for headings—type `- `, `• `, or `* ` at the start of any heading (or `# - Heading` in text blocks), press `Backspace` at caret 0 to remove, or toggle from block hover/context actions.
* **Diagram Block Fullscreen Mode:** Added a portal-backed fullscreen canvas mode (`Esc` to exit) inside Aether-Note **Diagram** blocks for distraction-free diagramming.
* **Custom & Google Fonts Manager in Aether-Note:** Added curated Google Fonts, instant Google Fonts import by name or stylesheet URL, and custom `.ttf`/`.otf`/`.woff`/`.woff2` font uploads persisted locally per page or block.
* **Smooth Horizontal Wheel & Hover Scrolling on Insert Block Bar:** Resting the cursor over the **Insert Block** toolbar, `+` block picker, or section tabs and scrolling the mouse wheel smoothly pans horizontally across blocks without scrolling the page.
* **Upgraded Gemini Flash Models & Reasoning Quality:** Added full support for **Gemini 4 Flash (`gemini-4-hydrogen`)**, **Gemini 2.5 Flash**, **Gemini 2.5 Flash Lite**, and **Gemini 3.1 Flash Lite**, wired real multi-turn conversation history across chat & streaming endpoints, tuned model-specific thinking configs, and upgraded Flash system instructions for deeper, cleaner answers.

### 🛡️ Performance & Security Hardening
* **Smoother Frame Rates App-Wide:** Replaced heavy `backdrop-blur-2xl` compositor passes across Aether-Note, Aether-Notebook, modals, and HUD overlays with lightweight `backdrop-blur-md` layers.
* **Security & Privacy Hardening:** Redacted secrets from server error logs, added strict source/payload caps on synthesis and photo-decoder endpoints, bounded client endpoint caches, removed duplicate API key fields from JSON bodies, and added a clear local-storage privacy notice on the API key onboarding screen.

---

> **Previous Release — NotebookLM AI-to-OneNote Live Note Generation, Real-Time Discord Markdown & Inline Bullets, Adaptive Auto-Hide Header & Gemini 4 Multimodal Upgrades**

### ✨ New Features
* **NotebookLM AI-to-OneNote Live Note Generation:** Prompting NotebookLM to make, write, or save notes from checked PDFs, images, active sources, existing OneNote notes, or open queries now generates richly structured OneNote pages directly inside your **OneNote Canvas** window. Includes interactive **"Saved to OneNote"** cards with an **Open Note** jump button, 1-click **"Save to OneNote"** on assistant replies, **"Send to OneNote"** inside Studio Outputs, and a **"Make OneNote notes"** quick starter.
* **Real-Time Discord-Style OneNote Markdown & Inline Bullets:** Restored instant live Markdown formatting (`**bold**`, `*italic*`, `` `code` ``, `***bold italic***`, `__underline__`, `~~strike~~`, `==highlight==`, `{color:#hex}`, `{hl:#hex}`, `$math$`) as you type across text blocks, headings, lists, callouts, quotes, and table headers/cells—using paint-only skew/shadow rendering for **0px caret drift**. You can now also enter and nest inline bullet points (`- `, `* `, `• `) and numbered lists directly inside text blocks that already have content, with automatic `Enter` continuation and `Tab` / `Shift+Tab` nesting.
* **`Shift+Enter` Instant Block Creation:** Pressing `Shift+Enter` inside any OneNote block now immediately creates a new text block directly beneath it and shifts focus onto it.
* **Adaptive Auto-Hide Workspace Header:** The floating top navigation header now stays visible by default on home pages (**Landing**, **Dashboard**, **Library**, **Analytics**, **Settings**) and smoothly auto-hides inside workspaces until your cursor approaches the top edge.
* **Gemini 4 Model Lineup & Two-Way PDF/Image Chat:** Added **Gemini 4 Hydrogen**, **Carbon**, **Neon**, and **Argon** models with a portal-backed model selector dropdown and bidirectional PDF & image sending for both user uploads and AI-generated outputs.

### 🛠️ Bug Fixes & Refinements
* **Dark-Theme Inline Color & Markdown Stability Fixes:** Fixed dark-theme text color invisibility (`-webkit-text-fill-color` & automatic contrast protection), eliminated empty cursor-drift gaps during heavy bold/italic usage, fixed unclosed/stacked Markdown formatting bugs and vertical spacing gaps, and enabled full Markdown formatting inside OneNote tables.

---

> **Previous Release — Interactive OneNote Diagram Block, Auto-Detect & Runnable Code Blocks, Hover-Reactive `+` Block Inserter, Per-Workspace Interaction Memory, Multi-Session Sync & Compact Mobile Workspaces**

### ✨ New Features
* **Interactive OneNote Diagram Block:** Added a native diagrams.net-inspired **Diagram** block right inside the OneNote canvas (accessible from both the top **Insert Block** bar and the in-between `+` bar). Includes 5 core shapes (**Box**, **Card**, **Decision Diamond**, **Circle**, **Pill**), magnetic drag-from-port and click-to-connect curved arrows with inline labels, solid/dashed and single/bidirectional/plain arrow styles, double-click inline text editing, shape & canvas resizing, 7 theme-matched color accents, grid snapping, Undo/Redo, standalone `.svg` export, and automatic text serialization for NotebookLM context.
* **Code Block Auto Language Detection & Program Runner:** Code blocks in OneNote and rendered Markdown responses now automatically identify the programming language as you type or paste (with `✦ AUTO-DETECT` and manual lock) and feature a built-in **Run / Stop** button (`Ctrl+Enter` / `Cmd+Enter`), collapsible `stdin` input drawer with interactive empty-stdin prompts, live sandboxed HTML/CSS preview, JSON validation, isolated Web Worker execution for JavaScript/TypeScript, in-browser Python 3 via Pyodide WebAssembly, and sandboxed compilation for C, C++, Rust, Go, Bash, and SQL.
* **Flowy Hover-Reactive `+` In-Between Block Inserter:** Hovering the gap between any two OneNote blocks (or below the page title) smoothly parts the spacing to reveal a dead-centered liquid-glass `+` divider that expands into a single-line liquid-glass block picker bar and glides cleanly shut whenever your cursor leaves, scrolls, or moves outside the workspace.
* **Per-Workspace Interaction Memory:** Switching workspaces or reloading now preserves your exact state per workspace—remembering your active surface (NotebookLM, OneNote, or Gemini), exact Lenis-safe scroll offsets, active OneNote notebook/section/page, active Gemini conversation, collapsed sidebar/panel states, toggles, and unsent drafts.

### 🛠️ Bug Fixes & Refinements
* **Code Runner & Compiler Accuracy Fixes:** Fixed bogus red error states caused by non-fatal compiler warnings (such as GCC `-Wformat` on `scanf`), separated non-fatal warnings into a clean collapsible disclosure, fixed TypeScript transpilation so string and object literals are never altered, isolated Python runs in fresh namespaces with cleaned tracebacks, and added automatic `stdin` detection hints.
* **OneNote Text Block `Tab` & Undo Fix:** Pressing `Tab` inside OneNote text blocks now inserts a normal inline tab that can be cleanly undone with `Ctrl+Z` or deleted with `Backspace`, instead of permanently shifting the entire block right with un-undoable padding.
* **Code Block Editor & Light Mode Fixes:** Fixed sticky line-number gutter and caret/text pixel alignment in `CodeEditor`, prevented `$` symbols inside fenced code from being parsed as KaTeX math, fixed Light Mode code readability, and fixed empty companion code editors.
* **Multi-Session Cloud Sync Stability:** Hardened Firestore sync when the same account is open across multiple concurrent sessions/tabs so navigation or stale remote snapshots never clobber active edits in another session.
* **Compact Mobile UI Across All 3 Workspaces:** Tightened spacing, headers, toolbars, and touch targets across NotebookLM, OneNote, and Gemini on mobile viewports.

---

> **Previous Release Highlights — NotebookLM OneNote Reference & Unhinged Mode, App-Wide UI Performance Optimization, Full Data Backup & Restore, Cloud Sync Protection & Frosted Glass Refinements**

### ✨ New Features
* **NotebookLM Live OneNote Canvas Grounding:** NotebookLM can now directly read, synthesize, and cite every page and block (headings, paragraphs, checklists, code blocks, math equations, tables, callouts, and parallel side-by-side notes) from your **OneNote Canvas** window. Toggle **OneNote Canvas Notes** on or off from the Sources Deck, powering both grounded chat and all Studio Generators (Study Guide, Briefing Doc, FAQ, Audio Overview, Topics Covered).
* **NotebookLM Unhinged Mode Toggle:** Added a one-click **Unhinged** mode toggle directly in the NotebookLM chat header. Enabling it lifts strict source grounding restrictions so Gemini can freely discuss outside concepts, brainstorm creative ideas, and chat even with zero sources checked—while still weaving in active sources and OneNote notes whenever relevant.
* **Data Backup & Restore (`.json` Export / Import):** Export your entire Aether workspace—workspaces, OneNote notebooks, NotebookLM sources & chats, Gemini conversations, tasks, timetables, planners, syllabus, exams, calendar events, study logs, and settings—into a portable JSON backup from **Settings**, and restore anytime with **Merge** or **Replace** preview modes.
* **Multi-Click Viewport-Wide Dashboard Ripple Animations:** Restored and upgraded the right-click dashboard ripple animation with concurrent multi-click wave support and smooth viewport-wide radial propagation.
* **Frosted Header Bar Blur & Smooth Pop-Out:** Enhanced the floating desktop header capsule with uniform frost blur across the full bar.
* **Smart Slot-Grid Timetable Photo Decoder (`gemini-4-hydrogen`) & Google Calendar Sync:** High-resolution split-grid timetable decoding, theme-colored editable Lunch Break bar, movable/pinnable Annual Study Hours Matrix, and two-way Google Calendar auto-sync.

### ⚡ App-Wide UI Performance Optimization
* **Idle-Sleeping Smooth Scroll Engine:** Upgraded Lenis smooth scrolling (`useSmoothScroll` & `useChatSmoothScroll`) to an on-demand RAF scheduler that runs at native refresh rate during active scrolling and sleeps at 0% idle CPU/GPU overhead when stationary.
* **Zero-Reflow Scroll & Quantized Pointer Tracking:** Eliminated per-frame synchronous `getBoundingClientRect()` reflows during scrolling, quantized pointer spotlight updates, skipped tracking inside disabled canvases, and registered non-inheriting `@property` tilt variables (`--tilt-x`, `--tilt-y`) to prevent DOM-wide style recalculations.
* **Single-Pass Frosted Compositing:** Eliminated redundant nested `backdrop-filter` passes inside already-frosted sidebars, OneNote editor tiles, and liquid-glass containers with zero visual changes.
* **Localized Component Memoization:** Memoized heavy workspace views, Markdown chat bubbles, and the 365-day Study Activity Matrix heatmap so typing, hovering heatmap tiles, or background sync updates no longer cascade full-app re-renders.

### 🛠️ Bug Fixes & Stability
* **Critical Cloud & Local Persistence / Sync Data-Loss Fix:** Fixed a severe sync rollback issue where stale remote snapshots or empty initial states could overwrite or wipe newly saved local content. Added persistent dirty-slice tracking, canonical payload comparison, non-destructive hydration merging, `setDoc` → `updateDoc` fallback, and a 3-stage `localStorage` quota fallback.
* **Header Pop-Out Left-Side Glow Artifact Fix:** Fixed the phantom bright glow appearing over the left half of the header bar while popping out of its auto-hidden top-edge state in workspaces.
* **Android & Mobile Workspace Stability:** Fixed touch-drag card resizing and vertical jumping glitches on Android browsers, streamlined compact mobile controls, and consolidated `daw-9be97` Firebase Auth & Google Calendar OAuth reliability.

---

## 📖 Overview

**Aether** is an interactive, AI-assisted academic workspace crafted to unify multi-source research synthesis, structured block-based note-taking, study analytics, and deep reasoning inside a responsive liquid-glass interface.

> ⚠️ **Important Notice:** This repository is published strictly for **educational inspection and local personal execution**. Please read the [Terms of Use](#-terms-of-use) and [License & Legal Notice](#-license--legal-notice) carefully before cloning or running this project.

---

## ✨ Key Modules & Features

* 🔺 **Interactive WebGL Lander (`PolygonCanvas`):** Real-time GPU-accelerated reactive polygon mesh simulation with customizable color palettes and cursor physics.
* 🧭 **Topographic Study Dashboard:** Unified study tracking heatmap, daily **Tasks** & **Weekly Timetable** side-by-side workspace, exam schedule photo decoder, planners, and syllabus progress cards.
* 📚 **Grounded Aether-Notebook Workspace:** Multi-source grounding for PDFs, DOCX/PPTX, images, text files, live Aether-Note pages, and exhaustive NotebookLM-grade study guides, briefings, FAQs, topics audits, audio overview scripts, and multi-section Aether-Note generation.
* 📓 **Aether-Note Rich Block Canvas:** Structured notebooks, color-coded sections, nested pages, custom & Google Fonts, `H1`–`H4` headings with bidirectional heading bullets, zero-caret-jump live Discord Markdown, non-editable `***` divider blocks, smooth horizontal-scrolling Insert Block bar, hover-reactive `+` block inserter, fullscreen interactive **Diagram** blocks, KaTeX mathematical equation rendering, and VS Code-themed multi-language code blocks with auto language detection and built-in program execution.
* 🤖 **Standalone Gemini & Eclipse Neural Assistant:** Extended reasoning mode (`ThinkingLevel.HIGH`), limit-ordered active Gemini Flash & Pro model lineup, multi-turn history, direct note-writing to Aether-Note, visible corner & edge drag-to-enlarge overlay with reactive notes layout, direct document viewer for PDFs/Office files/images, streaming SSE responses, and locally stored bring-your-own Gemini API key support.
* 🎨 **Liquid Glass Customization Engine:** Light/Dark themes, custom primary/accent palette morphing, compact studio header (`Back | Workspaces | Open Studios`), GPU-composited zero-repaint pointer glow, smooth momentum scrolling, and custom SVG/physics cursors.
* ☁️ **Flexible Persistence:** Works locally in Guest Mode (`localStorage`) or syncs across devices with Google Sign-In via Firebase Authentication and Cloud Firestore.

---

## 🛠️ Tech Stack

* 🖥️ **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons, KaTeX, Marked, Lenis, Motion
* ⚡ **Backend / Proxy:** Express (`server.ts`) + Vite middleware & `@google/genai` SDK
* 🗄️ **Cloud Sync (Optional):** Firebase Authentication (Google Sign-In) & Cloud Firestore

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