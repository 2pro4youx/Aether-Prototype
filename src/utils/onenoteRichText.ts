import {
  DiagramData,
  DiagramEdge,
  DiagramNode,
  DiagramPortSide,
  DiagramShapeType,
  DrawingData,
  DrawingPaperTemplate,
  DrawingPenType,
  DrawingShape,
  DrawingShapeKind,
  DrawingStroke,
  DrawingSurfaceTheme,
  DrawingTextItem,
  NoteBlock,
} from '../types';
import { renderKatex, normalizeMathExpression } from './mathRenderer';

export interface OneNoteColorSwatch {
  id: string;
  label: string;
  value: string;
  dotBg: string;
}

export const ONENOTE_TEXT_COLORS: OneNoteColorSwatch[] = [
  { id: 'amber', label: 'Amber', value: '#fbbf24', dotBg: '#fbbf24' },
  { id: 'emerald', label: 'Emerald', value: '#34d399', dotBg: '#34d399' },
  { id: 'sky', label: 'Sky', value: '#38bdf8', dotBg: '#38bdf8' },
  { id: 'rose', label: 'Rose', value: '#fb7185', dotBg: '#fb7185' },
  { id: 'violet', label: 'Violet', value: '#a78bfa', dotBg: '#a78bfa' },
  { id: 'orange', label: 'Orange', value: '#fb923c', dotBg: '#fb923c' },
  { id: 'muted', label: 'Muted', value: '#94a3b8', dotBg: '#94a3b8' },
  { id: 'coral', label: 'Coral Red', value: '#f87171', dotBg: '#f87171' },
  { id: 'lime', label: 'Lime', value: '#a3e635', dotBg: '#a3e635' },
  { id: 'teal', label: 'Teal', value: '#2dd4bf', dotBg: '#2dd4bf' },
  { id: 'indigo', label: 'Indigo', value: '#818cf8', dotBg: '#818cf8' },
  { id: 'fuchsia', label: 'Fuchsia', value: '#e879f9', dotBg: '#e879f9' },
  { id: 'pink', label: 'Pink', value: '#f472b6', dotBg: '#f472b6' },
  { id: 'gold', label: 'Gold', value: '#fde047', dotBg: '#fde047' },
];

export const ONENOTE_HIGHLIGHT_COLORS: OneNoteColorSwatch[] = [
  { id: 'yellow', label: 'Yellow', value: '#fde047', dotBg: '#fde047' },
  { id: 'green', label: 'Green', value: '#4ade80', dotBg: '#4ade80' },
  { id: 'pink', label: 'Pink', value: '#f472b6', dotBg: '#f472b6' },
  { id: 'cyan', label: 'Cyan', value: '#38bdf8', dotBg: '#38bdf8' },
  { id: 'orange', label: 'Orange', value: '#fb923c', dotBg: '#fb923c' },
  { id: 'purple', label: 'Purple', value: '#c084fc', dotBg: '#c084fc' },
  { id: 'rose', label: 'Rose', value: '#fb7185', dotBg: '#fb7185' },
  { id: 'lime', label: 'Lime', value: '#a3e635', dotBg: '#a3e635' },
  { id: 'teal', label: 'Teal', value: '#2dd4bf', dotBg: '#2dd4bf' },
  { id: 'indigo', label: 'Indigo', value: '#818cf8', dotBg: '#818cf8' },
  { id: 'amber', label: 'Amber', value: '#fbbf24', dotBg: '#fbbf24' },
  { id: 'magenta', label: 'Magenta', value: '#e879f9', dotBg: '#e879f9' },
];

export type InlineFormatAction =
  | { type: 'bold' }
  | { type: 'italic' }
  | { type: 'strike' }
  | { type: 'code' }
  | { type: 'color'; value: string | null }
  | { type: 'highlight'; value: string | null }
  | { type: 'clear' };

const SAFE_HEX_RE = /^#[0-9a-fA-F]{3,8}$/;
const SAFE_URL_RE = /^(https?:\/\/|mailto:)/i;

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  let r = 253;
  let g = 224;
  let b = 71;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  } else if (clean.length >= 6) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Ensures inline/block text colors remain clearly legible on dark (or light) backgrounds
 * instead of disappearing into the canvas when a dark color is used on dark theme.
 */
export function ensureReadableTextColor(hex: string, darkMode: boolean): string {
  if (!SAFE_HEX_RE.test(hex)) return hex;
  const clean = hex.replace('#', '');
  let r = 248;
  let g = 250;
  let b = 252;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  } else if (clean.length >= 6) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  }
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (darkMode && lum < 0.22) {
    // Lift very dark colors smoothly toward legible light-tinted versions on dark theme
    const lift = 0.62;
    const nr = Math.min(255, Math.round(r + (240 - r) * lift));
    const ng = Math.min(255, Math.round(g + (244 - g) * lift));
    const nb = Math.min(255, Math.round(b + (252 - b) * lift));
    return `rgb(${nr}, ${ng}, ${nb})`;
  }
  if (!darkMode && lum > 0.86) {
    // Deepen near-white colors on light theme so they remain visible
    const drop = 0.52;
    const nr = Math.max(0, Math.round(r * (1 - drop)));
    const ng = Math.max(0, Math.round(g * (1 - drop)));
    const nb = Math.max(0, Math.round(b * (1 - drop)));
    return `rgb(${nr}, ${ng}, ${nb})`;
  }
  return hex;
}

/**
 * Wraps plain text words outside HTML tags in paint-only `skewX(-10deg)` spans
 * so real-time Discord italic / bold-italic has 0.000px horizontal glyph advance drift
 * relative to the underlying <textarea> / <input> caret.
 */
function wrapZeroDriftItalic(innerHtml: string, extraStyle = ''): string {
  const parts = innerHtml.split(/(<[^>]+>)/g);
  return parts
    .map((part) => {
      if (!part || part.startsWith('<')) return part;
      // Split on whitespace runs while preserving exact whitespace characters as plain text nodes
      return part
        .split(/(\s+)/g)
        .map((seg) => {
          if (!seg || /^\s+$/.test(seg)) return seg;
          // Keep super-long unbreakable tokens inline so break-words still wraps identically
          if (seg.length > 28) {
            return extraStyle ? `<span style="${extraStyle}">${seg}</span>` : seg;
          }
          const styleAttr = `display:inline-block;transform:skewX(-10deg)${extraStyle ? `;${extraStyle}` : ''}`;
          return `<span style="${styleAttr}">${seg}</span>`;
        })
        .join('');
    })
    .join('');
}

const GFM_TABLE_SEP_RE = /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*)?\|?\s*$/;

function isPipeTableRow(line: string): boolean {
  const t = line.trim();
  if (!t || !t.includes('|')) return false;
  // Require at least 2 cells separated by unescaped |
  const stripped = t.replace(/^\|/, '').replace(/\|$/, '');
  return stripped.includes('|');
}

