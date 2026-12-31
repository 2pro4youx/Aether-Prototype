import type { NotebookSource } from '../types';

export const AETHER_OPEN_SOURCE_EVENT = 'aether-open-tagged-source';

export function dispatchOpenTaggedSource(target: string): void {
  if (typeof window === 'undefined' || !target) return;
  window.dispatchEvent(
    new CustomEvent(AETHER_OPEN_SOURCE_EVENT, { detail: { target } })
  );
}

function normalizeSourceKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,6}$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function resolveWorkspaceSourceFromTag(
  rawTarget: string,
  sources: NotebookSource[] | undefined
): NotebookSource | null {
  if (!rawTarget || !sources || sources.length === 0) return null;
  let target = rawTarget.trim();
  try {
    target = decodeURIComponent(target);
  } catch {
    // Keep raw target if not URI-encoded
  }

  // 1. Direct ID match
  const byId = sources.find((s) => s.id === target);
  if (byId) return byId;

  // 2. Indexed Source N / Doc N match
  const idxMatch = target.match(/^(?:source|doc|src)[-_:\s]*(\d+)$/i) || target.match(/^(\d+)$/);
  if (idxMatch) {
    const idx = parseInt(idxMatch[1], 10) - 1;
    if (idx >= 0 && idx < sources.length) {
      return sources[idx];
    }
  }

  // 3. Exact case-insensitive title match (with or without extension)
  const lower = target.toLowerCase();
  const exactTitle = sources.find((s) => s.title.trim().toLowerCase() === lower);
  if (exactTitle) return exactTitle;

  const normTarget = normalizeSourceKey(target);
  if (!normTarget) return null;

  const normExact = sources.find((s) => normalizeSourceKey(s.title) === normTarget);
  if (normExact) return normExact;

  // 4. Unique substring match for substantial tokens
  if (normTarget.length >= 4) {
    const partial = sources.filter((s) => {
      const nTitle = normalizeSourceKey(s.title);
      return nTitle.includes(normTarget) || normTarget.includes(nTitle);
    });
    if (partial.length > 0) {
      partial.sort((a, b) => a.title.length - b.title.length);
      return partial[0];
    }
  }

  return null;
}

export function findReferencedSourcesInMarkdown(
  markdown: string,
  sources: NotebookSource[] | undefined
): NotebookSource[] {
  if (!markdown || !sources || sources.length === 0) return [];
  const foundMap = new Map<string, NotebookSource>();
  const addSource = (src: NotebookSource | null) => {
    if (src && !foundMap.has(src.id)) {
      foundMap.set(src.id, src);
    }
  };

  // Explicit #aether-source: links
  const hrefRegex = /#aether-source:([^\s)\]"']+)/gi;
  let m: RegExpExecArray | null;
  while ((m = hrefRegex.exec(markdown)) !== null) {
    addSource(resolveWorkspaceSourceFromTag(m[1], sources));
  }

  // [Source N: Title] or [Source: Title] or [Doc N] or [[Source: Title]]
  const tagRegex = /\[\[?(?:Source|Doc)(?:\s+(\d+))?(?:\s*:\s*([^\]]+))?\]?\]/gi;
  while ((m = tagRegex.exec(markdown)) !== null) {
    if (m[2]) {
      addSource(resolveWorkspaceSourceFromTag(m[2], sources));
    } else if (m[1]) {
      addSource(resolveWorkspaceSourceFromTag(`source-${m[1]}`, sources));
    }
  }

  // @Title mentions or exact quoted/bold titles
  const lowerMd = markdown.toLowerCase();
  for (const s of sources) {
    const titleTrimmed = s.title.trim();
    if (!titleTrimmed) continue;
    const stem = titleTrimmed.replace(/\.[a-z0-9]{1,6}$/i, '').trim();
    if (titleTrimmed.length >= 3 && lowerMd.includes(titleTrimmed.toLowerCase())) {
      addSource(s);
      continue;
    }
    if (stem.length >= 4 && lowerMd.includes(`@${stem.toLowerCase()}`)) {
      addSource(s);
    }
  }

  return Array.from(foundMap.values());
}

/**
 * Converts source citations/tags in agent markdown into `#aether-source:<id>` links
 * while preserving fenced code blocks, inline code, and existing Markdown links.
 */
export function linkifyTaggedSourcesInMarkdown(
  markdown: string,
  sources: NotebookSource[] | undefined
): string {
  if (!markdown || !sources || sources.length === 0) return markdown;

  // Split by fenced code blocks and inline code or existing markdown links
  const segments = markdown.split(/(```[\s\S]*?```|`[^`\n]+`|\[[^\]]+\]\([^)]+\))/g);
  const sortedByLength = [...sources]
    .filter((s) => s.title.trim().length >= 3)
    .sort((a, b) => b.title.length - a.title.length);

  return segments
    .map((seg, idx) => {
      // Odd indices are protected code/links
      if (idx % 2 === 1) return seg;

      let out = seg;

      // 1. [[Source: Title]] or [Source N: Title] or [Source: Title] or [Source N]
      out = out.replace(
        /\[\[?(Source|Doc)(?:\s+(\d+))?(?:\s*:\s*([^\]\n]+))?\]?\]/gi,
        (full, _kw, num, labelText) => {
          const matched =
            (labelText && resolveWorkspaceSourceFromTag(labelText, sources)) ||
            (num && resolveWorkspaceSourceFromTag(`source-${num}`, sources));
          if (!matched) return full;
          const display = (labelText || `Source ${num}: ${matched.title}`).trim();
          return `[${display}](#aether-source:${encodeURIComponent(matched.id)})`;
        }
      );

      // 2. `@Source Title` or `@"Source Title"` explicit @ tags
      for (const s of sortedByLength) {
        const titleEsc = escapeRegExp(s.title.trim());
        const stem = s.title.trim().replace(/\.[a-z0-9]{1,6}$/i, '').trim();
        const atTitleRe = new RegExp(`@(?:\\"${titleEsc}\\"|${titleEsc})(?![\\w-])`, 'gi');
        out = out.replace(atTitleRe, `[${s.title}](#aether-source:${encodeURIComponent(s.id)})`);
        if (stem.length >= 4 && stem.toLowerCase() !== s.title.trim().toLowerCase()) {
          const stemEsc = escapeRegExp(stem);
          const atStemRe = new RegExp(`@(?:\\"${stemEsc}\\"|${stemEsc})(?![\\w-])`, 'gi');
          out = out.replace(atStemRe, `[${stem}](#aether-source:${encodeURIComponent(s.id)})`);
        }
      }

      // 3. Bold exact source title mentions `**Exact Source Title**`
      for (const s of sortedByLength) {
        const titleEsc = escapeRegExp(s.title.trim());
        const boldRe = new RegExp(`\\*\\*(${titleEsc})\\*\\*`, 'gi');
        out = out.replace(boldRe, (_m, inner) => `[**${inner}**](#aether-source:${encodeURIComponent(s.id)})`);
      }

      return out;
    })
    .join('');
}
