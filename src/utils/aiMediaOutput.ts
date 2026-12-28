import { ChatAttachment } from '../types';
import { generateGeminiImage } from './geminiClient';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function slugifyFileName(title: string, fallback: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

/**
 * Sanitizes text to WinAnsi / standard ASCII printable characters for PDF Type1 Helvetica/Courier fonts.
 */
function sanitizePdfText(raw: string): string {
  return raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/\t/g, '    ')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function stripInlineMarkdownForPdf(line: string): string {
  return line
    .replace(/\*\*\*(.*?)\*\*\*/g, '$1')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');
}

function wrapLine(text: string, maxChars: number): string[] {
  if (!text) return [''];
  if (text.length <= maxChars) return [text];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
      }
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
        current = '';
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface PdfLineSpec {
  text: string;
  font: 'F1' | 'F2' | 'F3'; // F1=Helvetica, F2=Helvetica-Bold, F3=Courier
  size: number;
  leading: number;
  indent: number;
  isRule?: boolean;
}

/**
 * Generates a clean, standards-compliant multi-page PDF 1.4 binary data URL directly in the browser.
 * Supports document title header, headings (# / ## / ###), bullet/numbered lists, code blocks, and page numbers.
 */
export function generateMarkdownPdfDataUrl(title: string, markdownContent: string): {
  dataUrl: string;
  sizeBytes: number;
} {
  const PAGE_W = 612; // US Letter 8.5in
  const PAGE_H = 792; // US Letter 11in
  const MARGIN_X = 52;
  const TOP_Y = PAGE_H - 54;
  const BOTTOM_Y = 58;

  const specs: PdfLineSpec[] = [];
  const cleanTitle = title.trim() || 'Generated Document';

  // Document title banner
  for (const w of wrapLine(cleanTitle, 52)) {
    specs.push({ text: w, font: 'F2', size: 18, leading: 24, indent: 0 });
  }
  specs.push({
    text: `Generated ${new Date().toLocaleDateString()}`,
    font: 'F1',
    size: 9,
    leading: 16,
    indent: 0,
  });
  specs.push({ text: '', font: 'F1', size: 8, leading: 12, indent: 0, isRule: true });

  const rawLines = markdownContent.replace(/\r\n/g, '\n').split('\n');
  let inCodeBlock = false;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      specs.push({ text: '', font: 'F1', size: 6, leading: 6, indent: 0 });
      continue;
    }

    if (inCodeBlock) {
      for (const w of wrapLine(rawLine, 78)) {
        specs.push({ text: w, font: 'F3', size: 9, leading: 13, indent: 14 });
      }
      continue;
    }

    if (!trimmed) {
      specs.push({ text: '', font: 'F1', size: 8, leading: 10, indent: 0 });
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      specs.push({ text: '', font: 'F1', size: 8, leading: 12, indent: 0, isRule: true });
      continue;
    }

    const h1 = trimmed.match(/^#\s+(.+)$/);
    if (h1) {
      specs.push({ text: '', font: 'F1', size: 6, leading: 6, indent: 0 });
      for (const w of wrapLine(stripInlineMarkdownForPdf(h1[1]), 60)) {
        specs.push({ text: w, font: 'F2', size: 14.5, leading: 20, indent: 0 });
      }
      continue;
    }

    const h2 = trimmed.match(/^##\s+(.+)$/);
    if (h2) {
      specs.push({ text: '', font: 'F1', size: 5, leading: 5, indent: 0 });
      for (const w of wrapLine(stripInlineMarkdownForPdf(h2[1]), 68)) {
        specs.push({ text: w, font: 'F2', size: 12.5, leading: 17, indent: 0 });
      }
      continue;
    }

    const h3 = trimmed.match(/^###\s+(.+)$/);
    if (h3) {
      for (const w of wrapLine(stripInlineMarkdownForPdf(h3[1]), 74)) {
        specs.push({ text: w, font: 'F2', size: 11, leading: 15, indent: 0 });
      }
      continue;
    }

    const bullet = trimmed.match(/^[-*+]\s+(.+)$/);
    if (bullet) {
      const wrapped = wrapLine(stripInlineMarkdownForPdf(bullet[1]), 76);
      wrapped.forEach((w, idx) => {
        specs.push({
          text: idx === 0 ? `-  ${w}` : `   ${w}`,
          font: 'F1',
          size: 10.5,
          leading: 15,
          indent: 12,
        });
      });
      continue;
    }

    const numItem = trimmed.match(/^(\d+[\.\)])\s+(.+)$/);
    if (numItem) {
      const wrapped = wrapLine(stripInlineMarkdownForPdf(numItem[2]), 74);
      wrapped.forEach((w, idx) => {
        specs.push({
          text: idx === 0 ? `${numItem[1]} ${w}` : `   ${w}`,
          font: 'F1',
          size: 10.5,
          leading: 15,
          indent: 12,
        });
      });
      continue;
    }

    // Pipe table row -> readable tab-separated columns
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      if (/^\|[\s:|-]+\|$/.test(trimmed)) continue;
      const cells = trimmed
        .slice(1, -1)
        .split('|')
        .map((c) => stripInlineMarkdownForPdf(c.trim()));
      const rowText = cells.join('   |   ');
      for (const w of wrapLine(rowText, 82)) {
        specs.push({ text: w, font: 'F3', size: 9, leading: 13.5, indent: 4 });
      }
      continue;
    }

    for (const w of wrapLine(stripInlineMarkdownForPdf(trimmed), 84)) {
      specs.push({ text: w, font: 'F1', size: 10.5, leading: 15, indent: 0 });
    }
  }

  // Paginate specs into pages
  const pages: Array<Array<{ spec: PdfLineSpec; y: number }>> = [];
  let currentPage: Array<{ spec: PdfLineSpec; y: number }> = [];
  let cursorY = TOP_Y;

  for (const spec of specs) {
    if (cursorY - spec.leading < BOTTOM_Y) {
      pages.push(currentPage);
      currentPage = [];
      cursorY = TOP_Y;
    }
    currentPage.push({ spec, y: cursorY });
    cursorY -= spec.leading;
  }
  if (currentPage.length > 0 || pages.length === 0) {
    pages.push(currentPage);
  }

  // Build PDF objects:
  // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold, 5: Courier
  // Then for each page i: (6 + i*2) = Page object, (7 + i*2) = Content stream
  const objects: string[] = [];
  const pageObjNums: number[] = [];
  const totalPages = pages.length;

  pages.forEach((_, idx) => {
    pageObjNums.push(6 + idx * 2);
  });

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`
  );
  objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);
  objects.push(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`);
  objects.push(`5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n`);

  pages.forEach((items, pageIdx) => {
    const pageObjId = 6 + pageIdx * 2;
    const contentObjId = 7 + pageIdx * 2;

    const cmds: string[] = [];
    for (const { spec, y } of items) {
      if (spec.isRule) {
        cmds.push(`0.75 w 0.8 0.8 0.84 RG ${MARGIN_X} ${y + 4} m ${PAGE_W - MARGIN_X} ${y + 4} l S 0 0 0 RG`);
      } else if (spec.text) {
        const escaped = sanitizePdfText(spec.text);
        if (escaped) {
          const x = MARGIN_X + spec.indent;
          cmds.push(`BT /${spec.font} ${spec.size} Tf 0.08 0.1 0.14 rg ${x} ${y} Td (${escaped}) Tj ET`);
        }
      }
    }

    // Footer page number
    const footerLabel = sanitizePdfText(`Page ${pageIdx + 1} of ${totalPages}`);
    cmds.push(`BT /F1 8.5 Tf 0.45 0.48 0.54 rg ${PAGE_W - MARGIN_X - 58} 30 Td (${footerLabel}) Tj ET`);

    const stream = cmds.join('\n');
    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  });

  // Assemble PDF bytes & xref table
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  // Encode ASCII PDF string to base64
  const base64 = btoa(pdf);
  return {
    dataUrl: `data:application/pdf;base64,${base64}`,
    sizeBytes: pdf.length,
  };
}

