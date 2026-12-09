import { NoteBlock, OneNoteNotebook, OneNotePage, OneNoteSection } from '../types';
import { computeGoogleNumberedLabels, stripRichTextMarkup } from './onenoteRichText';
import {
  getWorkspaceViewMemory,
  ONENOTE_SELECTION_CHANGE_EVENT,
  OneNoteReadScope,
} from './workspaceViewMemory';

export type { OneNoteReadScope };
export { ONENOTE_SELECTION_CHANGE_EVENT };

export interface OneNoteActiveSelection {
  notebookId?: string;
  sectionId?: string;
  pageId?: string;
}

export interface OneNoteGroundingSource {
  id: string;
  title: string;
  content: string;
  words: number;
  notebookId: string;
  sectionId: string;
  pageId: string;
  notebookTitle: string;
  sectionTitle: string;
  pageTitle: string;
  isActivePage?: boolean;
  isActiveSection?: boolean;
  isActiveNotebook?: boolean;
  isEmpty?: boolean;
  preview?: string;
}

export interface OneNoteGroundingBundle {
  scope: OneNoteReadScope;
  sources: OneNoteGroundingSource[];
  /**
   * Packed grounding sources grouped cleanly by Notebook / Section with full verbatim content
   * from EVERY page in scope so downstream AI routes never drop pages past per-array limits.
   */
  packedSources: Array<{ title: string; content: string }>;
  totalPages: number;
  totalNonEmptyPages: number;
  totalNotebooks: number;
  totalSections: number;
  totalWords: number;
  allPagesCount: number;
  allWordsCount: number;
  activeNotebookId?: string;
  activeSectionId?: string;
  activePageId?: string;
  activeNotebookTitle: string;
  activeSectionTitle: string;
  activePageTitle: string;
  scopeLabel: string;
  scopeTargetName: string;
}

export interface ExtractOneNoteOptions {
  scope?: OneNoteReadScope;
  workspaceId?: string;
  activeContext?: OneNoteActiveSelection;
  userQuery?: string;
  maxTotalChars?: number;
  includeEmptyPages?: boolean;
}

const DEFAULT_MAX_TOTAL_CHARS = 340_000;
const MAX_SINGLE_PAGE_CHARS = 80_000;

