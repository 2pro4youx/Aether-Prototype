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

const SEND_IMAGE_RE = /\[\[SEND_IMAGE:\s*([\s\S]*?)\]\]/gi;
const SEND_PDF_RE = /\[\[SEND_PDF:\s*([^\]]+?)\]\]([\s\S]*?)\[\[\/SEND_PDF\]\]/gi;

/**
 * Parses AI media directives (`[[SEND_IMAGE: prompt | aspectRatio]]` and `[[SEND_PDF: Title]]...[[/SEND_PDF]]`)
 * from an assistant response, generates real PNG images & real downloadable PDFs, and returns clean display text
 * plus ready-to-render `ChatAttachment[]`.
 */
export async function processAiMediaDirectives(
  rawReply: string,
  userReferenceAttachments?: ChatAttachment[],
  options?: { enableWebSearch?: boolean }
): Promise<{
  cleanedText: string;
  attachments: ChatAttachment[];
}> {
  if (!rawReply || (!rawReply.includes('[[SEND_IMAGE:') && !rawReply.includes('[[SEND_PDF:'))) {
    return { cleanedText: rawReply, attachments: [] };
  }

  const attachments: ChatAttachment[] = [];
  let cleaned = rawReply;

  // 1. Extract & build downloadable PDFs
  const pdfMatches = [...rawReply.matchAll(SEND_PDF_RE)];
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
