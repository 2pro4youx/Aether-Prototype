# Privacy Policy for Aether

**Effective Date:** December 31, 2026  
**Application:** Aether Web Application (`v2.77`)  
**Maintainer & Rights Holder:** `2pro4youx` ([2pro4youx@gmail.com](mailto:2pro4youx@gmail.com))

---

## 1. Overview & Local-First Design

Aether is engineered as a **local-first academic workspace** uniting study tracking, structured note-taking (**Aether-Note**), grounded research (**Aether Studio**), and neural assistance (**Gemini Studio** & **Eclipse**). We minimize external data collection and put you directly in control of where your data lives.

---

## 2. Information We Handle & Where It Is Stored

### A. Guest Mode (Local-Only Storage)
When you use Aether in **Guest Mode**:
* Your notebooks, Aether-Note sections and pages, uploaded source texts/binaries, tasks, timetable schedules, exam dates, reminders, palettes, and chat histories stay **exclusively on your device** inside your browser's **IndexedDB** and **`localStorage`**.
* Nothing is uploaded to Aether developer servers for tracking, profiling, or resale.

### B. Optional Google Sign-In & Cloud Sync (Firebase)
If you choose to sign in with Google via **Firebase Authentication**:
* We receive your basic Google profile identifiers (**email address**, **display name**, and **UID**) strictly to authenticate your session and isolate your workspace storage.
* Your workspaces, Aether-Note notebooks, dashboard cards, reminders, chat logs, and preferences may sync to **Google Cloud Firestore** strictly under your authenticated user record so you can resume seamlessly across devices.
* Your encrypted/local binary attachments stay cached in local browser storage (**IndexedDB**) unless explicitly synced or exported.

### C. Bring-Your-Own Gemini API Key (BYOK)
Aether operates using **your personal Google Gemini API key** (`AIza...` or `AQ...`):
* When entered, your API key may be stored locally in your browser (`localStorage`) and, if signed into Cloud Sync, synced under your authenticated preferences record so you do not need to re-enter it on other devices.
* When you invoke AI features (Eclipse, Gemini Studio, Aether Studio Generators, Source FAQ Lab, Image Generation, or Dashboard AI Sort), your prompt, selected sources, and attachments are transmitted with your API key either directly to **Google's Gemini / Vertex API** or relayed statelessly through Aether's `/api/gemini/*` proxy route solely to fulfill your request.
* Aether does not harvest, log, resell, or use your API key or study materials to train third-party models. Your API usage remains governed by your Google AI Studio / Google Cloud account terms and Google's Privacy Policy.

### D. Optional Google Workspace Integration & Web Search
* If an integration (such as live Gemini web-search grounding or Google Workspace tools) is triggered by you, only the query context required for that action is sent to Google endpoints.

### E. Backups (`.aet` Archives) & Offline PWA Cache
* Exporting a backup generates an `.aet` archive file directly on your device (optionally encrypted with your own passphrase). Aether cannot recover forgotten passphrases because passphrases are never transmitted to any server.
* As an installable Progressive Web App (**PWA**), Aether caches core application assets locally via a service worker so your saved notes and study views remain accessible offline.

---

## 3. Data Sharing, Analytics & Advertising

* **Zero Third-Party Ad Trackers:** Aether contains **no** third-party advertising networks, behavioral ad pixels, or data brokers.
* **Zero Sale of Personal Data:** Your notes, uploaded study sources, API keys, and account metadata are never sold, rented, or shared with third-party marketers.
* **Infrastructure Processors:** Authentication and optional cloud persistence rely on Google Firebase; AI inference relies on the Google Gemini / Generative Language APIs you authorize with your key.

---

## 4. Data Retention, Control & Deletion

You retain full ownership and control over your data:
1. **Clear Local Data / Reset Account:** Use **Settings → Reset Account** or clear browser site data (`IndexedDB` / `localStorage`) to wipe local state immediately.
2. **Delete API Key:** Clear or replace your stored Gemini API key anytime in **Settings → Gemini Model & API**.
3. **Cloud Account Deletion:** To request deletion of cloud-synced Firestore records tied to your account, contact us at **[2pro4youx@gmail.com](mailto:2pro4youx@gmail.com)** from your registered email address.

---

## 5. Security Practices

* Industry-standard HTTPS/TLS encryption protects traffic between your browser, Firebase, and Google Gemini API endpoints.
* Markdown and HTML rendering inside notes and AI responses undergoes strict sanitization to mitigate cross-site scripting (XSS) risks.
* No secret developer credentials are embedded inside client bundles.

---

## 6. Children's Privacy

Aether is built for students, researchers, and general productivity users. It is not directed at children under 13 (or the minimum digital consent age in your jurisdiction) without parental or guardian supervision.

---

## 7. Updates to This Policy

We may revise this Privacy Policy alongside Aether version updates. Material changes will be reflected by an updated **Effective Date** at the top of this document and linked within the app and repository.

---

## 8. Contact

Questions, deletion requests, or privacy inquiries may be sent to:  
**Maintainer:** `2pro4youx`  
**Email:** [2pro4youx@gmail.com](mailto:2pro4youx@gmail.com)
