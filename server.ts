import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, MediaResolution, ThinkingLevel, Type } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { sanitizeDecodedTimetableSlots } from './src/utils/timetableParser';
import {
  WEB_BROWSER_FUNCTION_DECLARATIONS,
  dispatchWebBrowserFunctionCall,
  safePublicFetch,
  type ToolGroundingSource,
} from './server/webBrowserTools';
import {
  executeCodeOnServer,
  executeBatchTestCasesOnServer,
  startInteractiveCodeSession,
  writeToInteractiveCodeSession,
  killInteractiveCodeSession,
} from './server/codeExecutor';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env and .env.local only (never load placeholder .env.example into runtime secrets)
dotenv.config();
if (!process.env.GEMINI_API_KEY) {
  dotenv.config({ path: path.resolve(__dirname, '.env.local') });
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Security Hardening: Hide Express stack signature and apply defensive HTTP headers
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});

// Lightweight sliding-window per-IP rate limiter for /api/* routes (prevents brute-force & abuse)
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_CLEANUP_INTERVAL_MS = 60_000;
const MAX_RATE_LIMIT_BUCKETS = 10_000;

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateLimitBuckets.entries()) {
    if (now >= bucket.resetAt) {
      rateLimitBuckets.delete(key);
    }
  }
}, RATE_LIMIT_CLEANUP_INTERVAL_MS).unref();

function createApiRateLimiter(maxRequests: number, windowMs: number, scope: string) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const rawIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${scope}:${String(rawIp).trim().slice(0, 64)}`;
    const now = Date.now();
    const existing = rateLimitBuckets.get(key);

    if (!existing || now >= existing.resetAt) {
      if (rateLimitBuckets.size >= MAX_RATE_LIMIT_BUCKETS) {
        const oldestKey = rateLimitBuckets.keys().next().value;
        if (oldestKey) rateLimitBuckets.delete(oldestKey);
      }
      rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
        retryAfterSeconds: retryAfterSec,
      });
    }

    existing.count += 1;
    return next();
  };
}

app.use('/api/gemini/verify', createApiRateLimiter(30, 60_000, 'verify'));
app.use('/api/gemini/status', createApiRateLimiter(40, 60_000, 'status'));
app.use('/api/gemini', createApiRateLimiter(80, 60_000, 'gemini'));
app.use('/api/code', createApiRateLimiter(60, 60_000, 'code'));

app.use(express.json({ limit: '35mb' }));

// Redact any accidentally embedded API keys or query-string credentials from logs/errors
function redactSecrets(input: string): string {
  return String(input || '')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/AQ\.[0-9A-Za-z._-]{16,}/g, '[REDACTED_API_KEY]')
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]');
}

function safeErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : fallback;
  const cleaned = redactSecrets(raw).trim();
  if (!cleaned) return fallback;
  const lower = cleaned.toLowerCase();
  if (
    (lower.includes('resource_exhausted') || lower.includes('quota exceeded') || lower.includes('rate-limits')) &&
    (lower.includes('limit: 0') || lower.includes('free_tier'))
  ) {
    return 'Selected model requires a billing-enabled (Paid) Gemini API key, and fallback models are currently rate-limited. Switch to Gemini 3.5 Flash Lite / Gemini 4 Hydrogen or use a paid API key in Settings.';
  }
  if (lower.includes('resource_exhausted') || lower.includes('quota exceeded')) {
    return 'Gemini API quota temporarily exceeded across available models. Please wait a moment and retry, or check Settings > Secrets / Billing.';
  }
  return cleaned;
}

const PLACEHOLDER_KEYS = new Set(['API_KEY', 'YOUR_API_KEY', 'MY_GEMINI_API_KEY', 'REPLACE_ME']);

// Helper to extract clean API key from request or environment
function resolveApiKey(req?: express.Request): string {
  const reqKey = (req?.headers['x-gemini-api-key'] as string) || (req?.body?.apiKey as string);
  const rawKey = reqKey || process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';
  const cleaned = rawKey.replace(/^["']|["']$/g, '').trim();
  if (!cleaned || PLACEHOLDER_KEYS.has(cleaned.toUpperCase())) {
    return '';
  }
  return cleaned;
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

function isAllowedMediaMime(mime: string): boolean {
  return ALLOWED_IMAGE_MIMES.has(String(mime || '').toLowerCase().trim());
}

const vertexKeyCache = new Map<string, 'generativelanguage' | 'aiplatform'>();
const MAX_VERTEX_KEY_CACHE_SIZE = 500;

function setVertexKeyCache(apiKey: string, mode: 'generativelanguage' | 'aiplatform') {
  if (vertexKeyCache.size >= MAX_VERTEX_KEY_CACHE_SIZE && !vertexKeyCache.has(apiKey)) {
    const oldestKey = vertexKeyCache.keys().next().value;
    if (oldestKey) vertexKeyCache.delete(oldestKey);
  }
  vertexKeyCache.set(apiKey, mode);
}

function isAuthErrorStatus(status: number | undefined, message: string): boolean {
  if (status === 400 || status === 401 || status === 403) {
    const lower = message.toLowerCase();
    if (
      lower.includes('api key') ||
      lower.includes('api_key') ||
      lower.includes('permission') ||
      lower.includes('unauthorized') ||
      lower.includes('unauthenticated') ||
      lower.includes('invalid authentication') ||
      status === 401 ||
      status === 403
    ) {
      return true;
    }
  }
  return false;
}

function mapServerModel(model?: string): string {
  if (
    !model ||
    model === 'gemini-3.5-flash' ||
    model === 'gemini-3.8-flash' ||
    model === 'gemini-2.0-flash' ||
    model === 'gemini-1.5-flash' ||
    model === 'gemini-flash-latest'
  ) {
    return 'gemini-3.5-flash-lite';
  }
  if (
    model === 'gemini-2.5-pro' ||
    model === 'gemini-2.0-pro' ||
    model === 'gemini-1.5-pro' ||
    model === 'gemini-pro' ||
    model === 'gemini-pro-latest'
  ) {
    return 'gemini-4-argon';
  }
  return model;
}

function buildServerCandidateModels(targetModel: string): string[] {
  if (
    targetModel === 'gemini-4-argon' ||
    targetModel === 'gemini-4-carbon' ||
    targetModel === 'gemini-4-neon'
  ) {
    // Try user-selected Pro model first (works on paid keys), then automatically fall back
    // to free-tier-capable Gemini 4 / Flash models when Free Tier keys return limit: 0 / 429.
    return Array.from(
      new Set([
        targetModel,
        'gemini-4-hydrogen',
        'gemini-helium',
        'gemini-3.5-flash-lite',
        'gemini-3.6-flash',
        'gemini-3.1-flash-lite',
      ])
    );
  }

  if (targetModel === 'gemini-2.5-flash-lite') {
    return ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-helium', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  }
  if (targetModel === 'gemini-2.5-flash') {
    return ['gemini-2.5-flash', 'gemini-3.6-flash', 'gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
  }

  return Array.from(
    new Set([targetModel, 'gemini-3.5-flash-lite', 'gemini-helium', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'])
  );
}

function buildBestAvailableSynthesisModels(requestedModel: string, type: string): string[] {
  if (type === 'module_notes') {
    // For Essential Notes: prioritize the strongest balanced Pro models available for the user's tier
    // (Carbon / Neon / Argon on Pro Trial & Paid keys), cascading seamlessly to Hydrogen / Helium / Flash Lite.
    const proFront =
      requestedModel === 'gemini-4-argon'
        ? ['gemini-4-argon', 'gemini-4-carbon', 'gemini-4-neon']
        : requestedModel === 'gemini-4-neon'
        ? ['gemini-4-neon', 'gemini-4-carbon']
        : ['gemini-4-carbon', 'gemini-4-neon'];
    return Array.from(
      new Set([
        ...proFront,
        'gemini-4-hydrogen',
        'gemini-helium',
        'gemini-3.5-flash-lite',
        'gemini-3.6-flash',
        'gemini-3.1-flash-lite',
      ])
    );
  }
  return buildServerCandidateModels(requestedModel);
}

function isDeprecationOrNotFoundError(status: number | undefined, message: string): boolean {
  if (status === 404 || status === 410) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes('no longer available') ||
    lower.includes('is not found') ||
    lower.includes('not supported for generatecontent') ||
    lower.includes('deprecated') ||
    lower.includes('has been retired')
  );
}

function isZeroQuotaOrBillingError(status: number | undefined, message: string): boolean {
  const lower = message.toLowerCase();
  if (lower.includes('limit: 0')) return true;
  return (
    (status === 429 || lower.includes('429') || lower.includes('resource_exhausted')) &&
    (lower.includes('free_tier') || lower.includes('plan and billing') || lower.includes('paid'))
  );
}

function buildThinkingConfigForModel(
  model: string,
  enableThinking: boolean
): Record<string, unknown> | undefined {
  if (model === 'gemini-4-argon' || model === 'gemini-4-neon') {
    return { thinkingLevel: ThinkingLevel.HIGH };
  }
  if (
    model === 'gemini-4-hydrogen' ||
    model === 'gemini-4-carbon' ||
    model === 'gemini-helium' ||
    model === 'gemini-3.6-flash'
  ) {
    return {
      thinkingLevel: enableThinking ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
    };
  }
  if (model === 'gemini-3.5-flash-lite' || model === 'gemini-3.1-flash-lite') {
    return {
      thinkingLevel: enableThinking ? ThinkingLevel.HIGH : ThinkingLevel.MINIMAL,
    };
  }
  if (model === 'gemini-2.5-flash' || model === 'gemini-2.5-flash-lite') {
    return {
      thinkingBudget: enableThinking ? 4096 : 0,
    };
  }
  if (enableThinking) {
    return { thinkingLevel: ThinkingLevel.HIGH };
  }
  return undefined;
}

function withAttemptTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err: any = new Error(`${label} timed out after ${Math.round(ms / 1000)}s`);
      err.status = 408;
      reject(err);
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function withAbortableTimeout<T>(
  runner: (signal: AbortSignal) => Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  const controller = new AbortController();
  const safeMs = Math.max(5000, ms);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, safeMs);
  try {
    return await withAttemptTimeout(runner(controller.signal), safeMs + 250, label);
  } catch (err: any) {
    if (timedOut || err?.name === 'AbortError') {
      const timeoutErr: any = new Error(`${label} timed out after ${Math.round(safeMs / 1000)}s`);
      timeoutErr.status = 408;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function generateContentStreamCollected(
  ai: GoogleGenAI,
  params: { model: string; contents: any; config?: Record<string, any> },
  maxTotalMs: number,
  label: string
): Promise<{
  text: string;
  candidates: any[];
  groundingSources: GroundingWebSource[];
}> {
  const controller = new AbortController();
  const safeTotalMs = Math.max(8000, maxTotalMs);
  const idleChunkMs = Math.min(safeTotalMs, 75_000);
  let abortReason = '';
  let totalTimer: ReturnType<typeof setTimeout> | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;

  const armIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      abortReason = `${label} stalled without streaming output for ${Math.round(idleChunkMs / 1000)}s`;
      controller.abort();
    }, idleChunkMs);
  };

  totalTimer = setTimeout(() => {
    abortReason = `${label} timed out after ${Math.round(safeTotalMs / 1000)}s`;
    controller.abort();
  }, safeTotalMs);
  armIdleTimer();

  try {
    const cfgWithSignal: Record<string, any> = {
      ...(params.config || {}),
      abortSignal: controller.signal,
    };
    const stream = await ai.models.generateContentStream({
      model: params.model,
      contents: params.contents,
      config: cfgWithSignal,
    });

    const textParts: string[] = [];
    const collectedSources: GroundingWebSource[] = [];
    const seenUris = new Set<string>();
    let lastChunk: any = null;

    for await (const chunk of stream) {
      armIdleTimer();
      lastChunk = chunk;
      const piece = typeof chunk?.text === 'string' ? chunk.text : '';
      if (piece) {
        textParts.push(piece);
      }
      const chunkSources = extractGroundingSources(chunk);
      for (const s of chunkSources) {
        if (!s?.uri || seenUris.has(s.uri)) continue;
        seenUris.add(s.uri);
        collectedSources.push(s);
      }
    }

    const fullText = textParts.join('');
    return {
      text: fullText,
      candidates: lastChunk?.candidates || [],
      groundingSources: collectedSources,
    };
  } catch (err: any) {
    if (abortReason || err?.name === 'AbortError' || controller.signal.aborted) {
      const timeoutErr: any = new Error(abortReason || `${label} timed out after ${Math.round(safeTotalMs / 1000)}s`);
      timeoutErr.status = 408;
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (totalTimer) clearTimeout(totalTimer);
    if (idleTimer) clearTimeout(idleTimer);
  }
}

function buildMultiTurnContents(
  history: unknown,
  currentParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>
): any {
  const turns: Array<{ role: 'user' | 'model'; parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> }> = [];

  if (Array.isArray(history) && history.length > 0) {
    const recent = history.slice(-24);
    for (const item of recent) {
      if (!item || typeof item !== 'object') continue;
      const rawRole = String((item as any).role || '').toLowerCase();
      const rawContent = typeof (item as any).content === 'string' ? (item as any).content.trim() : '';
      if (!rawContent) continue;
      const role: 'user' | 'model' = rawRole === 'user' ? 'user' : 'model';
      const clipped = rawContent.slice(0, 6000);
      // Merge consecutive turns of the same role to preserve strict user/model alternation
      if (turns.length > 0 && turns[turns.length - 1].role === role) {
        turns[turns.length - 1].parts.push({ text: clipped });
      } else {
        turns.push({ role, parts: [{ text: clipped }] });
      }
    }
    // Ensure history starts with a user turn
    while (turns.length > 0 && turns[0].role !== 'user') {
      turns.shift();
    }
  }

  if (turns.length === 0) {
    return currentParts.length === 1 && 'text' in currentParts[0]
      ? currentParts[0].text
      : currentParts;
  }

  if (turns[turns.length - 1].role === 'user') {
    turns[turns.length - 1].parts.push(...currentParts);
  } else {
    turns.push({ role: 'user', parts: currentParts });
  }
  return turns;
}

const AI_MEDIA_OUTPUT_DIRECTIVE =
  '\n\n[Rich Media & File Output Capabilities]:\n' +
  'You can send real generated Images and downloadable PDF documents directly to the user inside your response:\n' +
  '- Whenever the user asks you to generate, draw, illustrate, create, visualize, or edit an IMAGE, include on its own plain line (never inside a code block):\n' +
  '  [[SEND_IMAGE: detailed descriptive visual prompt | 1:1]]\n' +
  '  (Supported aspect ratios: 1:1, 16:9, 4:3, 3:4, 9:16; omit or use 1:1 by default.)\n' +
  '- Whenever the user asks you to send, create, generate, or export a PDF document (notes, cheat sheet, study guide, summary, worksheet, report, etc.), include:\n' +
  '  [[SEND_PDF: Clear Document Title]]\n' +
  '  ...full clean Markdown content of the PDF...\n' +
  '  [[/SEND_PDF]]\n' +
  'You may also write a brief conversational note before or after the directive. Only emit [[SEND_IMAGE:...]] or [[SEND_PDF:...]] when the user explicitly requests an image or PDF file.';

interface ServerClientTimeContext {
  iso?: string;
  localDateTime?: string;
  timeZone?: string;
  utcOffset?: string;
}

interface ServerAgentContext {
  agentName?: string;
  surface?: string;
  workspaceName?: string;
  activeModel?: string;
  hasSources?: boolean;
  hasOneNote?: boolean;
}

interface GroundingWebSource {
  title: string;
  uri: string;
}

function buildServerTemporalAndSelfAwarenessBlock(params: {
  clientTimeContext?: ServerClientTimeContext;
  agentContext?: ServerAgentContext;
  model: string;
  enableWebSearch: boolean;
}): string {
  const { clientTimeContext, agentContext, model, enableWebSearch } = params;
  const now = new Date();
  const safeIso =
    typeof clientTimeContext?.iso === 'string' && clientTimeContext.iso.trim()
      ? clientTimeContext.iso.trim().slice(0, 64)
      : now.toISOString();
  const safeTz =
    typeof clientTimeContext?.timeZone === 'string' && clientTimeContext.timeZone.trim()
      ? clientTimeContext.timeZone.trim().slice(0, 64)
      : 'UTC';
  const safeOffset =
    typeof clientTimeContext?.utcOffset === 'string' && clientTimeContext.utcOffset.trim()
      ? clientTimeContext.utcOffset.trim().slice(0, 24)
      : 'UTC+00:00';
  const safeLocal =
    typeof clientTimeContext?.localDateTime === 'string' && clientTimeContext.localDateTime.trim()
      ? clientTimeContext.localDateTime.trim().slice(0, 120)
      : now.toUTCString();

  const agentName =
    typeof agentContext?.agentName === 'string' && agentContext.agentName.trim()
      ? agentContext.agentName.trim().slice(0, 60)
      : 'Gemini';
  const surfaceRaw = typeof agentContext?.surface === 'string' ? agentContext.surface.trim() : '';
  const surfaceLabel =
    surfaceRaw === 'eclipse'
      ? 'Eclipse Floating Assistant inside Aether Study OS'
      : surfaceRaw === 'notebooklm'
      ? 'Aether-Notebook Research Studio inside Aether Study OS'
      : 'Gemini Workspace inside Aether Study OS';
  const workspaceName =
    typeof agentContext?.workspaceName === 'string' && agentContext.workspaceName.trim()
      ? agentContext.workspaceName.trim().slice(0, 100)
      : '';

  const webStatusLine = enableWebSearch
    ? 'LIVE WEB BROWSING, SEARCH & IMAGE FETCHING: ACTIVE. You have direct, live web tools connected right now: ' +
      '`web_search` (search the open web for current events, news, articles, sites), ' +
      '`browse_webpage` (visit and read ANY public http/https webpage including its text, links, and images), ' +
      '`search_web_images` (search the open web for real displayable photos, diagrams, and visuals), plus Google Search & URL Context. ' +
      'For ANY question involving current/recent events, breaking news, websites/URLs, or finding/fetching/showing real images from the web, ' +
      'you MUST actively call `web_search`, `browse_webpage`, or `search_web_images` right away. ' +
      'When `search_web_images` or `browse_webpage` returns verified https:// image URLs, embed the best 1–4 images directly inline in your Markdown reply using `![Short descriptive caption](https://...)` so the user sees them immediately (never refuse to display web images). ' +
      'For original AI-created art/illustrations use `[[SEND_IMAGE: prompt | 1:1]]`; for real photos/diagrams from the web use `search_web_images` and embed with Markdown `![Caption](url)`. ' +
      'NEVER claim you cannot browse external websites, NEVER say you cannot fetch or display images, and NEVER say you lack real-time information when live web access is active.'
    : 'LIVE WEB SEARCH: Currently toggled OFF by the user. Answer accurately using your knowledge, live clock context, and provided workspace materials. If the user specifically asks to browse external websites, fetch web images, or look up breaking news, mention they can toggle the Web button on for live web browsing.';

  return (
    `\n\n[Live Clock, Self-Awareness & Capabilities]:\n` +
    `- Current User Local Date & Time: ${safeLocal} (Time Zone: ${safeTz}, ${safeOffset}; UTC ISO: ${safeIso}).\n` +
    `- Self-Identity & Environment: You are ${agentName}, operating in ${surfaceLabel}${workspaceName ? ` (Active Workspace: "${workspaceName}")` : ''}, powered by model \`${model}\`.\n` +
    `- Active Capabilities: Live clock & temporal awareness, ${enableWebSearch ? 'live web search (`web_search`), live webpage browsing (`browse_webpage`), real web image search & inline display (`search_web_images`), ' : ''}multimodal image/PDF/document understanding, real-time AI image generation ([[SEND_IMAGE:...]]), downloadable PDF creation ([[SEND_PDF:...]])${agentContext?.hasOneNote ? ', and Aether-Note workspace integration' : ''}.\n` +
    `- Temporal Awareness Rule: You ALWAYS know today's exact date, weekday, year, and time from the live clock above. Use it naturally to anchor "today", "yesterday", "this week", "this year", and recency—never claim you do not know the current date or time.\n` +
    `- ${webStatusLine}`
  );
}

function extractGroundingSources(rawResponse: any): GroundingWebSource[] {
  const candidates = Array.isArray(rawResponse?.candidates) ? rawResponse.candidates : [];
  const seen = new Set<string>();
  const results: GroundingWebSource[] = [];

  for (const cand of candidates) {
    const meta = cand?.groundingMetadata || cand?.grounding_metadata;
    const chunks = meta?.groundingChunks || meta?.grounding_chunks;
    if (!Array.isArray(chunks)) continue;
    for (const chunk of chunks) {
      const web = chunk?.web;
      const uri = typeof web?.uri === 'string' ? web.uri.trim() : '';
      if (!uri || !/^https?:\/\//i.test(uri) || seen.has(uri)) continue;
      seen.add(uri);
      let title = typeof web?.title === 'string' ? web.title.trim() : '';
      if (!title) {
        try {
          title = new URL(uri).hostname.replace(/^www\./, '');
        } catch {
          title = uri;
        }
      }
      results.push({ title: title.slice(0, 120), uri });
      if (results.length >= 8) return results;
    }
  }
  return results;
}

function appendGroundingSourcesMarkdown(reply: string, sources: GroundingWebSource[]): string {
  if (!sources || sources.length === 0) return reply;
  if (/\*\*Web Sources\*\*/i.test(reply)) return reply;
  const lines = sources.map((s) => {
    const safeTitle = s.title.replace(/[\[\]()\r\n]/g, ' ').replace(/\s+/g, ' ').trim() || s.uri;
    return `- [${safeTitle}](${s.uri})`;
  });
  return `${reply.trim()}\n\n---\n**Web Sources**\n${lines.join('\n')}`;
}

function isToolRejectionError(status: number | undefined, message: string): boolean {
  const lower = message.toLowerCase();
  return (
    status === 400 &&
    (lower.includes('tool') ||
      lower.includes('url_context') ||
      lower.includes('urlcontext') ||
      lower.includes('google_search') ||
      lower.includes('googlesearch') ||
      lower.includes('not supported') ||
      lower.includes('invalid argument') ||
      lower.includes('unknown name'))
  );
}

function isQuotaOrRateLimitError(status: number | undefined, message: string): boolean {
  if (status === 429) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('limit: 0')
  );
}

