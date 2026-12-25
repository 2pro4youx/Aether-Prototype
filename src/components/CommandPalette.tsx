import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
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
  Bell,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ActiveTab, ColorPalette, Workspace } from '../types';
import { getReadableAccentTextColor } from '../utils/contrastUtils';
import { getBlurTransitionTimings, useBlurTransitionSpeed } from '../utils/blurTransitionSpeed';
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
  isWorkspaceFocused?: boolean;
  isWorkspaceSelectorOpen?: boolean;
  workspaces: Workspace[];
  darkMode: boolean;
  activePalette: ColorPalette;
  onSelectTab: (tab: ActiveTab) => void;
  onSelectWorkspace: (workspaceId: string) => void;
  onSelectStudioSurface: (surface: PaletteSurfaceTarget) => void;
  onToggleWorkspaceSelector: () => void;
  onOpenCreate: () => void;
  onToggleDarkMode: () => void;
  onToggleNotifications?: () => void;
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
  { id: 'alt-slash', group: 'Command Palette', label: 'View Keyboard Shortcuts (Alt)', keys: ['Alt', '/'] },
  { id: 'alt-k', group: 'Command Palette', label: 'Open / Close Notifications', keys: ['Alt', 'K'] },
  { id: 'alt-1', group: 'Navigation', label: 'Go to Dashboard (Outside Workspace)', keys: ['Alt', '1'] },
  { id: 'alt-2', group: 'Navigation', label: 'Go to My Library (Outside Workspace)', keys: ['Alt', '2'] },
  { id: 'alt-3', group: 'Navigation', label: 'Go to Analytics (Outside Workspace)', keys: ['Alt', '3'] },
  { id: 'alt-4', group: 'Navigation', label: 'Go to Settings (Outside Workspace)', keys: ['Alt', '4'] },
  { id: 'ws-studio-nav', group: 'Navigation', label: 'Navigate Workspaces Studio Cards', keys: ['Alt', '1..9 / ← →'] },
  { id: 'ws-studio-open', group: 'Navigation', label: 'Open Highlighted Studio Workspace', keys: ['Enter'] },
  { id: 'alt-1-ws', group: 'Studios & Actions', label: 'Gemini Workspace (Focused Workspace)', keys: ['Alt', '1'] },
  { id: 'alt-2-ws', group: 'Studios & Actions', label: 'Aether Studio (Focused Workspace)', keys: ['Alt', '2'] },
  { id: 'alt-3-ws', group: 'Studios & Actions', label: 'Aether Note (Focused Workspace)', keys: ['Alt', '3'] },
  { id: 'hold-esc', group: 'Studios & Actions', label: 'Exit Active Workspace (Hold)', keys: ['Hold Esc'] },
  { id: 'alt-n', group: 'Studios & Actions', label: 'Open Create New', keys: ['Alt', 'N'] },
  { id: 'alt-w', group: 'Studios & Actions', label: 'Toggle Workspaces Studio', keys: ['Alt', 'W'] },
  { id: 'alt-t', group: 'Studios & Actions', label: 'Toggle Dark / Light Mode', keys: ['Alt', 'T'] },
  { id: 'alt-g', group: 'Studios & Actions', label: 'Switch to Gemini Workspace', keys: ['Alt', 'G'] },
  { id: 'alt-b', group: 'Studios & Actions', label: 'Switch to Aether Studio', keys: ['Alt', 'B'] },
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
    isWorkspaceFocused = false,
    isWorkspaceSelectorOpen = false,
    workspaces,
    darkMode,
    activePalette,
    onSelectTab,
    onSelectWorkspace,
    onSelectStudioSurface,
    onToggleWorkspaceSelector,
    onOpenCreate,
    onToggleDarkMode,
    onToggleNotifications,
    onJumpToWorkspaceTarget,
  }) => {
    const [query, setQuery] = useState('');
    const [mode, setMode] = useState<'search' | 'shortcuts'>(initialMode);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [bodyHeight, setBodyHeight] = useState<number | null>(null);
    const [heightAnimReady, setHeightAnimReady] = useState(false);
    const hasInitialMeasureRef = useRef(false);
    const bodyScrollRef = useRef<HTMLDivElement | null>(null);
    const bodyContentRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
    const accentText = getReadableAccentTextColor(activePalette.primary, darkMode);

    const [blurTransitionSpeed] = useBlurTransitionSpeed();
    const blurTimings = useMemo(
      () => getBlurTransitionTimings(blurTransitionSpeed),
      [blurTransitionSpeed]
    );
    const enterDuration = Math.max(0.16, blurTimings.eclipseInSec * 0.72);
    const exitDuration = Math.max(0.12, blurTimings.eclipseOutSec * 0.75);

    useEffect(() => {
      if (isOpen) {
        setMode(initialMode);
        setQuery('');
        setSelectedIndex(0);
        hasInitialMeasureRef.current = false;
        setHeightAnimReady(false);
        const id = requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
        return () => cancelAnimationFrame(id);
      } else {
        setBodyHeight(null);
        setHeightAnimReady(false);
        hasInitialMeasureRef.current = false;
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

        // Cmd/Ctrl + / or Alt + / toggles Shortcuts Reference inside Command Palette
        if (((mod && !e.altKey) || (e.altKey && !mod)) && e.code === 'Slash') {
          e.preventDefault();
          e.stopPropagation();
          if (isOpen && mode === 'shortcuts') {
            onClose();
          } else {
            onOpenPalette('shortcuts');
          }
          return;
        }

        // Alt + K toggles Notification Center
        if (e.altKey && !mod && e.code === 'KeyK') {
          e.preventDefault();
          e.stopPropagation();
          if (isOpen) {
            onClose();
          }
          onToggleNotifications?.();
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

        // Alt + navigation / studio shortcuts (using e.code so macOS Option symbols never break matching)
        if (e.altKey && !mod) {
          const hasBlockingModal =
            typeof document !== 'undefined' &&
            Boolean(document.querySelector('[aria-modal="true"]'));
          const workspaceFocusedNow = isWorkspaceFocused && !hasBlockingModal;

          // When Workspaces Studio is open, Alt+1..9 navigate studio cards instead of switching top-level tabs
          if (isWorkspaceSelectorOpen && /^Digit[1-9]$/.test(e.code)) {
            return;
          }

          switch (e.code) {
            case 'Digit1':
              e.preventDefault();
              if (workspaceFocusedNow) {
                onSelectStudioSurface('gemini');
              } else {
                onSelectTab('dashboard');
              }
              break;
            case 'Digit2':
              e.preventDefault();
              if (workspaceFocusedNow) {
                onSelectStudioSurface('notebooklm');
              } else {
                onSelectTab('library');
              }
              break;
            case 'Digit3':
              e.preventDefault();
              if (workspaceFocusedNow) {
                onSelectStudioSurface('onenote');
              } else {
                onSelectTab('analytics');
              }
              break;
            case 'Digit4':
              e.preventDefault();
              onSelectTab('settings');
              break;
            case 'KeyW':
              e.preventDefault();
              onToggleWorkspaceSelector();
              break;
            case 'KeyN':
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
      isWorkspaceFocused,
      isWorkspaceSelectorOpen,
      mode,
      onClose,
      onOpenCreate,
      onOpenPalette,
      onSelectStudioSurface,
      onSelectTab,
      onToggleDarkMode,
      onToggleNotifications,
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
          shortcut: isWorkspaceFocused ? undefined : 'Alt + 1',
          icon: <LayoutDashboard className="w-4 h-4" />,
          onSelect: () => onSelectTab('dashboard'),
        },
        {
          id: 'nav-library',
          group: 'Navigation',
          title: 'My Library',
          subtitle: 'Saved workspaces, folders, documents & exports',
          keywords: 'library folders saved archives',
          shortcut: isWorkspaceFocused ? undefined : 'Alt + 2',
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
          shortcut: isWorkspaceFocused ? undefined : 'Alt + 3',
          icon: <BarChart3 className="w-4 h-4" />,
          onSelect: () => onSelectTab('analytics'),
        },
        {
          id: 'nav-settings',
          group: 'Navigation',
          title: 'Settings',
          subtitle: 'Themes, palettes, AI models, sync & Nightcore Mouse',
          keywords: 'settings themes preferences sync backup api key',
          shortcut: 'Alt + 4',
          icon: <Settings className="w-4 h-4" />,
          onSelect: () => onSelectTab('settings'),
        },
        {
          id: 'act-create',
          group: 'Actions',
          title: 'Create New Item',
          subtitle: 'New workspace, note page, folder, planner, or task',
          keywords: 'new create add modal studio',
          shortcut: 'Alt + N',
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
          shortcut: isWorkspaceFocused ? 'Alt + 1 / G' : 'Alt + G',
          icon: <Bot className="w-4 h-4" />,
          onSelect: () => onSelectStudioSurface('gemini'),
        },
        {
          id: 'act-notebooklm',
          group: 'Actions',
          title: 'Open Aether Studio',
          subtitle: 'Source-grounded study studio & synthesis workbench',
          keywords: 'aether studio notebooklm sources pdf grounding synthesis',
          shortcut: isWorkspaceFocused ? 'Alt + 2 / B' : 'Alt + B',
          icon: <BookOpen className="w-4 h-4" />,
          onSelect: () => onSelectStudioSurface('notebooklm'),
        },
        {
          id: 'act-onenote',
          group: 'Actions',
          title: 'Open Aether-Note',
          subtitle: 'Rich block notes, diagrams, drawings & interactive tables',
          keywords: 'onenote notes editor blocks diagram drawing',
          shortcut: isWorkspaceFocused ? 'Alt + 3 / E' : 'Alt + E',
          icon: <FileText className="w-4 h-4" />,
          onSelect: () => onSelectStudioSurface('onenote'),
        },
        {
          id: 'act-notifications',
          group: 'Actions',
          title: 'Notifications & Changelog',
          subtitle: 'Open notifications, timetable alerts, tasks & release log',
          keywords: 'notifications alerts changelog timetable exams tasks bell',
          shortcut: 'Alt + K',
          icon: <Bell className="w-4 h-4" />,
          onSelect: () => {
            onClose();
            onToggleNotifications?.();
          },
        },
        {
          id: 'act-shortcuts',
          group: 'Actions',
          title: 'Keyboard Shortcuts Reference',
          subtitle: 'View all keyboard shortcuts across Aether',
          keywords: 'shortcuts hotkeys keys help',
          shortcut: '⌘/ · Alt+/',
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
      isWorkspaceFocused,
      mode,
      onJumpToWorkspaceTarget,
      onOpenCreate,
      onSelectStudioSurface,
      onSelectTab,
      onSelectWorkspace,
      onToggleDarkMode,
      onToggleNotifications,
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

    const maxBodyHeight = useMemo(() => {
      if (typeof window === 'undefined') return 420;
      return Math.max(220, Math.min(480, Math.round(window.innerHeight * 0.56)));
    }, [isOpen]);

    useLayoutEffect(() => {
      if (!isOpen) return;
      const node = bodyContentRef.current;
      if (!node) return;

      const syncHeight = () => {
        const natural = Math.ceil(node.scrollHeight);
        if (natural > 0) {
          const clamped = Math.min(natural, maxBodyHeight);
          setBodyHeight((prev) => (prev === clamped ? prev : clamped));
          if (!hasInitialMeasureRef.current) {
            hasInitialMeasureRef.current = true;
            requestAnimationFrame(() => setHeightAnimReady(true));
          }
        }
      };

      syncHeight();
      if (typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(syncHeight);
      ro.observe(node);
      return () => ro.disconnect();
    }, [isOpen, mode, filteredEntries.length, shortcutGroups.length, maxBodyHeight]);

    // Scroll to top cleanly when switching between Search and Shortcuts
    useEffect(() => {
      if (isOpen && bodyScrollRef.current) {
        bodyScrollRef.current.scrollTop = 0;
      }
    }, [isOpen, mode]);

    const modePanelVariants = useMemo(
      () => ({
        enter: (currentMode: 'search' | 'shortcuts') => ({
          opacity: 0,
          x: currentMode === 'shortcuts' ? 18 : -18,
        }),
        center: {
          opacity: 1,
          x: 0,
        },
        exit: (currentMode: 'search' | 'shortcuts') => ({
          opacity: 0,
          x: currentMode === 'shortcuts' ? -18 : 18,
        }),
      }),
      []
    );

    const switchMode = useCallback((nextMode: 'search' | 'shortcuts') => {
      setMode(nextMode);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }, []);

    if (typeof document === 'undefined') return null;

    let cumulativeShortcutRowIdx = 0;

    return createPortal(
      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-[410] flex items-start justify-center pt-[10vh] sm:pt-[12vh] px-3 sm:px-6 pointer-events-auto">
            {/* Scrim */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: enterDuration * 0.85, ease: 'easeOut' } }}
              exit={{ opacity: 0, transition: { duration: exitDuration, ease: 'easeIn' } }}
              onClick={onClose}
              className={`fixed inset-0 backdrop-blur-[5px] ${
                darkMode ? 'bg-slate-950/60' : 'bg-slate-900/26'
              }`}
            />

            {/* Palette Surface */}
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Aether Command Palette"
              initial={{ opacity: 0, y: -16, scale: 0.95 }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                transition: { type: 'spring', stiffness: 460, damping: 32, mass: 0.78 },
              }}
              exit={{
                opacity: 0,
                y: -10,
                scale: 0.96,
                transition: { duration: exitDuration, ease: [0.22, 1, 0.36, 1] },
              }}
              style={{
                willChange: 'transform, opacity',
                borderColor: darkMode ? 'rgba(255,255,255,0.16)' : 'rgba(148,163,184,0.42)',
                boxShadow: darkMode
                  ? `0 24px 64px -12px rgba(0,0,0,0.82), 0 0 32px -8px ${activePalette.primary}30`
                  : `0 24px 64px -12px rgba(15,23,42,0.22), 0 0 26px -8px ${activePalette.primary}22`,
              }}
              className={`relative z-10 w-full max-w-2xl rounded-2xl border overflow-hidden shadow-2xl liquid-glass no-lift ${
                darkMode ? 'bg-slate-950/90 text-slate-100' : 'bg-white/93 text-slate-900'
              }`}
            >
              {/* Search / Mode Header */}
              <div
                className={`flex items-center gap-2.5 px-4 py-3 border-b ${
                  darkMode ? 'border-white/10' : 'border-slate-200/90'
                }`}
              >
                <div className="relative w-4 h-4 shrink-0 flex items-center justify-center">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={mode}
                      initial={{ opacity: 0, scale: 0.65, rotate: mode === 'shortcuts' ? -22 : 22 }}
                      animate={{ opacity: 1, scale: 1, rotate: 0 }}
                      exit={{ opacity: 0, scale: 0.65, rotate: mode === 'shortcuts' ? 22 : -22 }}
                      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                      className="flex items-center justify-center"
                      style={{ color: accentText }}
                    >
                      {mode === 'shortcuts' ? (
                        <Keyboard className="w-4 h-4" />
                      ) : (
                        <Search className="w-4 h-4" />
                      )}
                    </motion.span>
                  </AnimatePresence>
                </div>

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

                {/* Segmented Search / Shortcuts Switcher with sliding glass pill */}
                <div
                  role="tablist"
                  aria-label="Command palette mode"
                  className={`flex items-center gap-0.5 p-0.5 rounded-xl border shrink-0 ${
                    darkMode
                      ? 'bg-white/[0.04] border-white/10'
                      : 'bg-slate-900/[0.04] border-slate-200/90'
                  }`}
                >
                  {(
                    [
                      { id: 'search', label: 'Search', icon: <Search className="w-3 h-3" /> },
                      { id: 'shortcuts', label: 'Shortcuts', icon: <Keyboard className="w-3 h-3" /> },
                    ] as const
                  ).map((tab) => {
                    const isActive = mode === tab.id;
                    return (
                      <motion.button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        whileTap={{ scale: 0.95 }}
                        onClick={() => switchMode(tab.id)}
                        className={`relative px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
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
                            layoutId="command-palette-mode-pill"
                            transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                            className="absolute inset-0 rounded-lg border pointer-events-none"
                            style={{
                              backgroundColor: `${activePalette.primary}22`,
                              borderColor: `${activePalette.primary}55`,
                              boxShadow: `0 2px 10px -2px ${activePalette.primary}30`,
                            }}
                          />
                        )}
                        <span
                          className="relative z-10 flex items-center"
                          style={isActive ? { color: accentText } : undefined}
                        >
                          {tab.icon}
                        </span>
                        <span className="relative z-10 hidden sm:inline">{tab.label}</span>
                      </motion.button>
                    );
                  })}
                </div>

                <motion.button
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.9 }}
                  type="button"
                  onClick={onClose}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    darkMode
                      ? 'text-slate-400 hover:text-white hover:bg-white/10'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  aria-label="Close Command Palette"
                >
                  <X className="w-4 h-4" />
                </motion.button>
              </div>

              {/* Smooth-Height Scrollable Results / Shortcuts Body */}
              <motion.div
                ref={bodyScrollRef}
                data-lenis-prevent
                data-lenis-prevent-wheel
                initial={false}
                animate={bodyHeight !== null ? { height: bodyHeight } : undefined}
                transition={
                  heightAnimReady
                    ? { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
                    : { duration: 0 }
                }
                style={{ maxHeight: maxBodyHeight }}
                className="overflow-y-auto overflow-x-hidden overscroll-contain"
              >
                <div ref={bodyContentRef} className="p-2">
                  <AnimatePresence mode="wait" initial={false} custom={mode}>
                    {mode === 'shortcuts' ? (
                      <motion.div
                        key="palette-mode-shortcuts"
                        custom={mode}
                        variants={modePanelVariants}
                        initial="enter"
                        animate="center"
                        exit="exit"
                        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                        className="space-y-3"
                      >
                        {shortcutGroups.length === 0 ? (
                          <motion.div
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                            className="py-10 text-center text-xs text-slate-500"
                          >
                            No matching keyboard shortcuts.
                          </motion.div>
                        ) : (
                          shortcutGroups.map((group, groupIdx) => (
                            <motion.div
                              key={group.name}
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{
                                duration: 0.18,
                                delay: Math.min(groupIdx * 0.04, 0.12),
                                ease: [0.22, 1, 0.36, 1],
                              }}
                              className="space-y-1"
                            >
                              <div
                                className={`px-2.5 pt-1 text-[10px] font-bold uppercase tracking-wider ${
                                  darkMode ? 'text-slate-400' : 'text-slate-500'
                                }`}
                              >
                                {group.name}
                              </div>
                              {group.items.map((item) => {
                                const rowIdx = cumulativeShortcutRowIdx++;
                                return (
                                  <motion.div
                                    key={item.id}
                                    initial={{ opacity: 0, y: 6 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{
                                      duration: 0.16,
                                      delay: Math.min(rowIdx * 0.018, 0.18),
                                      ease: [0.22, 1, 0.36, 1],
                                    }}
                                    whileHover={{ x: 3 }}
                                    className={`group flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition-colors ${
                                      darkMode
                                        ? 'bg-white/[0.03] border-white/[0.04] hover:bg-white/[0.06] hover:border-white/12'
                                        : 'bg-slate-50/85 border-slate-200/60 hover:bg-slate-100/90 hover:border-slate-300/80'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span
                                        className="w-1.5 h-1.5 rounded-full opacity-45 group-hover:opacity-100 group-hover:scale-125 transition-all shrink-0"
                                        style={{ backgroundColor: activePalette.primary }}
                                      />
                                      <span
                                        className={`truncate ${
                                          darkMode
                                            ? 'text-slate-200 font-medium group-hover:text-white'
                                            : 'text-slate-800 font-medium group-hover:text-slate-950'
                                        }`}
                                      >
                                        {item.label}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {item.keys.map((k, kIdx) => (
                                        <React.Fragment key={k}>
                                          {kIdx > 0 && (
                                            <span className="text-[10px] text-slate-400">+</span>
                                          )}
                                          <kbd
                                            className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold border transition-transform duration-150 group-hover:-translate-y-px ${
                                              darkMode
                                                ? 'bg-slate-900 border-white/15 text-slate-200 group-hover:border-white/30'
                                                : 'bg-white border-slate-300 text-slate-800 shadow-2xs group-hover:border-slate-400'
                                            }`}
                                          >
                                            {k}
                                          </kbd>
                                        </React.Fragment>
                                      ))}
                                    </div>
                                  </motion.div>
                                );
                              })}
                            </motion.div>
                          ))
                        )}
                      </motion.div>
                    ) : (
                      <motion.div
                        key="palette-mode-search"
                        custom={mode}
                        variants={modePanelVariants}
                        initial="enter"
                        animate="center"
                        exit="exit"
                        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                        className="space-y-3"
                      >
                        {groupedEntries.length === 0 ? (
                          <motion.div
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                            className="py-10 text-center text-xs text-slate-500"
                          >
                            No matching workspaces, pages, chats, sources, or commands.
                          </motion.div>
                        ) : (
                          groupedEntries.map((group, groupIdx) => (
                            <motion.div
                              key={group.name}
                              initial={{ opacity: 0, y: 7 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{
                                duration: 0.16,
                                delay: Math.min(groupIdx * 0.03, 0.11),
                                ease: [0.22, 1, 0.36, 1],
                              }}
                              className="space-y-0.5"
                            >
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
                                    className={`relative w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-transparent text-left transition-colors cursor-pointer ${
                                      isSelected
                                        ? ''
                                        : darkMode
                                        ? 'hover:bg-white/[0.03]'
                                        : 'hover:bg-slate-100/70'
                                    }`}
                                  >
                                    {/* Smooth sliding active selection pill */}
                                    {isSelected && (
                                      <motion.span
                                        layoutId="command-palette-active-item"
                                        transition={{
                                          type: 'spring',
                                          stiffness: 540,
                                          damping: 38,
                                          mass: 0.62,
                                        }}
                                        style={{
                                          backgroundColor: `${activePalette.primary}1a`,
                                          borderColor: `${activePalette.primary}55`,
                                          boxShadow: `0 4px 16px -4px ${activePalette.primary}22`,
                                        }}
                                        className="absolute inset-0 rounded-xl border pointer-events-none"
                                      />
                                    )}

                                    <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                                      <div
                                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-150 ${
                                          isSelected ? 'scale-105' : 'scale-100'
                                        }`}
                                        style={{
                                          backgroundColor: isSelected
                                            ? `${activePalette.primary}26`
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
                                            className={`text-xs font-semibold truncate transition-colors duration-150 ${
                                              darkMode
                                                ? isSelected
                                                  ? 'text-white'
                                                  : 'text-slate-100'
                                                : isSelected
                                                ? 'text-slate-950'
                                                : 'text-slate-900'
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

                                    <div className="relative z-10 flex items-center gap-2 shrink-0">
                                      {entry.shortcut && (
                                        <kbd
                                          className={`hidden sm:inline-block px-1.5 py-0.5 rounded-md font-mono text-[10px] font-semibold border transition-colors ${
                                            isSelected
                                              ? darkMode
                                                ? 'bg-slate-900 border-white/25 text-white'
                                                : 'bg-white border-slate-400 text-slate-950'
                                              : darkMode
                                              ? 'bg-slate-900/90 border-white/12 text-slate-300'
                                              : 'bg-slate-100 border-slate-300 text-slate-700'
                                          }`}
                                        >
                                          {entry.shortcut}
                                        </kbd>
                                      )}
                                      {isSelected ? (
                                        <motion.span
                                          key={`enter-${entry.id}`}
                                          initial={{ opacity: 0, x: -4, scale: 0.85 }}
                                          animate={{ opacity: 1, x: 0, scale: 1 }}
                                          transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                                          className="flex items-center"
                                        >
                                          <CornerDownLeft className="w-3.5 h-3.5" style={{ color: accentText }} />
                                        </motion.span>
                                      ) : (
                                        <ArrowRight className="w-3.5 h-3.5 opacity-35" />
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </motion.div>
                          ))
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>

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
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={mode}
                    initial={{ opacity: 0, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -3 }}
                    transition={{ duration: 0.12 }}
                    className="flex items-center gap-3"
                  >
                    {mode === 'shortcuts' ? (
                      <>
                        <span>{KEYBOARD_SHORTCUTS.length} Shortcuts</span>
                        <span>⌫ Back to Search</span>
                      </>
                    ) : (
                      <>
                        <span>{filteredEntries.length} Results</span>
                        <span>⌘K / Ctrl+K Palette</span>
                        <span>⌘/ / Ctrl+/ Shortcuts</span>
                      </>
                    )}
                  </motion.div>
                </AnimatePresence>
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
