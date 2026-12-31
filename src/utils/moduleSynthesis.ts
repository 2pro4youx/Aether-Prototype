import type { ChatAttachment, NotebookSource, OneNoteNotebook } from '../types';
import {
  buildLiveOneNoteDirectoryPrompt,
  detectExplicitMakeNotesIntent,
  getActiveOneNoteContext,
  ParsedOneNoteSpec,
  sanitizeNoteMarkdown,
} from './onenoteNoteWriter';

export interface ModuleSynthesisIntentResult {
  isModuleSynthesis: boolean;
  wantsNoteWrite: boolean;
  wantsStudioLearning: boolean;
}

/**
 * Detects whether the user prompt invokes the multi-document module learning & note synthesis algorithm:
 * - Creating / adding detailed notes from selected sources, uploaded docs, or attachments
 * - Studying / learning whole modules or multiple documents topic-by-topic with deduplicated synthesis
 */
export function detectModuleSynthesisIntent(
  userQuery: string,
  hasSourcesOrAttachments: boolean,
  notebooks?: OneNoteNotebook[]
): ModuleSynthesisIntentResult {
  const q = (userQuery || '').trim();
  if (!q) {
    return { isModuleSynthesis: false, wantsNoteWrite: false, wantsStudioLearning: false };
  }

  const wantsNoteWrite = detectExplicitMakeNotesIntent(q, notebooks);

  const mentionsMultipleOrSelectedSources =
    /\b(?:selected\s+sources?|all\s+(?:the\s+)?(?:sources?|documents?|docs?|files?|pdfs?|slides?|notes?|attachments?|materials?)|uploaded\s+(?:sources?|documents?|docs?|files?|pdfs?)|attached\s+(?:documents?|docs?|files?|pdfs?|images?)|entire\s+module|whole\s+module|full\s+module|these\s+(?:sources?|documents?|files?|pdfs?)|those\s+(?:sources?|documents?|files?|pdfs?)|from\s+(?:the\s+)?sources?)\b/i.test(
      q
    );

  const wantsTopicByTopicOrDedupe =
    /\b(?:topic[\s-]+by[\s-]+topic|one[\s-]+by[\s-]+one|step[\s-]+by[\s-]+step|learn\s+(?:the\s+)?(?:whole|entire|full)?\s*modules?|understand\s+(?:the\s+)?(?:whole|entire|all)?\s*(?:modules?|topics?|concepts?)|remove\s+duplicates?|deduplicate|merge\s+(?:all\s+)?(?:sources?|documents?|docs?|notes?|content)|combine\s+(?:all\s+)?(?:sources?|documents?|docs?)|detailed\s+notes?|complete\s+notes?|comprehensive\s+notes?|master\s+(?:this|the)\s+module|break\s+down\s+(?:the\s+)?(?:module|sources?|topics?))\b/i.test(
      q
    );

  const mentionsNoteTargets =
    /\b(?:sections?\s+and\s+pages?|pages?\s+and\s+sections?|aether[\s-]?note|aether[\s-]?studio)\b/i.test(
      q
    );

  const isModuleSynthesis = Boolean(
    wantsNoteWrite ||
      mentionsMultipleOrSelectedSources ||
      wantsTopicByTopicOrDedupe ||
      (hasSourcesOrAttachments && mentionsNoteTargets)
  );

  const wantsStudioLearning = Boolean(
    wantsTopicByTopicOrDedupe ||
      (mentionsMultipleOrSelectedSources &&
        /\b(?:learn|understand|explain|teach|study|walk\s+me\s+through|break\s+down|cover|summarize)\b/i.test(
          q
        ))
  );

  return {
    isModuleSynthesis,
    wantsNoteWrite,
    wantsStudioLearning,
  };
}

export interface FairPackSourceInput {
  title: string;
  content: string;
  type?: string;
  words?: number;
  isVisualOnly?: boolean;
}

export interface FairPackResult {
  packedSources: Array<{ title: string; content: string }>;
  manifestLines: string[];
  totalCharsUsed: number;
}

