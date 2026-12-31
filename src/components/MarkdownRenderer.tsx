import React, { useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import { getLanguageTheme } from '../utils/languageThemes';
import { renderHighlightedCodeToHtml } from '../utils/codeHighlighter';
import { runCodeSnippet, CodeRunResult } from '../utils/codeRunner';
import { autoFenceUserCode, resolveCodeBlockMeta } from '../utils/chatCodeDetector';
import { renderKatex, normalizeMathExpression } from '../utils/mathRenderer';
import { cleanGeminiReply } from '../utils/geminiClient';
import { dispatchOpenTaggedSource } from '../utils/sourceLinks';

interface MarkdownRendererProps {
  content: string;
  darkMode?: boolean;
  className?: string;
  isUser?: boolean;
  onSourceTagClick?: (target: string) => void;
}

const ALLOWED_TAGS = new Set([
  'a',
  'b',
  'blockquote',
  'br',
  'button',
  'code',
  'dd',
  'del',
  'details',
  'div',
  'dl',
  'dt',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'ins',
  'kbd',
  'li',
  'mark',
  'ol',
  'p',
  'pre',
  's',
  'small',
  'span',
  'strong',
  'sub',
  'summary',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
]);

const DROP_WITH_CONTENT_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'applet',
  'form',
  'input',
  'textarea',
  'select',
  'option',
  'meta',
  'link',
  'base',
  'noscript',
  'template',
  'svg',
  'math',
  'frame',
  'frameset',
]);

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeUrl(rawUrl: string | null | undefined, allowRasterDataImage = false): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  // Strip ASCII control characters and whitespace tricks (e.g. java\tscript:)
  const cleaned = rawUrl.replace(/[\u0000-\u001F\u007F]+/g, '').trim();
  if (!cleaned) return '';

  // Allow relative paths and anchors
  if (cleaned.startsWith('/') || cleaned.startsWith('#') || cleaned.startsWith('./') || cleaned.startsWith('../')) {
    return cleaned;
  }

  if (allowRasterDataImage) {
    if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-zA-Z0-9+/=\s]+$/i.test(cleaned)) {
      return cleaned;
    }
  }

  try {
    const parsed = new URL(cleaned, 'https://aether.local');
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      (!allowRasterDataImage && parsed.protocol === 'mailto:')
    ) {
      return cleaned;
    }
  } catch {
    return '';
  }

  return '';
}

function sanitizeInlineStyle(styleValue: string): string {
  const lower = styleValue.toLowerCase();
  if (
    lower.includes('url(') ||
    lower.includes('expression(') ||
    lower.includes('javascript:') ||
    lower.includes('@import') ||
    lower.includes('behavior:')
  ) {
    return '';
  }
  return styleValue;
}

