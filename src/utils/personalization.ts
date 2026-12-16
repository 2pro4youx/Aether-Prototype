export type MemoryCategory = 'trait' | 'style' | 'preference' | 'background' | 'study' | 'goal' | 'context';

export type AgentSurfaceRole = 'gemini-workspace' | 'eclipse' | 'notebooklm';

export interface LearnedMemoryItem {
  id: string;
  text: string;
  category: MemoryCategory;
  createdAt: string;
  source?: 'auto' | 'manual';
}

export interface GeminiPersonalizationConfig {
  customName: string;
  geminiName: string;
  eclipseName: string;
  sharePersonalizationSettings: boolean;
  memoryLevel: number;
  eclipseMemoryLevel: number;
  memories: LearnedMemoryItem[];
  customInstructions: string;
  eclipseCustomInstructions: string;
}

export interface ActiveGeminiPersonalizationPayload {
  firstName: string;
  agentName: string;
  agentSurface: AgentSurfaceRole;
  memoryLevel: number;
  memories: string[];
  customInstructions: string;
}

export interface MemoryTierInfo {
  label: string;
  shortLabel: string;
  description: string;
  maxRecallCount: number;
  learnSensitivity: 'off' | 'conservative' | 'balanced' | 'deep';
}

export const PERSONALIZATION_STORAGE_KEY = 'aether_personalization_v1';
export const PERSONALIZATION_EVENT = 'aether-personalization-updated';

export const DEFAULT_GEMINI_AGENT_NAME = 'Gemini';
export const DEFAULT_ECLIPSE_AGENT_NAME = 'Eclipse';

export const DEFAULT_GEMINI_PERSONALIZATION: GeminiPersonalizationConfig = {
  customName: '',
  geminiName: DEFAULT_GEMINI_AGENT_NAME,
  eclipseName: DEFAULT_ECLIPSE_AGENT_NAME,
  sharePersonalizationSettings: true,
  memoryLevel: 65,
  eclipseMemoryLevel: 65,
  memories: [],
  customInstructions: '',
  eclipseCustomInstructions: '',
};

export const GEMINI_INSTRUCTION_STARTERS: Array<{
  id: string;
  label: string;
  instruction: string;
}> = [
  {
    id: 'concise',
    label: 'Concise & Structured',
    instruction: 'Keep explanations crisp, scannable, and structured with clear bullet takeaways first, then deeper details if helpful.',
  },
  {
    id: 'socratic',
    label: 'Socratic Tutor',
    instruction: 'Act as a Socratic tutor: guide me toward the intuition with probing questions and hints before giving away full solutions.',
  },
  {
    id: 'math-rigor',
    label: 'LaTeX Math & Proofs',
    instruction: 'Show complete step-by-step mathematical derivations in clean LaTeX and explain the intuition behind every major step.',
  },
  {
    id: 'code-first',
    label: 'Code & Systems Depth',
    instruction: 'Explain concepts with clean, production-grade TypeScript/Python code examples, edge cases, and architectural trade-offs.',
  },
  {
    id: 'visual-analogies',
    label: 'First Principles & Analogies',
    instruction: 'Break down unfamiliar ideas from first principles using intuitive real-world analogies before introducing formal terminology.',
  },
];

let activeAccountBaseName = '';

export function setActiveAccountBaseName(name?: string | null): void {
  activeAccountBaseName = typeof name === 'string' ? name.trim() : '';
}

export function getActiveAccountBaseName(): string {
  return activeAccountBaseName;
}

export function getAgentDisplayNames(
  config?: Partial<GeminiPersonalizationConfig> | null
): { geminiName: string; eclipseName: string } {
  const gRaw = typeof config?.geminiName === 'string' ? config.geminiName.trim() : '';
  const eRaw = typeof config?.eclipseName === 'string' ? config.eclipseName.trim() : '';
  return {
    geminiName: gRaw.slice(0, 40) || DEFAULT_GEMINI_AGENT_NAME,
    eclipseName: eRaw.slice(0, 40) || DEFAULT_ECLIPSE_AGENT_NAME,
  };
}

/**
 * Distinct built-in personality directives so Gemini and Eclipse feel genuinely different
 * in voice, pacing, and approach while honoring the user's custom agent names.
 */