function splitPipeRow(line: string): string[] {
  const t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (t[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += t[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function parseTableAlignments(sepLine: string): Array<'left' | 'center' | 'right'> {
  return splitPipeRow(sepLine).map((cell) => {
    const c = cell.trim();
    if (c.startsWith(':') && c.endsWith(':')) return 'center';
    if (c.endsWith(':')) return 'right';
    return 'left';
  });
}

function findNextNonEmptyLine(lines: string[], fromIdx: number): number {
  let j = fromIdx;
  while (j < lines.length && lines[j].trim() === '') j++;
  return j;
}

function containsMarkdownTable(raw: string): boolean {
  if (!raw || !raw.includes('|') || !raw.includes('\n')) return false;
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!isPipeTableRow(lines[i])) continue;
    const nextIdx = findNextNonEmptyLine(lines, i + 1);
    if (nextIdx < lines.length && GFM_TABLE_SEP_RE.test(lines[nextIdx])) {
      return true;
    }
  }
  return false;
}

/**
 * Quick check whether a raw OneNote string contains Markdown, inline colors,
 * inline highlights, tables, block accents, or LaTeX math that should render as formatted HTML.
 */
export function hasRichFormatting(raw: string): boolean {
  if (!raw) return false;
  if (raw.includes('{color:#') || raw.includes('{hl:#')) return true;
  if (/==[^\n=]+?==/.test(raw)) return true;
  if (/\$\$[\s\S]+?\$\$/.test(raw)) return true;
  if (/(?<!\$)\$(?!\$)([^\$\n]+?)(?<!\$)\$(?!\$)/.test(raw)) return true;
  if (/\*\*\*(?!\s)(?:(?!\*\*\*)[^\n])+?(?<!\s)\*\*\*/.test(raw)) return true;
  if (/\*\*(?!\s)(?:(?!\*\*)[^\n])*?(?:\*[^*\n]+\*|[^\s*])\*\*/.test(raw)) return true;
  if (/__(?!\s)(?:(?!__)[^\n])+?(?<!\s)__/.test(raw)) return true;
  if (/(?<!\*)\*(?!\s)[^*\n]+?(?<!\s)\*(?!\*)/.test(raw)) return true;
  if (/(?<![A-Za-z0-9_])_(?!\s)[^_\n]+?(?<!\s)_(?![A-Za-z0-9_])/.test(raw)) return true;
  if (/~~(?!\s)(?:(?!~~)[^\n])+?(?<!\s)~~/.test(raw)) return true;
  if (/\^(?!\s)[^\^\n]+?(?<!\s)\^/.test(raw)) return true;
  if (/(?<!~)~(?!~|\s)[^~\n]+?(?<!\s)~(?!~)/.test(raw)) return true;
  if (/`[^`\n]+?`/.test(raw)) return true;
  if (/\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)\s]+\)/i.test(raw)) return true;
  if (containsMarkdownTable(raw)) return true;
  if (/(^|\n)(?:#{1,6} \S|> \S|(?:-{3,}|\*{3,}|_{3,})\s*$|[ \t]*[-*•] \S|[ \t]*\d+[\.\)] \S)/.test(raw)) return true;
  // Auto-detected formula line (matching parseAndRenderMath behavior)
  if (!raw.includes('\n') && raw.length < 140 && raw.includes('=')) {
    if (
      raw.includes('^') ||
      raw.includes('sqrt(') ||
      /\b(Attention|Softmax|ReLU|Sigmoid|arg(min|max))\s*\(/i.test(raw)
    ) {
      const colonIdx = raw.indexOf(':');
      if (colonIdx > 0 && colonIdx < 40) return true;
    }
  }
  return false;
}

/**
 * Returns true ONLY when the raw text actually contains live Markdown / color / highlight / math / list syntax
 * so plain-text inputs render natively without an overlay and NEVER obscure text selection.
 */
export function hasLiveMarkdownSyntax(raw: string): boolean {
  if (!raw) return false;
  if (hasRichFormatting(raw)) return true;
  if (/(^|\n)(?:#{1,6} |-# |> |[ \t]*[-*•] |[ \t]*\d+[\.\)] )/.test(raw)) return true;
  return false;
}

/**
 * Safely renders inline OneNote rich text (no block-level table/heading splitting).
 */
function renderOneNoteInlineRichText(
  raw: string,
  darkMode: boolean
): { hasFormatting: boolean; hasMath: boolean; html: string } {
  if (!raw) {
    return { hasFormatting: false, hasMath: false, html: '' };
  }

  let hasMath = false;
  let hasFormatting = false;
  const tokens: string[] = [];

  const pushToken = (html: string): string => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000ONTOK${idx}\u0000`;
  };

  let working = raw;

  // 1. Block LaTeX math: $$...$$
  working = working.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
    hasMath = true;
    hasFormatting = true;
    const normalized = normalizeMathExpression(math);
    return pushToken(
      `<div class="katex-block-wrapper my-2 flex justify-center overflow-x-auto py-1 select-text">${renderKatex(normalized, true)}</div>`
    );
  });

  // 2. Inline LaTeX math: $...$
  working = working.replace(/(?<!\$)\$(?!\$)([^\$\n]+?)(?<!\$)\$(?!\$)/g, (_, math) => {
    hasMath = true;
    hasFormatting = true;
    const normalized = normalizeMathExpression(math);
    return pushToken(
      `<span class="katex-inline-wrapper mx-0.5 select-text">${renderKatex(normalized, false)}</span>`
    );
  });

  // 3. Auto-detect single-line labeled math formula (legacy compatibility)
  if (!hasMath && !working.includes('\n') && working.length < 140 && working.includes('=')) {
    const isMathFormulation =
      working.includes('^') ||
      working.includes('sqrt(') ||
      /\b(Attention|Softmax|ReLU|Sigmoid|arg(min|max))\s*\(/i.test(working);

    if (isMathFormulation) {
      const colonIdx = working.indexOf(':');
      if (colonIdx > 0 && colonIdx < 40) {
        const prefix = working.slice(0, colonIdx + 1);
        const formula = working.slice(colonIdx + 1).trim();
        hasMath = true;
        hasFormatting = true;
        const normalized = normalizeMathExpression(formula);
        return {
          hasFormatting: true,
          hasMath: true,
          html: `${escapeHtml(prefix)} <span class="katex-inline-wrapper ml-1 inline-block align-middle select-text">${renderKatex(normalized, false)}</span>`,
        };
      }
    }
  }

  // 4. Inline code spans: `code` (escaped and tokenized so inner chars aren't parsed as markdown)
  const codeClass = darkMode
    ? 'bg-slate-800/90 text-amber-300 border border-white/10'
    : 'bg-slate-200/80 text-rose-700 border border-slate-300/80';
  working = working.replace(/`([^`\n]+?)`/g, (_, codeText) => {
    hasFormatting = true;
    return pushToken(
      `<code class="onenote-md-code font-mono text-[0.88em] px-1.5 py-0.5 rounded-md ${codeClass}">${escapeHtml(codeText)}</code>`
    );
  });

  // 5. Escape all remaining user text BEFORE applying safe formatting replacements
  let html = escapeHtml(working);

  // 6. Markdown links: [label](https://...) — strictly validate protocol & tokenize so underscores/asterisks in URLs never break formatting
  html = html.replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (full, label: string, rawUrl: string) => {
      const unescapedUrl = rawUrl.replace(/&amp;/g, '&');
      if (!SAFE_URL_RE.test(unescapedUrl)) return full;
      hasFormatting = true;
      const linkClass = darkMode
        ? 'text-sky-400 hover:text-sky-300 underline decoration-sky-400/50 underline-offset-2'
        : 'text-sky-600 hover:text-sky-700 underline decoration-sky-600/50 underline-offset-2';
      return pushToken(
        `<a href="${escapeHtml(unescapedUrl)}" target="_blank" rel="noopener noreferrer" data-onenote-link="true" class="${linkClass}">${label}</a>`
      );
    }
  );

  // 7. Inline color tokens: {color:#hex}...{/color} (support up to 3 nesting passes)
  for (let pass = 0; pass < 3; pass++) {
    const next = html.replace(
      /\{color:(#[0-9a-fA-F]{3,8})\}([\s\S]*?)\{\/color\}/g,
      (full, hex: string, inner: string) => {
        if (!SAFE_HEX_RE.test(hex)) return full;
        hasFormatting = true;
        const visibleColor = ensureReadableTextColor(hex, darkMode);
        return `<span data-text-color="${hex}" style="color:${visibleColor};-webkit-text-fill-color:${visibleColor}">${inner}</span>`;
      }
    );
    if (next === html) break;
    html = next;
  }

  // 8. Inline highlight tokens: {hl:#hex}...{/hl}
  const hlAlpha = darkMode ? 0.34 : 0.44;
  for (let pass = 0; pass < 3; pass++) {
    const next = html.replace(
      /\{hl:(#[0-9a-fA-F]{3,8})\}([\s\S]*?)\{\/hl\}/g,
      (full, hex: string, inner: string) => {
        if (!SAFE_HEX_RE.test(hex)) return full;
        hasFormatting = true;
        const bg = hexToRgba(hex, hlAlpha);
        const border = hexToRgba(hex, darkMode ? 0.45 : 0.55);
        return `<mark data-hl="${hex}" style="background-color:${bg};color:inherit;border-radius:4px;padding:0.04em 0.2em;box-decoration-break:clone;-webkit-box-decoration-break:clone;border-bottom:1.5px solid ${border}">${inner}</mark>`;
      }
    );
    if (next === html) break;
    html = next;
  }

  // 9. Standard Markdown ==highlight==
  html = html.replace(/==([^\n=]+?)==/g, (_, inner: string) => {
    hasFormatting = true;
    const bg = hexToRgba('#fde047', hlAlpha);
    const border = hexToRgba('#fde047', darkMode ? 0.45 : 0.55);
    return `<mark data-hl="#fde047" style="background-color:${bg};color:inherit;border-radius:4px;padding:0.04em 0.2em;box-decoration-break:clone;-webkit-box-decoration-break:clone;border-bottom:1.5px solid ${border}">${inner}</mark>`;
  });

  // 10. Single-line Bold + Italic ***text*** (never crosses newlines or swallows subsequent paragraphs)
  html = html.replace(
    /\*\*\*((?!\s)(?:(?!\*\*\*)[^\n])+?(?<!\s))\*\*\*/g,
    (_, inner: string) => {
      hasFormatting = true;
      return `<strong class="onenote-md-bold font-bold"><em class="onenote-md-italic italic">${inner}</em></strong>`;
    }
  );

  // 11. Single-line Bold **text** (safely allows nested *italic* inside **bold** without breaking adjacent spans)
  html = html.replace(
    /\*\*((?!\s)(?:(?!\*\*)[^\n])*?(?:\*[^*\n]+\*|[^\s*]))\*\*/g,
    (_, inner: string) => {
      hasFormatting = true;
      return `<strong class="onenote-md-bold font-bold">${inner}</strong>`;
    }
  );

  // 12. Single-line Discord-style Underline __text__
  html = html.replace(
    /__((?!\s)(?:(?!__)[^\n])+?(?<!\s))__/g,
    (_, inner: string) => {
      hasFormatting = true;
      return `<u class="onenote-md-underline underline underline-offset-2">${inner}</u>`;
    }
  );

  // 13. Single-line Italic *text* and _text_ (never matches bullet `* ` or snake_case identifiers)
  html = html.replace(
    /(?<!\*)\*((?!\s)[^*\n]+?(?<!\s))\*(?!\*)/g,
    (_, inner: string) => {
      hasFormatting = true;
      return `<em class="onenote-md-italic italic">${inner}</em>`;
    }
  );
  html = html.replace(
    /(?<![A-Za-z0-9_])_((?!\s)[^_\n]+?(?<!\s))_(?![A-Za-z0-9_])/g,
    (_, inner: string) => {
      hasFormatting = true;
      return `<em class="onenote-md-italic italic">${inner}</em>`;
    }
  );

  // 14. Single-line Strikethrough ~~text~~
  html = html.replace(
    /~~((?!\s)(?:(?!~~)[^\n])+?(?<!\s))~~/g,
    (_, inner: string) => {
      hasFormatting = true;
      return `<del class="onenote-md-strike line-through opacity-75">${inner}</del>`;
    }
  );

  // 14b. Single-line Superscript ^text^ and Subscript ~text~
  html = html.replace(
    /\^((?!\s)[^\^\n]+?(?<!\s))\^/g,
    (_, inner: string) => {
      hasFormatting = true;
      return `<sup class="onenote-md-sup">${inner}</sup>`;
    }
  );
  html = html.replace(
    /(?<!~)~((?!~|\s)[^~\n]+?(?<!\s))~(?!~)/g,
    (_, inner: string) => {
      hasFormatting = true;
      return `<sub class="onenote-md-sub">${inner}</sub>`;
    }
  );

  // 15. Line breaks
  html = html.replace(/\n/g, '<br />');

  // 16. Restore KaTeX, inline-code & link tokens
  html = html.replace(/\u0000ONTOK(\d+)\u0000/g, (_, idxStr: string) => {
    const idx = parseInt(idxStr, 10);
    return tokens[idx] || '';
  });

  return { hasFormatting, hasMath, html };
}

/**
 * Safely renders OneNote rich text including block-level GFM Markdown pipe tables
 * (even when rows are separated by blank lines), headings, blockquotes, horizontal rules,
 * LaTeX math, inline Markdown, inline colors, and highlights.
 * All user text is strictly HTML-escaped prior to wrapping.
 */
export function renderOneNoteRichText(
  raw: string,
  darkMode: boolean,
  options?: { inlineOnly?: boolean }
): { hasFormatting: boolean; hasMath: boolean; html: string } {
  if (!raw) {
    return { hasFormatting: false, hasMath: false, html: '' };
  }

  const normalized = raw.replace(/\r\n/g, '\n');
  if (options?.inlineOnly) {
    return renderOneNoteInlineRichText(normalized, darkMode);
  }

  const hasBlockStructures =
    containsMarkdownTable(normalized) ||
    /(^|\n)(?:#{1,6} \S|> \S|(?:-{3,}|\*{3,}|_{3,})\s*$|[ \t]*[-*•] \S|[ \t]*\d+[\.\)] \S)/.test(normalized);

  if (!hasBlockStructures) {
    return renderOneNoteInlineRichText(normalized, darkMode);
  }

  const lines = normalized.split('\n');
  const htmlParts: string[] = [];
  let hasFormatting = false;
  let hasMath = false;

  const flushInlineLines = (chunk: string[]) => {
    if (chunk.length === 0) return;
    // Trim redundant blank lines adjacent to block elements (tables/headings/quotes/HRs)
    // so there are never huge stacked vertical gaps.
    let start = 0;
    let end = chunk.length;
    while (start < end && chunk[start].trim() === '') start++;
    while (end > start && chunk[end - 1].trim() === '') end--;
    if (start >= end) return;
    const text = chunk.slice(start, end).join('\n');
    const rendered = renderOneNoteInlineRichText(text, darkMode);
    if (rendered.hasFormatting) hasFormatting = true;
    if (rendered.hasMath) hasMath = true;
    htmlParts.push(`<div class="leading-relaxed">${rendered.html}</div>`);
  };

  let plainBuffer: string[] = [];
  let i = 0;

  const borderCls = darkMode ? 'border-white/15' : 'border-slate-300';
  const theadBg = darkMode ? 'bg-slate-800/85 text-slate-100' : 'bg-slate-100 text-slate-900';
  const rowEvenBg = darkMode ? 'bg-slate-900/55' : 'bg-white';
  const rowOddBg = darkMode ? 'bg-slate-900/25' : 'bg-slate-50/70';

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // 1. GFM Pipe Table (tolerates optional blank lines between header, separator, and body rows)
    if (isPipeTableRow(line)) {
      const sepIdx = findNextNonEmptyLine(lines, i + 1);
      if (sepIdx < lines.length && GFM_TABLE_SEP_RE.test(lines[sepIdx])) {
        flushInlineLines(plainBuffer);
        plainBuffer = [];
        hasFormatting = true;

        const headers = splitPipeRow(line);
        const alignments = parseTableAlignments(lines[sepIdx]);
        const colCount = Math.max(headers.length, alignments.length);

        const bodyRows: string[][] = [];
        let cursor = sepIdx + 1;
        while (cursor < lines.length) {
          const nextRowIdx = findNextNonEmptyLine(lines, cursor);
          if (nextRowIdx >= lines.length || !isPipeTableRow(lines[nextRowIdx])) break;
          // Stop if this row is actually a new table separator
          if (GFM_TABLE_SEP_RE.test(lines[nextRowIdx])) break;
          const cells = splitPipeRow(lines[nextRowIdx]);
          bodyRows.push(Array.from({ length: colCount }, (_, c) => cells[c] ?? ''));
          cursor = nextRowIdx + 1;
        }

        const alignClass = (idx: number) =>
          alignments[idx] === 'center'
            ? 'text-center'
            : alignments[idx] === 'right'
            ? 'text-right'
            : 'text-left';

        const headerHtml = Array.from({ length: colCount }, (_, c) => {
          const cellRendered = renderOneNoteInlineRichText(headers[c] ?? '', darkMode);
          if (cellRendered.hasMath) hasMath = true;
          return `<th class="px-3 py-2 text-xs font-semibold ${alignClass(c)} border-b border-r last:border-r-0 ${borderCls}">${cellRendered.html}</th>`;
        }).join('');

        const bodyHtml = bodyRows
          .map((row, rIdx) => {
            const tds = row
              .map((cell, c) => {
                const cellRendered = renderOneNoteInlineRichText(cell, darkMode);
                if (cellRendered.hasMath) hasMath = true;
                return `<td class="px-3 py-2 text-[13px] align-top ${alignClass(c)} border-b last:border-b-0 border-r last:border-r-0 ${borderCls}">${cellRendered.html}</td>`;
              })
              .join('');
            return `<tr class="${rIdx % 2 === 0 ? rowEvenBg : rowOddBg}">${tds}</tr>`;
          })
          .join('');

        htmlParts.push(
          `<div class="my-1.5 overflow-x-auto rounded-lg border ${borderCls}"><table class="w-full border-collapse text-sm"><thead class="${theadBg}"><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`
        );
        i = cursor;
        continue;
      }
    }

    // 2. Horizontal Rule (---, ***, or ___)
    if (/^(?:-{3,}|\*{3,}|_{3,})\s*$/.test(trimmed)) {
      flushInlineLines(plainBuffer);
      plainBuffer = [];
      hasFormatting = true;
      htmlParts.push(`<hr class="my-2 border-t ${borderCls}" />`);
      i++;
      continue;
    }

    // 3. Headings (#, ##, ###, ####, #####, ######)
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushInlineLines(plainBuffer);
      plainBuffer = [];
      hasFormatting = true;
      const level = headingMatch[1].length;
      const rendered = renderOneNoteInlineRichText(headingMatch[2], darkMode);
      if (rendered.hasMath) hasMath = true;
      const hCls =
        level === 1
          ? 'text-xl font-bold tracking-tight mt-1.5 mb-0.5'
          : level === 2
          ? 'text-lg font-bold tracking-tight mt-1 mb-0.5'
          : level === 3
          ? 'text-base font-semibold mt-1 mb-0.5'
          : 'text-[15px] font-semibold tracking-tight mt-1 mb-0.5';
      htmlParts.push(`<div class="${hCls}">${rendered.html}</div>`);
      i++;
      continue;
    }

    // 4. Blockquote (> ...)
    if (/^>\s+/.test(trimmed)) {
      flushInlineLines(plainBuffer);
      plainBuffer = [];
      hasFormatting = true;
      const qLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const rendered = renderOneNoteInlineRichText(qLines.join('\n'), darkMode);
      if (rendered.hasMath) hasMath = true;
      const qCls = darkMode
        ? 'border-slate-500/60 bg-slate-800/40 text-slate-300'
        : 'border-slate-400/70 bg-slate-100/80 text-slate-700';
      htmlParts.push(
        `<blockquote class="my-1 pl-3 py-1 border-l-2 italic rounded-r ${qCls}">${rendered.html}</blockquote>`
      );
      continue;
    }

    // 5. Inline Bullet List (- / * / • with optional nested indentation) inside populated text blocks
    if (/^[ \t]*[-*•] \S/.test(line)) {
      flushInlineLines(plainBuffer);
      plainBuffer = [];
      hasFormatting = true;
      const bulletRows: string[] = [];
      while (i < lines.length) {
        const bm = lines[i].match(/^([ \t]*)[-*•] (.*)$/);
        if (!bm) break;
        const spaces = bm[1].replace(/\t/g, '  ').length;
        const indentLevel = Math.min(3, Math.floor(spaces / 2));
        const glyph = indentLevel === 0 ? '•' : indentLevel === 1 ? '◦' : '▪';
        const glyphSize = indentLevel === 0 ? '14px' : indentLevel === 1 ? '12px' : '10px';
        const rendered = renderOneNoteInlineRichText(bm[2], darkMode);
        if (rendered.hasMath) hasMath = true;
        bulletRows.push(
          `<div class="flex items-start gap-2.5 leading-relaxed" style="padding-left:${indentLevel * 20}px"><span class="font-bold select-none shrink-0 font-mono mt-0.5 text-center" style="color:var(--palette-primary,#f59e0b);font-size:${glyphSize};width:14px">${glyph}</span><div class="flex-1 min-w-0">${rendered.html}</div></div>`
        );
        i++;
      }
      htmlParts.push(`<div class="my-0.5 space-y-0.5">${bulletRows.join('')}</div>`);
      continue;
    }

    // 6. Inline Numbered List (1. / 2. / 1) with optional nested indentation) inside populated text blocks
    if (/^[ \t]*\d+[\.\)] \S/.test(line)) {
      flushInlineLines(plainBuffer);
      plainBuffer = [];
      hasFormatting = true;
      const numRows: string[] = [];
      while (i < lines.length) {
        const nm = lines[i].match(/^([ \t]*)(\d+[\.\)]) (.*)$/);
        if (!nm) break;
        const spaces = nm[1].replace(/\t/g, '  ').length;
        const indentLevel = Math.min(3, Math.floor(spaces / 2));
        const rendered = renderOneNoteInlineRichText(nm[3], darkMode);
        if (rendered.hasMath) hasMath = true;
        numRows.push(
          `<div class="flex items-start gap-2.5 leading-relaxed" style="padding-left:${indentLevel * 20}px"><span class="text-xs font-mono font-bold select-none shrink-0 mt-[3px] min-w-[20px] text-right" style="color:var(--palette-primary,#f59e0b)">${escapeHtml(nm[2])}</span><div class="flex-1 min-w-0">${rendered.html}</div></div>`
        );
        i++;
      }
      htmlParts.push(`<div class="my-0.5 space-y-0.5">${numRows.join('')}</div>`);
      continue;
    }

    plainBuffer.push(line);
    i++;
  }

  flushInlineLines(plainBuffer);
  return { hasFormatting, hasMath, html: htmlParts.join('') };
}

/**
 * Discord-style instant live Markdown renderer for focused <textarea> / <input> backdrops.
 * Renders bold, italic, underline, strikethrough, inline code, highlights, colors, links,
 * and math immediately as the user types while keeping faintly muted syntax delimiters
 * and 0.00px horizontal character-width drift so the caret stays 100% aligned.
 *
 * Security: Strictly HTML-escapes all user text first and allowlists hex colors & link protocols.
 */
export function renderLiveDiscordMarkdown(raw: string, darkMode: boolean): string {
  if (!raw) return '';

  const tokens: string[] = [];
  const pushToken = (html: string): string => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000LMD${idx}\u0000`;
  };

  const marker = (sym: string) => `<span style="opacity:0.42">${sym}</span>`;
  const faintMarker = (sym: string) => `<span style="opacity:0.32">${sym}</span>`;
  const boldShadow = 'text-shadow:0.034em 0 0 currentColor,-0.016em 0 0 currentColor';

  let working = raw;

  // 1. Protect block & inline LaTeX ($...$ / $$...$$) with identical glyph metrics & crisp dark-mode color
  const mathHex = darkMode ? '#c4b5fd' : '#6d28d9';
  const mathBg = darkMode ? 'rgba(139, 92, 246, 0.20)' : 'rgba(139, 92, 246, 0.12)';
  working = working.replace(/\$\$([\s\S]+?)\$\$/g, (_, math: string) =>
    pushToken(
      `<span style="color:${mathHex};-webkit-text-fill-color:${mathHex};background-color:${mathBg};border-radius:3px">${marker('$$')}${escapeHtml(math)}${marker('$$')}</span>`
    )
  );
  working = working.replace(/(?<!\$)\$(?!\$)([^\$\n]+?)(?<!\$)\$(?!\$)/g, (_, math: string) =>
    pushToken(
      `<span style="color:${mathHex};-webkit-text-fill-color:${mathHex};background-color:${mathBg};border-radius:3px">${marker('$')}${escapeHtml(math)}${marker('$')}</span>`
    )
  );

  // 2. Protect inline code `...` (no font-mono or horizontal padding -> 0.00px caret drift; crisp readable color on dark & light themes)
  const codeColor = darkMode ? '#fcd34d' : '#be123c';
  const codeStyle = darkMode
    ? `background-color:rgba(30,41,59,0.72);color:${codeColor};-webkit-text-fill-color:${codeColor};border-radius:3px;box-shadow:0 0 0 1px rgba(255,255,255,0.14)`
    : `background-color:rgba(226,232,240,0.85);color:${codeColor};-webkit-text-fill-color:${codeColor};border-radius:3px;box-shadow:0 0 0 1px rgba(148,163,184,0.38)`;
  working = working.replace(/`([^`\n]+?)`/g, (_, codeText: string) =>
    pushToken(
      `<span style="${codeStyle}">${marker('`')}${escapeHtml(codeText)}${marker('`')}</span>`
    )
  );

  // 3. Escape all remaining user text BEFORE wrapping trusted style spans
  let html = escapeHtml(working);

  // 4. Markdown links: [label](https://...) — validate safe protocol & tokenize to avoid inner regex interference
  const linkColor = darkMode ? '#38bdf8' : '#0284c7';
  html = html.replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (full, label: string, rawUrl: string) => {
      const unescapedUrl = rawUrl.replace(/&amp;/g, '&');
      if (!SAFE_URL_RE.test(unescapedUrl)) return full;
      return pushToken(
        `${marker('[')}<span style="color:${linkColor};-webkit-text-fill-color:${linkColor};text-decoration:underline;text-underline-offset:2px">${label}</span>${marker(`](${rawUrl})`)}`
      );
    }
  );

  // 5. Inline color tokens: {color:#hex}...{/color} (explicit -webkit-text-fill-color + dark-mode contrast guard)
  for (let pass = 0; pass < 3; pass++) {
    const next = html.replace(
      /\{color:(#[0-9a-fA-F]{3,8})\}([\s\S]*?)\{\/color\}/g,
      (full, hex: string, inner: string) => {
        if (!SAFE_HEX_RE.test(hex)) return full;
        const visibleColor = ensureReadableTextColor(hex, darkMode);
        return `${faintMarker(`{color:${hex}}`)}<span style="color:${visibleColor};-webkit-text-fill-color:${visibleColor}">${inner}</span>${faintMarker('{/color}')}`;
      }
    );
    if (next === html) break;
    html = next;
  }

  // 6. Inline highlight tokens: {hl:#hex}...{/hl}
  const hlAlpha = darkMode ? 0.34 : 0.44;
  for (let pass = 0; pass < 3; pass++) {
    const next = html.replace(
      /\{hl:(#[0-9a-fA-F]{3,8})\}([\s\S]*?)\{\/hl\}/g,
      (full, hex: string, inner: string) => {
        if (!SAFE_HEX_RE.test(hex)) return full;
        const bg = hexToRgba(hex, hlAlpha);
        const border = hexToRgba(hex, darkMode ? 0.52 : 0.62);
        return `${faintMarker(`{hl:${hex}}`)}<span style="background-color:${bg};border-radius:3px;border-bottom:1.5px solid ${border};box-decoration-break:clone;-webkit-box-decoration-break:clone">${inner}</span>${faintMarker('{/hl}')}`;
      }
    );
    if (next === html) break;
    html = next;
  }

  // 7. Markdown ==highlight==
  html = html.replace(/==([^\n=]+?)==/g, (_, inner: string) => {
    const bg = hexToRgba('#fde047', hlAlpha);
    const border = hexToRgba('#fde047', darkMode ? 0.52 : 0.62);
    return `${marker('==')}<span style="background-color:${bg};border-radius:3px;border-bottom:1.5px solid ${border};box-decoration-break:clone;-webkit-box-decoration-break:clone">${inner}</span>${marker('==')}`;
  });

  // 8. Single-line Bold + Italic ***text*** (0.000px glyph advance drift via skewX + text-shadow)
  html = html.replace(
    /\*\*\*((?!\s)(?:(?!\*\*\*)[^\n])+?(?<!\s))\*\*\*/g,
    (_, inner: string) =>
      `${marker('***')}${wrapZeroDriftItalic(inner, boldShadow)}${marker('***')}`
  );

  // 9. Single-line Bold **text** (safely allows nested *italic* inside **bold**; 0.000px width drift)
  html = html.replace(
    /\*\*((?!\s)(?:(?!\*\*)[^\n])*?(?:\*[^*\n]+\*|[^\s*]))\*\*/g,
    (_, inner: string) => `${marker('**')}<span style="${boldShadow}">${inner}</span>${marker('**')}`
  );

  // 10. Single-line Discord-style Underline __text__
  html = html.replace(
    /__((?!\s)(?:(?!__)[^\n])+?(?<!\s))__/g,
    (_, inner: string) =>
      `${marker('__')}<span style="text-decoration:underline;text-underline-offset:2px">${inner}</span>${marker('__')}`
  );

  // 11. Single-line Italic *text* and _text_ (0.000px glyph advance drift via paint-only skewX)
  html = html.replace(
    /(?<!\*)\*((?!\s)[^*\n]+?(?<!\s))\*(?!\*)/g,
    (_, inner: string) => `${marker('*')}${wrapZeroDriftItalic(inner)}${marker('*')}`
  );
  html = html.replace(
    /(?<![A-Za-z0-9_])_((?!\s)[^_\n]+?(?<!\s))_(?![A-Za-z0-9_])/g,
    (_, inner: string) => `${marker('_')}${wrapZeroDriftItalic(inner)}${marker('_')}`
  );

  // 12. Single-line Strikethrough ~~text~~
  html = html.replace(
    /~~((?!\s)(?:(?!~~)[^\n])+?(?<!\s))~~/g,
    (_, inner: string) =>
      `${marker('~~')}<span style="text-decoration:line-through;opacity:0.75">${inner}</span>${marker('~~')}`
  );

  // 12b. Single-line Superscript ^text^ & Subscript ~text~ (paint-only transform -> 0.000px caret drift)
  html = html.replace(
    /\^((?!\s)[^\^\n]+?(?<!\s))\^/g,
    (_, inner: string) =>
      `${marker('^')}<span style="display:inline-block;transform:translateY(-0.24em) scale(0.84)">${inner}</span>${marker('^')}`
  );
  html = html.replace(
    /(?<!~)~((?!~|\s)[^~\n]+?(?<!\s))~(?!~)/g,
    (_, inner: string) =>
      `${marker('~')}<span style="display:inline-block;transform:translateY(0.22em) scale(0.84)">${inner}</span>${marker('~')}`
  );

  // 13. Discord line-level live accents (headings, subtext, quotes, inline bullets, inline numbered items)
  const accentMarkerColor = `var(--palette-primary, ${darkMode ? '#fbbf24' : '#d97706'})`;
  html = html.replace(
    /(^|\n)(#{1,6} )([^\n]*)/g,
    (_, br: string, hashes: string, rest: string) =>
      `${br}${marker(hashes)}<span style="${boldShadow}">${rest}</span>`
  );
  html = html.replace(
    /(^|\n)(-# )([^\n]*)/g,
    (_, br: string, prefix: string, rest: string) =>
      `${br}${marker(prefix)}<span style="opacity:0.65">${rest}</span>`
  );
  html = html.replace(
    /(^|\n)(&gt; )([^\n]*)/g,
    (_, br: string, prefix: string, rest: string) =>
      `${br}${marker(prefix)}<span style="opacity:0.88">${wrapZeroDriftItalic(rest)}</span>`
  );
  html = html.replace(
    /(^|\n)([ \t]*)([-*•] )([^\n]*)/g,
    (_, br: string, indent: string, bulletSym: string, rest: string) =>
      `${br}${indent}<span style="color:${accentMarkerColor};-webkit-text-fill-color:${accentMarkerColor};${boldShadow}">${bulletSym}</span>${rest}`
  );
  html = html.replace(
    /(^|\n)([ \t]*)(\d+[\.\)] )([^\n]*)/g,
    (_, br: string, indent: string, numSym: string, rest: string) =>
      `${br}${indent}<span style="color:${accentMarkerColor};-webkit-text-fill-color:${accentMarkerColor};${boldShadow}">${numSym}</span>${rest}`
  );

  // 14. Preserve trailing newline height to match <textarea>
  if (raw.endsWith('\n')) {
    html += '\u200b';
  }

  // 15. Restore protected math/code/link tokens
  html = html.replace(/\u0000LMD(\d+)\u0000/g, (_, idxStr: string) => {
    const idx = parseInt(idxStr, 10);
    return tokens[idx] || '';
  });

  return html;
}

/**
 * Strips inline OneNote markup tags ({color:...}, {hl:...}, ==, **, ~~) for clean plain-text export or search.
 */
export function stripRichTextMarkup(raw: string): string {
  if (!raw) return '';
  let out = raw;
  for (let i = 0; i < 3; i++) {
    out = out
      .replace(/\{color:#[0-9a-fA-F]{3,8}\}([\s\S]*?)\{\/color\}/g, '$1')
      .replace(/\{hl:#[0-9a-fA-F]{3,8}\}([\s\S]*?)\{\/hl\}/g, '$1');
  }
  out = out.replace(/==([^\n=]+?)==/g, '$1');
  return out;
}

/**
 * Strips specific inline tags from a snippet so replacing color/highlight doesn't stack redundant tags.
 */
function stripTagFromSnippet(snippet: string, tag: 'color' | 'hl'): string {
  if (tag === 'color') {
    let out = snippet;
    for (let i = 0; i < 3; i++) {
      out = out.replace(/\{color:#[0-9a-fA-F]{3,8}\}([\s\S]*?)\{\/color\}/g, '$1');
    }
    return out;
  }
  let out = snippet;
  for (let i = 0; i < 3; i++) {
    out = out.replace(/\{hl:#[0-9a-fA-F]{3,8}\}([\s\S]*?)\{\/hl\}/g, '$1');
  }
  out = out.replace(/==([^\n=]+?)==/g, '$1');
  return out;
}

function stripAllInlineFormatting(snippet: string): string {
  let out = stripTagFromSnippet(stripTagFromSnippet(snippet, 'color'), 'hl');
  out = out
    .replace(/\*\*\*([\s\S]*?)\*\*\*/g, '$1')
    .replace(/\*\*([\s\S]*?)\*\*/g, '$1')
    .replace(/__([\s\S]*?)__/g, '$1')
    .replace(/~~([\s\S]*?)~~/g, '$1')
    .replace(/\^((?!\s)[^\^\n]+?(?<!\s))\^/g, '$1')
    .replace(/(?<!~)~((?!~|\s)[^~\n]+?(?<!\s))~(?!~)/g, '$1')
    .replace(/(?<!\*)\*([^*\n]+?)\*(?!\*)/g, '$1')
    .replace(/(?<![A-Za-z0-9_])_([^_\n]+?)_(?![A-Za-z0-9_])/g, '$1')
    .replace(/`([^`\n]+?)`/g, '$1');
  return out;
}

