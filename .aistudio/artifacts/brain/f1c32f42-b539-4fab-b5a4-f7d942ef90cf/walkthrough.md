# Security Summary

This audit addressed the two GitHub Secret Scanning alerts for committed `firebase-applet-config.json` files and hardened the application against client-side script injection, credential exposure in URLs/logs, and backend resource abuse.

### 1. API Key Leak Prevention & Environment Configuration
- **Problem**: `firebase-applet-config.json` was tracked in git and statically imported by the client bundle, which triggered GitHub Secret Scanning alerts on two historical commits (`daw-9be97` and `aether-app-514201`) and made it impossible to ignore the file without breaking builds. A legacy project ID (`daw-9be97`) was also hardcoded as a fallback in `src/utils/firebaseSync.ts`.
- **Fix**:
  - Added an environment-first configuration loader (`src/utils/firebaseConfig.ts`) that reads `VITE_FIREBASE_*` environment variables first and falls back to an optional local `firebase-applet-config.json` via Vite glob import so builds succeed cleanly on GitHub/CI even when the JSON file is excluded.
  - Updated `src/firebase.ts` and `src/utils/firebaseSync.ts` to use the shared loader and removed the hardcoded project ID fallback.
  - Expanded `.gitignore` to ignore `firebase-applet-config.json`, `firebase_applet_config.xml`, `google-services.json`, `GoogleService-Info.plist`, `.firebase/`, `.env`, `.env.*` (keeping `.env.example`), key/certificate files (`*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.secret*`), service-account JSON files, and `scratch/`.
  - Updated `.env.example` with placeholders for `GEMINI_API_KEY`, `APP_URL`, and all `VITE_FIREBASE_*` variables, and added `firebase-applet-config.example.json` with safe placeholder values.

### 2. Document & Image Preview Iframe Isolation
- **Problem**: `dataUrlToBlobUrl()` converted any uploaded `data:` URL—including executable `text/html` and `image/svg+xml` payloads—into a same-origin `blob:` URL rendered inside an unsandboxed `<iframe>`, and passed non-`data:` strings through unchanged. Additionally, `buildImageIframeDoc()` interpolated `src` unescaped into HTML inside an unsandboxed `srcDoc` iframe, and download links accepted unvalidated URLs.
- **Fix**:
  - Restricted `dataUrlToBlobUrl()` to a strict non-executable MIME allowlist (`application/pdf`, raster images `png/jpeg/webp/gif`, and `text/plain`) and blocked non-`blob:` raw URLs.
  - Added `sandbox=""` to all image and generated-markdown `srcDoc` preview iframes in `NotebookLMView.tsx` and `GeminiWorkspace.tsx`, embedded restrictive `Content-Security-Policy` meta tags inside generated iframe documents, validated and HTML-escaped image sources, and validated hex accent colors.
  - Added `sanitizeSafeDownloadUrl()` to guard attachment and source download links against unsafe schemes or executable data URLs.

### 3. API Key Transport & Server Hardening
- **Problem**: Outbound calls to Google Generative Language and Vertex AI endpoints appended `?key=...` to request URLs, risking exposure in proxy/access logs. Additionally, `/api/gemini/stream` accepted attachments without checking `isAllowedMediaMime()`, `vertexKeyCache` and `rateLimitBuckets` could grow without upper bounds, and some error paths did not run secret redaction.
- **Fix**:
  - Moved API keys out of query strings and into the `x-goog-api-key` HTTP header across both `server.ts` and `src/utils/geminiClient.ts`.
  - Enforced `isAllowedMediaMime()` and an attachment count cap on `/api/gemini/stream`.
  - Added upper-bound eviction caps on `rateLimitBuckets` (10,000 entries) and `vertexKeyCache` (500 entries), added `Cross-Origin-Opener-Policy: same-origin-allow-popups`, added `Cache-Control: no-store` on `/api/gemini/verify`, and routed verification/memory errors through `redactSecrets()` / `safeErrorMessage()`.

### 4. Dependency Audit & Remaining Manual Follow-Up
- **Dependency check (`bun audit`)**: Found two transitive advisories (`@grpc/grpc-js` via the Firebase SDK's Node/compat transport, which does not execute in the browser bundle, and `minimatch` via dev-only ESLint plugins). No vulnerable runtime web dependencies were found.
- **Required GitHub / Google Cloud steps**:
  1. Untrack the previously committed config file in your local git repo: `git rm --cached firebase-applet-config.json && git commit -m "chore: untrack firebase config and use env vars"`.
  2. In Google Cloud Console (**APIs & Services → Credentials**), rotate or apply **HTTP referrer restrictions** (your production domain + `localhost`) and **API restrictions** (Firebase Auth / Firestore / Installations only) on the two flagged Firebase Web API keys, then close the GitHub alerts. (Firebase Web API keys identify your Firebase project to the browser and rely on Firestore Security Rules—which already enforce verified-owner isolation—plus key restrictions.)

## PoC Verification

1. **Secret Tracking & Env-Only Build Check**:
   - Confirmed `.gitignore` excludes `firebase-applet-config.json` and `.env*` (except `.env.example`), and verified zero real credentials or hardcoded project IDs remain in tracked source files (`src/`, `server.ts`, `.env.example`, `firebase-applet-config.example.json`).
   - Verified `src/utils/firebaseConfig.ts` uses `import.meta.glob` so TypeScript compilation and Vite bundling succeed both when `firebase-applet-config.json` is absent (env-var mode) and when present locally.
2. **Iframe Script-Execution Prevention**:
   - Passing a crafted `data:text/html;base64,...` or `data:image/svg+xml;base64,...` payload or `javascript:alert(1)` string to `dataUrlToBlobUrl()` now returns `null` (falling back to plain-text `<pre>` rendering instead of a same-origin executable iframe).
   - Passing a quote-breakout payload (`" onerror="alert(1)`) to `buildImageIframeDoc()` is rejected by `sanitizeImageSrc()` and escaped, and the iframe itself renders with `sandbox=""` and `default-src 'none'` CSP.
3. **Header-Only API Key Transport & Server Input Validation**:
   - Confirmed zero `?key=` query strings remain in `server.ts` and `src/utils/geminiClient.ts`; all outbound requests send `x-goog-api-key` in headers.
   - Confirmed `/api/gemini/stream` drops attachments with disallowed MIME types via `isAllowedMediaMime()`, and all error handlers pass through `redactSecrets()`.
4. **Build & Typecheck**:
   - Verified via `compile_applet` and `lint_applet` with zero errors.
