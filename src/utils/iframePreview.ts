/**
 * Utilities for converting base64 data URLs to Blob URLs and building themed iframe documents
 * so uploaded PDFs, images, and generated NotebookLM studio documents render cleanly inside <iframe>.
 */

const SAFE_BLOB_PREVIEW_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'text/plain',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'audio/mp4',
  'audio/aac',
  'video/mp4',
  'video/webm',
  'video/ogg',
]);

const SAFE_DOWNLOAD_DATA_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'text/plain',
  'text/markdown',
  'text/csv',
  'text/tab-separated-values',
  'application/json',
  'application/rtf',
  'text/rtf',
  'application/octet-stream',
  'application/msword',
  'application/vnd.ms-powerpoint',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.presentation',
  'application/vnd.oasis.opendocument.spreadsheet',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'audio/mp4',
  'audio/aac',
  'video/mp4',
  'video/webm',
  'video/ogg',
]);

function normalizeDataUrlMime(header: string): string {
  const mimeMatch = header.match(/^data:([^;,]+)/i);
  return (mimeMatch ? mimeMatch[1] : '').toLowerCase().trim();
}

export function sanitizeSafeDownloadUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const cleaned = rawUrl.replace(/[\u0000-\u001F\u007F]+/g, '').trim();
  if (!cleaned) return undefined;

  if (cleaned.startsWith('data:')) {
    const commaIdx = cleaned.indexOf(',');
    if (commaIdx === -1) return undefined;
    const header = cleaned.slice(0, commaIdx);
    const mime = normalizeDataUrlMime(header);
    if (!SAFE_DOWNLOAD_DATA_MIMES.has(mime)) return undefined;
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' || parsed.protocol === 'blob:') {
      return cleaned;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function sanitizeImageSrc(rawSrc?: string | null): string {
  if (!rawSrc || typeof rawSrc !== 'string') return '';
  const cleaned = rawSrc.replace(/[\u0000-\u001F\u007F]+/g, '').trim();
  if (!cleaned) return '';

  if (/^data:image\/(png|jpeg|jpg|gif|webp|bmp);base64,[a-zA-Z0-9+/=\s]+$/i.test(cleaned)) {
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' || parsed.protocol === 'blob:') {
      return cleaned;
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeHexColor(rawHex: string, fallback = '#38bdf8'): string {
  const cleaned = String(rawHex || '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(cleaned) ? cleaned : fallback;
}

export function dataUrlToBlobUrl(dataUrl?: string, fallbackMime?: string): string | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const cleaned = dataUrl.replace(/[\u0000-\u001F\u007F]+/g, '').trim();
  if (!cleaned) return null;

  if (!cleaned.startsWith('data:')) {
    // Only allow already-safe blob: URLs; never pass javascript:, html:, or arbitrary URLs into an iframe
    try {
      const parsed = new URL(cleaned);
      return parsed.protocol === 'blob:' ? cleaned : null;
    } catch {
      return null;
    }
  }

  try {
    const commaIdx = cleaned.indexOf(',');
    if (commaIdx === -1) return null;
    const header = cleaned.slice(0, commaIdx);
    const payload = cleaned.slice(commaIdx + 1);
    const rawMime = normalizeDataUrlMime(header);
    const resolvedMime =
      rawMime && rawMime !== 'application/octet-stream'
        ? rawMime
        : (fallbackMime || '').toLowerCase().trim();

    // Block executable same-origin MIME types such as text/html and image/svg+xml
    if (!SAFE_BLOB_PREVIEW_MIMES.has(resolvedMime)) {
      return null;
    }

    const isBase64 = /;base64/i.test(header);
    let bytes: Uint8Array;
    if (isBase64) {
      const binaryStr = atob(payload.replace(/\s+/g, ''));
      const len = binaryStr.length;
      bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
    } else {
      const decoded = decodeURIComponent(payload);
      bytes = new TextEncoder().encode(decoded);
    }
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: resolvedMime });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export function buildStyledHtmlIframeDoc(
  title: string,
  innerHtml: string,
  darkMode: boolean,
  accentHex: string,
  badgeLabel = 'Document Preview'
): string {
  const safeTitle = escapeHtml(title);
  const safeBadge = escapeHtml(badgeLabel);
  const safeAccent = sanitizeHexColor(accentHex);
  // Strip any script/iframe/object/event-handler attributes before placing into sandboxed srcDoc
  const sanitizedInner = innerHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\shref\s*=\s*(?:"javascript:[^"]*"|'javascript:[^']*')/gi, ' href="#"');

  const bg = darkMode ? '#0b1120' : '#f1f5f9';
  const paper = darkMode ? '#111827' : '#ffffff';
  const text = darkMode ? '#e2e8f0' : '#0f172a';
  const muted = darkMode ? '#94a3b8' : '#475569';
  const surface = darkMode ? 'rgba(255,255,255,0.04)' : '#f8fafc';
  const border = darkMode ? 'rgba(255,255,255,0.12)' : '#e2e8f0';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline';" />
<title>${safeTitle}</title>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: ${bg};
    color: ${text};
    font-family: Inter, Ubuntu, Cantarell, "Noto Sans", "Liberation Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.7;
    font-size: 14.5px;
  }
  .sheet {
    max-width: 840px;
    margin: 20px auto 36px;
    padding: 36px 44px 48px;
    background: ${paper};
    border: 1px solid ${border};
    border-radius: 14px;
    box-shadow: 0 12px 36px rgba(0,0,0,${darkMode ? '0.35' : '0.08'});
  }
  .doc-header {
    border-bottom: 1px solid ${border};
    padding-bottom: 14px;
    margin-bottom: 22px;
  }
  .doc-badge {
    display: inline-block;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    padding: 3px 9px;
    border-radius: 999px;
    background: ${safeAccent}22;
    color: ${safeAccent};
    border: 1px solid ${safeAccent}55;
    margin-bottom: 8px;
  }
  h1.doc-title {
    margin: 0;
    font-size: 20px;
    font-weight: 800;
    color: ${text};
    word-break: break-word;
  }
  .doc-body h1, .doc-body h2, .doc-body h3, .doc-body h4 {
    color: ${text};
    margin-top: 1.35em;
    margin-bottom: 0.5em;
    line-height: 1.3;
  }
  .doc-body h1 { font-size: 21px; }
  .doc-body h2 { font-size: 17.5px; border-bottom: 1px solid ${border}; padding-bottom: 4px; color: ${safeAccent}; }
  .doc-body h3 { font-size: 15.5px; }
  .doc-body p { margin: 0.65em 0; }
  .doc-body ul, .doc-body ol { padding-left: 1.6em; margin: 0.65em 0; }
  .doc-body li { margin: 0.25em 0; }
  .doc-body img { max-width: 100%; height: auto; border-radius: 8px; margin: 10px 0; }
  .doc-body table {
    width: 100%;
    border-collapse: collapse;
    margin: 14px 0;
    font-size: 13px;
  }
  .doc-body th, .doc-body td {
    border: 1px solid ${border};
    padding: 7px 10px;
    text-align: left;
    vertical-align: top;
  }
  .doc-body th {
    background: ${surface};
    font-weight: 700;
  }
  .doc-body blockquote {
    margin: 1em 0;
    padding: 10px 14px;
    border-left: 3px solid ${safeAccent};
    background: ${surface};
    color: ${muted};
    border-radius: 0 8px 8px 0;
  }
  .doc-body strong { color: ${darkMode ? '#ffffff' : '#020617'}; }
  .doc-body a { color: ${safeAccent}; text-decoration: underline; }
  @media (max-width: 640px) {
    .sheet { margin: 8px; padding: 20px 18px 28px; }
  }
</style>
</head>
<body>
  <article class="sheet">
    <header class="doc-header">
      <div class="doc-badge">${safeBadge}</div>
      <h1 class="doc-title">${safeTitle}</h1>
    </header>
    <div class="doc-body">${sanitizedInner}</div>
  </article>
</body>
</html>`;
}

export function buildImageIframeDoc(
  src: string,
  title: string,
  darkMode: boolean
): string {
  const safeTitle = escapeHtml(title);
  const safeSrc = escapeHtml(sanitizeImageSrc(src));
  const bg = darkMode ? '#090d16' : '#f1f5f9';
  const grid = darkMode ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.04)';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob: https:; style-src 'unsafe-inline';" />
<title>${safeTitle}</title>
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    background-color: ${bg};
    background-image: linear-gradient(45deg, ${grid} 25%, transparent 25%),
      linear-gradient(-45deg, ${grid} 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, ${grid} 75%),
      linear-gradient(-45deg, transparent 75%, ${grid} 75%);
    background-size: 24px 24px;
    background-position: 0 0, 0 12px, 12px -12px, -12px 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: auto;
  }
  img {
    max-width: 96%;
    max-height: 96%;
    object-fit: contain;
    border-radius: 10px;
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.45);
  }
</style>
</head>
<body>
  ${safeSrc ? `<img src="${safeSrc}" alt="${safeTitle}" />` : `<p style="font-family:sans-serif;color:#94a3b8;font-size:13px;">Preview unavailable for this image source.</p>`}
</body>
</html>`;
}

export function buildGeneratedMarkdownIframeDoc(
  title: string,
  markdown: string,
  darkMode: boolean,
  accentHex: string
): string {
  const safeTitle = escapeHtml(title);
  const safeAccent = sanitizeHexColor(accentHex);
  const bodyHtml = simpleMarkdownToHtml(markdown);
  const bg = darkMode ? '#0b1120' : '#ffffff';
  const text = darkMode ? '#e2e8f0' : '#0f172a';
  const muted = darkMode ? '#94a3b8' : '#475569';
  const surface = darkMode ? 'rgba(255,255,255,0.04)' : '#f8fafc';
  const border = darkMode ? 'rgba(255,255,255,0.12)' : '#e2e8f0';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
<title>${safeTitle}</title>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: ${bg};
    color: ${text};
    font-family: Inter, Ubuntu, Cantarell, "Noto Sans", "Liberation Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.7;
    font-size: 14px;
  }
  .page {
    max-width: 800px;
    margin: 0 auto;
    padding: 28px 32px 48px;
  }
  .doc-header {
    border-bottom: 1px solid ${border};
    padding-bottom: 14px;
    margin-bottom: 22px;
  }
  .doc-badge {
    display: inline-block;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    padding: 3px 9px;
    border-radius: 999px;
    background: ${safeAccent}22;
    color: ${safeAccent};
    border: 1px solid ${safeAccent}55;
    margin-bottom: 8px;
  }
  h1.doc-title {
    margin: 0;
    font-size: 22px;
    font-weight: 800;
    color: ${text};
  }
  h1, h2, h3, h4 {
    color: ${text};
    margin-top: 1.4em;
    margin-bottom: 0.5em;
    line-height: 1.3;
  }
  h2 { font-size: 17px; border-bottom: 1px solid ${border}; padding-bottom: 4px; color: ${safeAccent}; }
  h3 { font-size: 15px; }
  p { margin: 0.7em 0; }
  ul, ol { padding-left: 1.5em; margin: 0.7em 0; }
  li { margin: 0.3em 0; }
  blockquote {
    margin: 1em 0;
    padding: 10px 14px;
    border-left: 3px solid ${safeAccent};
    background: ${surface};
    color: ${muted};
    border-radius: 0 8px 8px 0;
  }
  code {
    font-family: "JetBrains Mono", "Ubuntu Mono", "Noto Sans Mono", "DejaVu Sans Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12.5px;
    background: ${surface};
    padding: 2px 6px;
    border-radius: 5px;
    border: 1px solid ${border};
  }
  pre {
    background: ${surface};
    padding: 14px;
    border-radius: 10px;
    border: 1px solid ${border};
    overflow-x: auto;
  }
  pre code { border: none; padding: 0; background: none; }
  hr { border: none; border-top: 1px solid ${border}; margin: 1.5em 0; }
  strong { color: ${darkMode ? '#ffffff' : '#020617'}; font-weight: 700; }
</style>
</head>
<body>
  <article class="page">
    <header class="doc-header">
      <div class="doc-badge">Aether Studio Generated Document</div>
      <h1 class="doc-title">${safeTitle}</h1>
    </header>
    ${bodyHtml}
  </article>
</body>
</html>`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineMarkdown(line: string): string {
  let out = escapeHtml(line);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

function simpleMarkdownToHtml(md: string): string {
  const lines = md.split(/\r?\n/);
  const html: string[] = [];
  let inCode = false;
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      html.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      html.push('</ol>');
      inOl = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine;
    if (line.trim().startsWith('```')) {
      closeLists();
      if (!inCode) {
        inCode = true;
        html.push('<pre><code>');
      } else {
        inCode = false;
        html.push('</code></pre>');
      }
      continue;
    }
    if (inCode) {
      html.push(escapeHtml(line) + '\n');
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      closeLists();
      continue;
    }
    if (/^---+$/.test(trimmed)) {
      closeLists();
      html.push('<hr />');
      continue;
    }
    const hMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      closeLists();
      const level = hMatch[1].length;
      html.push(`<h${level}>${formatInlineMarkdown(hMatch[2])}</h${level}>`);
      continue;
    }
    if (trimmed.startsWith('> ')) {
      closeLists();
      html.push(`<blockquote>${formatInlineMarkdown(trimmed.slice(2))}</blockquote>`);
      continue;
    }
    const ulMatch = trimmed.match(/^[-*+]\s+(.*)$/);
    if (ulMatch) {
      if (inOl) {
        html.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        html.push('<ul>');
        inUl = true;
      }
      html.push(`<li>${formatInlineMarkdown(ulMatch[1])}</li>`);
      continue;
    }
    const olMatch = trimmed.match(/^\d+\.\s+(.*)$/);
    if (olMatch) {
      if (inUl) {
        html.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        html.push('<ol>');
        inOl = true;
      }
      html.push(`<li>${formatInlineMarkdown(olMatch[1])}</li>`);
      continue;
    }
    closeLists();
    html.push(`<p>${formatInlineMarkdown(trimmed)}</p>`);
  }

  closeLists();
  if (inCode) html.push('</code></pre>');
  return html.join('\n');
}