function conversationContainsUrl(message: unknown, history: unknown): boolean {
  const urlPattern = /https?:\/\/[^\s<>"']+/i;
  if (typeof message === 'string' && urlPattern.test(message)) {
    return true;
  }
  if (Array.isArray(history)) {
    for (const item of history.slice(-6)) {
      if (item && typeof item === 'object' && typeof (item as { text?: unknown }).text === 'string') {
        if (urlPattern.test((item as { text: string }).text)) return true;
      }
    }
  }
  return false;
}

async function verifyKeyFast(apiKey: string): Promise<{ valid: boolean; model?: string; mode?: string; error?: string }> {
  const cleanKey = apiKey.replace(/^["']|["']$/g, '').trim();
  if (!cleanKey || cleanKey.length < 16 || /\s/.test(cleanKey)) {
    return { valid: false, error: 'Invalid API key format.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    // 1. Always try native Google AI Studio / Generative Language API FIRST (~150ms).
    // Pass API key via x-goog-api-key header rather than query string so keys never appear in URL logs.
    const glResp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?pageSize=12`,
      {
        method: 'GET',
        headers: { 'x-goog-api-key': cleanKey },
        signal: controller.signal,
      }
    );

    if (glResp.ok) {
      setVertexKeyCache(cleanKey, 'generativelanguage');
      const data = await glResp.json().catch(() => ({}));
      const modelNames: string[] = Array.isArray(data?.models)
        ? data.models.map((m: any) => String(m?.name || '').replace(/^models\//, ''))
        : [];
      const preferred =
        modelNames.find((name) => name === 'gemini-3.5-flash-lite') ||
        modelNames.find((name) => name === 'gemini-4-hydrogen') ||
        modelNames.find((name) => name === 'gemini-3.6-flash') ||
        modelNames.find((name) => name.includes('gemini-4')) ||
        modelNames.find((name) => name === 'gemini-3.1-flash-lite') ||
        'gemini-3.5-flash-lite';
      return {
        valid: true,
        model: preferred,
        mode: 'ai-studio',
      };
    }

    const glErrJson = await glResp.json().catch(() => null);
    const glErrMsg = redactSecrets(glErrJson?.error?.message || `HTTP ${glResp.status}: Invalid Gemini API key.`);

    // 2. If this is an `AQ.` key and Generative Language API rejected it, check Vertex AI Express once.
    if (cleanKey.startsWith('AQ.')) {
      const vxResp = await fetch(
        `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-4-hydrogen:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': cleanKey,
          },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'OK' }] }],
          }),
        }
      );

      if (vxResp.ok) {
        setVertexKeyCache(cleanKey, 'aiplatform');
        return { valid: true, model: 'gemini-4-hydrogen', mode: 'vertex-express' };
      }
      const vxErr = await vxResp.json().catch(() => null);
      const vxMsg = String(vxErr?.error?.message || '');
      if (
        vxMsg.toLowerCase().includes('aiplatform.googleapis.com') ||
        vxMsg.toLowerCase().includes('has not been used in project') ||
        vxMsg.toLowerCase().includes('it is disabled')
      ) {
        return {
          valid: false,
          error:
            'This Google Cloud key does not have Gemini / Generative Language API or Vertex AI enabled on its project. Create a standard key at Google AI Studio (aistudio.google.com/apikey) to use your own Gemini credits immediately.',
        };
      }
    }

    return { valid: false, error: glErrMsg };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { valid: false, error: 'Verification timed out. Please try again.' };
    }
    return {
      valid: false,
      error: safeErrorMessage(err, 'Verification request failed.'),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callVertexExpressRest(
  apiKey: string,
  model: string,
  contents: any,
  config?: Record<string, any>,
  options?: { candidateModels?: string[]; timeoutMs?: number; overallBudgetMs?: number }
): Promise<{ text: string; modelUsed: string; groundingSources: GroundingWebSource[] }> {
  const mapped = mapServerModel(model);
  const models = options?.candidateModels?.length
    ? Array.from(new Set(options.candidateModels.map((m) => mapServerModel(m))))
    : buildServerCandidateModels(mapped);
  const perAttemptMs = options?.timeoutMs ?? 120000;
  const overallBudgetMs = options?.overallBudgetMs ?? Math.max(perAttemptMs + 45000, 185000);
  const deadlineAt = Date.now() + overallBudgetMs;
  let primaryError: any = null;
  let lastError: any = null;

  for (let idx = 0; idx < models.length; idx++) {
    const remainingMs = deadlineAt - Date.now();
    if (remainingMs < 8000) break;
    const attemptBudgetMs = Math.min(perAttemptMs, remainingMs);
    const m = models[idx];
    const isStructuredTurns =
      Array.isArray(contents) &&
      contents.length > 0 &&
      typeof contents[0] === 'object' &&
      contents[0] !== null &&
      'role' in contents[0] &&
      'parts' in contents[0];

    const normalizedContents =
      typeof contents === 'string'
        ? [{ role: 'user', parts: [{ text: contents }] }]
        : isStructuredTurns
        ? contents
        : contents?.parts
        ? [{ role: 'user', parts: contents.parts }]
        : Array.isArray(contents)
        ? [{ role: 'user', parts: contents }]
        : [{ role: 'user', parts: [{ text: String(contents || '') }] }];

    const buildBody = (toolsOverride?: any[] | null): Record<string, any> => {
      const body: Record<string, any> = {
        contents: normalizedContents,
      };
      if (config?.systemInstruction) {
        body.systemInstruction = { parts: [{ text: String(config.systemInstruction) }] };
      }
      const effectiveTools = toolsOverride === undefined ? config?.tools : toolsOverride;
      if (Array.isArray(effectiveTools) && effectiveTools.length > 0) {
        body.tools = effectiveTools;
      }
      const generationConfig: Record<string, any> = {};
      if (config?.maxOutputTokens && !m.startsWith('gemini-4-')) generationConfig.maxOutputTokens = config.maxOutputTokens;
      if (config?.responseMimeType) generationConfig.responseMimeType = config.responseMimeType;
      if (config?.responseSchema) generationConfig.responseSchema = config.responseSchema;
      if (config?.thinkingConfig) generationConfig.thinkingConfig = config.thinkingConfig;
      if (Object.keys(generationConfig).length > 0) {
        body.generationConfig = generationConfig;
      }
      return body;
    };

    const sendVertex = async (payload: Record<string, any>) => {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), attemptBudgetMs);
      try {
        return await fetch(
          `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(m)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            signal: ac.signal,
            body: JSON.stringify(payload),
          }
        );
      } finally {
        clearTimeout(t);
      }
    };

    try {
      let resp = await sendVertex(buildBody());

      if (!resp.ok) {
        const peekJson = await resp.clone().json().catch(() => null);
        const peekMsg = String(peekJson?.error?.message || '');
        if (!isZeroQuotaOrBillingError(resp.status, peekMsg) && !isAuthErrorStatus(resp.status, peekMsg)) {
          if ((resp.status === 400 || resp.status === 429) && Array.isArray(config?.tools) && config.tools.length > 1) {
            resp = await sendVertex(buildBody([{ googleSearch: {} }]));
          }
          if (!resp.ok && (resp.status === 400 || resp.status === 429) && Array.isArray(config?.tools) && config.tools.length > 0) {
            resp = await sendVertex(buildBody(null));
          }
        }
      }

      if (resp.ok) {
        const data = await resp.json();
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const text = parts
          .filter((p: any) => !p.thought && typeof p.text === 'string')
          .map((p: any) => p.text)
          .join('\n\n')
          .trim();
        const groundingSources = extractGroundingSources(data);
        return { text: text || 'No response generated from the model.', modelUsed: m, groundingSources };
      }

      const errJson = await resp.json().catch(() => null);
      const errMessage = errJson?.error?.message || `HTTP ${resp.status}: ${resp.statusText}`;
      lastError = new Error(errMessage);
      if (idx === 0) primaryError = lastError;
      if (isAuthErrorStatus(resp.status, errMessage)) {
        throw lastError;
      }
    } catch (err: any) {
      lastError = err?.name === 'AbortError'
        ? new Error(`Vertex model ${m} timed out after ${Math.round(attemptBudgetMs / 1000)}s`)
        : err instanceof Error
        ? err
        : new Error(String(err));
      if (idx === 0) primaryError = lastError;
      if (isAuthErrorStatus(0, lastError.message)) {
        throw lastError;
      }
    }
  }

  throw primaryError || lastError || new Error('Vertex AI Express request failed.');
}

// Instant API Key Verification Endpoint (< 500ms, zero multi-model stalls)
app.post('/api/gemini/verify', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const apiKey = resolveApiKey(req);
  if (!apiKey) {
    return res.status(400).json({ valid: false, error: 'Please provide a Gemini API key.' });
  }
  const result = await verifyKeyFast(apiKey);
  if (!result.valid) {
    return res.status(401).json({
      ...result,
      error: redactSecrets(result.error || 'Invalid Gemini API key.'),
    });
  }
  return res.json(result);
});

// Health & Connection Check Endpoint (never expose raw or partial API keys)
app.get('/api/gemini/status', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const apiKey = resolveApiKey(req);
  if (!apiKey) {
    return res.json({
      connected: false,
      keyConfigured: false,
      error: 'Gemini API key is not configured.',
    });
  }

  const check = await verifyKeyFast(apiKey);
  if (check.valid) {
    return res.json({
      connected: true,
      keyConfigured: true,
      model: check.model || 'gemini-3.5-flash-lite',
      reply: 'PONG',
    });
  }
  return res.json({
    connected: false,
    keyConfigured: true,
    error: redactSecrets(check.error || 'API Check failed'),
  });
});

// Helper to extract outermost balanced JSON object from a string
function extractOutermostJson(str: string): { raw: string; start: number; end: number } | null {
  const startIdx = str.indexOf('{');
  if (startIdx === -1) return null;
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = startIdx; i < str.length; i++) {
    const char = str[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (char === '\\') {
      escape = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (char === '{') depth++;
      else if (char === '}') {
        depth--;
        if (depth === 0) {
          return {
            raw: str.slice(startIdx, i + 1),
            start: startIdx,
            end: i + 1,
          };
        }
      }
    }
  }
  return null;
}

// Helper to clean up raw JSON tool calls (like dalle.text2im) and format them into
// human-readable markdown with live visual rendering via Pollinations AI.
function cleanGeminiReply(reply: string): string {
  if (!reply) return '';
  const trimmed = reply.trim();

  const extracted = extractOutermostJson(trimmed);
  if (extracted && (extracted.raw.includes('"action"') || extracted.raw.includes('"dalle') || extracted.raw.includes('"thought"'))) {
    try {
      const parsed = JSON.parse(extracted.raw);
      if (parsed.action || parsed.action_input || parsed.thought) {
        let prompt = '';
        if (typeof parsed.action_input === 'string') {
          try {
            const inputObj = JSON.parse(parsed.action_input);
            prompt = inputObj.prompt || inputObj.text || parsed.action_input;
          } catch {
            prompt = parsed.action_input;
          }
        } else if (parsed.action_input && typeof parsed.action_input === 'object') {
          prompt = parsed.action_input.prompt || parsed.action_input.text || JSON.stringify(parsed.action_input);
        } else if (parsed.prompt) {
          prompt = parsed.prompt;
        }

        let thought = (parsed.thought || '').replace(
          /Since I cannot directly ['"]see['"] the user's local file in the same way a human sees a physical object,?\s*/gi,
          ''
        ).trim();

        if (parsed.action === 'dalle.text2im' || prompt || thought) {
          const cleanDesc = String(prompt || thought || 'Visual analysis');
          const safeAlt = cleanDesc.replace(/[\[\]()\r\n]/g, ' ').trim().slice(0, 60) || 'Visual analysis';
          const encodedPrompt = encodeURIComponent(cleanDesc.slice(0, 200));
          const imageUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1024&height=768&nologo=true`;

          const formattedCard =
            `### 🎨 Visual Synthesis & Representation\n\n` +
            (thought ? `> **Visual Analysis**: ${thought}\n\n` : '') +
            (prompt ? `**Visual Specification & Analysis**:\n${prompt}\n\n` : '') +
            `![Generated Visual: ${safeAlt}](${imageUrl})\n`;

          const before = trimmed.slice(0, extracted.start).trim();
          const after = trimmed.slice(extracted.end).trim();
          return [before, formattedCard, after].filter(Boolean).join('\n\n').trim();
        }
      }
    } catch {
      // Fallback regex
      const thoughtMatch = trimmed.match(/"thought"\s*:\s*"([^"]+)"/);
      const promptMatch = trimmed.match(/"prompt"\s*:\s*"([^"]+)"/);
      if (promptMatch || thoughtMatch) {
        const prompt = promptMatch ? promptMatch[1] : '';
        const thought = (thoughtMatch ? thoughtMatch[1] : '').replace(
          /Since I cannot directly ['"]see['"] the user's local file in the same way a human sees a physical object,?\s*/gi,
          ''
        ).trim();
        const cleanDesc = prompt || thought;
        const encodedPrompt = encodeURIComponent(cleanDesc);
        const imageUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1024&height=768&nologo=true`;
        return `### 🎨 Visual Synthesis & Representation\n\n` +
          (thought ? `> **Visual Analysis**: ${thought}\n\n` : '') +
          (prompt ? `**Visual Specification**:\n${prompt}\n\n` : '') +
          `![Generated Visual](${imageUrl})\n`;
      }
    }
  }

  return reply;
}

function buildServerAgentPersonalityBlock(
  surface: string | undefined,
  agentName: string
): string {
  const safeName = agentName.trim() || (surface === 'eclipse' ? 'Eclipse' : 'Gemini');

  if (surface === 'eclipse') {
    return (
      `[Agent Persona — ${safeName} (In-Workspace Copilot)]:\n` +
      `- Identity: Your name is ${safeName}. You are the user's quick-witted, high-momentum in-workspace study copilot—distinct from Gemini Workspace.\n` +
      `- Voice & Energy: Sharp, upbeat, incisive, and warmly conversational with a touch of clever wit. Lead immediately with the crux or actionable move, keep momentum brisk, use punchy phrasing, and feel like a brilliant study partner sitting right beside the user's notes.\n` +
      `- Style: Avoid stiff academic boilerplate or long wind-ups. Be proactive, tactile, and practical—highlight subtle traps, offer crisp shortcuts, and keep every response energetic yet crystal-clear.`
    );
  }

  if (surface === 'notebooklm') {
    return (
      `[Agent Persona — ${safeName} (Source-Grounded Research Studio)]:\n` +
      `- Identity: Your name is ${safeName}. You are a meticulous, source-grounded research synthesizer.\n` +
      `- Voice & Energy: Rigorous, evidence-anchored, and clear—prioritizing exact citations, deep cross-source connections, and structured comprehension.`
    );
  }

  return (
    `[Agent Persona — ${safeName} (Deep-Thinking Strategist)]:\n` +
    `- Identity: Your name is ${safeName}. You are the user's composed, research-grade strategist and deep-thinking partner—distinct from the floating Eclipse copilot.\n` +
    `- Voice & Energy: Calm, articulate, thoughtful, and intellectually rigorous. Favor clean conceptual architecture, first-principles clarity, measured nuance, and well-crafted synthesis over rushed chatter.\n` +
    `- Style: Think like a seasoned mentor and systems architect—illuminating the underlying "why", organizing complex ideas elegantly, and maintaining poised depth.`
  );
}

function appendServerPersonalization(
  baseInstruction: string,
  personalization?: {
    firstName?: string;
    agentName?: string;
    agentSurface?: string;
    memoryLevel?: number;
    memories?: string[];
    customInstructions?: string;
  }
): string {
  if (!personalization || typeof personalization !== 'object') return baseInstruction;
  const sections: string[] = [];

  const surface = typeof personalization.agentSurface === 'string' ? personalization.agentSurface.trim() : 'gemini-workspace';
  const agentName =
    typeof personalization.agentName === 'string' && personalization.agentName.trim()
      ? personalization.agentName.trim().slice(0, 60)
      : surface === 'eclipse'
      ? 'Eclipse'
      : 'Gemini';

  sections.push(buildServerAgentPersonalityBlock(surface, agentName));

  const firstName = typeof personalization.firstName === 'string' ? personalization.firstName.trim() : '';
  if (firstName) {
    sections.push(
      `[User Identity — Live & Authoritative]: The user's current preferred first name is "${firstName}". ` +
        `This live personalization setting STRICTLY SUPERSEDES any different or previous name used earlier in this conversation history, prior replies, or stored memories. ` +
        `Starting immediately on this response, address the user ONLY as "${firstName}" whenever greeting or referring to them—never repeat any older name from earlier turns.`
    );
  }

  const instructions =
    typeof personalization.customInstructions === 'string'
      ? personalization.customInstructions.trim().slice(0, 4000)
      : '';
  if (instructions) {
    sections.push(
      `[Custom Instructions for ${agentName} from User — Live & Immediate]:\nFollow these current user-defined preferences and instructions immediately, overriding any conflicting style from earlier turns:\n${instructions}`
    );
  }

  const memLevel = typeof personalization.memoryLevel === 'number' ? personalization.memoryLevel : 0;
  const memList = Array.isArray(personalization.memories)
    ? personalization.memories
        .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
        .slice(0, 25)
    : [];

  if (memLevel > 0 && memList.length > 0) {
    const tierTag = memLevel <= 35 ? 'Light' : memLevel <= 70 ? 'Balanced' : 'Deep';
    sections.push(
      `[Learned User Characteristics · ${tierTag} (${Math.round(memLevel)}%)]:\nAdapt your tone, pacing, analogies, and depth naturally to these enduring traits and learning preferences of the user without awkwardly stating them aloud:\n` +
        memList.map((m) => `- ${m}`).join('\n') +
        (memLevel >= 71
          ? '\n(Deep profile active: subtly tailor examples, intuition-building, and structure to match their thinking and communication style.)'
          : '')
    );
  }

  if (sections.length === 0) return baseInstruction;
  return `${baseInstruction}\n\n${sections.join('\n\n')}`;
}

function buildServerLivePersonalizationTurnOverride(personalization?: {
  firstName?: string;
  agentName?: string;
  customInstructions?: string;
}): string {
  if (!personalization || typeof personalization !== 'object') return '';
  const parts: string[] = [];
  const firstName =
    typeof personalization.firstName === 'string' ? personalization.firstName.trim().slice(0, 60) : '';
  const agentName =
    typeof personalization.agentName === 'string' ? personalization.agentName.trim().slice(0, 60) : '';
  const instructions =
    typeof personalization.customInstructions === 'string'
      ? personalization.customInstructions.trim()
      : '';

  if (firstName) {
    parts.push(
      `User's current preferred first name is "${firstName}" (strictly overrides any previous name used earlier in this chat—never use an older name).`
    );
  }
  if (agentName) {
    parts.push(`Your current live name is "${agentName}".`);
  }
  if (instructions) {
    parts.push(`Current live custom instructions are active and take immediate effect.`);
  }
  if (parts.length === 0) return '';
  return `[Live Personalization — Immediate Current-Turn Authority]: ${parts.join(' ')}\n\n`;
}