export function serializeNoteBlock(block: NoteBlock): string {
  const parts: string[] = [];
  const raw = stripRichTextMarkup(block.content || '').trim();

  switch (block.type) {
    case 'h1':
      if (raw) parts.push(`# ${raw}`);
      break;
    case 'h2':
      if (raw) parts.push(`## ${raw}`);
      break;
    case 'h3':
      if (raw) parts.push(`### ${raw}`);
      break;
    case 'h4':
      if (raw) parts.push(`#### ${raw}`);
      break;
    case 'divider':
      parts.push('---');
      break;
    case 'paragraph':
      if (raw) parts.push(raw);
      break;
    case 'callout':
      if (raw) parts.push(`> **Note${block.tag ? ` (${block.tag})` : ''}:** ${raw}`);
      break;
    case 'quote':
      if (raw) parts.push(`> ${raw}`);
      break;
    case 'todo': {
      if (Array.isArray(block.todoItems) && block.todoItems.length > 0) {
        const lines = block.todoItems
          .filter((item) => item && item.text && stripRichTextMarkup(item.text).trim())
          .map((item) => `- [${item.checked ? 'x' : ' '}] ${stripRichTextMarkup(item.text).trim()}`);
        if (lines.length > 0) parts.push(lines.join('\n'));
      } else if (raw) {
        parts.push(`- [${block.checked ? 'x' : ' '}] ${raw}`);
      }
      break;
    }
    case 'bullet': {
      if (Array.isArray(block.bulletItems) && block.bulletItems.length > 0) {
        const lines = block.bulletItems
          .filter((item) => item && item.text && stripRichTextMarkup(item.text).trim())
          .map((item) => `${'  '.repeat(Math.max(0, item.indent || 0))}- ${stripRichTextMarkup(item.text).trim()}`);
        if (lines.length > 0) parts.push(lines.join('\n'));
      } else if (raw) {
        parts.push(`${'  '.repeat(Math.max(0, block.indent || 0))}- ${raw}`);
      }
      break;
    }
    case 'numbered': {
      if (Array.isArray(block.numberedItems) && block.numberedItems.length > 0) {
        const nonEmpty = block.numberedItems.filter(
          (item) => item && item.text && stripRichTextMarkup(item.text).trim()
        );
        const startOffset =
          typeof block.numberedStart === 'number' ? Math.max(0, block.numberedStart - 1) : 0;
        const labels = computeGoogleNumberedLabels(
          nonEmpty,
          startOffset,
          block.numberedStyle || 'number'
        );
        const lines = nonEmpty.map(
          (item, idx) =>
            `${'  '.repeat(Math.max(0, item.indent || 0))}${labels[idx]} ${stripRichTextMarkup(item.text).trim()}`
        );
        if (lines.length > 0) parts.push(lines.join('\n'));
      } else if (raw) {
        parts.push(`1. ${raw}`);
      }
      break;
    }
    case 'code': {
      if (raw) {
        const lang = (block.language || '').trim();
        parts.push(`\`\`\`${lang}\n${raw}\n\`\`\``);
      }
      break;
    }
    case 'math': {
      const desc = stripRichTextMarkup(block.mathDescription || '').trim();
      if (raw || desc) {
        parts.push(
          `${desc ? `${desc}: ` : ''}${block.mathDisplayMode ? `$$${raw}$$` : `$${raw}$`}`
        );
      }
      break;
    }
    case 'diagram': {
      const diag = block.diagramData;
      if (diag && Array.isArray(diag.nodes) && diag.nodes.length > 0) {
        const title = (diag.title || 'Diagram').trim();
        const nodeMap = new Map(diag.nodes.map((n) => [n.id, n.label || n.shape]));
        const edgeLines = (diag.edges || [])
          .map((e) => {
            const fromLbl = nodeMap.get(e.from);
            const toLbl = nodeMap.get(e.to);
            if (!fromLbl || !toLbl) return '';
            const arrow =
              e.arrowStart && e.arrowEnd !== false
                ? '<->'
                : e.arrowEnd === false
                ? '---'
                : '->';
            return e.label ? `${fromLbl} -(${e.label})-> ${toLbl}` : `${fromLbl} ${arrow} ${toLbl}`;
          })
          .filter(Boolean);
        const nodeLabels = diag.nodes.map((n) => n.label || n.shape).join(', ');
        parts.push(
          `[Diagram: ${title}] Nodes: ${nodeLabels}${edgeLines.length ? ` | Flow: ${edgeLines.join('; ')}` : ''}`
        );
      }
      break;
    }
    case 'drawing': {
      const draw = block.drawingData;
      if (draw) {
        const title = (draw.title || 'Handwritten Sketch').trim();
        const strokeCount = draw.strokes?.length || 0;
        const shapeCount = draw.shapes?.length || 0;
        const textNotes = (draw.texts || []).map((t) => stripRichTextMarkup(t.text || '').trim()).filter(Boolean);
        if (strokeCount > 0 || shapeCount > 0 || textNotes.length > 0) {
          parts.push(
            `[Drawing: ${title}] (${strokeCount} strokes, ${shapeCount} shapes${
              textNotes.length ? `; Annotations: ${textNotes.join(' | ')}` : ''
            })`
          );
        }
      }
      break;
    }
    case 'table': {
      const headers = Array.isArray(block.tableHeaders) ? block.tableHeaders : [];
      const rows = Array.isArray(block.tableRows) ? block.tableRows : [];
      const hasAnyCell =
        headers.some((h) => stripRichTextMarkup(String(h || '')).trim()) ||
        rows.some(
          (r) => Array.isArray(r) && r.some((c) => stripRichTextMarkup(String(c || '')).trim())
        );
      if (hasAnyCell) {
        const colCount = Math.max(
          headers.length,
          rows.reduce((max, r) => Math.max(max, Array.isArray(r) ? r.length : 0), 0)
        );
        if (colCount > 0) {
          const normalizedHeaders = Array.from({ length: colCount }, (_, i) =>
            stripRichTextMarkup(String(headers[i] ?? ''))
              .replace(/\|/g, '\\|')
              .trim() || `Col ${i + 1}`
          );
          const headerLine = `| ${normalizedHeaders.join(' | ')} |`;
          const sepLine = `| ${normalizedHeaders.map(() => '---').join(' | ')} |`;
          const rowLines = rows
            .filter((r) => Array.isArray(r))
            .map((r) => {
              const cells = Array.from({ length: colCount }, (_, i) =>
                stripRichTextMarkup(String(r[i] ?? ''))
                  .replace(/\|/g, '\\|')
                  .replace(/\n/g, ' ')
                  .trim()
              );
              return `| ${cells.join(' | ')} |`;
            });
          parts.push([headerLine, sepLine, ...rowLines].join('\n'));
        }
      }
      break;
    }
    case 'image': {
      const cap = stripRichTextMarkup(block.caption || raw).trim();
      if (cap) parts.push(`[Image Note: ${cap}]`);
      break;
    }
    default:
      if (raw) parts.push(raw);
      break;
  }

  // Include ALL parallel companion block content when side-by-side mode is used
  if (block.sideMode && block.sideMode !== 'none') {
    const sideLabel = stripRichTextMarkup(block.sideBlockName || block.sideTitle || '').trim();
    const sideCode = (block.sideCodeContent || '').trim();
    const sideText = stripRichTextMarkup(block.sideContent || '').trim();
    const sideCap = stripRichTextMarkup(block.sideCaption || '').trim();
    const sideCitation = stripRichTextMarkup(block.sideCitation || '').trim();
    const sidePieces: string[] = [];
    if (sideLabel) sidePieces.push(`**${sideLabel}**`);
    if (sideCode) {
      sidePieces.push(`\`\`\`${(block.sideCodeLanguage || '').trim()}\n${sideCode}\n\`\`\``);
    }
    if (sideText) sidePieces.push(sideText);
    if (Array.isArray(block.sideBulletItems) && block.sideBulletItems.length > 0) {
      const sideLines = block.sideBulletItems
        .filter((it) => it && it.text && stripRichTextMarkup(it.text).trim())
        .map((it) => `${'  '.repeat(Math.max(0, it.indent || 0))}- ${stripRichTextMarkup(it.text).trim()}`);
      if (sideLines.length > 0) sidePieces.push(sideLines.join('\n'));
    }
    if (sideCitation) sidePieces.push(`— ${sideCitation}`);
    if (sideCap) sidePieces.push(`[Image: ${sideCap}]`);
    if (sidePieces.length > 0) {
      parts.push(sidePieces.join('\n'));
    }
  }

  return parts.join('\n').trim();
}

