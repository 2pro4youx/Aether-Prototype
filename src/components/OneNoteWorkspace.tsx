import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo, startTransition } from 'react';
import { createPortal } from 'react-dom';
import Lenis from 'lenis';
import { Reorder, motion, AnimatePresence, useMotionValue, animate, type MotionValue } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Plus,
  Trash2,
  CheckSquare,
  Square,
  Code2,
  Quote,
  AlertCircle,
  Heading1,
  Heading2,
  Type,
  Book,
  FolderPlus,
  FilePlus,
  Share2,
  Copy,
  Sparkles,
  GripVertical,
  Check,
  Image as ImageIcon,
  Columns,
  MoveHorizontal,
  MoveVertical,
  Upload,
  Link as LinkIcon,
  Maximize2,
  X,
  ExternalLink,
  Sliders,
  PanelLeftClose,
  PanelLeftOpen,
  Table as TableIcon,
  ArrowLeftRight,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Eraser,
  Sigma,
  AlertTriangle,
  Pencil,
  PenTool,
  Workflow,
  Heading3,
  Heading4,
  Minus,
  Highlighter,
  List,
  ListOrdered,
  Bold,
  Italic,
  Strikethrough,
  Code,
  RemoveFormatting,
  Undo2,
  Redo2,
  Search,
  ClipboardPaste,
  ListChecks,
  Scissors,
  FileText,
  Folder,
  Eye,
  Crop,
} from 'lucide-react';
import { OneNoteNotebook, OneNoteSection, OneNotePage, NoteBlock, BlockType, ColorPalette, DiagramData, DrawingData } from '../types';
import { getLanguageTheme, SUPPORTED_LANGUAGES } from '../utils/languageThemes';
import { CodeEditor } from '../utils/codeHighlighter';
import { renderKatex, normalizeMathExpression, MATH_PRESETS } from '../utils/mathRenderer';
import {
  ONENOTE_TEXT_COLORS,
  ONENOTE_HIGHLIGHT_COLORS,
  InlineFormatAction,
  hexToRgba,
  ensureReadableTextColor,
  hasRichFormatting,
  hasLiveMarkdownSyntax,
  renderOneNoteRichText,
  renderLiveDiscordMarkdown,
  applyInlineFormatToRaw,
  applyInlineFormatToPlainRange,
  eraseHighlightAtPlainOffset,
  getPlainOffsetInElement,
  mapPlainOffsetToRaw,
  getCaretPlainOffsetFromClick,
  parseNumberedListPrefix,
  computeGoogleNumberedLabels,
  shouldParsePastedMarkdown,
  parseMarkdownToNoteBlocks,
} from '../utils/onenoteRichText';
import { DiagramBlock, createDefaultDiagramData } from './DiagramBlock';
import { DrawingCanvasBlock, createDefaultDrawingData } from './DrawingCanvasBlock';
import { OneNoteFontModal, OneNoteTypographySettings } from './OneNoteFontModal';
import { OneNoteImageCropModal } from './OneNoteImageCropModal';
import {
  CustomOneNoteFont,
  loadSavedCustomFonts,
  saveCustomFonts,
  ensureOneNoteFontLoaded,
  resolveOneNoteFontCss,
  resolveOneNoteFontNativeScale,
  isOneNoteFontNativeSizeCssActive,
  getAllOneNoteFonts,
  getOneNoteFontCapabilities,
  ONENOTE_FONTS_UPDATED_EVENT,
  ONENOTE_RECALIBRATE_EVENT,
} from '../utils/onenoteFonts';
import { useSmoothHoverHorizontalScroll } from '../hooks/useSmoothHoverHorizontalScroll';
import { attachOnDemandLenisRaf } from '../hooks/useSmoothScroll';
import {
  getWorkspaceViewMemory,
  patchOneNoteViewMemory,
  setOneNotePageScroll,
  setOneNoteSectionLastPage,
  scheduleWorkspaceViewMemoryFlush,
} from '../utils/workspaceViewMemory';
import { WindowBlurMotionSurface } from './WindowBlurStage';
import { ONENOTE_FOCUS_PAGE_EVENT } from '../utils/onenoteNoteWriter';
import {
  OneNoteSearchPanel,
  OneNoteSearchMatch,
  OneNoteSearchScope,
} from './OneNoteSearchPanel';
import { LiquidGlassTooltip } from './LiquidGlassTooltip';
import { getBlurTransitionTimings, useBlurTransitionSpeed } from '../utils/blurTransitionSpeed';
import {
  ReadModeTransitionOverlay,
  ReadModeTransitionRequest,
} from './ReadModeTransitionOverlay';

interface ActiveTextSelection {
  blockId: string;
  itemKind?: 'bullet' | 'numbered' | 'todo';
  itemId?: string;
  mode: 'input' | 'rendered';
  start: number;
  end: number;
  text: string;
  rect: { top: number; left: number; width: number };
}

// Synchronously hands off clicked character offset when switching a rendered rich-text view
// into an editable <textarea> / <input>, applied inside useLayoutEffect before first paint.
const pendingCaretByElementId = new Map<string, number>();

function schedulePendingCaret(elId: string, rawOffset: number) {
  pendingCaretByElementId.set(elId, Math.max(0, rawOffset));
}

// Single-pass batched textarea height syncer: collapses O(N^2) ResizeObserver reflows
// into 1 write-collapse sweep -> 1 read-scrollHeight layout pass -> 1 write-height sweep.
const queuedBatchTextareas = new Set<HTMLTextAreaElement>();
const observedTextareaWidths = new WeakMap<HTMLTextAreaElement, number>();
let batchedTextareaRafId = 0;

function runBatchedTextareaPass(list: HTMLTextAreaElement[]) {
  if (list.length === 0) return;
  const active: Array<{
    el: HTMLTextAreaElement;
    parent: HTMLElement | null;
    prevHeight: number;
    width: number;
    isFocused: boolean;
    prevStart: number | null;
    prevEnd: number | null;
    prevDir: 'forward' | 'backward' | 'none' | null;
  }> = [];

  for (let i = 0; i < list.length; i++) {
    const el = list[i];
    if (!el.isConnected) continue;
    const prevHeight = el.offsetHeight;
    if (el.offsetWidth === 0 && prevHeight === 0) continue;
    const width = el.clientWidth;
    const isFocused = document.activeElement === el;
    active.push({
      el,
      parent: el.parentElement,
      prevHeight,
      width,
      isFocused,
      prevStart: isFocused ? el.selectionStart : null,
      prevEnd: isFocused ? el.selectionEnd : null,
      prevDir: isFocused ? el.selectionDirection : null,
    });
  }
  if (active.length === 0) return;

  for (let i = 0; i < active.length; i++) {
    const item = active[i];
    observedTextareaWidths.set(item.el, item.width);
    if (item.parent && item.prevHeight > 0) {
      item.parent.style.minHeight = `${item.prevHeight}px`;
    }
    item.el.style.height = '0px';
  }

  const nextHeights = new Array<number>(active.length);
  for (let i = 0; i < active.length; i++) {
    nextHeights[i] = Math.max(24, active[i].el.scrollHeight + 4);
  }

  for (let i = 0; i < active.length; i++) {
    const item = active[i];
    item.el.style.height = `${nextHeights[i]}px`;
    if (item.parent && item.prevHeight > 0) {
      item.parent.style.minHeight = '';
    }
    if (
      item.isFocused &&
      item.prevStart !== null &&
      item.prevEnd !== null &&
      (item.el.selectionStart !== item.prevStart || item.el.selectionEnd !== item.prevEnd)
    ) {
      try {
        item.el.setSelectionRange(item.prevStart, item.prevEnd, item.prevDir || 'none');
      } catch {
        // ignore selection errors
      }
    }
  }
}

function flushBatchedTextareaSyncs() {
  if (batchedTextareaRafId) {
    cancelAnimationFrame(batchedTextareaRafId);
    batchedTextareaRafId = 0;
  }
  if (queuedBatchTextareas.size === 0) return;
  const list = Array.from(queuedBatchTextareas);
  queuedBatchTextareas.clear();
  runBatchedTextareaPass(list);
}

function scheduleBatchedTextareaSync(el: HTMLTextAreaElement) {
  if (!el.isConnected || el.closest('.hyprland-dormant, [aria-hidden="true"], [data-dock-animating="true"], [data-deck-resizing="true"]')) {
    return;
  }
  queuedBatchTextareas.add(el);
  if (!batchedTextareaRafId && typeof requestAnimationFrame !== 'undefined') {
    batchedTextareaRafId = requestAnimationFrame(() => {
      batchedTextareaRafId = 0;
      const list = Array.from(queuedBatchTextareas);
      queuedBatchTextareas.clear();
      runBatchedTextareaPass(list);
    });
  }
}

// Auto-expanding textarea with native crisp text editing (0px caret drift, single-pass height sync)
const AutoExpandingTextarea: React.FC<{
  id?: string;
  value: string;
  onChange: (val: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onKeyUp?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onMouseUp?: (e: React.MouseEvent<HTMLTextAreaElement>) => void;
  onSelect?: (e: React.SyntheticEvent<HTMLTextAreaElement>) => void;
  onPaste?: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  onContextMenu?: (e: React.MouseEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  autoFocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  darkMode?: boolean;
  liveMarkdown?: boolean;
  readOnly?: boolean;
}> = React.memo(({
  id,
  value,
  onChange,
  onKeyDown,
  onKeyUp,
  onMouseUp,
  onSelect,
  onPaste,
  onContextMenu,
  placeholder,
  className,
  style,
  autoFocus,
  onFocus,
  onBlur,
  darkMode = true,
  liveMarkdown = true,
  readOnly = false,
}) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  const syncHeight = useCallback(() => {
    const el = ref.current;
    if (!el || !el.isConnected) return;
    if (el.offsetWidth === 0 && el.offsetHeight === 0) return;
    if (el.closest('.hyprland-dormant, [data-dock-animating="true"], [data-deck-resizing="true"]')) return;
    observedTextareaWidths.set(el, el.clientWidth);
    const isFocused = document.activeElement === el;
    const prevStart = isFocused ? el.selectionStart : null;
    const prevEnd = isFocused ? el.selectionEnd : null;
    const prevDir = isFocused ? el.selectionDirection : undefined;
    // Preserve parent minHeight during the synchronous 0px probe so the outer scroll container
    // never momentarily shrinks and clamps scrollTop upward ("teleporting" the user above).
    const parent = el.parentElement;
    const prevHeight = el.offsetHeight;
    if (parent && prevHeight > 0) {
      parent.style.minHeight = `${prevHeight}px`;
    }
    el.style.height = '0px';
    const nextHeight = `${Math.max(24, el.scrollHeight + 4)}px`;
    el.style.height = nextHeight;
    if (parent && prevHeight > 0) {
      parent.style.minHeight = '';
    }
    if (
      isFocused &&
      prevStart !== null &&
      prevEnd !== null &&
      (el.selectionStart !== prevStart || el.selectionEnd !== prevEnd)
    ) {
      try {
        el.setSelectionRange(prevStart, prevEnd, prevDir || 'none');
      } catch {
        // ignore selection errors
      }
    }
  }, []);

  // Synchronously place caret at the exact clicked character BEFORE first paint when transitioning
  // from a rendered rich-text view into this textarea (never flashes or jumps to index 0).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !id) return;
    if (!pendingCaretByElementId.has(id)) return;
    const desired = pendingCaretByElementId.get(id)!;
    pendingCaretByElementId.delete(id);
    const parent = el.parentElement;
    const prevHeight = el.offsetHeight;
    if (parent && prevHeight > 0) {
      parent.style.minHeight = `${prevHeight}px`;
    }
    el.style.height = '0px';
    el.style.height = `${Math.max(24, el.scrollHeight + 4)}px`;
    if (parent && prevHeight > 0) {
      parent.style.minHeight = '';
    }
    try {
      el.focus({ preventScroll: true });
      const clamped = Math.max(0, Math.min(desired, el.value.length));
      el.setSelectionRange(clamped, clamped);
    } catch {
      // ignore
    }
  }, [id]);

  // Single-pass height sync before paint (eliminates double reflow on keystrokes)
  useLayoutEffect(() => {
    syncHeight();
  }, [
    value,
    className,
    style?.fontFamily,
    style?.fontSize,
    style?.lineHeight,
    style?.letterSpacing,
    style?.wordSpacing,
    syncHeight,
  ]);

  // Re-calibrate cleanly via batched single-pass scheduler when font metrics/scales change
  useEffect(() => {
    const handleRecalibrate = () => {
      const el = ref.current;
      if (el) scheduleBatchedTextareaSync(el);
    };
    window.addEventListener(ONENOTE_RECALIBRATE_EVENT, handleRecalibrate);
    window.addEventListener(ONENOTE_FONTS_UPDATED_EVENT, handleRecalibrate);
    const fontSet = typeof document !== 'undefined' ? document.fonts : undefined;
    fontSet?.addEventListener?.('loadingdone', handleRecalibrate);
    return () => {
      if (ref.current) queuedBatchTextareas.delete(ref.current);
      window.removeEventListener(ONENOTE_RECALIBRATE_EVENT, handleRecalibrate);
      window.removeEventListener(ONENOTE_FONTS_UPDATED_EVENT, handleRecalibrate);
      fontSet?.removeEventListener?.('loadingdone', handleRecalibrate);
    };
  }, []);

  // Only re-measure on WIDTH changes (container resize / Eclipse dock toggle), batched into 1 single DOM layout pass
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    observedTextareaWidths.set(el, el.clientWidth);
    const ro = new ResizeObserver((entries) => {
      const nextW = entries[0]?.contentRect?.width ?? el.clientWidth;
      const prevW = observedTextareaWidths.get(el) ?? 0;
      if (Math.abs(nextW - prevW) > 1) {
        observedTextareaWidths.set(el, nextW);
        if (el.closest('.hyprland-dormant, [aria-hidden="true"], [data-dock-animating="true"], [data-deck-resizing="true"]')) return;
        scheduleBatchedTextareaSync(el);
      }
    });
    ro.observe(el);
    return () => {
      queuedBatchTextareas.delete(el);
      ro.disconnect();
    };
  }, []);

  const isFlex = /\bflex-1\b/.test(className || '');
  const cleanClass = (className || '').replace(/\bflex-1\b/g, '').trim();
  const showLiveOverlay = liveMarkdown && Boolean(value) && hasLiveMarkdownSyntax(value);
  const liveHtml = useMemo(
    () => (showLiveOverlay ? renderLiveDiscordMarkdown(value, darkMode) : ''),
    [showLiveOverlay, value, darkMode]
  );

  const safeStyleColor =
    typeof style?.color === 'string' && style.color.startsWith('#')
      ? ensureReadableTextColor(style.color, darkMode)
      : style?.color;
  const resolvedStyle: React.CSSProperties | undefined = style
    ? { ...style, ...(safeStyleColor ? { color: safeStyleColor } : {}) }
    : undefined;
  const caretColor = safeStyleColor || (darkMode ? '#f8fafc' : '#0f172a');

  const backdropClass = showLiveOverlay
    ? cleanClass
        .replace(/\b(?:focus:[^\s]+|placeholder:[^\s]+|bg-transparent|w-full)\b/g, '')
        .trim()
    : '';

  const hasPendingClickCaret = Boolean(id && pendingCaretByElementId.has(id));

  // Keep a single invariant wrapper + <textarea> mount so toggling live Markdown syntax
  // (e.g. closing **bold**, *italic*, `code`) NEVER unmounts the textarea or resets the caret to 0.
  return (
    <div className={`relative isolate ${isFlex ? 'flex-1 min-w-0' : 'w-full'}`}>
      {showLiveOverlay && (
        <div
          aria-hidden="true"
          className={`onenote-live-md-backdrop absolute inset-0 z-0 pointer-events-none select-none overflow-hidden whitespace-pre-wrap break-words ${backdropClass}`}
          style={{
            ...resolvedStyle,
            WebkitTextFillColor: safeStyleColor || 'currentColor',
          }}
          dangerouslySetInnerHTML={{ __html: liveHtml }}
        />
      )}
      <textarea
        id={id}
        ref={ref}
        readOnly={readOnly}
        autoFocus={!readOnly && autoFocus && !hasPendingClickCaret}
        value={value}
        placeholder={readOnly ? '' : placeholder}
        className={`${showLiveOverlay ? 'onenote-live-md-input relative z-10' : ''} block w-full bg-transparent resize-none overflow-hidden focus:outline-none ${
          readOnly ? 'cursor-text select-text focus:border-transparent' : ''
        } ${cleanClass}`}
        style={
          showLiveOverlay
            ? {
                ...resolvedStyle,
                color: 'transparent',
                WebkitTextFillColor: 'transparent',
                caretColor: readOnly ? 'transparent' : caretColor,
              }
            : { ...resolvedStyle, caretColor: readOnly ? 'transparent' : caretColor }
        }
        rows={1}
        onFocus={readOnly ? undefined : onFocus}
        onBlur={readOnly ? undefined : onBlur}
        onSelect={readOnly ? undefined : onSelect}
        onMouseUp={readOnly ? undefined : onMouseUp}
        onKeyUp={readOnly ? undefined : onKeyUp}
        onPaste={readOnly ? undefined : onPaste}
        onContextMenu={readOnly ? undefined : onContextMenu}
        onChange={
          readOnly
            ? undefined
            : (e) => {
                onChange(e.target.value);
              }
        }
        onKeyDown={readOnly ? undefined : onKeyDown}
      />
    </div>
  );
});
AutoExpandingTextarea.displayName = 'AutoExpandingTextarea';

// Single-line heading & table-header input with real-time Discord-style Markdown (0px caret drift)
const LiveMarkdownInput: React.FC<{
  id?: string;
  value: string;
  onChange: (val: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onKeyUp?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onMouseUp?: (e: React.MouseEvent<HTMLInputElement>) => void;
  onSelect?: (e: React.SyntheticEvent<HTMLInputElement>) => void;
  onContextMenu?: (e: React.MouseEvent<HTMLInputElement>) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  autoFocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  darkMode?: boolean;
}> = React.memo(({
  id,
  value,
  onChange,
  onKeyDown,
  onKeyUp,
  onMouseUp,
  onSelect,
  onContextMenu,
  placeholder,
  className,
  style,
  autoFocus,
  onFocus,
  onBlur,
  darkMode = true,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const showLiveOverlay = Boolean(value) && hasLiveMarkdownSyntax(value);
  const liveHtml = useMemo(
    () => (showLiveOverlay ? renderLiveDiscordMarkdown(value, darkMode) : ''),
    [showLiveOverlay, value, darkMode]
  );

  const syncScroll = useCallback(() => {
    if (inputRef.current && backdropRef.current) {
      backdropRef.current.scrollLeft = inputRef.current.scrollLeft;
    }
  }, []);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el || !id) return;
    if (!pendingCaretByElementId.has(id)) return;
    const desired = pendingCaretByElementId.get(id)!;
    pendingCaretByElementId.delete(id);
    try {
      el.focus({ preventScroll: true });
      const clamped = Math.max(0, Math.min(desired, el.value.length));
      el.setSelectionRange(clamped, clamped);
    } catch {
      // ignore
    }
  }, [id]);

  useEffect(() => {
    if (showLiveOverlay) {
      requestAnimationFrame(syncScroll);
    }
  }, [value, showLiveOverlay, syncScroll]);

  const safeStyleColor =
    typeof style?.color === 'string' && style.color.startsWith('#')
      ? ensureReadableTextColor(style.color, darkMode)
      : style?.color;
  const resolvedStyle: React.CSSProperties | undefined = style
    ? { ...style, ...(safeStyleColor ? { color: safeStyleColor } : {}) }
    : undefined;
  const caretColor = safeStyleColor || (darkMode ? '#f8fafc' : '#0f172a');

  const backdropClass = showLiveOverlay
    ? (className || '')
        .replace(/\b(?:focus:[^\s]+|placeholder:[^\s]+|bg-transparent|w-full)\b/g, '')
        .trim()
    : '';

  const hasPendingClickCaret = Boolean(id && pendingCaretByElementId.has(id));

  // Keep a single invariant wrapper + <input> mount so live Markdown transitions
  // NEVER unmount the heading/table input or reset the cursor to index 0.
  return (
    <div className="relative isolate w-full min-w-0">
      {showLiveOverlay && (
        <div
          ref={backdropRef}
          aria-hidden="true"
          className={`onenote-live-md-backdrop absolute inset-0 z-0 pointer-events-none select-none overflow-hidden whitespace-pre border-b border-transparent ${backdropClass}`}
          style={{
            ...resolvedStyle,
            WebkitTextFillColor: safeStyleColor || 'currentColor',
          }}
          dangerouslySetInnerHTML={{ __html: liveHtml }}
        />
      )}
      <input
        id={id}
        ref={inputRef}
        type="text"
        autoFocus={autoFocus && !hasPendingClickCaret}
        value={value}
        placeholder={placeholder}
        onFocus={onFocus}
        onBlur={onBlur}
        onScroll={showLiveOverlay ? syncScroll : undefined}
        onChange={(e) => {
          onChange(e.target.value);
          if (showLiveOverlay) requestAnimationFrame(syncScroll);
        }}
        onSelect={(e) => {
          if (showLiveOverlay) syncScroll();
          onSelect?.(e);
        }}
        onMouseUp={(e) => {
          if (showLiveOverlay) syncScroll();
          onMouseUp?.(e);
        }}
        onKeyUp={(e) => {
          if (showLiveOverlay) syncScroll();
          onKeyUp?.(e);
        }}
        onKeyDown={onKeyDown}
        onContextMenu={onContextMenu}
        style={
          showLiveOverlay
            ? {
                ...resolvedStyle,
                color: 'transparent',
                WebkitTextFillColor: 'transparent',
                caretColor,
              }
            : { ...resolvedStyle, caretColor }
        }
        className={`block ${showLiveOverlay ? 'onenote-live-md-input relative z-10 ' : ''}${className || ''}`}
      />
    </div>
  );
});
LiveMarkdownInput.displayName = 'LiveMarkdownInput';

// ============================================================================
// Animated Liquid-Glass In-Between Block Inserter Line (+ Divider & Picker)
// ============================================================================
const INSERTER_OPEN_EVENT = 'aether-onenote-inserter-open';

const INLINE_BLOCK_OPTIONS: Array<{
  type: BlockType;
  label: string;
  accentClass: string;
  renderIcon: () => React.ReactNode;
}> = [
  { type: 'paragraph', label: 'Text', accentClass: 'text-blue-400', renderIcon: () => <Type className="w-3.5 h-3.5" /> },
  { type: 'h1', label: 'H1', accentClass: 'text-amber-400', renderIcon: () => <Heading1 className="w-3.5 h-3.5" /> },
  { type: 'h2', label: 'H2', accentClass: 'text-amber-300', renderIcon: () => <Heading2 className="w-3.5 h-3.5" /> },
  { type: 'h3', label: 'H3', accentClass: 'text-amber-200', renderIcon: () => <Heading3 className="w-3.5 h-3.5" /> },
  { type: 'h4', label: 'H4', accentClass: 'text-amber-100', renderIcon: () => <Heading4 className="w-3.5 h-3.5" /> },
  { type: 'todo', label: 'To-Do', accentClass: 'text-emerald-400', renderIcon: () => <CheckSquare className="w-3.5 h-3.5" /> },
  {
    type: 'bullet',
    label: 'Bullet',
    accentClass: 'text-orange-400',
    renderIcon: () => <span className="font-mono font-black text-[14px] leading-none">•</span>,
  },
  { type: 'numbered', label: 'Numbered', accentClass: 'text-amber-400', renderIcon: () => <ListOrdered className="w-3.5 h-3.5" /> },
  { type: 'divider', label: 'Divider', accentClass: 'text-slate-300', renderIcon: () => <Minus className="w-3.5 h-3.5" /> },
  { type: 'code', label: 'Code', accentClass: 'text-purple-400', renderIcon: () => <Code2 className="w-3.5 h-3.5" /> },
  { type: 'drawing', label: 'Drawing', accentClass: 'text-pink-400', renderIcon: () => <PenTool className="w-3.5 h-3.5" /> },
  { type: 'diagram', label: 'Diagram', accentClass: 'text-sky-400', renderIcon: () => <Workflow className="w-3.5 h-3.5" /> },
  { type: 'math', label: 'Math', accentClass: 'text-violet-400', renderIcon: () => <Sigma className="w-3.5 h-3.5" /> },
  { type: 'table', label: 'Table', accentClass: 'text-emerald-400', renderIcon: () => <TableIcon className="w-3.5 h-3.5" /> },
  { type: 'image', label: 'Image', accentClass: 'text-cyan-400', renderIcon: () => <ImageIcon className="w-3.5 h-3.5" /> },
  { type: 'callout', label: 'Callout', accentClass: 'text-amber-400', renderIcon: () => <AlertCircle className="w-3.5 h-3.5" /> },
  { type: 'quote', label: 'Quote', accentClass: 'text-rose-400', renderIcon: () => <Quote className="w-3.5 h-3.5" /> },
];

function cloneBlockDeep(src: NoteBlock): NoteBlock {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(src);
    } catch {
      // Fallback for non-cloneable values
    }
  }
  return JSON.parse(JSON.stringify(src)) as NoteBlock;
}

function cloneNoteBlockWithFreshIds(src: NoteBlock): NoteBlock {
  const cloned = cloneBlockDeep(src);
  const stamp = Date.now();
  const uid = () => `blk-${stamp}-${Math.random().toString(36).slice(2, 9)}`;
  const itemUid = () => `it-${stamp}-${Math.random().toString(36).slice(2, 8)}`;
  cloned.id = uid();
  if (Array.isArray(cloned.bulletItems)) {
    cloned.bulletItems = cloned.bulletItems.map((it) => ({ ...it, id: itemUid() }));
  }
  if (Array.isArray(cloned.numberedItems)) {
    cloned.numberedItems = cloned.numberedItems.map((it) => ({ ...it, id: itemUid() }));
  }
  if (Array.isArray(cloned.todoItems)) {
    cloned.todoItems = cloned.todoItems.map((it) => ({ ...it, id: itemUid() }));
  }
  if (Array.isArray(cloned.sideBulletItems)) {
    cloned.sideBulletItems = cloned.sideBulletItems.map((it) => ({ ...it, id: itemUid() }));
  }
  return cloned;
}

interface BlockInserterLineProps {
  inserterId: string;
  afterBlockId?: string;
  darkMode: boolean;
  accentColor: string;
  onInsert?: (type: BlockType) => void;
  onInsertAfter?: (afterBlockId: string, type: BlockType) => void;
  subtleAlways?: boolean;
  selectMode?: boolean;
  pasteMode?: boolean;
  pasteCount?: number;
  onPasteHere?: (afterBlockId: string | 'PAGE_TITLE') => void;
}

const FLOW_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

const BlockInserterLine: React.FC<BlockInserterLineProps> = React.memo(({
  inserterId,
  afterBlockId,
  darkMode,
  accentColor,
  onInsert,
  onInsertAfter,
  subtleAlways = false,
  selectMode = false,
  pasteMode = false,
  pasteCount = 0,
  onPasteHere,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const hitAreaRef = useRef<HTMLDivElement>(null);
  const pickerBarRef = useRef<HTMLDivElement>(null);
  const leaveTimerRef = useRef<number | null>(null);
  const hoverRetryTimerRef = useRef<number | null>(null);

  useSmoothHoverHorizontalScroll(pickerBarRef, { enabled: isOpen });

  useEffect(() => {
    return () => {
      if (leaveTimerRef.current) window.clearTimeout(leaveTimerRef.current);
      if (hoverRetryTimerRef.current) window.clearTimeout(hoverRetryTimerRef.current);
    };
  }, []);

  // Collapse open or hovered inserter immediately when another opens or a block drag starts
  useEffect(() => {
    if (!isOpen && !isHovered) return;
    const onOtherOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (detail === '__drag_lock__') {
        if (leaveTimerRef.current) {
          window.clearTimeout(leaveTimerRef.current);
          leaveTimerRef.current = null;
        }
        setIsOpen(false);
        setIsHovered(false);
        return;
      }
      if (detail !== inserterId) {
        setIsOpen(false);
      }
    };
    window.addEventListener(INSERTER_OPEN_EVENT, onOtherOpen);
    return () => window.removeEventListener(INSERTER_OPEN_EVENT, onOtherOpen);
  }, [isOpen, isHovered, inserterId]);

  // Guarantee hover state always clears when pointer moves outside the inserter, leaves the main canvas/window, or scrolls
  useEffect(() => {
    if (!isHovered) return;
    const clearHoverNow = () => {
      if (leaveTimerRef.current) {
        window.clearTimeout(leaveTimerRef.current);
        leaveTimerRef.current = null;
      }
      setIsHovered(false);
    };
    const handlePointerMove = (e: PointerEvent) => {
      if (rootRef.current?.closest('[data-onenote-reordering="true"]')) {
        clearHoverNow();
        return;
      }
      const el = hitAreaRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const pad = 8;
      const inside =
        e.clientX >= rect.left - pad &&
        e.clientX <= rect.right + pad &&
        e.clientY >= rect.top - pad &&
        e.clientY <= rect.bottom + pad;
      if (!inside) {
        clearHoverNow();
      }
    };
    document.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', clearHoverNow);
    window.addEventListener('blur', clearHoverNow);
    window.addEventListener('wheel', clearHoverNow, { passive: true });
    return () => {
      document.removeEventListener('pointermove', handlePointerMove);
      document.documentElement.removeEventListener('mouseleave', clearHoverNow);
      window.removeEventListener('blur', clearHoverNow);
      window.removeEventListener('wheel', clearHoverNow);
    };
  }, [isHovered]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setIsHovered(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
        setIsHovered(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc, true);
    };
  }, [isOpen]);

  const scheduleHoverActivation = () => {
    if (rootRef.current?.closest('[data-onenote-reordering="true"]')) return;
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    const elapsed = performance.now() - lastOneNoteCanvasScrollAt;
    if (elapsed < 120) {
      if (hoverRetryTimerRef.current) window.clearTimeout(hoverRetryTimerRef.current);
      hoverRetryTimerRef.current = window.setTimeout(() => {
        hoverRetryTimerRef.current = null;
        if (rootRef.current?.closest('[data-onenote-reordering="true"]')) return;
        if (hitAreaRef.current?.matches(':hover')) {
          setIsHovered(true);
        }
      }, Math.max(16, 125 - elapsed));
      return;
    }
    if (hoverRetryTimerRef.current) {
      window.clearTimeout(hoverRetryTimerRef.current);
      hoverRetryTimerRef.current = null;
    }
    setIsHovered(true);
  };

  const handleMouseEnter = () => {
    scheduleHoverActivation();
  };

  const handlePointerMoveHover = () => {
    if (isHovered || isOpen) return;
    scheduleHoverActivation();
  };

  const handleMouseLeave = () => {
    if (hoverRetryTimerRef.current) {
      window.clearTimeout(hoverRetryTimerRef.current);
      hoverRetryTimerRef.current = null;
    }
    if (leaveTimerRef.current) window.clearTimeout(leaveTimerRef.current);
    leaveTimerRef.current = window.setTimeout(() => {
      setIsHovered(false);
      leaveTimerRef.current = null;
    }, 65);
  };

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (pasteMode && onPasteHere) {
      onPasteHere(afterBlockId || 'PAGE_TITLE');
      setIsHovered(false);
      setIsOpen(false);
      return;
    }
    const next = !isOpen;
    if (next) {
      window.dispatchEvent(new CustomEvent(INSERTER_OPEN_EVENT, { detail: inserterId }));
    }
    setIsOpen(next);
  };

  if (selectMode && !pasteMode) {
    return <div className="hidden md:block h-[10px] w-full" aria-hidden="true" />;
  }

  const isExpanded = pasteMode ? isHovered || subtleAlways : isOpen || isHovered || subtleAlways;
  const isActive = pasteMode ? isHovered : isOpen || isHovered;
  const expandedHeight = isOpen ? (pasteMode ? 30 : 28) : isHovered ? (pasteMode ? 30 : 28) : 10;

  return (
    <div
      ref={rootRef}
      data-onenote-inserter="true"
      style={
        {
          fontFamily:
            'var(--font-sans, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif)',
          fontStyle: 'normal',
          fontSynthesis: 'none',
          letterSpacing: 'normal',
          wordSpacing: 'normal',
          '--onenote-font-scale': '1',
        } as React.CSSProperties
      }
      className={`${pasteMode ? 'block pl-2 md:pl-[70px]' : 'hidden md:block pl-[70px]'} group/inserter relative w-full pr-2 select-none ${
        isOpen ? 'z-40' : isHovered ? 'z-20' : 'z-10'
      }`}
    >
      <div
        ref={hitAreaRef}
        onPointerEnter={handleMouseEnter}
        onMouseEnter={handleMouseEnter}
        onPointerMove={handlePointerMoveHover}
        onPointerLeave={handleMouseLeave}
        onMouseLeave={handleMouseLeave}
        className="relative w-full"
      >
        {/* Invisible expanded pointer seam buffer so hovered inter-block gap never misses cursor entry */}
        <div
          aria-hidden="true"
          onClick={handleToggle}
          className="absolute -top-1.5 -bottom-1.5 inset-x-0 cursor-pointer"
        />
        {/* Sleek expanding hit strip: rests compact at 10px, smoothly opens to 28-30px on hover/open to consume breathing room without jitter during scroll */}
        <motion.div
          onClick={handleToggle}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleToggle(e as unknown as React.MouseEvent);
            }
          }}
          aria-label={pasteMode ? `Paste ${pasteCount} block${pasteCount === 1 ? '' : 's'} here` : 'Insert block here'}
          title={pasteMode ? `Paste ${pasteCount} copied block${pasteCount === 1 ? '' : 's'} here` : 'Insert block here'}
          initial={false}
          animate={{ height: expandedHeight }}
          transition={{ duration: 0.28, ease: FLOW_EASE }}
          className="relative flex items-center justify-center w-full cursor-pointer outline-none overflow-visible"
        >
          <AnimatePresence initial={false}>
            {isExpanded && (
              <motion.div
                key={pasteMode ? 'paste-bar' : 'plus-bar'}
                initial={{ opacity: 0, scaleY: 0.85 }}
                animate={{ opacity: 1, scaleY: 1 }}
                exit={{ opacity: 0, scaleY: 0.85 }}
                transition={{ duration: 0.24, ease: FLOW_EASE }}
                className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[28px] flex items-center justify-center pointer-events-none"
              >
                {/* Left flowing gradient hairline */}
                <motion.div
                  initial={{ opacity: 0, scaleX: 0.15 }}
                  animate={{
                    opacity: isOpen ? 0.95 : isHovered ? 0.92 : subtleAlways ? 0.35 : 0,
                    scaleX: isActive ? 1 : subtleAlways ? 0.85 : 0.2,
                  }}
                  exit={{ opacity: 0, scaleX: 0.15 }}
                  transition={{ duration: 0.28, ease: FLOW_EASE }}
                  className="flex-1 h-[1.5px] rounded-full origin-right"
                  style={{
                    background: `linear-gradient(90deg, transparent 0%, ${accentColor}55 55%, ${accentColor}dd 100%)`,
                    boxShadow: isOpen || (pasteMode && isHovered) ? `0 0 10px ${accentColor}55` : undefined,
                  }}
                />

                {/* Center Liquid-Glass + Orb OR Paste Icon Pill */}
                {pasteMode ? (
                  <motion.span
                    initial={{ opacity: 0, scale: 0.7, filter: 'blur(3px)' }}
                    animate={{
                      opacity: isHovered ? 1 : subtleAlways ? 0.78 : 0,
                      scale: isHovered ? 1.03 : subtleAlways ? 0.94 : 0.72,
                      filter: 'blur(0px)',
                    }}
                    exit={{ opacity: 0, scale: 0.7, filter: 'blur(3px)' }}
                    transition={{ duration: 0.26, ease: FLOW_EASE }}
                    className="mx-2 px-2.5 h-[24px] rounded-full border flex items-center justify-center gap-1.5 shrink-0 text-[11px] font-semibold tracking-tight"
                    style={{
                      background: darkMode
                        ? `linear-gradient(135deg, ${accentColor}36 0%, rgba(13,20,36,0.92) 60%, rgba(10,16,28,0.96) 100%)`
                        : `linear-gradient(135deg, rgba(255,255,255,0.96) 0%, ${accentColor}1e 100%)`,
                      borderColor: `${accentColor}90`,
                      color: darkMode ? '#ffffff' : accentColor,
                      boxShadow: darkMode
                        ? `inset 0 0 2px 1px rgba(255,255,255,0.22), 0 4px 14px -2px rgba(0,0,0,0.5), 0 0 14px ${accentColor}40`
                        : `inset 0 0 2px 1px rgba(255,255,255,0.75), 0 4px 12px -2px rgba(15,23,42,0.14), 0 0 12px ${accentColor}28`,
                    }}
                  >
                    <ClipboardPaste className="w-3 h-3 stroke-[2.3]" style={{ color: accentColor }} />
                    <span>Paste{pasteCount > 1 ? ` (${pasteCount})` : ''}</span>
                  </motion.span>
                ) : (
                  <motion.span
                    initial={{ opacity: 0, scale: 0.6, filter: 'blur(3px)' }}
                    animate={{
                      opacity: isOpen ? 1 : isHovered ? 1 : subtleAlways ? 0.68 : 0,
                      scale: isOpen ? 1.05 : isHovered ? 1 : subtleAlways ? 0.9 : 0.65,
                      rotate: isOpen ? 45 : 0,
                      filter: 'blur(0px)',
                    }}
                    exit={{ opacity: 0, scale: 0.6, filter: 'blur(3px)' }}
                    transition={{ duration: 0.26, ease: FLOW_EASE }}
                    className="mx-2 w-[22px] h-[22px] rounded-full border flex items-center justify-center shrink-0"
                    style={{
                      background: isOpen
                        ? `linear-gradient(135deg, ${accentColor}ee 0%, ${accentColor}cc 100%)`
                        : darkMode
                        ? 'linear-gradient(135deg, rgba(255,255,255,0.12) 0%, rgba(13,20,36,0.85) 55%, rgba(10,16,28,0.92) 100%)'
                        : 'linear-gradient(135deg, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.82) 100%)',
                      borderColor: isOpen
                        ? accentColor
                        : darkMode
                        ? `${accentColor}70`
                        : `${accentColor}65`,
                      color: isOpen ? '#ffffff' : accentColor,
                      boxShadow: isOpen
                        ? `0 0 16px ${accentColor}75, inset 0 1px 1px rgba(255,255,255,0.42)`
                        : darkMode
                        ? `inset 0 0 2px 1px rgba(255,255,255,0.20), 0 4px 12px -2px rgba(0,0,0,0.45), 0 0 10px ${accentColor}28`
                        : `inset 0 0 2px 1px rgba(255,255,255,0.6), 0 4px 12px -2px rgba(15,23,42,0.12)`,
                    }}
                  >
                    <Plus className="w-3 h-3 stroke-[2.5]" />
                  </motion.span>
                )}

                {/* Right flowing gradient hairline */}
                <motion.div
                  initial={{ opacity: 0, scaleX: 0.15 }}
                  animate={{
                    opacity: isOpen ? 0.95 : isHovered ? 0.92 : subtleAlways ? 0.35 : 0,
                    scaleX: isActive ? 1 : subtleAlways ? 0.85 : 0.2,
                  }}
                  exit={{ opacity: 0, scaleX: 0.15 }}
                  transition={{ duration: 0.28, ease: FLOW_EASE }}
                  className="flex-1 h-[1.5px] rounded-full origin-left"
                  style={{
                    background: `linear-gradient(270deg, transparent 0%, ${accentColor}55 55%, ${accentColor}dd 100%)`,
                    boxShadow: isOpen || (pasteMode && isHovered) ? `0 0 10px ${accentColor}55` : undefined,
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

      {/* Flowy Animated Single-Line Liquid-Glass Block Picker Bar */}
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0, y: -4, filter: 'blur(4px)' }}
            animate={{ height: 'auto', opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ height: 0, opacity: 0, y: -4, filter: 'blur(3px)' }}
            transition={{ duration: 0.36, ease: FLOW_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="overflow-hidden flex justify-center w-full"
          >
            <div className="pt-1 pb-2 max-w-full">
              <div
                className={`liquid-glass no-lift rounded-2xl border overflow-hidden max-w-full shadow-xl ${
                  darkMode
                    ? 'border-white/12 bg-slate-900/50 shadow-black/40'
                    : 'border-slate-200/80 bg-white/80 shadow-slate-200/50'
                }`}
                style={{
                  boxShadow: darkMode
                    ? `inset 0 0 2px 1px rgba(255,255,255,0.22), inset 0 1px 10px rgba(0,0,0,0.32), 0 12px 28px -8px rgba(0,0,0,0.55), 0 0 0 1px ${accentColor}24`
                    : `inset 0 0 2px 1px rgba(255,255,255,0.55), 0 10px 26px -8px rgba(15,23,42,0.14), 0 0 0 1px ${accentColor}22`,
                }}
              >
                <div
                  ref={pickerBarRef}
                  data-lenis-prevent
                  data-lenis-prevent-wheel
                  className="px-2 py-1.5 flex flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar max-w-full relative z-[2]"
                >
                  {INLINE_BLOCK_OPTIONS.map((opt, idx) => (
                    <motion.button
                      key={opt.type}
                      type="button"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        delay: idx * 0.012,
                        duration: 0.28,
                        ease: FLOW_EASE,
                      }}
                      onClick={() => {
                        if (afterBlockId && onInsertAfter) {
                          onInsertAfter(afterBlockId, opt.type);
                        } else if (onInsert) {
                          onInsert(opt.type);
                        }
                        setIsOpen(false);
                        setIsHovered(false);
                      }}
                      className={`px-2 py-1 rounded-xl text-[11px] font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap select-none cursor-pointer liquid-glass-tile onenote-section-tile border transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-[1px] active:scale-[0.97] ${
                        darkMode
                          ? 'text-slate-200 hover:text-white hover:bg-slate-900/40 border-white/8 hover:border-white/22'
                          : 'text-slate-700 hover:text-slate-950 hover:bg-white/75 border-slate-200/90 shadow-xs'
                      }`}
                    >
                      <span className={`${opt.accentClass} flex items-center justify-center shrink-0`}>
                        {opt.renderIcon()}
                      </span>
                      <span>{opt.label}</span>
                    </motion.button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  );
});
BlockInserterLine.displayName = 'BlockInserterLine';

// Track recent canvas scroll timestamp so stationary cursor crossing block gaps during scroll never triggers hover layout/re-render storms
let lastOneNoteCanvasScrollAt = 0;

const BLOCK_EXIT_VARIANTS = {
  exit: (kind: 'delete' | 'cut' = 'delete') =>
    kind === 'cut'
      ? {
          opacity: 0,
          height: 0,
          marginTop: 0,
          marginBottom: 0,
          scale: 0.96,
          x: 24,
          filter: 'blur(4px)',
          overflow: 'hidden' as const,
          pointerEvents: 'none' as const,
          transition: {
            duration: 0.22,
            ease: [0.22, 1, 0.36, 1] as const,
          },
        }
      : {
          opacity: 0,
          height: 0,
          marginTop: 0,
          marginBottom: 0,
          scale: 0.95,
          filter: 'blur(4.5px)',
          overflow: 'hidden' as const,
          pointerEvents: 'none' as const,
          transition: {
            duration: 0.26,
            ease: [0.22, 1, 0.36, 1] as const,
          },
        },
};

interface NoteBlockItemProps {
  block: NoteBlock;
  darkMode: boolean;
  themeColor?: string;
  userThemeColor?: string;
  isWorkspaceEntering?: boolean;
  isNewlyAdded?: boolean;
  isSearchHit?: boolean;
  isReadMode?: boolean;
  isDraggedLead?: boolean;
  isDraggedFollower?: boolean;
  isSettlingDrop?: boolean;
  canVirtualizeOffscreen?: boolean;
  registerBlockMotionY?: (blockId: string, mv: MotionValue<number> | null) => void;
  onBlockDragPointerDown?: (blockId: string, e: React.PointerEvent) => void;
  isSelectMode?: boolean;
  isBlockSelected?: boolean;
  selectedBlockCount?: number;
  isMobileHoldControlsVisible?: boolean;
  onActivateMobileHold?: (blockId: string) => void;
  onDismissMobileHold?: () => void;
  pasteMode?: boolean;
  pasteCount?: number;
  onToggleBlockSelect?: (blockId: string, shiftKey?: boolean) => void;
  onPasteAfterBlock?: (afterBlockId: string | 'PAGE_TITLE') => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMoveBlock?: (id: string, direction: 'up' | 'down') => void;
  onUpdateContent: (id: string, content: string) => void;
  onUpdateBlock: (id: string, patch: Partial<NoteBlock>) => void;
  onToggleTodo: (id: string) => void;
  onDelete: (id: string, options?: { focusPrevious?: boolean }) => void;
  onInsertBlockAfter?: (afterBlockId: string, type: BlockType) => void;
  onInsertBlocksAfter?: (afterBlockId: string, blocks: NoteBlock[], replaceTarget?: boolean) => void;
  onDetachCompanionBlock?: (
    parentBlockId: string,
    parentPatch: Partial<NoteBlock>,
    childBlock: NoteBlock
  ) => void;
  onOpenImageCrop?: (imageUrl: string, onApply: (croppedDataUrl: string) => void) => void;
  onContextMenu?: (e: React.MouseEvent, block: NoteBlock) => void;
  numberedStartOffset?: number;
  highlighterMode?: 'off' | 'draw' | 'erase';
  highlighterColor?: string;
  customFonts?: CustomOneNoteFont[];
  pageFontFamily?: string;
  pageFontSizeScale?: number;
  fontCapsVersion?: number;
  onTextSelect?: (sel: ActiveTextSelection | null) => void;
  onApplyInlineShortcut?: (
    blockId: string,
    action: InlineFormatAction,
    rawStart: number,
    rawEnd: number,
    itemKind?: 'bullet' | 'numbered' | 'todo',
    itemId?: string
  ) => { nextStart: number; nextEnd: number } | null;
}

const NoteBlockItem = React.memo(React.forwardRef<HTMLDivElement, NoteBlockItemProps>(({
  block,
  darkMode,
  themeColor,
  userThemeColor,
  isWorkspaceEntering = false,
  isNewlyAdded = false,
  isSearchHit = false,
  isReadMode = false,
  isDraggedLead = false,
  isDraggedFollower = false,
  isSettlingDrop = false,
  canVirtualizeOffscreen = false,
  registerBlockMotionY,
  onBlockDragPointerDown,
  isSelectMode = false,
  isBlockSelected = false,
  selectedBlockCount = 0,
  isMobileHoldControlsVisible = false,
  onActivateMobileHold,
  onDismissMobileHold,
  pasteMode = false,
  pasteCount = 0,
  onToggleBlockSelect,
  onPasteAfterBlock,
  canMoveUp = false,
  canMoveDown = false,
  onMoveBlock,
  onUpdateContent,
  onUpdateBlock,
  onToggleTodo,
  onDelete,
  onInsertBlockAfter,
  onInsertBlocksAfter,
  onDetachCompanionBlock,
  onOpenImageCrop,
  onContextMenu,
  numberedStartOffset = 0,
  highlighterMode = 'off',
  highlighterColor = '#fde047',
  customFonts = [],
  pageFontFamily,
  pageFontSizeScale = 1,
  fontCapsVersion = 0,
  onTextSelect,
  onApplyInlineShortcut,
}, forwardedRef) => {
  const itemY = useMotionValue(0);
  const isDragging = isDraggedLead;
  const isGroupFollower = isDraggedFollower;
  // Keep orange drag outline active only while holding/dragging so it fades away immediately upon release/leave
  const isVisuallyDragged = isDraggedLead || isDraggedFollower;
  const isElevatedMotion = isVisuallyDragged || isSettlingDrop;

  useEffect(() => {
    registerBlockMotionY?.(block.id, itemY);
    return () => {
      registerBlockMotionY?.(block.id, null);
    };
  }, [block.id, itemY, registerBlockMotionY]);

  const effectiveThemeColor = userThemeColor || themeColor || '#f59e0b';
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const parallelMenuRef = useRef<HTMLDivElement>(null);
  const parallelTriggerElRef = useRef<HTMLButtonElement | null>(null);
  const [isEnteringUrl, setIsEnteringUrl] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [isParallelMenuOpen, setIsParallelMenuOpen] = useState(false);
  const [parallelMenuPos, setParallelMenuPos] = useState<{
    top: number;
    left: number;
    originX: 'left' | 'right';
    originY: 'top' | 'bottom';
  } | null>(null);
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const [liveHeight, setLiveHeight] = useState<number | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const isImageFillMode = block.imageFitMode === 'fill';
  const isSideImageFillMode = block.sideImageFitMode === 'fill';
  const [isSwapping, setIsSwapping] = useState(false);
  const [draggedRowIdx, setDraggedRowIdx] = useState<number | null>(null);
  const [dragOverRowIdx, setDragOverRowIdx] = useState<number | null>(null);
  const [hoveredTableColEdge, setHoveredTableColEdge] = useState<number | null>(null);
  const [hoveredTableRowEdge, setHoveredTableRowEdge] = useState<'header' | number | null>(null);
  const [draggedColIdx, setDraggedColIdx] = useState<number | null>(null);
  const [dragOverColIdx, setDragOverColIdx] = useState<number | null>(null);
  const tableElementRef = useRef<HTMLTableElement>(null);
  const tableScrollWrapRef = useRef<HTMLDivElement>(null);
  const [liveColWidths, setLiveColWidths] = useState<number[] | null>(null);
  const [liveRowHeights, setLiveRowHeights] = useState<number[] | null>(null);
  const [liveHeaderHeight, setLiveHeaderHeight] = useState<number | null>(null);
  const [activeTableResize, setActiveTableResize] = useState<{
    kind: 'col' | 'row' | 'header';
    index: number;
  } | null>(null);
  const [cellContextMenu, setCellContextMenu] = useState<{
    x: number;
    y: number;
    cellKey: string;
    rowIdx?: number;
    colIdx: number;
    isHeader: boolean;
  } | null>(null);
  const [isTableMultiSelectMode, setIsTableMultiSelectMode] = useState(false);
  const [selectedTableCells, setSelectedTableCells] = useState<string[]>([]);
  const [tableSelectionAnchor, setTableSelectionAnchor] = useState<{ row: number; col: number } | null>(null);
  const [copiedTableCellsNotice, setCopiedTableCellsNotice] = useState(false);
  const isDraggingTableSelectRef = useRef(false);
  const [hoveredDeleteRowIdx, setHoveredDeleteRowIdx] = useState<number | null>(null);
  const [isMathPresetsOpen, setIsMathPresetsOpen] = useState(false);
  const [isCopiedMath, setIsCopiedMath] = useState(false);
  const [isEditingCalloutMath, setIsEditingCalloutMath] = useState(false);
  const [isEditingParagraphMath, setIsEditingParagraphMath] = useState(false);
  const [isEditingQuoteMath, setIsEditingQuoteMath] = useState(false);
  const [editingField, setEditingField] = useState<string | null>(null);

  const isHighlighterActive = highlighterMode !== 'off';

  // Exit inline raw editing whenever Highlighter Pen turns on so text stays rendered & selectable
  useEffect(() => {
    if (isHighlighterActive) {
      setEditingField(null);
      setIsEditingParagraphMath(false);
      setIsEditingCalloutMath(false);
      setIsEditingQuoteMath(false);
    }
  }, [isHighlighterActive]);

  // Skip expensive full Markdown + KaTeX HTML compilation while the user is actively typing
  // inside this block's textarea (the rendered HTML div isn't mounted during active typing).
  const isActivelyEditingMain =
    (block.type === 'paragraph' && isEditingParagraphMath) ||
    (block.type === 'callout' && isEditingCalloutMath) ||
    (block.type === 'quote' && isEditingQuoteMath) ||
    ((block.type === 'h1' || block.type === 'h2' || block.type === 'h3' || block.type === 'h4') &&
      editingField === block.type);

  // Memoized rich-text (Markdown + inline color/highlight + KaTeX math) rendering
  const richInfo = React.useMemo(() => {
    const raw = block.content || '';
    if (isActivelyEditingMain) {
      return {
        hasFormatting: hasRichFormatting(raw),
        hasMath: raw.includes('$'),
        html: '',
      };
    }
    if (
      block.type === 'h1' ||
      block.type === 'h2' ||
      block.type === 'h3' ||
      block.type === 'h4'
    ) {
      return renderOneNoteRichText(raw, darkMode, { inlineOnly: true });
    }
    if (
      block.type === 'paragraph' ||
      block.type === 'callout' ||
      block.type === 'quote' ||
      block.type === 'math'
    ) {
      return renderOneNoteRichText(raw, darkMode);
    }
    return { hasFormatting: false, hasMath: false, html: '' };
  }, [block.type, block.content, darkMode, isActivelyEditingMain]);

  // Bounded table column resizing: trades width strictly between adjacent columns within 100% card width (zero overflow, zero scrollbar)
  const startTableColResize = (e: React.PointerEvent, colIdx: number) => {
    e.preventDefault();
    e.stopPropagation();
    const tableEl = tableElementRef.current;
    const headers = block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'];
    if (colIdx >= headers.length - 1) return;

    const ths = tableEl ? (Array.from(tableEl.querySelectorAll('thead th')) as HTMLElement[]) : [];
    const tableW = tableEl ? Math.max(200, Math.round(tableEl.getBoundingClientRect().width)) : 600;
    const minColW = Math.max(56, Math.min(84, Math.floor(tableW / Math.max(headers.length * 1.6, 2))));

    // Measure actual live rendered widths so dragging always starts 1:1 with the cursor
    const initialWidths = headers.map((_, idx) =>
      Math.max(minColW, Math.round(ths[idx]?.getBoundingClientRect().width || tableW / headers.length))
    );

    const startX = e.clientX;
    const startColW = initialWidths[colIdx];
    const nextIdx = colIdx + 1;
    const startNextW = initialWidths[nextIdx];
    const pairTotal = startColW + startNextW;
    let latestWidths = [...initialWidths];

    setActiveTableResize({ kind: 'col', index: colIdx });
    setLiveColWidths(latestWidths);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: PointerEvent) => {
      const delta = Math.round(ev.clientX - startX);
      const nextColW = Math.max(minColW, Math.min(pairTotal - minColW, startColW + delta));
      const nextAdjacentW = pairTotal - nextColW;
      latestWidths = [...initialWidths];
      latestWidths[colIdx] = nextColW;
      latestWidths[nextIdx] = nextAdjacentW;
      setLiveColWidths(latestWidths);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setActiveTableResize(null);
      setLiveColWidths(null);
      onUpdateBlock(block.id, { tableColWidths: latestWidths });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const resetTableColWidth = (colIdx: number) => {
    const widths = block.tableColWidths ? [...block.tableColWidths] : [];
    if (widths.length === 0) return;
    widths[colIdx] = 0;
    const hasAny = widths.some((w) => w > 0);
    onUpdateBlock(block.id, { tableColWidths: hasAny ? widths : undefined });
  };

  const fitTableToContainer = () => {
    onUpdateBlock(block.id, { tableColWidths: undefined });
  };

  const startTableRowResize = (e: React.PointerEvent, rowIdx: number) => {
    e.preventDefault();
    e.stopPropagation();
    const tableEl = tableElementRef.current;
    const rows = block.tableRows || [['', '', '']];
    const trs = tableEl ? (Array.from(tableEl.querySelectorAll('tbody tr')) as HTMLElement[]) : [];
    const initialHeights = rows.map((_, idx) =>
      block.tableRowHeights && block.tableRowHeights[idx] && block.tableRowHeights[idx] > 0
        ? block.tableRowHeights[idx]
        : Math.max(36, Math.round(trs[idx]?.getBoundingClientRect().height || 40))
    );
    const startY = e.clientY;
    const startRowH = initialHeights[rowIdx] || 40;
    let latestHeights = [...initialHeights];

    setActiveTableResize({ kind: 'row', index: rowIdx });
    setLiveRowHeights(latestHeights);
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: PointerEvent) => {
      const delta = ev.clientY - startY;
      const nextH = Math.max(32, Math.min(360, Math.round(startRowH + delta)));
      latestHeights = [...initialHeights];
      latestHeights[rowIdx] = nextH;
      setLiveRowHeights(latestHeights);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setActiveTableResize(null);
      setLiveRowHeights(null);
      onUpdateBlock(block.id, { tableRowHeights: latestHeights });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const resetTableRowHeight = (rowIdx: number) => {
    if (!block.tableRowHeights || block.tableRowHeights.length === 0) return;
    const next = [...block.tableRowHeights];
    next[rowIdx] = 0;
    const hasAny = next.some((h) => h > 0);
    onUpdateBlock(block.id, { tableRowHeights: hasAny ? next : undefined });
  };

  const startTableHeaderResize = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const theadTr = tableElementRef.current?.querySelector('thead tr') as HTMLElement | null;
    const startH =
      block.tableHeaderHeight && block.tableHeaderHeight > 0
        ? block.tableHeaderHeight
        : Math.max(36, Math.round(theadTr?.getBoundingClientRect().height || 40));
    const startY = e.clientY;
    let latestH = startH;

    setActiveTableResize({ kind: 'header', index: 0 });
    setLiveHeaderHeight(latestH);
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: PointerEvent) => {
      latestH = Math.max(32, Math.min(200, Math.round(startH + (ev.clientY - startY))));
      setLiveHeaderHeight(latestH);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setActiveTableResize(null);
      setLiveHeaderHeight(null);
      onUpdateBlock(block.id, { tableHeaderHeight: latestH });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Reorder table rows (clean array splice + cell color & row height remapping)
  const handleReorderRows = (sourceIdx: number, targetIdx: number) => {
    if (sourceIdx === targetIdx) return;
    const currentRows = [...(block.tableRows || [['', '', '']])];
    if (sourceIdx < 0 || sourceIdx >= currentRows.length || targetIdx < 0 || targetIdx >= currentRows.length) return;
    const [movedRow] = currentRows.splice(sourceIdx, 1);
    currentRows.splice(targetIdx, 0, movedRow);

    let nextRowHeights = block.tableRowHeights ? [...block.tableRowHeights] : undefined;
    if (nextRowHeights && nextRowHeights.length === currentRows.length) {
      const [movedH] = nextRowHeights.splice(sourceIdx, 1);
      nextRowHeights.splice(targetIdx, 0, movedH);
    }

    const headers = block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'];
    const totalRows = currentRows.length;
    const totalCols = headers.length;
    const oldColors = block.tableCellColors || {};
    const newColors: Record<string, string> = {};

    // Copy header colors
    for (let c = 0; c < totalCols; c++) {
      if (oldColors[`th-${c}`]) {
        newColors[`th-${c}`] = oldColors[`th-${c}`];
      }
    }

    const rowIndices = Array.from({ length: totalRows }, (_, i) => i);
    const [movedR] = rowIndices.splice(sourceIdx, 1);
    rowIndices.splice(targetIdx, 0, movedR);

    for (let newR = 0; newR < totalRows; newR++) {
      const oldR = rowIndices[newR];
      for (let c = 0; c < totalCols; c++) {
        if (oldColors[`${oldR}-${c}`]) {
          newColors[`${newR}-${c}`] = oldColors[`${oldR}-${c}`];
        }
      }
    }

    onUpdateBlock(block.id, {
      tableRows: currentRows,
      tableCellColors: newColors,
      ...(nextRowHeights ? { tableRowHeights: nextRowHeights } : {}),
    });
  };

  // Reorder table columns (clean array splice + cell color & col width remapping)
  const handleReorderCols = (sourceIdx: number, targetIdx: number) => {
    if (sourceIdx === targetIdx) return;
    const headers = [...(block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'])];
    if (sourceIdx < 0 || sourceIdx >= headers.length || targetIdx < 0 || targetIdx >= headers.length) return;
    const [movedHeader] = headers.splice(sourceIdx, 1);
    headers.splice(targetIdx, 0, movedHeader);

    let nextColWidths = block.tableColWidths ? [...block.tableColWidths] : undefined;
    if (nextColWidths && nextColWidths.length === headers.length) {
      const [movedW] = nextColWidths.splice(sourceIdx, 1);
      nextColWidths.splice(targetIdx, 0, movedW);
    }

    const rows = (block.tableRows || [['', '', '']]).map((row) => {
      const rowCopy = [...row];
      const [movedCell] = rowCopy.splice(sourceIdx, 1);
      rowCopy.splice(targetIdx, 0, movedCell);
      return rowCopy;
    });

    const totalRows = rows.length;
    const totalCols = headers.length;
    const oldColors = block.tableCellColors || {};
    const newColors: Record<string, string> = {};

    const colIndices = Array.from({ length: totalCols }, (_, i) => i);
    const [movedCol] = colIndices.splice(sourceIdx, 1);
    colIndices.splice(targetIdx, 0, movedCol);

    for (let newC = 0; newC < totalCols; newC++) {
      const oldC = colIndices[newC];
      if (oldColors[`th-${oldC}`]) {
        newColors[`th-${newC}`] = oldColors[`th-${oldC}`];
      }
      for (let r = 0; r < totalRows; r++) {
        if (oldColors[`${r}-${oldC}`]) {
          newColors[`${r}-${newC}`] = oldColors[`${r}-${oldC}`];
        }
      }
    }

    onUpdateBlock(block.id, {
      tableHeaders: headers,
      tableRows: rows,
      tableCellColors: newColors,
      ...(nextColWidths ? { tableColWidths: nextColWidths } : {}),
    });
  };

  const handleRowDragStart = (e: React.DragEvent, rIdx: number) => {
    e.stopPropagation();
    e.dataTransfer.setData('text/plain', `row:${rIdx}`);
    e.dataTransfer.effectAllowed = 'move';
    setDraggedRowIdx(rIdx);
    setDragOverRowIdx(rIdx);
  };

  const handleRowDragOver = (e: React.DragEvent, rIdx: number) => {
    if (draggedRowIdx === null) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverRowIdx !== rIdx) {
      setDragOverRowIdx(rIdx);
    }
  };

  // FLIP animation on drop: smoothly glides the specific row to its final position
  const handleRowDrop = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    e.stopPropagation();
    const sourceIdx = draggedRowIdx;
    setDraggedRowIdx(null);
    setDragOverRowIdx(null);

    if (sourceIdx === null || sourceIdx === targetIdx) return;

    if (tableElementRef.current) {
      const trElements = Array.from(tableElementRef.current.querySelectorAll('tbody tr')) as HTMLElement[];
      const firstTops = trElements.map((tr) => tr.getBoundingClientRect().top);

      handleReorderRows(sourceIdx, targetIdx);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!tableElementRef.current) return;
          const updatedTrs = Array.from(tableElementRef.current.querySelectorAll('tbody tr')) as HTMLElement[];
          const springEase = 'cubic-bezier(0.16, 1, 0.3, 1)';
          const duration = '0.36s';

          updatedTrs.forEach((tr, i) => {
            let oldIdx = i;
            if (i === targetIdx) oldIdx = sourceIdx;
            else if (sourceIdx < targetIdx && i >= sourceIdx && i < targetIdx) oldIdx = i + 1;
            else if (sourceIdx > targetIdx && i > targetIdx && i <= sourceIdx) oldIdx = i - 1;

            const oldTop = firstTops[oldIdx] ?? tr.getBoundingClientRect().top;
            const newTop = tr.getBoundingClientRect().top;
            const deltaY = oldTop - newTop;

            if (Math.abs(deltaY) > 0.5) {
              tr.style.transform = `translateY(${deltaY}px)`;
              tr.style.transition = 'none';
              tr.style.willChange = 'transform';
              if (i === targetIdx) tr.style.zIndex = '30';
            }
          });

          requestAnimationFrame(() => {
            updatedTrs.forEach((tr) => {
              tr.style.transition = `transform ${duration} ${springEase}`;
              tr.style.transform = '';
            });

            setTimeout(() => {
              updatedTrs.forEach((tr) => {
                tr.style.transition = '';
                tr.style.willChange = '';
                tr.style.zIndex = '';
              });
            }, 400);
          });
        });
      });
    } else {
      handleReorderRows(sourceIdx, targetIdx);
    }
  };

  const handleRowDragEnd = () => {
    setDraggedRowIdx(null);
    setDragOverRowIdx(null);
  };

  const handleColDragStart = (e: React.DragEvent, colIdx: number) => {
    e.stopPropagation();
    e.dataTransfer.setData('text/plain', `col:${colIdx}`);
    e.dataTransfer.effectAllowed = 'move';
    setDraggedColIdx(colIdx);
    setDragOverColIdx(colIdx);
  };

  const handleColDragOver = (e: React.DragEvent, colIdx: number) => {
    if (draggedColIdx === null) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverColIdx !== colIdx) {
      setDragOverColIdx(colIdx);
    }
  };

  // FLIP animation on drop: smoothly glides the specific column to its final position
  const handleColDrop = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    e.stopPropagation();
    const sourceIdx = draggedColIdx;
    setDraggedColIdx(null);
    setDragOverColIdx(null);

    if (sourceIdx === null || sourceIdx === targetIdx) return;

    if (tableElementRef.current) {
      const thElements = Array.from(tableElementRef.current.querySelectorAll('thead th')) as HTMLElement[];
      const firstLefts = thElements.map((th) => th.getBoundingClientRect().left);

      handleReorderCols(sourceIdx, targetIdx);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!tableElementRef.current) return;
          const updatedThs = Array.from(tableElementRef.current.querySelectorAll('thead th')) as HTMLElement[];
          const rows = Array.from(tableElementRef.current.querySelectorAll('tbody tr')) as HTMLElement[];

          const springEase = 'cubic-bezier(0.16, 1, 0.3, 1)';
          const duration = '0.36s';

          const colDeltas: number[] = [];
          updatedThs.forEach((th, i) => {
            let oldIdx = i;
            if (i === targetIdx) oldIdx = sourceIdx;
            else if (sourceIdx < targetIdx && i >= sourceIdx && i < targetIdx) oldIdx = i + 1;
            else if (sourceIdx > targetIdx && i > targetIdx && i <= sourceIdx) oldIdx = i - 1;

            const oldLeft = firstLefts[oldIdx] ?? th.getBoundingClientRect().left;
            const newLeft = th.getBoundingClientRect().left;
            const deltaX = oldLeft - newLeft;
            colDeltas.push(deltaX);

            if (Math.abs(deltaX) > 0.5) {
              th.style.transform = `translateX(${deltaX}px)`;
              th.style.transition = 'none';
              th.style.willChange = 'transform';
              if (i === targetIdx) th.style.zIndex = '30';
            }
          });

          rows.forEach((tr) => {
            const tds = Array.from(tr.querySelectorAll('td')) as HTMLElement[];
            tds.forEach((td, colI) => {
              const deltaX = colDeltas[colI] || 0;
              if (Math.abs(deltaX) > 0.5) {
                td.style.transform = `translateX(${deltaX}px)`;
                td.style.transition = 'none';
                td.style.willChange = 'transform';
                if (colI === targetIdx) td.style.zIndex = '25';
              }
            });
          });

          requestAnimationFrame(() => {
            updatedThs.forEach((th) => {
              th.style.transition = `transform ${duration} ${springEase}`;
              th.style.transform = '';
            });

            rows.forEach((tr) => {
              const tds = Array.from(tr.querySelectorAll('td')) as HTMLElement[];
              tds.forEach((td) => {
                td.style.transition = `transform ${duration} ${springEase}`;
                td.style.transform = '';
              });
            });

            setTimeout(() => {
              updatedThs.forEach((th) => {
                th.style.transition = '';
                th.style.willChange = '';
                th.style.zIndex = '';
              });
              rows.forEach((tr) => {
                const tds = Array.from(tr.querySelectorAll('td')) as HTMLElement[];
                tds.forEach((td) => {
                  td.style.transition = '';
                  td.style.willChange = '';
                  td.style.zIndex = '';
                });
              });
            }, 400);
          });
        });
      });
    } else {
      handleReorderCols(sourceIdx, targetIdx);
    }
  };

  const handleColDragEnd = () => {
    setDraggedColIdx(null);
    setDragOverColIdx(null);
  };

  useEffect(() => {
    if (draggedRowIdx === null && draggedColIdx === null) return;
    const handleGlobalDragEnd = () => {
      setDraggedRowIdx(null);
      setDragOverRowIdx(null);
      setDraggedColIdx(null);
      setDragOverColIdx(null);
    };
    window.addEventListener('dragend', handleGlobalDragEnd);
    window.addEventListener('mouseup', handleGlobalDragEnd);
    return () => {
      window.removeEventListener('dragend', handleGlobalDragEnd);
      window.removeEventListener('mouseup', handleGlobalDragEnd);
    };
  }, [draggedRowIdx, draggedColIdx]);

  // Close table cell context menu on outside click or escape
  useEffect(() => {
    if (!cellContextMenu) return;
    const handleClose = (e: MouseEvent | PointerEvent) => {
      // Ignore right-click button release so it doesn't dismiss the newly opened menu
      if ('button' in e && e.button === 2) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('.table-cell-context-menu')) return;
      setCellContextMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCellContextMenu(null);
    };
    // Delay outside listener attachment slightly so the opening gesture doesn't dismiss it
    const timer = setTimeout(() => {
      window.addEventListener('pointerdown', handleClose);
      window.addEventListener('keydown', handleKeyDown);
    }, 60);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', handleClose);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [cellContextMenu]);

  // Open Table Context Menu
  const openTableContextMenu = (
    e: React.MouseEvent,
    cellKey: string,
    colIdx: number,
    isHeader: boolean,
    rowIdx?: number
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 220;
    const menuHeight = 360;
    const x = Math.min(e.clientX, Math.max(10, window.innerWidth - menuWidth - 12));
    const y = Math.min(e.clientY, Math.max(10, window.innerHeight - menuHeight - 12));
    setCellContextMenu({
      x,
      y,
      cellKey,
      colIdx,
      isHeader,
      rowIdx,
    });
  };

  const handleInsertRowAt = (targetRowIdx: number, above: boolean) => {
    const insertAt = above ? targetRowIdx : targetRowIdx + 1;
    const headers = block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'];
    const currentRows = [...(block.tableRows || [['', '', '']])];
    currentRows.splice(insertAt, 0, new Array(headers.length).fill(''));

    const oldColors = block.tableCellColors || {};
    const newColors: Record<string, string> = {};
    for (const [key, color] of Object.entries(oldColors)) {
      if (key.startsWith('th-')) {
        newColors[key] = color;
      } else {
        const [rStr, cStr] = key.split('-');
        const r = parseInt(rStr, 10);
        if (r < insertAt) {
          newColors[key] = color;
        } else {
          newColors[`${r + 1}-${cStr}`] = color;
        }
      }
    }
    let nextRowHeights = block.tableRowHeights ? [...block.tableRowHeights] : undefined;
    if (nextRowHeights) {
      nextRowHeights.splice(insertAt, 0, 0);
    }
    onUpdateBlock(block.id, {
      tableRows: currentRows,
      tableCellColors: newColors,
      ...(nextRowHeights ? { tableRowHeights: nextRowHeights } : {}),
    });
    setCellContextMenu(null);
  };

  const handleDeleteRowAt = (targetRowIdx: number) => {
    const currentRows = [...(block.tableRows || [['', '', '']])];
    if (currentRows.length <= 1) return;
    currentRows.splice(targetRowIdx, 1);

    let nextRowHeights = block.tableRowHeights ? [...block.tableRowHeights] : undefined;
    if (nextRowHeights && targetRowIdx < nextRowHeights.length) {
      nextRowHeights.splice(targetRowIdx, 1);
    }

    const oldColors = block.tableCellColors || {};
    const newColors: Record<string, string> = {};
    for (const [key, color] of Object.entries(oldColors)) {
      if (key.startsWith('th-')) {
        newColors[key] = color;
      } else {
        const [rStr, cStr] = key.split('-');
        const r = parseInt(rStr, 10);
        if (r < targetRowIdx) {
          newColors[key] = color;
        } else if (r > targetRowIdx) {
          newColors[`${r - 1}-${cStr}`] = color;
        }
      }
    }
    onUpdateBlock(block.id, {
      tableRows: currentRows,
      tableCellColors: newColors,
      ...(nextRowHeights ? { tableRowHeights: nextRowHeights } : {}),
    });
    setCellContextMenu(null);
  };

  const handleInsertColAt = (targetColIdx: number, left: boolean) => {
    const insertAt = left ? targetColIdx : targetColIdx + 1;
    const currentHeaders = [...(block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'])];
    currentHeaders.splice(insertAt, 0, `Column ${currentHeaders.length + 1}`);

    let nextColWidths = block.tableColWidths ? [...block.tableColWidths] : undefined;
    if (nextColWidths) {
      nextColWidths.splice(insertAt, 0, 160);
    }

    const currentRows = (block.tableRows || [['', '', '']]).map((r) => {
      const copy = [...r];
      copy.splice(insertAt, 0, '');
      return copy;
    });

    const oldColors = block.tableCellColors || {};
    const newColors: Record<string, string> = {};
    for (const [key, color] of Object.entries(oldColors)) {
      if (key.startsWith('th-')) {
        const c = parseInt(key.replace('th-', ''), 10);
        if (c < insertAt) {
          newColors[key] = color;
        } else {
          newColors[`th-${c + 1}`] = color;
        }
      } else {
        const [rStr, cStr] = key.split('-');
        const c = parseInt(cStr, 10);
        if (c < insertAt) {
          newColors[key] = color;
        } else {
          newColors[`${rStr}-${c + 1}`] = color;
        }
      }
    }
    onUpdateBlock(block.id, {
      tableHeaders: currentHeaders,
      tableRows: currentRows,
      tableCellColors: newColors,
      ...(nextColWidths ? { tableColWidths: nextColWidths } : {}),
    });
    setCellContextMenu(null);
  };

  const handleDeleteColAt = (targetColIdx: number) => {
    const currentHeaders = [...(block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'])];
    if (currentHeaders.length <= 1) return;
    currentHeaders.splice(targetColIdx, 1);

    let nextColWidths = block.tableColWidths ? [...block.tableColWidths] : undefined;
    if (nextColWidths && targetColIdx < nextColWidths.length) {
      nextColWidths.splice(targetColIdx, 1);
    }

    const currentRows = (block.tableRows || [['', '', '']]).map((r) => {
      const copy = [...r];
      copy.splice(targetColIdx, 1);
      return copy;
    });

    const oldColors = block.tableCellColors || {};
    const newColors: Record<string, string> = {};
    for (const [key, color] of Object.entries(oldColors)) {
      if (key.startsWith('th-')) {
        const c = parseInt(key.replace('th-', ''), 10);
        if (c < targetColIdx) {
          newColors[key] = color;
        } else if (c > targetColIdx) {
          newColors[`th-${c - 1}`] = color;
        }
      } else {
        const [rStr, cStr] = key.split('-');
        const c = parseInt(cStr, 10);
        if (c < targetColIdx) {
          newColors[key] = color;
        } else if (c > targetColIdx) {
          newColors[`${rStr}-${c - 1}`] = color;
        }
      }
    }
    onUpdateBlock(block.id, {
      tableHeaders: currentHeaders,
      tableRows: currentRows,
      tableCellColors: newColors,
      ...(nextColWidths ? { tableColWidths: nextColWidths } : {}),
    });
    setCellContextMenu(null);
  };

  const handleClearCellContent = (cellKey: string, isHeader: boolean, rowIdx?: number, colIdx?: number) => {
    if (isHeader && colIdx !== undefined) {
      const headers = [...(block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'])];
      headers[colIdx] = '';
      onUpdateBlock(block.id, { tableHeaders: headers });
    } else if (rowIdx !== undefined && colIdx !== undefined) {
      const rows = (block.tableRows || []).map((r, ri) =>
        ri === rowIdx ? r.map((c, ci) => (ci === colIdx ? '' : c)) : [...r]
      );
      onUpdateBlock(block.id, { tableRows: rows });
    }
    setCellContextMenu(null);
  };

  // Multi-cell table selection helpers (row = -1 for header cells, 0..N-1 for body cells)
  const makeTableCellKey = (row: number, col: number) => (row === -1 ? `th-${col}` : `${row}-${col}`);

  const buildTableRectKeys = (
    a: { row: number; col: number },
    b: { row: number; col: number }
  ): string[] => {
    const rMin = Math.min(a.row, b.row);
    const rMax = Math.max(a.row, b.row);
    const cMin = Math.min(a.col, b.col);
    const cMax = Math.max(a.col, b.col);
    const keys: string[] = [];
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        keys.push(makeTableCellKey(r, c));
      }
    }
    return keys;
  };

  useEffect(() => {
    if (block.type !== 'table') return;
    const handlePointerUp = () => {
      isDraggingTableSelectRef.current = false;
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (selectedTableCells.length === 0) return;
      if (ev.key === 'Escape') {
        setSelectedTableCells([]);
        setTableSelectionAnchor(null);
        setIsTableMultiSelectMode(false);
        return;
      }
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
      if (!isTyping && (ev.key === 'Delete' || ev.key === 'Backspace')) {
        ev.preventDefault();
        const headers = [...(block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'])];
        const rows = (block.tableRows || [['', '', '']]).map((r) => [...r]);
        selectedTableCells.forEach((key) => {
          if (key.startsWith('th-')) {
            const c = parseInt(key.slice(3), 10);
            if (!Number.isNaN(c) && c >= 0 && c < headers.length) headers[c] = '';
          } else {
            const [rStr, cStr] = key.split('-');
            const r = parseInt(rStr, 10);
            const c = parseInt(cStr, 10);
            if (!Number.isNaN(r) && !Number.isNaN(c) && rows[r] && c >= 0 && c < rows[r].length) {
              rows[r][c] = '';
            }
          }
        });
        onUpdateBlock(block.id, { tableHeaders: headers, tableRows: rows });
      }
    };
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [block.type, block.id, block.tableHeaders, block.tableRows, selectedTableCells, onUpdateBlock]);

  const handleTableCellPointerDown = (
    e: React.PointerEvent,
    row: number,
    col: number
  ) => {
    if (e.button !== 0) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button, [draggable="true"], .cursor-col-resize, .cursor-row-resize')) {
      return;
    }
    const isMod = e.metaKey || e.ctrlKey;
    const isShift = e.shiftKey;
    if (!isTableMultiSelectMode && !isMod && !isShift) {
      if (selectedTableCells.length > 0) {
        setSelectedTableCells([]);
        setTableSelectionAnchor(null);
      }
      return;
    }

    e.preventDefault();
    setEditingField(null);
    const key = makeTableCellKey(row, col);

    if (isShift && tableSelectionAnchor) {
      setSelectedTableCells(buildTableRectKeys(tableSelectionAnchor, { row, col }));
      return;
    }

    if (isMod) {
      setSelectedTableCells((prev) =>
        prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
      );
      setTableSelectionAnchor({ row, col });
      return;
    }

    // Select mode drag-start
    isDraggingTableSelectRef.current = true;
    setTableSelectionAnchor({ row, col });
    setSelectedTableCells([key]);
  };

  const handleTableCellPointerEnter = (row: number, col: number) => {
    if (!isDraggingTableSelectRef.current || !tableSelectionAnchor) return;
    setSelectedTableCells(buildTableRectKeys(tableSelectionAnchor, { row, col }));
  };

  const handleApplyColorToCells = (cellKeys: string[], paletteId: string | null) => {
    const newColors = { ...(block.tableCellColors || {}) };
    cellKeys.forEach((k) => {
      if (paletteId) {
        newColors[k] = paletteId;
      } else {
        delete newColors[k];
      }
    });
    onUpdateBlock(block.id, { tableCellColors: newColors });
  };

  const handleClearCellsContent = (cellKeys: string[]) => {
    const headers = [...(block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'])];
    const rows = (block.tableRows || [['', '', '']]).map((r) => [...r]);
    cellKeys.forEach((key) => {
      if (key.startsWith('th-')) {
        const c = parseInt(key.slice(3), 10);
        if (!Number.isNaN(c) && c >= 0 && c < headers.length) headers[c] = '';
      } else {
        const [rStr, cStr] = key.split('-');
        const r = parseInt(rStr, 10);
        const c = parseInt(cStr, 10);
        if (!Number.isNaN(r) && !Number.isNaN(c) && rows[r] && c >= 0 && c < rows[r].length) {
          rows[r][c] = '';
        }
      }
    });
    onUpdateBlock(block.id, { tableHeaders: headers, tableRows: rows });
  };

  const handleCopySelectedCells = () => {
    if (selectedTableCells.length === 0) return;
    const headers = block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'];
    const rows = block.tableRows || [['', '', '']];
    const selectedSet = new Set(selectedTableCells);
    const coords = selectedTableCells.map((k) => {
      if (k.startsWith('th-')) return { r: -1, c: parseInt(k.slice(3), 10) };
      const [rs, cs] = k.split('-');
      return { r: parseInt(rs, 10), c: parseInt(cs, 10) };
    });
    const rMin = Math.min(...coords.map((p) => p.r));
    const rMax = Math.max(...coords.map((p) => p.r));
    const cMin = Math.min(...coords.map((p) => p.c));
    const cMax = Math.max(...coords.map((p) => p.c));
    const lines: string[] = [];
    for (let r = rMin; r <= rMax; r++) {
      const cols: string[] = [];
      for (let c = cMin; c <= cMax; c++) {
        const key = makeTableCellKey(r, c);
        if (!selectedSet.has(key)) {
          cols.push('');
        } else if (r === -1) {
          cols.push(headers[c] || '');
        } else {
          cols.push(rows[r]?.[c] || '');
        }
      }
      lines.push(cols.join('\t'));
    }
    navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
    setCopiedTableCellsNotice(true);
    setTimeout(() => setCopiedTableCellsNotice(false), 1600);
  };

  const handleSelectAllTableCells = () => {
    const headers = block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'];
    const rows = block.tableRows || [['', '', '']];
    const keys: string[] = [];
    for (let c = 0; c < headers.length; c++) keys.push(`th-${c}`);
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < headers.length; c++) keys.push(`${r}-${c}`);
    }
    setSelectedTableCells(keys);
    setTableSelectionAnchor({ row: -1, col: 0 });
  };

  // 12 Assorted colors for table cell highlighting (Color 1 is the primary Theme Tint matching the top header row)
  const TABLE_CELL_PALETTE = [
    {
      id: 'theme',
      name: 'Theme Tint',
      dotColor: effectiveThemeColor,
      style: {
        backgroundColor: darkMode ? `${effectiveThemeColor}2e` : `${effectiveThemeColor}1f`,
        borderColor: `${effectiveThemeColor}66`,
        color: effectiveThemeColor,
      },
    },
    {
      id: 'amber',
      name: 'Warm Gold',
      dotColor: '#f59e0b',
      style: {
        backgroundColor: darkMode ? 'rgba(245, 158, 11, 0.22)' : 'rgba(245, 158, 11, 0.16)',
        borderColor: 'rgba(245, 158, 11, 0.5)',
        color: darkMode ? '#fef08a' : '#92400e',
      },
    },
    {
      id: 'cyan',
      name: 'Ice Cyan',
      dotColor: '#06b6d4',
      style: {
        backgroundColor: darkMode ? 'rgba(6, 182, 212, 0.22)' : 'rgba(6, 182, 212, 0.16)',
        borderColor: 'rgba(6, 182, 212, 0.5)',
        color: darkMode ? '#a5f3fc' : '#0e7490',
      },
    },
    {
      id: 'rose',
      name: 'Vibrant Rose',
      dotColor: '#f43f5e',
      style: {
        backgroundColor: darkMode ? 'rgba(244, 63, 94, 0.22)' : 'rgba(244, 63, 94, 0.16)',
        borderColor: 'rgba(244, 63, 94, 0.5)',
        color: darkMode ? '#fecdd3' : '#9f1239',
      },
    },
    {
      id: 'emerald',
      name: 'Mint Emerald',
      dotColor: '#10b981',
      style: {
        backgroundColor: darkMode ? 'rgba(16, 185, 129, 0.22)' : 'rgba(16, 185, 129, 0.16)',
        borderColor: 'rgba(16, 185, 129, 0.5)',
        color: darkMode ? '#a7f3d0' : '#065f46',
      },
    },
    {
      id: 'violet',
      name: 'Soft Violet',
      dotColor: '#8b5cf6',
      style: {
        backgroundColor: darkMode ? 'rgba(139, 92, 246, 0.22)' : 'rgba(139, 92, 246, 0.16)',
        borderColor: 'rgba(139, 92, 246, 0.5)',
        color: darkMode ? '#ddd6fe' : '#5b21b6',
      },
    },
    {
      id: 'blue',
      name: 'Cobalt Blue',
      dotColor: '#3b82f6',
      style: {
        backgroundColor: darkMode ? 'rgba(59, 130, 246, 0.22)' : 'rgba(59, 130, 246, 0.16)',
        borderColor: 'rgba(59, 130, 246, 0.5)',
        color: darkMode ? '#bfdbfe' : '#1e40af',
      },
    },
    {
      id: 'orange',
      name: 'Sunset Orange',
      dotColor: '#f97316',
      style: {
        backgroundColor: darkMode ? 'rgba(249, 115, 22, 0.22)' : 'rgba(249, 115, 22, 0.16)',
        borderColor: 'rgba(249, 115, 22, 0.5)',
        color: darkMode ? '#fed7aa' : '#9a3412',
      },
    },
    {
      id: 'teal',
      name: 'Lagoon Teal',
      dotColor: '#14b8a6',
      style: {
        backgroundColor: darkMode ? 'rgba(20, 184, 166, 0.22)' : 'rgba(20, 184, 166, 0.16)',
        borderColor: 'rgba(20, 184, 166, 0.5)',
        color: darkMode ? '#99f6e4' : '#115e59',
      },
    },
    {
      id: 'lime',
      name: 'Fresh Lime',
      dotColor: '#84cc16',
      style: {
        backgroundColor: darkMode ? 'rgba(132, 204, 22, 0.22)' : 'rgba(132, 204, 22, 0.16)',
        borderColor: 'rgba(132, 204, 22, 0.5)',
        color: darkMode ? '#d9f99d' : '#3f6212',
      },
    },
    {
      id: 'fuchsia',
      name: 'Electric Orchid',
      dotColor: '#d946ef',
      style: {
        backgroundColor: darkMode ? 'rgba(217, 70, 239, 0.22)' : 'rgba(217, 70, 239, 0.16)',
        borderColor: 'rgba(217, 70, 239, 0.5)',
        color: darkMode ? '#f5d0fe' : '#86198f',
      },
    },
    {
      id: 'slate',
      name: 'Cool Slate',
      dotColor: '#64748b',
      style: {
        backgroundColor: darkMode ? 'rgba(148, 163, 184, 0.20)' : 'rgba(100, 116, 139, 0.16)',
        borderColor: 'rgba(148, 163, 184, 0.48)',
        color: darkMode ? '#e2e8f0' : '#334155',
      },
    },
  ];

  const getCustomCellStyle = (cellKey: string, isHeader: boolean) => {
    const colorId = (block.tableCellColors || {})[cellKey];
    if (colorId) {
      const match = TABLE_CELL_PALETTE.find((p) => p.id === colorId);
      if (match) return match.style;
    }
    if (isHeader) {
      return TABLE_CELL_PALETTE[0].style;
    }
    return undefined;
  };

  const sideFileInputRef = useRef<HTMLInputElement>(null);
  const [isEnteringSideUrl, setIsEnteringSideUrl] = useState(false);
  const [sideUrlInput, setSideUrlInput] = useState('');
  const [imgLoadError, setImgLoadError] = useState(false);
  const [sideImgLoadError, setSideImgLoadError] = useState(false);

  const isLegacyBundledAssetUrl = (url?: string) =>
    Boolean(url && /(?:^|\/)(?:public\/)?assets\/aistudio\//i.test(url.trim()));

  const validMainImageUrl =
    block.imageUrl && !isLegacyBundledAssetUrl(block.imageUrl) ? block.imageUrl : '';
  const validSideImageUrl =
    block.sideImageUrl && !isLegacyBundledAssetUrl(block.sideImageUrl) ? block.sideImageUrl : '';

  useEffect(() => {
    setImgLoadError(false);
  }, [block.imageUrl]);

  useEffect(() => {
    setSideImgLoadError(false);
  }, [block.sideImageUrl]);

  // Handle companion image upload from local disk as Base64 data URL
  const handleSideFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        onUpdateBlock(block.id, { sideImageUrl: result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleApplySideUrl = () => {
    if (sideUrlInput.trim()) {
      onUpdateBlock(block.id, { sideImageUrl: sideUrlInput.trim() });
      setSideUrlInput('');
      setIsEnteringSideUrl(false);
    }
  };

  const handleSwapSides = () => {
    setIsSwapping(true);
    onUpdateBlock(block.id, {
      sideMode: block.sideMode === 'left' ? 'right' : 'left',
    });
    setTimeout(() => {
      setIsSwapping(false);
    }, 450);
  };

  // Maximum minimizing resize thresholds (stops shrinking when image fits tile without bezels)
  const MIN_TILE_WIDTH_PX = 340;
  const MIN_TILE_HEIGHT_PX = 240;

  const isParallel = Boolean(block.sideMode && block.sideMode !== 'none');
  const effectiveWidth = isParallel
    ? Math.min(68, Math.max(32, liveWidth ?? (block.width && block.width < 90 ? block.width : 50)))
    : (liveWidth ?? block.width ?? 100);
  const effectiveHeight = liveHeight ?? block.height;

  const computeParallelMenuPos = useCallback(
    (triggerEl: HTMLElement) => {
      const rect = triggerEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const menuW = 264;
      const estimatedH = isParallel ? 396 : 326;
      const pad = 12;

      if (vw >= 768) {
        let left = rect.right + 10;
        let originX: 'left' | 'right' = 'left';
        if (left + menuW > vw - pad) {
          left = Math.max(pad, rect.left - menuW - 10);
          originX = 'right';
        }
        let top = rect.top - 6;
        let originY: 'top' | 'bottom' = 'top';
        if (top + estimatedH > vh - pad) {
          top = Math.max(pad, vh - estimatedH - pad);
          originY = 'bottom';
        }
        return { top, left, originX, originY };
      }

      const left = Math.max(pad, Math.min(vw - menuW - pad, rect.right - menuW));
      const spaceBelow = vh - rect.bottom - pad;
      const openAbove = spaceBelow < estimatedH && rect.top > spaceBelow;
      const top = openAbove
        ? Math.max(pad, rect.top - estimatedH - 8)
        : Math.min(vh - estimatedH - pad, rect.bottom + 8);
      return {
        top: Math.max(pad, top),
        left,
        originX: 'right' as const,
        originY: openAbove ? ('bottom' as const) : ('top' as const),
      };
    },
    [isParallel]
  );

  const handleToggleParallelMenu = useCallback(
    (triggerEl: HTMLButtonElement) => {
      if (isParallelMenuOpen) {
        setIsParallelMenuOpen(false);
        return;
      }
      parallelTriggerElRef.current = triggerEl;
      setParallelMenuPos(computeParallelMenuPos(triggerEl));
      setIsParallelMenuOpen(true);
    },
    [isParallelMenuOpen, computeParallelMenuPos]
  );

  // Keep portal split menu glued to trigger and close on outside click or Escape
  useEffect(() => {
    if (!isParallelMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        parallelTriggerElRef.current &&
        target &&
        parallelTriggerElRef.current.contains(target)
      ) {
        return;
      }
      if (parallelMenuRef.current && target && parallelMenuRef.current.contains(target)) {
        return;
      }
      setIsParallelMenuOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsParallelMenuOpen(false);
      }
    };
    let rafId: number | null = null;
    const syncPosition = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const trigger = parallelTriggerElRef.current;
        if (!trigger || !trigger.isConnected) {
          setIsParallelMenuOpen(false);
          return;
        }
        const rect = trigger.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > window.innerHeight) {
          setIsParallelMenuOpen(false);
          return;
        }
        setParallelMenuPos(computeParallelMenuPos(trigger));
      });
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', syncPosition, { passive: true });
    window.addEventListener('scroll', syncPosition, { passive: true, capture: true });
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', syncPosition);
      window.removeEventListener('scroll', syncPosition, true);
    };
  }, [isParallelMenuOpen, computeParallelMenuPos]);

  // Handle image upload from local disk as Base64 data URL
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        onUpdateBlock(block.id, { imageUrl: result, imageFitMode: 'fit', height: undefined });
      }
    };
    reader.readAsDataURL(file);
    // Reset file input value so re-selecting same file triggers onChange
    e.target.value = '';
  };

  const handleApplyUrl = () => {
    if (urlInput.trim()) {
      onUpdateBlock(block.id, { imageUrl: urlInput.trim(), imageFitMode: 'fit', height: undefined });
      setUrlInput('');
      setIsEnteringUrl(false);
    }
  };

  // Ultra-optimized, zero-lag horizontal drag-to-resize handler with requestAnimationFrame
  const handleResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const container = containerRef.current;
    if (!container) return;
    const startX = e.clientX;
    const containerRect = container.getBoundingClientRect();
    const initialWidth = isParallel
      ? Math.min(68, Math.max(32, block.width && block.width < 90 ? block.width : 50))
      : (block.width || 100);
    let latestWidth = initialWidth;
    let rAFId: number | null = null;

    setIsResizing(true);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const deltaPercent = (deltaX / containerRect.width) * 100;
      const adjustedDelta = block.sideMode === 'right' ? -deltaPercent : deltaPercent;
      latestWidth = isParallel
        ? Math.min(68, Math.max(32, Math.round(initialWidth + adjustedDelta)))
        : Math.min(100, Math.max(34, Math.round(initialWidth + adjustedDelta)));

      if (rAFId !== null) cancelAnimationFrame(rAFId);
      rAFId = requestAnimationFrame(() => {
        setLiveWidth(latestWidth);
      });
    };

    const handleMouseUp = () => {
      if (rAFId !== null) cancelAnimationFrame(rAFId);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      setIsResizing(false);
      setLiveWidth(null);
      onUpdateBlock(block.id, { width: latestWidth });
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mouseup', handleMouseUp);
  };

  // Ultra-optimized, zero-lag vertical drag-to-resize handler with requestAnimationFrame
  const handleVerticalResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const renderedImgH = containerRef.current?.querySelector('img')?.getBoundingClientRect().height;
    const initialHeight =
      block.height || (renderedImgH ? Math.min(900, Math.max(MIN_TILE_HEIGHT_PX, Math.round(renderedImgH))) : 340);
    let latestHeight = initialHeight;
    let rAFId: number | null = null;

    setIsResizing(true);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'row-resize';

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = moveEvent.clientY - startY;
      latestHeight = Math.min(900, Math.max(MIN_TILE_HEIGHT_PX, Math.round(initialHeight + deltaY)));

      if (rAFId !== null) cancelAnimationFrame(rAFId);
      rAFId = requestAnimationFrame(() => {
        setLiveHeight(latestHeight);
      });
    };

    const handleMouseUp = () => {
      if (rAFId !== null) cancelAnimationFrame(rAFId);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      setIsResizing(false);
      setLiveHeight(null);
      onUpdateBlock(block.id, { height: latestHeight });
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mouseup', handleMouseUp);
  };

  // Ultra-optimized, zero-lag diagonal corner drag-to-resize handler (width & height simultaneously)
  const handleCornerResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const container = containerRef.current;
    if (!container) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const containerRect = container.getBoundingClientRect();
    const initialWidth = isParallel
      ? Math.min(68, Math.max(32, block.width && block.width < 90 ? block.width : 50))
      : (block.width || 100);
    const renderedImgH = containerRef.current?.querySelector('img')?.getBoundingClientRect().height;
    const initialHeight =
      block.height || (renderedImgH ? Math.min(900, Math.max(MIN_TILE_HEIGHT_PX, Math.round(renderedImgH))) : 340);
    let latestWidth = initialWidth;
    let latestHeight = initialHeight;
    let rAFId: number | null = null;

    setIsResizing(true);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'se-resize';

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const deltaY = moveEvent.clientY - startY;
      const deltaPercent = (deltaX / containerRect.width) * 100;
      latestWidth = isParallel
        ? Math.min(68, Math.max(32, Math.round(initialWidth + deltaPercent)))
        : Math.min(100, Math.max(34, Math.round(initialWidth + deltaPercent)));
      latestHeight = Math.min(900, Math.max(MIN_TILE_HEIGHT_PX, Math.round(initialHeight + deltaY)));

      if (rAFId !== null) cancelAnimationFrame(rAFId);
      rAFId = requestAnimationFrame(() => {
        setLiveWidth(latestWidth);
        setLiveHeight(latestHeight);
      });
    };

    const handleMouseUp = () => {
      if (rAFId !== null) cancelAnimationFrame(rAFId);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      setIsResizing(false);
      setLiveWidth(null);
      setLiveHeight(null);
      onUpdateBlock(block.id, { width: latestWidth, height: latestHeight });
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mouseup', handleMouseUp);
  };

  // All block types that can be paired in parallel with the image tile
  const PARALLEL_OPTIONS: {
    type: BlockType;
    label: string;
    shortLabel: string;
    Icon: React.ComponentType<{ className?: string }>;
    colorClass: string;
    placeholder: string;
  }[] = [
    {
      type: 'image',
      label: 'Image / Diagram',
      shortLabel: 'Image',
      Icon: ImageIcon,
      colorClass: 'text-cyan-400',
      placeholder: 'Secondary diagram, comparison figure, or parallel architecture...',
    },
    {
      type: 'code',
      label: 'Code Block',
      shortLabel: 'Code',
      Icon: Code2,
      colorClass: 'text-purple-400',
      placeholder: '# Implementation parallel to diagram...\ndef forward(q, k, v):\n    scores = torch.matmul(q, k.transpose(-2, -1))\n    return F.softmax(scores, dim=-1) @ v',
    },
    {
      type: 'paragraph',
      label: 'Text',
      shortLabel: 'Text',
      Icon: Type,
      colorClass: 'text-blue-400',
      placeholder: 'Enter notes, explanations, or architectural walkthrough beside diagram...',
    },
    {
      type: 'bullet',
      label: 'Bullet List',
      shortLabel: 'Bullets',
      Icon: List,
      colorClass: 'text-amber-400',
      placeholder: 'Bullet point item...',
    },
    {
      type: 'todo',
      label: 'To-Do',
      shortLabel: 'To-Do',
      Icon: CheckSquare,
      colorClass: 'text-emerald-400',
      placeholder: 'Action item or milestone related to diagram...',
    },
    {
      type: 'callout',
      label: 'Callout',
      shortLabel: 'Callout',
      Icon: AlertCircle,
      colorClass: 'text-amber-400',
      placeholder: 'Key takeaway, architectural warning, or important insight...',
    },
    {
      type: 'quote',
      label: 'Quote',
      shortLabel: 'Quote',
      Icon: Quote,
      colorClass: 'text-rose-400',
      placeholder: 'Quotation, theorem citation, or design principle...',
    },
    {
      type: 'h1',
      label: 'Heading 1',
      shortLabel: 'H1',
      Icon: Heading1,
      colorClass: 'text-amber-400',
      placeholder: 'Primary Section Title...',
    },
    {
      type: 'h2',
      label: 'Heading 2',
      shortLabel: 'H2',
      Icon: Heading2,
      colorClass: 'text-amber-400',
      placeholder: 'Secondary Section Title...',
    },
    {
      type: 'math',
      label: 'Math Equation',
      shortLabel: 'Math',
      Icon: Sigma,
      colorClass: 'text-violet-400',
      placeholder: '\\operatorname{Attention}(Q, K, V) = \\operatorname{Softmax}\\left(\\frac{Q K^T}{\\sqrt{d_k}}\\right) V',
    },
  ];

  const handleSelectParallelOption = (optionType: BlockType) => {
    const isCurrentParallel = block.sideMode && block.sideMode !== 'none';
    const extraPatch: Partial<NoteBlock> = {};

    if (optionType === 'bullet') {
      const existingBullets = block.sideBulletItems;
      if (!existingBullets || existingBullets.length === 0) {
        const rawLines = (block.sideContent || '')
          .split('\n')
          .map((l) => l.replace(/^\s*(?:[-•*]|\[\s?[xX]?\])\s*/, '').trimEnd())
          .filter((l, i, arr) => l.length > 0 || (i === 0 && arr.length === 1));
        extraPatch.sideBulletItems =
          rawLines.length > 0
            ? rawLines.map((text, idx) => ({
                id: `sb-${Date.now()}-${idx}`,
                text,
                indent: 0,
              }))
            : [{ id: `sb-${Date.now()}-0`, text: '', indent: 0 }];
      }
    } else if (optionType === 'callout') {
      if (block.sideTitle && block.sideTitle.trim()) {
        extraPatch.sideContent = block.sideContent?.trim()
          ? `**${block.sideTitle}**\n${block.sideContent}`
          : block.sideTitle;
        extraPatch.sideTitle = undefined;
      }
    }

    onUpdateBlock(block.id, {
      sideMode: isCurrentParallel ? block.sideMode : 'left',
      sideBlockType: optionType,
      width: block.width && block.width <= 70 ? block.width : 50,
      height: block.height || (block.type === 'image' ? 340 : 200),
      sideCodeLanguage: block.sideCodeLanguage || 'python',
      sideImageUrl: block.sideImageUrl || '',
      ...extraPatch,
    });
    setIsParallelMenuOpen(false);
  };

  // Render the core Image Tile card
  const renderImageTileCard = () => {
    const activeCompanionType = block.sideBlockType || 'code';
    const currentCompanionOption =
      PARALLEL_OPTIONS.find((opt) => opt.type === activeCompanionType) || PARALLEL_OPTIONS[0];

    return (
      <div
        className={`liquid-glass-tile rounded-2xl border shadow-lg relative flex flex-col ${
          isResizing ? '' : 'transition-all duration-150'
        } ${
          darkMode
            ? 'bg-slate-900/80 border-cyan-500/30 shadow-cyan-950/20'
            : 'bg-white/90 border-cyan-400/40 shadow-slate-300/40'
        }`}
        style={{
          transition: isResizing ? 'none' : undefined,
          willChange: isResizing ? 'width, height' : undefined,
        }}
      >
        {/* Hidden File Input for Image Upload */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileUpload}
          className="hidden"
        />

        {/* Top Header: Image Icon on left + Editable Description / Title + Standalone button in parallel mode */}
        <div
          className={`px-3.5 py-2 border-b rounded-t-2xl flex items-center justify-between gap-2 select-none relative z-30 transition-colors ${
            darkMode
              ? 'bg-slate-950/60 border-cyan-500/20 text-slate-300'
              : 'bg-cyan-50/70 border-cyan-200/60 text-slate-700'
          }`}
        >
          <div className="flex items-center gap-2 flex-1 min-w-0 font-mono">
            <ImageIcon className="w-3.5 h-3.5 shrink-0" style={{ color: effectiveThemeColor }} />
            <input
              type="text"
              value={block.caption || ''}
              onChange={(e) => onUpdateBlock(block.id, { caption: e.target.value })}
              placeholder="Image / Diagram Title"
              title="Click to edit block name"
              className="font-mono font-semibold uppercase tracking-wider text-[11px] bg-transparent focus:outline-none focus:ring-1 focus:ring-slate-400 rounded px-1 -ml-1 transition hover:opacity-90 w-full max-w-md placeholder:opacity-50"
              style={{ color: effectiveThemeColor }}
            />
          </div>

          {/* Standalone Button (visible in parallel mode: keeps this main block and removes companion) */}
          {isParallel && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onUpdateBlock(block.id, { sideMode: 'none', width: 100 })}
                className={`px-2 py-0.5 rounded text-[10px] font-sans transition flex items-center gap-1 active:scale-95 ${
                  darkMode
                    ? 'bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white'
                    : 'bg-black/5 hover:bg-black/10 text-slate-700 hover:text-slate-900'
                }`}
                title="Keep this image block as standalone and remove parallel companion"
              >
                <Maximize2 className="w-3 h-3 opacity-70" />
                <span>Standalone</span>
              </button>
            </div>
          )}
        </div>

        {/* Web URL Input Drawer */}
        {isEnteringUrl && (
          <div className="p-2 border-b border-white/10 bg-slate-950/80 flex items-center gap-2 text-xs">
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleApplyUrl()}
              placeholder="Paste image URL (https://...)"
              className="flex-1 bg-transparent px-2.5 py-1.5 rounded-lg border border-white/10 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
              autoFocus
            />
            <button
              type="button"
              onClick={handleApplyUrl}
              className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-600 text-slate-950 font-bold text-xs transition"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={() => setIsEnteringUrl(false)}
              className="p-1 rounded text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Image Content Body (Always-fit default with optional crop & fill framing) */}
        <div className="flex-1 flex flex-col justify-between overflow-hidden rounded-b-2xl relative">
          {validMainImageUrl ? (
            <div className="flex-1 flex flex-col justify-between w-full h-full relative">
              <div
                className={`relative group/img overflow-hidden w-full flex items-center justify-center ${
                  darkMode ? 'bg-slate-950/35' : 'bg-slate-100/60'
                } ${isResizing ? '' : 'transition-all'}`}
                style={
                  isImageFillMode || effectiveHeight != null
                    ? {
                        height: `${effectiveHeight ?? 340}px`,
                        maxHeight: `${effectiveHeight ?? 340}px`,
                        transition: isResizing ? 'none' : undefined,
                      }
                    : {
                        transition: isResizing ? 'none' : undefined,
                      }
                }
              >
                {imgLoadError ? (
                  <div className="flex flex-col items-center justify-center gap-2.5 p-6 text-center min-h-[200px]">
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
                      <AlertTriangle className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-amber-300">
                        Image source could not be loaded
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5 max-w-xs">
                        Upload a local image, paste with Ctrl+V, or enter a valid image URL.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-600 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Image</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEnteringUrl(true)}
                        className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 text-xs flex items-center gap-1.5 transition"
                      >
                        <LinkIcon className="w-3.5 h-3.5" />
                        <span>Replace URL</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <img
                    src={validMainImageUrl}
                    alt={block.caption || 'Inserted diagram'}
                    draggable={false}
                    className={`${
                      isImageFillMode
                        ? 'w-full h-full object-cover'
                        : effectiveHeight != null
                        ? 'w-full h-full object-contain'
                        : 'w-full h-auto max-h-[68vh] object-contain'
                    } select-none pointer-events-none transition-all duration-200`}
                    onError={() => {
                      setImgLoadError(true);
                    }}
                  />
                )}

                {/* Hover overlay quick buttons (Fit/Fill, Crop, Parallel Split, Trash) */}
                <div className="absolute top-2 right-2 flex items-center gap-0.5 opacity-90 md:opacity-0 md:group-hover/img:opacity-100 transition-opacity bg-slate-950/85 backdrop-blur-md p-1 rounded-lg border border-white/10 shadow-xl z-10">
                  {/* 1. Always-Fit / Fill Frame Toggle */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isImageFillMode || block.height != null) {
                        onUpdateBlock(block.id, { imageFitMode: 'fit', height: undefined });
                      } else {
                        onUpdateBlock(block.id, { imageFitMode: 'fill', height: 340 });
                      }
                    }}
                    className={`px-1.5 py-1 hover:text-cyan-400 rounded-md transition flex items-center gap-1 text-[10px] font-semibold cursor-pointer ${
                      !isImageFillMode && block.height == null
                        ? 'text-cyan-300 bg-cyan-500/15'
                        : 'text-slate-300 hover:bg-white/10'
                    }`}
                    title={
                      isImageFillMode || block.height != null
                        ? 'Snap to Natural Fit (full image visible)'
                        : 'Switch to Fill Frame'
                    }
                  >
                    <Maximize2 className="w-3 h-3" />
                    <span>{isImageFillMode || block.height != null ? 'Fit' : 'Fill'}</span>
                  </button>

                  {/* 2. Crop Tool */}
                  {!isReadMode && !imgLoadError && onOpenImageCrop && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenImageCrop(validMainImageUrl, (croppedUrl) =>
                          onUpdateBlock(block.id, {
                            imageUrl: croppedUrl,
                            imageFitMode: 'fit',
                            height: undefined,
                          })
                        )
                      }
                      className="px-1.5 py-1 hover:text-cyan-400 text-slate-300 hover:bg-white/10 rounded-md transition flex items-center gap-1 text-[10px] font-semibold cursor-pointer"
                      title="Crop & rotate image"
                    >
                      <Crop className="w-3 h-3" />
                      <span>Crop</span>
                    </button>
                  )}

                  {/* 3. Split / Parallel Toggle */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isParallel) {
                        onUpdateBlock(block.id, { sideMode: 'none', width: 100 });
                      } else {
                        onUpdateBlock(block.id, {
                          sideMode: 'left',
                          sideBlockType: block.sideBlockType || 'code',
                          width: 50,
                          height: block.height || 340,
                        });
                      }
                    }}
                    className={`p-1.5 rounded-md transition cursor-pointer ${
                      isParallel
                        ? 'bg-cyan-500/25 text-cyan-300 shadow-sm'
                        : 'text-slate-300 hover:text-cyan-400 hover:bg-white/10'
                    }`}
                    title={isParallel ? 'Turn off parallel mode (return to standalone)' : 'Turn on parallel mode'}
                  >
                    <Columns className="w-3.5 h-3.5" />
                  </button>

                  {/* 4. Remove image */}
                  <button
                    type="button"
                    onClick={() => onUpdateBlock(block.id, { imageUrl: '', height: undefined, imageFitMode: 'fit' })}
                    className="p-1.5 hover:text-red-400 text-slate-400 hover:bg-red-500/10 rounded-md transition cursor-pointer"
                    title="Remove image (return to dropzone)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Empty State / Dropzone with Ctrl+V Paste + Upload + URL */
            <div className="p-3">
              <div
                tabIndex={isReadMode ? undefined : 0}
                className="p-6 sm:p-8 rounded-xl border-2 border-dashed border-cyan-500/30 hover:border-cyan-500/60 focus:border-cyan-400 focus:outline-none transition-colors flex flex-col items-center justify-center gap-3 text-center bg-cyan-500/[0.03]"
                style={{
                  minHeight: `${Math.min(effectiveHeight ?? 220, 240)}px`,
                }}
              >
                <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
                  <ImageIcon className="w-8 h-8 stroke-[1.5]" />
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-semibold text-cyan-300">
                    Paste (Ctrl+V), upload, or link an image
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Supports clipboard screenshots, local files (PNG, JPG, SVG, WebP), or web URLs
                  </p>
                </div>

                <div className="flex items-center gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-600 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition shadow-sm"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Choose Image File</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEnteringUrl(true)}
                    className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 text-xs flex items-center gap-1.5 transition"
                  >
                    <LinkIcon className="w-3.5 h-3.5" />
                    <span>Paste URL</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Vertical Bottom Drag Resizer Handle */}
        <div
          onMouseDown={handleVerticalResizeMouseDown}
          className={`w-full h-3.5 cursor-row-resize flex items-center justify-center select-none group/rowresizer border-t border-white/5 ${
            isResizing ? 'bg-cyan-500/20' : 'hover:bg-cyan-500/15 transition-colors'
          }`}
          title="Drag up or down to resize vertically"
        >
          <div
            className={`rounded-full shadow-sm ${
              isResizing
                ? 'w-20 h-1.5 bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.7)]'
                : 'w-12 h-1 bg-cyan-400/40 group-hover/rowresizer:bg-cyan-400 group-hover/rowresizer:w-16 transition-all'
            }`}
          />
        </div>

        {/* Corner Diagonal Drag Resizer Handle */}
        <div
          onMouseDown={handleCornerResizeMouseDown}
          className={`absolute bottom-0 right-0 w-4 h-4 cursor-se-resize flex items-end justify-end p-0.5 z-20 select-none ${
            isResizing ? 'text-cyan-300 scale-125' : 'text-cyan-400/40 hover:text-cyan-300 transition-colors'
          }`}
          title="Drag diagonally to resize width and height simultaneously"
        >
          <svg className="w-2.5 h-2.5 fill-current" viewBox="0 0 16 16">
            <path d="M14 14H10V12H12V10H14V14ZM14 8H12V6H14V8ZM8 14H6V12H8V14Z" opacity="0.8" />
          </svg>
        </div>
      </div>
    );
  };

  // Render the parallel companion block with authentic native OneNote styling for each block type
  const renderParallelCompanionCard = () => {
    const companionType = block.sideBlockType || 'code';
    const companionMeta =
      PARALLEL_OPTIONS.find((opt) => opt.type === companionType) || PARALLEL_OPTIONS[0];

    // Card-wrapped styling applies ONLY to inherently card-based blocks (image, code, math).
    // Text, headings, checklists, callouts, and quotes render identically to native Aether-Note blocks.
    const containerStyleMap: Record<string, string> = {
      image: darkMode
        ? 'border-cyan-500/25 bg-slate-900/80 text-slate-100 shadow-xl shadow-cyan-950/20'
        : 'border-cyan-300 bg-white/95 text-slate-800 shadow-slate-300/40',
      code: darkMode
        ? 'border-slate-700/80 bg-[#141722] text-slate-100 shadow-xl shadow-black/40'
        : 'border-slate-300 bg-white text-slate-900 shadow-slate-200/50',
      math: darkMode
        ? 'border-violet-500/25 bg-[#141722] text-slate-100 shadow-xl shadow-black/40'
        : 'border-violet-200 bg-white text-slate-900 shadow-violet-100/50',
    };
    const containerClasses =
      containerStyleMap[companionType] ||
      (darkMode ? 'border-white/10 bg-slate-900/50' : 'border-slate-200 bg-white/90');

    // Legacy compatibility helper: merge any legacy sideTitle/sideCitation into plain content smoothly
    const resolvedSideHeadingText =
      block.sideTitle !== undefined && block.sideTitle.trim().length > 0
        ? block.sideContent && block.sideContent.trim() && block.sideContent.trim() !== block.sideTitle.trim()
          ? `${block.sideTitle} — ${block.sideContent}`
          : block.sideTitle
        : block.sideContent || '';

    const resolvedSideCalloutText =
      block.sideTitle !== undefined && block.sideTitle.trim().length > 0
        ? block.sideContent && block.sideContent.trim()
          ? `**${block.sideTitle}**\n${block.sideContent}`
          : block.sideTitle
        : block.sideContent || '';

    const resolvedSideQuoteText =
      block.sideCitation !== undefined && block.sideCitation.trim().length > 0
        ? block.sideContent && block.sideContent.trim()
          ? `${block.sideContent}\n— ${block.sideCitation}`
          : `— ${block.sideCitation}`
        : block.sideContent || '';

    // Focus helper for companion inputs after live prefix conversion or list item insertion
    const focusCompanionElSoon = (elId: string, caretPos?: number) => {
      const run = () => {
        const el = document.getElementById(elId) as HTMLInputElement | HTMLTextAreaElement | null;
        if (el) {
          el.focus();
          const pos = typeof caretPos === 'number' ? caretPos : el.value.length;
          try {
            el.setSelectionRange(pos, pos);
          } catch {
            // ignore
          }
        }
      };
      requestAnimationFrame(() => {
        run();
        setTimeout(run, 18);
      });
    };

    // Inline Markdown keyboard shortcuts (Ctrl/Cmd+B/I/E/Shift+X/Shift+H) for companion fields
    const handleCompanionShortcutKeyDown = (
      e: React.KeyboardEvent<HTMLTextAreaElement>,
      currentValue: string,
      applyValue: (nextVal: string) => void
    ): boolean => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || e.altKey) return false;
      const key = e.key.toLowerCase();
      let wrapStart = '';
      let wrapEnd = '';
      if (key === 'b' && !e.shiftKey) {
        wrapStart = '**';
        wrapEnd = '**';
      } else if (key === 'i' && !e.shiftKey) {
        wrapStart = '*';
        wrapEnd = '*';
      } else if (key === 'e' && !e.shiftKey) {
        wrapStart = '`';
        wrapEnd = '`';
      } else if (key === 'x' && e.shiftKey) {
        wrapStart = '~~';
        wrapEnd = '~~';
      } else if (key === 'h' && e.shiftKey) {
        wrapStart = '==';
        wrapEnd = '==';
      } else {
        return false;
      }

      const el = e.currentTarget;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      if (end <= start) return false;

      e.preventDefault();
      const selected = currentValue.slice(start, end);
      const nextVal = `${currentValue.slice(0, start)}${wrapStart}${selected}${wrapEnd}${currentValue.slice(end)}`;
      applyValue(nextVal);
      const newStart = start + wrapStart.length;
      const newEnd = end + wrapStart.length;
      requestAnimationFrame(() => {
        el.focus();
        try {
          el.setSelectionRange(newStart, newEnd);
        } catch {
          // ignore
        }
      });
      return true;
    };

    // To-Do items multi-line interactive checklist parser
    const todoRawLines = (block.sideContent || '')
      .split('\n')
      .filter((line, idx, arr) => line.trim().length > 0 || (idx === 0 && arr.length === 1));

    const todoItems = todoRawLines.length > 0
      ? todoRawLines.map((line) => {
          const isChecked = line.startsWith('[x] ') || line.startsWith('[X] ');
          const text = line.replace(/^\[[ xX]\]\s*/, '');
          return { checked: isChecked, text };
        })
      : [{ checked: !!block.sideChecked, text: '' }];

    const serializeTodoItems = (items: Array<{ checked: boolean; text: string }>) =>
      items.map((it) => `[${it.checked ? 'x' : ' '}] ${it.text}`).join('\n');

    const handleToggleTodoItem = (index: number) => {
      const updated = todoItems.map((item, i) =>
        i === index ? { ...item, checked: !item.checked } : item
      );
      onUpdateBlock(block.id, {
        sideContent: serializeTodoItems(updated),
        sideChecked: updated.some((it) => it.checked),
      });
    };

    const handleUpdateTodoText = (index: number, newText: string) => {
      const updated = todoItems.map((item, i) =>
        i === index ? { ...item, text: newText } : item
      );
      onUpdateBlock(block.id, { sideContent: serializeTodoItems(updated) });
    };

    const handleInsertTodoItemAt = (afterIndex: number) => {
      const updated = [...todoItems];
      updated.splice(afterIndex + 1, 0, { checked: false, text: '' });
      onUpdateBlock(block.id, { sideContent: serializeTodoItems(updated) });
      const nextIdx = afterIndex + 1;
      setEditingField(`side:todo:${nextIdx}`);
      focusCompanionElSoon(`side-todo-input-${block.id}-${nextIdx}`, 0);
    };

    const handleDeleteTodoItem = (index: number) => {
      if (todoItems.length <= 1) {
        onUpdateBlock(block.id, { sideBlockType: 'paragraph', sideContent: '', sideChecked: false });
        setEditingField('side:paragraph');
        focusCompanionElSoon(`side-para-input-${block.id}`, 0);
        return;
      }
      const updated = todoItems.filter((_, i) => i !== index);
      onUpdateBlock(block.id, { sideContent: serializeTodoItems(updated) });
      const prevIdx = Math.max(0, index - 1);
      setEditingField(`side:todo:${prevIdx}`);
      focusCompanionElSoon(`side-todo-input-${block.id}-${prevIdx}`);
    };

    // Split the companion block out of the parent block into its own native standalone child block below the parent
    const handleKeepCompanionStandalone = () => {
      const childId = `blk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const targetType: BlockType = block.sideBlockType || 'code';
      let childBlock: NoteBlock;

      if (targetType === 'image') {
        childBlock = {
          id: childId,
          type: 'image',
          content: '',
          imageUrl: block.sideImageUrl || '',
          caption: block.sideCaption || block.sideBlockName || '',
          width: 100,
          sideMode: 'none',
        };
      } else if (targetType === 'code') {
        childBlock = {
          id: childId,
          type: 'code',
          content: block.sideCodeContent ?? block.sideContent ?? '',
          language: block.sideCodeLanguage || 'python',
          width: 100,
          sideMode: 'none',
        };
      } else if (targetType === 'bullet') {
        const sourceBullets =
          block.sideBulletItems && block.sideBulletItems.length > 0
            ? block.sideBulletItems
            : (block.sideContent || '')
                .split('\n')
                .map((l, idx) => ({
                  id: `b-${Date.now()}-${idx}`,
                  text: l.replace(/^\s*[-•*]\s*/, ''),
                  indent: 0,
                }));
        const nativeBulletItems =
          sourceBullets.length > 0
            ? sourceBullets.map((it, idx) => ({
                id: `b-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
                text: it.text,
                indent: it.indent || 0,
              }))
            : [{ id: `b-${Date.now()}-0`, text: '', indent: 0 }];
        childBlock = {
          id: childId,
          type: 'bullet',
          content: nativeBulletItems.map((it) => it.text).join('\n'),
          bulletItems: nativeBulletItems,
          indent: nativeBulletItems[0]?.indent || 0,
          width: 100,
          sideMode: 'none',
        };
      } else if (targetType === 'todo') {
        const nativeTodoItems = todoItems.map((it, idx) => ({
          id: `t-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          text: it.text,
          checked: it.checked,
        }));
        childBlock = {
          id: childId,
          type: 'todo',
          content: nativeTodoItems.map((it) => `${it.checked ? '[x] ' : '[ ] '}${it.text}`).join('\n'),
          todoItems: nativeTodoItems,
          checked: nativeTodoItems.length > 0 && nativeTodoItems.every((it) => it.checked),
          width: 100,
          sideMode: 'none',
        };
      } else if (targetType === 'math') {
        childBlock = {
          id: childId,
          type: 'math',
          content: block.sideContent || '',
          ...(block.sideBlockName ? { sideBlockName: block.sideBlockName } : {}),
          width: 100,
          sideMode: 'none',
        };
      } else if (targetType === 'h1' || targetType === 'h2') {
        childBlock = {
          id: childId,
          type: targetType,
          content: resolvedSideHeadingText,
          width: 100,
          sideMode: 'none',
        };
      } else if (targetType === 'callout') {
        childBlock = {
          id: childId,
          type: 'callout',
          content: resolvedSideCalloutText,
          width: 100,
          sideMode: 'none',
        };
      } else if (targetType === 'quote') {
        childBlock = {
          id: childId,
          type: 'quote',
          content: resolvedSideQuoteText,
          width: 100,
          sideMode: 'none',
        };
      } else {
        childBlock = {
          id: childId,
          type: targetType,
          content: block.sideContent || '',
          width: 100,
          sideMode: 'none',
        };
      }

      const preserveParentLabel =
        block.type === 'table' || block.type === 'math' || block.type === 'diagram' || block.type === 'drawing';
      const parentPatch: Partial<NoteBlock> = {
        sideMode: 'none',
        width: 100,
        sideBlockType: undefined,
        sideContent: '',
        sideTitle: undefined,
        sideCitation: undefined,
        sideCodeContent: '',
        sideImageUrl: '',
        sideCaption: '',
        sideChecked: false,
        sideBulletItems: undefined,
        ...(preserveParentLabel ? {} : { sideBlockName: '' }),
      };

      if (onDetachCompanionBlock) {
        onDetachCompanionBlock(block.id, parentPatch, childBlock);
      } else {
        onUpdateBlock(block.id, parentPatch);
        onInsertBlocksAfter?.(block.id, [childBlock], false);
      }
    };

    // Shared top controls for companion blocks (Standalone button: splits companion out as its own native block below parent)
    const renderCompanionControls = (floating = false) => (
      <div
        className={`flex items-center gap-1.5 shrink-0 select-none ${
          floating
            ? 'absolute top-0 right-0 z-20 opacity-0 group-hover/companion:opacity-100 focus-within:opacity-100 transition-opacity'
            : ''
        }`}
      >
        <button
          type="button"
          onClick={handleKeepCompanionStandalone}
          className={`px-2 py-0.5 rounded-md text-[10px] font-sans transition flex items-center gap-1 active:scale-95 cursor-pointer ${
            floating
              ? darkMode
                ? 'bg-slate-900/90 hover:bg-slate-800 text-slate-300 hover:text-white border border-white/10 shadow-sm'
                : 'bg-white/95 hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200 shadow-sm'
              : darkMode
              ? 'bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white'
              : 'bg-black/5 hover:bg-black/10 text-slate-700 hover:text-slate-900'
          }`}
          title="Split out as a standalone block below the parent block"
        >
          <Maximize2 className="w-3 h-3 opacity-70" />
          <span>Standalone</span>
        </button>
      </div>
    );

    // -------------------------------------------------------------------------
    // NATIVE BORDERLESS / IDENTICAL COMPANION BLOCKS (paragraph, h1, h2, todo, callout, quote)
    // -------------------------------------------------------------------------
    if (companionType === 'paragraph') {
      const sideText = block.sideContent || '';
      const isEditingSidePara = editingField === 'side:paragraph';
      const sideRichInfo =
        !isEditingSidePara && sideText.trim()
          ? renderOneNoteRichText(sideText, darkMode)
          : { html: '', hasMath: false, hasFormatting: false };
      const showRendered =
        !isEditingSidePara &&
        Boolean(sideText.trim()) &&
        (sideRichInfo.hasFormatting || isHighlighterActive);

      return (
        <div className="relative group/companion w-full">
          {renderCompanionControls(true)}
          {showRendered ? (
            <div
              data-rich-block-id={`${block.id}-side`}
              className={`text-sm leading-relaxed select-text py-0.5 whitespace-pre-wrap break-words ${
                isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
              } ${blockFontClass} ${darkMode ? 'text-slate-300' : 'text-slate-800'}`}
              style={{ ...blockTextStyle, tabSize: 4 }}
              onMouseDown={(e) =>
                handleRichDivMouseDown(e, sideText, `side-para-input-${block.id}`)
              }
              onClick={(e) =>
                handleRichDivClick(
                  e,
                  () => setEditingField('side:paragraph'),
                  sideText,
                  `side-para-input-${block.id}`
                )
              }
              dangerouslySetInnerHTML={{ __html: sideRichInfo.html }}
              title={isHighlighterActive ? 'Drag across text to highlight' : 'Click to edit Markdown or text'}
            />
          ) : (
            <AutoExpandingTextarea
              id={`side-para-input-${block.id}`}
              darkMode={darkMode}
              liveMarkdown={true}
              value={sideText}
              autoFocus={isEditingSidePara}
              onFocus={() => setEditingField('side:paragraph')}
              onBlur={() => setEditingField((prev) => (prev === 'side:paragraph' ? null : prev))}
              onChange={(val) => {
                // Live Markdown block-prefix shortcuts inside split text blocks
                const headingMatch = val.match(/^(#{1,2}) ([\s\S]*)$/);
                if (headingMatch && !val.includes('\n')) {
                  const nextType = headingMatch[1].length === 1 ? 'h1' : 'h2';
                  setEditingField(`side:${nextType}`);
                  onUpdateBlock(block.id, {
                    sideBlockType: nextType,
                    sideContent: headingMatch[2],
                    sideTitle: undefined,
                  });
                  focusCompanionElSoon(`side-${nextType}-input-${block.id}`, headingMatch[2].length);
                  return;
                }
                const todoMatch = val.match(/^(?:\[\] |\[ \] |- \[ \] )([\s\S]*)$/);
                if (todoMatch && !val.includes('\n')) {
                  setEditingField('side:todo:0');
                  onUpdateBlock(block.id, {
                    sideBlockType: 'todo',
                    sideContent: `[ ] ${todoMatch[1]}`,
                    sideChecked: false,
                  });
                  focusCompanionElSoon(`side-todo-input-${block.id}-0`, todoMatch[1].length);
                  return;
                }
                const bulletMatch = val.match(/^(?:- |\* )([\s\S]*)$/);
                if (bulletMatch && !val.includes('\n')) {
                  const firstId = `sb-${Date.now()}-0`;
                  setEditingField(`side:bullet:${firstId}`);
                  onUpdateBlock(block.id, {
                    sideBlockType: 'bullet',
                    sideBulletItems: [{ id: firstId, text: bulletMatch[1], indent: 0 }],
                    sideContent: bulletMatch[1],
                  });
                  focusCompanionElSoon(`side-bullet-input-${block.id}-${firstId}`, bulletMatch[1].length);
                  return;
                }
                const calloutMatch = val.match(/^! ([\s\S]*)$/);
                if (calloutMatch && !val.includes('\n')) {
                  setEditingField('side:callout');
                  onUpdateBlock(block.id, {
                    sideBlockType: 'callout',
                    sideContent: calloutMatch[1],
                    sideTitle: undefined,
                  });
                  focusCompanionElSoon(`side-callout-input-${block.id}`, calloutMatch[1].length);
                  return;
                }
                const quoteMatch = val.match(/^> ([\s\S]*)$/);
                if (quoteMatch && !val.includes('\n')) {
                  setEditingField('side:quote');
                  onUpdateBlock(block.id, {
                    sideBlockType: 'quote',
                    sideContent: quoteMatch[1],
                    sideCitation: undefined,
                  });
                  focusCompanionElSoon(`side-quote-input-${block.id}`, quoteMatch[1].length);
                  return;
                }
                onUpdateBlock(block.id, { sideContent: val });
              }}
              onKeyDown={(e) => {
                if (
                  handleCompanionShortcutKeyDown(e, sideText, (nextVal) =>
                    onUpdateBlock(block.id, { sideContent: nextVal })
                  )
                ) {
                  return;
                }
                if (e.key === 'Enter' && e.shiftKey) {
                  e.preventDefault();
                  onInsertBlockAfter?.(block.id, 'paragraph');
                  return;
                }
                if (e.key === 'Tab') {
                  e.preventDefault();
                  const el = e.currentTarget;
                  const start = el.selectionStart ?? sideText.length;
                  const end = el.selectionEnd ?? start;
                  const lineStart = sideText.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
                  const currentLine = sideText.slice(lineStart, start);
                  const isInlineListLine = /^\s*(?:[-•*]|\d+\.)\s/.test(currentLine);

                  if (e.shiftKey) {
                    if (sideText.slice(lineStart, lineStart + 1) === '\t') {
                      const nextVal = sideText.slice(0, lineStart) + sideText.slice(lineStart + 1);
                      onUpdateBlock(block.id, { sideContent: nextVal });
                      const nextPos = Math.max(lineStart, start - 1);
                      requestAnimationFrame(() => el.setSelectionRange(nextPos, nextPos));
                    } else if (sideText.slice(lineStart, lineStart + 2) === '  ') {
                      const nextVal = sideText.slice(0, lineStart) + sideText.slice(lineStart + 2);
                      onUpdateBlock(block.id, { sideContent: nextVal });
                      const nextPos = Math.max(lineStart, start - 2);
                      requestAnimationFrame(() => el.setSelectionRange(nextPos, nextPos));
                    }
                    return;
                  }

                  if (isInlineListLine) {
                    const nextVal = sideText.slice(0, lineStart) + '  ' + sideText.slice(lineStart);
                    onUpdateBlock(block.id, { sideContent: nextVal });
                    const nextPos = start + 2;
                    requestAnimationFrame(() => el.setSelectionRange(nextPos, nextPos));
                    return;
                  }

                  const nextVal = sideText.slice(0, start) + '\t' + sideText.slice(end);
                  onUpdateBlock(block.id, { sideContent: nextVal });
                  const nextPos = start + 1;
                  requestAnimationFrame(() => el.setSelectionRange(nextPos, nextPos));
                  return;
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  const el = e.currentTarget;
                  const start = el.selectionStart ?? sideText.length;
                  const end = el.selectionEnd ?? start;
                  const lineStart = sideText.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
                  const lineBeforeCaret = sideText.slice(lineStart, start);
                  const bulletLineMatch = lineBeforeCaret.match(/^(\s*)([-•*])\s(.*)$/);
                  if (bulletLineMatch) {
                    e.preventDefault();
                    const [, indent, marker, rest] = bulletLineMatch;
                    if (rest.trim() === '') {
                      const nextVal = sideText.slice(0, lineStart) + sideText.slice(end);
                      onUpdateBlock(block.id, { sideContent: nextVal });
                      requestAnimationFrame(() => el.setSelectionRange(lineStart, lineStart));
                    } else {
                      const insert = `\n${indent}${marker} `;
                      const nextVal = sideText.slice(0, start) + insert + sideText.slice(end);
                      onUpdateBlock(block.id, { sideContent: nextVal });
                      const nextPos = start + insert.length;
                      requestAnimationFrame(() => el.setSelectionRange(nextPos, nextPos));
                    }
                    return;
                  }
                  const numLineMatch = lineBeforeCaret.match(/^(\s*)(\d+)\.\s(.*)$/);
                  if (numLineMatch) {
                    e.preventDefault();
                    const [, indent, numStr, rest] = numLineMatch;
                    if (rest.trim() === '') {
                      const nextVal = sideText.slice(0, lineStart) + sideText.slice(end);
                      onUpdateBlock(block.id, { sideContent: nextVal });
                      requestAnimationFrame(() => el.setSelectionRange(lineStart, lineStart));
                    } else {
                      const nextNum = parseInt(numStr, 10) + 1;
                      const insert = `\n${indent}${nextNum}. `;
                      const nextVal = sideText.slice(0, start) + insert + sideText.slice(end);
                      onUpdateBlock(block.id, { sideContent: nextVal });
                      const nextPos = start + insert.length;
                      requestAnimationFrame(() => el.setSelectionRange(nextPos, nextPos));
                    }
                    return;
                  }
                }
              }}
              placeholder="Write something, or type '# ', '- ', '1. ', '[ ] ', '**bold**', '$math$'..."
              style={{ ...blockTextStyle, tabSize: 4 }}
              className={`text-sm leading-relaxed py-0.5 placeholder:opacity-40 ${blockFontClass} ${
                darkMode
                  ? 'text-slate-300 placeholder:text-slate-500'
                  : 'text-slate-800 placeholder:text-slate-400'
              }`}
            />
          )}
        </div>
      );
    }

    if (companionType === 'h1' || companionType === 'h2') {
      const fieldKey = `side:${companionType}`;
      const isEditingHeading = editingField === fieldKey;
      const headingText = resolvedSideHeadingText;
      const headingRichInfo =
        !isEditingHeading && headingText.trim()
          ? renderOneNoteRichText(headingText, darkMode)
          : { html: '', hasMath: false, hasFormatting: false };
      const showRendered =
        !isEditingHeading &&
        Boolean(headingText.trim()) &&
        (headingRichInfo.hasFormatting || isHighlighterActive);
      const isH1 = companionType === 'h1';

      return (
        <div className="relative group/companion w-full">
          {renderCompanionControls(true)}
          {showRendered ? (
            <div
              data-rich-block-id={`${block.id}-side`}
              onMouseDown={(e) =>
                handleRichDivMouseDown(e, headingText, `side-${companionType}-input-${block.id}`)
              }
              onClick={(e) =>
                handleRichDivClick(
                  e,
                  () => setEditingField(fieldKey),
                  headingText,
                  `side-${companionType}-input-${block.id}`
                )
              }
              style={blockTextStyle}
              className={`w-full ${
                isH1 ? 'text-xl sm:text-2xl font-bold' : 'text-lg sm:text-xl font-semibold'
              } leading-snug whitespace-pre-wrap break-words select-text py-0.5 border-b border-transparent ${
                isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
              } ${blockFontClass} ${
                darkMode ? (isH1 ? 'text-slate-100' : 'text-slate-200') : 'text-slate-900'
              }`}
              dangerouslySetInnerHTML={{ __html: headingRichInfo.html }}
            />
          ) : (
            <AutoExpandingTextarea
              id={`side-${companionType}-input-${block.id}`}
              darkMode={darkMode}
              liveMarkdown={true}
              autoFocus={isEditingHeading}
              value={headingText}
              onFocus={() => setEditingField(fieldKey)}
              onBlur={() => setEditingField((prev) => (prev === fieldKey ? null : prev))}
              onChange={(val) =>
                onUpdateBlock(block.id, {
                  sideContent: val.replace(/\r?\n/g, ' '),
                  sideTitle: undefined,
                })
              }
              onKeyDown={(e) => {
                if (
                  handleCompanionShortcutKeyDown(e, headingText, (nextVal) =>
                    onUpdateBlock(block.id, { sideContent: nextVal, sideTitle: undefined })
                  )
                ) {
                  return;
                }
                if (e.key === 'Enter' && e.shiftKey) {
                  e.preventDefault();
                  onInsertBlockAfter?.(block.id, 'paragraph');
                  return;
                }
                if (e.key === 'Backspace' && headingText === '') {
                  e.preventDefault();
                  onUpdateBlock(block.id, { sideBlockType: 'paragraph', sideContent: '', sideTitle: undefined });
                  setEditingField('side:paragraph');
                  focusCompanionElSoon(`side-para-input-${block.id}`, 0);
                }
              }}
              placeholder={isH1 ? 'Heading 1...' : 'Sub-heading 2...'}
              style={blockTextStyle}
              className={`w-full ${
                isH1 ? 'text-xl sm:text-2xl font-bold' : 'text-lg sm:text-xl font-semibold'
              } leading-snug py-0.5 border-b border-transparent focus:border-amber-500 placeholder:opacity-40 ${blockFontClass} ${
                darkMode
                  ? `${isH1 ? 'text-slate-100' : 'text-slate-200'} placeholder:text-slate-500`
                  : 'text-slate-900 placeholder:text-slate-400'
              }`}
            />
          )}
        </div>
      );
    }

    if (companionType === 'bullet') {
      const sideBullets: Array<{ id: string; text: string; indent: number }> =
        block.sideBulletItems && block.sideBulletItems.length > 0
          ? block.sideBulletItems
          : (block.sideContent || '')
              .split('\n')
              .map((line, i) => ({
                id: `sb-${i}`,
                text: line.replace(/^\s*[-•*]\s*/, ''),
                indent: 0,
              }));
      const items =
        sideBullets.length > 0 ? sideBullets : [{ id: 'sb-0', text: '', indent: 0 }];

      const updateSideBullets = (
        newItems: Array<{ id: string; text: string; indent: number }>,
        focusId?: string,
        caretPos?: number
      ) => {
        onUpdateBlock(block.id, {
          sideBulletItems: newItems,
          sideContent: newItems.map((it) => it.text).join('\n'),
        });
        if (focusId) {
          setEditingField(`side:bullet:${focusId}`);
          focusCompanionElSoon(`side-bullet-input-${block.id}-${focusId}`, caretPos);
        }
      };

      return (
        <div className="relative group/companion w-full space-y-1">
          {renderCompanionControls(true)}
          {items.map((item, idx) => {
            const indentLevel = Math.min(3, Math.max(0, item.indent || 0));
            const bulletGlyph = indentLevel === 0 ? '•' : indentLevel === 1 ? '◦' : '▪';
            const fieldKey = `side:bullet:${item.id}`;
            const isEditingItem = editingField === fieldKey;
            const itemHasRich =
              !isEditingItem && Boolean(item.text.trim()) && hasRichFormatting(item.text);
            const showRendered =
              !isEditingItem &&
              Boolean(item.text.trim()) &&
              (itemHasRich || isHighlighterActive);

            return (
              <div
                key={item.id}
                className="flex items-start gap-2.5 w-full transition-all"
                style={{ paddingLeft: `${indentLevel * 20}px` }}
              >
                <span
                  className="font-bold select-none shrink-0 font-mono transition-transform mt-0.5"
                  style={{
                    color: effectiveThemeColor,
                    fontSize: indentLevel === 0 ? '14px' : indentLevel === 1 ? '12px' : '10px',
                    width: '14px',
                    textAlign: 'center',
                  }}
                >
                  {bulletGlyph}
                </span>
                {showRendered ? (
                  <div
                    data-rich-block-id={`${block.id}-side-bullet-${item.id}`}
                    onMouseDown={(e) =>
                      handleRichDivMouseDown(
                        e,
                        item.text,
                        `side-bullet-input-${block.id}-${item.id}`
                      )
                    }
                    onClick={(e) =>
                      handleRichDivClick(
                        e,
                        () => setEditingField(fieldKey),
                        item.text,
                        `side-bullet-input-${block.id}-${item.id}`
                      )
                    }
                    style={blockTextStyle}
                    className={`flex-1 text-sm leading-relaxed select-text break-words ${
                      isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
                    } ${blockFontClass} ${darkMode ? 'text-slate-200' : 'text-slate-900'}`}
                    dangerouslySetInnerHTML={{
                      __html: renderOneNoteRichText(item.text, darkMode).html,
                    }}
                  />
                ) : (
                  <AutoExpandingTextarea
                    id={`side-bullet-input-${block.id}-${item.id}`}
                    darkMode={darkMode}
                    liveMarkdown={true}
                    autoFocus={isEditingItem}
                    onFocus={() => setEditingField(fieldKey)}
                    onBlur={() => setEditingField((prev) => (prev === fieldKey ? null : prev))}
                    value={item.text}
                    onChange={(val) => {
                      const next = [...items];
                      next[idx] = { ...item, text: val };
                      updateSideBullets(next);
                    }}
                    onKeyDown={(e) => {
                      if (
                        handleCompanionShortcutKeyDown(e, item.text, (nextVal) => {
                          const next = [...items];
                          next[idx] = { ...item, text: nextVal };
                          updateSideBullets(next);
                        })
                      ) {
                        return;
                      }
                      if (e.key === 'Tab') {
                        e.preventDefault();
                        const next = [...items];
                        next[idx] = {
                          ...item,
                          indent: e.shiftKey
                            ? Math.max(0, indentLevel - 1)
                            : Math.min(3, indentLevel + 1),
                        };
                        updateSideBullets(next, item.id);
                        return;
                      }
                      if (e.key === 'Enter' && e.shiftKey) {
                        e.preventDefault();
                        onInsertBlockAfter?.(block.id, 'paragraph');
                        return;
                      }
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        if (item.text.trim() === '') {
                          if (indentLevel > 0) {
                            const next = [...items];
                            next[idx] = { ...item, indent: indentLevel - 1 };
                            updateSideBullets(next, item.id);
                          } else if (items.length > 1) {
                            const next = items.filter((_, i) => i !== idx);
                            updateSideBullets(next, items[Math.max(0, idx - 1)]?.id);
                          } else {
                            onUpdateBlock(block.id, {
                              sideBlockType: 'paragraph',
                              sideContent: '',
                              sideBulletItems: undefined,
                            });
                            setEditingField('side:paragraph');
                            focusCompanionElSoon(`side-para-input-${block.id}`, 0);
                          }
                          return;
                        }
                        const caret = e.currentTarget.selectionStart ?? item.text.length;
                        const before = item.text.slice(0, caret);
                        const after = item.text.slice(caret);
                        const newId = `sb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                        const next = [...items];
                        next[idx] = { ...item, text: before };
                        next.splice(idx + 1, 0, { id: newId, text: after, indent: indentLevel });
                        updateSideBullets(next, newId, 0);
                        return;
                      }
                      if (
                        (e.key === 'Backspace' || e.key === 'Delete') &&
                        (item.text === '' ||
                          (e.key === 'Backspace' &&
                            e.currentTarget.selectionStart === 0 &&
                            e.currentTarget.selectionEnd === 0))
                      ) {
                        if (item.text === '' && items.length > 1) {
                          e.preventDefault();
                          const next = items.filter((_, i) => i !== idx);
                          const prevItem = next[Math.max(0, idx - 1)];
                          updateSideBullets(next, prevItem?.id, prevItem?.text.length ?? 0);
                        } else if (e.key === 'Backspace' && indentLevel > 0) {
                          e.preventDefault();
                          const next = [...items];
                          next[idx] = { ...item, indent: indentLevel - 1 };
                          updateSideBullets(next, item.id, 0);
                        } else if (idx > 0 && item.text !== '') {
                          e.preventDefault();
                          const prevItem = items[idx - 1];
                          const joinPos = prevItem.text.length;
                          const next = items.filter((_, i) => i !== idx);
                          next[idx - 1] = { ...prevItem, text: prevItem.text + item.text };
                          updateSideBullets(next, prevItem.id, joinPos);
                        } else if (items.length === 1 && item.text === '') {
                          e.preventDefault();
                          onUpdateBlock(block.id, {
                            sideBlockType: 'paragraph',
                            sideContent: '',
                            sideBulletItems: undefined,
                          });
                          setEditingField('side:paragraph');
                          focusCompanionElSoon(`side-para-input-${block.id}`, 0);
                        }
                      }
                    }}
                    placeholder="Bullet item..."
                    style={blockTextStyle}
                    className={`flex-1 text-sm leading-relaxed ${blockFontClass} ${
                      darkMode
                        ? 'text-slate-200 placeholder:text-slate-500'
                        : 'text-slate-900 placeholder:text-slate-400'
                    }`}
                  />
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => {
              const newId = `sb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              const lastIndent = items[items.length - 1]?.indent || 0;
              updateSideBullets([...items, { id: newId, text: '', indent: lastIndent }], newId, 0);
            }}
            className={`opacity-0 group-hover/companion:opacity-100 focus:opacity-100 transition-opacity inline-flex items-center gap-1 pl-6 pt-0.5 text-[11px] font-medium cursor-pointer ${
              darkMode
                ? 'text-slate-500 hover:text-amber-400'
                : 'text-slate-400 hover:text-amber-600'
            }`}
          >
            <Plus className="w-3 h-3" />
            <span>Add bullet</span>
          </button>
        </div>
      );
    }

    if (companionType === 'todo') {
      return (
        <div className="relative group/companion w-full space-y-1">
          {renderCompanionControls(true)}
          {todoItems.map((item, idx) => {
            const fieldKey = `side:todo:${idx}`;
            const isEditingItem = editingField === fieldKey;
            const itemHasRich = !isEditingItem && Boolean(item.text.trim()) && hasRichFormatting(item.text);
            const showRendered =
              !isEditingItem &&
              Boolean(item.text.trim()) &&
              (itemHasRich || isHighlighterActive);

            return (
              <div key={idx} className="flex items-start gap-2.5 w-full">
                <button
                  type="button"
                  onClick={() => handleToggleTodoItem(idx)}
                  className="text-amber-500 shrink-0 mt-0.5 hover:opacity-80 transition cursor-pointer"
                >
                  {item.checked ? (
                    <CheckSquare className="w-4 h-4 fill-amber-500/20 text-amber-500" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400 hover:text-amber-400" />
                  )}
                </button>
                {showRendered ? (
                  <div
                    data-rich-block-id={`${block.id}-side-todo-${idx}`}
                    onMouseDown={(e) =>
                      handleRichDivMouseDown(e, item.text, `side-todo-input-${block.id}-${idx}`)
                    }
                    onClick={(e) =>
                      handleRichDivClick(
                        e,
                        () => setEditingField(fieldKey),
                        item.text,
                        `side-todo-input-${block.id}-${idx}`
                      )
                    }
                    style={blockTextStyle}
                    className={`flex-1 text-sm leading-relaxed select-text break-words ${
                      isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
                    } ${blockFontClass} ${
                      item.checked
                        ? darkMode
                          ? 'line-through text-slate-500'
                          : 'line-through text-slate-400'
                        : darkMode
                        ? 'text-slate-200'
                        : 'text-slate-900 font-medium'
                    }`}
                    dangerouslySetInnerHTML={{
                      __html: renderOneNoteRichText(item.text, darkMode).html,
                    }}
                  />
                ) : (
                  <AutoExpandingTextarea
                    id={`side-todo-input-${block.id}-${idx}`}
                    darkMode={darkMode}
                    liveMarkdown={true}
                    autoFocus={isEditingItem}
                    onFocus={() => setEditingField(fieldKey)}
                    onBlur={() => setEditingField((prev) => (prev === fieldKey ? null : prev))}
                    value={item.text}
                    onChange={(val) => handleUpdateTodoText(idx, val)}
                    onKeyDown={(e) => {
                      if (
                        handleCompanionShortcutKeyDown(e, item.text, (nextVal) =>
                          handleUpdateTodoText(idx, nextVal)
                        )
                      ) {
                        return;
                      }
                      if (e.key === 'Enter' && e.shiftKey) {
                        e.preventDefault();
                        onInsertBlockAfter?.(block.id, 'paragraph');
                        return;
                      }
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleInsertTodoItemAt(idx);
                        return;
                      }
                      if ((e.key === 'Backspace' || e.key === 'Delete') && item.text === '') {
                        e.preventDefault();
                        handleDeleteTodoItem(idx);
                      }
                    }}
                    placeholder="Action item..."
                    style={blockTextStyle}
                    className={`flex-1 text-sm leading-relaxed ${blockFontClass} ${
                      item.checked
                        ? darkMode
                          ? 'line-through text-slate-500'
                          : 'line-through text-slate-400'
                        : darkMode
                        ? 'text-slate-200 placeholder:text-slate-500'
                        : 'text-slate-900 font-medium placeholder:text-slate-400'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      );
    }

    if (companionType === 'callout') {
      const calloutText = resolvedSideCalloutText;
      const isEditingCallout = editingField === 'side:callout';
      const calloutRichInfo = calloutText.trim()
        ? renderOneNoteRichText(calloutText, darkMode)
        : { html: '', hasMath: false, hasFormatting: false };
      const showRendered =
        !isEditingCallout &&
        Boolean(calloutText.trim()) &&
        (calloutRichInfo.hasFormatting || isHighlighterActive);

      return (
        <div
          className={`p-3.5 rounded-xl border flex items-start gap-3 relative group/companion transition-all ${
            darkMode
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            {showRendered ? (
              <div
                data-rich-block-id={`${block.id}-side`}
                className={`text-xs sm:text-sm font-medium leading-relaxed select-text whitespace-pre-wrap break-words ${
                  isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
                } ${blockFontClass}`}
                style={blockTextStyle}
                onMouseDown={(e) =>
                  handleRichDivMouseDown(e, calloutText, `side-callout-input-${block.id}`)
                }
                onClick={(e) =>
                  handleRichDivClick(
                    e,
                    () => setEditingField('side:callout'),
                    calloutText,
                    `side-callout-input-${block.id}`
                  )
                }
                dangerouslySetInnerHTML={{ __html: calloutRichInfo.html }}
                title={isHighlighterActive ? 'Drag across text to highlight' : 'Click to edit text or formula'}
              />
            ) : (
              <AutoExpandingTextarea
                id={`side-callout-input-${block.id}`}
                darkMode={darkMode}
                liveMarkdown={true}
                value={calloutText}
                autoFocus={isEditingCallout}
                onFocus={() => setEditingField('side:callout')}
                onBlur={() => setEditingField((prev) => (prev === 'side:callout' ? null : prev))}
                onChange={(val) =>
                  onUpdateBlock(block.id, { sideContent: val, sideTitle: undefined })
                }
                onKeyDown={(e) => {
                  if (
                    handleCompanionShortcutKeyDown(e, calloutText, (nextVal) =>
                      onUpdateBlock(block.id, { sideContent: nextVal, sideTitle: undefined })
                    )
                  ) {
                    return;
                  }
                  if (e.key === 'Enter' && e.shiftKey) {
                    e.preventDefault();
                    onInsertBlockAfter?.(block.id, 'paragraph');
                    return;
                  }
                  if (e.key === 'Backspace' && calloutText === '') {
                    e.preventDefault();
                    onUpdateBlock(block.id, {
                      sideBlockType: 'paragraph',
                      sideContent: '',
                      sideTitle: undefined,
                    });
                    setEditingField('side:paragraph');
                    focusCompanionElSoon(`side-para-input-${block.id}`, 0);
                  }
                }}
                placeholder="Highlighted principle, mathematical formula, or conceptual note..."
                style={blockTextStyle}
                className={`text-xs sm:text-sm font-medium leading-relaxed placeholder:opacity-40 ${blockFontClass} ${
                  darkMode ? 'text-amber-200 placeholder:text-amber-200/40' : 'text-amber-950 placeholder:text-amber-950/40'
                }`}
              />
            )}
          </div>
          <div className="flex items-center gap-1 opacity-0 group-hover/companion:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
            {calloutRichInfo.hasFormatting && !isHighlighterActive && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isEditingCallout) {
                    setEditingField(null);
                  } else {
                    setEditingField('side:callout');
                    focusCompanionElSoon(`side-callout-input-${block.id}`);
                  }
                }}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider flex items-center gap-1 border transition shrink-0 select-none cursor-pointer ${
                  isEditingCallout
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                    : darkMode
                    ? 'bg-white/10 text-slate-300 border-white/10 hover:bg-white/20'
                    : 'bg-black/5 text-slate-700 border-black/10 hover:bg-black/10'
                }`}
                title={isEditingCallout ? 'Render formatted text' : 'Edit raw Markdown / LaTeX'}
              >
                {calloutRichInfo.hasMath ? (
                  <Sigma className="w-3 h-3 text-amber-400" />
                ) : (
                  <Pencil className="w-2.5 h-2.5 text-amber-400" />
                )}
                <span>{isEditingCallout ? 'Render' : 'Edit'}</span>
              </button>
            )}
            {renderCompanionControls(false)}
          </div>
        </div>
      );
    }

    if (companionType === 'quote') {
      const quoteText = resolvedSideQuoteText;
      const isEditingQuote = editingField === 'side:quote';
      const quoteRichInfo =
        !isEditingQuote && quoteText.trim()
          ? renderOneNoteRichText(quoteText, darkMode)
          : { html: '', hasMath: false, hasFormatting: false };
      const showRendered =
        !isEditingQuote &&
        Boolean(quoteText.trim()) &&
        (quoteRichInfo.hasFormatting || isHighlighterActive);

      return (
        <div
          className={`pl-4 border-l-2 border-amber-500 italic relative group/companion ${
            darkMode ? 'text-slate-300' : 'text-slate-800'
          }`}
        >
          {renderCompanionControls(true)}
          {showRendered ? (
            <div
              data-rich-block-id={`${block.id}-side`}
              className={`text-xs sm:text-sm leading-relaxed select-text py-0.5 whitespace-pre-wrap break-words ${
                isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
              } ${blockFontClass}`}
              style={blockTextStyle}
              onMouseDown={(e) =>
                handleRichDivMouseDown(e, quoteText, `side-quote-input-${block.id}`)
              }
              onClick={(e) =>
                handleRichDivClick(
                  e,
                  () => setEditingField('side:quote'),
                  quoteText,
                  `side-quote-input-${block.id}`
                )
              }
              dangerouslySetInnerHTML={{ __html: quoteRichInfo.html }}
              title={isHighlighterActive ? 'Drag across text to highlight' : 'Click to edit quote'}
            />
          ) : (
            <AutoExpandingTextarea
              id={`side-quote-input-${block.id}`}
              darkMode={darkMode}
              liveMarkdown={true}
              value={quoteText}
              autoFocus={isEditingQuote}
              onFocus={() => setEditingField('side:quote')}
              onBlur={() => setEditingField((prev) => (prev === 'side:quote' ? null : prev))}
              onChange={(val) =>
                onUpdateBlock(block.id, { sideContent: val, sideCitation: undefined })
              }
              onKeyDown={(e) => {
                if (
                  handleCompanionShortcutKeyDown(e, quoteText, (nextVal) =>
                    onUpdateBlock(block.id, { sideContent: nextVal, sideCitation: undefined })
                  )
                ) {
                  return;
                }
                if (e.key === 'Enter' && e.shiftKey) {
                  e.preventDefault();
                  onInsertBlockAfter?.(block.id, 'paragraph');
                }
              }}
              placeholder={companionMeta.placeholder || 'Insert notable quote or scholarly reference...'}
              style={blockTextStyle}
              className={`text-xs sm:text-sm leading-relaxed py-0.5 placeholder:opacity-40 ${blockFontClass} ${
                darkMode ? 'text-slate-300 placeholder:text-slate-500' : 'text-slate-800 placeholder:text-slate-400'
              }`}
            />
          )}
        </div>
      );
    }

    // -------------------------------------------------------------------------
    // CARD-WRAPPED COMPANION BLOCKS (code, image, math)
    // -------------------------------------------------------------------------
    return (
      <div
        className={`liquid-glass-tile rounded-2xl border flex flex-col h-full transition-all duration-150 overflow-hidden ${containerClasses}`}
        style={{
          minHeight: block.type === 'image' ? `${effectiveHeight}px` : '140px',
          transition: isResizing ? 'none' : undefined,
          willChange: isResizing ? 'height' : undefined,
        }}
      >
        {/* 1. CODE BLOCK COMPANION (OneNote Palette & VS Code Syntax Highlighting) */}
        {companionType === 'code' && (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            <CodeEditor
              value={block.sideCodeContent ?? block.sideContent ?? ''}
              onChange={(val) => onUpdateBlock(block.id, { sideCodeContent: val })}
              language={block.sideCodeLanguage || 'python'}
              onLanguageChange={(lang) => onUpdateBlock(block.id, { sideCodeLanguage: lang })}
              darkMode={darkMode}
              themeColor={effectiveThemeColor}
              headerActions={isReadMode ? undefined : renderCompanionControls()}
              isCompanion={true}
              readOnly={isReadMode}
              minHeight={200}
            />
          </div>
        )}

        {/* 2. IMAGE COMPANION (Parallel Dual-Image / Diagram Comparison) */}
        {companionType === 'image' && (
          <div className="flex-1 flex flex-col h-full overflow-hidden relative rounded-2xl">
            {/* Hidden File Input for Side Image Upload */}
            <input
              ref={sideFileInputRef}
              type="file"
              accept="image/*"
              onChange={handleSideFileUpload}
              className="hidden"
            />

            {/* Side Image Top Bar: Identical layout to main image tile with ImageIcon + editable title, and companion controls on the right */}
            <div
              className={`px-3.5 py-2 border-b rounded-t-2xl flex items-center justify-between gap-2 select-none relative z-30 transition-colors ${
                darkMode
                  ? 'bg-slate-950/60 border-cyan-500/20 text-slate-300'
                  : 'bg-cyan-50/70 border-cyan-200/60 text-slate-700'
              }`}
            >
              <div className="flex items-center gap-2 flex-1 min-w-0 font-mono">
                <ImageIcon className="w-3.5 h-3.5 shrink-0" style={{ color: effectiveThemeColor }} />
                <input
                  type="text"
                  value={block.sideCaption || block.sideBlockName || ''}
                  onChange={(e) =>
                    onUpdateBlock(block.id, {
                      sideCaption: e.target.value,
                      sideBlockName: e.target.value,
                    })
                  }
                  placeholder="Companion Image Title"
                  title="Click to edit block name"
                  className="font-mono font-semibold uppercase tracking-wider text-[11px] bg-transparent focus:outline-none focus:ring-1 focus:ring-slate-400 rounded px-1 -ml-1 transition hover:opacity-90 w-full max-w-md placeholder:opacity-50"
                  style={{ color: effectiveThemeColor }}
                />
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {renderCompanionControls()}
              </div>
            </div>

            {/* Inline URL Input Drawer */}
            {isEnteringSideUrl && (
              <div className="p-2 border-b border-white/10 bg-slate-950/80 flex items-center gap-2 text-xs">
                <input
                  type="text"
                  value={sideUrlInput}
                  onChange={(e) => setSideUrlInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleApplySideUrl()}
                  placeholder="Paste image URL (https://...)"
                  className="flex-1 bg-transparent px-2.5 py-1.5 rounded-lg border border-white/10 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleApplySideUrl}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-600 text-slate-950 font-bold text-xs transition"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={() => setIsEnteringSideUrl(false)}
                  className="p-1 rounded text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Side Image Content Body */}
            <div className="flex-1 flex flex-col justify-between overflow-hidden relative">
              {validSideImageUrl ? (
                <div className="flex-1 flex flex-col justify-between w-full h-full relative">
                  <div
                    className={`relative group/sideimg overflow-hidden w-full flex items-center justify-center ${
                      darkMode ? 'bg-slate-950/35' : 'bg-slate-100/60'
                    } ${isResizing ? '' : 'transition-all'}`}
                    style={{
                      height: `${effectiveHeight ?? 340}px`,
                      maxHeight: `${effectiveHeight ?? 340}px`,
                      transition: isResizing ? 'none' : undefined,
                    }}
                  >
                    {sideImgLoadError ? (
                      <div className="flex flex-col items-center justify-center gap-2.5 p-6 text-center">
                        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
                          <AlertTriangle className="w-6 h-6" />
                        </div>
                        <p className="text-xs font-semibold text-amber-300">
                          Image source could not be loaded
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => sideFileInputRef.current?.click()}
                            className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-600 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>Upload Image</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsEnteringSideUrl(true)}
                            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 text-xs flex items-center gap-1.5 transition"
                          >
                            <LinkIcon className="w-3.5 h-3.5" />
                            <span>Replace URL</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <img
                        src={validSideImageUrl}
                        alt={block.sideCaption || 'Parallel diagram'}
                        draggable={false}
                        className={`w-full h-full ${
                          isSideImageFillMode ? 'object-cover' : 'object-contain'
                        } select-none pointer-events-none transition-all duration-200`}
                        onError={() => {
                          setSideImgLoadError(true);
                        }}
                      />
                    )}

                    {/* Hover overlay quick buttons (Fit/Fill, Crop, Swap, Trash) */}
                    <div className="absolute top-2 right-2 flex items-center gap-0.5 opacity-90 md:opacity-0 md:group-hover/sideimg:opacity-100 transition-opacity bg-slate-950/85 backdrop-blur-md p-1 rounded-lg border border-white/10 shadow-xl z-10">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateBlock(block.id, {
                            sideImageFitMode: isSideImageFillMode ? 'fit' : 'fill',
                          })
                        }
                        className={`px-1.5 py-1 hover:text-cyan-400 rounded-md transition flex items-center gap-1 text-[10px] font-semibold cursor-pointer ${
                          !isSideImageFillMode
                            ? 'text-cyan-300 bg-cyan-500/15'
                            : 'text-slate-300 hover:bg-white/10'
                        }`}
                        title={isSideImageFillMode ? 'Fit full image' : 'Fill frame'}
                      >
                        <Maximize2 className="w-3 h-3" />
                        <span>{isSideImageFillMode ? 'Fit' : 'Fill'}</span>
                      </button>

                      {!isReadMode && !sideImgLoadError && onOpenImageCrop && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenImageCrop(validSideImageUrl, (croppedUrl) =>
                              onUpdateBlock(block.id, {
                                sideImageUrl: croppedUrl,
                                sideImageFitMode: 'fit',
                              })
                            )
                          }
                          className="px-1.5 py-1 hover:text-cyan-400 text-slate-300 hover:bg-white/10 rounded-md transition flex items-center gap-1 text-[10px] font-semibold cursor-pointer"
                          title="Crop companion image"
                        >
                          <Crop className="w-3 h-3" />
                          <span>Crop</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleSwapSides}
                        className={`p-1.5 hover:text-cyan-400 text-slate-300 hover:bg-white/10 rounded-md transition-colors ${
                          isSwapping ? (darkMode ? 'text-white bg-white/15' : 'text-slate-900 bg-black/10') : ''
                        }`}
                        title="Swap parallel column order"
                      >
                        <ArrowLeftRight
                          className={`w-3.5 h-3.5 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                            isSwapping ? 'rotate-180' : 'rotate-0'
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => onUpdateBlock(block.id, { sideImageUrl: '', sideImageFitMode: 'fit' })}
                        className="p-1.5 hover:text-red-400 text-slate-400 hover:bg-red-500/10 rounded-md transition"
                        title="Remove companion image (return to dropzone)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3">
                  <div
                    className="p-6 sm:p-8 rounded-xl border-2 border-dashed border-cyan-500/30 hover:border-cyan-500/60 transition-colors flex flex-col items-center justify-center gap-3 text-center bg-cyan-500/[0.03]"
                    style={{
                      minHeight: `${Math.min(effectiveHeight ?? 220, 240)}px`,
                    }}
                  >
                    <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
                      <ImageIcon className="w-8 h-8 stroke-[1.5]" />
                    </div>
                    <div>
                      <p className="text-xs sm:text-sm font-semibold text-cyan-300">
                        Select or upload an image diagram
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Supports local files (PNG, JPG, SVG, WebP) or web image URLs
                      </p>
                    </div>

                    <div className="flex items-center gap-2 mt-1">
                      <button
                        type="button"
                        onClick={() => sideFileInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-600 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition shadow-sm"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Choose Image File</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEnteringSideUrl(true)}
                        className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 text-xs flex items-center gap-1.5 transition"
                      >
                        <LinkIcon className="w-3.5 h-3.5" />
                        <span>Paste URL</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. MATH EQUATION COMPANION (Parallel Math with Diagram / Image) */}
        {companionType === 'math' && (
          <div className="flex-1 flex flex-col p-4 sm:p-5 h-full">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 font-mono">
                <Sigma className="w-3.5 h-3.5 shrink-0" style={{ color: effectiveThemeColor }} />
                <input
                  type="text"
                  value={block.sideBlockName ?? 'Mathematical Formulation'}
                  onChange={(e) => onUpdateBlock(block.id, { sideBlockName: e.target.value })}
                  placeholder="Mathematical Formulation"
                  title="Click to edit block name"
                  className="font-mono font-semibold uppercase tracking-wider text-[11px] bg-transparent focus:outline-none focus:ring-1 focus:ring-slate-400 rounded px-1 -ml-1 transition hover:opacity-90 truncate max-w-[180px] sm:max-w-[240px]"
                  style={{ color: effectiveThemeColor }}
                />
              </div>
              {renderCompanionControls()}
            </div>

            <div className={`p-4 rounded-xl flex items-center justify-center overflow-x-auto my-auto select-text ${
              darkMode ? 'bg-slate-950/40 text-slate-100' : 'bg-slate-50 text-slate-900'
            }`}>
              <div
                className="text-base sm:text-lg"
                dangerouslySetInnerHTML={{
                  __html: renderKatex(
                    normalizeMathExpression(
                      block.sideContent || '\\operatorname{Attention}(Q, K, V) = \\operatorname{Softmax}\\left(\\frac{Q K^T}{\\sqrt{d_k}}\\right) V'
                    ),
                    true
                  ),
                }}
              />
            </div>

            <div className="mt-3 pt-2.5 border-t border-inherit flex items-center gap-2">
              <span className="font-mono text-[10px] opacity-50 uppercase tracking-wider shrink-0 select-none">
                LaTeX:
              </span>
              <input
                type="text"
                value={block.sideContent || ''}
                onChange={(e) => onUpdateBlock(block.id, { sideContent: e.target.value })}
                placeholder="Formula LaTeX (e.g. Attention(Q, K, V) = Softmax...)"
                className={`flex-1 bg-transparent font-mono text-xs focus:outline-none focus:ring-1 focus:ring-violet-400 rounded px-1.5 py-0.5 ${
                  darkMode ? 'text-violet-300 placeholder:text-slate-600' : 'text-violet-900 placeholder:text-slate-400'
                }`}
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  const reportInputSelection = (
    el: HTMLInputElement | HTMLTextAreaElement,
    itemKind?: 'bullet' | 'numbered' | 'todo',
    itemId?: string
  ) => {
    if (!onTextSelect || isHighlighterActive) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    if (end > start) {
      const selected = el.value.slice(start, end);
      if (selected.trim().length > 0) {
        const rect = el.getBoundingClientRect();
        onTextSelect({
          blockId: block.id,
          itemKind,
          itemId,
          mode: 'input',
          start,
          end,
          text: selected,
          rect: { top: rect.top, left: rect.left, width: rect.width },
        });
        return;
      }
    }
    onTextSelect(null);
  };

  const handleInlineShortcutKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    itemKind?: 'bullet' | 'numbered' | 'todo',
    itemId?: string
  ): boolean => {
    const mod = e.metaKey || e.ctrlKey;
    if (!mod || e.altKey || !onApplyInlineShortcut) return false;
    const key = e.key.toLowerCase();
    let action: InlineFormatAction | null = null;
    if (key === 'b' && !e.shiftKey) action = { type: 'bold' };
    else if (key === 'i' && !e.shiftKey) action = { type: 'italic' };
    else if (key === 'e' && !e.shiftKey) action = { type: 'code' };
    else if (key === 'x' && e.shiftKey) action = { type: 'strike' };
    else if (key === 'h' && e.shiftKey) action = { type: 'highlight', value: highlighterColor };
    if (!action) return false;

    const el = e.currentTarget;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    if (end <= start) return false;

    e.preventDefault();
    const res = onApplyInlineShortcut(block.id, action, start, end, itemKind, itemId);
    if (res) {
      requestAnimationFrame(() => {
        try {
          el.focus({ preventScroll: true });
          el.setSelectionRange(res.nextStart, res.nextEnd);
        } catch {
          try {
            el.focus();
            el.setSelectionRange(res.nextStart, res.nextEnd);
          } catch {
            // ignore
          }
        }
      });
    }
    return true;
  };

  const richMouseDownCaretRef = useRef<{
    targetId: string;
    rawOffset: number;
    ts: number;
  } | null>(null);

  const handleRichDivMouseDown = (
    e: React.MouseEvent,
    rawText: string,
    targetInputId: string
  ) => {
    if (isReadMode || e.button !== 0 || isHighlighterActive) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest?.('a[data-onenote-link="true"]')) return;
    const rootEl = e.currentTarget as HTMLElement;
    // Capture the exact clicked character offset on mousedown BEFORE any previously focused block
    // blurs and shifts vertical layout between mousedown and click.
    const plainOffset = getCaretPlainOffsetFromClick(rootEl, e.clientX, e.clientY);
    if (plainOffset !== null) {
      richMouseDownCaretRef.current = {
        targetId: targetInputId,
        rawOffset: mapPlainOffsetToRaw(rawText, plainOffset),
        ts: Date.now(),
      };
    } else {
      richMouseDownCaretRef.current = null;
    }
  };

  const handleRichDivClick = (
    e: React.MouseEvent,
    onEnterEdit: () => void,
    rawText?: string,
    targetInputId?: string
  ) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest?.('a[data-onenote-link="true"]')) {
      e.stopPropagation();
      return;
    }
    if (isReadMode || isHighlighterActive) {
      return;
    }
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
      richMouseDownCaretRef.current = null;
      return;
    }

    let desiredRawOffset: number | null = null;
    const captured = richMouseDownCaretRef.current;
    richMouseDownCaretRef.current = null;
    if (
      captured &&
      targetInputId &&
      captured.targetId === targetInputId &&
      Date.now() - captured.ts < 1500
    ) {
      desiredRawOffset = captured.rawOffset;
    } else {
      const rootEl = e.currentTarget as HTMLElement;
      const plainOffset = getCaretPlainOffsetFromClick(rootEl, e.clientX, e.clientY);
      if (plainOffset !== null && typeof rawText === 'string') {
        desiredRawOffset = mapPlainOffsetToRaw(rawText, plainOffset);
      }
    }

    if (desiredRawOffset !== null && targetInputId) {
      schedulePendingCaret(targetInputId, desiredRawOffset);
    }

    onTextSelect?.(null);
    onEnterEdit();

    // Fallback in case the target input was already mounted or mounts on a subsequent frame
    if (desiredRawOffset !== null) {
      const fallbackOffset = desiredRawOffset;
      const applyCaretFallback = (retriesLeft: number) => {
        if (targetInputId && !pendingCaretByElementId.has(targetInputId)) {
          return;
        }
        const el = (targetInputId
          ? document.getElementById(targetInputId)
          : document.activeElement) as HTMLInputElement | HTMLTextAreaElement | null;
        if (el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
          if (targetInputId) pendingCaretByElementId.delete(targetInputId);
          try {
            el.focus({ preventScroll: true });
            const clamped = Math.max(0, Math.min(fallbackOffset, el.value.length));
            el.setSelectionRange(clamped, clamped);
          } catch {
            // ignore
          }
          return;
        }
        if (retriesLeft > 0) {
          requestAnimationFrame(() => applyCaretFallback(retriesLeft - 1));
        }
      };
      requestAnimationFrame(() => applyCaretFallback(3));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (
      (e.currentTarget instanceof HTMLInputElement || e.currentTarget instanceof HTMLTextAreaElement) &&
      handleInlineShortcutKeyDown(e as React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>)
    ) {
      return;
    }
    // 0. Shift+Enter: create a new text block beneath and immediately focus it
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      onInsertBlockAfter?.(block.id, 'paragraph');
      return;
    }

    // 1. Enter key: heading blocks jump to a new paragraph; list blocks add next item; populated paragraph blocks continue inline bullets (- / * / •) & numbered lists!
    if (e.key === 'Enter' && !e.shiftKey) {
      if (block.type === 'h1' || block.type === 'h2' || block.type === 'h3' || block.type === 'h4') {
        e.preventDefault();
        onInsertBlockAfter?.(block.id, 'paragraph');
        return;
      }
      if (block.type === 'todo') {
        e.preventDefault();
        onInsertBlockAfter?.(block.id, 'todo');
        return;
      }
      if (block.type === 'bullet') {
        e.preventDefault();
        onInsertBlockAfter?.(block.id, 'bullet');
        return;
      }
      if (block.type === 'numbered') {
        e.preventDefault();
        onInsertBlockAfter?.(block.id, 'numbered');
        return;
      }
      if (block.type === 'paragraph' && e.currentTarget instanceof HTMLTextAreaElement) {
        const target = e.currentTarget;
        const start = target.selectionStart ?? 0;
        const end = target.selectionEnd ?? 0;
        if (start === end) {
          const val = target.value;
          const lineStart = val.lastIndexOf('\n', start - 1) + 1;
          const nextNl = val.indexOf('\n', start);
          const lineEnd = nextNl === -1 ? val.length : nextNl;
          const currentLine = val.slice(lineStart, lineEnd);
          const beforeCaret = val.slice(lineStart, start);

          // Typing *** (or --- / ___) and pressing Enter converts into a non-editable divider block + fresh paragraph below
          if (/^\s*(?:\*{3,}|-{3,}|_{3,})\s*$/.test(currentLine)) {
            e.preventDefault();
            const beforeText = val.slice(0, lineStart).replace(/\n$/, '');
            const afterText = val.slice(lineEnd).replace(/^\n/, '');
            if (!beforeText.trim() && !afterText.trim()) {
              onUpdateBlock(block.id, { type: 'divider', content: '' });
              onInsertBlockAfter?.(block.id, 'paragraph');
            } else if (onInsertBlocksAfter) {
              const ts = Date.now();
              const replacementBlocks: NoteBlock[] = [];
              if (beforeText.trim()) {
                replacementBlocks.push({ id: `b-${ts}-pre`, type: 'paragraph', content: beforeText });
              }
              replacementBlocks.push({ id: `b-${ts}-div`, type: 'divider', content: '' });
              replacementBlocks.push({ id: `b-${ts}-post`, type: 'paragraph', content: afterText });
              onInsertBlocksAfter(block.id, replacementBlocks, true);
            } else {
              onUpdateBlock(block.id, { type: 'divider', content: '' });
              onInsertBlockAfter?.(block.id, 'paragraph');
            }
            return;
          }

          const bulletLineMatch = beforeCaret.match(/^([ \t]*)([-*•]) ([\s\S]*)$/);
          if (bulletLineMatch) {
            e.preventDefault();
            const indent = bulletLineMatch[1];
            const sym = bulletLineMatch[2];
            const fullAfterPrefix = currentLine.slice(indent.length + 2);
            if (fullAfterPrefix.trim() === '') {
              // Empty bullet line: outdent if nested, else clear the bullet prefix to return to plain text
              if (indent.length > 0) {
                const trimLen = indent.endsWith('\t') ? 1 : Math.min(2, indent.length);
                const nextVal = val.slice(0, lineStart) + val.slice(lineStart + trimLen);
                onUpdateContent(block.id, nextVal);
                const nextPos = Math.max(lineStart, start - trimLen);
                requestAnimationFrame(() => target.setSelectionRange(nextPos, nextPos));
              } else {
                const nextVal = val.slice(0, lineStart) + val.slice(lineEnd);
                onUpdateContent(block.id, nextVal);
                requestAnimationFrame(() => target.setSelectionRange(lineStart, lineStart));
              }
            } else {
              const insertion = `\n${indent}${sym} `;
              const ok =
                typeof document.execCommand === 'function' &&
                document.execCommand('insertText', false, insertion);
              if (!ok) {
                const nextVal = val.slice(0, start) + insertion + val.slice(end);
                onUpdateContent(block.id, nextVal);
                const nextPos = start + insertion.length;
                requestAnimationFrame(() => target.setSelectionRange(nextPos, nextPos));
              }
            }
            return;
          }

          const numLineMatch = beforeCaret.match(/^([ \t]*)(\d+)([\.\)]) ([\s\S]*)$/);
          if (numLineMatch) {
            e.preventDefault();
            const indent = numLineMatch[1];
            const num = parseInt(numLineMatch[2], 10);
            const punct = numLineMatch[3];
            const prefixLen = indent.length + numLineMatch[2].length + 2;
            const fullAfterPrefix = currentLine.slice(prefixLen);
            if (fullAfterPrefix.trim() === '') {
              const nextVal = val.slice(0, lineStart) + val.slice(lineEnd);
              onUpdateContent(block.id, nextVal);
              requestAnimationFrame(() => target.setSelectionRange(lineStart, lineStart));
            } else {
              const insertion = `\n${indent}${num + 1}${punct} `;
              const ok =
                typeof document.execCommand === 'function' &&
                document.execCommand('insertText', false, insertion);
              if (!ok) {
                const nextVal = val.slice(0, start) + insertion + val.slice(end);
                onUpdateContent(block.id, nextVal);
                const nextPos = start + insertion.length;
                requestAnimationFrame(() => target.setSelectionRange(nextPos, nextPos));
              }
            }
            return;
          }
        }
      }
    }

    // 2. Tab key: List blocks use hierarchy indent; inline bullets inside text blocks nest cleanly; plain text inserts an undoable inline tab
    if (e.key === 'Tab') {
      e.preventDefault();
      if (block.type === 'bullet' || block.type === 'numbered' || block.type === 'todo') {
        if (e.shiftKey) {
          const newIndent = Math.max(0, (block.indent || 0) - 1);
          onUpdateBlock(block.id, { indent: newIndent });
        } else {
          const newIndent = Math.min(4, (block.indent || 0) + 1);
          onUpdateBlock(block.id, { indent: newIndent });
        }
        return;
      }

      const target = e.currentTarget as HTMLTextAreaElement | HTMLInputElement;
      if (typeof target.selectionStart === 'number' && typeof target.selectionEnd === 'number') {
        const start = target.selectionStart;
        const end = target.selectionEnd;
        const val = target.value;
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const lineRest = val.slice(lineStart);
        const isInlineListLine = /^[ \t]*(?:[-*•]|\d+[\.\)]) /.test(lineRest);

        if (isInlineListLine) {
          if (e.shiftKey) {
            const removeLen = lineRest.startsWith('\t')
              ? 1
              : (lineRest.match(/^ {1,2}/)?.[0].length ?? 0);
            if (removeLen > 0) {
              const nextVal = val.slice(0, lineStart) + val.slice(lineStart + removeLen);
              onUpdateContent(block.id, nextVal);
              const nextStart = Math.max(lineStart, start - removeLen);
              const nextEnd = Math.max(lineStart, end - removeLen);
              requestAnimationFrame(() => target.setSelectionRange(nextStart, nextEnd));
            }
          } else {
            // Indent inline bullet/numbered line by 2 spaces (creates nested ◦ / ▪ sub-bullets)
            const existingIndentSpaces = (lineRest.match(/^[ \t]*/)?.[0] || '').replace(/\t/g, '  ').length;
            if (existingIndentSpaces < 6) {
              const nextVal = val.slice(0, lineStart) + '  ' + val.slice(lineStart);
              onUpdateContent(block.id, nextVal);
              requestAnimationFrame(() => target.setSelectionRange(start + 2, end + 2));
            }
          }
          return;
        }

        if (e.shiftKey) {
          // Outdent current line (remove 1 leading tab or up to 4 spaces) — natively undoable
          const removeLen = lineRest.startsWith('\t')
            ? 1
            : (lineRest.match(/^ {1,4}/)?.[0].length ?? 0);
          if (removeLen > 0) {
            target.setSelectionRange(lineStart, lineStart + removeLen);
            const ok =
              typeof document.execCommand === 'function' &&
              document.execCommand('delete', false);
            if (!ok) {
              const nextVal = val.slice(0, lineStart) + val.slice(lineStart + removeLen);
              onUpdateContent(block.id, nextVal);
            }
            const nextStart = Math.max(lineStart, start - removeLen);
            const nextEnd = Math.max(lineStart, end - removeLen);
            requestAnimationFrame(() => target.setSelectionRange(nextStart, nextEnd));
          }
        } else {
          // Insert a single inline tab at the cursor — natively undoable via Ctrl+Z & removable with Backspace
          const ok =
            typeof document.execCommand === 'function' &&
            document.execCommand('insertText', false, '\t');
          if (!ok) {
            const nextVal = val.slice(0, start) + '\t' + val.slice(end);
            onUpdateContent(block.id, nextVal);
            requestAnimationFrame(() => target.setSelectionRange(start + 1, start + 1));
          }
        }
      }
      return;
    }

    // 3. Backspace key at start of a bulleted heading with text removes the heading bullet
    if (
      e.key === 'Backspace' &&
      (block.type === 'h1' || block.type === 'h2' || block.type === 'h3' || block.type === 'h4') &&
      block.bulleted &&
      block.content.trim() !== ''
    ) {
      const target = e.currentTarget as HTMLInputElement | HTMLTextAreaElement;
      if (target.selectionStart === 0 && target.selectionEnd === 0) {
        e.preventDefault();
        onUpdateBlock(block.id, { bulleted: false });
        return;
      }
    }

    // 4. Backspace or Delete on an empty block removes the block and returns focus to the last block
    if ((e.key === 'Backspace' || e.key === 'Delete') && !isReadMode && block.content === '') {
      e.preventDefault();
      onDelete(block.id, { focusPrevious: true });
      return;
    }
  };

  const handleHeadingContentChange = (val: string) => {
    const cleanVal = val.replace(/\r?\n/g, ' ');
    if (!block.bulleted && /^[-•*]\s+/.test(cleanVal)) {
      const stripped = cleanVal.replace(/^[-•*]\s+/, '');
      onUpdateBlock(block.id, { bulleted: true, content: stripped });
      requestAnimationFrame(() => {
        const el = document.getElementById(`heading-input-${block.id}`) as
          | HTMLInputElement
          | HTMLTextAreaElement
          | null;
        if (el) {
          try {
            el.focus({ preventScroll: true });
            el.setSelectionRange(0, 0);
          } catch {
            try {
              el.focus();
              el.setSelectionRange(0, 0);
            } catch {
              // ignore
            }
          }
        }
      });
      return;
    }
    onUpdateContent(block.id, cleanVal);
  };

  const hasExplicitBlockFont = Boolean(block.fontFamily && block.fontFamily !== 'default');
  const effectiveFontId = hasExplicitBlockFont
    ? block.fontFamily!
    : pageFontFamily || 'default';
  const resolvedFontCss = resolveOneNoteFontCss(effectiveFontId, customFonts);
  const blockFontCaps = useMemo(
    () => getOneNoteFontCapabilities(effectiveFontId, customFonts),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveFontId, customFonts, fontCapsVersion]
  );

  const blockFontClass =
    effectiveFontId === 'mono'
      ? 'font-mono'
      : effectiveFontId === 'serif'
      ? 'font-serif'
      : effectiveFontId === 'display'
      ? 'font-sans tracking-tight'
      : '';

  const blockTextStyle: React.CSSProperties | undefined =
    block.textColor ||
    resolvedFontCss ||
    typeof block.letterSpacingEm === 'number' ||
    typeof block.wordSpacingEm === 'number'
      ? {
          ...(block.textColor ? { color: ensureReadableTextColor(block.textColor, darkMode) } : {}),
          ...(resolvedFontCss ? { fontFamily: resolvedFontCss } : {}),
          ...(typeof block.letterSpacingEm === 'number'
            ? { letterSpacing: `${block.letterSpacingEm}em` }
            : {}),
          ...(typeof block.wordSpacingEm === 'number'
            ? { wordSpacing: `${block.wordSpacingEm}em` }
            : {}),
        }
      : undefined;

  const pageNativeScale = isOneNoteFontNativeSizeCssActive(
    pageFontFamily || 'default',
    customFonts
  )
    ? 1
    : resolveOneNoteFontNativeScale(pageFontFamily || 'default', customFonts);
  const blockNativeScale = isOneNoteFontNativeSizeCssActive(effectiveFontId, customFonts)
    ? 1
    : resolveOneNoteFontNativeScale(effectiveFontId, customFonts);
  const hasExplicitBlockScale =
    typeof block.fontSizeScale === 'number' && Math.abs(block.fontSizeScale - 1) > 0.001;
  const effectiveBlockScale =
    (hasExplicitBlockScale ? block.fontSizeScale! : pageFontSizeScale) * blockNativeScale;
  const hasBlockScale =
    hasExplicitBlockScale ||
    (hasExplicitBlockFont && Math.abs(blockNativeScale - pageNativeScale) > 0.001);

  const handleDiagramChange = useCallback(
    (nextDiagram: DiagramData) => onUpdateBlock(block.id, { diagramData: nextDiagram }),
    [block.id, onUpdateBlock]
  );

  const handleDrawingChange = useCallback(
    (nextDrawing: DrawingData) => onUpdateBlock(block.id, { drawingData: nextDrawing }),
    [block.id, onUpdateBlock]
  );

  // Mobile press-and-hold ("holded") reveal for compact block controls (< 768px)
  const mobileHoldTimerRef = useRef<number | null>(null);
  const mobileHoldOriginRef = useRef<{ x: number; y: number } | null>(null);
  const mobileHoldTriggeredAtRef = useRef<number>(0);

  const clearMobileHoldTimer = useCallback(() => {
    if (mobileHoldTimerRef.current !== null) {
      window.clearTimeout(mobileHoldTimerRef.current);
      mobileHoldTimerRef.current = null;
    }
    mobileHoldOriginRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      if (mobileHoldTimerRef.current !== null) {
        window.clearTimeout(mobileHoldTimerRef.current);
        mobileHoldTimerRef.current = null;
      }
    };
  }, []);

  const handleMobileBlockPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isReadMode || isDragging || !onActivateMobileHold) return;
      const isNarrowViewport = typeof window !== 'undefined' && window.innerWidth < 768;
      if (e.pointerType === 'mouse' && (!isNarrowViewport || e.button !== 0)) return;
      if (!isNarrowViewport && e.pointerType === 'mouse') return;

      const target = e.target as HTMLElement | null;
      if (
        target?.closest?.(
          '[data-mobile-block-controls], [data-select-checkbox], [data-select-drag-handle], [data-split-menu-trigger], [data-diagram-block], [data-drawing-block]'
        )
      ) {
        return;
      }

      clearMobileHoldTimer();
      mobileHoldOriginRef.current = { x: e.clientX, y: e.clientY };
      mobileHoldTimerRef.current = window.setTimeout(() => {
        mobileHoldTimerRef.current = null;
        mobileHoldOriginRef.current = null;
        mobileHoldTriggeredAtRef.current = Date.now();
        onActivateMobileHold(block.id);
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(12);
          }
        } catch {
          // ignore vibration errors
        }
      }, 360);
    },
    [block.id, clearMobileHoldTimer, isDragging, isReadMode, onActivateMobileHold]
  );

  const handleMobileBlockPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const origin = mobileHoldOriginRef.current;
      if (!origin || mobileHoldTimerRef.current === null) return;
      const dx = e.clientX - origin.x;
      const dy = e.clientY - origin.y;
      if (dx * dx + dy * dy > 100) {
        clearMobileHoldTimer();
      }
    },
    [clearMobileHoldTimer]
  );

  const shouldShowMobileControls =
    !isReadMode &&
    (isMobileHoldControlsVisible || isSelectMode || isVisuallyDragged || isParallelMenuOpen);

  return (
    <motion.div
      ref={forwardedRef}
      id={block.id}
      data-block-id={block.id}
      data-onenote-synth-bold={blockFontCaps.needsSynthBold ? 'true' : undefined}
      data-onenote-synth-italic={blockFontCaps.needsSynthItalic ? 'true' : undefined}
      onContextMenu={
        isReadMode || block.type === 'diagram' || block.type === 'drawing'
          ? undefined
          : (e) => {
              if (
                typeof window !== 'undefined' &&
                window.innerWidth < 768 &&
                Date.now() - mobileHoldTriggeredAtRef.current < 1000
              ) {
                e.preventDefault();
                e.stopPropagation();
                return;
              }
              onContextMenu?.(e, block);
            }
      }
      className={`relative flex flex-col ${
        isDragging
          ? 'z-50'
          : isGroupFollower || isSettlingDrop
          ? 'z-40'
          : canVirtualizeOffscreen
          ? 'perf-virtual-block-offscreen'
          : 'perf-virtual-block'
      }${hasBlockScale ? ' onenote-scaled-canvas' : ''}${
        isSearchHit ? ' onenote-search-hit-active' : ''
      }`}
      style={{
        y: itemY,
        willChange: isElevatedMotion ? 'transform' : undefined,
        ...(hasBlockScale
          ? ({ '--onenote-font-scale': String(effectiveBlockScale) } as React.CSSProperties)
          : {}),
      }}
    >
      <motion.div
        onPointerDown={handleMobileBlockPointerDown}
        onPointerMove={handleMobileBlockPointerMove}
        onPointerUp={clearMobileHoldTimer}
        onPointerCancel={clearMobileHoldTimer}
        initial={
          isNewlyAdded &&
          !isWorkspaceEntering &&
          !document.documentElement.hasAttribute('data-low-end-mode')
            ? { opacity: 0, y: 8, scale: 0.985 }
            : isNewlyAdded && !isWorkspaceEntering
            ? { opacity: 0 }
            : false
        }
        animate={
          isNewlyAdded &&
          !isWorkspaceEntering &&
          !document.documentElement.hasAttribute('data-low-end-mode')
            ? { opacity: 1, y: 0, scale: 1, transitionEnd: { transform: 'none' } }
            : isNewlyAdded && !isWorkspaceEntering
            ? { opacity: 1 }
            : undefined
        }
        transition={{
          duration: isNewlyAdded && !isWorkspaceEntering ? 0.21 : 0,
          ease: [0.2, 1, 0.3, 1],
        }}
        className={`group relative flex flex-col md:flex-row md:items-start gap-1 md:gap-1.5 py-1 md:py-0.5 px-1 md:px-2 rounded-xl transition-[background-color,box-shadow] duration-150 ease-out ${
          isVisuallyDragged
            ? ''
            : isReadMode || (isSelectMode && isBlockSelected)
            ? ''
            : darkMode
            ? 'hover:bg-white/[0.03]'
            : 'hover:bg-slate-100/70'
        }`}
        style={
          isVisuallyDragged
            ? {
                background: darkMode
                  ? `linear-gradient(135deg, color-mix(in srgb, ${effectiveThemeColor} 12%, rgba(12, 16, 28, 0.26)), rgba(15, 23, 42, 0.18))`
                  : `linear-gradient(135deg, color-mix(in srgb, ${effectiveThemeColor} 10%, rgba(255, 255, 255, 0.42)), rgba(248, 250, 252, 0.28))`,
                ...(document.documentElement.hasAttribute('data-low-end-mode')
                  ? {}
                  : {
                      backdropFilter: 'blur(7px) saturate(130%)',
                      WebkitBackdropFilter: 'blur(7px) saturate(130%)',
                    }),
                boxShadow: `inset 0 0 0 1px ${effectiveThemeColor}75, inset 0 1px 0 ${
                  darkMode ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.72)'
                }, ${
                  darkMode
                    ? `0 12px 28px -8px rgba(0, 0, 0, 0.46), 0 0 0 1px ${effectiveThemeColor}28`
                    : `0 12px 24px -8px rgba(15, 23, 42, 0.12), 0 0 0 1px ${effectiveThemeColor}26`
                }`,
              }
            : isSelectMode && isBlockSelected
            ? {
                backgroundColor: darkMode
                  ? `${effectiveThemeColor}1f`
                  : `${effectiveThemeColor}18`,
                boxShadow: `inset 0 0 0 1.5px ${effectiveThemeColor}78, 0 4px 16px -6px ${effectiveThemeColor}32`,
              }
            : isMobileHoldControlsVisible && !isReadMode
            ? {
                backgroundColor: darkMode
                  ? `${effectiveThemeColor}12`
                  : `${effectiveThemeColor}0f`,
                boxShadow: `inset 0 0 0 1px ${effectiveThemeColor}42`,
              }
            : undefined
        }
      >
      {/* Multi-block group drag badge when reordering multiple selected blocks */}
      {isDragging && isSelectMode && isBlockSelected && selectedBlockCount > 1 && (
        <div
          className="pointer-events-none absolute -top-2.5 right-3 z-50 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide text-white shadow-lg border border-white/25 backdrop-blur-md"
          style={{
            backgroundColor: effectiveThemeColor,
            boxShadow: `0 6px 18px -4px ${effectiveThemeColor}85`,
          }}
        >
          Moving {selectedBlockCount} blocks
        </div>
      )}

      {/* Mobile Compact Block Controls (< 768px ONLY — hidden until block is held, select mode, drag, or split menu) */}
      <AnimatePresence initial={false}>
      {shouldShowMobileControls && (
      <motion.div
        key="mobile-block-controls"
        data-mobile-block-controls="true"
        initial={{ opacity: 0, height: 0, y: -4, filter: 'blur(4px)' }}
        animate={{ opacity: 1, height: 'auto', y: 0, filter: 'blur(0px)' }}
        exit={{ opacity: 0, height: 0, y: -4, filter: 'blur(4px)' }}
        transition={{ duration: 0.2, ease: FLOW_EASE }}
        className="flex md:hidden items-center justify-between gap-2 px-0.5 select-none overflow-hidden"
      >
        <div className="flex items-center gap-1">
          <AnimatePresence initial={false}>
            {isSelectMode && (
              <motion.button
                key="mobile-select-checkbox"
                initial={{ opacity: 0, scale: 0.6, x: -4, filter: 'blur(3px)' }}
                animate={{ opacity: 1, scale: isBlockSelected ? 1.05 : 1, x: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, scale: 0.6, x: -4, filter: 'blur(3px)' }}
                transition={{ duration: 0.2, ease: FLOW_EASE }}
                type="button"
                data-select-checkbox="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleBlockSelect?.(block.id, e.shiftKey);
                }}
                className="w-5 h-5 rounded-md border flex items-center justify-center active:scale-90 cursor-pointer shrink-0"
                style={
                  isBlockSelected
                    ? {
                        backgroundColor: effectiveThemeColor,
                        borderColor: effectiveThemeColor,
                        color: '#ffffff',
                      }
                    : {
                        borderColor: darkMode ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.25)',
                        backgroundColor: darkMode ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.8)',
                      }
                }
                aria-label={isBlockSelected ? 'Deselect block' : 'Select block'}
              >
                <Check
                  className={`w-3 h-3 stroke-[3] transition-[transform,opacity] duration-150 ease-out ${
                    isBlockSelected ? 'scale-100 opacity-100' : 'scale-50 opacity-0'
                  }`}
                />
              </motion.button>
            )}
          </AnimatePresence>
          <button
            data-lenis-prevent-touch
            data-select-drag-handle="true"
            type="button"
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return;
              e.preventDefault();
              e.stopPropagation();
              onBlockDragPointerDown?.(block.id, e);
            }}
            className={`w-6 h-6 rounded-md flex items-center justify-center cursor-grab active:cursor-grabbing touch-none select-none ${
              darkMode
                ? 'text-slate-400 active:bg-white/10 active:text-amber-400'
                : 'text-slate-500 active:bg-slate-200 active:text-amber-600'
            }`}
            aria-label="Drag to reorder block"
            title="Drag to reorder block"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
          <span
            className={`text-[10px] font-mono uppercase tracking-wider font-semibold ${
              darkMode ? 'text-slate-500' : 'text-slate-400'
            }`}
          >
            {block.type === 'paragraph'
              ? ''
              : block.type === 'h1'
              ? 'H1'
              : block.type === 'h2'
              ? 'H2'
              : block.type === 'h3'
              ? 'H3'
              : block.type === 'h4'
              ? 'H4'
              : block.type === 'divider'
              ? 'Divider'
              : block.type}
          </span>
        </div>
        <div
          className={`flex items-center gap-0.5 rounded-lg px-0.5 py-0.5 opacity-60 focus-within:opacity-100 active:opacity-100 transition-opacity ${
            darkMode ? 'bg-white/[0.03]' : 'bg-slate-900/[0.03]'
          }`}
        >
          {onMoveBlock && canMoveUp && (
            <button
              type="button"
              onClick={() => onMoveBlock(block.id, 'up')}
              className={`w-6 h-6 rounded-md flex items-center justify-center transition active:scale-90 ${
                darkMode
                  ? 'text-slate-400 active:bg-white/10 active:text-white'
                  : 'text-slate-500 active:bg-slate-200 active:text-slate-900'
              }`}
              aria-label="Move block up"
              title="Move up"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          )}
          {onMoveBlock && canMoveDown && (
            <button
              type="button"
              onClick={() => onMoveBlock(block.id, 'down')}
              className={`w-6 h-6 rounded-md flex items-center justify-center transition active:scale-90 ${
                darkMode
                  ? 'text-slate-400 active:bg-white/10 active:text-white'
                  : 'text-slate-500 active:bg-slate-200 active:text-slate-900'
              }`}
              aria-label="Move block down"
              title="Move down"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            data-split-menu-trigger="true"
            onClick={(e) => {
              e.stopPropagation();
              handleToggleParallelMenu(e.currentTarget);
            }}
            className={`w-6 h-6 rounded-md flex items-center justify-center transition active:scale-90 cursor-pointer ${
              isParallel || isParallelMenuOpen
                ? ''
                : darkMode
                ? 'text-slate-400 active:bg-white/10 active:text-white'
                : 'text-slate-500 active:bg-slate-200 active:text-slate-900'
            }`}
            style={
              isParallel || isParallelMenuOpen
                ? {
                    backgroundColor: `${effectiveThemeColor}24`,
                    color: effectiveThemeColor,
                    boxShadow: `inset 0 0 0 1px ${effectiveThemeColor}55`,
                  }
                : undefined
            }
            aria-label="Split block side-by-side"
            aria-expanded={isParallelMenuOpen}
            title={isParallel ? 'Configure opposite split block' : 'Split — add a block on the opposite side'}
          >
            <Columns className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(block.id)}
            className={`w-6 h-6 rounded-md flex items-center justify-center transition active:scale-90 ${
              darkMode
                ? 'text-slate-400 active:bg-rose-500/20 active:text-rose-400'
                : 'text-slate-500 active:bg-rose-100 active:text-rose-600'
            }`}
            aria-label="Delete block"
            title="Delete Block"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          {isMobileHoldControlsVisible && !isSelectMode && onDismissMobileHold && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDismissMobileHold();
              }}
              className={`w-6 h-6 rounded-md flex items-center justify-center transition active:scale-90 ${
                darkMode
                  ? 'text-slate-400 active:bg-white/10 active:text-white'
                  : 'text-slate-500 active:bg-slate-200 active:text-slate-900'
              }`}
              aria-label="Hide block controls"
              title="Done"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </motion.div>
      )}
      </AnimatePresence>

      {/* Desktop Outer Skirt Controls (>= 768px ONLY): Keep exact width reserved in Read Mode (opacity-0 invisible) so text NEVER shifts horizontally */}
        <div
        aria-hidden={isReadMode || undefined}
        className={`hidden md:flex ${
          isReadMode
            ? 'opacity-0 invisible pointer-events-none'
            : isSelectMode || isParallelMenuOpen || isDragging
            ? 'md:opacity-100'
            : 'md:opacity-0 md:group-hover:opacity-100'
        } transition-opacity duration-150 flex-col items-center gap-1 shrink-0 pt-0.5 text-slate-500 relative z-30`}
      >
        <div className="relative flex items-center gap-0.5 h-5">
          {/* Fixed-width left slot keeps container geometry & block text 100% invariant when Select Mode toggles */}
          <div className="w-4 h-4 mr-0.5 shrink-0 flex items-center justify-center">
            <AnimatePresence initial={false}>
              {isSelectMode && (
                <motion.button
                  key="select-checkbox"
                  initial={{ opacity: 0, scale: 0.55, x: -4, filter: 'blur(3px)' }}
                  animate={{ opacity: 1, scale: isBlockSelected ? 1.06 : 1, x: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, scale: 0.55, x: -4, filter: 'blur(3px)' }}
                  transition={{ duration: 0.22, ease: FLOW_EASE }}
                  type="button"
                  data-select-checkbox="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleBlockSelect?.(block.id, e.shiftKey);
                  }}
                  className="w-4 h-4 rounded-[5px] border flex items-center justify-center hover:scale-110 active:scale-90 cursor-pointer shrink-0 transition-[background-color,border-color,box-shadow] duration-150 ease-out"
                  style={
                    isBlockSelected
                      ? {
                          backgroundColor: effectiveThemeColor,
                          borderColor: effectiveThemeColor,
                          color: '#ffffff',
                          boxShadow: `0 0 10px ${effectiveThemeColor}65`,
                        }
                      : {
                          borderColor: darkMode ? 'rgba(255,255,255,0.24)' : 'rgba(15,23,42,0.28)',
                          backgroundColor: darkMode ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.85)',
                        }
                  }
                  title={isBlockSelected ? 'Deselect block (Shift+click for range)' : 'Select block (Shift+click for range)'}
                  aria-label={isBlockSelected ? 'Deselect block' : 'Select block'}
                >
                  <Check
                    className={`w-2.5 h-2.5 stroke-[3] transition-[transform,opacity] duration-150 ease-out ${
                      isBlockSelected ? 'scale-100 opacity-100' : 'scale-50 opacity-0'
                    }`}
                  />
                </motion.button>
              )}
            </AnimatePresence>
          </div>
          <button
            data-lenis-prevent-touch
            data-select-drag-handle="true"
            type="button"
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return;
              e.preventDefault();
              e.stopPropagation();
              onBlockDragPointerDown?.(block.id, e);
            }}
            className={`p-0.5 rounded cursor-grab active:cursor-grabbing hover:text-amber-400 hover:bg-white/5 transition-colors duration-150 touch-none select-none outline-none focus:outline-none focus:ring-0 active:outline-none ${
              isDragging || isGroupFollower
                ? 'text-amber-400 bg-white/10'
                : isSelectMode && isBlockSelected
                ? 'text-amber-400'
                : ''
            }`}
            title={
              isSelectMode && isBlockSelected && selectedBlockCount > 1
                ? `Drag to reorder ${selectedBlockCount} selected blocks`
                : 'Drag up or down to reorder block'
            }
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-split-menu-trigger="true"
            onClick={(e) => {
              e.stopPropagation();
              handleToggleParallelMenu(e.currentTarget);
            }}
            className={`p-0.5 rounded-md transition outline-none focus:outline-none cursor-pointer ${
              isParallel || isParallelMenuOpen
                ? ''
                : darkMode
                ? 'hover:text-white hover:bg-white/8'
                : 'hover:text-slate-900 hover:bg-slate-200/70'
            }`}
            style={
              isParallel || isParallelMenuOpen
                ? {
                    color: effectiveThemeColor,
                    backgroundColor: `${effectiveThemeColor}22`,
                    boxShadow: `inset 0 0 0 1px ${effectiveThemeColor}50`,
                  }
                : undefined
            }
            aria-label="Split block side-by-side"
            aria-expanded={isParallelMenuOpen}
            title={isParallel ? 'Configure opposite split block' : 'Split — add a block on the opposite side'}
          >
            <Columns className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(block.id)}
            className="p-0.5 rounded hover:text-red-500 hover:bg-white/5 transition outline-none focus:outline-none"
            title="Delete Block"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Table Row Controls: Reorder Drag Handle + Delete Row */}
        {block.type === 'table' && (
          <div className="flex flex-col items-center gap-1 pt-1.5 mt-0.5 border-t border-slate-700/30 dark:border-white/10 w-full" title="Row Controls">
            {(block.tableRows || []).map((_, rIdx) => {
              const totalRows = (block.tableRows || []).length;
              return (
                <div
                  key={rIdx}
                  onDragOver={(e) => handleRowDragOver(e, rIdx)}
                  onDrop={(e) => handleRowDrop(e, rIdx)}
                  className={`flex items-center gap-0.5 p-0.5 rounded transition ${
                    draggedRowIdx === rIdx
                      ? 'opacity-30'
                      : dragOverRowIdx === rIdx
                      ? 'ring-1 ring-cyan-400 bg-cyan-500/10'
                      : ''
                  }`}
                >
                  {/* Drag Handle to reorder row */}
                  <div
                    draggable={true}
                    onDragStart={(e) => handleRowDragStart(e, rIdx)}
                    onDragEnd={handleRowDragEnd}
                    className="p-1 rounded text-slate-400/60 hover:text-cyan-400 cursor-grab active:cursor-grabbing select-none transition flex items-center justify-center"
                    title={`Hold left click and drag to move Row ${rIdx + 1}`}
                  >
                    <GripVertical className="w-3.5 h-3.5" />
                  </div>

                  {/* Delete row button (greyed out) */}
                  <button
                    type="button"
                    onClick={() => {
                      const currentRows = block.tableRows || [];
                      const newRows = currentRows.filter((_, ri) => ri !== rIdx);
                      if (newRows.length === 0) {
                        onDelete(block.id);
                      } else {
                        const oldColors = block.tableCellColors || {};
                        const newColors: Record<string, string> = {};
                        for (const [key, color] of Object.entries(oldColors)) {
                          if (key.startsWith('th-')) {
                            newColors[key] = color;
                          } else {
                            const [rStr, cStr] = key.split('-');
                            const r = parseInt(rStr, 10);
                            if (r < rIdx) {
                              newColors[key] = color;
                            } else if (r > rIdx) {
                              newColors[`${r - 1}-${cStr}`] = color;
                            }
                          }
                        }
                        onUpdateBlock(block.id, { tableRows: newRows, tableCellColors: newColors });
                      }
                    }}
                    onMouseEnter={() => setHoveredDeleteRowIdx(rIdx)}
                    onMouseLeave={() => setHoveredDeleteRowIdx(null)}
                    className={`p-1 rounded transition flex items-center justify-center outline-none focus:outline-none ${
                      hoveredDeleteRowIdx === rIdx
                        ? 'text-red-400 bg-red-500/20 shadow-xs'
                        : darkMode
                        ? 'text-slate-500/60 hover:text-red-400 hover:bg-white/5'
                        : 'text-slate-400/60 hover:text-red-500 hover:bg-black/5'
                    }`}
                    title={`Delete Row ${rIdx + 1}${ totalRows <= 1 ? ' (Deletes table)' : '' }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

      </div>

      {/* Portal-Backed Liquid Glass Split Companion Block Picker (immune to block stacking/clipping) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isParallelMenuOpen && parallelMenuPos && (() => {
              const splitBlur = getBlurTransitionTimings();
              return (
                <motion.div
                  ref={parallelMenuRef}
                  data-lenis-prevent
                  data-split-menu-popover="true"
                  initial={{
                    opacity: 0,
                    filter: 'blur(12px)',
                    scale: 0.94,
                    y: parallelMenuPos.originY === 'bottom' ? 8 : -8,
                  }}
                  animate={{ opacity: 1, filter: 'blur(0px)', scale: 1, y: 0 }}
                  exit={{
                    opacity: 0,
                    filter: 'blur(10px)',
                    scale: 0.95,
                    y: parallelMenuPos.originY === 'bottom' ? 6 : -6,
                  }}
                  transition={{
                    duration: Math.max(0.14, splitBlur.eclipseInSec * 0.68),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  style={{
                    position: 'fixed',
                    top: parallelMenuPos.top,
                    left: parallelMenuPos.left,
                    width: 264,
                    transformOrigin: `${parallelMenuPos.originY} ${parallelMenuPos.originX}`,
                    zIndex: 240,
                    borderColor: `${effectiveThemeColor}45`,
                    boxShadow: darkMode
                      ? `0 24px 56px -14px rgba(0, 0, 0, 0.85), 0 0 28px -8px ${effectiveThemeColor}38, inset 0 1px 0 rgba(255, 255, 255, 0.14)`
                      : `0 22px 48px -14px rgba(15, 23, 42, 0.24), 0 0 24px -8px ${effectiveThemeColor}28, inset 0 1px 0 rgba(255, 255, 255, 0.9)`,
                  }}
                  className={`rounded-2xl p-2 border backdrop-blur-2xl overflow-hidden select-none ${
                    darkMode
                      ? 'bg-[#0b101d]/88 text-slate-100'
                      : 'bg-white/90 text-slate-900'
                  }`}
                >
                  {/* Subtle Liquid Glass Ambient Sheen */}
                  <div
                    className="pointer-events-none absolute -top-10 -right-10 w-28 h-28 rounded-full blur-2xl opacity-25"
                    style={{ background: effectiveThemeColor }}
                  />

                  <div
                    className={`relative px-2.5 pt-1 pb-2 mb-1.5 border-b flex items-center justify-between ${
                      darkMode ? 'border-white/10' : 'border-slate-200/80'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Columns className="w-3 h-3 shrink-0" style={{ color: effectiveThemeColor }} />
                      <span
                        className={`text-[10px] font-mono uppercase tracking-[0.12em] font-bold ${
                          darkMode ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        Opposite Block
                      </span>
                    </div>
                    <span
                      className="px-1.5 py-0.5 rounded-md text-[9px] font-mono uppercase tracking-wider font-bold border"
                      style={{
                        backgroundColor: `${effectiveThemeColor}1e`,
                        borderColor: `${effectiveThemeColor}48`,
                        color: effectiveThemeColor,
                      }}
                    >
                      Split
                    </span>
                  </div>

                  <div className="relative space-y-0.5 max-h-72 overflow-y-auto custom-scrollbar pr-0.5">
                    {PARALLEL_OPTIONS.map((opt) => {
                      const isSelected = isParallel && (block.sideBlockType || 'code') === opt.type;
                      const Icon = opt.Icon;
                      return (
                        <motion.button
                          key={opt.type}
                          type="button"
                          whileHover={{ x: 2 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => handleSelectParallelOption(opt.type)}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs transition-colors text-left cursor-pointer border ${
                            isSelected
                              ? 'font-semibold'
                              : darkMode
                              ? 'border-transparent hover:bg-white/[0.07] text-slate-200'
                              : 'border-transparent hover:bg-slate-900/[0.05] text-slate-700'
                          }`}
                          style={
                            isSelected
                              ? {
                                  backgroundColor: `${effectiveThemeColor}20`,
                                  borderColor: `${effectiveThemeColor}55`,
                                  color: darkMode ? '#ffffff' : '#0f172a',
                                }
                              : undefined
                          }
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border ${
                                darkMode
                                  ? 'bg-white/[0.05] border-white/10'
                                  : 'bg-slate-100/90 border-slate-200/80'
                              }`}
                              style={
                                isSelected
                                  ? {
                                      backgroundColor: `${effectiveThemeColor}28`,
                                      borderColor: `${effectiveThemeColor}60`,
                                      color: effectiveThemeColor,
                                    }
                                  : undefined
                              }
                            >
                              <Icon className={`w-3.5 h-3.5 ${isSelected ? '' : opt.colorClass}`} />
                            </span>
                            <span className="truncate">{opt.label}</span>
                          </div>
                          {isSelected && (
                            <Check className="w-3.5 h-3.5 shrink-0 stroke-[2.6]" style={{ color: effectiveThemeColor }} />
                          )}
                        </motion.button>
                      );
                    })}
                  </div>

                  {/* Split Quick Actions (Swap & Unsplit) */}
                  {isParallel && (
                    <div
                      className={`relative mt-2 pt-1.5 border-t space-y-0.5 ${
                        darkMode ? 'border-white/10' : 'border-slate-200/80'
                      }`}
                    >
                      <motion.button
                        whileHover={{ x: 2 }}
                        whileTap={{ scale: 0.98 }}
                        type="button"
                        onClick={() => {
                          handleSwapSides();
                          setIsParallelMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition-colors text-left cursor-pointer ${
                          darkMode ? 'hover:bg-white/[0.07] text-slate-200' : 'hover:bg-slate-900/[0.05] text-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <ArrowLeftRight
                            className={`w-3.5 h-3.5 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                              isSwapping ? 'rotate-180' : 'rotate-0'
                            }`}
                            style={{ color: effectiveThemeColor }}
                          />
                          <span>
                            Swap Sides (
                            {block.sideMode === 'left'
                              ? block.type === 'image'
                                ? 'Image Left'
                                : 'Primary Left'
                              : block.type === 'image'
                              ? 'Image Right'
                              : 'Primary Right'}
                            )
                          </span>
                        </div>
                      </motion.button>
                      <motion.button
                        whileHover={{ x: 2 }}
                        whileTap={{ scale: 0.98 }}
                        type="button"
                        onClick={() => {
                          onUpdateBlock(block.id, { sideMode: 'none', width: 100 });
                          setIsParallelMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition-colors text-left cursor-pointer ${
                          darkMode
                            ? 'text-rose-300 hover:bg-rose-500/15'
                            : 'text-rose-600 hover:bg-rose-500/10'
                        }`}
                      >
                        <X className="w-3.5 h-3.5 shrink-0" />
                        <span>Unsplit (Remove Opposite Block)</span>
                      </motion.button>
                    </div>
                  )}
                </motion.div>
              );
            })()}
          </AnimatePresence>,
          document.body
        )}

      {/* Block Type Renders */}
      <div className="flex-1 min-w-0 w-full">
        {/* 1. IMAGE TILE (WITH VERTICAL RESIZING & PARALLEL COMPANION LAYOUT) */}
        {block.type === 'image' && (
          <div ref={containerRef} className="w-full">
            {block.sideMode && block.sideMode !== 'none' ? (
              /* Parallel Side-by-Side: Image Tile + Companion Block */
              <motion.div
                layout={isResizing ? false : 'position'}
                transition={
                  isResizing
                    ? { duration: 0 }
                    : { duration: 0.42, ease: [0.16, 1, 0.3, 1] }
                }
                className={`flex flex-col lg:flex-row gap-3 items-stretch w-full max-w-full overflow-hidden ${
                  block.sideMode === 'right' ? 'lg:flex-row-reverse' : ''
                }`}
              >
                {/* Resizable Image Tile Column */}
                <motion.div
                  layout={isResizing ? false : 'position'}
                  transition={
                    isResizing
                      ? { duration: 0 }
                      : { duration: 0.42, ease: [0.16, 1, 0.3, 1] }
                  }
                  className={`relative flex flex-col shrink-0 min-w-0 max-w-full rounded-2xl ${
                    isSwapping
                      ? darkMode
                        ? 'z-10 shadow-xl shadow-black/50 border border-slate-700/80'
                        : 'z-10 shadow-lg shadow-slate-300/70 border border-slate-300'
                      : ''
                  }`}
                  style={{
                    width: `calc(${effectiveWidth}% - 6px)`,
                    maxWidth: '100%',
                    transition: isSwapping ? 'box-shadow 0.35s ease, border-color 0.35s ease' : undefined,
                    willChange: isResizing || isSwapping ? 'width, transform' : undefined,
                  }}
                >
                  {renderImageTileCard()}
                </motion.div>

                {/* Vertical Divider / Split Resizer Handle */}
                <motion.div
                  layout={isResizing ? false : 'position'}
                  transition={
                    isResizing
                      ? { duration: 0 }
                      : { duration: 0.42, ease: [0.16, 1, 0.3, 1] }
                  }
                  onMouseDown={handleResizeMouseDown}
                  className="hidden lg:flex w-3 cursor-col-resize items-center justify-center -mx-1 group z-10 select-none shrink-0"
                  title="Drag horizontally to resize image and companion block split"
                >
                  <div
                    className={`h-16 rounded-full transition-all shadow-sm ${
                      isResizing
                        ? 'w-1.5 bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.7)]'
                        : isSwapping
                        ? darkMode
                          ? 'w-1 bg-slate-500'
                          : 'w-1 bg-slate-400'
                        : 'w-1 group-hover:w-1.5 bg-slate-400/30 dark:bg-slate-600/40 group-hover:bg-cyan-400'
                    }`}
                  />
                </motion.div>

                {/* Parallel Companion Column */}
                <motion.div
                  layout={isResizing ? false : 'position'}
                  transition={
                    isResizing
                      ? { duration: 0 }
                      : { duration: 0.42, ease: [0.16, 1, 0.3, 1] }
                  }
                  className={`flex-1 min-w-0 max-w-full rounded-2xl ${
                    isSwapping
                      ? darkMode
                        ? 'z-10 shadow-xl shadow-black/50 border border-slate-700/80'
                        : 'z-10 shadow-lg shadow-slate-300/70 border border-slate-300'
                      : ''
                  }`}
                  style={{
                    transition: isSwapping ? 'box-shadow 0.35s ease, border-color 0.35s ease' : undefined,
                    willChange: isResizing || isSwapping ? 'height, transform' : undefined,
                  }}
                >
                  {renderParallelCompanionCard()}
                </motion.div>
              </motion.div>
            ) : (
              /* Standalone Resizable Image Tile */
              <div
                className={`relative group/tile ${isResizing ? '' : 'transition-all duration-150'}`}
                style={{
                  width: `${effectiveWidth}%`,
                  minWidth: 'min(100%, 200px)',
                  maxWidth: '100%',
                  transition: isResizing ? 'none' : undefined,
                  willChange: isResizing ? 'width' : undefined,
                }}
              >
                {renderImageTileCard()}

                {/* Right edge drag-resizer handle when width < 100% or on hover */}
                <div
                  onMouseDown={handleResizeMouseDown}
                  className={`absolute top-1/2 -translate-y-1/2 -right-3 w-5 h-16 cursor-col-resize flex items-center justify-center z-20 select-none ${
                    isResizing ? '' : 'transition-opacity'
                  } ${
                    isResizing || effectiveWidth < 100
                      ? 'opacity-100'
                      : 'opacity-0 group-hover/tile:opacity-80'
                  }`}
                  title="Drag horizontally to resize tile width"
                >
                  <div
                    className={`rounded-full shadow-md flex items-center justify-center transition-all ${
                      isResizing
                        ? 'w-2 h-12 bg-cyan-400 shadow-[0_0_14px_rgba(34,211,238,0.7)]'
                        : 'w-1.5 h-10 bg-cyan-400/60 hover:bg-cyan-400'
                    }`}
                  >
                    <MoveHorizontal className="w-2.5 h-2.5 text-black stroke-[3]" />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {block.type !== 'image' && (() => {
          const primaryBlockNode = (
            <>
        {block.type === 'h1' && (() => {
          const showRendered =
            editingField !== 'h1' &&
            Boolean(block.content.trim()) &&
            (richInfo.hasFormatting || isHighlighterActive);
          return (
            <div className="flex items-start gap-2.5 w-full group/heading">
              {block.bulleted && (
                isReadMode ? (
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 mt-[0.58em]"
                    style={{
                      backgroundColor: effectiveThemeColor,
                      boxShadow: `0 0 8px ${effectiveThemeColor}65`,
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => onUpdateBlock(block.id, { bulleted: false })}
                    title="Remove heading bullet"
                    aria-label="Remove heading bullet"
                    className="w-2.5 h-2.5 rounded-full shrink-0 mt-[0.58em] transition hover:scale-125 cursor-pointer"
                    style={{
                      backgroundColor: effectiveThemeColor,
                      boxShadow: `0 0 8px ${effectiveThemeColor}65`,
                    }}
                  />
                )
              )}
              <div className="flex-1 min-w-0">
                {showRendered ? (
                  <div
                    data-rich-block-id={block.id}
                    onMouseDown={(e) =>
                      handleRichDivMouseDown(e, block.content, `heading-input-${block.id}`)
                    }
                    onClick={(e) =>
                      handleRichDivClick(e, () => setEditingField('h1'), block.content, `heading-input-${block.id}`)
                    }
                    style={blockTextStyle}
                    className={`w-full text-xl sm:text-2xl font-bold leading-snug whitespace-pre-wrap break-words select-text py-0.5 border-b border-transparent ${
                      isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
                    } ${blockFontClass} ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}
                    dangerouslySetInnerHTML={{ __html: block.content ? richInfo.html : '' }}
                  />
                ) : (
                  <AutoExpandingTextarea
                    id={`heading-input-${block.id}`}
                    darkMode={darkMode}
                    readOnly={isReadMode}
                    autoFocus={editingField === 'h1'}
                    value={block.content}
                    onFocus={() => setEditingField('h1')}
                    onBlur={() => setEditingField((prev) => (prev === 'h1' ? null : prev))}
                    onChange={handleHeadingContentChange}
                    onSelect={(e) => reportInputSelection(e.currentTarget)}
                    onMouseUp={(e) => reportInputSelection(e.currentTarget)}
                    onKeyUp={(e) => reportInputSelection(e.currentTarget)}
                    onKeyDown={handleKeyDown}
                    placeholder="Heading 1... (type '- ' to bullet)"
                    style={blockTextStyle}
                    className={`w-full text-xl sm:text-2xl font-bold leading-snug py-0.5 border-b border-transparent ${
                      isReadMode ? '' : 'focus:border-amber-500'
                    } placeholder:opacity-40 ${blockFontClass} ${
                      darkMode ? 'text-slate-100 placeholder:text-slate-500' : 'text-slate-900 placeholder:text-slate-400'
                    }`}
                  />
                )}
              </div>
              <button
                type="button"
                aria-hidden={isReadMode || undefined}
                tabIndex={isReadMode ? -1 : undefined}
                onClick={isReadMode ? undefined : () => onUpdateBlock(block.id, { bulleted: !block.bulleted })}
                title={block.bulleted ? 'Remove heading bullet' : 'Add bullet to heading'}
                aria-label={block.bulleted ? 'Remove heading bullet' : 'Add bullet to heading'}
                className={`${
                  isReadMode
                    ? 'opacity-0 invisible pointer-events-none'
                    : 'opacity-0 group-hover/heading:opacity-100 focus:opacity-100 cursor-pointer'
                } shrink-0 mt-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold flex items-center gap-1 border transition ${
                  block.bulleted
                    ? 'border-amber-400/40 bg-amber-400/15 text-amber-300'
                    : darkMode
                    ? 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                    : 'border-slate-200 bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: effectiveThemeColor }}
                />
                <span>{block.bulleted ? 'Unbullet' : 'Bullet'}</span>
              </button>
            </div>
          );
        })()}

        {block.type === 'h2' && (() => {
          const showRendered =
            editingField !== 'h2' &&
            Boolean(block.content.trim()) &&
            (richInfo.hasFormatting || isHighlighterActive);
          return (
            <div className="flex items-start gap-2 w-full group/heading">
              {block.bulleted && (
                isReadMode ? (
                  <span
                    className="w-2 h-2 rounded-full shrink-0 mt-[0.58em]"
                    style={{
                      backgroundColor: effectiveThemeColor,
                      boxShadow: `0 0 7px ${effectiveThemeColor}60`,
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => onUpdateBlock(block.id, { bulleted: false })}
                    title="Remove heading bullet"
                    aria-label="Remove heading bullet"
                    className="w-2 h-2 rounded-full shrink-0 mt-[0.58em] transition hover:scale-125 cursor-pointer"
                    style={{
                      backgroundColor: effectiveThemeColor,
                      boxShadow: `0 0 7px ${effectiveThemeColor}60`,
                    }}
                  />
                )
              )}
              <div className="flex-1 min-w-0">
                {showRendered ? (
                  <div
                    data-rich-block-id={block.id}
                    onMouseDown={(e) =>
                      handleRichDivMouseDown(e, block.content, `heading-input-${block.id}`)
                    }
                    onClick={(e) =>
                      handleRichDivClick(e, () => setEditingField('h2'), block.content, `heading-input-${block.id}`)
                    }
                    style={blockTextStyle}
                    className={`w-full text-lg sm:text-xl font-semibold leading-snug whitespace-pre-wrap break-words select-text py-0.5 border-b border-transparent ${
                      isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
                    } ${blockFontClass} ${darkMode ? 'text-slate-200' : 'text-slate-900'}`}
                    dangerouslySetInnerHTML={{ __html: block.content ? richInfo.html : '' }}
                  />
                ) : (
                  <AutoExpandingTextarea
                    id={`heading-input-${block.id}`}
                    darkMode={darkMode}
                    readOnly={isReadMode}
                    autoFocus={editingField === 'h2'}
                    value={block.content}
                    onFocus={() => setEditingField('h2')}
                    onBlur={() => setEditingField((prev) => (prev === 'h2' ? null : prev))}
                    onChange={handleHeadingContentChange}
                    onSelect={(e) => reportInputSelection(e.currentTarget)}
                    onMouseUp={(e) => reportInputSelection(e.currentTarget)}
                    onKeyUp={(e) => reportInputSelection(e.currentTarget)}
                    onKeyDown={handleKeyDown}
                    placeholder="Sub-heading 2... (type '- ' to bullet)"
                    style={blockTextStyle}
                    className={`w-full text-lg sm:text-xl font-semibold leading-snug py-0.5 border-b border-transparent ${
                      isReadMode ? '' : 'focus:border-amber-500'
                    } placeholder:opacity-40 ${blockFontClass} ${
                      darkMode ? 'text-slate-200 placeholder:text-slate-500' : 'text-slate-900 placeholder:text-slate-400'
                    }`}
                  />
                )}
              </div>
              <button
                type="button"
                aria-hidden={isReadMode || undefined}
                tabIndex={isReadMode ? -1 : undefined}
                onClick={isReadMode ? undefined : () => onUpdateBlock(block.id, { bulleted: !block.bulleted })}
                title={block.bulleted ? 'Remove heading bullet' : 'Add bullet to heading'}
                aria-label={block.bulleted ? 'Remove heading bullet' : 'Add bullet to heading'}
                className={`${
                  isReadMode
                    ? 'opacity-0 invisible pointer-events-none'
                    : 'opacity-0 group-hover/heading:opacity-100 focus:opacity-100 cursor-pointer'
                } shrink-0 mt-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold flex items-center gap-1 border transition ${
                  block.bulleted
                    ? 'border-amber-400/40 bg-amber-400/15 text-amber-300'
                    : darkMode
                    ? 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                    : 'border-slate-200 bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: effectiveThemeColor }}
                />
                <span>{block.bulleted ? 'Unbullet' : 'Bullet'}</span>
              </button>
            </div>
          );
        })()}

        {block.type === 'h3' && (() => {
          const showRendered =
            editingField !== 'h3' &&
            Boolean(block.content.trim()) &&
            (richInfo.hasFormatting || isHighlighterActive);
          return (
            <div className="flex items-start gap-2 w-full group/heading">
              {block.bulleted && (
                isReadMode ? (
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0 mt-[0.62em]"
                    style={{
                      backgroundColor: effectiveThemeColor,
                      boxShadow: `0 0 6px ${effectiveThemeColor}55`,
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => onUpdateBlock(block.id, { bulleted: false })}
                    title="Remove heading bullet"
                    aria-label="Remove heading bullet"
                    className="w-1.5 h-1.5 rounded-full shrink-0 mt-[0.62em] transition hover:scale-125 cursor-pointer"
                    style={{
                      backgroundColor: effectiveThemeColor,
                      boxShadow: `0 0 6px ${effectiveThemeColor}55`,
                    }}
                  />
                )
              )}
              <div className="flex-1 min-w-0">
                {showRendered ? (
                  <div
                    data-rich-block-id={block.id}
                    onMouseDown={(e) =>
                      handleRichDivMouseDown(e, block.content, `heading-input-${block.id}`)
                    }
                    onClick={(e) =>
                      handleRichDivClick(e, () => setEditingField('h3'), block.content, `heading-input-${block.id}`)
                    }
                    style={blockTextStyle}
                    className={`w-full text-base sm:text-lg font-semibold leading-snug whitespace-pre-wrap break-words select-text py-0.5 border-b border-transparent ${
                      isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
                    } ${blockFontClass} ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}
                    dangerouslySetInnerHTML={{ __html: block.content ? richInfo.html : '' }}
                  />
                ) : (
                  <AutoExpandingTextarea
                    id={`heading-input-${block.id}`}
                    darkMode={darkMode}
                    readOnly={isReadMode}
                    autoFocus={editingField === 'h3'}
                    value={block.content}
                    onFocus={() => setEditingField('h3')}
                    onBlur={() => setEditingField((prev) => (prev === 'h3' ? null : prev))}
                    onChange={handleHeadingContentChange}
                    onSelect={(e) => reportInputSelection(e.currentTarget)}
                    onMouseUp={(e) => reportInputSelection(e.currentTarget)}
                    onKeyUp={(e) => reportInputSelection(e.currentTarget)}
                    onKeyDown={handleKeyDown}
                    placeholder="Heading 3... (type '- ' to bullet)"
                    style={blockTextStyle}
                    className={`w-full text-base sm:text-lg font-semibold leading-snug py-0.5 border-b border-transparent ${
                      isReadMode ? '' : 'focus:border-amber-500'
                    } placeholder:opacity-40 ${blockFontClass} ${
                      darkMode ? 'text-slate-200 placeholder:text-slate-500' : 'text-slate-800 placeholder:text-slate-400'
                    }`}
                  />
                )}
              </div>
              <button
                type="button"
                aria-hidden={isReadMode || undefined}
                tabIndex={isReadMode ? -1 : undefined}
                onClick={isReadMode ? undefined : () => onUpdateBlock(block.id, { bulleted: !block.bulleted })}
                title={block.bulleted ? 'Remove heading bullet' : 'Add bullet to heading'}
                aria-label={block.bulleted ? 'Remove heading bullet' : 'Add bullet to heading'}
                className={`${
                  isReadMode
                    ? 'opacity-0 invisible pointer-events-none'
                    : 'opacity-0 group-hover/heading:opacity-100 focus:opacity-100 cursor-pointer'
                } shrink-0 mt-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold flex items-center gap-1 border transition ${
                  block.bulleted
                    ? 'border-amber-400/40 bg-amber-400/15 text-amber-300'
                    : darkMode
                    ? 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                    : 'border-slate-200 bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: effectiveThemeColor }}
                />
                <span>{block.bulleted ? 'Unbullet' : 'Bullet'}</span>
              </button>
            </div>
          );
        })()}

        {block.type === 'h4' && (() => {
          const showRendered =
            editingField !== 'h4' &&
            Boolean(block.content.trim()) &&
            (richInfo.hasFormatting || isHighlighterActive);
          return (
            <div className="flex items-start gap-2 w-full group/heading">
              {block.bulleted && (
                isReadMode ? (
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0 mt-[0.58em]"
                    style={{
                      backgroundColor: effectiveThemeColor,
                      boxShadow: `0 0 6px ${effectiveThemeColor}55`,
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => onUpdateBlock(block.id, { bulleted: false })}
                    title="Remove heading bullet"
                    aria-label="Remove heading bullet"
                    className="w-1.5 h-1.5 rounded-full shrink-0 mt-[0.58em] transition hover:scale-125 cursor-pointer"
                    style={{
                      backgroundColor: effectiveThemeColor,
                      boxShadow: `0 0 6px ${effectiveThemeColor}55`,
                    }}
                  />
                )
              )}
              <div className="flex-1 min-w-0">
                {showRendered ? (
                  <div
                    data-rich-block-id={block.id}
                    onMouseDown={(e) =>
                      handleRichDivMouseDown(e, block.content, `heading-input-${block.id}`)
                    }
                    onClick={(e) =>
                      handleRichDivClick(e, () => setEditingField('h4'), block.content, `heading-input-${block.id}`)
                    }
                    style={blockTextStyle}
                    className={`w-full text-[15px] sm:text-base font-semibold tracking-tight leading-snug whitespace-pre-wrap break-words select-text py-0.5 border-b border-transparent ${
                      isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
                    } ${blockFontClass} ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}
                    dangerouslySetInnerHTML={{ __html: block.content ? richInfo.html : '' }}
                  />
                ) : (
                  <AutoExpandingTextarea
                    id={`heading-input-${block.id}`}
                    darkMode={darkMode}
                    readOnly={isReadMode}
                    autoFocus={editingField === 'h4'}
                    value={block.content}
                    onFocus={() => setEditingField('h4')}
                    onBlur={() => setEditingField((prev) => (prev === 'h4' ? null : prev))}
                    onChange={handleHeadingContentChange}
                    onSelect={(e) => reportInputSelection(e.currentTarget)}
                    onMouseUp={(e) => reportInputSelection(e.currentTarget)}
                    onKeyUp={(e) => reportInputSelection(e.currentTarget)}
                    onKeyDown={handleKeyDown}
                    placeholder="Heading 4... (type '- ' to bullet)"
                    style={blockTextStyle}
                    className={`w-full text-[15px] sm:text-base font-semibold tracking-tight leading-snug py-0.5 border-b border-transparent ${
                      isReadMode ? '' : 'focus:border-amber-500'
                    } placeholder:opacity-40 ${blockFontClass} ${
                      darkMode ? 'text-slate-200 placeholder:text-slate-500' : 'text-slate-800 placeholder:text-slate-400'
                    }`}
                  />
                )}
              </div>
              <button
                type="button"
                aria-hidden={isReadMode || undefined}
                tabIndex={isReadMode ? -1 : undefined}
                onClick={isReadMode ? undefined : () => onUpdateBlock(block.id, { bulleted: !block.bulleted })}
                title={block.bulleted ? 'Remove heading bullet' : 'Add bullet to heading'}
                aria-label={block.bulleted ? 'Remove heading bullet' : 'Add bullet to heading'}
                className={`${
                  isReadMode
                    ? 'opacity-0 invisible pointer-events-none'
                    : 'opacity-0 group-hover/heading:opacity-100 focus:opacity-100 cursor-pointer'
                } shrink-0 mt-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold flex items-center gap-1 border transition ${
                  block.bulleted
                    ? 'border-amber-400/40 bg-amber-400/15 text-amber-300'
                    : darkMode
                    ? 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                    : 'border-slate-200 bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: effectiveThemeColor }}
                />
                <span>{block.bulleted ? 'Unbullet' : 'Bullet'}</span>
              </button>
            </div>
          );
        })()}

        {block.type === 'divider' && (
          <div
            tabIndex={isReadMode ? undefined : 0}
            contentEditable={false}
            role="separator"
            aria-label={isReadMode ? 'Section divider' : 'Section divider (press Delete or Backspace to remove)'}
            onKeyDown={
              isReadMode
                ? undefined
                : (e) => {
                    if (e.key === 'Backspace' || e.key === 'Delete') {
                      e.preventDefault();
                      onDelete(block.id, { focusPrevious: true });
                    }
                  }
            }
            className={`group/divider relative w-full py-3.5 px-1 flex items-center select-none rounded-lg focus:outline-none transition-colors ${
              isReadMode
                ? ''
                : darkMode
                ? 'focus:bg-white/[0.04] hover:bg-white/[0.02]'
                : 'focus:bg-slate-200/50 hover:bg-slate-100/70'
            }`}
          >
            <div
              className="w-full h-[1.5px] rounded-full"
              style={{
                background: darkMode
                  ? `linear-gradient(90deg, transparent 0%, ${effectiveThemeColor}66 15%, rgba(255,255,255,0.22) 50%, ${effectiveThemeColor}66 85%, transparent 100%)`
                  : `linear-gradient(90deg, transparent 0%, ${effectiveThemeColor}77 15%, rgba(15,23,42,0.18) 50%, ${effectiveThemeColor}77 85%, transparent 100%)`,
              }}
            />
            {!isReadMode && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(block.id);
                }}
                title="Delete divider"
                aria-label="Delete divider"
                className={`opacity-0 group-hover/divider:opacity-100 focus:opacity-100 absolute right-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold flex items-center gap-1 border transition cursor-pointer ${
                  darkMode
                    ? 'bg-slate-900/90 border-rose-500/30 text-rose-300 hover:bg-rose-500/20'
                    : 'bg-white/95 border-rose-300 text-rose-600 hover:bg-rose-50'
                }`}
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete</span>
              </button>
            )}
          </div>
        )}

        {block.type === 'paragraph' && (
          <div className="relative group/para w-full">
            {(richInfo.hasFormatting || (isHighlighterActive && Boolean(block.content.trim()))) &&
              !isEditingParagraphMath ? (
              <div
                data-rich-block-id={block.id}
                className={`text-sm leading-relaxed select-text py-0.5 whitespace-pre-wrap break-words ${
                  isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
                } ${blockFontClass} ${darkMode ? 'text-slate-300' : 'text-slate-800'}`}
                style={{ ...blockTextStyle, tabSize: 4 }}
                onMouseDown={(e) =>
                  handleRichDivMouseDown(e, block.content, `para-input-${block.id}`)
                }
                onClick={(e) =>
                  handleRichDivClick(
                    e,
                    () => setIsEditingParagraphMath(true),
                    block.content,
                    `para-input-${block.id}`
                  )
                }
                dangerouslySetInnerHTML={{ __html: block.content ? richInfo.html : '' }}
                title={
                  isReadMode
                    ? undefined
                    : isHighlighterActive
                    ? 'Drag across text to highlight'
                    : 'Click to edit Markdown or text'
                }
              />
            ) : (
              <AutoExpandingTextarea
                id={`para-input-${block.id}`}
                darkMode={darkMode}
                readOnly={isReadMode}
                value={block.content}
                autoFocus={isEditingParagraphMath}
                onFocus={() => setIsEditingParagraphMath(true)}
                onBlur={() => setIsEditingParagraphMath(false)}
                onSelect={(e) => reportInputSelection(e.currentTarget)}
                onMouseUp={(e) => reportInputSelection(e.currentTarget)}
                onKeyUp={(e) => reportInputSelection(e.currentTarget)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text/plain');
                  if (pasted && shouldParsePastedMarkdown(pasted) && onInsertBlocksAfter) {
                    const parsed = parseMarkdownToNoteBlocks(pasted);
                    if (parsed.length > 0) {
                      e.preventDefault();
                      onInsertBlocksAfter(block.id, parsed, block.content.trim() === '');
                    }
                  }
                }}
                onChange={(val) => {
                  const focusElementSoon = (elId: string, caretPos = 0) => {
                    const run = () => {
                      const el = document.getElementById(elId) as HTMLInputElement | HTMLTextAreaElement | null;
                      if (el) {
                        try {
                          el.focus({ preventScroll: true });
                          el.setSelectionRange(caretPos, caretPos);
                        } catch {
                          try {
                            el.focus();
                            el.setSelectionRange(caretPos, caretPos);
                          } catch {
                            // ignore
                          }
                        }
                      }
                    };
                    requestAnimationFrame(() => {
                      run();
                      setTimeout(run, 20);
                    });
                  };

                  // Live Markdown block shortcuts with instant auto-focus (no extra click needed)
                  // Support both "#..###### - Title" AND "- #..###### Title" heading bullet orders + H4..H6
                  const bulletBeforeHeading = val.match(/^[-•*] (#{1,6}) ([\s\S]*)$/);
                  if (bulletBeforeHeading && !val.includes('\n')) {
                    const lvl = bulletBeforeHeading[1].length;
                    const hType = lvl === 1 ? 'h1' : lvl === 2 ? 'h2' : lvl === 3 ? 'h3' : 'h4';
                    setEditingField(hType);
                    onUpdateBlock(block.id, { type: hType, bulleted: true, content: bulletBeforeHeading[2] });
                    focusElementSoon(`heading-input-${block.id}`, bulletBeforeHeading[2].length);
                    return;
                  }
                  const headingWithBullet = val.match(/^(#{1,6}) [-•*] ([\s\S]*)$/);
                  if (headingWithBullet && !val.includes('\n')) {
                    const lvl = headingWithBullet[1].length;
                    const hType = lvl === 1 ? 'h1' : lvl === 2 ? 'h2' : lvl === 3 ? 'h3' : 'h4';
                    setEditingField(hType);
                    onUpdateBlock(block.id, { type: hType, bulleted: true, content: headingWithBullet[2] });
                    focusElementSoon(`heading-input-${block.id}`, headingWithBullet[2].length);
                    return;
                  }
                  const headingMatch = val.match(/^(#{1,6}) ([\s\S]*)$/);
                  if (headingMatch && !val.includes('\n')) {
                    const lvl = headingMatch[1].length;
                    const hType = lvl === 1 ? 'h1' : lvl === 2 ? 'h2' : lvl === 3 ? 'h3' : 'h4';
                    setEditingField(hType);
                    onUpdateBlock(block.id, { type: hType, content: headingMatch[2] });
                    focusElementSoon(`heading-input-${block.id}`, headingMatch[2].length);
                    return;
                  }
                  const todoMatch = val.match(/^(?:\[\] |\[ \] |- \[ \] )([\s\S]*)$/);
                  if (todoMatch && !val.includes('\n')) {
                    const newId = `t-${Date.now()}`;
                    setEditingField(`todo:${newId}`);
                    onUpdateBlock(block.id, {
                      type: 'todo',
                      content: todoMatch[1],
                      todoItems: [{ id: newId, text: todoMatch[1], checked: false }],
                    });
                    focusElementSoon(`todo-input-${block.id}-${newId}`, todoMatch[1].length);
                    return;
                  }
                  const bulletMatch = val.match(/^[-*] ([\s\S]*)$/);
                  if (bulletMatch && !val.includes('\n')) {
                    const newId = `b-${Date.now()}`;
                    setEditingField(`bullet:${newId}`);
                    onUpdateBlock(block.id, {
                      type: 'bullet',
                      content: bulletMatch[1],
                      bulletItems: [{ id: newId, text: bulletMatch[1], indent: 0 }],
                    });
                    focusElementSoon(`bullet-input-${block.id}-${newId}`, bulletMatch[1].length);
                    return;
                  }
                  if (!val.includes('\n')) {
                    const numParsed = parseNumberedListPrefix(val);
                    if (numParsed) {
                      const newId = `num-${Date.now()}`;
                      setEditingField(`numbered:${newId}`);
                      onUpdateBlock(block.id, {
                        type: 'numbered',
                        content: numParsed.rest,
                        numberedStart: numParsed.start,
                        numberedStyle: numParsed.style,
                        numberedItems: [{ id: newId, text: numParsed.rest, indent: 0 }],
                      });
                      focusElementSoon(`numbered-input-${block.id}-${newId}`, numParsed.rest.length);
                      return;
                    }
                  }
                  const quoteMatch = val.match(/^> ([\s\S]*)$/);
                  if (quoteMatch && !val.includes('\n')) {
                    setIsEditingQuoteMath(true);
                    onUpdateBlock(block.id, { type: 'quote', content: quoteMatch[1] });
                    focusElementSoon(`quote-input-${block.id}`, quoteMatch[1].length);
                    return;
                  }
                  const codeFenceMatch = val.match(/^```([a-zA-Z0-9+#-]*)(?:\s|\n)$/);
                  if (codeFenceMatch) {
                    onUpdateBlock(block.id, {
                      type: 'code',
                      language: codeFenceMatch[1] || 'python',
                      content: '',
                    });
                    return;
                  }
                  onUpdateContent(block.id, val);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Type notes, Markdown (#, **bold**, - , 1. , 2. , b. , ii. , > ), or $math$..."
                style={{ ...blockTextStyle, tabSize: 4 }}
                className={`text-sm leading-relaxed placeholder:opacity-40 ${blockFontClass} ${
                  darkMode ? 'text-slate-300 placeholder:text-slate-500' : 'text-slate-800 placeholder:text-slate-400'
                }`}
              />
            )}
            {!isReadMode && richInfo.hasFormatting && !isHighlighterActive && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsEditingParagraphMath(!isEditingParagraphMath);
                }}
                className={`absolute right-0 top-0 opacity-0 group-hover/para:opacity-100 px-1.5 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider flex items-center gap-1 border transition select-none ${
                  isEditingParagraphMath
                    ? 'bg-violet-500/20 text-violet-300 border-violet-500/30'
                    : 'bg-white/10 text-slate-300 border-white/10 hover:bg-white/20'
                }`}
                title={isEditingParagraphMath ? 'Render formatted Markdown / math' : 'Edit raw Markdown / LaTeX'}
              >
                {richInfo.hasMath ? (
                  <Sigma className="w-3 h-3 text-violet-400" />
                ) : (
                  <Pencil className="w-2.5 h-2.5 text-amber-400" />
                )}
                <span>{isEditingParagraphMath ? 'Render' : 'Edit'}</span>
              </button>
            )}
          </div>
        )}

        {block.type === 'bullet' && (() => {
          const items = (block.bulletItems && block.bulletItems.length > 0)
            ? block.bulletItems
            : [{ id: 'b-0', text: block.content || '', indent: block.indent || 0 }];

          const updateItems = (
            newItems: Array<{ id: string; text: string; indent: number }>,
            focusId?: string,
            caretPos?: number
          ) => {
            onUpdateBlock(block.id, {
              bulletItems: newItems,
              content: newItems.map((it) => it.text).join('\n'),
              indent: newItems[0]?.indent || 0,
            });
            if (focusId) {
              setEditingField(`bullet:${focusId}`);
              const applyFocus = () => {
                const el = document.getElementById(
                  `bullet-input-${block.id}-${focusId}`
                ) as HTMLTextAreaElement | null;
                if (el) {
                  try {
                    el.focus({ preventScroll: true });
                  } catch {
                    el.focus();
                  }
                  const pos =
                    typeof caretPos === 'number' ? caretPos : el.value.length;
                  try {
                    el.setSelectionRange(pos, pos);
                  } catch {
                    // ignore
                  }
                }
              };
              requestAnimationFrame(() => {
                applyFocus();
                setTimeout(applyFocus, 20);
              });
            }
          };

          return (
            <div className="w-full space-y-1">
              {items.map((item, idx) => {
                const indentLevel = Math.min(3, Math.max(0, item.indent || 0));
                // Hierarchical bullets: indent 0 = •, indent 1 = ◦, indent 2+ = ▪
                const bulletGlyph = indentLevel === 0 ? '•' : indentLevel === 1 ? '◦' : '▪';
                const fieldKey = `bullet:${item.id}`;
                const itemHasRich = hasRichFormatting(item.text);
                const showRendered =
                  editingField !== fieldKey &&
                  Boolean(item.text.trim()) &&
                  (itemHasRich || isHighlighterActive);

                return (
                  <div
                    key={item.id}
                    className="flex items-start gap-2.5 w-full transition-all"
                    style={{ paddingLeft: `${indentLevel * 22}px` }}
                  >
                    <span
                      className="font-bold select-none shrink-0 font-mono transition-transform mt-0.5"
                      style={{
                        color: effectiveThemeColor,
                        fontSize: indentLevel === 0 ? '14px' : indentLevel === 1 ? '12px' : '10px',
                        width: '14px',
                        textAlign: 'center',
                      }}
                    >
                      {bulletGlyph}
                    </span>
                    {showRendered ? (
                      <div
                        data-rich-block-id={block.id}
                        data-rich-item-kind="bullet"
                        data-rich-item-id={item.id}
                        onMouseDown={(e) =>
                          handleRichDivMouseDown(
                            e,
                            item.text,
                            `bullet-input-${block.id}-${item.id}`
                          )
                        }
                        onClick={(e) =>
                          handleRichDivClick(
                            e,
                            () => setEditingField(fieldKey),
                            item.text,
                            `bullet-input-${block.id}-${item.id}`
                          )
                        }
                        style={blockTextStyle}
                        className={`flex-1 text-sm leading-relaxed select-text break-words ${
                          isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
                        } ${blockFontClass} ${darkMode ? 'text-slate-200' : 'text-slate-900'}`}
                        dangerouslySetInnerHTML={{
                          __html: renderOneNoteRichText(item.text, darkMode).html,
                        }}
                      />
                    ) : (
                      <AutoExpandingTextarea
                        darkMode={darkMode}
                        readOnly={isReadMode}
                        id={`bullet-input-${block.id}-${item.id}`}
                        autoFocus={editingField === fieldKey}
                        onFocus={() => setEditingField(fieldKey)}
                        onBlur={() => setEditingField((prev) => (prev === fieldKey ? null : prev))}
                        onSelect={(e) => reportInputSelection(e.currentTarget, 'bullet', item.id)}
                        onMouseUp={(e) => reportInputSelection(e.currentTarget, 'bullet', item.id)}
                        onKeyUp={(e) => reportInputSelection(e.currentTarget, 'bullet', item.id)}
                        value={item.text}
                        onChange={(val) => {
                          // Typing "# ", "## ", "### ", "#### " inside a single-item bullet turns it directly into a bulleted heading
                          if (items.length === 1 && !val.includes('\n')) {
                            const hInBullet = val.match(/^(#{1,6}) ([\s\S]*)$/);
                            if (hInBullet) {
                              const lvl = hInBullet[1].length;
                              const hType = lvl === 1 ? 'h1' : lvl === 2 ? 'h2' : lvl === 3 ? 'h3' : 'h4';
                              const rest = hInBullet[2];
                              setEditingField(hType);
                              onUpdateBlock(block.id, {
                                type: hType,
                                bulleted: true,
                                content: rest,
                                bulletItems: undefined,
                              });
                              requestAnimationFrame(() => {
                                const el = document.getElementById(`heading-input-${block.id}`) as HTMLInputElement | null;
                                if (el) {
                                  el.focus();
                                  try {
                                    el.setSelectionRange(rest.length, rest.length);
                                  } catch {
                                    // ignore
                                  }
                                }
                              });
                              return;
                            }
                          }
                          const next = [...items];
                          next[idx] = { ...item, text: val };
                          updateItems(next);
                        }}
                        onKeyDown={(e) => {
                          if (handleInlineShortcutKeyDown(e, 'bullet', item.id)) return;
                          if (e.key === 'Tab') {
                            e.preventDefault();
                            const next = [...items];
                            if (e.shiftKey) {
                              next[idx] = { ...item, indent: Math.max(0, indentLevel - 1) };
                            } else {
                              next[idx] = { ...item, indent: Math.min(3, indentLevel + 1) };
                            }
                            updateItems(next, item.id);
                            return;
                          }

                          if (e.key === 'Enter' && e.shiftKey) {
                            e.preventDefault();
                            onInsertBlockAfter?.(block.id, 'paragraph');
                            return;
                          }

                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            if (item.text.trim() === '') {
                              // Enter on empty bullet item
                              if (indentLevel > 0) {
                                const next = [...items];
                                next[idx] = { ...item, indent: indentLevel - 1 };
                                updateItems(next, item.id);
                              } else {
                                if (items.length > 1) {
                                  const next = items.filter((_, i) => i !== idx);
                                  updateItems(next, items[Math.max(0, idx - 1)]?.id);
                                  onInsertBlockAfter?.(block.id, 'paragraph');
                                } else {
                                  onUpdateBlock(block.id, { type: 'paragraph', content: '', indent: 0, bulletItems: undefined });
                                }
                              }
                              return;
                            }

                            // Split text at caret cleanly when pressing Enter mid-line
                            const caret = e.currentTarget.selectionStart ?? item.text.length;
                            const before = item.text.slice(0, caret);
                            const after = item.text.slice(caret);
                            const newId = `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                            const next = [...items];
                            next[idx] = { ...item, text: before };
                            next.splice(idx + 1, 0, { id: newId, text: after, indent: indentLevel });
                            updateItems(next, newId);
                            return;
                          }

                          if ((e.key === 'Backspace' || e.key === 'Delete') && item.text === '') {
                            e.preventDefault();
                            if (items.length > 1) {
                              const next = items.filter((_, i) => i !== idx);
                              const prevItem = next[Math.max(0, idx - 1)];
                              updateItems(next, prevItem?.id, prevItem?.text.length ?? 0);
                            } else {
                              onDelete(block.id, { focusPrevious: true });
                            }
                            return;
                          }

                          if (
                            e.key === 'Backspace' &&
                            e.currentTarget.selectionStart === 0 &&
                            e.currentTarget.selectionEnd === 0
                          ) {
                            if (indentLevel > 0) {
                              e.preventDefault();
                              const next = [...items];
                              next[idx] = { ...item, indent: indentLevel - 1 };
                              updateItems(next, item.id, 0);
                            } else if (idx > 0) {
                              e.preventDefault();
                              const prevItem = items[idx - 1];
                              const joinPos = prevItem.text.length;
                              const next = items.filter((_, i) => i !== idx);
                              next[idx - 1] = { ...prevItem, text: prevItem.text + item.text };
                              updateItems(next, prevItem.id, joinPos);
                            } else if (items.length === 1) {
                              e.preventDefault();
                              onUpdateBlock(block.id, {
                                type: 'paragraph',
                                content: item.text,
                                indent: 0,
                                bulletItems: undefined,
                              });
                            }
                          }
                        }}
                        placeholder="List item..."
                        style={blockTextStyle}
                        className={`flex-1 text-sm leading-relaxed ${blockFontClass} ${
                          darkMode ? 'text-slate-200 placeholder:text-slate-500' : 'text-slate-900 placeholder:text-slate-400'
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {block.type === 'numbered' && (() => {
          const rawItems: Array<{ id: string; text: string; indent?: number }> = (block.numberedItems && block.numberedItems.length > 0)
            ? block.numberedItems
            : block.content.includes('\n')
            ? block.content.split('\n').map((line, i) => ({
                id: `num-init-${i}-${block.id}`,
                text: line.replace(/^\s*(?:\d+|[a-z]{1,2}|[ivx]{1,4})[\.\)]\s*/i, ''),
                indent: block.indent || 0,
              }))
            : [{ id: `num-0-${block.id}`, text: block.content.replace(/^\s*(?:\d+|[a-z]{1,2}|[ivx]{1,4})[\.\)]\s*/i, ''), indent: block.indent || 0 }];
          const items: Array<{ id: string; text: string; indent?: number }> =
            rawItems.length > 0 ? rawItems : [{ id: `num-0-${block.id}`, text: '', indent: block.indent || 0 }];

          const effectiveStyle = block.numberedStyle || 'number';
          const effectiveStartOffset =
            typeof block.numberedStart === 'number'
              ? Math.max(0, block.numberedStart - 1)
              : numberedStartOffset;

          // Google Docs / Google Notes hierarchical labels with custom start index & style support
          const computedLabels = computeGoogleNumberedLabels(items, effectiveStartOffset, effectiveStyle);

          const updateNumberedItems = (
            next: typeof items,
            focusId?: string,
            caretPos?: number
          ) => {
            const nextLabels = computeGoogleNumberedLabels(next, effectiveStartOffset, effectiveStyle);
            onUpdateBlock(block.id, {
              numberedItems: next,
              content: next.map((it, idx) => `${nextLabels[idx]} ${it.text}`).join('\n'),
              indent: next[0]?.indent || 0,
            });
            if (focusId) {
              setEditingField(`numbered:${focusId}`);
              const applyFocus = () => {
                const el = document.getElementById(
                  `numbered-input-${block.id}-${focusId}`
                ) as HTMLTextAreaElement | null;
                if (el) {
                  try {
                    el.focus({ preventScroll: true });
                  } catch {
                    el.focus();
                  }
                  const pos = typeof caretPos === 'number' ? caretPos : el.value.length;
                  try {
                    el.setSelectionRange(pos, pos);
                  } catch {
                    // ignore
                  }
                }
              };
              requestAnimationFrame(() => {
                applyFocus();
                setTimeout(applyFocus, 20);
              });
            }
          };

          return (
            <div className="w-full space-y-1">
              {items.map((item, idx) => {
                const indentLevel = Math.min(3, Math.max(0, item.indent ?? (block.indent || 0)));
                const labelText = computedLabels[idx] || `${idx + 1}.`;
                const fieldKey = `numbered:${item.id}`;
                const itemHasRich = hasRichFormatting(item.text);
                const showRendered =
                  editingField !== fieldKey &&
                  Boolean(item.text.trim()) &&
                  (itemHasRich || isHighlighterActive);

                return (
                  <div
                    key={item.id}
                    className="flex items-start gap-2.5 w-full transition-all"
                    style={{ paddingLeft: `${indentLevel * 24}px` }}
                  >
                    <span
                      className={`text-xs font-mono font-bold mt-[3px] shrink-0 select-none text-right min-w-[24px] ${blockFontClass}`}
                      style={blockTextStyle || { color: effectiveThemeColor }}
                    >
                      {labelText}
                    </span>
                    {showRendered ? (
                      <div
                        data-rich-block-id={block.id}
                        data-rich-item-kind="numbered"
                        data-rich-item-id={item.id}
                        onMouseDown={(e) =>
                          handleRichDivMouseDown(
                            e,
                            item.text,
                            `numbered-input-${block.id}-${item.id}`
                          )
                        }
                        onClick={(e) =>
                          handleRichDivClick(
                            e,
                            () => setEditingField(fieldKey),
                            item.text,
                            `numbered-input-${block.id}-${item.id}`
                          )
                        }
                        style={blockTextStyle}
                        className={`flex-1 text-sm leading-relaxed select-text break-words ${
                          isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
                        } ${blockFontClass} ${darkMode ? 'text-slate-200' : 'text-slate-900'}`}
                        dangerouslySetInnerHTML={{
                          __html: renderOneNoteRichText(item.text, darkMode).html,
                        }}
                      />
                    ) : (
                      <AutoExpandingTextarea
                        darkMode={darkMode}
                        readOnly={isReadMode}
                        id={`numbered-input-${block.id}-${item.id}`}
                        autoFocus={editingField === fieldKey}
                        onFocus={() => setEditingField(fieldKey)}
                        onBlur={() => setEditingField((prev) => (prev === fieldKey ? null : prev))}
                        onSelect={(e) => reportInputSelection(e.currentTarget, 'numbered', item.id)}
                        onMouseUp={(e) => reportInputSelection(e.currentTarget, 'numbered', item.id)}
                        onKeyUp={(e) => reportInputSelection(e.currentTarget, 'numbered', item.id)}
                        value={item.text}
                        onChange={(val) => {
                          const next = [...items];
                          next[idx] = { ...item, text: val };
                          updateNumberedItems(next);
                        }}
                        onKeyDown={(e) => {
                          if (handleInlineShortcutKeyDown(e, 'numbered', item.id)) return;
                          if (e.key === 'Tab') {
                            e.preventDefault();
                            const caret = e.currentTarget.selectionStart ?? item.text.length;
                            const next = [...items];
                            if (e.shiftKey) {
                              next[idx] = { ...item, indent: Math.max(0, indentLevel - 1) };
                            } else {
                              // Allow indenting first item through 1. -> a. -> i. (max 2) or +1 deeper than prev item
                              const prevIndent = idx > 0 ? Math.min(3, Math.max(0, items[idx - 1].indent ?? 0)) : 0;
                              const maxAllowed = idx === 0 ? 2 : Math.min(3, prevIndent + 1);
                              next[idx] = { ...item, indent: Math.min(maxAllowed, indentLevel + 1) };
                            }
                            updateNumberedItems(next, item.id, caret);
                            return;
                          }

                          if (e.key === 'Enter' && e.shiftKey) {
                            e.preventDefault();
                            onInsertBlockAfter?.(block.id, 'paragraph');
                            return;
                          }

                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            if (item.text.trim() === '') {
                              // Google Notes Enter on empty item: outdent first, or exit list to paragraph
                              if (indentLevel > 0) {
                                const next = [...items];
                                next[idx] = { ...item, indent: indentLevel - 1 };
                                updateNumberedItems(next, item.id, 0);
                              } else {
                                if (items.length > 1) {
                                  const next = items.filter((_, i) => i !== idx);
                                  updateNumberedItems(next);
                                  onInsertBlockAfter?.(block.id, 'paragraph');
                                } else {
                                  onUpdateBlock(block.id, { type: 'paragraph', content: '', indent: 0, numberedItems: undefined });
                                }
                              }
                              return;
                            }

                            // Split text cleanly at cursor and auto-advance numbering
                            const caret = e.currentTarget.selectionStart ?? item.text.length;
                            const before = item.text.slice(0, caret);
                            const after = item.text.slice(caret);
                            const newId = `num-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                            const next = [...items];
                            next[idx] = { ...item, text: before };
                            next.splice(idx + 1, 0, { id: newId, text: after, indent: indentLevel });
                            updateNumberedItems(next, newId, 0);
                            return;
                          }

                          if ((e.key === 'Backspace' || e.key === 'Delete') && item.text === '') {
                            e.preventDefault();
                            if (items.length > 1) {
                              const next = items.filter((_, i) => i !== idx);
                              const prevItem = next[Math.max(0, idx - 1)];
                              updateNumberedItems(next, prevItem?.id, prevItem?.text.length ?? 0);
                            } else {
                              onDelete(block.id, { focusPrevious: true });
                            }
                            return;
                          }

                          if (
                            e.key === 'Backspace' &&
                            e.currentTarget.selectionStart === 0 &&
                            e.currentTarget.selectionEnd === 0
                          ) {
                            e.preventDefault();
                            if (indentLevel > 0) {
                              // Outdent cleanly even when item has text (Google Notes behavior)
                              const next = [...items];
                              next[idx] = { ...item, indent: indentLevel - 1 };
                              updateNumberedItems(next, item.id, 0);
                            } else if (idx > 0) {
                              // Merge with previous item at caret join point
                              const prevItem = items[idx - 1];
                              const joinPos = prevItem.text.length;
                              const next = items.filter((_, i) => i !== idx);
                              next[idx - 1] = { ...prevItem, text: prevItem.text + item.text };
                              updateNumberedItems(next, prevItem.id, joinPos);
                            } else {
                              // First item at indent 0: convert back to paragraph preserving text
                              onUpdateBlock(block.id, {
                                type: 'paragraph',
                                content: item.text,
                                indent: 0,
                                numberedItems: undefined,
                              });
                            }
                          }
                        }}
                        placeholder="Numbered item..."
                        style={blockTextStyle}
                        className={`flex-1 text-sm leading-relaxed ${blockFontClass} ${
                          darkMode ? 'text-slate-200 placeholder:text-slate-500' : 'text-slate-900 placeholder:text-slate-400'
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {block.type === 'todo' && (() => {
          const items = (block.todoItems && block.todoItems.length > 0)
            ? block.todoItems
            : [{ id: 't-0', text: block.content || '', checked: Boolean(block.checked) }];

          const updateItems = (
            newItems: Array<{ id: string; text: string; checked: boolean }>,
            focusId?: string,
            caretPos?: number
          ) => {
            onUpdateBlock(block.id, {
              todoItems: newItems,
              content: newItems.map((it) => `${it.checked ? '[x] ' : '[ ] '}${it.text}`).join('\n'),
              checked: newItems.every((it) => it.checked),
            });
            if (focusId) {
              setEditingField(`todo:${focusId}`);
              const applyFocus = () => {
                const el = document.getElementById(
                  `todo-input-${block.id}-${focusId}`
                ) as HTMLTextAreaElement | null;
                if (el) {
                  try {
                    el.focus({ preventScroll: true });
                  } catch {
                    el.focus();
                  }
                  const pos = typeof caretPos === 'number' ? caretPos : el.value.length;
                  try {
                    el.setSelectionRange(pos, pos);
                  } catch {
                    // ignore
                  }
                }
              };
              requestAnimationFrame(() => {
                applyFocus();
                setTimeout(applyFocus, 20);
              });
            }
          };

          return (
            <div className="w-full space-y-1">
              {items.map((item, idx) => {
                const fieldKey = `todo:${item.id}`;
                const itemHasRich = hasRichFormatting(item.text);
                const showRendered =
                  editingField !== fieldKey &&
                  Boolean(item.text.trim()) &&
                  (itemHasRich || isHighlighterActive);

                return (
                  <div key={item.id} className="flex items-start gap-2.5 w-full">
                    <button
                      type="button"
                      disabled={isReadMode}
                      onClick={() => {
                        if (isReadMode) return;
                        const next = [...items];
                        next[idx] = { ...item, checked: !item.checked };
                        updateItems(next);
                      }}
                      className={`text-amber-500 shrink-0 mt-0.5 transition ${
                        isReadMode ? 'cursor-default' : 'hover:opacity-80 cursor-pointer'
                      }`}
                    >
                      {item.checked ? (
                        <CheckSquare className="w-4 h-4 fill-amber-500/20 text-amber-500" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 hover:text-amber-400" />
                      )}
                    </button>
                    {showRendered ? (
                      <div
                        data-rich-block-id={block.id}
                        data-rich-item-kind="todo"
                        data-rich-item-id={item.id}
                        onMouseDown={(e) =>
                          handleRichDivMouseDown(
                            e,
                            item.text,
                            `todo-input-${block.id}-${item.id}`
                          )
                        }
                        onClick={(e) =>
                          handleRichDivClick(
                            e,
                            () => setEditingField(fieldKey),
                            item.text,
                            `todo-input-${block.id}-${item.id}`
                          )
                        }
                        style={blockTextStyle}
                        className={`flex-1 text-sm leading-relaxed select-text break-words ${
                          isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
                        } ${blockFontClass} ${
                          item.checked
                            ? darkMode
                              ? 'line-through text-slate-500'
                              : 'line-through text-slate-400'
                            : darkMode
                            ? 'text-slate-200'
                            : 'text-slate-900 font-medium'
                        }`}
                        dangerouslySetInnerHTML={{
                          __html: renderOneNoteRichText(item.text, darkMode).html,
                        }}
                      />
                    ) : (
                      <AutoExpandingTextarea
                        darkMode={darkMode}
                        readOnly={isReadMode}
                        id={`todo-input-${block.id}-${item.id}`}
                        autoFocus={editingField === fieldKey}
                        onFocus={() => setEditingField(fieldKey)}
                        onBlur={() => setEditingField((prev) => (prev === fieldKey ? null : prev))}
                        onSelect={(e) => reportInputSelection(e.currentTarget, 'todo', item.id)}
                        onMouseUp={(e) => reportInputSelection(e.currentTarget, 'todo', item.id)}
                        onKeyUp={(e) => reportInputSelection(e.currentTarget, 'todo', item.id)}
                        value={item.text}
                        onChange={(val) => {
                          const next = [...items];
                          next[idx] = { ...item, text: val };
                          updateItems(next);
                        }}
                        onKeyDown={(e) => {
                          if (handleInlineShortcutKeyDown(e, 'todo', item.id)) return;
                          if (e.key === 'Enter' && e.shiftKey) {
                            e.preventDefault();
                            onInsertBlockAfter?.(block.id, 'paragraph');
                            return;
                          }
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            const newId = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                            const next = [...items];
                            next.splice(idx + 1, 0, { id: newId, text: '', checked: false });
                            updateItems(next, newId);
                            return;
                          }

                          if ((e.key === 'Backspace' || e.key === 'Delete') && item.text === '') {
                            e.preventDefault();
                            if (items.length > 1) {
                              const next = items.filter((_, i) => i !== idx);
                              const prevItem = next[Math.max(0, idx - 1)];
                              updateItems(next, prevItem?.id, prevItem?.text.length ?? 0);
                            } else {
                              onDelete(block.id, { focusPrevious: true });
                            }
                          }
                        }}
                        placeholder="Action item..."
                        style={blockTextStyle}
                        className={`flex-1 text-sm leading-relaxed ${blockFontClass} ${
                          item.checked
                            ? darkMode
                              ? 'line-through text-slate-500'
                              : 'line-through text-slate-400'
                            : darkMode
                            ? 'text-slate-200 placeholder:text-slate-500'
                            : 'text-slate-900 font-medium placeholder:text-slate-400'
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {block.type === 'code' && (
          <CodeEditor
            value={block.content || ''}
            onChange={(val) => onUpdateContent(block.id, val)}
            language={block.language || 'python'}
            onLanguageChange={(lang) => onUpdateBlock(block.id, { language: lang })}
            darkMode={darkMode}
            themeColor={effectiveThemeColor}
            readOnly={isReadMode}
            headerActions={
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (typeof window !== 'undefined') {
                    window.dispatchEvent(
                      new CustomEvent('aether-open-ide', { detail: { blockId: block.id } })
                    );
                  }
                }}
                className={`px-2 py-1 rounded-md text-[10.5px] font-semibold flex items-center gap-1 border transition cursor-pointer ${
                  darkMode
                    ? 'bg-sky-500/15 border-sky-400/30 text-sky-300 hover:bg-sky-500/25'
                    : 'bg-sky-50 border-sky-300 text-sky-700 hover:bg-sky-100'
                }`}
                title="Open this code block in Aether VS Code IDE (live two-way sync)"
              >
                <Code2 className="w-3 h-3" />
                <span className="hidden sm:inline">Open IDE</span>
              </button>
            }
          />
        )}

        {block.type === 'callout' && (
          <div
            className={`p-3.5 rounded-xl border flex items-start gap-3 relative group/callout transition-all ${
              darkMode
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              {(richInfo.hasFormatting || (isHighlighterActive && Boolean(block.content.trim()))) &&
                !isEditingCalloutMath ? (
                <div
                  data-rich-block-id={block.id}
                  className={`text-xs sm:text-sm font-medium leading-relaxed select-text break-words ${
                    isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
                  } ${blockFontClass}`}
                  style={blockTextStyle}
                  onMouseDown={(e) =>
                    handleRichDivMouseDown(e, block.content, `callout-input-${block.id}`)
                  }
                  onClick={(e) =>
                    handleRichDivClick(
                      e,
                      () => setIsEditingCalloutMath(true),
                      block.content,
                      `callout-input-${block.id}`
                    )
                  }
                  dangerouslySetInnerHTML={{ __html: block.content ? richInfo.html : '' }}
                  title={
                    isReadMode
                      ? undefined
                      : isHighlighterActive
                      ? 'Drag across text to highlight'
                      : 'Click to edit text or formula'
                  }
                />
              ) : (
                <AutoExpandingTextarea
                  id={`callout-input-${block.id}`}
                  darkMode={darkMode}
                  readOnly={isReadMode}
                  value={block.content}
                  autoFocus={isEditingCalloutMath}
                  onFocus={() => setIsEditingCalloutMath(true)}
                  onBlur={() => setIsEditingCalloutMath(false)}
                  onSelect={(e) => reportInputSelection(e.currentTarget)}
                  onMouseUp={(e) => reportInputSelection(e.currentTarget)}
                  onKeyUp={(e) => reportInputSelection(e.currentTarget)}
                  onChange={(val) => onUpdateContent(block.id, val)}
                  onKeyDown={handleKeyDown}
                  placeholder="Highlighted principle, mathematical formula, or conceptual note..."
                  style={blockTextStyle}
                  className={`text-xs sm:text-sm font-medium leading-relaxed placeholder:opacity-40 ${blockFontClass} ${
                    darkMode ? 'text-amber-200 placeholder:text-amber-200/40' : 'text-amber-950 placeholder:text-amber-950/40'
                  }`}
                />
              )}
            </div>
            {richInfo.hasFormatting && !isHighlighterActive && (
              <button
                type="button"
                aria-hidden={isReadMode || undefined}
                tabIndex={isReadMode ? -1 : undefined}
                onClick={
                  isReadMode
                    ? undefined
                    : (e) => {
                        e.stopPropagation();
                        setIsEditingCalloutMath(!isEditingCalloutMath);
                      }
                }
                className={`${
                  isReadMode
                    ? 'opacity-0 invisible pointer-events-none'
                    : 'opacity-0 group-hover/callout:opacity-100'
                } px-1.5 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider flex items-center gap-1 border transition shrink-0 select-none ${
                  isEditingCalloutMath
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                    : 'bg-white/10 text-slate-300 border-white/10 hover:bg-white/20'
                }`}
                title={isEditingCalloutMath ? 'Render formatted text' : 'Edit raw Markdown / LaTeX'}
              >
                {richInfo.hasMath ? (
                  <Sigma className="w-3 h-3 text-amber-400" />
                ) : (
                  <Pencil className="w-2.5 h-2.5 text-amber-400" />
                )}
                <span>{isEditingCalloutMath ? 'Render' : 'Edit'}</span>
              </button>
            )}
          </div>
        )}

        {block.type === 'quote' && (
          <div
            className={`pl-4 border-l-2 border-amber-500 italic relative group/quote ${
              darkMode ? 'text-slate-300' : 'text-slate-800'
            }`}
          >
            {(richInfo.hasFormatting || (isHighlighterActive && Boolean(block.content.trim()))) &&
              !isEditingQuoteMath ? (
              <div
                data-rich-block-id={block.id}
                className={`text-xs sm:text-sm leading-relaxed select-text py-0.5 break-words ${
                  isHighlighterActive ? 'cursor-crosshair' : 'cursor-text'
                } ${blockFontClass}`}
                style={blockTextStyle}
                onMouseDown={(e) =>
                  handleRichDivMouseDown(e, block.content, `quote-input-${block.id}`)
                }
                onClick={(e) =>
                  handleRichDivClick(
                    e,
                    () => setIsEditingQuoteMath(true),
                    block.content,
                    `quote-input-${block.id}`
                  )
                }
                dangerouslySetInnerHTML={{ __html: block.content ? richInfo.html : '' }}
                title={
                  isReadMode
                    ? undefined
                    : isHighlighterActive
                    ? 'Drag across text to highlight'
                    : 'Click to edit text or formula'
                }
              />
            ) : (
              <AutoExpandingTextarea
                id={`quote-input-${block.id}`}
                darkMode={darkMode}
                readOnly={isReadMode}
                value={block.content}
                autoFocus={isEditingQuoteMath}
                onFocus={() => setIsEditingQuoteMath(true)}
                onBlur={() => setIsEditingQuoteMath(false)}
                onSelect={(e) => reportInputSelection(e.currentTarget)}
                onMouseUp={(e) => reportInputSelection(e.currentTarget)}
                onKeyUp={(e) => reportInputSelection(e.currentTarget)}
                onChange={(val) => onUpdateContent(block.id, val)}
                onKeyDown={handleKeyDown}
                placeholder="Write quote or insight..."
                style={blockTextStyle}
                className={`text-xs sm:text-sm leading-relaxed placeholder:opacity-40 ${blockFontClass} ${
                  darkMode ? 'text-slate-300 placeholder:text-slate-500' : 'text-slate-800 placeholder:text-slate-400'
                }`}
              />
            )}
            {!isReadMode && richInfo.hasFormatting && !isHighlighterActive && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsEditingQuoteMath(!isEditingQuoteMath);
                }}
                className={`absolute right-0 top-0 opacity-0 group-hover/quote:opacity-100 px-1.5 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider flex items-center gap-1 border transition select-none ${
                  isEditingQuoteMath
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                    : 'bg-white/10 text-slate-300 border-white/10 hover:bg-white/20'
                }`}
                title={isEditingQuoteMath ? 'Render formatted text' : 'Edit raw Markdown / LaTeX'}
              >
                {richInfo.hasMath ? (
                  <Sigma className="w-3 h-3 text-amber-400" />
                ) : (
                  <Pencil className="w-2.5 h-2.5 text-amber-400" />
                )}
                <span>{isEditingQuoteMath ? 'Render' : 'Edit'}</span>
              </button>
            )}
          </div>
        )}

        {/* 8b. INTERACTIVE DIAGRAM BLOCK (Shapes & Arrows Canvas) */}
        {block.type === 'diagram' && (
          <DiagramBlock
            blockId={block.id}
            data={block.diagramData}
            darkMode={darkMode}
            accentColor={effectiveThemeColor}
            onChange={handleDiagramChange}
          />
        )}

        {/* 8c. NOTEWISE-STYLE FREEHAND DRAWING CANVAS BLOCK */}
        {block.type === 'drawing' && (
          <DrawingCanvasBlock
            blockId={block.id}
            data={block.drawingData}
            darkMode={darkMode}
            accentColor={effectiveThemeColor}
            onChange={handleDrawingChange}
          />
        )}

        {/* 9. MATHEMATICAL FORMULATION / FORMULA BLOCK */}
        {block.type === 'math' && (
          <div
            className={`rounded-xl border shadow-sm transition-all overflow-hidden ${
              darkMode
                ? 'bg-[#181b26] border-violet-500/30 shadow-black/40'
                : 'bg-white border-violet-200 shadow-violet-100/50'
            }`}
          >
            {/* Math Header Bar */}
            <div
              className={`px-3 py-2 border-b flex items-center justify-between text-xs select-none ${
                darkMode ? 'bg-[#141722] border-violet-500/20 text-slate-300' : 'bg-violet-50/70 border-violet-200 text-slate-700'
              }`}
            >
              <div className="flex items-center gap-2 font-mono">
                <Sigma className="w-3.5 h-3.5 shrink-0" style={{ color: effectiveThemeColor }} />
                <input
                  type="text"
                  readOnly={isReadMode}
                  value={block.sideBlockName ?? 'Mathematical Formulation'}
                  onChange={isReadMode ? undefined : (e) => onUpdateBlock(block.id, { sideBlockName: e.target.value })}
                  placeholder={isReadMode ? '' : 'Mathematical Formulation'}
                  title={isReadMode ? undefined : 'Click to edit block name'}
                  className={`font-mono font-semibold uppercase tracking-wider text-[11px] bg-transparent focus:outline-none rounded px-1 -ml-1 transition max-w-[180px] sm:max-w-none ${
                    isReadMode ? 'caret-transparent cursor-text select-text' : 'focus:ring-1 focus:ring-slate-400 hover:opacity-90'
                  }`}
                  style={{ color: effectiveThemeColor }}
                />
              </div>

              <div className="flex items-center gap-1.5 relative">
                {/* Math Presets Button & Dropdown */}
                {!isReadMode && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsMathPresetsOpen(!isMathPresetsOpen)}
                    className={`px-2 py-1 rounded text-[11px] font-sans flex items-center gap-1 transition border ${
                      darkMode
                        ? 'bg-slate-800/80 border-slate-700 text-slate-200 hover:text-white hover:bg-slate-700'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100 shadow-xs'
                    }`}
                    title="Insert common formula preset"
                  >
                    <Sparkles className="w-3 h-3 text-violet-400" />
                    <span>Presets</span>
                  </button>

                  {isMathPresetsOpen && (
                    <div
                      className={`absolute right-0 top-full mt-1 w-64 rounded-xl border p-1.5 shadow-2xl z-50 text-xs ${
                        darkMode ? 'bg-slate-900 border-slate-700 text-slate-200 shadow-black/90' : 'bg-white border-slate-200 text-slate-800 shadow-slate-300/60'
                      }`}
                    >
                      <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider opacity-60 font-semibold border-b border-inherit mb-1">
                        Formula Presets
                      </div>
                      <div className="max-h-60 overflow-y-auto space-y-0.5">
                        {MATH_PRESETS.map((preset) => (
                          <button
                            key={preset.name}
                            type="button"
                            onClick={() => {
                              onUpdateContent(block.id, preset.latex);
                              onUpdateBlock(block.id, { sideBlockName: preset.name });
                              setIsMathPresetsOpen(false);
                            }}
                            className={`w-full text-left px-2 py-1.5 rounded-lg transition flex flex-col ${
                              darkMode ? 'hover:bg-slate-800 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                            }`}
                          >
                            <span className="font-semibold text-violet-400 text-xs">{preset.name}</span>
                            <span className="text-[10px] opacity-60 truncate">{preset.description}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                )}

                {/* Copy LaTeX Button */}
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(block.content || '');
                    setIsCopiedMath(true);
                    setTimeout(() => setIsCopiedMath(false), 1500);
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-sans flex items-center gap-1 transition border ${
                    darkMode
                      ? 'bg-slate-800/80 border-slate-700 text-slate-200 hover:text-white hover:bg-slate-700'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100 shadow-xs'
                  }`}
                  title="Copy LaTeX formula code"
                >
                  {isCopiedMath ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{isCopiedMath ? 'Copied' : 'LaTeX'}</span>
                </button>
              </div>
            </div>

            {/* Rendered Math Formula Display */}
            <div className={`p-4 sm:p-6 flex items-center justify-center overflow-x-auto min-h-[90px] select-text ${
              darkMode ? 'bg-slate-950/40 text-slate-100' : 'bg-slate-50/50 text-slate-900'
            }`}>
              <div
                className="text-base sm:text-lg"
                dangerouslySetInnerHTML={{
                  __html: renderKatex(
                    normalizeMathExpression(
                      block.content || '\\operatorname{Attention}(Q, K, V) = \\operatorname{Softmax}\\left(\\frac{Q K^T}{\\sqrt{d_k}}\\right) V'
                    ),
                    true
                  ),
                }}
              />
            </div>

            {/* LaTeX / Formula Input Editor */}
            {!isReadMode && (
            <div className={`p-2.5 border-t text-xs flex items-center gap-2 ${
              darkMode ? 'bg-[#151824] border-slate-800' : 'bg-slate-100/70 border-slate-200'
            }`}>
              <span className="font-mono text-[10px] opacity-50 uppercase tracking-wider shrink-0 select-none">
                LaTeX:
              </span>
              <input
                type="text"
                value={block.content}
                onChange={(e) => onUpdateContent(block.id, e.target.value)}
                placeholder="Enter LaTeX formula or math expression (e.g. \text{Attention}(Q, K, V) = ...)"
                className={`flex-1 bg-transparent font-mono text-xs focus:outline-none focus:ring-1 focus:ring-violet-400 rounded px-1.5 py-0.5 ${
                  darkMode ? 'text-violet-300 placeholder:text-slate-600' : 'text-violet-900 placeholder:text-slate-400'
                }`}
              />
            </div>
            )}
          </div>
        )}

        {/* 8. INTERACTIVE TABLE BLOCK (Native OneNote UI, Solid Notebook Grid, No Liquid Glass) */}
        {block.type === 'table' && (
          <div
            data-table-block="true"
            className={`onenote-table-block rounded-xl border overflow-hidden shadow-sm no-lift no-tilt transition ${
              darkMode
                ? 'bg-[#1a1e2d] border-slate-700/80 text-slate-200 shadow-black/40'
                : 'bg-white border-slate-300 text-slate-800 shadow-slate-200/50'
            }`}
          >
            {/* Table Header & Controls Bar */}
            <div
              className={`px-2.5 sm:px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs font-mono select-none ${
                darkMode ? 'bg-[#151824] border-slate-700/80 text-slate-300' : 'bg-slate-100 border-slate-300 text-slate-700'
              }`}
            >
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                <TableIcon className="w-3.5 h-3.5 shrink-0" style={{ color: effectiveThemeColor }} />
                <input
                  type="text"
                  readOnly={isReadMode}
                  value={block.sideBlockName ?? 'Interactive Table'}
                  onChange={isReadMode ? undefined : (e) => onUpdateBlock(block.id, { sideBlockName: e.target.value })}
                  placeholder={isReadMode ? '' : 'Interactive Table'}
                  title={isReadMode ? undefined : 'Click to edit table name'}
                  className={`font-semibold uppercase tracking-wider text-[11px] bg-transparent focus:outline-none rounded px-1 -ml-1 transition min-w-0 flex-1 max-w-[160px] sm:max-w-[230px] truncate ${
                    isReadMode ? 'caret-transparent cursor-text select-text' : 'focus:ring-1 focus:ring-slate-400 hover:opacity-90'
                  }`}
                  style={{ color: effectiveThemeColor }}
                />
                <span className="text-[10px] opacity-60 shrink-0 whitespace-nowrap font-sans tabular-nums">
                  <span className="sm:hidden">
                    ({(block.tableRows || []).length}×{(block.tableHeaders || []).length})
                  </span>
                  <span className="hidden sm:inline">
                    ({(block.tableRows || []).length} rows × {(block.tableHeaders || []).length} cols)
                  </span>
                </span>
              </div>
              {!isReadMode && (
              <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsTableMultiSelectMode((prev) => {
                      const next = !prev;
                      if (!next) {
                        setSelectedTableCells([]);
                        setTableSelectionAnchor(null);
                      } else {
                        setEditingField(null);
                      }
                      return next;
                    });
                  }}
                  className={`adaptive-icon-btn px-2 py-1 rounded text-[11px] font-sans flex items-center gap-1 transition border cursor-pointer shrink-0 ${
                    isTableMultiSelectMode || selectedTableCells.length > 0
                      ? 'font-semibold shadow-xs'
                      : darkMode
                      ? 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-white hover:bg-slate-700'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100 shadow-xs'
                  }`}
                  style={
                    isTableMultiSelectMode || selectedTableCells.length > 0
                      ? {
                          backgroundColor: `${effectiveThemeColor}24`,
                          borderColor: `${effectiveThemeColor}70`,
                          color: darkMode ? '#ffffff' : effectiveThemeColor,
                        }
                      : undefined
                  }
                  title="Multi-select cells (click & drag, Shift+click, or Ctrl/Cmd+click)"
                  aria-label="Multi-select cells"
                >
                  <CheckSquare className="w-3 h-3 shrink-0" style={{ color: effectiveThemeColor }} />
                  <span className="mobile-hide-icon-text adaptive-icon-label">
                    {selectedTableCells.length > 0
                      ? `Selected (${selectedTableCells.length})`
                      : isTableMultiSelectMode
                      ? 'Selecting Cells'
                      : 'Select Cells'}
                  </span>
                </button>
                {Boolean(block.tableColWidths && block.tableColWidths.some((w) => w > 0)) && (
                  <button
                    type="button"
                    onClick={fitTableToContainer}
                    className={`px-2 py-1 rounded text-[11px] font-sans flex items-center gap-1 transition border cursor-pointer shrink-0 whitespace-nowrap ${
                      darkMode
                        ? 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-white hover:bg-slate-700'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100 shadow-xs'
                    }`}
                    title="Reset all columns to equal width"
                  >
                    <span className="sm:hidden">Reset</span>
                    <span className="hidden sm:inline">Reset Widths</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const headers = [...(block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'])];
                    const rows = (block.tableRows || [['', '', '']]).map((r) => [...r, '']);
                    headers.push(`Column ${headers.length + 1}`);
                    onUpdateBlock(block.id, {
                      tableHeaders: headers,
                      tableRows: rows,
                      tableColWidths: undefined,
                    });
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-sans flex items-center gap-1 transition border cursor-pointer shrink-0 whitespace-nowrap ${
                    darkMode
                      ? 'bg-slate-800/80 border-slate-700 text-slate-200 hover:text-white hover:bg-slate-700'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100 shadow-xs'
                  }`}
                  title="Add new column to table"
                  aria-label="Add column"
                >
                  <Plus className="w-3 h-3 shrink-0" style={{ color: effectiveThemeColor }} />
                  <span className="sm:hidden">Col</span>
                  <span className="hidden sm:inline">Column</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const headers = block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'];
                    const rows = [...(block.tableRows || [['', '', '']])];
                    rows.push(new Array(headers.length).fill(''));
                    const nextRowHeights = block.tableRowHeights ? [...block.tableRowHeights, 0] : undefined;
                    onUpdateBlock(block.id, {
                      tableHeaders: headers,
                      tableRows: rows,
                      ...(nextRowHeights ? { tableRowHeights: nextRowHeights } : {}),
                    });
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-sans flex items-center gap-1 transition border cursor-pointer shrink-0 whitespace-nowrap ${
                    darkMode
                      ? 'bg-slate-800/80 border-slate-700 text-slate-200 hover:text-white hover:bg-slate-700'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100 shadow-xs'
                  }`}
                  title="Add new row to table"
                  aria-label="Add row"
                >
                  <Plus className="w-3 h-3 shrink-0" style={{ color: effectiveThemeColor }} />
                  <span>Row</span>
                </button>
              </div>
              )}
            </div>

            {/* Multi-Cell Selection Batch Action Bar */}
            {!isReadMode && (isTableMultiSelectMode || selectedTableCells.length > 0) && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b text-[11px] select-none ${
                  darkMode
                    ? 'bg-slate-900/70 border-slate-800 text-slate-200'
                    : 'bg-slate-50/95 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold" style={{ color: effectiveThemeColor }}>
                    {selectedTableCells.length > 0
                      ? `${selectedTableCells.length} cell${selectedTableCells.length === 1 ? '' : 's'} selected`
                      : 'Drag across cells, Shift+Click range, or Ctrl/Cmd+Click to multi-select'}
                  </span>
                  <button
                    type="button"
                    onClick={handleSelectAllTableCells}
                    className={`px-1.5 py-0.5 rounded border text-[10.5px] transition cursor-pointer ${
                      darkMode
                        ? 'border-white/15 bg-white/5 hover:bg-white/10 text-slate-200'
                        : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    Select All
                  </button>
                </div>

                {selectedTableCells.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <div className="flex items-center gap-1 pr-1.5 border-r border-inherit">
                      {TABLE_CELL_PALETTE.map((pal) => (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => handleApplyColorToCells(selectedTableCells, pal.id)}
                          className="p-1 rounded hover:scale-110 active:scale-95 transition cursor-pointer"
                          title={`Fill ${selectedTableCells.length} cells with ${pal.name}`}
                        >
                          <span
                            className="block w-3.5 h-3.5 rounded-full border border-white/25"
                            style={{ backgroundColor: pal.dotColor }}
                          />
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => handleApplyColorToCells(selectedTableCells, null)}
                        className="p-1 rounded text-slate-400 hover:text-rose-400 transition cursor-pointer"
                        title="Clear highlight color on selected cells"
                      >
                        <RemoveFormatting className="w-3 h-3" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopySelectedCells}
                      className={`adaptive-icon-btn px-2 py-0.5 rounded border text-[10.5px] flex items-center gap-1 transition cursor-pointer ${
                        darkMode
                          ? 'border-white/15 bg-white/5 hover:bg-white/10 text-slate-200'
                          : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-700'
                      }`}
                      title="Copy selected cells as tab-separated values"
                      aria-label="Copy selected cells"
                    >
                      {copiedTableCellsNotice ? (
                        <Check className="w-3 h-3 shrink-0 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3 shrink-0" />
                      )}
                      <span className="mobile-hide-icon-text adaptive-icon-label">
                        {copiedTableCellsNotice ? 'Copied' : 'Copy'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleClearCellsContent(selectedTableCells)}
                      className={`adaptive-icon-btn px-2 py-0.5 rounded border text-[10.5px] flex items-center gap-1 transition cursor-pointer ${
                        darkMode
                          ? 'border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200'
                          : 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800'
                      }`}
                      title="Clear text in all selected cells"
                      aria-label="Clear selected cells text"
                    >
                      <Eraser className="w-3 h-3 shrink-0" />
                      <span className="mobile-hide-icon-text adaptive-icon-label">Clear Text</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTableCells([]);
                        setTableSelectionAnchor(null);
                        setIsTableMultiSelectMode(false);
                      }}
                      className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                      title="Clear selection"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Responsive Table Grid — always fits 100% edge-to-edge with zero scrollbar */}
            {(() => {
              const headers = block.tableHeaders || ['Column 1', 'Column 2', 'Column 3'];
              const rows = block.tableRows || [['', '', '']];
              const effectiveColWidths = liveColWidths ?? block.tableColWidths;
              const hasCustomColWidths = Boolean(
                effectiveColWidths && effectiveColWidths.some((w) => typeof w === 'number' && w > 0)
              );
              const effectiveRowHeights = liveRowHeights ?? block.tableRowHeights;
              const effectiveHeaderH = liveHeaderHeight ?? block.tableHeaderHeight;
              const totalCols = headers.length;
              const totalRows = rows.length;
              // Normalize any custom column widths into exact percentages summing to 100% so the table never overflows or shows a scrollbar
              const colPercentages: number[] = (() => {
                if (!hasCustomColWidths) {
                  return headers.map(() => 100 / Math.max(1, totalCols));
                }
                const rawWeights = headers.map((_, idx) => {
                  const w = effectiveColWidths?.[idx];
                  return typeof w === 'number' && w > 0 ? w : 140;
                });
                const sum = rawWeights.reduce((acc, w) => acc + w, 0) || 1;
                return rawWeights.map((w) => (w / sum) * 100);
              })();

              return (
                <div
                  ref={tableScrollWrapRef}
                  data-lenis-prevent-horizontal={totalCols >= 3 ? 'true' : undefined}
                  className={`${
                    totalCols >= 3
                      ? 'overflow-x-auto no-scrollbar sm:overflow-hidden'
                      : 'overflow-hidden'
                  } w-full py-1`}
                >
                  <table
                    ref={tableElementRef}
                    className={`table-fixed w-full border-separate border-spacing-0 text-left text-xs sm:text-sm ${
                      totalCols >= 3 ? 'onenote-table-wide-mobile' : ''
                    }`}
                    style={
                      totalCols >= 3
                        ? ({ '--table-cols': totalCols } as React.CSSProperties)
                        : undefined
                    }
                    onPointerLeave={() => {
                      setHoveredTableColEdge(null);
                      setHoveredTableRowEdge(null);
                    }}
                    onContextMenu={(e) => {
                      const cell = (e.target as HTMLElement | null)?.closest('th, td');
                      if (!cell) {
                        openTableContextMenu(e, 'th-0', 0, true);
                      }
                    }}
                  >
                    <colgroup>
                      {colPercentages.map((pct, cIdx) => (
                        <col key={cIdx} style={{ width: `${pct}%` }} />
                      ))}
                    </colgroup>
                    <thead>
                      <tr
                        className={darkMode ? 'bg-slate-900/80' : 'bg-slate-100/90'}
                        style={effectiveHeaderH && effectiveHeaderH > 0 ? { height: `${effectiveHeaderH}px` } : undefined}
                      >
                        {headers.map((header, colIdx) => {
                          const cellKey = `th-${colIdx}`;
                          const isCellSelected = selectedTableCells.includes(cellKey);
                          const customStyle = getCustomCellStyle(cellKey, true);
                          const thStyle: React.CSSProperties = {
                            ...customStyle,
                            ...(effectiveHeaderH && effectiveHeaderH > 0 ? { height: `${effectiveHeaderH}px` } : {}),
                            ...(isCellSelected
                              ? {
                                  boxShadow: `inset 0 0 0 2px ${effectiveThemeColor}`,
                                  backgroundColor:
                                    customStyle?.backgroundColor ||
                                    hexToRgba(effectiveThemeColor, darkMode ? 0.2 : 0.14),
                                }
                              : {}),
                          };

                          const handleRightClick = (e: React.MouseEvent) => {
                            openTableContextMenu(e, cellKey, colIdx, true);
                          };

                          const isResizingThisCol =
                            activeTableResize?.kind === 'col' && activeTableResize.index === colIdx;
                          const isResizingHeader = activeTableResize?.kind === 'header';
                          const isLastColCell = colIdx === totalCols - 1;

                          return (
                            <th
                              key={colIdx}
                              onPointerDown={(e) => handleTableCellPointerDown(e, -1, colIdx)}
                              onPointerEnter={() => handleTableCellPointerEnter(-1, colIdx)}
                              onDragOver={(e) => handleColDragOver(e, colIdx)}
                              onDrop={(e) => handleColDrop(e, colIdx)}
                              onContextMenu={handleRightClick}
                              style={thStyle}
                              title="Shift/Ctrl+click to multi-select | Right-click for options | Drag borders to resize"
                              className={`group/th p-2 sm:p-2.5 font-semibold text-xs relative border-b border-r last:border-r-0 border-inherit min-w-0 overflow-hidden transition-colors ${
                                isTableMultiSelectMode ? 'select-none cursor-cell' : ''
                              } ${
                                draggedColIdx === colIdx
                                  ? 'opacity-30'
                                  : dragOverColIdx === colIdx
                                  ? darkMode
                                    ? 'ring-2 ring-cyan-400 bg-cyan-500/10'
                                    : 'ring-2 ring-cyan-500 bg-cyan-50'
                                  : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                {/* Column Drag Handle: hold with left click and drag to reorder column */}
                                <div
                                  draggable={true}
                                  onDragStart={(e) => handleColDragStart(e, colIdx)}
                                  onDragEnd={handleColDragEnd}
                                  className="cursor-grab active:cursor-grabbing p-0.5 rounded text-slate-400 hover:text-cyan-400 opacity-60 hover:opacity-100 transition shrink-0 select-none"
                                  title={`Hold left click and drag to move Column ${colIdx + 1}`}
                                >
                                  <GripVertical className="w-3 h-3" />
                                </div>

                                {editingField !== `tbl-th-${colIdx}` && hasRichFormatting(header) ? (
                                  <div
                                    onMouseDown={(e) =>
                                      handleRichDivMouseDown(
                                        e,
                                        header,
                                        `tbl-${block.id}-th-${colIdx}`
                                      )
                                    }
                                    onClick={(e) =>
                                      handleRichDivClick(
                                        e,
                                        () => setEditingField(`tbl-th-${colIdx}`),
                                        header,
                                        `tbl-${block.id}-th-${colIdx}`
                                      )
                                    }
                                    onContextMenu={handleRightClick}
                                    className="w-full min-w-0 rounded px-1 py-0.5 font-bold cursor-text text-xs leading-snug break-words"
                                    style={{ color: customStyle?.color || effectiveThemeColor }}
                                    dangerouslySetInnerHTML={{
                                      __html: renderOneNoteRichText(header, darkMode).html,
                                    }}
                                  />
                                ) : (
                                  <LiveMarkdownInput
                                    darkMode={darkMode}
                                    value={header}
                                    autoFocus={editingField === `tbl-th-${colIdx}`}
                                    onFocus={() => setEditingField(`tbl-th-${colIdx}`)}
                                    onBlur={() =>
                                      setEditingField((prev) => (prev === `tbl-th-${colIdx}` ? null : prev))
                                    }
                                    onContextMenu={handleRightClick}
                                    onChange={(nextHeader) => {
                                      const newHeaders = [...headers];
                                      newHeaders[colIdx] = nextHeader;
                                      onUpdateBlock(block.id, { tableHeaders: newHeaders });
                                    }}
                                    onKeyDown={(e) => {
                                      // Markdown inline shortcuts inside table headers (Ctrl/Cmd + B / I / E / Shift+X / Shift+H)
                                      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
                                        const k = e.key.toLowerCase();
                                        let act: InlineFormatAction | null = null;
                                        if (k === 'b' && !e.shiftKey) act = { type: 'bold' };
                                        else if (k === 'i' && !e.shiftKey) act = { type: 'italic' };
                                        else if (k === 'e' && !e.shiftKey) act = { type: 'code' };
                                        else if (k === 'x' && e.shiftKey) act = { type: 'strike' };
                                        else if (k === 'h' && e.shiftKey) act = { type: 'highlight', value: highlighterColor };
                                        if (act) {
                                          const el = e.currentTarget;
                                          const s = el.selectionStart ?? 0;
                                          const en = el.selectionEnd ?? 0;
                                          if (en > s) {
                                            e.preventDefault();
                                            const res = applyInlineFormatToRaw(header, s, en, act);
                                            const newHeaders = [...headers];
                                            newHeaders[colIdx] = res.text;
                                            onUpdateBlock(block.id, { tableHeaders: newHeaders });
                                            requestAnimationFrame(() => {
                                              try {
                                                el.focus();
                                                el.setSelectionRange(res.nextStart, res.nextEnd);
                                              } catch {
                                                // ignore
                                              }
                                            });
                                            return;
                                          }
                                        }
                                      }
                                      if (e.key === 'Enter' && e.shiftKey) {
                                        e.preventDefault();
                                        onInsertBlockAfter?.(block.id, 'paragraph');
                                        return;
                                      }
                                      if (e.key === 'Tab') {
                                        e.preventDefault();
                                        const focusTarget = (fieldKey: string, elId: string) => {
                                          setEditingField(fieldKey);
                                          requestAnimationFrame(() => {
                                            setTimeout(() => document.getElementById(elId)?.focus(), 15);
                                          });
                                        };
                                        if (e.shiftKey) {
                                          if (colIdx > 0) {
                                            focusTarget(`tbl-th-${colIdx - 1}`, `tbl-${block.id}-th-${colIdx - 1}`);
                                          }
                                        } else if (colIdx < headers.length - 1) {
                                          focusTarget(`tbl-th-${colIdx + 1}`, `tbl-${block.id}-th-${colIdx + 1}`);
                                        } else {
                                          focusTarget('tbl-td-0-0', `tbl-${block.id}-cell-0-0`);
                                        }
                                      }
                                    }}
                                    id={`tbl-${block.id}-th-${colIdx}`}
                                    className="w-full min-w-0 bg-transparent focus:outline-none focus:ring-1 focus:ring-slate-400 rounded px-1 py-0.5 font-bold text-xs"
                                    style={{ color: customStyle?.color || effectiveThemeColor }}
                                    placeholder={`Column ${colIdx + 1}`}
                                  />
                                )}
                                {headers.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteColAt(colIdx)}
                                    className="opacity-0 group-hover/th:opacity-100 transition p-0.5 rounded hover:text-red-400 text-slate-400 shrink-0"
                                    title="Delete column"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                )}
                              </div>

                              {/* Proximity column-edge resize hit-zone: illuminates entire column border with luminous accent glow */}
                              {!isLastColCell && (() => {
                                const isColGlowing = isResizingThisCol || hoveredTableColEdge === colIdx;
                                return (
                                  <div
                                    onPointerEnter={() => setHoveredTableColEdge(colIdx)}
                                    onPointerLeave={() =>
                                      setHoveredTableColEdge((prev) => (prev === colIdx ? null : prev))
                                    }
                                    onPointerDown={(e) => startTableColResize(e, colIdx)}
                                    onDoubleClick={(e) => {
                                      e.stopPropagation();
                                      resetTableColWidth(colIdx);
                                    }}
                                    className="group/colres absolute top-0 -right-[6px] bottom-0 w-[12px] cursor-col-resize z-30 select-none flex items-center justify-center"
                                    title="Drag to resize column (double-click to reset)"
                                  >
                                    <div
                                      className={`h-full rounded-full transition-all duration-150 ${
                                        isColGlowing ? 'w-[2.5px] opacity-100' : 'w-[1px] opacity-0'
                                      }`}
                                      style={{
                                        backgroundColor: effectiveThemeColor,
                                        boxShadow: isColGlowing
                                          ? `0 0 10px ${effectiveThemeColor}, 0 0 3px ${effectiveThemeColor}`
                                          : 'none',
                                      }}
                                    />
                                    {isColGlowing && (
                                      <span
                                        className="pointer-events-none absolute top-1/2 -translate-y-1/2 w-[5px] h-4 rounded-full opacity-95"
                                        style={{
                                          backgroundColor: effectiveThemeColor,
                                          boxShadow: `0 0 12px ${effectiveThemeColor}, inset 0 0 0 1px rgba(255,255,255,0.6)`,
                                        }}
                                      />
                                    )}
                                  </div>
                                );
                              })()}

                              {/* Proximity header-bottom row resize hit-zone: illuminates entire header divider */}
                              {(() => {
                                const isHeaderRowGlowing = isResizingHeader || hoveredTableRowEdge === 'header';
                                return (
                                  <div
                                    onPointerEnter={() => setHoveredTableRowEdge('header')}
                                    onPointerLeave={() =>
                                      setHoveredTableRowEdge((prev) => (prev === 'header' ? null : prev))
                                    }
                                    onPointerDown={startTableHeaderResize}
                                    onDoubleClick={(e) => {
                                      e.stopPropagation();
                                      onUpdateBlock(block.id, { tableHeaderHeight: undefined });
                                    }}
                                    className="group/rowres absolute left-0 right-0 -bottom-[6px] h-[12px] cursor-row-resize z-20 select-none flex items-center justify-center"
                                    title="Drag to resize header height (double-click to reset)"
                                  >
                                    <div
                                      className={`w-full rounded-full transition-all duration-150 ${
                                        isHeaderRowGlowing ? 'h-[2.5px] opacity-100' : 'h-[1px] opacity-0'
                                      }`}
                                      style={{
                                        backgroundColor: effectiveThemeColor,
                                        boxShadow: isHeaderRowGlowing
                                          ? `0 0 10px ${effectiveThemeColor}, 0 0 3px ${effectiveThemeColor}`
                                          : 'none',
                                      }}
                                    />
                                  </div>
                                );
                              })()}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, rowIdx) => {
                        const rowH = effectiveRowHeights?.[rowIdx];
                        const isResizingThisRow =
                          activeTableResize?.kind === 'row' && activeTableResize.index === rowIdx;

                        return (
                          <tr
                            key={rowIdx}
                            onDragOver={(e) => handleRowDragOver(e, rowIdx)}
                            onDrop={(e) => handleRowDrop(e, rowIdx)}
                            style={rowH && rowH > 0 ? { height: `${rowH}px` } : undefined}
                            className={`group/tr transition-colors ${
                              draggedRowIdx === rowIdx
                                ? 'opacity-30'
                                : dragOverRowIdx === rowIdx
                                ? darkMode
                                  ? 'ring-2 ring-cyan-400 bg-cyan-500/10'
                                  : 'ring-2 ring-cyan-500 bg-cyan-50'
                                : hoveredDeleteRowIdx === rowIdx
                                ? darkMode
                                  ? 'bg-red-500/15'
                                  : 'bg-red-50'
                                : darkMode
                                ? 'hover:bg-slate-800/40'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            {row.map((cellValue, colIdx) => {
                              const cellKey = `${rowIdx}-${colIdx}`;
                              const isCellSelected = selectedTableCells.includes(cellKey);
                              const isLastCell = rowIdx === totalRows - 1 && colIdx === totalCols - 1;
                              const customCellStyle = getCustomCellStyle(cellKey, false);
                              const tdStyle: React.CSSProperties = {
                                ...customCellStyle,
                                ...(rowH && rowH > 0 ? { height: `${rowH}px` } : {}),
                                ...(isCellSelected
                                  ? {
                                      boxShadow: `inset 0 0 0 2px ${effectiveThemeColor}`,
                                      backgroundColor:
                                        customCellStyle?.backgroundColor ||
                                        hexToRgba(effectiveThemeColor, darkMode ? 0.2 : 0.14),
                                    }
                                  : {}),
                              };
                              const isResizingThisCol =
                                activeTableResize?.kind === 'col' && activeTableResize.index === colIdx;

                              const handleRightClick = (e: React.MouseEvent) => {
                                openTableContextMenu(e, cellKey, colIdx, false, rowIdx);
                              };

                              const focusTableTarget = (fieldKey: string, elId: string) => {
                                setEditingField(fieldKey);
                                requestAnimationFrame(() => {
                                  setTimeout(() => document.getElementById(elId)?.focus(), 18);
                                });
                              };

                              const isLastColCell = colIdx === totalCols - 1;
                              return (
                                <td
                                  key={colIdx}
                                  onPointerDown={(e) => handleTableCellPointerDown(e, rowIdx, colIdx)}
                                  onPointerEnter={() => handleTableCellPointerEnter(rowIdx, colIdx)}
                                  onContextMenu={handleRightClick}
                                  onDragOver={(e) => handleColDragOver(e, colIdx)}
                                  onDrop={(e) => handleColDrop(e, colIdx)}
                                  style={tdStyle}
                                  title="Click to edit | Shift/Ctrl+click to multi-select | Right-click for options"
                                  className={`relative p-1 sm:p-1.5 border-r last:border-r-0 align-top min-w-0 overflow-hidden ${
                                    rowIdx < totalRows - 1 ? 'border-b' : ''
                                  } border-inherit transition-colors ${
                                    isTableMultiSelectMode ? 'select-none cursor-cell' : ''
                                  } ${
                                    draggedColIdx === colIdx
                                      ? 'opacity-30'
                                      : dragOverColIdx === colIdx
                                      ? darkMode
                                        ? 'bg-cyan-500/10'
                                        : 'bg-cyan-50'
                                      : ''
                                  }`}
                                >
                                  {editingField !== `tbl-td-${rowIdx}-${colIdx}` && hasRichFormatting(cellValue) ? (
                                    <div
                                      onMouseDown={(e) =>
                                        handleRichDivMouseDown(
                                          e,
                                          cellValue,
                                          `tbl-${block.id}-cell-${rowIdx}-${colIdx}`
                                        )
                                      }
                                      onClick={(e) =>
                                        handleRichDivClick(
                                          e,
                                          () => setEditingField(`tbl-td-${rowIdx}-${colIdx}`),
                                          cellValue,
                                          `tbl-${block.id}-cell-${rowIdx}-${colIdx}`
                                        )
                                      }
                                      onContextMenu={handleRightClick}
                                      className={`w-full min-w-0 max-w-full min-h-[28px] px-2 py-1.5 text-xs sm:text-sm leading-snug cursor-text break-words [overflow-wrap:anywhere] whitespace-pre-wrap ${
                                        darkMode ? 'text-slate-200' : 'text-slate-800'
                                      }`}
                                      style={{ color: customCellStyle?.color }}
                                      dangerouslySetInnerHTML={{
                                        __html: renderOneNoteRichText(cellValue, darkMode).html,
                                      }}
                                    />
                                  ) : (
                                  <AutoExpandingTextarea
                                    id={`tbl-${block.id}-cell-${rowIdx}-${colIdx}`}
                                    darkMode={darkMode}
                                    value={cellValue}
                                    autoFocus={editingField === `tbl-td-${rowIdx}-${colIdx}`}
                                    onFocus={() => setEditingField(`tbl-td-${rowIdx}-${colIdx}`)}
                                    onBlur={() =>
                                      setEditingField((prev) => (prev === `tbl-td-${rowIdx}-${colIdx}` ? null : prev))
                                    }
                                    onContextMenu={handleRightClick}
                                    onChange={(nextVal) => {
                                      const nextRows = rows.map((r, ri) =>
                                        ri === rowIdx ? r.map((c, ci) => (ci === colIdx ? nextVal : c)) : [...r]
                                      );
                                      onUpdateBlock(block.id, { tableRows: nextRows });
                                    }}
                                    onKeyDown={(e) => {
                                      // Markdown inline shortcuts inside table cells (Ctrl/Cmd + B / I / E / Shift+X / Shift+H)
                                      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
                                        const k = e.key.toLowerCase();
                                        let act: InlineFormatAction | null = null;
                                        if (k === 'b' && !e.shiftKey) act = { type: 'bold' };
                                        else if (k === 'i' && !e.shiftKey) act = { type: 'italic' };
                                        else if (k === 'e' && !e.shiftKey) act = { type: 'code' };
                                        else if (k === 'x' && e.shiftKey) act = { type: 'strike' };
                                        else if (k === 'h' && e.shiftKey) act = { type: 'highlight', value: highlighterColor };
                                        if (act) {
                                          const el = e.currentTarget;
                                          const s = el.selectionStart ?? 0;
                                          const en = el.selectionEnd ?? 0;
                                          if (en > s) {
                                            e.preventDefault();
                                            const res = applyInlineFormatToRaw(cellValue, s, en, act);
                                            const nextRows = rows.map((r, ri) =>
                                              ri === rowIdx ? r.map((c, ci) => (ci === colIdx ? res.text : c)) : [...r]
                                            );
                                            onUpdateBlock(block.id, { tableRows: nextRows });
                                            requestAnimationFrame(() => {
                                              try {
                                                el.focus();
                                                el.setSelectionRange(res.nextStart, res.nextEnd);
                                              } catch {
                                                // ignore
                                              }
                                            });
                                            return;
                                          }
                                        }
                                      }
                                      if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
                                        e.preventDefault();
                                        if (e.shiftKey) {
                                          if (colIdx > 0) {
                                            focusTableTarget(
                                              `tbl-td-${rowIdx}-${colIdx - 1}`,
                                              `tbl-${block.id}-cell-${rowIdx}-${colIdx - 1}`
                                            );
                                          } else if (rowIdx > 0) {
                                            focusTableTarget(
                                              `tbl-td-${rowIdx - 1}-${totalCols - 1}`,
                                              `tbl-${block.id}-cell-${rowIdx - 1}-${totalCols - 1}`
                                            );
                                          } else {
                                            focusTableTarget(
                                              `tbl-th-${totalCols - 1}`,
                                              `tbl-${block.id}-th-${totalCols - 1}`
                                            );
                                          }
                                        } else {
                                          if (colIdx < totalCols - 1) {
                                            focusTableTarget(
                                              `tbl-td-${rowIdx}-${colIdx + 1}`,
                                              `tbl-${block.id}-cell-${rowIdx}-${colIdx + 1}`
                                            );
                                          } else if (rowIdx < totalRows - 1) {
                                            focusTableTarget(
                                              `tbl-td-${rowIdx + 1}-0`,
                                              `tbl-${block.id}-cell-${rowIdx + 1}-0`
                                            );
                                          } else if (isLastCell) {
                                            const newRows = [...rows, new Array(totalCols).fill('')];
                                            const nextRowHeights = block.tableRowHeights ? [...block.tableRowHeights, 0] : undefined;
                                            onUpdateBlock(block.id, {
                                              tableRows: newRows,
                                              ...(nextRowHeights ? { tableRowHeights: nextRowHeights } : {}),
                                            });
                                            setTimeout(() => {
                                              focusTableTarget(
                                                `tbl-td-${rowIdx + 1}-0`,
                                                `tbl-${block.id}-cell-${rowIdx + 1}-0`
                                              );
                                            }, 35);
                                          }
                                        }
                                      } else if (e.key === 'Enter' && e.shiftKey) {
                                        e.preventDefault();
                                        onInsertBlockAfter?.(block.id, 'paragraph');
                                      } else if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
                                        e.preventDefault();
                                        if (rowIdx < totalRows - 1) {
                                          focusTableTarget(
                                            `tbl-td-${rowIdx + 1}-${colIdx}`,
                                            `tbl-${block.id}-cell-${rowIdx + 1}-${colIdx}`
                                          );
                                        } else {
                                          const newRows = [...rows, new Array(totalCols).fill('')];
                                          const nextRowHeights = block.tableRowHeights ? [...block.tableRowHeights, 0] : undefined;
                                          onUpdateBlock(block.id, {
                                            tableRows: newRows,
                                            ...(nextRowHeights ? { tableRowHeights: nextRowHeights } : {}),
                                          });
                                          setTimeout(() => {
                                            focusTableTarget(
                                              `tbl-td-${rowIdx + 1}-${colIdx}`,
                                              `tbl-${block.id}-cell-${rowIdx + 1}-${colIdx}`
                                            );
                                          }, 35);
                                        }
                                      }
                                    }}
                                    placeholder="Empty cell..."
                                    className={`w-full min-h-[28px] bg-transparent px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-slate-400 rounded text-xs sm:text-sm leading-snug placeholder:opacity-30 ${
                                      darkMode ? 'text-slate-200 placeholder:text-slate-600' : 'text-slate-800 placeholder:text-slate-400'
                                    }`}
                                    style={{
                                      color: customCellStyle?.color,
                                      ...(rowH && rowH > 0 ? { minHeight: `${Math.max(24, rowH - 12)}px` } : {}),
                                    }}
                                  />
                                  )}

                                  {/* Proximity column-edge resize hit-zone on body cells: glows entire column border */}
                                  {!isLastColCell && (() => {
                                    const isColGlowing = isResizingThisCol || hoveredTableColEdge === colIdx;
                                    return (
                                      <div
                                        onPointerEnter={() => setHoveredTableColEdge(colIdx)}
                                        onPointerLeave={() =>
                                          setHoveredTableColEdge((prev) => (prev === colIdx ? null : prev))
                                        }
                                        onPointerDown={(e) => startTableColResize(e, colIdx)}
                                        onDoubleClick={(e) => {
                                          e.stopPropagation();
                                          resetTableColWidth(colIdx);
                                        }}
                                        className="group/colres absolute top-0 -right-[6px] bottom-0 w-[12px] cursor-col-resize z-30 select-none flex items-center justify-center"
                                        title="Drag to resize column (double-click to reset)"
                                      >
                                        <div
                                          className={`h-full rounded-full transition-all duration-150 ${
                                            isColGlowing ? 'w-[2.5px] opacity-100' : 'w-[1px] opacity-0'
                                          }`}
                                          style={{
                                            backgroundColor: effectiveThemeColor,
                                            boxShadow: isColGlowing
                                              ? `0 0 10px ${effectiveThemeColor}, 0 0 3px ${effectiveThemeColor}`
                                              : 'none',
                                          }}
                                        />
                                      </div>
                                    );
                                  })()}

                                  {/* Proximity row-bottom resize hit-zone: glows entire row border */}
                                  {(() => {
                                    const isRowGlowing = isResizingThisRow || hoveredTableRowEdge === rowIdx;
                                    return (
                                      <div
                                        onPointerEnter={() => setHoveredTableRowEdge(rowIdx)}
                                        onPointerLeave={() =>
                                          setHoveredTableRowEdge((prev) => (prev === rowIdx ? null : prev))
                                        }
                                        onPointerDown={(e) => startTableRowResize(e, rowIdx)}
                                        onDoubleClick={(e) => {
                                          e.stopPropagation();
                                          resetTableRowHeight(rowIdx);
                                        }}
                                        className="group/rowres absolute left-0 right-0 -bottom-[6px] h-[12px] cursor-row-resize z-20 select-none flex items-center justify-center"
                                        title="Drag to resize row height (double-click to reset)"
                                      >
                                        <div
                                          className={`w-full rounded-full transition-all duration-150 ${
                                            isRowGlowing ? 'h-[2.5px] opacity-100' : 'h-[1px] opacity-0'
                                          }`}
                                          style={{
                                            backgroundColor: effectiveThemeColor,
                                            boxShadow: isRowGlowing
                                              ? `0 0 10px ${effectiveThemeColor}, 0 0 3px ${effectiveThemeColor}`
                                              : 'none',
                                          }}
                                        />
                                      </div>
                                    );
                                  })()}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })()}

            {/* Table Cell Color & Table Operations Context Menu (rendered via Portal for unclipped viewport positioning) */}
            {cellContextMenu && typeof document !== 'undefined' && createPortal(
              <div
                className={`table-cell-context-menu fixed z-[999999] rounded-xl p-1.5 shadow-2xl border flex flex-col gap-1 min-w-[210px] select-none text-xs ${
                  darkMode
                    ? 'bg-[#181b26]/95 backdrop-blur-md border-slate-700/90 text-slate-200 shadow-black/90'
                    : 'bg-white/95 backdrop-blur-md border-slate-300 text-slate-800 shadow-slate-400/50'
                }`}
                style={{
                  top: `${cellContextMenu.y}px`,
                  left: `${cellContextMenu.x}px`,
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
              >
                {/* Header title */}
                {(() => {
                  const isMultiTarget =
                    selectedTableCells.length > 1 &&
                    selectedTableCells.includes(cellContextMenu.cellKey);
                  const targetKeys = isMultiTarget
                    ? selectedTableCells
                    : [cellContextMenu.cellKey];
                  return (
                    <>
                      <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider opacity-60 font-semibold border-b border-inherit flex items-center justify-between">
                        <span>
                          {isMultiTarget
                            ? `${selectedTableCells.length} Selected Cells`
                            : cellContextMenu.isHeader
                            ? `Column ${cellContextMenu.colIdx + 1}`
                            : `Row ${(cellContextMenu.rowIdx ?? 0) + 1}, Col ${cellContextMenu.colIdx + 1}`}
                        </span>
                        <span className="text-[9px] opacity-70">Table Menu</span>
                      </div>

                      {/* Highlight cell color palette */}
                      <div className="px-2 pt-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider">
                        <span className="opacity-50">
                          {isMultiTarget ? `Highlight ${targetKeys.length} Cells` : 'Highlight Color'}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleApplyColorToCells(targetKeys, null);
                            setCellContextMenu(null);
                          }}
                          className="text-[9.5px] text-amber-400 hover:underline cursor-pointer normal-case"
                          title="Clear highlight color"
                        >
                          Clear
                        </button>
                      </div>
                      <div className="grid grid-cols-6 gap-1 px-1.5 py-1">
                        {TABLE_CELL_PALETTE.map((pal) => (
                          <button
                            key={pal.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleApplyColorToCells(targetKeys, pal.id);
                              setCellContextMenu(null);
                            }}
                            className="p-1.5 rounded-lg flex items-center justify-center hover:scale-110 active:scale-95 transition hover:bg-white/10 cursor-pointer"
                            title={pal.name}
                          >
                            <span
                              className="w-4 h-4 rounded-full border border-white/20 shadow-xs"
                              style={{ backgroundColor: pal.dotColor }}
                            />
                          </button>
                        ))}
                      </div>
                    </>
                  );
                })()}

                <div className="border-t border-inherit my-0.5" />

                {/* Row operations */}
                {cellContextMenu.rowIdx !== undefined && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleInsertRowAt(cellContextMenu.rowIdx!, true)}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition ${
                        darkMode ? 'hover:bg-slate-800 text-slate-200' : 'hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <ArrowUp className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>Insert Row Above</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertRowAt(cellContextMenu.rowIdx!, false)}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition ${
                        darkMode ? 'hover:bg-slate-800 text-slate-200' : 'hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <ArrowDown className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>Insert Row Below</span>
                    </button>
                  </>
                )}

                {/* Column operations */}
                <button
                  type="button"
                  onClick={() => handleInsertColAt(cellContextMenu.colIdx, true)}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition ${
                    darkMode ? 'hover:bg-slate-800 text-slate-200' : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Insert Column Left</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleInsertColAt(cellContextMenu.colIdx, false)}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition ${
                    darkMode ? 'hover:bg-slate-800 text-slate-200' : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <ArrowRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Insert Column Right</span>
                </button>

                <div className="border-t border-inherit my-0.5" />

                {/* Clear cell(s) */}
                <button
                  type="button"
                  onClick={() => {
                    if (
                      selectedTableCells.length > 1 &&
                      selectedTableCells.includes(cellContextMenu.cellKey)
                    ) {
                      handleClearCellsContent(selectedTableCells);
                      setCellContextMenu(null);
                    } else {
                      handleClearCellContent(
                        cellContextMenu.cellKey,
                        cellContextMenu.isHeader,
                        cellContextMenu.rowIdx,
                        cellContextMenu.colIdx
                      );
                    }
                  }}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition ${
                    darkMode ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>
                    {selectedTableCells.length > 1 &&
                    selectedTableCells.includes(cellContextMenu.cellKey)
                      ? `Clear ${selectedTableCells.length} Selected Cells`
                      : 'Clear Cell Content'}
                  </span>
                </button>

                {/* Delete row (if > 1 row) */}
                {cellContextMenu.rowIdx !== undefined && (block.tableRows || []).length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteRowAt(cellContextMenu.rowIdx!)}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition text-red-400 hover:text-red-300 ${
                      darkMode ? 'hover:bg-red-500/15' : 'hover:bg-red-50'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Delete Row {(cellContextMenu.rowIdx ?? 0) + 1}</span>
                  </button>
                )}

                {/* Delete column (if > 1 column) */}
                {(block.tableHeaders || []).length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteColAt(cellContextMenu.colIdx)}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition text-red-400 hover:text-red-300 ${
                      darkMode ? 'hover:bg-red-500/15' : 'hover:bg-red-50'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Delete Column {cellContextMenu.colIdx + 1}</span>
                  </button>
                )}
              </div>,
              document.body
            )}
          </div>
        )}
            </>
          );

          if (!isParallel) {
            return primaryBlockNode;
          }

          return (
            <div ref={containerRef} className="w-full">
              <motion.div
                layout={isSwapping ? 'position' : false}
                transition={
                  isSwapping
                    ? { duration: 0.42, ease: [0.16, 1, 0.3, 1] }
                    : { duration: 0 }
                }
                className={`flex flex-col lg:flex-row gap-3 items-stretch w-full max-w-full ${
                  block.sideMode === 'right' ? 'lg:flex-row-reverse' : ''
                }`}
              >
                {/* Resizable Primary Block Column */}
                <motion.div
                  layout={isSwapping ? 'position' : false}
                  transition={
                    isSwapping
                      ? { duration: 0.42, ease: [0.16, 1, 0.3, 1] }
                      : { duration: 0 }
                  }
                  className={`relative flex flex-col shrink-0 min-w-0 w-full lg:w-[var(--split-primary-w)] max-w-full rounded-2xl ${
                    isSwapping
                      ? darkMode
                        ? 'z-10 shadow-xl shadow-black/50 border border-slate-700/80 p-1'
                        : 'z-10 shadow-lg shadow-slate-300/70 border border-slate-300 p-1'
                      : ''
                  }`}
                  style={
                    {
                      '--split-primary-w': `calc(${effectiveWidth}% - 6px)`,
                      transition: isSwapping
                        ? 'box-shadow 0.35s ease, border-color 0.35s ease'
                        : undefined,
                      willChange: isResizing || isSwapping ? 'width, transform' : undefined,
                    } as React.CSSProperties
                  }
                >
                  {primaryBlockNode}
                </motion.div>

                {/* Vertical Divider / Split Resizer Handle */}
                <motion.div
                  layout={isSwapping ? 'position' : false}
                  transition={
                    isSwapping
                      ? { duration: 0.42, ease: [0.16, 1, 0.3, 1] }
                      : { duration: 0 }
                  }
                  onMouseDown={handleResizeMouseDown}
                  className="hidden lg:flex w-3 cursor-col-resize items-center justify-center -mx-1 group z-10 select-none shrink-0"
                  title="Drag horizontally to resize split columns"
                >
                  <div
                    className={`h-16 rounded-full transition-all shadow-sm ${
                      isResizing
                        ? 'w-1.5 bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.7)]'
                        : isSwapping
                        ? darkMode
                          ? 'w-1 bg-slate-500'
                          : 'w-1 bg-slate-400'
                        : 'w-1 group-hover:w-1.5 bg-slate-400/30 dark:bg-slate-600/40 group-hover:bg-cyan-400'
                    }`}
                  />
                </motion.div>

                {/* Opposite Split Companion Column */}
                <motion.div
                  layout={isSwapping ? 'position' : false}
                  transition={
                    isSwapping
                      ? { duration: 0.42, ease: [0.16, 1, 0.3, 1] }
                      : { duration: 0 }
                  }
                  className={`flex-1 min-w-0 max-w-full rounded-2xl ${
                    isSwapping
                      ? darkMode
                        ? 'z-10 shadow-xl shadow-black/50 border border-slate-700/80'
                        : 'z-10 shadow-lg shadow-slate-300/70 border border-slate-300'
                      : ''
                  }`}
                  style={{
                    transition: isSwapping
                      ? 'box-shadow 0.35s ease, border-color 0.35s ease'
                      : undefined,
                    willChange: isResizing || isSwapping ? 'height, transform' : undefined,
                  }}
                >
                  {renderParallelCompanionCard()}
                </motion.div>
              </motion.div>
            </div>
          );
        })()}
      </div>
      </motion.div>

      {/* Sleek Animated In-Between + Block Inserter Line (inert spacer in Read Mode keeps 0px scroll jump) */}
      {onInsertBlockAfter &&
        (isReadMode ? (
          <div aria-hidden="true" className="hidden md:block h-[10px] shrink-0 pointer-events-none" />
        ) : (
          <div
            className={
              isDragging
                ? 'opacity-0 pointer-events-none transition-opacity duration-150'
                : 'transition-opacity duration-150'
            }
          >
            <BlockInserterLine
              inserterId={`after-${block.id}`}
              afterBlockId={block.id}
              darkMode={darkMode}
              accentColor={effectiveThemeColor}
              onInsertAfter={onInsertBlockAfter}
              selectMode={isSelectMode}
              pasteMode={pasteMode}
              pasteCount={pasteCount}
              onPasteHere={onPasteAfterBlock}
            />
          </div>
        ))}
    </motion.div>
  );
}));
NoteBlockItem.displayName = 'NoteBlockItem';

interface PageBubbleItemProps {
  page: OneNotePage;
  pageNumber: number;
  isSelected: boolean;
  darkMode: boolean;
  accentColor: string;
  onSelect: (pageId: string) => void;
  tooltipDisabled?: boolean;
}

const PageBubbleItem = React.memo<PageBubbleItemProps>(({
  page,
  pageNumber,
  isSelected,
  darkMode,
  accentColor,
  onSelect,
  tooltipDisabled = false,
}) => {
  const displayTitle = page.title?.trim() || 'Untitled Page';
  const blockCount = page.blocks?.length || 0;
  return (
    <LiquidGlassTooltip
      indexLabel={`#${pageNumber}`}
      title={displayTitle}
      meta={`${blockCount} ${blockCount === 1 ? 'block' : 'blocks'}`}
      darkMode={darkMode}
      accentColor={accentColor}
      isActive={isSelected}
      side="right"
      disabled={tooltipDisabled}
    >
      <button
        type="button"
        onClick={() => {
          onSelect(page.id);
        }}
        className={`w-8 h-8 rounded-full border transition-[background-color,border-color,box-shadow,color] duration-150 ease-out flex items-center justify-center text-xs font-mono tabular-nums font-bold select-none cursor-pointer liquid-glass-tile onenote-page-tile ${
          isSelected
            ? 'shadow-lg text-white font-extrabold'
            : darkMode
            ? 'border-white/10 bg-slate-900/60 text-slate-400 hover:text-white hover:border-white/30 hover:bg-slate-800/80'
            : 'border-slate-300 bg-white/90 text-slate-600 hover:text-slate-900 hover:border-slate-400 shadow-sm'
        }`}
        style={
          {
            '--palette-primary': accentColor,
            '--palette-accent': accentColor,
            '--button-glow-start': accentColor,
            '--button-glow-end': accentColor,
            ...(isSelected
              ? {
                  backgroundColor: `${accentColor}30`,
                  borderColor: accentColor,
                  color: darkMode ? '#ffffff' : accentColor,
                  boxShadow: `0 0 14px ${accentColor}40`,
                }
              : {}),
          } as React.CSSProperties
        }
        aria-label={`Page ${pageNumber}: ${displayTitle}`}
      >
        {pageNumber}
      </button>
    </LiquidGlassTooltip>
  );
});
PageBubbleItem.displayName = 'PageBubbleItem';

interface PageListItemProps {
  page: OneNotePage;
  isSelected: boolean;
  darkMode: boolean;
  accentColor: string;
  onSelect: (pageId: string) => void;
  onDelete?: (page: OneNotePage) => void;
  onRename?: (pageId: string, newTitle: string) => void;
}

const PageListItem = React.memo<PageListItemProps>(({
  page,
  isSelected,
  darkMode,
  accentColor,
  onSelect,
  onDelete,
  onRename,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [tempTitle, setTempTitle] = useState(page.title);

  useEffect(() => {
    setTempTitle(page.title);
  }, [page.title]);

  const handleSave = () => {
    const trimmed = tempTitle.trim();
    if (trimmed && trimmed !== page.title) {
      onRename?.(page.id, trimmed);
    }
    setIsEditing(false);
  };

  return (
    <div
      onClick={() => {
        onSelect(page.id);
      }}
      className={`group/pageitem p-3 rounded-xl cursor-pointer transition-[background-color,border-color,box-shadow,color] duration-150 ease-out select-none liquid-glass-tile onenote-page-tile relative ${
        isSelected
          ? darkMode
            ? 'border shadow-md font-semibold'
            : 'border shadow-sm font-semibold'
          : darkMode
          ? 'hover:bg-slate-900/30 text-slate-300 border border-transparent'
          : 'hover:bg-white/60 text-slate-700 border border-transparent'
      }`}
      style={
        {
          '--palette-primary': accentColor,
          '--palette-accent': accentColor,
          '--button-glow-start': accentColor,
          '--button-glow-end': accentColor,
          ...(isSelected
            ? {
                backgroundColor: darkMode ? `${accentColor}1f` : `${accentColor}14`,
                borderColor: `${accentColor}88`,
                color: darkMode
                  ? `color-mix(in srgb, ${accentColor} 84%, #ffffff)`
                  : `color-mix(in srgb, ${accentColor} 78%, #0f172a)`,
                boxShadow: `0 0 16px ${accentColor}2b, inset 0 1px 0 ${accentColor}22`,
              }
            : {}),
        } as React.CSSProperties
      }
    >
      <div className="flex items-center justify-between gap-1">
        {isEditing ? (
          <input
            autoFocus
            type="text"
            value={tempTitle}
            onChange={(e) => setTempTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSave();
              if (e.key === 'Escape') {
                setTempTitle(page.title);
                setIsEditing(false);
              }
            }}
            onBlur={handleSave}
            onClick={(e) => e.stopPropagation()}
            style={{ borderBottomColor: accentColor }}
            className="w-full text-xs font-semibold bg-transparent border-b focus:outline-none"
          />
        ) : (
          <p
            className="text-xs font-semibold truncate flex-1"
            onDoubleClick={
              onRename
                ? (e) => {
                    e.stopPropagation();
                    setIsEditing(true);
                  }
                : undefined
            }
            title={onRename ? 'Double-click to rename page' : page.title}
          >
            {page.title}
          </p>
        )}
        <div className="flex items-center gap-1 shrink-0">
          {!isEditing && onRename && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsEditing(true);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="opacity-80 md:opacity-0 md:group-hover/pageitem:opacity-100 p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-white transition"
              title="Rename page"
            >
              <Pencil className="w-3 h-3" />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(page);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="opacity-80 md:opacity-0 md:group-hover/pageitem:opacity-100 p-0.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition"
              title={`Delete page "${page.title}"`}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
          {isSelected && (
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: accentColor }}
            />
          )}
        </div>
      </div>
      <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1.5 font-mono">
        <span>{page.updatedAt}</span>
        <span>{page.blocks.length} blocks</span>
      </div>
    </div>
  );
});
PageListItem.displayName = 'PageListItem';

interface OneNoteWorkspaceProps {
  workspaceId?: string;
  notebooks: OneNoteNotebook[];
  isOpen: boolean;
  onCloseBack: () => void;
  onUpdateNotebooks: (notebooks: OneNoteNotebook[], targetWorkspaceId?: string) => void;
  onWorkspaceLocalActivity?: (workspaceId: string) => void;
  activePalette: ColorPalette;
  darkMode: boolean;
  smoothScroll?: boolean;
  standalone?: boolean;
  transitionMode?: 'slide' | 'frost';
  isDormant?: boolean;
  windowBlurPhase?: 'idle' | 'out' | 'hold' | 'in';
  onSelectStudioSurface?: (surface: 'gemini' | 'notebooklm' | 'onenote') => void;
}

function resolveInitialOneNoteSelection(
  workspaceId: string | undefined,
  notebooks: OneNoteNotebook[]
): { notebookId: string; sectionId: string; pageId: string } {
  const saved = getWorkspaceViewMemory(workspaceId).oneNote;
  const nb =
    (saved?.selectedNotebookId && notebooks.find((n) => n.id === saved.selectedNotebookId)) ||
    notebooks[0];
  const sec =
    (saved?.selectedSectionId && nb?.sections?.find((s) => s.id === saved.selectedSectionId)) ||
    nb?.sections?.[0];
  const rememberedSecPageId = sec ? saved?.sectionLastPageById?.[sec.id] : undefined;
  const page =
    (saved?.selectedPageId && sec?.pages?.find((p) => p.id === saved.selectedPageId)) ||
    (rememberedSecPageId && sec?.pages?.find((p) => p.id === rememberedSecPageId)) ||
    sec?.pages?.[0];
  return {
    notebookId: nb?.id || 'nb-1',
    sectionId: sec?.id || 'sec-1',
    pageId: page?.id || 'page-1',
  };
}

const OneNoteWorkspaceBody: React.FC<OneNoteWorkspaceProps> = React.memo(({
  workspaceId,
  notebooks: propNotebooks,
  isOpen,
  onCloseBack,
  onUpdateNotebooks,
  onWorkspaceLocalActivity,
  activePalette,
  darkMode,
  smoothScroll = true,
  standalone = false,
  onSelectStudioSurface,
}) => {
  // Local instant draft state isolates rapid typing from App.tsx's root tree & localStorage serialization.
  // Typing updates local state in <1ms and flushes upstream to App.tsx after 160ms idle (or immediately on
  // structural edits, page/workspace switches, close, tab hide, or unmount) bound to its originating workspaceId.
  const [notebooks, setLocalNotebooks] = useState<OneNoteNotebook[]>(propNotebooks);
  const lastCommittedNotebooksRef = useRef<OneNoteNotebook[]>(propNotebooks);
  const pendingUpstreamNotebooksRef = useRef<OneNoteNotebook[] | null>(null);
  const pendingUpstreamWorkspaceIdRef = useRef<string | undefined>(workspaceId);
  const workspaceIdRef = useRef<string | undefined>(workspaceId);
  workspaceIdRef.current = workspaceId;
  const upstreamCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onUpdateNotebooksRef = useRef(onUpdateNotebooks);
  onUpdateNotebooksRef.current = onUpdateNotebooks;
  const onWorkspaceLocalActivityRef = useRef(onWorkspaceLocalActivity);
  onWorkspaceLocalActivityRef.current = onWorkspaceLocalActivity;

  const flushPendingUpstreamNotebooks = useCallback(() => {
    if (upstreamCommitTimerRef.current) {
      clearTimeout(upstreamCommitTimerRef.current);
      upstreamCommitTimerRef.current = null;
    }
    const pending = pendingUpstreamNotebooksRef.current;
    const targetWsId = pendingUpstreamWorkspaceIdRef.current;
    if (pending) {
      pendingUpstreamNotebooksRef.current = null;
      pendingUpstreamWorkspaceIdRef.current = undefined;
      if (!targetWsId || targetWsId === workspaceIdRef.current) {
        lastCommittedNotebooksRef.current = pending;
      }
      onUpdateNotebooksRef.current(pending, targetWsId);
    }
  }, []);

  const commitNotebooksImmediate = useCallback((next: OneNoteNotebook[]) => {
    if (upstreamCommitTimerRef.current) {
      clearTimeout(upstreamCommitTimerRef.current);
      upstreamCommitTimerRef.current = null;
    }
    const targetWsId = workspaceIdRef.current;
    pendingUpstreamNotebooksRef.current = null;
    pendingUpstreamWorkspaceIdRef.current = undefined;
    lastCommittedNotebooksRef.current = next;
    setLocalNotebooks(next);
    if (targetWsId) {
      onWorkspaceLocalActivityRef.current?.(targetWsId);
    }
    onUpdateNotebooksRef.current(next, targetWsId);
  }, []);

  const commitNotebooksDebounced = useCallback((next: OneNoteNotebook[]) => {
    const targetWsId = workspaceIdRef.current;
    setLocalNotebooks(next);
    pendingUpstreamNotebooksRef.current = next;
    pendingUpstreamWorkspaceIdRef.current = targetWsId;
    if (targetWsId) {
      onWorkspaceLocalActivityRef.current?.(targetWsId);
    }
    if (upstreamCommitTimerRef.current) {
      clearTimeout(upstreamCommitTimerRef.current);
    }
    upstreamCommitTimerRef.current = setTimeout(() => {
      upstreamCommitTimerRef.current = null;
      const pending = pendingUpstreamNotebooksRef.current;
      const flushWsId = pendingUpstreamWorkspaceIdRef.current;
      if (pending) {
        pendingUpstreamNotebooksRef.current = null;
        pendingUpstreamWorkspaceIdRef.current = undefined;
        if (!flushWsId || flushWsId === workspaceIdRef.current) {
          lastCommittedNotebooksRef.current = pending;
        }
        startTransition(() => {
          onUpdateNotebooksRef.current(pending, flushWsId);
        });
      }
    }, 160);
  }, []);

  // Adopt external notebook changes (AI note writes, cloud sync, workspace switch, backup restore)
  // without ever discarding pending local typed drafts that haven't committed upstream yet.
  useEffect(() => {
    if (propNotebooks === lastCommittedNotebooksRef.current) return;
    if (
      pendingUpstreamNotebooksRef.current &&
      pendingUpstreamWorkspaceIdRef.current === workspaceIdRef.current
    ) {
      flushPendingUpstreamNotebooks();
      return;
    }
    lastCommittedNotebooksRef.current = propNotebooks;
    setLocalNotebooks(propNotebooks);
  }, [propNotebooks, flushPendingUpstreamNotebooks]);

  // Flush any pending typed edits whenever closing Aether-Note, switching workspace, hiding tab, or unmounting
  useEffect(() => {
    if (!isOpen) {
      flushPendingUpstreamNotebooks();
    }
  }, [isOpen, flushPendingUpstreamNotebooks]);

  useEffect(() => {
    const handleVis = () => {
      if (document.visibilityState === 'hidden') flushPendingUpstreamNotebooks();
    };
    window.addEventListener('pagehide', flushPendingUpstreamNotebooks);
    window.addEventListener('beforeunload', flushPendingUpstreamNotebooks);
    document.addEventListener('visibilitychange', handleVis);
    return () => {
      window.removeEventListener('pagehide', flushPendingUpstreamNotebooks);
      window.removeEventListener('beforeunload', flushPendingUpstreamNotebooks);
      document.removeEventListener('visibilitychange', handleVis);
      flushPendingUpstreamNotebooks();
    };
  }, [flushPendingUpstreamNotebooks]);

  const initialSelection = resolveInitialOneNoteSelection(workspaceId, notebooks);
  const [selectedNotebookId, setSelectedNotebookId] = useState<string>(initialSelection.notebookId);
  const [selectedSectionId, setSelectedSectionId] = useState<string>(initialSelection.sectionId);
  const [selectedPageId, setSelectedPageId] = useState<string>(initialSelection.pageId);

  const contentScrollRef = useRef<HTMLDivElement>(null);
  const contentInnerRef = useRef<HTMLDivElement>(null);
  const twoColBodyRef = useRef<HTMLDivElement>(null);
  const dockShiftColRef = useRef<HTMLDivElement>(null);
  const eclip5eModeBlurActiveRef = useRef(false);
  const dockShiftXRef = useRef<number>(0);
  const dockAnimControlsRef = useRef<ReturnType<typeof animate> | null>(null);
  const dockWaapiAnimRef = useRef<Animation | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let beforeCenterX: number | null = null;
    let beforeLeft: number | null = null;
    let beforeWidth: number | null = null;
    let anchorBlockId: string | null = null;
    let anchorBlockTop: number | null = null;

    const getColumnEl = () => {
      if (dockShiftColRef.current) return dockShiftColRef.current;
      const inner = contentInnerRef.current;
      if (!inner) return null;
      return (inner.firstElementChild as HTMLElement | null) || inner;
    };

    const stopActiveDockAnim = () => {
      if (dockWaapiAnimRef.current) {
        try {
          dockWaapiAnimRef.current.cancel();
        } catch {
          // ignore
        }
        dockWaapiAnimRef.current = null;
      }
      if (dockAnimControlsRef.current) {
        dockAnimControlsRef.current.stop();
        dockAnimControlsRef.current = null;
      }
    };

    const setColShiftX = (col: HTMLElement, x: number, active: boolean) => {
      dockShiftXRef.current = x;
      if (!active || Math.abs(x) < 0.05) {
        col.style.transform = '';
        delete col.dataset.dockAnimating;
      } else {
        col.dataset.dockAnimating = 'true';
        col.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
      }
    };

    let deferredDockTextareaRaf: number | null = null;
    const cancelDeferredDockTextareas = () => {
      if (deferredDockTextareaRaf !== null) {
        cancelAnimationFrame(deferredDockTextareaRaf);
        deferredDockTextareaRaf = null;
      }
    };

    // Sample exact damped spring ODE (stiffness: 300, damping: 31, mass: 0.74) matching Eclipse's restored glide
    const buildCompositorSpringKeyframes = (startDx: number, durationMs: number): Keyframe[] => {
      const steps = 28;
      const dt = 0.001;
      const totalSec = durationMs / 1000;
      const stepSec = totalSec / steps;
      const k = 300;
      const c = 31;
      const m = 0.74;
      let pos = startDx;
      let vel = 0;
      const frames: Keyframe[] = [{ transform: `translate3d(${startDx.toFixed(2)}px, 0, 0)` }];
      let simTime = 0;
      for (let i = 1; i < steps; i++) {
        const targetTime = i * stepSec;
        while (simTime < targetTime) {
          const acc = (-k * pos - c * vel) / m;
          vel += acc * dt;
          pos += vel * dt;
          simTime += dt;
        }
        frames.push({ transform: `translate3d(${pos.toFixed(2)}px, 0, 0)` });
      }
      frames.push({ transform: 'translate3d(0px, 0, 0)' });
      return frames;
    };

    const findAnchorBlock = (scroller: HTMLElement) => {
      if (scroller.scrollTop <= 8) return null;
      const scrollerTop = scroller.getBoundingClientRect().top + 8;
      const blocks = scroller.querySelectorAll<HTMLElement>('[data-block-id]');
      if (blocks.length === 0) return null;
      let lo = 0;
      let hi = blocks.length - 1;
      let ansIdx = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const r = blocks[mid].getBoundingClientRect();
        if (r.bottom >= scrollerTop) {
          ansIdx = mid;
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }
      if (ansIdx === -1) return null;
      const b = blocks[ansIdx];
      return { id: b.dataset.blockId || null, top: b.getBoundingClientRect().top };
    };

    const handleBeforeDock = () => {
      cancelDeferredDockTextareas();
      const inner = contentInnerRef.current;
      const scroller = contentScrollRef.current;
      const col = getColumnEl();
      if (!inner || !col) {
        beforeCenterX = null;
        beforeLeft = null;
        beforeWidth = null;
        anchorBlockId = null;
        anchorBlockTop = null;
        return;
      }
      // Measure live visual rect (including any active mid-spring WAAPI / GPU transform) for seamless interruption
      const rect = col.getBoundingClientRect();
      beforeCenterX = rect.width > 0 ? rect.left + rect.width / 2 : null;
      beforeLeft = rect.width > 0 ? rect.left : null;
      beforeWidth = rect.width > 0 ? rect.width : null;
      const anchor = scroller ? findAnchorBlock(scroller) : null;
      anchorBlockId = anchor?.id ?? null;
      anchorBlockTop = anchor?.top ?? null;
      stopActiveDockAnim();
    };

    const handleAfterDock = () => {
      cancelDeferredDockTextareas();
      const inner = contentInnerRef.current;
      const scroller = contentScrollRef.current;
      const col = getColumnEl();
      if (beforeCenterX === null || beforeLeft === null || beforeWidth === null || !inner || !col) {
        beforeCenterX = null;
        beforeLeft = null;
        beforeWidth = null;
        anchorBlockId = null;
        anchorBlockTop = null;
        return;
      }
      stopActiveDockAnim();
      if (eclip5eModeBlurActiveRef.current) {
        beforeCenterX = null;
        beforeLeft = null;
        beforeWidth = null;
        anchorBlockId = null;
        anchorBlockTop = null;
        setColShiftX(col, 0, false);
        return;
      }

      // Synchronously clear transform in-place before measuring true target layout coordinates
      setColShiftX(col, 0, false);

      // Flush near-viewport textareas synchronously on frame 1 so scroll anchor & visible wraps stay crisp,
      // and defer offscreen textareas to RAF after docking starts so frame 1 launches in <2ms.
      const colWidthAfter = col.offsetWidth;
      if (Math.abs(colWidthAfter - beforeWidth) > 1) {
        const textareas = Array.from(col.querySelectorAll<HTMLTextAreaElement>('textarea'));
        if (textareas.length > 0) {
          const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
          const visibleTextareas: HTMLTextAreaElement[] = [];
          const offscreenTextareas: HTMLTextAreaElement[] = [];
          for (let i = 0; i < textareas.length; i++) {
            const ta = textareas[i];
            const tr = ta.getBoundingClientRect();
            if (tr.bottom >= -260 && tr.top <= vh + 260) {
              visibleTextareas.push(ta);
            } else {
              offscreenTextareas.push(ta);
            }
          }
          if (visibleTextareas.length > 0) {
            runBatchedTextareaPass(visibleTextareas);
          }
          if (offscreenTextareas.length > 0) {
            deferredDockTextareaRaf = requestAnimationFrame(() => {
              deferredDockTextareaRaf = requestAnimationFrame(() => {
                deferredDockTextareaRaf = null;
                runBatchedTextareaPass(offscreenTextareas);
                contentLenisRef.current?.resize();
              });
            });
          }
        }
        queuedBatchTextareas.clear();
        if (batchedTextareaRafId) {
          cancelAnimationFrame(batchedTextareaRafId);
          batchedTextareaRafId = 0;
        }
      } else {
        flushBatchedTextareaSyncs();
      }

      // Preserve reading scroll position if responsive padding re-wrapped lines above viewport
      if (scroller && anchorBlockId && anchorBlockTop !== null) {
        const escapedId =
          typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(anchorBlockId)
            : anchorBlockId.replace(/["\\]/g, '\\$&');
        const anchoredEl = scroller.querySelector<HTMLElement>(`[data-block-id="${escapedId}"]`);
        if (anchoredEl) {
          const afterTop = anchoredEl.getBoundingClientRect().top;
          const dyScroll = afterTop - anchorBlockTop;
          if (Math.abs(dyScroll) >= 2) {
            scroller.scrollTop += Math.round(dyScroll);
          }
        }
      }
      anchorBlockId = null;
      anchorBlockTop = null;

      const afterRect = col.getBoundingClientRect();
      const afterCenterX = afterRect.left + afterRect.width / 2;
      const centerDx = beforeCenterX - afterCenterX;
      const leftDx = beforeLeft - afterRect.left;

      let dx = centerDx;
      if (afterRect.width < beforeWidth - 3 && beforeLeft < 64) {
        dx = leftDx;
      } else if (afterRect.width > beforeWidth + 3) {
        const minSafeDx = Math.min(beforeLeft, 16) - afterRect.left;
        if (centerDx < minSafeDx) {
          dx = minSafeDx;
        }
      }

      beforeCenterX = null;
      beforeLeft = null;
      beforeWidth = null;

      if (Math.abs(dx) < 0.75) {
        setColShiftX(col, 0, false);
        contentLenisRef.current?.resize();
        return;
      }

      const isLowEnd =
        typeof document !== 'undefined' &&
        document.documentElement.hasAttribute('data-low-end-mode');

      if (typeof col.animate === 'function') {
        col.dataset.dockAnimating = 'true';
        col.style.transform = '';
        dockShiftXRef.current = 0;
        const duration = isLowEnd ? 240 : 380;
        const keyframes = isLowEnd
          ? [{ transform: `translate3d(${dx.toFixed(2)}px, 0, 0)` }, { transform: 'translate3d(0px, 0, 0)' }]
          : buildCompositorSpringKeyframes(dx, duration);
        const waapiAnim = col.animate(keyframes, {
          duration,
          easing: isLowEnd ? 'cubic-bezier(0.22, 1, 0.36, 1)' : 'linear',
          fill: 'none',
        });
        dockWaapiAnimRef.current = waapiAnim;
        const cleanupWaapi = () => {
          if (dockWaapiAnimRef.current === waapiAnim) {
            dockWaapiAnimRef.current = null;
          }
          delete col.dataset.dockAnimating;
          contentLenisRef.current?.resize();
        };
        waapiAnim.onfinish = cleanupWaapi;
        waapiAnim.oncancel = () => {
          if (dockWaapiAnimRef.current === waapiAnim) {
            dockWaapiAnimRef.current = null;
          }
          delete col.dataset.dockAnimating;
        };
        return;
      }

      setColShiftX(col, dx, true);
      const controls = animate(dx, 0, {
        ...(isLowEnd
          ? { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const }
          : {
              type: 'spring' as const,
              stiffness: 300,
              damping: 31,
              mass: 0.74,
              restDelta: 0.5,
              restSpeed: 2,
            }),
        onUpdate: (latest) => {
          setColShiftX(col, latest, true);
        },
        onComplete: () => {
          if (dockAnimControlsRef.current === controls) {
            dockAnimControlsRef.current = null;
          }
          setColShiftX(col, 0, false);
          contentLenisRef.current?.resize();
        },
      });
      dockAnimControlsRef.current = controls;
    };

    window.addEventListener('aether-eclip5e-before-dock', handleBeforeDock);
    window.addEventListener('aether-eclip5e-after-dock', handleAfterDock);
    return () => {
      cancelDeferredDockTextareas();
      window.removeEventListener('aether-eclip5e-before-dock', handleBeforeDock);
      window.removeEventListener('aether-eclip5e-after-dock', handleAfterDock);
      stopActiveDockAnim();
      const col = getColumnEl();
      if (col) setColShiftX(col, 0, false);
    };
  }, [isOpen]);
  const pagesScrollRef = useRef<HTMLDivElement>(null);
  const pagesInnerRef = useRef<HTMLDivElement>(null);
  const insertBlockBarRef = useRef<HTMLDivElement>(null);
  const sectionTabsRef = useRef<HTMLDivElement>(null);
  const contentLenisRef = useRef<Lenis | null>(null);
  const pagesLenisRef = useRef<Lenis | null>(null);
  const canvasGlideCleanupRef = useRef<(() => void) | null>(null);
  const notebookDropdownRef = useRef<HTMLDivElement>(null);
  const [isNotebookDropdownOpen, setIsNotebookDropdownOpen] = useState(false);
  const [copiedNotification, setCopiedNotification] = useState(false);
  const [customFonts, setCustomFonts] = useState<CustomOneNoteFont[]>(() => loadSavedCustomFonts());
  const [fontCapsVersion, setFontCapsVersion] = useState(0);
  const [isFontModalOpen, setIsFontModalOpen] = useState(false);
  const [fontModalTarget, setFontModalTarget] = useState<'page' | { blockId: string; currentFontId: string }>('page');
  const [isMarginMenuOpen, setIsMarginMenuOpen] = useState(false);
  const [marginMenuAnchor, setMarginMenuAnchor] = useState<{ top: number; left: number } | null>(null);
  const marginButtonRef = useRef<HTMLButtonElement | null>(null);
  const marginMenuRef = useRef<HTMLDivElement | null>(null);
  const [isPagesSidebarCollapsed, setIsPagesSidebarCollapsed] = useState<boolean>(
    () => Boolean(getWorkspaceViewMemory(workspaceId).oneNote?.isPagesSidebarCollapsed)
  );
  const [isReadMode, setIsReadMode] = useState<boolean>(
    () => Boolean(getWorkspaceViewMemory(workspaceId).oneNote?.isReadMode)
  );
  const [canvasReadMode, setCanvasReadMode] = useState<boolean>(
    () => Boolean(getWorkspaceViewMemory(workspaceId).oneNote?.isReadMode)
  );
  const isReadModeRef = useRef<boolean>(isReadMode);
  isReadModeRef.current = isReadMode;
  const targetReadModeRef = useRef<boolean>(isReadMode);
  const [readModeTransition, setReadModeTransition] = useState<ReadModeTransitionRequest | null>(null);
  const readModeSwapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readModeClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (readModeSwapTimerRef.current) clearTimeout(readModeSwapTimerRef.current);
      if (readModeClearTimerRef.current) clearTimeout(readModeClearTimerRef.current);
    };
  }, []);
  const [cropModalState, setCropModalState] = useState<{
    imageUrl: string;
    onApply: (croppedDataUrl: string) => void;
  } | null>(null);
  const handleOpenImageCrop = React.useCallback(
    (imageUrl: string, onApply: (croppedDataUrl: string) => void) => {
      setCropModalState({ imageUrl, onApply });
    },
    []
  );
  const [mobilePagesOpen, setMobilePagesOpen] = useState(false);
  const [mobileNavTab, setMobileNavTab] = useState<'pages' | 'notebooks'>('pages');
  const [mobileInsertSheetOpen, setMobileInsertSheetOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  useSmoothHoverHorizontalScroll(insertBlockBarRef, {
    enabled: isOpen && !isMobileViewport && !isReadMode,
  });
  useSmoothHoverHorizontalScroll(sectionTabsRef, { enabled: isOpen && !isMobileViewport });
  const prevWorkspaceIdRef = useRef<string | undefined>(workspaceId);
  const [syncedWorkspaceId, setSyncedWorkspaceId] = useState<string | undefined>(workspaceId);
  const syncedWorkspaceIdRef = useRef<string | undefined>(syncedWorkspaceId);
  syncedWorkspaceIdRef.current = syncedWorkspaceId;
  const isRestoringScrollRef = useRef(false);
  const activePageIdRef = useRef<string>(selectedPageId);
  const activeWorkspaceIdRef = useRef<string | undefined>(workspaceId);
  activeWorkspaceIdRef.current = workspaceId;

  const flushCurrentOneNoteScrollToMemory = useCallback(
    (targetWsId?: string, targetPageId?: string) => {
      if (isRestoringScrollRef.current) return;
      const ws = targetWsId ?? activeWorkspaceIdRef.current;
      const pg = targetPageId ?? activePageIdRef.current;
      if (!ws) return;
      const contentTop = contentLenisRef.current
        ? contentLenisRef.current.scroll
        : contentScrollRef.current?.scrollTop;
      if (typeof contentTop === 'number' && Number.isFinite(contentTop) && pg) {
        setOneNotePageScroll(ws, pg, contentTop);
      }
      const pagesTop = pagesLenisRef.current
        ? pagesLenisRef.current.scroll
        : pagesScrollRef.current?.scrollTop;
      if (typeof pagesTop === 'number' && Number.isFinite(pagesTop)) {
        patchOneNoteViewMemory(ws, {
          pagesSidebarScrollTop: Math.max(0, Math.round(pagesTop)),
        });
      }
      scheduleWorkspaceViewMemoryFlush();
    },
    []
  );

  // Per-section remembered last opened page map (hydrated from persistent workspace view memory)
  const sectionLastPageMapRef = useRef<Record<string, string>>({
    ...(getWorkspaceViewMemory(workspaceId).oneNote?.sectionLastPageById || {}),
  });

  // Track explicitly newly inserted / restored block(s) so ONLY those blocks run entrance glide (supports rapid batches)
  const [newlyAddedBlockId, setNewlyAddedBlockId] = useState<string | null>(null);
  const [newlyAddedBlockIds, setNewlyAddedBlockIds] = useState<Set<string>>(() => new Set());
  const [blockExitKind, setBlockExitKind] = useState<'delete' | 'cut'>('delete');
  const newlyAddedTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const markNewlyAddedBlocks = useCallback((ids: string[], clearAfterMs = 260) => {
    if (!ids || ids.length === 0) return;
    setNewlyAddedBlockId(ids.length === 1 ? ids[0] : null);
    setNewlyAddedBlockIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
    const timer = setTimeout(() => {
      newlyAddedTimersRef.current = newlyAddedTimersRef.current.filter((t) => t !== timer);
      setNewlyAddedBlockIds((prev) => {
        if (prev.size === 0) return prev;
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      setNewlyAddedBlockId((prev) => (prev && ids.includes(prev) ? null : prev));
    }, clearAfterMs);
    newlyAddedTimersRef.current.push(timer);
  }, []);

  useEffect(() => {
    return () => {
      newlyAddedTimersRef.current.forEach((t) => clearTimeout(t));
      newlyAddedTimersRef.current = [];
    };
  }, []);

  // Cross-section & cross-page Search state
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<OneNoteSearchScope>('all');
  const [searchMatchCase, setSearchMatchCase] = useState(false);
  const [activeSearchMatchIndex, setActiveSearchMatchIndex] = useState(0);
  const [highlightedSearchBlockId, setHighlightedSearchBlockId] = useState<string | null>(null);
  const searchHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchMatchesRef = useRef<OneNoteSearchMatch[]>([]);
  const pendingSearchJumpRef = useRef<{ pageId: string; blockId: string | null } | null>(null);

  // Multi-Block Select Mode state (select, copy, paste via hover bar or top toolbar, delete, group reorder)
  const [isBlockSelectMode, setIsBlockSelectMode] = useState(false);
  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([]);
  const [copiedBlocksClipboard, setCopiedBlocksClipboard] = useState<NoteBlock[]>([]);
  const [selectCopiedFeedback, setSelectCopiedFeedback] = useState<'copy' | 'cut' | null>(null);
  const selectCopiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSelectedBlockIdRef = useRef<string | null>(null);
  const [activeNavReorderGroup, setActiveNavReorderGroup] = useState<'notebooks' | 'sections' | 'pages' | null>(null);
  const [activeDragLeadId, setActiveDragLeadId] = useState<string | null>(null);
  const [activeDragClusterIds, setActiveDragClusterIds] = useState<Set<string>>(() => new Set());
  const [settlingLeadId, setSettlingLeadId] = useState<string | null>(null);
  const [settlingDragIds, setSettlingDragIds] = useState<Set<string>>(() => new Set());
  const settlingGenRef = useRef(0);
  const blockMotionYMapRef = useRef<Map<string, MotionValue<number>>>(new Map());
  const registerBlockMotionY = useCallback(
    (blockId: string, mv: MotionValue<number> | null) => {
      if (mv) blockMotionYMapRef.current.set(blockId, mv);
      else blockMotionYMapRef.current.delete(blockId);
    },
    []
  );
  const pendingDragSyncRef = useRef(false);
  const dragSessionRef = useRef<{
    pointerId: number;
    leadBlockId: string;
    clusterIds: Set<string>;
    startClientY: number;
    lastClientY: number;
    prevDesiredDocTop: number;
    dirAccum: number;
    dragDir: 'up' | 'down' | null;
    lastSwapDir: 'up' | 'down' | null;
    lastSwapDesiredDocTop: number | null;
    lastSwapAt: number;
    started: boolean;
    anchorDocY: number;
    startScrollTop: number;
    cleanupListeners: (() => void) | null;
    autoScrollRaf: number | null;
    moveRaf: number | null;
  } | null>(null);
  const blockListRef = useRef<HTMLDivElement | null>(null);
  const pendingBlockFlipRef = useRef<Map<string, number> | null>(null);
  const activeBlockFlipAnimsRef = useRef<Map<string, Animation>>(new Map());
  const isBlockSelectModeRef = useRef(false);
  isBlockSelectModeRef.current = isBlockSelectMode;
  const selectedBlockIdsRef = useRef<string[]>([]);
  selectedBlockIdsRef.current = selectedBlockIds;

  const cancelActiveBlockFlipAnims = useCallback(() => {
    activeBlockFlipAnimsRef.current.forEach((anim) => {
      try {
        anim.cancel();
      } catch {
        // ignore
      }
    });
    activeBlockFlipAnimsRef.current.clear();
  }, []);

  // Snapshot live visual Y positions of visible active blocks right before a reorder or paste
  // so remaining blocks glide smoothly into their new slots on the GPU compositor thread.
  const captureBlockFlipPositions = useCallback((excludeIds?: Set<string>, preserveExisting = false) => {
    if (preserveExisting && pendingBlockFlipRef.current) return;
    const listEl = blockListRef.current;
    if (!listEl) return;
    const activeIds = new Set(
      (draftReorderBlocksRef.current ?? currentPageRef.current?.blocks ?? []).map((b) => b.id)
    );
    const scrollEl = contentScrollRef.current;
    const viewportRect = scrollEl
      ? scrollEl.getBoundingClientRect()
      : { top: 0, bottom: window.innerHeight };
    const minTop = viewportRect.top - 640;
    const maxBottom = viewportRect.bottom + 840;

    const map = new Map<string, number>();
    const children = listEl.children;
    for (let i = 0; i < children.length; i++) {
      const slotEl = children[i] as HTMLElement;
      const id = slotEl.dataset?.blockSlotId;
      if (!id || !activeIds.has(id) || (excludeIds && excludeIds.has(id))) continue;
      if (slotEl.style.pointerEvents === 'none') continue;
      const innerEl = (slotEl.querySelector<HTMLElement>(
        `[data-block-id="${CSS.escape(id)}"]`
      ) || slotEl.firstElementChild) as HTMLElement | null;
      const targetEl = innerEl || slotEl;
      const rect = targetEl.getBoundingClientRect();
      if (rect.bottom < minTop || rect.top > maxBottom) continue;
      map.set(id, rect.top);
    }
    pendingBlockFlipRef.current = map.size > 0 ? map : null;
  }, []);

  useEffect(() => {
    return () => {
      if (selectCopiedTimerRef.current) clearTimeout(selectCopiedTimerRef.current);
      cancelActiveBlockFlipAnims();
    };
  }, [cancelActiveBlockFlipAnims]);

  // Renaming state for notebooks and sections
  const [editingNotebookId, setEditingNotebookId] = useState<string | null>(null);
  const [editingNotebookTitle, setEditingNotebookTitle] = useState('');
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editingSectionTitle, setEditingSectionTitle] = useState('');

  const handleStartRenameNotebook = (nbId: string, currentTitle: string) => {
    setEditingNotebookId(nbId);
    setEditingNotebookTitle(currentTitle);
  };

  const handleSaveRenameNotebook = (nbId: string) => {
    const trimmed = editingNotebookTitle.trim();
    if (trimmed) {
      commitNotebooksImmediate(
        notebooks.map((nb) => (nb.id === nbId ? { ...nb, title: trimmed } : nb))
      );
    }
    setEditingNotebookId(null);
  };

  const handleStartRenameSection = (secId: string, currentTitle: string) => {
    setEditingSectionId(secId);
    setEditingSectionTitle(currentTitle);
  };

  const handleSaveRenameSection = (secId: string) => {
    const trimmed = editingSectionTitle.trim();
    if (trimmed && currentNotebook) {
      commitNotebooksImmediate(
        notebooks.map((nb) => {
          if (nb.id !== currentNotebook.id) return nb;
          return {
            ...nb,
            sections: nb.sections.map((sec) =>
              sec.id === secId ? { ...sec, title: trimmed } : sec
            ),
          };
        })
      );
    }
    setEditingSectionId(null);
  };

  const handleRenamePage = (pageId: string, newTitle: string) => {
    if (!currentNotebook || !currentSection) return;
    commitNotebooksImmediate(
      notebooks.map((nb) => {
        if (nb.id !== currentNotebook.id) return nb;
        return {
          ...nb,
          sections: nb.sections.map((sec) => {
            if (sec.id !== currentSection.id) return sec;
            return {
              ...sec,
              pages: sec.pages.map((p) => {
                if (p.id !== pageId) return p;
                const updatedBlocks = p.blocks.map((b) =>
                  b.type === 'h1' && b.content === p.title ? { ...b, content: newTitle } : b
                );
                return { ...p, title: newTitle, updatedAt: 'Just now', blocks: updatedBlocks };
              }),
            };
          }),
        };
      })
    );
  };

  // Resize smooth scrolling whenever the left pages sidebar expands/collapses
  useEffect(() => {
    const timer = setTimeout(() => {
      pagesLenisRef.current?.resize();
      contentLenisRef.current?.resize();
    }, 320);
    return () => clearTimeout(timer);
  }, [isPagesSidebarCollapsed]);

  // Disables layout animation and spring bounce while the workspace is sliding into view
  const [isWorkspaceEntering, setIsWorkspaceEntering] = useState(isOpen);

  // Live block reorder draft state (commits a single clean Undo entry on drag end)
  const [draftReorderBlocks, setDraftReorderBlocks] = useState<NoteBlock[] | null>(null);
  const draftReorderBlocksRef = useRef<NoteBlock[] | null>(null);

  // Clear any transient drag draft or active canvas scroll glide if the user switches pages
  useEffect(() => {
    dragSessionRef.current?.cleanupListeners?.();
    dragSessionRef.current = null;
    setActiveDragLeadId(null);
    setActiveDragClusterIds(new Set());
    draftReorderBlocksRef.current = null;
    setDraftReorderBlocks(null);
    canvasGlideCleanupRef.current?.();
    return () => {
      canvasGlideCleanupRef.current?.();
    };
  }, [selectedPageId]);

  // Preserves exact canvas scrollTop across in-place block edits/formatting/reorders so the
  // viewport NEVER teleports upward due to textarea/rich-div swaps or focus reflows.
  const preserveContentScroll = useCallback((action: () => void) => {
    const wrapper = contentScrollRef.current;
    const lenis = contentLenisRef.current;
    const savedTop = wrapper ? wrapper.scrollTop : lenis ? lenis.scroll : null;

    action();

    if (savedTop === null || !wrapper) return;
    let userScrolled = false;
    const markUserScroll = () => {
      userScrolled = true;
    };
    wrapper.addEventListener('wheel', markUserScroll, { passive: true, once: true });
    wrapper.addEventListener('touchmove', markUserScroll, { passive: true, once: true });

    const pinIfDrifted = () => {
      if (userScrolled || !wrapper.isConnected) return;
      const maxTop = Math.max(0, wrapper.scrollHeight - wrapper.clientHeight);
      const target = Math.min(savedTop, maxTop);
      if (Math.abs(wrapper.scrollTop - target) > 2) {
        wrapper.scrollTop = target;
        if (contentLenisRef.current) {
          contentLenisRef.current.resize();
          contentLenisRef.current.scrollTo(target, { immediate: true, force: true });
        }
      }
    };

    requestAnimationFrame(() => {
      pinIfDrifted();
      requestAnimationFrame(() => {
        pinIfDrifted();
        wrapper.removeEventListener('wheel', markUserScroll);
        wrapper.removeEventListener('touchmove', markUserScroll);
      });
    });
  }, []);

  // Smoothly animate & stabilize canvas scroll position after deleting or cutting blocks.
  // Pre-measures removed block height so exit height-collapse animations smoothly glide
  // the scroll position back into place instead of snapping or jumping.
  const scrollStabilizeTimerRef = useRef<number | null>(null);
  const pendingRemovalScrollRef = useRef<{
    savedTop: number;
    prevInlinePad: string;
    basePadPx: number;
    oldMaxScroll: number;
    removedHeightPx: number;
    aboveViewportRemovedPx: number;
  } | null>(null);
  const removalPadCleanupRef = useRef<(() => void) | null>(null);

  const prepareRemovalScrollAnchor = useCallback((removingBlockIds?: Set<string>) => {
    removalPadCleanupRef.current?.();
    const wrapper = contentScrollRef.current;
    const inner = contentInnerRef.current;
    if (!wrapper || !inner) {
      pendingRemovalScrollRef.current = null;
      return;
    }
    const prevInlinePad = inner.style.paddingBottom;
    const basePadPx = parseFloat(window.getComputedStyle(inner).paddingBottom) || 0;
    const oldMaxScroll = Math.max(0, wrapper.scrollHeight - wrapper.clientHeight);
    const viewportTop = wrapper.getBoundingClientRect().top;

    let removedHeightPx = 0;
    let aboveViewportRemovedPx = 0;
    const listEl = blockListRef.current;
    if (listEl && removingBlockIds && removingBlockIds.size > 0) {
      removingBlockIds.forEach((id) => {
        const slotEl = listEl.querySelector<HTMLElement>(
          `[data-block-slot-id="${CSS.escape(id)}"]`
        );
        if (!slotEl) return;
        const rect = slotEl.getBoundingClientRect();
        const style = window.getComputedStyle(slotEl);
        const h =
          rect.height +
          (parseFloat(style.marginTop) || 0) +
          (parseFloat(style.marginBottom) || 0);
        if (h > 0) {
          removedHeightPx += h;
          if (rect.bottom <= viewportTop) {
            aboveViewportRemovedPx += h;
          } else if (rect.top < viewportTop) {
            aboveViewportRemovedPx += viewportTop - rect.top;
          }
        }
      });
    }

    pendingRemovalScrollRef.current = {
      savedTop: wrapper.scrollTop,
      prevInlinePad,
      basePadPx,
      oldMaxScroll,
      removedHeightPx,
      aboveViewportRemovedPx,
    };
  }, []);

  const stabilizeScrollAfterRemoval = useCallback(() => {
    if (scrollStabilizeTimerRef.current !== null) {
      window.clearTimeout(scrollStabilizeTimerRef.current);
      scrollStabilizeTimerRef.current = null;
    }
    scrollStabilizeTimerRef.current = window.setTimeout(() => {
      scrollStabilizeTimerRef.current = null;
      contentLenisRef.current?.resize();
    }, 300);
  }, []);

  useEffect(() => {
    return () => {
      if (scrollStabilizeTimerRef.current !== null) {
        window.clearTimeout(scrollStabilizeTimerRef.current);
        scrollStabilizeTimerRef.current = null;
      }
      dragSessionRef.current?.cleanupListeners?.();
      dragSessionRef.current = null;
      removalPadCleanupRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setIsWorkspaceEntering(true);
      const timer = setTimeout(() => {
        setIsWorkspaceEntering(false);
      }, 650);
      return () => clearTimeout(timer);
    } else {
      setIsWorkspaceEntering(false);
    }
  }, [isOpen]);

  // (Cursor spotlight & scroll fade for OneNote tiles are handled centrally by usePointerSpotlightEngine)

  // Transition state for crisp, GPU-light blur-out -> hold -> blur-in on page, section & notebook switches
  const [blurTransitionSpeed] = useBlurTransitionSpeed();
  const blurTimings = useMemo(() => getBlurTransitionTimings(blurTransitionSpeed), [blurTransitionSpeed]);
  const noteSwitchTimings = useMemo(() => {
    const outSec = blurTimings.outSec;
    const pageInSec = blurTimings.inSec;
    const sectionInSec = blurTimings.inSectionSec;
    const notebookInSec = blurTimings.inNotebookSec;
    return {
      pageOutSec: outSec,
      sectionOutSec: outSec,
      notebookOutSec: outSec,
      pageOutDelayMs: blurTimings.outDelayMs,
      sectionOutDelayMs: blurTimings.outDelayMs,
      notebookOutDelayMs: blurTimings.outDelayMs,
      alreadyHiddenDelayMs: blurTimings.alreadyHiddenDelayMs,
      pageInSec,
      sectionInSec,
      notebookInSec,
      pageInCleanupMs: Math.round(pageInSec * 1000) + 45,
      sectionInCleanupMs: Math.round(sectionInSec * 1000) + 45,
      notebookInCleanupMs: Math.round(notebookInSec * 1000) + 45,
    };
  }, [blurTimings]);
  const blurTimingsRef = useRef(blurTimings);
  blurTimingsRef.current = blurTimings;
  const noteSwitchTimingsRef = useRef(noteSwitchTimings);
  noteSwitchTimingsRef.current = noteSwitchTimings;

  const [lastTransition, setLastTransition] = useState<'none' | 'section' | 'page' | 'notebook' | 'eclipse'>('none');
  const [canvasPhase, setCanvasPhase] = useState<'idle' | 'out' | 'hold' | 'in'>('idle');
  const canvasPhaseRef = useRef<'idle' | 'out' | 'hold' | 'in'>('idle');
  canvasPhaseRef.current = canvasPhase;
  const [pendingNavHighlight, setPendingNavHighlight] = useState<{
    notebookId?: string;
    sectionId?: string;
    pageId?: string;
  } | null>(null);
  const [pagesSidebarBlurFx, setPagesSidebarBlurFx] = useState<{
    key: number;
    kind: 'section' | 'notebook';
  } | null>(null);
  const [sectionsBarBlurFx, setSectionsBarBlurFx] = useState<number | null>(null);

  const fxNonceRef = useRef(0);
  const pendingSwitchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealRaf1Ref = useRef<number | null>(null);
  const revealRaf2Ref = useRef<number | null>(null);
  const pagesBlurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sectionsBlurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCanvasTransitionTimers = useCallback(() => {
    if (pendingSwitchTimerRef.current) {
      clearTimeout(pendingSwitchTimerRef.current);
      pendingSwitchTimerRef.current = null;
    }
    if (revealIdleTimerRef.current) {
      clearTimeout(revealIdleTimerRef.current);
      revealIdleTimerRef.current = null;
    }
    if (revealRaf1Ref.current !== null) {
      cancelAnimationFrame(revealRaf1Ref.current);
      revealRaf1Ref.current = null;
    }
    if (revealRaf2Ref.current !== null) {
      cancelAnimationFrame(revealRaf2Ref.current);
      revealRaf2Ref.current = null;
    }
  }, []);

  const scheduleBlurOutCommit = useCallback(
    (kind: 'page' | 'section' | 'notebook' | 'eclipse', commit: () => void) => {
      clearCanvasTransitionTimers();
      const t = blurTimingsRef.current;
      const nt = noteSwitchTimingsRef.current;

      const alreadyHidden = canvasPhaseRef.current === 'out' || canvasPhaseRef.current === 'hold';
      const baseOutDelay =
        kind === 'eclipse'
          ? Math.max(70, Math.round(t.outDelayMs * 0.72))
          : kind === 'notebook'
          ? nt.notebookOutDelayMs
          : kind === 'section'
          ? nt.sectionOutDelayMs
          : nt.pageOutDelayMs;
      const delayMs = alreadyHidden
        ? kind === 'eclipse'
          ? t.alreadyHiddenDelayMs
          : nt.alreadyHiddenDelayMs
        : baseOutDelay;
      if (kind !== 'eclipse') {
        setLastTransition(kind);
      }
      setCanvasPhase('out');

      pendingSwitchTimerRef.current = setTimeout(() => {
        pendingSwitchTimerRef.current = null;
        // Hold invisible while React commits the target page synchronously before first painted frame
        setCanvasPhase('hold');
        commit();
        if (kind !== 'eclipse') {
          setPendingNavHighlight(null);
        }

        // Double rAF guarantees committed target page & scroll restoration paint cleanly behind hold before liquid blur-in starts
        revealRaf1Ref.current = requestAnimationFrame(() => {
          revealRaf1Ref.current = null;
          revealRaf2Ref.current = requestAnimationFrame(() => {
            revealRaf2Ref.current = null;
            setCanvasPhase('in');
            const latestT = blurTimingsRef.current;
            const latestNt = noteSwitchTimingsRef.current;
            const revealMs =
              kind === 'eclipse'
                ? Math.round(Math.max(0.2, +(latestT.inSec * 0.56).toFixed(3)) * 1000) + 45
                : kind === 'notebook'
                ? latestNt.notebookInCleanupMs
                : kind === 'section'
                ? latestNt.sectionInCleanupMs
                : latestNt.pageInCleanupMs;
            revealIdleTimerRef.current = setTimeout(() => {
              revealIdleTimerRef.current = null;
              setCanvasPhase('idle');
              setLastTransition('none');
            }, revealMs);
          });
        });
      }, delayMs);
    },
    [clearCanvasTransitionTimers]
  );

  // Eclipse mode switches use coupled GPU FLIP glides (handleBeforeDock/handleAfterDock) without blurring the canvas

  const triggerPagesSidebarBlur = useCallback((kind: 'section' | 'notebook') => {
    const key = ++fxNonceRef.current;
    setPagesSidebarBlurFx({ key, kind });
    if (pagesBlurTimerRef.current) clearTimeout(pagesBlurTimerRef.current);
    const ms = Math.max(280, Math.round(blurTimingsRef.current.inSectionSec * 840));
    pagesBlurTimerRef.current = setTimeout(() => {
      pagesBlurTimerRef.current = null;
      setPagesSidebarBlurFx((cur) => (cur?.key === key ? null : cur));
    }, ms);
  }, []);

  const triggerSectionsBarBlur = useCallback(() => {
    const key = ++fxNonceRef.current;
    setSectionsBarBlurFx(key);
    if (sectionsBlurTimerRef.current) clearTimeout(sectionsBlurTimerRef.current);
    const ms = Math.max(280, Math.round(blurTimingsRef.current.inSectionSec * 840));
    sectionsBlurTimerRef.current = setTimeout(() => {
      sectionsBlurTimerRef.current = null;
      setSectionsBarBlurFx((cur) => (cur === key ? null : cur));
    }, ms);
  }, []);

  useEffect(() => {
    return () => {
      clearCanvasTransitionTimers();
      if (pagesBlurTimerRef.current) clearTimeout(pagesBlurTimerRef.current);
      if (sectionsBlurTimerRef.current) clearTimeout(sectionsBlurTimerRef.current);
    };
  }, [clearCanvasTransitionTimers]);

  const currentNotebook = notebooks.find((nb) => nb.id === selectedNotebookId) || notebooks[0] || null;
  const currentSection =
    currentNotebook?.sections?.find((s) => s.id === selectedSectionId) ||
    currentNotebook?.sections?.[0] || null;
  const currentPage =
    currentSection?.pages?.find((p) => p.id === selectedPageId) || currentSection?.pages?.[0] || null;

  activePageIdRef.current = currentPage?.id || selectedPageId;

  // Keep per-section remembered page map synced with current active section & page
  useEffect(() => {
    if (!workspaceId || syncedWorkspaceId !== workspaceId) return;
    const secId = currentSection?.id;
    const pgId = currentPage?.id;
    if (secId && pgId) {
      sectionLastPageMapRef.current[secId] = pgId;
      setOneNoteSectionLastPage(workspaceId, secId, pgId);
    }
  }, [workspaceId, syncedWorkspaceId, currentSection?.id, currentPage?.id]);

  // Restore saved notebook/section/page & sidebar state whenever switching to another workspace
  useEffect(() => {
    if (prevWorkspaceIdRef.current === workspaceId) {
      if (syncedWorkspaceId !== workspaceId) {
        setSyncedWorkspaceId(workspaceId);
      }
      return;
    }
    const outgoingWsId = prevWorkspaceIdRef.current;
    const outgoingPageId = activePageIdRef.current;
    if (
      pendingUpstreamNotebooksRef.current &&
      (!outgoingWsId || pendingUpstreamWorkspaceIdRef.current === outgoingWsId)
    ) {
      flushPendingUpstreamNotebooks();
    }
    flushCurrentOneNoteScrollToMemory(outgoingWsId, outgoingPageId);
    prevWorkspaceIdRef.current = workspaceId;

    const targetNotebooks = propNotebooks;
    lastCommittedNotebooksRef.current = targetNotebooks;
    setLocalNotebooks(targetNotebooks);

    sectionLastPageMapRef.current = {
      ...(getWorkspaceViewMemory(workspaceId).oneNote?.sectionLastPageById || {}),
    };
    const restored = resolveInitialOneNoteSelection(workspaceId, targetNotebooks);
    clearCanvasTransitionTimers();
    setPendingNavHighlight(null);
    setCanvasPhase('idle');
    setLastTransition('none');
    setSelectedNotebookId(restored.notebookId);
    setSelectedSectionId(restored.sectionId);
    setSelectedPageId(restored.pageId);
    setIsPagesSidebarCollapsed(
      Boolean(getWorkspaceViewMemory(workspaceId).oneNote?.isPagesSidebarCollapsed)
    );
    const savedReadMode = Boolean(getWorkspaceViewMemory(workspaceId).oneNote?.isReadMode);
    if (readModeSwapTimerRef.current) {
      clearTimeout(readModeSwapTimerRef.current);
      readModeSwapTimerRef.current = null;
    }
    if (readModeClearTimerRef.current) {
      clearTimeout(readModeClearTimerRef.current);
      readModeClearTimerRef.current = null;
    }
    setReadModeTransition(null);
    isReadModeRef.current = savedReadMode;
    targetReadModeRef.current = savedReadMode;
    setIsReadMode(savedReadMode);
    setCanvasReadMode(savedReadMode);
    // Release prior workspace undo/redo history to keep JS heap lean
    undoStacksRef.current = {};
    redoStacksRef.current = {};
    historyPageOrderRef.current = [];
    lastHistorySnapRef.current = null;
    setHistoryState({ canUndo: false, canRedo: false });
    setSyncedWorkspaceId(workspaceId);
  }, [
    workspaceId,
    propNotebooks,
    syncedWorkspaceId,
    flushPendingUpstreamNotebooks,
    flushCurrentOneNoteScrollToMemory,
    clearCanvasTransitionTimers,
  ]);

  // Persist active notebook / section / page / sidebar collapse / read mode state per workspace
  useEffect(() => {
    if (!workspaceId || syncedWorkspaceId !== workspaceId) return;
    patchOneNoteViewMemory(workspaceId, {
      selectedNotebookId: currentNotebook?.id || selectedNotebookId,
      selectedSectionId: currentSection?.id || selectedSectionId,
      selectedPageId: currentPage?.id || selectedPageId,
      isPagesSidebarCollapsed,
      isReadMode,
    });
  }, [
    workspaceId,
    syncedWorkspaceId,
    currentNotebook?.id,
    currentSection?.id,
    currentPage?.id,
    selectedNotebookId,
    selectedSectionId,
    selectedPageId,
    isPagesSidebarCollapsed,
    isReadMode,
  ]);

  // Sync selected IDs if current selections don't exist in notebooks
  useEffect(() => {
    if (syncedWorkspaceId !== workspaceId) return;
    if (notebooks.length > 0) {
      const nbExists = notebooks.some((nb) => nb.id === selectedNotebookId);
      if (!nbExists) {
        const restored = resolveInitialOneNoteSelection(workspaceId, notebooks);
        setSelectedNotebookId(restored.notebookId);
        setSelectedSectionId(restored.sectionId);
        setSelectedPageId(restored.pageId);
      }
    }
  }, [notebooks, selectedNotebookId, workspaceId, syncedWorkspaceId]);

  // Jump immediately to an AI-generated note page created from NotebookLM
  useEffect(() => {
    const handleFocusPage = (evt: Event) => {
      const detail = (evt as CustomEvent<{
        workspaceId?: string;
        notebookId?: string;
        sectionId?: string;
        pageId?: string;
      }>).detail;
      if (!detail) return;
      if (detail.workspaceId && workspaceId && detail.workspaceId !== workspaceId) return;
      if (detail.notebookId) setSelectedNotebookId(detail.notebookId);
      if (detail.sectionId) setSelectedSectionId(detail.sectionId);
      if (detail.pageId) setSelectedPageId(detail.pageId);
    };
    window.addEventListener(ONENOTE_FOCUS_PAGE_EVENT, handleFocusPage);
    return () => window.removeEventListener(ONENOTE_FOCUS_PAGE_EVENT, handleFocusPage);
  }, [workspaceId]);

  // Keep latest notebooks & active selection in refs so callbacks stay referentially stable across keystrokes
  const notebooksRef = useRef(notebooks);
  notebooksRef.current = notebooks;
  const activeIdsRef = useRef({
    notebookId: currentNotebook?.id,
    sectionId: currentSection?.id,
    pageId: currentPage?.id,
  });
  activeIdsRef.current = {
    notebookId: currentNotebook?.id,
    sectionId: currentSection?.id,
    pageId: currentPage?.id,
  };
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;

  // Per-page multi-step Undo / Redo history stacks (restores deleted blocks, edits, reorders, formatting, typography)
  type PageHistorySnapshot = {
    title: string;
    blocks: NoteBlock[];
    fontFamily?: string;
    fontSizeScale?: number;
    letterSpacingEm?: number;
    wordSpacingEm?: number;
  };
  const MAX_HISTORY_ENTRIES = 35;
  const MAX_HISTORY_PAGES = 6;
  const undoStacksRef = useRef<Record<string, PageHistorySnapshot[]>>({});
  const redoStacksRef = useRef<Record<string, PageHistorySnapshot[]>>({});
  const historyPageOrderRef = useRef<string[]>([]);
  const lastHistorySnapRef = useRef<{ pageId: string; ts: number; kind: 'typing' | 'structural' } | null>(null);
  const [historyState, setHistoryState] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });

  const touchHistoryPageLru = useCallback((pageId: string) => {
    const order = historyPageOrderRef.current;
    const existingIdx = order.indexOf(pageId);
    if (existingIdx !== -1) order.splice(existingIdx, 1);
    order.push(pageId);
    while (order.length > MAX_HISTORY_PAGES) {
      const evicted = order.shift();
      if (evicted && evicted !== pageId) {
        delete undoStacksRef.current[evicted];
        delete redoStacksRef.current[evicted];
      }
    }
  }, []);

  // Structural-sharing snapshot cloner: preserves shared immutable string pointers (e.g. multi-MB imageUrl/sideImageUrl)
  // while safely copying block objects and small nested arrays/tables/diagrams/drawings
  const cloneNoteBlockShallow = (b: NoteBlock): NoteBlock => {
    const copy: NoteBlock = { ...b };
    if (b.tableHeaders) copy.tableHeaders = b.tableHeaders.slice();
    if (b.tableRows) copy.tableRows = b.tableRows.map((row) => row.slice());
    if (b.tableCellColors) copy.tableCellColors = { ...b.tableCellColors };
    if (b.tableColWidths) copy.tableColWidths = b.tableColWidths.slice();
    if (b.tableRowHeights) copy.tableRowHeights = b.tableRowHeights.slice();
    if (b.todoItems) copy.todoItems = b.todoItems.map((item) => ({ ...item }));
    if (b.bulletItems) copy.bulletItems = b.bulletItems.map((item) => ({ ...item }));
    if (b.numberedItems) copy.numberedItems = b.numberedItems.map((item) => ({ ...item }));
    if (b.sideBulletItems) copy.sideBulletItems = b.sideBulletItems.map((item) => ({ ...item }));
    if (b.diagramData) {
      copy.diagramData = {
        ...b.diagramData,
        nodes: b.diagramData.nodes.map((n) => ({ ...n })),
        edges: b.diagramData.edges.map((e) => ({ ...e })),
      };
    }
    if (b.drawingData) {
      copy.drawingData = {
        ...b.drawingData,
        strokes: b.drawingData.strokes.slice(),
        shapes: b.drawingData.shapes ? b.drawingData.shapes.slice() : undefined,
        texts: b.drawingData.texts ? b.drawingData.texts.slice() : undefined,
      };
    }
    return copy;
  };

  const clonePageSnapshot = (page: OneNotePage): PageHistorySnapshot => ({
    title: page.title,
    blocks: page.blocks.map(cloneNoteBlockShallow),
    fontFamily: page.fontFamily,
    fontSizeScale: page.fontSizeScale,
    letterSpacingEm: page.letterSpacingEm,
    wordSpacingEm: page.wordSpacingEm,
  });

  const syncHistoryUi = useCallback((pageId?: string) => {
    const pid = pageId ?? activeIdsRef.current.pageId;
    if (!pid) {
      setHistoryState((prev) => (prev.canUndo || prev.canRedo ? { canUndo: false, canRedo: false } : prev));
      return;
    }
    const nextUndo = (undoStacksRef.current[pid]?.length ?? 0) > 0;
    const nextRedo = (redoStacksRef.current[pid]?.length ?? 0) > 0;
    setHistoryState((prev) =>
      prev.canUndo === nextUndo && prev.canRedo === nextRedo
        ? prev
        : { canUndo: nextUndo, canRedo: nextRedo }
    );
  }, []);

  useEffect(() => {
    syncHistoryUi(currentPage?.id);
  }, [currentPage?.id, syncHistoryUi]);

  // High-performance structural sharing updater with automatic Undo/Redo snapshotting (stable callback identity!)
  const updateCurrentPage = React.useCallback(
    (
      updater: (page: OneNotePage) => OneNotePage,
      options?: { historyKind?: 'typing' | 'structural' | 'skip'; deferUpstream?: boolean }
    ) => {
      if (isReadModeRef.current) return;
      const { notebookId, sectionId, pageId } = activeIdsRef.current;
      if (!notebookId || !sectionId || !pageId) return;
      const historyKind = options?.historyKind ?? 'structural';
      let didMutate = false;
      let resolvedKind: 'typing' | 'structural' | 'skip' = historyKind;
      const nextNotebooks = notebooksRef.current.map((nb) => {
        if (nb.id !== notebookId) return nb;
        return {
          ...nb,
          sections: nb.sections.map((sec) => {
            if (sec.id !== sectionId) return sec;
            return {
              ...sec,
              pages: sec.pages.map((p) => {
                if (p.id !== pageId) return p;
                const nextPage = updater(p);
                if (nextPage === p) return p;
                didMutate = true;
                if (historyKind !== 'skip') {
                  const now = Date.now();
                  const effectiveKind: 'typing' | 'structural' =
                    historyKind === 'structural' || p.blocks.length !== nextPage.blocks.length
                      ? 'structural'
                      : 'typing';
                  resolvedKind = effectiveKind;
                  const lastSnap = lastHistorySnapRef.current;
                  const shouldCoalesce =
                    effectiveKind === 'typing' &&
                    lastSnap !== null &&
                    lastSnap.pageId === pageId &&
                    lastSnap.kind === 'typing' &&
                    now - lastSnap.ts < 650;
                  if (!shouldCoalesce) {
                    const stack = undoStacksRef.current[pageId] ?? [];
                    stack.push(clonePageSnapshot(p));
                    if (stack.length > MAX_HISTORY_ENTRIES) {
                      stack.splice(0, stack.length - MAX_HISTORY_ENTRIES);
                    }
                    undoStacksRef.current[pageId] = stack;
                    touchHistoryPageLru(pageId);
                  }
                  lastHistorySnapRef.current = { pageId, ts: now, kind: effectiveKind };
                  redoStacksRef.current[pageId] = [];
                }
                return nextPage;
              }),
            };
          }),
        };
      });
      if (!didMutate) return;
      notebooksRef.current = nextNotebooks;
      if (resolvedKind === 'typing' || options?.deferUpstream) {
        commitNotebooksDebounced(nextNotebooks);
      } else {
        commitNotebooksImmediate(nextNotebooks);
      }
      if (historyKind !== 'skip') {
        syncHistoryUi(pageId);
      }
    },
    [commitNotebooksDebounced, commitNotebooksImmediate, syncHistoryUi, touchHistoryPageLru]
  );

  const scrollCanvasSmoothlyToElementRef = useRef<
    ((targetEl: HTMLElement, mode: 'insert-bottom' | 'insert-inline' | 'search-jump') => void) | null
  >(null);

  const handleUndo = useCallback(() => {
    if (isReadModeRef.current) return;
    const { notebookId, sectionId, pageId } = activeIdsRef.current;
    if (!notebookId || !sectionId || !pageId) return;
    const undoStack = undoStacksRef.current[pageId];
    if (!undoStack || undoStack.length === 0) return;
    const snapshot = undoStack.pop()!;

    const prevBlocks = currentPageRef.current?.blocks ?? [];
    const prevIds = new Set(prevBlocks.map((b) => b.id));
    const nextIds = new Set(snapshot.blocks.map((b) => b.id));
    const removedIds = new Set(prevBlocks.filter((b) => !nextIds.has(b.id)).map((b) => b.id));
    const addedIds = snapshot.blocks.filter((b) => !prevIds.has(b.id)).map((b) => b.id);
    const keptPrev = prevBlocks.filter((b) => nextIds.has(b.id)).map((b) => b.id);
    const keptNext = snapshot.blocks.filter((b) => prevIds.has(b.id)).map((b) => b.id);
    const didReorderKept =
      keptPrev.length === keptNext.length && keptPrev.some((id, idx) => keptNext[idx] !== id);

    if (removedIds.size > 0) {
      prepareRemovalScrollAnchor(removedIds);
      setBlockExitKind('delete');
      if (didReorderKept || addedIds.length > 0) {
        captureBlockFlipPositions(removedIds);
      }
    } else if (addedIds.length > 0 || didReorderKept) {
      captureBlockFlipPositions();
    }
    if (addedIds.length > 0) {
      markNewlyAddedBlocks(addedIds, 260);
    }

    let applied = false;
    const nextNotebooks = notebooksRef.current.map((nb) => {
      if (nb.id !== notebookId) return nb;
      return {
        ...nb,
        sections: nb.sections.map((sec) => {
          if (sec.id !== sectionId) return sec;
          return {
            ...sec,
            pages: sec.pages.map((p) => {
              if (p.id !== pageId) return p;
              applied = true;
              const redoStack = redoStacksRef.current[pageId] ?? [];
              redoStack.push(clonePageSnapshot(p));
              if (redoStack.length > MAX_HISTORY_ENTRIES) {
                redoStack.splice(0, redoStack.length - MAX_HISTORY_ENTRIES);
              }
              redoStacksRef.current[pageId] = redoStack;
              return {
                ...p,
                title: snapshot.title,
                blocks: snapshot.blocks,
                fontFamily: snapshot.fontFamily,
                fontSizeScale: snapshot.fontSizeScale,
                letterSpacingEm: snapshot.letterSpacingEm,
                wordSpacingEm: snapshot.wordSpacingEm,
                updatedAt: 'Just now',
              };
            }),
          };
        }),
      };
    });
    if (!applied) return;
    lastHistorySnapRef.current = null;
    notebooksRef.current = nextNotebooks;
    commitNotebooksDebounced(nextNotebooks);
    syncHistoryUi(pageId);

    if (removedIds.size > 0) {
      stabilizeScrollAfterRemoval();
    } else if (addedIds.length > 0) {
      const targetId = addedIds[0];
      requestAnimationFrame(() => {
        const wrap = contentScrollRef.current;
        const el = document.querySelector(`[data-block-id="${CSS.escape(targetId)}"]`) as HTMLElement | null;
        if (!wrap || !el) return;
        const wr = wrap.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        if (er.top < wr.top + 48 || er.bottom > wr.bottom - 72) {
          scrollCanvasSmoothlyToElementRef.current?.(el, 'insert-inline');
        } else {
          contentLenisRef.current?.resize();
        }
      });
    } else {
      requestAnimationFrame(() => {
        contentLenisRef.current?.resize();
      });
    }
  }, [
    captureBlockFlipPositions,
    commitNotebooksDebounced,
    markNewlyAddedBlocks,
    prepareRemovalScrollAnchor,
    stabilizeScrollAfterRemoval,
    syncHistoryUi,
  ]);

  const handleRedo = useCallback(() => {
    if (isReadModeRef.current) return;
    const { notebookId, sectionId, pageId } = activeIdsRef.current;
    if (!notebookId || !sectionId || !pageId) return;
    const redoStack = redoStacksRef.current[pageId];
    if (!redoStack || redoStack.length === 0) return;
    const snapshot = redoStack.pop()!;

    const prevBlocks = currentPageRef.current?.blocks ?? [];
    const prevIds = new Set(prevBlocks.map((b) => b.id));
    const nextIds = new Set(snapshot.blocks.map((b) => b.id));
    const removedIds = new Set(prevBlocks.filter((b) => !nextIds.has(b.id)).map((b) => b.id));
    const addedIds = snapshot.blocks.filter((b) => !prevIds.has(b.id)).map((b) => b.id);
    const keptPrev = prevBlocks.filter((b) => nextIds.has(b.id)).map((b) => b.id);
    const keptNext = snapshot.blocks.filter((b) => prevIds.has(b.id)).map((b) => b.id);
    const didReorderKept =
      keptPrev.length === keptNext.length && keptPrev.some((id, idx) => keptNext[idx] !== id);

    if (removedIds.size > 0) {
      prepareRemovalScrollAnchor(removedIds);
      setBlockExitKind('delete');
      if (didReorderKept || addedIds.length > 0) {
        captureBlockFlipPositions(removedIds);
      }
    } else if (addedIds.length > 0 || didReorderKept) {
      captureBlockFlipPositions();
    }
    if (addedIds.length > 0) {
      markNewlyAddedBlocks(addedIds, 260);
    }

    let applied = false;
    const nextNotebooks = notebooksRef.current.map((nb) => {
      if (nb.id !== notebookId) return nb;
      return {
        ...nb,
        sections: nb.sections.map((sec) => {
          if (sec.id !== sectionId) return sec;
          return {
            ...sec,
            pages: sec.pages.map((p) => {
              if (p.id !== pageId) return p;
              applied = true;
              const undoStack = undoStacksRef.current[pageId] ?? [];
              undoStack.push(clonePageSnapshot(p));
              if (undoStack.length > MAX_HISTORY_ENTRIES) {
                undoStack.splice(0, undoStack.length - MAX_HISTORY_ENTRIES);
              }
              undoStacksRef.current[pageId] = undoStack;
              return {
                ...p,
                title: snapshot.title,
                blocks: snapshot.blocks,
                fontFamily: snapshot.fontFamily,
                fontSizeScale: snapshot.fontSizeScale,
                letterSpacingEm: snapshot.letterSpacingEm,
                wordSpacingEm: snapshot.wordSpacingEm,
                updatedAt: 'Just now',
              };
            }),
          };
        }),
      };
    });
    if (!applied) return;
    lastHistorySnapRef.current = null;
    notebooksRef.current = nextNotebooks;
    commitNotebooksDebounced(nextNotebooks);
    syncHistoryUi(pageId);

    if (removedIds.size > 0) {
      stabilizeScrollAfterRemoval();
    } else if (addedIds.length > 0) {
      const targetId = addedIds[0];
      requestAnimationFrame(() => {
        const wrap = contentScrollRef.current;
        const el = document.querySelector(`[data-block-id="${CSS.escape(targetId)}"]`) as HTMLElement | null;
        if (!wrap || !el) return;
        const wr = wrap.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        if (er.top < wr.top + 48 || er.bottom > wr.bottom - 72) {
          scrollCanvasSmoothlyToElementRef.current?.(el, 'insert-inline');
        } else {
          contentLenisRef.current?.resize();
        }
      });
    } else {
      requestAnimationFrame(() => {
        contentLenisRef.current?.resize();
      });
    }
  }, [
    captureBlockFlipPositions,
    commitNotebooksDebounced,
    markNewlyAddedBlocks,
    prepareRemovalScrollAnchor,
    stabilizeScrollAfterRemoval,
    syncHistoryUi,
  ]);

  // Global keyboard shortcuts for Undo (Ctrl/Cmd+Z) & Redo (Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y) inside Aether-Note
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      if (isFontModalOpen || editingNotebookId || editingSectionId) return;
      // Ignore if focused inside floating AI chat, modal dialog, or sidebar search/rename inputs outside the note canvas
      const target = e.target as HTMLElement | null;
      if (target) {
        if (target.closest('[data-eclip5e-chat], [role="dialog"], [data-aether-code-editor="true"]')) return;
        const isFormControl =
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target.isContentEditable;
        if (isFormControl && !target.closest('[data-onenote-canvas="true"]')) return;
      }
      const isRedo = (key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey);
      const isUndo = key === 'z' && !e.shiftKey;
      const pid = activeIdsRef.current.pageId;
      if (!pid) return;
      if (isUndo && (undoStacksRef.current[pid]?.length ?? 0) > 0) {
        e.preventDefault();
        e.stopPropagation();
        handleUndo();
      } else if (isRedo && (redoStacksRef.current[pid]?.length ?? 0) > 0) {
        e.preventDefault();
        e.stopPropagation();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, isFontModalOpen, editingNotebookId, editingSectionId, handleUndo, handleRedo]);

  // Auto-load any Google or uploaded custom fonts referenced by the active page or its blocks
  useEffect(() => {
    if (!currentPage) return;
    if (currentPage.fontFamily) {
      void ensureOneNoteFontLoaded(currentPage.fontFamily, customFonts);
    }
    for (const blk of currentPage.blocks) {
      if (blk.fontFamily) {
        void ensureOneNoteFontLoaded(blk.fontFamily, customFonts);
      }
    }
  }, [currentPage, customFonts]);

  // Refresh synthetic bold/italic flags whenever a newly loaded Google/uploaded font settles
  useEffect(() => {
    const onFontsUpdated = () => setFontCapsVersion((v) => v + 1);
    window.addEventListener(ONENOTE_FONTS_UPDATED_EVENT, onFontsUpdated);
    return () => window.removeEventListener(ONENOTE_FONTS_UPDATED_EVENT, onFontsUpdated);
  }, []);

  // Auto-calibrate every block's textarea height & Lenis scroll height immediately on font size/family/spacing/margin changes
  const lastTypographyPageIdRef = useRef<string | undefined>(undefined);
  const typographyRecalibrateSig = useMemo(() => {
    if (!currentPage) return '';
    const blockTypo = currentPage.blocks
      .map(
        (b) =>
          `${b.id}:${b.fontSizeScale ?? ''}:${b.fontFamily ?? ''}:${b.letterSpacingEm ?? ''}:${b.wordSpacingEm ?? ''}`
      )
      .join('|');
    const customSig = customFonts.map((f) => `${f.id}:${f.nativeScale ?? 1}`).join(',');
    return `${currentPage.fontSizeScale ?? 1}|${currentPage.fontFamily ?? 'default'}|${currentPage.letterSpacingEm ?? 0}|${currentPage.wordSpacingEm ?? 0}|${currentPage.pageMargin ?? 'normal'}|${customSig}|${fontCapsVersion}|${isPagesSidebarCollapsed ? 1 : 0}|${blockTypo}`;
  }, [currentPage, customFonts, fontCapsVersion, isPagesSidebarCollapsed]);

  useLayoutEffect(() => {
    if (!isOpen || !currentPage) return;
    const isPageSwitch = lastTypographyPageIdRef.current !== currentPage.id;
    lastTypographyPageIdRef.current = currentPage.id;
    // Freshly mounted page textareas already self-measure synchronously in their own useLayoutEffect;
    // avoid firing a redundant 3-frame ONENOTE_RECALIBRATE_EVENT reflow storm during page switches.
    if (isPageSwitch) return;
    window.dispatchEvent(new Event(ONENOTE_RECALIBRATE_EVENT));
    contentLenisRef.current?.resize();
    const raf1 = requestAnimationFrame(() => {
      window.dispatchEvent(new Event(ONENOTE_RECALIBRATE_EVENT));
      contentLenisRef.current?.resize();
    });
    return () => {
      cancelAnimationFrame(raf1);
    };
  }, [isOpen, currentPage?.id, typographyRecalibrateSig]);

  const handleAddCustomFont = (font: CustomOneNoteFont) => {
    if (
      customFonts.some(
        (f) =>
          f.id === font.id ||
          f.label.toLowerCase() === font.label.toLowerCase() ||
          f.cssFamily.toLowerCase() === font.cssFamily.toLowerCase()
      )
    ) {
      return { ok: false, error: `"${font.label}" is already added.` };
    }
    const next = [...customFonts, font];
    const saved = saveCustomFonts(next);
    if (!saved.ok) {
      return { ok: false, error: saved.error || 'Could not save font to local storage.' };
    }
    setCustomFonts(next);
    void ensureOneNoteFontLoaded(font.id, next);
    return { ok: true };
  };

  const handleUpdateCustomFont = (fontId: string, patch: Partial<CustomOneNoteFont>) => {
    const next = customFonts.map((f) => (f.id === fontId ? { ...f, ...patch } : f));
    saveCustomFonts(next);
    setCustomFonts(next);
    void ensureOneNoteFontLoaded(fontId, next);
  };

  const handleDeleteCustomFont = (fontId: string) => {
    const next = customFonts.filter((f) => f.id !== fontId);
    saveCustomFonts(next);
    setCustomFonts(next);
  };

  const handleSelectFontFromModal = (fontId: string) => {
    void ensureOneNoteFontLoaded(fontId, customFonts);
    if (fontModalTarget === 'page') {
      updateCurrentPage((page) => ({
        ...page,
        fontFamily: fontId === 'default' ? undefined : fontId,
        updatedAt: 'Just now',
      }));
    } else {
      handleUpdateBlock(fontModalTarget.blockId, {
        fontFamily: fontId === 'default' ? undefined : fontId,
      });
    }
  };

  const handleUpdateTypographyFromModal = (patch: Partial<OneNoteTypographySettings>) => {
    const mergeTypo = <
      T extends { fontSizeScale?: number; letterSpacingEm?: number; wordSpacingEm?: number }
    >(
      item: T
    ): T => {
      const next = { ...item };
      if (typeof patch.fontSizeScale === 'number') {
        next.fontSizeScale =
          Math.abs(patch.fontSizeScale - 1) < 0.005 ? undefined : patch.fontSizeScale;
      }
      if (typeof patch.letterSpacingEm === 'number') {
        next.letterSpacingEm =
          Math.abs(patch.letterSpacingEm) < 0.002 ? undefined : patch.letterSpacingEm;
      }
      if (typeof patch.wordSpacingEm === 'number') {
        next.wordSpacingEm =
          Math.abs(patch.wordSpacingEm) < 0.002 ? undefined : patch.wordSpacingEm;
      }
      return next;
    };

    if (fontModalTarget === 'page') {
      updateCurrentPage(
        (page) => ({
          ...mergeTypo(page),
          updatedAt: 'Just now',
        }),
        { historyKind: 'typing' }
      );
    } else {
      updateCurrentPage(
        (page) => ({
          ...page,
          blocks: page.blocks.map((b) =>
            b.id === fontModalTarget.blockId ? mergeTypo(b) : b
          ),
          updatedAt: 'Just now',
        }),
        { historyKind: 'typing' }
      );
    }
  };

  const activePageFontLabel =
    getAllOneNoteFonts(customFonts).find((f) => f.id === (currentPage?.fontFamily || 'default'))
      ?.label || 'Default Sans';
  const activePageFontCss = resolveOneNoteFontCss(currentPage?.fontFamily, customFonts);

  const PAGE_MARGIN_OPTIONS: Array<{
    id: NonNullable<OneNotePage['pageMargin']>;
    label: string;
    shortLabel: string;
    desc: string;
    contentWidth: string;
    edgePad: string;
    previewWidthPct: number;
  }> = [
    {
      id: 'full',
      label: 'Minimal',
      shortLabel: 'Minimal',
      desc: 'Edge-to-edge wide canvas',
      contentWidth: '100%',
      edgePad: '1.5rem',
      previewWidthPct: 92,
    },
    {
      id: 'narrow',
      label: 'Narrow',
      shortLabel: 'Narrow',
      desc: 'Generous content area',
      contentWidth: '82rem',
      edgePad: '2rem',
      previewWidthPct: 78,
    },
    {
      id: 'normal',
      label: 'Normal',
      shortLabel: 'Normal',
      desc: 'Balanced default reading width',
      contentWidth: '68rem',
      edgePad: '2.5rem',
      previewWidthPct: 64,
    },
    {
      id: 'wide',
      label: 'Wide',
      shortLabel: 'Wide',
      desc: 'Comfortable centered column',
      contentWidth: '52rem',
      edgePad: '3.5rem',
      previewWidthPct: 50,
    },
    {
      id: 'book',
      label: 'Book',
      shortLabel: 'Book',
      desc: 'Focused editorial margins',
      contentWidth: '42rem',
      edgePad: '4.5rem',
      previewWidthPct: 38,
    },
  ];

  const resolvePageMarginVars = (margin?: OneNotePage['pageMargin']): React.CSSProperties => {
    const preset =
      PAGE_MARGIN_OPTIONS.find((m) => m.id === (margin || 'normal')) || PAGE_MARGIN_OPTIONS[2];
    return {
      '--onenote-content-width': preset.contentWidth,
      '--onenote-edge-pad': preset.edgePad,
    } as React.CSSProperties;
  };

  const activeMarginOption =
    PAGE_MARGIN_OPTIONS.find((m) => m.id === (currentPage?.pageMargin || 'normal')) ||
    PAGE_MARGIN_OPTIONS[2];

  const handleSelectPageMargin = (marginId: NonNullable<OneNotePage['pageMargin']>) => {
    updateCurrentPage(
      (page) => ({
        ...page,
        pageMargin: marginId === 'normal' ? undefined : marginId,
        updatedAt: 'Just now',
      }),
      { historyKind: 'structural' }
    );
    setIsMarginMenuOpen(false);
  };

  useEffect(() => {
    if (!isMarginMenuOpen) return;
    const handleOutside = (ev: MouseEvent) => {
      const t = ev.target as Node;
      if (marginMenuRef.current?.contains(t) || marginButtonRef.current?.contains(t)) return;
      setIsMarginMenuOpen(false);
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setIsMarginMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isMarginMenuOpen]);

  // Unified buttery-smooth 120fps canvas scroll glide (immune to CSS scroll-behavior:auto and Lenis resize aborts)
  const scrollCanvasSmoothlyToElement = useCallback(
    (
      targetEl: HTMLElement,
      mode: 'insert-bottom' | 'insert-inline' | 'search-jump'
    ) => {
      const wrapper = contentScrollRef.current;
      if (!wrapper || !targetEl.isConnected) return;

      // Cancel any previous glide before starting a fresh one
      canvasGlideCleanupRef.current?.();

      const computeDesiredTop = (baseScrollTop: number): number | null => {
        if (!wrapper.isConnected || !targetEl.isConnected) return null;
        const wrapperRect = wrapper.getBoundingClientRect();
        const elRect = targetEl.getBoundingClientRect();
        const maxScroll = Math.max(0, wrapper.scrollHeight - wrapper.clientHeight);
        if (maxScroll <= 0) return null;

        const elTopInContent = elRect.top - wrapperRect.top + baseScrollTop;
        const elBottomInContent = elTopInContent + elRect.height;

        if (mode === 'search-jump') {
          return Math.max(0, Math.min(maxScroll, elTopInContent - wrapperRect.height * 0.3));
        }

        if (mode === 'insert-bottom') {
          const comfortablyVisible =
            elRect.top >= wrapperRect.top + 52 && elRect.bottom <= wrapperRect.bottom - 104;
          if (comfortablyVisible) return null;
          // Bring the newly added block cleanly into view with generous bottom breathing room,
          // while ensuring tall blocks (code, diagram, drawing, table) keep their top edge visible.
          const bottomAlignedTop = elBottomInContent - wrapperRect.height + 128;
          const topSafeLimit = Math.max(0, elTopInContent - 56);
          const preferredTop =
            elRect.height > wrapperRect.height - 180
              ? topSafeLimit
              : Math.min(bottomAlignedTop, topSafeLimit);
          return Math.max(0, Math.min(maxScroll, Math.max(bottomAlignedTop, 0), preferredTop));
        }

        const comfortablyVisible =
          elRect.top >= wrapperRect.top + 72 && elRect.bottom <= wrapperRect.bottom - 96;
        if (comfortablyVisible) return null;
        return Math.max(
          0,
          Math.min(maxScroll, elTopInContent - Math.min(150, wrapperRect.height * 0.26))
        );
      };

      const startTop = wrapper.scrollTop;
      let targetTop = computeDesiredTop(startTop);
      if (targetTop === null || Math.abs(targetTop - startTop) < 3) return;

      // Freeze any residual Lenis inertia at the exact starting scrollTop before gliding
      const initialLenis = contentLenisRef.current;
      if (initialLenis) {
        initialLenis.dimensions.resize();
        if (initialLenis.isScrolling === 'smooth') {
          initialLenis.scrollTo(startTop, { immediate: true, force: true });
        }
      }

      const distance = Math.abs(targetTop - startTop);
      const durationMs =
        mode === 'search-jump'
          ? Math.min(460, Math.max(260, 230 + distance * 0.2))
          : Math.min(360, Math.max(210, 180 + distance * 0.18));

      let rafId: number | null = null;
      let active = true;
      const startTime = performance.now();

      const stopGlide = (syncFinal = false) => {
        if (!active) return;
        active = false;
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        wrapper.removeEventListener('wheel', onUserInterrupt);
        wrapper.removeEventListener('touchstart', onUserInterrupt);
        wrapper.removeEventListener('pointerdown', onUserInterrupt);
        if (canvasGlideCleanupRef.current === cleanup) {
          canvasGlideCleanupRef.current = null;
        }
        if (syncFinal && wrapper.isConnected) {
          const finalTop = wrapper.scrollTop;
          const lenis = contentLenisRef.current;
          if (lenis) {
            lenis.dimensions.resize();
            lenis.animatedScroll = finalTop;
            lenis.targetScroll = finalTop;
          }
          setOneNotePageScroll(activeWorkspaceIdRef.current, activePageIdRef.current, finalTop);
        }
      };

      const onUserInterrupt = () => {
        stopGlide(false);
      };

      const cleanup = () => {
        stopGlide(false);
      };

      canvasGlideCleanupRef.current = cleanup;
      wrapper.addEventListener('wheel', onUserInterrupt, { passive: true, once: true });
      wrapper.addEventListener('touchstart', onUserInterrupt, { passive: true, once: true });
      wrapper.addEventListener('pointerdown', onUserInterrupt, { passive: true, once: true });

      const step = (now: number) => {
        if (!active || !wrapper.isConnected) {
          stopGlide(false);
          return;
        }

        const elapsed = Math.max(0, now - startTime);
        const progress = Math.min(1, elapsed / durationMs);

        // During the initial layout settle window, track any slight height expansion of the new block
        if (elapsed < 180 && targetEl.isConnected) {
          const updatedTarget = computeDesiredTop(wrapper.scrollTop);
          if (updatedTarget !== null && Math.abs(updatedTarget - targetTop!) > 4) {
            targetTop = updatedTarget;
          }
        }

        // Silky quartic ease-out curve for liquid deceleration
        const eased = 1 - Math.pow(1 - progress, 4);
        const maxScrollNow = Math.max(0, wrapper.scrollHeight - wrapper.clientHeight);
        const clampedTarget = Math.min(targetTop!, maxScrollNow);
        const nextTop =
          progress >= 1
            ? clampedTarget
            : startTop + (clampedTarget - startTop) * eased;

        wrapper.scrollTop = nextTop;

        const lenis = contentLenisRef.current;
        if (lenis) {
          lenis.dimensions.resize();
          lenis.animatedScroll = nextTop;
          lenis.targetScroll = nextTop;
        }

        if (progress < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          stopGlide(true);
        }
      };

      rafId = requestAnimationFrame(step);
    },
    []
  );
  scrollCanvasSmoothlyToElementRef.current = scrollCanvasSmoothlyToElement;

  // Add block to current page (starts with clean empty content and ghost placeholder text)
  const handleAddBlock = React.useCallback(
    (type: BlockType, afterBlockId?: string) => {
      if (!activeIdsRef.current.pageId) return;
      const newBlockId = `b-${Date.now()}`;
      const isAppendingAtBottom = !afterBlockId;
      let resolvedIsBottom = isAppendingAtBottom;

      const newBlock: NoteBlock = {
        id: newBlockId,
        type,
        content:
          type === 'math'
            ? '\\operatorname{Attention}(Q, K, V) = \\operatorname{Softmax}\\left(\\frac{Q K^T}{\\sqrt{d_k}}\\right) V'
            : '',
        sideBlockName: type === 'math' ? 'Mathematical Formulation' : undefined,
        mathDescription: type === 'math' ? 'Scaled Dot-Product Attention' : undefined,
        diagramData: type === 'diagram' ? createDefaultDiagramData() : undefined,
        drawingData: type === 'drawing' ? createDefaultDrawingData() : undefined,
        checked: false,
        language: type === 'code' ? 'python' : undefined,
        imageUrl: type === 'image' ? '' : undefined,
        imageFitMode: type === 'image' ? 'fit' : undefined,
        caption: type === 'image' ? '' : undefined,
        width: 100,
        height: type === 'image' ? undefined : 340,
        sideMode: 'none',
        sideBlockType: 'code',
        sideCodeLanguage: 'python',
        sideCodeContent: '',
        sideContent: '',
        tableHeaders: type === 'table' ? ['Column 1', 'Column 2', 'Column 3'] : undefined,
        tableRows:
          type === 'table'
            ? [
                ['', '', ''],
                ['', '', ''],
              ]
            : undefined,
        bulletItems:
          type === 'bullet' ? [{ id: `b-${Date.now()}`, text: '', indent: 0 }] : undefined,
        numberedItems:
          type === 'numbered' ? [{ id: `num-${Date.now()}`, text: '', indent: 0 }] : undefined,
        todoItems:
          type === 'todo' ? [{ id: `t-${Date.now()}`, text: '', checked: false }] : undefined,
      };

      captureBlockFlipPositions();
      markNewlyAddedBlocks([newBlockId], 460);

      updateCurrentPage((page) => {
        const newBlocks = [...page.blocks];
        if (afterBlockId === 'PAGE_TITLE') {
          newBlocks.unshift(newBlock);
          resolvedIsBottom = newBlocks.length === 1;
        } else if (afterBlockId) {
          const idx = newBlocks.findIndex((b) => b.id === afterBlockId);
          if (idx !== -1) {
            newBlocks.splice(idx + 1, 0, newBlock);
            resolvedIsBottom = idx + 1 === newBlocks.length - 1;
          } else {
            newBlocks.push(newBlock);
            resolvedIsBottom = true;
          }
        } else {
          newBlocks.push(newBlock);
          resolvedIsBottom = true;
        }
        return {
          ...page,
          blocks: newBlocks,
          updatedAt: 'Just now',
        };
      }, { historyKind: 'structural' });

      // Prevent browser native focus-scroll jerk and glide smoothly via Lenis once layout has measured
      const focusAndScrollInsertedBlock = () => {
        const blockEl = document.querySelector(`[data-block-id="${newBlockId}"]`) as HTMLElement | null;
        if (!blockEl) return false;
        if (type !== 'divider') {
          const inputEl = blockEl.querySelector<HTMLInputElement | HTMLTextAreaElement>(
            'textarea, input:not([type="checkbox"]):not([type="file"])'
          );
          if (inputEl) {
            try {
              inputEl.focus({ preventScroll: true });
            } catch {
              inputEl.focus();
            }
          }
        }
        scrollCanvasSmoothlyToElement(
          blockEl,
          resolvedIsBottom ? 'insert-bottom' : 'insert-inline'
        );
        return true;
      };
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!focusAndScrollInsertedBlock()) {
            setTimeout(() => {
              focusAndScrollInsertedBlock();
            }, 35);
          }
        });
      });
    },
    [captureBlockFlipPositions, markNewlyAddedBlocks, updateCurrentPage, scrollCanvasSmoothlyToElement]
  );

  const handleInsertBlockAfter = React.useCallback(
    (afterBlockId: string, type: BlockType) => {
      handleAddBlock(type, afterBlockId);
    },
    [handleAddBlock]
  );

  const handleInsertBlocksAfter = React.useCallback(
    (afterBlockId: string, newBlocksToInsert: NoteBlock[], replaceTarget = false) => {
      if (!newBlocksToInsert || newBlocksToInsert.length === 0) return;
      let resolvedIsBottom = false;
      const insertedIds = newBlocksToInsert.map((b) => b.id);
      const focusTargetId = insertedIds[insertedIds.length - 1];
      captureBlockFlipPositions();
      markNewlyAddedBlocks(insertedIds, 460);

      updateCurrentPage((page) => {
        const nextBlocks = [...page.blocks];
        const idx = nextBlocks.findIndex((b) => b.id === afterBlockId);
        if (idx === -1) {
          nextBlocks.push(...newBlocksToInsert);
          resolvedIsBottom = true;
        } else if (replaceTarget) {
          nextBlocks.splice(idx, 1, ...newBlocksToInsert);
          resolvedIsBottom = idx + newBlocksToInsert.length >= nextBlocks.length;
        } else {
          nextBlocks.splice(idx + 1, 0, ...newBlocksToInsert);
          resolvedIsBottom = idx + 1 + newBlocksToInsert.length >= nextBlocks.length;
        }
        return {
          ...page,
          blocks: nextBlocks,
          updatedAt: 'Just now',
        };
      }, { historyKind: 'structural' });

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const el = document.querySelector(`[data-block-id="${focusTargetId}"]`) as HTMLElement | null;
          if (el) {
            scrollCanvasSmoothlyToElement(el, resolvedIsBottom ? 'insert-bottom' : 'insert-inline');
          }
        });
      });
    },
    [captureBlockFlipPositions, markNewlyAddedBlocks, updateCurrentPage, scrollCanvasSmoothlyToElement]
  );

  // Atomically detach a split companion into a native standalone child block directly beneath its parent (1 undo step)
  const handleDetachCompanionBlock = React.useCallback(
    (parentBlockId: string, parentPatch: Partial<NoteBlock>, childBlock: NoteBlock) => {
      let resolvedIsBottom = false;
      captureBlockFlipPositions();
      markNewlyAddedBlocks([childBlock.id], 460);

      updateCurrentPage((page) => {
        const idx = page.blocks.findIndex((b) => b.id === parentBlockId);
        if (idx === -1) return page;
        const nextBlocks = [...page.blocks];
        nextBlocks[idx] = { ...nextBlocks[idx], ...parentPatch };
        nextBlocks.splice(idx + 1, 0, childBlock);
        resolvedIsBottom = idx + 1 === nextBlocks.length - 1;
        return {
          ...page,
          blocks: nextBlocks,
          updatedAt: 'Just now',
        };
      }, { historyKind: 'structural' });

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const el = document.querySelector(`[data-block-id="${childBlock.id}"]`) as HTMLElement | null;
          if (el) {
            scrollCanvasSmoothlyToElement(el, resolvedIsBottom ? 'insert-bottom' : 'insert-inline');
          }
        });
      });
    },
    [captureBlockFlipPositions, markNewlyAddedBlocks, updateCurrentPage, scrollCanvasSmoothlyToElement]
  );

  // Update specific fields on a block with fast shallow map (avoids deep JSON cloning)
  const handleUpdateBlock = React.useCallback(
    (blockId: string, patch: Partial<NoteBlock>) => {
      const keys = Object.keys(patch);
      const typingOnlyKeys = new Set([
        'content',
        'sideCodeContent',
        'sideContent',
        'caption',
        'mathDescription',
        'sideBlockName',
        'tableHeaders',
        'tableRows',
      ]);
      const isTextPatch = keys.length > 0 && keys.every((k) => typingOnlyKeys.has(k));
      updateCurrentPage(
        (page) => ({
          ...page,
          blocks: page.blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
          updatedAt: 'Just now',
        }),
        { historyKind: isTextPatch ? 'typing' : 'structural' }
      );
    },
    [updateCurrentPage]
  );

  // Clear block selection (while preserving copied blocks clipboard for cross-page pasting) whenever page changes
  useEffect(() => {
    setSelectedBlockIds([]);
    lastSelectedBlockIdRef.current = null;
  }, [workspaceId, selectedNotebookId, selectedSectionId, selectedPageId]);

  const handleToggleBlockSelectMode = React.useCallback(() => {
    preserveContentScroll(() => {
      setIsBlockSelectMode((prev) => {
        const next = !prev;
        if (!next) {
          setSelectedBlockIds([]);
          lastSelectedBlockIdRef.current = null;
        }
        return next;
      });
    });
  }, [preserveContentScroll]);

  const handleToggleBlockSelect = React.useCallback((blockId: string, shiftKey = false) => {
    const blocks = currentPageRef.current?.blocks || [];
    setSelectedBlockIds((prev) => {
      if (shiftKey && lastSelectedBlockIdRef.current) {
        const anchorIdx = blocks.findIndex((b) => b.id === lastSelectedBlockIdRef.current);
        const targetIdx = blocks.findIndex((b) => b.id === blockId);
        if (anchorIdx !== -1 && targetIdx !== -1) {
          const [start, end] = anchorIdx < targetIdx ? [anchorIdx, targetIdx] : [targetIdx, anchorIdx];
          const rangeIds = blocks.slice(start, end + 1).map((b) => b.id);
          const merged = new Set([...prev, ...rangeIds]);
          lastSelectedBlockIdRef.current = blockId;
          return blocks.map((b) => b.id).filter((id) => merged.has(id));
        }
      }
      lastSelectedBlockIdRef.current = blockId;
      if (prev.includes(blockId)) {
        return prev.filter((id) => id !== blockId);
      }
      const nextSet = new Set([...prev, blockId]);
      return blocks.map((b) => b.id).filter((id) => nextSet.has(id));
    });
  }, []);

  const handleSelectAllBlocks = React.useCallback(() => {
    const blocks = currentPageRef.current?.blocks || [];
    setSelectedBlockIds((prev) =>
      prev.length === blocks.length && blocks.length > 0 ? [] : blocks.map((b) => b.id)
    );
  }, []);

  const handleCopySelectedBlocks = React.useCallback(() => {
    const blocks = currentPageRef.current?.blocks || [];
    const selSet = new Set(selectedBlockIdsRef.current);
    const orderedSelected = blocks.filter((b) => selSet.has(b.id));
    if (orderedSelected.length === 0) return;
    setCopiedBlocksClipboard(orderedSelected.map(cloneBlockDeep));
    setSelectCopiedFeedback('copy');
    if (selectCopiedTimerRef.current) clearTimeout(selectCopiedTimerRef.current);
    selectCopiedTimerRef.current = setTimeout(() => {
      selectCopiedTimerRef.current = null;
      setSelectCopiedFeedback(null);
    }, 1200);
  }, []);

  const handleCutSelectedBlocks = React.useCallback(() => {
    const blocks = currentPageRef.current?.blocks || [];
    const selSet = new Set(selectedBlockIdsRef.current);
    const orderedSelected = blocks.filter((b) => selSet.has(b.id));
    if (orderedSelected.length === 0) return;
    setCopiedBlocksClipboard(orderedSelected.map(cloneBlockDeep));
    setSelectCopiedFeedback('cut');
    if (selectCopiedTimerRef.current) clearTimeout(selectCopiedTimerRef.current);
    selectCopiedTimerRef.current = setTimeout(() => {
      selectCopiedTimerRef.current = null;
      setSelectCopiedFeedback(null);
    }, 1200);
    prepareRemovalScrollAnchor(selSet);
    setBlockExitKind('cut');
    updateCurrentPage(
      (page) => ({
        ...page,
        blocks: page.blocks.filter((b) => !selSet.has(b.id)),
        updatedAt: 'Just now',
      }),
      { historyKind: 'structural', deferUpstream: true }
    );
    setSelectedBlockIds([]);
    lastSelectedBlockIdRef.current = null;
    stabilizeScrollAfterRemoval();
  }, [prepareRemovalScrollAnchor, stabilizeScrollAfterRemoval, updateCurrentPage]);

  const handlePasteBlocksAt = React.useCallback(
    (afterBlockId: string | 'PAGE_TITLE') => {
      if (copiedBlocksClipboard.length === 0) return;
      const freshClones = copiedBlocksClipboard.map((src) => cloneNoteBlockWithFreshIds(src));
      const freshIds = freshClones.map((b) => b.id);
      let resolvedIsBottom = false;
      captureBlockFlipPositions();
      markNewlyAddedBlocks(freshIds, 260);
      updateCurrentPage(
        (page) => {
          const nextBlocks = [...page.blocks];
          if (afterBlockId === 'PAGE_TITLE') {
            nextBlocks.unshift(...freshClones);
            resolvedIsBottom = freshClones.length === nextBlocks.length;
          } else {
            const idx = nextBlocks.findIndex((b) => b.id === afterBlockId);
            if (idx === -1) {
              nextBlocks.push(...freshClones);
              resolvedIsBottom = true;
            } else {
              nextBlocks.splice(idx + 1, 0, ...freshClones);
              resolvedIsBottom = idx + 1 + freshClones.length >= nextBlocks.length;
            }
          }
          return {
            ...page,
            blocks: nextBlocks,
            updatedAt: 'Just now',
          };
        },
        { historyKind: 'structural', deferUpstream: true }
      );
      setSelectedBlockIds(freshIds);
      const focusTargetId = freshIds[freshIds.length - 1];
      requestAnimationFrame(() => {
        contentLenisRef.current?.resize();
        const wrap = contentScrollRef.current;
        const el = document.querySelector(
          `[data-block-id="${CSS.escape(focusTargetId)}"]`
        ) as HTMLElement | null;
        if (!wrap || !el) return;
        const wr = wrap.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        if (er.top < wr.top + 48 || er.bottom > wr.bottom - 72) {
          scrollCanvasSmoothlyToElement(
            el,
            resolvedIsBottom ? 'insert-bottom' : 'insert-inline'
          );
        }
      });
    },
    [
      copiedBlocksClipboard,
      captureBlockFlipPositions,
      markNewlyAddedBlocks,
      scrollCanvasSmoothlyToElement,
      updateCurrentPage,
    ]
  );

  const handlePasteFromSelectToolbar = React.useCallback(() => {
    if (copiedBlocksClipboard.length === 0) return;
    const blocks = currentPageRef.current?.blocks || [];
    const selSet = new Set(selectedBlockIdsRef.current);
    let lastSelectedId: string | null = null;
    for (let i = blocks.length - 1; i >= 0; i--) {
      if (selSet.has(blocks[i].id)) {
        lastSelectedId = blocks[i].id;
        break;
      }
    }
    if (lastSelectedId) {
      handlePasteBlocksAt(lastSelectedId);
    } else if (blocks.length > 0) {
      handlePasteBlocksAt(blocks[blocks.length - 1].id);
    } else {
      handlePasteBlocksAt('PAGE_TITLE');
    }
  }, [copiedBlocksClipboard.length, handlePasteBlocksAt]);

  const handleDeleteSelectedBlocks = React.useCallback(() => {
    const selSet = new Set(selectedBlockIdsRef.current);
    if (selSet.size === 0) return;
    prepareRemovalScrollAnchor(selSet);
    setBlockExitKind('delete');
    updateCurrentPage(
      (page) => ({
        ...page,
        blocks: page.blocks.filter((b) => !selSet.has(b.id)),
        updatedAt: 'Just now',
      }),
      { historyKind: 'structural', deferUpstream: true }
    );
    setSelectedBlockIds([]);
    lastSelectedBlockIdRef.current = null;
    stabilizeScrollAfterRemoval();
  }, [prepareRemovalScrollAnchor, stabilizeScrollAfterRemoval, updateCurrentPage]);

  // Keyboard shortcuts while Select Mode is active (Esc to exit, Ctrl/Cmd+C copy, Ctrl/Cmd+X cut, Delete/Backspace remove)
  useEffect(() => {
    if (!isOpen || !isBlockSelectMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (e.key === 'Escape') {
        e.preventDefault();
        preserveContentScroll(() => {
          setIsBlockSelectMode(false);
          setSelectedBlockIds([]);
          lastSelectedBlockIdRef.current = null;
        });
        return;
      }
      if (isEditable) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedBlockIdsRef.current.length > 0) {
        e.preventDefault();
        handleCopySelectedBlocks();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x' && selectedBlockIdsRef.current.length > 0) {
        e.preventDefault();
        handleCutSelectedBlocks();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedBlockIdsRef.current.length > 0) {
        e.preventDefault();
        handleDeleteSelectedBlocks();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    isBlockSelectMode,
    preserveContentScroll,
    handleCopySelectedBlocks,
    handleCutSelectedBlocks,
    handleDeleteSelectedBlocks,
  ]);

  const getBlockSlotMetrics = useCallback((listEl: HTMLElement, slotEl: HTMLElement, listRectTop: number) => {
    const top =
      slotEl.offsetParent === listEl
        ? listRectTop + listEl.clientTop + slotEl.offsetTop
        : slotEl.getBoundingClientRect().top;
    return { top, height: slotEl.offsetHeight };
  }, []);

  const syncActiveDragPositionsAndMaybeSwap = useCallback(
    (allowSwap: boolean, flushDomTransform = false): number | null => {
      const session = dragSessionRef.current;
      if (!session || !session.started) return null;
      const listEl = blockListRef.current;
      if (!listEl) return null;
      const leadSlotEl = listEl.querySelector<HTMLElement>(
        `[data-block-slot-id="${CSS.escape(session.leadBlockId)}"]`
      );
      if (!leadSlotEl) return null;

      const wrapper = contentScrollRef.current;
      const scrollTop = wrapper ? wrapper.scrollTop : 0;
      const listRectTop = listEl.getBoundingClientRect().top;
      const leadSlot = getBlockSlotMetrics(listEl, leadSlotEl, listRectTop);

      const desiredDocTop =
        session.anchorDocY +
        (session.lastClientY - session.startClientY) +
        (scrollTop - session.startScrollTop);
      const currentY = desiredDocTop - (leadSlot.top + scrollTop);

      const flushClusterTransform = () => {
        session.clusterIds.forEach((id) => {
          const mv = blockMotionYMapRef.current.get(id);
          // Use jump() instead of set() so swap slot offsets never poison release spring velocity
          mv?.jump(currentY);
          if (flushDomTransform) {
            const innerEl = listEl.querySelector<HTMLElement>(
              `[data-block-id="${CSS.escape(id)}"]`
            );
            if (innerEl) {
              innerEl.style.transform = `translate3d(0, ${currentY}px, 0)`;
            }
          }
        });
      };

      const docStep = desiredDocTop - session.prevDesiredDocTop;
      session.prevDesiredDocTop = desiredDocTop;
      if (
        (docStep > 0 && session.dirAccum < 0) ||
        (docStep < 0 && session.dirAccum > 0)
      ) {
        session.dirAccum = docStep;
      } else {
        session.dirAccum += docStep;
      }
      if (session.dirAccum >= 2) session.dragDir = 'down';
      else if (session.dirAccum <= -2) session.dragDir = 'up';

      if (!allowSwap) {
        flushClusterTransform();
        return currentY;
      }

      const blocks = draftReorderBlocksRef.current ?? currentPageRef.current?.blocks ?? [];
      if (blocks.length <= 1) {
        flushClusterTransform();
        return currentY;
      }

      const dir = session.dragDir;
      if (!dir) {
        flushClusterTransform();
        return currentY;
      }

      const isStructuredInsertType = (t: NoteBlock['type']) =>
        t === 'table' ||
        t === 'code' ||
        t === 'diagram' ||
        t === 'drawing' ||
        t === 'image' ||
        t === 'callout' ||
        t === 'quote' ||
        t === 'math';

      const computeSwapThresholds = (
        dragHasInsert: boolean,
        dragHeight: number,
        neighborType: NoteBlock['type'],
        neighborHeight: number
      ) => {
        const neighborIsInsert = isStructuredInsertType(neighborType) || neighborHeight > 88;
        const isInsertBoundary = dragHasInsert || neighborIsInsert || dragHeight > 88;
        // Invisible collision margins around tables, media, code, diagrams & tall blocks prevent over-pulling
        const invisibleMargin = neighborIsInsert ? 18 : isInsertBoundary ? 12 : 8;
        const targetPenetration = Math.min(
          Math.max(neighborHeight * 0.44, neighborIsInsert ? 22 : 16),
          neighborIsInsert ? 42 : 32
        );
        const reverseTravelGuard = Math.max(24, Math.min(44, Math.round(neighborHeight * 0.3)));
        return { invisibleMargin, targetPenetration, reverseTravelGuard };
      };

      if (session.clusterIds.size === 1) {
        let dragIdx = blocks.findIndex((b) => b.id === session.leadBlockId);
        if (dragIdx === -1) {
          flushClusterTransform();
          return currentY;
        }
        const dragBlock = blocks[dragIdx];
        const dragIsInsert = isStructuredInsertType(dragBlock.type) || leadSlot.height > 88;
        const visualTop = desiredDocTop - scrollTop;
        const visualBottom = visualTop + leadSlot.height;

        let workingOrder: NoteBlock[] | null = null;

        if (dir === 'down') {
          while (dragIdx < (workingOrder ?? blocks).length - 1) {
            const listSnapshot = workingOrder ?? blocks;
            const nextBlock = listSnapshot[dragIdx + 1];
            const nextSlotEl = listEl.querySelector<HTMLElement>(
              `[data-block-slot-id="${CSS.escape(nextBlock.id)}"]`
            );
            if (!nextSlotEl) break;
            const nextSlot = getBlockSlotMetrics(listEl, nextSlotEl, listRectTop);
            const { invisibleMargin, targetPenetration, reverseTravelGuard } = computeSwapThresholds(
              dragIsInsert,
              leadSlot.height,
              nextBlock.type,
              nextSlot.height
            );
            const clearedReversal =
              session.lastSwapDir !== 'up' ||
              session.lastSwapDesiredDocTop === null ||
              desiredDocTop - session.lastSwapDesiredDocTop > reverseTravelGuard;
            if (!clearedReversal || visualBottom + invisibleMargin <= nextSlot.top + targetPenetration) {
              break;
            }
            if (!workingOrder) workingOrder = [...blocks];
            [workingOrder[dragIdx], workingOrder[dragIdx + 1]] = [
              workingOrder[dragIdx + 1],
              workingOrder[dragIdx],
            ];
            dragIdx += 1;
            session.lastSwapDir = 'down';
            session.lastSwapDesiredDocTop = desiredDocTop;
          }
        } else {
          while (dragIdx > 0) {
            const listSnapshot = workingOrder ?? blocks;
            const prevBlock = listSnapshot[dragIdx - 1];
            const prevSlotEl = listEl.querySelector<HTMLElement>(
              `[data-block-slot-id="${CSS.escape(prevBlock.id)}"]`
            );
            if (!prevSlotEl) break;
            const prevSlot = getBlockSlotMetrics(listEl, prevSlotEl, listRectTop);
            const { invisibleMargin, targetPenetration, reverseTravelGuard } = computeSwapThresholds(
              dragIsInsert,
              leadSlot.height,
              prevBlock.type,
              prevSlot.height
            );
            const clearedReversal =
              session.lastSwapDir !== 'down' ||
              session.lastSwapDesiredDocTop === null ||
              session.lastSwapDesiredDocTop - desiredDocTop > reverseTravelGuard;
            if (!clearedReversal || visualTop - invisibleMargin >= prevSlot.top + prevSlot.height - targetPenetration) {
              break;
            }
            if (!workingOrder) workingOrder = [...blocks];
            [workingOrder[dragIdx], workingOrder[dragIdx - 1]] = [
              workingOrder[dragIdx - 1],
              workingOrder[dragIdx],
            ];
            dragIdx -= 1;
            session.lastSwapDir = 'up';
            session.lastSwapDesiredDocTop = desiredDocTop;
          }
        }

        if (workingOrder) {
          session.lastSwapAt = performance.now();
          captureBlockFlipPositions(session.clusterIds, true);
          flushClusterTransform();
          pendingDragSyncRef.current = true;
          draftReorderBlocksRef.current = workingOrder;
          setDraftReorderBlocks(workingOrder);
          return currentY;
        }
        flushClusterTransform();
        return currentY;
      }

      // Multi-select cluster reordering (supports rapid multi-slot hops in lockstep over unselected neighbors)
      const selectedBlocks = blocks.filter((b) => session.clusterIds.has(b.id));
      const nonSelectedBlocks = blocks.filter((b) => !session.clusterIds.has(b.id));
      if (selectedBlocks.length <= 1 || nonSelectedBlocks.length === 0) {
        flushClusterTransform();
        return currentY;
      }

      let currentInsertSlot = 0;
      for (const b of blocks) {
        if (session.clusterIds.has(b.id)) break;
        currentInsertSlot += 1;
      }

      const firstClusterSlotEl = listEl.querySelector<HTMLElement>(
        `[data-block-slot-id="${CSS.escape(selectedBlocks[0].id)}"]`
      );
      const lastClusterSlotEl = listEl.querySelector<HTMLElement>(
        `[data-block-slot-id="${CSS.escape(selectedBlocks[selectedBlocks.length - 1].id)}"]`
      );
      const firstSlot = firstClusterSlotEl
        ? getBlockSlotMetrics(listEl, firstClusterSlotEl, listRectTop)
        : leadSlot;
      const lastSlot = lastClusterSlotEl
        ? getBlockSlotMetrics(listEl, lastClusterSlotEl, listRectTop)
        : leadSlot;
      const heightAboveLead = Math.max(0, leadSlot.top - firstSlot.top);
      const heightBelowLead = Math.max(
        0,
        lastSlot.top + lastSlot.height - (leadSlot.top + leadSlot.height)
      );

      const clusterVisualTop = desiredDocTop - scrollTop - heightAboveLead;
      const clusterVisualBottom = desiredDocTop - scrollTop + leadSlot.height + heightBelowLead;
      const clusterHeight = Math.max(leadSlot.height, clusterVisualBottom - clusterVisualTop);
      const clusterHasInsert = selectedBlocks.some((b) => isStructuredInsertType(b.type));

      let nextInsertSlot = currentInsertSlot;
      if (dir === 'down') {
        while (nextInsertSlot < nonSelectedBlocks.length) {
          const nextUnselected = nonSelectedBlocks[nextInsertSlot];
          const nextSlotEl = listEl.querySelector<HTMLElement>(
            `[data-block-slot-id="${CSS.escape(nextUnselected.id)}"]`
          );
          if (!nextSlotEl) break;
          const nextSlot = getBlockSlotMetrics(listEl, nextSlotEl, listRectTop);
          const { invisibleMargin, targetPenetration, reverseTravelGuard } = computeSwapThresholds(
            clusterHasInsert,
            clusterHeight,
            nextUnselected.type,
            nextSlot.height
          );
          const clearedReversal =
            session.lastSwapDir !== 'up' ||
            session.lastSwapDesiredDocTop === null ||
            desiredDocTop - session.lastSwapDesiredDocTop > reverseTravelGuard;
          if (!clearedReversal || clusterVisualBottom + invisibleMargin <= nextSlot.top + targetPenetration) {
            break;
          }
          nextInsertSlot += 1;
          session.lastSwapDir = 'down';
          session.lastSwapDesiredDocTop = desiredDocTop;
        }
      } else {
        while (nextInsertSlot > 0) {
          const prevUnselected = nonSelectedBlocks[nextInsertSlot - 1];
          const prevSlotEl = listEl.querySelector<HTMLElement>(
            `[data-block-slot-id="${CSS.escape(prevUnselected.id)}"]`
          );
          if (!prevSlotEl) break;
          const prevSlot = getBlockSlotMetrics(listEl, prevSlotEl, listRectTop);
          const { invisibleMargin, targetPenetration, reverseTravelGuard } = computeSwapThresholds(
            clusterHasInsert,
            clusterHeight,
            prevUnselected.type,
            prevSlot.height
          );
          const clearedReversal =
            session.lastSwapDir !== 'down' ||
            session.lastSwapDesiredDocTop === null ||
            session.lastSwapDesiredDocTop - desiredDocTop > reverseTravelGuard;
          if (!clearedReversal || clusterVisualTop - invisibleMargin >= prevSlot.top + prevSlot.height - targetPenetration) {
            break;
          }
          nextInsertSlot -= 1;
          session.lastSwapDir = 'up';
          session.lastSwapDesiredDocTop = desiredDocTop;
        }
      }

      if (nextInsertSlot !== currentInsertSlot) {
        const nextOrder = [
          ...nonSelectedBlocks.slice(0, nextInsertSlot),
          ...selectedBlocks,
          ...nonSelectedBlocks.slice(nextInsertSlot),
        ];
        session.lastSwapAt = performance.now();
        captureBlockFlipPositions(session.clusterIds, true);
        flushClusterTransform();
        pendingDragSyncRef.current = true;
        draftReorderBlocksRef.current = nextOrder;
        setDraftReorderBlocks(nextOrder);
        return currentY;
      }

      flushClusterTransform();
      return currentY;
    },
    [captureBlockFlipPositions, getBlockSlotMetrics]
  );

  const handleBlockDragPointerDown = React.useCallback(
    (blockId: string, e: React.PointerEvent) => {
      if (isReadModeRef.current) return;
      if (dragSessionRef.current) {
        dragSessionRef.current.cleanupListeners?.();
        dragSessionRef.current = null;
      }

      const isMultiSelectedDrag = Boolean(
        isBlockSelectModeRef.current &&
          selectedBlockIdsRef.current.length > 1 &&
          selectedBlockIdsRef.current.includes(blockId)
      );
      const clusterIds = isMultiSelectedDrag
        ? new Set(selectedBlockIdsRef.current)
        : new Set([blockId]);

      const wrapper = contentScrollRef.current;
      const lenis = contentLenisRef.current;
      if (wrapper && lenis && lenis.isScrolling === 'smooth') {
        const currentTop = wrapper.scrollTop;
        lenis.resize();
        if (lenis.limit >= currentTop - 2) {
          lenis.scrollTo(currentTop, { immediate: true, force: true });
        }
      }

      const session = {
        pointerId: e.pointerId,
        leadBlockId: blockId,
        clusterIds,
        startClientY: e.clientY,
        lastClientY: e.clientY,
        prevDesiredDocTop: 0,
        dirAccum: 0,
        dragDir: null as 'up' | 'down' | null,
        lastSwapDir: null as 'up' | 'down' | null,
        lastSwapDesiredDocTop: null as number | null,
        lastSwapAt: 0,
        started: false,
        anchorDocY: 0,
        startScrollTop: wrapper ? wrapper.scrollTop : 0,
        cleanupListeners: null as (() => void) | null,
        autoScrollRaf: null as number | null,
        moveRaf: null as number | null,
      };
      dragSessionRef.current = session;

      const prevBodyCursor = document.body.style.cursor;
      const prevBodyUserSelect = document.body.style.userSelect;

      const scheduleMoveSync = () => {
        if (session.moveRaf !== null || !session.started) return;
        session.moveRaf = window.requestAnimationFrame(() => {
          session.moveRaf = null;
          if (dragSessionRef.current !== session || !session.started) return;
          syncActiveDragPositionsAndMaybeSwap(true, true);
        });
      };

      const ensureAutoScrollLoop = () => {
        if (session.autoScrollRaf !== null || !session.started) return;
        const tick = () => {
          session.autoScrollRaf = null;
          if (dragSessionRef.current !== session || !session.started) return;
          const wrap = contentScrollRef.current;
          if (!wrap) return;
          const rect = wrap.getBoundingClientRect();
          const edgeZone = 74;
          let delta = 0;
          if (session.lastClientY < rect.top + edgeZone) {
            const intensity = Math.min(1, (rect.top + edgeZone - session.lastClientY) / edgeZone);
            delta = -18 * intensity * intensity;
          } else if (session.lastClientY > rect.bottom - edgeZone) {
            const intensity = Math.min(1, (session.lastClientY - (rect.bottom - edgeZone)) / edgeZone);
            delta = 18 * intensity * intensity;
          }
          if (Math.abs(delta) < 0.35) return;
          const maxScroll = Math.max(0, wrap.scrollHeight - wrap.clientHeight);
          const nextTop = Math.max(0, Math.min(maxScroll, wrap.scrollTop + delta));
          if (Math.abs(nextTop - wrap.scrollTop) > 0.25) {
            wrap.scrollTop = nextTop;
            const activeLenis = contentLenisRef.current;
            if (activeLenis) {
              activeLenis.dimensions.resize();
              activeLenis.animatedScroll = nextTop;
              activeLenis.targetScroll = nextTop;
            }
            syncActiveDragPositionsAndMaybeSwap(true, true);
            session.autoScrollRaf = window.requestAnimationFrame(tick);
          }
        };
        session.autoScrollRaf = window.requestAnimationFrame(tick);
      };

      const activateDrag = () => {
        if (session.started) return;
        window.dispatchEvent(new CustomEvent(INSERTER_OPEN_EVENT, { detail: '__drag_lock__' }));
        const listEl = blockListRef.current;
        const leadInnerEl = listEl?.querySelector<HTMLElement>(
          `[data-block-id="${CSS.escape(blockId)}"]`
        );
        if (!listEl || !leadInnerEl) return;

        session.started = true;
        settlingGenRef.current += 1;
        setSettlingLeadId(null);
        setSettlingDragIds(new Set());
        cancelActiveBlockFlipAnims();
        pendingBlockFlipRef.current = null;

        const wrap = contentScrollRef.current;
        const startScroll = wrap ? wrap.scrollTop : 0;
        session.startScrollTop = startScroll;
        // Anchor directly to live visual rect so picking up mid-settle never jumps
        session.anchorDocY = leadInnerEl.getBoundingClientRect().top + startScroll;
        session.prevDesiredDocTop = session.anchorDocY;

        // Stop any in-flight drop spring while keeping exact current visual offset
        const leadMv = blockMotionYMapRef.current.get(blockId);
        const startOffset = leadMv ? leadMv.get() : 0;
        session.clusterIds.forEach((id) => {
          const mv = blockMotionYMapRef.current.get(id);
          if (mv) {
            mv.stop();
            mv.jump(startOffset);
          }
        });

        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
        setActiveDragLeadId(blockId);
        setActiveDragClusterIds(new Set(session.clusterIds));

        // If selected blocks are scattered (non-contiguous), smoothly gather them around the dragged block
        if (session.clusterIds.size > 1) {
          const baseBlocks = draftReorderBlocksRef.current ?? currentPageRef.current?.blocks ?? [];
          const selectedIndices: number[] = [];
          baseBlocks.forEach((b, i) => {
            if (session.clusterIds.has(b.id)) selectedIndices.push(i);
          });
          const isContiguous =
            selectedIndices.length > 1 &&
            selectedIndices[selectedIndices.length - 1] - selectedIndices[0] + 1 === selectedIndices.length;
          if (!isContiguous && selectedIndices.length > 1) {
            const orderedSelected = baseBlocks.filter((b) => session.clusterIds.has(b.id));
            const nonSelected: NoteBlock[] = [];
            let insertSlot = 0;
            let seenLead = false;
            for (const b of baseBlocks) {
              if (b.id === blockId) {
                seenLead = true;
                continue;
              }
              if (session.clusterIds.has(b.id)) continue;
              nonSelected.push(b);
              if (!seenLead) insertSlot += 1;
            }
            const gathered = [
              ...nonSelected.slice(0, insertSlot),
              ...orderedSelected,
              ...nonSelected.slice(insertSlot),
            ];
            captureBlockFlipPositions(new Set([blockId]));
            pendingDragSyncRef.current = true;
            draftReorderBlocksRef.current = gathered;
            setDraftReorderBlocks(gathered);
          }
        }
      };

      const finish = () => {
        if (dragSessionRef.current === session) {
          dragSessionRef.current = null;
        }
        cleanup();
        if (!session.started) return;

        // Clear any leftover WAAPI translate on cluster items before spring settle
        session.clusterIds.forEach((id) => {
          const anim = activeBlockFlipAnimsRef.current.get(id);
          if (anim) {
            try {
              anim.cancel();
            } catch {
              // ignore
            }
            activeBlockFlipAnimsRef.current.delete(id);
          }
        });

        setActiveDragLeadId(null);
        setActiveDragClusterIds(new Set());

        const finalOrder = draftReorderBlocksRef.current;
        draftReorderBlocksRef.current = null;
        setDraftReorderBlocks(null);

        if (finalOrder && finalOrder.length > 0) {
          const prevBlocks = currentPageRef.current?.blocks;
          const didOrderChange =
            prevBlocks &&
            prevBlocks.length === finalOrder.length &&
            finalOrder.some((b, idx) => prevBlocks[idx]?.id !== b.id);
          if (didOrderChange) {
            preserveContentScroll(() => {
              updateCurrentPage(
                (page) => ({
                  ...page,
                  blocks: finalOrder,
                  updatedAt: 'Just now',
                }),
                { historyKind: 'structural', deferUpstream: true }
              );
            });
          }
        }

        // Smooth spring settle into slot while drag outline fades out immediately
        const mySettleGen = ++settlingGenRef.current;
        const animPromises: Promise<unknown>[] = [];
        let hasAnimatedOffset = false;

        session.clusterIds.forEach((id) => {
          const mv = blockMotionYMapRef.current.get(id);
          if (!mv) return;
          if (Math.abs(mv.get()) > 0.5) {
            hasAnimatedOffset = true;
            const controls = animate(mv, 0, {
              type: 'spring',
              stiffness: 360,
              damping: 32,
              mass: 0.72,
            });
            animPromises.push(Promise.resolve(controls));
          } else {
            mv.jump(0);
          }
        });

        if (hasAnimatedOffset) {
          setSettlingLeadId(session.leadBlockId);
          setSettlingDragIds(new Set(session.clusterIds));
          const clearSettling = () => {
            if (settlingGenRef.current !== mySettleGen) return;
            setSettlingLeadId(null);
            setSettlingDragIds(new Set());
          };
          Promise.all(animPromises).then(clearSettling, clearSettling);
          window.setTimeout(clearSettling, 420);
        } else {
          setSettlingLeadId(null);
          setSettlingDragIds(new Set());
        }

        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl?.dataset?.selectDragHandle === 'true') {
          activeEl.blur();
        }

        requestAnimationFrame(() => {
          contentLenisRef.current?.resize();
        });
      };

      const onPointerMove = (ev: PointerEvent) => {
        if (ev.pointerId !== session.pointerId) return;
        if (ev.pointerType === 'mouse' && ev.buttons === 0) {
          finish();
          return;
        }
        session.lastClientY = ev.clientY;
        if (!session.started) {
          if (Math.abs(ev.clientY - session.startClientY) < 3) return;
          activateDrag();
        }
        scheduleMoveSync();
        ensureAutoScrollLoop();
      };

      const onPointerEnd = (ev: PointerEvent) => {
        if (ev.pointerId !== session.pointerId) return;
        finish();
      };

      const onWindowBlur = () => {
        finish();
      };

      const onWrapperScroll = () => {
        if (!session.started) return;
        syncActiveDragPositionsAndMaybeSwap(false, true);
      };

      const cleanup = () => {
        if (session.moveRaf !== null) {
          window.cancelAnimationFrame(session.moveRaf);
          session.moveRaf = null;
        }
        if (session.autoScrollRaf !== null) {
          window.cancelAnimationFrame(session.autoScrollRaf);
          session.autoScrollRaf = null;
        }
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerEnd);
        document.removeEventListener('pointerup', onPointerEnd, true);
        window.removeEventListener('pointercancel', onPointerEnd);
        window.removeEventListener('blur', onWindowBlur);
        wrapper?.removeEventListener('scroll', onWrapperScroll);
        if (session.started) {
          document.body.style.cursor = prevBodyCursor;
          document.body.style.userSelect = prevBodyUserSelect;
        }
      };
      session.cleanupListeners = cleanup;

      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerup', onPointerEnd);
      document.addEventListener('pointerup', onPointerEnd, true);
      window.addEventListener('pointercancel', onPointerEnd);
      window.addEventListener('blur', onWindowBlur);
      wrapper?.addEventListener('scroll', onWrapperScroll, { passive: true });
    },
    [
      cancelActiveBlockFlipAnims,
      captureBlockFlipPositions,
      preserveContentScroll,
      syncActiveDragPositionsAndMaybeSwap,
      updateCurrentPage,
    ]
  );

  const handleMoveBlock = React.useCallback(
    (blockId: string, direction: 'up' | 'down') => {
      captureBlockFlipPositions();
      updateCurrentPage(
        (page) => {
          const idx = page.blocks.findIndex((b) => b.id === blockId);
          if (idx === -1) return page;
          const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
          if (targetIdx < 0 || targetIdx >= page.blocks.length) return page;
          const nextBlocks = [...page.blocks];
          const [moved] = nextBlocks.splice(idx, 1);
          nextBlocks.splice(targetIdx, 0, moved);
          return {
            ...page,
            blocks: nextBlocks,
            updatedAt: 'Just now',
          };
        },
        { historyKind: 'structural', deferUpstream: true }
      );
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const wrap = contentScrollRef.current;
          const el = document.querySelector(
            `[data-block-id="${CSS.escape(blockId)}"]`
          ) as HTMLElement | null;
          if (!wrap || !el) return;
          const wr = wrap.getBoundingClientRect();
          const er = el.getBoundingClientRect();
          if (er.top < wr.top + 56 || er.bottom > wr.bottom - 76) {
            scrollCanvasSmoothlyToElement(el, 'insert-inline');
          } else {
            contentLenisRef.current?.resize();
          }
        });
      });
    },
    [captureBlockFlipPositions, scrollCanvasSmoothlyToElement, updateCurrentPage]
  );

  const handleUpdateBlockContent = React.useCallback(
    (blockId: string, content: string) => {
      updateCurrentPage(
        (page) => ({
          ...page,
          blocks: page.blocks.map((b) => (b.id === blockId ? { ...b, content } : b)),
          updatedAt: 'Just now',
        }),
        { historyKind: 'typing' }
      );
    },
    [updateCurrentPage]
  );

  const handleToggleTodo = React.useCallback(
    (blockId: string) => {
      updateCurrentPage(
        (page) => ({
          ...page,
          blocks: page.blocks.map((b) => (b.id === blockId ? { ...b, checked: !b.checked } : b)),
          updatedAt: 'Just now',
        }),
        { historyKind: 'structural' }
      );
    },
    [updateCurrentPage]
  );

  const handleDeleteBlock = React.useCallback(
    (blockId: string, options?: { focusPrevious?: boolean }) => {
      const blocksBeforeDelete = currentPageRef.current?.blocks ?? [];
      const deleteIdx = blocksBeforeDelete.findIndex((b) => b.id === blockId);
      const prevBlock = deleteIdx > 0 ? blocksBeforeDelete[deleteIdx - 1] : null;
      const shouldFocusPageTitle = Boolean(options?.focusPrevious && deleteIdx === 0);

      prepareRemovalScrollAnchor(new Set([blockId]));
      setBlockExitKind('delete');
      updateCurrentPage(
        (page) => ({
          ...page,
          blocks: page.blocks.filter((b) => b.id !== blockId),
          updatedAt: 'Just now',
        }),
        { historyKind: 'structural', deferUpstream: true }
      );
      stabilizeScrollAfterRemoval();

      if (options?.focusPrevious) {
        const focusEndOfEl = (inputEl: HTMLInputElement | HTMLTextAreaElement) => {
          try {
            inputEl.focus({ preventScroll: true });
          } catch {
            inputEl.focus();
          }
          const endPos = inputEl.value.length;
          try {
            inputEl.setSelectionRange(endPos, endPos);
          } catch {
            // ignore selection errors on non-text inputs
          }
        };

        const focusPreviousTarget = () => {
          if (shouldFocusPageTitle) {
            const root = document.querySelector('[data-onenote-root="true"]');
            const titleInput = root?.querySelector<HTMLInputElement>(
              'input[placeholder="Page Title..."]'
            );
            if (titleInput) {
              focusEndOfEl(titleInput);
              return true;
            }
            return false;
          }
          if (!prevBlock) return false;
          const prevBlockEl = document.querySelector<HTMLElement>(
            `[data-block-id="${CSS.escape(prevBlock.id)}"]`
          );
          if (!prevBlockEl) return false;

          const escapedId = CSS.escape(prevBlock.id);
          const candidateSelector = [
            `[id^="para-input-${escapedId}"]`,
            `[id^="heading-input-${escapedId}"]`,
            `[id^="callout-input-${escapedId}"]`,
            `[id^="quote-input-${escapedId}"]`,
            `[id^="bullet-input-${escapedId}"]`,
            `[id^="numbered-input-${escapedId}"]`,
            `[id^="todo-input-${escapedId}"]`,
            `[data-rich-block-id="${escapedId}"]`,
          ].join(', ');
          const candidates = Array.from(prevBlockEl.querySelectorAll<HTMLElement>(candidateSelector));
          const lastCandidate = candidates[candidates.length - 1] ?? null;

          if (lastCandidate) {
            if (
              lastCandidate instanceof HTMLTextAreaElement ||
              lastCandidate instanceof HTMLInputElement
            ) {
              focusEndOfEl(lastCandidate);
              return true;
            }
            // Previous block or last list item is rendered in rich-HTML display mode: click it to enter edit mode
            lastCandidate.click();
            requestAnimationFrame(() => {
              const afterClickInputs = Array.from(
                prevBlockEl.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
                  'textarea, input:not([type="checkbox"]):not([type="file"])'
                )
              );
              const targetInput = afterClickInputs[afterClickInputs.length - 1];
              if (targetInput) {
                focusEndOfEl(targetInput);
              }
            });
            return true;
          }

          const fallbackInputs = Array.from(
            prevBlockEl.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
              'textarea, input:not([type="checkbox"]):not([type="file"])'
            )
          );
          const fallbackInput = fallbackInputs[fallbackInputs.length - 1];
          if (fallbackInput) {
            focusEndOfEl(fallbackInput);
            return true;
          }
          return false;
        };

        requestAnimationFrame(() => {
          if (!focusPreviousTarget()) {
            window.setTimeout(() => {
              focusPreviousTarget();
            }, 25);
          }
        });
      }
    },
    [prepareRemovalScrollAnchor, stabilizeScrollAfterRemoval, updateCurrentPage]
  );

  // Convert clipboard image Blob/File to a normalized data URL (preserves full crispness while protecting storage quota)
  const readClipboardImageAsDataUrl = React.useCallback(async (file: File): Promise<string | null> => {
    const rawDataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
    if (!rawDataUrl) return null;
    if (
      file.size <= 1_400_000 ||
      file.type === 'image/svg+xml' ||
      file.type === 'image/gif'
    ) {
      return rawDataUrl;
    }
    // Re-encode oversized screenshots cleanly as high-quality WebP so pages stay snappy
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('decode failed'));
        el.src = rawDataUrl;
      });
      const maxDim = 2200;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
      const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return rawDataUrl;
      ctx.drawImage(img, 0, 0, w, h);
      const webpUrl = canvas.toDataURL('image/webp', 0.9);
      if (webpUrl.startsWith('data:image/webp') && webpUrl.length < rawDataUrl.length) {
        return webpUrl;
      }
    } catch {
      // Fallback to rawDataUrl
    }
    return rawDataUrl;
  }, []);

  // Direct Ctrl+V / Cmd+V clipboard image paste anywhere inside Aether Note
  const handleInsertClipboardImage = React.useCallback(
    async (file: File, focusedBlockId: string | null) => {
      if (!activeIdsRef.current.pageId || isReadModeRef.current) return;
      const dataUrl = await readClipboardImageAsDataUrl(file);
      if (!dataUrl || !activeIdsRef.current.pageId) return;

      const currentBlocks = currentPageRef.current?.blocks ?? [];
      const targetBlock = focusedBlockId
        ? currentBlocks.find((b) => b.id === focusedBlockId) ?? null
        : null;

      // Replace an empty image dropzone or empty paragraph cleanly in-place
      if (
        targetBlock &&
        ((targetBlock.type === 'image' && !targetBlock.imageUrl) ||
          (targetBlock.type === 'paragraph' &&
            !(targetBlock.content || '').trim() &&
            (!targetBlock.sideMode || targetBlock.sideMode === 'none')))
      ) {
        const targetId = targetBlock.id;
        updateCurrentPage(
          (page) => ({
            ...page,
            blocks: page.blocks.map((b) =>
              b.id === targetId
                ? {
                    ...b,
                    type: 'image',
                    content: '',
                    imageUrl: dataUrl,
                    imageFitMode: 'fit',
                    height: undefined,
                    width: b.width ?? 100,
                  }
                : b
            ),
            updatedAt: 'Just now',
          }),
          { historyKind: 'structural' }
        );
        markNewlyAddedBlocks([targetId], 460);
        requestAnimationFrame(() => {
          const blockEl = document.querySelector<HTMLElement>(
            `[data-block-id="${CSS.escape(targetId)}"]`
          );
          if (blockEl) scrollCanvasSmoothlyToElement(blockEl, 'insert-inline');
        });
        return;
      }

      const newBlockId = `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newBlock: NoteBlock = {
        id: newBlockId,
        type: 'image',
        content: '',
        checked: false,
        imageUrl: dataUrl,
        imageFitMode: 'fit',
        caption: '',
        width: 100,
        height: undefined,
        sideMode: 'none',
        sideBlockType: 'code',
        sideCodeLanguage: 'python',
        sideCodeContent: '',
        sideContent: '',
      };

      let resolvedIsBottom = false;
      captureBlockFlipPositions();
      markNewlyAddedBlocks([newBlockId], 460);

      updateCurrentPage(
        (page) => {
          const nextBlocks = [...page.blocks];
          if (focusedBlockId) {
            const idx = nextBlocks.findIndex((b) => b.id === focusedBlockId);
            if (idx !== -1) {
              nextBlocks.splice(idx + 1, 0, newBlock);
              resolvedIsBottom = idx + 1 === nextBlocks.length - 1;
              return { ...page, blocks: nextBlocks, updatedAt: 'Just now' };
            }
          }
          nextBlocks.push(newBlock);
          resolvedIsBottom = true;
          return { ...page, blocks: nextBlocks, updatedAt: 'Just now' };
        },
        { historyKind: 'structural' }
      );

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const blockEl = document.querySelector<HTMLElement>(
            `[data-block-id="${CSS.escape(newBlockId)}"]`
          );
          if (blockEl) {
            scrollCanvasSmoothlyToElement(
              blockEl,
              resolvedIsBottom ? 'insert-bottom' : 'insert-inline'
            );
          }
        });
      });
    },
    [
      captureBlockFlipPositions,
      markNewlyAddedBlocks,
      readClipboardImageAsDataUrl,
      scrollCanvasSmoothlyToElement,
      updateCurrentPage,
    ]
  );

  useEffect(() => {
    if (!isOpen || isReadMode) return;
    const handlePaste = (e: ClipboardEvent) => {
      if (isReadModeRef.current) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const rootEl = document.querySelector('[data-onenote-root="true"]');
      if (!rootEl) return;

      const activeEl = document.activeElement as HTMLElement | null;
      // Only intercept if focus is inside Aether Note (or on body while Aether Note is visible)
      if (activeEl && activeEl !== document.body && !rootEl.contains(activeEl)) return;
      // Do not hijack pastes into sidebar search or rename inputs
      if (activeEl && activeEl.closest('aside')) return;

      const clipboard = e.clipboardData;
      if (!clipboard) return;
      let imageFile: File | null = null;
      if (clipboard.items && clipboard.items.length > 0) {
        for (let i = 0; i < clipboard.items.length; i++) {
          const item = clipboard.items[i];
          if (item.kind === 'file' && item.type.startsWith('image/')) {
            const f = item.getAsFile();
            if (f) {
              imageFile = f;
              break;
            }
          }
        }
      }
      if (!imageFile && clipboard.files && clipboard.files.length > 0) {
        for (let i = 0; i < clipboard.files.length; i++) {
          const f = clipboard.files[i];
          if (f.type.startsWith('image/')) {
            imageFile = f;
            break;
          }
        }
      }
      if (!imageFile) return;

      // Prevent browser from pasting placeholder text/file-path while image is read
      e.preventDefault();
      e.stopPropagation();

      const focusedBlockEl = activeEl?.closest?.('[data-block-id]') as HTMLElement | null;
      const focusedBlockId = focusedBlockEl?.getAttribute('data-block-id') ?? null;
      void handleInsertClipboardImage(imageFile, focusedBlockId);
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isOpen, isReadMode, handleInsertClipboardImage]);

  // Execute synchronous pre-paint drag slot compensation and GPU-composited FLIP glide for siblings
  useLayoutEffect(() => {
    const needsDragSync = pendingDragSyncRef.current;
    pendingDragSyncRef.current = false;

    const beforeTops = pendingBlockFlipRef.current;
    pendingBlockFlipRef.current = null;

    const listEl = blockListRef.current;
    const session = dragSessionRef.current;

    // 1. Collect targets and compute cluster compensation offset BEFORE flushing transforms (zero interleaved reflow)
    let syncedClusterY: number | null = null;
    if (needsDragSync) {
      syncedClusterY = syncActiveDragPositionsAndMaybeSwap(false, false);
    }

    if (beforeTops && listEl && typeof listEl.animate === 'function') {
      const movedTargets: Array<{
        slotEl: HTMLElement;
        innerEl: HTMLElement;
        id: string;
        oldTop: number;
      }> = [];
      const children = listEl.children;
      for (let i = 0; i < children.length; i++) {
        const slotEl = children[i] as HTMLElement;
        const id = slotEl.dataset?.blockSlotId;
        if (!id) continue;
        if (slotEl.style.pointerEvents === 'none') continue;
        const oldTop = beforeTops.get(id);
        if (oldTop === undefined) continue;
        const innerEl = slotEl.querySelector<HTMLElement>(
          `[data-block-id="${CSS.escape(id)}"]`
        );
        if (!innerEl) continue;
        const prevAnim = activeBlockFlipAnimsRef.current.get(id);
        if (prevAnim) {
          try {
            prevAnim.cancel();
          } catch {
            // ignore
          }
          activeBlockFlipAnimsRef.current.delete(id);
        }
        movedTargets.push({ slotEl, innerEl, id, oldTop });
      }

      // 2. Batch-read all new pure layout positions (single reflow; slotEl has zero transforms)
      const clusterOffsetY =
        session && session.started
          ? syncedClusterY ?? blockMotionYMapRef.current.get(session.leadBlockId)?.get() ?? 0
          : 0;
      const deltas: Array<{ innerEl: HTMLElement; id: string; dy: number }> = [];
      for (let i = 0; i < movedTargets.length; i++) {
        const t = movedTargets[i];
        const slotTop = t.slotEl.getBoundingClientRect().top;
        const targetVisualTop =
          session && session.started && session.clusterIds.has(t.id)
            ? slotTop + clusterOffsetY
            : slotTop;
        const dy = t.oldTop - targetVisualTop;
        if (Math.abs(dy) > 0.5 && Math.abs(dy) < 2600) {
          deltas.push({ innerEl: t.innerEl, id: t.id, dy });
        }
      }

      // 3. Flush active cluster DOM transform & kick off GPU compositor FLIP animations strictly in the write phase
      if (needsDragSync && syncedClusterY !== null && session && session.started) {
        session.clusterIds.forEach((id) => {
          const innerEl = listEl.querySelector<HTMLElement>(
            `[data-block-id="${CSS.escape(id)}"]`
          );
          if (innerEl) {
            innerEl.style.transform = `translate3d(0, ${syncedClusterY}px, 0)`;
          }
        });
      }

      const flipDuration = session?.started ? 230 : 300;
      for (let i = 0; i < deltas.length; i++) {
        const { innerEl, id, dy } = deltas[i];
        const anim = innerEl.animate(
          [
            { translate: `0px ${dy}px` },
            { translate: '0px 0px' },
          ],
          {
            duration: flipDuration,
            easing: 'cubic-bezier(0.2, 1, 0.28, 1)',
          }
        );
        activeBlockFlipAnimsRef.current.set(id, anim);
        const cleanup = () => {
          if (activeBlockFlipAnimsRef.current.get(id) === anim) {
            activeBlockFlipAnimsRef.current.delete(id);
          }
        };
        anim.onfinish = cleanup;
        anim.oncancel = cleanup;
      }
    } else if (needsDragSync && syncedClusterY !== null && listEl && session && session.started) {
      session.clusterIds.forEach((id) => {
        const innerEl = listEl.querySelector<HTMLElement>(
          `[data-block-id="${CSS.escape(id)}"]`
        );
        if (innerEl) {
          innerEl.style.transform = `translate3d(0, ${syncedClusterY}px, 0)`;
        }
      });
    }

    // Hold a temporary bottom cushion synchronously BEFORE exit height-collapse clamps scrollTop,
    // then run a unified 120fps quartic ease-out scroll glide synced with Lenis back into place.
    const removal = pendingRemovalScrollRef.current;
    if (removal) {
      pendingRemovalScrollRef.current = null;
      const wrapper = contentScrollRef.current;
      const inner = contentInnerRef.current;
      if (wrapper && inner) {
        const expectedNewMax = Math.max(0, removal.oldMaxScroll - removal.removedHeightPx);
        const deficit = Math.max(0, removal.savedTop - expectedNewMax);
        const aboveShift =
          deficit <= 2 && removal.aboveViewportRemovedPx > 8
            ? Math.min(removal.savedTop, removal.aboveViewportRemovedPx)
            : 0;

        if (deficit > 2 || aboveShift > 4) {
          if (deficit > 2) {
            inner.style.paddingBottom = `${removal.basePadPx + deficit}px`;
            wrapper.scrollTop = removal.savedTop;
          }
          const startTop = removal.savedTop;
          const targetTop =
            deficit > 2
              ? expectedNewMax
              : Math.max(0, Math.min(expectedNewMax, removal.savedTop - aboveShift));

          const initLenis = contentLenisRef.current;
          if (initLenis) {
            initLenis.dimensions.resize();
            if (initLenis.isScrolling === 'smooth') {
              initLenis.scrollTo(startTop, { immediate: true, force: true });
            }
          }

          let cleaned = false;
          let glideRaf: number | null = null;
          let safetyTimer: number | null = null;
          const durationMs = 270;
          const startTime = performance.now();

          const cleanupPad = () => {
            if (cleaned) return;
            cleaned = true;
            if (safetyTimer !== null) {
              window.clearTimeout(safetyTimer);
              safetyTimer = null;
            }
            if (glideRaf !== null) {
              window.cancelAnimationFrame(glideRaf);
              glideRaf = null;
            }
            wrapper.removeEventListener('wheel', cleanupPad);
            wrapper.removeEventListener('touchmove', cleanupPad);
            wrapper.removeEventListener('pointerdown', cleanupPad);
            if (deficit > 2 && inner.isConnected) {
              inner.style.paddingBottom = removal.prevInlinePad;
            }
            const endLenis = contentLenisRef.current;
            if (endLenis && wrapper.isConnected) {
              endLenis.resize();
            }
            if (removalPadCleanupRef.current === cleanupPad) {
              removalPadCleanupRef.current = null;
            }
          };
          removalPadCleanupRef.current = cleanupPad;
          wrapper.addEventListener('wheel', cleanupPad, { passive: true, once: true });
          wrapper.addEventListener('touchmove', cleanupPad, { passive: true, once: true });
          wrapper.addEventListener('pointerdown', cleanupPad, { passive: true, once: true });

          const stepGlide = (now: number) => {
            if (cleaned || !wrapper.isConnected) {
              cleanupPad();
              return;
            }
            const progress = Math.min(1, Math.max(0, (now - startTime) / durationMs));
            const eased = 1 - Math.pow(1 - progress, 4);
            const nextTop =
              progress >= 1 ? targetTop : startTop + (targetTop - startTop) * eased;
            wrapper.scrollTop = nextTop;
            const lenis = contentLenisRef.current;
            if (lenis) {
              lenis.dimensions.resize();
              lenis.animatedScroll = nextTop;
              lenis.targetScroll = nextTop;
            }
            if (progress < 1) {
              glideRaf = window.requestAnimationFrame(stepGlide);
            } else {
              cleanupPad();
            }
          };

          glideRaf = window.requestAnimationFrame(stepGlide);
          safetyTimer = window.setTimeout(cleanupPad, durationMs + 100);
        } else {
          contentLenisRef.current?.resize();
        }
      }
    }
  }, [currentPage?.blocks, draftReorderBlocks]);

  const handleUpdatePageTitle = React.useCallback(
    (newTitle: string) => {
      updateCurrentPage(
        (page) => ({
          ...page,
          title: newTitle,
          updatedAt: 'Just now',
        }),
        { historyKind: 'typing' }
      );
    },
    [updateCurrentPage]
  );

  const handleSelectPage = React.useCallback(
    (pageId: string) => {
      if (!pageId || pageId === activeIdsRef.current.pageId) return;
      setPendingNavHighlight({ pageId });
      flushCurrentOneNoteScrollToMemory();
      scheduleBlurOutCommit('page', () => {
        const secId = activeIdsRef.current.sectionId;
        if (secId) {
          sectionLastPageMapRef.current[secId] = pageId;
          setOneNoteSectionLastPage(activeWorkspaceIdRef.current, secId, pageId);
        }
        setLastTransition('page');
        setSelectedPageId(pageId);
      });
    },
    [scheduleBlurOutCommit, flushCurrentOneNoteScrollToMemory]
  );

  const handleSelectSection = React.useCallback(
    (section: OneNoteSection) => {
      if (section.id === activeIdsRef.current.sectionId) return;
      const rememberedPageId = sectionLastPageMapRef.current[section.id];
      const targetPage =
        (rememberedPageId && section.pages.find((p) => p.id === rememberedPageId)) ||
        section.pages[0] ||
        null;
      setPendingNavHighlight({ sectionId: section.id, pageId: targetPage?.id });
      flushCurrentOneNoteScrollToMemory();

      scheduleBlurOutCommit('section', () => {
        triggerPagesSidebarBlur('section');
        const prevSecId = activeIdsRef.current.sectionId;
        const prevPageId = activeIdsRef.current.pageId;
        if (prevSecId && prevPageId) {
          sectionLastPageMapRef.current[prevSecId] = prevPageId;
          setOneNoteSectionLastPage(activeWorkspaceIdRef.current, prevSecId, prevPageId);
        }

        setLastTransition('section');
        setSelectedSectionId(section.id);
        if (targetPage) {
          sectionLastPageMapRef.current[section.id] = targetPage.id;
          setOneNoteSectionLastPage(activeWorkspaceIdRef.current, section.id, targetPage.id);
          setSelectedPageId(targetPage.id);
        }
      });
    },
    [scheduleBlurOutCommit, triggerPagesSidebarBlur, flushCurrentOneNoteScrollToMemory]
  );

  const handleSelectNotebook = React.useCallback(
    (nb: OneNoteNotebook) => {
      setIsNotebookDropdownOpen(false);
      if (nb.id === activeIdsRef.current.notebookId) return;
      const targetSec = nb.sections && nb.sections.length > 0 ? nb.sections[0] : null;
      const rememberedPageId = targetSec ? sectionLastPageMapRef.current[targetSec.id] : undefined;
      const targetPage = targetSec
        ? (rememberedPageId && targetSec.pages.find((p) => p.id === rememberedPageId)) ||
          targetSec.pages[0] ||
          null
        : null;
      setPendingNavHighlight({
        notebookId: nb.id,
        sectionId: targetSec?.id,
        pageId: targetPage?.id,
      });
      flushCurrentOneNoteScrollToMemory();

      scheduleBlurOutCommit('notebook', () => {
        triggerPagesSidebarBlur('notebook');
        triggerSectionsBarBlur();
        const prevSecId = activeIdsRef.current.sectionId;
        const prevPageId = activeIdsRef.current.pageId;
        if (prevSecId && prevPageId) {
          sectionLastPageMapRef.current[prevSecId] = prevPageId;
          setOneNoteSectionLastPage(activeWorkspaceIdRef.current, prevSecId, prevPageId);
        }

        setLastTransition('notebook');
        setSelectedNotebookId(nb.id);
        if (targetSec) {
          setSelectedSectionId(targetSec.id);
          if (targetPage) {
            sectionLastPageMapRef.current[targetSec.id] = targetPage.id;
            setOneNoteSectionLastPage(activeWorkspaceIdRef.current, targetSec.id, targetPage.id);
            setSelectedPageId(targetPage.id);
          } else {
            setSelectedPageId('');
          }
        } else {
          setSelectedSectionId('');
          setSelectedPageId('');
        }
      });
    },
    [scheduleBlurOutCommit, triggerPagesSidebarBlur, triggerSectionsBarBlur, flushCurrentOneNoteScrollToMemory]
  );

  // Trigger animated spotlight pulse & smooth glide to a matched search block/title
  const scrollAndHighlightSearchTarget = useCallback(
    (blockId: string | null) => {
      const targetKey = blockId || '__PAGE_TITLE__';
      setHighlightedSearchBlockId(null);
      requestAnimationFrame(() => {
        setHighlightedSearchBlockId(targetKey);
      });
      if (searchHighlightTimerRef.current) clearTimeout(searchHighlightTimerRef.current);
      searchHighlightTimerRef.current = setTimeout(() => {
        setHighlightedSearchBlockId((prev) => (prev === targetKey ? null : prev));
      }, 2200);

      const attemptScroll = () => {
        const el = blockId
          ? (document.querySelector(`[data-block-id="${blockId}"]`) as HTMLElement | null)
          : (document.querySelector('[data-onenote-page-title="true"]') as HTMLElement | null);
        if (!el) return false;
        scrollCanvasSmoothlyToElement(el, 'search-jump');
        return true;
      };

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!attemptScroll()) {
            setTimeout(() => {
              attemptScroll();
            }, 45);
          }
        });
      });
    },
    [scrollCanvasSmoothlyToElement]
  );

  const handleJumpToSearchMatch = useCallback(
    (match: OneNoteSearchMatch, index: number) => {
      setActiveSearchMatchIndex(index);
      const isDifferentSection = activeIdsRef.current.sectionId !== match.sectionId;
      const isDifferentPage = activeIdsRef.current.pageId !== match.pageId;

      if (isDifferentSection || isDifferentPage) {
        pendingSearchJumpRef.current = { pageId: match.pageId, blockId: match.blockId };
        sectionLastPageMapRef.current[match.sectionId] = match.pageId;
        setOneNoteSectionLastPage(activeWorkspaceIdRef.current, match.sectionId, match.pageId);
        if (isDifferentSection) {
          triggerPagesSidebarBlur('section');
        }
        setLastTransition(isDifferentSection ? 'section' : 'page');
        setSelectedSectionId(match.sectionId);
        setSelectedPageId(match.pageId);
      } else {
        scrollAndHighlightSearchTarget(match.blockId);
      }
    },
    [scrollAndHighlightSearchTarget, triggerPagesSidebarBlur]
  );

  const handleStepSearchMatch = useCallback(
    (direction: 1 | -1) => {
      const list = searchMatchesRef.current;
      if (!list.length) return;
      const nextIndex = (activeSearchMatchIndex + direction + list.length) % list.length;
      handleJumpToSearchMatch(list[nextIndex], nextIndex);
    },
    [activeSearchMatchIndex, handleJumpToSearchMatch]
  );

  const handleSearchMatchesComputed = useCallback((matches: OneNoteSearchMatch[]) => {
    searchMatchesRef.current = matches;
    setActiveSearchMatchIndex((prev) => {
      if (matches.length === 0) return 0;
      return prev >= matches.length ? 0 : prev;
    });
  }, []);

  const handleToggleSearch = useCallback(() => {
    setIsSearchOpen((prev) => {
      const next = !prev;
      if (!next) {
        setHighlightedSearchBlockId(null);
      }
      return next;
    });
  }, []);

  // Add new Notebook with rich defaults
  const handleAddNotebook = React.useCallback(() => {
    const newNbId = `nb-${Date.now()}`;
    const newSecId = `sec-${Date.now()}`;
    const newPageId = `p-${Date.now()}`;
    const count = notebooks.length + 1;
    const newNotebook: OneNoteNotebook = {
      id: newNbId,
      title: `Notebook ${count}`,
      description: 'Custom research and workspace notes',
      sections: [
        {
          id: newSecId,
          title: '01. Overview',
          color: activePalette.primary || '#f59e0b',
          pages: [
            {
              id: newPageId,
              title: 'Getting Started',
              updatedAt: 'Just now',
              blocks: [
                { id: `b-${Date.now()}`, type: 'h1', content: `Notebook ${count}` },
                { id: `b-${Date.now() + 1}`, type: 'paragraph', content: 'Draft your ideas, equations, code, and source notes here.' },
              ],
            },
          ],
        },
      ],
    };

    commitNotebooksImmediate([...notebooks, newNotebook]);
    setSelectedNotebookId(newNbId);
    setSelectedSectionId(newSecId);
    setSelectedPageId(newPageId);
    setIsNotebookDropdownOpen(false);
  }, [notebooks, activePalette.primary, commitNotebooksImmediate]);

  // Pick a unique #rrggbb color that differs from all prior sections in the notebook
  const pickDistinctSectionColor = React.useCallback((priorSections: OneNoteSection[]): string => {
    const curatedColors = [
      '#f59e0b',
      '#3b82f6',
      '#10b981',
      '#ec4899',
      '#8b5cf6',
      '#06b6d4',
      '#ef4444',
      '#14b8a6',
      '#f97316',
      '#6366f1',
      '#84cc16',
      '#d946ef',
      '#0ea5e9',
      '#eab308',
      '#f43f5e',
      '#22c55e',
    ];
    const used = new Set(
      priorSections
        .map((s) => (s.color || '').trim().toLowerCase())
        .filter(Boolean)
    );
    const available = curatedColors.filter((c) => !used.has(c.toLowerCase()));
    if (available.length > 0) {
      return available[priorSections.length % available.length];
    }

    const hslToHex = (hue: number, satPct: number, lightPct: number): string => {
      const h = ((hue % 360) + 360) % 360;
      const s = satPct / 100;
      const l = lightPct / 100;
      const k = (n: number) => (n + h / 30) % 12;
      const a = s * Math.min(l, 1 - l);
      const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
      const toHex = (x: number) => Math.round(255 * x).toString(16).padStart(2, '0');
      return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
    };

    for (let step = priorSections.length; step < priorSections.length + 72; step++) {
      const hue = (step * 137.508) % 360;
      const light = 52 + ((step % 3) - 1) * 7;
      const candidate = hslToHex(hue, 78, light);
      if (!used.has(candidate.toLowerCase())) {
        return candidate;
      }
    }
    return hslToHex((priorSections.length * 137.508) % 360, 80, 56);
  }, []);

  // Add new Section with fast immutable update
  const handleAddSection = React.useCallback(() => {
    let targetNotebook = currentNotebook;
    if (!targetNotebook) {
      if (notebooks.length > 0) {
        targetNotebook = notebooks[0];
      } else {
        handleAddNotebook();
        return;
      }
    }
    const targetNotebookId = targetNotebook.id;
    const priorSections = targetNotebook.sections || [];
    const distinctColor = pickDistinctSectionColor(priorSections);
    const secCount = priorSections.length + 1;
    const padNum = secCount < 10 ? `0${secCount}` : `${secCount}`;
    const title = `${padNum}. New Section`;

    const newSecId = `sec-${Date.now()}`;
    const newPageId = `p-${Date.now()}`;
    const newSec: OneNoteSection = {
      id: newSecId,
      title,
      color: distinctColor,
      pages: [
        {
          id: newPageId,
          title: 'Untitled Page',
          updatedAt: 'Just now',
          blocks: [
            { id: `b-${Date.now()}`, type: 'h1', content: title },
            { id: `b-${Date.now() + 1}`, type: 'paragraph', content: '' },
          ],
        },
      ],
    };

    commitNotebooksImmediate(
      notebooks.map((nb) =>
        nb.id === targetNotebookId
          ? { ...nb, sections: [...(nb.sections || []), newSec] }
          : nb
      )
    );
    triggerPagesSidebarBlur('section');
    setSelectedNotebookId(targetNotebookId);
    setSelectedSectionId(newSecId);
    setSelectedPageId(newPageId);
  }, [notebooks, currentNotebook, handleAddNotebook, commitNotebooksImmediate, pickDistinctSectionColor, triggerPagesSidebarBlur]);

  // Notebook, Section & Page deletion state (full-viewport confirmation modals)
  const [notebookToDelete, setNotebookToDelete] = useState<OneNoteNotebook | null>(null);
  const [sectionToDelete, setSectionToDelete] = useState<OneNoteSection | null>(null);
  const [pageToDelete, setPageToDelete] = useState<OneNotePage | null>(null);

  // Continuous Highlighter Pen tool state ('off' | 'draw' | 'erase')
  const [highlighterMode, setHighlighterMode] = useState<'off' | 'draw' | 'erase'>('off');
  const [highlighterColor, setHighlighterColor] = useState<string>('#fde047');

  // Active text selection state (for Floating Selection Toolbar & selection-aware Context Menu)
  const [activeSelection, setActiveSelection] = useState<ActiveTextSelection | null>(null);
  const activeSelectionRef = useRef<ActiveTextSelection | null>(null);
  activeSelectionRef.current = activeSelection;

  // Clear floating selection when page changes or Highlighter Pen turns on,
  // and blur any focused input inside the canvas so all blocks immediately become rich-selectable
  useEffect(() => {
    setActiveSelection(null);
    if (highlighterMode !== 'off') {
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        contentInnerRef.current?.contains(activeEl) &&
        (activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement)
      ) {
        activeEl.blur();
      }
    }
  }, [selectedPageId, selectedSectionId, highlighterMode]);

  // Dismiss floating selection toolbar on outside click or scroll
  useEffect(() => {
    if (!activeSelection) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('[data-onenote-selection-toolbar="true"]')) return;
      if (target?.closest?.('[data-onenote-context-menu="true"]')) return;
      if (target?.closest?.('[data-onenote-highlighter-ui="true"]')) return;
      // If clicking inside an input/textarea or rich div, mouseup will recompute selection
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.closest?.('[data-rich-block-id]')
      ) {
        return;
      }
      setActiveSelection(null);
    };
    const onScroll = () => setActiveSelection(null);
    window.addEventListener('pointerdown', onPointerDown);
    contentScrollRef.current?.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      contentScrollRef.current?.removeEventListener('scroll', onScroll);
    };
  }, [activeSelection]);

  // Read/write helper for a block's main content or specific list item text
  const readBlockTargetText = useCallback(
    (block: NoteBlock, itemKind?: 'bullet' | 'numbered' | 'todo', itemId?: string): string => {
      if (itemKind === 'bullet' && itemId && Array.isArray(block.bulletItems)) {
        return block.bulletItems.find((it) => it.id === itemId)?.text ?? block.content ?? '';
      }
      if (itemKind === 'numbered' && itemId && Array.isArray(block.numberedItems)) {
        return block.numberedItems.find((it) => it.id === itemId)?.text ?? block.content ?? '';
      }
      if (itemKind === 'todo' && itemId && Array.isArray(block.todoItems)) {
        return block.todoItems.find((it) => it.id === itemId)?.text ?? block.content ?? '';
      }
      return block.content || '';
    },
    []
  );

  const patchBlockTargetText = useCallback(
    (
      block: NoteBlock,
      newText: string,
      itemKind?: 'bullet' | 'numbered' | 'todo',
      itemId?: string
    ): NoteBlock => {
      if (itemKind === 'bullet' && itemId) {
        const items =
          block.bulletItems && block.bulletItems.length > 0
            ? block.bulletItems
            : [{ id: itemId, text: block.content || '', indent: block.indent || 0 }];
        const nextItems = items.map((it) => (it.id === itemId ? { ...it, text: newText } : it));
        return {
          ...block,
          bulletItems: nextItems,
          content: nextItems.map((it) => it.text).join('\n'),
        };
      }
      if (itemKind === 'numbered' && itemId) {
        const items =
          block.numberedItems && block.numberedItems.length > 0
            ? block.numberedItems
            : [{ id: itemId, text: block.content || '', indent: block.indent || 0 }];
        const nextItems = items.map((it) => (it.id === itemId ? { ...it, text: newText } : it));
        const labels = computeGoogleNumberedLabels(nextItems);
        return {
          ...block,
          numberedItems: nextItems,
          content: nextItems.map((it, idx) => `${labels[idx]} ${it.text}`).join('\n'),
        };
      }
      if (itemKind === 'todo' && itemId) {
        const items =
          block.todoItems && block.todoItems.length > 0
            ? block.todoItems
            : [{ id: itemId, text: block.content || '', checked: Boolean(block.checked) }];
        const nextItems = items.map((it) => (it.id === itemId ? { ...it, text: newText } : it));
        return {
          ...block,
          todoItems: nextItems,
          content: nextItems.map((it) => `${it.checked ? '[x] ' : '[ ] '}${it.text}`).join('\n'),
        };
      }
      return { ...block, content: newText };
    },
    []
  );

  const applyFormatToSelection = useCallback(
    (sel: ActiveTextSelection, action: InlineFormatAction) => {
      preserveContentScroll(() => {
        updateCurrentPage((page) => ({
          ...page,
          blocks: page.blocks.map((b) => {
            if (b.id !== sel.blockId) return b;
            const raw = readBlockTargetText(b, sel.itemKind, sel.itemId);
            const nextText =
              sel.mode === 'input'
                ? applyInlineFormatToRaw(raw, sel.start, sel.end, action).text
                : applyInlineFormatToPlainRange(raw, sel.start, sel.end, action, sel.text);
            return patchBlockTargetText(b, nextText, sel.itemKind, sel.itemId);
          }),
          updatedAt: 'Just now',
        }));
      });
      try {
        window.getSelection()?.removeAllRanges();
      } catch {
        // ignore
      }
      setActiveSelection(null);
    },
    [updateCurrentPage, readBlockTargetText, patchBlockTargetText, preserveContentScroll]
  );

  const handleApplyInlineShortcut = useCallback(
    (
      blockId: string,
      action: InlineFormatAction,
      rawStart: number,
      rawEnd: number,
      itemKind?: 'bullet' | 'numbered' | 'todo',
      itemId?: string
    ): { nextStart: number; nextEnd: number } | null => {
      const targetBlock = currentPageRef.current?.blocks.find((b) => b.id === blockId);
      if (!targetBlock) return null;
      const raw = readBlockTargetText(targetBlock, itemKind, itemId);
      const result = applyInlineFormatToRaw(raw, rawStart, rawEnd, action);
      preserveContentScroll(() => {
        updateCurrentPage(
          (page) => ({
            ...page,
            blocks: page.blocks.map((b) =>
              b.id === blockId ? patchBlockTargetText(b, result.text, itemKind, itemId) : b
            ),
            updatedAt: 'Just now',
          }),
          { historyKind: 'structural' }
        );
      });
      return { nextStart: result.nextStart, nextEnd: result.nextEnd };
    },
    [readBlockTargetText, patchBlockTargetText, updateCurrentPage, preserveContentScroll]
  );

  // Commits any active DOM selection across one or more rich-text blocks into a highlight/erase action
  const commitDomSelectionHighlight = useCallback(
    (action: InlineFormatAction, targetEl?: HTMLElement | null, allowSingleClickErase = false): boolean => {
      const root = contentInnerRef.current;
      if (!root) return false;
      const sel = window.getSelection();

      if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
        const selectedStr = sel.toString();
        if (selectedStr.trim().length > 0) {
          const range = sel.getRangeAt(0);
          const richEls = Array.from(
            root.querySelectorAll<HTMLElement>('[data-rich-block-id]')
          ).filter((el) => {
            try {
              return range.intersectsNode(el);
            } catch {
              return false;
            }
          });

          if (richEls.length > 0) {
            const updates: Array<{
              blockId: string;
              itemKind?: 'bullet' | 'numbered' | 'todo';
              itemId?: string;
              plainStart: number;
              plainEnd: number;
              hint?: string;
            }> = [];

            for (const el of richEls) {
              const bId = el.getAttribute('data-rich-block-id');
              if (!bId) continue;
              const itemKind = (el.getAttribute('data-rich-item-kind') || undefined) as
                | 'bullet'
                | 'numbered'
                | 'todo'
                | undefined;
              const itemId = el.getAttribute('data-rich-item-id') || undefined;

              const fullLen = getPlainOffsetInElement(el, el, el.childNodes.length);
              const startOffset = el.contains(range.startContainer)
                ? getPlainOffsetInElement(el, range.startContainer, range.startOffset)
                : 0;
              const endOffset = el.contains(range.endContainer)
                ? getPlainOffsetInElement(el, range.endContainer, range.endOffset)
                : fullLen;

              const pStart = Math.max(0, Math.min(startOffset, endOffset));
              const pEnd = Math.max(startOffset, endOffset);
              if (pEnd > pStart) {
                updates.push({
                  blockId: bId,
                  itemKind,
                  itemId,
                  plainStart: pStart,
                  plainEnd: pEnd,
                  hint: richEls.length === 1 ? selectedStr : undefined,
                });
              }
            }

            if (updates.length > 0) {
              updateCurrentPage((page) => ({
                ...page,
                blocks: page.blocks.map((b) => {
                  const blockUpdates = updates.filter((u) => u.blockId === b.id);
                  if (blockUpdates.length === 0) return b;
                  let updatedBlock = b;
                  for (const u of blockUpdates) {
                    const raw = readBlockTargetText(updatedBlock, u.itemKind, u.itemId);
                    const nextText = applyInlineFormatToPlainRange(
                      raw,
                      u.plainStart,
                      u.plainEnd,
                      action,
                      u.hint
                    );
                    updatedBlock = patchBlockTargetText(updatedBlock, nextText, u.itemKind, u.itemId);
                  }
                  return updatedBlock;
                }),
                updatedAt: 'Just now',
              }));
              try {
                sel.removeAllRanges();
              } catch {
                // ignore
              }
              return true;
            }
          }
        }
      }

      // Single click on a <mark data-hl> in Eraser mode peels that highlight off immediately
      if (allowSingleClickErase && targetEl && root.contains(targetEl)) {
        const markEl = targetEl.closest?.('mark[data-hl]') as HTMLElement | null;
        const richEl = markEl?.closest?.('[data-rich-block-id]') as HTMLElement | null;
        if (markEl && richEl) {
          const bId = richEl.getAttribute('data-rich-block-id');
          const itemKind = (richEl.getAttribute('data-rich-item-kind') || undefined) as
            | 'bullet'
            | 'numbered'
            | 'todo'
            | undefined;
          const itemId = richEl.getAttribute('data-rich-item-id') || undefined;
          if (bId) {
            const offset = getPlainOffsetInElement(richEl, markEl, 0);
            updateCurrentPage((page) => ({
              ...page,
              blocks: page.blocks.map((b) => {
                if (b.id !== bId) return b;
                const raw = readBlockTargetText(b, itemKind, itemId);
                const nextText = eraseHighlightAtPlainOffset(raw, offset);
                return patchBlockTargetText(b, nextText, itemKind, itemId);
              }),
              updatedAt: 'Just now',
            }));
            return true;
          }
        }
      }

      return false;
    },
    [updateCurrentPage, readBlockTargetText, patchBlockTargetText]
  );

  // Immediately highlights any currently active selection (from input/textarea OR rendered rich text)
  const applyHighlightToCurrentSelectionIfAny = useCallback(
    (color: string): boolean => {
      const existing = activeSelectionRef.current;
      if (existing && existing.end > existing.start) {
        applyFormatToSelection(existing, { type: 'highlight', value: color });
        return true;
      }
      return commitDomSelectionHighlight({ type: 'highlight', value: color }, null, false);
    },
    [applyFormatToSelection, commitDomSelectionHighlight]
  );

  const handleHighlighterToggleClick = useCallback(() => {
    if (highlighterMode === 'off') {
      applyHighlightToCurrentSelectionIfAny(highlighterColor);
      setHighlighterMode('draw');
    } else {
      setHighlighterMode('off');
    }
  }, [highlighterMode, highlighterColor, applyHighlightToCurrentSelectionIfAny]);

  const handleHighlighterSwatchClick = useCallback(
    (color: string) => {
      applyHighlightToCurrentSelectionIfAny(color);
      setHighlighterColor(color);
      setHighlighterMode('draw');
    },
    [applyHighlightToCurrentSelectionIfAny]
  );

  // Global active-selection commit listener whenever Highlighter Pen is active
  // Captures mouse drags even if released outside the note column, touch drags, double-clicks, and Shift+Arrow selections
  useEffect(() => {
    if (!isOpen || highlighterMode === 'off') return;
    const action: InlineFormatAction =
      highlighterMode === 'draw'
        ? { type: 'highlight', value: highlighterColor }
        : { type: 'highlight', value: null };
    const allowClickErase = highlighterMode === 'erase';

    const onPointerFinish = (ev: MouseEvent | TouchEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest?.('[data-onenote-highlighter-ui="true"]')) return;
      const didCommit = commitDomSelectionHighlight(action, target, allowClickErase);
      if (!didCommit && (ev.type === 'dblclick' || ev.type === 'touchend')) {
        requestAnimationFrame(() => {
          commitDomSelectionHighlight(action, target, false);
        });
      }
    };

    const onKeyUp = (ev: KeyboardEvent) => {
      if (ev.key === 'Shift') {
        commitDomSelectionHighlight(action, null, false);
      }
    };

    window.addEventListener('mouseup', onPointerFinish);
    window.addEventListener('touchend', onPointerFinish);
    window.addEventListener('dblclick', onPointerFinish);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('mouseup', onPointerFinish);
      window.removeEventListener('touchend', onPointerFinish);
      window.removeEventListener('dblclick', onPointerFinish);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isOpen, highlighterMode, highlighterColor, commitDomSelectionHighlight]);

  // Normal mode: Detect selection inside a rendered rich-text element for the Floating Selection Toolbar
  const handleCanvasPointerUp = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (highlighterMode !== 'off') return;
      const root = contentInnerRef.current;
      if (!root) return;

      // Ignore clicks inside inputs/textareas (their own onSelect handles it)
      const target = e.target as HTMLElement | null;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        return;
      }

      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        return;
      }
      const selectedStr = sel.toString();
      if (!selectedStr.trim()) return;

      const range = sel.getRangeAt(0);
      const startEl = (
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? (range.startContainer as HTMLElement)
          : range.startContainer.parentElement
      )?.closest?.('[data-rich-block-id]') as HTMLElement | null;
      const endEl = (
        range.endContainer.nodeType === Node.ELEMENT_NODE
          ? (range.endContainer as HTMLElement)
          : range.endContainer.parentElement
      )?.closest?.('[data-rich-block-id]') as HTMLElement | null;

      if (startEl && startEl === endEl) {
        const bId = startEl.getAttribute('data-rich-block-id');
        if (!bId) return;
        const itemKind = (startEl.getAttribute('data-rich-item-kind') || undefined) as
          | 'bullet'
          | 'numbered'
          | 'todo'
          | undefined;
        const itemId = startEl.getAttribute('data-rich-item-id') || undefined;
        const pStart = getPlainOffsetInElement(startEl, range.startContainer, range.startOffset);
        const pEnd = getPlainOffsetInElement(startEl, range.endContainer, range.endOffset);
        const rect = range.getBoundingClientRect();
        if (Math.max(pStart, pEnd) > Math.min(pStart, pEnd) && rect.width > 0) {
          setActiveSelection({
            blockId: bId,
            itemKind,
            itemId,
            mode: 'rendered',
            start: Math.min(pStart, pEnd),
            end: Math.max(pStart, pEnd),
            text: selectedStr,
            rect: { top: rect.top, left: rect.left, width: rect.width },
          });
        }
      }
    },
    [highlighterMode]
  );

  // Mobile press-and-hold block controls reveal (one active block at a time)
  const [mobileHeldBlockId, setMobileHeldBlockId] = useState<string | null>(null);

  useEffect(() => {
    setMobileHeldBlockId(null);
  }, [currentPage?.id, canvasReadMode]);

  useEffect(() => {
    if (!mobileHeldBlockId) return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.(`[data-block-id="${mobileHeldBlockId}"]`)) return;
      if (target?.closest?.('[data-split-menu-popover="true"]')) return;
      setMobileHeldBlockId(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileHeldBlockId(null);
    };
    window.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileHeldBlockId]);

  const handleActivateMobileHold = useCallback((blockId: string) => {
    setMobileHeldBlockId(blockId);
  }, []);

  const handleDismissMobileHold = useCallback(() => {
    setMobileHeldBlockId(null);
  }, []);

  // Right-click formatting context menu state (selection-aware!)
  const [blockContextMenu, setBlockContextMenu] = useState<{
    x: number;
    y: number;
    block: NoteBlock;
    selection: ActiveTextSelection | null;
  } | null>(null);

  // Close context menu on outside click or escape key
  useEffect(() => {
    if (!blockContextMenu) return;
    const handleClose = () => setBlockContextMenu(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBlockContextMenu(null);
    };
    window.addEventListener('click', handleClose);
    window.addEventListener('contextmenu', handleClose);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('click', handleClose);
      window.removeEventListener('contextmenu', handleClose);
      window.removeEventListener('keydown', handleKey);
    };
  }, [blockContextMenu]);

  const handleBlockContextMenu = useCallback((e: React.MouseEvent, block: NoteBlock) => {
    if (isReadModeRef.current) return;
    const targetEl = e.target as HTMLElement | null;
    if (
      block.type === 'diagram' ||
      block.type === 'drawing' ||
      targetEl?.closest?.('[data-diagram-block], [data-drawing-block]')
    ) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();

    // Snapshot any active text selection within this block so right-click applies color/format ONLY to selected text
    let snappedSelection: ActiveTextSelection | null = null;
    const existing = activeSelectionRef.current;
    if (existing && existing.blockId === block.id && existing.end > existing.start) {
      snappedSelection = existing;
    } else {
      const target = e.target as HTMLElement | null;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        const start = target.selectionStart ?? 0;
        const end = target.selectionEnd ?? 0;
        if (end > start && target.value.slice(start, end).trim().length > 0) {
          let itemKind: 'bullet' | 'numbered' | 'todo' | undefined;
          let itemId: string | undefined;
          const elId = target.id || '';
          const bulletPrefix = `bullet-input-${block.id}-`;
          const numPrefix = `numbered-input-${block.id}-`;
          const todoPrefix = `todo-input-${block.id}-`;
          if (elId.startsWith(bulletPrefix)) {
            itemKind = 'bullet';
            itemId = elId.slice(bulletPrefix.length);
          } else if (elId.startsWith(numPrefix)) {
            itemKind = 'numbered';
            itemId = elId.slice(numPrefix.length);
          } else if (elId.startsWith(todoPrefix)) {
            itemKind = 'todo';
            itemId = elId.slice(todoPrefix.length);
          }
          const rect = target.getBoundingClientRect();
          snappedSelection = {
            blockId: block.id,
            itemKind,
            itemId,
            mode: 'input',
            start,
            end,
            text: target.value.slice(start, end),
            rect: { top: rect.top, left: rect.left, width: rect.width },
          };
        }
      } else {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.rangeCount > 0 && sel.toString().trim().length > 0) {
          const range = sel.getRangeAt(0);
          const richEl = (
            range.startContainer.nodeType === Node.ELEMENT_NODE
              ? (range.startContainer as HTMLElement)
              : range.startContainer.parentElement
          )?.closest?.(`[data-rich-block-id="${block.id}"]`) as HTMLElement | null;
          if (richEl && richEl.contains(range.endContainer)) {
            const pStart = getPlainOffsetInElement(richEl, range.startContainer, range.startOffset);
            const pEnd = getPlainOffsetInElement(richEl, range.endContainer, range.endOffset);
            if (Math.max(pStart, pEnd) > Math.min(pStart, pEnd)) {
              const rect = range.getBoundingClientRect();
              snappedSelection = {
                blockId: block.id,
                itemKind: (richEl.getAttribute('data-rich-item-kind') || undefined) as
                  | 'bullet'
                  | 'numbered'
                  | 'todo'
                  | undefined,
                itemId: richEl.getAttribute('data-rich-item-id') || undefined,
                mode: 'rendered',
                start: Math.min(pStart, pEnd),
                end: Math.max(pStart, pEnd),
                text: sel.toString(),
                rect: { top: rect.top, left: rect.left, width: rect.width },
              };
            }
          }
        }
      }
    }

    const x = Math.min(e.clientX, window.innerWidth - 252);
    const y = Math.min(e.clientY, window.innerHeight - 440);
    setBlockContextMenu({ x, y, block, selection: snappedSelection });
  }, []);

  const handleFormatActionFromMenu = (
    block: NoteBlock,
    action: InlineFormatAction,
    selection?: ActiveTextSelection | null
  ) => {
    if (selection && selection.blockId === block.id && selection.end > selection.start) {
      applyFormatToSelection(selection, action);
      setBlockContextMenu(null);
      return;
    }
    const content = block.content || '';
    const next = applyInlineFormatToRaw(content, 0, content.length, action).text;
    preserveContentScroll(() => {
      handleUpdateBlockContent(block.id, next);
    });
    setBlockContextMenu(null);
  };

  const handleConvertBlockType = (block: NoteBlock, newType: BlockType) => {
    const patch: Partial<NoteBlock> = { type: newType };
    if (newType === 'numbered' && (!block.numberedItems || block.numberedItems.length === 0)) {
      const lines = (block.content || '').split('\n');
      patch.numberedItems = lines.map((line, i) => ({
        id: `num-${Date.now()}-${i}`,
        text: line.replace(/^\s*(?:\d+|[a-z]{1,2}|[ivx]{1,4})[\.\)]\s*/i, ''),
        indent: block.indent || 0,
      }));
    } else if (newType === 'bullet' && (!block.bulletItems || block.bulletItems.length === 0)) {
      const lines = (block.content || '').split('\n');
      patch.bulletItems = lines.map((line, i) => ({
        id: `b-${Date.now()}-${i}`,
        text: line.replace(/^\s*[-*+•◦▪]\s*/, ''),
        indent: block.indent || 0,
      }));
    } else if (newType === 'todo' && (!block.todoItems || block.todoItems.length === 0)) {
      const lines = (block.content || '').split('\n');
      patch.todoItems = lines.map((line, i) => ({
        id: `t-${Date.now()}-${i}`,
        text: line.replace(/^\s*\[[ xX]\]\s*/, ''),
        checked: /^\s*\[[xX]\]\s*/.test(line),
      }));
    }
    handleUpdateBlock(block.id, patch);
    setBlockContextMenu(null);
  };

  const handleChangeIndent = (block: NoteBlock, delta: number) => {
    const newIndent = Math.max(0, Math.min(3, (block.indent || 0) + delta));
    handleUpdateBlock(block.id, { indent: newIndent });
    setBlockContextMenu(null);
  };

  const handleConfirmDeleteSection = () => {
    if (!sectionToDelete || !currentNotebook) return;
    const targetSection = sectionToDelete;
    const targetNotebookId = currentNotebook.id;
    const isDeletingActive =
      selectedSectionId === targetSection.id || currentNotebook.sections.length <= 1;

    setSectionToDelete(null);

    const commitDelete = () => {
      const latestNotebooks = notebooksRef.current;
      const latestNb = latestNotebooks.find((nb) => nb.id === targetNotebookId);
      if (!latestNb) return;

      const remaining = latestNb.sections.filter((s) => s.id !== targetSection.id);
      let finalSections = remaining;
      let newSecId = activeIdsRef.current.sectionId;
      let newPageId = activeIdsRef.current.pageId;

      if (finalSections.length === 0) {
        const now = Date.now();
        const fallbackSecId = `sec-${now}`;
        const fallbackPageId = `p-${now}`;
        finalSections = [
          {
            id: fallbackSecId,
            title: '01. Notes',
            color: activePalette.primary || '#f59e0b',
            pages: [
              {
                id: fallbackPageId,
                title: 'Untitled Page',
                updatedAt: 'Just now',
                blocks: [
                  { id: `b-${now}`, type: 'h1', content: 'Notes' },
                  { id: `b-${now + 1}`, type: 'paragraph', content: '' },
                ],
              },
            ],
          },
        ];
        newSecId = fallbackSecId;
        newPageId = fallbackPageId;
      } else if (activeIdsRef.current.sectionId === targetSection.id) {
        newSecId = finalSections[0].id;
        newPageId = finalSections[0].pages[0]?.id || '';
      }

      commitNotebooksImmediate(
        latestNotebooks.map((nb) =>
          nb.id === targetNotebookId ? { ...nb, sections: finalSections } : nb
        )
      );
      if (isDeletingActive) {
        triggerPagesSidebarBlur('section');
        setLastTransition('section');
      }
      setSelectedSectionId(newSecId);
      setSelectedPageId(newPageId);
    };

    if (isDeletingActive) {
      scheduleBlurOutCommit('section', commitDelete);
    } else {
      triggerSectionsBarBlur();
      triggerPagesSidebarBlur('section');
      commitDelete();
    }
  };

  const handleConfirmDeletePage = () => {
    if (!pageToDelete || !currentNotebook || !currentSection) return;
    const targetPage = pageToDelete;
    const targetNotebookId = currentNotebook.id;
    const targetSectionId = currentSection.id;
    const isDeletingActive =
      selectedPageId === targetPage.id || currentSection.pages.length <= 1;

    setPageToDelete(null);

    const commitDelete = () => {
      const latestNotebooks = notebooksRef.current;
      const latestNb = latestNotebooks.find((nb) => nb.id === targetNotebookId);
      const latestSec = latestNb?.sections.find((sec) => sec.id === targetSectionId);
      if (!latestNb || !latestSec) return;

      const remaining = latestSec.pages.filter((p) => p.id !== targetPage.id);
      let finalPages = remaining;
      let newPageId = activeIdsRef.current.pageId;

      if (finalPages.length === 0) {
        const now = Date.now();
        const fallbackPageId = `p-${now}`;
        finalPages = [
          {
            id: fallbackPageId,
            title: 'Untitled Page',
            updatedAt: 'Just now',
            blocks: [
              { id: `b-${now}`, type: 'h1', content: 'Untitled Page' },
              { id: `b-${now + 1}`, type: 'paragraph', content: '' },
            ],
          },
        ];
        newPageId = fallbackPageId;
      } else if (activeIdsRef.current.pageId === targetPage.id) {
        newPageId = finalPages[0].id;
      }

      commitNotebooksImmediate(
        latestNotebooks.map((nb) => {
          if (nb.id !== targetNotebookId) return nb;
          return {
            ...nb,
            sections: nb.sections.map((sec) => {
              if (sec.id !== targetSectionId) return sec;
              return { ...sec, pages: finalPages };
            }),
          };
        })
      );
      if (isDeletingActive) {
        sectionLastPageMapRef.current[targetSectionId] = newPageId;
        setOneNoteSectionLastPage(activeWorkspaceIdRef.current, targetSectionId, newPageId);
        setLastTransition('page');
      }
      setSelectedPageId(newPageId);
    };

    if (isDeletingActive) {
      scheduleBlurOutCommit('page', commitDelete);
    } else {
      triggerPagesSidebarBlur('section');
      commitDelete();
    }
  };

  const handleConfirmDeleteNotebook = () => {
    if (!notebookToDelete) return;
    const targetNotebook = notebookToDelete;
    const isDeletingActive =
      selectedNotebookId === targetNotebook.id || notebooks.length <= 1;

    setNotebookToDelete(null);

    const commitDelete = () => {
      const latestNotebooks = notebooksRef.current;
      const remaining = latestNotebooks.filter((nb) => nb.id !== targetNotebook.id);
      let finalNotebooks = remaining;
      let newNotebookId = activeIdsRef.current.notebookId;
      let newSectionId = activeIdsRef.current.sectionId;
      let newPageId = activeIdsRef.current.pageId;

      if (finalNotebooks.length === 0) {
        const now = Date.now();
        const fallbackNbId = `nb-${now}`;
        const fallbackSecId = `sec-${now}`;
        const fallbackPageId = `page-${now}`;
        finalNotebooks = [
          {
            id: fallbackNbId,
            title: 'Notebook 1',
            description: 'Primary Notebook',
            sections: [
              {
                id: fallbackSecId,
                title: '01. New Section',
                color: '#f59e0b',
                pages: [
                  {
                    id: fallbackPageId,
                    title: 'Untitled Page',
                    updatedAt: 'Just now',
                    blocks: [
                      { id: `b-${now}`, type: 'h1', content: 'Untitled Page' },
                      { id: `b-${now + 1}`, type: 'paragraph', content: '' },
                    ],
                  },
                ],
              },
            ],
          },
        ];
        newNotebookId = fallbackNbId;
        newSectionId = fallbackSecId;
        newPageId = fallbackPageId;
      } else if (activeIdsRef.current.notebookId === targetNotebook.id) {
        newNotebookId = finalNotebooks[0].id;
        newSectionId = finalNotebooks[0].sections[0]?.id || '';
        newPageId = finalNotebooks[0].sections[0]?.pages[0]?.id || '';
      }

      commitNotebooksImmediate(finalNotebooks);
      if (isDeletingActive) {
        triggerSectionsBarBlur();
        triggerPagesSidebarBlur('notebook');
        setLastTransition('notebook');
      }
      setSelectedNotebookId(newNotebookId);
      setSelectedSectionId(newSectionId);
      setSelectedPageId(newPageId);
    };

    if (isDeletingActive) {
      scheduleBlurOutCommit('notebook', commitDelete);
    } else {
      triggerSectionsBarBlur();
      triggerPagesSidebarBlur('notebook');
      commitDelete();
    }
  };

  const handleReorderSections = (newSections: OneNoteSection[]) => {
    if (!currentNotebook) return;
    commitNotebooksImmediate(
      notebooks.map((nb) =>
        nb.id === currentNotebook.id ? { ...nb, sections: newSections } : nb
      )
    );
  };

  const handleReorderPages = (newPages: OneNotePage[]) => {
    if (!currentNotebook || !currentSection) return;
    commitNotebooksImmediate(
      notebooks.map((nb) => {
        if (nb.id !== currentNotebook.id) return nb;
        return {
          ...nb,
          sections: nb.sections.map((sec) =>
            sec.id === currentSection.id ? { ...sec, pages: newPages } : sec
          ),
        };
      })
    );
  };

  // Add new Page with fast immutable update and smooth blur-out -> blur-in transition
  const handleAddPage = React.useCallback(() => {
    const targetNotebookId = currentNotebook?.id || activeIdsRef.current.notebookId;
    const targetSectionId = currentSection?.id || activeIdsRef.current.sectionId;
    if (!targetNotebookId || !targetSectionId) return;

    scheduleBlurOutCommit('page', () => {
      const latestNotebooks = notebooksRef.current;
      const targetNb = latestNotebooks.find((nb) => nb.id === targetNotebookId);
      const targetSec = targetNb?.sections.find((sec) => sec.id === targetSectionId);
      if (!targetNb || !targetSec) return;

      const count = (targetSec.pages?.length || 0) + 1;
      const title = `Untitled Page ${count}`;
      const now = Date.now();
      const newPageId = `page-${now}`;
      const newP: OneNotePage = {
        id: newPageId,
        title,
        updatedAt: 'Just now',
        blocks: [
          { id: `b-${now}`, type: 'h1', content: title },
          { id: `b-${now + 1}`, type: 'paragraph', content: '' },
        ],
      };

      commitNotebooksImmediate(
        latestNotebooks.map((nb) => {
          if (nb.id !== targetNotebookId) return nb;
          return {
            ...nb,
            sections: nb.sections.map((sec) => {
              if (sec.id !== targetSectionId) return sec;
              return {
                ...sec,
                pages: [...sec.pages, newP],
              };
            }),
          };
        })
      );
      sectionLastPageMapRef.current[targetSectionId] = newPageId;
      setOneNoteSectionLastPage(activeWorkspaceIdRef.current, targetSectionId, newPageId);
      setLastTransition('page');
      setSelectedPageId(newPageId);
    });
  }, [currentNotebook?.id, currentSection?.id, commitNotebooksImmediate, scheduleBlurOutCommit]);

  const handleCopyPageText = () => {
    if (!currentPage) return;
    const text = currentPage.blocks.map((b) => b.content).join('\n\n');
    navigator.clipboard.writeText(text);
    setCopiedNotification(true);
    setTimeout(() => setCopiedNotification(false), 2000);
  };

  const handleToggleNotebookDropdown = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsNotebookDropdownOpen((prev) => !prev);
  };

  // Close notebook dropdown on outside click
  useEffect(() => {
    if (!isNotebookDropdownOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notebookDropdownRef.current && !notebookDropdownRef.current.contains(target)) {
        setIsNotebookDropdownOpen(false);
        setEditingNotebookId(null);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isNotebookDropdownOpen]);

  // Keyboard shortcuts: Ctrl/Cmd+F opens cross-section/page Search; Escape closes Search, Highlighter, dropdowns, or workspace
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;

      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsSearchOpen(true);
        return;
      }

      if (e.key === 'Escape') {
        if (sectionToDelete || pageToDelete || notebookToDelete) {
          e.preventDefault();
          e.stopPropagation();
          setSectionToDelete(null);
          setPageToDelete(null);
          setNotebookToDelete(null);
          return;
        }
        if (isSearchOpen) {
          e.preventDefault();
          e.stopPropagation();
          setIsSearchOpen(false);
          setHighlightedSearchBlockId(null);
          return;
        }
        if (highlighterMode !== 'off') {
          e.stopPropagation();
          setHighlighterMode('off');
          return;
        }
        if (activeSelectionRef.current) {
          e.stopPropagation();
          setActiveSelection(null);
          return;
        }
        if (isNotebookDropdownOpen) {
          e.stopPropagation();
          setIsNotebookDropdownOpen(false);
          return;
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isOpen,
    onCloseBack,
    isNotebookDropdownOpen,
    standalone,
    highlighterMode,
    isSearchOpen,
    sectionToDelete,
    pageToDelete,
    notebookToDelete,
  ]);

  // Helper to apply saved scroll positions synchronously before paint and settle asynchronously (zero page/workspace scroll jump)
  const restoreOneNoteScrollPositions = useCallback((includePagesSidebar = true) => {
    const wsId = activeWorkspaceIdRef.current;
    const pageId = activePageIdRef.current;
    if (!wsId || syncedWorkspaceIdRef.current !== wsId) return;
    const saved = getWorkspaceViewMemory(wsId).oneNote;
    const targetContentTop = (pageId && saved?.pageScrollById?.[pageId]) || 0;
    const targetPagesTop = saved?.pagesSidebarScrollTop || 0;

    // Fast path: when restoring to top-of-page (0px) with no sidebar jump, reset synchronously without extra follow-up timers
    const curContentTop = contentScrollRef.current?.scrollTop ?? 0;
    const curPagesTop = pagesScrollRef.current?.scrollTop ?? 0;
    if (
      targetContentTop <= 1 &&
      (!includePagesSidebar || (targetPagesTop <= 1 && curPagesTop <= 1))
    ) {
      isRestoringScrollRef.current = true;
      if (contentLenisRef.current) {
        if (curContentTop > 1 || contentLenisRef.current.scroll > 1) {
          contentLenisRef.current.scrollTo(0, { immediate: true, force: true });
        }
        contentLenisRef.current.dimensions.resize();
      }
      if (contentScrollRef.current && curContentTop > 1) {
        contentScrollRef.current.scrollTop = 0;
      }
      if (includePagesSidebar && pagesLenisRef.current) {
        pagesLenisRef.current.dimensions.resize();
      }
      isRestoringScrollRef.current = false;
      return;
    }

    isRestoringScrollRef.current = true;
    let userInterrupted = false;
    const cleanupListeners = () => {
      contentEl?.removeEventListener('wheel', markInterrupted);
      contentEl?.removeEventListener('touchstart', markInterrupted);
      contentEl?.removeEventListener('pointerdown', markInterrupted);
    };
    const markInterrupted = () => {
      userInterrupted = true;
      isRestoringScrollRef.current = false;
      cleanupListeners();
    };

    const contentEl = contentScrollRef.current;
    contentEl?.addEventListener('wheel', markInterrupted, { passive: true, once: true });
    contentEl?.addEventListener('touchstart', markInterrupted, { passive: true, once: true });
    contentEl?.addEventListener('pointerdown', markInterrupted, { passive: true, once: true });

    const applyScroll = (onlyIfDrifted = false) => {
      if (userInterrupted || activeWorkspaceIdRef.current !== wsId) return;
      if (contentLenisRef.current) {
        contentLenisRef.current.resize();
        const domMax = contentScrollRef.current
          ? Math.max(0, contentScrollRef.current.scrollHeight - contentScrollRef.current.clientHeight)
          : 0;
        const clamped = Math.min(
          targetContentTop,
          Math.max(domMax, contentLenisRef.current.limit, 0)
        );
        const current = contentScrollRef.current?.scrollTop ?? contentLenisRef.current.scroll;
        if (!onlyIfDrifted || Math.abs(current - clamped) > 2) {
          contentLenisRef.current.scrollTo(clamped, { immediate: true, force: true });
          if (contentScrollRef.current) contentScrollRef.current.scrollTop = clamped;
        }
      } else if (contentScrollRef.current) {
        const max = Math.max(0, contentScrollRef.current.scrollHeight - contentScrollRef.current.clientHeight);
        const clamped = Math.min(targetContentTop, max);
        if (!onlyIfDrifted || Math.abs(contentScrollRef.current.scrollTop - clamped) > 2) {
          contentScrollRef.current.scrollTop = clamped;
        }
      }

      if (includePagesSidebar) {
        if (pagesLenisRef.current) {
          pagesLenisRef.current.resize();
          const domMax = pagesScrollRef.current
            ? Math.max(0, pagesScrollRef.current.scrollHeight - pagesScrollRef.current.clientHeight)
            : 0;
          const clamped = Math.min(
            targetPagesTop,
            Math.max(domMax, pagesLenisRef.current.limit, 0)
          );
          const current = pagesScrollRef.current?.scrollTop ?? pagesLenisRef.current.scroll;
          if (!onlyIfDrifted || Math.abs(current - clamped) > 2) {
            pagesLenisRef.current.scrollTo(clamped, { immediate: true, force: true });
            if (pagesScrollRef.current) pagesScrollRef.current.scrollTop = clamped;
          }
        } else if (pagesScrollRef.current) {
          const max = Math.max(0, pagesScrollRef.current.scrollHeight - pagesScrollRef.current.clientHeight);
          const clamped = Math.min(targetPagesTop, max);
          if (!onlyIfDrifted || Math.abs(pagesScrollRef.current.scrollTop - clamped) > 2) {
            pagesScrollRef.current.scrollTop = clamped;
          }
        }
      }
    };

    applyScroll(false);
    const raf1 = requestAnimationFrame(() => {
      if (!userInterrupted) applyScroll(true);
    });
    const settleTimer = window.setTimeout(() => {
      if (!userInterrupted) {
        applyScroll(true);
      }
      isRestoringScrollRef.current = false;
      cleanupListeners();
    }, 90);

    return () => {
      userInterrupted = true;
      cancelAnimationFrame(raf1);
      window.clearTimeout(settleTimer);
      isRestoringScrollRef.current = false;
      cleanupListeners();
    };
  }, []);

  const handleToggleReadMode = useCallback(() => {
    if (readModeSwapTimerRef.current) clearTimeout(readModeSwapTimerRef.current);
    if (readModeClearTimerRef.current) clearTimeout(readModeClearTimerRef.current);

    const fromRead = isReadModeRef.current;
    const next = !targetReadModeRef.current;
    targetReadModeRef.current = next;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const reqId = Date.now();
    setReadModeTransition({ id: reqId, fromReadMode: fromRead, toReadMode: next });

    // Flip Read/Edit Mode cleanly right at the frosted blur crest while Pencil <-> Eye morphs
    readModeSwapTimerRef.current = setTimeout(() => {
      isReadModeRef.current = next;
      setIsReadMode(next);
      setCanvasReadMode(next);

      if (next) {
        setIsBlockSelectMode(false);
        setSelectedBlockIds([]);
        setHighlighterMode('off');
        setActiveSelection(null);
        setBlockContextMenu(null);
        setIsMarginMenuOpen(false);
        setMobileInsertSheetOpen(false);
        setEditingNotebookId(null);
        setEditingSectionId(null);
        const activeEl = document.activeElement;
        if (
          activeEl instanceof HTMLElement &&
          (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')
        ) {
          activeEl.blur();
        }
      }

      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          contentLenisRef.current?.dimensions.resize();
          window.dispatchEvent(new CustomEvent('aether-onenote-layout-change'));
        });
      }
      readModeSwapTimerRef.current = null;
    }, prefersReducedMotion ? 70 : 270);

    // Unmount overlay cleanly after the frosted blur finishes fading out
    readModeClearTimerRef.current = setTimeout(() => {
      setReadModeTransition((cur) => (cur?.id === reqId ? null : cur));
      readModeClearTimerRef.current = null;
    }, prefersReducedMotion ? 440 : 1040);
  }, []);

  // Passively remember user scroll position on native scroll (when Lenis is disabled or on touch devices)
  useEffect(() => {
    if (!isOpen || !workspaceId) return;
    const contentEl = contentScrollRef.current;
    const pagesEl = pagesScrollRef.current;

    const onContentWheel = () => {
      lastOneNoteCanvasScrollAt = performance.now();
    };
    const onContentScroll = () => {
      if (
        isRestoringScrollRef.current ||
        syncedWorkspaceIdRef.current !== activeWorkspaceIdRef.current ||
        !contentEl ||
        contentLenisRef.current
      ) {
        return;
      }
      lastOneNoteCanvasScrollAt = performance.now();
      setOneNotePageScroll(activeWorkspaceIdRef.current, activePageIdRef.current, contentEl.scrollTop);
    };
    const onPagesScroll = () => {
      if (
        isRestoringScrollRef.current ||
        syncedWorkspaceIdRef.current !== activeWorkspaceIdRef.current ||
        !pagesEl ||
        pagesLenisRef.current
      ) {
        return;
      }
      patchOneNoteViewMemory(activeWorkspaceIdRef.current, {
        pagesSidebarScrollTop: Math.max(0, Math.round(pagesEl.scrollTop)),
      });
    };

    contentEl?.addEventListener('wheel', onContentWheel, { passive: true });
    contentEl?.addEventListener('scroll', onContentScroll, { passive: true });
    pagesEl?.addEventListener('scroll', onPagesScroll, { passive: true });
    return () => {
      contentEl?.removeEventListener('wheel', onContentWheel);
      contentEl?.removeEventListener('scroll', onContentScroll);
      pagesEl?.removeEventListener('scroll', onPagesScroll);
    };
  }, [isOpen, workspaceId]);

  // Smooth Momentum Scrolling for OneNote Workspace via Lenis (desktop only; idle-sleeping RAF, zero snagging)
  useEffect(() => {
    if (!isOpen || !smoothScroll || isMobileViewport) return;

    const cleanups: Array<() => void> = [];

    if (contentScrollRef.current && contentInnerRef.current) {
      const wrapper = contentScrollRef.current;
      const content = contentInnerRef.current;
      let lastCanvasWheelAt = 0;

      const findNestedVerticalScroller = (startEl: HTMLElement | null, deltaY: number): HTMLElement | null => {
        let node: HTMLElement | null = startEl;
        while (node && node !== wrapper && node !== content) {
          const maxScroll = node.scrollHeight - node.clientHeight;
          if (maxScroll > 4) {
            const oy = window.getComputedStyle(node).overflowY;
            if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') {
              const canScrollInDir =
                (deltaY > 0 && node.scrollTop < maxScroll - 1) ||
                (deltaY < 0 && node.scrollTop > 1);
              if (canScrollInDir) return node;
            }
          }
          node = node.parentElement;
        }
        return null;
      };

      const lenis = new Lenis({
        wrapper,
        content,
        autoRaf: false,
        smoothWheel: true,
        syncTouch: false,
        wheelMultiplier: 1.0,
        touchMultiplier: 1.0,
        lerp: 0.14,
        naiveDimensions: true,
        allowNestedScroll: false,
        infinite: false,
        autoResize: false,
        overscroll: false,
        respectReducedMotion: false,
        virtualScroll: ({ deltaX, deltaY, event }) => {
          if (event.type !== 'wheel') return true;
          const wheelEv = event as WheelEvent;
          if (wheelEv.ctrlKey || wheelEv.shiftKey) return true;
          if (deltaY === 0 || Math.abs(deltaX) > Math.abs(deltaY)) return true;

          const now = performance.now();
          lastOneNoteCanvasScrollAt = now;

          const targetEl =
            wheelEv.target instanceof HTMLElement
              ? wheelEv.target
              : (wheelEv.target as Node | null)?.parentElement || null;
          if (!targetEl) {
            lastCanvasWheelAt = now;
            return true;
          }

          // While the Aether-Note page is actively gliding, cards/code terminals passing beneath
          // the cursor NEVER hijack or snag vertical page momentum.
          const isCanvasMomentumActive =
            now - lastCanvasWheelAt < 420 || Math.abs(lenis.velocity || 0) > 0.15;
          if (!isCanvasMomentumActive && findNestedVerticalScroller(targetEl, deltaY)) {
            return false;
          }

          lastCanvasWheelAt = now;
          return true;
        },
        prevent: (node: HTMLElement) => {
          return (
            node.hasAttribute('data-lenis-prevent') ||
            node.classList.contains('lenis-prevent') ||
            node.tagName === 'SELECT'
          );
        },
      });
      let contentScrollSaveTimer: ReturnType<typeof setTimeout> | null = null;
      let latestContentScrollSnapshot: { wsId?: string; pageId: string; scrollTop: number } | null = null;
      lenis.on('scroll', (e: { scroll: number }) => {
        if (Math.abs(lenis.velocity || 0) > 0.35) {
          lastOneNoteCanvasScrollAt = performance.now();
        }
        if (
          isRestoringScrollRef.current ||
          syncedWorkspaceIdRef.current !== activeWorkspaceIdRef.current
        ) {
          return;
        }
        latestContentScrollSnapshot = {
          wsId: activeWorkspaceIdRef.current,
          pageId: activePageIdRef.current,
          scrollTop: e.scroll,
        };
        if (contentScrollSaveTimer === null) {
          contentScrollSaveTimer = setTimeout(() => {
            contentScrollSaveTimer = null;
            if (latestContentScrollSnapshot) {
              setOneNotePageScroll(
                latestContentScrollSnapshot.wsId,
                latestContentScrollSnapshot.pageId,
                latestContentScrollSnapshot.scrollTop
              );
            }
          }, 120);
        }
      });
      const rafController = attachOnDemandLenisRaf(lenis, wrapper);
      contentLenisRef.current = lenis;
      lenis.resize();

      let resizeRaf: number | null = null;
      const scheduleResize = () => {
        if (
          dockAnimControlsRef.current ||
          dockShiftColRef.current?.dataset.dockAnimating === 'true' ||
          twoColBodyRef.current?.hasAttribute('data-deck-resizing')
        ) {
          return;
        }
        if (resizeRaf !== null) return;
        resizeRaf = requestAnimationFrame(() => {
          resizeRaf = null;
          if (
            dockWaapiAnimRef.current ||
            dockAnimControlsRef.current ||
            dockShiftColRef.current?.dataset.dockAnimating === 'true' ||
            twoColBodyRef.current?.hasAttribute('data-deck-resizing')
          ) {
            return;
          }
          // Preserve active smooth scroll animations by only updating dimension limits while gliding
          if (
            canvasGlideCleanupRef.current ||
            lenis.isScrolling === 'smooth' ||
            Math.abs(lenis.targetScroll - lenis.animatedScroll) > 0.5
          ) {
            lenis.dimensions.resize();
          } else {
            lenis.resize();
          }
        });
      };
      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(scheduleResize);
        ro.observe(wrapper);
        ro.observe(content);
      }

      cleanups.push(() => {
        if (contentScrollSaveTimer !== null) {
          clearTimeout(contentScrollSaveTimer);
          contentScrollSaveTimer = null;
          if (!isRestoringScrollRef.current && latestContentScrollSnapshot) {
            setOneNotePageScroll(
              latestContentScrollSnapshot.wsId,
              latestContentScrollSnapshot.pageId,
              latestContentScrollSnapshot.scrollTop
            );
          }
        }
        if (resizeRaf !== null) cancelAnimationFrame(resizeRaf);
        ro?.disconnect();
        rafController.cleanup();
        lenis.destroy();
        contentLenisRef.current = null;
      });
    }

    if (pagesScrollRef.current && pagesInnerRef.current) {
      const wrapper = pagesScrollRef.current;
      const content = pagesInnerRef.current;
      const pLenis = new Lenis({
        wrapper,
        content,
        autoRaf: false,
        smoothWheel: true,
        syncTouch: false,
        wheelMultiplier: 1.0,
        touchMultiplier: 1.0,
        lerp: 0.14,
        naiveDimensions: true,
        allowNestedScroll: false,
        infinite: false,
        autoResize: false,
        overscroll: false,
        respectReducedMotion: false,
      });
      let pagesScrollSaveTimer: ReturnType<typeof setTimeout> | null = null;
      let latestPagesScrollSnapshot: { wsId?: string; scrollTop: number } | null = null;
      pLenis.on('scroll', (e: { scroll: number }) => {
        if (
          isRestoringScrollRef.current ||
          syncedWorkspaceIdRef.current !== activeWorkspaceIdRef.current
        ) {
          return;
        }
        latestPagesScrollSnapshot = {
          wsId: activeWorkspaceIdRef.current,
          scrollTop: e.scroll,
        };
        if (pagesScrollSaveTimer === null) {
          pagesScrollSaveTimer = setTimeout(() => {
            pagesScrollSaveTimer = null;
            if (latestPagesScrollSnapshot) {
              patchOneNoteViewMemory(latestPagesScrollSnapshot.wsId, {
                pagesSidebarScrollTop: Math.max(0, Math.round(latestPagesScrollSnapshot.scrollTop)),
              });
            }
          }, 120);
        }
      });
      const pRafController = attachOnDemandLenisRaf(pLenis, wrapper);
      pagesLenisRef.current = pLenis;
      pLenis.resize();

      let pResizeRaf: number | null = null;
      const schedulePResize = () => {
        if (pResizeRaf !== null) return;
        pResizeRaf = requestAnimationFrame(() => {
          pResizeRaf = null;
          if (
            pLenis.isScrolling === 'smooth' ||
            Math.abs(pLenis.targetScroll - pLenis.animatedScroll) > 0.5
          ) {
            pLenis.dimensions.resize();
          } else {
            pLenis.resize();
          }
        });
      };
      let pRo: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        pRo = new ResizeObserver(schedulePResize);
        pRo.observe(wrapper);
        pRo.observe(content);
      }

      cleanups.push(() => {
        if (pagesScrollSaveTimer !== null) {
          clearTimeout(pagesScrollSaveTimer);
          pagesScrollSaveTimer = null;
          if (!isRestoringScrollRef.current && latestPagesScrollSnapshot) {
            patchOneNoteViewMemory(latestPagesScrollSnapshot.wsId, {
              pagesSidebarScrollTop: Math.max(0, Math.round(latestPagesScrollSnapshot.scrollTop)),
            });
          }
        }
        if (pResizeRaf !== null) cancelAnimationFrame(pResizeRaf);
        pRo?.disconnect();
        pRafController.cleanup();
        pLenis.destroy();
        pagesLenisRef.current = null;
      });
    }

    const cancelRestore = restoreOneNoteScrollPositions();

    return () => {
      cancelRestore?.();
      for (const fn of cleanups) fn();
    };
  }, [isOpen, smoothScroll, isMobileViewport, restoreOneNoteScrollPositions]);

  // Restore each page's and workspace's remembered scroll position cleanly (or execute pending search jump smoothly)
  const prevRestoredSectionIdRef = useRef<string | undefined>(selectedSectionId);
  const prevRestoredWorkspaceIdRef = useRef<string | undefined>(workspaceId);
  useLayoutEffect(() => {
    if (!isOpen || !workspaceId || syncedWorkspaceId !== workspaceId) return;
    const sectionOrWsChanged =
      prevRestoredSectionIdRef.current !== selectedSectionId ||
      prevRestoredWorkspaceIdRef.current !== workspaceId;
    prevRestoredSectionIdRef.current = selectedSectionId;
    prevRestoredWorkspaceIdRef.current = workspaceId;

    const pendingJump = pendingSearchJumpRef.current;
    if (pendingJump && (!pendingJump.pageId || pendingJump.pageId === activePageIdRef.current)) {
      pendingSearchJumpRef.current = null;
      scrollAndHighlightSearchTarget(pendingJump.blockId);
      return;
    }
    return restoreOneNoteScrollPositions(sectionOrWsChanged);
  }, [isOpen, workspaceId, syncedWorkspaceId, selectedPageId, selectedSectionId, restoreOneNoteScrollPositions, scrollAndHighlightSearchTarget]);

  // Keep Lenis scroll limits synchronized with dynamic block content growth without cancelling smooth glides
  useEffect(() => {
    const lenis = contentLenisRef.current;
    if (!lenis) return;
    if (canvasGlideCleanupRef.current || lenis.isScrolling === 'smooth') {
      lenis.dimensions.resize();
    } else {
      lenis.resize();
    }
  }, [currentPage?.blocks.length]);

  return (
    <>
      {/* FAINTED ARROW ON THE LEFT (HYPRLAND BACK TRIGGER - omitted in standalone OneNote workspaces and mobile <768px) */}
      {!standalone && (
        <div className="hidden md:block relative group shrink-0 z-50">
          <button
            onClick={() => {
              window.dispatchEvent(new Event('aether-suppress-workspace-header-peek'));
              onCloseBack();
            }}
            aria-label="Return to Primary Workspace"
            className={`h-full w-11 sm:w-12 border-r flex flex-col items-center justify-center gap-3.5 opacity-70 hover:opacity-100 transition-all duration-300 cursor-pointer shadow-2xl backdrop-blur-md group ${
              darkMode
                ? 'bg-slate-900/40 hover:bg-slate-900/80 border-white/15'
                : 'bg-white/50 hover:bg-white/90 border-slate-300/80 shadow-slate-300/40'
            }`}
            style={{ color: activePalette.primary }}
            title="Click to glide back to main workspace (or press Esc)"
          >
            <div
              className="p-1 rounded-full border group-hover:scale-110 transition-transform duration-300 shadow-sm flex items-center justify-center"
              style={{
                backgroundColor: `${activePalette.primary}25`,
                borderColor: `${activePalette.primary}60`,
              }}
            >
              <ChevronLeft className="w-4.5 h-4.5 stroke-[2.5]" />
            </div>
            <span
              className={`[writing-mode:vertical-rl] rotate-180 text-[10px] font-mono tracking-widest uppercase font-bold transition-colors ${
                darkMode ? 'text-slate-400 group-hover:text-white' : 'text-slate-600 group-hover:text-slate-950'
              }`}
            >
              Workspace
            </span>
            <span
              className={`text-[9px] font-mono px-1 py-0.5 rounded border [writing-mode:vertical-rl] rotate-180 opacity-60 group-hover:opacity-100 transition ${
                darkMode ? 'border-white/20 text-slate-400' : 'border-slate-400/30 text-slate-600'
              }`}
            >
              Esc
            </span>
          </button>
        </div>
      )}

      {/* AETHER-NOTE FULLSCREEN SUITE CONTAINER */}
      <div
        className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden relative onenote-main-workspace bg-topo touch-pan-y md:touch-auto"
      >
        {/* COMPACT FLOATING LIQUID-GLASS TOP BAR (< 768px ONLY) */}
        <header
          data-workspace-swipe-header="true"
          className={`md:hidden touch-none shrink-0 mx-2 mt-[calc(0.35rem+env(safe-area-inset-top,0px))] mb-1 rounded-2xl liquid-glass no-lift border z-[150] shadow-lg overflow-hidden ${
            darkMode
              ? 'bg-slate-950/75 border-white/12 text-slate-100'
              : 'bg-white/85 border-slate-200/90 text-slate-900'
          }`}
        >
          {/* Single-row compact 38px Mobile Bar */}
          <div className="h-[38px] px-1.5 flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => {
                  setMobileNavTab('pages');
                  setMobilePagesOpen(true);
                }}
                className={`flex-1 min-w-0 h-7 px-2 rounded-lg border flex items-center gap-1.5 text-left transition active:scale-[0.98] ${
                  darkMode
                    ? 'bg-white/[0.05] border-white/10 active:bg-white/10'
                    : 'bg-white/80 border-slate-200/90 active:bg-slate-100'
                }`}
                aria-label="Open Notebooks and Pages navigator"
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: currentSection?.color || activePalette.primary,
                  }}
                />
                <span
                  className={`text-[12px] font-bold truncate flex-1 ${
                    darkMode ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {currentSection?.title || currentNotebook?.title || 'Notes'}
                </span>
                <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={handleToggleReadMode}
                className={`w-7 h-7 rounded-lg border shrink-0 flex items-center justify-center transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-92 ${
                  isReadMode
                    ? darkMode
                      ? 'text-white'
                      : 'text-slate-950'
                    : darkMode
                    ? 'bg-white/[0.05] border-white/10 text-slate-300'
                    : 'bg-white/80 border-slate-200/90 text-slate-700'
                }`}
                style={
                  isReadMode
                    ? {
                        backgroundColor: `${activePalette.primary}25`,
                        borderColor: `${activePalette.primary}60`,
                        color: darkMode ? '#ffffff' : activePalette.primary,
                        boxShadow: `0 0 12px ${activePalette.primary}30`,
                      }
                    : undefined
                }
                aria-label={isReadMode ? 'Exit Read Mode' : 'Read Mode'}
                aria-pressed={isReadMode}
                title={isReadMode ? 'Exit Read Mode' : 'Read Mode'}
              >
                <Eye
                  className={`w-3 h-3 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isReadMode ? 'scale-110' : 'scale-100'
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={handleToggleSearch}
                disabled={!currentNotebook}
                className={`w-7 h-7 rounded-lg border shrink-0 flex items-center justify-center transition active:scale-95 disabled:opacity-40 ${
                  isSearchOpen
                    ? darkMode
                      ? 'text-white'
                      : 'text-slate-950'
                    : darkMode
                    ? 'bg-white/[0.05] border-white/10 text-slate-300'
                    : 'bg-white/80 border-slate-200/90 text-slate-700'
                }`}
                style={
                  isSearchOpen
                    ? {
                        backgroundColor: `${activePalette.primary}25`,
                        borderColor: `${activePalette.primary}60`,
                        color: darkMode ? '#ffffff' : activePalette.primary,
                      }
                    : undefined
                }
                aria-label="Search sections and pages"
                title="Search sections & pages"
              >
                <Search className="w-3 h-3" />
              </button>
            </div>

            {!standalone && onSelectStudioSurface && (
              <div
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border shrink-0 ${
                  darkMode ? 'bg-white/[0.04] border-white/10' : 'bg-slate-100/80 border-slate-200/80'
                }`}
                role="group"
                aria-label="Workspace mode"
              >
                {(['gemini', 'notebooklm', 'onenote'] as const).map((surf) => {
                  const isCur = surf === 'onenote';
                  return (
                    <button
                      key={surf}
                      type="button"
                      onClick={() => onSelectStudioSurface(surf)}
                      aria-label={surf === 'gemini' ? 'Gemini' : surf === 'notebooklm' ? 'Chat' : 'Notes'}
                      className="p-0.5 rounded-full transition cursor-pointer"
                    >
                      <span
                        className={`block rounded-full transition-all ${
                          isCur ? 'w-3 h-1.5' : 'w-1.5 h-1.5 opacity-40'
                        }`}
                        style={{
                          backgroundColor: isCur
                            ? activePalette.primary
                            : darkMode
                            ? '#cbd5e1'
                            : '#475569',
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </header>

        {/* Desktop Top OneNote App Bar & Section Tabs (>= 768px ONLY) */}
        <div
          data-onenote-section-bar="true"
          className="hidden md:flex mx-3 mt-2.5 mb-0 rounded-2xl liquid-glass no-lift border border-white/10 px-3 py-1.5 flex-row items-center justify-between gap-2.5 shrink-0 min-h-[42px] shadow-xl relative z-[150]"
          style={{ isolation: 'auto' }}
        >
          <div className="flex flex-row items-center gap-2.5 min-w-0 flex-1">
            {/* Desktop Controls Wrapper */}
            <div className="contents min-w-0">

              {/* Custom Webpage-Fitted Liquid Glass Notebook Dropdown Container */}
              <div ref={notebookDropdownRef} className="relative flex-1 min-w-0 md:flex-none md:shrink-0 z-[200]">
                <div className="flex items-center gap-1 min-w-0">
                  <button
                    type="button"
                    onClick={handleToggleNotebookDropdown}
                    className={`w-full md:w-auto flex items-center justify-between md:justify-start gap-1.5 md:gap-2 px-2.5 md:px-3 py-1.5 rounded-lg md:rounded-xl border text-[11px] md:text-xs font-semibold transition select-none liquid-glass-tile cursor-pointer min-w-0 ${
                      isNotebookDropdownOpen
                        ? darkMode
                          ? 'border-white/30 bg-slate-900/70 text-white shadow-md'
                          : 'border-slate-300 bg-white/90 text-slate-900 shadow-md'
                        : darkMode
                        ? 'bg-slate-900/20 border-white/10 text-slate-200 hover:border-white/25 hover:bg-slate-900/40'
                        : 'bg-white/40 border-slate-200/80 text-slate-800 hover:border-slate-300 hover:bg-white/70 shadow-sm'
                    }`}
                    style={
                      isNotebookDropdownOpen
                        ? {
                            borderColor: `${activePalette.primary}60`,
                            boxShadow: `0 0 14px ${activePalette.primary}25`,
                          }
                        : undefined
                    }
                  >
                    <Book
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: activePalette.primary }}
                    />
                    <span className="truncate md:max-w-[200px] font-bold flex-1 md:flex-none text-left">
                      {currentNotebook?.title || 'Select Notebook'}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-200 text-slate-400 shrink-0 ${
                        isNotebookDropdownOpen ? 'rotate-180' : ''
                      }`}
                      style={{
                        color: isNotebookDropdownOpen ? activePalette.primary : undefined,
                      }}
                    />
                  </button>
                </div>

              {/* Floating Liquid Glass Notebook Dropdown Popover with Smooth Blur-In & Blur-Out */}
              <AnimatePresence>
                {isNotebookDropdownOpen && (
                  <motion.div
                    data-lenis-prevent
                    onClick={(e) => e.stopPropagation()}
                    initial={{ opacity: 0, filter: 'blur(12px)', scale: 0.94, y: -8 }}
                    animate={{ opacity: 1, filter: 'blur(0px)', scale: 1, y: 0 }}
                    exit={{ opacity: 0, filter: 'blur(10px)', scale: 0.95, y: -6 }}
                    transition={{
                      duration: Math.max(0.14, blurTimings.eclipseInSec * 0.68),
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className={`absolute top-full left-0 mt-2 w-[calc(100vw-2rem)] max-w-[320px] md:w-auto md:min-w-[292px] md:max-w-sm rounded-2xl border p-2 z-[300] select-none backdrop-blur-2xl overflow-hidden ${
                      darkMode
                        ? 'bg-[#0b101d]/88 text-slate-100'
                        : 'bg-white/90 text-slate-900'
                    }`}
                    style={{
                      transformOrigin: 'top left',
                      borderColor: `${activePalette.primary}45`,
                      boxShadow: darkMode
                        ? `0 24px 56px -14px rgba(0, 0, 0, 0.85), 0 0 28px -8px ${activePalette.primary}36, inset 0 1px 0 rgba(255, 255, 255, 0.16)`
                        : `0 22px 48px -14px rgba(15, 23, 42, 0.22), 0 0 24px -8px ${activePalette.primary}26, inset 0 1px 0 rgba(255, 255, 255, 0.95)`,
                    }}
                  >
                    {/* Liquid Glass Specular Rim & Ambient Sheen */}
                    <div
                      className="pointer-events-none absolute inset-x-5 top-0 h-px opacity-80"
                      style={{
                        background: `linear-gradient(90deg, transparent, rgba(255,255,255,0.45), ${activePalette.primary}66, transparent)`,
                      }}
                    />
                    <div
                      className="pointer-events-none absolute -top-10 -right-10 w-28 h-28 rounded-full blur-2xl opacity-25"
                      style={{ background: activePalette.primary }}
                    />

                    <div
                      className={`relative px-2.5 pt-1 pb-2 border-b mb-1.5 flex items-center justify-between text-[10px] font-mono ${
                        darkMode ? 'border-white/10 text-slate-300' : 'border-slate-200/80 text-slate-600'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 uppercase tracking-[0.12em] font-bold">
                        <Book className="w-3 h-3 shrink-0" style={{ color: activePalette.primary }} />
                        <span>Notebooks</span>
                      </span>
                      <span
                        className="px-1.5 py-0.5 rounded-md text-[8.5px] font-bold border"
                        style={{
                          backgroundColor: `${activePalette.primary}1c`,
                          borderColor: `${activePalette.primary}45`,
                          color: activePalette.primary,
                        }}
                      >
                        {notebooks.length} total
                      </span>
                    </div>

                    <Reorder.Group
                      axis="y"
                      values={notebooks}
                      onReorder={commitNotebooksImmediate}
                      layoutScroll
                      data-onenote-reorder-group="true"
                      data-reordering={activeNavReorderGroup === 'notebooks' ? 'true' : undefined}
                      className="relative space-y-1 max-h-64 overflow-y-auto custom-scrollbar pr-0.5"
                    >
                      {notebooks.map((nb) => {
                        const isSelected = nb.id === selectedNotebookId;
                        const isEditing = editingNotebookId === nb.id;

                        return (
                          <Reorder.Item
                            key={nb.id}
                            value={nb}
                            layout="position"
                            dragElastic={0.08}
                            dragTransition={{ bounceStiffness: 290, bounceDamping: 28 }}
                            transition={{
                              layout: { type: 'spring', stiffness: 320, damping: 30, mass: 0.82 },
                            }}
                            onDragStart={() => setActiveNavReorderGroup('notebooks')}
                            onDragEnd={() =>
                              setActiveNavReorderGroup((cur) => (cur === 'notebooks' ? null : cur))
                            }
                            whileDrag={{
                              scale: 1.02,
                              zIndex: 60,
                              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
                            }}
                            className={`w-full px-2.5 py-2 rounded-xl transition-colors duration-150 flex items-center justify-between gap-2.5 text-xs select-none border group/nbitem cursor-grab active:cursor-grabbing ${
                              isSelected
                                ? darkMode
                                  ? 'text-white font-bold'
                                  : 'text-slate-950 font-bold'
                                : darkMode
                                ? 'border-transparent text-slate-300 hover:bg-white/[0.07] hover:text-white'
                                : 'border-transparent text-slate-700 hover:bg-slate-900/[0.05] hover:text-slate-950'
                            }`}
                            style={
                              isSelected
                                ? {
                                    backgroundColor: `${activePalette.primary}20`,
                                    borderColor: `${activePalette.primary}55`,
                                    color: darkMode ? '#ffffff' : '#0f172a',
                                    boxShadow: darkMode
                                      ? `inset 0 1px 0 rgba(255,255,255,0.12), 0 0 14px -4px ${activePalette.primary}34`
                                      : `inset 0 1px 0 rgba(255,255,255,0.85)`,
                                  }
                                : undefined
                            }
                          >
                            {isEditing ? (
                              <input
                                autoFocus
                                type="text"
                                value={editingNotebookTitle}
                                onChange={(e) => setEditingNotebookTitle(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveRenameNotebook(nb.id);
                                  if (e.key === 'Escape') setEditingNotebookId(null);
                                }}
                                onBlur={() => handleSaveRenameNotebook(nb.id)}
                                onClick={(e) => e.stopPropagation()}
                                onPointerDown={(e) => e.stopPropagation()}
                                className={`w-full px-2 py-1 text-xs font-semibold rounded-lg border focus:outline-none ${
                                  darkMode ? 'bg-white/10 text-white' : 'bg-white text-slate-900'
                                }`}
                                style={{ borderColor: activePalette.primary }}
                              />
                            ) : (
                              <div
                                onClick={() => handleSelectNotebook(nb)}
                                className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
                              >
                                <span
                                  className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border ${
                                    darkMode
                                      ? 'bg-white/[0.05] border-white/10'
                                      : 'bg-slate-100/90 border-slate-200/80'
                                  }`}
                                  style={
                                    isSelected
                                      ? {
                                          backgroundColor: `${activePalette.primary}26`,
                                          borderColor: `${activePalette.primary}5c`,
                                          color: activePalette.primary,
                                        }
                                      : undefined
                                  }
                                >
                                  <Book
                                    className="w-3.5 h-3.5 shrink-0"
                                    style={{ color: isSelected ? activePalette.primary : undefined }}
                                  />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-semibold">{nb.title}</p>
                                  <span
                                    className={`text-[10px] font-mono block ${
                                      darkMode ? 'text-slate-400' : 'text-slate-500'
                                    }`}
                                  >
                                    {nb.sections.length} {nb.sections.length === 1 ? 'section' : 'sections'}
                                  </span>
                                </div>
                              </div>
                            )}

                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                              onPointerDown={(e) => e.stopPropagation()}
                            >
                              {!isEditing && (
                                <button
                                  type="button"
                                  onClick={() => handleStartRenameNotebook(nb.id, nb.title)}
                                  className={`p-1 rounded-lg opacity-80 md:opacity-0 md:group-hover/nbitem:opacity-100 transition cursor-pointer ${
                                    darkMode
                                      ? 'hover:bg-white/10 text-slate-400 hover:text-white'
                                      : 'hover:bg-slate-900/10 text-slate-500 hover:text-slate-900'
                                  }`}
                                  title="Rename notebook"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                              {!isEditing && (
                                <button
                                  type="button"
                                  onClick={() => setNotebookToDelete(nb)}
                                  className="p-1 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 opacity-80 md:opacity-0 md:group-hover/nbitem:opacity-100 transition cursor-pointer"
                                  title={`Delete notebook "${nb.title}"`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                              {isSelected && (
                                <Check
                                  className="w-3.5 h-3.5 shrink-0 stroke-[2.6]"
                                  style={{ color: activePalette.primary }}
                                />
                              )}
                            </div>
                          </Reorder.Item>
                        );
                      })}
                    </Reorder.Group>

                    {/* Create New Notebook Action */}
                    <div
                      className={`relative mt-2 pt-2 border-t ${
                        darkMode ? 'border-white/10' : 'border-slate-200/80'
                      }`}
                    >
                      <motion.button
                        whileHover={{ scale: 1.015 }}
                        whileTap={{ scale: 0.98 }}
                        type="button"
                        onClick={handleAddNotebook}
                        className={`w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          darkMode
                            ? 'bg-white/[0.06] hover:bg-white/[0.12] border-white/12 text-white'
                            : 'bg-slate-100/90 hover:bg-slate-200/80 border-slate-200 text-slate-900'
                        }`}
                      >
                        <Plus
                          className="w-3.5 h-3.5"
                          style={{ color: activePalette.id === 'black-night' ? '#f1f5f9' : activePalette.primary }}
                        />
                        <span>Create Notebook</span>
                      </motion.button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              </div>

              {/* Icon-only Read Mode Toggle — next to Notebook toggle on Section Bar */}
              <motion.button
                type="button"
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.92 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                onClick={handleToggleReadMode}
                className={`p-[7px] rounded-lg md:rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] select-none liquid-glass-tile cursor-pointer shrink-0 flex items-center justify-center ${
                  isReadMode
                    ? darkMode
                      ? 'text-white shadow-md'
                      : 'text-slate-900 shadow-md'
                    : darkMode
                    ? 'bg-slate-900/20 border-white/10 text-slate-300 hover:text-white hover:border-white/25 hover:bg-slate-900/40'
                    : 'bg-white/40 border-slate-200/80 text-slate-700 hover:text-slate-950 hover:border-slate-300 hover:bg-white/70 shadow-sm'
                }`}
                style={
                  isReadMode
                    ? {
                        backgroundColor: `${activePalette.primary}22`,
                        borderColor: `${activePalette.primary}65`,
                        color: darkMode ? '#ffffff' : activePalette.primary,
                        boxShadow: `0 0 14px ${activePalette.primary}30`,
                      }
                    : undefined
                }
                aria-label={isReadMode ? 'Exit Read Mode' : 'Read Mode'}
                aria-pressed={isReadMode}
                title={isReadMode ? 'Exit Read Mode' : 'Read Mode'}
              >
                <Eye
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isReadMode ? 'scale-110' : 'scale-100'
                  }`}
                  style={isReadMode ? { color: activePalette.primary } : undefined}
                />
              </motion.button>
            </div>

            <div className="hidden md:block h-4 w-px bg-white/10 shrink-0" />

            {/* Aether-Note Color-Coded Section Tabs (Full-width horizontal strip on mobile, inline on desktop) */}
            <div className="relative flex-1 min-w-0 overflow-hidden rounded-xl">
              {sectionsBarBlurFx !== null && (
                <div
                  key={`sections-blur-veil-${sectionsBarBlurFx}`}
                  className="onenote-sidebar-blur-veil rounded-xl"
                  aria-hidden="true"
                  onAnimationEnd={() => {
                    const activeKey = sectionsBarBlurFx;
                    setSectionsBarBlurFx((cur) => (cur === activeKey ? null : cur));
                  }}
                />
              )}
              <motion.div
                ref={sectionTabsRef}
                layoutScroll
                data-lenis-prevent
                data-lenis-prevent-wheel
                className="flex items-center gap-1 md:gap-1.5 overflow-x-auto no-scrollbar min-w-0 w-full py-0.5 md:py-1"
              >
                <div
                  key={currentNotebook?.id || 'no-notebook'}
                  className={`flex items-center gap-1 md:gap-1.5 min-w-0 shrink-0 ${
                    lastTransition === 'notebook' ? 'onenote-sidebar-blur-load' : ''
                  }`}
                >
                  <Reorder.Group
                    axis="x"
                    values={currentNotebook?.sections || []}
                    onReorder={handleReorderSections}
                    layoutScroll
                    data-onenote-reorder-group="true"
                    data-reordering={activeNavReorderGroup === 'sections' ? 'true' : undefined}
                    className="flex items-center gap-1 md:gap-1.5 min-w-0 shrink-0"
                  >
                {currentNotebook?.sections.map((section) => {
                  const isSelected = (pendingNavHighlight?.sectionId ?? selectedSectionId) === section.id;
                  const isEditing = editingSectionId === section.id;

                  return (
                    <Reorder.Item
                      key={section.id}
                      value={section}
                      layout="position"
                      dragListener={!isReadMode}
                      dragElastic={0.08}
                      dragTransition={{ bounceStiffness: 290, bounceDamping: 28 }}
                      transition={{
                        layout: { type: 'spring', stiffness: 320, damping: 30, mass: 0.82 },
                      }}
                      onDragStart={() => setActiveNavReorderGroup('sections')}
                      onDragEnd={() =>
                        setActiveNavReorderGroup((cur) => (cur === 'sections' ? null : cur))
                      }
                      whileDrag={{
                        scale: 1.03,
                        zIndex: 60,
                        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
                      }}
                      className={`relative group/sectab flex items-center shrink-0 select-none ${
                        isReadMode ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectSection(section)}
                        className={`px-2.5 md:px-3 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition-[background-color,border-color,box-shadow,color] duration-150 ease-out flex items-center gap-1.5 md:gap-2 whitespace-nowrap select-none liquid-glass-tile onenote-section-tile ${
                          isReadMode ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
                        } ${
                            isSelected
                              ? darkMode
                                ? 'text-slate-100 shadow-md border'
                                : 'text-slate-900 shadow-sm border'
                              : darkMode
                              ? 'text-slate-400 hover:text-white hover:bg-slate-900/40 border border-transparent'
                              : 'text-slate-600 hover:text-slate-950 hover:bg-white/60 border border-transparent'
                          }`}
                          style={
                            {
                              '--palette-primary': section.color || activePalette.primary,
                              '--palette-accent': section.color || activePalette.primary,
                              '--button-glow-start': section.color || activePalette.primary,
                              '--button-glow-end': section.color || activePalette.primary,
                              ...(isSelected
                                ? {
                                    backgroundColor: darkMode
                                      ? `${section.color || activePalette.primary}24`
                                      : `${section.color || activePalette.primary}18`,
                                    borderColor: section.color || activePalette.primary,
                                    boxShadow: `0 0 14px ${section.color || activePalette.primary}38`,
                                  }
                                : {}),
                            } as React.CSSProperties
                          }
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0 shadow-xs pointer-events-none"
                            style={{ backgroundColor: section.color }}
                          />
                          {!isReadMode && isEditing ? (
                            <input
                              autoFocus
                              type="text"
                              value={editingSectionTitle}
                              onChange={(e) => setEditingSectionTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveRenameSection(section.id);
                                if (e.key === 'Escape') setEditingSectionId(null);
                              }}
                              onBlur={() => handleSaveRenameSection(section.id)}
                              onClick={(e) => e.stopPropagation()}
                              onPointerDown={(e) => e.stopPropagation()}
                              className="text-xs font-semibold bg-transparent border-b border-amber-400 focus:outline-none max-w-[120px]"
                            />
                          ) : (
                            <span
                              onDoubleClick={
                                isReadMode
                                  ? undefined
                                  : (e) => {
                                      e.stopPropagation();
                                      handleStartRenameSection(section.id, section.title);
                                    }
                              }
                              title={isReadMode ? undefined : 'Double-click to rename section'}
                            >
                              {section.title}
                            </span>
                          )}

                          {!isReadMode && !isEditing && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStartRenameSection(section.id, section.title);
                              }}
                              onPointerDown={(e) => e.stopPropagation()}
                              className={`${
                                isSelected ? 'inline-flex opacity-80' : 'hidden'
                              } md:inline-flex md:opacity-0 md:group-hover/sectab:opacity-100 p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer`}
                              title="Rename section"
                            >
                              <Pencil className="w-2.5 h-2.5" />
                            </span>
                          )}

                          {!isReadMode && (currentNotebook?.sections?.length || 0) > 1 && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSectionToDelete(section);
                              }}
                              onPointerDown={(e) => e.stopPropagation()}
                              className={`${
                                isSelected ? 'inline-flex opacity-80' : 'hidden'
                              } md:inline-flex md:opacity-0 md:group-hover/sectab:opacity-100 p-0.5 ml-0.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition cursor-pointer`}
                              title={`Delete section "${section.title}"`}
                            >
                              <X className="w-3 h-3" />
                            </span>
                          )}
                        </button>
                      </Reorder.Item>
                    );
                  })}
                  </Reorder.Group>
                </div>

                <div
                  className="onenote-rm-slot-x"
                  data-collapsed={isReadMode ? 'true' : 'false'}
                  aria-hidden={isReadMode}
                >
                  <div className="onenote-rm-slot-inner">
                    <button
                      type="button"
                      onClick={handleAddSection}
                      tabIndex={isReadMode ? -1 : undefined}
                      className={`adaptive-icon-btn px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border cursor-pointer ${
                        darkMode ? 'text-slate-200 hover:text-white hover:bg-white/10 border-white/15' : 'text-slate-700 hover:text-slate-950 hover:bg-white/80 border-slate-300'
                      }`}
                      title="Add new section tab"
                      aria-label="Add new section"
                    >
                      <Plus className="w-3 h-3 md:w-3.5 md:h-3.5 shrink-0" style={{ color: activePalette.id === 'black-night' ? '#f1f5f9' : activePalette.primary }} />
                      <span className="text-[11px] font-bold mobile-hide-icon-text">Section</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>

          {/* Quick Actions (Desktop >= 768px) */}
          {!standalone && (
            <div className="hidden md:flex items-center gap-2 shrink-0">
              <button
                onClick={onCloseBack}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition flex items-center gap-1 ${
                  darkMode
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30 hover:bg-amber-500/30'
                    : 'bg-amber-500/15 text-amber-900 border-amber-500/40 hover:bg-amber-500/25 shadow-sm'
                }`}
              >
                <span>Back to Workspace</span>
              </button>
            </div>
          )}
        </div>

        {/* 2-Column Body: Pages Navigation (Page Tile) + Rich Block Canvas (Main Body Tile) */}
        <div ref={twoColBodyRef} className="flex-1 min-h-0 flex overflow-hidden relative z-10 pt-0">
          {/* UNIFIED PORTALED MOBILE NAVIGATOR DRAWER: NOTEBOOKS + SECTIONS + PAGES (< 768px ONLY) */}
          {typeof document !== 'undefined' &&
            createPortal(
              <AnimatePresence>
                {mobilePagesOpen && (
                  <div className="fixed inset-0 z-[235] md:hidden flex">
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      onClick={() => setMobilePagesOpen(false)}
                      className="fixed inset-0 bg-black/65 backdrop-blur-sm"
                    />
                    <motion.div
                      initial={{ x: '-100%' }}
                      animate={{ x: 0 }}
                      exit={{ x: '-100%' }}
                      transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                      className={`relative z-10 w-[86vw] max-w-[340px] h-full flex flex-col border-r shadow-2xl ${
                        darkMode
                          ? 'bg-slate-950/98 border-white/15 text-slate-200'
                          : 'bg-white/98 border-slate-200 text-slate-800'
                      }`}
                      style={{
                        paddingTop: 'env(safe-area-inset-top, 0px)',
                        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
                      }}
                    >
                      {/* Drawer Header */}
                      <div
                        className={`px-3.5 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${
                          darkMode ? 'border-white/10' : 'border-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setMobileNavTab((prev) => (prev === 'notebooks' ? 'pages' : 'notebooks'))
                          }
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          title="Switch between Notebooks and Pages"
                        >
                          <Book className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />
                          <div className="min-w-0 flex-1">
                            <span className="text-sm font-bold truncate block">
                              {currentNotebook?.title || 'Notebooks'}
                            </span>
                            <span className="text-[10px] font-mono opacity-60 truncate block">
                              {currentSection?.title || 'Section'} · {currentPage?.title || 'Page'}
                            </span>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMobilePagesOpen(false)}
                          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition active:scale-95 ${
                            darkMode
                              ? 'border-white/10 bg-white/5 text-slate-300'
                              : 'border-slate-200 bg-slate-100 text-slate-600'
                          }`}
                          aria-label="Close Navigator Drawer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Segmented Switcher: Pages & Sections | Notebooks */}
                      <div className="px-3 pt-2.5 pb-2 shrink-0">
                        <div
                          className={`grid grid-cols-2 p-1 rounded-xl border ${
                            darkMode
                              ? 'bg-white/[0.04] border-white/10'
                              : 'bg-slate-100 border-slate-200'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setMobileNavTab('pages')}
                            className={`h-8 rounded-lg text-xs font-bold transition ${
                              mobileNavTab === 'pages'
                                ? darkMode
                                  ? 'bg-slate-800 text-white shadow-sm'
                                  : 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-400'
                            }`}
                          >
                            Sections & Pages ({currentSection?.pages.length || 0})
                          </button>
                          <button
                            type="button"
                            onClick={() => setMobileNavTab('notebooks')}
                            className={`h-8 rounded-lg text-xs font-bold transition ${
                              mobileNavTab === 'notebooks'
                                ? darkMode
                                  ? 'bg-slate-800 text-white shadow-sm'
                                  : 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-400'
                            }`}
                          >
                            Notebooks ({notebooks.length})
                          </button>
                        </div>
                      </div>

                      {mobileNavTab === 'pages' ? (
                        <>
                          {/* Section Switcher Pills inside Drawer */}
                          {currentNotebook && (
                            <div className="px-3 pb-2 shrink-0">
                              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                                {(currentNotebook.sections || []).map((section) => {
                                  const active = section.id === (pendingNavHighlight?.sectionId ?? selectedSectionId);
                                  return (
                                    <button
                                      key={section.id}
                                      type="button"
                                      onClick={() => handleSelectSection(section)}
                                      className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap transition ${
                                        active
                                          ? darkMode
                                            ? 'text-white font-bold shadow-xs'
                                            : 'text-slate-950 font-bold shadow-xs'
                                          : darkMode
                                          ? 'bg-white/[0.03] border-white/10 text-slate-400'
                                          : 'bg-slate-100/80 border-slate-200 text-slate-600'
                                      }`}
                                      style={
                                        active
                                          ? {
                                              backgroundColor: `${section.color || activePalette.primary}26`,
                                              borderColor: `${section.color || activePalette.primary}75`,
                                            }
                                          : undefined
                                      }
                                    >
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ backgroundColor: section.color || activePalette.primary }}
                                      />
                                      <span className="max-w-[120px] truncate">{section.title}</span>
                                    </button>
                                  );
                                })}
                                {!isReadMode && (
                                  <button
                                    type="button"
                                    onClick={handleAddSection}
                                    className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition active:scale-95 ${
                                      darkMode
                                        ? 'bg-white/[0.04] border-white/12 text-slate-300'
                                        : 'bg-slate-100 border-slate-200 text-slate-700'
                                    }`}
                                    aria-label="Add new section"
                                    title="Add new section"
                                  >
                                    <Plus className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Active Section Info + Rename/Delete + New Page */}
                          <div className="px-3 pb-2.5 space-y-2 shrink-0">
                            {currentSection && (
                              <div
                                className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 ${
                                  darkMode
                                    ? 'bg-white/[0.03] border-white/10'
                                    : 'bg-slate-50 border-slate-200/80'
                                }`}
                              >
                                {editingSectionId === currentSection.id ? (
                                  <input
                                    autoFocus
                                    type="text"
                                    value={editingSectionTitle}
                                    onChange={(e) => setEditingSectionTitle(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') handleSaveRenameSection(currentSection.id);
                                      if (e.key === 'Escape') setEditingSectionId(null);
                                    }}
                                    onBlur={() => handleSaveRenameSection(currentSection.id)}
                                    className="flex-1 min-w-0 bg-transparent border-b border-amber-400 text-[15px] font-bold focus:outline-none"
                                  />
                                ) : (
                                  <div className="flex items-center gap-2 min-w-0 flex-1">
                                    <span
                                      className="w-2.5 h-2.5 rounded-full shrink-0"
                                      style={{ backgroundColor: currentSection.color || activePalette.primary }}
                                    />
                                    <span className="text-xs font-bold truncate">{currentSection.title}</span>
                                  </div>
                                )}
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleStartRenameSection(currentSection.id, currentSection.title)}
                                    className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                                      darkMode ? 'text-slate-400 active:bg-white/10' : 'text-slate-500 active:bg-slate-200'
                                    }`}
                                    aria-label="Rename section"
                                    title="Rename section"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  {(currentNotebook?.sections?.length || 0) > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => setSectionToDelete(currentSection)}
                                      className="w-7 h-7 rounded-lg flex items-center justify-center text-rose-400 active:bg-rose-500/20"
                                      aria-label="Delete section"
                                      title="Delete section"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}

                            {!isReadMode && (
                              <button
                                type="button"
                                onClick={() => {
                                  handleAddPage();
                                  setMobilePagesOpen(false);
                                }}
                                disabled={!currentNotebook || !currentSection}
                                className="w-full h-10 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition active:scale-[0.98] disabled:opacity-40"
                                style={{
                                  backgroundColor: `${activePalette.primary}22`,
                                  borderColor: `${activePalette.primary}50`,
                                  color: darkMode ? '#ffffff' : activePalette.primary,
                                }}
                              >
                                <Plus className="w-4 h-4" />
                                <span>New Page</span>
                              </button>
                            )}
                          </div>

                          {/* Scrollable Pages List */}
                          <div className="relative flex-1 overflow-y-auto px-3 pb-4 custom-scrollbar">
                            {pagesSidebarBlurFx && (
                              <div
                                key={`mobile-pages-blur-veil-${pagesSidebarBlurFx.key}`}
                                className="onenote-sidebar-blur-veil"
                                aria-hidden="true"
                              />
                            )}
                            <motion.div
                              initial={false}
                              animate={
                                (lastTransition === 'section' || lastTransition === 'notebook') &&
                                canvasPhase === 'out'
                                  ? { opacity: 0, y: -4, scale: 0.985 }
                                  : (lastTransition === 'section' || lastTransition === 'notebook') &&
                                    canvasPhase === 'hold'
                                  ? { opacity: 0, y: 5, scale: 0.985 }
                                  : (lastTransition === 'section' || lastTransition === 'notebook') &&
                                    canvasPhase === 'in'
                                  ? { opacity: 1, y: 0, scale: 1 }
                                  : { opacity: 1, y: 0, scale: 1 }
                              }
                              transition={
                                canvasPhase === 'hold' ||
                                canvasPhase === 'idle' ||
                                !(lastTransition === 'section' || lastTransition === 'notebook')
                                  ? { duration: 0 }
                                  : canvasPhase === 'out'
                                  ? {
                                      duration:
                                        lastTransition === 'notebook'
                                          ? noteSwitchTimings.notebookOutSec
                                          : noteSwitchTimings.sectionOutSec,
                                      ease: [0.32, 0, 0.24, 1],
                                    }
                                  : {
                                      duration:
                                        lastTransition === 'notebook'
                                          ? noteSwitchTimings.notebookInSec
                                          : noteSwitchTimings.sectionInSec,
                                      ease: [0.22, 1, 0.36, 1],
                                    }
                              }
                              style={{
                                willChange:
                                  (lastTransition === 'section' || lastTransition === 'notebook') &&
                                  canvasPhase !== 'idle'
                                    ? 'opacity, transform'
                                    : 'auto',
                              }}
                            >
                              <div
                                key={`${selectedNotebookId}-${selectedSectionId}`}
                                className={`space-y-1.5 ${
                                  canvasPhase === 'idle' &&
                                  (lastTransition === 'section' ||
                                    lastTransition === 'notebook' ||
                                    pagesSidebarBlurFx?.kind === 'section' ||
                                    pagesSidebarBlurFx?.kind === 'notebook')
                                    ? 'onenote-sidebar-blur-load'
                                    : ''
                                }`}
                              >
                                {currentSection?.pages.map((page) => (
                                  <PageListItem
                                    key={page.id}
                                    page={page}
                                    isSelected={(pendingNavHighlight?.pageId ?? selectedPageId) === page.id}
                                    darkMode={darkMode}
                                    accentColor={currentSection?.color || activePalette.primary}
                                    onSelect={(id) => {
                                      handleSelectPage(id);
                                      setMobilePagesOpen(false);
                                    }}
                                    onDelete={isReadMode ? undefined : (p) => setPageToDelete(p)}
                                    onRename={isReadMode ? undefined : handleRenamePage}
                                  />
                                ))}
                              </div>
                            </motion.div>
                          </div>
                        </>
                      ) : (
                        <>
                          {/* New Notebook CTA */}
                          <div className="px-3 pb-2.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                handleAddNotebook();
                                setMobileNavTab('pages');
                              }}
                              className="w-full h-10 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition active:scale-[0.98]"
                              style={{
                                backgroundColor: `${activePalette.primary}22`,
                                borderColor: `${activePalette.primary}50`,
                                color: darkMode ? '#ffffff' : activePalette.primary,
                              }}
                            >
                              <FolderPlus className="w-4 h-4" />
                              <span>New Notebook</span>
                            </button>
                          </div>

                          {/* Scrollable Notebooks List */}
                          <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-2 custom-scrollbar">
                            {notebooks.map((nb) => {
                              const isSelected = nb.id === selectedNotebookId;
                              const isEditing = editingNotebookId === nb.id;
                              return (
                                <div
                                  key={nb.id}
                                  className={`p-3 rounded-xl border transition flex items-center gap-2.5 ${
                                    isSelected
                                      ? darkMode
                                        ? 'bg-white/10 border-white/20 text-white'
                                        : 'bg-slate-100 border-slate-300 text-slate-950'
                                      : darkMode
                                      ? 'bg-white/[0.03] border-white/8 text-slate-300'
                                      : 'bg-white border-slate-200 text-slate-700'
                                  }`}
                                  style={
                                    isSelected
                                      ? {
                                          backgroundColor: `${activePalette.primary}1c`,
                                          borderColor: `${activePalette.primary}60`,
                                        }
                                      : undefined
                                  }
                                >
                                  {isEditing ? (
                                    <input
                                      autoFocus
                                      type="text"
                                      value={editingNotebookTitle}
                                      onChange={(e) => setEditingNotebookTitle(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSaveRenameNotebook(nb.id);
                                        if (e.key === 'Escape') setEditingNotebookId(null);
                                      }}
                                      onBlur={() => handleSaveRenameNotebook(nb.id)}
                                      className="flex-1 min-w-0 px-2 py-1 text-[15px] font-semibold rounded bg-white/10 border border-amber-400 focus:outline-none"
                                    />
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleSelectNotebook(nb);
                                        setMobileNavTab('pages');
                                      }}
                                      className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
                                    >
                                      <Book
                                        className="w-4 h-4 shrink-0"
                                        style={{ color: isSelected ? activePalette.primary : undefined }}
                                      />
                                      <div className="min-w-0 flex-1">
                                        <p className="text-xs font-bold truncate">{nb.title}</p>
                                        <p className="text-[10px] font-mono opacity-65">
                                          {nb.sections.length} {nb.sections.length === 1 ? 'section' : 'sections'}
                                        </p>
                                      </div>
                                    </button>
                                  )}

                                  {!isEditing && (
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleStartRenameNotebook(nb.id, nb.title)}
                                        className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                                          darkMode ? 'text-slate-400 active:bg-white/10' : 'text-slate-500 active:bg-slate-200'
                                        }`}
                                        aria-label={`Rename ${nb.title}`}
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      {notebooks.length > 1 && (
                                        <button
                                          type="button"
                                          onClick={() => setNotebookToDelete(nb)}
                                          className="w-8 h-8 rounded-lg flex items-center justify-center text-rose-400 active:bg-rose-500/20"
                                          aria-label={`Delete ${nb.title}`}
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>,
              document.body
            )}

          {/* Interactive Liquid Glass Pages Sidebar Tile (Aether-Notebook Smooth Spring Motion + Dual Crossfade) */}
          <motion.div
            initial={false}
            animate={{
              width: isPagesSidebarCollapsed ? 56 : 272,
            }}
            transition={{
              type: 'spring',
              stiffness: 460,
              damping: 34,
              mass: 0.65,
            }}
            style={{ willChange: 'width' }}
            onAnimationStart={() => {
              twoColBodyRef.current?.setAttribute('data-deck-resizing', 'true');
            }}
            onAnimationComplete={() => {
              twoColBodyRef.current?.removeAttribute('data-deck-resizing');
              const inner = contentInnerRef.current;
              if (inner) {
                const tas = Array.from(inner.querySelectorAll<HTMLTextAreaElement>('textarea'));
                if (tas.length > 0) runBatchedTextareaPass(tas);
              }
              contentLenisRef.current?.dimensions.resize();
              window.dispatchEvent(new CustomEvent('aether-onenote-layout-change'));
            }}
            className={`hidden md:flex relative shrink-0 liquid-glass rounded-2xl border shadow-xl flex-col overflow-hidden z-20 ml-2.5 sm:ml-3 md:mt-2.5 mb-2.5 sm:mb-3 ${
              darkMode
                ? 'border-white/15 bg-slate-900/60 shadow-black/50 text-slate-200'
                : 'border-slate-300/80 bg-white/85 shadow-slate-300/50 text-slate-800'
            }`}
          >
            {/* Minimized Compact Interactive Rail with Indexed Page Bubbles (Animated Crossfade) */}
            <motion.div
              initial={false}
              animate={{
                opacity: isPagesSidebarCollapsed ? 1 : 0,
                pointerEvents: isPagesSidebarCollapsed ? 'auto' : 'none',
              }}
              transition={{ duration: 0.16 }}
              className="absolute inset-0 w-[56px] flex flex-col items-center justify-between py-3 px-1 select-none"
            >
                {/* Top Action: Expand Button, Add Page & Search */}
                <div className="flex flex-col items-center shrink-0">
                  <LiquidGlassTooltip
                    title="Expand Pages Sidebar"
                    meta={`${currentSection?.pages.length || 0} pgs`}
                    darkMode={darkMode}
                    accentColor={currentSection?.color || activePalette.primary}
                    side="right"
                    disabled={!isPagesSidebarCollapsed}
                  >
                    <button
                      type="button"
                      onClick={() => setIsPagesSidebarCollapsed(false)}
                      className="p-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 transition shadow-sm hover:scale-105 cursor-pointer"
                      aria-label="Expand Pages Sidebar"
                    >
                      <PanelLeftOpen className="w-4 h-4" />
                    </button>
                  </LiquidGlassTooltip>

                  <div
                    className="onenote-rm-slot-y mt-1.5"
                    data-collapsed={isReadMode ? 'true' : 'false'}
                    aria-hidden={isReadMode}
                  >
                    <div className="onenote-rm-slot-inner">
                      <LiquidGlassTooltip
                        title="New Page"
                        darkMode={darkMode}
                        accentColor={currentSection?.color || activePalette.primary}
                        side="right"
                        disabled={!isPagesSidebarCollapsed || isReadMode}
                      >
                        <button
                          type="button"
                          onClick={handleAddPage}
                          tabIndex={isReadMode ? -1 : undefined}
                          className="p-1.5 rounded-lg border border-white/10 hover:border-amber-500/40 text-slate-400 hover:text-amber-300 hover:bg-white/5 transition cursor-pointer"
                          aria-label="Add new page"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </LiquidGlassTooltip>
                    </div>
                  </div>

                  <LiquidGlassTooltip
                    title="Search Notes"
                    meta="Ctrl+F"
                    darkMode={darkMode}
                    accentColor={activePalette.primary}
                    isActive={isSearchOpen}
                    side="right"
                    disabled={!isPagesSidebarCollapsed}
                    className="relative inline-flex items-center justify-center shrink-0 mt-1.5"
                  >
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.07 }}
                      whileTap={{ scale: 0.93 }}
                      onClick={handleToggleSearch}
                      className={`p-1.5 rounded-lg border transition cursor-pointer ${
                        isSearchOpen
                          ? darkMode
                            ? 'text-white shadow-sm'
                            : 'text-slate-950 shadow-sm'
                          : darkMode
                          ? 'border-white/10 hover:border-amber-500/40 text-slate-400 hover:text-amber-300 hover:bg-white/5'
                          : 'border-slate-300/70 hover:border-amber-500/50 text-slate-600 hover:text-slate-950 hover:bg-slate-100'
                      }`}
                      style={
                        isSearchOpen
                          ? {
                              backgroundColor: `${activePalette.primary}28`,
                              borderColor: `${activePalette.primary}70`,
                              color: darkMode ? '#ffffff' : activePalette.primary,
                              boxShadow: `0 0 12px ${activePalette.primary}38`,
                            }
                          : undefined
                      }
                      aria-label="Search across sections and pages"
                    >
                      <Search className="w-3.5 h-3.5" />
                    </motion.button>
                  </LiquidGlassTooltip>
                </div>

                {/* Subtle Divider */}
                <div className="w-6 h-px bg-white/10 my-2 shrink-0" />

                {/* Scrollable Indexed Page Bubbles */}
                <div className="relative flex-1 w-full min-h-0 flex flex-col overflow-hidden">
                  {pagesSidebarBlurFx && (
                    <div
                      key={`bubbles-blur-veil-${pagesSidebarBlurFx.key}`}
                      className="onenote-sidebar-blur-veil"
                      aria-hidden="true"
                    />
                  )}
                  <motion.div
                    initial={false}
                    animate={
                      (lastTransition === 'section' || lastTransition === 'notebook') &&
                      canvasPhase === 'out'
                        ? { opacity: 0, y: -4, scale: 0.96 }
                        : (lastTransition === 'section' || lastTransition === 'notebook') &&
                          canvasPhase === 'hold'
                        ? { opacity: 0, y: 5, scale: 0.96 }
                        : (lastTransition === 'section' || lastTransition === 'notebook') &&
                          canvasPhase === 'in'
                        ? { opacity: 1, y: 0, scale: 1 }
                        : { opacity: 1, y: 0, scale: 1 }
                    }
                    transition={
                      canvasPhase === 'hold' ||
                      canvasPhase === 'idle' ||
                      !(lastTransition === 'section' || lastTransition === 'notebook')
                        ? { duration: 0 }
                        : canvasPhase === 'out'
                        ? {
                            duration:
                              lastTransition === 'notebook'
                                ? noteSwitchTimings.notebookOutSec
                                : noteSwitchTimings.sectionOutSec,
                            ease: [0.32, 0, 0.24, 1],
                          }
                        : {
                            duration:
                              lastTransition === 'notebook'
                                ? noteSwitchTimings.notebookInSec
                                : noteSwitchTimings.sectionInSec,
                            ease: [0.22, 1, 0.36, 1],
                          }
                    }
                    style={{
                      willChange:
                        (lastTransition === 'section' || lastTransition === 'notebook') &&
                        canvasPhase !== 'idle'
                          ? 'opacity, transform'
                          : 'auto',
                    }}
                    className="flex-1 w-full min-h-0 flex flex-col"
                  >
                    <Reorder.Group
                      key={`${selectedNotebookId}-${selectedSectionId}`}
                      axis="y"
                      values={currentSection?.pages || []}
                      onReorder={handleReorderPages}
                      layoutScroll
                      data-onenote-reorder-group="true"
                      data-reordering={activeNavReorderGroup === 'pages' ? 'true' : undefined}
                      className={`flex-1 w-full overflow-y-auto no-scrollbar flex flex-col items-center gap-2 py-1 ${
                        canvasPhase === 'idle' &&
                        (lastTransition === 'section' ||
                          lastTransition === 'notebook' ||
                          pagesSidebarBlurFx?.kind === 'section' ||
                          pagesSidebarBlurFx?.kind === 'notebook')
                          ? 'onenote-sidebar-blur-load'
                          : ''
                      }`}
                    >
                      {currentSection?.pages.map((page, index) => (
                        <Reorder.Item
                          key={page.id}
                          value={page}
                          layout="position"
                          dragListener={!isReadMode}
                          dragElastic={0.08}
                          dragTransition={{ bounceStiffness: 290, bounceDamping: 28 }}
                          transition={{
                            layout: { type: 'spring', stiffness: 320, damping: 30, mass: 0.82 },
                          }}
                          onDragStart={() => setActiveNavReorderGroup('pages')}
                          onDragEnd={() =>
                            setActiveNavReorderGroup((cur) => (cur === 'pages' ? null : cur))
                          }
                          whileDrag={{ scale: 1.06, zIndex: 60 }}
                          className={isReadMode ? 'cursor-pointer select-none' : 'cursor-grab active:cursor-grabbing select-none'}
                        >
                          <PageBubbleItem
                            page={page}
                            pageNumber={index + 1}
                            isSelected={(pendingNavHighlight?.pageId ?? selectedPageId) === page.id}
                            darkMode={darkMode}
                            accentColor={currentSection?.color || activePalette.primary}
                            onSelect={handleSelectPage}
                            tooltipDisabled={!isPagesSidebarCollapsed}
                          />
                        </Reorder.Item>
                      ))}
                    </Reorder.Group>
                  </motion.div>
                </div>

                {/* Subtle Divider */}
                <div className="w-6 h-px bg-white/10 my-2 shrink-0" />

                {/* Bottom Select Blocks Toggle (Minimized Sidebar — matches width of pages counter below) */}
                <div
                  className="onenote-rm-slot-y w-full mb-1.5"
                  data-collapsed={isReadMode ? 'true' : 'false'}
                  aria-hidden={isReadMode}
                >
                  <div className="onenote-rm-slot-inner">
                    <LiquidGlassTooltip
                      title={isBlockSelectMode ? 'Exit Select Mode' : 'Select Blocks'}
                      meta={
                        isBlockSelectMode
                          ? `${selectedBlockIds.length} selected`
                          : 'Copy, cut, paste & reorder'
                      }
                      darkMode={darkMode}
                      accentColor={activePalette.primary}
                      isActive={isBlockSelectMode}
                      side="right"
                      disabled={!isPagesSidebarCollapsed || isReadMode}
                      className="relative w-full flex items-center justify-center shrink-0"
                    >
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.04 }}
                        whileTap={{ scale: 0.95 }}
                        onClick={handleToggleBlockSelectMode}
                        tabIndex={isReadMode ? -1 : undefined}
                        className={`w-full py-1.5 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                          isBlockSelectMode
                            ? darkMode
                              ? 'text-white shadow-sm'
                              : 'text-slate-950 shadow-sm'
                            : darkMode
                            ? 'border-white/10 hover:border-amber-500/40 text-slate-400 hover:text-amber-300 hover:bg-white/5'
                            : 'border-slate-300/70 hover:border-amber-500/50 text-slate-600 hover:text-slate-950 hover:bg-slate-100'
                        }`}
                        style={
                          isBlockSelectMode
                            ? {
                                backgroundColor: `${activePalette.primary}28`,
                                borderColor: `${activePalette.primary}75`,
                                color: darkMode ? '#ffffff' : activePalette.primary,
                                boxShadow: `0 0 12px ${activePalette.primary}38`,
                              }
                            : undefined
                        }
                        aria-label="Toggle multi-block select mode"
                      >
                        <ListChecks className="w-3.5 h-3.5" />
                      </motion.button>
                    </LiquidGlassTooltip>
                  </div>
                </div>

                {/* Bottom Total Pages Bubble / Indicator */}
                <LiquidGlassTooltip
                  title="Expand Pages List"
                  meta={`${currentSection?.pages.length || 0} pages`}
                  darkMode={darkMode}
                  accentColor={currentSection?.color || activePalette.primary}
                  side="right"
                  disabled={!isPagesSidebarCollapsed}
                  className="relative w-full flex items-center justify-center shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => setIsPagesSidebarCollapsed(false)}
                    className={`w-full py-1 text-[9px] font-mono tabular-nums rounded-lg border flex flex-col items-center justify-center transition cursor-pointer select-none shrink-0 ${
                      darkMode
                        ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/5'
                        : 'border-slate-200 text-slate-600 hover:text-slate-950 hover:bg-black/5'
                    }`}
                    aria-label="Expand pages sidebar"
                  >
                    <span className="font-bold">{currentSection?.pages.length || 0} pgs</span>
                  </button>
                </LiquidGlassTooltip>
            </motion.div>

            {/* Expanded Full Liquid Glass Sidebar Content (Animated Crossfade — fixed 272px width prevents wrap jitter) */}
            <motion.div
              initial={false}
              animate={{
                opacity: isPagesSidebarCollapsed ? 0 : 1,
                pointerEvents: isPagesSidebarCollapsed ? 'none' : 'auto',
              }}
              transition={{ duration: 0.16 }}
              className="absolute inset-0 w-[272px] flex flex-col"
            >
                {/* Tile Header */}
                <div className="p-3 border-b border-white/10 flex items-center justify-between gap-2 select-none shrink-0 bg-white/[0.02]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400 truncate">
                      Pages ({currentSection?.pages.length || 0})
                    </span>
                  </div>

                  <div className="flex items-center shrink-0">
                    <div
                      className="onenote-rm-slot-x mr-1.5"
                      data-collapsed={isReadMode ? 'true' : 'false'}
                      aria-hidden={isReadMode}
                    >
                      <div className="onenote-rm-slot-inner">
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.06 }}
                          whileTap={{ scale: 0.94 }}
                          onClick={handleToggleBlockSelectMode}
                          tabIndex={isReadMode ? -1 : undefined}
                          className={`p-1.5 rounded-lg border transition cursor-pointer ${
                            isBlockSelectMode
                              ? darkMode
                                ? 'text-white shadow-sm'
                                : 'text-slate-950 shadow-sm'
                              : darkMode
                              ? 'border-white/10 bg-white/5 hover:bg-white/15 text-slate-400 hover:text-white'
                              : 'border-slate-300/70 bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-950 shadow-sm'
                          }`}
                          style={
                            isBlockSelectMode
                              ? {
                                  backgroundColor: `${activePalette.primary}28`,
                                  borderColor: `${activePalette.primary}75`,
                                  color: darkMode ? '#ffffff' : activePalette.primary,
                                  boxShadow: `0 0 12px ${activePalette.primary}38`,
                                }
                              : undefined
                          }
                          title={
                            isBlockSelectMode
                              ? 'Exit Select Mode (Esc)'
                              : 'Select multiple blocks (copy, paste, delete, reorder)'
                          }
                          aria-label="Toggle multi-block select mode"
                        >
                          <ListChecks className="w-3.5 h-3.5" />
                        </motion.button>
                      </div>
                    </div>

                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.06 }}
                      whileTap={{ scale: 0.94 }}
                      onClick={handleToggleSearch}
                      className={`mr-1.5 p-1.5 rounded-lg border transition cursor-pointer ${
                        isSearchOpen
                          ? darkMode
                            ? 'text-white shadow-sm'
                            : 'text-slate-950 shadow-sm'
                          : darkMode
                          ? 'border-white/10 bg-white/5 hover:bg-white/15 text-slate-400 hover:text-white'
                          : 'border-slate-300/70 bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-950 shadow-sm'
                      }`}
                      style={
                        isSearchOpen
                          ? {
                              backgroundColor: `${activePalette.primary}28`,
                              borderColor: `${activePalette.primary}70`,
                              color: darkMode ? '#ffffff' : activePalette.primary,
                              boxShadow: `0 0 12px ${activePalette.primary}35`,
                            }
                          : undefined
                      }
                      title="Search across sections & pages (Ctrl+F)"
                      aria-label="Search across sections and pages"
                    >
                      <Search className="w-3.5 h-3.5" />
                    </motion.button>

                    <div
                      className="onenote-rm-slot-x mr-1.5"
                      data-collapsed={isReadMode ? 'true' : 'false'}
                      aria-hidden={isReadMode}
                    >
                      <div className="onenote-rm-slot-inner">
                        <button
                          type="button"
                          onClick={handleAddPage}
                          tabIndex={isReadMode ? -1 : undefined}
                          className="adaptive-icon-btn px-2 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-all duration-200 active:scale-[0.94] shadow-sm cursor-pointer select-none liquid-glass-tile onenote-page-tile"
                          style={
                            {
                              '--palette-primary': currentSection?.color || activePalette.primary,
                              '--palette-accent': currentSection?.color || activePalette.primary,
                              '--button-glow-start': currentSection?.color || activePalette.primary,
                              '--button-glow-end': currentSection?.color || activePalette.primary,
                              backgroundColor: `${currentSection?.color || activePalette.primary}22`,
                              borderColor: `${currentSection?.color || activePalette.primary}55`,
                              color: darkMode
                                ? `color-mix(in srgb, ${currentSection?.color || activePalette.primary} 84%, #ffffff)`
                                : `color-mix(in srgb, ${currentSection?.color || activePalette.primary} 78%, #0f172a)`,
                            } as React.CSSProperties
                          }
                          title="Create a new page in this section"
                          aria-label="New Page"
                        >
                          <Plus className="w-3 h-3 shrink-0" />
                          <span className="mobile-hide-icon-text">Page</span>
                        </button>
                      </div>
                    </div>

                    {/* Minimize Button */}
                    <button
                      type="button"
                      onClick={() => setIsPagesSidebarCollapsed(true)}
                      className={`p-1.5 rounded-lg border transition cursor-pointer ${
                        darkMode
                          ? 'border-white/10 bg-white/5 hover:bg-white/15 text-slate-400 hover:text-white'
                          : 'border-slate-300/70 bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-950 shadow-sm'
                      }`}
                      title="Minimize left sidebar (expand widescreen editor)"
                    >
                      <PanelLeftClose className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Scrollable Pages List with Frosted Blur Loading Reveal */}
                <div className="relative flex-1 min-h-0 overflow-hidden flex flex-col">
                  {pagesSidebarBlurFx && (
                    <div
                      key={`pages-blur-veil-${pagesSidebarBlurFx.key}`}
                      className="onenote-sidebar-blur-veil"
                      aria-hidden="true"
                      onAnimationEnd={() => {
                        const activeKey = pagesSidebarBlurFx.key;
                        setPagesSidebarBlurFx((cur) => (cur?.key === activeKey ? null : cur));
                      }}
                    />
                  )}
                  <motion.div
                    ref={pagesScrollRef}
                    layoutScroll
                    className="flex-1 overflow-y-auto p-2 [scroll-behavior:auto] [overflow-anchor:none] overscroll-contain space-y-1.5 custom-scrollbar"
                  >
                    <div ref={pagesInnerRef} className="space-y-1.5">
                      <motion.div
                        initial={false}
                        animate={
                          (lastTransition === 'section' || lastTransition === 'notebook') &&
                          canvasPhase === 'out'
                            ? { opacity: 0, y: -4, scale: 0.985 }
                            : (lastTransition === 'section' || lastTransition === 'notebook') &&
                              canvasPhase === 'hold'
                            ? { opacity: 0, y: 5, scale: 0.985 }
                            : (lastTransition === 'section' || lastTransition === 'notebook') &&
                              canvasPhase === 'in'
                            ? { opacity: 1, y: 0, scale: 1 }
                            : { opacity: 1, y: 0, scale: 1 }
                        }
                        transition={
                          canvasPhase === 'hold' ||
                          canvasPhase === 'idle' ||
                          !(lastTransition === 'section' || lastTransition === 'notebook')
                            ? { duration: 0 }
                            : canvasPhase === 'out'
                            ? {
                                duration:
                                  lastTransition === 'notebook'
                                    ? noteSwitchTimings.notebookOutSec
                                    : noteSwitchTimings.sectionOutSec,
                                ease: [0.32, 0, 0.24, 1],
                              }
                            : {
                                duration:
                                  lastTransition === 'notebook'
                                    ? noteSwitchTimings.notebookInSec
                                    : noteSwitchTimings.sectionInSec,
                                ease: [0.22, 1, 0.36, 1],
                              }
                        }
                        style={{
                          willChange:
                            (lastTransition === 'section' || lastTransition === 'notebook') &&
                            canvasPhase !== 'idle'
                              ? 'opacity, transform'
                              : 'auto',
                        }}
                      >
                        <div
                          key={`${selectedNotebookId}-${selectedSectionId}`}
                          className={`space-y-1.5 ${
                            canvasPhase === 'idle' &&
                            (lastTransition === 'section' ||
                              lastTransition === 'notebook' ||
                              pagesSidebarBlurFx?.kind === 'section' ||
                              pagesSidebarBlurFx?.kind === 'notebook')
                              ? 'onenote-sidebar-blur-load'
                              : ''
                          }`}
                        >
                        <Reorder.Group
                          axis="y"
                          values={currentSection?.pages || []}
                          onReorder={handleReorderPages}
                          layoutScroll
                          data-onenote-reorder-group="true"
                          data-reordering={activeNavReorderGroup === 'pages' ? 'true' : undefined}
                          className="space-y-1.5"
                        >
                          {currentSection?.pages.map((page) => (
                            <Reorder.Item
                              key={page.id}
                              value={page}
                              layout="position"
                              dragListener={!isReadMode}
                              dragElastic={0.08}
                              dragTransition={{ bounceStiffness: 290, bounceDamping: 28 }}
                              transition={{
                                layout: { type: 'spring', stiffness: 320, damping: 30, mass: 0.82 },
                              }}
                              onDragStart={() => setActiveNavReorderGroup('pages')}
                              onDragEnd={() =>
                                setActiveNavReorderGroup((cur) => (cur === 'pages' ? null : cur))
                              }
                              whileDrag={{
                                scale: 1.02,
                                zIndex: 60,
                                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
                              }}
                              className={isReadMode ? 'cursor-pointer select-none' : 'cursor-grab active:cursor-grabbing select-none'}
                            >
                              <PageListItem
                                page={page}
                                isSelected={(pendingNavHighlight?.pageId ?? selectedPageId) === page.id}
                                darkMode={darkMode}
                                accentColor={currentSection?.color || activePalette.primary}
                                onSelect={handleSelectPage}
                                onDelete={isReadMode ? undefined : (p) => setPageToDelete(p)}
                                onRename={isReadMode ? undefined : handleRenamePage}
                              />
                            </Reorder.Item>
                          ))}
                        </Reorder.Group>
                        </div>
                      </motion.div>
                    </div>
                  </motion.div>
                </div>
              </motion.div>
            </motion.div>

          {/* Rich Block Editor Canvas */}
          <div
            className={`flex-1 min-h-0 flex flex-col overflow-hidden relative onenote-canvas-stage ${
              darkMode ? 'bg-transparent' : 'bg-transparent'
            }`}
          >
            {/* Desktop Block Insert Toolbar (>= 768px ONLY; hidden in Read Mode so main notes cover vertically right up to the Section Bar) */}
            {!isReadMode && (
              <div className="hidden md:block shrink-0 mt-2.5 mb-2">
                <div
                  data-onenote-insert-bar="true"
                  className={`mx-3 mt-0 rounded-2xl liquid-glass border overflow-hidden shrink-0 relative z-20 shadow-lg ${
                    darkMode
                      ? 'border-white/10 bg-slate-900/50 shadow-black/30'
                      : 'border-slate-200/80 bg-white/80 shadow-slate-200/40'
                  }`}
                >
              <div
                ref={insertBlockBarRef}
                data-lenis-prevent
                data-lenis-prevent-wheel
                className="flex items-center gap-2 px-4 py-2 overflow-x-auto no-scrollbar w-full relative z-[2]"
              >
              {/* Undo & Redo Controls */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!historyState.canUndo}
                  title="Undo (Ctrl+Z)"
                  aria-label="Undo"
                  className={`p-1.5 rounded-lg md:rounded-xl text-[11px] transition flex items-center justify-center shrink-0 select-none border ${
                    !historyState.canUndo
                      ? darkMode
                        ? 'opacity-35 cursor-not-allowed text-slate-500 border-white/5'
                        : 'opacity-40 cursor-not-allowed text-slate-400 border-slate-200/70'
                      : darkMode
                      ? 'liquid-glass-tile onenote-section-tile text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20 cursor-pointer'
                      : 'liquid-glass-tile onenote-section-tile text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs cursor-pointer'
                  }`}
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={!historyState.canRedo}
                  title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
                  aria-label="Redo"
                  className={`p-1.5 rounded-lg md:rounded-xl text-[11px] transition flex items-center justify-center shrink-0 select-none border ${
                    !historyState.canRedo
                      ? darkMode
                        ? 'opacity-35 cursor-not-allowed text-slate-500 border-white/5'
                        : 'opacity-40 cursor-not-allowed text-slate-400 border-slate-200/70'
                      : darkMode
                      ? 'liquid-glass-tile onenote-section-tile text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20 cursor-pointer'
                      : 'liquid-glass-tile onenote-section-tile text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs cursor-pointer'
                  }`}
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className={`h-5 w-px mx-0.5 shrink-0 ${darkMode ? 'bg-white/10' : 'bg-slate-300/80'}`} />
              <button
                type="button"
                onClick={() => handleAddBlock('h1')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
              >
                <Heading1 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="sm:hidden">H1</span>
                <span className="hidden sm:inline">Heading 1</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock('h2')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
              >
                <Heading2 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="sm:hidden">H2</span>
                <span className="hidden sm:inline">Heading 2</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock('paragraph')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
              >
                <Type className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                <span>Text</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock('todo')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>To-Do</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock('numbered')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
                title="Insert hierarchical numbered list (1. a. i. — Tab to indent)"
              >
                <ListOrdered className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Numbered</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock('code')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
              >
                <Code2 className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                <span className="sm:hidden">Code</span>
                <span className="hidden sm:inline">Code Block</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock('image')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-white hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-800 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
                title="Insert resizable image tile or parallel code diagram"
              >
                <ImageIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className={`sm:hidden ${darkMode ? 'text-white' : 'text-slate-800'}`}>Image</span>
                <span className={`hidden sm:inline ${darkMode ? 'text-white' : 'text-slate-800'}`}>Image Tile</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock('callout')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
              >
                <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Callout</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock('quote')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
              >
                <Quote className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span>Quote</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock('table')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-white hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-800 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
                title="Insert interactive table (or press Tab in workspace)"
              >
                <TableIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className={darkMode ? 'text-white' : 'text-slate-800'}>Table</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock('math')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-white hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-800 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
                title="Insert mathematical formula or LaTeX equation"
              >
                <Sigma className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                <span className={darkMode ? 'text-white' : 'text-slate-800'}>Math</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock('diagram')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-white hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-800 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
                title="Insert interactive flowchart & shapes diagram"
              >
                <Workflow className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className={darkMode ? 'text-white' : 'text-slate-800'}>Diagram</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock('drawing')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-white hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-800 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
                title="Insert freehand drawing canvas (with full-screen mode)"
              >
                <PenTool className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                <span className={darkMode ? 'text-white' : 'text-slate-800'}>Drawing</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBlock('divider')}
                className={`px-2 md:px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1 md:gap-1.5 shrink-0 select-none liquid-glass-tile onenote-section-tile border ${
                  darkMode
                    ? 'text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
                title="Insert non-editable divider line (or type *** and press Enter)"
              >
                <Minus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Divider</span>
              </button>

              {/* Continuous Highlighter Pen Tool */}
              <div className={`h-5 w-px mx-0.5 shrink-0 ${darkMode ? 'bg-white/10' : 'bg-slate-300/80'}`} />
              <div
                data-onenote-highlighter-ui="true"
                onMouseDown={(e) => e.preventDefault()}
                className="flex items-center gap-1 shrink-0"
              >
                <button
                  type="button"
                  onClick={handleHighlighterToggleClick}
                  className={`adaptive-icon-btn px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1.5 shrink-0 select-none border ${
                    highlighterMode !== 'off'
                      ? darkMode
                        ? 'bg-amber-400/20 text-amber-200 border-amber-400/50 shadow-[0_0_14px_rgba(251,191,36,0.25)]'
                        : 'bg-amber-100 text-amber-900 border-amber-400 shadow-xs'
                      : darkMode
                      ? 'liquid-glass-tile onenote-section-tile text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                      : 'liquid-glass-tile onenote-section-tile text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                  }`}
                  title="Highlighter Pen — select text to highlight live in ink color (Esc to stop)"
                  aria-label="Highlighter Pen"
                >
                  <Highlighter className="w-3.5 h-3.5 shrink-0" style={{ color: highlighterColor }} />
                  <span className="mobile-hide-icon-text">Highlighter</span>
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-black/25 shrink-0"
                    style={{ backgroundColor: highlighterColor }}
                  />
                </button>
                {highlighterMode !== 'off' && (
                  <div
                    className={`flex items-center flex-wrap gap-1 px-1.5 py-1 rounded-xl border max-w-full ${
                      darkMode ? 'bg-slate-900/80 border-white/10' : 'bg-white/90 border-slate-200'
                    }`}
                  >
                    {ONENOTE_HIGHLIGHT_COLORS.map((swatch) => (
                      <button
                        key={swatch.id}
                        type="button"
                        onClick={() => handleHighlighterSwatchClick(swatch.value)}
                        title={`Highlight ${swatch.label}`}
                        className={`w-4 h-4 rounded-full transition hover:scale-115 active:scale-95 cursor-pointer border ${
                          highlighterMode === 'draw' && highlighterColor === swatch.value
                            ? 'ring-2 ring-white ring-offset-1 ring-offset-slate-900 scale-110 border-white'
                            : 'border-black/20'
                        }`}
                        style={{ backgroundColor: swatch.dotBg }}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setHighlighterMode((prev) => (prev === 'erase' ? 'draw' : 'erase'))
                      }
                      title="Erase highlights by clicking or dragging across them"
                      className={`ml-0.5 p-1 rounded-lg transition cursor-pointer ${
                        highlighterMode === 'erase'
                          ? 'bg-rose-500/25 text-rose-300 ring-1 ring-rose-400/50'
                          : darkMode
                          ? 'text-slate-400 hover:text-white hover:bg-white/10'
                          : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      <Eraser className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Page Font Selector & Custom Fonts Manager */}
              <div className={`h-5 w-px mx-0.5 shrink-0 ${darkMode ? 'bg-white/10' : 'bg-slate-300/80'}`} />
              <button
                type="button"
                onClick={() => {
                  setFontModalTarget('page');
                  setIsFontModalOpen(true);
                }}
                className={`px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1.5 shrink-0 select-none border cursor-pointer ${
                  currentPage?.fontFamily ||
                  typeof currentPage?.fontSizeScale === 'number' ||
                  typeof currentPage?.letterSpacingEm === 'number' ||
                  typeof currentPage?.wordSpacingEm === 'number'
                    ? darkMode
                      ? 'bg-violet-500/20 text-violet-200 border-violet-400/45 shadow-xs'
                      : 'bg-violet-50 text-violet-900 border-violet-300 shadow-xs'
                    : darkMode
                    ? 'liquid-glass-tile onenote-section-tile text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'liquid-glass-tile onenote-section-tile text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
                title="Change page font, font size (up to 200%), letter/word spacing, import Google Fonts, or upload custom font files"
              >
                <Type className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                <span className="max-w-[110px] truncate">{activePageFontLabel}</span>
              </button>

              {/* Page Margin Selector (right next to Font Style) */}
              <button
                ref={marginButtonRef}
                type="button"
                onClick={() => {
                  if (isMarginMenuOpen) {
                    setIsMarginMenuOpen(false);
                    return;
                  }
                  const rect = marginButtonRef.current?.getBoundingClientRect();
                  if (rect) {
                    const menuW = 228;
                    const clampedLeft = Math.max(
                      12,
                      Math.min(window.innerWidth - menuW - 12, rect.right - menuW)
                    );
                    setMarginMenuAnchor({
                      top: rect.bottom + 8,
                      left: clampedLeft,
                    });
                  }
                  setIsMarginMenuOpen(true);
                }}
                className={`px-2.5 py-1 md:py-1.5 rounded-lg md:rounded-xl text-[11px] md:text-xs font-semibold transition flex items-center gap-1.5 shrink-0 select-none border cursor-pointer ${
                  currentPage?.pageMargin && currentPage.pageMargin !== 'normal'
                    ? darkMode
                      ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45 shadow-xs'
                      : 'bg-cyan-50 text-cyan-900 border-cyan-300 shadow-xs'
                    : darkMode
                    ? 'liquid-glass-tile onenote-section-tile text-slate-300 hover:text-white hover:bg-slate-900/40 border-white/5 hover:border-white/20'
                    : 'liquid-glass-tile onenote-section-tile text-slate-700 hover:text-slate-950 hover:bg-white/60 border-slate-200/90 shadow-xs'
                }`}
                title="Adjust page margins"
              >
                <MoveHorizontal className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                <span>
                  {currentPage?.pageMargin && currentPage.pageMargin !== 'normal'
                    ? `Margin: ${activeMarginOption.shortLabel}`
                    : 'Margins'}
                </span>
                <ChevronDown className={`w-3 h-3 opacity-65 transition-transform ${isMarginMenuOpen ? 'rotate-180' : ''}`} />
              </button>
              </div>
                </div>
              </div>
            )}

            {/* Portaled Page Margin Dropdown */}
            {!isReadMode &&
              isMarginMenuOpen &&
              marginMenuAnchor &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  ref={marginMenuRef}
                  style={{
                    top: `${marginMenuAnchor.top}px`,
                    left: `${marginMenuAnchor.left}px`,
                    borderColor: `${activePalette.primary}40`,
                  }}
                  className={`fixed z-[360] w-[228px] rounded-2xl border p-1.5 shadow-2xl backdrop-blur-2xl select-none ${
                    darkMode
                      ? 'bg-slate-950/92 text-slate-100 shadow-black/75'
                      : 'bg-white/95 text-slate-900 shadow-slate-400/35'
                  }`}
                >
                  <div className="px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-wider opacity-60 flex items-center justify-between">
                    <span>Page Margins</span>
                    <span style={{ color: activePalette.primary }}>{activeMarginOption.shortLabel}</span>
                  </div>
                  <div className="space-y-0.5">
                    {PAGE_MARGIN_OPTIONS.map((opt) => {
                      const isActive = activeMarginOption.id === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectPageMargin(opt.id)}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition cursor-pointer ${
                            isActive
                              ? darkMode
                                ? 'bg-white/10 text-white'
                                : 'bg-slate-100 text-slate-950'
                              : darkMode
                              ? 'text-slate-300 hover:bg-white/5 hover:text-white'
                              : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-950'
                          }`}
                        >
                          <div
                            className={`w-7 h-5 rounded border flex items-center justify-center shrink-0 ${
                              darkMode ? 'border-white/15 bg-slate-900/80' : 'border-slate-300 bg-slate-50'
                            }`}
                          >
                            <div
                              className="h-3 rounded-[2px] transition-all"
                              style={{
                                width: `${opt.previewWidthPct}%`,
                                backgroundColor: isActive
                                  ? activePalette.primary
                                  : darkMode
                                  ? 'rgba(148,163,184,0.5)'
                                  : 'rgba(100,116,139,0.45)',
                              }}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold leading-tight flex items-center justify-between">
                              <span>{opt.label}</span>
                              {isActive && (
                                <Check className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                              )}
                            </div>
                            <div className={`text-[10px] truncate ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                              {opt.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>,
                document.body
              )}

            {/* Editable Content Stream (Spacious 16:9 widescreen canvas — reacts live to Eclip5e resize) */}
            <div className="relative flex-1 min-h-0 overflow-hidden w-full">
              {/* Animated Cross-Section & Page Search Panel (slides cleanly from Pages tile edge) */}
              <OneNoteSearchPanel
                isOpen={isSearchOpen}
                onClose={() => {
                  setIsSearchOpen(false);
                  setHighlightedSearchBlockId(null);
                }}
                query={searchQuery}
                onQueryChange={(q) => {
                  setSearchQuery(q);
                  setActiveSearchMatchIndex(0);
                }}
                scope={searchScope}
                onScopeChange={(sc) => {
                  setSearchScope(sc);
                  setActiveSearchMatchIndex(0);
                }}
                matchCase={searchMatchCase}
                onToggleMatchCase={() => {
                  setSearchMatchCase((prev) => !prev);
                  setActiveSearchMatchIndex(0);
                }}
                activeMatchIndex={activeSearchMatchIndex}
                onSelectMatch={handleJumpToSearchMatch}
                onStepMatch={handleStepSearchMatch}
                notebook={currentNotebook}
                activeSectionId={currentSection?.id || selectedSectionId}
                activePageId={currentPage?.id || selectedPageId}
                darkMode={darkMode}
                activePalette={activePalette}
                onMatchesComputed={handleSearchMatchesComputed}
              />

              {/* Multi-Block Select Mode Floating Action Bar (Top Center, Liquid Glass) */}
              <AnimatePresence>
                {isBlockSelectMode && (
                  <motion.div
                    key="onenote-select-action-bar"
                    initial={{ opacity: 0, y: -14, scale: 0.94, filter: 'blur(6px)' }}
                    animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -12, scale: 0.95, filter: 'blur(5px)' }}
                    transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.72 }}
                    className="absolute top-3 left-1/2 -translate-x-1/2 z-40 pointer-events-auto select-none max-w-[94%]"
                  >
                    <div
                      className={`liquid-glass no-lift flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl border backdrop-blur-xl shadow-2xl ${
                        darkMode
                          ? 'border-white/15 bg-slate-950/78 text-slate-100 shadow-black/60'
                          : 'border-slate-200/90 bg-white/88 text-slate-800 shadow-slate-400/25'
                      }`}
                      style={{
                        boxShadow: darkMode
                          ? `0 16px 38px -10px rgba(0,0,0,0.7), 0 0 0 1px ${activePalette.primary}30, inset 0 1px 0 rgba(255,255,255,0.14)`
                          : `0 14px 34px -10px rgba(15,23,42,0.18), 0 0 0 1px ${activePalette.primary}25, inset 0 1px 0 rgba(255,255,255,0.9)`,
                      }}
                    >
                      {/* Selection Counter / Toggle All */}
                      <button
                        type="button"
                        onClick={handleSelectAllBlocks}
                        className={`px-2 py-1 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                          darkMode
                            ? 'hover:bg-white/10 text-slate-200'
                            : 'hover:bg-slate-100 text-slate-700'
                        }`}
                        title={
                          currentPage &&
                          selectedBlockIds.length === currentPage.blocks.length &&
                          currentPage.blocks.length > 0
                            ? 'Clear selection'
                            : 'Select all blocks on page'
                        }
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              selectedBlockIds.length > 0
                                ? activePalette.primary
                                : darkMode
                                ? 'rgba(148,163,184,0.45)'
                                : 'rgba(100,116,139,0.4)',
                            boxShadow:
                              selectedBlockIds.length > 0
                                ? `0 0 8px ${activePalette.primary}`
                                : undefined,
                          }}
                        />
                        <motion.span
                          key={selectedBlockIds.length}
                          initial={{ scale: 0.88, opacity: 0.65 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                          className="tabular-nums whitespace-nowrap inline-block"
                        >
                          {selectedBlockIds.length > 0
                            ? `${selectedBlockIds.length} selected`
                            : 'Select blocks'}
                        </motion.span>
                      </button>

                      <div
                        className={`h-4 w-px shrink-0 ${
                          darkMode ? 'bg-white/12' : 'bg-slate-300/80'
                        }`}
                      />

                      {/* Copy */}
                      <motion.button
                        type="button"
                        whileHover={selectedBlockIds.length > 0 ? { scale: 1.03 } : undefined}
                        whileTap={selectedBlockIds.length > 0 ? { scale: 0.96 } : undefined}
                        disabled={selectedBlockIds.length === 0}
                        onClick={handleCopySelectedBlocks}
                        className={`px-2.5 py-1 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                          selectedBlockIds.length === 0
                            ? 'opacity-40 cursor-not-allowed'
                            : darkMode
                            ? 'hover:bg-white/12 text-slate-100 cursor-pointer'
                            : 'hover:bg-slate-100 text-slate-800 cursor-pointer'
                        }`}
                        style={
                          selectCopiedFeedback === 'copy'
                            ? {
                                backgroundColor: `${activePalette.primary}28`,
                                color: darkMode ? '#ffffff' : activePalette.primary,
                              }
                            : undefined
                        }
                        title="Copy selected blocks (Ctrl+C)"
                      >
                        {selectCopiedFeedback === 'copy' ? (
                          <Check
                            className="w-3.5 h-3.5"
                            style={{ color: activePalette.primary }}
                          />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{selectCopiedFeedback === 'copy' ? 'Copied' : 'Copy'}</span>
                      </motion.button>

                      {/* Cut */}
                      <motion.button
                        type="button"
                        whileHover={selectedBlockIds.length > 0 ? { scale: 1.03 } : undefined}
                        whileTap={selectedBlockIds.length > 0 ? { scale: 0.96 } : undefined}
                        disabled={selectedBlockIds.length === 0}
                        onClick={handleCutSelectedBlocks}
                        className={`px-2.5 py-1 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                          selectedBlockIds.length === 0
                            ? 'opacity-40 cursor-not-allowed'
                            : darkMode
                            ? 'hover:bg-white/12 text-slate-100 cursor-pointer'
                            : 'hover:bg-slate-100 text-slate-800 cursor-pointer'
                        }`}
                        style={
                          selectCopiedFeedback === 'cut'
                            ? {
                                backgroundColor: `${activePalette.primary}28`,
                                color: darkMode ? '#ffffff' : activePalette.primary,
                              }
                            : undefined
                        }
                        title="Cut selected blocks (Ctrl+X)"
                      >
                        {selectCopiedFeedback === 'cut' ? (
                          <Check
                            className="w-3.5 h-3.5"
                            style={{ color: activePalette.primary }}
                          />
                        ) : (
                          <Scissors className="w-3.5 h-3.5" />
                        )}
                        <span>{selectCopiedFeedback === 'cut' ? 'Cut!' : 'Cut'}</span>
                      </motion.button>

                      {/* Paste (blurred out & disabled when nothing is copied) */}
                      <motion.button
                        type="button"
                        whileHover={copiedBlocksClipboard.length > 0 ? { scale: 1.03 } : undefined}
                        whileTap={copiedBlocksClipboard.length > 0 ? { scale: 0.96 } : undefined}
                        disabled={copiedBlocksClipboard.length === 0}
                        onClick={handlePasteFromSelectToolbar}
                        className={`px-2.5 py-1 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all duration-200 ${
                          copiedBlocksClipboard.length === 0
                            ? 'opacity-40 blur-[1.3px] saturate-50 cursor-not-allowed select-none'
                            : darkMode
                            ? 'hover:bg-white/12 text-slate-100 cursor-pointer'
                            : 'hover:bg-slate-100 text-slate-800 cursor-pointer'
                        }`}
                        style={
                          copiedBlocksClipboard.length > 0
                            ? {
                                backgroundColor: `${activePalette.primary}1e`,
                                boxShadow: `inset 0 0 0 1px ${activePalette.primary}45`,
                              }
                            : undefined
                        }
                        title={
                          copiedBlocksClipboard.length === 0
                            ? 'Copy one or more blocks first'
                            : `Paste ${copiedBlocksClipboard.length} copied block${
                                copiedBlocksClipboard.length === 1 ? '' : 's'
                              } (or hover between blocks to choose a spot)`
                        }
                      >
                        <ClipboardPaste
                          className="w-3.5 h-3.5"
                          style={
                            copiedBlocksClipboard.length > 0
                              ? { color: activePalette.primary }
                              : undefined
                          }
                        />
                        <span>Paste</span>
                        {copiedBlocksClipboard.length > 0 && (
                          <span
                            className="px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums"
                            style={{
                              backgroundColor: `${activePalette.primary}30`,
                              color: darkMode ? '#ffffff' : activePalette.primary,
                            }}
                          >
                            {copiedBlocksClipboard.length}
                          </span>
                        )}
                      </motion.button>

                      {/* Delete */}
                      <motion.button
                        type="button"
                        whileHover={selectedBlockIds.length > 0 ? { scale: 1.03 } : undefined}
                        whileTap={selectedBlockIds.length > 0 ? { scale: 0.96 } : undefined}
                        disabled={selectedBlockIds.length === 0}
                        onClick={handleDeleteSelectedBlocks}
                        className={`px-2.5 py-1 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                          selectedBlockIds.length === 0
                            ? 'opacity-40 cursor-not-allowed'
                            : darkMode
                            ? 'text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 cursor-pointer'
                            : 'text-rose-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer'
                        }`}
                        title="Delete selected blocks"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </motion.button>

                      <div
                        className={`h-4 w-px shrink-0 ${
                          darkMode ? 'bg-white/12' : 'bg-slate-300/80'
                        }`}
                      />

                      {/* Exit Select Mode */}
                      <button
                        type="button"
                        onClick={handleToggleBlockSelectMode}
                        className={`p-1 rounded-lg transition cursor-pointer ${
                          darkMode
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                        title="Exit Select Mode (Esc)"
                        aria-label="Exit Select Mode"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <motion.div
                data-onenote-canvas-stage="true"
                initial={false}
                animate={
                  canvasPhase === 'out'
                    ? { opacity: 0, y: -4, scale: 0.994 }
                    : canvasPhase === 'hold'
                    ? { opacity: 0, y: 6, scale: 0.994 }
                    : canvasPhase === 'in'
                    ? { opacity: 1, y: 0, scale: 1 }
                    : { opacity: 1, y: 0, scale: 1 }
                }
                transition={
                  canvasPhase === 'hold' || canvasPhase === 'idle'
                    ? { duration: 0 }
                    : canvasPhase === 'out'
                    ? {
                        duration:
                          lastTransition === 'eclipse'
                            ? Math.max(0.08, +(blurTimings.outSec * 0.72).toFixed(3))
                            : lastTransition === 'notebook'
                            ? noteSwitchTimings.notebookOutSec
                            : lastTransition === 'section'
                            ? noteSwitchTimings.sectionOutSec
                            : noteSwitchTimings.pageOutSec,
                        ease: [0.32, 0, 0.24, 1],
                      }
                    : {
                        duration:
                          lastTransition === 'eclipse'
                            ? Math.max(0.2, +(blurTimings.inSec * 0.56).toFixed(3))
                            : lastTransition === 'notebook'
                            ? noteSwitchTimings.notebookInSec
                            : lastTransition === 'section'
                            ? noteSwitchTimings.sectionInSec
                            : noteSwitchTimings.pageInSec,
                        ease: [0.22, 1, 0.36, 1],
                      }
                }
                style={{
                  transformOrigin: 'center top',
                  willChange: canvasPhase === 'idle' ? 'auto' : 'opacity, transform',
                  pointerEvents:
                    canvasPhase === 'out' || canvasPhase === 'hold' ? 'none' : 'auto',
                }}
                className="w-full h-full"
              >
              <div
                ref={contentScrollRef}
                data-onenote-canvas="true"
                data-onenote-read-mode={isReadMode ? 'true' : undefined}
                className="w-full h-full overflow-y-auto overflow-x-hidden [scroll-behavior:auto] overscroll-contain onenote-editor-canvas onenote-scroll-stage"
              >
              {(() => {
                const activePageNativeScale = isOneNoteFontNativeSizeCssActive(
                  currentPage?.fontFamily,
                  customFonts
                )
                  ? 1
                  : resolveOneNoteFontNativeScale(currentPage?.fontFamily, customFonts);
                const effectivePageFontScale =
                  (currentPage?.fontSizeScale ?? 1) * activePageNativeScale;
                const hasEffectivePageFontScale =
                  Math.abs(effectivePageFontScale - 1) > 0.001;
                return (
              <div
                ref={contentInnerRef}
                onMouseUp={handleCanvasPointerUp}
                style={{
                  ...resolvePageMarginVars(currentPage?.pageMargin),
                  ...(highlighterMode === 'draw'
                    ? ({
                        '--onenote-active-hl': hexToRgba(highlighterColor, darkMode ? 0.46 : 0.56),
                      } as React.CSSProperties)
                    : {}),
                  ...(activePageFontCss ? { fontFamily: activePageFontCss } : {}),
                  ...(hasEffectivePageFontScale
                    ? ({ '--onenote-font-scale': String(effectivePageFontScale) } as React.CSSProperties)
                    : {}),
                  ...(typeof currentPage?.letterSpacingEm === 'number'
                    ? { letterSpacing: `${currentPage.letterSpacingEm}em` }
                    : {}),
                  ...(typeof currentPage?.wordSpacingEm === 'number'
                    ? { wordSpacing: `${currentPage.wordSpacingEm}em` }
                    : {}),
                }}
                className={`max-w-5xl xl:max-w-6xl mx-auto px-4 pt-3 pb-10 md:p-10 space-y-2 md:space-y-4 md:pb-28 onenote-eclip5e-reactive${
                  hasEffectivePageFontScale ? ' onenote-scaled-canvas' : ''
                } ${
                  highlighterMode === 'draw'
                    ? 'cursor-crosshair onenote-highlighter-active'
                    : highlighterMode === 'erase'
                    ? 'cursor-crosshair onenote-highlighter-erase'
                    : ''
                }`}
              >
                <div
                  ref={dockShiftColRef}
                  key={`${selectedNotebookId}-${selectedSectionId}-${selectedPageId}`}
                  className="onenote-dock-col space-y-2 md:space-y-4"
                >
                  {!currentNotebook ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center px-4">
                      <div
                        className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4 border"
                        style={{
                          backgroundColor: `${activePalette.primary}15`,
                          borderColor: `${activePalette.primary}35`,
                        }}
                      >
                        <Book className="w-7 h-7" style={{ color: activePalette.primary }} />
                      </div>
                      <h3 className={`text-lg font-bold mb-1.5 ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                        No Notebook in this Workspace
                      </h3>
                      <p className="text-xs text-slate-400 max-w-sm mb-5">
                        Each workspace maintains exclusive notebooks. Create your first notebook to begin drafting.
                      </p>
                      <button
                        type="button"
                        onClick={handleAddNotebook}
                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition shadow-lg hover:scale-105 active:scale-95"
                        style={{
                          backgroundColor: activePalette.primary,
                          color: '#ffffff',
                        }}
                      >
                        <Plus className="w-4 h-4" />
                        <span>Create First Notebook</span>
                      </button>
                    </div>
                  ) : currentPage ? (
                    <>
                      {/* Page Title — invariant input with readOnly in Read Mode for 0px shift */}
                      <input
                        type="text"
                        readOnly={isReadMode}
                        data-onenote-page-title="true"
                        value={currentPage.title}
                        onChange={isReadMode ? undefined : (e) => handleUpdatePageTitle(e.target.value)}
                        onKeyDown={
                          isReadMode
                            ? undefined
                            : (e) => {
                                if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
                                  e.preventDefault();
                                  handleAddBlock('table', 'PAGE_TITLE');
                                }
                              }
                        }
                        className={`w-full text-2xl sm:text-4xl font-extrabold bg-transparent border-b border-transparent focus:outline-none pb-1 md:pb-2 transition ${
                          highlightedSearchBlockId === '__PAGE_TITLE__' ? 'onenote-search-hit-active px-2 -mx-2' : ''
                        } ${
                          isReadMode
                            ? darkMode
                              ? 'text-slate-100 caret-transparent cursor-text select-text'
                              : 'text-slate-900 caret-transparent cursor-text select-text'
                            : darkMode
                            ? 'text-slate-100 hover:border-white/20 focus:border-amber-500'
                            : 'text-slate-900 hover:border-slate-300 focus:border-amber-500'
                        }`}
                        placeholder={isReadMode ? '' : 'Page Title...'}
                      />

                      <div
                        className={`text-[11px] md:text-xs font-mono pb-2 md:pb-4 border-b md:border-b-0 flex items-center gap-2 ${
                          darkMode ? 'text-slate-400 border-white/10' : 'text-slate-600 border-slate-200/80'
                        }`}
                      >
                        <span>Last modified: {currentPage.updatedAt}</span>
                        <span>·</span>
                        <span>{currentPage.blocks.length} blocks</span>
                      </div>

                  {/* Top In-Between + Block Inserter Line (inert spacer in Read Mode keeps 0px scroll jump) */}
                  {canvasReadMode ? (
                    <div aria-hidden="true" className="hidden md:block h-[14px] shrink-0 pointer-events-none" />
                  ) : (
                    <BlockInserterLine
                      inserterId={`top-${currentPage.id}`}
                      darkMode={darkMode}
                      accentColor={currentSection?.color || activePalette.primary}
                      onInsert={(type) => handleAddBlock(type, 'PAGE_TITLE')}
                      subtleAlways={
                        currentPage.blocks.length === 0 ||
                        (isBlockSelectMode && copiedBlocksClipboard.length > 0 && currentPage.blocks.length === 0)
                      }
                      selectMode={isBlockSelectMode}
                      pasteMode={isBlockSelectMode && copiedBlocksClipboard.length > 0}
                      pasteCount={copiedBlocksClipboard.length}
                      onPasteHere={handlePasteBlocksAt}
                    />
                  )}

                  {/* Mobile Empty Page Quick Prompt (< 768px ONLY) */}
                  {!isReadMode && currentPage.blocks.length === 0 && (
                    <div
                      className={`md:hidden my-6 p-5 rounded-2xl border border-dashed text-center space-y-3 ${
                        darkMode
                          ? 'border-white/15 bg-white/[0.02] text-slate-400'
                          : 'border-slate-300 bg-slate-50 text-slate-600'
                      }`}
                    >
                      <p className="text-xs">This page is empty. Tap any block below to start drafting.</p>
                      <button
                        type="button"
                        onClick={() => setMobileInsertSheetOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white shadow-md active:scale-95 transition"
                        style={{ backgroundColor: activePalette.primary }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Insert First Block</span>
                      </button>
                    </div>
                  )}

                  {/* Blocks List — Pointer-tracked GPU reorder with outer collapse exits & inner spring settles */}
                  {(() => {
                    const activeBlocks = draftReorderBlocks ?? currentPage.blocks;
                    return (
                      <div
                        ref={blockListRef}
                        data-onenote-block-list="true"
                        data-onenote-reordering={activeDragLeadId ? 'true' : undefined}
                        className="relative space-y-2.5 md:space-y-0"
                        style={{ overflowAnchor: 'none' }}
                      >
                        <AnimatePresence initial={false} custom={blockExitKind}>
                          {(() => {
                            let runningTopLevelNumbers = 0;
                            const selectedSet =
                              isBlockSelectMode && selectedBlockIds.length > 0
                                ? new Set(selectedBlockIds)
                                : null;
                            const lastBlockIdx = activeBlocks.length - 1;
                            return activeBlocks.map((block, idx) => {
                              let startOffset = 0;
                              if (block.type === 'numbered') {
                                const items =
                                  block.numberedItems && block.numberedItems.length > 0
                                    ? block.numberedItems
                                    : [{ id: '0', text: block.content || '', indent: block.indent || 0 }];
                                const topCount = items.filter((it) => (it.indent ?? (block.indent || 0)) === 0).length;
                                if (block.numberedStyle && block.numberedStyle !== 'number') {
                                  startOffset = typeof block.numberedStart === 'number' ? Math.max(0, block.numberedStart - 1) : 0;
                                  runningTopLevelNumbers = 0;
                                } else if (typeof block.numberedStart === 'number') {
                                  startOffset = Math.max(0, block.numberedStart - 1);
                                  runningTopLevelNumbers = startOffset + Math.max(1, topCount);
                                } else {
                                  startOffset = runningTopLevelNumbers;
                                  runningTopLevelNumbers += Math.max(1, topCount);
                                }
                              } else {
                                runningTopLevelNumbers = 0;
                              }
                              const isSelected = Boolean(selectedSet?.has(block.id));
                              const isDraggedLead = activeDragLeadId === block.id;
                              const isDraggedFollower =
                                Boolean(activeDragLeadId) &&
                                activeDragLeadId !== block.id &&
                                activeDragClusterIds.has(block.id);
                              const isSettlingDrop = settlingDragIds.has(block.id);
                              const isSettlingLead = settlingLeadId === block.id;
                              return (
                                <motion.div
                                  key={block.id}
                                  data-block-slot-id={block.id}
                                  data-dragging-block={
                                    isDraggedLead || isDraggedFollower ? 'true' : undefined
                                  }
                                  custom={blockExitKind}
                                  variants={BLOCK_EXIT_VARIANTS}
                                  initial={false}
                                  exit="exit"
                                  className={`relative ${
                                    isDraggedLead || isSettlingLead
                                      ? 'z-50'
                                      : isDraggedFollower || isSettlingDrop
                                      ? 'z-40'
                                      : ''
                                  }`}
                                >
                                  <NoteBlockItem
                                    block={block}
                                    darkMode={darkMode}
                                    themeColor={currentSection?.color || activePalette.primary}
                                    userThemeColor={activePalette.primary}
                                    isWorkspaceEntering={
                                      (block.id === newlyAddedBlockId || newlyAddedBlockIds.has(block.id)) &&
                                      isWorkspaceEntering
                                    }
                                    isNewlyAdded={
                                      block.id === newlyAddedBlockId || newlyAddedBlockIds.has(block.id)
                                    }
                                    isSearchHit={highlightedSearchBlockId === block.id}
                                    canVirtualizeOffscreen={false}
                                    isReadMode={canvasReadMode}
                                    isDraggedLead={isDraggedLead}
                                    isDraggedFollower={isDraggedFollower}
                                    isSettlingDrop={isSettlingDrop}
                                    registerBlockMotionY={registerBlockMotionY}
                                    onBlockDragPointerDown={handleBlockDragPointerDown}
                                    isSelectMode={isBlockSelectMode}
                                    isBlockSelected={isSelected}
                                    selectedBlockCount={isSelected ? selectedBlockIds.length : 0}
                                    isMobileHoldControlsVisible={mobileHeldBlockId === block.id}
                                    onActivateMobileHold={handleActivateMobileHold}
                                    onDismissMobileHold={handleDismissMobileHold}
                                    pasteMode={isBlockSelectMode && copiedBlocksClipboard.length > 0}
                                    pasteCount={copiedBlocksClipboard.length}
                                    onToggleBlockSelect={handleToggleBlockSelect}
                                    onPasteAfterBlock={handlePasteBlocksAt}
                                    canMoveUp={idx > 0}
                                    canMoveDown={idx < lastBlockIdx}
                                    numberedStartOffset={startOffset}
                                    highlighterMode={highlighterMode}
                                    highlighterColor={highlighterColor}
                                    customFonts={customFonts}
                                    pageFontFamily={currentPage.fontFamily}
                                    pageFontSizeScale={currentPage.fontSizeScale ?? 1}
                                    fontCapsVersion={fontCapsVersion}
                                    onTextSelect={setActiveSelection}
                                    onApplyInlineShortcut={handleApplyInlineShortcut}
                                    onMoveBlock={handleMoveBlock}
                                    onUpdateContent={handleUpdateBlockContent}
                                    onUpdateBlock={handleUpdateBlock}
                                    onToggleTodo={handleToggleTodo}
                                    onDelete={handleDeleteBlock}
                                    onInsertBlockAfter={handleInsertBlockAfter}
                                    onInsertBlocksAfter={handleInsertBlocksAfter}
                                    onDetachCompanionBlock={handleDetachCompanionBlock}
                                    onOpenImageCrop={handleOpenImageCrop}
                                    onContextMenu={handleBlockContextMenu}
                                  />
                                </motion.div>
                              );
                            });
                          })()}
                        </AnimatePresence>
                      </div>
                    );
                  })()}
                </>
              ) : (
                <div className="text-center py-20 text-slate-500 text-sm">
                  Select or create a page to begin drafting.
                </div>
              )}
                </div>
              </div>
              );
              })()}
              </div>
              </motion.div>

              {/* Active Highlighter Pen Floating Indicator Pill */}
              {!isReadMode && highlighterMode !== 'off' && (
                <div
                  data-onenote-highlighter-ui="true"
                  onMouseDown={(e) => e.preventDefault()}
                  className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center flex-wrap justify-center gap-2 px-3 py-1.5 rounded-full border backdrop-blur-md shadow-2xl text-xs select-none max-w-[calc(100vw-2rem)] ${
                    darkMode
                      ? 'bg-slate-950/90 border-white/15 text-slate-200 shadow-black/70'
                      : 'bg-white/95 border-slate-200 text-slate-800 shadow-slate-400/30'
                  }`}
                >
                  <Highlighter
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: highlighterMode === 'erase' ? '#fb7185' : highlighterColor }}
                  />
                  <span className="font-semibold whitespace-nowrap">
                    {highlighterMode === 'erase'
                      ? 'Highlight Eraser · Click or drag'
                      : 'Highlighter Pen · Select any text'}
                  </span>
                  <div className="hidden sm:flex items-center gap-1 pl-1 border-l border-white/10">
                    {ONENOTE_HIGHLIGHT_COLORS.map((swatch) => (
                      <button
                        key={swatch.id}
                        type="button"
                        onClick={() => handleHighlighterSwatchClick(swatch.value)}
                        className={`w-3.5 h-3.5 rounded-full cursor-pointer transition hover:scale-115 ${
                          highlighterMode === 'draw' && highlighterColor === swatch.value
                            ? 'ring-2 ring-white scale-110'
                            : 'opacity-80'
                        }`}
                        style={{ backgroundColor: swatch.dotBg }}
                        title={swatch.label}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setHighlighterMode((prev) => (prev === 'erase' ? 'draw' : 'erase'))
                      }
                      className={`p-1 rounded-full transition cursor-pointer ${
                        highlighterMode === 'erase'
                          ? 'bg-rose-500/25 text-rose-300'
                          : 'text-slate-400 hover:text-white'
                      }`}
                      title="Toggle Highlight Eraser"
                    >
                      <Eraser className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHighlighterMode('off')}
                    className={`ml-1 px-2 py-0.5 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                      darkMode
                        ? 'bg-white/10 hover:bg-white/20 text-white'
                        : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                    }`}
                  >
                    Done
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* PORTALED MOBILE 2-COLUMN INSERT BLOCK BOTTOM SHEET (< 768px ONLY) */}
      {mobileInsertSheetOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[240] md:hidden flex items-end">
            <div
              onClick={() => setMobileInsertSheetOpen(false)}
              className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            />
            <div
              className={`relative z-10 w-full rounded-t-3xl border-t shadow-2xl px-4 pt-3 ${
                darkMode
                  ? 'bg-slate-950/98 border-white/15 text-slate-100'
                  : 'bg-white/98 border-slate-200 text-slate-900'
              }`}
              style={{
                paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))',
              }}
            >
              <div className="w-10 h-1 rounded-full bg-slate-500/40 mx-auto mb-3" />
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-bold">Insert Block</h3>
                  <p className="text-[11px] text-slate-400">Add content to {currentPage?.title || 'this page'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileInsertSheetOpen(false)}
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                    darkMode ? 'border-white/10 bg-white/5 text-slate-300' : 'border-slate-200 bg-slate-100 text-slate-600'
                  }`}
                  aria-label="Close Insert Block Sheet"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 max-h-[58dvh] overflow-y-auto custom-scrollbar pb-1">
                {INLINE_BLOCK_OPTIONS.map((opt) => (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => {
                      handleAddBlock(opt.type);
                      setMobileInsertSheetOpen(false);
                    }}
                    className={`min-h-[48px] px-3.5 py-2.5 rounded-2xl border flex items-center gap-2.5 text-left text-xs font-semibold transition active:scale-[0.97] ${
                      darkMode
                        ? 'bg-white/[0.04] border-white/10 text-slate-100 active:bg-white/12'
                        : 'bg-slate-50 border-slate-200 text-slate-800 active:bg-slate-200'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${opt.accentClass} ${
                        darkMode ? 'bg-white/[0.06]' : 'bg-white shadow-xs'
                      }`}
                    >
                      {opt.renderIcon()}
                    </span>
                    <span className="truncate">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Floating Selection Formatting Bar (applies Markdown, Color & Highlight strictly to selected text) */}
      {!isReadMode &&
        activeSelection &&
        highlighterMode === 'off' &&
        !blockContextMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-onenote-selection-toolbar="true"
            onMouseDown={(e) => e.preventDefault()}
            className={`fixed z-[140] flex items-center gap-1 px-2 py-1.5 rounded-2xl border backdrop-blur-md shadow-2xl select-none text-xs animate-in fade-in zoom-in-95 duration-100 ${
              darkMode
                ? 'bg-slate-950/95 border-white/15 text-slate-200 shadow-black/80'
                : 'bg-white/95 border-slate-200 text-slate-800 shadow-slate-400/35'
            }`}
            style={{
              top: `${Math.max(10, activeSelection.rect.top > 72 ? activeSelection.rect.top - 52 : activeSelection.rect.top + 36)}px`,
              left: `${Math.max(
                12,
                Math.min(
                  activeSelection.rect.left + activeSelection.rect.width / 2 - 210,
                  window.innerWidth - 436
                )
              )}px`,
            }}
          >
            {/* Inline Markdown buttons */}
            <button
              type="button"
              title="Bold (Ctrl+B)"
              onClick={() => applyFormatToSelection(activeSelection, { type: 'bold' })}
              className="p-1.5 rounded-lg hover:bg-white/10 transition cursor-pointer"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Italic (Ctrl+I)"
              onClick={() => applyFormatToSelection(activeSelection, { type: 'italic' })}
              className="p-1.5 rounded-lg hover:bg-white/10 transition cursor-pointer"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Strikethrough (Ctrl+Shift+X)"
              onClick={() => applyFormatToSelection(activeSelection, { type: 'strike' })}
              className="p-1.5 rounded-lg hover:bg-white/10 transition cursor-pointer"
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Inline Code (Ctrl+E)"
              onClick={() => applyFormatToSelection(activeSelection, { type: 'code' })}
              className="p-1.5 rounded-lg hover:bg-white/10 transition cursor-pointer"
            >
              <Code className="w-3.5 h-3.5" />
            </button>

            <div className={`w-px h-4 mx-0.5 ${darkMode ? 'bg-white/15' : 'bg-slate-200'}`} />

            {/* Selected Text Color Swatches */}
            <div className="flex items-center gap-1.5 px-0.5" title="Selected Text Color">
              <span className="text-[10px] font-mono opacity-60 pr-0.5">A</span>
              <div className="grid grid-cols-7 gap-1">
                {ONENOTE_TEXT_COLORS.map((sw) => (
                  <button
                    key={sw.id}
                    type="button"
                    title={`Text ${sw.label}`}
                    onClick={() =>
                      applyFormatToSelection(activeSelection, { type: 'color', value: sw.value })
                    }
                    className="w-3.5 h-3.5 rounded-full border border-white/20 hover:scale-120 active:scale-95 transition cursor-pointer"
                    style={{ backgroundColor: sw.dotBg }}
                  />
                ))}
              </div>
            </div>

            <div className={`w-px h-6 mx-0.5 ${darkMode ? 'bg-white/15' : 'bg-slate-200'}`} />

            {/* Selected Text Highlight Swatches */}
            <div className="flex items-center gap-1.5 px-0.5" title="Highlight Selection">
              <Highlighter className="w-3 h-3 opacity-70" />
              <div className="grid grid-cols-6 gap-1">
                {ONENOTE_HIGHLIGHT_COLORS.map((sw) => (
                  <button
                    key={sw.id}
                    type="button"
                    title={`Highlight ${sw.label}`}
                    onClick={() =>
                      applyFormatToSelection(activeSelection, { type: 'highlight', value: sw.value })
                    }
                    className="w-3.5 h-3.5 rounded-sm border border-black/20 hover:scale-120 active:scale-95 transition cursor-pointer"
                    style={{ backgroundColor: sw.dotBg }}
                  />
                ))}
              </div>
            </div>

            <div className={`w-px h-4 mx-0.5 ${darkMode ? 'bg-white/15' : 'bg-slate-200'}`} />

            <button
              type="button"
              title="Clear inline formatting on selection"
              onClick={() => applyFormatToSelection(activeSelection, { type: 'clear' })}
              className="p-1.5 rounded-lg hover:bg-rose-500/20 hover:text-rose-300 transition cursor-pointer"
            >
              <RemoveFormatting className="w-3.5 h-3.5" />
            </button>
          </div>,
          document.body
        )}

      {/* Right-click Formatting Context Menu (selection-aware: applies to highlighted text when selected) */}
      {blockContextMenu && (
        <div
          data-onenote-context-menu="true"
          className={`fixed z-[130] w-64 rounded-2xl border p-1.5 shadow-2xl backdrop-blur-md select-none text-xs animate-in fade-in zoom-in-95 duration-100 ${
            darkMode
              ? 'bg-slate-950/95 border-white/20 text-slate-200 shadow-black/80'
              : 'bg-white/95 border-slate-200 text-slate-800 shadow-slate-400/40'
          }`}
          style={{
            top: `${typeof window !== 'undefined' ? Math.max(8, Math.min(blockContextMenu.y, window.innerHeight - 490)) : blockContextMenu.y}px`,
            left: `${typeof window !== 'undefined' ? Math.max(8, Math.min(blockContextMenu.x, window.innerWidth - 268)) : blockContextMenu.x}px`,
          }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold border-b border-white/10 mb-1 flex items-center justify-between">
            <span>{blockContextMenu.selection ? 'Selection Format' : 'Block Formatting'}</span>
            <span className="font-semibold text-amber-400">
              {blockContextMenu.selection ? 'Selected Text' : 'Whole Block'}
            </span>
          </div>

          {/* Inline Text Styles */}
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() =>
                handleFormatActionFromMenu(
                  blockContextMenu.block,
                  { type: 'bold' },
                  blockContextMenu.selection
                )
              }
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-left transition font-bold cursor-pointer"
            >
              <span>Bold Text</span>
              <span className="text-[10px] font-mono opacity-50">**bold**</span>
            </button>
            <button
              type="button"
              onClick={() =>
                handleFormatActionFromMenu(
                  blockContextMenu.block,
                  { type: 'italic' },
                  blockContextMenu.selection
                )
              }
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-left transition italic cursor-pointer"
            >
              <span>Italic Text</span>
              <span className="text-[10px] font-mono opacity-50">*italic*</span>
            </button>
            <button
              type="button"
              onClick={() =>
                handleFormatActionFromMenu(
                  blockContextMenu.block,
                  { type: 'strike' },
                  blockContextMenu.selection
                )
              }
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-left transition line-through cursor-pointer"
            >
              <span>Strikethrough</span>
              <span className="text-[10px] font-mono opacity-50">~~strike~~</span>
            </button>
            <button
              type="button"
              onClick={() =>
                handleFormatActionFromMenu(
                  blockContextMenu.block,
                  { type: 'code' },
                  blockContextMenu.selection
                )
              }
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-left transition font-mono cursor-pointer"
            >
              <span>Inline Code</span>
              <span className="text-[10px] font-mono opacity-50">`code`</span>
            </button>
          </div>

          <div className="h-px bg-white/10 my-1" />

          {/* Text Color Swatches (applies to selection when highlighted, else whole block) */}
          <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-slate-400 font-semibold flex items-center justify-between">
            <span>{blockContextMenu.selection ? 'Selection Color' : 'Text Color'}</span>
            {(blockContextMenu.selection || blockContextMenu.block.textColor) && (
              <button
                type="button"
                onClick={() => {
                  if (blockContextMenu.selection) {
                    applyFormatToSelection(blockContextMenu.selection, { type: 'color', value: null });
                  } else {
                    handleUpdateBlock(blockContextMenu.block.id, { textColor: undefined });
                  }
                  setBlockContextMenu(null);
                }}
                className="text-[9px] text-amber-400 hover:underline cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
          <div className="grid grid-cols-7 gap-1.5 px-2.5 py-1 justify-items-center">
            {ONENOTE_TEXT_COLORS.map((swatch) => (
              <button
                key={swatch.id}
                type="button"
                title={swatch.label}
                onClick={() => {
                  if (blockContextMenu.selection) {
                    applyFormatToSelection(blockContextMenu.selection, {
                      type: 'color',
                      value: swatch.value,
                    });
                  } else {
                    handleUpdateBlock(blockContextMenu.block.id, { textColor: swatch.value });
                  }
                  setBlockContextMenu(null);
                }}
                className={`w-5 h-5 rounded-full border transition hover:scale-110 active:scale-95 cursor-pointer ${
                  !blockContextMenu.selection && blockContextMenu.block.textColor === swatch.value
                    ? 'ring-2 ring-white ring-offset-1 ring-offset-slate-950 scale-105'
                    : 'border-white/20'
                }`}
                style={{ backgroundColor: swatch.dotBg }}
              />
            ))}
          </div>

          {/* Highlight Color Swatches */}
          <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-slate-400 font-semibold flex items-center justify-between">
            <span>Highlight</span>
            <button
              type="button"
              onClick={() =>
                handleFormatActionFromMenu(
                  blockContextMenu.block,
                  { type: 'highlight', value: null },
                  blockContextMenu.selection
                )
              }
              className="text-[9px] text-amber-400 hover:underline cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="grid grid-cols-6 gap-1.5 px-2.5 py-1 justify-items-center">
            {ONENOTE_HIGHLIGHT_COLORS.map((swatch) => (
              <button
                key={swatch.id}
                type="button"
                title={`Highlight ${swatch.label}`}
                onClick={() =>
                  handleFormatActionFromMenu(
                    blockContextMenu.block,
                    { type: 'highlight', value: swatch.value },
                    blockContextMenu.selection
                  )
                }
                className="w-5 h-5 rounded-md border border-black/25 transition hover:scale-110 active:scale-95 cursor-pointer"
                style={{ backgroundColor: swatch.dotBg }}
              />
            ))}
          </div>

          {blockContextMenu.selection && (
            <button
              type="button"
              onClick={() =>
                handleFormatActionFromMenu(
                  blockContextMenu.block,
                  { type: 'clear' },
                  blockContextMenu.selection
                )
              }
              className="w-full mt-0.5 flex items-center justify-between px-2.5 py-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-slate-200 text-[11px] transition cursor-pointer"
            >
              <span>Clear Selection Formatting</span>
              <RemoveFormatting className="w-3 h-3" />
            </button>
          )}

          {/* Font Family Style Selection */}
          <div className="h-px bg-white/10 my-1" />
          <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-slate-400 font-semibold flex items-center justify-between">
            <span>Font Style</span>
            <button
              type="button"
              onClick={() => {
                setFontModalTarget({
                  blockId: blockContextMenu.block.id,
                  currentFontId: blockContextMenu.block.fontFamily || currentPage?.fontFamily || 'default',
                });
                setIsFontModalOpen(true);
                setBlockContextMenu(null);
              }}
              className="text-[9px] text-violet-400 hover:underline cursor-pointer normal-case font-sans font-semibold"
            >
              Google / Custom Fonts…
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1 px-2 py-0.5">
            {[
              { id: 'default', label: 'Sans', fontClass: 'font-sans' },
              { id: 'mono', label: 'Mono', fontClass: 'font-mono' },
              { id: 'serif', label: 'Serif', fontClass: 'font-serif' },
              { id: 'display', label: 'Display', fontClass: 'font-sans font-semibold tracking-tight' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  handleUpdateBlock(blockContextMenu.block.id, {
                    fontFamily: f.id,
                  });
                  setBlockContextMenu(null);
                }}
                className={`px-1.5 py-1 rounded-md text-[11px] text-center border transition cursor-pointer ${f.fontClass} ${
                  (blockContextMenu.block.fontFamily || 'default') === f.id
                    ? 'border-amber-400 bg-amber-400/20 text-amber-300 font-bold'
                    : darkMode
                    ? 'border-white/10 bg-white/5 hover:bg-white/10 text-slate-300'
                    : 'border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="h-px bg-white/10 my-1" />

          {/* Bullets & Lists Formatting */}
          <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-slate-400 font-semibold flex items-center justify-between">
            <span>Bullets</span>
            <span className="text-[10px] text-amber-400 font-mono">List Type</span>
          </div>
          <div className="space-y-0.5">
            {(blockContextMenu.block.type === 'h1' ||
              blockContextMenu.block.type === 'h2' ||
              blockContextMenu.block.type === 'h3' ||
              blockContextMenu.block.type === 'h4') && (
              <button
                type="button"
                onClick={() => {
                  handleUpdateBlock(blockContextMenu.block.id, {
                    bulleted: !blockContextMenu.block.bulleted,
                  });
                  setBlockContextMenu(null);
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-left transition cursor-pointer ${
                  blockContextMenu.block.bulleted ? 'text-amber-400 font-bold bg-amber-400/10' : ''
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: activePalette.primary }}
                  />
                  <span>
                    {blockContextMenu.block.bulleted ? 'Remove Heading Bullet' : 'Add Bullet to Heading'}
                  </span>
                </div>
                <span className="text-[10px] font-mono opacity-40">• H</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleConvertBlockType(blockContextMenu.block, 'bullet')}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-left transition cursor-pointer ${
                blockContextMenu.block.type === 'bullet' ? 'text-amber-400 font-bold bg-amber-400/10' : ''
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                <span>Bullet List</span>
              </div>
              <span className="text-[10px] font-mono opacity-40">• item</span>
            </button>
            <button
              type="button"
              onClick={() => handleConvertBlockType(blockContextMenu.block, 'numbered')}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-left transition cursor-pointer ${
                blockContextMenu.block.type === 'numbered' ? 'text-amber-400 font-bold bg-amber-400/10' : ''
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono font-bold text-amber-400">1.</span>
                <span>Numbered List</span>
              </div>
              <span className="text-[10px] font-mono opacity-40">1. 2. 3.</span>
            </button>
            <button
              type="button"
              onClick={() => handleConvertBlockType(blockContextMenu.block, 'todo')}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-left transition cursor-pointer ${
                blockContextMenu.block.type === 'todo' ? 'text-amber-400 font-bold bg-amber-400/10' : ''
              }`}
            >
              <div className="flex items-center gap-2">
                <CheckSquare className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>To-Do Checklist</span>
              </div>
              <span className="text-[10px] font-mono opacity-40">[ ] todo</span>
            </button>
            {blockContextMenu.block.type !== 'paragraph' && (
              <button
                type="button"
                onClick={() => handleConvertBlockType(blockContextMenu.block, 'paragraph')}
                className="w-full flex items-center justify-between px-2.5 py-1 rounded-lg hover:bg-white/10 text-left transition text-slate-400 hover:text-slate-200 text-[11px] cursor-pointer"
              >
                <span>Clear list format</span>
                <span className="text-[10px] font-mono opacity-50">Plain text</span>
              </button>
            )}
          </div>

          <div className="h-px bg-white/10 my-1" />

          {/* Indent Actions */}
          <div className="grid grid-cols-2 gap-1 px-1">
            <button
              type="button"
              onClick={() => handleChangeIndent(blockContextMenu.block, 1)}
              className="px-2 py-1.5 rounded-lg hover:bg-white/10 text-center transition font-mono text-[11px]"
            >
              + Indent (Tab)
            </button>
            <button
              type="button"
              onClick={() => handleChangeIndent(blockContextMenu.block, -1)}
              className="px-2 py-1.5 rounded-lg hover:bg-white/10 text-center transition font-mono text-[11px]"
            >
              - Outdent
            </button>
          </div>

          <div className="h-px bg-white/10 my-1" />

          {/* Delete Block */}
          <button
            type="button"
            onClick={() => {
              handleDeleteBlock(blockContextMenu.block.id);
              setBlockContextMenu(null);
            }}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-rose-500/20 text-rose-400 text-left transition font-semibold cursor-pointer"
          >
            <span>Delete Block</span>
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Sleek Liquid Glass Delete Confirmation Modal (Page / Section / Notebook) with smooth blur-in & blur-out */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {(() => {
              const activeDeleteModal = pageToDelete
                ? {
                    kind: 'page' as const,
                    key: `delete-page-${pageToDelete.id}`,
                    heading: 'Delete Page?',
                    confirmLabel: 'Delete Page',
                    itemLabel: 'Page',
                    itemTitle: pageToDelete.title,
                    description:
                      'All blocks, diagrams, tables, and notes inside this page will be permanently removed.',
                    Icon: FileText,
                    onCancel: () => setPageToDelete(null),
                    onConfirm: handleConfirmDeletePage,
                  }
                : sectionToDelete
                ? {
                    kind: 'section' as const,
                    key: `delete-section-${sectionToDelete.id}`,
                    heading: 'Delete Section?',
                    confirmLabel: 'Delete Section',
                    itemLabel: 'Section',
                    itemTitle: sectionToDelete.title,
                    description:
                      'All pages and notes stored inside this section will be permanently removed.',
                    Icon: Folder,
                    onCancel: () => setSectionToDelete(null),
                    onConfirm: handleConfirmDeleteSection,
                  }
                : notebookToDelete
                ? {
                    kind: 'notebook' as const,
                    key: `delete-notebook-${notebookToDelete.id}`,
                    heading: 'Delete Notebook?',
                    confirmLabel: 'Delete Notebook',
                    itemLabel: 'Notebook',
                    itemTitle: notebookToDelete.title,
                    description:
                      'All sections, pages, and notes inside this notebook will be permanently removed.',
                    Icon: Book,
                    onCancel: () => setNotebookToDelete(null),
                    onConfirm: handleConfirmDeleteNotebook,
                  }
                : null;

              if (!activeDeleteModal) return null;
              const ItemIcon = activeDeleteModal.Icon;

              return (
                <motion.div
                  key={activeDeleteModal.key}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{
                    duration: Math.max(0.14, blurTimings.eclipseOutSec),
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  onClick={activeDeleteModal.onCancel}
                  className={`fixed inset-0 z-[260] flex items-center justify-center p-4 backdrop-blur-md ${
                    darkMode ? 'bg-black/60' : 'bg-slate-900/35'
                  }`}
                >
                  <motion.div
                    initial={{ opacity: 0, filter: 'blur(16px)', scale: 0.93, y: 12 }}
                    animate={{ opacity: 1, filter: 'blur(0px)', scale: 1, y: 0 }}
                    exit={{ opacity: 0, filter: 'blur(16px)', scale: 0.95, y: 8 }}
                    transition={{
                      duration: blurTimings.eclipseInSec,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className={`relative w-full max-w-md rounded-3xl border p-6 backdrop-blur-2xl overflow-hidden ${
                      darkMode
                        ? 'bg-[#0b101d]/86 text-slate-100 border-white/15'
                        : 'bg-white/88 text-slate-900 border-slate-200/90'
                    }`}
                    style={{
                      borderColor: darkMode
                        ? 'rgba(244, 63, 94, 0.34)'
                        : 'rgba(225, 29, 72, 0.28)',
                      boxShadow: darkMode
                        ? `0 28px 70px -16px rgba(0, 0, 0, 0.85), 0 0 36px -10px rgba(244, 63, 94, 0.28), 0 0 24px -12px ${activePalette.primary}30, inset 0 1px 0 rgba(255, 255, 255, 0.16)`
                        : `0 24px 60px -16px rgba(15, 23, 42, 0.22), 0 0 28px -10px rgba(225, 29, 72, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.95)`,
                    }}
                    role="dialog"
                    aria-modal="true"
                    aria-label={activeDeleteModal.heading}
                  >
                    {/* Liquid Glass Specular Rim & Ambient Glow */}
                    <div
                      className="pointer-events-none absolute inset-x-6 top-0 h-px opacity-80"
                      style={{
                        background:
                          'linear-gradient(90deg, transparent, rgba(255,255,255,0.45), rgba(251,113,133,0.45), transparent)',
                      }}
                    />
                    <div
                      className="pointer-events-none absolute -top-14 -left-12 w-36 h-36 rounded-full blur-3xl opacity-25"
                      style={{
                        background: `radial-gradient(circle, #f43f5e 0%, ${activePalette.primary} 75%, transparent 100%)`,
                      }}
                    />

                    {/* Header */}
                    <div className="relative flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
                            darkMode
                              ? 'bg-rose-500/15 border-rose-400/35 text-rose-400'
                              : 'bg-rose-50 border-rose-200 text-rose-600'
                          }`}
                          style={{
                            boxShadow: darkMode
                              ? '0 0 20px -4px rgba(244, 63, 94, 0.45), inset 0 1px 0 rgba(255,255,255,0.18)'
                              : '0 6px 16px -6px rgba(225, 29, 72, 0.25)',
                          }}
                        >
                          <AlertTriangle className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3
                            className={`text-base font-bold tracking-tight ${
                              darkMode ? 'text-white' : 'text-slate-900'
                            }`}
                          >
                            {activeDeleteModal.heading}
                          </h3>
                          <p
                            className={`text-[11px] font-mono mt-0.5 ${
                              darkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            Permanent action · Cannot be undone
                          </p>
                        </div>
                      </div>
                      <motion.button
                        whileHover={{ scale: 1.08 }}
                        whileTap={{ scale: 0.92 }}
                        type="button"
                        onClick={activeDeleteModal.onCancel}
                        className={`p-1.5 rounded-xl transition cursor-pointer shrink-0 ${
                          darkMode
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-400 hover:text-slate-800 hover:bg-slate-900/5'
                        }`}
                        aria-label="Close confirmation"
                      >
                        <X className="w-4 h-4" />
                      </motion.button>
                    </div>

                    {/* Target Item Liquid Preview Card */}
                    <div
                      className={`relative mt-4 px-3.5 py-3 rounded-2xl border flex items-center gap-3 ${
                        darkMode
                          ? 'bg-white/[0.04] border-white/10'
                          : 'bg-slate-100/75 border-slate-200/80'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                          darkMode
                            ? 'bg-rose-500/12 border-rose-400/25 text-rose-300'
                            : 'bg-rose-50 border-rose-200 text-rose-600'
                        }`}
                      >
                        <ItemIcon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-[9.5px] font-mono uppercase tracking-[0.14em] font-semibold ${
                            darkMode ? 'text-rose-300/80' : 'text-rose-600/80'
                          }`}
                        >
                          {activeDeleteModal.itemLabel}
                        </p>
                        <p
                          className={`text-xs font-semibold truncate mt-0.5 ${
                            darkMode ? 'text-white' : 'text-slate-900'
                          }`}
                        >
                          {activeDeleteModal.itemTitle}
                        </p>
                      </div>
                    </div>

                    <p
                      className={`relative mt-3.5 text-xs leading-relaxed ${
                        darkMode ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {activeDeleteModal.description}
                    </p>

                    {/* Action Buttons */}
                    <div
                      className={`relative flex items-center justify-end gap-2.5 mt-5 pt-4 border-t ${
                        darkMode ? 'border-white/10' : 'border-slate-200/80'
                      }`}
                    >
                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.97 }}
                        type="button"
                        onClick={activeDeleteModal.onCancel}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                          darkMode
                            ? 'bg-white/[0.05] border-white/12 text-slate-200 hover:bg-white/12 hover:text-white'
                            : 'bg-slate-100/90 border-slate-200 text-slate-700 hover:bg-slate-200/80 hover:text-slate-950'
                        }`}
                      >
                        Cancel
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.96 }}
                        type="button"
                        onClick={activeDeleteModal.onConfirm}
                        className="px-4 py-2 rounded-xl text-xs font-bold text-white transition cursor-pointer flex items-center gap-1.5 border border-rose-400/40"
                        style={{
                          background: 'linear-gradient(135deg, #f43f5e, #e11d48)',
                          boxShadow:
                            '0 10px 24px -6px rgba(225, 29, 72, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.25)',
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{activeDeleteModal.confirmLabel}</span>
                      </motion.button>
                    </div>
                  </motion.div>
                </motion.div>
              );
            })()}
          </AnimatePresence>,
          document.body
        )}

      {/* Custom Fonts & Google Fonts Manager Modal */}
      {(() => {
        const liveTargetBlock =
          fontModalTarget === 'page'
            ? null
            : currentPage?.blocks.find((b) => b.id === fontModalTarget.blockId) ?? null;
        const modalTypography: OneNoteTypographySettings =
          fontModalTarget === 'page'
            ? {
                fontSizeScale: currentPage?.fontSizeScale ?? 1,
                letterSpacingEm: currentPage?.letterSpacingEm ?? 0,
                wordSpacingEm: currentPage?.wordSpacingEm ?? 0,
              }
            : {
                fontSizeScale: liveTargetBlock?.fontSizeScale ?? currentPage?.fontSizeScale ?? 1,
                letterSpacingEm: liveTargetBlock?.letterSpacingEm ?? currentPage?.letterSpacingEm ?? 0,
                wordSpacingEm: liveTargetBlock?.wordSpacingEm ?? currentPage?.wordSpacingEm ?? 0,
              };
        return (
          <OneNoteFontModal
            isOpen={isFontModalOpen}
            onClose={() => setIsFontModalOpen(false)}
            activeFontId={
              fontModalTarget === 'page'
                ? currentPage?.fontFamily || 'default'
                : liveTargetBlock?.fontFamily || fontModalTarget.currentFontId
            }
            onSelectFont={handleSelectFontFromModal}
            typography={modalTypography}
            onChangeTypography={handleUpdateTypographyFromModal}
            customFonts={customFonts}
            onAddCustomFont={handleAddCustomFont}
            onUpdateCustomFont={handleUpdateCustomFont}
            onDeleteCustomFont={handleDeleteCustomFont}
            darkMode={darkMode}
            activePalette={activePalette}
            scopeLabel={fontModalTarget === 'page' ? 'Current Page' : 'Selected Block'}
          />
        );
      })()}

      {/* Interactive Image Crop Studio Modal */}
      {cropModalState && (
        <OneNoteImageCropModal
          isOpen={Boolean(cropModalState)}
          imageUrl={cropModalState.imageUrl}
          darkMode={darkMode}
          accentColor={currentSection?.color || activePalette.primary}
          onClose={() => setCropModalState(null)}
          onApplyCrop={(croppedDataUrl) => {
            cropModalState.onApply(croppedDataUrl);
            setCropModalState(null);
          }}
        />
      )}

      {/* Seamless Edit <-> Read Mode Optical Frosted Blur Transition Overlay */}
      <ReadModeTransitionOverlay
        transition={readModeTransition}
        darkMode={darkMode}
        activePalette={activePalette}
      />
    </>
  );
});

export const OneNoteWorkspace: React.FC<OneNoteWorkspaceProps> = React.memo(({
  standalone = false,
  transitionMode = 'slide',
  isDormant = false,
  ...bodyProps
}) => {
  const { isOpen, activePalette, darkMode } = bodyProps;
  const className = `${
    standalone
      ? 'relative flex-1 min-h-0 w-full h-full flex overflow-hidden'
      : `fixed inset-0 ${isOpen ? 'z-[52]' : 'z-50'} h-[100dvh] md:h-auto flex ${
          transitionMode === 'frost' ? '' : 'hyprland-slide'
        } ${isDormant && !isOpen ? 'hyprland-dormant' : ''} ${
          isOpen
            ? `translate-x-0 pointer-events-auto visible ${
                transitionMode === 'slide' ? 'opacity-100 frost-edge' : ''
              }`
            : `${
                transitionMode === 'frost' ? '' : 'translate-x-[100%] opacity-0'
              } pointer-events-none invisible`
        }`
  } ${darkMode ? 'text-slate-100' : 'text-slate-900'}`;

  return (
    <WindowBlurMotionSurface
      stage="onenote"
      rootAttrName="data-onenote-root"
      standalone={standalone}
      isOpen={isOpen}
      transitionMode={transitionMode}
      className={className}
      style={standalone ? undefined : { backgroundColor: darkMode ? activePalette.bgDark : '#f8fafc' }}
    >
      <OneNoteWorkspaceBody {...bodyProps} standalone={standalone} transitionMode={transitionMode} isDormant={isDormant} />
    </WindowBlurMotionSurface>
  );
}, (prev, next) => {
  // While hidden/dormant in the background, skip all workspace/notebook/phase re-renders;
  // as soon as isOpen flips to true, React renders with the exact latest workspace props.
  if (
    !prev.isOpen &&
    !next.isOpen &&
    !prev.standalone &&
    !next.standalone &&
    prev.isDormant === next.isDormant
  ) {
    return true;
  }
  return (
    prev.workspaceId === next.workspaceId &&
    prev.notebooks === next.notebooks &&
    prev.isOpen === next.isOpen &&
    prev.standalone === next.standalone &&
    prev.transitionMode === next.transitionMode &&
    ((prev.isOpen && next.isOpen) || prev.isDormant === next.isDormant) &&
    prev.darkMode === next.darkMode &&
    prev.smoothScroll === next.smoothScroll &&
    prev.activePalette === next.activePalette &&
    prev.onCloseBack === next.onCloseBack &&
    prev.onSelectStudioSurface === next.onSelectStudioSurface &&
    prev.onUpdateNotebooks === next.onUpdateNotebooks &&
    prev.onWorkspaceLocalActivity === next.onWorkspaceLocalActivity
  );
});
