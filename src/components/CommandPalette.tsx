import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  LayoutDashboard,
  Library,
  Layers,
  BarChart3,
  Settings,
  Plus,
  Sun,
  Moon,
  BookOpen,
  FileText,
  Bot,
  Sparkles,
  Keyboard,
  ArrowRight,
  CornerDownLeft,
  X,
  Folder,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ActiveTab, ColorPalette, Workspace } from '../types';
import { getReadableAccentTextColor } from '../utils/contrastUtils';
import {
  patchOneNoteViewMemory,
  patchGeminiViewMemory,
  patchWorkspaceViewMemory,
} from '../utils/workspaceViewMemory';

export type PaletteSurfaceTarget = 'gemini' | 'notebooklm' | 'onenote';

export interface CommandPaletteActionTarget {
  tab?: ActiveTab;
  workspaceId?: string;
  studioSurface?: PaletteSurfaceTarget;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPalette: (mode?: 'search' | 'shortcuts') => void;
  initialMode?: 'search' | 'shortcuts';
  isAuthenticated: boolean;
  activeTab: ActiveTab;
  activeWorkspaceId: string;
  workspaces: Workspace[];
  darkMode: boolean;
  activePalette: ColorPalette;
  onSelectTab: (tab: ActiveTab) => void;
  onSelectWorkspace: (workspaceId: string) => void;
  onSelectStudioSurface: (surface: PaletteSurfaceTarget) => void;
  onToggleWorkspaceSelector: () => void;
  onOpenCreate: () => void;
  onToggleDarkMode: () => void;
  onJumpToWorkspaceTarget: (target: CommandPaletteActionTarget) => void;
}

interface PaletteEntry {
  id: string;
  group: 'Navigation' | 'Actions' | 'Workspaces' | 'Aether-Note Pages' | 'Gemini Chats' | 'Sources';
  title: string;
  subtitle: string;
  keywords: string;
  shortcut?: string;
  icon: React.ReactNode;
  badge?: string;
  onSelect: () => void;
}

interface ShortcutDef {
  id: string;
  group: 'Navigation' | 'Studios & Actions' | 'Command Palette';
  label: string;
  keys: string[];
}

export const KEYBOARD_SHORTCUTS: ShortcutDef[] = [
  { id: 'cmd-k', group: 'Command Palette', label: 'Open / Close Command Palette', keys: ['⌘ / Ctrl', 'K'] },
  { id: 'cmd-slash', group: 'Command Palette', label: 'View Keyboard Shortcuts', keys: ['⌘ / Ctrl', '/'] },
  { id: 'shift-q', group: 'Command Palette', label: 'Quick Shortcuts Overlay', keys: ['?'] },
  { id: 'alt-1', group: 'Navigation', label: 'Go to Dashboard', keys: ['Alt', '1'] },
  { id: 'alt-2', group: 'Navigation', label: 'Go to My Library', keys: ['Alt', '2'] },
  { id: 'alt-3', group: 'Navigation', label: 'Open Active Workspace', keys: ['Alt', '3'] },
  { id: 'alt-4', group: 'Navigation', label: 'Go to Analytics', keys: ['Alt', '4'] },
  { id: 'alt-5', group: 'Navigation', label: 'Go to Settings', keys: ['Alt', '5'] },
  { id: 'alt-w', group: 'Studios & Actions', label: 'Toggle Workspaces Studio', keys: ['Alt', 'W'] },
  { id: 'alt-c', group: 'Studios & Actions', label: 'Open Quick Create Studio', keys: ['Alt', 'C'] },
  { id: 'alt-t', group: 'Studios & Actions', label: 'Toggle Dark / Light Mode', keys: ['Alt', 'T'] },
  { id: 'alt-g', group: 'Studios & Actions', label: 'Switch to Gemini Workspace', keys: ['Alt', 'G'] },
  { id: 'alt-b', group: 'Studios & Actions', label: 'Switch to Aether-Notebook', keys: ['Alt', 'B'] },
  { id: 'alt-e', group: 'Studios & Actions', label: 'Switch to Aether-Note', keys: ['Alt', 'E'] },
];

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

