import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Code2,
  Files,
  Search,
  Plus,
  ChevronRight,
  ChevronDown,
  FileCode2,
  Terminal,
  RefreshCw,
  FolderOpen,
  Sparkles,
  Check,
  Maximize2,
  Minimize2,
  NotebookPen,
  ArrowLeft,
  ExternalLink,
} from 'lucide-react';
import type {
  Workspace,
  OneNoteNotebook,
  OneNoteSection,
  OneNotePage,
  NoteBlock,
  ColorPalette,
} from '../types';
import { CodeEditor } from '../utils/codeHighlighter';
import { getLanguageTheme } from '../utils/languageThemes';
import { getActiveOneNoteContext } from '../utils/onenoteNoteWriter';

export interface AetherIdeModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspaces: Workspace[];
  activeWorkspaceId?: string;
  initialBlockId?: string | null;
  onUpdateCodeBlock: (
    workspaceId: string,
    notebookId: string,
    sectionId: string,
    pageId: string,
    blockId: string,
    patch: { content?: string; language?: string }
  ) => void;
  onCreateCodeBlock?: (
    workspaceId: string,
    notebookId: string,
    sectionId: string,
    pageId: string,
    options?: { language?: string; initialContent?: string }
  ) => string | void;
  darkMode: boolean;
  activePalette: ColorPalette;
  standalone?: boolean;
  workspaceName?: string;
  onJumpToCodeBlockNote?: (
    workspaceId: string,
    notebookId: string,
    sectionId: string,
    pageId: string,
    blockId: string
  ) => void;
}

interface IndexedCodeFile {
  blockId: string;
  workspaceId: string;
  workspaceName: string;
  notebookId: string;
  notebookTitle: string;
  sectionId: string;
  sectionTitle: string;
  pageId: string;
  pageTitle: string;
  language: string;
  content: string;
  fileName: string;
  blockOrdinal: number;
}

const SCRATCHPAD_ID = '__aether_ide_scratchpad__';
const SCRATCHPAD_CONTENT_KEY = 'aether_ide_scratchpad_v1';
const SCRATCHPAD_LANG_KEY = 'aether_ide_scratchpad_lang_v1';

const LANG_EXTENSIONS: Record<string, string> = {
  python: 'py',
  javascript: 'js',
  typescript: 'ts',
  cpp: 'cpp',
  c: 'c',
  rust: 'rs',
  go: 'go',
  bash: 'sh',
  sql: 'sql',
  json: 'json',
  html: 'html',
  css: 'css',
};

function getExtForLang(lang: string): string {
  const norm = String(lang || 'python').trim().toLowerCase();
  return LANG_EXTENSIONS[norm] || 'txt';
}

function buildFileName(pageTitle: string, language: string, ordinal: number, totalOnPage: number): string {
  const slug = String(pageTitle || 'untitled')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 26) || 'note';
  const ext = getExtForLang(language);
  return totalOnPage > 1 ? `${slug}_${ordinal}.${ext}` : `${slug}.${ext}`;
}

