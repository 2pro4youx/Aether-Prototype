import { NoteBlock, OneNoteNotebook, OneNotePage } from '../types';
import { parseMarkdownToNoteBlocks } from './onenoteRichText';
import { getWorkspaceViewMemory, patchOneNoteViewMemory } from './workspaceViewMemory';

export interface SavedOneNotePageRef {
  notebookId: string;
  sectionId: string;
  pageId: string;
  notebookName: string;
  sectionName: string;
  pageTitle: string;
  blockCount: number;
  action?: 'created' | 'appended';
}

export interface ParsedOneNoteSpec {
  title: string;
  sectionName?: string;
  markdown: string;
  sourceHint?: string;
  includeSourceBanner?: boolean;
  mode?: 'create' | 'append';
  targetNotebookId?: string;
  targetSectionId?: string;
  targetPageId?: string;
}

export interface ActiveOneNoteContext {
  notebookId?: string;
  sectionId?: string;
  pageId?: string;
}

export const ONENOTE_FOCUS_PAGE_EVENT = 'aether-onenote-focus-page';

export const ONENOTE_AUTO_GENERATION_PROTOCOL = `[Aether-Note Live Note-Generation & Append Capability]:
You are directly connected to the user's Aether-Note Canvas window.
The user explicitly asked you to write, save, add, or append content to their Aether-Note notes.
- STRICT LIVE DIRECTORY RULE: ONLY the sections and pages listed in the [AUTHORITATIVE LIVE AETHER-NOTE DIRECTORY] below currently exist. NEVER invent, guess, or reference any deleted or renamed pages/sections from earlier chat turns.
- NOTEBOOKLM-GRADE DEPTH & ACCURACY: Write thorough, cleanly structured Markdown notes (## / ### / #### headings, bullet lists, numbered steps, Markdown tables, fenced code blocks, LaTeX math $...$ / $$...$$, callout quotes > ..., and *** dividers) focused strictly on what the user requested.
- ZERO CONVERSATIONAL FILLER INSIDE TAGS (CRITICAL): Inside the [[SAVE_ONENOTE:...]] or [[APPEND_ONENOTE:...]] block, write PURE study note Markdown ONLY. NEVER include greetings ("Eclip5e, I have appended..."), confirmations ("I have added..."), or follow-up questions ("Would you like me to...") inside the note tag. Put your brief 1-sentence chat confirmation OUTSIDE the closing tag.
- ALWAYS CLOSE YOUR TAGS: Every opening tag MUST be closed with its exact matching closing tag.
- To APPEND new blocks onto an EXISTING Aether-Note page (use this whenever the user asks to add/append/save/put content into an existing page, an existing section's notes, or their current page):
  [[APPEND_ONENOTE: Exact Existing Page Title | Exact Existing Section Name]]
  ...pure structured Markdown blocks to append (NO greetings or follow-up questions)...
  [[/APPEND_ONENOTE]]
- To CREATE a NEW Aether-Note page (use this when the user asks to create/make a new page or when no matching page exists in the target section):
  [[SAVE_ONENOTE: Concise New Page Title | Exact Existing or New Section Name]]
  ...pure structured Markdown for the new page (NO greetings or follow-up questions)...
  [[/SAVE_ONENOTE]]`;

export const ONENOTE_PROPOSAL_PROTOCOL = `[Aether-Note Read-Only Mode for This Turn]:
You are connected to the user's Aether-Note Canvas, and the user did NOT ask to create, save, add, or append anything to Aether-Note in this message.
- STRICT NO-WRITE RULE: Do NOT output [[SAVE_ONENOTE:...]] or [[APPEND_ONENOTE:...]] tags in this reply, and NEVER claim that you saved, added, or appended anything to Aether-Note.
- STRICT LIVE DIRECTORY RULE: If you mention any Aether-Note section or page, ONLY mention sections and pages that actually exist in the [AUTHORITATIVE LIVE AETHER-NOTE DIRECTORY] below. Any other page or section names mentioned in earlier chat messages have been deleted and no longer exist — NEVER mention or link to deleted pages/sections.
- Answer the user's question directly, cleanly, and strictly according to their selected Response Length setting.`;

const CLOSED_ONENOTE_RE =
  /(?:```[^\n]*\n)?\[\[\s*(SAVE_ONENOTE|APPEND_ONENOTE)\s*:\s*([^\]]+?)\s*\]\]([\s\S]*?)\[\[\s*\/\s*(?:SAVE_ONENOTE|APPEND_ONENOTE)\s*\]\](?:\n```)?/gi;

