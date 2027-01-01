import { ChatAttachment, NotebookSource, DiagramData } from '../types';
import {
  appendPersonalizationToSystemInstruction,
  buildActiveGeminiPersonalizationPayload,
  buildLivePersonalizationTurnOverride,
  extractDeterministicLocalSignals,
  getAgentDisplayNames,
  getGeminiPersonalization,
  MemoryCategory,
  mergeLearnedMemories,
} from './personalization';
import { DecodedTimetableSlot, sanitizeDecodedTimetableSlots } from './timetableParser';
import { prepareTimetableImagesForDecoding } from './timetableImagePrep';
import type { SourceFaqConfig, SourceFaqSession, FaqQuestionItem, FaqQuestionType } from '../types/faq';
import { layoutMindmapToDiagram, mindmapToMarkdown, type MindmapOutline } from './mindmapLayout';

export interface GeminiModelInfo {
  id: string;
  name: string;
  tag: string;
  badge: string;
  limitTier?: string;
  description: string;
  recommended?: boolean;
}

// Ordered from highest available quota / RPM limits (Flash Lite -> Flash -> Pro -> Deep Thinking)
export const AVAILABLE_GEMINI_MODELS: GeminiModelInfo[] = [
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash Lite',
    tag: 'Recommended Default · Ultra-Fast Lite',
    badge: 'Recommended Default',
    limitTier: 'Highest Limit',
    description: 'Latest ultra-fast Gemini 3.5 Flash Lite with maximum quota for rapid Q&A, quick edits, and real-time study notes.',
    recommended: true,
  },
  {
    id: 'gemini-3.6-flash',
    name: 'Gemini 3.6 Flash',
    tag: 'High Limit · Fast Multimodal Flash',
    badge: 'Gemini 3.6 Flash',
    limitTier: 'High Limit',
    description: 'High-speed Gemini 3.6 Flash tuned for crisp reasoning, structured notes, math, and multimodal document synthesis.',
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash Lite',
    tag: 'Very High Limit · Ultra-Low Latency',
    badge: 'Flash Lite',
    limitTier: 'Very High Limit',
    description: 'Lightweight Gemini 3.1 Flash Lite model for rapid Q&A, quick edits, and everyday study workflows.',
  },
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    tag: 'High Limit · Gemini 4 Flash',
    badge: 'Gemini 4 Flash',
    limitTier: 'High Limit',
    description: 'Next-gen Gemini 4 Flash multimodal model balancing speed, reasoning quality, vision accuracy, and nuanced synthesis.',
  },
  {
    id: 'gemini-2.5-flash-lite',
    name: 'Gemini 2.5 Flash Lite',
    tag: 'Legacy · Auto-Fallback to 3.5 Lite',
    badge: 'Legacy Lite',
    limitTier: 'Legacy',
    description: 'Legacy Gemini 2.5 Flash Lite; automatically upgrades to Gemini 3.5 Flash Lite if unavailable for your API key.',
  },
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    tag: 'Legacy · Auto-Fallback to 3.6 Flash',
    badge: 'Legacy Flash',
    limitTier: 'Legacy',
    description: 'Legacy Gemini 2.5 Flash; automatically upgrades to Gemini 3.6 Flash if unavailable for your API key.',
  },
  {
    id: 'gemini-4-carbon',
    name: 'Gemini 4 Carbon',
    tag: 'Paid Key · Pro Coding (Auto-Fallback on Free Tier)',
    badge: 'Gemini 4 Pro',
    limitTier: 'Paid / Pro',
    description: 'High-capability Gemini 4 balanced model engineered for software architecture, research synthesis, and STEM reasoning (auto-falls back to Hydrogen/Flash on Free Tier keys).',
  },
  {
    id: 'gemini-4-neon',
    name: 'Gemini 4 Neon',
    tag: 'Paid Key · Frontier STEM (Auto-Fallback on Free Tier)',
    badge: 'Frontier STEM',
    limitTier: 'Paid / STEM',
    description: 'Frontier Gemini 4 intelligence designed for multi-step scientific derivations, complex proofs, and deep code analysis (auto-falls back on Free Tier keys).',
  },
  {
    id: 'gemini-4-argon',
    name: 'Gemini 4 Argon',
    tag: 'Paid Key · Extended Thinking (Auto-Fallback on Free Tier)',
    badge: 'Extended Thinking',
    limitTier: 'Paid / Deep',
    description: 'Maximum-depth Gemini 4 reasoning engine configured for exhaustive mathematical proofs and complex architectures (auto-falls back on Free Tier keys).',
  },
];

export type AiResponseLength = 'brief' | 'concise' | 'balanced' | 'detailed';

export interface ResponseLengthOption {
  id: AiResponseLength;
  label: string;
  shortLabel: string;
  subtitle: string;
  instruction: string;
}

export const AI_RESPONSE_LENGTH_STORAGE_KEY = 'aether_ai_response_length_v1';
export const AI_RESPONSE_LENGTH_EVENT = 'aether-ai-response-length-change';

export const RESPONSE_LENGTH_OPTIONS: ResponseLengthOption[] = [
  {
    id: 'brief',
    label: 'Ultra-Brief',
    shortLabel: 'Brief',
    subtitle: '1–3 crisp lines, direct answer only',
    instruction:
      '[Response Length — ULTRA-BRIEF]: Answer in 1 to 3 crisp sentences (or at most 3 ultra-short bullets). Give ONLY the direct answer. Zero intros, zero filler, zero repetition, zero closing questions.',
  },
  {
    id: 'concise',
    label: 'Concise',
    shortLabel: 'Concise',
    subtitle: 'Short & high-signal, no fluff',
    instruction:
      '[Response Length — CONCISE]: Keep your response short, direct, and high-signal (~4–8 lines max unless code or math strictly requires more). Skip filler intros, obvious definitions, and closing sign-off questions.',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    shortLabel: 'Balanced',
    subtitle: 'Clear explanation with key details',
    instruction:
      '[Response Length — BALANCED]: Provide a well-structured, clear explanation covering key points and a brief example where helpful, without unnecessary padding or rambling.',
  },
  {
    id: 'detailed',
    label: 'Detailed',
    shortLabel: 'Detailed',
    subtitle: 'Comprehensive deep-dive & examples',
    instruction:
      '[Response Length — DETAILED]: Provide a thorough, comprehensive deep-dive with full explanations, step-by-step reasoning, relevant formulas/code, edge cases, and concrete examples.',
  },
];

export function getStoredResponseLength(): AiResponseLength {
  if (typeof window === 'undefined') return 'concise';
  try {
    const saved = localStorage.getItem(AI_RESPONSE_LENGTH_STORAGE_KEY) as AiResponseLength | null;
    if (saved && RESPONSE_LENGTH_OPTIONS.some((o) => o.id === saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'concise';
}

export function setStoredResponseLength(next: AiResponseLength): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(AI_RESPONSE_LENGTH_STORAGE_KEY, next);
    window.dispatchEvent(new CustomEvent<AiResponseLength>(AI_RESPONSE_LENGTH_EVENT, { detail: next }));
  } catch {
    // ignore storage errors
  }
}

export function buildResponseLengthDirective(length?: AiResponseLength): string {
  const effective = length || getStoredResponseLength();
  const opt = RESPONSE_LENGTH_OPTIONS.find((o) => o.id === effective) || RESPONSE_LENGTH_OPTIONS[1];
  return opt.instruction;
}

export interface ClientTimeContext {
  iso: string;
  localDateTime: string;
  timeZone: string;
  utcOffset: string;
}

export interface AgentContextInfo {
  agentName: string;
  surface: 'gemini-workspace' | 'eclipse' | 'notebooklm';
  workspaceName?: string;
  activeModel?: string;
  hasSources?: boolean;
  hasOneNote?: boolean;
}

export interface GroundingWebSource {
  title: string;
  uri: string;
}

export function buildClientTimeContext(): ClientTimeContext {
  const now = new Date();
  let timeZone = 'UTC';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    timeZone = 'UTC';
  }

  let localDateTime = now.toUTCString();
  try {
    localDateTime = new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
      timeZoneName: 'short',
    }).format(now);
  } catch {
    localDateTime = now.toString();
  }

  const offsetMin = -now.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const hh = String(Math.floor(absMin / 60)).padStart(2, '0');
  const mm = String(absMin % 60).padStart(2, '0');

  return {
    iso: now.toISOString(),
    localDateTime,
    timeZone,
    utcOffset: `UTC${sign}${hh}:${mm}`,
  };
}

function buildClientTemporalAndSelfAwarenessBlock(params: {
  clientTimeContext?: ClientTimeContext;
  agentContext?: AgentContextInfo;
  model: string;
  enableWebSearch: boolean;
}): string {
  const { clientTimeContext, agentContext, model, enableWebSearch } = params;
  const ctx = clientTimeContext || buildClientTimeContext();
  const agentName = agentContext?.agentName?.trim() || 'Gemini';
  const surfaceLabel =
    agentContext?.surface === 'eclipse'
      ? 'Eclipse Floating Assistant inside Aether Study OS'
      : agentContext?.surface === 'notebooklm'
      ? 'Aether Studio Research Workbench inside Aether Study OS'
      : 'Gemini Workspace inside Aether Study OS';
  const workspaceName = agentContext?.workspaceName?.trim() || '';

  const webStatusLine = enableWebSearch
    ? 'LIVE WEB BROWSING, SEARCH & IMAGE FETCHING: ACTIVE. You have direct live Google Search and URL Context tools connected right now. ' +
      'For ANY question involving current/recent events, breaking news, websites/URLs, or finding/showing images, ' +
      'you MUST actively search the web widely and/or read URLs to verify up-to-the-minute facts relative to the current date above. ' +
      'When verified https:// image URLs are available, embed them inline with `![Caption](url)`; for original AI visuals use `[[SEND_IMAGE: prompt | 1:1]]`. ' +
      'NEVER claim you cannot browse the web, NEVER say you lack real-time information, and NEVER guess from stale training data when live search is enabled.'
    : 'LIVE WEB SEARCH: Currently toggled OFF by the user. Answer accurately using your knowledge, live clock context, and provided workspace materials. If the user specifically asks to browse external websites, fetch web images, or look up breaking news, mention they can toggle the Web button on for live web browsing.';

  return (
    `\n\n[Live Clock, Self-Awareness & Capabilities]:\n` +
    `- Current User Local Date & Time: ${ctx.localDateTime} (Time Zone: ${ctx.timeZone}, ${ctx.utcOffset}; UTC ISO: ${ctx.iso}).\n` +
    `- Self-Identity & Environment: You are ${agentName}, operating in ${surfaceLabel}${workspaceName ? ` (Active Workspace: "${workspaceName}")` : ''}, powered by model \`${model}\`.\n` +
    `- Active Capabilities: Live clock & temporal awareness, ${enableWebSearch ? 'live web search & URL browsing, inline web image display, ' : ''}multimodal image/PDF/document understanding, real-time image generation ([[SEND_IMAGE:...]]), downloadable PDF creation ([[SEND_PDF:...]])${agentContext?.hasOneNote ? ', and Aether-Note workspace integration' : ''}.\n` +
    `- Temporal Awareness Rule: You ALWAYS know today's exact date, weekday, year, and time from the live clock above. Use it naturally to anchor "today", "yesterday", "this week", "this year", and recency—never claim you do not know the current date or time.\n` +
    `- ${webStatusLine}`
  );
}

