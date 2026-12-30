// ============================================================================
// NotebookLM-Grade Vector PDF 1.4 Generator
// Produces publication-style reference books with Cover Page, Dynamic 2-Pass
// Table of Contents, Running Headers/Footers, Navy/Amber Hierarchy,
// Bordered Zebra Tables (with Header Repeat), Shaded Callouts & Code Blocks.
// ============================================================================

export interface NotebookLmPdfOptions {
  title: string;
  markdownContent: string;
  subtitle?: string;
  metadataLines?: Array<{ label: string; value: string }>;
  overviewBlurb?: string;
  footerBrand?: string;
}

type FontId = 'F1' | 'F2' | 'F3' | 'F4' | 'F5';
// F1 = Helvetica, F2 = Helvetica-Bold, F3 = Courier, F4 = Helvetica-Oblique, F5 = Helvetica-BoldOblique

type InlineStyle = 'regular' | 'bold' | 'italic' | 'bolditalic' | 'code';

interface InlineRun {
  text: string;
  style: InlineStyle;
}

interface PositionedRun {
  text: string;
  font: FontId;
  size: number;
  x: number;
  color: string;
  isCode?: boolean;
  width: number;
}

type ParsedBlock =
  | { kind: 'h1'; runs: InlineRun[]; plainText: string }
  | { kind: 'h2'; runs: InlineRun[]; plainText: string }
  | { kind: 'h3'; runs: InlineRun[]; plainText: string }
  | { kind: 'h4'; runs: InlineRun[]; plainText: string }
  | { kind: 'paragraph'; runs: InlineRun[] }
  | { kind: 'list'; ordered: boolean; marker: string; level: number; runs: InlineRun[] }
  | { kind: 'callout'; lines: InlineRun[][] }
  | { kind: 'code'; codeLines: string[] }
  | { kind: 'table'; headers: InlineRun[][]; rows: InlineRun[][][] }
  | { kind: 'hr' };

interface TocEntry {
  title: string;
  level: 1 | 2;
  contentPageIndex: number;
}

const PAGE_W = 612; // US Letter 8.5in
const PAGE_H = 792; // US Letter 11in
const MARGIN_L = 54;
const MARGIN_R = 54;
const CONTENT_W = PAGE_W - MARGIN_L - MARGIN_R; // 504pt
const CONTENT_TOP_Y = 724;
const CONTENT_BOTTOM_Y = 62;

// Color Palette matching Gemini NotebookLM Reference Book
const COLOR_NAVY = '0.106 0.212 0.365'; // #1B365D
const COLOR_SLATE_NAVY = '0.173 0.298 0.494'; // #2C4C7E
const COLOR_AMBER = '0.851 0.467 0.024'; // #D97706
const COLOR_INK = '0.118 0.161 0.231'; // #1E293B
const COLOR_MUTED = '0.278 0.333 0.412'; // #475569
const COLOR_LIGHT_MUTED = '0.392 0.455 0.545'; // #64748B
const COLOR_WHITE = '1 1 1';
const COLOR_CALLOUT_BG = '0.937 0.965 1'; // #EFF6FF
const COLOR_CODE_BG = '0.969 0.980 0.992'; // #F8FAFC
const COLOR_INLINE_CODE_BG = '0.945 0.961 0.976'; // #F1F5F9
const COLOR_ZEBRA_ALT = '0.973 0.980 0.988'; // #F8FAFC
const COLOR_BORDER = '0.796 0.835 0.882'; // #CBD5E1
const COLOR_DIVIDER = '0.886 0.910 0.941'; // #E2E8F0

// Character width approximations in 1/1000 em for Standard Helvetica fonts
const HELV_WIDTHS: Record<number, number> = {
  32: 278, 33: 278, 34: 355, 35: 556, 36: 556, 37: 889, 38: 667, 39: 191,
  40: 333, 41: 333, 42: 389, 43: 584, 44: 278, 45: 333, 46: 278, 47: 278,
  48: 556, 49: 556, 50: 556, 51: 556, 52: 556, 53: 556, 54: 556, 55: 556,
  56: 556, 57: 556, 58: 278, 59: 278, 60: 584, 61: 584, 62: 584, 63: 556,
  64: 1015, 65: 667, 66: 667, 67: 722, 68: 722, 69: 667, 70: 611, 71: 778,
  72: 722, 73: 278, 74: 500, 75: 667, 76: 556, 77: 833, 78: 722, 79: 778,
  80: 667, 81: 778, 82: 722, 83: 667, 84: 611, 85: 722, 86: 667, 87: 944,
  88: 667, 89: 667, 90: 611, 91: 278, 92: 278, 93: 278, 94: 469, 95: 556,
  96: 333, 97: 556, 98: 556, 99: 500, 100: 556, 101: 556, 102: 278, 103: 556,
  104: 556, 105: 222, 106: 222, 107: 500, 108: 222, 109: 833, 110: 556, 111: 556,
  112: 556, 113: 556, 114: 333, 115: 500, 116: 278, 117: 556, 118: 500, 119: 722,
  120: 500, 121: 500, 122: 500, 123: 334, 124: 260, 125: 334, 126: 584,
  0x85: 1000, // ellipsis
  0x91: 222, 0x92: 222, 0x93: 333, 0x94: 333, 0x95: 350, // bullet
  0x96: 556, 0x97: 1000, // en/em dash
  0xb0: 400, 0xb1: 549, 0xb2: 333, 0xb3: 333, 0xb7: 278, 0xb9: 333, 0xd7: 584, 0xf7: 584,
};

// Unicode -> WinAnsi code byte mapping for symbols supported cleanly under /WinAnsiEncoding
const UNICODE_TO_WINANSI: Record<number, number> = {
  0x20AC: 0x80, // €
  0x2026: 0x85, // …
  0x2018: 0x91, // ‘
  0x2019: 0x92, // ’
  0x201C: 0x93, // “
  0x201D: 0x94, // ”
  0x2022: 0x95, // •
  0x2013: 0x96, // –
  0x2014: 0x97, // —
  0x2122: 0x99, // ™
  0x00A0: 0x20, // NBSP -> space
  0x00B0: 0xB0, // °
  0x00B1: 0xB1, // ±
  0x00B2: 0xB2, // ²
  0x00B3: 0xB3, // ³
  0x00B7: 0xB7, // ·
  0x00B9: 0xB9, // ¹
  0x00D7: 0xD7, // ×
  0x00F7: 0xF7, // ÷
};