function sanitizeRenderedHtml(html: string): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return escapeHtml(html);
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const walkAndSanitize = (root: ParentNode) => {
    const children = Array.from(root.childNodes);
    for (const node of children) {
      if (node.nodeType === Node.COMMENT_NODE) {
        node.parentNode?.removeChild(node);
        continue;
      }

      if (node.nodeType !== Node.ELEMENT_NODE) {
        continue;
      }

      const el = node as HTMLElement;
      const tag = el.tagName.toLowerCase();

      if (DROP_WITH_CONTENT_TAGS.has(tag)) {
        el.remove();
        continue;
      }

      if (!ALLOWED_TAGS.has(tag)) {
        // Unwrap unknown tags safely into their sanitized text/children
        walkAndSanitize(el);
        const frag = doc.createDocumentFragment();
        while (el.firstChild) {
          frag.appendChild(el.firstChild);
        }
        el.replaceWith(frag);
        continue;
      }

      // Only allow our internal copy-code / run-code buttons; strip arbitrary buttons
      if (tag === 'button' && !el.hasAttribute('data-copy-code') && !el.hasAttribute('data-run-code')) {
        el.remove();
        continue;
      }

      // Inspect and sanitize attributes
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value;

        // Strip all inline event handlers (onclick, onerror, onload, etc.)
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
          continue;
        }

        if (name === 'href') {
          const safeHref = sanitizeUrl(val, false);
          if (!safeHref) {
            el.removeAttribute(attr.name);
          } else {
            el.setAttribute('href', safeHref);
            if (safeHref.startsWith('#aether-source:')) {
              el.classList.add('aether-source-tag');
              if (!el.getAttribute('title')) {
                el.setAttribute('title', 'Click to open tagged source');
              }
            } else if (/^https?:/i.test(safeHref)) {
              el.setAttribute('target', '_blank');
              el.setAttribute('rel', 'noopener noreferrer nofollow');
            }
          }
          continue;
        }

        if (name === 'src') {
          if (tag !== 'img') {
            el.removeAttribute(attr.name);
            continue;
          }
          const safeSrc = sanitizeUrl(val, true);
          if (!safeSrc) {
            el.remove();
            break;
          } else {
            el.setAttribute('src', safeSrc);
          }
          continue;
        }

        if (name === 'style') {
          const safeStyle = sanitizeInlineStyle(val);
          if (safeStyle) {
            el.setAttribute('style', safeStyle);
          } else {
            el.removeAttribute('style');
          }
          continue;
        }

        // Strict attribute allowlist
        const isAllowedAttr =
          name === 'class' ||
          name === 'title' ||
          name === 'alt' ||
          name === 'loading' ||
          name === 'decoding' ||
          name === 'referrerpolicy' ||
          name === 'target' ||
          name === 'rel' ||
          name === 'type' ||
          name === 'colspan' ||
          name === 'rowspan' ||
          name === 'align' ||
          name === 'start' ||
          name === 'open' ||
          name === 'data-copy-code' ||
          name === 'data-run-code' ||
          name === 'data-run-lang' ||
          name === 'data-md-img' ||
          name === 'aria-label' ||
          name === 'aria-hidden';

        if (!isAllowedAttr) {
          el.removeAttribute(attr.name);
        }
      }

      if (el.isConnected) {
        walkAndSanitize(el);
      }
    }
  };

  walkAndSanitize(doc.body);
  return doc.body.innerHTML;
}

const MAX_MARKDOWN_HTML_CACHE = 300;
const markdownHtmlCache = new Map<string, string>();

function readMarkdownHtmlCache(key: string): string | undefined {
  const cached = markdownHtmlCache.get(key);
  if (cached === undefined) return undefined;
  // Refresh LRU recency
  markdownHtmlCache.delete(key);
  markdownHtmlCache.set(key, cached);
  return cached;
}