export function buildAgentPersonalityBlock(
  surface: AgentSurfaceRole,
  agentName: string
): string {
  const safeName = agentName.trim() || (surface === 'eclipse' ? DEFAULT_ECLIPSE_AGENT_NAME : DEFAULT_GEMINI_AGENT_NAME);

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

/**
 * Extracts strictly the user's first name from a display name, custom name, or email handle.
 */
export function extractFirstName(fullName?: string | null): string {
  const raw = typeof fullName === 'string' ? fullName.trim() : '';
  if (!raw) return '';

  const lower = raw.toLowerCase();
  if (
    lower === 'guest' ||
    lower === 'guest learner' ||
    lower === 'aether learner' ||
    lower === 'anonymous' ||
    lower === 'user'
  ) {
    return '';
  }

  const tokens = raw.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return '';

  const honorifics = new Set(['mr', 'mr.', 'mrs', 'mrs.', 'ms', 'ms.', 'miss', 'dr', 'dr.', 'prof', 'prof.']);
  let candidate = tokens[0];
  if (honorifics.has(candidate.toLowerCase()) && tokens.length > 1) {
    candidate = tokens[1];
  }

  if (candidate.includes('@')) {
    const handle = candidate.split('@')[0].split(/[._-]+/)[0] || '';
    if (!handle) return '';
    return handle.charAt(0).toUpperCase() + handle.slice(1);
  }

  return candidate;
}

export function resolvePreferredNames(
  accountName?: string | null,
  customName?: string | null
): { effectiveFullName: string; firstName: string } {
  const custom = (customName || '').trim();
  const base = (accountName || '').trim();
  const effectiveFullName = custom || base;
  return {
    effectiveFullName,
    firstName: extractFirstName(effectiveFullName),
  };
}

function normalizeCategory(cat: unknown): MemoryCategory {
  if (
    cat === 'trait' ||
    cat === 'style' ||
    cat === 'preference' ||
    cat === 'background' ||
    cat === 'study' ||
    cat === 'goal' ||
    cat === 'context'
  ) {
    return cat;
  }
  return 'trait';
}

export function sanitizePersonalizationConfig(
  raw: Partial<GeminiPersonalizationConfig> | null | undefined
): GeminiPersonalizationConfig {
  const customName = typeof raw?.customName === 'string' ? raw.customName.slice(0, 80) : '';
  const geminiName =
    typeof raw?.geminiName === 'string' && raw.geminiName.trim()
      ? raw.geminiName.trim().slice(0, 40)
      : DEFAULT_GEMINI_AGENT_NAME;
  const eclipseName =
    typeof raw?.eclipseName === 'string' && raw.eclipseName.trim()
      ? raw.eclipseName.trim().slice(0, 40)
      : DEFAULT_ECLIPSE_AGENT_NAME;
  const sharePersonalizationSettings =
    typeof raw?.sharePersonalizationSettings === 'boolean'
      ? raw.sharePersonalizationSettings
      : DEFAULT_GEMINI_PERSONALIZATION.sharePersonalizationSettings;

  const rawLevel =
    typeof raw?.memoryLevel === 'number' && !Number.isNaN(raw.memoryLevel)
      ? raw.memoryLevel
      : DEFAULT_GEMINI_PERSONALIZATION.memoryLevel;
  const memoryLevel = Math.max(0, Math.min(100, Math.round(rawLevel)));

  const rawEclipseLevel =
    typeof raw?.eclipseMemoryLevel === 'number' && !Number.isNaN(raw.eclipseMemoryLevel)
      ? raw.eclipseMemoryLevel
      : memoryLevel;
  const eclipseMemoryLevel = Math.max(0, Math.min(100, Math.round(rawEclipseLevel)));

  const customInstructions =
    typeof raw?.customInstructions === 'string' ? raw.customInstructions.slice(0, 4000) : '';
  const eclipseCustomInstructions =
    typeof raw?.eclipseCustomInstructions === 'string'
      ? raw.eclipseCustomInstructions.slice(0, 4000)
      : '';

  const memories: LearnedMemoryItem[] = Array.isArray(raw?.memories)
    ? raw!.memories
        .filter((m): m is LearnedMemoryItem => Boolean(m && typeof m.text === 'string' && m.text.trim()))
        .slice(0, 40)
        .map((m, idx) => ({
          id: typeof m.id === 'string' && m.id.trim() ? m.id.slice(0, 80) : `mem-${Date.now()}-${idx}`,
          text: m.text.trim().slice(0, 220),
          category: normalizeCategory(m.category),
          createdAt:
            typeof m.createdAt === 'string' && m.createdAt.trim()
              ? m.createdAt.slice(0, 48)
              : new Date().toISOString(),
          source: m.source === 'manual' ? 'manual' : 'auto',
        }))
    : [];

  return {
    customName,
    geminiName,
    eclipseName,
    sharePersonalizationSettings,
    memoryLevel,
    eclipseMemoryLevel,
    memories,
    customInstructions,
    eclipseCustomInstructions,
  };
}

export function getGeminiPersonalization(): GeminiPersonalizationConfig {
  if (typeof window === 'undefined') {
    return DEFAULT_GEMINI_PERSONALIZATION;
  }
  try {
    const raw = localStorage.getItem(PERSONALIZATION_STORAGE_KEY);
    if (!raw) return DEFAULT_GEMINI_PERSONALIZATION;
    return sanitizePersonalizationConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_GEMINI_PERSONALIZATION;
  }
}

export function setGeminiPersonalization(
  next: GeminiPersonalizationConfig,
  options?: { silent?: boolean }
): GeminiPersonalizationConfig {
  const sanitized = sanitizePersonalizationConfig(next);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PERSONALIZATION_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore quota errors
    }
    if (!options?.silent) {
      window.dispatchEvent(
        new CustomEvent<GeminiPersonalizationConfig>(PERSONALIZATION_EVENT, { detail: sanitized })
      );
    }
  }
  return sanitized;
}