export const CommandPalette: React.FC<CommandPaletteProps> = React.memo(
  ({
    isOpen,
    onClose,
    onOpenPalette,
    initialMode = 'search',
    isAuthenticated,
    activeTab,
    activeWorkspaceId,
    workspaces,
    darkMode,
    activePalette,
    onSelectTab,
    onSelectWorkspace,
    onSelectStudioSurface,
    onToggleWorkspaceSelector,
    onOpenCreate,
    onToggleDarkMode,
    onJumpToWorkspaceTarget,
  }) => {
    const [query, setQuery] = useState('');
    const [mode, setMode] = useState<'search' | 'shortcuts'>(initialMode);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
    const accentText = getReadableAccentTextColor(activePalette.primary, darkMode);

    useEffect(() => {
      if (isOpen) {
        setMode(initialMode);
        setQuery('');
        setSelectedIndex(0);
        const id = requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
        return () => cancelAnimationFrame(id);
      }
    }, [isOpen, initialMode]);

    // Global Keyboard Shortcut Listener
    useEffect(() => {
      if (!isAuthenticated) return;

      const handleGlobalKeyDown = (e: KeyboardEvent) => {
        if (e.isComposing) return;
        const mod = e.metaKey || e.ctrlKey;

        // Cmd/Ctrl + K always toggles Command Palette cleanly
        if (mod && !e.altKey && e.code === 'KeyK') {
          e.preventDefault();
          e.stopPropagation();
          if (isOpen) {
            onClose();
          } else {
            onOpenPalette('search');
          }
          return;
        }

        // Cmd/Ctrl + / toggles Shortcuts Reference inside Command Palette
        if (mod && !e.altKey && e.code === 'Slash') {
          e.preventDefault();
          e.stopPropagation();
          if (isOpen && mode === 'shortcuts') {
            onClose();
          } else {
            onOpenPalette('shortcuts');
          }
          return;
        }

        if (isOpen) {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
          return;
        }

        // Ignore all remaining shortcuts while typing inside an input/editor
        if (isEditableTarget(e.target)) return;

        // '?' triggers Shortcuts Cheat Sheet
        if (!mod && !e.altKey && e.key === '?') {
          e.preventDefault();
          onOpenPalette('shortcuts');
          return;
        }

        // Alt + navigation / studio shortcuts (using e.code so macOS Option symbols never break matching)
        if (e.altKey && !mod) {
          switch (e.code) {
            case 'Digit1':
              e.preventDefault();
              onSelectTab('dashboard');
              break;
            case 'Digit2':
              e.preventDefault();
              onSelectTab('library');
              break;
            case 'Digit3':
              e.preventDefault();
              if (activeWorkspaceId) {
                onSelectWorkspace(activeWorkspaceId);
              } else {
                onToggleWorkspaceSelector();
              }
              break;
            case 'Digit4':
              e.preventDefault();
              onSelectTab('analytics');
              break;
            case 'Digit5':
              e.preventDefault();
              onSelectTab('settings');
              break;
            case 'KeyW':
              e.preventDefault();
              onToggleWorkspaceSelector();
              break;
            case 'KeyC':
              e.preventDefault();
              onOpenCreate();
              break;
            case 'KeyT':
              e.preventDefault();
              onToggleDarkMode();
              break;
            case 'KeyG':
              if (activeTab === 'notebooklm' || activeWorkspaceId) {
                e.preventDefault();
                onSelectStudioSurface('gemini');
              }
              break;
            case 'KeyB':
              if (activeTab === 'notebooklm' || activeWorkspaceId) {
                e.preventDefault();
                onSelectStudioSurface('notebooklm');
              }
              break;
            case 'KeyE':
              if (activeTab === 'notebooklm' || activeWorkspaceId) {
                e.preventDefault();
                onSelectStudioSurface('onenote');
              }
              break;
            default:
              break;
          }
        }
      };

      window.addEventListener('keydown', handleGlobalKeyDown, { capture: true });
      return () => window.removeEventListener('keydown', handleGlobalKeyDown, { capture: true });
    }, [
      activeTab,
      activeWorkspaceId,
      isAuthenticated,
      isOpen,
      mode,
      onClose,
      onOpenCreate,
      onOpenPalette,
      onSelectStudioSurface,
      onSelectTab,
      onSelectWorkspace,
      onToggleDarkMode,
      onToggleWorkspaceSelector,
    ]);

    const entries = useMemo<PaletteEntry[]>(() => {
      if (!isOpen || mode === 'shortcuts') return [];

      const items: PaletteEntry[] = [
        {
          id: 'nav-dashboard',
          group: 'Navigation',
          title: 'Dashboard',
          subtitle: 'Study matrix, tasks, timetable, planners & calendar',
          keywords: 'home overview dashboard tasks timetable',
          shortcut: 'Alt + 1',
          icon: <LayoutDashboard className="w-4 h-4" />,
          onSelect: () => onSelectTab('dashboard'),
        },
        {
          id: 'nav-library',
          group: 'Navigation',
          title: 'My Library',
          subtitle: 'Saved workspaces, folders, documents & exports',
          keywords: 'library folders saved archives',
          shortcut: 'Alt + 2',
          icon: <Library className="w-4 h-4" />,
          onSelect: () => onSelectTab('library'),
        },
        {
          id: 'nav-workspaces-studio',
          group: 'Navigation',
          title: 'Workspaces Studio',
          subtitle: 'Switch between open workspaces or create a new one',
          keywords: 'workspaces studio switcher tabs',
          shortcut: 'Alt + W',
          icon: <Layers className="w-4 h-4" />,
          onSelect: () => onToggleWorkspaceSelector(),
        },
        {
          id: 'nav-analytics',
          group: 'Navigation',
          title: 'Analytics',
          subtitle: 'Study hours, timeline graph & audit activity logs',
          keywords: 'analytics stats time metrics audit',
          shortcut: 'Alt + 4',
          icon: <BarChart3 className="w-4 h-4" />,
          onSelect: () => onSelectTab('analytics'),
        },
        {
          id: 'nav-settings',
          group: 'Navigation',
          title: 'Settings',
          subtitle: 'Themes, palettes, AI models, sync & Nightcore Mouse',
          keywords: 'settings themes preferences sync backup api key',
          shortcut: 'Alt + 5',
          icon: <Settings className="w-4 h-4" />,
          onSelect: () => onSelectTab('settings'),
        },
        {
          id: 'act-create',
          group: 'Actions',
          title: 'Create New Item',
          subtitle: 'New workspace, note page, folder, planner, or task',
          keywords: 'new create add modal studio',
          shortcut: 'Alt + C',
          icon: <Plus className="w-4 h-4" />,
          onSelect: () => onOpenCreate(),
        },
        {
          id: 'act-theme',
          group: 'Actions',
          title: darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode',
          subtitle: 'Toggle display brightness with frosted morph transition',
          keywords: 'theme dark light mode toggle appearance',
          shortcut: 'Alt + T',
          icon: darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
          onSelect: () => onToggleDarkMode(),
        },
        {
          id: 'act-gemini',
          group: 'Actions',
          title: 'Open Gemini Workspace',
          subtitle: 'Standalone AI chat & prompt workspace for active project',
          keywords: 'gemini ai chat prompt assistant workspace',
          shortcut: 'Alt + G',
          icon: <Bot className="w-4 h-4" />,
          onSelect: () => onSelectStudioSurface('gemini'),
        },
        {
          id: 'act-notebooklm',
          group: 'Actions',
          title: 'Open Aether-Notebook',
          subtitle: 'Source-grounded study studio & synthesis workbench',
          keywords: 'notebooklm sources pdf grounding synthesis',
          shortcut: 'Alt + B',
          icon: <BookOpen className="w-4 h-4" />,
          onSelect: () => onSelectStudioSurface('notebooklm'),
        },
        {
          id: 'act-onenote',
          group: 'Actions',
          title: 'Open Aether-Note',
          subtitle: 'Rich block notes, diagrams, drawings & interactive tables',
          keywords: 'onenote notes editor blocks diagram drawing',
          shortcut: 'Alt + E',
          icon: <FileText className="w-4 h-4" />,
          onSelect: () => onSelectStudioSurface('onenote'),
        },
        {
          id: 'act-shortcuts',
          group: 'Actions',
          title: 'Keyboard Shortcuts Reference',
          subtitle: 'View all keyboard shortcuts across Aether',
          keywords: 'shortcuts hotkeys keys help ?',
          shortcut: '?',
          icon: <Keyboard className="w-4 h-4" />,
          onSelect: () => setMode('shortcuts'),
        },
      ];

      for (const ws of workspaces) {
        const isCurrent = ws.id === activeWorkspaceId;
        items.push({
          id: `ws-${ws.id}`,
          group: 'Workspaces',
          title: ws.name,
          subtitle: `${ws.folder || 'Assorted Workspaces'} · ${ws.sources?.length || 0} sources · ${
            ws.notebooks?.length || 0
          } notebooks`,
          keywords: `${ws.name} ${ws.description || ''} ${ws.folder || ''}`,
          badge: isCurrent ? 'Active' : ws.isClosed ? 'Library' : 'Open',
          icon: <Folder className="w-4 h-4" />,
          onSelect: () => onSelectWorkspace(ws.id),
        });

        // Index Aether-Note pages inside each workspace
        for (const nb of ws.notebooks || []) {
          for (const sec of nb.sections || []) {
            for (const pg of sec.pages || []) {
              items.push({
                id: `pg-${ws.id}-${nb.id}-${sec.id}-${pg.id}`,
                group: 'Aether-Note Pages',
                title: pg.title || 'Untitled Page',
                subtitle: `${ws.name} / ${nb.title} / ${sec.title}`,
                keywords: `${pg.title} ${sec.title} ${nb.title} ${ws.name}`,
                icon: <FileText className="w-4 h-4" />,
                onSelect: () => {
                  patchOneNoteViewMemory(ws.id, {
                    selectedNotebookId: nb.id,
                    selectedSectionId: sec.id,
                    selectedPageId: pg.id,
                  });
                  patchWorkspaceViewMemory(ws.id, { activeSurface: 'onenote' });
                  onJumpToWorkspaceTarget({ workspaceId: ws.id, studioSurface: 'onenote' });
                },
              });
            }
          }
        }

        // Index Gemini conversations
        for (const conv of ws.conversations || []) {
          items.push({
            id: `conv-${ws.id}-${conv.id}`,
            group: 'Gemini Chats',
            title: conv.title || 'New Conversation',
            subtitle: `${ws.name} · ${conv.messages?.length || 0} messages`,
            keywords: `${conv.title} ${ws.name}`,
            icon: <Sparkles className="w-4 h-4" />,
            onSelect: () => {
              patchGeminiViewMemory(ws.id, { selectedConvId: conv.id });
              patchWorkspaceViewMemory(ws.id, { activeSurface: 'gemini' });
              onJumpToWorkspaceTarget({ workspaceId: ws.id, studioSurface: 'gemini' });
            },
          });
        }

        // Index NotebookLM sources
        for (const src of ws.sources || []) {
          items.push({
            id: `src-${ws.id}-${src.id}`,
            group: 'Sources',
            title: src.title || 'Untitled Source',
            subtitle: `${ws.name} · ${src.type || 'Source'}`,
            keywords: `${src.title} ${src.type || ''} ${ws.name}`,
            icon: <BookOpen className="w-4 h-4" />,
            onSelect: () => {
              patchWorkspaceViewMemory(ws.id, { activeSurface: 'notebooklm' });
              onJumpToWorkspaceTarget({ workspaceId: ws.id, studioSurface: 'notebooklm' });
            },
          });
        }
      }

      return items;
    }, [
      activeWorkspaceId,
      darkMode,
      isOpen,
      mode,
      onJumpToWorkspaceTarget,
      onOpenCreate,
      onSelectStudioSurface,
      onSelectTab,
      onSelectWorkspace,
      onToggleDarkMode,
      onToggleWorkspaceSelector,
      workspaces,
    ]);

    const filteredEntries = useMemo(() => {
      if (!isOpen || mode === 'shortcuts') return [];
      const q = query.trim().toLowerCase();
      if (!q) {
        return entries.slice(0, 28);
      }
      const tokens = q.split(/\s+/).filter(Boolean);
      const scored: Array<{ entry: PaletteEntry; score: number }> = [];
      for (const entry of entries) {
        const titleLower = entry.title.toLowerCase();
        const hay = `${titleLower} ${entry.subtitle.toLowerCase()} ${entry.keywords.toLowerCase()}`;
        if (!tokens.every((tok) => hay.includes(tok))) continue;
        let score = 0;
        if (titleLower === q) score += 100;
        else if (titleLower.startsWith(q)) score += 60;
        else if (titleLower.includes(q)) score += 30;
        if (entry.group === 'Navigation' || entry.group === 'Actions') score += 10;
        if (entry.group === 'Workspaces') score += 6;
        scored.push({ entry, score });
      }
      scored.sort((a, b) => b.score - a.score);
      return scored.slice(0, 32).map((s) => s.entry);
    }, [entries, isOpen, mode, query]);

    useEffect(() => {
      setSelectedIndex(0);
    }, [query, mode]);

    useEffect(() => {
      const target = itemRefs.current[selectedIndex];
      if (target) {
        target.scrollIntoView({ block: 'nearest' });
      }
    }, [selectedIndex]);

    const executeEntry = useCallback(
      (entry: PaletteEntry | undefined) => {
        if (!entry) return;
        const stayOpenForShortcuts = entry.id === 'act-shortcuts';
        entry.onSelect();
        if (!stayOpenForShortcuts) {
          onClose();
        }
      },
      [onClose]
    );

    const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (mode === 'shortcuts') {
        if (e.key === 'Backspace' && !query) {
          setMode('search');
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filteredEntries.length === 0 ? 0 : (prev + 1) % filteredEntries.length
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filteredEntries.length === 0
            ? 0
            : (prev - 1 + filteredEntries.length) % filteredEntries.length
        );
      } else if (e.key === 'Enter') {
        e.preventDefault();
        executeEntry(filteredEntries[selectedIndex]);
      } else if (e.key === '?' && query === '') {
        e.preventDefault();
        setMode('shortcuts');
      }
    };

    const groupedEntries = useMemo(() => {
      const groups: Array<{ name: string; items: Array<{ entry: PaletteEntry; flatIdx: number }> }> = [];
      const map = new Map<string, Array<{ entry: PaletteEntry; flatIdx: number }>>();
      filteredEntries.forEach((entry, idx) => {
        let bucket = map.get(entry.group);
        if (!bucket) {
          bucket = [];
          map.set(entry.group, bucket);
          groups.push({ name: entry.group, items: bucket });
        }
        bucket.push({ entry, flatIdx: idx });
      });
      return groups;
    }, [filteredEntries]);

    const shortcutGroups = useMemo(() => {
      const groups: Array<{ name: string; items: ShortcutDef[] }> = [];
      const map = new Map<string, ShortcutDef[]>();
      const q = query.trim().toLowerCase();
      for (const s of KEYBOARD_SHORTCUTS) {
        if (q && !`${s.label} ${s.group} ${s.keys.join(' ')}`.toLowerCase().includes(q)) {
          continue;
        }
        let bucket = map.get(s.group);
        if (!bucket) {
          bucket = [];
          map.set(s.group, bucket);
          groups.push({ name: s.group, items: bucket });
        }
        bucket.push(s);
      }
      return groups;
    }, [query]);

    if (typeof document === 'undefined') return null;

    return createPortal(
      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-[410] flex items-start justify-center pt-[10vh] sm:pt-[12vh] px-3 sm:px-6 pointer-events-auto">
            {/* Scrim */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.16, ease: 'easeOut' } }}
              exit={{ opacity: 0, transition: { duration: 0.14, ease: 'easeIn' } }}
              onClick={onClose}
              className={`fixed inset-0 ${darkMode ? 'bg-slate-950/62' : 'bg-slate-900/28'}`}
            />

            {/* Palette Surface */}
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Aether Command Palette"
              initial={{ opacity: 0, y: -10, scale: 0.97 }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] },
              }}
              exit={{
                opacity: 0,
                y: -8,
                scale: 0.97,
                transition: { duration: 0.14, ease: [0.22, 1, 0.36, 1] },
              }}
              style={{
                willChange: 'transform, opacity',
                borderColor: darkMode ? 'rgba(255,255,255,0.16)' : 'rgba(148,163,184,0.42)',
                boxShadow: darkMode
                  ? `0 24px 64px -12px rgba(0,0,0,0.8), 0 0 28px -8px ${activePalette.primary}28`
                  : `0 24px 64px -12px rgba(15,23,42,0.22), 0 0 24px -8px ${activePalette.primary}20`,
              }}
              className={`relative z-10 w-full max-w-2xl rounded-2xl border overflow-hidden shadow-2xl liquid-glass no-lift ${
                darkMode ? 'bg-slate-950/88 text-slate-100' : 'bg-white/92 text-slate-900'
              }`}
            >
              {/* Search Header */}
              <div
                className={`flex items-center gap-2.5 px-4 py-3 border-b ${
                  darkMode ? 'border-white/10' : 'border-slate-200/90'
                }`}
              >
                <Search className="w-4 h-4 shrink-0" style={{ color: accentText }} />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  placeholder={
                    mode === 'shortcuts'
                      ? 'Filter keyboard shortcuts...'
                      : 'Jump to workspace, page, chat, source, or action...'
                  }
                  className={`flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400 ${
                    darkMode ? 'text-white' : 'text-slate-950'
                  }`}
                />

                <button
                  type="button"
                  onClick={() => setMode((prev) => (prev === 'search' ? 'shortcuts' : 'search'))}
                  style={
                    mode === 'shortcuts'
                      ? {
                          backgroundColor: `${activePalette.primary}22`,
                          borderColor: `${activePalette.primary}55`,
                          color: accentText,
                        }
                      : undefined
                  }
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border flex items-center gap-1 transition cursor-pointer ${
                    mode === 'shortcuts'
                      ? ''
                      : darkMode
                      ? 'border-white/12 text-slate-300 hover:bg-white/8 hover:text-white'
                      : 'border-slate-300/80 text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                  }`}
                  title="Toggle Keyboard Shortcuts View"
                >
                  <Keyboard className="w-3 h-3" />
                  <span>{mode === 'shortcuts' ? 'Search' : 'Shortcuts'}</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className={`p-1 rounded-lg transition cursor-pointer ${
                    darkMode
                      ? 'text-slate-400 hover:text-white hover:bg-white/10'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  aria-label="Close Command Palette"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Results / Shortcuts Body */}
              <div
                data-lenis-prevent
                data-lenis-prevent-wheel
                className="max-h-[56vh] overflow-y-auto p-2 space-y-3 overscroll-contain"
              >
                {mode === 'shortcuts' ? (
                  shortcutGroups.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500">
                      No matching keyboard shortcuts.
                    </div>
                  ) : (
                    shortcutGroups.map((group) => (
                      <div key={group.name} className="space-y-1">
                        <div
                          className={`px-2.5 pt-1 text-[10px] font-bold uppercase tracking-wider ${
                            darkMode ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          {group.name}
                        </div>
                        {group.items.map((item) => (
                          <div
                            key={item.id}
                            className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs ${
                              darkMode ? 'bg-white/[0.03]' : 'bg-slate-50/85'
                            }`}
                          >
                            <span className={darkMode ? 'text-slate-200 font-medium' : 'text-slate-800 font-medium'}>
                              {item.label}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {item.keys.map((k, kIdx) => (
                                <React.Fragment key={k}>
                                  {kIdx > 0 && (
                                    <span className="text-[10px] text-slate-400">+</span>
                                  )}
                                  <kbd
                                    className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold border ${
                                      darkMode
                                        ? 'bg-slate-900 border-white/15 text-slate-200'
                                        : 'bg-white border-slate-300 text-slate-800 shadow-2xs'
                                    }`}
                                  >
                                    {k}
                                  </kbd>
                                </React.Fragment>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    ))
                  )
                ) : groupedEntries.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    No matching workspaces, pages, chats, sources, or commands.
                  </div>
                ) : (
                  groupedEntries.map((group) => (
                    <div key={group.name} className="space-y-0.5">
                      <div
                        className={`px-2.5 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          darkMode ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        {group.name}
                      </div>
                      {group.items.map(({ entry, flatIdx }) => {
                        const isSelected = flatIdx === selectedIndex;
                        return (
                          <button
                            key={entry.id}
                            ref={(el) => {
                              itemRefs.current[flatIdx] = el;
                            }}
                            type="button"
                            onMouseEnter={() => setSelectedIndex(flatIdx)}
                            onClick={() => executeEntry(entry)}
                            style={
                              isSelected
                                ? {
                                    backgroundColor: `${activePalette.primary}1a`,
                                    borderColor: `${activePalette.primary}55`,
                                  }
                                : undefined
                            }
                            className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                              isSelected
                                ? ''
                                : darkMode
                                ? 'border-transparent hover:bg-white/[0.04]'
                                : 'border-transparent hover:bg-slate-100/80'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: isSelected
                                    ? `${activePalette.primary}25`
                                    : darkMode
                                    ? 'rgba(255,255,255,0.06)'
                                    : 'rgba(15,23,42,0.06)',
                                  color: isSelected
                                    ? accentText
                                    : darkMode
                                    ? '#cbd5e1'
                                    : '#475569',
                                }}
                              >
                                {entry.icon}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`text-xs font-semibold truncate ${
                                      darkMode ? 'text-slate-100' : 'text-slate-900'
                                    }`}
                                  >
                                    {entry.title}
                                  </span>
                                  {entry.badge && (
                                    <span
                                      className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full shrink-0"
                                      style={{
                                        backgroundColor: `${activePalette.primary}20`,
                                        color: accentText,
                                      }}
                                    >
                                      {entry.badge}
                                    </span>
                                  )}
                                </div>
                                <div
                                  className={`text-[11px] truncate ${
                                    darkMode ? 'text-slate-400' : 'text-slate-500'
                                  }`}
                                >
                                  {entry.subtitle}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {entry.shortcut && (
                                <kbd
                                  className={`hidden sm:inline-block px-1.5 py-0.5 rounded-md font-mono text-[10px] font-semibold border ${
                                    darkMode
                                      ? 'bg-slate-900/90 border-white/12 text-slate-300'
                                      : 'bg-slate-100 border-slate-300 text-slate-700'
                                  }`}
                                >
                                  {entry.shortcut}
                                </kbd>
                              )}
                              {isSelected ? (
                                <CornerDownLeft className="w-3.5 h-3.5" style={{ color: accentText }} />
                              ) : (
                                <ArrowRight className="w-3.5 h-3.5 opacity-35" />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>

              {/* Footer Hints */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-t text-[10px] font-medium ${
                  darkMode
                    ? 'border-white/10 bg-white/[0.02] text-slate-400'
                    : 'border-slate-200/90 bg-slate-50/70 text-slate-500'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span>↑↓ Navigate</span>
                  <span>↵ Select</span>
                  <span>Esc Close</span>
                </div>
                <div className="flex items-center gap-3">
                  <span>⌘K / Ctrl+K Palette</span>
                  <span>? Shortcuts</span>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>,
      document.body
    );
  }
);

CommandPalette.displayName = 'CommandPalette';