/**
 * Water-filling fair budget allocator:
 * Guarantees every selected source fits in context instead of letting one huge PDF starve subsequent docs.
 */
export function packSourcesFairly(
  sources: FairPackSourceInput[],
  maxTotalChars = 320_000
): FairPackResult {
  if (!sources || sources.length === 0 || maxTotalChars <= 0) {
    return { packedSources: [], manifestLines: [], totalCharsUsed: 0 };
  }

  const normalized = sources.map((s, idx) => ({
    idx,
    title: String(s.title || `Source ${idx + 1}`).trim() || `Source ${idx + 1}`,
    content: String(s.content || ''),
    type: s.type || 'document',
    words: typeof s.words === 'number' ? s.words : undefined,
    isVisualOnly: Boolean(s.isVisualOnly),
  }));

  // Compute fair character cap per source via water-filling
  const allocations = new Array<number>(normalized.length).fill(0);
  let remainingBudget = maxTotalChars;
  let unresolved = normalized.map((_, idx) => idx);

  while (unresolved.length > 0 && remainingBudget > 0) {
    const share = Math.max(1, Math.floor(remainingBudget / unresolved.length));
    let anySatisfied = false;
    const nextUnresolved: number[] = [];

    for (const idx of unresolved) {
      const need = normalized[idx].content.length;
      if (need <= share) {
        allocations[idx] = need;
        remainingBudget -= need;
        anySatisfied = true;
      } else {
        nextUnresolved.push(idx);
      }
    }

    if (!anySatisfied) {
      const evenShare = Math.floor(remainingBudget / nextUnresolved.length);
      let extra = remainingBudget % nextUnresolved.length;
      for (const idx of nextUnresolved) {
        const take = Math.min(normalized[idx].content.length, evenShare + (extra > 0 ? 1 : 0));
        if (extra > 0) extra--;
        allocations[idx] = take;
        remainingBudget -= take;
      }
      break;
    }

    unresolved = nextUnresolved;
  }

  const packedSources: Array<{ title: string; content: string }> = [];
  const manifestLines: string[] = [];
  let totalCharsUsed = 0;

  for (let i = 0; i < normalized.length; i++) {
    const src = normalized[i];
    const alloc = allocations[i];
    const clipped = alloc > 0 ? src.content.slice(0, alloc) : '';
    totalCharsUsed += clipped.length;

    const wordInfo =
      typeof src.words === 'number' && src.words > 0
        ? ` | ~${src.words.toLocaleString()} words`
        : '';
    const coverage = src.isVisualOnly
      ? 'Visual / Multimodal binary attached'
      : src.content.length === 0
      ? 'No extractable text'
      : clipped.length >= src.content.length
      ? '100% full text loaded'
      : `Balanced excerpt (${clipped.length.toLocaleString()} of ${src.content.length.toLocaleString()} chars)`;

    manifestLines.push(
      `- [Doc ${i + 1}] "${src.title}" (${src.type}${wordInfo}) — ${coverage}`
    );

    if (clipped.trim().length > 0) {
      packedSources.push({
        title: src.title,
        content: clipped,
      });
    } else if (src.isVisualOnly) {
      packedSources.push({
        title: src.title,
        content: `[Visual/Binary Document: "${src.title}" is attached directly as multimodal PDF/Image data. Inspect all its pages, text, formulas, and diagrams directly.]`,
      });
    }
  }

  return { packedSources, manifestLines, totalCharsUsed };
}

/**
 * Selects active workspace sources respecting selection checkboxes (`selected !== false`)
 * when sources are selected, falling back to non-expired sources only if requested.
 */
export function selectActiveWorkspaceSourcesForAi(
  workspaceSources: NotebookSource[] | undefined,
  options?: { preferSelectedOnly?: boolean }
): NotebookSource[] {
  const valid = (workspaceSources || []).filter((s) => !s.isExpired);
  if (valid.length === 0) return [];
  const selected = valid.filter((s) => s.selected !== false);
  if (selected.length > 0) return selected;
  return options?.preferSelectedOnly ? [] : valid;
}