const UNICODE_FALLBACKS: Record<string, string> = {
  '→': '->',
  '←': '<-',
  '↔': '<->',
  '⇒': '=>',
  '⇐': '<=',
  '⇔': '<=>',
  '≤': '<=',
  '≥': '>=',
  '≠': '!=',
  '≈': '~=',
  '∞': 'inf',
  '√': 'sqrt',
  '∑': 'Sum',
  '∏': 'Prod',
  '∫': 'Int',
  '∂': 'd',
  '∆': 'Delta',
  '∇': 'grad',
  '∈': 'in',
  '∉': 'not in',
  '∪': 'U',
  '∩': 'intersect',
  '⊂': 'subset',
  '⊆': 'subseteq',
  'α': 'alpha',
  'β': 'beta',
  'γ': 'gamma',
  'δ': 'delta',
  'ε': 'epsilon',
  'θ': 'theta',
  'λ': 'lambda',
  'μ': 'mu',
  'π': 'pi',
  'ρ': 'rho',
  'σ': 'sigma',
  'τ': 'tau',
  'φ': 'phi',
  'ω': 'omega',
  'Ω': 'Omega',
  'Σ': 'Sigma',
  '✓': '[x]',
  '✔': '[x]',
  '✗': '[ ]',
  '✘': '[ ]',
  '⚠️': '[!]',
  '⚠': '[!]',
};

/**
 * Normalizes any Unicode text (including clean math expressions) into WinAnsi-safe code array.
 */
function normalizeTextToWinAnsiCodes(raw: string): number[] {
  let str = raw.replace(/\t/g, '    ');
  // Replace common emojis / multi-char math arrows first
  for (const [k, v] of Object.entries(UNICODE_FALLBACKS)) {
    if (str.includes(k)) {
      str = str.split(k).join(v);
    }
  }
  const codes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) {
      codes.push(code);
    } else if (UNICODE_TO_WINANSI[code] !== undefined) {
      codes.push(UNICODE_TO_WINANSI[code]);
    } else if (code >= 0xa1 && code <= 0xff) {
      codes.push(code);
    } else if (code === 0x0a || code === 0x0d) {
      codes.push(0x20);
    } else if (code >= 0xd800 && code <= 0xdbff) {
      // Surrogate pair (emojis etc.) -> skip cleanly
      i++;
    }
  }
  return codes;
}

/**
 * Encodes a string into a PDF literal string `(...)` preserving WinAnsi single bytes.
 */
function encodePdfLiteral(raw: string): string {
  const codes = normalizeTextToWinAnsiCodes(raw);
  let out = '';
  for (const c of codes) {
    if (c === 0x5c || c === 0x28 || c === 0x29) {
      out += '\\' + String.fromCharCode(c);
    } else {
      out += String.fromCharCode(c);
    }
  }
  return out;
}

function measureTextWidth(text: string, font: FontId, size: number): number {
  if (!text) return 0;
  const codes = normalizeTextToWinAnsiCodes(text);
  if (font === 'F3') {
    return codes.length * 0.6 * size;
  }
  const boldMultiplier = font === 'F2' || font === 'F5' ? 1.07 : 1.0;
  let units = 0;
  for (const c of codes) {
    units += HELV_WIDTHS[c] ?? 556;
  }
  return (units / 1000) * size * boldMultiplier;
}

function cleanMathForPdf(expr: string): string {
  return expr
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^}]+)\}/g, 'sqrt($1)')
    .replace(/\\times\b/g, '×')
    .replace(/\\cdot\b/g, '·')
    .replace(/\\pm\b/g, '±')
    .replace(/\\div\b/g, '÷')
    .replace(/\\leq\b/g, '<=')
    .replace(/\\geq\b/g, '>=')
    .replace(/\\neq\b/g, '!=')
    .replace(/\\approx\b/g, '~=')
    .replace(/\\rightarrow\b|\\to\b/g, '->')
    .replace(/\\leftarrow\b/g, '<-')
    .replace(/\\leftrightarrow\b/g, '<->')
    .replace(/\\log\b/g, 'log')
    .replace(/\\ln\b/g, 'ln')
    .replace(/\\sum\b/g, 'Sum')
    .replace(/\\prod\b/g, 'Prod')
    .replace(/\\infty\b/g, 'inf')
    .replace(/\^2\b/g, '²')
    .replace(/\^3\b/g, '³')
    .replace(/\^1\b/g, '¹')
    .replace(/\\text\{([^}]+)\}/g, '$1')
    .replace(/\\mathrm\{([^}]+)\}/g, '$1')
    .replace(/\\mathbf\{([^}]+)\}/g, '$1')
    .replace(/\\([a-zA-Z]+)/g, '$1')
    .replace(/[{}]/g, '')
    .trim();
}

/**
 * Parses inline markdown (`**bold**`, `*italic*`, `***bold italic***`, `` `code` ``, `[text](url)`, `$math$`)
 * into styled inline runs without ever leaving raw asterisks or dollar wrappers.
 */
