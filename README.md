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

> **Latest Release Highlights — NotebookLM OneNote Reference & Unhinged Mode, App-Wide UI Performance Optimization, Full Data Backup & Restore, Cloud Sync Protection & Frosted Glass Refinements**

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
* 📚 **Grounded NotebookLM Workspace:** Multi-source grounding for PDFs, images, text files, and generated study guides, briefings, FAQs, and audio overview scripts.
* 📓 **OneNote Rich Block Canvas:** Structured notebooks, color-coded sections, nested pages, KaTeX mathematical equation rendering, and VS Code-themed multi-language syntax highlighting.
* 🤖 **Standalone Gemini Workspace:** Extended reasoning mode (`ThinkingLevel.HIGH`), file/image attachments, streaming SSE responses, and bring-your-own Gemini API key support.
* 🎨 **Liquid Glass Customization Engine:** Light/Dark themes, custom primary/accent palette morphing, dynamic pointer glow, smooth momentum scrolling, and custom SVG/physics cursors.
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