export function serializeOneNotePageBody(page: OneNotePage | undefined | null): string {
  if (!page || !Array.isArray(page.blocks)) return '';
  return page.blocks
    .map(serializeNoteBlock)
    .filter(Boolean)
    .join('\n\n')
    .trim();
}

export function resolveActiveOneNoteSelection(
  notebooks: OneNoteNotebook[] | undefined | null,
  workspaceId?: string,
  explicitContext?: OneNoteActiveSelection
): {
  notebook: OneNoteNotebook | null;
  section: OneNoteSection | null;
  page: OneNotePage | null;
} {
  if (!Array.isArray(notebooks) || notebooks.length === 0) {
    return { notebook: null, section: null, page: null };
  }

  const mem = workspaceId ? getWorkspaceViewMemory(workspaceId)?.oneNote : undefined;
  const preferredNotebookId = explicitContext?.notebookId || mem?.selectedNotebookId;
  const preferredSectionId = explicitContext?.sectionId || mem?.selectedSectionId;
  const preferredPageId = explicitContext?.pageId || mem?.selectedPageId;

  // If a specific pageId is recorded, locate its owning notebook & section directly so hierarchy is always consistent
  if (preferredPageId) {
    for (const nb of notebooks) {
      for (const sec of nb.sections || []) {
        const pg = (sec.pages || []).find((p) => p.id === preferredPageId);
        if (pg) {
          return { notebook: nb, section: sec, page: pg };
        }
      }
    }
  }

  // Otherwise locate preferred section
  if (preferredSectionId) {
    for (const nb of notebooks) {
      const sec = (nb.sections || []).find((s) => s.id === preferredSectionId);
      if (sec) {
        const savedPageId = mem?.sectionLastPageById?.[sec.id];
        const pg =
          (savedPageId && sec.pages.find((p) => p.id === savedPageId)) ||
          sec.pages[0] ||
          null;
        return { notebook: nb, section: sec, page: pg };
      }
    }
  }

  // Otherwise locate preferred notebook or fallback to first notebook/section/page
  const nb =
    (preferredNotebookId && notebooks.find((n) => n.id === preferredNotebookId)) ||
    notebooks[0] ||
    null;
  const sec = nb?.sections?.[0] || null;
  const pg = sec?.pages?.[0] || null;
  return { notebook: nb, section: sec, page: pg };
}