function parseInlineRuns(raw: string): InlineRun[] {
  if (!raw) return [];
  // Normalize links & clean inline TeX math cleanly first
  const normalized = raw
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/\$\$([^$]+)\$\$/g, (_, m) => cleanMathForPdf(m))
    .replace(/(?<![\\$\d])\$([^$\n]{1,90})\$(?!\d)/g, (_, m) => cleanMathForPdf(m));

  const runs: InlineRun[] = [];
  const tokenRe = /(`[^`]+`|\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|__[^_]+__|(?<!\*)\*[^*\n]+\*(?!\*))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      const plain = normalized.slice(lastIndex, match.index);
      if (plain) runs.push({ text: plain, style: 'regular' });
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      runs.push({ text: token.slice(1, -1), style: 'code' });
    } else if (token.startsWith('***') && token.endsWith('***')) {
      runs.push({ text: token.slice(3, -3), style: 'bolditalic' });
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      runs.push({ text: token.slice(2, -2), style: 'bold' });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push({ text: token.slice(1, -1), style: 'italic' });
    } else {
      runs.push({ text: token, style: 'regular' });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < normalized.length) {
    const tail = normalized.slice(lastIndex);
    if (tail) runs.push({ text: tail, style: 'regular' });
  }

  // Strip stray unmatched formatting markers that sometimes come from broken LLM markdown
  return runs.map((r) => ({
    ...r,
    text: r.style === 'code' ? r.text : r.text.replace(/\*\*/g, ''),
  }));
}

function runsToPlainText(runs: InlineRun[]): string {
  return runs.map((r) => r.text).join('');
}

function styleToFont(style: InlineStyle, baseStyle: InlineStyle = 'regular'): FontId {
  const effective = style === 'regular' ? baseStyle : style;
  switch (effective) {
    case 'bold':
      return 'F2';
    case 'italic':
      return 'F4';
    case 'bolditalic':
      return 'F5';
    case 'code':
      return 'F3';
    default:
      return 'F1';
  }
}

/**
 * Wraps styled inline runs cleanly onto visual lines within `maxWidth`.
 */
function wrapInlineRuns(
  runs: InlineRun[],
  maxWidth: number,
  fontSize: number,
  options?: { baseStyle?: InlineStyle; color?: string; codeColor?: string }
): PositionedRun[][] {
  const baseStyle = options?.baseStyle || 'regular';
  const baseColor = options?.color || COLOR_INK;
  const codeColor = options?.codeColor || COLOR_NAVY;

  // Tokenize runs into words + spaces so styles stay intact across line wraps
  interface Atom {
    text: string;
    isSpace: boolean;
    font: FontId;
    size: number;
    color: string;
    isCode: boolean;
    width: number;
  }

  const atoms: Atom[] = [];
  for (const run of runs) {
    const font = styleToFont(run.style, baseStyle);
    const isCode = run.style === 'code';
    const size = isCode ? Math.max(6.2, fontSize - 0.7) : fontSize;
    const color = isCode ? codeColor : baseColor;

    if (isCode) {
      // Split code subtly on spaces only if huge
      const parts = run.text.split(/(\s+)/);
      for (const p of parts) {
        if (!p) continue;
        atoms.push({
          text: p,
          isSpace: /^\s+$/.test(p),
          font,
          size,
          color,
          isCode: true,
          width: measureTextWidth(p, font, size),
        });
      }
      continue;
    }

    const parts = run.text.split(/(\s+)/);
    for (const p of parts) {
      if (!p) continue;
      atoms.push({
        text: p,
        isSpace: /^\s+$/.test(p),
        font,
        size,
        color,
        isCode: false,
        width: measureTextWidth(p, font, size),
      });
    }
  }

  if (atoms.length === 0) return [[]];

  const lines: PositionedRun[][] = [];
  let currentAtoms: Atom[] = [];
  let currentWidth = 0;

  const flushLine = () => {
    while (currentAtoms.length > 0 && currentAtoms[currentAtoms.length - 1].isSpace) {
      currentAtoms.pop();
    }
    const merged: PositionedRun[] = [];
    let cursorX = 0;
    for (const a of currentAtoms) {
      const prev = merged[merged.length - 1];
      if (prev && prev.font === a.font && prev.color === a.color && Boolean(prev.isCode) === a.isCode) {
        prev.text += a.text;
        prev.width += a.width;
      } else {
        merged.push({
          text: a.text,
          font: a.font,
          size: a.size,
          x: cursorX,
          color: a.color,
          isCode: a.isCode,
          width: a.width,
        });
      }
      cursorX += a.width;
    }
    lines.push(merged);
    currentAtoms = [];
    currentWidth = 0;
  };

  for (const atom of atoms) {
    if (atom.isSpace && currentAtoms.length === 0) continue;

    if (currentWidth + atom.width <= maxWidth || currentAtoms.length === 0) {
      if (atom.width > maxWidth && !atom.isSpace) {
        // Hard-break long unbreakable token (e.g. URL/identifier)
        if (currentAtoms.length > 0) flushLine();
        let chunk = '';
        let chunkW = 0;
        for (const ch of atom.text) {
          const cw = measureTextWidth(ch, atom.font, atom.size) * 1.03;
          if (chunkW + cw > maxWidth && chunk) {
            currentAtoms.push({ ...atom, text: chunk, width: chunkW });
            flushLine();
            chunk = ch;
            chunkW = cw;
          } else {
            chunk += ch;
            chunkW += cw;
          }
        }
        if (chunk) {
          currentAtoms.push({ ...atom, text: chunk, width: chunkW });
          currentWidth = chunkW;
        }
      } else {
        currentAtoms.push(atom);
        currentWidth += atom.width;
      }
    } else {
      flushLine();
      if (!atom.isSpace) {
        if (atom.width > maxWidth) {
          let chunk = '';
          let chunkW = 0;
          for (const ch of atom.text) {
            const cw = measureTextWidth(ch, atom.font, atom.size) * 1.03;
            if (chunkW + cw > maxWidth && chunk) {
              currentAtoms.push({ ...atom, text: chunk, width: chunkW });
              flushLine();
              chunk = ch;
              chunkW = cw;
            } else {
              chunk += ch;
              chunkW += cw;
            }
          }
          if (chunk) {
            currentAtoms.push({ ...atom, text: chunk, width: chunkW });
            currentWidth = chunkW;
          }
        } else {
          currentAtoms.push(atom);
          currentWidth = atom.width;
        }
      }
    }
  }

  if (currentAtoms.length > 0) {
    flushLine();
  }

  return lines.length > 0 ? lines : [[]];
}

function wrapPlainMonospace(text: string, maxWidth: number, size: number): string[] {
  const charW = 0.6 * size;
  const maxChars = Math.max(16, Math.floor(maxWidth / charW));
  if (!text) return [''];
  if (text.length <= maxChars) return [text];
  const out: string[] = [];
  for (let i = 0; i < text.length; i += maxChars) {
    out.push(text.slice(i, i + maxChars));
  }
  return out;
}

/**
 * Parses Markdown document text into structured high-level blocks (headings, tables, callouts, lists, code, paragraphs).
 */
function parseMarkdownBlocks(markdown: string, documentTitle: string): ParsedBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: ParsedBlock[] = [];
  const normalizedDocTitle = documentTitle.trim().toLowerCase();

  let i = 0;
  let skippedDuplicateTitle = false;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code blocks ```
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ kind: 'code', codeLines: codeLines.length > 0 ? codeLines : [''] });
      continue;
    }

    // Horizontal rule --- / *** / ___
    if (/^[-*_]{3,}$/.test(trimmed)) {
      blocks.push({ kind: 'hr' });
      i++;
      continue;
    }

    // Headings # .. ####
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const depth = headingMatch[1].length;
      const runs = parseInlineRuns(headingMatch[2].trim());
      const plainText = runsToPlainText(runs).trim();
      if (
        !skippedDuplicateTitle &&
        depth === 1 &&
        blocks.length === 0 &&
        plainText.toLowerCase() === normalizedDocTitle
      ) {
        skippedDuplicateTitle = true;
        i++;
        continue;
      }
      if (depth === 1) blocks.push({ kind: 'h1', runs, plainText });
      else if (depth === 2) blocks.push({ kind: 'h2', runs, plainText });
      else if (depth === 3) blocks.push({ kind: 'h3', runs, plainText });
      else blocks.push({ kind: 'h4', runs, plainText });
      i++;
      continue;
    }

    // Blockquotes / Callouts (> ...)
    if (trimmed.startsWith('>')) {
      const calloutLines: InlineRun[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        const inner = lines[i].trim().replace(/^>\s?/, '');
        if (inner) {
          calloutLines.push(parseInlineRuns(inner));
        }
        i++;
      }
      if (calloutLines.length > 0) {
        blocks.push({ kind: 'callout', lines: calloutLines });
      }
      continue;
    }

    // Markdown pipe tables
    if (trimmed.startsWith('|') && trimmed.includes('|', 1)) {
      const tableRows: string[][] = [];
      while (i < lines.length) {
        const rowTrimmed = lines[i].trim();
        if (!rowTrimmed.startsWith('|') || !rowTrimmed.includes('|', 1)) break;
        const stripped = rowTrimmed.replace(/^\|/, '').replace(/\|$/, '');
        // Check separator line e.g. | :--- | --- |
        const rawCells = stripped.split('|').map((c) => c.trim());
        const isSeparator = rawCells.every((c) => /^:?-{2,}:?$/.test(c));
        if (!isSeparator) {
          tableRows.push(rawCells);
        }
        i++;
      }
      if (tableRows.length > 0) {
        const colCount = Math.max(...tableRows.map((r) => r.length));
        const normalizedRows = tableRows.map((r) => {
          const padded = [...r];
          while (padded.length < colCount) padded.push('');
          return padded;
        });
        const headers = normalizedRows[0].map((c) => parseInlineRuns(c));
        const bodyRows = normalizedRows.slice(1).map((r) => r.map((c) => parseInlineRuns(c)));
        blocks.push({ kind: 'table', headers, rows: bodyRows });
      }
      continue;
    }

    // Lists (unordered & ordered with nesting)
    const bulletMatch = rawLine.match(/^(\s*)[-*+•]\s+(.+)$/);
    const orderedMatch = rawLine.match(/^(\s*)(\d+[.)])\s+(.+)$/);
    if (bulletMatch || orderedMatch) {
      if (bulletMatch) {
        const indentSpaces = bulletMatch[1].length;
        const level = indentSpaces >= 2 ? 1 : 0;
        blocks.push({
          kind: 'list',
          ordered: false,
          marker: '\u2022',
          level,
          runs: parseInlineRuns(bulletMatch[2].trim()),
        });
      } else if (orderedMatch) {
        const indentSpaces = orderedMatch[1].length;
        const level = indentSpaces >= 2 ? 1 : 0;
        blocks.push({
          kind: 'list',
          ordered: true,
          marker: orderedMatch[2],
          level,
          runs: parseInlineRuns(orderedMatch[3].trim()),
        });
      }
      i++;
      continue;
    }

    // Standard paragraph (collect contiguous non-empty paragraph lines)
    const paraParts: string[] = [trimmed];
    i++;
    while (i < lines.length) {
      const next = lines[i];
      const nt = next.trim();
      if (
        !nt ||
        nt.startsWith('#') ||
        nt.startsWith('>') ||
        nt.startsWith('```') ||
        (nt.startsWith('|') && nt.includes('|', 1)) ||
        /^[-*_]{3,}$/.test(nt) ||
        /^(\s*)[-*+•]\s+/.test(next) ||
        /^(\s*)\d+[.)]\s+/.test(next)
      ) {
        break;
      }
      paraParts.push(nt);
      i++;
    }
    blocks.push({ kind: 'paragraph', runs: parseInlineRuns(paraParts.join(' ')) });
  }

  return blocks;
}