function writeMarkdownHtmlCache(key: string, html: string): void {
  if (markdownHtmlCache.size >= MAX_MARKDOWN_HTML_CACHE) {
    const oldestKey = markdownHtmlCache.keys().next().value;
    if (oldestKey !== undefined) {
      markdownHtmlCache.delete(oldestKey);
    }
  }
  markdownHtmlCache.set(key, html);
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = React.memo(({
  content,
  darkMode = true,
  className = '',
  isUser = false,
  onSourceTagClick,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const runAbortRef = useRef<AbortController | null>(null);
  const [runState, setRunState] = useState<{
    running: boolean;
    lang: string;
    code: string;
    stdin: string;
    statusText: string;
    result: CodeRunResult | null;
    showWarnings?: boolean;
  } | null>(null);

  useEffect(() => {
    return () => {
      runAbortRef.current?.abort();
    };
  }, []);

  const rawHtml = useMemo(() => {
    const cacheKey = `${darkMode ? '1' : '0'}:${isUser ? '1' : '0'}:${content}`;
    const cachedHtml = readMarkdownHtmlCache(cacheKey);
    if (cachedHtml !== undefined) {
      return cachedHtml;
    }

    try {
      // Step 0: Pre-process and intercept raw AI JSON tool calls ONLY for assistant messages
      // (so user-pasted JSON snippets containing "action"/"thought" are never hijacked)
      const sanitizedContent = isUser ? content : cleanGeminiReply(content);

      // Step 0.5: Normalize newlines and automatically detect unfenced code blocks in user messages
      let textToParse = (sanitizedContent || '').replace(/\r\n?/g, '\n');
      if (isUser) {
        textToParse = autoFenceUserCode(textToParse);
      }

      // Step 1: Protect fenced code blocks & inline code BEFORE extracting math so $ inside code never turns into KaTeX
      const protectedCodeChunks: string[] = [];
      const mathBlocks: string[] = [];
      const mathInlines: string[] = [];

      // Protect fenced code blocks (```...``` or ~~~...~~~) with flexible closing indentation
      textToParse = textToParse.replace(/(^|\n)([ \t]*)(`{3,}|~{3,})[^\n]*\n(?:[\s\S]*?\n)?[ \t]*\3[ \t]*(?=\n|$)/g, (match) => {
        const idx = protectedCodeChunks.length;
        protectedCodeChunks.push(match);
        return `AETHERCODECHUNKPLACEHOLDER${idx}TOKEN`;
      });

      // Protect inline code spans (`...`)
      textToParse = textToParse.replace(/(`+)([^\n`]+?)\1/g, (match) => {
        const idx = protectedCodeChunks.length;
        protectedCodeChunks.push(match);
        return `AETHERCODECHUNKPLACEHOLDER${idx}TOKEN`;
      });

      // Extract block math: $$...$$
      textToParse = textToParse.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
        const normalized = normalizeMathExpression(math);
        const rendered = renderKatex(normalized, true);
        mathBlocks.push(`<div class="katex-block-wrapper my-2.5 flex justify-center overflow-x-auto py-1 select-text">${rendered}</div>`);
        return `\n\nKATEXBLOCKPLACEHOLDER${mathBlocks.length - 1}TOKEN\n\n`;
      });

      // Extract inline math: $...$
      textToParse = textToParse.replace(/(?<!\\)\$(?!\s)([^\$\n]+?)(?<!\s)\$(?!\$)/g, (_, math) => {
        const normalized = normalizeMathExpression(math);
        const rendered = renderKatex(normalized, false);
        mathInlines.push(`<span class="katex-inline-wrapper mx-0.5 select-text">${rendered}</span>`);
        return `KATEXINLINEPLACEHOLDER${mathInlines.length - 1}TOKEN`;
      });

      // Restore protected code blocks & inline code before marked parses markdown
      if (protectedCodeChunks.length > 0) {
        textToParse = textToParse.replace(/AETHERCODECHUNKPLACEHOLDER(\d+)TOKEN/g, (_, idx) => {
          return protectedCodeChunks[parseInt(idx, 10)] || '';
        });
      }

      const renderer = new marked.Renderer();

      // Custom link renderer enforcing safe URL protocols and noopener/noreferrer
      renderer.link = function ({ href, title, text }: { href: string; title?: string | null; text: string }) {
        const safeHref = sanitizeUrl(href, false);
        if (!safeHref) {
          return `<span>${text}</span>`;
        }
        if (safeHref.startsWith('#aether-source:')) {
          const safeTitle = title ? ` title="${escapeHtml(title)}"` : ' title="Click to open tagged source"';
          return `<a href="${escapeHtml(safeHref)}" class="aether-source-tag"${safeTitle}>${text}</a>`;
        }
        const safeTitle = title ? ` title="${escapeHtml(title)}"` : '';
        const isExternal = /^https?:/i.test(safeHref);
        const externalAttrs = isExternal ? ' target="_blank" rel="noopener noreferrer nofollow"' : '';
        return `<a href="${escapeHtml(safeHref)}"${safeTitle}${externalAttrs}>${text}</a>`;
      };

      // Custom image renderer with frosted frame, lazy loading, safe URL validation, and zero inline scripts
      renderer.image = function ({ href, title, text }: { href: string; title?: string | null; text: string }) {
        const safeHref = sanitizeUrl(href, true);
        const altText = escapeHtml(text || title || 'Visual asset');
        if (!safeHref) {
          return `<div class="my-3 p-3 text-xs text-amber-400 bg-amber-950/20 rounded-xl border border-amber-500/30">Visual asset URL blocked for security.</div>`;
        }
        return `<div class="my-3 rounded-2xl overflow-hidden border ${
          darkMode ? 'border-white/10 bg-slate-950/60 shadow-md' : 'border-slate-200 bg-white/80 shadow-sm'
        } p-1.5 group"><div class="relative overflow-hidden rounded-xl flex items-center justify-center ${
          darkMode ? 'bg-slate-900/60' : 'bg-slate-100/80'
        }"><img data-md-img="1" src="${escapeHtml(safeHref)}" alt="${altText}" loading="eager" decoding="async" referrerpolicy="no-referrer" class="w-full max-h-[520px] object-contain rounded-xl transform-gpu transition-opacity duration-200 hover:opacity-95" /></div>${
          altText ? `<div class="px-3 py-1.5 text-[11px] font-mono text-center truncate ${darkMode ? 'text-slate-400' : 'text-slate-600'}">${altText}</div>` : ''
        }</div>`;
      };

      // Custom code block renderer with auto language identification, Run + Copy buttons, and VS Code syntax highlighting
      renderer.code = function ({ text, lang }: { text: string; lang?: string }) {
        if (!text || !text.trim()) {
          return '';
        }
        const escapedCode = escapeHtml(encodeURIComponent(text));
        const meta = resolveCodeBlockMeta(text, lang);
        const languageLabel = escapeHtml(meta.displayName);
        const highlightedHtml = renderHighlightedCodeToHtml(text, meta.highlightLang, darkMode);
        const runBtnHtml = meta.isRunnable
          ? `<button type="button" data-run-code="${escapedCode}" data-run-lang="${escapeHtml(meta.runLang)}" class="run-code-btn px-2 py-0.5 rounded text-[10px] font-sans font-bold ${
              darkMode
                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35'
                : 'bg-emerald-500 hover:bg-emerald-600 text-white border border-emerald-600/30'
            } transition cursor-pointer flex items-center gap-1"><span>▶ Run</span></button>`
          : '';
        return `<div class="code-block-container my-2.5 rounded-xl overflow-hidden border ${
          darkMode
            ? 'bg-[#141722] border-slate-700/80 shadow-lg shadow-black/40'
            : 'bg-white border-slate-300 shadow-md shadow-slate-200/60'
        }"><div class="code-block-header px-3 py-1.5 flex items-center justify-between text-[11px] font-mono border-b ${
          darkMode ? 'border-white/5 bg-[#181d2a] text-slate-300' : 'border-slate-200 bg-slate-100/90 text-slate-700'
        }"><div class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full inline-block" style="background-color: ${meta.dotColor}; box-shadow: 0 0 6px ${meta.dotColor};"></span><span class="font-bold tracking-wider text-[10px]" style="color: ${meta.dotColor};">${languageLabel}</span>${
          meta.autoDetected ? `<span class="text-[9px] px-1 py-0.2 rounded opacity-70 ${darkMode ? 'bg-white/5 text-cyan-300' : 'bg-sky-50 text-sky-700'}">AUTO</span>` : ''
        }</div><div class="flex items-center gap-1.5">${runBtnHtml}<button type="button" data-copy-code="${escapedCode}" class="copy-code-btn px-2 py-0.5 rounded text-[10px] ${
          darkMode ? 'bg-white/5 hover:bg-white/15 text-slate-300' : 'bg-black/5 hover:bg-black/10 text-slate-700'
        } transition cursor-pointer flex items-center gap-1 font-mono"><span>Copy</span></button></div></div><pre class="code-block-pre p-3.5 text-xs font-mono overflow-x-auto leading-relaxed m-0" style="tab-size: 4;"><code>${highlightedHtml}</code></pre></div>`;
      };

      const parsedRaw = marked.parse(textToParse, {
        gfm: true,
        breaks: true,
        async: false,
        renderer,
      }) as string;

      // Step 2: Sanitize all Markdown-produced HTML before restoring trusted KaTeX tokens
      let parsed = sanitizeRenderedHtml(parsedRaw);

      // Step 3: Restore KaTeX HTML (rendered with trust: false) from placeholders
      parsed = parsed.replace(/<p>\s*KATEXBLOCKPLACEHOLDER(\d+)TOKEN\s*<\/p>/g, (_, idx) => {
        const i = parseInt(idx, 10);
        return mathBlocks[i] || '';
      });
      parsed = parsed.replace(/KATEXBLOCKPLACEHOLDER(\d+)TOKEN/g, (_, idx) => {
        const i = parseInt(idx, 10);
        return mathBlocks[i] || '';
      });
      parsed = parsed.replace(/KATEXINLINEPLACEHOLDER(\d+)TOKEN/g, (_, idx) => {
        const i = parseInt(idx, 10);
        return mathInlines[i] || '';
      });

      writeMarkdownHtmlCache(cacheKey, parsed);
      return parsed;
    } catch {
      return escapeHtml(content).replace(/\n/g, '<br />');
    }
  }, [content, darkMode, isUser]);

  // Attach CSP-safe image error fallback handlers without inline JS attributes
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const images = Array.from(container.querySelectorAll<HTMLImageElement>('img[data-md-img]'));
    const handlers: Array<{ img: HTMLImageElement; fn: () => void }> = [];

    for (const img of images) {
      const onError = () => {
        const currentSrc = img.getAttribute('src') || '';
        const alreadyProxied = img.getAttribute('data-proxied') === '1';
        if (!alreadyProxied && /^https?:\/\//i.test(currentSrc)) {
          img.setAttribute('data-proxied', '1');
          img.src = `/api/web/image-proxy?url=${encodeURIComponent(currentSrc)}`;
          return;
        }
        const parent = img.parentElement;
        if (!parent) return;
        const fallback = document.createElement('div');
        fallback.className =
          'p-4 text-xs text-amber-400 bg-amber-950/20 rounded-xl border border-amber-500/30 flex items-center gap-2';
        fallback.textContent = 'Visual asset could not be loaded.';
        parent.replaceChildren(fallback);
      };
      img.addEventListener('error', onError);
      handlers.push({ img, fn: onError });
    }

    return () => {
      for (const { img, fn } of handlers) {
        img.removeEventListener('error', fn);
      }
    };
  }, [rawHtml]);

  const executeMarkdownSnippet = (codeText: string, lang: string, stdinValue = '') => {
    runAbortRef.current?.abort();
    const controller = new AbortController();
    runAbortRef.current = controller;
    setRunState({
      running: true,
      lang,
      code: codeText,
      stdin: stdinValue,
      statusText: `Running ${getLanguageTheme(lang).name}...`,
      result: null,
      showWarnings: false,
    });
    void runCodeSnippet(codeText, lang, {
      stdin: stdinValue,
      signal: controller.signal,
      onStatus: (msg) =>
        setRunState((prev) => (prev ? { ...prev, statusText: msg } : prev)),
    }).then((result) => {
      if (runAbortRef.current === controller) {
        runAbortRef.current = null;
      }
      setRunState((prev) => ({
        running: false,
        lang,
        code: codeText,
        stdin: prev?.stdin ?? stdinValue,
        statusText: '',
        result,
        showWarnings: false,
      }));
    });
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const sourceAnchor = (e.target as HTMLElement).closest('a[href^="#aether-source:"]') as HTMLAnchorElement | null;
    if (sourceAnchor) {
      e.preventDefault();
      e.stopPropagation();
      const rawHref = sourceAnchor.getAttribute('href') || '';
      const rawTarget = rawHref.slice('#aether-source:'.length);
      let decodedTarget = rawTarget;
      try {
        decodedTarget = decodeURIComponent(rawTarget);
      } catch {
        // Keep raw target if malformed
      }
      if (decodedTarget) {
        if (onSourceTagClick) {
          onSourceTagClick(decodedTarget);
        } else {
          dispatchOpenTaggedSource(decodedTarget);
        }
      }
      return;
    }

    const runTarget = (e.target as HTMLElement).closest('[data-run-code]') as HTMLElement | null;
    if (runTarget) {
      const encoded = runTarget.getAttribute('data-run-code');
      const lang = runTarget.getAttribute('data-run-lang') || 'python';
      if (encoded) {
        executeMarkdownSnippet(decodeURIComponent(encoded), lang, '');
      }
      return;
    }

    const target = (e.target as HTMLElement).closest('[data-copy-code]') as HTMLElement | null;
    if (target) {
      const encoded = target.getAttribute('data-copy-code');
      if (encoded) {
        const text = decodeURIComponent(encoded);
        void navigator.clipboard.writeText(text).catch(() => {});
        target.textContent = 'Copied!';
        target.classList.add('text-emerald-400');
        const prevTimer = Number(target.dataset.copyTimer || '0');
        if (prevTimer) window.clearTimeout(prevTimer);
        const timerId = window.setTimeout(() => {
          target.textContent = 'Copy';
          target.classList.remove('text-emerald-400');
          delete target.dataset.copyTimer;
        }, 2000);
        target.dataset.copyTimer = String(timerId);
      }
    }
  };

  const renderRunOutputPanel = () => {
    if (!runState) return null;
    return (
      <div className="mt-2.5 rounded-xl overflow-hidden border border-white/15 bg-[#0b0e17] text-slate-100 shadow-lg">
        <div className="px-3 py-1.5 flex items-center justify-between gap-2 border-b border-white/10 bg-white/[0.04] text-[10px] font-mono">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                runState.running
                  ? 'bg-emerald-400 animate-pulse'
                  : runState.result?.status === 'success'
                  ? 'bg-emerald-400'
                  : 'bg-rose-400'
              }`}
            />
            <span className="font-bold uppercase tracking-wider text-slate-300 truncate">
              {runState.running
                ? runState.statusText || 'Running...'
                : `Output · ${runState.result?.runtimeLabel || runState.lang.toUpperCase()}`}
            </span>
            {!runState.running && runState.result && (
              <span className="text-slate-500 shrink-0">{runState.result.durationMs}ms</span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {runState.running ? (
              <button
                type="button"
                onClick={() => runAbortRef.current?.abort()}
                className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
              >
                Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setRunState(null)}
                className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            )}
          </div>
        </div>
        {!runState.running && runState.result && (
          <div className="max-h-60 overflow-auto">
            {runState.result.htmlPreview ? (
              <iframe
                title="Live Code Preview"
                sandbox="allow-scripts"
                srcDoc={runState.result.htmlPreview}
                className="w-full h-48 bg-white border-0 block"
              />
            ) : (
              <div className="p-3 font-mono text-xs leading-relaxed space-y-2 select-text">
                {(runState.result.stdinEmptyHint || runState.stdin) && (
                  <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-400/25 text-amber-200/90 text-[11px] font-sans space-y-1.5">
                    {runState.result.stdinEmptyHint && (
                      <div>
                        This program reads from <code className="font-mono text-amber-300">stdin</code>. Enter test input below and re-run:
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={runState.stdin}
                        onChange={(ev) =>
                          setRunState((prev) => (prev ? { ...prev, stdin: ev.target.value } : prev))
                        }
                        onKeyDown={(ev) => {
                          if (ev.key === 'Enter') {
                            ev.preventDefault();
                            executeMarkdownSnippet(runState.code, runState.lang, runState.stdin);
                          }
                        }}
                        placeholder="Type stdin input (e.g. aaabbcc)..."
                        className="flex-1 bg-black/30 border border-white/15 rounded px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400/50"
                      />
                      <button
                        type="button"
                        onClick={() => executeMarkdownSnippet(runState.code, runState.lang, runState.stdin)}
                        className="px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-200 text-[10px] font-semibold cursor-pointer transition shrink-0"
                      >
                        ▶ Re-run
                      </button>
                    </div>
                  </div>
                )}
                {runState.result.stdout && (
                  <pre className="!m-0 !p-0 !border-0 !bg-transparent whitespace-pre-wrap break-words text-emerald-200/95">
                    {runState.result.stdout}
                  </pre>
                )}
                {runState.result.returnValue && (
                  <div className="text-cyan-300/90 whitespace-pre-wrap break-words">
                    <span className="opacity-50 select-none">=&gt; </span>
                    {runState.result.returnValue}
                  </div>
                )}
                {runState.result.stderr && (
                  <pre className="!m-0 !p-0 !border-0 !bg-transparent whitespace-pre-wrap break-words text-rose-300">
                    {runState.result.stderr}
                  </pre>
                )}
                {runState.result.warnings && (
                  <div className="pt-1 border-t border-white/5">
                    <button
                      type="button"
                      onClick={() =>
                        setRunState((prev) =>
                          prev ? { ...prev, showWarnings: !prev.showWarnings } : prev
                        )
                      }
                      className="text-[10px] font-sans text-amber-300/80 hover:text-amber-200 transition cursor-pointer"
                    >
                      {runState.showWarnings ? '▾' : '▸'} Compiler / runtime warnings (non-fatal)
                    </button>
                    {runState.showWarnings && (
                      <pre className="mt-1 !m-0 !p-0 !border-0 !bg-transparent whitespace-pre-wrap break-words text-amber-200/75 text-[11px]">
                        {runState.result.warnings}
                      </pre>
                    )}
                  </div>
                )}
                {!runState.result.stdout && !runState.result.returnValue && !runState.result.stderr && !runState.result.stdinEmptyHint && (
                  <div className="text-slate-500 italic">Program finished with no output.</div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  if (isUser) {
    return (
      <div className={className}>
        <div
          ref={containerRef}
          onClick={handleClick}
          className={`markdown-body user-bubble ${
            darkMode ? 'markdown-dark' : 'markdown-light'
          } text-xs sm:text-sm leading-relaxed text-white !text-white`}
          style={{ color: '#ffffff' }}
          dangerouslySetInnerHTML={{ __html: rawHtml }}
        />
        {renderRunOutputPanel()}
      </div>
    );
  }

  return (
    <div className={className}>
      <div
        ref={containerRef}
        onClick={handleClick}
        className={`markdown-body ${
          darkMode ? 'markdown-dark' : 'markdown-light'
        } text-xs sm:text-sm leading-relaxed`}
        dangerouslySetInnerHTML={{ __html: rawHtml }}
      />
      {renderRunOutputPanel()}
    </div>
  );
});