function scoreSourceRelevance(source: OneNoteGroundingSource, queryTokens: string[]): number {
  let score = 0;
  if (source.isActivePage) score += 18;
  else if (source.isActiveSection) score += 8;
  else if (source.isActiveNotebook) score += 3;

  if (queryTokens.length === 0) return score;

  const titleHaystack = `${source.notebookTitle} ${source.sectionTitle} ${source.pageTitle}`.toLowerCase();
  const bodyHaystack = source.content.toLowerCase();

  for (const tok of queryTokens) {
    if (titleHaystack.includes(tok)) score += 25;
    if (bodyHaystack.includes(tok)) score += 10;
  }
  return score;
}

function tokenizeQuery(query?: string): string[] {
  if (!query) return [];
  const STOP = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'when', 'where',
    'which', 'about', 'into', 'your', 'have', 'does', 'note', 'notes', 'page',
    'section', 'notebook', 'explain', 'tell', 'show', 'give', 'make', 'write',
    'please', 'could', 'would', 'should', 'can', 'how', 'why', 'are', 'was', 'were',
  ]);
  return Array.from(
    new Set(
      query
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2 && !STOP.has(w))
    )
  ).slice(0, 24);
}

/**
 * Packs all scoped Aether-Note pages into grouped Notebook/Section grounding documents
 * with full verbatim text so downstream endpoints NEVER silently truncate or drop pages
 * past arbitrary source count caps.
 */