/**
 * Computes balanced column widths for a PDF table inside totalWidth.
 */
function computeTableColumnWidths(
  headers: InlineRun[][],
  rows: InlineRun[][][],
  totalWidth: number
): number[] {
  const colCount = Math.max(1, headers.length);
  const rawMax = new Array<number>(colCount).fill(38);

  for (let c = 0; c < colCount; c++) {
    const headerW = measureTextWidth(runsToPlainText(headers[c] || []), 'F2', 8.8) + 16;
    rawMax[c] = Math.max(rawMax[c], headerW);
    for (let r = 0; r < Math.min(rows.length, 40); r++) {
      const cellW = measureTextWidth(runsToPlainText(rows[r][c] || []), 'F1', 8.6) + 16;
      rawMax[c] = Math.max(rawMax[c], Math.min(260, cellW));
    }
  }

  const sum = rawMax.reduce((acc, v) => acc + v, 0);
  if (sum <= 0) return new Array<number>(colCount).fill(totalWidth / colCount);

  const minCol = Math.min(54, totalWidth / (colCount * 1.4));
  const scaled = rawMax.map((w) => Math.max(minCol, (w / sum) * totalWidth));
  const scaledSum = scaled.reduce((a, b) => a + b, 0);
  return scaled.map((w) => (w / scaledSum) * totalWidth);
}

function drawPositionedRuns(
  cmds: string[],
  runs: PositionedRun[],
  baseX: number,
  baselineY: number
): void {
  for (const run of runs) {
    if (!run.text) continue;
    const x = Number((baseX + run.x).toFixed(2));
    const y = Number(baselineY.toFixed(2));
    if (run.isCode) {
      const padX = 2.2;
      const boxH = run.size + 3;
      cmds.push(
        `${COLOR_INLINE_CODE_BG} rg ${(x - padX).toFixed(2)} ${(y - 2.2).toFixed(2)} ${(run.width + padX * 2).toFixed(2)} ${boxH.toFixed(2)} re f`
      );
    }
    const encoded = encodePdfLiteral(run.text);
    if (!encoded) continue;
    cmds.push(`BT /${run.font} ${run.size.toFixed(2)} Tf ${run.color} rg ${x} ${y} Td (${encoded}) Tj ET`);
  }
}

function drawRunningChrome(
  cmds: string[],
  upperTitle: string,
  pageNum: number,
  shortTitle: string,
  footerBrand: string
): void {
  // Top header text
  const headerRight = `SECTION ${pageNum}`;
  const maxLeftW = CONTENT_W - measureTextWidth(headerRight, 'F2', 8) - 24;
  let leftText = upperTitle;
  while (leftText.length > 10 && measureTextWidth(leftText, 'F2', 8) > maxLeftW) {
    leftText = leftText.slice(0, -4).trim() + '...';
  }
  cmds.push(`BT /F2 8 Tf ${COLOR_NAVY} rg ${MARGIN_L} 758 Td (${encodePdfLiteral(leftText)}) Tj ET`);

  const rightW = measureTextWidth(headerRight, 'F2', 8);
  cmds.push(
    `BT /F2 8 Tf ${COLOR_NAVY} rg ${(PAGE_W - MARGIN_R - rightW).toFixed(2)} 758 Td (${encodePdfLiteral(headerRight)}) Tj ET`
  );
  cmds.push(`0.85 w ${COLOR_NAVY} RG ${MARGIN_L} 750 m ${PAGE_W - MARGIN_R} 750 l S`);

  // Bottom footer rule & text (mathematically clamped so left text never collides with center page number)
  cmds.push(`0.6 w ${COLOR_BORDER} RG ${MARGIN_L} 46 m ${PAGE_W - MARGIN_R} 46 l S`);
  const pageNumStr = String(pageNum);
  const pageNumW = measureTextWidth(pageNumStr, 'F2', 8.5);
  const pageNumCenterLeft = (PAGE_W - pageNumW) / 2;

  let clippedBrand = footerBrand;
  const maxBrandW = Math.max(70, PAGE_W - MARGIN_R - (pageNumCenterLeft + pageNumW + 14));
  while (clippedBrand.length > 6 && measureTextWidth(clippedBrand, 'F1', 8) > maxBrandW) {
    clippedBrand = clippedBrand.slice(0, -4).trim() + '...';
  }

  let clippedFooterLeft = `${shortTitle} - Reference Manual`;
  const maxFooterLeftW = Math.max(80, pageNumCenterLeft - MARGIN_L - 16);
  while (clippedFooterLeft.length > 8 && measureTextWidth(clippedFooterLeft, 'F1', 8) > maxFooterLeftW) {
    clippedFooterLeft = clippedFooterLeft.slice(0, -4).trim() + '...';
  }
  cmds.push(`BT /F1 8 Tf ${COLOR_LIGHT_MUTED} rg ${MARGIN_L} 33 Td (${encodePdfLiteral(clippedFooterLeft)}) Tj ET`);

  cmds.push(
    `BT /F2 8.5 Tf ${COLOR_MUTED} rg ${pageNumCenterLeft.toFixed(2)} 33 Td (${encodePdfLiteral(pageNumStr)}) Tj ET`
  );

  const brandW = measureTextWidth(clippedBrand, 'F1', 8);
  cmds.push(
    `BT /F1 8 Tf ${COLOR_LIGHT_MUTED} rg ${(PAGE_W - MARGIN_R - brandW).toFixed(2)} 33 Td (${encodePdfLiteral(clippedBrand)}) Tj ET`
  );
}

