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
[![Android & Mobile Ready](https://img.shields.io/badge/Android_%26_Mobile-Optimized-3DDC84?style=flat-square&logo=android&logoColor=white)](#-recent-updates--highlights)

---

## 🚀 Recent Updates & Highlights

* **Zero-Spike Workspace Switching & Full Runtime Continuity:** Kept **Aether-Notebook** and standalone **Aether-Note** workspaces warm-mounted behind GPU-composited `7px` frosted blur-out/hold/blur-in stage transitions—eliminating heavy teardown/remount lag spikes when opening or switching workspaces. Open workspaces now accurately preserve and resume their exact **runtime place** (active Studio surface, active notebook/section/page or Gemini conversation, and exact scroll positions across panes and canvases), while previously closed workspaces launch cleanly from the primary Aether-Workspace view.
* **Silky Block Animations, GPU FLIP Reordering & Zero-Lag Canvas Rendering:** Eliminated frame drops when deleting or rearranging **Aether-Note** blocks using viewport-scoped GPU-composited FLIP animations and memoized block props, removed costly drag-time backdrop blurs, and optimized both fullscreen and inline **Diagram** and **Drawing Canvas** blocks for smooth panning, drawing, and interaction.
* **Immediate Personalization & Reliable AI Code Detection:** Personalization updates (preferred user name, agent nicknames, instructions) now take effect immediately across welcome prompts and active chats without requiring a reload, and user-submitted code detection in AI chat renderers now reliably recognizes and highlights pasted or inline code blocks.
* **Nightcore Mouse (Beta), Notification Center & Liquid UI Polish:** Introduced **Nightcore Mouse (Beta)**—a hands-free dwell auto-click engine that works across every interactive element (buttons, header controls, workspace blocks, cards, menus, sliders, and inputs) with customizable dwell timing (`0.10s–2.00s` range with **Fast `0.5s`**, **Nightcore `1.2s`**, and **Relaxed `2.0s`** presets), a live radial charge ring, dedicated Settings panel + test pad, and multi-layer failsafes (typing/scroll/drag guards, destructive-action shield, fresh-entry anti-repeat lock, and `Esc`/`Alt + N` controls). Added a context-aware **Notification Center** bell on the main dashboard header (featuring live tasks, exams, calendar events, study planners, and Beta announcements with one-click **Try Now**), upgraded source addition, AI model, response length, notes, notebook, and Aether-Note search popups with liquid-glass animations, restored crisp Eclipse textures & stutter-free open/close transitions, sharpened Web/Thinking/Unhinged toggle states, animated Analytics Time Spent card height transitions, eliminated Library tab-switch layout shifts, fixed code block caret & line-number alignment, and restored buttery-smooth scroll glides when inserting new Aether-Note blocks.
* **Column-Locked Skyline Dashboard & Card UX:** Rebuilt the 12-column dashboard around a column-locked skyline bento engine—eliminating dead vertical space beside tall cards while keeping cards anchored in their columns during resizes. Features unlocked left/right wall extension (with viewport bezel-push), split-pane inner dividers, tall vertical stretching up to `4800px` with smooth bottom-edge auto-scroll, pointer-driven drag-to-arrange with lifted previews, dashed drop silhouettes, open column-pocket dropping, live dimension HUDs, top-layered sub-card drag pop-outs, and WYSIWYG Metaverse Edit Mode.
* **Full-Scope Aether-Note Grounding & Page-Aware AI:** Added an animated **Notes Scope** bar (`Current Page`, `Current Section`, `Current Notebook`, `All Notebooks`) across Aether-Notebook Sources, Gemini Workspace (with toggleable notes and vertical scope dropdown), and Eclipse Agent—allowing AI to read across every notebook and append or write directly to named pages.
* **Real-Time Web-Aware Agents, Image Gen & Eclipse UI Polish:** Upgraded Gemini and Eclipse agents with live date/time awareness, full Google Search web grounding, reliable Gemini image generation, accurate quota/rate-limit handling, working scroll-to-bottom chat navigation, non-overlapping Eclipse controls, and a one-click vertical **Maximize** button beside Hide.
* **Aether-Note Transitions & Refined Glow:** Added smooth theme-accented center-top light glow transitions with overlapped text crossfading across page, section, and notebook switches, blur-in sidebar loading, and balanced ambient glow intensity in Aether-Notebook, alongside live Markdown & KaTeX, `H1`–`H4` bulleted headings, split blocks, fullscreen **Diagram** blocks, and runnable code blocks.
* **Complete Portable Backup & Cloud Sync:** Full `.json` export/import now preserves every piece of user state—dashboard cards, column layouts, tasks, planners, schedules, library, workspaces, audits, settings, and Work Timeline Graph view modes—alongside resilient multi-device Firestore sync.

---

## 📖 Overview

**Aether** is an interactive, AI-assisted academic workspace crafted to unify multi-source research synthesis, structured block-based note-taking, study analytics, and deep reasoning inside a responsive liquid-glass interface.

> ⚠️ **Important Notice:** This repository is published strictly for **educational inspection and local personal execution**. Please read the [Terms of Use](#-terms-of-use) and [License & Legal Notice](#-license--legal-notice) carefully before cloning or running this project.

---

## ✨ Key Modules & Features

* 🔺 **Interactive WebGL Lander (`PolygonCanvas`):** Real-time GPU-accelerated reactive polygon mesh simulation with customizable color palettes and cursor physics.
* 🧭 **Topographic Study Dashboard:** Column-locked 12-column skyline bento grid with unlocked wall resizing, up to `4800px` vertical card stretching, pointer drag-to-arrange, Metaverse freeform layout mode, annual study heatmap, Work Timeline Graph (with persisted view modes), daily **Tasks**, **Weekly Timetable**, exam schedule photo decoder, planners, scratchpad, and syllabus progress cards.
* 📚 **Grounded Aether-Notebook Workspace:** Multi-source grounding for PDFs, DOCX/PPTX, images, text files, and multi-scope Aether-Note access (`Page`, `Section`, `Notebook`, `All Notebooks`) with **Unhinged Mode**, study guides, briefings, FAQs, topics audits, audio overview scripts, and targeted multi-section note generation.
* 📓 **Aether-Note Rich Block Canvas:** Structured notebooks, color-coded sections, nested pages, GPU FLIP block deletion/reorder animations, theme-accented glow & crossfade navigation, custom & Google Fonts, `H1`–`H4` headings with bidirectional bullets, zero-caret-jump live Discord Markdown, `***` divider blocks, hover-reactive `+` block inserter, lag-free fullscreen & inline **Diagram** and **Drawing Canvas** blocks, KaTeX math rendering, and VS Code-themed multi-language runnable code blocks.
* 🤖 **Standalone Gemini & Eclipse Neural Assistant:** Immediate personalization sync, real-time date/time & live web-search grounding, user code detection, Gemini image generation, extended reasoning mode (`ThinkingLevel.HIGH`), full-scope Aether-Note reading & page-targeted writing, multi-turn history, clean one-click vertical **Maximize**, direct document viewer for PDFs/Office files/images, streaming SSE responses, and locally stored bring-your-own Gemini API key support.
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