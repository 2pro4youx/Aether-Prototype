import { NoteBlock, OneNoteNotebook, OneNotePage } from '../types';
import { parseMarkdownToNoteBlocks } from './onenoteRichText';
import { patchOneNoteViewMemory } from './workspaceViewMemory';

export interface SavedOneNotePageRef {
  notebookId: string;
  sectionId: string;
  pageId: string;
  notebookName: string;
  sectionName: string;
  pageTitle: string;
  blockCount: number;
}

export interface ParsedOneNoteSpec {
  title: string;
  sectionName?: string;
  markdown: string;
  sourceHint?: string;
  includeSourceBanner?: boolean;
  mode?: 'create' | 'append';
}

export const ONENOTE_FOCUS_PAGE_EVENT = 'aether-onenote-focus-page';

export const ONENOTE_AUTO_GENERATION_PROTOCOL = `[Aether-Note Live Note-Generation Capability]:
You are directly connected to the user's Aether-Note Canvas window.
Whenever the user asks you to make/create/write/generate/take/save/add notes, study sheets, definitions, or explanations into their notes or Aether-Note (using PDFs, uploaded images, active sources, existing Aether-Note notes, or any query):
- NOTEBOOKLM-GRADE DEPTH & RIGOR (CRITICAL): Produce comprehensive, deeply detailed, textbook- and Google NotebookLM-grade study notes on the requested topic — NEVER produce a shallow 4-6 block stub or vague surface-level bullet list! Exhaustively mine every substantive concept, definition, mechanism, architecture, step-by-step workflow, mathematical formula ($...$ / $$...$$), edge case, comparison, concrete example, numeric data point, and nuance from the active sources/PDFs (and domain knowledge when sources are brief or not attached).
- RICH HIERARCHICAL STRUCTURE: Organize the notes cleanly with multi-level headings (## for major sections, ### for sub-topics, #### for granular sub-points or numbered items), bulleted sub-lists, numbered step sequences, Markdown comparison tables whenever comparing methods/concepts/properties, fenced code blocks when technical, callout quotes (> ...), and *** dividers to separate major units. Aim for thorough, exam-ready, self-contained mastery of the requested topic.
- TOPIC FOCUS RULE: Stay strictly focused on the topic/scope the user requested (do NOT pad with unrelated off-topic chapters or unrequested practice quizzes unless asked). Outside the note tag in your short chat reply (1-2 sentences), summarize what you wrote into Aether-Note and ask if they would like you to add follow-up sections (such as practice questions, worked examples, or deeper derivations).
- To create a NEW Aether-Note page, wrap the complete structured Markdown body in:
  [[SAVE_ONENOTE: Concise Descriptive Page Title | Optional Section Name]]
  ...exhaustive, richly structured Markdown covering the requested topic in full depth...
  [[/SAVE_ONENOTE]]
- To APPEND new blocks onto an EXISTING Aether-Note page (when the user asks to add/append a topic, definition, or explanation to their existing notes or a named page), wrap the Markdown blocks to append in:
  [[APPEND_ONENOTE: Exact Existing Page Title | Optional Section Name]]
  ...deeply detailed, structured Markdown content to append...
  [[/APPEND_ONENOTE]]
- Do NOT output [[SAVE_ONENOTE:...]] or [[APPEND_ONENOTE:...]] unless the user asks to make/create/write/generate/add/append/save something to their notes or Aether-Note.`;

export const ONENOTE_PROPOSAL_PROTOCOL = `[Aether-Note Live Note-Proposal Capability (ASK BEFORE SAVING)]:
You are connected to the user's Aether-Note Canvas window, and the user did NOT explicitly ask to auto-save notes yet.
- CRITICAL PERMISSION RULE: Nothing will be added to Aether-Note without the user's explicit click approval. NEVER claim you have already saved or written notes to Aether-Note.
- Always write your normal chat response OUTSIDE any tags first, strictly honoring the user's selected Response Length mode.
- Whenever your answer covers substantive study material, structured concepts, formulas, code, comparisons, or source synthesis that would genuinely benefit from a clean saved Aether-Note page (skip this for trivial chitchat, greetings, or simple 1-line lookups), ALSO attach a rich, NotebookLM-grade structured study note inside:
  [[SAVE_ONENOTE: Concise Descriptive Page Title | Optional Section Name]]
  ...comprehensive, deeply structured Markdown with ## / ### / #### hierarchy, key definitions, formulas ($...$ / $$...$$), tables, code blocks, callouts (> ...), and *** dividers...
  [[/SAVE_ONENOTE]]
  (Or [[APPEND_ONENOTE: Exact Existing Page Title | Optional Section Name]]...[[/APPEND_ONENOTE]] if it directly expands an existing page.)
- The app will automatically extract that block and present the user with an "Add to Aether-Note?" confirmation card so they can approve or dismiss adding it with one click.`;

const SAVE_ONENOTE_RE = /\[\[(SAVE_ONENOTE|APPEND_ONENOTE):\s*([^\]]+?)\]\]([\s\S]*?)\[\[\/(?:SAVE_ONENOTE|APPEND_ONENOTE)\]\]/gi;