/**
 * If a raw range [start, end] lies INSIDE an existing `{tag:#hex}...{/tag}`,
 * splits that enclosing tag cleanly around [start, end] so applying a new color/highlight
 * or erasing part of a highlight preserves the highlight on the untouched prefix/suffix!
 */
function splitEnclosingTagAroundRange(
  raw: string,
  start: number,
  end: number,
  tag: 'color' | 'hl'
): { raw: string; start: number; end: number } {
  const openRe = tag === 'color' ? /\{color:(#[0-9a-fA-F]{3,8})\}/g : /\{hl:(#[0-9a-fA-F]{3,8})\}/g;
  const closeToken = tag === 'color' ? '{/color}' : '{/hl}';

  // Find an enclosing tag pair whose inner range covers [start, end]
  let match: RegExpExecArray | null;
  while ((match = openRe.exec(raw)) !== null) {
    const openStart = match.index;
    const openEnd = openStart + match[0].length;
    const closeStart = raw.indexOf(closeToken, openEnd);
    if (closeStart === -1) break;
    const closeEnd = closeStart + closeToken.length;

    if (openEnd <= start && end <= closeStart) {
      const hex = match[1];
      const before = raw.slice(0, openStart);
      const leftInner = raw.slice(openEnd, start);
      const selected = raw.slice(start, end);
      const rightInner = raw.slice(end, closeStart);
      const after = raw.slice(closeEnd);

      const leftPart = leftInner.length > 0 ? `{${tag}:${hex}}${leftInner}${closeToken}` : '';
      const rightPart = rightInner.length > 0 ? `{${tag}:${hex}}${rightInner}${closeToken}` : '';

      const nextRaw = `${before}${leftPart}${selected}${rightPart}${after}`;
      const nextStart = before.length + leftPart.length;
      const nextEnd = nextStart + selected.length;
      return { raw: nextRaw, start: nextStart, end: nextEnd };
    }
  }

  // Also check `==...==` if tag === 'hl'
  if (tag === 'hl') {
    const eqRe = /==([^\n=]+?)==/g;
    let m: RegExpExecArray | null;
    while ((m = eqRe.exec(raw)) !== null) {
      const openStart = m.index;
      const openEnd = openStart + 2;
      const closeStart = openStart + m[0].length - 2;
      const closeEnd = openStart + m[0].length;
      if (openEnd <= start && end <= closeStart) {
        const before = raw.slice(0, openStart);
        const leftInner = raw.slice(openEnd, start);
        const selected = raw.slice(start, end);
        const rightInner = raw.slice(end, closeStart);
        const after = raw.slice(closeEnd);
        const leftPart = leftInner.length > 0 ? `==${leftInner}==` : '';
        const rightPart = rightInner.length > 0 ? `==${rightInner}==` : '';
        const nextRaw = `${before}${leftPart}${selected}${rightPart}${after}`;
        const nextStart = before.length + leftPart.length;
        const nextEnd = nextStart + selected.length;
        return { raw: nextRaw, start: nextStart, end: nextEnd };
      }
    }
  }

  return { raw, start, end };
}

/**
 * Applies inline formatting directly to a raw string range [start, end]
 * (e.g., from <textarea> or <input> selectionStart/selectionEnd).
 */
export function applyInlineFormatToRaw(
  raw: string,
  rawStart: number,
  rawEnd: number,
  action: InlineFormatAction
): { text: string; nextStart: number; nextEnd: number } {
  const start = Math.max(0, Math.min(rawStart, raw.length));
  const end = Math.max(start, Math.min(rawEnd, raw.length));
  if (start === end) {
    return { text: raw, nextStart: start, nextEnd: end };
  }

  const toggleWrap = (prefix: string, suffix: string) => {
    const selected = raw.slice(start, end);
    const before = raw.slice(0, start);
    const after = raw.slice(end);
    // Unwrap if surrounding already has prefix/suffix
    if (before.endsWith(prefix) && after.startsWith(suffix)) {
      const nextText = before.slice(0, -prefix.length) + selected + after.slice(suffix.length);
      return {
        text: nextText,
        nextStart: start - prefix.length,
        nextEnd: end - prefix.length,
      };
    }
    // Unwrap if selected itself starts and ends with prefix/suffix
    if (
      selected.startsWith(prefix) &&
      selected.endsWith(suffix) &&
      selected.length > prefix.length + suffix.length
    ) {
      const inner = selected.slice(prefix.length, -suffix.length);
      const nextText = before + inner + after;
      return {
        text: nextText,
        nextStart: start,
        nextEnd: start + inner.length,
      };
    }
    const nextText = `${before}${prefix}${selected}${suffix}${after}`;
    return {
      text: nextText,
      nextStart: start + prefix.length,
      nextEnd: end + prefix.length,
    };
  };

  switch (action.type) {
    case 'bold':
      return toggleWrap('**', '**');
    case 'italic':
      return toggleWrap('*', '*');
    case 'strike':
      return toggleWrap('~~', '~~');
    case 'code':
      return toggleWrap('`', '`');
    case 'color': {
      const split = splitEnclosingTagAroundRange(raw, start, end, 'color');
      const before = split.raw.slice(0, split.start);
      const inner = stripTagFromSnippet(split.raw.slice(split.start, split.end), 'color');
      const after = split.raw.slice(split.end);
      if (!action.value || !SAFE_HEX_RE.test(action.value)) {
        const nextText = `${before}${inner}${after}`;
        return { text: nextText, nextStart: before.length, nextEnd: before.length + inner.length };
      }
      const openTag = `{color:${action.value}}`;
      const closeTag = '{/color}';
      const nextText = `${before}${openTag}${inner}${closeTag}${after}`;
      return {
        text: nextText,
        nextStart: before.length + openTag.length,
        nextEnd: before.length + openTag.length + inner.length,
      };
    }
    case 'highlight': {
      const split = splitEnclosingTagAroundRange(raw, start, end, 'hl');
      const before = split.raw.slice(0, split.start);
      const inner = stripTagFromSnippet(split.raw.slice(split.start, split.end), 'hl');
      const after = split.raw.slice(split.end);
      if (!action.value || !SAFE_HEX_RE.test(action.value)) {
        const nextText = `${before}${inner}${after}`;
        return { text: nextText, nextStart: before.length, nextEnd: before.length + inner.length };
      }
      const openTag = `{hl:${action.value}}`;
      const closeTag = '{/hl}';
      const nextText = `${before}${openTag}${inner}${closeTag}${after}`;
      return {
        text: nextText,
        nextStart: before.length + openTag.length,
        nextEnd: before.length + openTag.length + inner.length,
      };
    }
    case 'clear': {
      let split = splitEnclosingTagAroundRange(raw, start, end, 'hl');
      split = splitEnclosingTagAroundRange(split.raw, split.start, split.end, 'color');
      const before = split.raw.slice(0, split.start);
      const inner = stripAllInlineFormatting(split.raw.slice(split.start, split.end));
      const after = split.raw.slice(split.end);
      const nextText = `${before}${inner}${after}`;
      return { text: nextText, nextStart: before.length, nextEnd: before.length + inner.length };
    }
  }
}

/**
 * Builds a character map from rendered plain-text character positions -> raw string character indices.
 * Allows selections made directly on rendered rich-text HTML (e.g. Floating Selection Bar & Highlighter Pen)
 * to map accurately back onto the underlying Markdown/token string.
 */
function buildPlainToRawIndices(raw: string): { plain: string; rawIdxForChar: number[] } {
  const rawIdxForChar: number[] = [];
  let plain = '';
  let i = 0;
  const n = raw.length;
  let atLineStart = true;

  while (i < n) {
    // Track line-start block prefixes rendered visually by renderOneNoteRichText
    if (atLineStart) {
      const lineRest = raw.slice(i);
      const headingPrefix = lineRest.match(/^(#{1,6})\s+(?=\S)/);
      if (headingPrefix) {
        i += headingPrefix[0].length;
        atLineStart = false;
        continue;
      }
      const quotePrefix = lineRest.match(/^>\s+/);
      if (quotePrefix) {
        i += quotePrefix[0].length;
        atLineStart = false;
        continue;
      }
      const bulletPrefix = lineRest.match(/^[ \t]*[-*•] (?=\S)/);
      if (bulletPrefix) {
        i += bulletPrefix[0].length;
        atLineStart = false;
        continue;
      }
      const numPrefix = lineRest.match(/^[ \t]*\d+[\.\)] (?=\S)/);
      if (numPrefix) {
        i += numPrefix[0].length;
        atLineStart = false;
        continue;
      }
    }

    if (raw[i] === '\n') {
      plain += '\n';
      rawIdxForChar.push(i);
      i += 1;
      atLineStart = true;
      continue;
    }
    atLineStart = false;

    // {color:#hex} or {hl:#hex}
    if (raw[i] === '{') {
      const rest = raw.slice(i);
      const openMatch = rest.match(/^\{(?:color|hl):#[0-9a-fA-F]{3,8}\}/);
      if (openMatch) {
        i += openMatch[0].length;
        continue;
      }
      if (rest.startsWith('{/color}')) {
        i += 8;
        continue;
      }
      if (rest.startsWith('{/hl}')) {
        i += 5;
        continue;
      }
    }

    // Markdown link [label](url) -> visible text is just label
    if (raw[i] === '[') {
      const rest = raw.slice(i);
      const linkMatch = rest.match(/^\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)/i);
      if (linkMatch) {
        const label = linkMatch[1];
        for (let k = 0; k < label.length; k++) {
          plain += label[k];
          rawIdxForChar.push(i + 1 + k);
        }
        i += linkMatch[0].length;
        continue;
      }
    }

    // Inline code `...`
    if (raw[i] === '`') {
      const closeIdx = raw.indexOf('`', i + 1);
      if (closeIdx > i + 1 && !raw.slice(i + 1, closeIdx).includes('\n')) {
        for (let k = i + 1; k < closeIdx; k++) {
          plain += raw[k];
          rawIdxForChar.push(k);
        }
        i = closeIdx + 1;
        continue;
      }
    }

    // Inline / display math $...$ or $$...$$ (skip outer $ delimiters so offsets stay close)
    if (raw[i] === '$') {
      if (raw[i + 1] === '$') {
        const closeIdx = raw.indexOf('$$', i + 2);
        if (closeIdx > i + 2) {
          for (let k = i + 2; k < closeIdx; k++) {
            plain += raw[k];
            rawIdxForChar.push(k);
          }
          i = closeIdx + 2;
          continue;
        }
      } else {
        const closeIdx = raw.indexOf('$', i + 1);
        if (closeIdx > i + 1 && !raw.slice(i + 1, closeIdx).includes('\n')) {
          for (let k = i + 1; k < closeIdx; k++) {
            plain += raw[k];
            rawIdxForChar.push(k);
          }
          i = closeIdx + 1;
          continue;
        }
      }
    }

    // Paired 2-char markers: ==, **, __, ~~
    const two = raw.slice(i, i + 2);
    if (two === '==' || two === '**' || two === '__' || two === '~~') {
      i += 2;
      continue;
    }

    // Single * italic delimiter when not surrounded by spaces on both sides
    if (raw[i] === '*') {
      const prev = i > 0 ? raw[i - 1] : ' ';
      const next = i + 1 < n ? raw[i + 1] : ' ';
      if (!(prev === ' ' && next === ' ')) {
        i += 1;
        continue;
      }
    }

    // Single _ italic pair (skip snake_case identifiers)
    if (raw[i] === '_' && (i === 0 || !/[A-Za-z0-9_]/.test(raw[i - 1]))) {
      const rest = raw.slice(i);
      const underMatch = rest.match(/^_([^\s_](?:[^_\n]*?[^\s_])?)_(?![A-Za-z0-9_])/);
      if (underMatch) {
        const inner = underMatch[1];
        for (let k = 0; k < inner.length; k++) {
          plain += inner[k];
          rawIdxForChar.push(i + 1 + k);
        }
        i += underMatch[0].length;
        continue;
      }
    }

    // Single ^ superscript or ~ subscript pair
    if (raw[i] === '^') {
      const rest = raw.slice(i);
      const supMatch = rest.match(/^\^((?!\s)[^\^\n]+?(?<!\s))\^/);
      if (supMatch) {
        const inner = supMatch[1];
        for (let k = 0; k < inner.length; k++) {
          plain += inner[k];
          rawIdxForChar.push(i + 1 + k);
        }
        i += supMatch[0].length;
        continue;
      }
    }
    if (raw[i] === '~' && raw[i + 1] !== '~') {
      const rest = raw.slice(i);
      const subMatch = rest.match(/^~((?!~|\s)[^~\n]+?(?<!\s))~(?!~)/);
      if (subMatch) {
        const inner = subMatch[1];
        for (let k = 0; k < inner.length; k++) {
          plain += inner[k];
          rawIdxForChar.push(i + 1 + k);
        }
        i += subMatch[0].length;
        continue;
      }
    }

    plain += raw[i];
    rawIdxForChar.push(i);
    i += 1;
  }

  return { plain, rawIdxForChar };
}

/**
 * Applies inline formatting to a plain-text offset range [plainStart, plainEnd]
 * computed from a rendered rich-text DOM element.
 */
export function applyInlineFormatToPlainRange(
  raw: string,
  plainStart: number,
  plainEnd: number,
  action: InlineFormatAction,
  selectedTextHint?: string
): string {
  const { plain, rawIdxForChar } = buildPlainToRawIndices(raw);
  if (rawIdxForChar.length === 0) return raw;

  let pStart = Math.max(0, Math.min(plainStart, plain.length));
  let pEnd = Math.max(pStart, Math.min(plainEnd, plain.length));

  // Verify alignment with selectedTextHint if provided (helps when KaTeX renders extra characters)
  if (selectedTextHint && selectedTextHint.trim().length > 0) {
    const cleanHint = selectedTextHint.replace(/\r/g, '');
    const sliceAtOffset = plain.slice(pStart, pEnd);
    if (sliceAtOffset !== cleanHint) {
      // Search near pStart first
      const searchFrom = Math.max(0, pStart - 25);
      const foundNear = plain.indexOf(cleanHint, searchFrom);
      if (foundNear !== -1 && Math.abs(foundNear - pStart) < 120) {
        pStart = foundNear;
        pEnd = foundNear + cleanHint.length;
      } else {
        const foundAny = plain.indexOf(cleanHint);
        if (foundAny !== -1) {
          pStart = foundAny;
          pEnd = foundAny + cleanHint.length;
        }
      }
    }
  }

  if (pStart >= pEnd || pStart >= rawIdxForChar.length) return raw;

  const rawStart = rawIdxForChar[pStart];
  const lastCharRawIdx = rawIdxForChar[Math.min(pEnd - 1, rawIdxForChar.length - 1)];
  const rawEnd = lastCharRawIdx + 1;

  // Handle erasing highlight when rawStart..rawEnd overlaps partial highlights
  if (action.type === 'highlight' && action.value === null) {
    return eraseHighlightInRawRange(raw, rawStart, rawEnd);
  }

  return applyInlineFormatToRaw(raw, rawStart, rawEnd, action).text;
}

/**
 * Removes any highlight overlapping [rawStart, rawEnd], preserving un-erased portions cleanly.
 */
function eraseHighlightInRawRange(raw: string, rawStart: number, rawEnd: number): string {
  // First try splitting an enclosing tag
  const split = splitEnclosingTagAroundRange(raw, rawStart, rawEnd, 'hl');
  const before = split.raw.slice(0, split.start);
  const middle = stripTagFromSnippet(split.raw.slice(split.start, split.end), 'hl');
  const after = split.raw.slice(split.end);
  let result = `${before}${middle}${after}`;

  // Clean up any empty highlight tags left behind
  result = result.replace(/\{hl:#[0-9a-fA-F]{3,8}\}\{\/hl\}/g, '').replace(/====/g, '');
  return result;
}

/**
 * Erases a single clicked highlight span at a plain-text character offset (used when clicking a <mark> in Eraser mode).
 */
export function eraseHighlightAtPlainOffset(raw: string, plainOffset: number): string {
  const { rawIdxForChar } = buildPlainToRawIndices(raw);
  if (rawIdxForChar.length === 0) return raw;
  const clamped = Math.max(0, Math.min(plainOffset, rawIdxForChar.length - 1));
  const rawPos = rawIdxForChar[clamped];

  // Check {hl:#hex}...{/hl}
  const hlRe = /\{hl:(#[0-9a-fA-F]{3,8})\}([\s\S]*?)\{\/hl\}/g;
  let m: RegExpExecArray | null;
  while ((m = hlRe.exec(raw)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (rawPos >= start && rawPos < end) {
      return raw.slice(0, start) + m[2] + raw.slice(end);
    }
  }

  // Check ==...==
  const eqRe = /==([^\n=]+?)==/g;
  while ((m = eqRe.exec(raw)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (rawPos >= start && rawPos < end) {
      return raw.slice(0, start) + m[1] + raw.slice(end);
    }
  }

  return raw;
}

const BLOCK_LINE_TAGS = new Set(['DIV', 'P', 'BLOCKQUOTE', 'LI', 'TR']);

function isIgnoredRichChild(el: HTMLElement): boolean {
  return el.classList.contains('katex-mathml') || el.classList.contains('select-none');
}

/**
 * Computes plain-text character offset within `rootEl` for a DOM (node, offset) point,
 * treating `<br>` and block-line boundaries as `\n` and skipping non-selectable visual markers.
 */
export function getPlainOffsetInElement(rootEl: HTMLElement, targetNode: Node, targetOffset: number): number {
  const range = document.createRange();
  range.selectNodeContents(rootEl);
  try {
    range.setEnd(targetNode, targetOffset);
  } catch {
    return 0;
  }
  const fragment = range.cloneContents();
  let count = 0;
  let hasEmittedContent = false;
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const len = (node.textContent || '').length;
      if (len > 0) {
        count += len;
        hasEmittedContent = true;
      }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (el.tagName === 'BR') {
        count += 1;
        hasEmittedContent = true;
        return;
      }
      if (isIgnoredRichChild(el)) return;
      // Count line break between consecutive rendered block rows (headings, inline bullets, blockquotes)
      const isLineBlock =
        BLOCK_LINE_TAGS.has(el.tagName) &&
        !el.classList.contains('space-y-0.5') &&
        !el.classList.contains('flex-1');
      if (isLineBlock && hasEmittedContent) {
        count += 1;
      }
      for (let i = 0; i < el.childNodes.length; i++) {
        walk(el.childNodes[i]);
      }
    }
  };
  for (let i = 0; i < fragment.childNodes.length; i++) {
    walk(fragment.childNodes[i]);
  }
  return count;
}

/**
 * Maps a plain-text character offset (e.g. from a rendered rich-text element) back to the
 * corresponding character offset in the raw Markdown / rich-text source string.
 */
export function mapPlainOffsetToRaw(raw: string, plainOffset: number): number {
  if (!raw) return 0;
  if (plainOffset <= 0) return 0;
  const { plain, rawIdxForChar } = buildPlainToRawIndices(raw);
  if (plainOffset >= plain.length || plainOffset >= rawIdxForChar.length) {
    return raw.length;
  }
  return rawIdxForChar[plainOffset] ?? raw.length;
}

function collectVisibleTextNodes(rootEl: HTMLElement): Text[] {
  const nodes: Text[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const textNode = node as Text;
      if ((textNode.textContent || '').length > 0) {
        nodes.push(textNode);
      }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (isIgnoredRichChild(el)) return;
      for (let i = 0; i < el.childNodes.length; i++) {
        walk(el.childNodes[i]);
      }
    }
  };
  walk(rootEl);
  return nodes;
}

function resolveCaretOffsetGeometrically(
  rootEl: HTMLElement,
  clientX: number,
  clientY: number
): { node: Text; offset: number } | null {
  const textNodes = collectVisibleTextNodes(rootEl);
  if (textNodes.length === 0) return null;

  const range = document.createRange();
  type SegmentHit = {
    node: Text;
    rect: DOMRect;
    vDist: number;
    hDist: number;
  };
  const candidates: SegmentHit[] = [];

  for (let i = 0; i < textNodes.length; i++) {
    const node = textNodes[i];
    range.selectNodeContents(node);
    const rects = range.getClientRects();
    for (let r = 0; r < rects.length; r++) {
      const rect = rects[r];
      if (rect.width === 0 && rect.height === 0) continue;
      const vDist =
        clientY < rect.top
          ? rect.top - clientY
          : clientY > rect.bottom
          ? clientY - rect.bottom
          : 0;
      const hDist =
        clientX < rect.left
          ? rect.left - clientX
          : clientX > rect.right
          ? clientX - rect.right
          : 0;
      candidates.push({ node, rect, vDist, hDist });
    }
  }

  if (candidates.length === 0) return null;

  // Pick the closest visual line vertically, then closest text segment horizontally on that line
  let best = candidates[0];
  for (let i = 1; i < candidates.length; i++) {
    const c = candidates[i];
    if (
      c.vDist < best.vDist - 1.5 ||
      (Math.abs(c.vDist - best.vDist) <= 1.5 && c.hDist < best.hDist)
    ) {
      best = c;
    }
  }

  const targetNode = best.node;
  const len = targetNode.length;
  if (len === 0) return { node: targetNode, offset: 0 };

  // Find exact character boundary inside targetNode on the clicked visual line
  let bestCharOffset = 0;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let idx = 0; idx < len; idx++) {
    range.setStart(targetNode, idx);
    range.setEnd(targetNode, idx + 1);
    const charRect = range.getBoundingClientRect();
    if (charRect.width === 0 && charRect.height === 0) continue;

    const vDist =
      clientY < charRect.top
        ? charRect.top - clientY
        : clientY > charRect.bottom
        ? clientY - charRect.bottom
        : 0;
    const midX = (charRect.left + charRect.right) / 2;
    const hDist =
      clientX < charRect.left
        ? charRect.left - clientX
        : clientX > charRect.right
        ? clientX - charRect.right
        : Math.abs(clientX - midX) * 0.25;

    const score = vDist * 1000 + hDist;
    if (score < bestScore) {
      bestScore = score;
      bestCharOffset = clientX >= midX ? idx + 1 : idx;
    }
  }

  return { node: targetNode, offset: Math.max(0, Math.min(len, bestCharOffset)) };
}

/**
 * Resolves the exact plain-text character offset inside `rootEl` at viewport coordinates
 * `(clientX, clientY)` so clicking a rendered rich-text block places the editor caret
 * directly where the user clicked instead of jumping to index 0.
 */
export function getCaretPlainOffsetFromClick(
  rootEl: HTMLElement,
  clientX: number,
  clientY: number
): number | null {
  try {
    // 1. Try native caretRangeFromPoint / caretPositionFromPoint ONLY when it lands on a real visible Text node
    //    near the clicked coordinates (guards against Chromium returning (rootEl, 0) on padding or line ends).
    let hitNode: Node | null = null;
    let hitOffset = 0;

    const docAny = document as Document & {
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
      caretPositionFromPoint?: (
        x: number,
        y: number
      ) => { offsetNode: Node; offset: number } | null;
    };

    if (typeof docAny.caretRangeFromPoint === 'function') {
      const range = docAny.caretRangeFromPoint(clientX, clientY);
      if (range) {
        hitNode = range.startContainer;
        hitOffset = range.startOffset;
      }
    } else if (typeof docAny.caretPositionFromPoint === 'function') {
      const pos = docAny.caretPositionFromPoint(clientX, clientY);
      if (pos) {
        hitNode = pos.offsetNode;
        hitOffset = pos.offset;
      }
    }

    if (
      hitNode &&
      hitNode.nodeType === Node.TEXT_NODE &&
      rootEl.contains(hitNode) &&
      !hitNode.parentElement?.closest?.('.katex-mathml, .select-none')
    ) {
      const textNode = hitNode as Text;
      const checkRange = document.createRange();
      const idx = Math.max(0, Math.min(hitOffset, Math.max(0, textNode.length - 1)));
      if (textNode.length > 0) {
        checkRange.setStart(textNode, idx);
        checkRange.setEnd(textNode, Math.min(textNode.length, idx + 1));
        const r = checkRange.getBoundingClientRect();
        const withinVertical = clientY >= r.top - 12 && clientY <= r.bottom + 12;
        const withinHorizontal = clientX >= r.left - 24 && clientX <= r.right + 24;
        if (withinVertical && withinHorizontal) {
          return getPlainOffsetInElement(rootEl, textNode, hitOffset);
        }
      }
    }

    // 2. Geometric character-rect hit test (handles line ends, multi-line gaps, padding, inline spans & KaTeX)
    const geo = resolveCaretOffsetGeometrically(rootEl, clientX, clientY);
    if (geo) {
      return getPlainOffsetInElement(rootEl, geo.node, geo.offset);
    }

    // 3. Final fallback when clicking in trailing whitespace of an empty/minimal block
    const rect = rootEl.getBoundingClientRect();
    if (clientX >= rect.left && clientY >= rect.top && clientY <= rect.bottom) {
      return getPlainOffsetInElement(rootEl, rootEl, rootEl.childNodes.length);
    }
  } catch {
    // ignore DOM range errors
  }
  return null;
}

// ============================================================================
// Google Docs / Google Notes Hierarchical Numbered List Engine
// Level 0: 1. 2. 3.
// Level 1: a. b. c.
// Level 2: i. ii. iii.
// Level 3: 1. 2. 3.
// ============================================================================
function toAlphaLabel(n: number): string {
  let num = Math.max(1, n);
  let out = '';
  while (num > 0) {
    num -= 1;
    out = String.fromCharCode(97 + (num % 26)) + out;
    num = Math.floor(num / 26);
  }
  return out;
}

function toRomanLower(n: number): string {
  const map: Array<[number, string]> = [
    [1000, 'm'],
    [900, 'cm'],
    [500, 'd'],
    [400, 'cd'],
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ];
  let rem = Math.max(1, Math.min(3999, n));
  let res = '';
  for (const [val, sym] of map) {
    while (rem >= val) {
      res += sym;
      rem -= val;
    }
  }
  return res;
}

function fromRomanLower(roman: string): number | null {
  const s = roman.toLowerCase();
  if (!/^[ivxlcdm]+$/.test(s)) return null;
  const vals: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const cur = vals[s[i]];
    const next = i + 1 < s.length ? vals[s[i + 1]] : 0;
    if (cur < next) total -= cur;
    else total += cur;
  }
  if (total < 1 || total > 3999) return null;
  return toRomanLower(total) === s ? total : null;
}

export interface ParsedNumberedPrefix {
  style: 'number' | 'alpha' | 'roman';
  start: number;
  rest: string;
}

/**
 * Parses arbitrary numbered list prefixes typed at the start of a paragraph:
 * - Decimal numbers: `1. `, `2. `, `15. `, `3) `
 * - Lowercase alphabet: `a. `, `b. `, `c) ` (`i. ` defaults to roman 1)
 * - Canonical lowercase Roman numerals: `i. `, `ii. `, `iii. `, `iv. `, `vi) `
 */
export function parseNumberedListPrefix(text: string): ParsedNumberedPrefix | null {
  const numMatch = text.match(/^(\d{1,3})[\.\)] ([\s\S]*)$/);
  if (numMatch) {
    const num = parseInt(numMatch[1], 10);
    if (num >= 1 && num <= 999) {
      return { style: 'number', start: num, rest: numMatch[2] };
    }
  }

  const singleAlphaMatch = text.match(/^([a-z])[\.\)] ([\s\S]*)$/);
  if (singleAlphaMatch) {
    const ch = singleAlphaMatch[1];
    if (ch === 'i') {
      return { style: 'roman', start: 1, rest: singleAlphaMatch[2] };
    }
    return { style: 'alpha', start: ch.charCodeAt(0) - 96, rest: singleAlphaMatch[2] };
  }

  const romanMatch = text.match(/^([ivxlcdm]{2,7})[\.\)] ([\s\S]*)$/);
  if (romanMatch) {
    const val = fromRomanLower(romanMatch[1]);
    if (val !== null) {
      return { style: 'roman', start: val, rest: romanMatch[2] };
    }
  }

  return null;
}

export function computeGoogleNumberedLabels(
  items: Array<{ indent?: number }>,
  startOffset = 0,
  baseStyle: 'number' | 'alpha' | 'roman' = 'number'
): string[] {
  const styleOrder: Array<'number' | 'alpha' | 'roman'> =
    baseStyle === 'alpha'
      ? ['alpha', 'roman', 'number']
      : baseStyle === 'roman'
      ? ['roman', 'number', 'alpha']
      : ['number', 'alpha', 'roman'];

  const counters = [Math.max(0, startOffset), 0, 0, 0];
  return items.map((item) => {
    const level = Math.min(3, Math.max(0, item.indent || 0));
    counters[level] += 1;
    for (let d = level + 1; d < counters.length; d++) {
      counters[d] = 0;
    }
    const count = counters[level];
    const kind = styleOrder[level % 3];
    if (kind === 'alpha') return `${toAlphaLabel(count)}.`;
    if (kind === 'roman') return `${toRomanLower(count)}.`;
    return `${count}.`;
  });
}

// ============================================================================
// Multi-Line Markdown Paste Parser -> Native OneNote NoteBlock[]
// ============================================================================
export function shouldParsePastedMarkdown(text: string): boolean {
  if (!text || !text.includes('\n')) return false;
  if (containsMarkdownTable(text)) return true;
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  return lines.some(
    (line) =>
      /^#{1,6}\s+\S/.test(line) ||
      /^\s*[-*•]\s+#{1,6}\s+\S/.test(line) ||
      /^\s*(?:\*{3,}|-{3,}|_{3,})\s*$/.test(line) ||
      /^\s*[-*+]\s+\[[ xX]\]\s+/.test(line) ||
      /^\s*[-*+]\s+\S/.test(line) ||
      /^\s*(?:\d{1,3}|[a-z]|[ivxlcdm]{2,7})[\.\)]\s+\S/.test(line) ||
      /^>\s+\S/.test(line) ||
      /^```/.test(line.trim()) ||
      isPipeTableRow(line)
  );
}

const DIAGRAM_PALETTE = ['#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#f472b6', '#fb923c', '#22d3ee'];
const VALID_DIAGRAM_SHAPES = new Set<DiagramShapeType>(['rect', 'rounded', 'diamond', 'ellipse', 'pill']);
const VALID_DIAGRAM_PORTS = new Set<DiagramPortSide>(['top', 'right', 'bottom', 'left']);
const VALID_DRAWING_TEMPLATES = new Set<DrawingPaperTemplate>(['blank', 'dots', 'grid', 'ruled', 'cornell']);
const VALID_DRAWING_SURFACES = new Set<DrawingSurfaceTheme>(['auto', 'light', 'dark', 'cream']);
const VALID_DRAWING_PENS = new Set<DrawingPenType>(['fountain', 'ballpoint', 'pencil', 'highlighter']);
const VALID_DRAWING_SHAPES = new Set<DrawingShapeKind>(['line', 'arrow', 'rect', 'ellipse', 'triangle']);

function safeParseVisualJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/,\s*([}\]])/g, '$1');
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    // Attempt extracting outermost JSON object if extra prose crept inside fence
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(cleaned.slice(start, end + 1));
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function parseDiagramJsonBlock(rawJson: string, nextId: (prefix: string) => string): DiagramData | null {
  const parsed = safeParseVisualJson(rawJson);
  if (!parsed) return null;

  const rawNodes = Array.isArray(parsed.nodes) ? parsed.nodes : [];
  if (rawNodes.length === 0) return null;

  const rawEdges = Array.isArray(parsed.edges) ? parsed.edges : [];
  const idMap = new Map<string, string>();
  let needsAutoLayout = false;

  const prelimNodes: Array<{
    id: string;
    label: string;
    shape: DiagramShapeType;
    color: string;
    x?: number;
    y?: number;
    w: number;
    h: number;
  }> = [];

  rawNodes.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const origId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `n${idx + 1}`;
    const safeId = nextId('dn');
    idMap.set(origId, safeId);

    const label = String(obj.label ?? obj.text ?? obj.name ?? `Node ${idx + 1}`).trim() || `Node ${idx + 1}`;
    const rawShape = String(obj.shape ?? 'rounded').toLowerCase() as DiagramShapeType;
    const shape: DiagramShapeType = VALID_DIAGRAM_SHAPES.has(rawShape) ? rawShape : 'rounded';
    const rawColor = typeof obj.color === 'string' && SAFE_HEX_RE.test(obj.color.trim())
      ? obj.color.trim()
      : DIAGRAM_PALETTE[idx % DIAGRAM_PALETTE.length];

    const estWidth = Math.max(132, Math.min(220, Math.round(label.length * 7.6 + 44)));
    const w = typeof obj.w === 'number' && Number.isFinite(obj.w) ? Math.max(96, Math.min(320, obj.w)) : estWidth;
    const h = typeof obj.h === 'number' && Number.isFinite(obj.h) ? Math.max(44, Math.min(180, obj.h)) : shape === 'diamond' ? 76 : 56;
    const x = typeof obj.x === 'number' && Number.isFinite(obj.x) ? obj.x : undefined;
    const y = typeof obj.y === 'number' && Number.isFinite(obj.y) ? obj.y : undefined;
    if (x === undefined || y === undefined) {
      needsAutoLayout = true;
    }

    prelimNodes.push({ id: safeId, label, shape, color: rawColor, x, y, w, h });
  });

  if (prelimNodes.length === 0) return null;

  // Check if explicit coordinates heavily overlap -> trigger clean auto-layout
  if (!needsAutoLayout && prelimNodes.length >= 2) {
    let overlapCount = 0;
    for (let a = 0; a < prelimNodes.length; a++) {
      for (let b = a + 1; b < prelimNodes.length; b++) {
        const na = prelimNodes[a];
        const nb = prelimNodes[b];
        if (
          Math.abs((na.x ?? 0) - (nb.x ?? 0)) < 48 &&
          Math.abs((na.y ?? 0) - (nb.y ?? 0)) < 32
        ) {
          overlapCount++;
        }
      }
    }
    if (overlapCount > 0) needsAutoLayout = true;
  }

  // Normalize edges first so topological layering can use them
  const normalizedEdges: DiagramEdge[] = [];
  rawEdges.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const rawFrom = String(obj.from ?? obj.source ?? '').trim();
    const rawTo = String(obj.to ?? obj.target ?? '').trim();
    const fromId = idMap.get(rawFrom);
    const toId = idMap.get(rawTo);
    if (!fromId || !toId || fromId === toId) return;

    const rawFromPort = String(obj.fromPort ?? '').toLowerCase() as DiagramPortSide;
    const rawToPort = String(obj.toPort ?? '').toLowerCase() as DiagramPortSide;
    const rawRouteStyle = String(obj.routeStyle ?? '').toLowerCase();
    const rawFromOffset = Number(obj.fromOffset);
    const rawToOffset = Number(obj.toOffset);

    normalizedEdges.push({
      id: nextId('de'),
      from: fromId,
      to: toId,
      fromPort: VALID_DIAGRAM_PORTS.has(rawFromPort) ? rawFromPort : undefined,
      toPort: VALID_DIAGRAM_PORTS.has(rawToPort) ? rawToPort : undefined,
      ...(Number.isFinite(rawFromOffset)
        ? { fromOffset: Math.max(0.1, Math.min(0.9, rawFromOffset)) }
        : {}),
      ...(Number.isFinite(rawToOffset)
        ? { toOffset: Math.max(0.1, Math.min(0.9, rawToOffset)) }
        : {}),
      ...(rawRouteStyle === 'orthogonal' || rawRouteStyle === 'bezier'
        ? { routeStyle: rawRouteStyle }
        : {}),
      label: typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : undefined,
      dashed: Boolean(obj.dashed),
      arrowEnd: obj.arrowEnd === false ? false : true,
      arrowStart: Boolean(obj.arrowStart),
    });
  });

  // Compute clean layered auto-layout when needed
  let finalNodes: DiagramNode[];
  if (needsAutoLayout) {
    const incoming = new Map<string, number>();
    const outgoing = new Map<string, string[]>();
    prelimNodes.forEach((n) => {
      incoming.set(n.id, 0);
      outgoing.set(n.id, []);
    });
    normalizedEdges.forEach((e) => {
      outgoing.get(e.from)?.push(e.to);
      incoming.set(e.to, (incoming.get(e.to) || 0) + 1);
    });

    const layerOf = new Map<string, number>();
    const queue: string[] = [];
    prelimNodes.forEach((n) => {
      if ((incoming.get(n.id) || 0) === 0) {
        layerOf.set(n.id, 0);
        queue.push(n.id);
      }
    });
    if (queue.length === 0) {
      layerOf.set(prelimNodes[0].id, 0);
      queue.push(prelimNodes[0].id);
    }

    let safety = 0;
    while (queue.length > 0 && safety < prelimNodes.length * 6) {
      safety++;
      const cur = queue.shift()!;
      const curLayer = layerOf.get(cur) ?? 0;
      const children = outgoing.get(cur) || [];
      for (const child of children) {
        const nextLayer = curLayer + 1;
        if (!layerOf.has(child) || (layerOf.get(child)! < nextLayer && nextLayer < prelimNodes.length)) {
          layerOf.set(child, nextLayer);
          queue.push(child);
        }
      }
    }

    // Assign any disconnected or cyclic nodes cleanly
    prelimNodes.forEach((n, idx) => {
      if (!layerOf.has(n.id)) {
        layerOf.set(n.id, Math.floor(idx / 3));
      }
    });

    const layers = new Map<number, typeof prelimNodes>();
    prelimNodes.forEach((n) => {
      const l = layerOf.get(n.id) ?? 0;
      const arr = layers.get(l) || [];
      arr.push(n);
      layers.set(l, arr);
    });

    const sortedLayers = Array.from(layers.keys()).sort((a, b) => a - b);
    const canvasWidth = 760;
    const rowGap = 112;
    const colGap = 40;
    const placed = new Map<string, { x: number; y: number }>();

    sortedLayers.forEach((layerKey, rowIdx) => {
      const rowNodes = layers.get(layerKey) || [];
      const totalRowWidth =
        rowNodes.reduce((sum, n) => sum + n.w, 0) + Math.max(0, rowNodes.length - 1) * colGap;
      let cursorX = Math.max(36, Math.round((canvasWidth - totalRowWidth) / 2));
      const y = 36 + rowIdx * rowGap;
      rowNodes.forEach((n) => {
        placed.set(n.id, { x: cursorX, y });
        cursorX += n.w + colGap;
      });
    });

    finalNodes = prelimNodes.map((n) => {
      const pos = placed.get(n.id) || { x: 48, y: 48 };
      return {
        id: n.id,
        label: n.label,
        shape: n.shape,
        color: n.color,
        x: pos.x,
        y: pos.y,
        w: n.w,
        h: n.h,
      };
    });
  } else {
    finalNodes = prelimNodes.map((n) => ({
      id: n.id,
      label: n.label,
      shape: n.shape,
      color: n.color,
      x: n.x ?? 48,
      y: n.y ?? 48,
      w: n.w,
      h: n.h,
    }));
  }

  // Auto-select crisp edge ports when omitted based on relative node centers
  const nodeById = new Map(finalNodes.map((n) => [n.id, n]));
  const finalEdges: DiagramEdge[] = normalizedEdges.map((e) => {
    if (e.fromPort && e.toPort) return e;
    const a = nodeById.get(e.from);
    const b = nodeById.get(e.to);
    if (!a || !b) return e;
    const dx = b.x + b.w / 2 - (a.x + a.w / 2);
    const dy = b.y + b.h / 2 - (a.y + a.h / 2);
    let fromPort: DiagramPortSide = 'bottom';
    let toPort: DiagramPortSide = 'top';
    if (Math.abs(dx) > Math.abs(dy) * 1.15) {
      fromPort = dx >= 0 ? 'right' : 'left';
      toPort = dx >= 0 ? 'left' : 'right';
    } else if (dy < 0) {
      fromPort = 'top';
      toPort = 'bottom';
    }
    return {
      ...e,
      fromPort: e.fromPort || fromPort,
      toPort: e.toPort || toPort,
    };
  });

  const maxBottom = finalNodes.reduce((m, n) => Math.max(m, n.y + n.h), 240);
  const requestedHeight =
    typeof parsed.height === 'number' && Number.isFinite(parsed.height) ? parsed.height : maxBottom + 64;

  const defaultRouteStyleRaw = String(parsed.defaultRouteStyle ?? '').toLowerCase();

  return {
    title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : 'Interactive Diagram',
    height: Math.max(300, Math.min(680, Math.round(requestedHeight))),
    ...(defaultRouteStyleRaw === 'orthogonal' || defaultRouteStyleRaw === 'bezier'
      ? { defaultRouteStyle: defaultRouteStyleRaw }
      : {}),
    nodes: finalNodes,
    edges: finalEdges,
  };
}

function parseDrawingJsonBlock(rawJson: string, nextId: (prefix: string) => string): DrawingData | null {
  const parsed = safeParseVisualJson(rawJson);
  if (!parsed) return null;

  const rawStrokes = Array.isArray(parsed.strokes) ? parsed.strokes : [];
  const rawShapes = Array.isArray(parsed.shapes) ? parsed.shapes : [];
  const rawTexts = Array.isArray(parsed.texts) ? parsed.texts : [];

  if (rawStrokes.length === 0 && rawShapes.length === 0 && rawTexts.length === 0) {
    return null;
  }

  const strokes: DrawingStroke[] = [];
  rawStrokes.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const rawPts = Array.isArray(obj.points) ? obj.points : [];
    const points = rawPts
      .map((pt) => {
        if (!pt || typeof pt !== 'object') return null;
        const pObj = pt as Record<string, unknown>;
        const x = Number(pObj.x);
        const y = Number(pObj.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        const p = typeof pObj.p === 'number' && Number.isFinite(pObj.p) ? Math.max(0.1, Math.min(1, pObj.p)) : undefined;
        return p !== undefined ? { x, y, p } : { x, y };
      })
      .filter((pt): pt is { x: number; y: number; p?: number } => pt !== null);

    if (points.length < 2) return;
    const rawPen = String(obj.pen ?? 'fountain').toLowerCase() as DrawingPenType;
    const color =
      typeof obj.color === 'string' && SAFE_HEX_RE.test(obj.color.trim())
        ? obj.color.trim()
        : DIAGRAM_PALETTE[idx % DIAGRAM_PALETTE.length];
    const size = typeof obj.size === 'number' && Number.isFinite(obj.size) ? Math.max(1, Math.min(28, obj.size)) : 3;
    const opacity =
      typeof obj.opacity === 'number' && Number.isFinite(obj.opacity)
        ? Math.max(0.1, Math.min(1, obj.opacity))
        : undefined;

    strokes.push({
      id: nextId('ds'),
      pen: VALID_DRAWING_PENS.has(rawPen) ? rawPen : 'fountain',
      color,
      size,
      opacity,
      points,
    });
  });

  const shapes: DrawingShape[] = [];
  rawShapes.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const rawKind = String(obj.kind ?? obj.type ?? 'rect').toLowerCase() as DrawingShapeKind;
    const x1 = Number(obj.x1);
    const y1 = Number(obj.y1);
    const x2 = Number(obj.x2);
    const y2 = Number(obj.y2);
    if (![x1, y1, x2, y2].every(Number.isFinite)) return;
    const color =
      typeof obj.color === 'string' && SAFE_HEX_RE.test(obj.color.trim())
        ? obj.color.trim()
        : DIAGRAM_PALETTE[idx % DIAGRAM_PALETTE.length];
    const size = typeof obj.size === 'number' && Number.isFinite(obj.size) ? Math.max(1, Math.min(18, obj.size)) : 2.5;
    const fill =
      typeof obj.fill === 'string' && SAFE_HEX_RE.test(obj.fill.trim()) ? obj.fill.trim() : undefined;
    const opacity =
      typeof obj.opacity === 'number' && Number.isFinite(obj.opacity)
        ? Math.max(0.1, Math.min(1, obj.opacity))
        : undefined;

    shapes.push({
      id: nextId('dsh'),
      kind: VALID_DRAWING_SHAPES.has(rawKind) ? rawKind : 'rect',
      x1,
      y1,
      x2,
      y2,
      color,
      size,
      fill,
      opacity,
    });
  });

  const texts: DrawingTextItem[] = [];
  rawTexts.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const x = Number(obj.x);
    const y = Number(obj.y);
    const text = String(obj.text ?? obj.label ?? '').trim();
    if (!Number.isFinite(x) || !Number.isFinite(y) || !text) return;
    const color =
      typeof obj.color === 'string' && SAFE_HEX_RE.test(obj.color.trim()) ? obj.color.trim() : '#e2e8f0';
    const fontSize =
      typeof obj.fontSize === 'number' && Number.isFinite(obj.fontSize)
        ? Math.max(10, Math.min(40, obj.fontSize))
        : 15;

    texts.push({
      id: nextId('dt'),
      x,
      y,
      text,
      color,
      fontSize,
    });
  });

  if (strokes.length === 0 && shapes.length === 0 && texts.length === 0) {
    return null;
  }

  const rawTemplate = String(parsed.template ?? 'dots').toLowerCase() as DrawingPaperTemplate;
  const rawSurface = String(parsed.surface ?? 'auto').toLowerCase() as DrawingSurfaceTheme;
  const requestedHeight =
    typeof parsed.height === 'number' && Number.isFinite(parsed.height) ? parsed.height : 380;

  return {
    title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : 'Sketch',
    height: Math.max(260, Math.min(720, Math.round(requestedHeight))),
    template: VALID_DRAWING_TEMPLATES.has(rawTemplate) ? rawTemplate : 'dots',
    surface: VALID_DRAWING_SURFACES.has(rawSurface) ? rawSurface : 'auto',
    strokes,
    shapes: shapes.length > 0 ? shapes : undefined,
    texts: texts.length > 0 ? texts : undefined,
  };
}

const STANDALONE_MD_IMAGE_RE = /^!\[([^\]]*)\]\(((?:data:image\/[a-zA-Z0-9.+-]+;base64,[^\s)]+|https?:\/\/[^\s)]+))\)\s*$/;

export function parseMarkdownToNoteBlocks(markdown: string): NoteBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: NoteBlock[] = [];
  const baseTs = Date.now();
  let seq = 0;
  const nextId = (prefix: string) => `${prefix}-${baseTs}-${seq++}-${Math.random().toString(36).slice(2, 5)}`;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // 0. Standalone Markdown image ![caption](url) -> native image block
    const imgMatch = trimmed.match(STANDALONE_MD_IMAGE_RE);
    if (imgMatch) {
      blocks.push({
        id: nextId('b'),
        type: 'image',
        content: '',
        imageUrl: imgMatch[2],
        caption: imgMatch[1].trim() || undefined,
        width: 85,
      });
      i++;
      continue;
    }

    // 1. Fenced code block ```lang (plus native aether-diagram / diagram / aether-drawing / drawing blocks)
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim() || 'python';
      const langLower = lang.toLowerCase();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing ```
      const body = codeLines.join('\n');

      if (langLower === 'aether-diagram' || langLower === 'diagram') {
        const diagramData = parseDiagramJsonBlock(body, nextId);
        if (diagramData) {
          blocks.push({
            id: nextId('b'),
            type: 'diagram',
            content: diagramData.title || 'Interactive Diagram',
            diagramData,
          });
          continue;
        }
      }

      if (langLower === 'aether-drawing' || langLower === 'drawing') {
        const drawingData = parseDrawingJsonBlock(body, nextId);
        if (drawingData) {
          blocks.push({
            id: nextId('b'),
            type: 'drawing',
            content: drawingData.title || 'Sketch',
            drawingData,
          });
          continue;
        }
      }

      blocks.push({
        id: nextId('b'),
        type: 'code',
        language: lang,
        content: body,
      });
      continue;
    }

    // 1.5. Standalone Horizontal Divider (***, ---, or ___)
    if (/^(?:\*{3,}|-{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ id: nextId('b'), type: 'divider', content: '' });
      i++;
      continue;
    }

    // 2. Headings (#..######) with optional bullet prefix before OR after hashes (e.g. "## - Topic", "- ### Topic", "#### 1. AI")
    const parseHeadingText = (raw: string): { content: string; bulleted?: boolean } => {
      const m = raw.trim().match(/^([-•*])\s+(.+)$/);
      if (m) return { content: m[2].trim(), bulleted: true };
      return { content: raw.trim() };
    };
    const bulletBeforeHeadingMatch = line.match(/^\s*[-•*]\s+(#{1,6})\s+(.+)$/);
    if (bulletBeforeHeadingMatch) {
      const lvl = bulletBeforeHeadingMatch[1].length;
      const hType = lvl === 1 ? 'h1' : lvl === 2 ? 'h2' : lvl === 3 ? 'h3' : 'h4';
      blocks.push({ id: nextId('b'), type: hType, content: bulletBeforeHeadingMatch[2].trim(), bulleted: true });
      i++;
      continue;
    }
    const genericHeadingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (genericHeadingMatch) {
      const lvl = genericHeadingMatch[1].length;
      const hType = lvl === 1 ? 'h1' : lvl === 2 ? 'h2' : lvl === 3 ? 'h3' : 'h4';
      const { content, bulleted } = parseHeadingText(genericHeadingMatch[2]);
      blocks.push({ id: nextId('b'), type: hType, content, ...(bulleted ? { bulleted: true } : {}) });
      i++;
      continue;
    }

    // 3. Pipe Table (tolerates optional blank lines between header, separator, and body rows)
    if (isPipeTableRow(line)) {
      const sepIdx = findNextNonEmptyLine(lines, i + 1);
      if (sepIdx < lines.length && GFM_TABLE_SEP_RE.test(lines[sepIdx])) {
        const headers = splitPipeRow(line);
        const colCount = Math.max(headers.length, splitPipeRow(lines[sepIdx]).length);
        const normalizedHeaders = Array.from({ length: colCount }, (_, idx) => headers[idx] ?? `Column ${idx + 1}`);
        const rows: string[][] = [];
        let cursor = sepIdx + 1;
        while (cursor < lines.length) {
          const nextRowIdx = findNextNonEmptyLine(lines, cursor);
          if (nextRowIdx >= lines.length || !isPipeTableRow(lines[nextRowIdx])) break;
          if (GFM_TABLE_SEP_RE.test(lines[nextRowIdx])) break;
          const rowCells = splitPipeRow(lines[nextRowIdx]);
          rows.push(Array.from({ length: colCount }, (_, idx) => rowCells[idx] ?? ''));
          cursor = nextRowIdx + 1;
        }
        blocks.push({
          id: nextId('b'),
          type: 'table',
          content: '',
          tableHeaders: normalizedHeaders.length > 0 ? normalizedHeaders : ['Column 1', 'Column 2'],
          tableRows: rows.length > 0 ? rows : [new Array(Math.max(1, normalizedHeaders.length)).fill('')],
        });
        i = cursor;
        continue;
      }
    }

    // 4. Checklist (- [ ] / - [x])
    if (/^\s*[-*+]\s+\[[ xX]\]\s+/.test(line)) {
      const todoItems: Array<{ id: string; text: string; checked: boolean }> = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
        if (!m) break;
        todoItems.push({
          id: nextId('t'),
          checked: m[1].toLowerCase() === 'x',
          text: m[2].trim(),
        });
        i++;
      }
      blocks.push({
        id: nextId('b'),
        type: 'todo',
        content: todoItems.map((it) => `${it.checked ? '[x] ' : '[ ] '}${it.text}`).join('\n'),
        todoItems,
        checked: todoItems.every((it) => it.checked),
      });
      continue;
    }

    // 5. Bullet list (- / * / +)
    if (/^\s*[-*+]\s+\S/.test(line)) {
      const bulletItems: Array<{ id: string; text: string; indent: number }> = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)[-*+]\s+(.*)$/);
        if (!m || /^\[[ xX]\]\s+/.test(m[2])) break;
        const spaces = m[1].replace(/\t/g, '  ').length;
        const indent = Math.min(3, Math.floor(spaces / 2));
        bulletItems.push({ id: nextId('bi'), text: m[2].trim(), indent });
        i++;
      }
      blocks.push({
        id: nextId('b'),
        type: 'bullet',
        content: bulletItems.map((it) => it.text).join('\n'),
        bulletItems,
        indent: bulletItems[0]?.indent || 0,
      });
      continue;
    }

    // 6. Numbered list (1. / 2. / b. / ii. etc., including nested indentation)
    const firstNumPrefix = parseNumberedListPrefix(line.trimStart());
    if (firstNumPrefix && firstNumPrefix.rest.trim().length > 0) {
      const numberedItems: Array<{ id: string; text: string; indent: number }> = [];
      while (i < lines.length) {
        const indentMatch = lines[i].match(/^(\s*)([\s\S]*)$/);
        if (!indentMatch) break;
        const parsed = parseNumberedListPrefix(indentMatch[2]);
        if (!parsed) break;
        const spaces = indentMatch[1].replace(/\t/g, '  ').length;
        const indent = Math.min(3, Math.floor(spaces / 2));
        numberedItems.push({ id: nextId('ni'), text: parsed.rest.trim(), indent });
        i++;
      }
      const startOffset = Math.max(0, firstNumPrefix.start - 1);
      const labels = computeGoogleNumberedLabels(numberedItems, startOffset, firstNumPrefix.style);
      blocks.push({
        id: nextId('b'),
        type: 'numbered',
        content: numberedItems.map((it, idx) => `${labels[idx]} ${it.text}`).join('\n'),
        numberedItems,
        numberedStart: firstNumPrefix.start > 1 || firstNumPrefix.style !== 'number' ? firstNumPrefix.start : undefined,
        numberedStyle: firstNumPrefix.style !== 'number' ? firstNumPrefix.style : undefined,
        indent: numberedItems[0]?.indent || 0,
      });
      continue;
    }

    // 7. Blockquote (> ...)
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({
        id: nextId('b'),
        type: 'quote',
        content: quoteLines.join('\n').trim(),
      });
      continue;
    }

    // 8. Paragraph (group consecutive plain lines until blank line or next block syntax)
    const paraLines: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !STANDALONE_MD_IMAGE_RE.test(lines[i].trim()) &&
      !/^#{1,6}\s+/.test(lines[i]) &&
      !/^\s*(?:\*{3,}|-{3,}|_{3,})\s*$/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[\.\)]\s+/.test(lines[i]) &&
      !/^>\s?/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('```') &&
      !(lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|'))
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push({
      id: nextId('b'),
      type: 'paragraph',
      content: paraLines.join('\n'),
    });
  }

  return blocks;
}