export function getMemoryTierInfo(level: number): MemoryTierInfo {
  const clamped = Math.max(0, Math.min(100, Math.round(level)));
  if (clamped === 0) {
    return {
      label: 'Off · Incognito',
      shortLabel: 'Off',
      description: 'No personal characteristics are learned or injected into conversations.',
      maxRecallCount: 0,
      learnSensitivity: 'off',
    };
  }
  if (clamped <= 35) {
    return {
      label: 'Light · Core Preferences',
      shortLabel: 'Light',
      description: 'Learns only explicit traits and communication preferences you directly state—never your tasks or doings.',
      maxRecallCount: 4,
      learnSensitivity: 'conservative',
    };
  }
  if (clamped <= 70) {
    return {
      label: 'Balanced · Trait Profile',
      shortLabel: 'Balanced',
      description: 'Learns your enduring characteristics, learning style, and explanation preferences—never transient tasks or doings.',
      maxRecallCount: 12,
      learnSensitivity: 'balanced',
    };
  }
  return {
    label: 'Deep · Nuanced Characteristics',
    shortLabel: 'Deep',
    description: 'Builds a nuanced profile of how you think, communicate, and learn best—ignoring one-off tasks, topics, and doings.',
    maxRecallCount: 25,
    learnSensitivity: 'deep',
  };
}

/**
 * Returns true if a candidate auto-learned memory describes a transient "doing"
 * (task, activity, homework, topic asked about, exam date, note edit) rather than
 * an enduring user characteristic (personality trait, cognitive/learning style, preference).
 */
export function isUserDoingNotCharacteristic(text: string): boolean {
  const t = (text || '').trim().toLowerCase();
  if (!t) return true;

  const doingPatterns: RegExp[] = [
    /^(?:user\s+)?(?:is\s+|was\s+|has\s+been\s+|currently\s+)?(?:studying|working\s+on|preparing\s+for|reviewing|reading|writing|building|making|creating|creating\s+a|doing|solving|debugging|fixing|researching|exploring|looking\s+up|searching\s+for|asking\s+about|asked\s+about|inquired\s+about|wants\s+to|wanted\s+to|trying\s+to|planning\s+to|needs\s+help\s+with|adding|appending|saving|editing|updating|taking\s+notes|making\s+notes|completing|finishing|submitting)\b/i,
    /\b(?:asked\s+(?:me|gemini|eclipse|for|about)|requested\s+(?:a|an|to)|wants\s+(?:a|an|me|to)\s+(?:add|make|create|draw|generate|write|explain|summarize|solve))\b/i,
    /\b(?:homework|assignment|quiz\s+tomorrow|exam\s+(?:on|next|this|tomorrow|friday|monday|tuesday|wednesday|thursday|saturday|sunday)|midterm\s+(?:on|next|this)|due\s+(?:on|tomorrow|next|tonight)|chapter\s+\d+|lecture\s+\d+|module\s+\d+|problem\s+\d+|question\s+\d+|slide\s+\d+|page\s+\d+)\b/i,
    /^goal\s*\/\s*milestone:/i,
    /^studying\s*\/\s*preparing\s+for\b/i,
    /\b(?:today|yesterday|tomorrow|this\s+week|next\s+week|tonight|right\s+now|at\s+the\s+moment)\b/i,
  ];

  return doingPatterns.some((re) => re.test(t));
}