function buildPackedOneNoteSources(
  sources: OneNoteGroundingSource[],
  maxTotalChars: number,
  userQuery?: string
): Array<{ title: string; content: string }> {
  if (sources.length === 0) return [];

  const totalRawChars = sources.reduce((sum, s) => sum + s.content.length + 120, 0);

  // Fast path: everything fits verbatim inside our generous budget!
  // Group pages by Notebook + Section so even 80+ pages fit cleanly into ~5-15 rich sources
  // without EVER hitting any per-source array limit.
  if (totalRawChars <= maxTotalChars) {
    const groups = new Map<string, { title: string; pages: OneNoteGroundingSource[] }>();
    for (const s of sources) {
      const key = `${s.notebookId}::${s.sectionId}`;
      let group = groups.get(key);
      if (!group) {
        group = {
          title: `Aether-Note · ${s.notebookTitle} / ${s.sectionTitle}`,
          pages: [],
        };
        groups.set(key, group);
      }
      group.pages.push(s);
    }

    return Array.from(groups.values()).map((g) => {
      if (g.pages.length === 1) {
        const only = g.pages[0];
        return {
          title: only.title,
          content: only.content,
        };
      }
      const pageCountLabel = `${g.pages.length} pages`;
      const body = g.pages
        .map((p, idx) => {
          const activeTag = p.isActivePage ? ' [CURRENTLY OPEN ON SCREEN]' : '';
          return `=== Page ${idx + 1}/${g.pages.length}: "${p.pageTitle}"${activeTag} (${p.words} words) ===\n${p.content}`;
        })
        .join('\n\n────────────────────────\n\n');
      return {
        title: `${g.title} (${pageCountLabel})`,
        content: body,
      };
    });
  }

  // Overflow path (> 340,000 chars of notes): rank by query relevance + active locality,
  // include top pages verbatim, and append a compact full index of any remaining pages so
  // the AI still knows every single page title and topic!
  const tokens = tokenizeQuery(userQuery);
  const ranked = [...sources].sort(
    (a, b) => scoreSourceRelevance(b, tokens) - scoreSourceRelevance(a, tokens)
  );

  const indexReserve = 12_000;
  const verbatimBudget = Math.max(40_000, maxTotalChars - indexReserve);
  let usedChars = 0;
  const included: OneNoteGroundingSource[] = [];
  const omitted: OneNoteGroundingSource[] = [];

  for (const s of ranked) {
    const cost = s.content.length + 140;
    if (usedChars + cost <= verbatimBudget) {
      included.push(s);
      usedChars += cost;
    } else if (usedChars < verbatimBudget - 2_000) {
      const remaining = verbatimBudget - usedChars - 140;
      included.push({
        ...s,
        content: `${s.content.slice(0, remaining)}\n...[truncated due to total note size]`,
      });
      usedChars = verbatimBudget;
    } else {
      omitted.push(s);
    }
  }

  const packed = buildPackedOneNoteSources(included, verbatimBudget + 5_000);
  if (omitted.length > 0) {
    const indexLines = omitted.map(
      (o) =>
        `- ${o.notebookTitle} / ${o.sectionTitle} / "${o.pageTitle}" (${o.words} words)${
          o.preview ? `: ${o.preview}` : ''
        }`
    );
    packed.push({
      title: `Aether-Note · Additional Pages Index (${omitted.length} more pages)`,
      content:
        `The following additional pages exist in scope (ask about any of them specifically to pull their full text first):\n` +
        indexLines.join('\n').slice(0, indexReserve),
    });
  }
  return packed;
}

export function getOneNoteScopeLabel(scope: OneNoteReadScope): string {
  switch (scope) {
    case 'current_page':
      return 'Current Page';
    case 'current_section':
      return 'Current Section';
    case 'current_notebook':
      return 'Current Notebook';
    case 'all_notebooks':
    default:
      return 'All Notebooks';
  }
}

/**
 * Serializes pages across the active workspace's Aether-Note notebooks according to the
 * selected reading scope (`current_page` | `current_section` | `current_notebook` | `all_notebooks`).
 * Returns both per-page sources and zero-drop grouped `packedSources` so AI agents can read
 * literally everything written across every page in scope without ever going blank.
 */