/**
 * Generates a Gemini NotebookLM-style PDF with Cover Page, 2-Pass Dynamic Table of Contents,
 * Running Headers & Footers, Bordered Tables, Callout Boxes, and Full WinAnsi Typography.
 */
export function generateNotebookLmPdfDataUrl(options: NotebookLmPdfOptions): {
  dataUrl: string;
  sizeBytes: number;
  pageCount: number;
} {
  const cleanTitle = (options.title || 'Reference Document').trim() || 'Reference Document';
  const subtitle = (options.subtitle || 'Unified Study Companion & Reference Briefing').trim();
  const footerBrand = (options.footerBrand || 'Aether Studio').trim();
  const dateLabel = new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric', day: 'numeric' });

  const blocks = parseMarkdownBlocks(options.markdownContent || '', cleanTitle);

  // Determine whether TOC uses # H1 entries (default) or falls back to ## H2 if < 2 H1 headings exist
  const h1Count = blocks.filter((b) => b.kind === 'h1').length;
  const includeH2InToc = h1Count < 2;

  // =========================================================================
  // PASS 1: Render Content Pages cleanly while recording TOC page locations
  // =========================================================================
  const contentPageStreams: string[][] = [[]];
  const tocEntries: TocEntry[] = [];
  let pageIdx = 0;
  let cursorY = CONTENT_TOP_Y;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY - neededHeight < CONTENT_BOTTOM_Y && cursorY < CONTENT_TOP_Y - 12) {
      contentPageStreams.push([]);
      pageIdx++;
      cursorY = CONTENT_TOP_Y;
    }
  };

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const block = blocks[bIdx];

    if (block.kind === 'hr') {
      ensureSpace(16);
      cursorY -= 4;
      contentPageStreams[pageIdx].push(
        `0.65 w ${COLOR_DIVIDER} RG ${MARGIN_L} ${cursorY.toFixed(2)} m ${PAGE_W - MARGIN_R} ${cursorY.toFixed(2)} l S`
      );
      cursorY -= 12;
      continue;
    }

    if (block.kind === 'h1') {
      const wrapped = wrapInlineRuns(block.runs, CONTENT_W, 19, {
        baseStyle: 'bold',
        color: COLOR_NAVY,
        codeColor: COLOR_NAVY,
      });
      const totalH = (cursorY < CONTENT_TOP_Y - 4 ? 14 : 0) + wrapped.length * 24 + 14;
      ensureSpace(totalH + 28); // keepWithNext paragraph breathing room
      if (cursorY < CONTENT_TOP_Y - 4) cursorY -= 12;

      tocEntries.push({ title: block.plainText, level: 1, contentPageIndex: pageIdx });

      for (const lineRuns of wrapped) {
        cursorY -= 20;
        drawPositionedRuns(contentPageStreams[pageIdx], lineRuns, MARGIN_L, cursorY);
        cursorY -= 4;
      }
      cursorY -= 4;
      contentPageStreams[pageIdx].push(
        `1.6 w ${COLOR_NAVY} RG ${MARGIN_L} ${cursorY.toFixed(2)} m ${PAGE_W - MARGIN_R} ${cursorY.toFixed(2)} l S`
      );
      cursorY -= 14;
      continue;
    }

    if (block.kind === 'h2') {
      const wrapped = wrapInlineRuns(block.runs, CONTENT_W, 13.5, {
        baseStyle: 'bold',
        color: COLOR_SLATE_NAVY,
        codeColor: COLOR_SLATE_NAVY,
      });
      const totalH = (cursorY < CONTENT_TOP_Y - 4 ? 10 : 0) + wrapped.length * 18 + 6;
      ensureSpace(totalH + 20);
      if (cursorY < CONTENT_TOP_Y - 4) cursorY -= 10;

      if (includeH2InToc) {
        tocEntries.push({ title: block.plainText, level: 2, contentPageIndex: pageIdx });
      }

      for (const lineRuns of wrapped) {
        cursorY -= 15;
        drawPositionedRuns(contentPageStreams[pageIdx], lineRuns, MARGIN_L, cursorY);
        cursorY -= 3;
      }
      cursorY -= 4;
      continue;
    }

    if (block.kind === 'h3' || block.kind === 'h4') {
      const size = block.kind === 'h3' ? 11.2 : 10.2;
      const wrapped = wrapInlineRuns(block.runs, CONTENT_W, size, {
        baseStyle: 'bold',
        color: COLOR_AMBER,
        codeColor: COLOR_NAVY,
      });
      const totalH = (cursorY < CONTENT_TOP_Y - 4 ? 7 : 0) + wrapped.length * 15 + 4;
      ensureSpace(totalH + 16);
      if (cursorY < CONTENT_TOP_Y - 4) cursorY -= 7;

      for (const lineRuns of wrapped) {
        cursorY -= 13;
        drawPositionedRuns(contentPageStreams[pageIdx], lineRuns, MARGIN_L, cursorY);
        cursorY -= 2;
      }
      cursorY -= 3;
      continue;
    }

    if (block.kind === 'paragraph') {
      const wrapped = wrapInlineRuns(block.runs, CONTENT_W, 10, {
        color: COLOR_INK,
        codeColor: COLOR_NAVY,
      });
      for (let lIdx = 0; lIdx < wrapped.length; lIdx++) {
        ensureSpace(15);
        cursorY -= 12.5;
        drawPositionedRuns(contentPageStreams[pageIdx], wrapped[lIdx], MARGIN_L, cursorY);
        cursorY -= 2.5;
      }
      cursorY -= 5;
      continue;
    }

    if (block.kind === 'list') {
      const levelIndent = block.level * 18;
      const markerColW = block.ordered ? Math.max(16, measureTextWidth(`${block.marker} `, 'F2', 10) + 2) : 13;
      const textX = MARGIN_L + 8 + levelIndent + markerColW;
      const textW = PAGE_W - MARGIN_R - textX;
      const wrapped = wrapInlineRuns(block.runs, textW, 10, {
        color: COLOR_INK,
        codeColor: COLOR_NAVY,
      });

      for (let lIdx = 0; lIdx < wrapped.length; lIdx++) {
        ensureSpace(15);
        cursorY -= 12.5;
        if (lIdx === 0) {
          const markerFont: FontId = block.ordered ? 'F2' : 'F2';
          const markerColor = block.ordered ? COLOR_NAVY : COLOR_NAVY;
          const markerX = MARGIN_L + 8 + levelIndent;
          contentPageStreams[pageIdx].push(
            `BT /${markerFont} 10 Tf ${markerColor} rg ${markerX.toFixed(2)} ${cursorY.toFixed(2)} Td (${encodePdfLiteral(block.marker)}) Tj ET`
          );
        }
        drawPositionedRuns(contentPageStreams[pageIdx], wrapped[lIdx], textX, cursorY);
        cursorY -= 2.5;
      }
      cursorY -= 3.5;
      continue;
    }

    if (block.kind === 'callout') {
      const padX = 14;
      const padY = 9;
      const innerW = CONTENT_W - padX - 10;
      const wrappedGroups = block.lines.map((lineRuns) =>
        wrapInlineRuns(lineRuns, innerW, 9.6, { color: COLOR_INK, codeColor: COLOR_NAVY })
      );
      const totalLines = wrappedGroups.reduce((acc, g) => acc + g.length, 0);
      const boxH = padY * 2 + totalLines * 14 + Math.max(0, wrappedGroups.length - 1) * 4;

      ensureSpace(boxH + 8);
      const topY = cursorY - 2;
      const boxBottomY = topY - boxH;

      // Soft blue background rectangle + thick navy left stripe
      contentPageStreams[pageIdx].push(
        `${COLOR_CALLOUT_BG} rg ${MARGIN_L} ${boxBottomY.toFixed(2)} ${CONTENT_W} ${boxH.toFixed(2)} re f`
      );
      contentPageStreams[pageIdx].push(
        `${COLOR_NAVY} rg ${MARGIN_L} ${boxBottomY.toFixed(2)} 3.6 ${boxH.toFixed(2)} re f`
      );

      let textY = topY - padY;
      wrappedGroups.forEach((group, gIdx) => {
        group.forEach((lineRuns) => {
          textY -= 11.2;
          drawPositionedRuns(contentPageStreams[pageIdx], lineRuns, MARGIN_L + padX, textY);
          textY -= 2.8;
        });
        if (gIdx < wrappedGroups.length - 1) textY -= 4;
      });

      cursorY = boxBottomY - 9;
      continue;
    }

    if (block.kind === 'code') {
      const padX = 12;
      const padY = 8;
      const innerW = CONTENT_W - padX * 2;
      const wrappedLines: string[] = [];
      for (const rawCodeLine of block.codeLines) {
        wrappedLines.push(...wrapPlainMonospace(rawCodeLine.replace(/\t/g, '    '), innerW, 8.6));
      }

      // Render in chunks across pages if long
      let startIdx = 0;
      while (startIdx < wrappedLines.length) {
        const availableH = Math.max(36, cursorY - CONTENT_BOTTOM_Y - 6);
        const maxLinesFit = Math.max(1, Math.floor((availableH - padY * 2) / 12));
        if (maxLinesFit < 2 && cursorY < CONTENT_TOP_Y - 12) {
          contentPageStreams.push([]);
          pageIdx++;
          cursorY = CONTENT_TOP_Y;
          continue;
        }
        const chunk = wrappedLines.slice(startIdx, startIdx + maxLinesFit);
        const boxH = padY * 2 + chunk.length * 12;
        const topY = cursorY - 2;
        const bottomY = topY - boxH;

        contentPageStreams[pageIdx].push(
          `${COLOR_CODE_BG} rg ${MARGIN_L} ${bottomY.toFixed(2)} ${CONTENT_W} ${boxH.toFixed(2)} re f`
        );
        contentPageStreams[pageIdx].push(
          `0.6 w ${COLOR_BORDER} RG ${MARGIN_L} ${bottomY.toFixed(2)} ${CONTENT_W} ${boxH.toFixed(2)} re S`
        );

        let cy = topY - padY;
        for (const cl of chunk) {
          cy -= 9.5;
          if (cl) {
            contentPageStreams[pageIdx].push(
              `BT /F3 8.6 Tf ${COLOR_INK} rg ${(MARGIN_L + padX).toFixed(2)} ${cy.toFixed(2)} Td (${encodePdfLiteral(cl)}) Tj ET`
            );
          }
          cy -= 2.5;
        }
        cursorY = bottomY - 8;
        startIdx += chunk.length;
        if (startIdx < wrappedLines.length) {
          contentPageStreams.push([]);
          pageIdx++;
          cursorY = CONTENT_TOP_Y;
        }
      }
      continue;
    }

    if (block.kind === 'table') {
      const colWidths = computeTableColumnWidths(block.headers, block.rows, CONTENT_W);
      const colCount = Math.max(1, colWidths.length);
      const cellPadX = colCount >= 6 ? 4 : 6;
      const cellPadY = colCount >= 6 ? 4.5 : 5.5;
      const headerFontSize = colCount >= 7 ? 7.2 : colCount === 6 ? 7.8 : colCount === 5 ? 8.2 : 8.8;
      const bodyFontSize = colCount >= 7 ? 7.0 : colCount === 6 ? 7.5 : colCount === 5 ? 8.0 : 8.6;
      const lineLeading = colCount >= 6 ? 10.5 : 12;

      const wrapTableRow = (cells: InlineRun[][], isHeader: boolean) => {
        const wrappedCells = cells.map((cellRuns, cIdx) => {
          const w = Math.max(14, colWidths[cIdx] - cellPadX * 2 - 4);
          return wrapInlineRuns(cellRuns, w, isHeader ? headerFontSize : bodyFontSize, {
            baseStyle: isHeader ? 'bold' : 'regular',
            color: isHeader ? COLOR_WHITE : COLOR_INK,
            codeColor: isHeader ? COLOR_WHITE : COLOR_NAVY,
          });
        });
        const maxLineCount = Math.max(1, ...wrappedCells.map((wc) => wc.length));
        const rowHeight = cellPadY * 2 + maxLineCount * lineLeading;
        return { wrappedCells, rowHeight };
      };

      const headerLayout = wrapTableRow(block.headers, true);
      const bodyLayouts = block.rows.map((r) => wrapTableRow(r, false));

      const drawRow = (
        layout: { wrappedCells: PositionedRun[][][]; rowHeight: number },
        isHeader: boolean,
        rowIdx: number
      ) => {
        const topY = cursorY;
        const bottomY = topY - layout.rowHeight;
        const fillColor = isHeader ? COLOR_NAVY : rowIdx % 2 === 1 ? COLOR_ZEBRA_ALT : COLOR_WHITE;

        // Cell background fill
        contentPageStreams[pageIdx].push(
          `${fillColor} rg ${MARGIN_L} ${bottomY.toFixed(2)} ${CONTENT_W} ${layout.rowHeight.toFixed(2)} re f`
        );

        // Cell borders (outer rect + internal column vertical lines)
        contentPageStreams[pageIdx].push(
          `0.55 w ${isHeader ? COLOR_NAVY : COLOR_BORDER} RG ${MARGIN_L} ${bottomY.toFixed(2)} ${CONTENT_W} ${layout.rowHeight.toFixed(2)} re S`
        );

        let colX = MARGIN_L;
        for (let c = 0; c < colWidths.length; c++) {
          if (c > 0) {
            contentPageStreams[pageIdx].push(
              `0.5 w ${isHeader ? COLOR_SLATE_NAVY : COLOR_BORDER} RG ${colX.toFixed(2)} ${bottomY.toFixed(2)} m ${colX.toFixed(2)} ${topY.toFixed(2)} l S`
            );
          }
          const linesInCell = layout.wrappedCells[c] || [[]];
          let textY = topY - cellPadY;
          for (const lineRuns of linesInCell) {
            textY -= 9.5;
            drawPositionedRuns(contentPageStreams[pageIdx], lineRuns, colX + cellPadX, textY);
            textY -= 2.5;
          }
          colX += colWidths[c];
        }
        cursorY = bottomY;
      };

      const minStartNeed = headerLayout.rowHeight + (bodyLayouts[0]?.rowHeight || 0) + 4;
      ensureSpace(minStartNeed);
      cursorY -= 3;
      drawRow(headerLayout, true, 0);

      for (let rIdx = 0; rIdx < bodyLayouts.length; rIdx++) {
        const rowLayout = bodyLayouts[rIdx];
        if (cursorY - rowLayout.rowHeight < CONTENT_BOTTOM_Y) {
          contentPageStreams.push([]);
          pageIdx++;
          cursorY = CONTENT_TOP_Y - 2;
          // Automatically repeat table header on page continuation!
          drawRow(headerLayout, true, 0);
        }
        drawRow(rowLayout, false, rIdx);
      }
      cursorY -= 10;
      continue;
    }
  }

  // =========================================================================
  // Build Cover Page (Page 1) & Dynamic Multi-Page TOC (Pages 2..K)
  // =========================================================================
  const coverCmds: string[] = [];
  // Left vertical Navy + Amber bar pair matching NotebookLM reference PDF
  coverCmds.push(`${COLOR_NAVY} rg 0 0 24 ${PAGE_H} re f`);
  coverCmds.push(`${COLOR_AMBER} rg 24 0 5.5 ${PAGE_H} re f`);

  const coverMaxTextW = CONTENT_W - 36;
  const coverSafeCenterX = (lineW: number) =>
    Math.max(48, Math.min(PAGE_W - 44 - lineW, (29.5 + PAGE_W - lineW) / 2));

  let titleFontSize = 25;
  let coverTitleWrapped = wrapInlineRuns(
    [{ text: cleanTitle, style: 'bold' }],
    coverMaxTextW,
    titleFontSize,
    { baseStyle: 'bold', color: COLOR_NAVY }
  );
  if (coverTitleWrapped.length > 3) {
    titleFontSize = 21;
    coverTitleWrapped = wrapInlineRuns(
      [{ text: cleanTitle, style: 'bold' }],
      coverMaxTextW,
      titleFontSize,
      { baseStyle: 'bold', color: COLOR_NAVY }
    );
  }
  if (coverTitleWrapped.length > 4) {
    titleFontSize = 18;
    coverTitleWrapped = wrapInlineRuns(
      [{ text: cleanTitle, style: 'bold' }],
      coverMaxTextW,
      titleFontSize,
      { baseStyle: 'bold', color: COLOR_NAVY }
    );
  }

  let coverY = coverTitleWrapped.length > 2 ? 580 : 556;
  const titleLineStep = Math.round(titleFontSize * 1.28);
  for (const lineRuns of coverTitleWrapped.slice(0, 5)) {
    const lineW = lineRuns.reduce((sum, r) => Math.max(sum, r.x + r.width), 0);
    drawPositionedRuns(coverCmds, lineRuns, coverSafeCenterX(lineW), coverY);
    coverY -= titleLineStep;
  }

  coverY -= 4;
  const subWrapped = wrapInlineRuns(
    [{ text: subtitle, style: 'regular' }],
    coverMaxTextW - 12,
    12.5,
    { color: COLOR_AMBER }
  );
  for (const lineRuns of subWrapped.slice(0, 3)) {
    const lineW = lineRuns.reduce((sum, r) => Math.max(sum, r.x + r.width), 0);
    drawPositionedRuns(coverCmds, lineRuns, coverSafeCenterX(lineW), coverY);
    coverY -= 18;
  }

  // Thick Amber rule divider
  coverY -= 10;
  coverCmds.push(`2.2 w ${COLOR_AMBER} RG 72 ${coverY.toFixed(2)} m 568 ${coverY.toFixed(2)} l S`);
  coverY -= 30;

  const defaultMeta: Array<{ label: string; value: string }> = options.metadataLines?.length
    ? options.metadataLines
    : [
        { label: 'Document Edition', value: 'Aether Reference Manual' },
        { label: 'Format', value: 'Comprehensive Structured Reference Edition' },
        { label: 'Sections Indexed', value: `${Math.max(1, tocEntries.length)} Core Sections` },
        { label: 'Date', value: dateLabel },
      ];

  for (const meta of defaultMeta) {
    if (coverY < 96) break;
    const labelTxt = `${meta.label}: `;
    const metaWrapped = wrapInlineRuns(
      [
        { text: labelTxt, style: 'bold' },
        { text: meta.value, style: 'regular' },
      ],
      coverMaxTextW - 16,
      9.8,
      { color: COLOR_MUTED, codeColor: COLOR_NAVY }
    );
    for (const lineRuns of metaWrapped) {
      if (coverY < 96) break;
      const styledRuns = lineRuns.map((r, rIdx) =>
        rIdx === 0 && r.font === 'F2' && r.text.startsWith(meta.label)
          ? { ...r, color: COLOR_INK }
          : r
      );
      const lineW = styledRuns.reduce((sum, r) => Math.max(sum, r.x + r.width), 0);
      drawPositionedRuns(coverCmds, styledRuns, coverSafeCenterX(lineW), coverY);
      coverY -= 15.5;
    }
  }

  coverY -= 12;
  const defaultBlurb =
    options.overviewBlurb ||
    'A structured reference companion synthesizing source knowledge, core frameworks, analytical tables, and verified findings.';
  const blurbWrapped = wrapInlineRuns([{ text: defaultBlurb, style: 'italic' }], coverMaxTextW - 24, 9.8, {
    baseStyle: 'italic',
    color: COLOR_MUTED,
  });
  for (const lineRuns of blurbWrapped) {
    if (coverY < 66) break;
    const lineW = lineRuns.reduce((sum, r) => Math.max(sum, r.x + r.width), 0);
    drawPositionedRuns(coverCmds, lineRuns, coverSafeCenterX(lineW), coverY);
    coverY -= 14.5;
  }

  // Dynamic Table of Contents pagination (1st compute TOC page count, then fill exact page numbers)
  const tocPageEntryCapacity = 22;
  const effectiveTocEntries = tocEntries.length > 0
    ? tocEntries
    : [{ title: cleanTitle, level: 1 as const, contentPageIndex: 0 }];
  const tocPageCount = Math.max(1, Math.ceil(effectiveTocEntries.length / tocPageEntryCapacity));
  const contentStartPageNum = 2 + tocPageCount; // Cover=1, TOC=2..1+tocPageCount

  const upperDocTitle = cleanTitle.toUpperCase();
  const tocPages: string[][] = [];

  for (let tp = 0; tp < tocPageCount; tp++) {
    const cmds: string[] = [];
    const currentTocPageNum = 2 + tp;
    drawRunningChrome(cmds, upperDocTitle, currentTocPageNum, cleanTitle, footerBrand);

    let y = CONTENT_TOP_Y - 12;
    if (tp === 0) {
      cmds.push(`BT /F2 18 Tf ${COLOR_NAVY} rg ${MARGIN_L} ${y.toFixed(2)} Td (TABLE OF CONTENTS) Tj ET`);
      y -= 14;
      cmds.push(`1.8 w ${COLOR_NAVY} RG ${MARGIN_L} ${y.toFixed(2)} m ${PAGE_W - MARGIN_R} ${y.toFixed(2)} l S`);
      y -= 28;
    }

    const slice = effectiveTocEntries.slice(tp * tocPageEntryCapacity, (tp + 1) * tocPageEntryCapacity);
    for (const entry of slice) {
      const actualPage = contentStartPageNum + entry.contentPageIndex;
      const pageStr = `Page ${actualPage}`;
      const pageW = measureTextWidth(pageStr, 'F2', 9.6);
      const maxTitleW = CONTENT_W - pageW - 22;
      let displayTitle = entry.title;
      while (displayTitle.length > 10 && measureTextWidth(displayTitle, 'F2', 9.8) > maxTitleW) {
        displayTitle = displayTitle.slice(0, -4).trim() + '...';
      }

      cmds.push(
        `BT /F2 9.8 Tf ${COLOR_INK} rg ${MARGIN_L} ${y.toFixed(2)} Td (${encodePdfLiteral(displayTitle)}) Tj ET`
      );
      cmds.push(
        `BT /F2 9.6 Tf ${COLOR_NAVY} rg ${(PAGE_W - MARGIN_R - pageW).toFixed(2)} ${y.toFixed(2)} Td (${encodePdfLiteral(pageStr)}) Tj ET`
      );
      y -= 8;
      cmds.push(`0.5 w ${COLOR_DIVIDER} RG ${MARGIN_L} ${y.toFixed(2)} m ${PAGE_W - MARGIN_R} ${y.toFixed(2)} l S`);
      y -= 19;
    }
    tocPages.push(cmds);
  }

  // Add running headers & footers to every content page
  const allStreams: string[] = [
    coverCmds.join('\n'),
    ...tocPages.map((p) => p.join('\n')),
    ...contentPageStreams.map((cmds, idx) => {
      const pageNum = contentStartPageNum + idx;
      const chrome: string[] = [];
      drawRunningChrome(chrome, upperDocTitle, pageNum, cleanTitle, footerBrand);
      return [...chrome, ...cmds].join('\n');
    }),
  ];

  // =========================================================================
  // Assemble Binary PDF 1.4 Document with /WinAnsiEncoding & Exact Byte XRef
  // =========================================================================
  // Objects:
  // 1: Catalog
  // 2: Pages
  // 3: F1 Helvetica
  // 4: F2 Helvetica-Bold
  // 5: F3 Courier
  // 6: F4 Helvetica-Oblique
  // 7: F5 Helvetica-BoldOblique
  // Then per page idx: Page (8 + idx*2), Content (9 + idx*2)
  const totalPages = allStreams.length;
  const pageObjNums = allStreams.map((_, idx) => 8 + idx * 2);

  const objectParts: Uint8Array[] = [];
  const toRawBytes = (str: string): Uint8Array => {
    const arr = new Uint8Array(str.length);
    for (let k = 0; k < str.length; k++) {
      arr[k] = str.charCodeAt(k) & 0xff;
    }
    return arr;
  };

  objectParts.push(toRawBytes(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`));
  objectParts.push(
    toRawBytes(`2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`)
  );
  objectParts.push(toRawBytes(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`));
  objectParts.push(toRawBytes(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`));
  objectParts.push(toRawBytes(`5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>\nendobj\n`));
  objectParts.push(toRawBytes(`6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>\nendobj\n`));
  objectParts.push(toRawBytes(`7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-BoldOblique /Encoding /WinAnsiEncoding >>\nendobj\n`));

  allStreams.forEach((streamStr, idx) => {
    const pageObjId = 8 + idx * 2;
    const contentObjId = 9 + idx * 2;
    const streamBytes = toRawBytes(streamStr);

    objectParts.push(
      toRawBytes(
        `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R /F5 7 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
      )
    );
    objectParts.push(
      toRawBytes(
        `${contentObjId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamStr}\nendstream\nendobj\n`
      )
    );
  });

  const pdfHeader = toRawBytes('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const offsets: number[] = [0];
  let cursor = pdfHeader.length;
  for (const part of objectParts) {
    offsets.push(cursor);
    cursor += part.length;
  }

  const xrefPos = cursor;
  let xrefStr = `xref\n0 ${objectParts.length + 1}\n0000000000 65535 f \n`;
  for (let k = 1; k < offsets.length; k++) {
    xrefStr += `${String(offsets[k]).padStart(10, '0')} 00000 n \n`;
  }
  xrefStr += `trailer\n<< /Size ${objectParts.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  const xrefBytes = toRawBytes(xrefStr);

  const totalBytes = cursor + xrefBytes.length;
  const pdfBytes = new Uint8Array(totalBytes);
  pdfBytes.set(pdfHeader, 0);
  let pos = pdfHeader.length;
  for (const part of objectParts) {
    pdfBytes.set(part, pos);
    pos += part.length;
  }
  pdfBytes.set(xrefBytes, pos);

  const chunkSize = 0x8000;
  let binary = '';
  for (let k = 0; k < pdfBytes.length; k += chunkSize) {
    const slice = pdfBytes.subarray(k, Math.min(k + chunkSize, pdfBytes.length));
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }

  return {
    dataUrl: `data:application/pdf;base64,${btoa(binary)}`,
    sizeBytes: totalBytes,
    pageCount: totalPages,
  };
}
