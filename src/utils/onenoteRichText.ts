import { NoteBlock } from '../types';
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
];

export const ONENOTE_HIGHLIGHT_COLORS: OneNoteColorSwatch[] = [
  { id: 'yellow', label: 'Yellow', value: '#fde047', dotBg: '#fde047' },
  { id: 'green', label: 'Green', value: '#4ade80', dotBg: '#4ade80' },
  { id: 'pink', label: 'Pink', value: '#f472b6', dotBg: '#f472b6' },
  { id: 'cyan', label: 'Cyan', value: '#38bdf8', dotBg: '#38bdf8' },
  { id: 'orange', label: 'Orange', value: '#fb923c', dotBg: '#fb923c' },
  { id: 'purple', label: 'Purple', value: '#c084fc', dotBg: '#c084fc' },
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
 * Quick check whether a raw OneNote string contains Markdown, inline colors,
 * inline highlights, or LaTeX math that should render as formatted HTML.
 */
export function hasRichFormatting(raw: string): boolean {
  if (!raw) return false;
  if (raw.includes('{color:#') || raw.includes('{hl:#')) return true;
  if (/==[^\n=]+?==/.test(raw)) return true;
  if (/\$\$[\s\S]+?\$\$/.test(raw)) return true;
  if (/(?<!\$)\$(?!\$)([^\$\n]+?)(?<!\$)\$(?!\$)/.test(raw)) return true;
  if (/\*\*[^\s*](?:[\s\S]*?[^\s*])?\*\*/.test(raw)) return true;
  if (/__[^\s_](?:[\s\S]*?[^\s_])?__/.test(raw)) return true;
  if (/(?<!\*)\*[^\s*](?:[^*\n]*?[^\s*])?\*(?!\*)/.test(raw)) return true;
  if (/(?<![A-Za-z0-9_])_[^\s_](?:[^_\n]*?[^\s_])?_(?![A-Za-z0-9_])/.test(raw)) return true;
  if (/~~[^\s~](?:[\s\S]*?[^\s~])?~~/.test(raw)) return true;
  if (/`[^`\n]+?`/.test(raw)) return true;
  if (/\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)\s]+\)/i.test(raw)) return true;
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
 * Safely renders OneNote rich text:
 * - LaTeX math ($$...$$ and $...$)
 * - Inline Markdown (**bold**, *italic*, ***bold italic***, ~~strike~~, `code`, [label](https://url), ==highlight==)
 * - Inline colors ({color:#hex}...{/color}) and multi-color highlights ({hl:#hex}...{/hl})
 * All user text is strictly HTML-escaped prior to wrapping.
 */
export function renderOneNoteRichText(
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
      `<code class="font-mono text-[0.88em] px-1.5 py-0.5 rounded-md ${codeClass}">${escapeHtml(codeText)}</code>`
    );
  });

  // 5. Escape all remaining user text BEFORE applying safe formatting replacements
  let html = escapeHtml(working);

  // 6. Markdown links: [label](https://...) — strictly validate protocol
  html = html.replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (full, label: string, rawUrl: string) => {
      const unescapedUrl = rawUrl.replace(/&amp;/g, '&');
      if (!SAFE_URL_RE.test(unescapedUrl)) return full;
      hasFormatting = true;
      const linkClass = darkMode
        ? 'text-sky-400 hover:text-sky-300 underline decoration-sky-400/50 underline-offset-2'
        : 'text-sky-600 hover:text-sky-700 underline decoration-sky-600/50 underline-offset-2';
      return `<a href="${escapeHtml(unescapedUrl)}" target="_blank" rel="noopener noreferrer" data-onenote-link="true" class="${linkClass}">${label}</a>`;
    }
  );

  // 7. Inline color tokens: {color:#hex}...{/color} (support up to 3 nesting passes)
  for (let pass = 0; pass < 3; pass++) {
    const next = html.replace(
      /\{color:(#[0-9a-fA-F]{3,8})\}([\s\S]*?)\{\/color\}/g,
      (full, hex: string, inner: string) => {
        if (!SAFE_HEX_RE.test(hex)) return full;
        hasFormatting = true;
        return `<span data-text-color="${hex}" style="color:${hex}">${inner}</span>`;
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

  // 10. Bold + Italic ***text***
  html = html.replace(/\*\*\*([^\s*](?:[\s\S]*?[^\s*])?)\*\*\*/g, (_, inner: string) => {
    hasFormatting = true;
    return `<strong class="font-bold"><em>${inner}</em></strong>`;
  });

  // 11. Bold **text** & Discord-style Underline __text__
  html = html.replace(/\*\*([^\s*](?:[\s\S]*?[^\s*])?)\*\*/g, (_, inner: string) => {
    hasFormatting = true;
    return `<strong class="font-bold">${inner}</strong>`;
  });
  html = html.replace(/__([^\s_](?:[\s\S]*?[^\s_])?)__/g, (_, inner: string) => {
    hasFormatting = true;
    return `<u class="underline underline-offset-2">${inner}</u>`;
  });

  // 12. Italic *text* and _text_ (avoid matching snake_case identifiers)
  html = html.replace(/(?<!\*)\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?!\*)/g, (_, inner: string) => {
    hasFormatting = true;
    return `<em class="italic">${inner}</em>`;
  });
  html = html.replace(
    /(?<![A-Za-z0-9_])_([^\s_](?:[^_\n]*?[^\s_])?)_(?![A-Za-z0-9_])/g,
    (_, inner: string) => {
      hasFormatting = true;
      return `<em class="italic">${inner}</em>`;
    }
  );

  // 13. Strikethrough ~~text~~
  html = html.replace(/~~([^\s~](?:[\s\S]*?[^\s~])?)~~/g, (_, inner: string) => {
    hasFormatting = true;
    return `<del class="line-through opacity-75">${inner}</del>`;
  });

  // 14. Line breaks
  html = html.replace(/\n/g, '<br />');

  // 15. Restore KaTeX & inline-code tokens
  html = html.replace(/\u0000ONTOK(\d+)\u0000/g, (_, idxStr: string) => {
    const idx = parseInt(idxStr, 10);
    return tokens[idx] || '';
  });

  return { hasFormatting, hasMath, html };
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

  const marker = (sym: string) => `<span class="opacity-30">${sym}</span>`;
  const faintMarker = (sym: string) => `<span class="opacity-25">${sym}</span>`;
  const boldShadow = 'text-shadow:0.45px 0 0 currentColor,-0.15px 0 0 currentColor';

  let working = raw;

  // 1. Protect block & inline LaTeX ($...$ / $$...$$) with identical glyph metrics
  const mathColor = darkMode ? 'text-violet-300' : 'text-violet-700';
  const mathBg = darkMode ? 'rgba(139, 92, 246, 0.16)' : 'rgba(139, 92, 246, 0.12)';
  working = working.replace(/\$\$([\s\S]+?)\$\$/g, (_, math: string) =>
    pushToken(
      `<span class="${mathColor}" style="background-color:${mathBg};border-radius:3px">${marker('$$')}${escapeHtml(math)}${marker('$$')}</span>`
    )
  );
  working = working.replace(/(?<!\$)\$(?!\$)([^\$\n]+?)(?<!\$)\$(?!\$)/g, (_, math: string) =>
    pushToken(
      `<span class="${mathColor}" style="background-color:${mathBg};border-radius:3px">${marker('$')}${escapeHtml(math)}${marker('$')}</span>`
    )
  );

  // 2. Protect inline code `...` (no font-mono or horizontal padding -> 0px caret drift)
  const codeStyle = darkMode
    ? 'background-color:rgba(30,41,59,0.92);color:#fcd34d;border-radius:3px;box-shadow:0 0 0 1px rgba(255,255,255,0.12)'
    : 'background-color:rgba(226,232,240,0.9);color:#be123c;border-radius:3px;box-shadow:0 0 0 1px rgba(148,163,184,0.35)';
  working = working.replace(/`([^`\n]+?)`/g, (_, codeText: string) =>
    pushToken(
      `<span style="${codeStyle}">${marker('`')}${escapeHtml(codeText)}${marker('`')}</span>`
    )
  );

  // 3. Escape all remaining user text BEFORE wrapping trusted style spans
  let html = escapeHtml(working);

  // 4. Markdown links: [label](https://...) — validate safe protocol & tokenize to avoid inner regex interference
  const linkClass = darkMode ? 'text-sky-400 underline underline-offset-2' : 'text-sky-600 underline underline-offset-2';
  html = html.replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (full, label: string, rawUrl: string) => {
      const unescapedUrl = rawUrl.replace(/&amp;/g, '&');
      if (!SAFE_URL_RE.test(unescapedUrl)) return full;
      return pushToken(
        `${marker('[')}<span class="${linkClass}">${label}</span>${marker(`](${rawUrl})`)}`
      );
    }
  );

  // 5. Inline color tokens: {color:#hex}...{/color}
  for (let pass = 0; pass < 3; pass++) {
    const next = html.replace(
      /\{color:(#[0-9a-fA-F]{3,8})\}([\s\S]*?)\{\/color\}/g,
      (full, hex: string, inner: string) => {
        if (!SAFE_HEX_RE.test(hex)) return full;
        return `${faintMarker(`{color:${hex}}`)}<span style="color:${hex}">${inner}</span>${faintMarker('{/color}')}`;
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
        const border = hexToRgba(hex, darkMode ? 0.48 : 0.58);
        return `${faintMarker(`{hl:${hex}}`)}<span style="background-color:${bg};border-radius:3px;border-bottom:1.5px solid ${border};box-decoration-break:clone;-webkit-box-decoration-break:clone">${inner}</span>${faintMarker('{/hl}')}`;
      }
    );
    if (next === html) break;
    html = next;
  }

  // 7. Markdown ==highlight==
  html = html.replace(/==([^\n=]+?)==/g, (_, inner: string) => {
    const bg = hexToRgba('#fde047', hlAlpha);
    const border = hexToRgba('#fde047', darkMode ? 0.48 : 0.58);
    return `${marker('==')}<span style="background-color:${bg};border-radius:3px;border-bottom:1.5px solid ${border};box-decoration-break:clone;-webkit-box-decoration-break:clone">${inner}</span>${marker('==')}`;
  });

  // 8. Bold + Italic ***text***
  html = html.replace(
    /\*\*\*([^\s*](?:[\s\S]*?[^\s*])?)\*\*\*/g,
    (_, inner: string) =>
      `${marker('***')}<span class="italic" style="${boldShadow}">${inner}</span>${marker('***')}`
  );

  // 9. Bold **text** (zero horizontal width drift via subpixel text-shadow)
  html = html.replace(
    /\*\*([^\s*](?:[\s\S]*?[^\s*])?)\*\*/g,
    (_, inner: string) => `${marker('**')}<span style="${boldShadow}">${inner}</span>${marker('**')}`
  );

  // 10. Discord-style Underline __text__
  html = html.replace(
    /__([^\s_](?:[\s\S]*?[^\s_])?)__/g,
    (_, inner: string) =>
      `${marker('__')}<span class="underline underline-offset-2">${inner}</span>${marker('__')}`
  );

  // 11. Italic *text* and _text_ (skip snake_case identifiers)
  html = html.replace(
    /(?<!\*)\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?!\*)/g,
    (_, inner: string) => `${marker('*')}<span class="italic">${inner}</span>${marker('*')}`
  );
  html = html.replace(
    /(?<![A-Za-z0-9_])_([^\s_](?:[^_\n]*?[^\s_])?)_(?![A-Za-z0-9_])/g,
    (_, inner: string) => `${marker('_')}<span class="italic">${inner}</span>${marker('_')}`
  );

  // 12. Strikethrough ~~text~~
  html = html.replace(
    /~~([^\s~](?:[\s\S]*?[^\s~])?)~~/g,
    (_, inner: string) =>
      `${marker('~~')}<span class="line-through opacity-75">${inner}</span>${marker('~~')}`
  );

  // 13. Discord line-level live accents (on multi-line notes: # heading, -# subtext, > quote)
  html = html.replace(
    /(^|\n)(#{1,3} )([^\n]*)/g,
    (_, br: string, hashes: string, rest: string) =>
      `${br}${marker(hashes)}<span style="${boldShadow}">${rest}</span>`
  );
  html = html.replace(
    /(^|\n)(-# )([^\n]*)/g,
    (_, br: string, prefix: string, rest: string) =>
      `${br}${marker(prefix)}<span class="opacity-60">${rest}</span>`
  );
  html = html.replace(
    /(^|\n)(&gt; )([^\n]*)/g,
    (_, br: string, prefix: string, rest: string) =>
      `${br}${marker(prefix)}<span class="italic opacity-85">${rest}</span>`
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

  while (i < n) {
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

    // Paired 2-char markers: ==, **, __, ~~
    const two = raw.slice(i, i + 2);
    if (two === '==' || two === '**' || two === '__' || two === '~~') {
      // Skip syntax delimiter if it is part of a valid pair (heuristic: skip token)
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

/**
 * Computes plain-text character offset within `rootEl` for a DOM (node, offset) point,
 * treating `<br>` as `\n` to match raw newline characters.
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
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      count += (node.textContent || '').length;
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (el.tagName === 'BR') {
        count += 1;
        return;
      }
      // Skip MathML duplicate subtree inside KaTeX
      if (el.classList.contains('katex-mathml')) return;
      for (let i = 0; i < el.childNodes.length; i++) {
        walk(el.childNodes[i]);
      }
    }
  };
  walk(fragment);
  return count;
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

export function computeGoogleNumberedLabels(
  items: Array<{ indent?: number }>,
  startOffset = 0
): string[] {
  const counters = [Math.max(0, startOffset), 0, 0, 0];
  return items.map((item) => {
    const level = Math.min(3, Math.max(0, item.indent || 0));
    counters[level] += 1;
    for (let d = level + 1; d < counters.length; d++) {
      counters[d] = 0;
    }
    const count = counters[level];
    if (level === 0) return `${count}.`;
    if (level === 1) return `${toAlphaLabel(count)}.`;
    if (level === 2) return `${toRomanLower(count)}.`;
    return `${count}.`;
  });
}

// ============================================================================
// Multi-Line Markdown Paste Parser -> Native OneNote NoteBlock[]
// ============================================================================
export function shouldParsePastedMarkdown(text: string): boolean {
  if (!text || !text.includes('\n')) return false;
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  return lines.some(
    (line) =>
      /^#{1,3}\s+\S/.test(line) ||
      /^\s*[-*+]\s+\[[ xX]\]\s+/.test(line) ||
      /^\s*[-*+]\s+\S/.test(line) ||
      /^\s*\d+[\.\)]\s+\S/.test(line) ||
      /^>\s+\S/.test(line) ||
      /^```/.test(line.trim()) ||
      /^\|.+\|\s*$/.test(line.trim())
  );
}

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

    // 1. Fenced code block ```lang
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim() || 'python';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing ```
      blocks.push({
        id: nextId('b'),
        type: 'code',
        language: lang,
        content: codeLines.join('\n'),
      });
      continue;
    }

    // 2. Headings (#, ##, ###)
    const h3Match = line.match(/^###\s+(.+)$/);
    if (h3Match) {
      blocks.push({ id: nextId('b'), type: 'h3', content: h3Match[1].trim() });
      i++;
      continue;
    }
    const h2Match = line.match(/^##\s+(.+)$/);
    if (h2Match) {
      blocks.push({ id: nextId('b'), type: 'h2', content: h2Match[1].trim() });
      i++;
      continue;
    }
    const h1Match = line.match(/^#\s+(.+)$/);
    if (h1Match) {
      blocks.push({ id: nextId('b'), type: 'h1', content: h1Match[1].trim() });
      i++;
      continue;
    }

    // 3. Pipe Table
    if (
      trimmed.startsWith('|') &&
      trimmed.endsWith('|') &&
      i + 1 < lines.length &&
      /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())
    ) {
      const splitCells = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = splitCells(trimmed);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        const rowCells = splitCells(lines[i]);
        const normalized = Array.from({ length: headers.length }, (_, idx) => rowCells[idx] ?? '');
        rows.push(normalized);
        i++;
      }
      blocks.push({
        id: nextId('b'),
        type: 'table',
        content: '',
        tableHeaders: headers.length > 0 ? headers : ['Column 1', 'Column 2'],
        tableRows: rows.length > 0 ? rows : [new Array(Math.max(1, headers.length)).fill('')],
      });
      continue;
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

    // 6. Numbered list (1. / a. / i. indented)
    if (/^\s*(?:\d+|[a-z]|[ivxlcdm]+)[\.\)]\s+\S/i.test(line) && /^\s*\d+[\.\)]\s+/.test(line)) {
      const numberedItems: Array<{ id: string; text: string; indent: number }> = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)(?:\d+|[a-z]{1,2}|[ivx]{1,4})[\.\)]\s+(.*)$/i);
        if (!m) break;
        const spaces = m[1].replace(/\t/g, '  ').length;
        const indent = Math.min(3, Math.floor(spaces / 2));
        numberedItems.push({ id: nextId('ni'), text: m[2].trim(), indent });
        i++;
      }
      const labels = computeGoogleNumberedLabels(numberedItems);
      blocks.push({
        id: nextId('b'),
        type: 'numbered',
        content: numberedItems.map((it, idx) => `${labels[idx]} ${it.text}`).join('\n'),
        numberedItems,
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
      !/^#{1,3}\s+/.test(lines[i]) &&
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