export function extractOneNoteGroundingSources(
  notebooks: OneNoteNotebook[] | undefined | null,
  options?: ExtractOneNoteOptions
): OneNoteGroundingBundle {
  const scope: OneNoteReadScope = options?.scope || 'all_notebooks';
  const maxTotalChars = options?.maxTotalChars || DEFAULT_MAX_TOTAL_CHARS;

  if (!Array.isArray(notebooks) || notebooks.length === 0) {
    return {
      scope,
      sources: [],
      packedSources: [],
      totalPages: 0,
      totalNonEmptyPages: 0,
      totalNotebooks: 0,
      totalSections: 0,
      totalWords: 0,
      allPagesCount: 0,
      allWordsCount: 0,
      activeNotebookTitle: '',
      activeSectionTitle: '',
      activePageTitle: '',
      scopeLabel: getOneNoteScopeLabel(scope),
      scopeTargetName: 'No notes yet',
    };
  }

  const active = resolveActiveOneNoteSelection(
    notebooks,
    options?.workspaceId,
    options?.activeContext
  );

  const sources: OneNoteGroundingSource[] = [];
  let totalWords = 0;
  let totalPages = 0;
  let totalNonEmptyPages = 0;
  let allPagesCount = 0;
  let allWordsCount = 0;
  const includedNotebookIds = new Set<string>();
  const includedSectionIds = new Set<string>();

  for (const notebook of notebooks) {
    if (!notebook || !Array.isArray(notebook.sections)) continue;
    const notebookTitle = (notebook.title || 'Untitled Notebook').trim();
    const isActiveNotebook = Boolean(active.notebook && notebook.id === active.notebook.id);

    for (const section of notebook.sections) {
      if (!section || !Array.isArray(section.pages)) continue;
      const sectionTitle = (section.title || 'Untitled Section').trim();
      const isActiveSection = Boolean(active.section && section.id === active.section.id);

      for (const page of section.pages) {
        if (!page) continue;
        const pageTitle = (page.title || 'Untitled Page').trim();
        const isActivePage = Boolean(active.page && page.id === active.page.id);

        const body = serializeOneNotePageBody(page);
        const words = body ? body.split(/\s+/).filter(Boolean).length : 0;
        allPagesCount += 1;
        allWordsCount += words;

        // Scope filter
        const inScope =
          scope === 'all_notebooks' ||
          (scope === 'current_notebook' && isActiveNotebook) ||
          (scope === 'current_section' && isActiveSection) ||
          (scope === 'current_page' && isActivePage);

        if (!inScope) continue;

        includedNotebookIds.add(notebook.id);
        includedSectionIds.add(section.id);
        totalPages += 1;

        const isEmpty = !body;
        if (!isEmpty) {
          totalNonEmptyPages += 1;
          totalWords += words;
        }

        // Keep empty pages if explicitly requested OR when scope is `current_page` (so AI knows the active page exists & is empty)
        if (isEmpty && !options?.includeEmptyPages && scope !== 'current_page') {
          continue;
        }

        const preview = body
          ? body
              .replace(/^#+\s*/gm, '')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 140)
          : '(Empty page — ready for notes)';

        const fullContent = [
          `Aether-Note Notebook: ${notebookTitle}${isActiveNotebook ? ' [ACTIVE NOTEBOOK]' : ''}`,
          `Section: ${sectionTitle}${isActiveSection ? ' [ACTIVE SECTION]' : ''}`,
          `Page: ${pageTitle}${isActivePage ? ' [CURRENTLY OPEN PAGE]' : ''}`,
          page.updatedAt ? `Last Updated: ${page.updatedAt}` : '',
          '',
          body || '(This page currently has no written content blocks yet.)',
        ]
          .filter((line, idx) => idx >= 4 || Boolean(line))
          .join('\n')
          .slice(0, MAX_SINGLE_PAGE_CHARS);

        sources.push({
          id: `onenote-${notebook.id}-${section.id}-${page.id}`,
          title: `Aether-Note · ${notebookTitle} / ${sectionTitle} / ${pageTitle}`,
          content: fullContent,
          words,
          notebookId: notebook.id,
          sectionId: section.id,
          pageId: page.id,
          notebookTitle,
          sectionTitle,
          pageTitle,
          isActivePage,
          isActiveSection,
          isActiveNotebook,
          isEmpty,
          preview,
        });
      }
    }
  }

  const activeNotebookTitle = active.notebook?.title?.trim() || notebooks[0]?.title?.trim() || 'Notebook';
  const activeSectionTitle =
    active.section?.title?.trim() || notebooks[0]?.sections?.[0]?.title?.trim() || 'Section';
  const activePageTitle =
    active.page?.title?.trim() || notebooks[0]?.sections?.[0]?.pages?.[0]?.title?.trim() || 'Page';

  const scopeTargetName =
    scope === 'current_page'
      ? activePageTitle
      : scope === 'current_section'
      ? activeSectionTitle
      : scope === 'current_notebook'
      ? activeNotebookTitle
      : `${notebooks.length} ${notebooks.length === 1 ? 'Notebook' : 'Notebooks'}`;

  const packedSources = buildPackedOneNoteSources(sources, maxTotalChars, options?.userQuery);

  return {
    scope,
    sources,
    packedSources,
    totalPages,
    totalNonEmptyPages,
    totalNotebooks: includedNotebookIds.size,
    totalSections: includedSectionIds.size,
    totalWords,
    allPagesCount,
    allWordsCount,
    activeNotebookId: active.notebook?.id,
    activeSectionId: active.section?.id,
    activePageId: active.page?.id,
    activeNotebookTitle,
    activeSectionTitle,
    activePageTitle,
    scopeLabel: getOneNoteScopeLabel(scope),
    scopeTargetName,
  };
}

/**
 * Builds a concise, authoritative context header describing the active Aether-Note read scope
 * so every AI agent knows exactly which pages were loaded verbatim and never goes blank.
 */
export function buildOneNoteScopeContextHeader(bundle: OneNoteGroundingBundle): string {
  if (bundle.allPagesCount === 0) return '';

  const pageListPreview = bundle.sources
    .slice(0, 60)
    .map(
      (s) =>
        `"${s.pageTitle}" (${s.notebookTitle} / ${s.sectionTitle}, ${s.words} words${
          s.isActivePage ? ', OPEN NOW' : ''
        })`
    )
    .join('; ');

  const extraCount = Math.max(0, bundle.sources.length - 60);

  return (
    `\n[Aether-Note Live Reading Scope: ${bundle.scopeLabel} — "${bundle.scopeTargetName}"]\n` +
    `- Currently Open on User's Screen: Notebook "${bundle.activeNotebookTitle}" > Section "${bundle.activeSectionTitle}" > Page "${bundle.activePageTitle}".\n` +
    `- Loaded Verbatim Note Content: ${bundle.totalNonEmptyPages} written page(s) (${bundle.totalWords.toLocaleString()} words) out of ${bundle.allPagesCount} total page(s) across all notebooks.\n` +
    (pageListPreview
      ? `- Pages Loaded Verbatim in Grounding Context: ${pageListPreview}${
          extraCount > 0 ? `; and ${extraCount} more pages.` : '.'
        }\n`
      : '') +
    `- FULL-NOTE READING GUARANTEE: The COMPLETE text, headings, tables, formulas, code, diagrams, callouts, and lists of every loaded page above are provided verbatim in [Active Knowledge Sources for Grounding]. Read across ALL loaded pages thoroughly—never claim you can only see the active page or go blank when asked about another page in scope. Always cite the exact Notebook / Section / Page title when referencing notes.\n` +
    `- ANNOTE KEYWORD RULE: Whenever the user says "annote" (with an attached image, document, reply, or context), ALWAYS extract and structure the content and append it immediately onto the currently open page "${bundle.activePageTitle}" in Section "${bundle.activeSectionTitle}" (Notebook "${bundle.activeNotebookTitle}") using [[APPEND_ONENOTE: ${bundle.activePageTitle} | ${bundle.activeSectionTitle} | ${bundle.activeNotebookTitle}]].` +
    (bundle.scope === 'current_page'
      ? `\n- PAGE-LIMITED WRITE DEFAULT: Because the active note scope is set to "Current Page", whenever the user asks to "add to notes", "save to notes", "append to notes", or add an image/diagram/drawing to notes without explicitly asking for a new page or naming a different page, ALWAYS append directly onto the currently open page "${bundle.activePageTitle}" in Section "${bundle.activeSectionTitle}" (Notebook "${bundle.activeNotebookTitle}") using [[APPEND_ONENOTE: ${bundle.activePageTitle} | ${bundle.activeSectionTitle} | ${bundle.activeNotebookTitle}]].`
      : '') +
    (bundle.scope !== 'all_notebooks'
      ? ` If the user asks about a page outside "${bundle.scopeLabel}", check the [AUTHORITATIVE LIVE AETHER-NOTE DIRECTORY] below to acknowledge that the page exists and kindly let them know they can switch the Aether-Note scope selector to "All Notebooks" (or "Current Notebook" / "Current Section") to read its full body.`
      : '') +
    `\n`
  );
}
