/**
 * Client-side Universal Document Parser & MIME Detector
 * Parses uploaded PDF, DOCX, PPTX, XLSX, ODT/ODP/ODS, CSV/TSV, RTF, and legacy Office documents
 * directly in the browser for instant visual viewing AND AI grounding text extraction.
 */

import JSZip from 'jszip';
import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Configure pdf.js worker once using Vite's bundled static asset URL
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export { pdfjsLib };

export type DocumentKind =
  | 'pdf'
  | 'docx'
  | 'doc'
  | 'pptx'
  | 'ppt'
  | 'xlsx'
  | 'xls'
  | 'odt'
  | 'odp'
  | 'ods'
  | 'csv'
  | 'rtf'
  | 'image'
  | 'audio'
  | 'video'
  | 'markdown'
  | 'code'
  | 'text'
  | 'unknown';

export const UNIVERSAL_FILE_ACCEPT =
  'image/*,audio/*,video/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.tsv,.rtf,.odt,.odp,.ods,.txt,.md,.markdown,.json,.xml,.yaml,.yml,.html,.css,.js,.ts,.tsx,.jsx,.py,.c,.cpp,.h,.hpp,.java,.rs,.go,.sql,.sh,.log';

export interface ParsedPptxParagraph {
  text: string;
  level: number;
  isTitle?: boolean;
}

export interface ParsedPptxSlide {
  index: number;
  title: string;
  paragraphs: ParsedPptxParagraph[];
  tables: string[][][];
  images: string[]; // data URLs
  notes: string;
}

export interface ParsedSpreadsheetSheet {
  name: string;
  rows: string[][];
}

export function getCleanMimeType(file: File): string {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const mapByExt: Record<string, string> = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ppt: 'application/vnd.ms-powerpoint',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xls: 'application/vnd.ms-excel',
    odt: 'application/vnd.oasis.opendocument.text',
    odp: 'application/vnd.oasis.opendocument.presentation',
    ods: 'application/vnd.oasis.opendocument.spreadsheet',
    rtf: 'application/rtf',
    csv: 'text/csv',
    tsv: 'text/tab-separated-values',
    txt: 'text/plain',
    md: 'text/markdown',
    markdown: 'text/markdown',
    json: 'application/json',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    mp4: 'video/mp4',
    webm: 'video/webm',
  };

  if (ext && mapByExt[ext]) {
    return mapByExt[ext];
  }
  if (file.type && file.type.includes('/')) {
    return file.type;
  }
  return 'application/octet-stream';
}