interface EncodedPdfImage {
  name: string;
  width: number;
  height: number;
  jpegBytes: Uint8Array;
}

async function encodeImageDataUrlToJpeg(
  name: string,
  dataUrl: string,
  maxDimension: number = 1600
): Promise<EncodedPdfImage | null> {
  if (!dataUrl || typeof document === 'undefined') return null;

  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    if (!dataUrl.startsWith('data:')) {
      el.crossOrigin = 'anonymous';
    }
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = dataUrl;
  });

  if (!img || !img.naturalWidth || !img.naturalHeight) return null;

  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.88);
  const commaIdx = jpegDataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const b64 = jpegDataUrl.slice(commaIdx + 1);
  const binary = atob(b64);
  const jpegBytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    jpegBytes[i] = binary.charCodeAt(i);
  }

  return {
    name,
    width: targetW,
    height: targetH,
    jpegBytes,
  };
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

/**
 * Generates a multi-page PDF 1.4 binary data URL containing one full fitted photo/image per page
 * with exact byte-level xref offsets and JPEG /DCTDecode XObject streams.
 */
export async function generateImagesPdfDataUrl(
  title: string,
  images: Array<{ name?: string; dataUrl?: string }>
): Promise<{
  dataUrl: string;
  sizeBytes: number;
  pageCount: number;
}> {
  const encoded: EncodedPdfImage[] = [];
  for (let i = 0; i < images.length; i += 1) {
    const item = images[i];
    if (!item?.dataUrl) continue;
    const res = await encodeImageDataUrlToJpeg(
      item.name?.trim() || `Photo ${i + 1}`,
      item.dataUrl
    );
    if (res) encoded.push(res);
  }

  if (encoded.length === 0) {
    throw new Error('No valid images found to export into PDF.');
  }

  const PAGE_W = 612; // US Letter 8.5in
  const PAGE_H = 792; // US Letter 11in
  const MARGIN_X = 40;
  const cleanTitle = (title || 'Photo Compilation').trim() || 'Photo Compilation';
  const totalPages = encoded.length;
  const enc = new TextEncoder();

  // Objects:
  // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold
  // For page idx (0..N-1):
  //   pageObjId    = 5 + idx * 3
  //   contentObjId = 6 + idx * 3
  //   imageObjId   = 7 + idx * 3
  const pageObjNums = encoded.map((_, idx) => 5 + idx * 3);
  const objectChunks: Uint8Array[] = [];

  objectChunks.push(enc.encode(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`));
  objectChunks.push(
    enc.encode(
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`
    )
  );
  objectChunks.push(
    enc.encode(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`)
  );
  objectChunks.push(
    enc.encode(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`)
  );

  encoded.forEach((img, idx) => {
    const pageObjId = 5 + idx * 3;
    const contentObjId = 6 + idx * 3;
    const imageObjId = 7 + idx * 3;

    const topPadding = idx === 0 ? 84 : 48;
    const bottomPadding = 52;
    const boxW = PAGE_W - MARGIN_X * 2;
    const boxH = PAGE_H - topPadding - bottomPadding;

    const scale = Math.min(boxW / img.width, boxH / img.height);
    const drawW = Number((img.width * scale).toFixed(2));
    const drawH = Number((img.height * scale).toFixed(2));
    const drawX = Number(((PAGE_W - drawW) / 2).toFixed(2));
    const drawY = Number((bottomPadding + (boxH - drawH) / 2).toFixed(2));

    const cmds: string[] = [];
    if (idx === 0) {
      const safeTitle = sanitizePdfText(cleanTitle.slice(0, 68));
      const safeSubtitle = sanitizePdfText(
        `${totalPages} ${totalPages === 1 ? 'image' : 'images'} · ${new Date().toLocaleDateString()}`
      );
      cmds.push(`BT /F2 15 Tf 0.08 0.1 0.14 rg ${MARGIN_X} ${PAGE_H - 42} Td (${safeTitle}) Tj ET`);
      cmds.push(`BT /F1 8.5 Tf 0.42 0.46 0.52 rg ${MARGIN_X} ${PAGE_H - 56} Td (${safeSubtitle}) Tj ET`);
      cmds.push(`0.6 w 0.85 0.87 0.91 RG ${MARGIN_X} ${PAGE_H - 65} m ${PAGE_W - MARGIN_X} ${PAGE_H - 65} l S`);
    } else {
      const safeHeaderTitle = sanitizePdfText(cleanTitle.slice(0, 64));
      cmds.push(`BT /F1 8.5 Tf 0.45 0.48 0.54 rg ${MARGIN_X} ${PAGE_H - 30} Td (${safeHeaderTitle}) Tj ET`);
    }

    // Draw image frame & image XObject
    cmds.push(`q ${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm /Im1 Do Q`);
    cmds.push(`0.5 w 0.84 0.86 0.90 RG ${drawX} ${drawY} ${drawW} ${drawH} re S`);

    // Footer caption + page numbering
    const captionLabel = sanitizePdfText(img.name.slice(0, 56));
    const pageLabel = sanitizePdfText(`Page ${idx + 1} of ${totalPages}`);
    cmds.push(`BT /F1 8.5 Tf 0.45 0.48 0.54 rg ${MARGIN_X} 26 Td (${captionLabel}) Tj ET`);
    cmds.push(`BT /F1 8.5 Tf 0.45 0.48 0.54 rg ${PAGE_W - MARGIN_X - 58} 26 Td (${pageLabel}) Tj ET`);

    const contentStream = cmds.join('\n');
    const contentBytes = enc.encode(contentStream);

    objectChunks.push(
      enc.encode(
        `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Im1 ${imageObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
      )
    );

    const contentHeader = enc.encode(
      `${contentObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`
    );
    const contentFooter = enc.encode(`\nendstream\nendobj\n`);
    const contentObj = new Uint8Array(contentHeader.length + contentBytes.length + contentFooter.length);
    contentObj.set(contentHeader, 0);
    contentObj.set(contentBytes, contentHeader.length);
    contentObj.set(contentFooter, contentHeader.length + contentBytes.length);
    objectChunks.push(contentObj);

    const imgHeader = enc.encode(
      `${imageObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.jpegBytes.length} >>\nstream\n`
    );
    const imgFooter = enc.encode(`\nendstream\nendobj\n`);
    const imgObj = new Uint8Array(imgHeader.length + img.jpegBytes.length + imgFooter.length);
    imgObj.set(imgHeader, 0);
    imgObj.set(img.jpegBytes, imgHeader.length);
    imgObj.set(imgFooter, imgHeader.length + img.jpegBytes.length);
    objectChunks.push(imgObj);
  });

  // Compute exact byte offsets for xref table
  const pdfHeader = enc.encode('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');
  const offsets: number[] = [0];
  let cursor = pdfHeader.length;
  for (const chunk of objectChunks) {
    offsets.push(cursor);
    cursor += chunk.length;
  }

  const xrefPos = cursor;
  let xrefStr = `xref\n0 ${objectChunks.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    xrefStr += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xrefStr += `trailer\n<< /Size ${objectChunks.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  const xrefBytes = enc.encode(xrefStr);

  const totalBytes = cursor + xrefBytes.length;
  const pdfBytes = new Uint8Array(totalBytes);
  pdfBytes.set(pdfHeader, 0);
  let writePos = pdfHeader.length;
  for (const chunk of objectChunks) {
    pdfBytes.set(chunk, writePos);
    writePos += chunk.length;
  }
  pdfBytes.set(xrefBytes, writePos);

  const base64 = uint8ArrayToBase64(pdfBytes);
  return {
    dataUrl: `data:application/pdf;base64,${base64}`,
    sizeBytes: totalBytes,
    pageCount: totalPages,
  };
}

export async function buildImagesPdfAttachment(
  title: string,
  images: Array<{ name?: string; dataUrl?: string; isImage?: boolean }>,
  idxSuffix: number = 0
): Promise<ChatAttachment | null> {
  const validImages = images.filter(
    (img): img is { name?: string; dataUrl: string; isImage?: boolean } =>
      Boolean(img?.dataUrl && (img.isImage !== false || img.dataUrl.startsWith('data:image/')))
  );
  if (validImages.length === 0) return null;

  const cleanTitle = title.trim() || 'Captured Photos';
  const { dataUrl, sizeBytes, pageCount } = await generateImagesPdfDataUrl(cleanTitle, validImages);
  const fileName = `${slugifyFileName(cleanTitle, `photos-${idxSuffix + 1}`)}.pdf`;

  return {
    id: `ai-img-pdf-${Date.now()}-${idxSuffix}`,
    name: fileName,
    type: 'application/pdf',
    size: sizeBytes,
    sizeFormatted: formatBytes(sizeBytes),
    isImage: false,
    dataUrl,
    textContent: `Compiled ${pageCount} photo${pageCount === 1 ? '' : 's'} into ${fileName}:\n${validImages
      .map((img, idx) => `${idx + 1}. ${img.name || `Photo ${idx + 1}`}`)
      .join('\n')}`,
  };
}

export function detectImageToPdfIntent(prompt: string): {
  wantsPdf: boolean;
  wantsImagesToPdf: boolean;
  suggestedTitle: string;
} {
  const raw = (prompt || '').trim();
  if (!raw) {
    return { wantsPdf: false, wantsImagesToPdf: false, suggestedTitle: 'Captured Photos' };
  }
  const lower = raw.toLowerCase();
  const mentionsPdf = /\bpdfs?\b/i.test(lower);
  const mentionsPdfVerb =
    /\b(make|create|convert|turn|combine|merge|export|generate|compile|save|put|build|pack)\b/i.test(lower);
  const mentionsImages =
    /\b(image|images|img|imgs|photo|photos|pic|pics|picture|pictures|screenshot|screenshots|scan|scans|page|pages|these|them|this|above|attached|captured|camera)\b/i.test(
      lower
    );

  const wantsPdf = mentionsPdf && mentionsPdfVerb;
  const wantsImagesToPdf = wantsPdf && mentionsImages;

  const quotedTitle =
    raw.match(/["“]([^"”]{2,60})["”]/)?.[1] ||
    raw.match(/\b(?:called|named|titled)\s+([a-z0-9 _-]{2,50})/i)?.[1];
  const suggestedTitle = quotedTitle?.trim() || 'Captured Photos';

  return { wantsPdf, wantsImagesToPdf, suggestedTitle };
}

const SEND_IMAGE_RE = /\[\[SEND_IMAGE:\s*([\s\S]*?)\]\]/gi;
const SEND_PDF_RE = /\[\[SEND_PDF:\s*([^\]]+?)\]\]([\s\S]*?)\[\[\/SEND_PDF\]\]/gi;
const SEND_IMAGES_PDF_RE = /\[\[SEND_IMAGES_PDF:\s*([^\]]+?)\]\](?:\s*\[\[\/SEND_IMAGES_PDF\]\])?/gi;

/**
 * Parses AI media directives (`[[SEND_IMAGE: prompt | aspectRatio]]`, `[[SEND_IMAGES_PDF: Title]]`,
 * and `[[SEND_PDF: Title]]...[[/SEND_PDF]]`) from an assistant response, generates real PNG images
 * & real downloadable PDFs, and returns clean display text plus ready-to-render `ChatAttachment[]`.
 */
export async function processAiMediaDirectives(
  rawReply: string,
  userReferenceAttachments?: ChatAttachment[],
  options?: { enableWebSearch?: boolean }
): Promise<{
  cleanedText: string;
  attachments: ChatAttachment[];
}> {
  if (
    !rawReply ||
    (!rawReply.includes('[[SEND_IMAGE:') &&
      !rawReply.includes('[[SEND_PDF:') &&
      !rawReply.includes('[[SEND_IMAGES_PDF:'))
  ) {
    return { cleanedText: rawReply, attachments: [] };
  }

  const attachments: ChatAttachment[] = [];
  let cleaned = rawReply;

  // 1a. Extract & build multi-image PDFs from user's attached/referenced images
  const imagePdfMatches = [...rawReply.matchAll(SEND_IMAGES_PDF_RE)];
  const referencePhotoPool = (userReferenceAttachments || []).filter(
    (a) => a.isImage && Boolean(a.dataUrl)
  );
  for (let idx = 0; idx < imagePdfMatches.length; idx++) {
    const match = imagePdfMatches[idx];
    const title = (match[1] || 'Captured Photos').trim();
    try {
      const pdfAtt = await buildImagesPdfAttachment(title, referencePhotoPool, idx);
      if (pdfAtt) {
        attachments.push(pdfAtt);
      }
    } catch {
      // Fallback safely if image PDF compilation fails
    }
  }
  cleaned = cleaned.replace(SEND_IMAGES_PDF_RE, '').trim();

  // 1b. Extract & build downloadable Markdown text PDFs
  const pdfMatches = [...cleaned.matchAll(SEND_PDF_RE)];
  for (let idx = 0; idx < pdfMatches.length; idx++) {
    const match = pdfMatches[idx];
    const title = (match[1] || 'Generated Document').trim();
    const body = (match[2] || '').trim();
    try {
      const { dataUrl, sizeBytes } = generateMarkdownPdfDataUrl(title, body);
      const fileName = `${slugifyFileName(title, `document-${idx + 1}`)}.pdf`;
      attachments.push({
        id: `ai-pdf-${Date.now()}-${idx}`,
        name: fileName,
        type: 'application/pdf',
        size: sizeBytes,
        sizeFormatted: formatBytes(sizeBytes),
        isImage: false,
        dataUrl,
        textContent: body,
      });
    } catch {
      // Fallback: leave text intact if PDF generation fails
    }
  }
  cleaned = cleaned.replace(SEND_PDF_RE, '').trim();

  // 2. Extract & generate real PNG images via Gemini Image Generation
  const imageMatches = [...cleaned.matchAll(SEND_IMAGE_RE)].slice(0, 2);
  const referenceImages = (userReferenceAttachments || [])
    .filter((a) => a.isImage && a.dataUrl)
    .slice(0, 3)
    .map((a) => ({
      dataUrl: a.dataUrl!,
      mimeType: a.type || 'image/png',
      type: a.type || 'image/png',
    }));

  const imageErrors: string[] = [];

  for (let idx = 0; idx < imageMatches.length; idx++) {
    const match = imageMatches[idx];
    const spec = (match[1] || '').trim();
    const parts = spec.split('|').map((p) => p.trim());
    const prompt = parts[0] || spec;
    const rawAspect = parts[1] || '1:1';
    const validAspects = new Set(['1:1', '3:4', '4:3', '9:16', '16:9', '1:4', '1:8', '4:1', '8:1']);
    const aspectRatio = validAspects.has(rawAspect) ? rawAspect : '1:1';

    if (!prompt) continue;

    try {
      const imgRes = await generateGeminiImage({
        prompt,
        aspectRatio,
        enableWebSearch: Boolean(options?.enableWebSearch),
        referenceImages: referenceImages.length > 0 ? referenceImages : undefined,
      });
      if (!imgRes.success || !imgRes.dataUrl) {
        imageErrors.push(imgRes.error || 'Image generation did not return an image for this prompt.');
        continue;
      }
      const approxBytes = Math.round(((imgRes.dataUrl.split(',')[1] || '').length * 3) / 4);
      const ext = imgRes.mimeType?.includes('jpeg') || imgRes.mimeType?.includes('jpg')
        ? 'jpg'
        : imgRes.mimeType?.includes('webp')
        ? 'webp'
        : 'png';
      const fileName = `${slugifyFileName(prompt.split(' ').slice(0, 5).join(' '), `generated-image-${idx + 1}`)}.${ext}`;
      attachments.push({
        id: `ai-img-${Date.now()}-${idx}`,
        name: fileName,
        type: imgRes.mimeType || 'image/png',
        size: approxBytes,
        sizeFormatted: formatBytes(approxBytes),
        isImage: true,
        dataUrl: imgRes.dataUrl,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Image generation failed';
      imageErrors.push(`Could not generate image (${msg}).`);
    }
  }
  cleaned = cleaned.replace(SEND_IMAGE_RE, '').trim();

  if (imageErrors.length > 0) {
    cleaned = [cleaned, ...imageErrors.map((e) => `> ⚠️ ${e}`)].filter(Boolean).join('\n\n');
  }

  if (!cleaned && attachments.length > 0) {
    const names = attachments.map((a) => `**${a.name}**`).join(', ');
    cleaned = `Here is your generated ${attachments.length > 1 ? 'media' : attachments[0].isImage ? 'image' : 'PDF document'}: ${names}.`;
  }

  return { cleanedText: cleaned, attachments };
}