function isNearDuplicateMemory(existingText: string, candidateText: string): boolean {
  const normA = existingText.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  const normB = candidateText.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  if (!normA || !normB) return true;
  if (normA === normB || normA.includes(normB) || normB.includes(normA)) return true;

  const wordsA = new Set(normA.split(/\s+/).filter((w) => w.length > 2));
  const wordsB = new Set(normB.split(/\s+/).filter((w) => w.length > 2));
  if (wordsA.size === 0 || wordsB.size === 0) return false;
  let overlap = 0;
  for (const w of wordsB) {
    if (wordsA.has(w)) overlap++;
  }
  const jaccard = overlap / Math.min(wordsA.size, wordsB.size);
  return jaccard >= 0.72;
}

export function mergeLearnedMemories(
  incoming: Array<{ text: string; category?: MemoryCategory }>,
  source: 'auto' | 'manual' = 'auto'
): { config: GeminiPersonalizationConfig; addedCount: number } {
  const current = getGeminiPersonalization();
  const existing = [...current.memories];
  let addedCount = 0;

  for (const entry of incoming) {
    const cleanText = (entry.text || '').trim().replace(/\s+/g, ' ').slice(0, 220);
    if (cleanText.length < 5) continue;
    // Enforce characteristic-only learning for automatic extraction (never store transient doings)
    if (source === 'auto' && isUserDoingNotCharacteristic(cleanText)) continue;
    const duplicate = existing.some((item) => isNearDuplicateMemory(item.text, cleanText));
    if (duplicate) continue;

    existing.unshift({
      id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text: cleanText,
      category: normalizeCategory(entry.category),
      createdAt: new Date().toISOString(),
      source,
    });
    addedCount++;
  }

  if (addedCount === 0) {
    return { config: current, addedCount: 0 };
  }

  const updated = setGeminiPersonalization({
    ...current,
    memories: existing.slice(0, 40),
  });
  return { config: updated, addedCount };
}