export function detectDocumentKind(
  fileName?: string,
  mimeType?: string,
  dataUrl?: string,
  isImageFlag?: boolean
): DocumentKind {
  const name = (fileName || '').toLowerCase().trim();
  const mime = (mimeType || '').toLowerCase().trim();
  const ext = name.includes('.') ? name.split('.').pop() || '' : '';

  // Infer MIME from dataUrl header if needed
  let dataMime = '';
  if (dataUrl && dataUrl.startsWith('data:')) {
    const match = dataUrl.match(/^data:([^;,]+)/i);
    dataMime = match ? match[1].toLowerCase().trim() : '';
  }
  const effectiveMime = mime || dataMime;

  if (isImageFlag || effectiveMime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'].includes(ext)) {
    return 'image';
  }
  if (effectiveMime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (
    effectiveMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    ext === 'docx'
  ) {
    return 'docx';
  }
  if (effectiveMime === 'application/msword' || ext === 'doc') return 'doc';
  if (
    effectiveMime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
    ext === 'pptx'
  ) {
    return 'pptx';
  }
  if (effectiveMime === 'application/vnd.ms-powerpoint' || ext === 'ppt') return 'ppt';
  if (
    effectiveMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    ext === 'xlsx'
  ) {
    return 'xlsx';
  }
  if (effectiveMime === 'application/vnd.ms-excel' || ext === 'xls') return 'xls';
  if (effectiveMime === 'application/vnd.oasis.opendocument.text' || ext === 'odt') return 'odt';
  if (effectiveMime === 'application/vnd.oasis.opendocument.presentation' || ext === 'odp') return 'odp';
  if (effectiveMime === 'application/vnd.oasis.opendocument.spreadsheet' || ext === 'ods') return 'ods';
  if (effectiveMime === 'text/csv' || effectiveMime === 'text/tab-separated-values' || ext === 'csv' || ext === 'tsv') {
    return 'csv';
  }
  if (effectiveMime === 'application/rtf' || effectiveMime === 'text/rtf' || ext === 'rtf') return 'rtf';
  if (effectiveMime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(ext)) {
    return 'audio';
  }
  if (effectiveMime.startsWith('video/') || ['mp4', 'webm', 'mov', 'ogv'].includes(ext)) {
    return 'video';
  }
  if (effectiveMime === 'text/markdown' || ext === 'md' || ext === 'markdown') return 'markdown';
  if (
    [
      'json',
      'xml',
      'yaml',
      'yml',
      'html',
      'css',
      'js',
      'ts',
      'tsx',
      'jsx',
      'py',
      'c',
      'cpp',
      'h',
      'hpp',
      'java',
      'rs',
      'go',
      'sql',
      'sh',
      'log',
    ].includes(ext)
  ) {
    return 'code';
  }
  if (effectiveMime.startsWith('text/') || ext === 'txt') return 'text';
  return 'unknown';
}

export function dataUrlToUint8Array(dataUrl?: string | null): Uint8Array | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  if (!trimmed.startsWith('data:')) return null;
  const commaIdx = trimmed.indexOf(',');
  if (commaIdx === -1) return null;
  const header = trimmed.slice(0, commaIdx);
  const payload = trimmed.slice(commaIdx + 1);
  try {
    if (/;base64/i.test(header)) {
      const cleanedB64 = payload.replace(/\s+/g, '');
      const binaryStr = atob(cleanedB64);
      const len = binaryStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      return bytes;
    }
    return new TextEncoder().encode(decodeURIComponent(payload));
  } catch {
    return null;
  }
}

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Parse a .docx file into styled HTML + plain text using mammoth,
 * with a fallback JSZip XML parser in case mammoth encounters non-standard OOXML.
 */
export async function parseDocxFromBytes(
  bytes: Uint8Array
): Promise<{ html: string; rawText: string }> {
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  try {
    const [htmlRes, textRes] = await Promise.all([
      mammoth.convertToHtml({ arrayBuffer }),
      mammoth.extractRawText({ arrayBuffer }),
    ]);
    const html = (htmlRes.value || '').trim();
    const rawText = (textRes.value || '').trim();
    if (html || rawText) {
      return {
        html: html || `<p>${escapeHtmlText(rawText).replace(/\n/g, '<br />')}</p>`,
        rawText,
      };
    }
  } catch {
    // Fall through to lightweight JSZip OOXML extraction below
  }

  // Fallback: extract paragraphs directly from word/document.xml
  const zip = await JSZip.loadAsync(bytes);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('Invalid DOCX archive: missing word/document.xml');
  }
  const xmlText = await docXmlFile.async('string');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
  const paragraphs = Array.from(xmlDoc.getElementsByTagNameNS('*', 'p'));
  const lines: string[] = [];
  const htmlParts: string[] = [];

  for (const p of paragraphs) {
    const textNodes = Array.from(p.getElementsByTagNameNS('*', 't'));
    const text = textNodes.map((n) => n.textContent || '').join('').trim();
    if (!text) continue;
    lines.push(text);
    htmlParts.push(`<p>${escapeHtmlText(text)}</p>`);
  }

  return {
    html: htmlParts.join('\n') || '<p>Empty document.</p>',
    rawText: lines.join('\n\n'),
  };
}

function getMediaMimeFromExt(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'bmp':
      return 'image/bmp';
    default:
      return '';
  }
}

/**
 * Parse a .pptx PowerPoint archive directly into structured slides (titles, bullets, tables, embedded images, speaker notes).
 */
