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

---

## 🚀 Major Pre-Beta Update & Highlights

> 🎯 **Road to Beta:** This **Major Pre-Beta Update** brings Aether to the doorstep of its official **Beta** release—delivering synchronized Eclipse + Aether-Note motion physics, Drawing & Diagram studio upgrades, lag-free right-click canvas navigation, and expanded rich-text & table formatting palettes.

### ✨ What's New in This Pre-Beta Milestone
* **Eclipse 3-Stage View Mode & Animated Chat Reload:** Unified Eclipse sizing into a streamlined 3-mode cycle (**Default** → **Vertical Maximized** → **Vertical + 38% Horizontal Split**, preserving full vertical height alongside Aether-Note) with automatic window-switch hiding, plus a dedicated **Reload Chat** button featuring spin animations, a workspace-scoped confirmation overlay, and instant clean-slate resets.
* **Synchronized Spring-Bounce Motion (Eclipse × Aether-Note):** Tuned Eclipse's spring-physics resize transitions alongside a 1-pass layout + GPU-composited `translate3d` bounce glide on **Aether-Note**—eliminating per-frame reflow chop so docked side-by-side splits glide together smoothly.
* **Diagram & Drawing Canvas Zoom Sliders & Fullscreen Transitions:** Added interactive **Zoom Sliders** (`50%–300%`) and sleek **Fullscreen Studio** enter/exit animations on both **Diagram** and **Drawing Canvas** blocks with zoom-scaled node, pen, and hit-testing precision.
* **Zero-Lag Right-Click View Panning & Context Menu Fix:** Overhauled canvas panning using an overscanned offscreen ink buffer, batched calligraphy strokes, GPU-composited dot grids, pan-time hover suppression, and strict parent block-menu isolation across nodes, edges, resize handles, and stages—so holding right-click pans effortlessly in both inline and fullscreen **Diagram** and **Drawing Canvas** blocks without triggering the block formatting popup.
* **Expanded Aether-Note Color Suite:** Expanded formatting palettes across the Floating Selection Bar, Block Context Menu, Highlighter Pen bars, and Table Cell Menu—now offering **14 text colors**, **12 text & drawing highlighter colors**, and **12 table cell highlight tints**.

### 🧱 Core Pre-Beta Foundation
* **Zero-Spike Workspace Switching & Full Runtime Continuity:** Kept **Aether-Notebook** and standalone **Aether-Note** workspaces warm-mounted behind GPU-composited frosted blur transitions—preserving exact runtime state (active studio, active page/conversation, and scroll offsets across panes and canvases).
* **Silky Block Animations & GPU FLIP Reordering:** Eliminated frame drops when deleting or rearranging **Aether-Note** blocks using viewport-scoped GPU FLIP animations and memoized block props.
* **Immediate Personalization & Reliable AI Code Detection:** Personalization updates (preferred user name, agent nicknames, instructions) propagate immediately across prompts and chats, and user-submitted code blocks render with accurate syntax detection.
* **Nightcore Mouse (Beta), Notification Center & Liquid UI Polish:** Includes **Nightcore Mouse (Beta)** hands-free dwell auto-clicking (`0.10s–2.00s` range with **Fast**, **Nightcore**, and **Relaxed** presets, radial charge ring, and multi-layer failsafes), a context-aware dashboard **Notification Center** bell, and refined liquid-glass overlays.
* **Column-Locked Skyline Dashboard & Card UX:** 12-column skyline bento grid with unlocked left/right wall resizing, up to `4800px` vertical card stretching, pointer drag-to-arrange, sub-card pop-outs, and WYSIWYG Metaverse Edit Mode.
* **Full-Scope Aether-Note Grounding & Real-Time Web-Aware Agents:** Animated **Notes Scope** bar (`Current Page`, `Current Section`, `Current Notebook`, `All Notebooks`) across Aether-Notebook, Gemini, and Eclipse with live date/time awareness, Google Search grounding, and Gemini image generation.
* **Complete Portable Backup & Cloud Sync:** Full `.json` export/import preserving all user data, Work Timeline Graph modes, and layouts, alongside multi-device Firestore sync.

---

## 📖 Overview

**Aether** is an interactive, AI-assisted academic workspace crafted to unify multi-source research synthesis, structured block-based note-taking, study analytics, and deep reasoning inside a responsive liquid-glass interface.

> ⚠️ **Important Notice:** This repository is published strictly for **educational inspection and local personal execution**. Please read the [Terms of Use](#-terms-of-use) and [License & Legal Notice](#-license--legal-notice) carefully before cloning or running this project.

---

## ✨ Key Modules & Features

* 🔺 **Interactive WebGL Lander (`PolygonCanvas`):** Real-time GPU-accelerated reactive polygon mesh simulation with customizable color palettes and cursor physics.
* 🧭 **Topographic Study Dashboard:** Column-locked 12-column skyline bento grid with unlocked wall resizing, up to `4800px` vertical card stretching, pointer drag-to-arrange, Metaverse freeform layout mode, annual study heatmap, Work Timeline Graph (with persisted view modes), daily **Tasks**, **Weekly Timetable**, exam schedule photo decoder, planners, scratchpad, and syllabus progress cards.
* 📚 **Grounded Aether-Notebook Workspace:** Multi-source grounding for PDFs, DOCX/PPTX, images, text files, and multi-scope Aether-Note access (`Page`, `Section`, `Notebook`, `All Notebooks`) with **Unhinged Mode**, study guides, briefings, FAQs, topics audits, audio overview scripts, and targeted multi-section note generation.
* 📓 **Aether-Note Rich Block Canvas:** Structured notebooks, color-coded sections, nested pages, GPU FLIP block deletion/reorder animations, **14 text colors**, **12 highlight colors**, **12 table cell tints**, theme-accented glow & crossfade navigation, custom & Google Fonts, `H1`–`H4` headings with bidirectional bullets, zero-caret-jump live Discord Markdown, `***` divider blocks, hover-reactive `+` block inserter, zoomable fullscreen & inline **Diagram** and **Drawing Canvas** studios with lag-free right-click panning, KaTeX math rendering, and VS Code-themed multi-language runnable code blocks.
* 🤖 **Standalone Gemini & Eclipse Neural Assistant:** Immediate personalization sync, real-time date/time & live web-search grounding, user code detection, Gemini image generation, extended reasoning mode (`ThinkingLevel.HIGH`), full-scope Aether-Note reading & page-targeted writing, multi-turn history with animated **Reload Chat** confirmation, 3-stage **View Mode** (including vertical-preserving horizontal split synced with Aether-Note bounce physics), direct document viewer for PDFs/Office files/images, streaming SSE responses, and locally stored bring-your-own Gemini API key support.
* 🎨 **Liquid Glass Customization & Accessibility Engine:** Warm-cached frosted blur workspace transitions with per-workspace runtime & scroll memory, Light/Dark themes, custom primary/accent palette morphing, compact studio header (`Back | Workspaces | Open Studios`), main-header **Notification Center**, **Nightcore Mouse (Beta)** hands-free dwell clicking, GPU-composited zero-repaint pointer glow, smooth momentum scrolling, and custom SVG/physics cursors.
* ☁️ **Flexible Persistence & Full Backups:** Works locally in Guest Mode (`localStorage`), exports/imports complete user state in `.json` (Merge & Replace), or syncs across devices with Google Sign-In via Firebase Authentication and Cloud Firestore.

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