export function buildActiveGeminiPersonalizationPayload(
  fallbackAccountName?: string,
  surface: AgentSurfaceRole = 'gemini-workspace'
): ActiveGeminiPersonalizationPayload {
  const cfg = getGeminiPersonalization();
  const { geminiName, eclipseName } = getAgentDisplayNames(cfg);
  const useEclipseOwn = surface === 'eclipse' && !cfg.sharePersonalizationSettings;

  const effectiveMemoryLevel = useEclipseOwn ? cfg.eclipseMemoryLevel : cfg.memoryLevel;
  const effectiveInstructions = useEclipseOwn
    ? cfg.eclipseCustomInstructions.trim()
    : cfg.customInstructions.trim();
  const effectiveAgentName =
    surface === 'eclipse'
      ? eclipseName
      : surface === 'notebooklm'
      ? 'Aether-Notebook'
      : geminiName;

  const tier = getMemoryTierInfo(effectiveMemoryLevel);
  const baseName = fallbackAccountName || activeAccountBaseName;
  const { firstName } = resolvePreferredNames(baseName, cfg.customName);

  // Filter out any legacy auto-learned "doings" and any stale auto-learned name claims that could conflict with live identity
  const conflictingAutoNameRe =
    /\b(?:user(?:'s)?\s+name\s+is|named\s+[a-z]|goes\s+by\s+|prefers?\s+to\s+be\s+called|call(?:ed)?\s+(?:him|her|them|the\s+user)\s+)\b/i;
  const traitMemories = cfg.memories.filter((m) => {
    if (m.source === 'manual') return true;
    if (isUserDoingNotCharacteristic(m.text)) return false;
    if (firstName && conflictingAutoNameRe.test(m.text)) {
      const lowerMem = m.text.toLowerCase();
      if (!lowerMem.includes(firstName.toLowerCase())) return false;
    }
    return true;
  });
  const activeMemories =
    tier.maxRecallCount > 0
      ? traitMemories.slice(0, tier.maxRecallCount).map((m) => m.text)
      : [];

  return {
    firstName,
    agentName: effectiveAgentName,
    agentSurface: surface,
    memoryLevel: effectiveMemoryLevel,
    memories: activeMemories,
    customInstructions: effectiveInstructions,
  };
}

export function appendPersonalizationToSystemInstruction(
  baseInstruction: string,
  personalization?: Partial<ActiveGeminiPersonalizationPayload> | null
): string {
  if (!personalization) return baseInstruction;
  const sections: string[] = [];

  const surface: AgentSurfaceRole = personalization.agentSurface || 'gemini-workspace';
  const agentName =
    typeof personalization.agentName === 'string' && personalization.agentName.trim()
      ? personalization.agentName.trim()
      : surface === 'eclipse'
      ? DEFAULT_ECLIPSE_AGENT_NAME
      : DEFAULT_GEMINI_AGENT_NAME;

  sections.push(buildAgentPersonalityBlock(surface, agentName));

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
      ? personalization.customInstructions.trim()
      : '';
  if (instructions) {
    sections.push(
      `[Custom Instructions for ${agentName} from User — Live & Immediate]:\nFollow these current user-defined preferences and instructions immediately, overriding any conflicting style from earlier turns:\n${instructions}`
    );
  }

  const memLevel = typeof personalization.memoryLevel === 'number' ? personalization.memoryLevel : 0;
  const memList = Array.isArray(personalization.memories)
    ? personalization.memories.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
    : [];

  if (memLevel > 0 && memList.length > 0) {
    const tier = getMemoryTierInfo(memLevel);
    sections.push(
      `[Learned User Characteristics · ${tier.shortLabel} (${memLevel}%)]:\nAdapt your tone, pacing, analogies, and depth naturally to these enduring traits and learning preferences of the user without awkwardly stating them aloud:\n` +
        memList.slice(0, tier.maxRecallCount).map((m) => `- ${m}`).join('\n') +
        (memLevel >= 71
          ? '\n(Deep profile active: subtly tailor examples, intuition-building, and structure to match their thinking and communication style.)'
          : '')
    );
  }

  if (sections.length === 0) return baseInstruction;
  return `${baseInstruction}\n\n${sections.join('\n\n')}`;
}

/**
 * Compact current-turn recency reminder injected ONLY when multi-turn history is present,
 * ensuring live personalization updates (name, agent name, custom instructions) immediately
 * override older names/styles that appeared in earlier assistant turns.
 */
export function buildLivePersonalizationTurnOverride(
  personalization?: Partial<ActiveGeminiPersonalizationPayload> | null
): string {
  if (!personalization) return '';
  const parts: string[] = [];
  const firstName = typeof personalization.firstName === 'string' ? personalization.firstName.trim() : '';
  const agentName = typeof personalization.agentName === 'string' ? personalization.agentName.trim() : '';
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

/**
 * Deterministic fallback extractor that captures ONLY enduring user characteristics,
 * communication preferences, and learning style—strictly ignoring transient doings/tasks.
 */
export function extractDeterministicLocalSignals(
  userMessage: string,
  memoryLevel: number
): Array<{ text: string; category: MemoryCategory }> {
  if (memoryLevel <= 0) return [];
  const clean = userMessage.trim().replace(/\s+/g, ' ');
  if (clean.length < 12) return [];

  const results: Array<{ text: string; category: MemoryCategory }> = [];

  const preferMatch = clean.match(
    /\bi\s+(?:prefer|learn\s+best|think\s+best|understand\s+best|like\s+(?:responses?|explanations?|answers?))\s+(?:when\s+|with\s+|to\s+be\s+|in\s+|using\s+|through\s+)?([^.!?\n]{6,110})/i
  );
  if (preferMatch?.[1]) {
    const candidate = `Prefers ${preferMatch[1].trim()}`;
    if (!isUserDoingNotCharacteristic(candidate)) {
      results.push({ text: candidate, category: 'style' });
    }
  }

  const traitMatch = clean.match(
    /\bi(?:'m| am)\s+(?:a\s+|an\s+)?((?:visual|auditory|kinesthetic|hands-on|practical|analytical|detail-oriented|big-picture|concise|curious|fast|slow|systematic|creative|logical|intuitive|introverted|extroverted|neurodivergent|adhd|dyslexic)[^.!?\n]{0,80})/i
  );
  if (traitMatch?.[1]) {
    const trait = traitMatch[1].trim();
    const candidate = `Self-described as ${trait}`;
    if (!isUserDoingNotCharacteristic(candidate)) {
      results.push({ text: candidate, category: 'trait' });
    }
  }

  const dislikeMatch = clean.match(
    /\bi\s+(?:hate|dislike|don't like|do not like)\s+(?:long|wordy|fluffy|overly formal|vague|surface-level|rushed|bloated)([^.!?\n]{0,90})/i
  );
  if (dislikeMatch?.[0]) {
    const cleanedPref = dislikeMatch[0].replace(/^i\s+/i, 'Dislikes ').replace(/^Dislikes (?:don't like|do not like|dislike|hate)\s+/i, 'Dislikes ');
    if (!isUserDoingNotCharacteristic(cleanedPref)) {
      results.push({ text: cleanedPref.trim(), category: 'preference' });
    }
  }

  return results.slice(0, 2);
}