export async function parsePptxFromBytes(
  bytes: Uint8Array
): Promise<{ slides: ParsedPptxSlide[]; rawText: string }> {
  const zip = await JSZip.loadAsync(bytes);
  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml$/i)?.[1] || '0', 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml$/i)?.[1] || '0', 10);
      return na - nb;
    });

  const parser = new DOMParser();
  const slides: ParsedPptxSlide[] = [];
  const allTextChunks: string[] = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i];
    const slideNum = parseInt(slidePath.match(/slide(\d+)\.xml$/i)?.[1] || String(i + 1), 10);
    const xmlStr = await zip.file(slidePath)!.async('string');
    const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');

    let slideTitle = '';
    const paragraphs: ParsedPptxParagraph[] = [];
    const tables: string[][][] = [];
    const images: string[] = [];

    // Extract text shapes (<p:sp>) preserving title placeholder vs body hierarchy
    const shapes = Array.from(xmlDoc.getElementsByTagNameNS('*', 'sp'));
    for (const sp of shapes) {
      const phEl = sp.getElementsByTagNameNS('*', 'ph')[0];
      const phType = (phEl?.getAttribute('type') || '').toLowerCase();
      const isTitlePlaceholder = phType === 'title' || phType === 'ctrtitle' || phType === 'subtitle';

      const pEls = Array.from(sp.getElementsByTagNameNS('*', 'p'));
      for (const pEl of pEls) {
        const tEls = Array.from(pEl.getElementsByTagNameNS('*', 't'));
        const text = tEls.map((t) => t.textContent || '').join('').trim();
        if (!text) continue;
        const pPr = pEl.getElementsByTagNameNS('*', 'pPr')[0];
        const lvl = parseInt(pPr?.getAttribute('lvl') || '0', 10) || 0;

        if (!slideTitle && (phType === 'title' || phType === 'ctrtitle')) {
          slideTitle = text;
        } else {
          paragraphs.push({ text, level: lvl, isTitle: isTitlePlaceholder });
        }
      }
    }

    // Fallback title if no explicit title placeholder was set
    if (!slideTitle && paragraphs.length > 0) {
      const first = paragraphs.shift()!;
      slideTitle = first.text;
    }

    // Extract tables (<a:tbl>)
    const tblEls = Array.from(xmlDoc.getElementsByTagNameNS('*', 'tbl'));
    for (const tbl of tblEls) {
      const rows: string[][] = [];
      const trEls = Array.from(tbl.getElementsByTagNameNS('*', 'tr'));
      for (const tr of trEls) {
        const cells: string[] = [];
        const tcEls = Array.from(tr.getElementsByTagNameNS('*', 'tc'));
        for (const tc of tcEls) {
          const tEls = Array.from(tc.getElementsByTagNameNS('*', 't'));
          cells.push(tEls.map((t) => t.textContent || '').join('').trim());
        }
        if (cells.some(Boolean)) rows.push(cells);
      }
      if (rows.length > 0) tables.push(rows);
    }

    // Resolve embedded images & speaker notes from slide .rels
    const relsPath = `ppt/slides/_rels/slide${slideNum}.xml.rels`;
    let notes = '';
    const relsFile = zip.file(relsPath);
    if (relsFile) {
      const relsXml = await relsFile.async('string');
      const relsDoc = parser.parseFromString(relsXml, 'application/xml');
      const relEls = Array.from(relsDoc.getElementsByTagNameNS('*', 'Relationship'));
      for (const rel of relEls) {
        const type = rel.getAttribute('Type') || '';
        const target = rel.getAttribute('Target') || '';
        if (!target || target.startsWith('http://') || target.startsWith('https://')) continue;

        const normalizedTarget = target.replace(/^(\.\.\/)+/, 'ppt/').replace(/^\/+/, '');
        if (type.endsWith('/image')) {
          const imgFile = zip.file(normalizedTarget);
          const mime = getMediaMimeFromExt(normalizedTarget);
          if (imgFile && mime && images.length < 6) {
            try {
              const b64 = await imgFile.async('base64');
              images.push(`data:${mime};base64,${b64}`);
            } catch {
              // Ignore broken embedded media
            }
          }
        } else if (type.endsWith('/notesSlide')) {
          const notesFile = zip.file(normalizedTarget);
          if (notesFile) {
            try {
              const notesXml = await notesFile.async('string');
              const notesDoc = parser.parseFromString(notesXml, 'application/xml');
              const noteParagraphs = Array.from(notesDoc.getElementsByTagNameNS('*', 'p'))
                .map((p) =>
                  Array.from(p.getElementsByTagNameNS('*', 't'))
                    .map((t) => t.textContent || '')
                    .join('')
                    .trim()
                )
                .filter((line) => line && !/^\d+$/.test(line));
              notes = noteParagraphs.join('\n');
            } catch {
              // Ignore unreadable notes XML
            }
          }
        }
      }
    }

    const slideObj: ParsedPptxSlide = {
      index: i + 1,
      title: slideTitle || `Slide ${i + 1}`,
      paragraphs,
      tables,
      images,
      notes,
    };
    slides.push(slideObj);

    const textLines = [
      `## Slide ${i + 1}: ${slideObj.title}`,
      ...paragraphs.map((p) => `${'  '.repeat(Math.min(3, p.level))}- ${p.text}`),
      ...tables.map((t) => t.map((r) => `| ${r.join(' | ')} |`).join('\n')),
      ...(notes ? [`Notes: ${notes}`] : []),
    ];
    allTextChunks.push(textLines.join('\n'));
  }

  return {
    slides,
    rawText: allTextChunks.join('\n\n'),
  };
}

function columnLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

/**
 * Parse a .xlsx Excel archive directly into sheets + rows using JSZip.
 */
export async function parseXlsxFromBytes(
  bytes: Uint8Array
): Promise<{ sheets: ParsedSpreadsheetSheet[]; rawText: string }> {
  const zip = await JSZip.loadAsync(bytes);
  const parser = new DOMParser();

  // 1. Read shared strings table if present
  const sharedStrings: string[] = [];
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (ssFile) {
    const ssXml = await ssFile.async('string');
    const ssDoc = parser.parseFromString(ssXml, 'application/xml');
    const siEls = Array.from(ssDoc.getElementsByTagNameNS('*', 'si'));
    for (const si of siEls) {
      const tEls = Array.from(si.getElementsByTagNameNS('*', 't'));
      sharedStrings.push(tEls.map((t) => t.textContent || '').join(''));
    }
  }

  // 2. Map workbook sheet names -> worksheet file paths
  const sheetEntries: { name: string; path: string }[] = [];
  const wbFile = zip.file('xl/workbook.xml');
  const wbRelsFile = zip.file('xl/_rels/workbook.xml.rels');

  if (wbFile && wbRelsFile) {
    const wbDoc = parser.parseFromString(await wbFile.async('string'), 'application/xml');
    const relsDoc = parser.parseFromString(await wbRelsFile.async('string'), 'application/xml');
    const relMap = new Map<string, string>();
    for (const rel of Array.from(relsDoc.getElementsByTagNameNS('*', 'Relationship'))) {
      const id = rel.getAttribute('Id') || '';
      const target = rel.getAttribute('Target') || '';
      if (id && target) {
        const clean = target.startsWith('/') ? target.slice(1) : target.startsWith('xl/') ? target : `xl/${target}`;
        relMap.set(id, clean);
      }
    }
    const sheetEls = Array.from(wbDoc.getElementsByTagNameNS('*', 'sheet'));
    for (const sh of sheetEls) {
      const name = sh.getAttribute('name') || `Sheet ${sheetEntries.length + 1}`;
      const rId =
        sh.getAttribute('r:id') ||
        sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ||
        '';
      const targetPath = relMap.get(rId);
      if (targetPath && zip.file(targetPath)) {
        sheetEntries.push({ name, path: targetPath });
      }
    }
  }

  // Fallback: discover worksheets by path order
  if (sheetEntries.length === 0) {
    const paths = Object.keys(zip.files)
      .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
      .sort((a, b) => {
        const na = parseInt(a.match(/sheet(\d+)\.xml$/i)?.[1] || '0', 10);
        const nb = parseInt(b.match(/sheet(\d+)\.xml$/i)?.[1] || '0', 10);
        return na - nb;
      });
    paths.forEach((p, idx) => sheetEntries.push({ name: `Sheet ${idx + 1}`, path: p }));
  }

  const sheets: ParsedSpreadsheetSheet[] = [];
  const textChunks: string[] = [];

  for (const entry of sheetEntries.slice(0, 16)) {
    const wsFile = zip.file(entry.path);
    if (!wsFile) continue;
    const wsDoc = parser.parseFromString(await wsFile.async('string'), 'application/xml');
    const rowEls = Array.from(wsDoc.getElementsByTagNameNS('*', 'row')).slice(0, 500);
    const rows: string[][] = [];
    let maxCols = 0;

    for (const rowEl of rowEls) {
      const rowArr: string[] = [];
      const cEls = Array.from(rowEl.getElementsByTagNameNS('*', 'c'));
      for (const c of cEls) {
        const ref = c.getAttribute('r') || '';
        const colMatch = ref.match(/^([A-Z]+)/i);
        const colIdx = colMatch ? columnLettersToIndex(colMatch[1].toUpperCase()) : rowArr.length;
        const cellType = c.getAttribute('t') || '';
        let val = '';

        if (cellType === 's') {
          const v = c.getElementsByTagNameNS('*', 'v')[0]?.textContent || '';
          const idx = parseInt(v, 10);
          val = Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : v;
        } else if (cellType === 'inlineStr') {
          const tEls = Array.from(c.getElementsByTagNameNS('*', 't'));
          val = tEls.map((t) => t.textContent || '').join('');
        } else if (cellType === 'b') {
          val = c.getElementsByTagNameNS('*', 'v')[0]?.textContent === '1' ? 'TRUE' : 'FALSE';
        } else {
          val = c.getElementsByTagNameNS('*', 'v')[0]?.textContent || '';
        }

        if (colIdx < 80) {
          rowArr[colIdx] = val;
          if (colIdx + 1 > maxCols) maxCols = colIdx + 1;
        }
      }
      if (rowArr.some((cell) => cell !== undefined && cell !== '')) {
        rows.push(rowArr);
      }
    }

    const normalizedRows = rows.map((r) =>
      Array.from({ length: maxCols }, (_, idx) => (r[idx] ?? '').toString())
    );
    sheets.push({ name: entry.name, rows: normalizedRows });
    textChunks.push(
      `### ${entry.name}\n` +
        normalizedRows
          .slice(0, 120)
          .map((r) => r.join('\t'))
          .join('\n')
    );
  }

  return { sheets, rawText: textChunks.join('\n\n') };
}