/**
 * Extracts `[[SAVE_ONENOTE: Title | Optional Section]]...[[/SAVE_ONENOTE]]` and
 * `[[APPEND_ONENOTE: Page Title | Optional Section]]...[[/APPEND_ONENOTE]]` directives from an AI reply.
 */
export function extractOneNoteDirectives(rawReply: string): {
  cleanedText: string;
  notes: ParsedOneNoteSpec[];
} {
  if (!rawReply || (!rawReply.includes('[[SAVE_ONENOTE:') && !rawReply.includes('[[APPEND_ONENOTE:'))) {
    return { cleanedText: rawReply, notes: [] };
  }

  const notes: ParsedOneNoteSpec[] = [];
  const matches = [...rawReply.matchAll(SAVE_ONENOTE_RE)];

  for (const match of matches) {
    const tagType = (match[1] || '').toUpperCase();
    const header = (match[2] || '').trim();
    const body = (match[3] || '').trim();
    if (!body) continue;

    const parts = header.split('|').map((p) => p.trim()).filter(Boolean);
    const title = parts[0] || 'AI Study Notes';
    const sectionName = parts[1] || undefined;

    notes.push({
      title,
      sectionName,
      markdown: body,
      mode: tagType === 'APPEND_ONENOTE' ? 'append' : 'create',
    });
  }

  const cleanedText = rawReply.replace(SAVE_ONENOTE_RE, '').trim();
  return { cleanedText, notes };
}

/**
 * Detects whether the user explicitly prompted NotebookLM to create/make/generate/add/save notes.
 * Used as a safety-net fallback if the AI returns structured Markdown notes without the tag.
 */