/**
 * Builds multimodal binary attachments (images and PDFs lacking full text or explicitly referenced)
 * from selected workspace sources without overly strict 2-file clipping.
 */
export function collectMultimodalSourceAttachments(
  sources: NotebookSource[],
  existingAttachments: ChatAttachment[],
  options?: {
    maxAdditionalFiles?: number;
    maxTotalBinaryChars?: number;
    promptMentionsVisualOrSource?: boolean;
  }
): ChatAttachment[] {
  const maxAdditionalFiles = options?.maxAdditionalFiles ?? 6;
  const maxTotalBinaryChars = options?.maxTotalBinaryChars ?? 14_000_000;
  const promptMentionsVisualOrSource = Boolean(options?.promptMentionsVisualOrSource);

  const attachedNames = new Set(existingAttachments.map((a) => a.name.toLowerCase()));
  let usedBinaryChars = existingAttachments.reduce(
    (sum, a) => sum + (a.dataUrl?.length || 0),
    0
  );
  const collected: ChatAttachment[] = [];

  for (const s of sources) {
    if (collected.length >= maxAdditionalFiles) break;
    if (!s.dataUrl || attachedNames.has(s.title.toLowerCase())) continue;

    const isImg = Boolean(
      s.isImage || s.mimeType?.startsWith('image/') || s.dataUrl.startsWith('data:image/')
    );
    const isPdf = s.type === 'pdf' || s.mimeType === 'application/pdf';
    if (!isImg && !isPdf) continue;

    if (isPdf) {
      const textBody = (s.fullContent || '').trim();
      const hasExtractedText =
        textBody.length >= 220 && !textBody.startsWith('[Document Attached:');
      // Attach raw PDF if extracted text is missing/thin OR if user wants deep multi-doc visual/module scan
      if (hasExtractedText && !promptMentionsVisualOrSource) continue;
    }

    const singleLimit = isImg ? 5_000_000 : 8_000_000;
    if (s.dataUrl.length > singleLimit) continue;
    if (usedBinaryChars + s.dataUrl.length > maxTotalBinaryChars) continue;

    usedBinaryChars += s.dataUrl.length;
    collected.push({
      id: `ws-src-mm-${s.id}`,
      name: s.title,
      type: s.mimeType || (isImg ? 'image/png' : 'application/pdf'),
      size: Math.round((s.dataUrl.length * 3) / 4),
      sizeFormatted: 'Workspace Source',
      isImage: isImg,
      dataUrl: s.dataUrl,
    });
  }

  return collected;
}

/**
 * Builds an explicit inventory block for all selected/attached docs + the 5-step Module Learning
 * and Cross-Source Deduplicated Note Synthesis Algorithm shared across Eclipse, Gemini Workspace, and Aether Studio.
 */
