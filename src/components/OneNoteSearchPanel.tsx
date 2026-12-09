import React, { useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  X,
  ChevronUp,
  ChevronDown,
  FileText,
  CornerDownLeft,
} from 'lucide-react';
import { OneNoteNotebook, OneNoteSection, OneNotePage, NoteBlock, ColorPalette } from '../types';
import { getBlurTransitionTimings, useBlurTransitionSpeed } from '../utils/blurTransitionSpeed';

export type OneNoteSearchScope = 'all' | 'section' | 'page';

export interface OneNoteSearchMatch {
  id: string;
  sectionId: string;
  sectionTitle: string;
  sectionColor: string;
  pageId: string;
  pageTitle: string;
  blockId: string | null; // null when match is in the page title
  blockLabel: string;
  occurrenceIndexInBlock: number;
  before: string;
  matched: string;
  after: string;
}

interface OneNoteSearchPanelProps {
  isOpen: boolean;
  onClose: () => void;
  query: string;
  onQueryChange: (q: string) => void;
  scope: OneNoteSearchScope;
  onScopeChange: (scope: OneNoteSearchScope) => void;
  matchCase: boolean;
  onToggleMatchCase: () => void;
  activeMatchIndex: number;
  onSelectMatch: (match: OneNoteSearchMatch, index: number) => void;
  onStepMatch: (direction: 1 | -1) => void;
  notebook: OneNoteNotebook | null;
  activeSectionId: string;
  activePageId: string;
  darkMode: boolean;
  activePalette: ColorPalette;
  onMatchesComputed?: (matches: OneNoteSearchMatch[]) => void;
}