export function detectExplicitMakeNotesIntent(userQuery: string): boolean {
  const q = (userQuery || '').trim();
  if (!q) return false;

  // Reject pure read/lookup questions about existing notes (e.g., "what is in my notes?", "explain from my notes")
  if (
    /^(?:what|where|when|why|how|can you explain|explain|check|read|find|search|look up|tell me|show me|quote|summarize)\b[^.!?\n]{0,100}\b(?:in|from|of)\s+(?:my\s+)?(?:notes?|aether[\s-]?note|onenote)\b/i.test(
      q
    ) &&
    !/\b(add|append|save|put|insert|write|create|make|export|send|sync|update)\b[^.!?\n]{0,80}\b(?:to|into)\s+(?:my\s+)?(?:notes?|aether[\s-]?note|onenote)\b/i.test(
      q
    )
  ) {
    return false;
  }

  // Match explicit write/create/add/save/append verbs directly targeting notes / Aether-Note / OneNote
  if (
    /\b(make|create|write|generate|prepare|draft|compile|take|save|put|add|append|insert|export|send|sync)\b[^.!?\n]{0,120}\b(study\s*notes?|revision\s*notes?|lecture\s*notes?|summary\s*notes?|cheat\s*sheet|note\s*page|aether[\s-]?note|onenote|my\s+notes?)\b/i.test(
      q
    )
  ) {
    return true;
  }

  // Match explicit "make/create/write/generate/take notes on/about/for/from ..."
  if (
    /\b(make|create|write|generate|prepare|draft|take)\s+(?:me\s+)?(?:detailed\s+|short\s+|concise\s+|structured\s+|comprehensive\s+|complete\s+|some\s+)?notes?\b/i.test(
      q
    )
  ) {
    return true;
  }

  // Match explicit destination commands like "save/add/put/write/append ... into/to onenote / aether-note / my notes"
  if (
    /\b(save|put|add|append|insert|write|push|send|sync|copy|move|export|record|log)\b[^.!?\n]{0,100}\b(?:into|to|onto)\s+(?:my\s+)?(?:notes?|aether[\s-]?note|onenote)\b/i.test(
      q
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Derives a clean, human-readable OneNote page title from Markdown headings, user prompt, or attached filenames.
 */
export function inferNoteTitleFromMarkdownOrPrompt(
  markdown: string,
  userPrompt: string,
  sourceNames: string[] = []
): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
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
      /^(?:please\s+)?(?:can\s+you\s+)?(?:make|create|write|generate|prepare|draft|build|compile|take|give\s+me)\s+(?:me\s+)?(?:detailed\s+|concise\s+|short\s+|structured\s+|comprehensive\s+|complete\s+|some\s+)?(?:study\s+|revision\s+|lecture\s+|aether[\s-]?note\s+|onenote\s+)?notes?\s*(?:on|about|for|from|of)?\s*/i,
      ''
    )
    .replace(/\s*(?:and\s+)?(?:save|put|add|sync|reflect)\s+(?:it|them)?\s*(?:in|into|to)\s+(?:aether[\s-]?note|onenote|my\s+notes?)\.?$/i, '')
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

function buildBlocksForNote(spec: ParsedOneNoteSpec): NoteBlock[] {
  const parsedBlocks = parseMarkdownToNoteBlocks(spec.markdown);
  const blocks: NoteBlock[] = [];

  // Only insert provenance callout if explicitly requested (never inject unrequested banners)
  if (spec.includeSourceBanner && spec.sourceHint && spec.sourceHint.trim()) {
    blocks.push({
      id: `b-src-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'callout',
      content: `**Synthesized by Aether-Notebook AI** · Sources: ${spec.sourceHint.trim()}`,
    });
  }

  // Avoid duplicating the page title if the very first block is an H1 identical to pageTitle
  const normalizedTitle = spec.title.trim().toLowerCase();
  const filteredParsed = parsedBlocks.filter((b, idx) => {
    if (idx === 0 && (b.type === 'h1' || b.type === 'h2')) {
      const cleanHeading = b.content.replace(/\*\*|__|\*|`/g, '').trim().toLowerCase();
      if (cleanHeading === normalizedTitle) return false;
    }
    return true;
  });

  blocks.push(...filteredParsed);

  if (blocks.length === 0) {
    blocks.push({
      id: `b-p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'paragraph',
      content: spec.markdown.trim() || 'Empty note.',
    });
  }

  return blocks;
}

/**
 * Inserts one or more AI-generated OneNote pages into the workspace's `OneNoteNotebook[]` tree
 * and returns the immutably updated notebooks array plus references to each created page.
 */
export function createOneNotePagesFromSpecs(
  notebooks: OneNoteNotebook[],
  specs: ParsedOneNoteSpec[]
): {
  updatedNotebooks: OneNoteNotebook[];
  savedPages: SavedOneNotePageRef[];
} {
  if (!specs || specs.length === 0) {
    return { updatedNotebooks: notebooks, savedPages: [] };
  }

  // Deep-clone notebook/section/page arrays so state updates stay pure and immutable
  let nextNotebooks: OneNoteNotebook[] =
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

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const requestedSection = (spec.sectionName || '').trim().toLowerCase();
    const requestedTitle = spec.title.trim().toLowerCase();

    // If mode is 'append', look for an existing matching OneNote page first and append blocks directly to it
    if (spec.mode === 'append' && requestedTitle) {
      let matchedAppend = false;
      for (let ni = 0; ni < nextNotebooks.length && !matchedAppend; ni++) {
        for (let si = 0; si < nextNotebooks[ni].sections.length && !matchedAppend; si++) {
          const sec = nextNotebooks[ni].sections[si];
          const pi = sec.pages.findIndex(
            (p) => p.title.trim().toLowerCase() === requestedTitle
          );
          if (pi !== -1) {
            const existingPage = sec.pages[pi];
            const appendedBlocks = buildBlocksForNote(spec);
            const updatedPage: OneNotePage = {
              ...existingPage,
              updatedAt: 'Just now',
              blocks: [...existingPage.blocks, ...appendedBlocks],
            };
            sec.pages[pi] = updatedPage;
            savedPages.push({
              notebookId: nextNotebooks[ni].id,
              sectionId: sec.id,
              pageId: updatedPage.id,
              notebookName: nextNotebooks[ni].title,
              sectionName: sec.title,
              pageTitle: updatedPage.title,
              blockCount: appendedBlocks.length,
            });
            matchedAppend = true;
          }
        }
      }
      if (matchedAppend) continue;
    }

    let targetNbIdx = 0;
    let targetSecIdx = 0;
    let matchedSection = false;

    // 1. If a section name was specified, look for a matching section across notebooks
    if (requestedSection) {
      for (let ni = 0; ni < nextNotebooks.length && !matchedSection; ni++) {
        const si = nextNotebooks[ni].sections.findIndex(
          (s) => s.title.trim().toLowerCase() === requestedSection
        );
        if (si !== -1) {
          targetNbIdx = ni;
          targetSecIdx = si;
          matchedSection = true;
        }
      }
    }

    // 2. Ensure target notebook has at least one section
    if (!nextNotebooks[targetNbIdx].sections || nextNotebooks[targetNbIdx].sections.length === 0) {
      nextNotebooks[targetNbIdx] = {
        ...nextNotebooks[targetNbIdx],
        sections: [
          {
            id: `sec-ai-${Date.now()}-${i}`,
            title: spec.sectionName?.trim() || 'AI Generated Notes',
            color: '#38bdf8',
            pages: [],
          },
        ],
      };
      targetSecIdx = 0;
      matchedSection = true;
    }

    // 3. If user requested a specific new section name that didn't exist, create it cleanly inside the primary notebook
    if (requestedSection && !matchedSection) {
      const newSecId = `sec-ai-${Date.now()}-${i}`;
      nextNotebooks[0].sections.push({
        id: newSecId,
        title: spec.sectionName!.trim(),
        color: '#a78bfa',
        pages: [],
      });
      targetNbIdx = 0;
      targetSecIdx = nextNotebooks[0].sections.length - 1;
    }

    const blocks = buildBlocksForNote(spec);
    const pageId = `page-ai-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
    const newPage: OneNotePage = {
      id: pageId,
      title: spec.title.trim() || 'AI Generated Notes',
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
    });
  }

  return { updatedNotebooks: nextNotebooks, savedPages };
}

/**
 * Updates workspace memory AND notifies any mounted OneNoteWorkspace instance to jump immediately
 * to the newly created page.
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