const UNCLOSED_ONENOTE_RE =
  /(?:```[^\n]*\n)?\[\[\s*(SAVE_ONENOTE|APPEND_ONENOTE)\s*:\s*([^\]]+?)\s*\]\]([\s\S]*?)(?=(?:\[\[\s*(?:SAVE_ONENOTE|APPEND_ONENOTE)\s*:)|$)/gi;

const STRAY_ONENOTE_TAG_RE =
  /`?\[\[\s*\/?\s*(?:SAVE_ONENOTE|APPEND_ONENOTE)(?:\s*:[^\]]*)?\s*\]\]`?/gi;

const LEADING_CHAT_FILLER_LINE_RE =
  /^(?:(?:hey|hi|hello|sure|certainly|absolutely|of course|done|alright|okay|ok|great|got it)[\s,!.:—-]*)?(?:[a-z0-9_.-]{2,28},\s+)?(?:i(?:'ve| have)\s+(?:successfully\s+)?(?:appended|added|saved|written|inserted|updated|created|placed|put|synced|generated)\b|here(?:'s| is| are)\s+(?:the\s+)?(?:updated\s+|requested\s+)?(?:notes?|table|content|summary|section|breakdown)\b[^\n]*(?:appended|added|saved|for your notes?|to your|below)[:.]?\s*$)/i;

const TRAILING_CHAT_FILLER_LINE_RE =
  /^(?:would you like(?: me)? to\b|do you want(?: me)? to\b|shall i\b|let me know if\b|if you(?:'d| would) like\b|feel free to\b|want me to\b|should i (?:also\s+)?(?:add|append|create|expand|include)\b)/i;

/**
 * Strips any leaked `[[SAVE_ONENOTE:...]]` / `[[APPEND_ONENOTE:...]]` tags as well as
 * conversational AI intro/outro filler ("Eclip5e, I have appended...", "Would you like me to...")
 * so only clean study note Markdown is ever written into Aether-Note blocks.
 */
export function sanitizeNoteMarkdown(rawMarkdown: string): string {
  if (!rawMarkdown) return '';

  let text = rawMarkdown
    .replace(/\r\n/g, '\n')
    .replace(STRAY_ONENOTE_TAG_RE, '')
    .trim();

  // Strip stray outer markdown code fence if the AI wrapped the entire note in ```markdown ... ```
  if (/^```(?:markdown|md)?\s*\n[\s\S]*\n```\s*$/i.test(text)) {
    text = text.replace(/^```(?:markdown|md)?\s*\n/i, '').replace(/\n```\s*$/, '').trim();
  }

  // Split into paragraph chunks separated by blank lines to safely strip leading/trailing chat filler
  const paragraphs = text.split(/\n{2,}/);

  while (paragraphs.length > 1) {
    const first = paragraphs[0].trim();
    if (!first) {
      paragraphs.shift();
      continue;
    }
    const isStructuredBlock =
      /^#{1,6}\s|^[-*+]\s|^\d+[.)]\s|^>\s|^\|.+\||^```|^\$\$|^---+$|^\*\*\*+$/.test(first);
    if (
      !isStructuredBlock &&
      first.length <= 360 &&
      (LEADING_CHAT_FILLER_LINE_RE.test(first) ||
        /\b(?:i(?:'ve| have)\s+(?:appended|added|saved|updated|written|created|inserted)\b[^.!?\n]{0,220}\b(?:page|section|notes?|aether[\s-]?note|onenote|module)\b)/i.test(
          first
        ))
    ) {
      paragraphs.shift();
      continue;
    }
    break;
  }

  while (paragraphs.length > 1) {
    const last = paragraphs[paragraphs.length - 1].trim();
    if (!last) {
      paragraphs.pop();
      continue;
    }
    const isStructuredBlock =
      /^#{1,6}\s|^[-*+]\s|^\d+[.)]\s|^>\s|^\|.+\||^```|^\$\$|^---+$|^\*\*\*+$/.test(last);
    if (
      !isStructuredBlock &&
      last.length <= 360 &&
      (TRAILING_CHAT_FILLER_LINE_RE.test(last) ||
        /\b(?:would you like me to|let me know if you(?:'d| would) like|shall i also|do you want me to)\b/i.test(
          last
        ))
    ) {
      paragraphs.pop();
      continue;
    }
    break;
  }

  // Also strip single leading/trailing conversational lines inside a single-paragraph reply
  const lines = paragraphs.join('\n\n').split('\n');
  while (lines.length > 1) {
    const firstLine = lines[0].trim();
    if (!firstLine) {
      lines.shift();
      continue;
    }
    if (
      !/^#{1,6}\s|^[-*+]\s|^\d+[.)]\s|^>\s|^\|.+\||^```/.test(firstLine) &&
      firstLine.length <= 320 &&
      LEADING_CHAT_FILLER_LINE_RE.test(firstLine)
    ) {
      lines.shift();
      continue;
    }
    break;
  }
  while (lines.length > 1) {
    const lastLine = lines[lines.length - 1].trim();
    if (!lastLine) {
      lines.pop();
      continue;
    }
    if (
      !/^#{1,6}\s|^[-*+]\s|^\d+[.)]\s|^>\s|^\|.+\||^```/.test(lastLine) &&
      lastLine.length <= 320 &&
      TRAILING_CHAT_FILLER_LINE_RE.test(lastLine)
    ) {
      lines.pop();
      continue;
    }
    break;
  }

  return lines.join('\n').replace(STRAY_ONENOTE_TAG_RE, '').trim();
}

/**
 * Extracts `[[SAVE_ONENOTE: Title | Optional Section]]...[[/SAVE_ONENOTE]]` and
 * `[[APPEND_ONENOTE: Page Title | Optional Section]]...[[/APPEND_ONENOTE]]` directives from an AI reply.
 * Also gracefully recovers unclosed tags so raw `[[APPEND_ONENOTE:...]]` markers NEVER leak into notes or chat.
 */
export function extractOneNoteDirectives(rawReply: string): {
  cleanedText: string;
  notes: ParsedOneNoteSpec[];
} {
  if (!rawReply) {
    return { cleanedText: '', notes: [] };
  }

  const hasDirective = /\[\[\s*(?:SAVE_ONENOTE|APPEND_ONENOTE)\s*:/i.test(rawReply);
  if (!hasDirective) {
    return {
      cleanedText: rawReply.replace(STRAY_ONENOTE_TAG_RE, '').trim(),
      notes: [],
    };
  }

  const notes: ParsedOneNoteSpec[] = [];
  let working = rawReply;

  // Pass 1: Extract all properly closed directives
  const closedMatches = [...working.matchAll(CLOSED_ONENOTE_RE)];
  for (const match of closedMatches) {
    const tagType = (match[1] || '').toUpperCase();
    const header = (match[2] || '').trim();
    const cleanedBody = sanitizeNoteMarkdown(match[3] || '');
    if (!cleanedBody) continue;

    const parts = header.split('|').map((p) => p.trim()).filter(Boolean);
    const title = parts[0] || 'AI Study Notes';
    const sectionName = parts[1] || undefined;

    notes.push({
      title,
      sectionName,
      markdown: cleanedBody,
      mode: tagType === 'APPEND_ONENOTE' ? 'append' : 'create',
    });
  }
  working = working.replace(CLOSED_ONENOTE_RE, '\n');

  // Pass 2: Recover any unclosed [[SAVE_ONENOTE:...]] or [[APPEND_ONENOTE:...]] directives
  if (/\[\[\s*(?:SAVE_ONENOTE|APPEND_ONENOTE)\s*:/i.test(working)) {
    const unclosedMatches = [...working.matchAll(UNCLOSED_ONENOTE_RE)];
    for (const match of unclosedMatches) {
      const tagType = (match[1] || '').toUpperCase();
      const header = (match[2] || '').trim();
      const rawBody = (match[3] || '').trim();
      const cleanedBody = sanitizeNoteMarkdown(rawBody);
      if (!cleanedBody) continue;

      const parts = header.split('|').map((p) => p.trim()).filter(Boolean);
      const title = parts[0] || 'AI Study Notes';
      const sectionName = parts[1] || undefined;

      notes.push({
        title,
        sectionName,
        markdown: cleanedBody,
        mode: tagType === 'APPEND_ONENOTE' ? 'append' : 'create',
      });
    }
    working = working.replace(UNCLOSED_ONENOTE_RE, '\n');
  }

  const cleanedText = working
    .replace(STRAY_ONENOTE_TAG_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanedText, notes };
}

/**
 * Normalizes a section/page name for resilient matching (case-insensitive, strips quotes,
 * collapses whitespace, and optionally strips trailing generic words like "notes" / "page" / "section").
 */
function normalizeLookup(raw: string, stripGenericSuffix = false): string {
  let s = (raw || '')
    .toLowerCase()
    .replace(/["'`“”‘’]/g, '')
    .replace(/[^a-z0-9\s\-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (stripGenericSuffix) {
    s = s
      .replace(/\b(?:study\s+notes?|lecture\s+notes?|revision\s+notes?|notes?|page|section|notebook|tab)\b$/i, '')
      .replace(/^(?:section|page|notebook)\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return s;
}

/**
 * Builds an authoritative live directory prompt listing ONLY the sections and pages
 * that currently exist in `notebooks`, clearly marking the active section/page on screen.
 */
export function buildLiveOneNoteDirectoryPrompt(
  notebooks: OneNoteNotebook[],
  workspaceId?: string
): string {
  const activeMem = getWorkspaceViewMemory(workspaceId)?.oneNote;
  const activeSecId = activeMem?.selectedSectionId;
  const activePageId = activeMem?.selectedPageId;

  const lines: string[] = [];
  let pageCount = 0;
  let activeSummary = '';

  for (const nb of notebooks || []) {
    for (const sec of nb.sections || []) {
      const isSecActive = sec.id === activeSecId;
      const pages = sec.pages || [];
      if (pages.length === 0) {
        lines.push(`- Section "${sec.title}"${isSecActive ? ' [ACTIVE SECTION]' : ''} (0 pages)`);
        continue;
      }
      const pageEntries: string[] = [];
      for (const p of pages) {
        if (pageCount >= 80) break;
        const isPageActive = p.id === activePageId;
        if (isPageActive) {
          activeSummary = `Page "${p.title}" inside Section "${sec.title}"`;
        }
        pageEntries.push(`"${p.title}"${isPageActive ? ' [CURRENTLY OPEN ON SCREEN]' : ''}`);
        pageCount += 1;
      }
      lines.push(
        `- Section "${sec.title}"${isSecActive ? ' [ACTIVE SECTION]' : ''}: ${pageEntries.join(', ')}`
      );
    }
  }

  if (lines.length === 0) {
    return `\n[AUTHORITATIVE LIVE AETHER-NOTE DIRECTORY]: Currently empty (no sections or pages exist yet). Ignore any deleted page/section names mentioned in earlier chat turns.`;
  }

  return `\n[AUTHORITATIVE LIVE AETHER-NOTE DIRECTORY — ONLY these sections and pages currently exist! Ignore any old/deleted page or section names mentioned in earlier chat messages.]:\n${lines.join('\n')}${
    activeSummary ? `\nCurrently Active on User's Screen: ${activeSummary}.` : ''
  }`;
}

/**
 * Resolves the active notebook/section/page context from workspace view memory.
 */
export function getActiveOneNoteContext(workspaceId?: string): ActiveOneNoteContext | undefined {
  if (!workspaceId) return undefined;
  const mem = getWorkspaceViewMemory(workspaceId)?.oneNote;
  if (!mem) return undefined;
  if (!mem.selectedNotebookId && !mem.selectedSectionId && !mem.selectedPageId) return undefined;
  return {
    notebookId: mem.selectedNotebookId,
    sectionId: mem.selectedSectionId,
    pageId: mem.selectedPageId,
  };
}

/**
 * Detects whether the user explicitly prompted the AI to create/make/generate/add/append/save
 * content to their notes, a section, or a page in Aether-Note.
 */
export function detectExplicitMakeNotesIntent(
  userQuery: string,
  notebooks?: OneNoteNotebook[]
): boolean {
  const q = (userQuery || '').trim();
  if (!q) return false;

  const hasWriteVerb =
    /\b(make|create|write|generate|prepare|draft|compile|take|save|put|add|append|insert|export|send|sync|push|copy|move|record|log|update|place)\b/i.test(
      q
    );

  // Reject pure read/lookup questions about existing notes (e.g., "what is in my notes?", "explain from my notes")
  if (
    /^(?:what|where|when|why|how|can you explain|explain|check|read|find|search|look up|tell me|show me|quote|summarize)\b[^.!?\n]{0,100}\b(?:in|from|of)\s+(?:my\s+)?(?:notes?|aether[\s-]?note|onenote)\b/i.test(
      q
    ) &&
    !/\b(add|append|save|put|insert|write|create|make|export|send|sync|update|place)\b[^.!?\n]{0,100}\b(?:to|into|onto|in)\b/i.test(
      q
    )
  ) {
    return false;
  }

  if (!hasWriteVerb) return false;

  // 1. Direct write verbs targeting notes / Aether-Note / OneNote / page / section (including "save ___ to module 1 notes"!)
  if (
    /\b(make|create|write|generate|prepare|draft|compile|take|save|put|add|append|insert|export|send|sync|push|update|place)\b[\s\S]{0,160}\b(?:study\s*notes?|revision\s*notes?|lecture\s*notes?|summary\s*notes?|cheat\s*sheet|note\s*page|aether[\s-]?note|onenote|my\s+notes?)\b/i.test(
      q
    )
  ) {
    return true;
  }

  // 2. Explicit "make/create/write/generate/take ... notes"
  if (
    /\b(make|create|write|generate|prepare|draft|take)\s+(?:me\s+)?(?:detailed\s+|short\s+|concise\s+|structured\s+|comprehensive\s+|complete\s+|some\s+|new\s+)?notes?\b/i.test(
      q
    )
  ) {
    return true;
  }

  // 3. Destination commands with optional section/page name in between:
  //    e.g., "save ___ this to module 1 notes", "append table to this page", "add this into Module 1 section"
  if (
    /\b(save|put|add|append|insert|write|push|send|sync|copy|move|export|record|log|update|place)\b[\s\S]{0,140}\b(?:into|to|onto|in)\s+(?:the\s+|my\s+|this\s+|current\s+|active\s+)?(?:[a-z0-9_\-]+\s+){0,5}(?:notes?|page|section|notebook|aether[\s-]?note|onenote)\b/i.test(
      q
    )
  ) {
    return true;
  }

  // 4. Explicit "append/add/save/put/insert ... to/into/in [Existing Section or Existing Page Title]"
  if (
    notebooks &&
    notebooks.length > 0 &&
    /\b(save|put|add|append|insert|write|push|update|place|create|make)\b[\s\S]{0,140}\b(?:into|to|onto|in|under)\b/i.test(
      q
    )
  ) {
    const qNorm = normalizeLookup(q, false);
    for (const nb of notebooks) {
      for (const sec of nb.sections || []) {
        const secNorm = normalizeLookup(sec.title, false);
        if (secNorm.length >= 3 && qNorm.includes(secNorm)) {
          return true;
        }
        for (const page of sec.pages || []) {
          const pageNorm = normalizeLookup(page.title, false);
          if (pageNorm.length >= 3 && qNorm.includes(pageNorm)) {
            return true;
          }
        }
      }
    }
  }

  return false;
}

/**
 * Infers the intended target (mode + section/page) directly from the user's prompt
 * and live Aether-Note tree. Used both to enrich AI directives and as a smart fallback
 * when the AI forgets to wrap its reply in tags.
 */
export function inferTargetFromUserPrompt(
  userPrompt: string,
  notebooks: OneNoteNotebook[],
  activeContext?: ActiveOneNoteContext
): {
  mode: 'create' | 'append';
  sectionName?: string;
  pageTitle?: string;
  targetSectionId?: string;
  targetPageId?: string;
} {
  const q = (userPrompt || '').trim();
  const qNorm = normalizeLookup(q, false);
  const explicitCreateNewPage =
    /\b(?:create|make|start|open)\s+(?:a\s+)?new\s+(?:note\s+)?page\b/i.test(q);
  const wantsAppendVerb =
    !explicitCreateNewPage &&
    /\b(append|add|save|put|insert|update|place|attach|include)\b[\s\S]{0,140}\b(?:to|into|onto|in|under|on)\b/i.test(
      q
    );

  // Check if user explicitly mentions "this page" / "current page" / "active page"
  const mentionsCurrentPage =
    /\b(?:this|current|active|open)\s+(?:note\s+)?(?:page|note)\b/i.test(q);
  if (mentionsCurrentPage && activeContext?.pageId) {
    for (const nb of notebooks) {
      for (const sec of nb.sections || []) {
        const pg = sec.pages.find((p) => p.id === activeContext.pageId);
        if (pg) {
          return {
            mode: 'append',
            sectionName: sec.title,
            pageTitle: pg.title,
            targetSectionId: sec.id,
            targetPageId: pg.id,
          };
        }
      }
    }
  }

  // Score matches against existing live sections & pages (longest match wins to avoid short false positives)
  let bestPageMatch: { sec: OneNoteNotebook['sections'][number]; page: OneNotePage; len: number } | null =
    null;
  let bestSecMatch: { sec: OneNoteNotebook['sections'][number]; len: number } | null = null;

  for (const nb of notebooks) {
    for (const sec of nb.sections || []) {
      const secFull = normalizeLookup(sec.title, false);
      const secCore = normalizeLookup(sec.title, true);
      if (secFull.length >= 2 && qNorm.includes(secFull)) {
        if (!bestSecMatch || secFull.length > bestSecMatch.len) {
          bestSecMatch = { sec, len: secFull.length };
        }
      } else if (secCore.length >= 3 && qNorm.includes(secCore)) {
        if (!bestSecMatch || secCore.length > bestSecMatch.len) {
          bestSecMatch = { sec, len: secCore.length };
        }
      }

      for (const page of sec.pages || []) {
        const pageFull = normalizeLookup(page.title, false);
        const pageCore = normalizeLookup(page.title, true);
        if (pageFull.length >= 3 && qNorm.includes(pageFull)) {
          if (!bestPageMatch || pageFull.length > bestPageMatch.len) {
            bestPageMatch = { sec, page, len: pageFull.length };
          }
        } else if (pageCore.length >= 4 && qNorm.includes(pageCore)) {
          if (!bestPageMatch || pageCore.length > bestPageMatch.len) {
            bestPageMatch = { sec, page, len: pageCore.length };
          }
        }
      }
    }
  }

  // If user named an existing page and used an append/add/save verb -> append directly to that page!
  if (bestPageMatch && wantsAppendVerb) {
    return {
      mode: 'append',
      sectionName: bestPageMatch.sec.title,
      pageTitle: bestPageMatch.page.title,
      targetSectionId: bestPageMatch.sec.id,
      targetPageId: bestPageMatch.page.id,
    };
  }

  // If user named an existing section (e.g. "save ___ to module 1 notes")
  if (bestSecMatch) {
    if (wantsAppendVerb && bestSecMatch.sec.pages.length > 0) {
      // Prefer active page if it is inside this matched section; otherwise use the first page in this section
      const activeInSec = activeContext?.pageId
        ? bestSecMatch.sec.pages.find((p) => p.id === activeContext.pageId)
        : undefined;
      const chosenPage = activeInSec || bestSecMatch.sec.pages[0];
      return {
        mode: 'append',
        sectionName: bestSecMatch.sec.title,
        pageTitle: chosenPage.title,
        targetSectionId: bestSecMatch.sec.id,
        targetPageId: chosenPage.id,
      };
    }
    return {
      mode: 'create',
      sectionName: bestSecMatch.sec.title,
      targetSectionId: bestSecMatch.sec.id,
    };
  }

  // If user said "append/add/save this to my notes" without naming a specific page/section,
  // append to the currently active page on screen if one exists
  if (wantsAppendVerb && activeContext?.pageId) {
    for (const nb of notebooks) {
      for (const sec of nb.sections || []) {
        const pg = sec.pages.find((p) => p.id === activeContext.pageId);
        if (pg) {
          return {
            mode: 'append',
            sectionName: sec.title,
            pageTitle: pg.title,
            targetSectionId: sec.id,
            targetPageId: pg.id,
          };
        }
      }
    }
  }

  return { mode: 'create' };
}

/**
 * Derives a clean, human-readable OneNote page title from Markdown headings, user prompt, or attached filenames.
 */
export function inferNoteTitleFromMarkdownOrPrompt(
  markdown: string,
  userPrompt: string,
  sourceNames: string[] = []
): string {
  const cleanMd = sanitizeNoteMarkdown(markdown);
  const lines = cleanMd.replace(/\r\n/g, '\n').split('\n');
  for (const line of lines.slice(0, 8)) {
    const hMatch = line.trim().match(/^#{1,3}\s+(.+)$/);
    if (hMatch) {
      const cleaned = hMatch[1]
        .replace(/\*\*|__|\*|`|~~/g, '')
        .replace(/^#+\s*/, '')
        .trim();
      if (cleaned.length >= 3 && cleaned.length <= 90) {
        return cleaned;
      }
    }
  }

  const strippedPrompt = userPrompt
    .replace(
      /^(?:please\s+)?(?:can\s+you\s+)?(?:make|create|write|generate|prepare|draft|build|compile|take|give\s+me|save|add|append)\s+(?:me\s+)?(?:detailed\s+|concise\s+|short\s+|structured\s+|comprehensive\s+|complete\s+|some\s+)?(?:study\s+|revision\s+|lecture\s+|aether[\s-]?note\s+|onenote\s+)?(?:notes?\s*)?(?:on|about|for|from|of)?\s*/i,
      ''
    )
    .replace(
      /\s*(?:and\s+)?(?:save|put|add|append|sync|reflect)\s+(?:it|this|them)?\s*(?:in|into|to|onto)\s+[\s\S]*$/i,
      ''
    )
    .replace(/[.?!]+$/, '')
    .trim();

  if (strippedPrompt.length >= 3) {
    const cap = strippedPrompt.charAt(0).toUpperCase() + strippedPrompt.slice(1);
    return cap.length > 72 ? `${cap.slice(0, 69)}...` : cap;
  }

  if (sourceNames.length > 0) {
    const primary = sourceNames[0].replace(/\.[^.]+$/, '').trim();
    return `${primary} — Study Notes`;
  }

  return `AI Study Notes (${new Date().toLocaleDateString()})`;
}

function buildBlocksForNote(spec: ParsedOneNoteSpec, pageTitleForDedup?: string): NoteBlock[] {
  const cleanedMarkdown = sanitizeNoteMarkdown(spec.markdown);
  const parsedBlocks = parseMarkdownToNoteBlocks(cleanedMarkdown);
  const blocks: NoteBlock[] = [];

  // Only insert provenance callout if explicitly requested (never inject unrequested banners)
  if (spec.includeSourceBanner && spec.sourceHint && spec.sourceHint.trim()) {
    blocks.push({
      id: `b-src-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'callout',
      content: `**Synthesized by Aether-Notebook AI** · Sources: ${spec.sourceHint.trim()}`,
    });
  }

  // Avoid duplicating the page title if the very first block is an H1/H2 identical to pageTitle
  const normalizedTitle = (pageTitleForDedup || spec.title).trim().toLowerCase();
  const filteredParsed = parsedBlocks.filter((b, idx) => {
    if (idx === 0 && (b.type === 'h1' || b.type === 'h2')) {
      const cleanHeading = b.content.replace(/\*\*|__|\*|`/g, '').trim().toLowerCase();
      if (cleanHeading === normalizedTitle) return false;
    }
    return true;
  });

  blocks.push(...filteredParsed);

  if (blocks.length === 0 && cleanedMarkdown) {
    blocks.push({
      id: `b-p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'paragraph',
      content: cleanedMarkdown,
    });
  }

  return blocks;
}

function findMatchingSection(
  notebooks: OneNoteNotebook[],
  requestedSectionRaw: string
): { nbIdx: number; secIdx: number } | null {
  const rawLower = requestedSectionRaw.trim().toLowerCase();
  if (!rawLower) return null;

  // 1. Exact match
  for (let ni = 0; ni < notebooks.length; ni++) {
    const si = notebooks[ni].sections.findIndex(
      (s) => s.title.trim().toLowerCase() === rawLower
    );
    if (si !== -1) return { nbIdx: ni, secIdx: si };
  }

  // 2. Normalized match (handles "Module 1 Notes" -> "Module 1", punctuation differences, etc.)
  const reqNorm = normalizeLookup(requestedSectionRaw, true) || normalizeLookup(requestedSectionRaw, false);
  if (!reqNorm) return null;

  for (let ni = 0; ni < notebooks.length; ni++) {
    const si = notebooks[ni].sections.findIndex((s) => {
      const sFull = normalizeLookup(s.title, false);
      const sCore = normalizeLookup(s.title, true);
      return sFull === reqNorm || (sCore.length > 0 && sCore === reqNorm);
    });
    if (si !== -1) return { nbIdx: ni, secIdx: si };
  }

  // 3. Substring containment match (only when length >= 3)
  if (reqNorm.length >= 3) {
    for (let ni = 0; ni < notebooks.length; ni++) {
      const si = notebooks[ni].sections.findIndex((s) => {
        const sFull = normalizeLookup(s.title, false);
        return sFull.length >= 3 && (sFull.includes(reqNorm) || reqNorm.includes(sFull));
      });
      if (si !== -1) return { nbIdx: ni, secIdx: si };
    }
  }

  return null;
}

function findMatchingPageInSection(
  sec: OneNoteNotebook['sections'][number],
  requestedPageRaw: string
): number {
  const rawLower = requestedPageRaw.trim().toLowerCase();
  if (!rawLower) return -1;

  // 1. Exact match
  const exactIdx = sec.pages.findIndex((p) => p.title.trim().toLowerCase() === rawLower);
  if (exactIdx !== -1) return exactIdx;

  // 2. Normalized match
  const reqNorm = normalizeLookup(requestedPageRaw, true) || normalizeLookup(requestedPageRaw, false);
  if (!reqNorm) return -1;

  const normIdx = sec.pages.findIndex((p) => {
    const pFull = normalizeLookup(p.title, false);
    const pCore = normalizeLookup(p.title, true);
    return pFull === reqNorm || (pCore.length > 0 && pCore === reqNorm);
  });
  if (normIdx !== -1) return normIdx;

  // 3. Substring containment match (length >= 4)
  if (reqNorm.length >= 4) {
    const subIdx = sec.pages.findIndex((p) => {
      const pFull = normalizeLookup(p.title, false);
      return pFull.length >= 4 && (pFull.includes(reqNorm) || reqNorm.includes(pFull));
    });
    if (subIdx !== -1) return subIdx;
  }

  return -1;
}

function findPageById(
  notebooks: OneNoteNotebook[],
  pageId: string
): { nbIdx: number; secIdx: number; pageIdx: number } | null {
  if (!pageId) return null;
  for (let ni = 0; ni < notebooks.length; ni++) {
    for (let si = 0; si < notebooks[ni].sections.length; si++) {
      const pi = notebooks[ni].sections[si].pages.findIndex((p) => p.id === pageId);
      if (pi !== -1) return { nbIdx: ni, secIdx: si, pageIdx: pi };
    }
  }
  return null;
}

function findSectionById(
  notebooks: OneNoteNotebook[],
  sectionId: string
): { nbIdx: number; secIdx: number } | null {
  if (!sectionId) return null;
  for (let ni = 0; ni < notebooks.length; ni++) {
    const si = notebooks[ni].sections.findIndex((s) => s.id === sectionId);
    if (si !== -1) return { nbIdx: ni, secIdx: si };
  }
  return null;
}

/**
 * Inserts or appends one or more AI-generated OneNote specs into the workspace's `OneNoteNotebook[]` tree
 * with resilient section/page resolution and zero conversational filler.
 */
export function createOneNotePagesFromSpecs(
  notebooks: OneNoteNotebook[],
  specs: ParsedOneNoteSpec[],
  options?: {
    workspaceId?: string;
    activeContext?: ActiveOneNoteContext;
    userPrompt?: string;
  }
): {
  updatedNotebooks: OneNoteNotebook[];
  savedPages: SavedOneNotePageRef[];
} {
  if (!specs || specs.length === 0) {
    return { updatedNotebooks: notebooks, savedPages: [] };
  }

  const activeContext = options?.activeContext || getActiveOneNoteContext(options?.workspaceId);
  const promptHint = options?.userPrompt
    ? inferTargetFromUserPrompt(options.userPrompt, notebooks, activeContext)
    : undefined;

  // Deep-clone notebook/section/page arrays so state updates stay pure and immutable
  const nextNotebooks: OneNoteNotebook[] =
    notebooks.length > 0
      ? notebooks.map((nb) => ({
          ...nb,
          sections: nb.sections.map((sec) => ({
            ...sec,
            pages: [...sec.pages],
          })),
        }))
      : [
          {
            id: `nb-ai-${Date.now()}`,
            title: 'Aether-Notebook Notes',
            description: 'Notes generated and synced from Aether AI.',
            icon: '📓',
            sections: [
              {
                id: `sec-ai-${Date.now()}`,
                title: 'AI Generated Notes',
                color: '#38bdf8',
                pages: [],
              },
            ],
          },
        ];

  const savedPages: SavedOneNotePageRef[] = [];

  const appendToTarget = (
    nbIdx: number,
    secIdx: number,
    pageIdx: number,
    spec: ParsedOneNoteSpec,
    extraSubheading?: string
  ) => {
    const targetNb = nextNotebooks[nbIdx];
    const targetSec = targetNb.sections[secIdx];
    const existingPage = targetSec.pages[pageIdx];

    let specForBlocks = spec;
    if (extraSubheading && extraSubheading.trim()) {
      const subClean = extraSubheading.trim();
      const firstLine = sanitizeNoteMarkdown(spec.markdown).split('\n')[0] || '';
      if (!firstLine.toLowerCase().includes(subClean.toLowerCase())) {
        specForBlocks = {
          ...spec,
          markdown: `## ${subClean}\n\n${sanitizeNoteMarkdown(spec.markdown)}`,
        };
      }
    }

    const appendedBlocks = buildBlocksForNote(specForBlocks, existingPage.title);
    if (appendedBlocks.length === 0) return;

    const updatedPage: OneNotePage = {
      ...existingPage,
      updatedAt: 'Just now',
      blocks: [...existingPage.blocks, ...appendedBlocks],
    };
    targetSec.pages[pageIdx] = updatedPage;
    savedPages.push({
      notebookId: targetNb.id,
      sectionId: targetSec.id,
      pageId: updatedPage.id,
      notebookName: targetNb.title,
      sectionName: targetSec.title,
      pageTitle: updatedPage.title,
      blockCount: appendedBlocks.length,
      action: 'appended',
    });
  };

  for (let i = 0; i < specs.length; i++) {
    const rawSpec = specs[i];
    const cleanedMarkdown = sanitizeNoteMarkdown(rawSpec.markdown);
    if (!cleanedMarkdown) continue;

    const spec: ParsedOneNoteSpec = {
      ...rawSpec,
      markdown: cleanedMarkdown,
    };

    // 0. Direct targetPageId override (used by active-page Save Note button and exact prompt target resolution)
    if (spec.targetPageId) {
      const loc = findPageById(nextNotebooks, spec.targetPageId);
      if (loc) {
        appendToTarget(loc.nbIdx, loc.secIdx, loc.pageIdx, spec);
        continue;
      }
    }

    const requestedSection = (spec.sectionName || '').trim();
    const requestedTitle = (spec.title || '').trim();

    // Determine whether this spec should append to an existing page
    const effectiveMode: 'create' | 'append' =
      spec.mode || (promptHint?.mode === 'append' ? 'append' : 'create');

    if (effectiveMode === 'append') {
      let resolved: { nbIdx: number; secIdx: number; pageIdx: number; subheading?: string } | null = null;

      // Pass 1: Section specified -> look for requestedTitle page inside that section first
      if (requestedSection) {
        const secLoc = findMatchingSection(nextNotebooks, requestedSection);
        if (secLoc) {
          const sec = nextNotebooks[secLoc.nbIdx].sections[secLoc.secIdx];
          const pi = findMatchingPageInSection(sec, requestedTitle);
          if (pi !== -1) {
            resolved = { nbIdx: secLoc.nbIdx, secIdx: secLoc.secIdx, pageIdx: pi };
          }
        }
      }

      // Pass 2: Look for requestedTitle page across ALL sections
      if (!resolved && requestedTitle) {
        for (let ni = 0; ni < nextNotebooks.length && !resolved; ni++) {
          for (let si = 0; si < nextNotebooks[ni].sections.length && !resolved; si++) {
            const pi = findMatchingPageInSection(nextNotebooks[ni].sections[si], requestedTitle);
            if (pi !== -1) {
              // If requestedSection was NOT an actual section (e.g. AI wrote [[APPEND_ONENOTE: Artificial Intelligence | Defining AI]]),
              // treat requestedSection as a helpful subheading rather than a bogus section!
              const isRealSec = requestedSection
                ? Boolean(findMatchingSection(nextNotebooks, requestedSection))
                : true;
              resolved = {
                nbIdx: ni,
                secIdx: si,
                pageIdx: pi,
                subheading: !isRealSec && requestedSection ? requestedSection : undefined,
              };
            }
          }
        }
      }

      // Pass 3: Check swapped `Section | Page` order (AI wrote [[APPEND_ONENOTE: Module 1 | Artificial Intelligence]])
      if (!resolved && requestedTitle && requestedSection) {
        const swappedSecLoc = findMatchingSection(nextNotebooks, requestedTitle);
        if (swappedSecLoc) {
          const sec = nextNotebooks[swappedSecLoc.nbIdx].sections[swappedSecLoc.secIdx];
          const pi = findMatchingPageInSection(sec, requestedSection);
          if (pi !== -1) {
            resolved = { nbIdx: swappedSecLoc.nbIdx, secIdx: swappedSecLoc.secIdx, pageIdx: pi };
          } else if (sec.pages.length > 0) {
            const activeInSec = activeContext?.pageId
              ? sec.pages.findIndex((p) => p.id === activeContext.pageId)
              : -1;
            resolved = {
              nbIdx: swappedSecLoc.nbIdx,
              secIdx: swappedSecLoc.secIdx,
              pageIdx: activeInSec !== -1 ? activeInSec : 0,
              subheading: requestedSection,
            };
          }
        }
      }

      // Pass 4: Matched section (either from requestedSection or requestedTitle, e.g. "Module 1 Notes")
      if (!resolved) {
        const secLoc =
          (requestedSection ? findMatchingSection(nextNotebooks, requestedSection) : null) ||
          (requestedTitle ? findMatchingSection(nextNotebooks, requestedTitle) : null) ||
          (promptHint?.targetSectionId ? findSectionById(nextNotebooks, promptHint.targetSectionId) : null);

        if (secLoc) {
          const sec = nextNotebooks[secLoc.nbIdx].sections[secLoc.secIdx];
          if (sec.pages.length > 0) {
            const activeInSec = activeContext?.pageId
              ? sec.pages.findIndex((p) => p.id === activeContext.pageId)
              : -1;
            const promptPageInSec = promptHint?.targetPageId
              ? sec.pages.findIndex((p) => p.id === promptHint.targetPageId)
              : -1;
            const chosenPi =
              promptPageInSec !== -1 ? promptPageInSec : activeInSec !== -1 ? activeInSec : 0;
            resolved = { nbIdx: secLoc.nbIdx, secIdx: secLoc.secIdx, pageIdx: chosenPi };
          }
        }
      }

      // Pass 5: Fallback to prompt-inferred page or currently active page on screen
      if (!resolved && promptHint?.targetPageId) {
        const loc = findPageById(nextNotebooks, promptHint.targetPageId);
        if (loc) resolved = loc;
      }
      if (!resolved && activeContext?.pageId) {
        const loc = findPageById(nextNotebooks, activeContext.pageId);
        if (loc) resolved = loc;
      }

      if (resolved) {
        appendToTarget(resolved.nbIdx, resolved.secIdx, resolved.pageIdx, spec, resolved.subheading);
        continue;
      }
    }

    // CREATE NEW PAGE PATH
    let targetNbIdx = 0;
    let targetSecIdx = 0;
    let matchedSection = false;

    // 1. Direct targetSectionId if provided
    if (spec.targetSectionId) {
      const loc = findSectionById(nextNotebooks, spec.targetSectionId);
      if (loc) {
        targetNbIdx = loc.nbIdx;
        targetSecIdx = loc.secIdx;
        matchedSection = true;
      }
    }

    // 2. Match requestedSection by exact or normalized name
    if (!matchedSection && requestedSection) {
      const loc = findMatchingSection(nextNotebooks, requestedSection);
      if (loc) {
        targetNbIdx = loc.nbIdx;
        targetSecIdx = loc.secIdx;
        matchedSection = true;
      }
    }

    // 3. If no section explicitly specified in spec, check promptHint section or currently active section on screen
    if (!matchedSection && !requestedSection) {
      const hintLoc = promptHint?.targetSectionId
        ? findSectionById(nextNotebooks, promptHint.targetSectionId)
        : null;
      const activeLoc = activeContext?.sectionId
        ? findSectionById(nextNotebooks, activeContext.sectionId)
        : null;
      const chosen = hintLoc || activeLoc;
      if (chosen) {
        targetNbIdx = chosen.nbIdx;
        targetSecIdx = chosen.secIdx;
        matchedSection = true;
      }
    }

    // 4. Ensure target notebook has at least one section
    if (!nextNotebooks[targetNbIdx].sections || nextNotebooks[targetNbIdx].sections.length === 0) {
      nextNotebooks[targetNbIdx] = {
        ...nextNotebooks[targetNbIdx],
        sections: [
          {
            id: `sec-ai-${Date.now()}-${i}`,
            title: requestedSection || 'AI Generated Notes',
            color: '#38bdf8',
            pages: [],
          },
        ],
      };
      targetSecIdx = 0;
      matchedSection = true;
    }

    // 5. If user/AI requested a genuinely new section name that doesn't exist yet, create it cleanly
    if (requestedSection && !matchedSection) {
      const newSecId = `sec-ai-${Date.now()}-${i}`;
      nextNotebooks[0].sections.push({
        id: newSecId,
        title: requestedSection,
        color: '#a78bfa',
        pages: [],
      });
      targetNbIdx = 0;
      targetSecIdx = nextNotebooks[0].sections.length - 1;
    }

    const blocks = buildBlocksForNote(spec);
    if (blocks.length === 0) continue;

    const pageId = `page-ai-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
    const newPage: OneNotePage = {
      id: pageId,
      title: requestedTitle || 'AI Generated Notes',
      updatedAt: 'Just now',
      blocks,
    };

    const targetNb = nextNotebooks[targetNbIdx];
    const targetSec = targetNb.sections[targetSecIdx];
    targetSec.pages = [newPage, ...targetSec.pages];

    savedPages.push({
      notebookId: targetNb.id,
      sectionId: targetSec.id,
      pageId: newPage.id,
      notebookName: targetNb.title,
      sectionName: targetSec.title,
      pageTitle: newPage.title,
      blockCount: blocks.length,
      action: 'created',
    });
  }

  return { updatedNotebooks: nextNotebooks, savedPages };
}

/**
 * Appends cleaned Markdown blocks directly onto the currently active page of the currently active section
 * displayed on the user's screen (used by the manual "Save Note" button in Eclipse and Aether-Notebook).
 */
export function appendToActiveOneNotePage(
  notebooks: OneNoteNotebook[],
  workspaceId: string | undefined,
  markdown: string,
  options?: {
    fallbackTitle?: string;
    sourceHint?: string;
    includeSourceBanner?: boolean;
  }
): {
  updatedNotebooks: OneNoteNotebook[];
  savedPages: SavedOneNotePageRef[];
} {
  const cleaned = sanitizeNoteMarkdown(markdown);
  if (!cleaned) {
    return { updatedNotebooks: notebooks, savedPages: [] };
  }

  const activeCtx = getActiveOneNoteContext(workspaceId);

  // Locate active page, falling back cleanly to active section's first page -> first available page
  let targetNotebookId = activeCtx?.notebookId;
  let targetSectionId = activeCtx?.sectionId;
  let targetPageId = activeCtx?.pageId;

  const pageExists = targetPageId ? Boolean(findPageById(notebooks, targetPageId)) : false;
  if (!pageExists) {
    targetPageId = undefined;
    const secLoc = targetSectionId ? findSectionById(notebooks, targetSectionId) : null;
    if (secLoc) {
      const sec = notebooks[secLoc.nbIdx].sections[secLoc.secIdx];
      targetNotebookId = notebooks[secLoc.nbIdx].id;
      targetSectionId = sec.id;
      targetPageId = sec.pages[0]?.id;
    } else if (notebooks.length > 0) {
      const nb = notebooks.find((n) => n.id === targetNotebookId) || notebooks[0];
      const sec = nb.sections[0];
      targetNotebookId = nb.id;
      targetSectionId = sec?.id;
      targetPageId = sec?.pages[0]?.id;
    }
  }

  const spec: ParsedOneNoteSpec = {
    title: options?.fallbackTitle || inferNoteTitleFromMarkdownOrPrompt(cleaned, ''),
    markdown: cleaned,
    sourceHint: options?.sourceHint,
    includeSourceBanner: Boolean(options?.includeSourceBanner),
    mode: targetPageId ? 'append' : 'create',
    targetNotebookId,
    targetSectionId,
    targetPageId,
  };

  return createOneNotePagesFromSpecs(notebooks, [spec], {
    workspaceId,
    activeContext: activeCtx,
  });
}

/**
 * Updates workspace memory AND notifies any mounted OneNoteWorkspace instance to jump immediately
 * to the newly created or appended page.
 */
export function focusOneNotePage(
  workspaceId: string | undefined,
  ref: SavedOneNotePageRef
): void {
  if (workspaceId) {
    patchOneNoteViewMemory(workspaceId, {
      selectedNotebookId: ref.notebookId,
      selectedSectionId: ref.sectionId,
      selectedPageId: ref.pageId,
    });
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(ONENOTE_FOCUS_PAGE_EVENT, {
        detail: {
          workspaceId,
          notebookId: ref.notebookId,
          sectionId: ref.sectionId,
          pageId: ref.pageId,
        },
      })
    );
  }
}