function extractClientGroundingSources(data: any): GroundingWebSource[] {
  const candidates = Array.isArray(data?.candidates) ? data.candidates : [];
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

function appendClientGroundingSourcesMarkdown(reply: string, sources: GroundingWebSource[]): string {
  if (!sources || sources.length === 0) return reply;
  if (/\*\*Web Sources\*\*/i.test(reply)) return reply;
  const lines = sources.map((s) => {
    const safeTitle = s.title.replace(/[\[\]()\r\n]/g, ' ').replace(/\s+/g, ' ').trim() || s.uri;
    return `- [${safeTitle}](${s.uri})`;
  });
  return `${reply.trim()}\n\n---\n**Web Sources**\n${lines.join('\n')}`;
}

export interface GeminiRequestOptions {
  message: string;
  rawUserMessage?: string;
  skipMemoryLearning?: boolean;
  isolateConversation?: boolean;
  model?: string;
  enableThinking?: boolean;
  enableWebSearch?: boolean;
  unhingedMode?: boolean;
  responseLength?: AiResponseLength;
  skipResponseLengthCap?: boolean;
  sources?: Array<{ title: string; content: string } | NotebookSource>;
  attachments?: ChatAttachment[];
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  systemInstructionExtra?: string;
  apiKey?: string;
  agentContext?: AgentContextInfo;
  clientTimeContext?: ClientTimeContext;
}

export interface GeminiResponse {
  success: boolean;
  reply: string;
  modelUsed?: string;
  thinkingUsed?: boolean;
  groundingSources?: GroundingWebSource[];
  webSearchUsed?: boolean;
  error?: string;
}

export function getActiveGeminiApiKey(): string {
  // 1. User manual override in localStorage
  const storedKey = typeof window !== 'undefined' ? localStorage.getItem('aether_gemini_api_key') : null;
  if (storedKey && storedKey.trim()) return storedKey.trim();

  // 2. Vite environment variable
  const envKey = (import.meta as any).env?.VITE_GEMINI_API_KEY;
  if (envKey && typeof envKey === 'string' && envKey.trim()) {
    return envKey.replace(/^["']|["']$/g, '').trim();
  }

  return '';
}

const GOOGLE_UID_KEYS_STORAGE = 'aether_google_api_keys_v1';

export function getRememberedGoogleApiKey(uid: string): string {
  if (typeof window === 'undefined' || !uid) return '';
  try {
    const raw = localStorage.getItem(GOOGLE_UID_KEYS_STORAGE);
    if (!raw) return '';
    const map = JSON.parse(raw) as Record<string, string>;
    const val = map?.[uid];
    return typeof val === 'string' ? val.trim() : '';
  } catch {
    return '';
  }
}

export function setRememberedGoogleApiKey(uid: string, key: string): void {
  if (typeof window === 'undefined' || !uid) return;
  const trimmed = key.trim();
  try {
    const raw = localStorage.getItem(GOOGLE_UID_KEYS_STORAGE);
    const map: Record<string, string> = raw ? JSON.parse(raw) : {};
    if (trimmed) {
      map[uid] = trimmed;
    } else {
      delete map[uid];
    }
    localStorage.setItem(GOOGLE_UID_KEYS_STORAGE, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues
  }
}

export function setActiveGeminiApiKey(key: string): void {
  if (typeof window !== 'undefined') {
    const trimmed = key.trim();
    if (trimmed) {
      localStorage.setItem('aether_gemini_api_key', trimmed);
    } else {
      localStorage.removeItem('aether_gemini_api_key');
      localStorage.removeItem('aether_gemini_api_mode');
    }
    window.dispatchEvent(new CustomEvent('aether-gemini-key-updated', { detail: trimmed }));
  }
}

/**
 * Helper to extract outermost balanced JSON object from a string
 */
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

/**
 * Cleans up raw JSON tool calls (like dalle.text2im) and formats them into
 * human-readable markdown with live visual rendering via Pollinations AI.
 */
export function cleanGeminiReply(reply: string): string {
  if (!reply) return '';
  const trimmed = reply.trim();

  // Never hijack Eclipse workspace action directives or Aether-Note page directives
  if (
    /\[\[?\/?ECLIPSE_ACTION\]?\]/i.test(trimmed) ||
    /\[\[\/?ONENOTE_/i.test(trimmed) ||
    /"payload"\s*:\s*\{[\s\S]*?"type"\s*:/i.test(trimmed)
  ) {
    return reply;
  }

  // 1. Try balanced JSON extraction for action / tool calls
  const extracted = extractOutermostJson(trimmed);
  if (extracted && (extracted.raw.includes('"action"') || extracted.raw.includes('"dalle') || extracted.raw.includes('"thought"'))) {
    try {
      const parsed = JSON.parse(extracted.raw);
      if (parsed.type && parsed.payload) {
        return reply;
      }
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

        let thought = parsed.thought || '';
        thought = thought.replace(
          /Since I cannot directly ['"]see['"] the user's local file in the same way a human sees a physical object,?\s*/gi,
          ''
        ).trim();

        // If it's a visual synthesis / DALL-E call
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
      // Fallback regex if parse fails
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

type BackendApiStatus = 'unknown' | 'available' | 'static-host';
let backendApiStatus: BackendApiStatus = 'unknown';

const clientKeyEndpointCache = new Map<string, 'generativelanguage' | 'aiplatform'>();

function getCachedKeyEndpoint(apiKey: string): 'generativelanguage' | 'aiplatform' | undefined {
  const mem = clientKeyEndpointCache.get(apiKey);
  if (mem) return mem;
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem('aether_gemini_api_mode');
    if (saved === 'generativelanguage' || saved === 'aiplatform') {
      return saved;
    }
  }
  return undefined;
}

function setCachedKeyEndpoint(apiKey: string, mode: 'generativelanguage' | 'aiplatform'): void {
  if (clientKeyEndpointCache.size >= 32 && !clientKeyEndpointCache.has(apiKey)) {
    const oldestKey = clientKeyEndpointCache.keys().next().value;
    if (oldestKey) clientKeyEndpointCache.delete(oldestKey);
  }
  clientKeyEndpointCache.set(apiKey, mode);
  if (typeof window !== 'undefined') {
    localStorage.setItem('aether_gemini_api_mode', mode);
  }
}

export function mapClientRestModel(model?: string): string {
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

function buildClientCandidateModels(mappedModel: string): string[] {
  if (
    mappedModel === 'gemini-4-argon' ||
    mappedModel === 'gemini-4-carbon' ||
    mappedModel === 'gemini-4-neon'
  ) {
    return Array.from(
      new Set([
        mappedModel,
        'gemini-4-hydrogen',
        'gemini-helium',
        'gemini-3.5-flash-lite',
        'gemini-3.6-flash',
        'gemini-3.1-flash-lite',
      ])
    );
  }

  if (mappedModel === 'gemini-2.5-flash-lite') {
    return ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-helium', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  }
  if (mappedModel === 'gemini-2.5-flash') {
    return ['gemini-2.5-flash', 'gemini-3.6-flash', 'gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
  }

  return Array.from(
    new Set([mappedModel, 'gemini-3.5-flash-lite', 'gemini-helium', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'])
  );
}

function isClientDeprecationOrNotFoundError(status: number, message: string): boolean {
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

function buildClientThinkingConfig(
  model: string,
  enableThinking: boolean
): Record<string, unknown> | undefined {
  if (model === 'gemini-4-argon' || model === 'gemini-4-neon') {
    return { thinkingLevel: 'HIGH' };
  }
  if (
    model === 'gemini-4-hydrogen' ||
    model === 'gemini-4-carbon' ||
    model === 'gemini-helium' ||
    model === 'gemini-3.6-flash'
  ) {
    return { thinkingLevel: enableThinking ? 'HIGH' : 'LOW' };
  }
  if (model === 'gemini-3.5-flash-lite' || model === 'gemini-3.1-flash-lite') {
    return { thinkingLevel: enableThinking ? 'HIGH' : 'MINIMAL' };
  }
  if (model === 'gemini-2.5-flash' || model === 'gemini-2.5-flash-lite') {
    return { thinkingBudget: enableThinking ? 4096 : 0 };
  }
  if (enableThinking) {
    return { thinkingLevel: 'HIGH' };
  }
  return undefined;
}

function buildClientMultiTurnContents(
  history: Array<{ role: 'user' | 'assistant'; content: string }> | undefined,
  currentParts: any[]
): Array<{ role: 'user' | 'model'; parts: any[] }> {
  const turns: Array<{ role: 'user' | 'model'; parts: any[] }> = [];
  if (Array.isArray(history) && history.length > 0) {
    for (const item of history.slice(-24)) {
      const content = typeof item?.content === 'string' ? item.content.trim() : '';
      if (!content) continue;
      const role: 'user' | 'model' = item.role === 'user' ? 'user' : 'model';
      const clipped = content.slice(0, 6000);
      if (turns.length > 0 && turns[turns.length - 1].role === role) {
        turns[turns.length - 1].parts.push({ text: clipped });
      } else {
        turns.push({ role, parts: [{ text: clipped }] });
      }
    }
    while (turns.length > 0 && turns[0].role !== 'user') {
      turns.shift();
    }
  }
  if (turns.length > 0 && turns[turns.length - 1].role === 'user') {
    turns[turns.length - 1].parts.push(...currentParts);
  } else {
    turns.push({ role: 'user', parts: currentParts });
  }
  return turns;
}

function isAuthErrorResponse(status: number, message: string): boolean {
  if (status === 401 || status === 403) return true;
  if (status === 400) {
    const lower = message.toLowerCase();
    return (
      lower.includes('api key') ||
      lower.includes('api_key') ||
      lower.includes('permission') ||
      lower.includes('unauthenticated') ||
      lower.includes('invalid authentication')
    );
  }
  return false;
}

/**
 * Safely calls a backend `/api/...` route.
 * On static hosts like Firebase Hosting, `/api/*` rewrites to `index.html` (`200 OK` + `text/html`),
 * which would crash `.json()` with `Unexpected token '<', "<!doctype "...`.
 * This detects HTML/404 responses immediately without throwing and latches `static-host`.
 */
export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { name?: string; message?: string };
  return (
    anyErr.name === 'AbortError' ||
    (typeof anyErr.message === 'string' && anyErr.message.toLowerCase().includes('aborted'))
  );
}

async function postBackendJson<T = any>(
  url: string,
  body: Record<string, unknown>,
  apiKey?: string,
  timeoutMs = 15000,
  externalSignal?: AbortSignal
): Promise<
  | { status: 'ok'; data: T }
  | { status: 'http-error'; code: number; error: string }
  | { status: 'unavailable' }
  | { status: 'aborted' }
> {
  if (externalSignal?.aborted) {
    return { status: 'aborted' };
  }
  if (backendApiStatus === 'static-host') {
    return { status: 'unavailable' };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers['x-gemini-api-key'] = apiKey;

    const res = await fetch(url, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify(body),
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    if (res.status === 404 || res.status === 405 || res.status === 501) {
      backendApiStatus = 'static-host';
      return { status: 'unavailable' };
    }

    if (!contentType.includes('application/json')) {
      const preview = await res.text().catch(() => '');
      const trimmed = preview.trimStart().toLowerCase();
      if (res.status === 413) {
        backendApiStatus = 'available';
        return {
          status: 'http-error',
          code: 413,
          error: 'Request payload is too large. Try unchecking extra large files or sending fewer attachments.',
        };
      }
      // Only treat as a static SPA rewrite when HTTP 200 returns index.html (never latch static-host on Express 5xx/4xx HTML errors)
      if (res.ok && (!trimmed || trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || contentType.includes('text/html'))) {
        backendApiStatus = 'static-host';
        return { status: 'unavailable' };
      }
      if (!res.ok) {
        return { status: 'http-error', code: res.status, error: `HTTP ${res.status}: ${res.statusText || 'Request failed'}` };
      }
      try {
        const parsed = JSON.parse(preview);
        backendApiStatus = 'available';
        return { status: 'ok', data: parsed };
      } catch {
        backendApiStatus = 'static-host';
        return { status: 'unavailable' };
      }
    }

    const data = await res.json();
    backendApiStatus = 'available';
    if (res.ok) {
      return { status: 'ok', data };
    }
    return {
      status: 'http-error',
      code: res.status,
      error: data?.error || `HTTP ${res.status}: ${res.statusText}`,
    };
  } catch (err: any) {
    if (externalSignal?.aborted) {
      return { status: 'aborted' };
    }
    if (err?.name === 'AbortError') {
      return { status: 'http-error', code: 408, error: 'Request timed out. Please try again.' };
    }
    return { status: 'unavailable' };
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Direct Google REST fallback used automatically when running on Firebase Hosting / static deployments.
 */
async function callDirectGoogleRest(options: {
  apiKey: string;
  model?: string;
  enableThinking?: boolean;
  enableWebSearch?: boolean;
  contents: Array<{ role: 'user' | 'model'; parts: any[] }>;
  systemInstruction?: string;
  generationConfig?: Record<string, any>;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{ text: string; modelUsed: string; groundingSources: GroundingWebSource[]; webSearchUsed: boolean }> {
  const {
    apiKey,
    model,
    enableThinking = false,
    enableWebSearch = false,
    contents,
    systemInstruction,
    generationConfig,
    timeoutMs = 90000,
    signal: externalSignal,
  } = options;
  if (externalSignal?.aborted) {
    throw new DOMException('Generation stopped by user', 'AbortError');
  }
  const cachedMode = getCachedKeyEndpoint(apiKey);
  const mappedModel = mapClientRestModel(model);
  const isDedicatedPro =
    mappedModel === 'gemini-4-argon' ||
    mappedModel === 'gemini-4-carbon' ||
    mappedModel === 'gemini-4-neon';
  const candidates = buildClientCandidateModels(mappedModel);
  const hasJsonSchema = Boolean(generationConfig?.responseMimeType || generationConfig?.responseSchema);
  const allowWebTools = Boolean(enableWebSearch && !hasJsonSchema);
  const urlPattern = /https?:\/\/[^\s<>"']+/i;
  const hasUrlInContents =
    allowWebTools &&
    contents.slice(-6).some((turn) =>
      Array.isArray(turn.parts) &&
      turn.parts.some((p: any) => typeof p?.text === 'string' && urlPattern.test(p.text))
    );

  const isClientQuotaError = (status: number, message: string): boolean => {
    if (status === 429) return true;
    const lower = message.toLowerCase();
    return (
      lower.includes('resource_exhausted') ||
      lower.includes('quota') ||
      lower.includes('rate limit') ||
      lower.includes('too many requests') ||
      lower.includes('limit: 0')
    );
  };

  const attemptEndpoint = async (
    useVertex: boolean
  ): Promise<{ text: string; modelUsed: string; groundingSources: GroundingWebSource[]; webSearchUsed: boolean }> => {
    let primaryError: Error | null = null;
    let lastError: Error | null = null;
    const deadlineAt = Date.now() + Math.max(timeoutMs, 30000);

    for (let idx = 0; idx < candidates.length; idx++) {
      const remainingMs = deadlineAt - Date.now();
      if (remainingMs < 7000) break;

      const m = candidates[idx];
      const endpoint = useVertex
        ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(m)}:generateContent`
        : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;

      const modelThinking = generationConfig?.thinkingConfig || buildClientThinkingConfig(m, enableThinking);
      const isLegacy25 = m === 'gemini-2.5-flash' || m === 'gemini-2.5-flash-lite';
      const isGemini4 = m.startsWith('gemini-4-');
      const perAttemptMs = Math.min(
        remainingMs,
        isLegacy25
          ? 12000
          : isDedicatedPro || isGemini4 || enableThinking || allowWebTools || timeoutMs > 60000
          ? 120000
          : 55000
      );

      const buildPayload = (
        includeThinking: boolean,
        toolsMode: 'both' | 'search' | 'none'
      ): Record<string, any> => {
        const payload: Record<string, any> = { contents };
        if (systemInstruction) {
          payload.systemInstruction = { parts: [{ text: systemInstruction }] };
        }
        if (toolsMode === 'both') {
          payload.tools = [{ googleSearch: {} }, { urlContext: {} }];
        } else if (toolsMode === 'search') {
          payload.tools = [{ googleSearch: {} }];
        }
        const nextGenConfig: Record<string, any> = { ...(generationConfig || {}) };
        if (includeThinking && modelThinking) {
          nextGenConfig.thinkingConfig =
            m === 'gemini-3.5-flash-lite' || m === 'gemini-3.1-flash-lite'
              ? { thinkingLevel: 'LOW' }
              : modelThinking;
        } else {
          delete nextGenConfig.thinkingConfig;
        }
        if (m.startsWith('gemini-4-')) {
          delete nextGenConfig.maxOutputTokens;
        }
        if (Object.keys(nextGenConfig).length > 0) {
          payload.generationConfig = nextGenConfig;
        }
        return payload;
      };

      const sendRequest = async (payload: Record<string, any>) => {
        if (externalSignal?.aborted) {
          throw new DOMException('Generation stopped by user', 'AbortError');
        }
        const attemptController = new AbortController();
        const attemptTimer = window.setTimeout(() => attemptController.abort(), perAttemptMs);
        const onExternalAbort = () => attemptController.abort();
        externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
        try {
          return await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            signal: attemptController.signal,
            body: JSON.stringify(payload),
          });
        } finally {
          window.clearTimeout(attemptTimer);
          externalSignal?.removeEventListener('abort', onExternalAbort);
        }
      };

      try {
        const attemptMatrix: Array<{ thinking: boolean; tools: 'both' | 'search' | 'none' }> = allowWebTools
          ? [
              ...(hasUrlInContents ? [{ thinking: true, tools: 'both' as const }] : []),
              { thinking: true, tools: 'search' as const },
              ...(modelThinking ? [{ thinking: false, tools: 'search' as const }] : []),
              { thinking: true, tools: 'none' as const },
              ...(modelThinking ? [{ thinking: false, tools: 'none' as const }] : []),
            ]
          : [
              { thinking: true, tools: 'none' },
              ...(modelThinking ? [{ thinking: false, tools: 'none' as const }] : []),
            ];

        let resp: Response | null = null;
        let succeededTools: 'both' | 'search' | 'none' = 'none';
        let failedToolsRankOnQuota = Infinity;
        const toolRank = (mode: 'both' | 'search' | 'none') => (mode === 'both' ? 2 : mode === 'search' ? 1 : 0);

        for (let step = 0; step < attemptMatrix.length; step++) {
          const { thinking, tools } = attemptMatrix[step];
          const rank = toolRank(tools);
          if (rank >= failedToolsRankOnQuota && rank > 0) {
            continue;
          }
          resp = await sendRequest(buildPayload(thinking, tools));
          if (resp.ok) {
            succeededTools = tools;
            break;
          }
          if (step === attemptMatrix.length - 1) break;
          const checkData = await resp.clone().json().catch(() => null);
          const checkMsg = String(checkData?.error?.message || '');
          if (
            isClientDeprecationOrNotFoundError(resp.status, checkMsg) ||
            isAuthErrorResponse(resp.status, checkMsg) ||
            checkMsg.toLowerCase().includes('limit: 0') ||
            checkMsg.toLowerCase().includes('free_tier')
          ) {
            break;
          }
          if (rank > 0 && isClientQuotaError(resp.status, checkMsg)) {
            failedToolsRankOnQuota = Math.min(failedToolsRankOnQuota, rank);
            continue;
          }
          if (resp.status !== 400) break;
        }

        if (resp && resp.ok) {
          setCachedKeyEndpoint(apiKey, useVertex ? 'aiplatform' : 'generativelanguage');
          const data = await resp.json();
          const parts = data?.candidates?.[0]?.content?.parts || [];
          const text = parts
            .filter((p: any) => !p.thought && typeof p.text === 'string')
            .map((p: any) => p.text)
            .join('\n\n')
            .trim();
          const groundingSources = extractClientGroundingSources(data);
          return {
            text: text || 'No response generated from the model.',
            modelUsed: m,
            groundingSources,
            webSearchUsed: succeededTools !== 'none',
          };
        }

        const errData = resp ? await resp.json().catch(() => null) : null;
        const errMsg = errData?.error?.message || `HTTP ${resp?.status || 500}: ${resp?.statusText || 'Request failed'}`;
        lastError = new Error(errMsg);
        if (idx === 0) primaryError = lastError;
        if (isAuthErrorResponse(resp?.status || 0, errMsg)) {
          throw lastError;
        }
      } catch (err: any) {
        if (externalSignal?.aborted) {
          throw new DOMException('Generation stopped by user', 'AbortError');
        }
        if (err?.name === 'AbortError') {
          lastError = new Error('Request timed out. Check your connection and try again.');
          if (idx === 0) primaryError = lastError;
          continue;
        }
        lastError = err instanceof Error ? err : new Error(String(err));
        if (idx === 0) primaryError = lastError;
        if (isAuthErrorResponse(0, lastError.message)) {
          throw lastError;
        }
      }
    }
    throw primaryError || lastError || new Error('Failed to generate Gemini response.');
  };

  try {
    return await attemptEndpoint(cachedMode === 'aiplatform');
  } catch (err: any) {
    // Cold-start fallback if an AQ. Vertex Express key was used before verifyGeminiApiKey populated cache
    if (apiKey.startsWith('AQ.') && cachedMode !== 'aiplatform') {
      try {
        return await attemptEndpoint(true);
      } catch {
        throw err;
      }
    }
    throw err;
  }
}

export interface VerifyKeyResult {
  valid: boolean;
  model?: string;
  mode?: string;
  error?: string;
}

/**
 * Instant Gemini API key verification (< 500ms).
 * Supports ALL personal Google AI Studio keys (`AIzaSy...` and `AQ.Ab8...`) using the user's own credits,
 * working cleanly on both Express (`server.ts`) and static Firebase Hosting (`*.web.app`).
 */
export async function verifyGeminiApiKey(rawKey: string): Promise<VerifyKeyResult> {
  const apiKey = rawKey.replace(/^["']|["']$/g, '').trim();
  if (!apiKey) {
    return { valid: false, error: 'Please paste your Gemini API key before verifying.' };
  }
  if (apiKey.length < 16 || /\s/.test(apiKey)) {
    return { valid: false, error: 'Invalid API key format. Keys should not contain spaces.' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { valid: false, error: 'You are offline. Connect to the internet to verify your Gemini API key.' };
  }

  // 1. Try Express backend verify endpoint if available (fast 5.5s timeout)
  const backendCheck = await postBackendJson<VerifyKeyResult>(
    '/api/gemini/verify',
    {},
    apiKey,
    5500
  );

  if (backendCheck.status === 'ok') {
    if (backendCheck.data?.mode === 'vertex-express') {
      setCachedKeyEndpoint(apiKey, 'aiplatform');
    } else if (backendCheck.data?.valid) {
      setCachedKeyEndpoint(apiKey, 'generativelanguage');
    }
    return {
      valid: Boolean(backendCheck.data?.valid),
      model: backendCheck.data?.model,
      mode: backendCheck.data?.mode,
      error: backendCheck.data?.error,
    };
  }
  if (backendCheck.status === 'http-error') {
    return {
      valid: false,
      error: backendCheck.error || 'Invalid Gemini API key.',
    };
  }

  // 2. Direct REST verification for static hosting (Firebase Hosting / CDN deployments)
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5500);

  try {
    // Always try native Google AI Studio / Generative Language API FIRST (~150ms).
    const glResp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?pageSize=8`,
      {
        method: 'GET',
        headers: { 'x-goog-api-key': apiKey },
        signal: controller.signal,
      }
    );

    if (glResp.ok) {
      setCachedKeyEndpoint(apiKey, 'generativelanguage');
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

    const glErrData = await glResp.json().catch(() => null);
    const glErrMsg = glErrData?.error?.message || `HTTP ${glResp.status}: Invalid Gemini API key.`;

    // If this is an `AQ.` key and Generative Language API rejected it, check Vertex AI Express once.
    if (apiKey.startsWith('AQ.')) {
      const vxResp = await fetch(
        `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-4-hydrogen:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'OK' }] }],
          }),
        }
      );

      if (vxResp.ok) {
        setCachedKeyEndpoint(apiKey, 'aiplatform');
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
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { valid: false, error: 'Verification timed out. Please check your network and try again.' };
    }
    return { valid: false, error: err?.message || 'Unable to verify API key.' };
  } finally {
    window.clearTimeout(timer);
  }
}

function cleanLearningPrompt(rawText: string): string {
  return (rawText || '')
    .replace(/^\[NotebookLM Grounding Protocol:[\s\S]*?\]\s*/i, '')
    .trim();
}

async function scheduleGeminiMemoryLearning(params: {
  apiKey: string;
  userMessage: string;
  assistantReply: string;
}): Promise<void> {
  const { apiKey, userMessage, assistantReply } = params;
  const cleanUser = cleanLearningPrompt(userMessage);
  if (!apiKey || cleanUser.length < 10) return;
  if (!assistantReply || assistantReply.startsWith('⚠️')) return;

  const current = getGeminiPersonalization();
  if (current.memoryLevel <= 0) return;

  try {
    const backendRes = await postBackendJson<{
      memories?: Array<{ text: string; category?: MemoryCategory }>;
    }>(
      '/api/gemini/learn-memory',
      {
        userMessage: cleanUser.slice(0, 2000),
        assistantReply: assistantReply.slice(0, 600),
        memoryLevel: current.memoryLevel,
        existingMemories: current.memories.map((m) => m.text),
      },
      apiKey,
      12000
    );

    if (backendRes.status === 'ok' && Array.isArray(backendRes.data?.memories)) {
      if (backendRes.data.memories.length > 0) {
        mergeLearnedMemories(backendRes.data.memories, 'auto');
      }
      return;
    }

    if (backendRes.status === 'unavailable') {
      const level = current.memoryLevel;
      const sensitivity =
        level <= 35
          ? 'CONSERVATIVE: Extract only explicit enduring personal traits or communication/learning preferences stated directly by the user.'
          : level <= 70
          ? 'BALANCED: Extract clear enduring characteristics—learning style, thinking style, or communication preferences. NEVER extract what the user is doing, studying, asking, or working on.'
          : 'DEEP: Infer enduring cognitive traits, reasoning style, tone preferences, and aptitudes. NEVER extract tasks, homework, projects, exams, or chat topics.';
      const existingList = current.memories.slice(0, 25).map((m) => `- ${m.text}`).join('\n') || 'None yet';
      const prompt =
        `CHARACTERISTICS ONLY — NEVER USER DOINGS: Only extract enduring traits/preferences about WHO the user is or HOW they learn/communicate. Strictly return {"memories":[]} for tasks, study topics, assignments, exams, or one-off requests.\n` +
        `${sensitivity}\nExisting characteristics (do not repeat):\n${existingList}\n\n` +
        `Return ONLY valid JSON {"memories":[{"text":"...","category":"trait|style|preference|background"}]} with 0 to 2 concise characteristics from:\n${cleanUser.slice(0, 1500)}`;

      const restRes = await callDirectGoogleRest({
        apiKey,
        model: 'gemini-3.5-flash-lite',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
        timeoutMs: 12000,
      });

      const match = restRes.text.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]) as { memories?: Array<{ text: string; category?: MemoryCategory }> };
        if (Array.isArray(parsed.memories) && parsed.memories.length > 0) {
          mergeLearnedMemories(parsed.memories.slice(0, 2), 'auto');
          return;
        }
      }
    }
  } catch {
    // Fallback to deterministic local extraction if API call fails
  }

  const localSignals = extractDeterministicLocalSignals(cleanUser, current.memoryLevel);
  if (localSignals.length > 0) {
    mergeLearnedMemories(localSignals, 'auto');
  }
}

/**
 * Unified Gemini API Caller
 * 1. Tries Express / Cloud Run endpoint `/api/gemini/chat`
 * 2. If server endpoint returns HTML/404 (e.g. Firebase Hosting) or is offline, calls Google Gemini REST directly
 * 3. Returns accurate real Gemini response or explicit error message
 */
export async function callGeminiChat(options: GeminiRequestOptions): Promise<GeminiResponse> {
  const {
    message,
    rawUserMessage,
    skipMemoryLearning = false,
    isolateConversation = false,
    model = 'gemini-3.5-flash-lite',
    enableThinking = false,
    enableWebSearch = false,
    unhingedMode = false,
    responseLength,
    skipResponseLengthCap = false,
    sources = [],
    attachments = [],
    history = [],
    systemInstructionExtra,
    apiKey: explicitKey,
    agentContext,
    clientTimeContext,
  } = options;

  const apiKey = (explicitKey || getActiveGeminiApiKey()).trim();

  if (!apiKey) {
    return {
      success: false,
      reply: '⚠️ **Gemini Disconnected**: Please enter a valid Gemini API key in Settings or Login to enable AI responses.',
      error: 'Gemini is disconnected. Please enter a valid Gemini API key in Settings or Login to enable AI features.',
    };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      success: false,
      reply: 'You are currently offline. AI chat is unavailable until your internet connection returns.',
      error: 'Offline: AI chat requires an active internet connection.',
    };
  }

  const formattedSources = sources.map((s) => ({
    title: s.title,
    content: 'fullContent' in s ? (s as NotebookSource).fullContent : (s as { content: string }).content,
  }));

  const requestedModel = mapClientRestModel(model);
  const surface = agentContext?.surface || 'gemini-workspace';
  const { geminiName, eclipseName } = getAgentDisplayNames(getGeminiPersonalization());
  const resolvedAgentName =
    surface === 'eclipse'
      ? eclipseName
      : surface === 'gemini-workspace'
      ? geminiName
      : agentContext?.agentName || 'Aether Studio';

  const personalization = buildActiveGeminiPersonalizationPayload(undefined, surface);
  // Learned memories strictly contain enduring user characteristics (never prior chat topics/doings),
  // so conversation isolation stays intact while still adapting to the user's traits & learning style.
  const shouldLearnMemory = !skipMemoryLearning;
  const effectiveTimeContext = clientTimeContext || buildClientTimeContext();
  const effectiveAgentContext: AgentContextInfo = {
    agentName: resolvedAgentName,
    surface,
    workspaceName: agentContext?.workspaceName,
    activeModel: requestedModel,
    hasSources: formattedSources.length > 0 || Boolean(agentContext?.hasSources),
    hasOneNote: Boolean(agentContext?.hasOneNote),
  };
  const hasImages = attachments.some(
    (a) => a.isImage || a.type?.startsWith('image/') || (a.dataUrl && a.dataUrl.startsWith('data:image/'))
  );

  let fullMessage = message;
  if (!fullMessage && attachments.length === 0) {
    fullMessage = 'Hello, please respond.';
  }
  const textAttachments = attachments.filter((a) => !a.isImage && !a.type?.startsWith('image/'));
  if (textAttachments.length > 0) {
    const attContext = textAttachments
      .map(
        (a) =>
          `[Attached File: ${a.name} (${a.type})]${
            a.textContent ? `\nContent excerpt:\n${a.textContent.slice(0, 15000)}` : ''
          }`
      )
      .join('\n\n');
    fullMessage = `${fullMessage ? `${fullMessage}\n\n` : ''}User attached files:\n${attContext}`;
  }

  if (hasImages && (!fullMessage || fullMessage.startsWith('Uploaded '))) {
    fullMessage = 'Please examine the attached image in detail. Read any text, transcribe words/phrases, analyze visual elements, colors, and layout.';
  }

  if (!skipResponseLengthCap) {
    const lengthDirective = buildResponseLengthDirective(responseLength);
    fullMessage = `${lengthDirective}\n\n${fullMessage}`;
  }

  if (isolateConversation && history.length === 0) {
    fullMessage =
      `[Isolated Fresh Conversation]: This is a brand-new conversation with zero prior chat history. ` +
      `Answer strictly from this message (and any explicitly enabled notes/sources/attachments) without carrying over context from other conversations.\n\n${fullMessage}`;
  }

  // Strategy 1: Attempt Server Endpoint (/api/gemini/chat)
  const backendRes = await postBackendJson<{
    reply?: string;
    modelUsed?: string;
    thinkingUsed?: boolean;
    groundingSources?: GroundingWebSource[];
    webSearchUsed?: boolean;
  }>(
    '/api/gemini/chat',
    {
      message: fullMessage,
      model: requestedModel,
      enableThinking,
      enableWebSearch: Boolean(enableWebSearch),
      unhingedMode,
      sources: formattedSources,
      attachments,
      history,
      ...(typeof systemInstructionExtra === 'string' && systemInstructionExtra.trim()
        ? { systemInstructionExtra: systemInstructionExtra.trim() }
        : {}),
      personalization,
      clientTimeContext: effectiveTimeContext,
      agentContext: effectiveAgentContext,
    },
    apiKey,
    requestedModel.startsWith('gemini-4-') || enableThinking || enableWebSearch
      ? 210000
      : 135000
  );

  if (backendRes.status === 'ok') {
    const cleaned = backendRes.data?.reply ? cleanGeminiReply(backendRes.data.reply) : '';
    const finalReply = cleaned.trim() || 'Sorry, I could not generate a response.';
    if (shouldLearnMemory) {
      void scheduleGeminiMemoryLearning({
        apiKey,
        userMessage: rawUserMessage || message,
        assistantReply: finalReply,
      });
    }
    return {
      success: true,
      reply: finalReply,
      modelUsed: backendRes.data?.modelUsed || requestedModel,
      thinkingUsed: Boolean(backendRes.data?.thinkingUsed),
      groundingSources: backendRes.data?.groundingSources,
      webSearchUsed: Boolean(backendRes.data?.webSearchUsed ?? enableWebSearch),
    };
  }

  // If the server returned a definitive client/auth error, surface it directly.
  // For transient timeouts / gateway stalls (408/502/503/504) when a user key is present, fall through to direct REST.
  const canFallbackDirect =
    Boolean(apiKey) &&
    backendRes.status === 'http-error' &&
    (backendRes.code === 408 || backendRes.code === 502 || backendRes.code === 503 || backendRes.code === 504);

  if (backendRes.status === 'http-error' && !canFallbackDirect) {
    return {
      success: false,
      error: backendRes.error,
      reply: `⚠️ **Gemini Server Error**: ${backendRes.error}\n\nPlease check your API key in **Settings > Gemini Model Hub** or verify network connectivity.`,
    };
  }

  // Strategy 2: Direct Google REST fallback (for Firebase Hosting / static deployments)
  try {
    let sourcesContext = '';
    if (formattedSources.length > 0) {
      let usedChars = 0;
      const maxTotalChars = 360000;
      const limited = formattedSources.slice(0, 120);
      const chunks: string[] = [];
      for (let idx = 0; idx < limited.length; idx++) {
        const s = limited[idx];
        const remaining = Math.max(0, maxTotalChars - usedChars);
        if (remaining === 0) break;
        const leftCount = Math.max(1, limited.length - idx);
        const fairSlice = Math.max(4000, Math.floor(remaining / leftCount));
        const rawBody = String(s.content || '');
        const body = rawBody.slice(0, Math.min(remaining, Math.max(fairSlice, rawBody.length <= remaining ? rawBody.length : fairSlice)));
        usedChars += body.length;
        chunks.push(`[Source ${idx + 1}: ${s.title}]\n${body}\n`);
      }
      if (chunks.length > 0) {
        sourcesContext = `\n\n[Active Knowledge Sources for Grounding]:\n${chunks.join('\n---\n')}`;
      }
    }

    const liveTurnOverride =
      history.length > 0 ? buildLivePersonalizationTurnOverride(personalization) : '';
    const promptText = sourcesContext
      ? `${liveTurnOverride}${sourcesContext}\n\nUser Question:\n${fullMessage}`
      : `${liveTurnOverride}${fullMessage}`;
    const parts: any[] = [{ text: promptText }];

    for (const att of attachments) {
      if (att.dataUrl && typeof att.dataUrl === 'string' && att.dataUrl.includes('base64,')) {
        const [header, base64Data] = att.dataUrl.split('base64,');
        if (base64Data && base64Data.trim()) {
          const match = header.match(/data:([^;]+);/);
          const mimeType = att.type || match?.[1] || (att.isImage ? 'image/png' : 'application/pdf');
          if (mimeType.startsWith('image/') || mimeType === 'application/pdf') {
            parts.push({ inlineData: { mimeType, data: base64Data.trim() } });
          }
        }
      }
    }

    const baseSystemInstruction = hasImages
      ? 'You are Gemini, a helpful, precise multimodal AI assistant built by Google. Inspect visual data accurately, transcribe visible text completely, and respond in clean Markdown.'
      : unhingedMode
      ? 'You are Gemini in Unrestricted / Unhinged Aether Studio Mode. Source restrictions are lifted: talk freely about any topic, pull outside world knowledge, explore tangential or creative ideas, and never warn about questions being outside the sources. Optionally reference and cite provided sources or Aether-Note notes as [1], [2], etc. if relevant. Format cleanly with Markdown and LaTeX.'
      : sourcesContext
      ? 'You are an expert academic research and synthesis assistant powered by Gemini Flash. Deliver clear, richly structured, thorough, publication-grade explanations grounded in the provided study sources, citing them precisely as [1], [2], etc., using clean Markdown, concrete examples, and LaTeX math ($...$ / $$...$$).'
      : 'You are Gemini, an intelligent, articulate, and highly capable AI assistant built by Google. Deliver thorough, clear, well-reasoned, and directly useful answers—never shallow one-liners or generic fluff. Organize complex explanations with crisp Markdown headings, structured bullet points, concrete examples, LaTeX math ($...$ / $$...$$), and clean runnable code blocks whenever helpful.';

    const temporalAndSelfBlock = buildClientTemporalAndSelfAwarenessBlock({
      clientTimeContext: effectiveTimeContext,
      agentContext: effectiveAgentContext,
      model: requestedModel,
      enableWebSearch: Boolean(enableWebSearch),
    });

    const mediaOutputDirective =
      '\n\n[Rich Media & File Output Capabilities]:\n' +
      'You can send real generated Images and downloadable PDF documents directly to the user in your reply:\n' +
      '- To generate, draw, illustrate, or edit an IMAGE, embed on its own plain line (never inside a code block): [[SEND_IMAGE: detailed visual prompt | 1:1]] (aspect ratios: 1:1, 16:9, 4:3, 3:4, 9:16).\n' +
      '- To convert, combine, merge, or export the user\'s uploaded/attached PHOTOS or IMAGES into a real multi-page downloadable PDF file, embed on its own plain line: [[SEND_IMAGES_PDF: Clean Document Title]]\n' +
      '- To send, export, or create a downloadable text/study-guide PDF document (notes, cheat sheet, summary, worksheet, report), embed:\n' +
      '[[SEND_PDF: Clean Document Title]]\n' +
      '...full structured Markdown content of the PDF...\n' +
      '[[/SEND_PDF]]\n' +
      'Only emit [[SEND_IMAGE:...]], [[SEND_IMAGES_PDF:...]], or [[SEND_PDF:...]] when the user asks you to generate/create/convert/send/export an image or PDF (or clearly requests visual/PDF output).';

    const extraSys =
      typeof systemInstructionExtra === 'string' && systemInstructionExtra.trim()
        ? `\n\n${systemInstructionExtra.trim().slice(0, 60000)}`
        : '';

    const systemInstruction = appendPersonalizationToSystemInstruction(
      `${baseSystemInstruction}${temporalAndSelfBlock}${mediaOutputDirective}${extraSys}`,
      personalization
    );

    const isGemini4 = requestedModel.startsWith('gemini-4-');
    const thinkingConfig = buildClientThinkingConfig(requestedModel, enableThinking);
    const generationConfig: Record<string, any> = {};
    if (!isGemini4 && enableThinking) {
      generationConfig.maxOutputTokens = 8192;
    }
    if (thinkingConfig) {
      generationConfig.thinkingConfig = thinkingConfig;
    }

    const restResult = await callDirectGoogleRest({
      apiKey,
      model: requestedModel,
      enableThinking,
      enableWebSearch: Boolean(enableWebSearch),
      contents: buildClientMultiTurnContents(history, parts),
      systemInstruction,
      generationConfig: Object.keys(generationConfig).length > 0 ? generationConfig : undefined,
      timeoutMs:
        requestedModel.startsWith('gemini-4-') || enableThinking || enableWebSearch
          ? 210000
          : 140000,
    });

    const finalReply = appendClientGroundingSourcesMarkdown(
      cleanGeminiReply(restResult.text),
      restResult.groundingSources
    );
    if (shouldLearnMemory) {
      void scheduleGeminiMemoryLearning({
        apiKey,
        userMessage: rawUserMessage || message,
        assistantReply: finalReply,
      });
    }

    return {
      success: true,
      reply: finalReply,
      modelUsed: restResult.modelUsed,
      thinkingUsed: Boolean(
        enableThinking ||
          requestedModel === 'gemini-4-argon' ||
          requestedModel === 'gemini-4-neon'
      ),
      groundingSources: restResult.groundingSources,
      webSearchUsed: restResult.webSearchUsed,
    };
  } catch (err: any) {
    const errMessage = err?.message || 'Network error';
    return {
      success: false,
      error: errMessage,
      reply: `⚠️ **Gemini Error**: ${errMessage}`,
    };
  }
}

/**
 * Produces a crisp local conversation title immediately when the user sends their first prompt
 * before the AI-refined title resolves.
 */
export function deriveImmediateChatTitle(
  rawQuery: string,
  attachments: Array<{ name: string; isImage?: boolean }> = []
): string {
  const cleanedRaw = rawQuery
    .replace(/\s+/g, ' ')
    .replace(/[`*_#>]+/g, '')
    .trim();

  if (cleanedRaw) {
    const stripped = cleanedRaw
      .replace(
        /^(?:hey\s+(?:gemini|eclipse|aether)[,!\s]+|(?:please|can\s+you(?:\s+please)?|could\s+you(?:\s+please)?|would\s+you(?:\s+please)?|help\s+me(?:\s+to)?|i\s+need(?:\s+you\s+to)?|give\s+me|give\s+a|tell\s+me(?:\s+about)?|explain(?:\s+to\s+me)?|summarize|write\s+(?:me\s+)?(?:a|an)?|create\s+(?:a|an)?|generate\s+(?:a|an)?|make\s+(?:a|an)?)\s+)/i,
        ''
      )
      .replace(/[?!.:;,\s]+$/g, '')
      .trim();

    const candidate = stripped.length >= 3 ? stripped : cleanedRaw.replace(/[?!.:;,\s]+$/g, '').trim();
    if (candidate) {
      const normalized = candidate.charAt(0).toUpperCase() + candidate.slice(1);
      if (normalized.length <= 42) return normalized;
      const truncated = normalized.slice(0, 40);
      const lastSpace = truncated.lastIndexOf(' ');
      return `${(lastSpace > 16 ? truncated.slice(0, lastSpace) : truncated).trim()}…`;
    }
  }

  if (attachments.length > 0) {
    const first = attachments[0];
    const baseName = first.name.replace(/\.[a-z0-9]{1,8}$/i, '').replace(/[_-]+/g, ' ').trim();
    if (baseName && !/^image$/i.test(baseName) && !/^screenshot/i.test(baseName)) {
      const formatted = baseName.charAt(0).toUpperCase() + baseName.slice(1);
      return formatted.length <= 40 ? formatted : `${formatted.slice(0, 38).trim()}…`;
    }
    return first.isImage ? 'Image Analysis' : 'Document Analysis';
  }

  return 'New Conversation';
}

/**
 * Generates a short 2–5 word conversation title after the first turn using a lightweight Gemini model.
 */
export async function generateGeminiChatTitle(options: {
  userPrompt: string;
  assistantReply?: string;
  attachments?: Array<{ name: string; isImage?: boolean }>;
  apiKey?: string;
}): Promise<string | null> {
  const { userPrompt, assistantReply = '', attachments = [], apiKey } = options;
  const activeKey = (apiKey || getActiveGeminiApiKey()).trim();
  if (!activeKey) return null;

  const attSummary =
    attachments.length > 0
      ? `Attachments: ${attachments.map((a) => `${a.name}${a.isImage ? ' (image)' : ''}`).join(', ')}\n`
      : '';
  const cleanUser = userPrompt.replace(/\s+/g, ' ').trim().slice(0, 500);
  const cleanAssistant = assistantReply.replace(/```[\s\S]*?```/g, '[code]').replace(/\s+/g, ' ').trim().slice(0, 600);
  if (!cleanUser && !cleanAssistant && !attSummary) return null;

  try {
    const res = await callGeminiChat({
      model: 'gemini-3.5-flash-lite',
      enableThinking: false,
      enableWebSearch: false,
      skipMemoryLearning: true,
      isolateConversation: true,
      skipResponseLengthCap: true,
      apiKey: activeKey,
      message:
        `Generate a concise, descriptive 2 to 5 word title for this chat conversation.\n` +
        `Rules:\n` +
        `- Return ONLY the plain title text.\n` +
        `- No quotes, no markdown, no bullets, no prefix like "Title:", and no trailing punctuation.\n` +
        `- Use Title Case.\n\n` +
        `${attSummary}` +
        `User message: ${cleanUser || '(uploaded attachment)'}\n` +
        (cleanAssistant ? `Assistant reply excerpt: ${cleanAssistant}` : ''),
    });

    if (!res.success || !res.reply || res.reply.trim().startsWith('⚠️')) {
      return null;
    }

    const firstLine = res.reply
      .split(/\r?\n/)[0]
      .replace(/^["'`*#\-\s:]+|["'`*.\-:;!\s]+$/g, '')
      .replace(/^title\s*:\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!firstLine || firstLine.length < 2) return null;
    if (firstLine.length <= 46) return firstLine;
    const cut = firstLine.slice(0, 44);
    const spaceIdx = cut.lastIndexOf(' ');
    return (spaceIdx > 18 ? cut.slice(0, spaceIdx) : cut).trim();
  } catch {
    return null;
  }
}

function extractClientImageFromPayload(data: any): {
  dataUrl: string;
  mimeType: string;
  caption: string;
  blockReason: string;
} {
  const candidates = Array.isArray(data?.candidates) ? data.candidates : [];
  let dataUrl = '';
  let mimeType = 'image/png';
  const textBits: string[] = [];
  let blockReason = String(data?.promptFeedback?.blockReason || data?.prompt_feedback?.block_reason || '');

  for (const cand of candidates) {
    if (!blockReason && cand?.finishReason && !['STOP', 'MAX_TOKENS'].includes(String(cand.finishReason))) {
      blockReason = String(cand.finishReason);
    }
    const outParts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
    for (const p of outParts) {
      const inline = p?.inlineData || p?.inline_data;
      if (inline?.data && !dataUrl) {
        mimeType = inline.mimeType || inline.mime_type || 'image/png';
        dataUrl = `data:${mimeType};base64,${inline.data}`;
      } else if (typeof p?.text === 'string' && p.text.trim() && !p?.thought) {
        textBits.push(p.text.trim());
      }
    }
  }

  return {
    dataUrl,
    mimeType,
    caption: textBits.join('\n').trim(),
    blockReason,
  };
}

/**
 * Generates or edits an image using Gemini Image models (server route with direct REST multi-model fallback).
 */
export async function generateGeminiImage(options: {
  prompt: string;
  aspectRatio?: string;
  highQuality?: boolean;
  imageSize?: string;
  enableWebSearch?: boolean;
  referenceImages?: Array<{ dataUrl?: string; type?: string; mimeType?: string }>;
  apiKey?: string;
}): Promise<{
  success: boolean;
  dataUrl?: string;
  mimeType?: string;
  caption?: string;
  modelUsed?: string;
  error?: string;
}> {
  const {
    prompt,
    aspectRatio = '1:1',
    highQuality = false,
    imageSize,
    enableWebSearch = false,
    referenceImages = [],
    apiKey: explicitKey,
  } = options;
  const apiKey = (explicitKey || getActiveGeminiApiKey()).trim();
  if (!apiKey) {
    return { success: false, error: 'Gemini API key is missing. Please add a valid key in Settings.' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { success: false, error: 'Offline: AI image generation requires an internet connection.' };
  }

  const normalizedRefs = referenceImages.slice(0, 3).map((r) => ({
    dataUrl: r.dataUrl,
    mimeType: r.mimeType || r.type,
    type: r.type || r.mimeType,
  }));

  const backendRes = await postBackendJson<{
    dataUrl?: string;
    mimeType?: string;
    caption?: string;
    modelUsed?: string;
  }>(
    '/api/gemini/generate-image',
    { prompt, aspectRatio, highQuality, imageSize, enableWebSearch, referenceImages: normalizedRefs },
    apiKey,
    120000
  );

  if (backendRes.status === 'ok' && backendRes.data?.dataUrl) {
    return {
      success: true,
      dataUrl: backendRes.data.dataUrl,
      mimeType: backendRes.data.mimeType || 'image/png',
      caption: backendRes.data.caption || '',
      modelUsed: backendRes.data.modelUsed,
    };
  }

  const canFallbackDirect =
    backendRes.status === 'unavailable' ||
    (backendRes.status === 'http-error' &&
      (backendRes.code === 408 || backendRes.code === 502 || backendRes.code === 503 || backendRes.code === 504));

  if (backendRes.status === 'http-error' && !canFallbackDirect) {
    return { success: false, error: backendRes.error };
  }

  // Direct Google REST fallback (for Firebase Hosting / static deployments or transient proxy errors)
  try {
    const parts: any[] = [];
    for (const ref of normalizedRefs) {
      if (ref.dataUrl && ref.dataUrl.includes('base64,')) {
        const [header, b64] = ref.dataUrl.split('base64,');
        const m = header.match(/data:([^;]+);/);
        const mimeType = ref.mimeType || ref.type || m?.[1] || 'image/png';
        if (mimeType.startsWith('image/') && b64.trim()) {
          parts.push({ inlineData: { mimeType, data: b64.trim() } });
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

    const useVertex = getCachedKeyEndpoint(apiKey) === 'aiplatform';
    let lastError = backendRes.status === 'http-error' ? backendRes.error : '';
    let lastCaption = '';
    let lastBlockReason = '';

    for (const imageModel of imageModels) {
      const supportsExtended = imageModel === 'gemini-nano-banana-2.1' || imageModel === 'gemini-3-pro-image';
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

      const payloadVariants: Array<Record<string, any>> = [
        {
          contents: [{ role: 'user', parts }],
          generationConfig: {
            responseModalities: ['IMAGE', 'TEXT'],
            imageConfig,
          },
          ...(enableWebSearch && imageModel === 'gemini-nano-banana-2.1'
            ? { tools: [{ googleSearch: { searchTypes: { webSearch: {}, imageSearch: {} } } }] }
            : enableWebSearch && imageModel === 'gemini-3-pro-image'
            ? { tools: [{ googleSearch: {} }] }
            : {}),
        },
        {
          contents: [{ role: 'user', parts }],
          generationConfig: {
            responseModalities: ['IMAGE', 'TEXT'],
            imageConfig,
          },
        },
        {
          contents: [{ role: 'user', parts }],
          generationConfig: { imageConfig },
        },
        {
          contents: [{ role: 'user', parts }],
        },
      ];

      const endpoint = useVertex
        ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(imageModel)}:generateContent`
        : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(imageModel)}:generateContent`;

      for (let vIdx = 0; vIdx < payloadVariants.length; vIdx++) {
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(payloadVariants[vIdx]),
        });

        if (!resp.ok) {
          const errData = await resp.json().catch(() => null);
          const errMsg = errData?.error?.message || `HTTP ${resp.status}: Image generation failed.`;
          lastError = errMsg;
          if (isAuthErrorResponse(resp.status, errMsg)) {
            return { success: false, error: errMsg };
          }
          if (isClientDeprecationOrNotFoundError(resp.status, errMsg)) {
            break;
          }
          if (resp.status !== 400) {
            break;
          }
          continue;
        }

        const data = await resp.json();
        const extracted = extractClientImageFromPayload(data);
        if (extracted.dataUrl) {
          return {
            success: true,
            dataUrl: extracted.dataUrl,
            mimeType: extracted.mimeType,
            caption: extracted.caption,
            modelUsed: imageModel,
          };
        }
        if (extracted.caption) lastCaption = extracted.caption;
        if (extracted.blockReason) lastBlockReason = extracted.blockReason;
        if (vIdx === 0) continue;
        break;
      }
    }

    const detailedError = lastBlockReason
      ? `Image generation was blocked (${lastBlockReason}). Try rephrasing your visual prompt.`
      : lastCaption
      ? `The image model returned text instead of an image: "${lastCaption.slice(0, 220)}"`
      : lastError || 'The image models did not return image bytes for this prompt.';

    return { success: false, error: detailedError };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Image generation failed.' };
  }
}

/**
 * Stream Gemini responses using Server-Sent Events (SSE) via /api/gemini/stream
 * Automatically falls back to direct REST streaming when hosted statically (Firebase Hosting).
 */
export async function streamGeminiChat(
  options: GeminiRequestOptions,
  onChunk: (text: string, fullText: string) => void,
  signal?: AbortSignal
): Promise<{ success: boolean; fullText: string; error?: string }> {
  const {
    message,
    rawUserMessage,
    skipMemoryLearning = false,
    model = 'gemini-3.5-flash-lite',
    enableThinking = false,
    enableWebSearch = false,
    sources = [],
    attachments = [],
    history = [],
    apiKey: explicitKey,
    agentContext,
    clientTimeContext,
  } = options;

  const apiKey = (explicitKey || getActiveGeminiApiKey()).trim();
  if (!apiKey) {
    return { success: false, fullText: '', error: 'Gemini API key is missing.' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { success: false, fullText: '', error: 'Offline: AI streaming requires an internet connection.' };
  }

  const streamSurface = agentContext?.surface || 'gemini-workspace';
  const personalization = buildActiveGeminiPersonalizationPayload(undefined, streamSurface);
  const effectiveTimeContext = clientTimeContext || buildClientTimeContext();

  if (backendApiStatus !== 'static-host') {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      headers['x-gemini-api-key'] = apiKey;

      const res = await fetch('/api/gemini/stream', {
        method: 'POST',
        headers,
        signal,
        body: JSON.stringify({
          message,
          model,
          enableThinking,
          enableWebSearch: Boolean(enableWebSearch),
          sources,
          attachments,
          history,
          personalization,
          clientTimeContext: effectiveTimeContext,
          agentContext,
        }),
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const isHtml = contentType.includes('text/html');

      if (res.status === 404 || res.status === 405 || isHtml) {
        backendApiStatus = 'static-host';
      } else if (!res.ok) {
        const errData = contentType.includes('application/json') ? await res.json().catch(() => ({})) : {};
        return { success: false, fullText: '', error: errData.error || `HTTP ${res.status}` };
      } else if (res.body) {
        backendApiStatus = 'available';
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let fullText = '';
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n\n');
          buffer = lines.pop() || '';

          for (const block of lines) {
            const trimmed = block.trim();
            if (!trimmed || !trimmed.startsWith('data: ')) continue;
            const payloadStr = trimmed.slice(6).trim();
            if (payloadStr === '[DONE]') continue;
            try {
              const parsed = JSON.parse(payloadStr);
              const piece = parsed.text ?? parsed.chunk;
              if (piece) {
                fullText += piece;
                onChunk(piece, fullText);
              }
              if (parsed.done && parsed.reply && !fullText) {
                fullText = parsed.reply;
                onChunk(parsed.reply, fullText);
              }
              if (parsed.error) {
                return { success: false, fullText, error: parsed.error };
              }
            } catch {
              // skip malformed line
            }
          }
        }

        const cleaned = cleanGeminiReply(fullText);
        if (!skipMemoryLearning) {
          void scheduleGeminiMemoryLearning({
            apiKey,
            userMessage: rawUserMessage || message,
            assistantReply: cleaned,
          });
        }
        return { success: true, fullText: cleaned };
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { success: true, fullText: '[Response stopped by user]' };
      }
      // Fall through to direct REST
    }
  }

  // Static hosting direct fallback
  const result = await callGeminiChat({
    message,
    rawUserMessage,
    skipMemoryLearning,
    model,
    enableThinking,
    enableWebSearch,
    sources,
    attachments,
    history,
    apiKey,
    agentContext,
    clientTimeContext: effectiveTimeContext,
  });

  if (result.success) {
    onChunk(result.reply, result.reply);
    return { success: true, fullText: result.reply };
  }
  return { success: false, fullText: '', error: result.error || 'Streaming failed' };
}

function extractSynthesisContinuityContext(accumulatedMd: string): string {
  const headingLines = accumulatedMd
    .split('\n')
    .filter((l) => /^#{1,3}\s+/.test(l))
    .slice(-45)
    .join('\n');
  const tailText = accumulatedMd.slice(-1600).trim();
  return [
    headingLines ? `Headings Already Written:\n${headingLines}` : '',
    tailText ? `Trailing Context:\n${tailText}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function countSynthesisWords(text: string): number {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * Study Guide / Briefing / FAQ / Audio Overview synthesis (Express + Firebase Hosting compatible).
 * Supports Basic (~15p), Concept (~30p), and Understanding (~55p) weightage orchestration for
 * Essential Notes (`module_notes`) and Briefing Docs (`briefing_doc`).
 */
export async function synthesizeStudyDocument(options: {
  type: 'study_guide' | 'briefing_doc' | 'faq' | 'audio_overview' | 'topics_covered' | 'module_notes';
  sources: Array<{ title: string; content: string }>;
  title?: string;
  model?: string;
  weightage?: 'basic' | 'concept' | 'understanding';
  signal?: AbortSignal;
  onProgress?: (label: string) => void;
}): Promise<{ title: string; content: string; modelUsed?: string }> {
  const {
    type,
    sources,
    title = 'Research Synthesis',
    model,
    weightage = 'basic',
    signal,
    onProgress,
  } = options;
  if (signal?.aborted) {
    throw new DOMException('Generation stopped by user', 'AbortError');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Offline: Studio AI synthesis requires an internet connection.');
  }
  const apiKey = getActiveGeminiApiKey();

  const isHeavySynthesis = type === 'module_notes' || type === 'study_guide' || type === 'briefing_doc';
  const supportsWeightage = type === 'module_notes' || type === 'briefing_doc';
  const effectiveWeightage = supportsWeightage ? weightage : 'basic';
  const effectiveModelForBackend =
    type === 'module_notes'
      ? model === 'gemini-4-argon' || model === 'gemini-4-neon'
        ? model
        : 'gemini-4-carbon'
      : model;

  const basePasses =
    effectiveWeightage === 'understanding' ? 3 : effectiveWeightage === 'concept' ? 2 : 1;

  const kindLabel =
    type === 'module_notes'
      ? 'Essential Notes'
      : type === 'briefing_doc'
      ? 'Briefing Doc'
      : type === 'study_guide'
      ? 'Study Guide'
      : type === 'topics_covered'
      ? 'Topics Covered'
      : 'Synthesis';
  const weightageLabel =
    effectiveWeightage === 'understanding'
      ? 'Understanding (~55p)'
      : effectiveWeightage === 'concept'
      ? 'Concept (~30p)'
      : 'Basic (~15p)';

  const combinedSources = sources
    .map((s, idx) => `[Source ${idx + 1}: ${s.title}]\n${s.content}`)
    .join('\n\n');

  const runSinglePass = async (
    partIndex: number,
    totalParts: number,
    continuationContext: string
  ): Promise<{ title: string; content: string; modelUsed?: string }> => {
    if (signal?.aborted) {
      throw new DOMException('Generation stopped by user', 'AbortError');
    }

    const backendRes = await postBackendJson<{ title: string; content: string; modelUsed?: string }>(
      '/api/gemini/synthesize',
      {
        type,
        sources,
        title,
        model: effectiveModelForBackend,
        weightage: effectiveWeightage,
        partIndex,
        totalParts,
        continuationContext: continuationContext || undefined,
      },
      apiKey,
      isHeavySynthesis ? 300000 : 165000,
      signal
    );

    if (backendRes.status === 'aborted') {
      throw new DOMException('Generation stopped by user', 'AbortError');
    }
    if (backendRes.status === 'ok') {
      return backendRes.data;
    }
    const canFallbackSynthDirect =
      Boolean(apiKey) &&
      backendRes.status === 'http-error' &&
      (backendRes.code === 408 || backendRes.code === 502 || backendRes.code === 503 || backendRes.code === 504);
    if (backendRes.status === 'http-error' && !canFallbackSynthDirect) {
      throw new Error(backendRes.error);
    }

    if (!apiKey) {
      throw new Error('Gemini API key is missing. Please add it in Settings or Login.');
    }

    const weightageNote = supportsWeightage
      ? effectiveWeightage === 'understanding'
        ? '\n[WEIGHTAGE: UNDERSTANDING (~55 Pages)] Write an exhaustive instructional treatise (~5,500-6,500 words per part) with rich multi-paragraph prose, step-by-step explanations, worked examples, edge cases, derivations, and tables.'
        : effectiveWeightage === 'concept'
        ? '\n[WEIGHTAGE: CONCEPT (~30 Pages)] Write an expanded conceptual reference (~4,500-5,800 words per part) explaining underlying mechanisms, edge cases, formal derivations, and structured comparisons.'
        : '\n[WEIGHTAGE: BASIC (~15 Pages)] Deliver a crisp, balanced reference synthesis (~4,000-5,200 words).'
      : '';

    const partNote =
      supportsWeightage && totalParts > 1
        ? partIndex === 1
          ? `\n[PART 1 OF ${totalParts}] First write a # Master Document Roadmap splitting all sources into ${totalParts} parts, then write ONLY Part 1 in full depth and stop cleanly before Part 2.`
          : `\n[PART ${partIndex} OF ${totalParts}] Continue seamlessly from Part ${partIndex - 1} without repeating earlier headings or material.\n\n[ALREADY COVERED]:\n${continuationContext}`
        : '';

    let synthesisPrompt = 'Summarize and organize key insights from these sources:';
    if (type === 'module_notes') {
      synthesisPrompt =
        'Execute the Multi-Source Module Synthesis Algorithm across ALL provided sources:\n' +
        '1. Scan every single source completely.\n' +
        '2. Where textbook/bookish wording is already thorough and accurate, preserve that rigorous bookish language and definitions; where material is overly abstracted or terse, expand it with clear, detailed pedagogical explanations.\n' +
        '3. Cross-check all sources for repeated/overlapping content, REMOVE duplicates, and MERGE complementary details cleanly.\n' +
        '4. Deliver the unified result as structured topic-by-topic Markdown (# Chapter / ## Topic N: ..., ### Subtopics, tables, LaTeX math $...$/$$...$$) ready to learn topic by topic in Aether Studio or save straight into Aether-Note Sections & Pages:' +
        weightageNote +
        partNote;
    } else if (type === 'study_guide') {
      synthesisPrompt =
        `Generate an exhaustive Study Guide & Time-Budgeted Roadmap across ALL ${sources.length} provided sources:\n` +
        '1. List ALL topics across all sources and EVERY subtopic under each topic (zero omissions).\n' +
        '2. Provide realistic estimated study time for EVERY subtopic, each topic subtotal, and the grand total study time.\n' +
        '3. Start with a Master Study Schedule Markdown table (`| Topic | Subtopics Covered | Est. Time | Mastery Focus |`), then detail each `# Topic N: ... (Est. X hr Y min)` and `## Subtopic (Est. Z min)` with clear explanations, key terms, formulas, examples, and checkpoint questions:';
    } else if (type === 'briefing_doc') {
      synthesisPrompt =
        `Generate an exhaustive, Google NotebookLM Reference Briefing Document formatted for book PDF export covering EVERY SINGLE PORTION of all ${sources.length} sources:\n` +
        '1. Cover every section, mechanism, definition, evidence, nuance, and takeaway without omitting any source content.\n' +
        '2. Organize cleanly with numbered `# Chapter 1: ...`, `# Chapter 2: ...` headings, `##` sections, `###` subsections, bordered Markdown comparison tables, `> **Key Principle:** ...` callouts, and worked examples:' +
        weightageNote +
        partNote;
    } else if (type === 'faq') {
      synthesisPrompt = 'Generate a 5-question Frequently Asked Questions (FAQ) guide answering the most critical inquiries addressed in these sources:';
    } else if (type === 'audio_overview') {
      synthesisPrompt = "Generate an engaging dual-host podcast discussion script ('Host Alex' and 'Host Morgan') discussing and dissecting these sources in an insightful, conversational Aether Studio style:";
    } else if (type === 'topics_covered') {
      synthesisPrompt = 'Analyze all the provided sources and generate a comprehensive, structured, categorized list of ALL topics, domains, subtopics, and key themes covered across the sources:';
    }

    const restResult = await callDirectGoogleRest({
      apiKey,
      model: effectiveModelForBackend || 'gemini-3.5-flash-lite',
      enableThinking: isHeavySynthesis,
      generationConfig: isHeavySynthesis
        ? {
            thinkingConfig: {
              thinkingLevel:
                effectiveModelForBackend === 'gemini-4-argon' || effectiveModelForBackend === 'gemini-4-neon'
                  ? 'MEDIUM'
                  : 'LOW',
            },
            ...(supportsWeightage && effectiveWeightage !== 'basic' ? { maxOutputTokens: 32768 } : {}),
          }
        : undefined,
      timeoutMs: isHeavySynthesis ? 260000 : 145000,
      signal,
      contents: [{ role: 'user', parts: [{ text: `${synthesisPrompt}\n\n${combinedSources}` }] }],
      systemInstruction:
        effectiveWeightage === 'understanding'
          ? 'You are an elite textbook author writing in Maximum Depth Understanding mode with rich multi-paragraph prose, step-by-step walkthroughs, worked examples, formulas, and tables.'
          : 'You are an elite academic synthesizer. Produce beautifully formatted, deduplicated, deeply insightful markdown documents.',
    });

    return {
      title: `${title} - ${type === 'module_notes' ? 'ESSENTIAL NOTES' : type.replace('_', ' ').toUpperCase()}`,
      content: restResult.text,
      modelUsed: restResult.modelUsed,
    };
  };

  const parts: string[] = [];
  let docTitle = `${title} - ${type === 'module_notes' ? 'ESSENTIAL NOTES' : type.replace('_', ' ').toUpperCase()}`;
  let lastModelUsed: string | undefined;

  for (let p = 1; p <= basePasses; p++) {
    onProgress?.(
      basePasses > 1
        ? `Synthesizing ${kindLabel} (${weightageLabel} · Part ${p}/${basePasses})...`
        : `Synthesizing ${kindLabel}...`
    );
    const continuity = p > 1 ? extractSynthesisContinuityContext(parts.join('\n\n')) : '';
    const passRes = await runSinglePass(p, basePasses, continuity);
    if (signal?.aborted) {
      throw new DOMException('Generation stopped by user', 'AbortError');
    }
    docTitle = passRes.title || docTitle;
    lastModelUsed = passRes.modelUsed || lastModelUsed;
    if (passRes.content?.trim()) {
      parts.push(passRes.content.trim());
    }
  }

  let assembled = parts.join('\n\n');

  // Depth safeguard for Concept (~30p -> ~7.5k+ words) and Understanding (~55p -> ~15k+ words)
  if (supportsWeightage && !signal?.aborted) {
    const wordFloor = effectiveWeightage === 'understanding' ? 14200 : effectiveWeightage === 'concept' ? 6800 : 0;
    const currentWords = countSynthesisWords(assembled);
    if (wordFloor > 0 && currentWords < wordFloor) {
      const extraPartIndex = basePasses + 1;
      onProgress?.(
        `Expanding ${kindLabel} (${weightageLabel} · Deep Supplement)...`
      );
      const supplementCtx =
        extractSynthesisContinuityContext(assembled) +
        `\n\n[DEPTH EXPANSION INSTRUCTION]: The document currently stands at ${currentWords.toLocaleString()} words. Add Part ${extraPartIndex} (${extraPartIndex} of ${extraPartIndex}) focusing on deep step-by-step worked examples, edge-case dissections, advanced mechanisms, derivations, and cross-topic comparison tables without repeating earlier headings.`;
      try {
        const extraRes = await runSinglePass(extraPartIndex, extraPartIndex, supplementCtx);
        if (!signal?.aborted && extraRes.content?.trim()) {
          parts.push(extraRes.content.trim());
          assembled = parts.join('\n\n');
          lastModelUsed = extraRes.modelUsed || lastModelUsed;
        }
      } catch (err) {
        if (signal?.aborted || isAbortError(err)) throw err;
        // Preserve already completed core parts if optional depth pass fails
      }
    }
  }

  return {
    title: docTitle,
    content: assembled,
    modelUsed: lastModelUsed,
  };
}

function parseClientFaqQuestionsRaw(rawText: string): Array<Record<string, any>> {
  const stripped = String(rawText || '')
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
    // Fallback below
  }

  const match = stripped.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const parsedObj = JSON.parse(match[0]);
      const arr = extractArray(parsedObj);
      if (arr.length > 0) return arr;
    } catch {
      // Proceed to balanced object scanner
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
}

/**
 * Interactive Quiz Lab Generator (MCQ, MSQ, T/F, A&R, Fill in the Blank, QnA, Case Study, Coding + 12 Hidden Tests).
 */
export async function generateInteractiveSourceFaq(options: {
  sources: Array<{ title: string; content: string }>;
  title?: string;
  config: SourceFaqConfig;
  model?: string;
  signal?: AbortSignal;
}): Promise<SourceFaqSession> {
  const { sources, title = 'Quiz Assessment', config, model, signal } = options;
  if (signal?.aborted) {
    throw new DOMException('Generation stopped by user', 'AbortError');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Offline: Generating a Quiz requires an internet connection.');
  }
  const apiKey = getActiveGeminiApiKey();
  const count = Math.min(50, Math.max(1, Math.round(config.count || 8)));
  const requestTimeoutMs = Math.max(220000, count * 7500);

  const backendRes = await postBackendJson<{ session: SourceFaqSession }>(
    '/api/gemini/faq',
    {
      sources,
      title,
      types: config.types,
      count,
      difficultyMix: config.difficultyMix,
      codingLanguage: config.codingLanguage,
      model,
    },
    apiKey,
    requestTimeoutMs,
    signal
  );

  if (backendRes.status === 'aborted') {
    throw new DOMException('Generation stopped by user', 'AbortError');
  }
  if (backendRes.status === 'ok' && backendRes.data?.session?.questions?.length) {
    return backendRes.data.session;
  }
  const canFallbackFaqDirect =
    Boolean(apiKey) &&
    backendRes.status === 'http-error' &&
    (backendRes.code === 408 || backendRes.code === 502 || backendRes.code === 503 || backendRes.code === 504);
  if (backendRes.status === 'http-error' && !canFallbackFaqDirect) {
    throw new Error(backendRes.error);
  }

  // Static deployment fallback via direct Google REST
  if (!apiKey) {
    throw new Error('Gemini API key is missing. Please add it in Settings or Login.');
  }

  const combinedSources = sources
    .map((s, idx) => `[Source ${idx + 1}: ${s.title}]\n${s.content}`)
    .join('\n\n');
  const selectedTypes = config.types.length
    ? config.types
    : (['mcq', 'msq', 'tf', 'ar', 'fib', 'qna', 'case_study'] as FaqQuestionType[]);

  const allowedSet = new Set<FaqQuestionType>(['mcq', 'msq', 'tf', 'ar', 'fib', 'qna', 'case_study', 'coding']);
  const normalizeType = (raw: unknown, fallback: FaqQuestionType): FaqQuestionType => {
    const cleaned = String(raw || '').trim().toLowerCase();
    if (allowedSet.has(cleaned as FaqQuestionType)) return cleaned as FaqQuestionType;
    if (cleaned === 'q&a' || cleaned === 'qa' || cleaned === 'short_answer' || cleaned === 'long_answer' || cleaned === 'subjective') return 'qna';
    if (cleaned === 'true_false' || cleaned === 't/f') return 'tf';
    if (cleaned === 'assertion_reason' || cleaned === 'a&r') return 'ar';
    if (cleaned === 'fill_in_the_blank' || cleaned === 'fill_in_blank' || cleaned === 'fill_blank' || cleaned === 'fill-in-the-blank' || cleaned === 'cloze' || cleaned === 'blank') return 'fib';
    if (cleaned === 'case-study' || cleaned === 'case study') return 'case_study';
    return fallback;
  };

  const collectedRaw: any[] = [];
  const maxChunk = selectedTypes.includes('coding') ? 8 : 15;
  let lastModelUsed = model || 'gemini-3.5-flash-lite';

  while (collectedRaw.length < count && !signal?.aborted) {
    const batchCount = Math.min(count - collectedRaw.length, maxChunk);
    const avoidTopics = collectedRaw
      .map((item) => `${String(item?.topic || '').trim()}: ${String(item?.prompt || '').trim().slice(0, 90)}`)
      .slice(-40);
    const avoidBlock =
      avoidTopics.length > 0
        ? `\nAvoid repeating these already covered questions:\n- ${avoidTopics.join('\n- ')}\n`
        : '';

    const prompt =
      `Generate an interactive Quiz JSON object {"questions": [...]} of EXACTLY ${batchCount} distinct, non-repetitive questions grounded strictly in the provided sources.\n` +
      `Question types to include across the set: ${selectedTypes.join(', ')}.\n` +
      `Difficulty mix: ${config.difficultyMix} (always include both hard/vast synthesis AND easy core foundations; zero duplicates or out-of-context items).${avoidBlock}\n` +
      `FIELD RULES PER TYPE:\n` +
      `- Every question MUST include: "type" (one of ${selectedTypes.join(', ')}), "difficulty" ("easy"|"medium"|"hard"), "topic", and "prompt".\n` +
      `- "fib": statement in "prompt" containing 1-2 blanks marked strictly as "___", array "blankAnswers" matching each "___" in order, optional "acceptableAnswers", and grounded "explanation".\n` +
      `- "qna": clear question in "prompt", structured 2-4 paragraph Markdown/KaTeX "answer", and 3-5 "keyPoints" strings.\n` +
      `- "mcq": 4 "options", 0-based "correctIndex", and "explanation".\n` +
      `- "msq": 4-5 "options", "correctIndices" array, and "explanation".\n` +
      `- "tf": statement in "prompt", boolean "correctBoolean", and "explanation".\n` +
      `- "ar": "assertion", "reason", exact 4 A&R "options", "correctIndex", and "explanation".\n` +
      `- "case_study": "casePassage", "prompt", and "subQuestions" ([{id, prompt, answer}]).\n` +
      `- "coding": codingTitle, codingLanguage (${config.codingLanguage}), prompt, inputFormat, outputFormat, operations[], constraints[], starterCode, sampleTestCases (2-3), hiddenTestCases (exact 12), and optimalSolution{language,code,timeComplexity,spaceComplexity,explanation}.\n\n` +
      `SOURCES:\n${combinedSources}`;

    const restResult = await callDirectGoogleRest({
      apiKey,
      model: model || 'gemini-3.5-flash-lite',
      enableThinking: true,
      generationConfig: {
        responseMimeType: 'application/json',
        maxOutputTokens: 32768,
        thinkingConfig: {
          thinkingLevel: model === 'gemini-4-argon' || model === 'gemini-4-neon' ? 'MEDIUM' : 'LOW',
        },
      },
      timeoutMs: 195000,
      signal,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      systemInstruction:
        'You are an academic assessment architect. Return strictly valid JSON object {"questions": [...]} matching the Quiz schema.',
    });
    lastModelUsed = restResult.modelUsed;
    const chunkItems = parseClientFaqQuestionsRaw(restResult.text);
    if (chunkItems.length === 0) break;
    for (const item of chunkItems) {
      if (collectedRaw.length >= count) break;
      collectedRaw.push(item);
    }
  }

  const normalizedQuestions = collectedRaw
    .slice(0, count)
    .map((q, idx) => {
      const qType = normalizeType(q?.type, selectedTypes[idx % selectedTypes.length]);
      const promptStr = String(q?.prompt || q?.question || q?.query || q?.statement || '').trim();
      const answerStr = String(q?.answer || q?.response || q?.explanation || '').trim();
      if (!promptStr && !answerStr && !q?.assertion) return null;
      const blankAnswers =
        qType === 'fib'
          ? Array.isArray(q?.blankAnswers) && q.blankAnswers.length > 0
            ? q.blankAnswers.map((b: unknown) => String(b || '').trim()).filter(Boolean)
            : answerStr
            ? [answerStr]
            : ['key concept']
          : q?.blankAnswers;
      return {
        ...q,
        type: qType,
        id: String(q?.id || `faq-q-${idx + 1}`),
        topic: String(q?.topic || `Topic ${idx + 1}`),
        prompt:
          qType === 'fib' && promptStr && !/_{2,}/.test(promptStr)
            ? `${promptStr.replace(/[:.\s]+$/, '')}: ___`
            : promptStr || String(q?.assertion || `Question ${idx + 1}`),
        blankAnswers,
        acceptableAnswers: qType === 'fib' && Array.isArray(q?.acceptableAnswers) ? q.acceptableAnswers : q?.acceptableAnswers,
        answer: qType === 'qna' ? (answerStr || 'Review grounded explanation from sources.') : q?.answer,
        keyPoints: qType === 'qna' ? (Array.isArray(q?.keyPoints) ? q.keyPoints.map(String) : []) : q?.keyPoints,
        difficulty: q?.difficulty === 'easy' || q?.difficulty === 'hard' ? q.difficulty : 'medium',
        hiddenTestCases:
          qType === 'coding' && Array.isArray(q?.hiddenTestCases)
            ? q.hiddenTestCases.slice(0, 12)
            : q?.hiddenTestCases,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (normalizedQuestions.length === 0) {
    throw new Error('No valid questions were returned by the model. Please try again.');
  }

  return {
    id: `faq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: `${title.trim() || 'Quiz Assessment'} - Quiz`,
    createdAt: Date.now(),
    sourceCount: sources.length,
    sourceNames: sources.map((s) => s.title).slice(0, 8),
    modelUsed: lastModelUsed,
    config,
    questions: normalizedQuestions as FaqQuestionItem[],
  };
}

/**
 * Exam Schedule Photo Decoder (Express + Firebase Hosting compatible).
 */
export async function decodeExamScheduleImage(options: {
  imageDataUrl: string;
  mimeType?: string;
}): Promise<{ exams: Array<Record<string, string>>; modelUsed?: string }> {
  const { imageDataUrl, mimeType: explicitMime } = options;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Offline: Exam schedule AI scan requires an internet connection.');
  }
  const apiKey = getActiveGeminiApiKey();

  const backendRes = await postBackendJson<{ exams: Array<Record<string, string>>; modelUsed?: string }>(
    '/api/gemini/decode-exam-schedule',
    { imageDataUrl, mimeType: explicitMime },
    apiKey,
    45000
  );

  if (backendRes.status === 'ok') {
    return backendRes.data;
  }
  if (backendRes.status === 'http-error') {
    throw new Error(backendRes.error);
  }

  if (!apiKey) {
    throw new Error('Gemini API key is missing. Please add it in Settings.');
  }

  const [header, base64Data] = imageDataUrl.split('base64,');
  let mimeType = explicitMime || '';
  if (!mimeType || !mimeType.includes('/')) {
    const match = header.match(/data:([^;]+);/);
    mimeType = match?.[1] || 'image/png';
  }

  const extractionPrompt =
    'Inspect this exam schedule image carefully. Extract every individual exam row visible in the photo. ' +
    'Return ONLY a JSON object with shape {"exams":[{"course":"","title":"","date":"YYYY-MM-DD or readable date","time":"","venue":"","notes":""}]}.';

  const restResult = await callDirectGoogleRest({
    apiKey,
    model: 'gemini-4-hydrogen',
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType, data: base64Data.trim() } },
          { text: extractionPrompt },
        ],
      },
    ],
    generationConfig: { responseMimeType: 'application/json' },
  });

  let parsed: { exams?: Array<Record<string, string>> } = { exams: [] };
  try {
    parsed = JSON.parse(restResult.text.trim());
  } catch {
    const match = restResult.text.match(/\{[\s\S]*\}/);
    if (match) parsed = JSON.parse(match[0]);
  }

  return {
    exams: Array.isArray(parsed.exams) ? parsed.exams : [],
    modelUsed: restResult.modelUsed,
  };
}

/**
 * Timetable Photo Decoder (Express + Firebase Hosting compatible).
 */
export async function decodeTimetableImage(options: {
  imageDataUrl: string;
  mimeType?: string;
}): Promise<{ slots: DecodedTimetableSlot[]; modelUsed?: string }> {
  const { imageDataUrl, mimeType: explicitMime } = options;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Offline: Timetable AI scan requires an internet connection.');
  }
  const apiKey = getActiveGeminiApiKey();

  const prepped = await prepareTimetableImagesForDecoding(imageDataUrl, explicitMime || 'image/png');

  const backendRes = await postBackendJson<{ slots: Array<Record<string, any>>; modelUsed?: string }>(
    '/api/gemini/decode-timetable',
    {
      imageDataUrl,
      mimeType: explicitMime,
      imageParts: prepped.images,
      isWidePanoramic: prepped.isWidePanoramic,
    },
    apiKey,
    115000
  );

  if (backendRes.status === 'ok') {
    return {
      slots: sanitizeDecodedTimetableSlots(backendRes.data.slots),
      modelUsed: backendRes.data.modelUsed,
    };
  }
  if (backendRes.status === 'http-error') {
    throw new Error(backendRes.error);
  }

  if (!apiKey) {
    throw new Error('Gemini API key is missing. Please add it in Settings.');
  }

  const parts: any[] = [];
  for (const imgPart of prepped.images) {
    const [hdr, b64] = imgPart.dataUrl.split('base64,');
    if (!b64) continue;
    let mType = imgPart.mimeType || explicitMime || '';
    if (!mType || !mType.includes('/')) {
      const m = hdr.match(/data:([^;]+);/);
      mType = m?.[1] || 'image/png';
    }
    if (prepped.images.length > 1) {
      parts.push({ text: `[Image view: ${imgPart.label}]` });
    }
    parts.push({ inlineData: { mimeType: mType, data: b64.trim() } });
  }

  const multiViewNote =
    prepped.images.length > 1 || prepped.isWidePanoramic
      ? 'You are provided zoomed left and right views (each keeping the weekday/header labels on the left) plus the full overview so every small cell is legible. Align every class accurately to its row weekday and its column Start/End header times across the full table, and output each unique class ONCE without duplicates. '
      : '';

  const extractionPrompt =
    'Inspect this weekly timetable image carefully and extract EVERY SINGLE scheduled class across ALL days (Mon through Sun) and ALL time columns. ' +
    'NEVER stop after 1 class or 1 day—scan every row and every column from start to finish! ' +
    multiViewNote +
    'STEP 1: Read the Start/End time header row left-to-right into "timeColumns" with 1-based colIndex, 24-hour HH:MM startTime/endTime, and isBreak (true for Lunch/Break). ' +
    'STEP 2: For each weekday row, skip empty slot codes (like A11, A13, A21, B13, A23, D24, TAA1, L31+L32, Lunch, THEORY), and extract ALL actual class cells. ' +
    'For hyphenated/slot-grid cells (e.g. A11-MAT3003-LT-AB02-418-ALL), put verbatim cell text in "rawCellText", drop ALL slot codes/prefixes, map type tag (P->Lab, T->Tutorial, LT/LTP->Lecture) and drop it, drop "-ALL", put ONLY course code in "subject", and ONLY room code in "room". ' +
    'Return ONLY a JSON object with shape {"timeColumns":[{"colIndex":1,"startTime":"HH:MM","endTime":"HH:MM","isBreak":false}],"slots":[{"day":"Mon|Tue|Wed|Thu|Fri|Sat|Sun","colIndex":1,"startTime":"HH:MM","endTime":"HH:MM","rawCellText":"","subject":"","room":"","kind":"Lecture|Lab|Tutorial|Study"}]}.';

  parts.push({ text: extractionPrompt });

  const restResult = await callDirectGoogleRest({
    apiKey,
    model: 'gemini-4-hydrogen',
    contents: [
      {
        role: 'user',
        parts,
      },
    ],
    generationConfig: { responseMimeType: 'application/json' },
    timeoutMs: 115000,
  });

  let parsed: { timeColumns?: any[]; slots?: Array<Record<string, any>> } = { slots: [] };
  try {
    parsed = JSON.parse(restResult.text.trim());
  } catch {
    const match = restResult.text.match(/\{[\s\S]*\}/);
    if (match) parsed = JSON.parse(match[0]);
  }

  return {
    slots: sanitizeDecodedTimetableSlots(parsed.slots, 'Mon', parsed.timeColumns),
    modelUsed: restResult.modelUsed,
  };
}

export interface DecodedSyllabusCourseEvent {
  code?: string;
  name: string;
}

export interface DecodedSyllabusTopicEvent {
  courseCode?: string;
  courseName: string;
  title: string;
}

/**
 * Live Multimodal Syllabus Image/PDF to Card Generation Feed.
 * Streams detected courses and syllabus topics line-by-line via SSE so cards animate into
 * the Syllabus Tracker live as Gemini reads the photo.
 */
export async function streamSyllabusFromImage(options: {
  imageDataUrl: string;
  mimeType?: string;
  targetCourseName?: string;
  targetCourseCode?: string;
  existingCourses?: Array<{ code?: string; name: string }>;
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
  onCourse?: (course: DecodedSyllabusCourseEvent) => void;
  onTopic?: (topic: DecodedSyllabusTopicEvent) => void;
}): Promise<{ modelUsed?: string; coursesCount: number; topicsCount: number }> {
  const {
    imageDataUrl,
    mimeType: explicitMime,
    targetCourseName,
    targetCourseCode,
    existingCourses = [],
    signal,
    onStatus,
    onCourse,
    onTopic,
  } = options;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Offline: Syllabus AI scan requires an internet connection.');
  }
  const apiKey = getActiveGeminiApiKey();
  let coursesCount = 0;
  let topicsCount = 0;
  let modelUsed: string | undefined;

  const handleParsedEvent = (evt: Record<string, unknown>) => {
    const kind = String(evt.type || '').toLowerCase();
    if (kind === 'status' && typeof evt.message === 'string') {
      onStatus?.(evt.message);
    } else if (kind === 'course') {
      const name = String(evt.name || '').trim();
      const code = String(evt.code || '').trim() || undefined;
      if (name || code) {
        coursesCount += 1;
        onCourse?.({ code, name: name || code || 'Scanned Course' });
      }
    } else if (kind === 'topic') {
      const title = String(evt.title || '').trim();
      const courseName = String(evt.courseName || targetCourseName || 'Scanned Syllabus').trim();
      const courseCode = String(evt.courseCode || targetCourseCode || '').trim() || undefined;
      if (title) {
        topicsCount += 1;
        onTopic?.({ courseCode, courseName, title });
      }
    } else if (kind === 'done') {
      if (typeof evt.modelUsed === 'string') modelUsed = evt.modelUsed;
    } else if (kind === 'error') {
      throw new Error(String(evt.error || 'Failed to decode syllabus image.'));
    }
  };

  // 1. Prefer live Express SSE stream
  if (backendApiStatus !== 'static-host') {
    try {
      const res = await fetch('/api/gemini/decode-syllabus-stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { 'x-gemini-api-key': apiKey } : {}),
        },
        signal,
        body: JSON.stringify({
          imageDataUrl,
          mimeType: explicitMime,
          targetCourseName,
          targetCourseCode,
          existingCourses,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('text/event-stream') && res.body) {
        backendApiStatus = 'available';
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            const line = frame
              .split('\n')
              .map((l) => l.trim())
              .find((l) => l.startsWith('data:'));
            if (!line) continue;
            const payloadStr = line.slice(5).trim();
            if (!payloadStr || payloadStr === '[DONE]') continue;
            const parsed = JSON.parse(payloadStr) as Record<string, unknown>;
            handleParsedEvent(parsed);
          }
        }

        return { modelUsed, coursesCount, topicsCount };
      }

      if (res.status === 404 || contentType.includes('text/html')) {
        backendApiStatus = 'static-host';
      } else {
        const errJson = await res.json().catch(() => null);
        throw new Error(errJson?.error || `HTTP ${res.status}: Failed to decode syllabus image.`);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      if (backendApiStatus === 'available') {
        throw err;
      }
      // Fall through to static-host direct REST fallback only when backend isn't reachable
      if (!(err instanceof TypeError) && backendApiStatus !== 'static-host') {
        throw err;
      }
      backendApiStatus = 'static-host';
    }
  }

  // 2. Static-host fallback (Firebase Hosting / CDN deployments without Express)
  if (!apiKey) {
    throw new Error('Gemini API key is missing. Please add it in Settings.');
  }

  onStatus?.('Scanning syllabus image with Gemini Vision...');
  const [header, base64Data] = imageDataUrl.split('base64,');
  let mimeType = explicitMime || '';
  if (!mimeType || !mimeType.includes('/')) {
    const match = header.match(/data:([^;]+);/);
    mimeType = match?.[1] || 'image/png';
  }

  const targetHint = targetCourseName
    ? `Add extracted topics to course "${targetCourseCode ? `${targetCourseCode} - ` : ''}${targetCourseName}" unless multiple courses appear. `
    : '';

  const extractionPrompt =
    'Inspect this syllabus or curriculum image carefully and extract every course and every syllabus unit, module, chapter, or topic. ' +
    targetHint +
    'Return ONLY newline-delimited JSON (NDJSON), one object per line: ' +
    '{"type":"course","code":"","name":""} followed by {"type":"topic","courseCode":"","courseName":"","title":""} lines.';

  const restResult = await callDirectGoogleRest({
    apiKey,
    model: 'gemini-4-hydrogen',
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType, data: base64Data.trim() } },
          { text: extractionPrompt },
        ],
      },
    ],
    timeoutMs: 100000,
  });

  const lines = restResult.text.split(/\r?\n/);
  for (const rawLine of lines) {
    if (signal?.aborted) break;
    const trimmed = rawLine.trim();
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start === -1 || end <= start) continue;
    try {
      const parsed = JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
      handleParsedEvent(parsed);
      await new Promise((r) => window.setTimeout(r, 45));
    } catch {
      // ignore non-JSON lines
    }
  }

  return {
    modelUsed: restResult.modelUsed,
    coursesCount,
    topicsCount,
  };
}

function parseMindmapOutlineRaw(rawText: string, fallbackTitle: string): MindmapOutline | null {
  const stripped = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!stripped) return null;

  const normalizeOutline = (obj: any): MindmapOutline | null => {
    if (!obj || typeof obj !== 'object' || !Array.isArray(obj.tracks) || obj.tracks.length === 0) {
      return null;
    }
    return {
      title: String(obj.title || fallbackTitle).trim(),
      rootLabel: String(obj.rootLabel || obj.title || fallbackTitle).trim(),
      tracks: obj.tracks.map((t: any, i: number) => ({
        title: String(t?.title || `Track ${i + 1}`).trim(),
        color: typeof t?.color === 'string' ? t.color : undefined,
        nodes: Array.isArray(t?.nodes)
          ? t.nodes.map((n: any) => ({
              label: String(n?.label || n?.title || '').trim(),
              children: Array.isArray(n?.children)
                ? n.children.map((c: unknown) => String(c || '').trim()).filter(Boolean)
                : [],
            }))
          : [],
      })),
    };
  };

  try {
    const parsed = JSON.parse(stripped);
    const out = normalizeOutline(parsed);
    if (out) return out;
  } catch {
    // Fallback to outer object match
  }

  const m = stripped.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      const parsed = JSON.parse(m[0]);
      const out = normalizeOutline(parsed);
      if (out) return out;
    } catch {
      // Ignore parse failure
    }
  }
  return null;
}

/**
 * Generates a clean, non-overlapping Roadmap.sh-style Mindmap DiagramData + Markdown output.
 */
export async function generateMindmapDiagram(options: {
  sources: Array<{ title: string; content: string }>;
  title?: string;
  model?: string;
  mode?: 'roadmap' | 'revision';
  signal?: AbortSignal;
}): Promise<{
  title: string;
  content: string;
  diagramData: DiagramData;
  outline: MindmapOutline;
  modelUsed?: string;
}> {
  const { sources, title = 'Concept Roadmap', model, mode = 'roadmap', signal } = options;
  if (signal?.aborted) {
    throw new DOMException('Generation stopped by user', 'AbortError');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Offline: Generating a Mindmap requires an internet connection.');
  }

  const apiKey = getActiveGeminiApiKey();

  const backendRes = await postBackendJson<{
    outline?: MindmapOutline;
    modelUsed?: string;
  }>(
    '/api/gemini/mindmap',
    {
      sources,
      title,
      model,
      mode,
    },
    apiKey,
    155_000,
    signal
  );

  if (backendRes.status === 'aborted') {
    throw new DOMException('Generation stopped by user', 'AbortError');
  }

  if (backendRes.status === 'ok' && backendRes.data?.outline?.tracks?.length) {
    const outline: MindmapOutline = { ...backendRes.data.outline, mode };
    const diagramData = layoutMindmapToDiagram(outline, mode);
    const content = mindmapToMarkdown(diagramData, outline);
    return {
      title: `${diagramData.title} - MINDMAP`,
      content,
      diagramData,
      outline,
      modelUsed: backendRes.data.modelUsed,
    };
  }

  const canFallbackDirect =
    Boolean(apiKey) &&
    backendRes.status === 'http-error' &&
    (backendRes.code === 408 || backendRes.code === 502 || backendRes.code === 503 || backendRes.code === 504);

  if (backendRes.status === 'http-error' && !canFallbackDirect) {
    throw new Error(backendRes.error);
  }

  if (!apiKey) {
    throw new Error('Gemini API key is missing. Please add it in Settings.');
  }

  const combinedSources = sources
    .map((s, idx) => `[Source ${idx + 1}: ${s.title}]\n${s.content}`)
    .join('\n\n')
    .slice(0, 140_000);

  const prompt =
    mode === 'revision'
      ? `Build an abstracted Concept Revision Mindmap JSON covering EVERY SINGLE topic and concept across these sources in balanced detail for "${title}".\n` +
        `Return ONLY valid JSON: {"title":"...","rootLabel":"...","tracks":[{"title":"...","nodes":[{"label":"...","children":["..."]}]}]}.\n` +
        `Include 5-9 balanced tracks spanning all sources, crisp node labels (2-6 words), and 2-4 children per node written as brief phrases or short one-sentence revision takeaways (4-12 words each). No long paragraphs.\n\nSOURCES:\n${combinedSources}`
      : `Build a clean roadmap.sh-style sequential Topic Roadmap JSON organizing EVERY key topic & subtopic in balanced detail across these sources for "${title}".\n` +
        `Return ONLY valid JSON: {"title":"...","rootLabel":"...","tracks":[{"title":"...","nodes":[{"label":"...","children":["..."]}]}]}.\n` +
        `Keep 5-9 track titles, crisp node labels (2-6 words), and 2-4 brief subtopic phrases/short sentences per node.\n\nSOURCES:\n${combinedSources}`;

  const restRes = await callDirectGoogleRest({
    apiKey,
    model: model || 'gemini-helium',
    enableThinking: false,
    generationConfig: {
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingLevel: 'LOW' },
    },
    timeoutMs: 120_000,
    signal,
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    systemInstruction:
      mode === 'revision'
        ? 'You are a curriculum distiller generating abstracted Concept Revision Mindmaps covering every topic in balanced detail using brief phrases and short sentences. Output strictly valid JSON matching {"title","rootLabel","tracks"}.'
        : 'You are an information architect generating roadmap.sh Topic Roadmaps covering every topic cleanly. Output strictly valid JSON matching {"title","rootLabel","tracks"}.',
  });

  const fallbackLabel =
    mode === 'revision' ? `${title} — Concept Revision Mindmap` : `${title} — Topic Roadmap`;
  const parsedOutline = parseMindmapOutlineRaw(restRes.text, fallbackLabel);
  if (!parsedOutline) {
    throw new Error('Mindmap structure could not be parsed cleanly. Please try again.');
  }

  const outline: MindmapOutline = { ...parsedOutline, mode };
  const diagramData = layoutMindmapToDiagram(outline, mode);
  const content = mindmapToMarkdown(diagramData, outline);
  return {
    title: `${diagramData.title} - MINDMAP`,
    content,
    diagramData,
    outline,
    modelUsed: restRes.modelUsed,
  };
}