export function buildModuleSynthesisContext(options: {
  surface: 'eclipse' | 'gemini-workspace' | 'notebooklm';
  workspaceSources: NotebookSource[];
  attachments: ChatAttachment[];
  sourceManifestLines?: string[];
  wantsNoteWrite: boolean;
  hasOneNoteAccess: boolean;
}): string {
  const {
    surface,
    workspaceSources,
    attachments,
    sourceManifestLines = [],
    wantsNoteWrite,
    hasOneNoteAccess,
  } = options;

  const attLines = attachments.map(
    (a, idx) =>
      `- [Attachment ${idx + 1}] "${a.name}" (${a.type || (a.isImage ? 'image' : 'file')}${
        a.textContent ? `, ${a.textContent.length.toLocaleString()} extracted chars` : ''
      })`
  );

  const inventoryLines = [...sourceManifestLines, ...attLines];
  if (inventoryLines.length === 0 && workspaceSources.length === 0) {
    return '';
  }

  const targetManner = wantsNoteWrite
    ? 'structured, self-contained **Aether-Note** study notes (crisp ##/###/#### headings, bullet hierarchies, formal definitions, step-by-step explanations, comparison tables, KaTeX math $...$/$$...$$, and runnable code/diagrams where helpful)'
    : surface === 'notebooklm'
    ? 'crystal-clear **Aether Studio** topic-by-topic instructional explanations (teaching each concept thoroughly one by one in clean Markdown so the learner masters the whole module sequentially or can paste straight into Aether-Note)'
    : 'clean, richly structured **Markdown** explanations organized topic by topic so the user can study each topic sequentially or paste/save directly into Aether-Note';

  const sectionPageRule =
    wantsNoteWrite && hasOneNoteAccess
      ? `\n5. **STEP 5 — ORGANIZE INTO AETHER-NOTE SECTIONS & PAGES (REQUIRED WHEN MULTI-TOPIC/MULTI-MODULE)**:\n` +
        `   - Inspect [AUTHORITATIVE LIVE AETHER-NOTE DIRECTORY] carefully.\n` +
        `   - You MAY create **new Aether-Note Sections** AND **multiple Pages** wherever topics, chapters, or documents naturally split cleanly—simply specify a descriptive Section Name in [[SAVE_ONENOTE: Concise Page Title | Exact Existing or New Section Name | Exact Existing Notebook Name]]...[[/SAVE_ONENOTE]].\n` +
        `   - Emit topics in forward chronological order (Topic 1 -> Topic 2 -> Topic 3) across separate [[SAVE_ONENOTE:...]] blocks when building a full module or multi-document curriculum, OR use [[APPEND_ONENOTE:...]] when the user asked to append onto a specific single page.\n` +
        `   - Also make sure every note contains the merged, deduplicated content inside the tags with zero conversational filler inside tags, and confirm cleanly outside.`
      : '';

  return (
    `[COMPLETE DOCUMENT & ATTACHMENT INVENTORY (${inventoryLines.length} Active Items)]:\n` +
    (inventoryLines.length > 0 ? `${inventoryLines.join('\n')}\n\n` : '') +
    `[MULTI-SOURCE MODULE SYNTHESIS & NOTE ALGORITHM — FOLLOW EXACTLY]:\n` +
    `1. **STEP 1 — SCAN EVERY DOCUMENT & ATTACHMENT COMPLETELY**:\n` +
    `   - Examine ALL selected workspace sources and ALL attached files/images listed above. Never inspect only the first document and skip the rest.\n` +
    `2. **STEP 2 — BOOKISH FIDELITY VS. ABSTRACTED EXPANSION**:\n` +
    `   - For each topic or passage across every document:\n` +
    `     • When the source's textbook / **bookish wording** is already complete, precise, formal, and sufficient to understand cleanly -> **retain and clean up that authoritative bookish language, formal definitions, theorems, and equations**.\n` +
    `     • When content is **too abstracted, compressed, slide-bullet terse, or skips intermediate reasoning** -> **expand it with a detailed, intuitive explanation** formatted as ${targetManner}.\n` +
    `3. **STEP 3 — CROSS-DOCUMENT DUPLICATE DETECTION & UNIFIED MERGE**:\n` +
    `   - Cross-check all extracted topics, definitions, formulas, examples, and sub-points across ALL sources and attachments.\n` +
    `   - Whenever repeated or overlapping material appears across multiple sources/files -> **remove duplicates completely** and **merge complementary details** from every source into ONE canonical, non-redundant mastery section per topic.\n` +
    `4. **STEP 4 — TOPIC-BY-TOPIC MARKDOWN OUTPUT & CLICKABLE SOURCE CITATIONS**:\n` +
    `   - Convert the final merged, deduplicated synthesis into clean, hierarchical **Markdown** ordered logically from Topic 1 through the final topic (using ## Topic N: ..., ### Subtopics, comparison tables, KaTeX math $...$/$$...$$, and examples) so the user can understand topics one by one in Aether Studio OR save/paste directly into Aether-Note.\n` +
    `   - Whenever referencing a specific workspace document or file, cite its exact title cleanly using **[Source: Exact Source Title]** or **[Exact Source Title](#aether-source:Exact%20Source%20Title)** so the user can click straight to that source.` +
    sectionPageRule
  );
}

/**
 * Splits a multi-topic Markdown synthesis (such as "Module Notes" from Aether Studio Generators or chat)
 * into clean ordered Aether-Note Section + Page specs (Topic 1, Topic 2, Topic 3...).
 */