/**
 * Parse OpenDocument (.odt, .odp, .ods) archives using JSZip.
 */
export async function parseOpenDocumentFromBytes(
  bytes: Uint8Array,
  kind: 'odt' | 'odp' | 'ods'
): Promise<{ html: string; rawText: string }> {
  const zip = await JSZip.loadAsync(bytes);
  const contentFile = zip.file('content.xml');
  if (!contentFile) {
    throw new Error(`Invalid ${kind.toUpperCase()} archive: missing content.xml`);
  }
  const xmlStr = await contentFile.async('string');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');
  const nodes = Array.from(xmlDoc.getElementsByTagNameNS('*', 'p'));
  const lines: string[] = [];
  const htmlParts: string[] = [];
  for (const n of nodes) {
    const txt = (n.textContent || '').trim();
    if (!txt) continue;
    lines.push(txt);
    htmlParts.push(`<p>${escapeHtmlText(txt)}</p>`);
  }
  return {
    html: htmlParts.join('\n') || '<p>Empty OpenDocument file.</p>',
    rawText: lines.join('\n\n'),
  };
}

/**
 * Parse CSV or TSV text into a 2D table array cleanly handling quoted fields.
 */
export function parseCsvText(raw: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.slice(0, 600);
}

/**
 * Strip basic RTF control codes to produce readable plain text for .rtf files.
 */
export function extractRtfText(rawRtf: string): string {
  return rawRtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, '\t')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\{\\\*?[^{}]*\}/g, '')
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Best-effort readable string extraction for legacy binary Office formats (.doc, .ppt, .xls).
 */
export function extractLegacyBinaryText(bytes: Uint8Array): string {
  // Check for ASCII/UTF-8 RTF first
  const head = new TextDecoder('latin1').decode(bytes.slice(0, 16));
  if (head.startsWith('{\\rtf')) {
    return extractRtfText(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
  }

  // Extract UTF-16LE readable segments (used by legacy Word/PowerPoint/Excel OLE2 streams)
  const utf16Runs: string[] = [];
  let current = '';
  for (let i = 0; i + 1 < bytes.length && utf16Runs.length < 4000; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    if ((code >= 32 && code <= 126) || code === 10 || code === 13 || code === 9) {
      current += String.fromCharCode(code);
    } else {
      if (current.trim().length >= 10) {
        utf16Runs.push(current.trim());
      }
      current = '';
    }
  }
  if (current.trim().length >= 10) utf16Runs.push(current.trim());

  // Also scan ASCII runs
  const asciiRuns: string[] = [];
  let asciiCur = '';
  for (let i = 0; i < bytes.length && asciiRuns.length < 4000; i++) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 10 || b === 13 || b === 9) {
      asciiCur += String.fromCharCode(b);
    } else {
      if (asciiCur.trim().length >= 12) {
        asciiRuns.push(asciiCur.trim());
      }
      asciiCur = '';
    }
  }
  if (asciiCur.trim().length >= 12) asciiRuns.push(asciiCur.trim());

  const best = utf16Runs.join('\n').length >= asciiRuns.join('\n').length ? utf16Runs : asciiRuns;
  const filtered = best.filter(
    (line) =>
      /[a-zA-Z]{3,}/.test(line) &&
      !/^(Root Entry|WordDocument|PowerPoint Document|Current User|Workbook|SummaryInformation|DocumentSummaryInformation|Microsoft|Times New Roman|Calibri|Arial)$/i.test(
        line
      )
  );
  return Array.from(new Set(filtered)).join('\n\n').slice(0, 35000);
}