export const AetherIdeModal: React.FC<AetherIdeModalProps> = ({
  isOpen,
  onClose,
  workspaces,
  activeWorkspaceId,
  initialBlockId,
  onUpdateCodeBlock,
  onCreateCodeBlock,
  darkMode,
  activePalette,
  standalone = false,
  workspaceName,
  onJumpToCodeBlockNote,
}) => {
  const lastWorkspaceIdRef = React.useRef<string | undefined>(activeWorkspaceId);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [collapsedWorkspaces, setCollapsedWorkspaces] = useState<Record<string, boolean>>({});

  const [scratchContent, setScratchContent] = useState<string>(() => {
    try {
      return (
        localStorage.getItem(SCRATCHPAD_CONTENT_KEY) ??
        '# Aether VS Code Scratchpad\n# Create a "+ New Synced File" to sync directly with an Aether-Note code block.\n\ndef greet(name: str) -> str:\n    return f"Hello from Aether IDE, {name}!"\n\nprint(greet("Developer"))\n'
      );
    } catch {
      return '';
    }
  });
  const [scratchLang, setScratchLang] = useState<string>(() => {
    try {
      return localStorage.getItem(SCRATCHPAD_LANG_KEY) || 'python';
    } catch {
      return 'python';
    }
  });

  // Live index of ALL code blocks across all Aether-Note workspaces -> instant two-way reflection
  const indexedFiles = useMemo<IndexedCodeFile[]>(() => {
    const out: IndexedCodeFile[] = [];
    for (const ws of workspaces) {
      for (const nb of ws.notebooks || []) {
        for (const sec of nb.sections || []) {
          for (const page of sec.pages || []) {
            const codeBlocks = (page.blocks || []).filter((b: NoteBlock) => b.type === 'code');
            codeBlocks.forEach((blk: NoteBlock, idx: number) => {
              const lang = blk.language || 'python';
              out.push({
                blockId: blk.id,
                workspaceId: ws.id,
                workspaceName: ws.name || 'Workspace',
                notebookId: nb.id,
                notebookTitle: nb.title || 'Notebook',
                sectionId: sec.id,
                sectionTitle: sec.title || 'Section',
                pageId: page.id,
                pageTitle: page.title || 'Untitled Page',
                language: lang,
                content: blk.content || '',
                fileName: buildFileName(page.title || 'note', lang, idx + 1, codeBlocks.length),
                blockOrdinal: idx + 1,
              });
            });
          }
        }
      }
    }
    return out;
  }, [workspaces]);

  const filesById = useMemo(() => {
    const map = new Map<string, IndexedCodeFile>();
    for (const f of indexedFiles) {
      map.set(f.blockId, f);
    }
    return map;
  }, [indexedFiles]);

  const [openTabIds, setOpenTabIds] = useState<string[]>([SCRATCHPAD_ID]);
  const [activeTabId, setActiveTabId] = useState<string>(SCRATCHPAD_ID);
  const [justSyncedBadge, setJustSyncedBadge] = useState(false);

  // Determine preferred default target when opened, when activeWorkspaceId switches, or when initialBlockId changes
  useEffect(() => {
    if (!isOpen && !standalone) return;
    if (initialBlockId && filesById.has(initialBlockId)) {
      setOpenTabIds((prev) => (prev.includes(initialBlockId) ? prev : [initialBlockId, ...prev]));
      setActiveTabId(initialBlockId);
      lastWorkspaceIdRef.current = activeWorkspaceId;
      return;
    }

    const wsChanged = lastWorkspaceIdRef.current !== activeWorkspaceId;
    if (wsChanged) {
      lastWorkspaceIdRef.current = activeWorkspaceId;
      const nextWsFiles = indexedFiles.filter((f) => f.workspaceId === activeWorkspaceId);
      if (nextWsFiles.length > 0) {
        const first = nextWsFiles[0];
        setOpenTabIds((prev) => (prev.includes(first.blockId) ? prev : [first.blockId, ...prev]));
        setActiveTabId(first.blockId);
        return;
      }
    }

    // If current active tab no longer exists or is still initial scratchpad while workspace has code blocks
    const hasValidActive =
      activeTabId === SCRATCHPAD_ID ? false : filesById.has(activeTabId);
    if (!hasValidActive) {
      const activeWsFiles = indexedFiles.filter((f) => f.workspaceId === activeWorkspaceId);
      const preferred = activeWsFiles[0] || indexedFiles[0];
      if (preferred) {
        setOpenTabIds((prev) =>
          prev.includes(preferred.blockId) ? prev : [preferred.blockId, ...prev]
        );
        setActiveTabId(preferred.blockId);
      } else {
        setOpenTabIds((prev) => (prev.includes(SCRATCHPAD_ID) ? prev : [SCRATCHPAD_ID]));
        setActiveTabId(SCRATCHPAD_ID);
      }
    }
  }, [isOpen, standalone, initialBlockId, activeWorkspaceId, indexedFiles, filesById, activeTabId]);

  // Prune any closed/deleted code blocks from openTabIds cleanly
  useEffect(() => {
    setOpenTabIds((prev) => {
      const filtered = prev.filter((id) => id === SCRATCHPAD_ID || filesById.has(id));
      return filtered.length > 0 ? filtered : [SCRATCHPAD_ID];
    });
    if (activeTabId !== SCRATCHPAD_ID && !filesById.has(activeTabId)) {
      setActiveTabId(indexedFiles[0]?.blockId || SCRATCHPAD_ID);
    }
  }, [filesById, activeTabId, indexedFiles]);

  // Persist scratchpad to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(SCRATCHPAD_CONTENT_KEY, scratchContent);
    } catch {
      // ignore storage errors
    }
  }, [scratchContent]);

  useEffect(() => {
    try {
      localStorage.setItem(SCRATCHPAD_LANG_KEY, scratchLang);
    } catch {
      // ignore storage errors
    }
  }, [scratchLang]);

  // Keyboard shortcut Ctrl/Cmd + B to toggle Explorer, Escape to exit fullscreen/close
  useEffect(() => {
    if (!isOpen && !standalone) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      }
      if (e.key === 'Escape' && !standalone) {
        if (isFullscreen) {
          setIsFullscreen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, standalone, isFullscreen]);

  const activeFile = activeTabId !== SCRATCHPAD_ID ? filesById.get(activeTabId) || null : null;

  const filteredTree = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? indexedFiles.filter(
          (f) =>
            f.fileName.toLowerCase().includes(q) ||
            f.pageTitle.toLowerCase().includes(q) ||
            f.workspaceName.toLowerCase().includes(q) ||
            f.language.toLowerCase().includes(q) ||
            f.content.toLowerCase().includes(q)
        )
      : indexedFiles;

    const byWorkspace = new Map<string, { id: string; name: string; files: IndexedCodeFile[] }>();
    for (const file of list) {
      let bucket = byWorkspace.get(file.workspaceId);
      if (!bucket) {
        bucket = { id: file.workspaceId, name: file.workspaceName, files: [] };
        byWorkspace.set(file.workspaceId, bucket);
      }
      bucket.files.push(file);
    }

    // Prioritize activeWorkspace first
    return Array.from(byWorkspace.values()).sort((a, b) => {
      if (a.id === activeWorkspaceId) return -1;
      if (b.id === activeWorkspaceId) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [indexedFiles, searchQuery, activeWorkspaceId]);

  const handleSelectFile = useCallback((id: string) => {
    setOpenTabIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setActiveTabId(id);
  }, []);

  const handleCloseTab = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.stopPropagation();
      setOpenTabIds((prev) => {
        const next = prev.filter((t) => t !== id);
        if (next.length === 0) {
          setActiveTabId(SCRATCHPAD_ID);
          return [SCRATCHPAD_ID];
        }
        if (activeTabId === id) {
          const closedIdx = prev.indexOf(id);
          const fallbackId = next[Math.min(closedIdx, next.length - 1)] || next[0];
          setActiveTabId(fallbackId);
        }
        return next;
      });
    },
    [activeTabId]
  );

  const handleCreateSyncedCodeFile = useCallback(
    (promoteScratchpad = false) => {
      if (!onCreateCodeBlock) return;
      const targetWs =
        workspaces.find((w) => w.id === activeWorkspaceId) ||
        workspaces.find((w) => (w.notebooks || []).length > 0) ||
        workspaces[0];
      if (!targetWs) return;

      const notebooks = targetWs.notebooks || [];
      if (notebooks.length === 0) return;

      const memCtx = getActiveOneNoteContext(targetWs.id);
      const nb = notebooks.find((n: OneNoteNotebook) => n.id === memCtx?.notebookId) || notebooks[0];
      const sec = nb?.sections.find((s: OneNoteSection) => s.id === memCtx?.sectionId) || nb?.sections[0];
      const page = sec?.pages.find((p: OneNotePage) => p.id === memCtx?.pageId) || sec?.pages[0];
      if (!nb || !sec || !page) return;

      const initialLang = promoteScratchpad ? scratchLang : 'python';
      const initialContent = promoteScratchpad
        ? scratchContent
        : `# ${page.title || 'Code Block'}\n\ndef main():\n    print("Synced with Aether-Note!")\n\nif __name__ == "__main__":\n    main()\n`;

      const createdBlockId = onCreateCodeBlock(targetWs.id, nb.id, sec.id, page.id, {
        language: initialLang,
        initialContent,
      });

      if (typeof createdBlockId === 'string' && createdBlockId) {
        setOpenTabIds((prev) => (prev.includes(createdBlockId) ? prev : [...prev, createdBlockId]));
        setActiveTabId(createdBlockId);
        setJustSyncedBadge(true);
        setTimeout(() => setJustSyncedBadge(false), 1800);
      }
    },
    [onCreateCodeBlock, workspaces, activeWorkspaceId, scratchLang, scratchContent]
  );

  const activeContent = activeFile ? activeFile.content : scratchContent;
  const activeLanguage = activeFile ? activeFile.language : scratchLang;
  const activeTheme = getLanguageTheme(activeLanguage);
  const activeLineCount = Math.max(1, (activeContent || '').split('\n').length);

  const handleEditorChange = useCallback(
    (nextVal: string) => {
      if (activeFile) {
        onUpdateCodeBlock(
          activeFile.workspaceId,
          activeFile.notebookId,
          activeFile.sectionId,
          activeFile.pageId,
          activeFile.blockId,
          { content: nextVal }
        );
      } else {
        setScratchContent(nextVal);
      }
    },
    [activeFile, onUpdateCodeBlock]
  );

  const handleEditorLanguageChange = useCallback(
    (nextLang: string) => {
      if (activeFile) {
        onUpdateCodeBlock(
          activeFile.workspaceId,
          activeFile.notebookId,
          activeFile.sectionId,
          activeFile.pageId,
          activeFile.blockId,
          { language: nextLang }
        );
      } else {
        setScratchLang(nextLang);
      }
    },
    [activeFile, onUpdateCodeBlock]
  );

  const ideShell = (
    <div
      data-lenis-prevent
      className={`relative flex-1 min-h-0 w-full h-full flex flex-col overflow-hidden ${
        standalone
          ? darkMode
            ? 'bg-[#121318]/92 text-slate-100'
            : 'bg-[#f8fafc]/95 text-slate-900'
          : ''
      }`}
    >
            {/* VS Code Titlebar — Aether Liquid Glass Edition */}
            <div
              className={`h-11 shrink-0 px-3 sm:px-4 flex items-center justify-between gap-3 border-b ${
                darkMode
                  ? 'bg-[#141417]/95 border-white/10 text-slate-200'
                  : 'bg-slate-100/95 border-slate-200 text-slate-800'
              }`}
            >
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                {standalone && (
                  <button
                    type="button"
                    onClick={onClose}
                    className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer shrink-0 ${
                      darkMode
                        ? 'bg-white/[0.05] border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
                        : 'bg-white border-slate-200 text-slate-700 hover:text-slate-950 hover:bg-slate-50'
                    }`}
                    title="Back to Library"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Library</span>
                  </button>
                )}
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center border shrink-0"
                  style={{
                    backgroundColor: `${activePalette.primary}20`,
                    borderColor: `${activePalette.primary}45`,
                    color: activePalette.primary,
                  }}
                >
                  <Code2 className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex items-center gap-2">
                  <span className="text-xs sm:text-sm font-bold tracking-tight whitespace-nowrap truncate">
                    {standalone && workspaceName ? workspaceName : 'Aether IDE'}
                  </span>
                  <span className={`hidden sm:inline text-xs ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                    /
                  </span>
                  <span className={`hidden sm:inline text-xs truncate font-medium ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    {activeFile
                      ? `${activeFile.workspaceName} › ${activeFile.pageTitle}`
                      : 'Standalone Scratchpad'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeFile ? (
                  <>
                    <div
                      className={`hidden md:flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-lg border ${
                        darkMode
                          ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-300'
                          : 'bg-emerald-50 border-emerald-300 text-emerald-700'
                      }`}
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span className="whitespace-nowrap">Live Synced · Aether-Note</span>
                    </div>
                    {onJumpToCodeBlockNote &&
                      workspaces.find((w) => w.id === activeFile.workspaceId)?.mode !== 'ide-only' && (
                      <button
                        type="button"
                        onClick={() =>
                          onJumpToCodeBlockNote(
                            activeFile.workspaceId,
                            activeFile.notebookId,
                            activeFile.sectionId,
                            activeFile.pageId,
                            activeFile.blockId
                          )
                        }
                        className={`hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                          darkMode
                            ? 'bg-sky-500/12 border-sky-400/30 text-sky-300 hover:bg-sky-500/22'
                            : 'bg-sky-50 border-sky-300 text-sky-700 hover:bg-sky-100'
                        }`}
                        title="Open the synced Aether-Note page containing this code block"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span className="whitespace-nowrap">View Note Block</span>
                      </button>
                    )}
                  </>
                ) : (
                  onCreateCodeBlock &&
                  workspaces.some((w) => (w.notebooks || []).length > 0) && (
                    <button
                      type="button"
                      onClick={() => handleCreateSyncedCodeFile(true)}
                      className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                        darkMode
                          ? 'bg-sky-500/15 border-sky-400/35 text-sky-300 hover:bg-sky-500/25'
                          : 'bg-sky-50 border-sky-300 text-sky-700 hover:bg-sky-100'
                      }`}
                      title="Save scratchpad as a live synced code block inside Aether-Note"
                    >
                      <NotebookPen className="w-3 h-3" />
                      <span className="whitespace-nowrap">Sync to Aether-Note</span>
                    </button>
                  )
                )}

                {justSyncedBadge && (
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                    <Check className="w-3.5 h-3.5" />
                    <span>Created</span>
                  </span>
                )}

                {!standalone && (
                  <>
                    <button
                      type="button"
                      onClick={() => setIsFullscreen((f) => !f)}
                      className={`p-1.5 rounded-lg transition cursor-pointer ${
                        darkMode
                          ? 'text-slate-400 hover:text-white hover:bg-white/10'
                          : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                      }`}
                      title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen IDE'}
                    >
                      {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      onClick={onClose}
                      className={`p-1.5 rounded-lg transition cursor-pointer ${
                        darkMode
                          ? 'text-slate-400 hover:text-white hover:bg-white/10'
                          : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                      }`}
                      aria-label="Close Aether IDE"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* VS Code Body: Activity Rail + Collapsible Explorer + Tabbed CodeEditor */}
            <div className="flex-1 min-h-0 flex overflow-hidden">
              {/* Far-left Activity Bar */}
              <div
                className={`w-11 shrink-0 flex flex-col items-center py-2.5 gap-2 border-r ${
                  darkMode ? 'bg-[#141417] border-white/10' : 'bg-slate-100 border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSidebarOpen((v) => !v)}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                    sidebarOpen
                      ? darkMode
                        ? 'bg-white/10 text-white'
                        : 'bg-white text-slate-900 shadow-xs'
                      : darkMode
                      ? 'text-slate-500 hover:text-slate-200'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                  title="Explorer (Ctrl+B)"
                >
                  <Files className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSidebarOpen(true);
                    setSearchVisible((v) => !v);
                  }}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                    searchVisible
                      ? darkMode
                        ? 'bg-white/10 text-white'
                        : 'bg-white text-slate-900 shadow-xs'
                      : darkMode
                      ? 'text-slate-500 hover:text-slate-200'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                  title="Filter Synced Code Blocks"
                >
                  <Search className="w-4 h-4" />
                </button>

                <div className="mt-auto pt-2 flex flex-col items-center gap-1.5">
                  <span
                    title="Integrated PTY Terminal active inside editor"
                    className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                      darkMode ? 'text-slate-500' : 'text-slate-500'
                    }`}
                  >
                    <Terminal className="w-4 h-4" />
                  </span>
                </div>
              </div>

              {/* Left Explorer Drawer */}
              {sidebarOpen && (
                <aside
                  className={`w-60 sm:w-64 shrink-0 border-r flex flex-col min-h-0 ${
                    darkMode
                      ? 'bg-[#1a1a1f] border-white/10 text-slate-300'
                      : 'bg-slate-50/95 border-slate-200 text-slate-700'
                  }`}
                >
                  <div
                    className={`h-9 px-3 flex items-center justify-between border-b shrink-0 ${
                      darkMode ? 'border-white/8' : 'border-slate-200/80'
                    }`}
                  >
                    <span className="text-[11px] font-bold uppercase tracking-wider opacity-75">
                      Explorer
                    </span>
                    {onCreateCodeBlock && workspaces.some((w) => (w.notebooks || []).length > 0) && (
                      <button
                        type="button"
                        onClick={() => handleCreateSyncedCodeFile(false)}
                        className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold transition cursor-pointer ${
                          darkMode
                            ? 'hover:bg-white/10 text-slate-200'
                            : 'hover:bg-slate-200/70 text-slate-800'
                        }`}
                        title="Create a new code block inside Aether-Note and open it here"
                      >
                        <Plus className="w-3 h-3" />
                        <span>New File</span>
                      </button>
                    )}
                  </div>

                  {searchVisible && (
                    <div className="p-2 border-b border-white/8 shrink-0">
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search code files..."
                        className={`w-full px-2.5 py-1.5 rounded-lg text-xs border focus:outline-none focus:ring-1 ${
                          darkMode
                            ? 'bg-black/30 border-white/15 text-white placeholder:text-slate-500'
                            : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                        }`}
                        autoFocus
                      />
                    </div>
                  )}

                  <div className="flex-1 overflow-y-auto no-scrollbar p-1.5 space-y-2">
                    {/* Scratchpad Root */}
                    <div>
                      <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider opacity-55">
                        Scratchpad
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectFile(SCRATCHPAD_ID)}
                        className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left text-xs transition cursor-pointer ${
                          activeTabId === SCRATCHPAD_ID
                            ? darkMode
                              ? 'bg-white/12 text-white font-semibold'
                              : 'bg-white text-slate-900 font-semibold shadow-xs'
                            : darkMode
                            ? 'hover:bg-white/6 text-slate-300'
                            : 'hover:bg-slate-200/60 text-slate-700'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                        <span className="truncate flex-1">
                          scratchpad.{getExtForLang(scratchLang)}
                        </span>
                        <span className="text-[10px] font-mono opacity-55 tabular-nums">
                          {scratchLang}
                        </span>
                      </button>
                    </div>

                    {/* Aether-Note Synced Code Blocks Tree */}
                    <div>
                      <div className="px-2 py-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider opacity-55">
                        <span>Aether-Note Blocks</span>
                        <span className="font-mono tabular-nums">{indexedFiles.length}</span>
                      </div>

                      {filteredTree.length === 0 ? (
                        <div
                          className={`mx-1.5 mt-1 p-2.5 rounded-xl border border-dashed text-[11px] leading-relaxed ${
                            darkMode
                              ? 'border-white/10 text-slate-400 bg-white/[0.02]'
                              : 'border-slate-300 text-slate-500 bg-white/60'
                          }`}
                        >
                          {indexedFiles.length === 0
                            ? 'No Aether-Note code blocks yet. Add a Code Block in notes or click "+ New File" above to sync live.'
                            : 'No matching code files found.'}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {filteredTree.map((group) => {
                            const isCollapsed = Boolean(collapsedWorkspaces[group.id]);
                            return (
                              <div key={group.id}>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollapsedWorkspaces((prev) => ({
                                      ...prev,
                                      [group.id]: !prev[group.id],
                                    }))
                                  }
                                  className={`w-full px-1.5 py-1 rounded-md flex items-center gap-1.5 text-[11.5px] font-semibold cursor-pointer ${
                                    darkMode
                                      ? 'hover:bg-white/6 text-slate-200'
                                      : 'hover:bg-slate-200/60 text-slate-800'
                                  }`}
                                >
                                  {isCollapsed ? (
                                    <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-65" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-65" />
                                  )}
                                  <FolderOpen
                                    className="w-3.5 h-3.5 shrink-0"
                                    style={{ color: activePalette.primary }}
                                  />
                                  <span className="truncate">{group.name}</span>
                                </button>

                                {!isCollapsed && (
                                  <div className="pl-3 mt-0.5 space-y-0.5">
                                    {group.files.map((file) => {
                                      const t = getLanguageTheme(file.language);
                                      const selected = activeTabId === file.blockId;
                                      return (
                                        <button
                                          key={file.blockId}
                                          type="button"
                                          onClick={() => handleSelectFile(file.blockId)}
                                          className={`w-full px-2 py-1.5 rounded-lg flex items-center gap-2 text-left text-xs transition cursor-pointer ${
                                            selected
                                              ? darkMode
                                                ? 'bg-white/12 text-white font-semibold'
                                                : 'bg-white text-slate-900 font-semibold shadow-xs'
                                              : darkMode
                                              ? 'hover:bg-white/6 text-slate-300'
                                              : 'hover:bg-slate-200/60 text-slate-700'
                                          }`}
                                          title={`${file.notebookTitle} › ${file.sectionTitle} › ${file.pageTitle}`}
                                        >
                                          <FileCode2
                                            className="w-3.5 h-3.5 shrink-0"
                                            style={{ color: t.dotColor }}
                                          />
                                          <div className="min-w-0 flex-1">
                                            <div className="truncate leading-tight">
                                              {file.fileName}
                                            </div>
                                            <div className="truncate text-[9.5px] opacity-55">
                                              {file.pageTitle}
                                            </div>
                                          </div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </aside>
              )}

              {/* Main Editor Area */}
              <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
                {/* Editor File Tabs */}
                <div
                  className={`h-9 shrink-0 flex items-center gap-0.5 px-1.5 border-b overflow-x-auto no-scrollbar ${
                    darkMode ? 'bg-[#141417] border-white/10' : 'bg-slate-100 border-slate-200'
                  }`}
                >
                  {openTabIds.map((tabId) => {
                    const isScratch = tabId === SCRATCHPAD_ID;
                    const f = !isScratch ? filesById.get(tabId) : null;
                    if (!isScratch && !f) return null;
                    const isSelected = activeTabId === tabId;
                    const tabLang = isScratch ? scratchLang : f!.language;
                    const t = getLanguageTheme(tabLang);
                    const label = isScratch
                      ? `scratchpad.${getExtForLang(scratchLang)}`
                      : f!.fileName;

                    return (
                      <div
                        key={tabId}
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setActiveTabId(tabId)}
                        className={`h-7 px-2.5 rounded-t-lg flex items-center gap-1.5 text-xs border-b-2 transition cursor-pointer shrink-0 select-none ${
                          isSelected
                            ? darkMode
                              ? 'bg-[#1e1e1e] text-white font-semibold'
                              : 'bg-white text-slate-900 font-semibold'
                            : darkMode
                            ? 'border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
                            : 'border-transparent text-slate-600 hover:bg-slate-200/70'
                        }`}
                        style={{
                          borderBottomColor: isSelected ? activePalette.primary : 'transparent',
                        }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: t.dotColor }}
                        />
                        <span className="whitespace-nowrap">{label}</span>
                        {openTabIds.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => handleCloseTab(e, tabId)}
                            className="p-0.5 rounded hover:bg-white/15 opacity-60 hover:opacity-100 cursor-pointer"
                            aria-label={`Close ${label}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Live Sync Breadcrumb Strip */}
                <div
                  className={`h-7 px-3 flex items-center justify-between gap-2 text-[11px] border-b shrink-0 ${
                    darkMode
                      ? 'bg-[#1c1c20] border-white/8 text-slate-400'
                      : 'bg-white border-slate-200/80 text-slate-600'
                  }`}
                >
                  <div className="truncate flex items-center gap-1.5">
                    {activeFile ? (
                      <>
                        <span>{activeFile.workspaceName}</span>
                        <span>›</span>
                        <span>{activeFile.notebookTitle}</span>
                        <span>›</span>
                        <span>{activeFile.sectionTitle}</span>
                        <span>›</span>
                        <span className="font-semibold" style={{ color: activePalette.primary }}>
                          {activeFile.pageTitle}
                        </span>
                        <span>›</span>
                        <span className="font-mono">{activeFile.fileName}</span>
                      </>
                    ) : (
                      <span>Local Scratchpad · Ready to execute or promote to Aether-Note</span>
                    )}
                  </div>
                  <div className="text-[10.5px] font-mono tabular-nums shrink-0 opacity-75">
                    {activeTheme.name}
                  </div>
                </div>

                {/* Embedded Developed CodeEditor + PTY Terminal */}
                <div className="flex-1 min-h-0 overflow-y-auto p-2 sm:p-3">
                  <CodeEditor
                    key={activeFile ? activeFile.blockId : SCRATCHPAD_ID}
                    value={activeContent}
                    onChange={handleEditorChange}
                    language={activeLanguage}
                    onLanguageChange={handleEditorLanguageChange}
                    darkMode={darkMode}
                    themeColor={activePalette.primary}
                    minHeight={440}
                    isCompanion={true}
                    placeholder={
                      activeFile
                        ? `// Edits here reflect immediately inside "${activeFile.pageTitle}"...`
                        : '// Write or paste code here, press Run ▶ for interactive terminal...'
                    }
                  />
                </div>
              </div>
            </div>

            {/* Bottom IDE Status Bar */}
            <div
              className={`h-6 shrink-0 px-3 flex items-center justify-between text-[10.5px] font-mono border-t tabular-nums ${
                darkMode
                  ? 'bg-[#141417] border-white/10 text-slate-400'
                  : 'bg-slate-100 border-slate-200 text-slate-600'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0 truncate">
                <span className="font-semibold" style={{ color: activePalette.primary }}>
                  {activeFile ? 'Aether-Note Two-Way Sync' : 'Scratchpad Buffer'}
                </span>
                <span className="hidden sm:inline">Ctrl+B Explorer</span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span>Ln {activeLineCount}</span>
                <span>Spaces: 4</span>
                <span>{activeTheme.name}</span>
              </div>
            </div>
    </div>
  );

  if (standalone) {
    return ideShell;
  }

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          data-lenis-prevent
          role="dialog"
          aria-modal="true"
          aria-label="Aether IDE — Live Code Workspace"
          className={`fixed inset-0 z-[240] flex items-center justify-center ${
            isFullscreen ? 'p-0' : 'p-2 sm:p-4 md:p-6'
          }`}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/65 backdrop-blur-md cursor-pointer"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className={`relative z-10 flex flex-col overflow-hidden border shadow-2xl ${
              isFullscreen
                ? 'w-full h-[100dvh] rounded-none'
                : 'w-full max-w-[1380px] h-[90dvh] max-h-[860px] rounded-2xl sm:rounded-3xl'
            } ${
              darkMode
                ? 'bg-[#18181b]/95 border-white/15 text-slate-100'
                : 'bg-[#f8fafc]/95 border-slate-300/90 text-slate-900'
            }`}
            style={{
              backdropFilter: 'blur(26px)',
            }}
          >
            {ideShell}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