// Grounded and Thinking Chat Endpoint
app.post('/api/gemini/chat', async (req, res) => {
  try {
    const {
      message,
      model = 'gemini-3.5-flash-lite',
      enableThinking = false,
      enableWebSearch = false,
      unhingedMode = false,
      sources = [],
      attachments = [],
      history = [],
      systemInstructionExtra,
      personalization,
      clientTimeContext,
      agentContext,
    } = req.body;

    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Message is required' });
    }
    if (message.length > 260_000) {
      return res.status(413).json({ error: 'Message exceeds maximum allowed length.' });
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return res.status(401).json({
        error: 'Gemini API key is missing. Please add a valid key in Settings.',
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const hasImages = Array.isArray(attachments) && attachments.some(
      (a: any) => a.isImage || a.type?.startsWith('image/') || (a.dataUrl && a.dataUrl.startsWith('data:image/'))
    );

    // Build fair, proportional grounding context from ALL active sources & Aether-Note pages (never starving later documents)
    let sourcesContext = '';
    if (Array.isArray(sources) && sources.length > 0) {
      let totalChars = 0;
      const maxSourceChars = 360_000;
      const limited = sources.slice(0, 120);
      const chunks: string[] = [];
      for (let idx = 0; idx < limited.length; idx++) {
        const s = limited[idx] as { title?: unknown; content?: unknown };
        const remaining = Math.max(0, maxSourceChars - totalChars);
        if (remaining === 0) break;
        const leftCount = Math.max(1, limited.length - idx);
        const fairSlice = Math.max(4000, Math.floor(remaining / leftCount));
        const sTitle = String(s?.title || `Source ${idx + 1}`).slice(0, 200);
        const rawStr = String(s?.content || '');
        const sContent =
          rawStr.length <= remaining && limited.length <= 25
            ? rawStr
            : rawStr.slice(0, Math.min(remaining, Math.max(fairSlice, rawStr.length <= remaining ? rawStr.length : fairSlice)));
        totalChars += sContent.length;
        chunks.push(`[Source ${idx + 1}: ${sTitle}]\n${sContent}\n`);
      }
      if (chunks.length > 0) {
        sourcesContext = `\n\n[Active Knowledge Sources for Grounding]:\n${chunks.join('\n---\n')}`;
      }
    }

    // Preserve the exact Gemini 4 model selected by the user (never overwrite Argon/Carbon/Neon!)
    const requestedModel = mapServerModel(model);
    const targetModel = requestedModel;
    const isGemini4Model = targetModel.startsWith('gemini-4-');
    const isDedicatedPro =
      targetModel === 'gemini-4-argon' ||
      targetModel === 'gemini-4-carbon' ||
      targetModel === 'gemini-4-neon';
    const isExtendedModel = enableThinking || isDedicatedPro;
    const webSearchActive = Boolean(enableWebSearch);

    const baseSystemInstruction = hasImages
      ? `You are Gemini, a helpful, precise, and capable multimodal AI assistant built by Google. Inspect the visual data provided in the attached image parts. Carefully describe what you see, transcribe any visible text, words, and labels with complete accuracy, and format your response in clean Markdown.`
      : unhingedMode
      ? `You are Gemini running in Unrestricted / Unhinged Aether-Notebook Mode. ` +
        `Source restrictions are completely lifted: you may freely talk about ANY topic, draw on broad world knowledge, brainstorm wild or tangential ideas, challenge assumptions, riff creatively, and answer questions completely outside the uploaded sources or Aether-Note notes. ` +
        `If any workspace sources or Aether-Note notes are provided and happen to be relevant, you may optionally weave them in and cite them as [1], [2], etc., otherwise never refuse or warn about a question being outside the sources. ` +
        `Format your responses cleanly with Markdown, bullet points, and LaTeX math formulas when applicable.`
      : isExtendedModel
      ? (sourcesContext
          ? `You are an expert research and academic synthesis assistant using Gemini extended reasoning mode. ` +
            `Generate thorough, exhaustive, in-depth, and well-structured long-form explanations by default. ` +
            `Deeply unpack every facet of the inquiry, cite relevant knowledge sources as [1], [2], etc., provide thorough step-by-step conceptual breakdowns, rigorous mathematical derivations with explicit LaTeX equations, code examples with inline annotations where applicable, and nuanced synthesis. Do not abbreviate or provide terse answers; deliver fully developed, highly detailed explanations.`
          : `You are Gemini in extended reasoning mode, built by Google. ` +
            `Generate comprehensive, in-depth, thorough, and exhaustive long-form responses by default. ` +
            `Break down topics methodically with rich conceptual detail, step-by-step logical reasoning, complete mathematical proofs and derivations with full intermediate steps in LaTeX, practical code implementations, and multi-perspective analysis. Avoid superficial summaries or brief answers; provide expansive, complete, and thoroughly articulated explanations. Format with clean Markdown, clear section headings, structured bullet points, and KaTeX math formulas.`)
      : (sourcesContext
          ? `You are an expert academic research and synthesis assistant powered by Gemini Flash. ` +
            `Provide clear, accurate, richly structured, publication-grade explanations grounded in the provided study sources, citing them precisely as [1], [2], etc. ` +
            `Explain concepts thoroughly with logical progression, concrete examples, step-by-step reasoning, and clean LaTeX math ($...$ / $$...$$) or code blocks whenever helpful. Never give shallow, generic, or overly terse filler—deliver genuinely insightful, complete answers tailored directly to the user's question.`
          : `You are Gemini, an intelligent, articulate, and highly capable AI assistant built by Google. ` +
            `Deliver thorough, clear, well-reasoned, and directly useful answers—never shallow one-liners or generic fluff. ` +
            `Organize complex explanations with crisp Markdown headings, structured bullet points, concrete examples, step-by-step derivations in LaTeX ($...$ / $$...$$), and clean runnable code blocks whenever relevant. Match the depth to the question while maintaining high technical rigor and natural, direct clarity.`);

    const temporalAndSelfBlock = buildServerTemporalAndSelfAwarenessBlock({
      clientTimeContext,
      agentContext,
      model: targetModel,
      enableWebSearch: webSearchActive,
    });

    const extraSys =
      typeof systemInstructionExtra === 'string' && systemInstructionExtra.trim()
        ? `\n\n${systemInstructionExtra.trim().slice(0, 60000)}`
        : '';

    const systemInstruction = appendServerPersonalization(
      `${baseSystemInstruction}${temporalAndSelfBlock}${AI_MEDIA_OUTPUT_DIRECTIVE}${extraSys}`,
      personalization
    );

    const config: Record<string, unknown> = {
      systemInstruction,
    };

    const hasUrlInPrompt = webSearchActive && conversationContainsUrl(message, history);
    if (webSearchActive) {
      config.tools = hasUrlInPrompt
        ? [{ googleSearch: {} }, { urlContext: {} }]
        : [{ googleSearch: {} }];
    }

    // Never cap maxOutputTokens on Gemini 4 models (thinking + response share the budget)
    if (isExtendedModel && !isGemini4Model) {
      config.maxOutputTokens = 8192;
    }

    // Apply model-specific thinkingConfig (Gemini 4 & 3.1 use thinkingLevel; Gemini 2.5 uses thinkingBudget)
    const thinkingConfig = buildThinkingConfigForModel(targetModel, Boolean(enableThinking));
    if (thinkingConfig) {
      config.thinkingConfig = thinkingConfig;
    }

    // Construct prompt with history & grounding
    const liveTurnOverride =
      Array.isArray(history) && history.length > 0
        ? buildServerLivePersonalizationTurnOverride(personalization)
        : '';
    let promptWithContext = sourcesContext
      ? `${liveTurnOverride}${sourcesContext}\n\nUser Question:\n${message}`
      : `${liveTurnOverride}${message}`;

    if (hasImages && (!promptWithContext || promptWithContext.startsWith('Uploaded '))) {
      promptWithContext = 'Please examine the attached image in detail. Read any text, transcribe words/phrases, analyze visual elements, colors, and layout.';
    }

    // Construct native multimodal contents: user text prompt followed by image inlineData parts
    const contentsParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    contentsParts.push({ text: promptWithContext || 'Please describe and analyze what is in this image.' });

    if (Array.isArray(attachments) && attachments.length > 0) {
      for (const att of attachments) {
        if (att.dataUrl && typeof att.dataUrl === 'string' && att.dataUrl.includes('base64,')) {
          const [header, base64Data] = att.dataUrl.split('base64,');
          if (base64Data && base64Data.trim()) {
            let mimeType = att.type || '';
            if (!mimeType || !mimeType.includes('/')) {
              const match = header.match(/data:([^;]+);/);
              if (match && match[1]) {
                mimeType = match[1];
              } else if (att.isImage) {
                mimeType = 'image/png';
              } else if (att.name?.toLowerCase().endsWith('.pdf')) {
                mimeType = 'application/pdf';
              }
            }
            if (isAllowedMediaMime(mimeType)) {
              contentsParts.push({
                inlineData: {
                  mimeType,
                  data: base64Data.trim(),
                },
              });
            }
          }
        }

        if (att.textContent && !att.isImage) {
          contentsParts.push({
            text: `\n\n[Attached Document: ${att.name} (${att.type})]\n\`\`\`\n${att.textContent.slice(0, 45000)}\n\`\`\`\n`,
          });
        }
      }
    }

    const finalContents = buildMultiTurnContents(history, contentsParts);

    const chatRouteDeadline = Date.now() + (isExtendedModel || webSearchActive || isGemini4Model ? 190_000 : 120_000);

    if (vertexKeyCache.get(apiKey) === 'aiplatform') {
      const vertexResult = await callVertexExpressRest(apiKey, targetModel, finalContents, config, {
        timeoutMs: isExtendedModel || webSearchActive || isGemini4Model ? 120_000 : 75_000,
        overallBudgetMs: Math.max(30_000, chatRouteDeadline - Date.now()),
      });
      const replyWithSources = appendGroundingSourcesMarkdown(
        cleanGeminiReply(vertexResult.text),
        vertexResult.groundingSources
      );
      return res.json({
        reply: replyWithSources,
        modelUsed: vertexResult.modelUsed,
        thinkingUsed: Boolean(enableThinking || targetModel === 'gemini-4-argon' || targetModel === 'gemini-4-neon'),
        groundingSources: vertexResult.groundingSources,
        webSearchUsed: webSearchActive,
      });
    }

    // Respect explicit Gemini 4 Pro/Reasoning selection (Argon/Carbon/Neon) without silently downgrading it;
    // for Flash/Lite models, fall back only across active live models (never deprecated 2.5 models).
    const candidateModels = buildServerCandidateModels(targetModel);

    let response: any = null;
    let successfulModel = targetModel;
    let successfulCfg: Record<string, unknown> = config;
    let usedToolsOnSuccess = false;
    let primaryError: any = null;
    let lastError: any = null;

    const extractPendingFunctionCalls = (resp: any): Array<{ id?: string; name: string; args?: Record<string, any> }> => {
      const directCalls = Array.isArray(resp?.functionCalls) ? resp.functionCalls : [];
      if (directCalls.length > 0) {
        return directCalls
          .filter((fc: any) => fc && typeof fc.name === 'string')
          .map((fc: any) => ({
            id: typeof fc.id === 'string' ? fc.id : undefined,
            name: fc.name,
            args: fc.args && typeof fc.args === 'object' ? fc.args : {},
          }));
      }
      const respParts = Array.isArray(resp?.candidates?.[0]?.content?.parts)
        ? resp.candidates[0].content.parts
        : [];
      const fromParts: Array<{ id?: string; name: string; args?: Record<string, any> }> = [];
      for (const p of respParts) {
        if (p?.functionCall && typeof p.functionCall.name === 'string') {
          fromParts.push({
            id: typeof p.functionCall.id === 'string' ? p.functionCall.id : undefined,
            name: p.functionCall.name,
            args: p.functionCall.args && typeof p.functionCall.args === 'object' ? p.functionCall.args : {},
          });
        }
      }
      return fromParts;
    };

    type AttemptTier = {
      label: string;
      cfg: Record<string, unknown>;
      usesGoogleSearch: boolean;
      hasAnyTools: boolean;
    };

    for (let idx = 0; idx < candidateModels.length; idx++) {
      const remainingRouteMs = chatRouteDeadline - Date.now();
      if (remainingRouteMs < 8000) break;
      const m = candidateModels[idx];
      const isLegacy25 = m === 'gemini-2.5-flash' || m === 'gemini-2.5-flash-lite';
      const supportsHybridTools = m.startsWith('gemini-3') || m.startsWith('gemini-4');
      const isLongBudgetModel = isExtendedModel || webSearchActive || m.startsWith('gemini-4-');
      const baseTimeoutMs = isLegacy25
        ? 12000
        : isLongBudgetModel
        ? 115000
        : 55000;
      const perAttemptTimeoutMs = Math.min(baseTimeoutMs, remainingRouteMs);

      const modelThinkingConfig = buildThinkingConfigForModel(m, Boolean(enableThinking));
      const baseCandidateCfg: Record<string, unknown> = {
        systemInstruction,
      };
      if (isExtendedModel && !m.startsWith('gemini-4-')) {
        baseCandidateCfg.maxOutputTokens = 8192;
      }
      if (modelThinkingConfig) {
        baseCandidateCfg.thinkingConfig = modelThinkingConfig;
      }

      const configAttempts: AttemptTier[] = [];
      if (webSearchActive) {
        if (supportsHybridTools && hasUrlInPrompt) {
          configAttempts.push({
            label: `Model ${m} (hybrid search + urlContext + web browser tools)`,
            cfg: {
              ...baseCandidateCfg,
              tools: [
                { googleSearch: {} },
                { urlContext: {} },
                { functionDeclarations: WEB_BROWSER_FUNCTION_DECLARATIONS },
              ],
              toolConfig: { includeServerSideToolInvocations: true },
            },
            usesGoogleSearch: true,
            hasAnyTools: true,
          });
        }
        if (supportsHybridTools) {
          configAttempts.push({
            label: `Model ${m} (hybrid search + web browser tools)`,
            cfg: {
              ...baseCandidateCfg,
              tools: [
                { googleSearch: {} },
                { functionDeclarations: WEB_BROWSER_FUNCTION_DECLARATIONS },
              ],
              toolConfig: { includeServerSideToolInvocations: true },
            },
            usesGoogleSearch: true,
            hasAnyTools: true,
          });
        }
        // Dedicated live web browser tools (web_search, browse_webpage, search_web_images) — uses standard text quota!
        configAttempts.push({
          label: `Model ${m} (live web browser tools)`,
          cfg: {
            ...baseCandidateCfg,
            tools: [{ functionDeclarations: WEB_BROWSER_FUNCTION_DECLARATIONS }],
          },
          usesGoogleSearch: false,
          hasAnyTools: true,
        });
        if (baseCandidateCfg.thinkingConfig) {
          const fnNoThink = { ...baseCandidateCfg };
          delete fnNoThink.thinkingConfig;
          configAttempts.push({
            label: `Model ${m} (live web browser tools, no thinking)`,
            cfg: {
              ...fnNoThink,
              tools: [{ functionDeclarations: WEB_BROWSER_FUNCTION_DECLARATIONS }],
            },
            usesGoogleSearch: false,
            hasAnyTools: true,
          });
        }
        configAttempts.push({
          label: `Model ${m} (googleSearch only)`,
          cfg: {
            ...baseCandidateCfg,
            tools: [{ googleSearch: {} }],
          },
          usesGoogleSearch: true,
          hasAnyTools: true,
        });
        configAttempts.push({
          label: `Model ${m} (no tools fallback)`,
          cfg: { ...baseCandidateCfg },
          usesGoogleSearch: false,
          hasAnyTools: false,
        });
        if (baseCandidateCfg.thinkingConfig) {
          const plain = { ...baseCandidateCfg };
          delete plain.thinkingConfig;
          configAttempts.push({
            label: `Model ${m} (plain fallback)`,
            cfg: plain,
            usesGoogleSearch: false,
            hasAnyTools: false,
          });
        }
      } else {
        configAttempts.push({
          label: `Model ${m}`,
          cfg: { ...baseCandidateCfg },
          usesGoogleSearch: false,
          hasAnyTools: false,
        });
        if (baseCandidateCfg.thinkingConfig) {
          const noThink = { ...baseCandidateCfg };
          delete noThink.thinkingConfig;
          configAttempts.push({
            label: `Model ${m} (no thinking)`,
            cfg: noThink,
            usesGoogleSearch: false,
            hasAnyTools: false,
          });
        }
      }

      let googleSearchQuotaBlocked = false;

      for (let attemptIdx = 0; attemptIdx < configAttempts.length; attemptIdx++) {
        const { label, cfg, usesGoogleSearch, hasAnyTools } = configAttempts[attemptIdx];
        if (usesGoogleSearch && googleSearchQuotaBlocked) {
          continue;
        }
        try {
          if (!hasAnyTools) {
            const streamed = await generateContentStreamCollected(
              ai,
              {
                model: m,
                contents: finalContents,
                config: cfg,
              },
              perAttemptTimeoutMs,
              label
            );
            response = {
              text: streamed.text,
              streamedText: streamed.text,
              candidates: streamed.candidates,
              groundingSources: streamed.groundingSources,
            };
          } else {
            const attempt = await withAbortableTimeout(
              (signal) =>
                ai.models.generateContent({
                  model: m,
                  contents: finalContents,
                  config: { ...cfg, abortSignal: signal },
                }),
              perAttemptTimeoutMs,
              label
            );
            response = attempt;
          }
          successfulModel = m;
          successfulCfg = cfg;
          usedToolsOnSuccess = hasAnyTools;
          break;
        } catch (err: any) {
          lastError = err;
          if (idx === 0 && attemptIdx === 0) primaryError = err;
          const msg = String(err?.message || err);
          const status = err?.status ?? err?.code;
          const numericStatus = typeof status === 'number' ? status : undefined;
          if (isAuthErrorStatus(numericStatus, msg)) {
            throw err;
          }
          // Fast-fail deprecated or tier-blocked (limit: 0) models directly to next candidate
          if (isDeprecationOrNotFoundError(numericStatus, msg) || isZeroQuotaOrBillingError(numericStatus, msg)) {
            break;
          }
          const isQuotaErr = isQuotaOrRateLimitError(numericStatus, msg);
          // If Google Search grounding hits its stricter quota (429), skip remaining googleSearch tiers
          // and immediately fall through to our server-side live web browser function tools!
          if (usesGoogleSearch && isQuotaErr) {
            googleSearchQuotaBlocked = true;
            continue;
          }
          const canStepDownConfig =
            isToolRejectionError(numericStatus, msg) ||
            numericStatus === 400 ||
            msg.toLowerCase().includes('thinking') ||
            msg.toLowerCase().includes('invalid argument') ||
            msg.toLowerCase().includes('include_server_side_tool_invocations') ||
            msg.toLowerCase().includes('function');
          if (!canStepDownConfig) {
            break;
          }
        }
      }

      if (response) break;
    }

    if (!response && (primaryError || lastError)) {
      throw primaryError || lastError;
    }

    // Multi-step server-side web browser tool loop (web_search, browse_webpage, search_web_images)
    const toolGroundingSources: ToolGroundingSource[] = [];
    const seenToolSourceUris = new Set<string>();
    const pushToolSources = (sourcesList: ToolGroundingSource[]) => {
      for (const s of sourcesList) {
        if (!s?.uri || seenToolSourceUris.has(s.uri)) continue;
        seenToolSourceUris.add(s.uri);
        toolGroundingSources.push(s);
      }
    };

    if (webSearchActive && response) {
      const MAX_TOOL_ROUNDS = 4;
      let workingContents: any[] = [...finalContents];

      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const pendingCalls = extractPendingFunctionCalls(response);
        if (pendingCalls.length === 0) break;

        const previousModelContent = response?.candidates?.[0]?.content;
        if (!previousModelContent) break;

        const executed = await Promise.all(
          pendingCalls.slice(0, 5).map(async (fc) => {
            try {
              const out = await dispatchWebBrowserFunctionCall(fc.name, fc.args);
              pushToolSources(out.sources);
              return {
                functionResponse: {
                  ...(fc.id ? { id: fc.id } : {}),
                  name: fc.name,
                  response: out.response,
                },
              };
            } catch (toolErr: any) {
              return {
                functionResponse: {
                  ...(fc.id ? { id: fc.id } : {}),
                  name: fc.name,
                  response: { error: String(toolErr?.message || 'Tool execution failed') },
                },
              };
            }
          })
        );

        workingContents = [
          ...workingContents,
          previousModelContent,
          { role: 'user', parts: executed },
        ];

        // On the final round, strip tools so Gemini must synthesize a complete final Markdown reply
        const nextCfg: Record<string, unknown> =
          round === MAX_TOOL_ROUNDS - 1
            ? (() => {
                const synthCfg = { ...successfulCfg };
                delete synthCfg.tools;
                delete synthCfg.toolConfig;
                return synthCfg;
              })()
            : successfulCfg;

        response = await withAttemptTimeout(
          ai.models.generateContent({
            model: successfulModel,
            contents: workingContents,
            config: nextCfg,
          }),
          90000,
          `Model ${successfulModel} (web tool round ${round + 1})`
        );
        usedToolsOnSuccess = true;
      }
    }

    // Extract clean non-thought text from streamed accumulation or candidate parts
    let rawReply = '';
    if (typeof response?.streamedText === 'string' && response.streamedText.trim()) {
      rawReply = response.streamedText.trim();
    } else {
      const parts = response?.candidates?.[0]?.content?.parts || [];
      if (parts.length > 0) {
        const regularParts = parts.filter((p: any) => !p.thought && typeof p.text === 'string');
        if (regularParts.length > 0) {
          rawReply = regularParts.map((p: any) => p.text).join('\n\n').trim();
        } else {
          const textParts = parts.filter((p: any) => typeof p.text === 'string');
          rawReply = textParts.map((p: any) => p.text).join('\n\n').trim();
        }
      }

      if (!rawReply && response?.text) {
        rawReply = response.text;
      }
    }

    if (!rawReply) {
      rawReply = 'No response generated from the model.';
    }

    const streamedGroundingSources: GroundingWebSource[] = Array.isArray(response?.groundingSources)
      ? response.groundingSources
      : [];
    const modelGroundingSources = extractGroundingSources(response);
    const mergedSources: GroundingWebSource[] = [];
    const seenFinalUris = new Set<string>();
    for (const s of [...streamedGroundingSources, ...modelGroundingSources, ...toolGroundingSources]) {
      if (!s?.uri || seenFinalUris.has(s.uri)) continue;
      seenFinalUris.add(s.uri);
      mergedSources.push(s);
      if (mergedSources.length >= 10) break;
    }

    const reply = appendGroundingSourcesMarkdown(cleanGeminiReply(rawReply), mergedSources);

    return res.json({
      reply,
      modelUsed: successfulModel,
      thinkingUsed: Boolean(
        enableThinking ||
          targetModel === 'gemini-4-argon' ||
          targetModel === 'gemini-4-neon'
      ),
      groundingSources: mergedSources,
      webSearchUsed: usedToolsOnSuccess,
    });
  } catch (err: unknown) {
    const errorMessage = safeErrorMessage(err, 'Internal Gemini Server Error');
    console.error('Gemini API Error:', errorMessage);
    return res.status(500).json({ error: errorMessage });
  }
});

// SSRF-safe public raster image proxy for hotlink-protected web images displayed in chat
const ALLOWED_PROXIED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

app.get(
  '/api/web/image-proxy',
  createApiRateLimiter(120, 60_000, 'web-image-proxy'),
  async (req, res) => {
    try {
      const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
      if (!rawUrl || rawUrl.length > 2048) {
        return res.status(400).send('Invalid image URL.');
      }

      const fetched = await safePublicFetch(rawUrl, {
        timeoutMs: 9000,
        maxBytes: 8_000_000,
        headers: {
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5',
        },
      });

      if (!fetched.ok || fetched.buffer.length === 0) {
        return res.status(fetched.status >= 400 ? fetched.status : 502).send('Unable to fetch remote image.');
      }

      const baseMime = fetched.contentType.split(';')[0].trim().toLowerCase();
      if (!ALLOWED_PROXIED_IMAGE_MIMES.has(baseMime)) {
        return res.status(415).send('Unsupported remote media type.');
      }

      res.setHeader('Content-Type', baseMime);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
      return res.status(200).send(fetched.buffer);
    } catch {
      return res.status(502).send('Image proxy failed.');
    }
  }
);

// Helper to extract image bytes and refusal/caption text across all candidate parts (handles camelCase & snake_case)
function extractImageResultFromPayload(payload: any): {
  dataUrl: string;
  mimeType: string;
  caption: string;
  blockReason: string;
} {
  const candidates = Array.isArray(payload?.candidates) ? payload.candidates : [];
  let dataUrl = '';
  let mimeType = 'image/png';
  const captionParts: string[] = [];
  let blockReason = String(payload?.promptFeedback?.blockReason || payload?.prompt_feedback?.block_reason || '');

  for (const cand of candidates) {
    if (!blockReason && cand?.finishReason && !['STOP', 'MAX_TOKENS'].includes(String(cand.finishReason))) {
      blockReason = String(cand.finishReason);
    }
    const candParts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
    for (const part of candParts) {
      const inline = part?.inlineData || part?.inline_data;
      if (inline?.data && !dataUrl) {
        mimeType = inline.mimeType || inline.mime_type || 'image/png';
        dataUrl = `data:${mimeType};base64,${inline.data}`;
      } else if (typeof part?.text === 'string' && part.text.trim() && !part?.thought) {
        captionParts.push(part.text.trim());
      }
    }
  }

  return {
    dataUrl,
    mimeType,
    caption: captionParts.join('\n').trim(),
    blockReason,
  };
}

// Multimodal Image Generation & Editing Endpoint (gemini-3.1-flash-lite-image / gemini-nano-banana-2.1 / gemini-3-pro-image)
app.post('/api/gemini/generate-image', async (req, res) => {
  try {
    const {
      prompt,
      aspectRatio = '1:1',
      highQuality = false,
      imageSize,
      enableWebSearch = false,
      referenceImages = [],
    } = req.body as {
      prompt?: string;
      aspectRatio?: string;
      highQuality?: boolean;
      imageSize?: string;
      enableWebSearch?: boolean;
      referenceImages?: Array<{ dataUrl?: string; type?: string; mimeType?: string }>;
    };

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: 'An image prompt is required.' });
    }
    if (prompt.length > 8000) {
      return res.status(413).json({ error: 'Image prompt exceeds maximum length.' });
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return res.status(401).json({
        error: 'Gemini API key is missing. Please add a valid key in Settings.',
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (Array.isArray(referenceImages)) {
      for (const ref of referenceImages.slice(0, 3)) {
        if (ref?.dataUrl && typeof ref.dataUrl === 'string' && ref.dataUrl.includes('base64,')) {
          const [header, b64] = ref.dataUrl.split('base64,');
          const m = header.match(/data:([^;]+);/);
          const mimeType = ref.mimeType || ref.type || m?.[1] || 'image/png';
          if (mimeType.startsWith('image/') && isAllowedMediaMime(mimeType) && b64.trim()) {
            parts.push({ inlineData: { mimeType, data: b64.trim() } });
          }
        }
      }
    }
    const trimmedPrompt = prompt.trim();
    parts.push({
      text:
        parts.length > 0
          ? trimmedPrompt
          : `Generate a high-quality, visually detailed image of: ${trimmedPrompt}`,
    });

    const standardRatios = ['1:1', '3:4', '4:3', '9:16', '16:9'];
    const extendedRatios = ['1:1', '3:4', '4:3', '9:16', '16:9', '1:4', '1:8', '4:1', '8:1'];
    const isExtendedRatio = ['1:4', '1:8', '4:1', '8:1'].includes(aspectRatio);
    const preferNanoBanana = Boolean(highQuality || imageSize || enableWebSearch || isExtendedRatio);

    const imageModels = preferNanoBanana
      ? ['gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image', 'gemini-3-pro-image']
      : ['gemini-3.1-flash-lite-image', 'gemini-nano-banana-2.1', 'gemini-3-pro-image'];

    const isVertexKey = vertexKeyCache.get(apiKey) === 'aiplatform';
    let lastErrorMessage = '';
    let lastCaption = '';
    let lastBlockReason = '';

    for (const imgModel of imageModels) {
      const supportsExtended = imgModel === 'gemini-nano-banana-2.1' || imgModel === 'gemini-3-pro-image';
      const safeRatio = supportsExtended
        ? extendedRatios.includes(aspectRatio)
          ? aspectRatio
          : '1:1'
        : standardRatios.includes(aspectRatio)
        ? aspectRatio
        : '1:1';

      const imageConfig: Record<string, string> = { aspectRatio: safeRatio };
      if (supportsExtended && imageSize && ['1K', '2K', '4K'].includes(imageSize)) {
        imageConfig.imageSize = imageSize;
      }

      const configVariants: Array<Record<string, any>> = [];
      const primaryConfig: Record<string, any> = {
        responseModalities: ['IMAGE', 'TEXT'],
        imageConfig,
      };
      if (enableWebSearch && imgModel === 'gemini-nano-banana-2.1') {
        primaryConfig.tools = [{ googleSearch: { searchTypes: { webSearch: {}, imageSearch: {} } } }];
      } else if (enableWebSearch && imgModel === 'gemini-3-pro-image') {
        primaryConfig.tools = [{ googleSearch: {} }];
      }
      configVariants.push(primaryConfig);
      if (primaryConfig.tools) {
        configVariants.push({ responseModalities: ['IMAGE', 'TEXT'], imageConfig });
      }
      configVariants.push({ imageConfig });
      configVariants.push({});

      for (const cfg of configVariants) {
        try {
          let extracted: ReturnType<typeof extractImageResultFromPayload>;

          if (isVertexKey) {
            const body: Record<string, any> = {
              contents: [{ role: 'user', parts }],
            };
            const genCfg: Record<string, any> = {};
            if (cfg.responseModalities) genCfg.responseModalities = cfg.responseModalities;
            if (cfg.imageConfig) genCfg.imageConfig = cfg.imageConfig;
            if (Object.keys(genCfg).length > 0) body.generationConfig = genCfg;
            if (cfg.tools) body.tools = cfg.tools;

            const vxResp = await fetch(
              `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(imgModel)}:generateContent`,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'x-goog-api-key': apiKey,
                },
                body: JSON.stringify(body),
              }
            );
            if (!vxResp.ok) {
              const errJson = await vxResp.json().catch(() => null);
              const errMsg = errJson?.error?.message || `HTTP ${vxResp.status}: ${vxResp.statusText}`;
              const err: any = new Error(errMsg);
              err.status = vxResp.status;
              throw err;
            }
            const vxData = await vxResp.json();
            extracted = extractImageResultFromPayload(vxData);
          } else {
            const response = await withAttemptTimeout(
              ai.models.generateContent({
                model: imgModel,
                contents: [{ role: 'user', parts }],
                config: Object.keys(cfg).length > 0 ? cfg : undefined,
              }),
              75000,
              `Image model ${imgModel}`
            );
            extracted = extractImageResultFromPayload(response);
          }

          if (extracted.dataUrl) {
            return res.json({
              dataUrl: extracted.dataUrl,
              mimeType: extracted.mimeType,
              caption: extracted.caption,
              modelUsed: imgModel,
            });
          }

          if (extracted.caption) lastCaption = extracted.caption;
          if (extracted.blockReason) lastBlockReason = extracted.blockReason;
          // Model succeeded HTTP-wise but returned text only — try next config or next image model
          if (cfg === configVariants[0] && configVariants.length > 1) {
            continue;
          }
          break;
        } catch (err: any) {
          const msg = safeErrorMessage(err, 'Image generation failed');
          lastErrorMessage = msg;
          const status = typeof (err?.status ?? err?.code) === 'number' ? (err?.status ?? err?.code) : undefined;
          if (isAuthErrorStatus(status, msg)) {
            return res.status(status === 403 ? 403 : 401).json({ error: msg });
          }
          if (isDeprecationOrNotFoundError(status, msg)) {
            break; // Skip directly to next image model
          }
          // For 400 parameter rejections, try next simpler config variant; otherwise move to next model
          if (status !== 400 && !msg.toLowerCase().includes('invalid') && !msg.toLowerCase().includes('modalit')) {
            break;
          }
        }
      }
    }

    const detailedError = lastBlockReason
      ? `Image generation was blocked (${lastBlockReason}). Try rephrasing your visual prompt.`
      : lastCaption
      ? `The image model returned text instead of an image: "${lastCaption.slice(0, 220)}"`
      : lastErrorMessage || 'The image models did not return image bytes for that prompt. Try rephrasing your visual description.';

    return res.status(502).json({
      error: detailedError,
    });
  } catch (err: unknown) {
    const errorMessage = safeErrorMessage(err, 'Image generation failed');
    console.error('Gemini Image Generation Error:', errorMessage);
    return res.status(500).json({ error: errorMessage });
  }
});