/**
 * Extract plain text from a PDF using pdfjs-dist (used for AI grounding & searchability).
 */
export async function extractPdfTextFromBytes(
  bytes: Uint8Array,
  maxPages = 25
): Promise<{ text: string; numPages: number }> {
  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
  const pdf = await loadingTask.promise;
  const limit = Math.min(pdf.numPages, maxPages);
  const pagesText: string[] = [];

  for (let p = 1; p <= limit; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const pageStr = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (pageStr) {
      pagesText.push(`--- Page ${p} ---\n${pageStr}`);
    }
  }

  return {
    text: pagesText.join('\n\n').slice(0, 45000),
    numPages: pdf.numPages,
  };
}

/**
 * Unified async text extractor called when uploading PDF / DOCX / PPTX / XLSX / ODT / RTF / legacy Office files
 * so both Aether-Notebook RAG grounding and Gemini chat attachments receive rich extracted text!
 */
export async function extractUploadedDocumentText(
  fileName: string,
  mimeType: string,
  dataUrl: string
): Promise<{ text: string; summaryNote?: string }> {
  const kind = detectDocumentKind(fileName, mimeType, dataUrl);
  const bytes = dataUrlToUint8Array(dataUrl);
  if (!bytes) return { text: '' };

  try {
    if (kind === 'pdf') {
      const res = await extractPdfTextFromBytes(bytes, 25);
      return {
        text: res.text,
        summaryNote: `${res.numPages} page${res.numPages === 1 ? '' : 's'}`,
      };
    }
    if (kind === 'docx') {
      const res = await parseDocxFromBytes(bytes);
      return { text: res.rawText.slice(0, 45000), summaryNote: 'Word Document' };
    }
    if (kind === 'pptx') {
      const res = await parsePptxFromBytes(bytes);
      return {
        text: res.rawText.slice(0, 45000),
        summaryNote: `${res.slides.length} slide${res.slides.length === 1 ? '' : 's'}`,
      };
    }
    if (kind === 'xlsx') {
      const res = await parseXlsxFromBytes(bytes);
      return {
        text: res.rawText.slice(0, 45000),
        summaryNote: `${res.sheets.length} sheet${res.sheets.length === 1 ? '' : 's'}`,
      };
    }
    if (kind === 'odt' || kind === 'odp' || kind === 'ods') {
      const res = await parseOpenDocumentFromBytes(bytes, kind);
      return { text: res.rawText.slice(0, 45000), summaryNote: kind.toUpperCase() };
    }
    if (kind === 'rtf') {
      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      return { text: extractRtfText(decoded).slice(0, 45000), summaryNote: 'RTF Document' };
    }
    if (kind === 'doc' || kind === 'ppt' || kind === 'xls') {
      const extracted = extractLegacyBinaryText(bytes);
      return { text: extracted, summaryNote: `Legacy ${kind.toUpperCase()}` };
    }
  } catch {
    // Gracefully fall back if a binary file is encrypted or non-standard
  }
  return { text: '' };
}

export interface ExtractedSourceVisual {
  id: string;
  name: string;
  sourceTitle: string;
  dataUrl: string;
  mimeType: string;
  pageNumber?: number;
}

/**
 * Renders a specific 1-based PDF page from a PDF data URL into a crisp JPEG data URL
 * so AI agents can embed real figures/pages directly from an uploaded PDF source.
 */