export function buildSectionAndPagesFromMarkdownSynthesis(options: {
  markdown: string;
  docTitle: string;
  notebooks: OneNoteNotebook[];
  workspaceId?: string;
  sourceHint?: string;
}): ParsedOneNoteSpec[] {
  const { markdown, docTitle, notebooks, workspaceId, sourceHint } = options;
  const cleaned = sanitizeNoteMarkdown(markdown);
  if (!cleaned) return [];

  const activeCtx = getActiveOneNoteContext(workspaceId);
  const targetNb =
    (activeCtx?.notebookId && notebooks.find((n) => n.id === activeCtx.notebookId)) ||
    notebooks[0];
  const notebookName = targetNb?.title;

  // Clean module/section title
  const rawSectionTitle = docTitle
    .replace(/\s*-\s*(?:STUDY[\s_]?GUIDE|MODULE[\s_]?NOTES|ESSENTIAL[\s_]?NOTES|TOPICS[\s_]?COVERED|BRIEFING[\s_]?DOC|FAQ|AUDIO[\s_]?OVERVIEW)\s*$/i, '')
    .replace(/^(?:module|notes|synthesis)\s*[:\-–—]\s*/i, '')
    .replace(/\.[a-z0-9]{1,6}$/i, '')
    .trim();
  const sectionName = (rawSectionTitle || 'Synthesized Module Notes').slice(0, 72);

  // Split by level-2 markdown headings (`## ...`) outside fenced code blocks
  const lines = cleaned.split('\n');
  const sections: Array<{ heading: string; body: string[] }> = [];
  let preamble: string[] = [];
  let current: { heading: string; body: string[] } | null = null;
  let inFence = false;

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
    }
    const h2Match = !inFence ? line.match(/^##\s+(.+?)\s*$/) : null;
    if (h2Match) {
      if (current) {
        sections.push(current);
      }
      current = {
        heading: h2Match[1].replace(/[*_`#]/g, '').trim(),
        body: [],
      };
    } else if (current) {
      current.body.push(line);
    } else {
      preamble.push(line);
    }
  }
  if (current) {
    sections.push(current);
  }

  const preambleText = preamble
    .join('\n')
    .replace(/^#\s+[^\n]+\n*/m, '')
    .trim();

  // Only split into multiple topic pages if there are at least 2 substantial topic sections
  const meaningfulSections = sections.filter(
    (s) => s.heading.length > 0 && s.body.join('\n').trim().length >= 40
  );

  if (meaningfulSections.length >= 2) {
    const specs: ParsedOneNoteSpec[] = [];
    if (preambleText.length >= 80) {
      specs.push({
        title: '00 · Module Overview & Roadmap',
        notebookName,
        sectionName,
        targetNotebookId: targetNb?.id,
        mode: 'create',
        markdown: preambleText,
        sourceHint,
        includeSourceBanner: false,
      });
    }

    for (const sec of meaningfulSections.slice(0, 24)) {
      specs.push({
        title: sec.heading.slice(0, 96),
        notebookName,
        sectionName,
        targetNotebookId: targetNb?.id,
        mode: 'create',
        markdown: `## ${sec.heading}\n\n${sec.body.join('\n').trim()}`,
        sourceHint,
        includeSourceBanner: false,
      });
    }
    if (specs.length > 0) return specs;
  }

  return [
    {
      title: sectionName,
      notebookName,
      sectionName: targetNb?.sections?.[0]?.title || sectionName,
      targetNotebookId: targetNb?.id,
      mode: 'create',
      markdown: cleaned,
      sourceHint,
      includeSourceBanner: false,
    },
  ];
}

/**
 * Helper to append Live OneNote directory context cleanly only when needed.
 */
export function buildSafeLiveDirectoryHint(
  notebooks: OneNoteNotebook[],
  workspaceId?: string
): string {
  if (!notebooks || notebooks.length === 0) return '';
  return buildLiveOneNoteDirectoryPrompt(notebooks, workspaceId);
}