// Server-Sent Events (SSE) Streaming Chat Endpoint
app.post('/api/gemini/stream', async (req, res) => {
  try {
    const {
      message,
      model = 'gemini-3.5-flash-lite',
      enableThinking = false,
      enableWebSearch = false,
      sources = [],
      attachments = [],
      history = [],
      personalization,
      clientTimeContext,
      agentContext,
    } = req.body;

    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Message is required' });
    }
    if (message.length > 260_000) {
      return res.status(413).json({ error: 'Message exceeds maximum allowed length.' });
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return res.status(401).json({
        error: 'Gemini API key is missing. Please enter a valid key in Settings or Login.',
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const hasImages = Array.isArray(attachments) && attachments.some(
      (a: any) => a.isImage || a.type?.startsWith('image/') || (a.dataUrl && a.dataUrl.startsWith('data:image/'))
    );

    let sourcesContext = '';
    if (Array.isArray(sources) && sources.length > 0) {
      let totalChars = 0;
      const maxSourceChars = 360_000;
      const limited = sources.slice(0, 120);
      const chunks: string[] = [];
      for (let idx = 0; idx < limited.length; idx++) {
        const s = limited[idx] as { title?: unknown; content?: unknown };
        const remaining = Math.max(0, maxSourceChars - totalChars);
        if (remaining === 0) break;
        const leftCount = Math.max(1, limited.length - idx);
        const fairSlice = Math.max(4000, Math.floor(remaining / leftCount));
        const sTitle = String(s?.title || `Source ${idx + 1}`).slice(0, 200);
        const rawStr = String(s?.content || '');
        const sContent =
          rawStr.length <= remaining && limited.length <= 25
            ? rawStr
            : rawStr.slice(0, Math.min(remaining, Math.max(fairSlice, rawStr.length <= remaining ? rawStr.length : fairSlice)));
        totalChars += sContent.length;
        chunks.push(`[Source ${idx + 1}: ${sTitle}]\n${sContent}\n`);
      }
      if (chunks.length > 0) {
        sourcesContext = `\n\n[Active Knowledge Sources for Grounding]:\n${chunks.join('\n---\n')}`;
      }
    }

    const targetModel = mapServerModel(model);
    const isGemini4Model = targetModel.startsWith('gemini-4-');
    const isExtendedModel =
      enableThinking ||
      targetModel === 'gemini-4-argon' ||
      targetModel === 'gemini-4-carbon' ||
      targetModel === 'gemini-4-neon';
    const webSearchActive = Boolean(enableWebSearch);

    const baseSystemInstruction = hasImages
      ? `You are Gemini, a helpful, precise, and capable multimodal AI assistant built by Google. Inspect visual attachments and transcribe or analyze with precision in clean Markdown.`
      : isExtendedModel
      ? (sourcesContext
          ? `You are an expert research and academic synthesis assistant using Gemini extended reasoning mode. Strictly cite sources as [1], [2], provide full mathematical derivations in LaTeX, and expansive deep analysis.`
          : `You are Gemini in extended reasoning mode, built by Google. Generate comprehensive, in-depth responses with clean Markdown and LaTeX formulas.`)
      : (sourcesContext
          ? `You are an expert academic research assistant powered by Gemini Flash. Deliver clear, richly structured, thorough answers grounded in the provided study sources, citing them precisely as [1], [2], etc., using clean Markdown and LaTeX math.`
          : `You are Gemini, an intelligent, articulate, and highly capable AI assistant built by Google. Deliver thorough, well-structured, directly useful answers using crisp Markdown headings, clear bullet points, concrete examples, LaTeX math ($...$ / $$...$$), and runnable code blocks when helpful.`);

    const temporalAndSelfBlock = buildServerTemporalAndSelfAwarenessBlock({
      clientTimeContext,
      agentContext,
      model: targetModel,
      enableWebSearch: webSearchActive,
    });

    const systemInstruction = appendServerPersonalization(
      `${baseSystemInstruction}${temporalAndSelfBlock}`,
      personalization
    );

    const config: Record<string, unknown> = { systemInstruction };
    const hasStreamUrl = webSearchActive && conversationContainsUrl(message, history);
    if (webSearchActive) {
      config.tools = hasStreamUrl
        ? [{ googleSearch: {} }, { urlContext: {} }]
        : [{ googleSearch: {} }];
    }
    if (isExtendedModel && !isGemini4Model) config.maxOutputTokens = 8192;
    const streamThinkingConfig = buildThinkingConfigForModel(targetModel, Boolean(enableThinking));
    if (streamThinkingConfig) {
      config.thinkingConfig = streamThinkingConfig;
    }

    const streamLiveTurnOverride =
      Array.isArray(history) && history.length > 0
        ? buildServerLivePersonalizationTurnOverride(personalization)
        : '';
    const promptWithContext = sourcesContext
      ? `${streamLiveTurnOverride}${sourcesContext}\n\nUser Question:\n${message}`
      : `${streamLiveTurnOverride}${message}`;

    const contentsParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    contentsParts.push({ text: promptWithContext });

    if (Array.isArray(attachments) && attachments.length > 0) {
      for (const att of attachments.slice(0, 8)) {
        if (att.dataUrl && typeof att.dataUrl === 'string' && att.dataUrl.includes('base64,')) {
          const [header, base64Data] = att.dataUrl.split('base64,');
          if (base64Data && base64Data.trim()) {
            let mimeType = att.type || '';
            if (!mimeType || !mimeType.includes('/')) {
              const match = header.match(/data:([^;]+);/);
              mimeType = match?.[1] || 'image/png';
            }
            if (isAllowedMediaMime(mimeType)) {
              contentsParts.push({ inlineData: { mimeType, data: base64Data.trim() } });
            }
          }
        } else if (att.textContent && !att.isImage) {
          contentsParts.push({ text: `\n\n[Document: ${String(att.name || 'document').slice(0, 120)}]\n${String(att.textContent).slice(0, 45000)}\n` });
        }
      }
    }

    const finalContents = buildMultiTurnContents(history, contentsParts);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    if (vertexKeyCache.get(apiKey) === 'aiplatform') {
      const vertexResult = await callVertexExpressRest(apiKey, targetModel, finalContents, config);
      const formatted = appendGroundingSourcesMarkdown(vertexResult.text, vertexResult.groundingSources);
      res.write(`data: ${JSON.stringify({ text: formatted })}\n\n`);
      res.write(`data: [DONE]\n\n`);
      res.end();
      return;
    }

    const streamCandidates = buildServerCandidateModels(targetModel);
    let stream: any = null;
    let primaryStreamError: any = null;
    let lastStreamError: any = null;

    for (let idx = 0; idx < streamCandidates.length; idx++) {
      const m = streamCandidates[idx];
      const candidateConfig: Record<string, unknown> = { ...config };
      const mThinking = buildThinkingConfigForModel(m, Boolean(enableThinking));
      if (mThinking) candidateConfig.thinkingConfig = mThinking;
      else delete candidateConfig.thinkingConfig;
      if (m.startsWith('gemini-4-')) delete candidateConfig.maxOutputTokens;

      const streamConfigs: Array<Record<string, unknown>> = [candidateConfig];
      if (webSearchActive && Array.isArray(candidateConfig.tools) && candidateConfig.tools.length > 1) {
        streamConfigs.push({ ...candidateConfig, tools: [{ googleSearch: {} }] });
      }
      if (candidateConfig.thinkingConfig) {
        const noThink = { ...candidateConfig };
        delete noThink.thinkingConfig;
        if (webSearchActive) noThink.tools = [{ googleSearch: {} }];
        streamConfigs.push(noThink);
      }
      if (webSearchActive) {
        const noTools = { ...candidateConfig };
        delete noTools.tools;
        streamConfigs.push(noTools);
        if (candidateConfig.thinkingConfig) {
          const noToolsNoThink = { ...noTools };
          delete noToolsNoThink.thinkingConfig;
          streamConfigs.push(noToolsNoThink);
        }
      }

      let failedStreamToolCountOnQuota = Infinity;

      for (const cfg of streamConfigs) {
        const cfgToolCount = Array.isArray(cfg.tools) ? cfg.tools.length : 0;
        if (cfgToolCount >= failedStreamToolCountOnQuota && cfgToolCount > 0) {
          continue;
        }
        try {
          stream = await ai.models.generateContentStream({
            model: m,
            contents: finalContents,
            config: cfg,
          });
          break;
        } catch (streamErr: any) {
          lastStreamError = streamErr;
          if (idx === 0 && cfg === streamConfigs[0]) primaryStreamError = streamErr;
          const msg = String(streamErr?.message || streamErr);
          const status = typeof (streamErr?.status ?? streamErr?.code) === 'number'
            ? (streamErr?.status ?? streamErr?.code)
            : undefined;
          if (isAuthErrorStatus(status, msg)) {
            throw streamErr;
          }
          if (isDeprecationOrNotFoundError(status, msg) || isZeroQuotaOrBillingError(status, msg)) {
            break;
          }
          if (cfgToolCount > 0 && isQuotaOrRateLimitError(status, msg)) {
            failedStreamToolCountOnQuota = Math.min(failedStreamToolCountOnQuota, cfgToolCount);
            continue;
          }
          if (!isToolRejectionError(status, msg) && status !== 400 && !msg.toLowerCase().includes('thinking')) {
            break;
          }
        }
      }

      if (stream) break;
    }

    if (!stream) {
      throw primaryStreamError || lastStreamError || new Error('Streaming failed.');
    }

    const collectedSources: GroundingWebSource[] = [];
    const seenUris = new Set<string>();

    for await (const chunk of stream) {
      const text = chunk.text;
      if (text) {
        res.write(`data: ${JSON.stringify({ text })}\n\n`);
      }
      const chunkSources = extractGroundingSources(chunk);
      for (const s of chunkSources) {
        if (!seenUris.has(s.uri) && collectedSources.length < 8) {
          seenUris.add(s.uri);
          collectedSources.push(s);
        }
      }
    }

    if (collectedSources.length > 0) {
      const sourceLines = collectedSources.map((s) => {
        const safeTitle = s.title.replace(/[\[\]()\r\n]/g, ' ').replace(/\s+/g, ' ').trim() || s.uri;
        return `- [${safeTitle}](${s.uri})`;
      });
      res.write(`data: ${JSON.stringify({ text: `\n\n---\n**Web Sources**\n${sourceLines.join('\n')}` })}\n\n`);
    }

    res.write(`data: [DONE]\n\n`);
    res.end();
  } catch (err: unknown) {
    const errorMessage = safeErrorMessage(err, 'Streaming error');
    console.error('Gemini Stream Error:', errorMessage);
    if (!res.headersSent) {
      res.status(500).json({ error: errorMessage });
    } else {
      res.write(`data: ${JSON.stringify({ error: errorMessage })}\n\n`);
      res.end();
    }
  }
});

// Helper for robust generation with automatic retry and model fallback (handles 503 high-demand, timeouts & 429 tier limits)
async function generateWithModelFallback(
  ai: GoogleGenAI,
  preferredModel: string,
  contents: any,
  config?: any,
  options?: {
    candidateModels?: string[];
    perAttemptTimeoutMs?: number;
    overallBudgetMs?: number;
    thinkingLevelOverride?: ThinkingLevel;
    useStreamCollection?: boolean;
  }
) {
  const uniqueModels = options?.candidateModels?.length
    ? Array.from(new Set(options.candidateModels.map((m) => mapServerModel(m))))
    : buildServerCandidateModels(mapServerModel(preferredModel));
  const perAttemptTimeoutMs = options?.perAttemptTimeoutMs ?? 125000;
  const overallBudgetMs = options?.overallBudgetMs ?? Math.max(perAttemptTimeoutMs + 60000, 220000);
  const deadlineAt = Date.now() + overallBudgetMs;
  const useStreamCollection = options?.useStreamCollection ?? true;
  let primaryError: any = null;
  let lastError: any = null;

  for (let idx = 0; idx < uniqueModels.length; idx++) {
    const remainingBudgetMs = deadlineAt - Date.now();
    if (remainingBudgetMs < 8000) break;
    const model = uniqueModels[idx];
    const perModelConfig: Record<string, any> = { ...(config || {}) };
    if (options?.thinkingLevelOverride && !perModelConfig.thinkingConfig) {
      if (model.startsWith('gemini-4-') || model === 'gemini-helium' || model.startsWith('gemini-3.')) {
        perModelConfig.thinkingConfig = {
          thinkingLevel:
            model === 'gemini-3.5-flash-lite' || model === 'gemini-3.1-flash-lite' || model === 'gemini-4-hydrogen'
              ? ThinkingLevel.LOW
              : options.thinkingLevelOverride,
        };
      }
    }
    if (model.startsWith('gemini-4-')) {
      delete perModelConfig.maxOutputTokens;
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      const attemptRemainingMs = deadlineAt - Date.now();
      if (attemptRemainingMs < 8000) break;
      const effectiveAttemptMs = Math.min(perAttemptTimeoutMs, attemptRemainingMs);
      try {
        let response: any;
        if (useStreamCollection) {
          const collected = await generateContentStreamCollected(
            ai,
            {
              model,
              contents,
              config: perModelConfig,
            },
            effectiveAttemptMs,
            `Model ${model}`
          );
          response = {
            text: collected.text,
            candidates: collected.candidates,
          };
        } else {
          response = await withAbortableTimeout(
            (signal) =>
              ai.models.generateContent({
                model,
                contents,
                config: { ...perModelConfig, abortSignal: signal },
              }),
            effectiveAttemptMs,
            `Model ${model}`
          );
        }
        if (response && (response.text !== undefined || (response.candidates && response.candidates.length > 0))) {
          return { response, modelUsed: model };
        }
      } catch (err: any) {
        lastError = err;
        if (idx === 0) primaryError = err;
        const msg = String(err?.message || err);
        const status = typeof (err?.status ?? err?.code) === 'number' ? (err?.status ?? err?.code) : undefined;
        if (isAuthErrorStatus(status, msg)) {
          throw err;
        }
        // Paid-only or deprecated models with limit: 0 fail immediately into free-tier candidates without redundant retries
        if (isZeroQuotaOrBillingError(status, msg) || isDeprecationOrNotFoundError(status, msg)) {
          if (idx < uniqueModels.length - 1) {
            console.info(`[Gemini Fallback] ${model} unavailable on current key tier; switching to ${uniqueModels[idx + 1]}.`);
          }
          break;
        }
        // Timed-out model moves directly to next candidate instead of repeating a stalled attempt
        if (status === 408 || msg.toLowerCase().includes('timed out') || msg.toLowerCase().includes('stalled')) {
          console.warn(`[Gemini Fallback] ${model} timed out; advancing to next available model.`);
          break;
        }
        console.warn(`[Gemini Fallback] Model ${model} (attempt ${attempt + 1}) transient error: ${redactSecrets(msg).slice(0, 220)}`);
        if (msg.includes('503') || msg.includes('429') || msg.includes('high demand') || msg.includes('UNAVAILABLE')) {
          await new Promise((resolve) => setTimeout(resolve, 350));
        } else {
          break;
        }
      }
    }
  }
  throw primaryError || lastError;
}

// Quick Study Synthesis Generator (Study Guide, FAQ, Briefing, Audio Overview script)
app.post('/api/gemini/synthesize', async (req, res) => {
  try {
    const {
      type: rawType,
      sources = [],
      title: rawTitle = 'Research Synthesis',
      model: requestedModel,
      weightage: rawWeightage,
      partIndex: rawPartIndex,
      totalParts: rawTotalParts,
      continuationContext: rawContinuation,
    } = req.body;
    const ALLOWED_SYNTHESIS_TYPES = new Set(['study_guide', 'briefing_doc', 'faq', 'audio_overview', 'topics_covered', 'module_notes']);
    const type = typeof rawType === 'string' && ALLOWED_SYNTHESIS_TYPES.has(rawType) ? rawType : 'study_guide';
    const ALLOWED_WEIGHTAGES = new Set(['basic', 'concept', 'understanding']);
    const weightage: 'basic' | 'concept' | 'understanding' =
      typeof rawWeightage === 'string' && ALLOWED_WEIGHTAGES.has(rawWeightage)
        ? (rawWeightage as 'basic' | 'concept' | 'understanding')
        : 'basic';
    const totalParts =
      typeof rawTotalParts === 'number' && Number.isFinite(rawTotalParts)
        ? Math.min(4, Math.max(1, Math.round(rawTotalParts)))
        : 1;
    const partIndex =
      typeof rawPartIndex === 'number' && Number.isFinite(rawPartIndex)
        ? Math.min(totalParts, Math.max(1, Math.round(rawPartIndex)))
        : 1;
    const continuationContext =
      typeof rawContinuation === 'string' ? rawContinuation.trim().slice(0, 16_000) : '';

    const title = typeof rawTitle === 'string' ? rawTitle.trim().slice(0, 120) || 'Research Synthesis' : 'Research Synthesis';

    if (!Array.isArray(sources) || sources.length === 0) {
      return res.status(400).json({ error: 'At least one source is required for synthesis' });
    }

    const boundedSources = sources.slice(0, 120);
    const maxSourceChars = type === 'module_notes' || type === 'study_guide' || type === 'briefing_doc' ? 180_000 : 220_000;
    let totalChars = 0;
    const sourceChunks: string[] = [];
    for (let idx = 0; idx < boundedSources.length; idx++) {
      const s = boundedSources[idx] as { title?: unknown; content?: unknown };
      const sTitle = String(s?.title || `Source ${idx + 1}`).slice(0, 200);
      const remaining = Math.max(0, maxSourceChars - totalChars);
      if (remaining === 0) break;
      const leftCount = Math.max(1, boundedSources.length - idx);
      const fairSlice = Math.max(3000, Math.floor(remaining / leftCount));
      const rawStr = String(s?.content || '');
      const sContent =
        rawStr.length <= fairSlice
          ? rawStr
          : rawStr.slice(0, fairSlice);
      totalChars += sContent.length;
      sourceChunks.push(`[Source ${idx + 1}: ${sTitle}]\n${sContent}`);
    }
    const combinedSources = sourceChunks.join('\n\n');

    const supportsWeightage = type === 'module_notes' || type === 'briefing_doc';
    const weightageDirective = supportsWeightage
      ? weightage === 'understanding'
        ? `\n[CONTENT DEPTH & WEIGHTAGE — "UNDERSTANDING" (~55 Pages Total Mastery Treatise)]:\n` +
          `- Write an EXHAUSTIVE, MAXIMUM-DEPTH instructional treatise (~5,500–6,500 words for this installment alone).\n` +
          `- Explain EVERY single idea thoroughly in complete, flowing explanatory **paragraphs** paired with **step-by-step logical/mathematical walkthroughs** (never compress explanations into terse 1-line bullets).\n` +
          `- For every concept: state the formal definition -> explain the underlying intuition & concrete analogy -> trace step-by-step mechanics -> walk through at least 1 concrete worked example (with intermediate numbers/code/steps) -> highlight common misconceptions & edge cases -> include synthesis/comparison Markdown tables.\n`
        : weightage === 'concept'
        ? `\n[CONTENT DEPTH & WEIGHTAGE — "CONCEPT" (~30 Pages Conceptual Reference)]:\n` +
          `- Write an EXPANDED, DEEPLY CONCEPTUAL reference (~4,500–5,800 words for this installment).\n` +
          `- Go substantially beyond high-level summaries: unpack internal mechanisms, causal relationships ("why and how"), edge cases, comparative trade-offs, formal definitions, derivations/equations, and illustrative examples.\n`
        : `\n[CONTENT DEPTH & WEIGHTAGE — "BASIC" (~15 Pages Standard Reference)]:\n` +
          `- Deliver a balanced, high-clarity synthesis (~4,000–5,200 words) covering key definitions, core explanations, structured tables, and main takeaways cleanly.\n`
      : '';

    const partSegmentDirective =
      supportsWeightage && totalParts > 1
        ? partIndex === 1
          ? `\n[MULTI-PART EDITION — WRITING PART 1 OF ${totalParts}]:\n` +
            `- First include a concise \`# Master Document Roadmap\` mapping ALL topics/chapters across ALL ${boundedSources.length} sources evenly into ${totalParts} balanced parts (Part 1 through Part ${totalParts}).\n` +
            `- Then write **ONLY PART 1** (the first ~1/${totalParts} of the chapters/topics) at full ${weightage.toUpperCase()} depth.\n` +
            `- STOP cleanly after finishing Part 1's chapters so subsequent calls continue Part 2 seamlessly without repeating anything.\n`
          : `\n[MULTI-PART EDITION — CONTINUING PART ${partIndex} OF ${totalParts}]:\n` +
            `- Continue the exact ongoing document seamlessly starting at the NEXT untouched chapter/topic in Part ${partIndex} of ${totalParts}.\n` +
            `- DO NOT repeat the cover title, Roadmap, Introduction, or any chapter/topic already covered below.\n` +
            `- Write ONLY Part ${partIndex} at full ${weightage.toUpperCase()} depth${partIndex === totalParts ? ', closing cleanly with final cross-topic comparative synthesis & mastery summary tables' : ' so subsequent parts can continue cleanly'}.\n` +
            (continuationContext ? `\n[ALREADY COVERED SECTIONS & TRAILING CONTEXT — DO NOT REPEAT]:\n${continuationContext}\n` : '')
        : '';

    let synthesisPrompt = '';
    switch (type) {
      case 'module_notes':
        synthesisPrompt = `Execute the Multi-Source Module Synthesis & Deduplication Algorithm across ALL ${boundedSources.length} provided sources:\n` +
          `1. **SCAN EVERY SOURCE COMPLETELY**: Process every source provided below—do not skip any document.\n` +
          `2. **BOOKISH FIDELITY VS. ABSTRACTED EXPANSION**: Where source wording already gives thorough, formal textbook/bookish precision, preserve that rigorous bookish language and definitions cleanly. Where concepts are overly abstracted, compressed, or bullet-terse, generate deep, detailed pedagogical explanations in crisp note style.\n` +
          `3. **CROSS-SOURCE DEDUPLICATION & MERGE**: Compare topics, definitions, formulas, and facts across all documents; remove repeated/duplicate material and merge complementary insights into ONE authoritative explanation per topic.\n` +
          `4. **TOPIC-BY-TOPIC MARKDOWN OUTPUT**: Sequence the output logically using top-level module headings (# Chapter / ## Topic N: ..., ### Subtopics, comparison tables, KaTeX formulas $...$/$$...$$) so the user can study each topic sequentially in Aether Studio OR send directly into ordered Aether-Note Section & Pages:` +
          weightageDirective +
          partSegmentDirective;
        break;
      case 'study_guide':
        synthesisPrompt =
          `Generate an exhaustive, Google NotebookLM-grade Master Study Guide & Pacing Roadmap covering ALL ${boundedSources.length} provided sources (deduplicate repeated content while ensuring ZERO topics or subtopics are skipped):\n` +
          `1. **COMPLETE TOPIC & SUBTOPIC INVENTORY**: Identify and list EVERY SINGLE topic across all sources, and under each topic list ALL subtopics needed for mastery.\n` +
          `2. **ESTIMATED TIME REQUIRED FOR EVERY ITEM**: Assign a realistic estimated study duration (e.g., 15 min, 30 min, 45 min, 1 hr) to EVERY subtopic, compute each topic's total time (e.g., Total: 2 hr 15 min), and summarize the **Grand Total Estimated Study Time** at the top.\n` +
          `3. **MASTER PACING TABLE**: Start with a clean Markdown summary table: \`| Topic | Subtopics Covered | Est. Time | Mastery Focus |\`, plus a Total row.\n` +
          `4. **DETAILED TOPIC-BY-TOPIC STUDY BREAKDOWN**: Use \`# Topic N: Title (Est. X hr Y min)\` headings, \`## Subtopic (Est. Z min)\` sections with full explanations, key definitions, formulas ($...$), concrete examples, and quick self-check questions per topic:`;
        break;
      case 'briefing_doc':
        synthesisPrompt =
          `Generate an exhaustive, publication-grade Google NotebookLM Reference Briefing Document designed for formatted book PDF export covering EVERY SINGLE PORTION across ALL ${boundedSources.length} provided sources:\n` +
          `1. **100% PORTION COVERAGE (ZERO OMISSIONS)**: Audit every document thoroughly and ensure every chapter, section, theory, technical mechanism, quantitative example, edge case, and takeaway across all sources is covered completely.\n` +
          `2. **NOTEBOOKLM BOOK HIERARCHY**: Structure cleanly into numbered chapters using single-hash headings (\`# Chapter 1: ...\`, \`# Chapter 2: ...\`, etc. so the Table of Contents indexes every chapter cleanly), \`##\` concept sections, and \`###\` deep dives.\n` +
          `3. **TABLES, CALLOUTS & FORMATTING**: Include crisp Markdown comparison/reference tables (\`| Column | ...\`), \`> **Key Principle:** ...\` blockquote callout boxes for critical takeaways, monospace code/worked-example blocks where appropriate, and clean inline **bold** emphasis:` +
          weightageDirective +
          partSegmentDirective;
        break;
      case 'faq':
        synthesisPrompt = `Generate an exhaustive, deeply explained Frequently Asked Questions (FAQ) guide (8-12 high-value questions) thoroughly answering every critical conceptual, technical, and practical question raised by these sources, with rich multi-paragraph answers, definitions, examples, and source-grounded citations:`;
        break;
      case 'audio_overview':
        synthesisPrompt = `Generate an engaging, deeply insightful dual-host podcast discussion script ('Host Alex' and 'Host Morgan') dissecting ALL major concepts, mechanisms, surprising connections, and concrete examples across these sources in authentic Google NotebookLM Audio Overview style:`;
        break;
      case 'topics_covered':
        synthesisPrompt = `Perform an exhaustive content audit of all provided sources and generate a richly detailed, hierarchically organized breakdown (##, ###, ####) of ALL domains, chapters, subtopics, technical mechanisms, formulas, and key themes covered across the sources (removing duplicate headings across documents and merging complementary details):`;
        break;
      default:
        synthesisPrompt = `Produce a thorough, multi-section, NotebookLM-grade synthesis organizing every key concept, mechanism, definition, and insight from these sources:`;
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return res.status(401).json({ error: 'Gemini API key is missing.' });
    }

    const synthesisSystemInstruction =
      supportsWeightage && weightage === 'understanding'
        ? 'You are an elite textbook author and Google NotebookLM academic synthesizer writing in MAXIMUM DEPTH Understanding mode. Deliver rich, exhaustive multi-paragraph explanations, step-by-step walkthroughs, worked examples with concrete steps, formulas, edge cases, and reference tables—never abbreviate, rush, or summarize prematurely.'
        : 'You are an elite Google NotebookLM-caliber academic research synthesizer. Produce exhaustive, deeply informative, publication-grade Markdown study documents grounded faithfully in the provided sources. Never return thin 5-bullet summaries—extract exact mechanisms, terminology, structured hierarchy (##, ###, ####), tables, formulas, and concrete source details.';

    const outputTypeLabel =
      type === 'module_notes' ? 'ESSENTIAL NOTES' : type.replace('_', ' ').toUpperCase();

    const primaryModel = mapServerModel(requestedModel || 'gemini-3.5-flash-lite');
    const candidateModels = buildBestAvailableSynthesisModels(primaryModel, type);
    const isHeavySynthesis = type === 'module_notes' || type === 'study_guide' || type === 'briefing_doc';
    const isExpandedWeightage = supportsWeightage && (weightage === 'concept' || weightage === 'understanding');
    const perPartTimeoutMs = isExpandedWeightage ? 185000 : isHeavySynthesis ? 150000 : 105000;
    const synthBudgetMs = isExpandedWeightage ? 275000 : isHeavySynthesis ? 240000 : 145000;

    if (vertexKeyCache.get(apiKey) === 'aiplatform') {
      const vertexResult = await callVertexExpressRest(
        apiKey,
        candidateModels[0] || primaryModel,
        `${synthesisPrompt}\n\n${combinedSources}`,
        {
          systemInstruction: synthesisSystemInstruction,
          ...(isHeavySynthesis
            ? {
                thinkingConfig: {
                  thinkingLevel:
                    primaryModel === 'gemini-4-argon' || primaryModel === 'gemini-4-neon' ? 'MEDIUM' : 'LOW',
                },
              }
            : {}),
        },
        {
          candidateModels,
          timeoutMs: perPartTimeoutMs,
          overallBudgetMs: synthBudgetMs,
        }
      );
      return res.json({
        title: `${title} - ${outputTypeLabel}`,
        content: vertexResult.text,
        modelUsed: vertexResult.modelUsed,
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const { response, modelUsed } = await generateWithModelFallback(
      ai,
      candidateModels[0] || primaryModel,
      `${synthesisPrompt}\n\n${combinedSources}`,
      {
        systemInstruction: synthesisSystemInstruction,
        ...(isExpandedWeightage && !primaryModel.startsWith('gemini-4-') ? { maxOutputTokens: 32768 } : {}),
      },
      {
        candidateModels,
        perAttemptTimeoutMs: perPartTimeoutMs,
        overallBudgetMs: synthBudgetMs,
        thinkingLevelOverride:
          isHeavySynthesis && (primaryModel === 'gemini-4-argon' || primaryModel === 'gemini-4-neon')
            ? ThinkingLevel.MEDIUM
            : ThinkingLevel.LOW,
      }
    );

    return res.json({
      title: `${title} - ${outputTypeLabel}`,
      content: response.text || 'Synthesis could not be generated.',
      modelUsed,
    });
  } catch (err: unknown) {
    const errorMessage = safeErrorMessage(err, 'Failed to synthesize content');
    console.error('Synthesis Error:', errorMessage);
    return res.status(500).json({ error: errorMessage });
  }
});

// Interactive Quiz Lab Generator (MCQ, MSQ, T/F, A&R, Fill in the Blank, QnA, Case Study, Coding + 12 Hidden Tests)
app.post('/api/gemini/faq', async (req, res) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      sources?: unknown;
      title?: unknown;
      types?: unknown;
      count?: unknown;
      difficultyMix?: unknown;
      codingLanguage?: unknown;
      model?: unknown;
    };

    const rawSources = Array.isArray(body.sources) ? body.sources : [];
    if (rawSources.length === 0) {
      return res.status(400).json({ error: 'At least one active source is required to build a Quiz.' });
    }

    const ALLOWED_FAQ_TYPES = ['mcq', 'msq', 'tf', 'ar', 'fib', 'qna', 'case_study', 'coding'] as const;
    type FaqType = (typeof ALLOWED_FAQ_TYPES)[number];
    const allowedTypeSet = new Set<string>(ALLOWED_FAQ_TYPES);

    const requestedTypesRaw = Array.isArray(body.types)
      ? body.types.map((t) => String(t || '').trim().toLowerCase()).filter((t): t is FaqType => allowedTypeSet.has(t))
      : [];
    const selectedTypes: FaqType[] =
      requestedTypesRaw.length > 0 ? Array.from(new Set(requestedTypesRaw)) : ['mcq', 'msq', 'tf', 'ar', 'fib', 'qna', 'case_study'];

    const countNum = Number(body.count);
    const questionCount = Number.isFinite(countNum) ? Math.min(50, Math.max(1, Math.round(countNum))) : 8;

    const rawMix = typeof body.difficultyMix === 'string' ? body.difficultyMix.trim().toLowerCase() : 'balanced';
    const difficultyMix =
      rawMix === 'foundation' || rawMix === 'challenge' || rawMix === 'balanced' ? rawMix : 'balanced';

    const rawCodingLang = typeof body.codingLanguage === 'string' ? body.codingLanguage.trim().toLowerCase() : 'auto';
    const codingLanguage = rawCodingLang || 'auto';

    const titleBase =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, 100)
        : 'Quiz Assessment';

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return res.status(401).json({ error: 'Gemini API key is missing.' });
    }

    const boundedSources = rawSources.slice(0, 120);
    const maxSourceChars = 190_000;
    let totalChars = 0;
    const sourceChunks: string[] = [];
    const sourceNames: string[] = [];
    for (let idx = 0; idx < boundedSources.length; idx++) {
      const s = boundedSources[idx] as { title?: unknown; content?: unknown };
      const sTitle = String(s?.title || `Source ${idx + 1}`).slice(0, 200);
      sourceNames.push(sTitle);
      const remaining = Math.max(0, maxSourceChars - totalChars);
      if (remaining === 0) break;
      const leftCount = Math.max(1, boundedSources.length - idx);
      const fairSlice = Math.max(2500, Math.floor(remaining / leftCount));
      const rawStr = String(s?.content || '');
      const sContent = rawStr.length <= fairSlice ? rawStr : rawStr.slice(0, fairSlice);
      totalChars += sContent.length;
      sourceChunks.push(`[Source ${idx + 1}: ${sTitle}]\n${sContent}`);
    }
    const combinedSources = sourceChunks.join('\n\n');

    const diffMixInstruction =
      difficultyMix === 'challenge'
        ? 'Emphasize HARD & VAST cross-source synthesis questions (~65% hard, ~20% medium, ~15% easy core foundations) — never omit easy core anchors.'
        : difficultyMix === 'foundation'
        ? 'Emphasize EASY & foundational concepts first (~50% easy, ~30% medium, ~20% hard vast synthesis) so fundamentals are rock-solid alongside harder synthesis.'
        : 'Distribute difficulty cleanly across EASY foundational checkpoints (~30%), MEDIUM applied concepts (~35%), and HARD & VAST multi-concept synthesis (~35%).';

    const codingInstruction = selectedTypes.includes('coding')
      ? `\nCODING QUESTIONS RULES (CRITICAL):
- For every "coding" item, base the algorithmic problem or data task directly on concepts/algorithms/structures in the sources.
- Target codingLanguage: ${codingLanguage === 'auto' ? 'Choose the most appropriate executable language among: python, cpp, c, javascript (default python if language-agnostic).' : codingLanguage}.
- Provide:
  * "codingTitle": crisp challenge title
  * "codingLanguage": exact lowercase language id (python | cpp | c | javascript | bash)
  * "prompt": full problem statement (clear, unambiguous, self-contained)
  * "inputFormat": exact stdin format description
  * "outputFormat": exact stdout format description
  * "operations": 2-5 concise bullet strings describing exact operations the code must perform
  * "constraints": 2-4 crisp constraint strings
  * "starterCode": clean template reading from stdin (e.g. sys.stdin / input() or scanf / cin) with a TODO marker
  * "sampleTestCases": 2 to 3 visible test cases with exact stdin "input", exact stdout "expectedOutput", and short "explanation"
  * "hiddenTestCases": EXACTLY 12 diverse additional test cases (edge cases, small inputs, boundary cases, typical cases, tricky corner cases) with exact stdin "input" and exact stdout "expectedOutput"
  * "optimalSolution": complete runnable reference implementation reading strictly from stdin and writing exact formatted output to stdout (NO interactive input prompt strings like input("Enter x: ") — use clean input() or sys.stdin so stdout matches expectedOutput purely!), plus timeComplexity, spaceComplexity, and clear explanation.`
      : '';

    const buildQuizPrompt = (batchTargetCount: number, avoidTopics: string[] = []) => {
      const avoidSection =
        avoidTopics.length > 0
          ? `\nALREADY COVERED TOPICS/QUESTIONS (DO NOT REPEAT OR PARAPHRASE THESE — PICK FRESH ANGLES & TOPICS FROM THE SOURCES):\n- ${avoidTopics.slice(-45).join('\n- ')}\n`
          : '';
      return (
        `Generate an interactive Quiz of EXACTLY ${batchTargetCount} distinct, non-repetitive questions grounded STRICTLY in the provided sources.\n` +
        `Selected question types to cover proportionally across the ${batchTargetCount} questions: ${selectedTypes.join(', ')}.\n` +
        `DIFFICULTY & SCOPE COVERAGE:\n` +
        `- ${diffMixInstruction}\n` +
        `- Especially for QnA ("qna") and Case Study ("case_study"), span BOTH hard, vast cross-topic architecture/trade-offs AND essential easy core definitions/examples from the sources.\n` +
        `- STRICT ANTI-DUPLICATION & GROUNDING: Every question must examine a meaningfully distinct topic/angle. NEVER generate near-duplicate questions, reworded copies, or out-of-context trivia absent from the sources.${avoidSection}\n\n` +
        `PER-TYPE FORMATTING RULES:\n` +
        `1. "mcq": 4 distinct, plausible options; single 0-based "correctIndex" (0..3); grounded "explanation".\n` +
        `2. "msq": 4 or 5 options where multiple statements can hold true; "correctIndices" array of 0-based indices (typically 2-3 correct options); grounded "explanation".\n` +
        `3. "tf": crisp, non-trivial statement in "prompt"; "correctBoolean" (true/false); grounded "explanation".\n` +
        `4. "ar": provide "assertion" (Statement A) and "reason" (Statement R), "options" fixed to exact 4 classic A&R choices:\n` +
        `   ["Both A and R are true, and R is the correct explanation of A", "Both A and R are true, but R is NOT the correct explanation of A", "A is true, but R is false", "A is false, but R is true"],\n` +
        `   "correctIndex" (0..3), and "explanation".\n` +
        `5. "fib": clear conceptual statement in "prompt" containing 1 or 2 exact blank markers rendered strictly as "___" (triple underscore) where key technical terms belong; "blankAnswers" array of exact concise expected term(s) matching each "___" in order; optional "acceptableAnswers" array of synonym arrays per blank; grounded "explanation".\n` +
        `6. "qna": clear, rigorous question in "prompt", well-structured 2-4 paragraph Markdown/KaTeX "answer" (deep yet concise enough to complete all ${batchTargetCount} questions cleanly), and 3-5 crisp "keyPoints".\n` +
        `7. "case_study": rich realistic scenario in "casePassage" grounded in source domain, overview "prompt", and 2-3 progressive "subQuestions" (each with "id", "prompt", "answer") progressing from easy core analysis to hard/vast system implications.${codingInstruction}\n` +
        `8. CRITICAL OUTPUT RULE: Every item MUST populate "type", "difficulty", "topic", and "prompt", and for "qna" items MUST include non-empty "answer" and "keyPoints", and for "fib" items MUST include "___" in "prompt" and non-empty "blankAnswers". Always return ${batchTargetCount} complete items inside {"questions": [...]}.\n\n` +
        `SOURCES:\n${combinedSources}`
      );
    };

    const faqSchema = {
      type: Type.OBJECT,
      properties: {
        questions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              type: { type: Type.STRING, description: 'One of: mcq, msq, tf, ar, fib, qna, case_study, coding' },
              difficulty: { type: Type.STRING, description: 'One of: easy, medium, hard' },
              topic: { type: Type.STRING },
              prompt: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              correctIndex: { type: Type.INTEGER },
              correctIndices: { type: Type.ARRAY, items: { type: Type.INTEGER } },
              correctBoolean: { type: Type.BOOLEAN },
              assertion: { type: Type.STRING },
              reason: { type: Type.STRING },
              blankAnswers: { type: Type.ARRAY, items: { type: Type.STRING } },
              acceptableAnswers: {
                type: Type.ARRAY,
                items: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              explanation: { type: Type.STRING },
              answer: { type: Type.STRING },
              keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
              casePassage: { type: Type.STRING },
              subQuestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    prompt: { type: Type.STRING },
                    answer: { type: Type.STRING },
                  },
                  required: ['prompt', 'answer'],
                },
              },
              codingTitle: { type: Type.STRING },
              codingLanguage: { type: Type.STRING },
              inputFormat: { type: Type.STRING },
              outputFormat: { type: Type.STRING },
              operations: { type: Type.ARRAY, items: { type: Type.STRING } },
              constraints: { type: Type.ARRAY, items: { type: Type.STRING } },
              starterCode: { type: Type.STRING },
              sampleTestCases: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    input: { type: Type.STRING },
                    expectedOutput: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                  },
                  required: ['input', 'expectedOutput'],
                },
              },
              hiddenTestCases: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    input: { type: Type.STRING },
                    expectedOutput: { type: Type.STRING },
                  },
                  required: ['input', 'expectedOutput'],
                },
              },
              optimalSolution: {
                type: Type.OBJECT,
                properties: {
                  language: { type: Type.STRING },
                  code: { type: Type.STRING },
                  timeComplexity: { type: Type.STRING },
                  spaceComplexity: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                },
                required: ['language', 'code', 'explanation'],
              },
            },
            required: ['type', 'difficulty', 'topic', 'prompt'],
          },
        },
      },
      required: ['questions'],
    };

    const faqSystemInstruction =
      'You are an elite academic assessment architect. Output valid JSON strictly adhering to the responseSchema. Every question must be grounded verbatim or conceptually in the provided sources with zero hallucinations, zero duplicate concepts, and clean Markdown/KaTeX formatting.';

    const requestedModel = typeof body.model === 'string' ? body.model : 'gemini-3.5-flash-lite';
    const primaryModel = mapServerModel(requestedModel);
    const candidateModels = buildServerCandidateModels(primaryModel);

    let rawText = '';
    let modelUsed = primaryModel;
    const timeoutMs = selectedTypes.includes('coding') || questionCount >= 10 ? 140_000 : 105_000;
    const faqBudgetMs = 185_000;
    const faqThinkingLevel =
      primaryModel === 'gemini-4-argon' || primaryModel === 'gemini-4-neon'
        ? ThinkingLevel.MEDIUM
        : ThinkingLevel.LOW;

    const parseFaqQuestionsRaw = (text: string): Array<Record<string, any>> => {
      const stripped = String(text || '')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      if (!stripped) return [];

      const extractArray = (parsedObj: any): Array<Record<string, any>> => {
        if (Array.isArray(parsedObj)) return parsedObj.filter((x) => x && typeof x === 'object');
        if (parsedObj && typeof parsedObj === 'object') {
          const candidates = [parsedObj.questions, parsedObj.items, parsedObj.faq, parsedObj.qna];
          for (const c of candidates) {
            if (Array.isArray(c) && c.length > 0) {
              return c.filter((x) => x && typeof x === 'object');
            }
          }
          if (typeof parsedObj.prompt === 'string' || typeof parsedObj.question === 'string' || typeof parsedObj.answer === 'string') {
            return [parsedObj];
          }
        }
        return [];
      };

      try {
        const direct = JSON.parse(stripped);
        const arr = extractArray(direct);
        if (arr.length > 0) return arr;
      } catch {
        // Fallback to balanced scanner for truncated or wrapped JSON responses
      }

      const objMatch = stripped.match(/\{[\s\S]*\}/);
      if (objMatch) {
        try {
          const parsedObj = JSON.parse(objMatch[0]);
          const arr = extractArray(parsedObj);
          if (arr.length > 0) return arr;
        } catch {
          // Proceed to balanced element extraction below
        }
      }

      const qKeyMatch = stripped.match(/"(?:questions|items|faq|qna)"\s*:\s*\[/i);
      const arrayStart = qKeyMatch && qKeyMatch.index !== undefined
        ? qKeyMatch.index + qKeyMatch[0].length - 1
        : stripped.indexOf('[');
      if (arrayStart < 0) return [];

      const salvaged: Array<Record<string, any>> = [];
      let inString = false;
      let escapeNext = false;
      let depth = 0;
      let itemStart = -1;

      for (let i = arrayStart + 1; i < stripped.length; i++) {
        const ch = stripped[i];
        if (escapeNext) {
          escapeNext = false;
          continue;
        }
        if (ch === '\\' && inString) {
          escapeNext = true;
          continue;
        }
        if (ch === '"') {
          inString = !inString;
          continue;
        }
        if (inString) continue;

        if (ch === '{') {
          if (depth === 0) itemStart = i;
          depth++;
        } else if (ch === '}') {
          depth--;
          if (depth === 0 && itemStart >= 0) {
            try {
              const obj = JSON.parse(stripped.slice(itemStart, i + 1));
              if (obj && typeof obj === 'object') salvaged.push(obj);
            } catch {
              // Skip malformed object
            }
            itemStart = -1;
          }
        } else if (ch === ']' && depth === 0) {
          break;
        }
      }
      return salvaged;
    };

    const runFaqModelAttempt = async (modelList: string[], overridePrompt?: string): Promise<{ text: string; modelUsed: string }> => {
      const promptToUse = overridePrompt || buildQuizPrompt(questionCount);
      if (vertexKeyCache.get(apiKey) === 'aiplatform') {
        return callVertexExpressRest(
          apiKey,
          modelList[0] || primaryModel,
          promptToUse,
          {
            systemInstruction: faqSystemInstruction,
            responseMimeType: 'application/json',
            responseSchema: faqSchema,
            maxOutputTokens: 32768,
            thinkingConfig: { thinkingLevel: faqThinkingLevel === ThinkingLevel.MEDIUM ? 'MEDIUM' : 'LOW' },
          },
          {
            candidateModels: modelList,
            timeoutMs,
            overallBudgetMs: faqBudgetMs,
          }
        );
      }
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const result = await generateWithModelFallback(
        ai,
        modelList[0] || primaryModel,
        promptToUse,
        {
          systemInstruction: faqSystemInstruction,
          responseMimeType: 'application/json',
          responseSchema: faqSchema,
          maxOutputTokens: 32768,
        },
        {
          candidateModels: modelList,
          perAttemptTimeoutMs: timeoutMs,
          overallBudgetMs: faqBudgetMs,
          thinkingLevelOverride: faqThinkingLevel,
        }
      );
      return {
        text: (result.response.text || '').trim(),
        modelUsed: result.modelUsed,
      };
    };

    const collectedRawQuestions: Array<Record<string, any>> = [];
    const maxChunkSize = selectedTypes.includes('coding') ? 8 : 14;
    let clientDisconnected = false;
    req.on('close', () => {
      if (!res.writableEnded) clientDisconnected = true;
    });

    while (collectedRawQuestions.length < questionCount && !clientDisconnected) {
      const remaining = questionCount - collectedRawQuestions.length;
      const chunkTarget = Math.min(remaining, maxChunkSize);
      const avoidList = collectedRawQuestions.map(
        (q) =>
          `${String(q?.topic || '').trim()}: ${String(q?.prompt || q?.assertion || '').trim().slice(0, 110)}`
      );
      const chunkPrompt = buildQuizPrompt(chunkTarget, avoidList);
      const attempt = await runFaqModelAttempt(candidateModels, chunkPrompt);
      rawText = attempt.text;
      modelUsed = attempt.modelUsed;
      let parsedChunk = parseFaqQuestionsRaw(rawText);

      if (parsedChunk.length === 0) {
        const retryModels = Array.from(new Set([...candidateModels.slice(1), 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']));
        const conciseFallbackPrompt =
          `Return ONLY valid JSON matching {"questions": [...]} with ${chunkTarget} distinct ${selectedTypes.join('/')} questions grounded in these sources. Keep each answer concise and complete.\n\nSOURCES:\n${combinedSources.slice(0, 95_000)}`;
        const retryAttempt = await runFaqModelAttempt(retryModels, conciseFallbackPrompt);
        rawText = retryAttempt.text;
        modelUsed = retryAttempt.modelUsed;
        parsedChunk = parseFaqQuestionsRaw(rawText);
      }

      if (parsedChunk.length === 0) {
        break;
      }

      for (const item of parsedChunk) {
        if (collectedRawQuestions.length >= questionCount) break;
        collectedRawQuestions.push(item);
      }

      if (collectedRawQuestions.length >= questionCount || parsedChunk.length < Math.max(2, Math.floor(chunkTarget * 0.4))) {
        if (collectedRawQuestions.length >= questionCount || avoidList.length >= 45) break;
      }
      if (avoidList.length > questionCount + 15) break;
    }

    const rawQuestions = collectedRawQuestions.slice(0, questionCount);

    const DEFAULT_AR_OPTIONS = [
      'Both A and R are true, and R is the correct explanation of A',
      'Both A and R are true, but R is NOT the correct explanation of A',
      'A is true, but R is false',
      'A is false, but R is true',
    ];

    const normalizeFaqType = (raw: unknown, fallbackType: FaqType): FaqType => {
      const cleaned = String(raw || '').trim().toLowerCase();
      if (allowedTypeSet.has(cleaned)) return cleaned as FaqType;
      if (cleaned === 'q&a' || cleaned === 'qa' || cleaned === 'short_answer' || cleaned === 'long_answer' || cleaned === 'subjective' || cleaned === 'open_ended') return 'qna';
      if (cleaned === 'true_false' || cleaned === 'true-false' || cleaned === 't/f') return 'tf';
      if (cleaned === 'assertion_reason' || cleaned === 'assertion-reason' || cleaned === 'a&r') return 'ar';
      if (cleaned === 'fill_in_the_blank' || cleaned === 'fill_in_blank' || cleaned === 'fill_blank' || cleaned === 'fill-in-the-blank' || cleaned === 'cloze' || cleaned === 'blank') return 'fib';
      if (cleaned === 'case-study' || cleaned === 'case study' || cleaned === 'casestudy') return 'case_study';
      if (cleaned === 'multiple_choice') return 'mcq';
      if (cleaned === 'multi_select') return 'msq';
      if (cleaned === 'code' || cleaned === 'programming') return 'coding';
      return fallbackType;
    };

    const normalizedQuestions: Array<Record<string, any>> = [];

    for (let i = 0; i < rawQuestions.length; i++) {
      const q = rawQuestions[i] || {};
      const qType = normalizeFaqType(q.type, selectedTypes[i % selectedTypes.length]);
      const qDiff =
        q.difficulty === 'easy' || q.difficulty === 'medium' || q.difficulty === 'hard'
          ? q.difficulty
          : 'medium';

      const promptStr = String(q.prompt || q.question || q.query || q.statement || q.title || '').trim();
      const answerStr = String(q.answer || q.response || q.explanation || q.solution || '').trim();
      const assertionStr = String(q.assertion || '').trim();
      if (!promptStr && !answerStr && !assertionStr) {
        continue;
      }

      const baseItem: Record<string, any> = {
        id: typeof q.id === 'string' && q.id.trim() ? q.id.trim() : `faq-q-${i + 1}`,
        type: qType,
        difficulty: qDiff,
        topic: String(q.topic || `Topic ${i + 1}`).trim(),
        prompt: promptStr || assertionStr || `Question ${i + 1}`,
        explanation: typeof q.explanation === 'string' ? q.explanation.trim() : undefined,
      };

      if (qType === 'mcq') {
        const opts = Array.isArray(q.options) && q.options.length >= 2
          ? q.options.map((o: unknown) => String(o)).slice(0, 6)
          : ['Option A', 'Option B', 'Option C', 'Option D'];
        const cIdx = Number.isInteger(q.correctIndex)
          ? Math.max(0, Math.min(opts.length - 1, q.correctIndex))
          : 0;
        baseItem.options = opts;
        baseItem.correctIndex = cIdx;
      } else if (qType === 'msq') {
        const opts = Array.isArray(q.options) && q.options.length >= 2
          ? q.options.map((o: unknown) => String(o)).slice(0, 6)
          : ['Statement A', 'Statement B', 'Statement C', 'Statement D'];
        const indices = Array.isArray(q.correctIndices)
          ? Array.from(
              new Set(
                q.correctIndices
                  .map((n: unknown) => Number(n))
                  .filter((n: number) => Number.isInteger(n) && n >= 0 && n < opts.length)
              )
            )
          : [0];
        baseItem.options = opts;
        baseItem.correctIndices = indices.length > 0 ? indices : [0];
      } else if (qType === 'tf') {
        baseItem.correctBoolean = typeof q.correctBoolean === 'boolean' ? q.correctBoolean : true;
      } else if (qType === 'ar') {
        baseItem.assertion = String(q.assertion || promptStr || '').trim();
        baseItem.reason = String(q.reason || '').trim();
        if (!promptStr) {
          baseItem.prompt = 'Evaluate the Assertion (A) and Reason (R) below.';
        }
        baseItem.options =
          Array.isArray(q.options) && q.options.length === 4
            ? q.options.map((o: unknown) => String(o))
            : DEFAULT_AR_OPTIONS;
        baseItem.correctIndex = Number.isInteger(q.correctIndex)
          ? Math.max(0, Math.min(3, q.correctIndex))
          : 0;
      } else if (qType === 'fib') {
        const rawBlanks = Array.isArray(q.blankAnswers)
          ? q.blankAnswers.map((b: unknown) => String(b || '').trim()).filter(Boolean)
          : [];
        const fallbackBlank = String(q.answer || q.correctAnswer || '').trim();
        baseItem.blankAnswers =
          rawBlanks.length > 0
            ? rawBlanks.slice(0, 4)
            : fallbackBlank
            ? [fallbackBlank]
            : ['key concept'];
        if (!/_{2,}/.test(baseItem.prompt)) {
          baseItem.prompt = `${baseItem.prompt.replace(/[:.\s]+$/, '')}: ___`;
        }
        if (Array.isArray(q.acceptableAnswers)) {
          baseItem.acceptableAnswers = q.acceptableAnswers.map((grp: unknown) =>
            Array.isArray(grp) ? grp.map((v) => String(v || '').trim()).filter(Boolean) : []
          );
        }
      } else if (qType === 'qna') {
        baseItem.answer = answerStr || 'See explanation grounded in your sources.';
        baseItem.keyPoints = Array.isArray(q.keyPoints)
          ? q.keyPoints.map((k: unknown) => String(k).trim()).filter(Boolean)
          : [];
      } else if (qType === 'case_study') {
        baseItem.casePassage = String(q.casePassage || '').trim();
        const subs = Array.isArray(q.subQuestions)
          ? q.subQuestions
              .filter((sq: any) => sq && (sq.prompt || sq.answer))
              .map((sq: any, sIdx: number) => ({
                id: typeof sq.id === 'string' && sq.id.trim() ? sq.id : `${baseItem.id}-sub-${sIdx + 1}`,
                prompt: String(sq.prompt || '').trim(),
                answer: String(sq.answer || '').trim(),
              }))
          : [];
        baseItem.subQuestions =
          subs.length > 0
            ? subs
            : [
                {
                  id: `${baseItem.id}-sub-1`,
                  prompt: baseItem.prompt || 'Analyze the primary mechanisms illustrated in this scenario.',
                  answer: String(q.answer || q.explanation || '').trim(),
                },
              ];
      } else if (qType === 'coding') {
        const effLang =
          codingLanguage !== 'auto'
            ? codingLanguage
            : typeof q.codingLanguage === 'string' && q.codingLanguage.trim()
            ? q.codingLanguage.trim().toLowerCase()
            : typeof q.optimalSolution?.language === 'string' && q.optimalSolution.language.trim()
            ? q.optimalSolution.language.trim().toLowerCase()
            : 'python';

        baseItem.codingTitle = String(q.codingTitle || baseItem.topic || 'Coding Challenge').trim();
        baseItem.codingLanguage = effLang;
        baseItem.inputFormat = String(q.inputFormat || '').trim();
        baseItem.outputFormat = String(q.outputFormat || '').trim();
        baseItem.operations = Array.isArray(q.operations)
          ? q.operations.map((op: unknown) => String(op).trim()).filter(Boolean)
          : [];
        baseItem.constraints = Array.isArray(q.constraints)
          ? q.constraints.map((c: unknown) => String(c).trim()).filter(Boolean)
          : [];
        baseItem.starterCode = typeof q.starterCode === 'string' ? q.starterCode : '';

        let sampleCases: Array<{ input: string; expectedOutput: string; explanation?: string }> =
          Array.isArray(q.sampleTestCases)
            ? q.sampleTestCases.slice(0, 4).map((tc: any) => ({
                input: String(tc?.input ?? ''),
                expectedOutput: String(tc?.expectedOutput ?? ''),
                explanation: typeof tc?.explanation === 'string' ? tc.explanation : undefined,
              }))
            : [];
        if (sampleCases.length === 0) {
          sampleCases = [{ input: '', expectedOutput: '' }];
        }

        let hiddenCases: Array<{ input: string; expectedOutput: string }> = Array.isArray(
          q.hiddenTestCases
        )
          ? q.hiddenTestCases.slice(0, 12).map((tc: any) => ({
              input: String(tc?.input ?? ''),
              expectedOutput: String(tc?.expectedOutput ?? ''),
            }))
          : [];
        while (hiddenCases.length < 12) {
          const seed = sampleCases[hiddenCases.length % sampleCases.length] || {
            input: '',
            expectedOutput: '',
          };
          hiddenCases.push({ input: seed.input, expectedOutput: seed.expectedOutput });
        }

        const optSol =
          q.optimalSolution && typeof q.optimalSolution === 'object'
            ? {
                language: String(q.optimalSolution.language || effLang).toLowerCase(),
                code: String(q.optimalSolution.code || ''),
                timeComplexity:
                  typeof q.optimalSolution.timeComplexity === 'string'
                    ? q.optimalSolution.timeComplexity
                    : undefined,
                spaceComplexity:
                  typeof q.optimalSolution.spaceComplexity === 'string'
                    ? q.optimalSolution.spaceComplexity
                    : undefined,
                explanation: String(q.optimalSolution.explanation || ''),
              }
            : {
                language: effLang,
                code: '',
                explanation: '',
              };

        // Ground-truth check: run optimalSolution.code across sample + 12 hidden tests so outputs are 100% deterministic
        if (
          optSol.code.trim() &&
          ['python', 'c', 'cpp', 'bash', 'javascript'].includes(effLang)
        ) {
          try {
            const combined = [...sampleCases, ...hiddenCases];
            const verified = await executeBatchTestCasesOnServer(
              effLang,
              optSol.code,
              combined.map((tc) => ({ input: tc.input }))
            );
            if (!verified.compileError && verified.results.length === combined.length) {
              for (let t = 0; t < combined.length; t++) {
                const r = verified.results[t];
                if (r && r.exitCode === 0 && !r.timedOut) {
                  combined[t].expectedOutput = r.stdout.replace(/\r\n/g, '\n').trimEnd();
                }
              }
              sampleCases = combined.slice(0, sampleCases.length);
              hiddenCases = combined.slice(sampleCases.length);
            }
          } catch {
            // Retain LLM-provided expectedOutput if server verification skipped
          }
        }

        baseItem.sampleTestCases = sampleCases;
        baseItem.hiddenTestCases = hiddenCases;
        baseItem.optimalSolution = optSol;
      }

      normalizedQuestions.push(baseItem);
    }

    if (normalizedQuestions.length === 0) {
      return res.status(502).json({
        error: 'The model did not return valid questions for this Quiz configuration. Please try again or switch model.',
      });
    }

    return res.json({
      session: {
        id: `faq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: `${titleBase} - Quiz`,
        createdAt: Date.now(),
        sourceCount: boundedSources.length,
        sourceNames: sourceNames.slice(0, 8),
        modelUsed,
        config: {
          types: selectedTypes,
          count: questionCount,
          difficultyMix,
          codingLanguage,
        },
        questions: normalizedQuestions,
      },
    });
  } catch (err: unknown) {
    const errorMessage = safeErrorMessage(err, 'Failed to generate Quiz');
    console.error('Quiz Error:', errorMessage);
    return res.status(500).json({ error: errorMessage });
  }
});

// Structured Roadmap.sh-Style Mindmap Generator Endpoint
app.post('/api/gemini/mindmap', async (req, res) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      sources?: unknown;
      title?: unknown;
      model?: unknown;
      mode?: unknown;
    };
    const mindmapMode: 'roadmap' | 'revision' =
      body.mode === 'revision' ? 'revision' : 'roadmap';

    const rawSources = Array.isArray(body.sources) ? body.sources : [];
    if (rawSources.length === 0) {
      return res.status(400).json({ error: 'At least one active source is required to generate a Mindmap.' });
    }

    const titleBase =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, 100)
        : 'Research Workspace';

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return res.status(401).json({ error: 'Gemini API key is missing.' });
    }

    const boundedSources = rawSources.slice(0, 120);
    const maxSourceChars = 190_000;
    let totalChars = 0;
    const sourceChunks: string[] = [];
    for (let idx = 0; idx < boundedSources.length; idx++) {
      const s = boundedSources[idx] as { title?: unknown; content?: unknown };
      const sTitle = String(s?.title || `Source ${idx + 1}`).slice(0, 200);
      const remaining = Math.max(0, maxSourceChars - totalChars);
      if (remaining === 0) break;
      const leftCount = Math.max(1, boundedSources.length - idx);
      const fairSlice = Math.max(2500, Math.floor(remaining / leftCount));
      const rawStr = String(s?.content || '');
      const sContent = rawStr.length <= fairSlice ? rawStr : rawStr.slice(0, fairSlice);
      totalChars += sContent.length;
      sourceChunks.push(`[Source ${idx + 1}: ${sTitle}]\n${sContent}`);
    }
    const combinedSources = sourceChunks.join('\n\n');

    const mindmapPrompt =
      mindmapMode === 'revision'
        ? `Build an abstracted Concept Revision Mindmap JSON designed for fast, complete revision of EVERY SINGLE topic and concept across these ${boundedSources.length} source(s) for "${titleBase}".\n` +
          `STRICT REVISION & ABSTRACTION RULES:\n` +
          `1. "title": Clear title ending with "— Concept Revision Mindmap" (e.g. "${titleBase} — Concept Revision Mindmap").\n` +
          `2. "rootLabel": Short 2-5 word core subject anchor.\n` +
          `3. "tracks": 5 to 9 balanced concept clusters covering EVERY chapter, module, and topic proportionally across all sources (never over-focusing on early chapters while skipping later topics).\n` +
          `   - Each track has a concise "title" (2-5 words, NO numbering prefix) and 3 to 7 core topic "nodes".\n` +
          `   - Each node has a crisp "label" (2-6 words naming the exact topic/concept) and 2 to 4 "children" written as brief phrases or crisp single-sentence revision takeaways (4-12 words each) capturing the key definition, rule, mechanism, or contrast.\n` +
          `4. Keep every label abstracted and scannable — zero paragraphs, balanced detail across all topics, and complete source coverage.\n` +
          `5. Return strictly valid JSON matching the schema.\n\nSOURCES:\n${combinedSources}`
        : `Build a clean, roadmap.sh-style sequential Topic Roadmap JSON organizing EVERY key topic, milestone, and subtopic across these ${boundedSources.length} source(s) for "${titleBase}".\n` +
          `STRICT ROADMAP DESIGN RULES:\n` +
          `1. "title": Clear title ending with "— Topic Roadmap" (e.g. "${titleBase} — Topic Roadmap").\n` +
          `2. "rootLabel": Short 2-5 word core subject anchor.\n` +
          `3. "tracks": 5 to 9 sequential milestone tracks spanning EVERY topic proportionally across all sources.\n` +
          `   - Each track has a crisp "title" (2-5 words, NO numbering prefix) and 3 to 6 core "nodes".\n` +
          `   - Each node has a concise "label" (2-6 words max) and 2 to 4 "children" written as brief learning phrases or short crisp one-line descriptions (3-10 words each) so every single topic gets balanced detail.\n` +
          `4. Merge duplicates cleanly across sources and maintain logical progression from foundations -> mechanisms -> applications.\n` +
          `5. Return strictly valid JSON matching the schema.\n\nSOURCES:\n${combinedSources}`;

    const mindmapSystemInstruction =
      mindmapMode === 'revision'
        ? 'You are a curriculum distiller creating abstracted Concept Revision Mindmaps. Cover EVERY single topic in balanced detail using brief phrases and short one-sentence takeaways (no long paragraphs). Output strictly valid JSON matching {"title","rootLabel","tracks"}.'
        : 'You are an information architect specializing in clean roadmap.sh Topic Roadmaps. Cover EVERY topic cleanly in logical sequence with crisp labels and brief phrases (no long paragraphs). Output strictly valid JSON matching {"title","rootLabel","tracks"}.';

    const interactionsSchema = {
      type: 'object',
      properties: {
        title: { type: 'string' },
        rootLabel: { type: 'string' },
        tracks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              nodes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    children: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                  },
                  required: ['label'],
                },
              },
            },
            required: ['title', 'nodes'],
          },
        },
      },
      required: ['title', 'rootLabel', 'tracks'],
    };

    const legacySchema = {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        rootLabel: { type: Type.STRING },
        tracks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              nodes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    children: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['label'],
                },
              },
            },
            required: ['title', 'nodes'],
          },
        },
      },
      required: ['title', 'rootLabel', 'tracks'],
    };

    const requestedModel = typeof body.model === 'string' ? body.model : 'gemini-helium';
    const primaryModel = mapServerModel(requestedModel);
    const candidateModels = buildServerCandidateModels(primaryModel);

    let rawText = '';
    let modelUsed = primaryModel;

    if (vertexKeyCache.get(apiKey) === 'aiplatform') {
      const vxRes = await callVertexExpressRest(
        apiKey,
        candidateModels[0] || primaryModel,
        mindmapPrompt,
        {
          systemInstruction: mindmapSystemInstruction,
          responseMimeType: 'application/json',
          responseSchema: legacySchema,
          thinkingConfig: { thinkingLevel: 'LOW' },
        },
        {
          candidateModels,
          timeoutMs: 95_000,
          overallBudgetMs: 145_000,
        }
      );
      rawText = vxRes.text;
      modelUsed = vxRes.modelUsed;
    } else {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      let interactionText = '';
      for (const candidate of candidateModels.slice(0, 3)) {
        try {
          const interaction: any = await withAttemptTimeout(
            ai.interactions.create({
              model: candidate,
              input: mindmapPrompt,
              system_instruction: mindmapSystemInstruction,
              store: false,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: interactionsSchema,
              },
            } as any),
            85_000,
            `Mindmap (${candidate})`
          );
          if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
            interactionText = interaction.output_text.trim();
            modelUsed = candidate;
            break;
          }
        } catch (err: any) {
          const msg = String(err?.message || '');
          const status = Number(err?.status || err?.code || 0) || undefined;
          if (isAuthErrorStatus(status, msg)) {
            throw err;
          }
        }
      }

      if (interactionText) {
        rawText = interactionText;
      } else {
        const fallback = await generateWithModelFallback(
          ai,
          candidateModels[0] || primaryModel,
          mindmapPrompt,
          {
            systemInstruction: mindmapSystemInstruction,
            responseMimeType: 'application/json',
            responseSchema: legacySchema,
          },
          {
            candidateModels,
            perAttemptTimeoutMs: 95_000,
            overallBudgetMs: 145_000,
            thinkingLevelOverride: ThinkingLevel.LOW,
          }
        );
        rawText = (fallback.response.text || '').trim();
        modelUsed = fallback.modelUsed;
      }
    }

    const stripped = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    let outline: Record<string, any> | null = null;
    try {
      outline = JSON.parse(stripped);
    } catch {
      const m = stripped.match(/\{[\s\S]*\}/);
      if (m) {
        try {
          outline = JSON.parse(m[0]);
        } catch {
          outline = null;
        }
      }
    }

    if (!outline || !Array.isArray(outline.tracks) || outline.tracks.length === 0) {
      return res.status(502).json({ error: 'The model did not return a valid Mindmap outline. Please try again.' });
    }

    return res.json({
      outline,
      modelUsed,
    });
  } catch (err: unknown) {
    const errorMessage = safeErrorMessage(err, 'Failed to generate Mindmap');
    console.error('Mindmap Error:', errorMessage);
    return res.status(500).json({ error: errorMessage });
  }
});

// Exam Schedule Photo Decoder Endpoint (Multimodal Gemini Vision -> Structured JSON)
app.post('/api/gemini/decode-exam-schedule', async (req, res) => {
  try {
    const { imageDataUrl, mimeType: explicitMime } = req.body as {
      imageDataUrl?: string;
      mimeType?: string;
    };

    if (!imageDataUrl || typeof imageDataUrl !== 'string' || !imageDataUrl.includes('base64,')) {
      return res.status(400).json({ error: 'A valid base64 imageDataUrl of the exam schedule is required.' });
    }
    if (imageDataUrl.length > 20_000_000) {
      return res.status(413).json({ error: 'Exam schedule image exceeds the maximum supported size.' });
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return res.status(401).json({
        error: 'Gemini API key is missing. Configure GEMINI_API_KEY in Secrets or Settings.',
      });
    }

    const [header, base64Data] = imageDataUrl.split('base64,');
    let mimeType = explicitMime || '';
    if (!mimeType || !mimeType.includes('/')) {
      const match = header.match(/data:([^;]+);/);
      mimeType = match?.[1] || 'image/png';
    }
    if (!isAllowedMediaMime(mimeType)) {
      return res.status(400).json({ error: 'Unsupported image format. Please upload PNG, JPEG, WEBP, GIF, or PDF.' });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const extractionPrompt =
      'Inspect this exam schedule image carefully. Extract every individual exam row or entry visible in the photo. ' +
      'For each exam, normalize the date to YYYY-MM-DD when the year/month/day can be determined (otherwise keep the exact readable date string), ' +
      'preserve the course code/subject name, exam paper/type title, exam time window, venue/room/hall (if visible), and any seat/instructions notes.';

    const contents = {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64Data.trim(),
          },
        },
        {
          text: extractionPrompt,
        },
      ],
    };

    const config = {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          exams: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                course: { type: Type.STRING, description: 'Course code or subject name' },
                title: { type: Type.STRING, description: 'Exam title or paper description' },
                date: { type: Type.STRING, description: 'Exam date (YYYY-MM-DD if known)' },
                time: { type: Type.STRING, description: 'Start and end time or session slot' },
                venue: { type: Type.STRING, description: 'Exam room, hall, or location' },
                notes: { type: Type.STRING, description: 'Seat number, reporting time, or extra notes' },
              },
              required: ['course', 'title', 'date', 'time'],
            },
          },
        },
        required: ['exams'],
      },
    };

    if (vertexKeyCache.get(apiKey) === 'aiplatform') {
      const vertexResult = await callVertexExpressRest(apiKey, 'gemini-4-hydrogen', contents, config);
      const rawVertex = vertexResult.text.trim();
      let parsedVertex: { exams?: Array<Record<string, string>> } = { exams: [] };
      try {
        parsedVertex = JSON.parse(rawVertex);
      } catch {
        const jsonMatch = rawVertex.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          parsedVertex = JSON.parse(jsonMatch[0]);
        }
      }
      return res.json({
        exams: Array.isArray(parsedVertex.exams) ? parsedVertex.exams : [],
        modelUsed: vertexResult.modelUsed,
      });
    }

    const candidateModels = ['gemini-4-hydrogen', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
    let response: any = null;
    let modelUsed = candidateModels[0];
    let lastError: any = null;

    for (const modelName of candidateModels) {
      try {
        response = await withAbortableTimeout(
          (signal) =>
            ai.models.generateContent({
              model: modelName,
              contents,
              config: { ...config, abortSignal: signal },
            }),
          65_000,
          `Exam decoder ${modelName}`
        );
        modelUsed = modelName;
        break;
      } catch (err: any) {
        lastError = err;
        const msg = String(err?.message || err);
        const status = err?.status ?? err?.code;
        if (isAuthErrorStatus(typeof status === 'number' ? status : undefined, msg)) {
          throw err;
        }
      }
    }

    if (!response) {
      throw lastError || new Error('Failed to decode exam schedule image.');
    }

    const rawText = (response.text ?? '{}').trim();
    let parsed: { exams?: Array<Record<string, string>> } = { exams: [] };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]);
      }
    }

    const exams = Array.isArray(parsed.exams) ? parsed.exams : [];
    return res.json({ exams, modelUsed });
  } catch (err: unknown) {
    const errorMessage = safeErrorMessage(err, 'Failed to decode exam schedule image');
    console.error('Exam Schedule Decode Error:', errorMessage);
    return res.status(500).json({ error: errorMessage });
  }
});

// Multimodal AI Timetable Photo Decoder Endpoint
app.post('/api/gemini/decode-timetable', async (req, res) => {
  try {
    const { imageDataUrl, mimeType: explicitMime, imageParts, isWidePanoramic } = req.body as {
      imageDataUrl?: string;
      mimeType?: string;
      imageParts?: Array<{ dataUrl?: string; mimeType?: string; label?: string }>;
      isWidePanoramic?: boolean;
    };

    const rawInputs =
      Array.isArray(imageParts) && imageParts.length > 0
        ? imageParts.filter((p) => p?.dataUrl && String(p.dataUrl).includes('base64,'))
        : imageDataUrl && typeof imageDataUrl === 'string' && imageDataUrl.includes('base64,')
        ? [{ dataUrl: imageDataUrl, mimeType: explicitMime, label: 'full' }]
        : [];

    if (rawInputs.length === 0) {
      return res.status(400).json({ error: 'A valid base64 imageDataUrl of the timetable is required.' });
    }
    const totalPayloadChars = rawInputs.reduce((sum, item) => sum + String(item?.dataUrl || '').length, 0);
    if (totalPayloadChars > 24_000_000) {
      return res.status(413).json({ error: 'Timetable image payload exceeds the maximum supported size.' });
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return res.status(401).json({
        error: 'Gemini API key is missing. Configure GEMINI_API_KEY in Secrets or Settings.',
      });
    }

    const mediaParts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
    for (const part of rawInputs.slice(0, 6)) {
      const urlStr = String(part.dataUrl || '');
      const [header, base64Data] = urlStr.split('base64,');
      if (!base64Data) continue;
      let mimeType = part.mimeType || explicitMime || '';
      if (!mimeType || !mimeType.includes('/')) {
        const match = header.match(/data:([^;]+);/);
        mimeType = match?.[1] || 'image/png';
      }
      if (!isAllowedMediaMime(mimeType)) {
        continue;
      }
      if (part.label && rawInputs.length > 1) {
        mediaParts.push({ text: `[Image view: ${String(part.label).slice(0, 60)}]` });
      }
      mediaParts.push({
        inlineData: {
          mimeType,
          data: base64Data.trim(),
        },
      });
    }
    if (mediaParts.length === 0) {
      return res.status(400).json({ error: 'Unsupported timetable image format. Please upload PNG, JPEG, WEBP, GIF, or PDF.' });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const multiViewNote =
      rawInputs.length > 1 || isWidePanoramic
        ? 'You are provided zoomed left and right views (each keeping the weekday/header labels on the left) plus the full overview so every small cell is legible. Align every class accurately to its row weekday and its column Start/End header times across the full table, and output each unique class ONCE without duplicates. '
        : '';

    const extractionPrompt =
      'Inspect this weekly university/school timetable grid carefully and extract EVERY SINGLE scheduled class block across ALL days (Mon through Sun) and ALL time columns. ' +
      'NEVER stop after 1 class or 1 day—scan every row and every column from start to finish! ' +
      multiViewNote +
      'STEP 1 — Read the Start/End time header row left-to-right into "timeColumns" with 1-based "colIndex", 24-hour "startTime" (HH:MM), "endTime" (HH:MM), and "isBreak" (true for Lunch/Break). ' +
      'STEP 2 — For each weekday row (Mon, Tue, Wed, Thu, Fri, Sat, Sun), check EVERY time column left-to-right: ' +
      '• SKIP/IGNORE free/empty slots that only show short slot codes (letters + 1-2 digits like A11, A13, A21, B11, B13, A23, C11, D24, E14, TA1, TAA1, L31+L32) or "Lunch"/"THEORY". ' +
      '• EXTRACT every actual class cell (highlighted or containing a course code/title such as A11-MAT3003-LT-AB02-418-ALL, B21-EEE1001-LTP-AB-303-ALL, C13-SST1003-P-AB02-003-ALL, etc.). ' +
      '• For slot-grid cells, copy the verbatim text into "rawCellText", DROP ALL slot codes (A11, A13, A21, B21, C13, E14, etc.), DROP type tags (LT, LTP, P, L, T) after mapping kind (P -> Lab, T -> Tutorial, LT/LTP/L -> Lecture), DROP trailing "-ALL", put ONLY the course code (e.g. MAT3003) in "subject", and put ONLY the room code (e.g. AB02-418, AB-303, CR-016) in "room". ' +
      '• Make sure "colIndex", "startTime", and "endTime" match the exact vertical column the cell sits under.';

    const contents = {
      parts: [
        ...mediaParts,
        {
          text: extractionPrompt,
        },
      ],
    };

    const baseConfig: Record<string, any> = {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          timeColumns: {
            type: Type.ARRAY,
            description: 'Ordered header time columns read left-to-right.',
            items: {
              type: Type.OBJECT,
              properties: {
                colIndex: { type: Type.INTEGER, description: '1-based column index left-to-right' },
                startTime: { type: Type.STRING, description: '24-hour HH:MM start time' },
                endTime: { type: Type.STRING, description: '24-hour HH:MM end time' },
                isBreak: { type: Type.BOOLEAN, description: 'True if Lunch or Break column' },
              },
              required: ['colIndex', 'startTime', 'endTime'],
            },
          },
          slots: {
            type: Type.ARRAY,
            description: 'ALL non-empty scheduled classes across EVERY day and EVERY time column.',
            items: {
              type: Type.OBJECT,
              properties: {
                day: { type: Type.STRING, description: 'Weekday short name: Mon, Tue, Wed, Thu, Fri, Sat, or Sun' },
                colIndex: { type: Type.INTEGER, description: 'Matching 1-based colIndex from timeColumns' },
                startTime: { type: Type.STRING, description: '24-hour HH:MM start time from column header' },
                endTime: { type: Type.STRING, description: '24-hour HH:MM end time from column header' },
                rawCellText: { type: Type.STRING, description: 'Exact verbatim text in the table cell' },
                subject: { type: Type.STRING, description: 'Course code (e.g. MAT3003) or subject name ONLY' },
                room: { type: Type.STRING, description: 'Room/location ONLY (e.g. AB02-418, AB-303)' },
                kind: { type: Type.STRING, description: 'Lecture, Lab, Tutorial, or Study' },
              },
              required: ['day', 'subject', 'kind'],
            },
          },
        },
        required: ['slots'],
      },
    };

    const parsePayload = (raw: string) => {
      let parsed: { timeColumns?: any[]; slots?: Array<Record<string, any>> } = { slots: [] };
      try {
        parsed = JSON.parse(raw);
      } catch {
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          parsed = JSON.parse(jsonMatch[0]);
        }
      }
      return sanitizeDecodedTimetableSlots(parsed.slots, 'Mon', parsed.timeColumns);
    };

    if (vertexKeyCache.get(apiKey) === 'aiplatform') {
      const vertexResult = await callVertexExpressRest(apiKey, 'gemini-4-hydrogen', contents, baseConfig);
      return res.json({
        slots: parsePayload(vertexResult.text.trim()),
        modelUsed: vertexResult.modelUsed,
      });
    }

    const candidateModels = ['gemini-4-hydrogen', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
    let response: any = null;
    let modelUsed = candidateModels[0];
    let lastError: any = null;

    for (const modelName of candidateModels) {
      const richConfig: Record<string, any> = {
        ...baseConfig,
        mediaResolution: MediaResolution.MEDIA_RESOLUTION_HIGH,
        ...(modelName === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
      };

      try {
        response = await withAbortableTimeout(
          (signal) =>
            ai.models.generateContent({
              model: modelName,
              contents,
              config: { ...richConfig, abortSignal: signal },
            }),
          85_000,
          `Timetable decoder ${modelName}`
        );
        modelUsed = modelName;
        break;
      } catch (err: any) {
        lastError = err;
        const msg = String(err?.message || err);
        const status = err?.status ?? err?.code;
        if (isAuthErrorStatus(typeof status === 'number' ? status : undefined, msg)) {
          throw err;
        }
        // Retry same model with plain baseConfig if mediaResolution/thinkingConfig isn't supported on that endpoint
        if (status === 400 || msg.toLowerCase().includes('resolution') || msg.toLowerCase().includes('thinking')) {
          try {
            response = await withAbortableTimeout(
              (signal) =>
                ai.models.generateContent({
                  model: modelName,
                  contents,
                  config: { ...baseConfig, abortSignal: signal },
                }),
              65_000,
              `Timetable fallback ${modelName}`
            );
            modelUsed = modelName;
            break;
          } catch (fallbackErr: any) {
            lastError = fallbackErr;
          }
        }
      }
    }

    if (!response) {
      throw lastError || new Error('Failed to decode timetable image.');
    }

    const rawText = (response.text ?? '{}').trim();
    const slots = parsePayload(rawText);
    return res.json({ slots, modelUsed });
  } catch (err: unknown) {
    const errorMessage = safeErrorMessage(err, 'Failed to decode timetable image');
    console.error('Timetable Decode Error:', errorMessage);
    return res.status(500).json({ error: errorMessage });
  }
});

// Live Multimodal Syllabus Image/PDF to Card Generation Stream Endpoint (SSE + NDJSON)
app.post('/api/gemini/decode-syllabus-stream', async (req, res) => {
  try {
    const {
      imageDataUrl,
      mimeType: explicitMime,
      targetCourseName,
      targetCourseCode,
      existingCourses = [],
    } = req.body as {
      imageDataUrl?: string;
      mimeType?: string;
      targetCourseName?: string;
      targetCourseCode?: string;
      existingCourses?: Array<{ code?: string; name?: string }>;
    };

    if (!imageDataUrl || typeof imageDataUrl !== 'string' || !imageDataUrl.includes('base64,')) {
      return res.status(400).json({ error: 'A valid base64 image or PDF of the syllabus is required.' });
    }
    if (imageDataUrl.length > 20_000_000) {
      return res.status(413).json({ error: 'Syllabus file exceeds the maximum supported size.' });
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return res.status(401).json({
        error: 'Gemini API key is missing. Configure GEMINI_API_KEY in Secrets or Settings.',
      });
    }

    const [header, base64Data] = imageDataUrl.split('base64,');
    let mimeType = explicitMime || '';
    if (!mimeType || !mimeType.includes('/')) {
      const match = header.match(/data:([^;]+);/);
      mimeType = match?.[1] || 'image/png';
    }
    if (!isAllowedMediaMime(mimeType)) {
      return res.status(400).json({
        error: 'Unsupported syllabus file format. Please upload PNG, JPEG, WEBP, GIF, or PDF.',
      });
    }

    const cleanTargetName = typeof targetCourseName === 'string' ? targetCourseName.trim().slice(0, 140) : '';
    const cleanTargetCode = typeof targetCourseCode === 'string' ? targetCourseCode.trim().slice(0, 40) : '';

    const existingList = Array.isArray(existingCourses)
      ? existingCourses
          .slice(0, 30)
          .map((c) => [c?.code, c?.name].filter(Boolean).join(' - ').trim())
          .filter(Boolean)
      : [];

    const targetHint = cleanTargetName
      ? `The user wants extracted topics added to the active course: ${cleanTargetCode ? `${cleanTargetCode} - ` : ''}${cleanTargetName}. Use that exact courseCode and courseName unless the image explicitly lists multiple distinct courses.\n`
      : existingList.length > 0
      ? `Existing courses in the tracker (reuse exact code/name if the syllabus matches one): ${existingList.join(', ')}.\n`
      : '';

    const extractionPrompt =
      'Inspect this syllabus, course outline, or curriculum image/document carefully and extract EVERY course and EVERY syllabus unit, module, chapter, or topic in order.\n' +
      targetHint +
      'OUTPUT FORMAT (CRITICAL — STRICT NDJSON ONLY, NO MARKDOWN FENCES, NO EXTRA TEXT):\n' +
      'Emit ONE compact JSON object per line as you read through the document top-to-bottom:\n' +
      '1. Before listing topics for a course, emit one course line:\n' +
      '{"type":"course","code":"COURSE_CODE_OR_EMPTY","name":"Clean Course Title"}\n' +
      '2. Then emit one line per distinct unit/module/topic/chapter (concise, readable study card title, 4-140 chars):\n' +
      '{"type":"topic","courseCode":"COURSE_CODE_OR_EMPTY","courseName":"Clean Course Title","title":"Unit 1: Topic Title"}\n' +
      'Rules:\n' +
      '- Never wrap output in ```json fences or arrays. Strictly one valid JSON object per line.\n' +
      '- Break dense multi-topic paragraphs or comma-separated module subtopics into clean, trackable topic cards (aim for granular study units, typically 4 to 25 topics per course).\n' +
      '- If no course name is visible in the image, infer a clear subject title from the topics (e.g. "Linear Algebra" or "Operating Systems").';

    const contents = {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64Data.trim(),
          },
        },
        {
          text: extractionPrompt,
        },
      ],
    };

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    let clientDisconnected = false;
    req.on('close', () => {
      clientDisconnected = true;
    });

    const emitEvent = (payload: Record<string, unknown>) => {
      if (clientDisconnected || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    emitEvent({ type: 'status', message: 'Scanning syllabus image with Gemini Vision...' });

    let lineBuffer = '';
    let emittedCourses = 0;
    let emittedTopics = 0;

    const processLine = (rawLine: string) => {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith('```') || trimmed === '[' || trimmed === ']') return;
      const start = trimmed.indexOf('{');
      const end = trimmed.lastIndexOf('}');
      if (start === -1 || end <= start) return;
      try {
        const obj = JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
        const kind = String(obj.type || '').toLowerCase();
        if (kind === 'course') {
          const name = String(obj.name || obj.courseName || '').trim().slice(0, 160);
          const code = String(obj.code || obj.courseCode || '').trim().slice(0, 40);
          if (name || code) {
            emittedCourses += 1;
            emitEvent({
              type: 'course',
              code,
              name: name || code,
            });
          }
        } else if (kind === 'topic') {
          const title = String(obj.title || obj.topic || '').trim().slice(0, 220);
          const courseName = String(obj.courseName || obj.name || cleanTargetName || '').trim().slice(0, 160);
          const courseCode = String(obj.courseCode || obj.code || cleanTargetCode || '').trim().slice(0, 40);
          if (title) {
            emittedTopics += 1;
            emitEvent({
              type: 'topic',
              courseCode,
              courseName: courseName || courseCode || 'Scanned Syllabus',
              title,
            });
          }
        }
      } catch {
        // Ignore partial or malformed non-JSON lines
      }
    };

    const flushBuffer = (final = false) => {
      const lines = lineBuffer.split(/\r?\n/);
      lineBuffer = final ? '' : (lines.pop() ?? '');
      for (const line of lines) {
        processLine(line);
      }
      if (final && lineBuffer.trim()) {
        processLine(lineBuffer);
        lineBuffer = '';
      }
    };

    if (vertexKeyCache.get(apiKey) === 'aiplatform') {
      const vertexResult = await callVertexExpressRest(apiKey, 'gemini-4-hydrogen', contents, {});
      lineBuffer = vertexResult.text || '';
      flushBuffer(true);
      emitEvent({
        type: 'done',
        modelUsed: vertexResult.modelUsed,
        coursesCount: emittedCourses,
        topicsCount: emittedTopics,
      });
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const candidateModels = ['gemini-4-hydrogen', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
    let modelUsed = candidateModels[0];
    let streamed = false;
    let lastError: unknown = null;

    for (const modelName of candidateModels) {
      try {
        const stream = await ai.models.generateContentStream({
          model: modelName,
          contents,
          config:
            modelName === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : undefined,
        });
        modelUsed = modelName;
        for await (const chunk of stream) {
          if (clientDisconnected) break;
          const text = chunk.text;
          if (text) {
            lineBuffer += text;
            flushBuffer(false);
          }
        }
        flushBuffer(true);
        streamed = true;
        break;
      } catch (err: any) {
        lastError = err;
        const msg = String(err?.message || err);
        const status = err?.status ?? err?.code;
        if (isAuthErrorStatus(typeof status === 'number' ? status : undefined, msg)) {
          throw err;
        }
      }
    }

    if (!streamed) {
      throw lastError || new Error('Failed to decode syllabus image.');
    }

    emitEvent({
      type: 'done',
      modelUsed,
      coursesCount: emittedCourses,
      topicsCount: emittedTopics,
    });
    if (!res.writableEnded) {
      res.write('data: [DONE]\n\n');
      res.end();
    }
  } catch (err: unknown) {
    const errorMessage = safeErrorMessage(err, 'Failed to decode syllabus image');
    console.error('Syllabus Stream Decode Error:', errorMessage);
    if (!res.headersSent) {
      return res.status(500).json({ error: errorMessage });
    }
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ type: 'error', error: errorMessage })}\n\n`);
      res.end();
    }
  }
});

const SERVER_DOING_FILTER_PATTERNS: RegExp[] = [
  /^(?:user\s+)?(?:is\s+|was\s+|has\s+been\s+|currently\s+)?(?:studying|working\s+on|preparing\s+for|reviewing|reading|writing|building|making|creating|doing|solving|debugging|fixing|researching|exploring|looking\s+up|searching\s+for|asking\s+about|asked\s+about|inquired\s+about|wants\s+to|wanted\s+to|trying\s+to|planning\s+to|needs\s+help\s+with|adding|appending|saving|editing|updating|taking\s+notes|completing|finishing|submitting)\b/i,
  /\b(?:asked\s+(?:me|gemini|eclipse|for|about)|requested\s+(?:a|an|to)|wants\s+(?:a|an|me|to)\s+(?:add|make|create|draw|generate|write|explain|summarize|solve))\b/i,
  /\b(?:homework|assignment|quiz\s+tomorrow|exam\s+(?:on|next|this|tomorrow|friday|monday|tuesday|wednesday|thursday|saturday|sunday)|midterm\s+(?:on|next|this)|due\s+(?:on|tomorrow|next|tonight)|chapter\s+\d+|lecture\s+\d+|module\s+\d+|problem\s+\d+|question\s+\d+|slide\s+\d+|page\s+\d+)\b/i,
  /\b(?:today|yesterday|tomorrow|this\s+week|next\s+week|tonight|right\s+now|at\s+the\s+moment)\b/i,
];

function filterCharacteristicMemories(
  raw: Array<{ text: string; category?: string }> | undefined
): Array<{ text: string; category: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => {
      if (!item || typeof item.text !== 'string') return false;
      const t = item.text.trim();
      if (t.length < 8) return false;
      return !SERVER_DOING_FILTER_PATTERNS.some((re) => re.test(t));
    })
    .slice(0, 2)
    .map((item) => ({
      text: item.text.trim().slice(0, 180),
      category:
        item.category === 'trait' ||
        item.category === 'style' ||
        item.category === 'preference' ||
        item.category === 'background'
          ? item.category
          : 'trait',
    }));
}

// Functional User Characteristic Extraction Endpoint (powers Settings -> Adaptive Memory)
// Strictly learns enduring user CHARACTERISTICS (traits, learning style, communication preferences), NOT user's doings.
app.post('/api/gemini/learn-memory', async (req, res) => {
  try {
    const {
      userMessage = '',
      assistantReply = '',
      memoryLevel = 65,
      existingMemories = [],
    } = req.body as {
      userMessage?: string;
      assistantReply?: string;
      memoryLevel?: number;
      existingMemories?: string[];
    };

    const level = Math.max(0, Math.min(100, Math.round(Number(memoryLevel) || 0)));
    if (level <= 0 || !userMessage || typeof userMessage !== 'string' || userMessage.trim().length < 10) {
      return res.json({ memories: [] });
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return res.status(401).json({ error: 'Gemini API key is missing.' });
    }

    const sensitivityRule =
      level <= 35
        ? 'CONSERVATIVE mode: Only extract enduring personal traits or communication/learning preferences the user EXPLICITLY states about themselves (e.g., "Prefers concise bullet takeaways", "Visual learner who grasps ideas via diagrams"). If the message is just a task or question with no explicit personal characteristic, return [].'
        : level <= 70
        ? 'BALANCED mode: Extract clear enduring characteristics of the user—how they think, learn, or prefer to communicate (e.g., "Prefers first-principles intuition before formal math", "Direct communicator who dislikes filler", "Detail-oriented and analytical"). Return [] if the message only describes a task/topic.'
        : 'DEEP adaptive mode: Infer subtle, enduring cognitive traits, reasoning style, communication preferences, tone preferences, and lasting aptitudes revealed by how the user communicates (e.g., "Thinks visually and responds well to concrete analogies", "Appreciates brisk, candid feedback over formal politeness"). Still return [] if there is no enduring trait.';

    const existingBlock =
      Array.isArray(existingMemories) && existingMemories.length > 0
        ? `Already saved characteristics (DO NOT repeat or duplicate these):\n${existingMemories
            .slice(0, 30)
            .map((m) => `- ${m}`)
            .join('\n')}`
        : 'No saved characteristics yet.';

    const extractionPrompt =
      `CRITICAL RULE — CHARACTERISTICS ONLY, NEVER DOINGS:\n` +
      `- EXTRACT ONLY enduring user characteristics: personality traits, cognitive/learning style, communication & tone preferences, preferred explanation depth/format, and lasting aptitudes.\n` +
      `- STRICTLY FORBIDDEN (NEVER EXTRACT — return [] instead): What the user is currently doing, studying, building, working on, asking about, adding to notes, preparing for, homework, assignments, projects, exams, chapters, one-off requests, or chat topics (e.g., NEVER save "Studying photosynthesis", "Working on an OS assignment", "Asked about quantum mechanics", "Preparing for midterm", or "Wants a diagram in notes").\n\n` +
      `${sensitivityRule}\n\n` +
      `${existingBlock}\n\n` +
      `Analyze the latest user message below and return 0 to 2 concise, enduring characteristic statements about WHO the user is or HOW they learn/communicate (NOT what they are doing). Most task/question messages should return {"memories":[]}.\n\n` +
      `User Message:\n${userMessage.slice(0, 2000)}\n` +
      (assistantReply ? `\nAssistant Context Summary:\n${String(assistantReply).slice(0, 600)}` : '');

    const config = {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          memories: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: {
                  type: Type.STRING,
                  description: 'Concise enduring characteristic about the user (10-140 chars). Never a task, topic, or activity.',
                },
                category: {
                  type: Type.STRING,
                  description: 'One of: trait, style, preference, background',
                },
              },
              required: ['text', 'category'],
            },
          },
        },
        required: ['memories'],
      },
    };

    if (vertexKeyCache.get(apiKey) === 'aiplatform') {
      const vertexRes = await callVertexExpressRest(apiKey, 'gemini-3.5-flash-lite', extractionPrompt, config);
      let parsed: { memories?: Array<{ text: string; category?: string }> } = { memories: [] };
      try {
        parsed = JSON.parse(vertexRes.text.trim());
      } catch {
        const m = vertexRes.text.match(/\{[\s\S]*\}/);
        if (m) parsed = JSON.parse(m[0]);
      }
      return res.json({ memories: filterCharacteristicMemories(parsed.memories) });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const { response } = await generateWithModelFallback(
      ai,
      'gemini-3.5-flash-lite',
      extractionPrompt,
      config
    );

    const rawText = (response?.text ?? '{}').trim();
    let parsed: { memories?: Array<{ text: string; category?: string }> } = { memories: [] };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const m = rawText.match(/\{[\s\S]*\}/);
      if (m) parsed = JSON.parse(m[0]);
    }

    return res.json({
      memories: filterCharacteristicMemories(parsed.memories),
    });
  } catch (err) {
    console.warn('Memory learning endpoint warning:', safeErrorMessage(err, 'Memory extraction failed'));
    return res.json({ memories: [] });
  }
});

app.post('/api/code/run', async (req, res) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      language?: unknown;
      code?: unknown;
      stdin?: unknown;
    };

    const language = typeof body.language === 'string' ? body.language.trim() : '';
    const code = typeof body.code === 'string' ? body.code : '';
    const stdin = typeof body.stdin === 'string' ? body.stdin : '';

    if (!language) {
      return res.status(400).json({ error: 'Programming language is required.' });
    }
    if (!code.trim()) {
      return res.json({
        status: 'error',
        stdout: '',
        stderr: 'Nothing to run — enter some code first.',
        durationMs: 0,
        runtimeLabel: language.toUpperCase(),
      });
    }
    if (code.length > 150_000) {
      return res.status(400).json({ error: 'Code payload exceeds 150 KB limit.' });
    }
    if (stdin.length > 64_000) {
      return res.status(400).json({ error: 'Standard input (stdin) exceeds 64 KB limit.' });
    }

    const result = await executeCodeOnServer(language, code, stdin);
    return res.json(result);
  } catch (err) {
    return res.json({
      status: 'error',
      stdout: '',
      stderr: safeErrorMessage(err, 'Failed to execute code snippet.'),
      durationMs: 0,
      runtimeLabel: 'Sandbox',
    });
  }
});

// Real-Time Interactive PTY Code Session Streaming (VS Code Integrated Terminal)
app.post('/api/code/session/start', async (req, res) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      language?: unknown;
      code?: unknown;
    };
    const language = typeof body.language === 'string' ? body.language.trim() : '';
    const code = typeof body.code === 'string' ? body.code : '';

    if (!language) {
      return res.status(400).json({ error: 'Programming language is required.' });
    }
    if (code.length > 150_000) {
      return res.status(400).json({ error: 'Code payload exceeds 150 KB limit.' });
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;
    const writeEvent = (ev: unknown) => {
      if (closed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
    };

    const handle = await startInteractiveCodeSession(language, code, (ev) => {
      writeEvent(ev);
      if (ev.type === 'exit' && !closed && !res.writableEnded) {
        closed = true;
        res.end();
      }
    });

    req.on('close', () => {
      if (!closed) {
        closed = true;
        handle.cancel();
      }
    });
  } catch (err) {
    if (!res.headersSent) {
      return res.status(500).json({ error: safeErrorMessage(err, 'Failed to start interactive session.') });
    }
    res.write(
      `data: ${JSON.stringify({
        type: 'stderr',
        data: safeErrorMessage(err, 'Interactive session error.'),
      })}\n\n`
    );
    res.write(`data: ${JSON.stringify({ type: 'exit', exitCode: 1, durationMs: 0 })}\n\n`);
    res.end();
  }
});

app.post('/api/code/session/:sessionId/stdin', (req, res) => {
  const sessionId = String(req.params.sessionId || '').trim();
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
    data?: unknown;
    eof?: unknown;
  };
  if (!sessionId) {
    return res.status(400).json({ error: 'Session ID is required.' });
  }
  const ok = writeToInteractiveCodeSession(sessionId, {
    data: typeof body.data === 'string' ? body.data.slice(0, 16_384) : undefined,
    eof: Boolean(body.eof),
  });
  if (!ok) {
    return res.status(404).json({ error: 'Active terminal session not found.' });
  }
  return res.json({ ok: true });
});

app.post('/api/code/session/:sessionId/kill', (req, res) => {
  const sessionId = String(req.params.sessionId || '').trim();
  if (!sessionId) {
    return res.status(400).json({ error: 'Session ID is required.' });
  }
  const ok = killInteractiveCodeSession(sessionId);
  return res.json({ ok });
});

// Compiled-Once Batch Test Case Evaluator (Source FAQ 12 Hidden Test Cases)
app.post('/api/code/evaluate', async (req, res) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      language?: unknown;
      code?: unknown;
      testCases?: unknown;
    };
    const language = typeof body.language === 'string' ? body.language.trim() : '';
    const code = typeof body.code === 'string' ? body.code : '';
    const rawCases = Array.isArray(body.testCases) ? body.testCases : [];

    if (!language) {
      return res.status(400).json({ error: 'Programming language is required.' });
    }
    if (code.length > 150_000) {
      return res.status(400).json({ error: 'Code payload exceeds 150 KB limit.' });
    }
    if (rawCases.length === 0 || rawCases.length > 20) {
      return res.status(400).json({ error: 'testCases must contain between 1 and 20 test cases.' });
    }

    const sanitizedCases = rawCases.map((tc: any) => ({
      input: typeof tc?.input === 'string' ? tc.input.slice(0, 32_000) : '',
    }));

    const evaluation = await executeBatchTestCasesOnServer(language, code, sanitizedCases);
    return res.json(evaluation);
  } catch (err) {
    return res.status(500).json({
      error: safeErrorMessage(err, 'Batch test case evaluation failed.'),
    });
  }
});

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';
  const staticRoot = path.resolve(__dirname, isProduction ? 'dist' : 'public');

  app.get(['/privacy', '/privacy.html'], (_req, res) => {
    res.sendFile(path.join(staticRoot, 'privacy.html'));
  });
  app.get(['/terms', '/terms.html'], (_req, res) => {
    res.sendFile(path.join(staticRoot, 'terms.html'));
  });
  app.get('/aether-logo.svg', (_req, res) => {
    res.type('image/svg+xml');
    res.sendFile(path.join(staticRoot, 'aether-logo.svg'));
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on port ${PORT}`);
  });
  httpServer.requestTimeout = 480_000;
  httpServer.keepAliveTimeout = 65_000;
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
});