export async function renderPdfPageToDataUrl(
  pdfDataUrl: string,
  pageNumber = 1,
  maxDimension = 1400
): Promise<string | null> {
  if (typeof document === 'undefined' || !pdfDataUrl) return null;
  const bytes = dataUrlToUint8Array(pdfDataUrl);
  if (!bytes) return null;

  try {
    const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
    const pdf = await loadingTask.promise;
    const safePage = Math.max(1, Math.min(pdf.numPages, Math.round(pageNumber) || 1));
    const page = await pdf.getPage(safePage);
    const baseViewport = page.getViewport({ scale: 1 });
    const longest = Math.max(baseViewport.width, baseViewport.height, 1);
    const scale = Math.min(2.2, Math.max(1.0, maxDimension / longest));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.88);
    return jpegUrl && jpegUrl.startsWith('data:image/') ? jpegUrl : null;
  } catch {
    return null;
  }
}

/**
 * Extracts real embedded raster images (or rendered PDF pages) directly from an uploaded
 * workspace source or chat document attachment (Image, PDF, PPTX, DOCX).
 */
export async function extractSourceDocumentVisuals(
  source: {
    id?: string;
    title: string;
    mimeType?: string;
    dataUrl?: string;
    isImage?: boolean;
    type?: string;
  },
  options?: {
    maxImages?: number;
    pdfPages?: number[];
  }
): Promise<ExtractedSourceVisual[]> {
  if (!source?.dataUrl) return [];
  const maxImages = Math.max(1, Math.min(6, options?.maxImages ?? 3));
  const kind = detectDocumentKind(source.title, source.mimeType, source.dataUrl, source.isImage);

  // 1. Direct image source
  if (kind === 'image' && source.dataUrl.startsWith('data:image/')) {
    const mimeMatch = source.dataUrl.match(/^data:(image\/[^;,]+)/i);
    return [
      {
        id: `vis-${source.id || source.title}-0`,
        name: source.title,
        sourceTitle: source.title,
        dataUrl: source.dataUrl,
        mimeType: source.mimeType || mimeMatch?.[1] || 'image/png',
      },
    ];
  }

  // 2. PPTX / DOCX embedded raster media
  if (kind === 'pptx' || kind === 'docx') {
    const bytes = dataUrlToUint8Array(source.dataUrl);
    if (!bytes) return [];
    try {
      const zip = await JSZip.loadAsync(bytes);
      const mediaPrefix = kind === 'pptx' ? 'ppt/media/' : 'word/media/';
      const mediaPaths = Object.keys(zip.files)
        .filter((p) => p.startsWith(mediaPrefix) && !zip.files[p].dir)
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

      const visuals: ExtractedSourceVisual[] = [];
      for (const path of mediaPaths) {
        if (visuals.length >= maxImages) break;
        const mime = getMediaMimeFromExt(path);
        if (!mime || mime === 'image/svg+xml') continue;
        const entry = zip.file(path);
        if (!entry) continue;
        try {
          const b64 = await entry.async('base64');
          // Skip tiny bullet/icon artifacts (< ~2 KB)
          if (b64.length < 2800) continue;
          const fileName = path.split('/').pop() || `image-${visuals.length + 1}`;
          visuals.push({
            id: `vis-${source.id || source.title}-${visuals.length}`,
            name: `${source.title} (${fileName})`,
            sourceTitle: source.title,
            dataUrl: `data:${mime};base64,${b64}`,
            mimeType: mime,
          });
        } catch {
          // ignore unreadable media entry
        }
      }
      return visuals;
    } catch {
      return [];
    }
  }

  // 3. PDF page snapshot(s)
  if (kind === 'pdf') {
    const requestedPages =
      options?.pdfPages && options.pdfPages.length > 0
        ? options.pdfPages.slice(0, maxImages)
        : [1];
    const visuals: ExtractedSourceVisual[] = [];
    for (const p of requestedPages) {
      const dataUrl = await renderPdfPageToDataUrl(source.dataUrl, p);
      if (dataUrl) {
        visuals.push({
          id: `vis-${source.id || source.title}-p${p}`,
          name: `${source.title} — Page ${p}`,
          sourceTitle: source.title,
          dataUrl,
          mimeType: 'image/jpeg',
          pageNumber: p,
        });
      }
    }
    return visuals;
  }

  return [];
}

