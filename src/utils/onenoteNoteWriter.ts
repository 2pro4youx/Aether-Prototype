import { ChatAttachment, NoteBlock, NotebookSource, OneNoteNotebook, OneNotePage } from '../types';
import { parseMarkdownToNoteBlocks, stripRichTextMarkup } from './onenoteRichText';
import { getWorkspaceViewMemory, OneNoteReadScope, patchOneNoteViewMemory } from './workspaceViewMemory';
import { generateGeminiImage } from './geminiClient';
import {
  detectDocumentKind,
  extractSourceDocumentVisuals,
  renderPdfPageToDataUrl,
} from './documentParser';
import { getMultipleSourceBinaries } from './localFileStore';

export interface SavedOneNotePageRef {
  notebookId: string;
  sectionId: string;
  pageId: string;
  notebookName: string;
  sectionName: string;
  pageTitle: string;
  blockCount: number;
  action?: 'created' | 'appended' | 'updated';
}

export interface ParsedOneNoteSpec {
  title: string;
  sectionName?: string;
  notebookName?: string;
  markdown: string;
  sourceHint?: string;
  includeSourceBanner?: boolean;
  mode?: 'create' | 'append' | 'update';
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

export const ONENOTE_AUTO_GENERATION_PROTOCOL = `[Aether-Note Live Note-Generation & Targeted Page Editing Capability]:
You are directly connected to the user's Aether-Note Canvas (Notebooks > Sections > Pages).
The user explicitly asked you to create, write, append, draw, edit, rewrite, or update content in their Aether-Note notes.
- STRICT LIVE DIRECTORY RULE: ONLY the notebooks, sections, and pages listed in the [AUTHORITATIVE LIVE AETHER-NOTE DIRECTORY] below currently exist. Match exact page/section/notebook titles from that directory. NEVER invent or reference deleted pages/sections from earlier chat turns.
- CHOOSE THE EXACT RIGHT OPERATION TAG FOR THE USER'S REQUEST:
  1. **CREATE A NEW PAGE (AND NEW SECTION WHEN NEEDED)** (whenever the user asks to create/make/add/start notes or a new page, even while another page is open, OR when synthesizing multiple modules/documents/topics into clean organized sections & pages):
     [[SAVE_ONENOTE: Concise Page Title | Exact Existing or New Section Name | Exact Existing Notebook Name]]
     ...pure structured Markdown and/or visual blocks for the page (NO greetings or follow-up questions)...
     [[/SAVE_ONENOTE]]
     - **MULTI-SECTION / MULTI-PAGE RULE**: If creating a new Section is helpful (e.g. a new Module, Unit, or Document Topic), simply write the new Section Name in the middle slot—Aether-Note will automatically create that Section and place the Pages inside it. You may emit MULTIPLE [[SAVE_ONENOTE:...]] tags in forward order (Topic 1 -> Topic 2 -> Topic 3) to populate one or more Sections and Pages cleanly in one turn.
  2. **EDIT / UPDATE / REWRITE AN EXISTING PAGE** (whenever the user asks to edit, rewrite, fix, reorganize, polish, expand, shorten, or replace content on an existing page or the [CURRENTLY OPEN PAGE]):
     Write the complete, updated page content inside [[UPDATE_ONENOTE: ...]], preserving existing sections/details the user did not ask to delete while seamlessly applying all requested edits:
     [[UPDATE_ONENOTE: Exact Existing Page Title | Exact Existing Section Name | Exact Existing Notebook Name]]
     ...full updated Markdown and/or visual blocks for the page (NO greetings or follow-up questions)...
     [[/UPDATE_ONENOTE]]
  3. **APPEND TO AN EXISTING PAGE** (whenever the user says "annote", "add this to this page", "append to <Page Name>", or asks to add new material onto the end of an existing page without replacing what is already there):
     [[APPEND_ONENOTE: Exact Existing Page Title | Exact Existing Section Name | Exact Existing Notebook Name]]
     ...pure structured Markdown and/or visual blocks to append (NO greetings or follow-up questions)...
     [[/APPEND_ONENOTE]]
- NOTEBOOKLM-GRADE DEPTH & RICH VISUAL BLOCKS: Inside any note tag above, write cleanly structured Markdown notes (## / ### / #### headings, bullet lists, numbered steps, Markdown tables, fenced code blocks, LaTeX math $...$ / $$...$$, callout quotes > ..., and *** dividers) AND you can directly insert native Aether-Note visual blocks whenever helpful:
  1. **Native Image Block (from uploaded source, chat attachment, or AI-generated)**: Put one of these exact directives on its own line inside the note tag:
     - To embed an EXACT uploaded workspace source image or document image (PNG/JPG/WebP/PPTX/DOCX): [[NOTE_IMAGE: SOURCE_IMAGE: exact source title or filename | Optional short caption]]
     - To embed an EXACT page/diagram from an uploaded PDF source: [[NOTE_IMAGE: PDF_PAGE: exact PDF source title | page number (e.g. 2) | Optional short caption]]
     - To embed an image attached in the chat: [[NOTE_IMAGE: ATTACHED_IMAGE | Optional short caption]] (or [[NOTE_IMAGE: ATTACHED_IMAGE: filename | Optional short caption]])
     - ONLY to generate a brand-new AI illustration (NOT for existing source images): [[NOTE_IMAGE: detailed visual prompt describing the exact educational illustration, chart, photo, or diagram to generate | Optional short caption | Optional aspect ratio like 16:9 or 1:1]]
     - STRICT IMAGE URL RULE: NEVER invent, guess, or fabricate https:// image URLs (only embed an https:// URL if returned verbatim by live web image search in this turn), and NEVER write local paths like /assets/... or image.png. Always use SOURCE_IMAGE / PDF_PAGE / ATTACHED_IMAGE for user/workspace source visuals.
  2. **Native Interactive Diagram Block** (editable flowcharts, system architectures, concept maps, state machines): Use a fenced \`\`\`aether-diagram block with valid JSON:
     \`\`\`aether-diagram
     {"title":"Diagram Title","nodes":[{"id":"n1","label":"Step 1","shape":"rounded","color":"#38bdf8"},{"id":"n2","label":"Decision?","shape":"diamond","color":"#fbbf24"},{"id":"n3","label":"Outcome","shape":"pill","color":"#34d399"}],"edges":[{"from":"n1","to":"n2","label":"next"},{"from":"n2","to":"n3","label":"yes"}]}
     \`\`\`
     Supported shapes: "rect", "rounded", "diamond", "ellipse", "pill". Coordinates are auto-laid out cleanly if omitted.
  3. **Native Interactive Drawing / Sketch Block** (editable vector shapes, axes, arrows, geometry, freehand strokes, and labels on the drawing canvas): Use a fenced \`\`\`aether-drawing block with valid JSON:
     \`\`\`aether-drawing
     {"title":"Sketch Title","template":"dots","height":380,"shapes":[{"kind":"rect","x1":240,"y1":140,"x2":380,"y2":220,"color":"#38bdf8","size":2.5},{"kind":"arrow","x1":310,"y1":140,"x2":310,"y2":60,"color":"#34d399","size":2.5}],"texts":[{"x":325,"y":85,"text":"Label","color":"#34d399","fontSize":15}],"strokes":[]}
     \`\`\`
     Supported shape kinds: "line", "arrow", "rect", "ellipse", "triangle". Templates: "blank", "dots", "grid", "ruled", "cornell". Optional strokes: [{"pen":"fountain","color":"#38bdf8","size":3,"points":[{"x":100,"y":100},{"x":180,"y":120}]}].
- ZERO CONVERSATIONAL FILLER INSIDE TAGS (CRITICAL): Inside [[SAVE_ONENOTE:...]], [[APPEND_ONENOTE:...]], or [[UPDATE_ONENOTE:...]], write PURE study note Markdown / visual blocks ONLY. NEVER include greetings ("I have updated..."), confirmations, or follow-up questions inside the note tag. Put your brief 1-sentence chat confirmation OUTSIDE the closing tag.
- ALWAYS CLOSE YOUR TAGS: Every opening tag MUST be closed with its exact matching closing tag.`;

export const ONENOTE_PROPOSAL_PROTOCOL = `[Aether-Note Live Awareness & Read-Only Mode for This Turn]:
You are connected to the user's Aether-Note Canvas (Notebooks > Sections > Pages), and the user did NOT ask to write or modify notes in this message.
- FULL PAGE AWARENESS: You know EVERY notebook, section, and page in the [AUTHORITATIVE LIVE AETHER-NOTE DIRECTORY] below, and you can read the full verbatim text of every page provided in [Active Knowledge Sources for Grounding]. If asked about any page or topic in their notes, answer thoroughly and cite exact Notebook / Section / Page titles.
- STRICT NO-WRITE RULE: Do NOT output [[SAVE_ONENOTE:...]], [[APPEND_ONENOTE:...]], or [[UPDATE_ONENOTE:...]] tags in this reply, and NEVER claim that you created, saved, updated, or appended anything to Aether-Note.
- STRICT LIVE DIRECTORY RULE: ONLY mention notebooks, sections, and pages that actually exist in the [AUTHORITATIVE LIVE AETHER-NOTE DIRECTORY] below.
- Answer the user's question directly, thoroughly, and cleanly according to their selected Response Length setting.`;

const CLOSED_ONENOTE_RE =
  /(?:```[^\n]*\n)?\[\[\s*(SAVE_ONENOTE|APPEND_ONENOTE|UPDATE_ONENOTE)\s*:\s*([^\]]+?)\s*\]\]([\s\S]*?)\[\[\s*\/\s*(?:SAVE_ONENOTE|APPEND_ONENOTE|UPDATE_ONENOTE)\s*\]\](?:\n```)?/gi;

const UNCLOSED_ONENOTE_RE =
  /(?:```[^\n]*\n)?\[\[\s*(SAVE_ONENOTE|APPEND_ONENOTE|UPDATE_ONENOTE)\s*:\s*([^\]]+?)\s*\]\]([\s\S]*?)(?=(?:\[\[\s*(?:SAVE_ONENOTE|APPEND_ONENOTE|UPDATE_ONENOTE)\s*:)|$)/gi;

const STRAY_ONENOTE_TAG_RE =
  /`?\[\[\s*\/?\s*(?:SAVE_ONENOTE|APPEND_ONENOTE|UPDATE_ONENOTE)(?:\s*:[^\]]*)?\s*\]\]`?/gi;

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
      /^#{1,6}\s|^[-*+]\s|^\d+[.)]\s|^>\s|^\|.+\||^```|^\$\$|^---+$|^\*\*\*+$|^!\[|^\[\[\s*(?:NOTE_IMAGE|SEND_IMAGE)\s*:/i.test(first);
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
      /^#{1,6}\s|^[-*+]\s|^\d+[.)]\s|^>\s|^\|.+\||^```|^\$\$|^---+$|^\*\*\*+$|^!\[|^\[\[\s*(?:NOTE_IMAGE|SEND_IMAGE)\s*:/i.test(last);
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

  const hasDirective = /\[\[\s*(?:SAVE_ONENOTE|APPEND_ONENOTE|UPDATE_ONENOTE)\s*:/i.test(rawReply);
  if (!hasDirective) {
    return {
      cleanedText: rawReply.replace(STRAY_ONENOTE_TAG_RE, '').trim(),
      notes: [],
    };
  }

  const notes: ParsedOneNoteSpec[] = [];
  let working = rawReply;

  const parseMode = (tagType: string): 'create' | 'append' | 'update' => {
    const upper = tagType.toUpperCase();
    if (upper === 'UPDATE_ONENOTE') return 'update';
    if (upper === 'APPEND_ONENOTE') return 'append';
    return 'create';
  };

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
    const notebookName = parts[2] || undefined;

    notes.push({
      title,
      sectionName,
      notebookName,
      markdown: cleanedBody,
      mode: parseMode(tagType),
    });
  }
  working = working.replace(CLOSED_ONENOTE_RE, '\n');

  // Pass 2: Recover any unclosed [[SAVE_ONENOTE:...]], [[APPEND_ONENOTE:...]], or [[UPDATE_ONENOTE:...]] directives
  if (/\[\[\s*(?:SAVE_ONENOTE|APPEND_ONENOTE|UPDATE_ONENOTE)\s*:/i.test(working)) {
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
      const notebookName = parts[2] || undefined;

      notes.push({
        title,
        sectionName,
        notebookName,
        markdown: cleanedBody,
        mode: parseMode(tagType),
      });
    }
    working = working.replace(UNCLOSED_ONENOTE_RE, '\n');
  }

  const cleanedText = working
    .replace(STRAY_ONENOTE_TAG_RE, '')
    .replace(/`?\[\[\s*NOTE_IMAGE\s*:[^\]]*\]\]`?/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanedText, notes };
}

const NOTE_IMAGE_TAG_RE = /`?\[\[\s*(?:NOTE_IMAGE|SEND_IMAGE)\s*:\s*([^\]]+?)\s*\]\]`?/gi;
const VALID_NOTE_ASPECT_RATIOS = new Set(['1:1', '3:4', '4:3', '9:16', '16:9']);

const FORBIDDEN_IMAGE_URL_RE =
  /^(?:\/?assets\/aistudio\/|\/?assets\/|\/?image\.png$|\/?favicon\.(?:png|ico)$|\/?app-icon\.jpg$|\/?apple-touch-icon\.png$|\.{1,2}\/)/i;

const HALLUCINATED_IMAGE_HOST_RE =
  /^https?:\/\/(?:(?:www\.)?example\.(?:com|org|net)|(?:via\.)?placeholder\.com|placehold\.it|dummyimage\.com|your-?domain\.com)\b/i;

interface VisualCandidate {
  id: string;
  name: string;
  dataUrl: string;
  mimeType: string;
  origin: 'chat' | 'source' | 'generated';
}

interface VisualDocCandidate {
  id: string;
  title: string;
  dataUrl: string;
  mimeType?: string;
  kind: 'pdf' | 'pptx' | 'docx';
  origin: 'chat' | 'source';
}

function normalizeImageNameKey(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\.[^.\s]{1,5}$/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function scoreNameMatch(query: string, candidateName: string): number {
  const qRaw = (query || '').toLowerCase().trim();
  const cRaw = (candidateName || '').toLowerCase().trim();
  if (!qRaw || !cRaw) return 0;
  if (qRaw === cRaw) return 100;

  const qNorm = normalizeImageNameKey(qRaw);
  const cNorm = normalizeImageNameKey(cRaw);
  if (!qNorm || !cNorm) return 0;
  if (qNorm === cNorm) return 95;
  if (cNorm.includes(qNorm) && qNorm.length >= 3) return 80;
  if (qNorm.includes(cNorm) && cNorm.length >= 3) return 75;

  const qTokens = qNorm.split(/\s+/).filter((t) => t.length >= 2);
  const cTokens = new Set(cNorm.split(/\s+/).filter((t) => t.length >= 2));
  if (qTokens.length === 0 || cTokens.size === 0) return 0;
  let hits = 0;
  for (const t of qTokens) {
    if (cTokens.has(t)) hits++;
  }
  return hits > 0 ? Math.round((hits / Math.max(qTokens.length, cTokens.size)) * 65) : 0;
}

function parseRequestedPageNumbers(text: string): number[] {
  if (!text) return [];
  const nums: number[] = [];
  const re = /\b(?:page|pg|p\.?|slide)\s*#?\s*(\d{1,3})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const n = parseInt(m[1], 10);
    if (Number.isFinite(n) && n >= 1 && n <= 500 && !nums.includes(n)) {
      nums.push(n);
    }
  }
  return nums;
}

/**
 * Builds an authoritative manifest of real chat-attached images and workspace visual sources
 * (images, PDFs, PPTX, DOCX) so AI agents reference exact source visuals via SOURCE_IMAGE / PDF_PAGE
 * instead of guessing URLs or leaking local app assets.
 */
export function buildAvailableSourceImagesPrompt(
  attachments?: ChatAttachment[],
  workspaceSources?: NotebookSource[]
): string {
  const lines: string[] = [];
  let idx = 1;
  const seenNames = new Set<string>();

  for (const att of attachments || []) {
    if (!att.dataUrl) continue;
    const key = `att:${att.name.toLowerCase()}`;
    if (seenNames.has(key)) continue;
    const kind = detectDocumentKind(att.name, att.type, att.dataUrl, att.isImage);
    if (kind === 'image' && att.dataUrl.startsWith('data:image/')) {
      seenNames.add(key);
      lines.push(
        `  ${idx++}. [Chat Attachment Image] "${att.name}" -> embed with: [[NOTE_IMAGE: ATTACHED_IMAGE: ${att.name} | Short caption]]`
      );
    } else if (kind === 'pdf') {
      seenNames.add(key);
      lines.push(
        `  ${idx++}. [Chat Attachment PDF] "${att.name}" -> embed any page visually with: [[NOTE_IMAGE: PDF_PAGE: ${att.name} | <page number> | Short caption]]`
      );
    } else if (kind === 'pptx' || kind === 'docx') {
      seenNames.add(key);
      lines.push(
        `  ${idx++}. [Chat Attachment ${kind.toUpperCase()}] "${att.name}" -> embed embedded visuals with: [[NOTE_IMAGE: SOURCE_IMAGE: ${att.name} | Short caption]]`
      );
    }
  }

  for (const src of workspaceSources || []) {
    if (src.isExpired) continue;
    const key = `src:${src.title.toLowerCase()}`;
    if (seenNames.has(key)) continue;
    const kind = detectDocumentKind(src.title, src.mimeType, src.dataUrl, src.isImage);
    if (kind === 'image' && (src.dataUrl?.startsWith('data:image/') || src.isImage || src.mimeType?.startsWith('image/'))) {
      seenNames.add(key);
      lines.push(
        `  ${idx++}. [Workspace Source Image] "${src.title}" -> embed with: [[NOTE_IMAGE: SOURCE_IMAGE: ${src.title} | Short caption]]`
      );
    } else if (kind === 'pdf' && (src.dataUrl || src.type === 'pdf')) {
      seenNames.add(key);
      lines.push(
        `  ${idx++}. [Workspace Source PDF] "${src.title}" -> embed any page/figure visually with: [[NOTE_IMAGE: PDF_PAGE: ${src.title} | <page number> | Short caption]]`
      );
    } else if ((kind === 'pptx' || kind === 'docx') && src.dataUrl) {
      seenNames.add(key);
      lines.push(
        `  ${idx++}. [Workspace Source ${kind.toUpperCase()}] "${src.title}" -> embed embedded figures with: [[NOTE_IMAGE: SOURCE_IMAGE: ${src.title} | Short caption]]`
      );
    }
  }

  if (lines.length === 0) return '';

  return (
    `\n[AVAILABLE REAL VISUALS FROM ATTACHMENTS & WORKSPACE SOURCES]:\n` +
    `When the user asks to append, add, or embed an image/figure/diagram from their sources or attachments into Aether-Note, you MUST use one of these exact directives (NEVER invent https:// URLs or local paths like /assets/... or image.png):\n` +
    `${lines.join('\n')}\n`
  );
}

/**
 * Resolves any `[[NOTE_IMAGE: ...]]` (or `[[SEND_IMAGE:...]]`) directives inside extracted Aether-Note specs
 * into real Markdown image blocks (`![Caption](data:image/...)`) using exact workspace source images,
 * chat attachments, rendered PDF pages, PPTX/DOCX embedded images, or Gemini image generation.
 * Also strips any forbidden local app asset paths (/assets/aistudio/..., image.png) or placeholder URLs.
 */
export async function resolveOneNoteVisualDirectives(
  specs: ParsedOneNoteSpec[],
  options?: {
    referenceAttachments?: ChatAttachment[];
    generatedAttachments?: ChatAttachment[];
    workspaceSources?: NotebookSource[];
    userPrompt?: string;
  }
): Promise<ParsedOneNoteSpec[]> {
  if (!specs || specs.length === 0) return specs;

  const directImages: VisualCandidate[] = [];
  const docVisualSources: VisualDocCandidate[] = [];
  const seenDataUrls = new Set<string>();

  const pushDirectImage = (cand: VisualCandidate) => {
    if (!cand.dataUrl || !cand.dataUrl.startsWith('data:image/')) return;
    if (seenDataUrls.has(cand.dataUrl)) return;
    seenDataUrls.add(cand.dataUrl);
    directImages.push(cand);
  };

  for (const a of options?.referenceAttachments || []) {
    if (!a.dataUrl) continue;
    const kind = detectDocumentKind(a.name, a.type, a.dataUrl, a.isImage);
    if (kind === 'image' && a.dataUrl.startsWith('data:image/')) {
      pushDirectImage({
        id: a.id,
        name: a.name,
        dataUrl: a.dataUrl,
        mimeType: a.type || 'image/png',
        origin: 'chat',
      });
    } else if (kind === 'pdf' || kind === 'pptx' || kind === 'docx') {
      docVisualSources.push({
        id: a.id,
        title: a.name,
        dataUrl: a.dataUrl,
        mimeType: a.type,
        kind,
        origin: 'chat',
      });
    }
  }

  // Add workspace sources (prioritizing selected sources first, then other non-expired sources)
  // Hydrate any missing dataUrl from IndexedDB (localFileStore) so reloaded/synced workspaces still resolve real source visuals!
  const rawOrderedWorkspaceSources = [
    ...(options?.workspaceSources || []).filter((s) => !s.isExpired && s.selected !== false),
    ...(options?.workspaceSources || []).filter((s) => !s.isExpired && s.selected === false),
  ];
  const missingBinaryIds = rawOrderedWorkspaceSources
    .filter((s) => !s.dataUrl && s.id)
    .map((s) => s.id);
  const hydratedBinaries =
    missingBinaryIds.length > 0 ? await getMultipleSourceBinaries(missingBinaryIds) : new Map<string, string>();
  const orderedWorkspaceSources = rawOrderedWorkspaceSources.map((s) =>
    s.dataUrl ? s : { ...s, dataUrl: hydratedBinaries.get(s.id) }
  );

  for (const s of orderedWorkspaceSources) {
    if (!s.dataUrl) continue;
    const kind = detectDocumentKind(s.title, s.mimeType, s.dataUrl, s.isImage);
    if (kind === 'image' && s.dataUrl.startsWith('data:image/')) {
      pushDirectImage({
        id: s.id,
        name: s.title,
        dataUrl: s.dataUrl,
        mimeType: s.mimeType || 'image/png',
        origin: 'source',
      });
    } else if (kind === 'pdf' || kind === 'pptx' || kind === 'docx') {
      if (!docVisualSources.some((d) => d.title.toLowerCase() === s.title.toLowerCase())) {
        docVisualSources.push({
          id: s.id,
          title: s.title,
          dataUrl: s.dataUrl,
          mimeType: s.mimeType,
          kind,
          origin: 'source',
        });
      }
    }
  }

  const genImages: VisualCandidate[] = [];
  for (const a of options?.generatedAttachments || []) {
    if (a.isImage && a.dataUrl && a.dataUrl.startsWith('data:image/')) {
      genImages.push({
        id: a.id,
        name: a.name,
        dataUrl: a.dataUrl,
        mimeType: a.type || 'image/png',
        origin: 'generated',
      });
    }
  }

  const findBestDirectImage = (queryHint?: string, preferOrigin?: 'chat' | 'source'): VisualCandidate | null => {
    if (directImages.length === 0) return null;
    const pool =
      preferOrigin && directImages.some((img) => img.origin === preferOrigin)
        ? directImages.filter((img) => img.origin === preferOrigin)
        : directImages;

    if (queryHint) {
      const idxMatch = queryHint.match(/^(?:image|img|source|attachment)?[\s_#-]*(\d{1,2})$/i);
      if (idxMatch) {
        const oneBased = parseInt(idxMatch[1], 10);
        if (oneBased >= 1 && oneBased <= directImages.length) {
          return directImages[oneBased - 1];
        }
      }

      let best: VisualCandidate | null = null;
      let bestScore = 0;
      for (const img of directImages) {
        const s = scoreNameMatch(queryHint, img.name);
        if (s > bestScore) {
          bestScore = s;
          best = img;
        }
      }
      if (best && bestScore >= 25) return best;
    }

    if (options?.userPrompt && pool.length > 1) {
      let best: VisualCandidate | null = null;
      let bestScore = 0;
      for (const img of pool) {
        const s = scoreNameMatch(options.userPrompt, img.name);
        if (s > bestScore) {
          bestScore = s;
          best = img;
        }
      }
      if (best && bestScore >= 25) return best;
    }

    return pool[0] || directImages[0] || null;
  };

  const findBestDocSource = (
    queryHint?: string,
    onlyKind?: 'pdf' | 'pptx' | 'docx'
  ): VisualDocCandidate | null => {
    const pool = onlyKind ? docVisualSources.filter((d) => d.kind === onlyKind) : docVisualSources;
    if (pool.length === 0) return null;

    if (queryHint) {
      let best: VisualDocCandidate | null = null;
      let bestScore = 0;
      for (const doc of pool) {
        const s = scoreNameMatch(queryHint, doc.title);
        if (s > bestScore) {
          bestScore = s;
          best = doc;
        }
      }
      if (best && bestScore >= 20) return best;
    }

    if (options?.userPrompt && pool.length > 1) {
      let best: VisualDocCandidate | null = null;
      let bestScore = 0;
      for (const doc of pool) {
        const s = scoreNameMatch(options.userPrompt, doc.title);
        if (s > bestScore) {
          bestScore = s;
          best = doc;
        }
      }
      if (best && bestScore >= 20) return best;
    }

    return pool[0] || null;
  };

  const userPromptText = options?.userPrompt || '';
  const isAnnotePrompt = detectAnnoteKeywordIntent(userPromptText);
  const promptWantsImage =
    !isAnnotePrompt &&
    Boolean(
      userPromptText &&
        /\b(image|images|picture|pictures|photo|photos|figure|figures|diagram|diagrams|illustration|artwork|visual|visuals|poster|infographic|graphic|screenshot|chart|slide)\b/i.test(
          userPromptText
        )
    );
  const promptExplicitlyRefersToSource = Boolean(
    userPromptText &&
      /\b(source|sources|uploaded|attached|attachment|pdf|document|file|slide|slides|from\s+(?:the|my|this|that)\s+(?:pdf|doc|file|source|paper|deck|image|photo|picture))\b/i.test(
        userPromptText
      )
  );
  const promptAsksToEditImage = Boolean(
    userPromptText &&
      /\b(edit|modify|restyle|annotate|redraw|recreate|transform|based\s+on\s+(?:this|the)\s+image|using\s+(?:this|the)\s+image)\b/i.test(
        userPromptText
      )
  );

  const resolvedSpecs: ParsedOneNoteSpec[] = [];

  for (const spec of specs) {
    let md = spec.markdown || '';

    // When invoked via `annote`, notes alone are enough — never embed or append the source/attached image
    if (isAnnotePrompt) {
      md = md
        .replace(NOTE_IMAGE_TAG_RE, '')
        .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      resolvedSpecs.push({
        ...spec,
        markdown: md,
      });
      continue;
    }

    // 0. Sanitize existing Markdown images:
    //    - If AI wrote a relative filename matching a real source/attachment, swap in the real dataUrl!
    //    - Strip any forbidden local app asset path (/assets/aistudio/..., image.png) or placeholder URL.
    md = md.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (full, alt: string, rawUrl: string) => {
      const url = (rawUrl || '').trim();
      if (url.startsWith('data:image/')) return full;
      if (FORBIDDEN_IMAGE_URL_RE.test(url) || HALLUCINATED_IMAGE_HOST_RE.test(url)) {
        return '';
      }
      if (!/^https?:\/\//i.test(url)) {
        // Relative filename like ![Diagram](circuit.png) -> resolve from real source/chat images if it matches
        const matched = findBestDirectImage(url) || findBestDirectImage(alt);
        if (matched) {
          const cleanAlt = (alt || matched.name.replace(/\.[^.]+$/, '')).replace(/[\[\]()]/g, '').trim() || 'Visual';
          return `![${cleanAlt}](${matched.dataUrl})`;
        }
        return '';
      }
      return full;
    });

    const matches = Array.from(md.matchAll(NOTE_IMAGE_TAG_RE));

    if (matches.length > 0) {
      let cursor = 0;
      let rebuilt = '';
      const usedDataUrlsInSpec = new Set<string>();

      for (const m of matches.slice(0, 6)) {
        const full = m[0];
        const idx = m.index ?? 0;
        rebuilt += md.slice(cursor, idx);
        cursor = idx + full.length;

        const parts = (m[1] || '')
          .split('|')
          .map((p) => p.trim())
          .filter(Boolean);
        const rawPrompt = parts[0] || '';
        const maybeSecond = parts[1] || '';
        const maybeThird = parts[2] || '';

        let caption = '';
        let aspectRatio: '1:1' | '3:4' | '4:3' | '9:16' | '16:9' = '16:9';

        if (maybeThird && VALID_NOTE_ASPECT_RATIOS.has(maybeThird)) {
          caption = maybeSecond;
          aspectRatio = maybeThird as '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
        } else if (maybeSecond && VALID_NOTE_ASPECT_RATIOS.has(maybeSecond)) {
          aspectRatio = maybeSecond as '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
        } else {
          caption = maybeSecond;
        }

        // Case A: Explicit PDF page render directive: [[NOTE_IMAGE: PDF_PAGE: <title> | <pageNum> | <caption?>]]
        const pdfPageMatch = rawPrompt.match(/^PDF_PAGE(?:\s*:\s*(.*))?$/i);
        if (pdfPageMatch) {
          const pdfQuery = (pdfPageMatch[1] || '').trim();
          const secondIsPage = /^\s*(?:page\s*)?(\d{1,3})\s*$/i.exec(maybeSecond);
          const inlinePages = parseRequestedPageNumbers(`${pdfQuery} ${maybeSecond} ${userPromptText}`);
          const pageNum = secondIsPage
            ? parseInt(secondIsPage[1], 10)
            : inlinePages[0] || 1;
          const resolvedCaption = (
            (secondIsPage ? maybeThird : maybeSecond) ||
            `${pdfQuery || 'PDF Source'} — Page ${pageNum}`
          )
            .replace(/[\[\]()]/g, '')
            .trim();

          const pdfDoc = findBestDocSource(pdfQuery, 'pdf');
          if (pdfDoc) {
            const rendered = await renderPdfPageToDataUrl(pdfDoc.dataUrl, pageNum);
            if (rendered) {
              usedDataUrlsInSpec.add(rendered);
              rebuilt += `\n![${resolvedCaption || `${pdfDoc.title} — Page ${pageNum}`}](${rendered})\n`;
            }
          }
          continue;
        }

        // Case B: Explicit SOURCE_IMAGE / ATTACHED_IMAGE / USER_IMAGE / UPLOADED_IMAGE directive (with optional ": <name>")
        const sourceImgMatch = rawPrompt.match(
          /^(SOURCE_IMAGE|ATTACHED_IMAGE|USER_IMAGE|UPLOADED_IMAGE)(?:\s*:\s*(.*))?$/i
        );
        if (sourceImgMatch) {
          const directiveKind = sourceImgMatch[1].toUpperCase();
          const targetHint = (sourceImgMatch[2] || '').trim();
          const preferOrigin = directiveKind === 'SOURCE_IMAGE' ? 'source' : 'chat';

          // 1. Try matching a direct image (workspace image source or chat image attachment)
          let picked = findBestDirectImage(targetHint || caption, preferOrigin);
          if (!picked && !targetHint) {
            picked = genImages[0] || null;
          }

          // If targetHint specifically names a PDF/PPTX/DOCX source and direct image didn't strongly match it, extract from doc!
          const directScore = picked && targetHint ? scoreNameMatch(targetHint, picked.name) : 0;
          if (!picked || (targetHint && directScore < 35 && docVisualSources.length > 0)) {
            const matchedDoc = findBestDocSource(targetHint || caption);
            if (matchedDoc && (!picked || scoreNameMatch(targetHint || caption, matchedDoc.title) > directScore)) {
              const requestedPages = parseRequestedPageNumbers(`${targetHint} ${caption} ${userPromptText}`);
              const visuals = await extractSourceDocumentVisuals(
                {
                  id: matchedDoc.id,
                  title: matchedDoc.title,
                  dataUrl: matchedDoc.dataUrl,
                  mimeType: matchedDoc.mimeType,
                },
                {
                  maxImages: 2,
                  pdfPages: requestedPages.length > 0 ? requestedPages : [1],
                }
              );
              if (visuals.length > 0) {
                for (const vis of visuals) {
                  if (usedDataUrlsInSpec.has(vis.dataUrl)) continue;
                  usedDataUrlsInSpec.add(vis.dataUrl);
                  const cap = (caption || vis.name).replace(/[\[\]()]/g, '').trim() || 'Source Visual';
                  rebuilt += `\n![${cap}](${vis.dataUrl})\n`;
                }
                continue;
              }
            }
          }

          if (picked?.dataUrl) {
            usedDataUrlsInSpec.add(picked.dataUrl);
            const cap = (caption || picked.name.replace(/\.[^.]+$/, ''))
              .replace(/[\[\]()]/g, '')
              .trim() || 'Source Visual';
            rebuilt += `\n![${cap}](${picked.dataUrl})\n`;
          }
          continue;
        }

        // Case C: Raw prompt directly matches an actual uploaded image/source filename
        const exactFileMatch = findBestDirectImage(rawPrompt);
        if (exactFileMatch && scoreNameMatch(rawPrompt, exactFileMatch.name) >= 65) {
          usedDataUrlsInSpec.add(exactFileMatch.dataUrl);
          const cap = (caption || exactFileMatch.name.replace(/\.[^.]+$/, ''))
            .replace(/[\[\]()]/g, '')
            .trim() || 'Source Visual';
          rebuilt += `\n![${cap}](${exactFileMatch.dataUrl})\n`;
          continue;
        }

        // If user explicitly asked for an image FROM their source and the model emitted a descriptive prompt
        // while we DO have a matching direct source image (and user didn't ask to generate/draw a new one),
        // prefer the genuine source image rather than fabricating a replacement!
        const userAskedToGenerateNew = /\b(generate|create|draw|design|render|make\s+(?:a\s+)?new)\b/i.test(
          userPromptText
        );
        if (promptExplicitlyRefersToSource && !userAskedToGenerateNew) {
          const unusedSourceImg =
            directImages.find((img) => !usedDataUrlsInSpec.has(img.dataUrl)) || null;
          if (unusedSourceImg) {
            usedDataUrlsInSpec.add(unusedSourceImg.dataUrl);
            const cap = (caption || unusedSourceImg.name.replace(/\.[^.]+$/, ''))
              .replace(/[\[\]()]/g, '')
              .trim() || 'Source Visual';
            rebuilt += `\n![${cap}](${unusedSourceImg.dataUrl})\n`;
            continue;
          }
        }

        if (!rawPrompt) continue;

        const safeCaption = (caption || rawPrompt.slice(0, 72) || 'Generated Visual')
          .replace(/[\[\]()]/g, '')
          .trim();

        // Case D: Genuine AI image generation — only pass referenceImages if the user asked to edit/base on an attached image
        const chatRefImages = promptAsksToEditImage
          ? directImages
              .filter((img) => img.origin === 'chat')
              .slice(0, 2)
              .map((img) => ({
                dataUrl: img.dataUrl,
                mimeType: img.mimeType,
              }))
          : undefined;

        try {
          const gen = await generateGeminiImage({
            prompt: rawPrompt,
            aspectRatio,
            referenceImages: chatRefImages && chatRefImages.length > 0 ? chatRefImages : undefined,
          });
          if (gen.dataUrl) {
            rebuilt += `\n![${safeCaption}](${gen.dataUrl})\n`;
          }
        } catch {
          // If image generation fails, gracefully skip the directive without leaking raw tag
        }
      }
      rebuilt += md.slice(cursor);
      md = rebuilt.replace(NOTE_IMAGE_TAG_RE, '').trim();
    }

    // If the user explicitly asked to add an image to notes AND no real image is embedded yet,
    // seamlessly append the matching generated / chat-attached / workspace-source visual.
    const alreadyHasImage = /!\[[^\]]*\]\((?:data:image\/|https?:\/\/)/i.test(md);
    if (!alreadyHasImage && promptWantsImage) {
      const candidateImages: VisualCandidate[] = [];
      if (genImages.length > 0 && !promptExplicitlyRefersToSource) {
        candidateImages.push(...genImages.slice(0, 3));
      } else if (directImages.length > 0) {
        const bestMatch = findBestDirectImage(userPromptText);
        if (bestMatch) {
          candidateImages.push(bestMatch);
          // If prompt is plural ("images", "figures", "photos"), include up to 3 direct images
          if (/\b(images|pictures|photos|figures|diagrams|visuals|all)\b/i.test(userPromptText)) {
            for (const img of directImages) {
              if (candidateImages.length >= 3) break;
              if (!candidateImages.some((c) => c.dataUrl === img.dataUrl)) {
                candidateImages.push(img);
              }
            }
          }
        }
      } else if (docVisualSources.length > 0 && promptExplicitlyRefersToSource) {
        const bestDoc = findBestDocSource(userPromptText);
        if (bestDoc) {
          const requestedPages = parseRequestedPageNumbers(userPromptText);
          const extracted = await extractSourceDocumentVisuals(
            {
              id: bestDoc.id,
              title: bestDoc.title,
              dataUrl: bestDoc.dataUrl,
              mimeType: bestDoc.mimeType,
            },
            {
              maxImages: /\b(images|figures|diagrams|pages|slides|all)\b/i.test(userPromptText) ? 3 : 1,
              pdfPages: requestedPages.length > 0 ? requestedPages : [1],
            }
          );
          for (const vis of extracted) {
            candidateImages.push({
              id: vis.id,
              name: vis.name,
              dataUrl: vis.dataUrl,
              mimeType: vis.mimeType,
              origin: 'source',
            });
          }
        }
      }

      if (candidateImages.length > 0) {
        const imageLines = candidateImages
          .slice(0, 3)
          .map((img) => {
            const cap = img.name.replace(/\.[^.]+$/, '').replace(/[\[\]()]/g, '').trim() || 'Visual';
            return `![${cap}](${img.dataUrl})`;
          })
          .join('\n\n');
        md = md ? `${md}\n\n${imageLines}` : imageLines;
      }
    }

    resolvedSpecs.push({
      ...spec,
      markdown: md,
    });
  }

  return resolvedSpecs;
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

function matchesTitleInPrompt(qNorm: string, titleNorm: string): boolean {
  if (!titleNorm || !qNorm) return false;
  if (titleNorm.length >= 3) {
    return qNorm.includes(titleNorm);
  }
  if (titleNorm.length === 2) {
    const escaped = titleNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'i').test(qNorm);
  }
  return false;
}

function getPageQuickSummary(page: OneNotePage): { words: number; preview: string } {
  const blocks = Array.isArray(page.blocks) ? page.blocks : [];
  let words = 0;
  let preview = '';
  for (const b of blocks) {
    const raw = stripRichTextMarkup(b.content || '').trim();
    if (raw) {
      words += raw.split(/\s+/).filter(Boolean).length;
      if (!preview) preview = raw.slice(0, 72);
    }
    if (Array.isArray(b.bulletItems)) {
      for (const it of b.bulletItems) {
        const t = stripRichTextMarkup(it?.text || '').trim();
        if (t) {
          words += t.split(/\s+/).filter(Boolean).length;
          if (!preview) preview = t.slice(0, 72);
        }
      }
    }
    if (Array.isArray(b.numberedItems)) {
      for (const it of b.numberedItems) {
        const t = stripRichTextMarkup(it?.text || '').trim();
        if (t) {
          words += t.split(/\s+/).filter(Boolean).length;
          if (!preview) preview = t.slice(0, 72);
        }
      }
    }
    if (Array.isArray(b.todoItems)) {
      for (const it of b.todoItems) {
        const t = stripRichTextMarkup(it?.text || '').trim();
        if (t) {
          words += t.split(/\s+/).filter(Boolean).length;
          if (!preview) preview = t.slice(0, 72);
        }
      }
    }
    if (Array.isArray(b.tableRows) && b.tableRows.length > 0) {
      words += b.tableRows.reduce(
        (sum, r) => sum + (Array.isArray(r) ? r.join(' ').split(/\s+/).filter(Boolean).length : 0),
        0
      );
      if (!preview && Array.isArray(b.tableHeaders) && b.tableHeaders.length > 0) {
        preview = `Table: ${b.tableHeaders.filter(Boolean).slice(0, 4).join(', ')}`.slice(0, 72);
      }
    }
  }
  return { words, preview: preview.replace(/\s+/g, ' ').trim() };
}

/**
 * Builds an authoritative live directory prompt listing ALL notebooks, sections, and pages
 * that currently exist in `notebooks` (including empty pages and quick word/topic summaries),
 * clearly marking the active notebook/section/page on screen.
 */
export function buildLiveOneNoteDirectoryPrompt(
  notebooks: OneNoteNotebook[],
  workspaceId?: string
): string {
  const activeMem = getWorkspaceViewMemory(workspaceId)?.oneNote;
  const activeNbId = activeMem?.selectedNotebookId;
  const activeSecId = activeMem?.selectedSectionId;
  const activePageId = activeMem?.selectedPageId;

  const lines: string[] = [];
  let pageCount = 0;
  let activeSummary = '';

  for (const nb of notebooks || []) {
    const isNbActive = nb.id === activeNbId;
    const nbTitle = (nb.title || 'Untitled Notebook').trim();
    lines.push(`Notebook "${nbTitle}"${isNbActive ? ' [ACTIVE NOTEBOOK]' : ''}:`);
    for (const sec of nb.sections || []) {
      const isSecActive = sec.id === activeSecId;
      const pages = sec.pages || [];
      if (pages.length === 0) {
        lines.push(`  - Section "${sec.title}"${isSecActive ? ' [ACTIVE SECTION]' : ''} (0 pages)`);
        continue;
      }
      const pageEntries: string[] = [];
      for (const p of pages) {
        if (pageCount >= 300) break;
        const isPageActive = p.id === activePageId;
        if (isPageActive) {
          activeSummary = `Notebook "${nbTitle}" > Section "${sec.title}" > Page "${p.title}"`;
        }
        const meta = getPageQuickSummary(p);
        const detail =
          meta.words > 0
            ? `${meta.words}w${meta.preview ? ` · "${meta.preview}"` : ''}`
            : 'empty';
        pageEntries.push(
          `"${p.title}"${isPageActive ? ' [CURRENTLY OPEN PAGE]' : ''} (${detail})`
        );
        pageCount += 1;
      }
      lines.push(
        `  - Section "${sec.title}"${isSecActive ? ' [ACTIVE SECTION]' : ''}: ${pageEntries.join('; ')}`
      );
    }
  }

  if (lines.length === 0) {
    return `\n[AUTHORITATIVE LIVE AETHER-NOTE DIRECTORY]: Currently empty (no notebooks, sections, or pages exist yet). Ignore any deleted page/section names mentioned in earlier chat turns.`;
  }

  return `\n[AUTHORITATIVE LIVE AETHER-NOTE DIRECTORY — ONLY these notebooks, sections, and pages currently exist!]:\n${lines.join('\n')}${
    activeSummary ? `\nCurrently Open on User's Screen: ${activeSummary}.` : ''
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
 * Detects the dedicated `annote` keyword (e.g., "annote", "/annote", "annote this",
 * "annote image", "please annote") used across all agents (Eclipse, Aether Studio, Gemini)
 * to extract an attached image's or attached context's content and append it straight to the
 * currently open Aether-Note page.
 */
export function detectAnnoteKeywordIntent(userQuery: string): boolean {
  const q = (userQuery || '').trim();
  if (!q) return false;
  if (/^(?:what|how|why)\s+(?:is|does)\s+["'`]?annote["'`]?\s*(?:mean|do)?\??$/i.test(q)) {
    return false;
  }
  return /(?:^|[\s/([{"'`])annote\b/i.test(q);
}

/**
 * Builds a high-priority protocol block when the user invokes the `annote` keyword,
 * locking the write target onto the currently open Aether-Note page and instructing
 * the agent to transcribe/extract attached image or context content cleanly.
 */
export function buildAnnoteProtocolPrompt(
  notebooks: OneNoteNotebook[],
  workspaceId?: string,
  options?: {
    hasImages?: boolean;
    hasFiles?: boolean;
    hasReplyContext?: boolean;
    hasGroundedSources?: boolean;
  }
): string {
  const activeCtx = getActiveOneNoteContext(workspaceId);
  let activeNb: OneNoteNotebook | undefined;
  let activeSec: OneNoteNotebook['sections'][number] | undefined;
  let activePage: OneNotePage | undefined;

  if (activeCtx?.pageId) {
    for (const nb of notebooks || []) {
      for (const sec of nb.sections || []) {
        const pg = sec.pages.find((p) => p.id === activeCtx.pageId);
        if (pg) {
          activeNb = nb;
          activeSec = sec;
          activePage = pg;
          break;
        }
      }
      if (activePage) break;
    }
  }
  if (!activePage && notebooks && notebooks.length > 0) {
    activeNb = (activeCtx?.notebookId && notebooks.find((n) => n.id === activeCtx.notebookId)) || notebooks[0];
    activeSec = (activeCtx?.sectionId && activeNb?.sections?.find((s) => s.id === activeCtx.sectionId)) || activeNb?.sections?.[0];
    activePage = activeSec?.pages?.[0];
  }

  const targetDirective = activePage && activeSec && activeNb
    ? `[[APPEND_ONENOTE: ${activePage.title} | ${activeSec.title} | ${activeNb.title}]]`
    : `[[SAVE_ONENOTE: Annotated Notes | AI Generated Notes | Aether Studio Notes]]`;

  const sourceHintLines: string[] = [];
  if (options?.hasImages) {
    sourceHintLines.push(
      `- IMAGE DATA EXTRACTION (NOTES ONLY — DO NOT APPEND THE IMAGE): An image is attached. Carefully read and transcribe ALL meaningful content from the image(s) — headings, handwritten/printed text, bullet points, numbered steps, definitions, equations/formulas (using clean LaTeX $...$ / $$...$$), tables (Markdown tables), code snippets, labeled diagram details, and key points — into clean, well-structured Aether-Note Markdown blocks. Do NOT skip details or summarize away formulas/labels. NEVER embed, attach, or append the raw image itself (do NOT emit [[NOTE_IMAGE: ...]], [[SEND_IMAGE: ...]], or ![...](...) image tags) — structured notes alone are enough.`
    );
  }
  if (options?.hasFiles || options?.hasGroundedSources || options?.hasReplyContext) {
    sourceHintLines.push(
      `- ATTACHED CONTEXT EXTRACTION: Extract and structure the content from the attached document/file, replied-to message, or active context into clean, well-organized Aether-Note Markdown blocks (headings, bullets, formulas, tables, key takeaways).`
    );
  }
  if (sourceHintLines.length === 0) {
    sourceHintLines.push(
      `- CONTEXT EXTRACTION: Extract the relevant content from the user's message, attached media, or immediately preceding conversation context into clean, well-structured Aether-Note Markdown blocks.`
    );
  }

  return (
    `\n[ANNOTE KEYWORD ACTIVATED — DIRECT APPEND TO CURRENTLY OPEN PAGE]:\n` +
    `The user invoked the \`annote\` command keyword. Execute immediately with ZERO questions or confirmations:\n` +
    `1. MANDATORY TARGET: Append the extracted content directly to the currently open Aether-Note page using:\n` +
    `   ${targetDirective}\n` +
    `   ...pure structured Aether-Note Markdown blocks ONLY...\n` +
    `   ${activePage ? '[[/APPEND_ONENOTE]]' : '[[/SAVE_ONENOTE]]'}\n` +
    `   NEVER create a separate page unless the user explicitly requested a new page, and NEVER ask which page to write to.\n` +
    `2. NOTES ONLY (NEVER APPEND IMAGES): Extract ONLY clean Markdown notes (text, headings, lists, formulas, tables, code). Do NOT append or embed the source/attached image itself inside the note tag.\n` +
    `${sourceHintLines.join('\n')}\n` +
    `3. CLEAN OUTPUT: Put ZERO greetings, filler, or follow-up questions inside the note tag. Outside the closing tag, reply with only a brief 1-sentence confirmation.\n`
  );
}

/**
 * Detects whether the user explicitly prompted the AI to create/make/generate/add/append/save
 * content to their notes, a section, or a specific page in Aether-Note.
 */
export function detectExplicitMakeNotesIntent(
  userQuery: string,
  notebooks?: OneNoteNotebook[]
): boolean {
  const q = (userQuery || '').trim();
  if (!q) return false;

  // Dedicated `annote` keyword works across all agents to immediately add image/context content to the current open page
  if (detectAnnoteKeywordIntent(q)) return true;

  const hasWriteVerb =
    /\b(make|create|write|generate|prepare|draft|compile|take|save|put|add|append|insert|export|send|sync|push|copy|move|record|log|update|edit|rewrite|modify|fix|replace|reorganize|revise|reformat|polish|expand|shorten|restructure|rename|place|paste|drop|draw|sketch|diagram|illustrate|attach|embed|convert|turn|organize)\b/i.test(
      q
    );

  // Reject pure read/lookup questions about existing notes (e.g., "what is in my notes?", "explain from my notes")
  if (
    /^(?:what|where|when|why|how|can you explain|explain|check|read|find|search|look up|tell me|show me|quote|summarize)\b[^.!?\n]{0,100}\b(?:in|from|of)\s+(?:my\s+)?(?:notes?|aether[\s-]?note|onenote)\b/i.test(
      q
    ) &&
    !/\b(add|append|save|put|insert|write|create|make|export|send|sync|update|edit|rewrite|modify|fix|replace|revise|polish|reorganize|place|paste|draw|sketch|diagram|illustrate|attach|embed|convert|turn|organize)\b/i.test(
      q
    )
  ) {
    return false;
  }

  if (!hasWriteVerb) return false;

  // 0. Short bare commands like "add to notes", "edit notes", "save to notes", "create a new page"
  if (
    /^(?:please\s+)?(?:can\s+you\s+)?(?:add|append|save|put|insert|push|copy|send|move|place|paste|attach|embed|write|drop)(?:\s+(?:this|it|that|them|above|the\s+above))?\s+(?:to|into|onto|in|on)\s+(?:the\s+|my\s+|this\s+|current\s+|active\s+)?(?:notes?|note\s*page|aether[\s-]?note|onenote|page)\b/i.test(
      q
    )
  ) {
    return true;
  }

  // 0b. Explicit create new note page / section or convert/edit existing note commands
  if (
    /\b(?:create|make|add|start|open|build|generate|write|organize)\s+(?:a\s+|an\s+|multiple\s+|new\s+)?(?:new|fresh|separate|blank|another)?\s*(?:sections?\s+and\s+(?:note\s+)?pages?|(?:note\s+)?pages?\s+and\s+sections?|(?:note\s+)?pages?|sections?)\b/i.test(
      q
    ) ||
    /\b(?:convert|turn|transform|synthesize|organize)\b[\s\S]{0,140}\b(?:into|to|as)\s+(?:structured\s+|detailed\s+)?(?:study\s+|module\s+)?notes?\b/i.test(
      q
    ) ||
    /\b(?:edit|rewrite|modify|revise|reorganize|restructure|reformat|polish|fix|replace|update)\b[\s\S]{0,120}\b(?:notes?|note\s*page|aether[\s-]?note|onenote|page|section)\b/i.test(
      q
    )
  ) {
    return true;
  }

  // 1. Direct write verbs targeting notes / Aether-Note / OneNote / page / section
  if (
    /\b(make|create|write|generate|prepare|draft|compile|take|save|put|add|append|insert|export|send|sync|push|update|edit|rewrite|modify|revise|polish|fix|replace|place|paste|draw|sketch|diagram|illustrate|attach|embed|convert|turn|organize)\b[\s\S]{0,160}\b(?:study\s*notes?|revision\s*notes?|lecture\s*notes?|module\s*notes?|summary\s*notes?|cheat\s*sheet|note\s*page|aether[\s-]?note|onenote|my\s+notes?|into\s+notes?|to\s+notes?)\b/i.test(
      q
    )
  ) {
    return true;
  }

  // 2. Explicit "make/create/write/generate/take ... notes"
  if (
    /\b(make|create|write|generate|prepare|draft|take|add|build)\s+(?:me\s+)?(?:detailed\s+|short\s+|concise\s+|structured\s+|comprehensive\s+|complete\s+|some\s+|new\s+)?notes?\b/i.test(
      q
    )
  ) {
    return true;
  }

  // 3. Destination commands with optional section/page name in between:
  //    e.g., "add this to this page", "put it on my Kinematics page", "save this to module 1 notes", "draw a diagram in notes"
  if (
    /\b(save|put|add|append|insert|write|push|send|sync|copy|move|export|record|log|update|edit|rewrite|modify|revise|polish|fix|replace|place|paste|draw|sketch|diagram|illustrate|attach|embed)\b[\s\S]{0,160}\b(?:(?:into|to|onto|in|on)\s+(?:the\s+|my\s+|this\s+|current\s+|active\s+)?(?:[a-z0-9_\-]+\s+){0,6}(?:notes?|page|section|notebook|aether[\s-]?note|onenote)|(?:this|current|active)\s+(?:note\s+)?(?:page|section|notebook))\b/i.test(
      q
    )
  ) {
    return true;
  }

  // 4. Explicit "append/add/save/put/insert/write/update/edit ... to/into/on [Existing Notebook, Section, or Page Title]"
  if (
    notebooks &&
    notebooks.length > 0 &&
    /\b(save|put|add|append|insert|write|push|update|edit|rewrite|modify|revise|polish|fix|replace|place|paste|create|make)\b[\s\S]{0,160}\b(?:into|to|onto|in|on|under|for|about)?\b/i.test(
      q
    )
  ) {
    const qNorm = normalizeLookup(q, false);
    for (const nb of notebooks) {
      const nbNorm = normalizeLookup(nb.title, false);
      if (nbNorm.length >= 3 && matchesTitleInPrompt(qNorm, nbNorm)) {
        return true;
      }
      for (const sec of nb.sections || []) {
        const secNorm = normalizeLookup(sec.title, false);
        const secCore = normalizeLookup(sec.title, true);
        if (matchesTitleInPrompt(qNorm, secNorm) || (secCore.length >= 3 && matchesTitleInPrompt(qNorm, secCore))) {
          return true;
        }
        for (const page of sec.pages || []) {
          const pageNorm = normalizeLookup(page.title, false);
          const pageCore = normalizeLookup(page.title, true);
          if (matchesTitleInPrompt(qNorm, pageNorm) || (pageCore.length >= 3 && matchesTitleInPrompt(qNorm, pageCore))) {
            return true;
          }
        }
      }
    }
  }

  return false;
}

/**
 * Infers the intended target (mode + notebook/section/page) directly from the user's prompt
 * and live Aether-Note tree. Used both to enrich AI directives and as a smart fallback
 * when the AI forgets to wrap its reply in tags or slightly mangles a page title.
 */
export function inferTargetFromUserPrompt(
  userPrompt: string,
  notebooks: OneNoteNotebook[],
  activeContext?: ActiveOneNoteContext,
  options?: { scope?: OneNoteReadScope }
): {
  mode: 'create' | 'append' | 'update';
  notebookName?: string;
  sectionName?: string;
  pageTitle?: string;
  targetNotebookId?: string;
  targetSectionId?: string;
  targetPageId?: string;
  explicitPageMatched?: boolean;
} {
  const q = (userPrompt || '').trim();
  const qNorm = normalizeLookup(q, false);
  const isAnnote = detectAnnoteKeywordIntent(q);
  const explicitCreateNewPage =
    /\b(?:create|make|add|start|open|build|generate|write)\s+(?:a\s+|an\s+)?(?:new|fresh|separate|blank|another)\s+(?:note\s+)?page\b/i.test(
      q
    ) ||
    /^(?:please\s+)?(?:can\s+you\s+)?(?:create|make|start|open)\s+(?:a\s+)?(?:note\s+)?page\b/i.test(q);
  const explicitUpdateVerb =
    !explicitCreateNewPage &&
    !isAnnote &&
    /\b(?:edit|rewrite|modify|revise|reorganize|restructure|reformat|polish|fix|replace)\b/i.test(q);
  const wantsUpdateVerb =
    explicitUpdateVerb ||
    (!explicitCreateNewPage &&
      !isAnnote &&
      /\bupdate\b[\s\S]{0,80}\b(?:the\s+|my\s+|this\s+|existing\s+|current\s+)?(?:note|notes|page)\b/i.test(q));
  const wantsAppendVerb =
    !explicitCreateNewPage &&
    !wantsUpdateVerb &&
    (isAnnote ||
      /\b(append|add|save|put|insert|place|attach|include|write|paste|drop|draw|sketch|diagram|illustrate|embed)\b[\s\S]{0,160}\b(?:to|into|onto|in|under|on|here|this\s+page|current\s+page|active\s+page)\b/i.test(
        q
      ));

  // Helper to resolve currently active page (with safe fallback to first notebook/section/page)
  const resolveActivePage = () => {
    if (activeContext?.pageId) {
      for (const nb of notebooks) {
        for (const sec of nb.sections || []) {
          const pg = sec.pages.find((p) => p.id === activeContext.pageId);
          if (pg) return { nb, sec, pg };
        }
      }
    }
    const nb = (activeContext?.notebookId && notebooks.find((n) => n.id === activeContext.notebookId)) || notebooks[0];
    const sec = (activeContext?.sectionId && nb?.sections?.find((s) => s.id === activeContext.sectionId)) || nb?.sections?.[0];
    const pg = sec?.pages?.[0];
    if (nb && sec && pg) return { nb, sec, pg };
    return null;
  };

  // Dedicated `annote` keyword: ALWAYS append straight to the currently open page
  // unless the user explicitly requested a brand-new page or explicitly wrote a destination ("annote to/into/onto <Other Page>")
  const annoteHasExplicitDestination =
    isAnnote &&
    /\bannote\b[\s\S]{0,80}\b(?:to|into|onto)\s+(?!this\b|current\b|active\b|open\b|my\s+notes?\b|notes?\b)[a-z0-9]/i.test(
      q
    );
  if (isAnnote && !explicitCreateNewPage && !annoteHasExplicitDestination) {
    const active = resolveActivePage();
    if (active) {
      return {
        mode: 'append',
        notebookName: active.nb.title,
        sectionName: active.sec.title,
        pageTitle: active.pg.title,
        targetNotebookId: active.nb.id,
        targetSectionId: active.sec.id,
        targetPageId: active.pg.id,
        explicitPageMatched: true,
      };
    }
  }

  // Check if user explicitly mentions "this page" / "current page" / "active page" / "add this here"
  const mentionsCurrentPage =
    /\b(?:this|current|active|open)\s+(?:note\s+)?(?:page|note)\b/i.test(q) ||
    /\b(?:add|put|append|write|insert|save|paste)\s+(?:this|it|that)\s+here\b/i.test(q);
  if (mentionsCurrentPage && !explicitCreateNewPage) {
    const active = resolveActivePage();
    if (active) {
      return {
        mode: wantsUpdateVerb ? 'update' : 'append',
        notebookName: active.nb.title,
        sectionName: active.sec.title,
        pageTitle: active.pg.title,
        targetNotebookId: active.nb.id,
        targetSectionId: active.sec.id,
        targetPageId: active.pg.id,
        explicitPageMatched: true,
      };
    }
  }

  // Score matches against existing live notebooks, sections & pages
  let bestNbMatch: { nb: OneNoteNotebook; len: number } | null = null;
  let bestSecMatch: { nb: OneNoteNotebook; sec: OneNoteNotebook['sections'][number]; len: number } | null = null;
  let bestPageMatch: {
    nb: OneNoteNotebook;
    sec: OneNoteNotebook['sections'][number];
    page: OneNotePage;
    score: number;
  } | null = null;

  const qTokens = new Set(qNorm.split(/\s+/).filter((t) => t.length >= 3));

  for (const nb of notebooks) {
    const nbFull = normalizeLookup(nb.title, false);
    const nbCore = normalizeLookup(nb.title, true);
    const isNbMatched =
      (nbFull.length >= 3 && matchesTitleInPrompt(qNorm, nbFull)) ||
      (nbCore.length >= 3 && matchesTitleInPrompt(qNorm, nbCore));
    if (isNbMatched) {
      const len = Math.max(nbFull.length, nbCore.length);
      if (!bestNbMatch || len > bestNbMatch.len) {
        bestNbMatch = { nb, len };
      }
    }

    for (const sec of nb.sections || []) {
      const secFull = normalizeLookup(sec.title, false);
      const secCore = normalizeLookup(sec.title, true);
      const isSecMatched =
        matchesTitleInPrompt(qNorm, secFull) ||
        (secCore.length >= 3 && matchesTitleInPrompt(qNorm, secCore));
      if (isSecMatched) {
        const len = (matchesTitleInPrompt(qNorm, secFull) ? secFull.length : secCore.length) + (isNbMatched ? 8 : 0);
        if (!bestSecMatch || len > bestSecMatch.len) {
          bestSecMatch = { nb, sec, len };
        }
      }

      for (const page of sec.pages || []) {
        const pageFull = normalizeLookup(page.title, false);
        const pageCore = normalizeLookup(page.title, true);
        let score = 0;

        if (matchesTitleInPrompt(qNorm, pageFull)) {
          score = 100 + pageFull.length;
        } else if (pageCore.length >= 3 && matchesTitleInPrompt(qNorm, pageCore)) {
          score = 80 + pageCore.length;
        } else if (pageCore.length >= 5) {
          // Token-overlap fuzzy match for multi-word page titles (e.g. "quantum mechanics" vs "the quantum mechanics notes")
          const pTokens = pageCore.split(/\s+/).filter((t) => t.length >= 3);
          if (pTokens.length >= 2) {
            const hits = pTokens.filter((t) => qTokens.has(t)).length;
            if (hits / pTokens.length >= 0.65) {
              score = 50 + hits * 10;
            }
          }
        }

        if (score > 0) {
          if (isSecMatched) score += 15;
          if (isNbMatched) score += 10;
          if (activeContext?.pageId && page.id === activeContext.pageId) score += 4;
          if (!bestPageMatch || score > bestPageMatch.score) {
            bestPageMatch = { nb, sec, page, score };
          }
        }
      }
    }
  }

  // If user named an existing page and used an edit/update or append verb -> target that exact page!
  if (bestPageMatch && (wantsUpdateVerb || wantsAppendVerb) && !explicitCreateNewPage) {
    return {
      mode: wantsUpdateVerb ? 'update' : 'append',
      notebookName: bestPageMatch.nb.title,
      sectionName: bestPageMatch.sec.title,
      pageTitle: bestPageMatch.page.title,
      targetNotebookId: bestPageMatch.nb.id,
      targetSectionId: bestPageMatch.sec.id,
      targetPageId: bestPageMatch.page.id,
      explicitPageMatched: true,
    };
  }

  // If user named an existing section (e.g. "save ___ to module 1 notes" or "create a new page in module 1")
  if (bestSecMatch) {
    if (!explicitCreateNewPage && (wantsUpdateVerb || wantsAppendVerb) && bestSecMatch.sec.pages.length > 0) {
      const activeInSec = activeContext?.pageId
        ? bestSecMatch.sec.pages.find((p) => p.id === activeContext.pageId)
        : undefined;
      const chosenPage = activeInSec || bestSecMatch.sec.pages[0];
      return {
        mode: wantsUpdateVerb ? 'update' : 'append',
        notebookName: bestSecMatch.nb.title,
        sectionName: bestSecMatch.sec.title,
        pageTitle: chosenPage.title,
        targetNotebookId: bestSecMatch.nb.id,
        targetSectionId: bestSecMatch.sec.id,
        targetPageId: chosenPage.id,
      };
    }
    return {
      mode: 'create',
      notebookName: bestSecMatch.nb.title,
      sectionName: bestSecMatch.sec.title,
      targetNotebookId: bestSecMatch.nb.id,
      targetSectionId: bestSecMatch.sec.id,
    };
  }

  // If user named an existing notebook (e.g. "add this to Physics notebook" or "new page in Physics")
  if (bestNbMatch) {
    const activeSecInNb = activeContext?.sectionId
      ? bestNbMatch.nb.sections.find((s) => s.id === activeContext.sectionId)
      : undefined;
    const chosenSec = activeSecInNb || bestNbMatch.nb.sections[0];
    if (!explicitCreateNewPage && (wantsUpdateVerb || wantsAppendVerb) && chosenSec && chosenSec.pages.length > 0) {
      const activePageInSec = activeContext?.pageId
        ? chosenSec.pages.find((p) => p.id === activeContext.pageId)
        : undefined;
      const chosenPage = activePageInSec || chosenSec.pages[0];
      return {
        mode: wantsUpdateVerb ? 'update' : 'append',
        notebookName: bestNbMatch.nb.title,
        sectionName: chosenSec.title,
        pageTitle: chosenPage.title,
        targetNotebookId: bestNbMatch.nb.id,
        targetSectionId: chosenSec.id,
        targetPageId: chosenPage.id,
      };
    }
    return {
      mode: 'create',
      notebookName: bestNbMatch.nb.title,
      sectionName: chosenSec?.title,
      targetNotebookId: bestNbMatch.nb.id,
      targetSectionId: chosenSec?.id,
    };
  }

  // When explicitly creating a new page without naming a section/notebook, place in active section/notebook
  if (explicitCreateNewPage) {
    const active = resolveActivePage();
    if (active) {
      return {
        mode: 'create',
        notebookName: active.nb.title,
        sectionName: active.sec.title,
        targetNotebookId: active.nb.id,
        targetSectionId: active.sec.id,
      };
    }
    return { mode: 'create' };
  }

  // When scope is limited to the Current Page and user did not ask to create a new page,
  // generic commands like "add to notes" / "edit my notes" target the current active page.
  if (options?.scope === 'current_page') {
    const active = resolveActivePage();
    if (active) {
      return {
        mode: wantsUpdateVerb ? 'update' : 'append',
        notebookName: active.nb.title,
        sectionName: active.sec.title,
        pageTitle: active.pg.title,
        targetNotebookId: active.nb.id,
        targetSectionId: active.sec.id,
        targetPageId: active.pg.id,
        explicitPageMatched: true,
      };
    }
  }

  // If user asked to update/append/save without naming a specific page/section,
  // target the currently active page on screen if one exists
  if (wantsUpdateVerb || wantsAppendVerb) {
    const active = resolveActivePage();
    if (active) {
      return {
        mode: wantsUpdateVerb ? 'update' : 'append',
        notebookName: active.nb.title,
        sectionName: active.sec.title,
        pageTitle: active.pg.title,
        targetNotebookId: active.nb.id,
        targetSectionId: active.sec.id,
        targetPageId: active.pg.id,
      };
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
      content: `**Synthesized by Aether Studio AI** · Sources: ${spec.sourceHint.trim()}`,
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
    scope?: OneNoteReadScope;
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
    ? inferTargetFromUserPrompt(options.userPrompt, notebooks, activeContext, {
        scope: options.scope,
      })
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
            title: 'Aether Studio Notes',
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
  const createdInsertOffsetBySection = new Map<string, number>();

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

  const updateTarget = (
    nbIdx: number,
    secIdx: number,
    pageIdx: number,
    spec: ParsedOneNoteSpec
  ) => {
    const targetNb = nextNotebooks[nbIdx];
    const targetSec = targetNb.sections[secIdx];
    const existingPage = targetSec.pages[pageIdx];
    const nextTitle = (spec.title || '').trim() || existingPage.title;
    const nextBlocks = buildBlocksForNote(spec, nextTitle);
    if (nextBlocks.length === 0) return;

    const updatedPage: OneNotePage = {
      ...existingPage,
      title: existingPage.title,
      updatedAt: 'Just now',
      blocks: nextBlocks,
    };
    targetSec.pages[pageIdx] = updatedPage;
    savedPages.push({
      notebookId: targetNb.id,
      sectionId: targetSec.id,
      pageId: updatedPage.id,
      notebookName: targetNb.title,
      sectionName: targetSec.title,
      pageTitle: updatedPage.title,
      blockCount: nextBlocks.length,
      action: 'updated',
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
    if (spec.targetPageId && spec.mode !== 'create') {
      const loc = findPageById(nextNotebooks, spec.targetPageId);
      if (loc) {
        if (spec.mode === 'update') {
          updateTarget(loc.nbIdx, loc.secIdx, loc.pageIdx, spec);
        } else {
          appendToTarget(loc.nbIdx, loc.secIdx, loc.pageIdx, spec);
        }
        continue;
      }
    }

    const requestedNotebook = (spec.notebookName || '').trim();
    const requestedSection = (spec.sectionName || '').trim();
    const requestedTitle = (spec.title || '').trim();

    // Helper to locate a preferred notebook index when notebookName or targetNotebookId is provided
    const findPreferredNotebookIdx = (): number => {
      if (spec.targetNotebookId) {
        const idx = nextNotebooks.findIndex((nb) => nb.id === spec.targetNotebookId);
        if (idx !== -1) return idx;
      }
      if (requestedNotebook) {
        const reqNorm = normalizeLookup(requestedNotebook, true) || normalizeLookup(requestedNotebook, false);
        const idx = nextNotebooks.findIndex((nb) => {
          const nbFull = normalizeLookup(nb.title, false);
          const nbCore = normalizeLookup(nb.title, true);
          return (
            nb.title.trim().toLowerCase() === requestedNotebook.toLowerCase() ||
            (reqNorm.length > 0 && (nbFull === reqNorm || nbCore === reqNorm))
          );
        });
        if (idx !== -1) return idx;
      }
      if (promptHint?.targetNotebookId) {
        const idx = nextNotebooks.findIndex((nb) => nb.id === promptHint.targetNotebookId);
        if (idx !== -1) return idx;
      }
      if (activeContext?.notebookId) {
        const idx = nextNotebooks.findIndex((nb) => nb.id === activeContext.notebookId);
        if (idx !== -1) return idx;
      }
      return -1;
    };

    const preferredNbIdx = findPreferredNotebookIdx();

    // Determine whether this spec should create, update, or append:
    // Respect explicit `spec.mode === 'update'` or explicit `promptHint.mode === 'create'` (when user asked to create a new page).
    const forceExplicitPromptAppend = Boolean(
      specs.length === 1 &&
        spec.mode !== 'update' &&
        (promptHint?.mode === 'append' || promptHint?.mode === 'update') &&
        promptHint?.explicitPageMatched &&
        promptHint?.targetPageId
    );
    const effectiveMode: 'create' | 'append' | 'update' =
      spec.mode === 'update'
        ? 'update'
        : promptHint?.mode === 'update' && promptHint?.explicitPageMatched
        ? 'update'
        : forceExplicitPromptAppend
        ? 'append'
        : spec.mode || promptHint?.mode || 'create';

    if (effectiveMode === 'append' || effectiveMode === 'update') {
      let resolved: { nbIdx: number; secIdx: number; pageIdx: number; subheading?: string } | null = null;

      // Pass 0a: If the user unambiguously named an existing page ("add this to <Page>" / "edit this page"),
      // resolve straight to that exact page so AI title variations never misroute or duplicate it.
      if (promptHint?.explicitPageMatched && promptHint?.targetPageId) {
        const loc = findPageById(nextNotebooks, promptHint.targetPageId);
        if (loc) {
          resolved = loc;
        }
      }

      // Pass 0b: If preferred notebook + section specified -> match inside that notebook first
      if (!resolved && preferredNbIdx !== -1 && requestedTitle) {
        const nb = nextNotebooks[preferredNbIdx];
        for (let si = 0; si < nb.sections.length && !resolved; si++) {
          const sec = nb.sections[si];
          const secMatches =
            !requestedSection ||
            normalizeLookup(sec.title, false) === normalizeLookup(requestedSection, false) ||
            normalizeLookup(sec.title, true) === normalizeLookup(requestedSection, true);
          if (secMatches) {
            const pi = findMatchingPageInSection(sec, requestedTitle);
            if (pi !== -1) {
              resolved = { nbIdx: preferredNbIdx, secIdx: si, pageIdx: pi };
            }
          }
        }
      }

      // Pass 1: Section specified -> look for requestedTitle page inside that section first
      if (!resolved && requestedSection) {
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
                subheading: !isRealSec && requestedSection && effectiveMode === 'append' ? requestedSection : undefined,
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
              subheading: effectiveMode === 'append' ? requestedSection : undefined,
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
        if (effectiveMode === 'update') {
          updateTarget(resolved.nbIdx, resolved.secIdx, resolved.pageIdx, spec);
        } else {
          appendToTarget(resolved.nbIdx, resolved.secIdx, resolved.pageIdx, spec, resolved.subheading);
        }
        continue;
      }
    }

    // CREATE NEW PAGE PATH
    let targetNbIdx = preferredNbIdx !== -1 ? preferredNbIdx : 0;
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

    // 2. Match requestedSection by exact or normalized name (preferring preferredNbIdx if known)
    if (!matchedSection && requestedSection) {
      if (preferredNbIdx !== -1) {
        const localLoc = findMatchingSection([nextNotebooks[preferredNbIdx]], requestedSection);
        if (localLoc) {
          targetNbIdx = preferredNbIdx;
          targetSecIdx = localLoc.secIdx;
          matchedSection = true;
        }
      }
      if (!matchedSection) {
        const loc = findMatchingSection(nextNotebooks, requestedSection);
        if (loc) {
          targetNbIdx = loc.nbIdx;
          targetSecIdx = loc.secIdx;
          matchedSection = true;
        }
      }
    }

    // 3. If no section explicitly matched yet, check promptHint section or currently active section on screen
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

    // 5. If user/AI requested a genuinely new section name that doesn't exist yet, create it in the target notebook
    if (requestedSection && !matchedSection) {
      const newSecId = `sec-ai-${Date.now()}-${i}`;
      nextNotebooks[targetNbIdx].sections.push({
        id: newSecId,
        title: requestedSection,
        color: '#a78bfa',
        pages: [],
      });
      targetSecIdx = nextNotebooks[targetNbIdx].sections.length - 1;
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
    const insertAt = createdInsertOffsetBySection.get(targetSec.id) || 0;
    targetSec.pages.splice(insertAt, 0, newPage);
    createdInsertOffsetBySection.set(targetSec.id, insertAt + 1);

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
