import { NoteBlock, OneNoteNotebook } from '../types';
import { computeGoogleNumberedLabels, stripRichTextMarkup } from './onenoteRichText';

export interface OneNoteGroundingSource {
  id: string;
  title: string;
  content: string;
  words: number;
  notebookTitle: string;
  sectionTitle: string;
  pageTitle: string;
}

export interface OneNoteGroundingBundle {
  sources: OneNoteGroundingSource[];
  totalPages: number;
  totalWords: number;
}

function serializeBlock(block: NoteBlock): string {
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
          .filter((item) => item && item.text && item.text.trim())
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
          .filter((item) => item && item.text && item.text.trim())
          .map((item) => `${'  '.repeat(Math.max(0, item.indent || 0))}- ${stripRichTextMarkup(item.text).trim()}`);
        if (lines.length > 0) parts.push(lines.join('\n'));
      } else if (raw) {
        parts.push(`${'  '.repeat(Math.max(0, block.indent || 0))}- ${raw}`);
      }
      break;
    }
    case 'numbered': {
      if (Array.isArray(block.numberedItems) && block.numberedItems.length > 0) {
        const nonEmpty = block.numberedItems.filter((item) => item && item.text && item.text.trim());
        const startOffset = typeof block.numberedStart === 'number' ? Math.max(0, block.numberedStart - 1) : 0;
        const labels = computeGoogleNumberedLabels(nonEmpty, startOffset, block.numberedStyle || 'number');
        const lines = nonEmpty.map(
          (item, idx) => `${'  '.repeat(Math.max(0, item.indent || 0))}${labels[idx]} ${stripRichTextMarkup(item.text).trim()}`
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
      const desc = (block.mathDescription || '').trim();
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
            const arrow = e.arrowStart && e.arrowEnd !== false ? '<->' : e.arrowEnd === false ? '---' : '->';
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
        const textNotes = (draw.texts || []).map((t) => t.text.trim()).filter(Boolean);
        if (strokeCount > 0 || shapeCount > 0 || textNotes.length > 0) {
          parts.push(
            `[Drawing: ${title}] (${strokeCount} strokes, ${shapeCount} shapes${textNotes.length ? `; Annotations: ${textNotes.join(' | ')}` : ''})`
          );
        }
      }
      break;
    }
    case 'table': {
      const headers = Array.isArray(block.tableHeaders) ? block.tableHeaders : [];
      const rows = Array.isArray(block.tableRows) ? block.tableRows : [];
      const hasAnyCell =
        headers.some((h) => String(h || '').trim()) ||
        rows.some((r) => Array.isArray(r) && r.some((c) => String(c || '').trim()));
      if (hasAnyCell) {
        const colCount = Math.max(
          headers.length,
          rows.reduce((max, r) => Math.max(max, Array.isArray(r) ? r.length : 0), 0)
        );
        if (colCount > 0) {
          const normalizedHeaders = Array.from({ length: colCount }, (_, i) =>
            String(headers[i] ?? '').replace(/\|/g, '\\|').trim() || `Col ${i + 1}`
          );
          const headerLine = `| ${normalizedHeaders.join(' | ')} |`;
          const sepLine = `| ${normalizedHeaders.map(() => '---').join(' | ')} |`;
          const rowLines = rows
            .filter((r) => Array.isArray(r))
            .map((r) => {
              const cells = Array.from({ length: colCount }, (_, i) =>
                String(r[i] ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').trim()
              );
              return `| ${cells.join(' | ')} |`;
            });
          parts.push([headerLine, sepLine, ...rowLines].join('\n'));
        }
      }
      break;
    }
    case 'image': {
      const cap = (block.caption || raw).trim();
      if (cap) parts.push(`[Image Note: ${cap}]`);
      break;
    }
    default:
      if (raw) parts.push(raw);
      break;
  }

  // Also include parallel companion block content when side-by-side mode is used
  if (block.sideMode && block.sideMode !== 'none') {
    const sideLabel = (block.sideBlockName || block.sideTitle || '').trim();
    const sideCode = (block.sideCodeContent || '').trim();
    const sideText = (block.sideContent || '').trim();
    const sideCap = (block.sideCaption || '').trim();
    const sidePieces: string[] = [];
    if (sideLabel) sidePieces.push(`**${sideLabel}**`);
    if (sideCode) {
      sidePieces.push(`\`\`\`${(block.sideCodeLanguage || '').trim()}\n${sideCode}\n\`\`\``);
    }
    if (sideText) sidePieces.push(sideText);
    if (sideCap) sidePieces.push(`[Image: ${sideCap}]`);
    if (sidePieces.length > 0) {
      parts.push(sidePieces.join('\n'));
    }
  }

  return parts.join('\n').trim();
}

/**
 * Serializes all non-empty pages across the active workspace's OneNote notebooks
 * into structured grounding sources that NotebookLM chat & studio generators can reference and cite.
 */
export function extractOneNoteGroundingSources(
  notebooks: OneNoteNotebook[] | undefined | null
): OneNoteGroundingBundle {
  if (!Array.isArray(notebooks) || notebooks.length === 0) {
    return { sources: [], totalPages: 0, totalWords: 0 };
  }

  const sources: OneNoteGroundingSource[] = [];
  let totalWords = 0;

  for (const notebook of notebooks) {
    if (!notebook || !Array.isArray(notebook.sections)) continue;
    const notebookTitle = (notebook.title || 'Untitled Notebook').trim();

    for (const section of notebook.sections) {
      if (!section || !Array.isArray(section.pages)) continue;
      const sectionTitle = (section.title || 'Untitled Section').trim();

      for (const page of section.pages) {
        if (!page) continue;
        const pageTitle = (page.title || 'Untitled Page').trim();
        const serializedBlocks = (Array.isArray(page.blocks) ? page.blocks : [])
          .map(serializeBlock)
          .filter(Boolean);

        if (serializedBlocks.length === 0) continue;

        const body = serializedBlocks.join('\n\n').trim();
        if (!body) continue;

        const fullContent = [
          `Aether-Note Notebook: ${notebookTitle}`,
          `Section: ${sectionTitle}`,
          `Page: ${pageTitle}`,
          page.updatedAt ? `Last Updated: ${page.updatedAt}` : '',
          '',
          body,
        ]
          .filter((line, idx) => idx >= 4 || Boolean(line))
          .join('\n')
          .slice(0, 24000);

        const words = body.split(/\s+/).filter(Boolean).length;
        totalWords += words;

        sources.push({
          id: `onenote-${notebook.id}-${section.id}-${page.id}`,
          title: `Aether-Note · ${notebookTitle} / ${sectionTitle} / ${pageTitle}`,
          content: fullContent,
          words,
          notebookTitle,
          sectionTitle,
          pageTitle,
        });
      }
    }
  }

  return {
    sources,
    totalPages: sources.length,
    totalWords,
  };
}