function stripInlineSyntax(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\{(?:color|hl):[^}]+\}([\s\S]*?)\{\/(?:color|hl)\}/g, '$1')
    .replace(/\*\*\*([\s\S]*?)\*\*\*/g, '$1')
    .replace(/\*\*([\s\S]*?)\*\*/g, '$1')
    .replace(/__([\s\S]*?)__/g, '$1')
    .replace(/~~([\s\S]*?)~~/g, '$1')
    .replace(/==([\s\S]*?)==/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function getBlockLabel(type: NoteBlock['type']): string {
  switch (type) {
    case 'h1':
      return 'H1';
    case 'h2':
      return 'H2';
    case 'h3':
      return 'H3';
    case 'h4':
      return 'H4';
    case 'bullet':
      return 'List';
    case 'numbered':
      return 'Numbered';
    case 'todo':
      return 'To-Do';
    case 'code':
      return 'Code';
    case 'math':
      return 'Math';
    case 'callout':
      return 'Callout';
    case 'quote':
      return 'Quote';
    case 'table':
      return 'Table';
    case 'diagram':
      return 'Diagram';
    case 'image':
      return 'Image';
    case 'drawing':
      return 'Drawing';
    default:
      return 'Text';
  }
}

function extractSearchableBlockText(block: NoteBlock): string {
  const parts: string[] = [];

  if (block.content) parts.push(stripInlineSyntax(block.content));

  if (block.bulletItems?.length) {
    parts.push(block.bulletItems.map((i) => stripInlineSyntax(i.text)).filter(Boolean).join(' · '));
  }
  if (block.numberedItems?.length) {
    parts.push(block.numberedItems.map((i) => stripInlineSyntax(i.text)).filter(Boolean).join(' · '));
  }
  if (block.todoItems?.length) {
    parts.push(block.todoItems.map((i) => stripInlineSyntax(i.text)).filter(Boolean).join(' · '));
  }
  if (block.tableHeaders?.length) {
    parts.push(block.tableHeaders.map((h) => stripInlineSyntax(h)).filter(Boolean).join(' | '));
  }
  if (block.tableRows?.length) {
    for (const row of block.tableRows) {
      const rowText = row.map((cell) => stripInlineSyntax(cell)).filter(Boolean).join(' | ');
      if (rowText) parts.push(rowText);
    }
  }
  if (block.diagramData?.nodes?.length) {
    parts.push(block.diagramData.nodes.map((n) => n.label).filter(Boolean).join(' · '));
  }
  if (block.diagramData?.edges?.length) {
    parts.push(block.diagramData.edges.map((e) => e.label).filter(Boolean).join(' · '));
  }
  if (block.caption) parts.push(stripInlineSyntax(block.caption));
  if (block.mathDescription) parts.push(stripInlineSyntax(block.mathDescription));
  if (block.sideBlockName) parts.push(stripInlineSyntax(block.sideBlockName));
  if (block.sideTitle) parts.push(stripInlineSyntax(block.sideTitle));
  if (block.sideContent) parts.push(stripInlineSyntax(block.sideContent));
  if (block.sideCodeContent) parts.push(block.sideCodeContent.replace(/\s+/g, ' ').trim());
  if (block.sideCaption) parts.push(stripInlineSyntax(block.sideCaption));
  if (block.sideCitation) parts.push(stripInlineSyntax(block.sideCitation));

  // Deduplicate identical consecutive segments (e.g. content mirroring bulletItems)
  const unique: string[] = [];
  for (const p of parts) {
    const cleaned = p.trim();
    if (cleaned && !unique.includes(cleaned)) {
      unique.push(cleaned);
    }
  }
  return unique.join(' · ');
}

function collectMatchesInText(
  text: string,
  needle: string,
  matchCase: boolean,
  maxPerText = 12
): Array<{ index: number; before: string; matched: string; after: string }> {
  if (!text || !needle) return [];
  const haystack = matchCase ? text : text.toLowerCase();
  const target = matchCase ? needle : needle.toLowerCase();
  const results: Array<{ index: number; before: string; matched: string; after: string }> = [];

  let from = 0;
  while (from <= haystack.length - target.length && results.length < maxPerText) {
    const hitIdx = haystack.indexOf(target, from);
    if (hitIdx === -1) break;
    const beforeStart = Math.max(0, hitIdx - 34);
    const afterEnd = Math.min(text.length, hitIdx + needle.length + 58);
    const beforePrefix = beforeStart > 0 ? '…' : '';
    const afterSuffix = afterEnd < text.length ? '…' : '';
    results.push({
      index: hitIdx,
      before: `${beforePrefix}${text.slice(beforeStart, hitIdx)}`,
      matched: text.slice(hitIdx, hitIdx + needle.length),
      after: `${text.slice(hitIdx + needle.length, afterEnd)}${afterSuffix}`,
    });
    from = hitIdx + Math.max(1, target.length);
  }
  return results;
}

export function computeOneNoteSearchMatches(
  notebook: OneNoteNotebook | null,
  query: string,
  scope: OneNoteSearchScope,
  activeSectionId: string,
  activePageId: string,
  matchCase: boolean
): OneNoteSearchMatch[] {
  const trimmed = query.trim();
  if (!notebook || !trimmed) return [];

  const matches: OneNoteSearchMatch[] = [];
  const sections: OneNoteSection[] =
    scope === 'all'
      ? notebook.sections || []
      : (notebook.sections || []).filter((s) => s.id === activeSectionId);

  for (const sec of sections) {
    const pages: OneNotePage[] =
      scope === 'page'
        ? (sec.pages || []).filter((p) => p.id === activePageId)
        : sec.pages || [];

    for (const page of pages) {
      // 1. Page title matches
      const titleHits = collectMatchesInText(page.title || '', trimmed, matchCase, 4);
      titleHits.forEach((hit, occ) => {
        matches.push({
          id: `${sec.id}:${page.id}:title:${occ}`,
          sectionId: sec.id,
          sectionTitle: sec.title,
          sectionColor: sec.color || '#f59e0b',
          pageId: page.id,
          pageTitle: page.title || 'Untitled Page',
          blockId: null,
          blockLabel: 'Title',
          occurrenceIndexInBlock: occ,
          before: hit.before,
          matched: hit.matched,
          after: hit.after,
        });
      });

      // 2. Block content matches
      for (const block of page.blocks || []) {
        const text = extractSearchableBlockText(block);
        if (!text) continue;
        const blockHits = collectMatchesInText(text, trimmed, matchCase, 10);
        blockHits.forEach((hit, occ) => {
          matches.push({
            id: `${sec.id}:${page.id}:${block.id}:${occ}`,
            sectionId: sec.id,
            sectionTitle: sec.title,
            sectionColor: sec.color || '#f59e0b',
            pageId: page.id,
            pageTitle: page.title || 'Untitled Page',
            blockId: block.id,
            blockLabel: getBlockLabel(block.type),
            occurrenceIndexInBlock: occ,
            before: hit.before,
            matched: hit.matched,
            after: hit.after,
          });
        });
        if (matches.length >= 250) return matches;
      }
    }
  }

  return matches;
}

export const OneNoteSearchPanel: React.FC<OneNoteSearchPanelProps> = React.memo(({
  isOpen,
  onClose,
  query,
  onQueryChange,
  scope,
  onScopeChange,
  matchCase,
  onToggleMatchCase,
  activeMatchIndex,
  onSelectMatch,
  onStepMatch,
  notebook,
  activeSectionId,
  activePageId,
  darkMode,
  activePalette,
  onMatchesComputed,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsListRef = useRef<HTMLDivElement>(null);
  const [blurTransitionSpeed] = useBlurTransitionSpeed();
  const blurTimings = useMemo(
    () => getBlurTransitionTimings(blurTransitionSpeed),
    [blurTransitionSpeed]
  );

  const matches = useMemo(
    () =>
      isOpen
        ? computeOneNoteSearchMatches(notebook, query, scope, activeSectionId, activePageId, matchCase)
        : [],
    [isOpen, notebook, query, scope, activeSectionId, activePageId, matchCase]
  );

  // Check if matches exist across All Sections when current narrowed scope returns 0
  const allScopeHitCount = useMemo(() => {
    if (!isOpen || !query.trim() || scope === 'all' || matches.length > 0) return 0;
    return computeOneNoteSearchMatches(notebook, query, 'all', activeSectionId, activePageId, matchCase).length;
  }, [isOpen, query, scope, matches.length, notebook, activeSectionId, activePageId, matchCase]);

  useEffect(() => {
    onMatchesComputed?.(matches);
  }, [matches, onMatchesComputed]);

  // Auto-focus and select existing query text when opening
  useEffect(() => {
    if (!isOpen) return;
    const raf = requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus({ preventScroll: true });
        if (el.value) {
          el.select();
        }
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen]);

  // Keep active match row scrolled comfortably into view inside the results list
  useEffect(() => {
    if (!isOpen || matches.length === 0) return;
    const activeMatch = matches[activeMatchIndex];
    if (!activeMatch) return;
    const rowEl = resultsListRef.current?.querySelector<HTMLElement>(
      `[data-search-match-id="${CSS.escape(activeMatch.id)}"]`
    );
    if (rowEl) {
      rowEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [isOpen, activeMatchIndex, matches]);

  // Group matches by Section -> Page while keeping each match's flat global index
  const groupedResults = useMemo(() => {
    const groups: Array<{
      key: string;
      sectionId: string;
      sectionTitle: string;
      sectionColor: string;
      pageId: string;
      pageTitle: string;
      items: Array<{ match: OneNoteSearchMatch; globalIndex: number }>;
    }> = [];
    const groupMap = new Map<string, (typeof groups)[number]>();

    matches.forEach((match, globalIndex) => {
      const key = `${match.sectionId}::${match.pageId}`;
      let grp = groupMap.get(key);
      if (!grp) {
        grp = {
          key,
          sectionId: match.sectionId,
          sectionTitle: match.sectionTitle,
          sectionColor: match.sectionColor,
          pageId: match.pageId,
          pageTitle: match.pageTitle,
          items: [],
        };
        groupMap.set(key, grp);
        groups.push(grp);
      }
      grp.items.push({ match, globalIndex });
    });

    return groups;
  }, [matches]);

  const scopeOptions: Array<{ id: OneNoteSearchScope; label: string }> = [
    { id: 'all', label: 'All Sections' },
    { id: 'section', label: 'This Section' },
    { id: 'page', label: 'This Page' },
  ];

  const hasQuery = query.trim().length > 0;
  const clampedActiveIndex =
    matches.length > 0 ? Math.max(0, Math.min(activeMatchIndex, matches.length - 1)) : -1;

  const enterDuration = Math.max(0.18, blurTimings.eclipseInSec * 0.85);
  const exitDuration = Math.max(0.14, blurTimings.eclipseOutSec);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="onenote-search-panel"
          data-lenis-prevent
          data-lenis-prevent-wheel
          initial={{ opacity: 0, filter: 'blur(16px)', scale: 0.93, y: -10, x: -10 }}
          animate={{ opacity: 1, filter: 'blur(0px)', scale: 1, y: 0, x: 0 }}
          exit={{
            opacity: 0,
            filter: 'blur(14px)',
            scale: 0.95,
            y: -6,
            x: -8,
            transition: { duration: exitDuration, ease: [0.32, 0, 0.24, 1] },
          }}
          transition={{ duration: enterDuration, ease: [0.16, 1, 0.3, 1] }}
          className={`absolute top-2 left-2 right-2 md:right-auto md:top-3 md:left-3 z-50 w-auto md:w-[404px] max-w-[calc(100%-1rem)] rounded-3xl border overflow-hidden flex flex-col backdrop-blur-2xl select-none ${
            darkMode
              ? 'bg-[#0b101d]/84 text-slate-100 border-white/15'
              : 'bg-white/88 text-slate-900 border-slate-200/90'
          }`}
          style={{
            transformOrigin: 'top left',
            borderColor: darkMode
              ? `${activePalette.primary}45`
              : `${activePalette.primary}3d`,
            boxShadow: darkMode
              ? `0 28px 64px -16px rgba(0, 0, 0, 0.85), 0 0 34px -10px ${activePalette.primary}38, inset 0 1px 0 rgba(255, 255, 255, 0.16)`
              : `0 24px 56px -14px rgba(15, 23, 42, 0.22), 0 0 26px -10px ${activePalette.primary}28, inset 0 1px 0 rgba(255, 255, 255, 0.96)`,
          }}
          role="dialog"
          aria-label="Search notebook"
        >
          {/* Liquid Glass Specular Rim & Ambient Accent Aura */}
          <div
            className="pointer-events-none absolute inset-x-6 top-0 h-px opacity-85 z-20"
            style={{
              background: `linear-gradient(90deg, transparent, rgba(255,255,255,0.52), ${activePalette.primary}75, transparent)`,
            }}
          />
          <div
            className="pointer-events-none absolute -top-14 -left-10 w-36 h-36 rounded-full blur-3xl opacity-25"
            style={{
              background: `radial-gradient(circle, ${activePalette.primary} 0%, ${activePalette.accent} 70%, transparent 100%)`,
            }}
          />
          <div
            className="pointer-events-none absolute -bottom-16 -right-12 w-36 h-36 rounded-full blur-3xl opacity-15"
            style={{
              background: `radial-gradient(circle, ${activePalette.accent} 0%, ${activePalette.primary} 70%, transparent 100%)`,
            }}
          />

          {/* Search Input Row */}
          <div
            className={`relative z-10 flex items-center gap-2 px-3.5 py-3 border-b ${
              darkMode
                ? 'border-white/10 bg-white/[0.025]'
                : 'border-slate-200/80 bg-white/45'
            }`}
          >
            <div
              className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                darkMode
                  ? 'bg-white/[0.05] border-white/10 text-slate-400'
                  : 'bg-slate-900/[0.04] border-slate-200/90 text-slate-500'
              }`}
              style={
                hasQuery
                  ? {
                      backgroundColor: `${activePalette.primary}20`,
                      borderColor: `${activePalette.primary}55`,
                      color: activePalette.primary,
                      boxShadow: darkMode
                        ? `0 0 14px -4px ${activePalette.primary}55, inset 0 1px 0 rgba(255,255,255,0.16)`
                        : `0 4px 10px -4px ${activePalette.primary}38`,
                    }
                  : undefined
              }
            >
              <Search className="w-3.5 h-3.5" />
            </div>
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  onClose();
                  return;
                }
                if (e.key === 'Enter' && matches.length > 0) {
                  e.preventDefault();
                  onStepMatch(e.shiftKey ? -1 : 1);
                  return;
                }
                if (e.key === 'ArrowDown' && matches.length > 0) {
                  e.preventDefault();
                  onStepMatch(1);
                  return;
                }
                if (e.key === 'ArrowUp' && matches.length > 0) {
                  e.preventDefault();
                  onStepMatch(-1);
                }
              }}
              placeholder="Find word, phrase, or sentence..."
              className={`flex-1 min-w-0 bg-transparent text-xs sm:text-[13px] font-medium focus:outline-none ${
                darkMode
                  ? 'text-slate-100 placeholder:text-slate-500'
                  : 'text-slate-900 placeholder:text-slate-400'
              }`}
            />

            {hasQuery && (
              <span
                className={`text-[10.5px] font-mono font-bold tabular-nums shrink-0 px-2 py-0.5 rounded-lg border ${
                  matches.length === 0
                    ? darkMode
                      ? 'bg-rose-500/15 border-rose-400/35 text-rose-300'
                      : 'bg-rose-50 border-rose-200 text-rose-600'
                    : darkMode
                    ? 'bg-white/[0.06] border-white/12 text-slate-200'
                    : 'bg-slate-900/[0.04] border-slate-200/90 text-slate-700'
                }`}
                style={
                  matches.length > 0
                    ? {
                        backgroundColor: `${activePalette.primary}1a`,
                        borderColor: `${activePalette.primary}40`,
                        color: darkMode ? '#ffffff' : activePalette.primary,
                      }
                    : undefined
                }
              >
                {matches.length > 0 ? `${clampedActiveIndex + 1}/${matches.length}` : '0'}
              </span>
            )}

            <div className="flex items-center gap-0.5 shrink-0">
              <motion.button
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.92 }}
                type="button"
                onClick={onToggleMatchCase}
                className={`h-7 px-2 rounded-xl text-[11px] font-mono font-bold transition-colors cursor-pointer border ${
                  matchCase
                    ? ''
                    : darkMode
                    ? 'border-transparent text-slate-400 hover:text-white hover:bg-white/10'
                    : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-900/[0.06]'
                }`}
                style={
                  matchCase
                    ? {
                        backgroundColor: `${activePalette.primary}26`,
                        borderColor: `${activePalette.primary}60`,
                        color: darkMode ? '#ffffff' : activePalette.primary,
                        boxShadow: darkMode
                          ? `0 0 12px -4px ${activePalette.primary}55, inset 0 1px 0 rgba(255,255,255,0.16)`
                          : `inset 0 1px 0 rgba(255,255,255,0.85)`,
                      }
                    : undefined
                }
                title="Match case"
                aria-label="Toggle match case"
              >
                Aa
              </motion.button>

              <motion.button
                whileHover={matches.length > 0 ? { scale: 1.07 } : undefined}
                whileTap={matches.length > 0 ? { scale: 0.92 } : undefined}
                type="button"
                disabled={matches.length === 0}
                onClick={() => onStepMatch(-1)}
                className={`w-7 h-7 rounded-xl flex items-center justify-center transition-colors ${
                  matches.length === 0
                    ? 'opacity-30 cursor-not-allowed'
                    : darkMode
                    ? 'text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer'
                    : 'text-slate-600 hover:text-slate-950 hover:bg-slate-900/[0.06] cursor-pointer'
                }`}
                title="Previous match (Shift+Enter)"
                aria-label="Previous match"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </motion.button>

              <motion.button
                whileHover={matches.length > 0 ? { scale: 1.07 } : undefined}
                whileTap={matches.length > 0 ? { scale: 0.92 } : undefined}
                type="button"
                disabled={matches.length === 0}
                onClick={() => onStepMatch(1)}
                className={`w-7 h-7 rounded-xl flex items-center justify-center transition-colors ${
                  matches.length === 0
                    ? 'opacity-30 cursor-not-allowed'
                    : darkMode
                    ? 'text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer'
                    : 'text-slate-600 hover:text-slate-950 hover:bg-slate-900/[0.06] cursor-pointer'
                }`}
                title="Next match (Enter)"
                aria-label="Next match"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </motion.button>

              <motion.button
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.92 }}
                type="button"
                onClick={() => {
                  if (query) {
                    onQueryChange('');
                    inputRef.current?.focus();
                  } else {
                    onClose();
                  }
                }}
                className={`w-7 h-7 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                  darkMode
                    ? 'text-slate-400 hover:text-white hover:bg-white/10'
                    : 'text-slate-500 hover:text-slate-950 hover:bg-slate-900/[0.06]'
                }`}
                title={query ? 'Clear query' : 'Close search (Esc)'}
                aria-label={query ? 'Clear search query' : 'Close search'}
              >
                <X className="w-3.5 h-3.5" />
              </motion.button>
            </div>
          </div>

          {/* Animated Liquid Glass Scope Switcher */}
          <div
            className={`relative z-10 px-3 py-2 border-b flex items-center justify-between gap-2 ${
              darkMode ? 'border-white/10' : 'border-slate-200/80'
            }`}
          >
            <div
              className={`flex items-center p-0.5 rounded-xl border flex-1 ${
                darkMode
                  ? 'bg-white/[0.035] border-white/10 shadow-inner'
                  : 'bg-slate-900/[0.04] border-slate-200/90'
              }`}
            >
              {scopeOptions.map((opt) => {
                const isActive = scope === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onScopeChange(opt.id)}
                    className={`relative flex-1 px-2 py-1 text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? darkMode
                          ? 'text-white'
                          : 'text-slate-950'
                        : darkMode
                        ? 'text-slate-400 hover:text-slate-200'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="onenote-search-scope-indicator"
                        transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                        className="absolute inset-0 rounded-lg border"
                        style={{
                          backgroundColor: `${activePalette.primary}24`,
                          borderColor: `${activePalette.primary}58`,
                          boxShadow: darkMode
                            ? `inset 0 1px 0 rgba(255,255,255,0.16), 0 0 12px -4px ${activePalette.primary}45`
                            : `inset 0 1px 0 rgba(255,255,255,0.9), 0 2px 8px -4px ${activePalette.primary}30`,
                        }}
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {hasQuery && (
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.94 }}
                type="button"
                onClick={onClose}
                className={`text-[10px] font-mono uppercase tracking-wider px-2 py-1 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                  darkMode
                    ? 'border-white/10 bg-white/[0.04] text-slate-400 hover:text-white hover:bg-white/10'
                    : 'border-slate-200/80 bg-white/70 text-slate-500 hover:text-slate-900 hover:bg-white'
                }`}
                title="Close search panel"
              >
                Esc
              </motion.button>
            )}
          </div>

          {/* Live Results Drawer */}
          <div
            ref={resultsListRef}
            className="relative z-10 max-h-[min(420px,55vh)] overflow-y-auto custom-scrollbar overscroll-contain"
          >
            {!hasQuery ? (
              <div
                className={`px-4 py-6 text-center space-y-2 ${
                  darkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                <p className="text-xs font-medium">
                  Search across {notebook?.sections.length || 0}{' '}
                  {(notebook?.sections.length || 0) === 1 ? 'section' : 'sections'} in{' '}
                  <span className={darkMode ? 'text-slate-100 font-semibold' : 'text-slate-800 font-semibold'}>
                    {notebook?.title || 'this notebook'}
                  </span>
                </p>
                <p className="text-[11px] opacity-80 flex items-center justify-center gap-1.5 flex-wrap">
                  <span>Press</span>
                  <kbd
                    className={`px-1.5 py-0.5 rounded-md border font-mono text-[10px] ${
                      darkMode
                        ? 'bg-white/[0.06] border-white/12 text-slate-200'
                        : 'bg-slate-900/[0.04] border-slate-200 text-slate-700'
                    }`}
                  >
                    Enter
                  </kbd>
                  <span>/</span>
                  <kbd
                    className={`px-1.5 py-0.5 rounded-md border font-mono text-[10px] ${
                      darkMode
                        ? 'bg-white/[0.06] border-white/12 text-slate-200'
                        : 'bg-slate-900/[0.04] border-slate-200 text-slate-700'
                    }`}
                  >
                    Shift+Enter
                  </kbd>
                  <span>to jump through matches</span>
                </p>
              </div>
            ) : matches.length === 0 ? (
              <div
                className={`px-4 py-6 text-center space-y-3 ${
                  darkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                <p className="text-xs font-medium">
                  No matches for &ldquo;<span className={darkMode ? 'text-slate-100 font-semibold' : 'text-slate-800 font-semibold'}>{query.trim()}</span>&rdquo;
                  {scope === 'page' ? ' on this page' : scope === 'section' ? ' in this section' : ''}.
                </p>
                {allScopeHitCount > 0 && (
                  <motion.button
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={() => onScopeChange('all')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer border"
                    style={{
                      backgroundColor: `${activePalette.primary}22`,
                      borderColor: `${activePalette.primary}52`,
                      color: darkMode ? '#ffffff' : activePalette.primary,
                      boxShadow: darkMode
                        ? `0 0 18px -6px ${activePalette.primary}55, inset 0 1px 0 rgba(255,255,255,0.16)`
                        : `0 6px 14px -6px ${activePalette.primary}35`,
                    }}
                  >
                    <span>
                      Found {allScopeHitCount} {allScopeHitCount === 1 ? 'match' : 'matches'} across All Sections
                    </span>
                  </motion.button>
                )}
              </div>
            ) : (
              <div className="py-1.5">
                {groupedResults.map((group) => (
                  <div key={group.key} className="mb-1.5 last:mb-0">
                    {/* Frosted sticky Section · Page metadata header */}
                    <div
                      className={`sticky top-0 z-10 px-3.5 py-1.5 flex items-center justify-between gap-2 text-[11px] backdrop-blur-xl ${
                        darkMode
                          ? 'bg-[#0b101d]/82 text-slate-400 border-b border-white/[0.07]'
                          : 'bg-white/85 text-slate-500 border-b border-slate-200/75'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 truncate">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor: group.sectionColor,
                            boxShadow: `0 0 8px ${group.sectionColor}80`,
                          }}
                        />
                        <span className="truncate font-medium">{group.sectionTitle}</span>
                        <span aria-hidden="true" className="opacity-45">
                          /
                        </span>
                        <FileText className="w-3 h-3 shrink-0 opacity-70" />
                        <span
                          className={`truncate font-semibold ${
                            darkMode ? 'text-slate-100' : 'text-slate-800'
                          }`}
                        >
                          {group.pageTitle}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-md border shrink-0 ${
                          darkMode
                            ? 'bg-white/[0.05] border-white/10 text-slate-300'
                            : 'bg-slate-900/[0.04] border-slate-200/80 text-slate-600'
                        }`}
                      >
                        {group.items.length}
                      </span>
                    </div>

                    {/* Individual Match Snippets */}
                    <div className="px-2 pt-1.5 space-y-1">
                      {group.items.map(({ match, globalIndex }) => {
                        const isSelected = globalIndex === clampedActiveIndex;
                        return (
                          <motion.button
                            key={match.id}
                            whileHover={{ x: 2 }}
                            whileTap={{ scale: 0.985 }}
                            type="button"
                            data-search-match-id={match.id}
                            onClick={() => onSelectMatch(match, globalIndex)}
                            className={`w-full text-left px-3 py-2 rounded-xl transition-colors flex items-start gap-2 group cursor-pointer border ${
                              isSelected
                                ? darkMode
                                  ? 'text-white'
                                  : 'text-slate-950'
                                : darkMode
                                ? 'border-transparent hover:bg-white/[0.06] hover:border-white/10'
                                : 'border-transparent hover:bg-slate-900/[0.045] hover:border-slate-200/80'
                            }`}
                            style={
                              isSelected
                                ? {
                                    borderColor: `${activePalette.primary}62`,
                                    backgroundColor: `${activePalette.primary}1e`,
                                    boxShadow: darkMode
                                      ? `inset 0 1px 0 rgba(255,255,255,0.14), 0 0 18px -6px ${activePalette.primary}45`
                                      : `inset 0 1px 0 rgba(255,255,255,0.9), 0 4px 12px -6px ${activePalette.primary}28`,
                                  }
                                : undefined
                            }
                          >
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 text-[10px] font-mono opacity-65 mb-0.5">
                                <span>{match.blockLabel}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">#{globalIndex + 1}</span>
                              </div>
                              <p
                                className={`text-xs leading-relaxed line-clamp-2 break-words ${
                                  darkMode ? 'text-slate-300' : 'text-slate-700'
                                }`}
                              >
                                <span>{match.before}</span>
                                <mark
                                  className="rounded-md px-1 py-0.5 font-semibold"
                                  style={{
                                    backgroundColor: `${activePalette.primary}${darkMode ? '48' : '36'}`,
                                    color: darkMode ? '#ffffff' : '#0f172a',
                                  }}
                                >
                                  {match.matched}
                                </mark>
                                <span>{match.after}</span>
                              </p>
                            </div>
                            <CornerDownLeft
                              className={`w-3.5 h-3.5 shrink-0 mt-1 transition-opacity ${
                                isSelected
                                  ? 'opacity-95'
                                  : 'opacity-0 group-hover:opacity-65'
                              }`}
                              style={{ color: isSelected ? activePalette.primary : undefined }}
                            />
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
});
