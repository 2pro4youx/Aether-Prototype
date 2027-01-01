import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, Reorder } from 'motion/react';
import {
  X,
  Code2,
  Files,
  Search,
  FilePlus,
  FolderPlus,
  ChevronRight,
  ChevronDown,
  FileCode2,
  Terminal,
  Folder,
  FolderOpen,
  Maximize2,
  Minimize2,
  ArrowLeft,
  Download,
  Edit3,
  Copy,
  Trash2,
  CornerUpLeft,
  Upload,
  Columns2,
  Rows2,
  FolderInput,
} from 'lucide-react';
import type {
  ColorPalette,
  IdeFolder,
  IdeFile,
  IdeEditorPane,
  IdeLayoutNode,
  IdeProjectData,
} from '../types';
import { CodeEditor } from '../utils/codeHighlighter';
import { getLanguageTheme } from '../utils/languageThemes';

export interface AetherIdeModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspaceId?: string;
  workspaceName?: string;
  ideProject?: IdeProjectData;
  onChangeIdeProject?: (next: IdeProjectData) => void;
  darkMode: boolean;
  activePalette: ColorPalette;
  standalone?: boolean;
}

const EXT_TO_LANG: Record<string, string> = {
  py: 'python',
  pyw: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  tsx: 'typescript',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  hh: 'cpp',
  c: 'c',
  h: 'c',
  rs: 'rust',
  go: 'go',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  sql: 'sql',
  json: 'json',
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'css',
  cu: 'cuda',
  cuh: 'cuda',
  md: 'markdown',
  markdown: 'markdown',
  txt: 'plaintext',
};

const LANG_TO_EXT: Record<string, string> = {
  python: 'py',
  javascript: 'js',
  typescript: 'ts',
  cpp: 'cpp',
  c: 'c',
  cuda: 'cu',
  rust: 'rs',
  go: 'go',
  bash: 'sh',
  sql: 'sql',
  json: 'json',
  html: 'html',
  css: 'css',
  markdown: 'md',
  plaintext: 'txt',
};

function inferLangFromFilename(name: string, fallback = 'python'): string {
  const parts = name.trim().toLowerCase().split('.');
  if (parts.length > 1) {
    const ext = parts[parts.length - 1];
    if (EXT_TO_LANG[ext]) return EXT_TO_LANG[ext];
  }
  return fallback;
}

function getExtForLang(lang: string): string {
  return LANG_TO_EXT[String(lang || 'python').trim().toLowerCase()] || 'txt';
}

function collectLeafPaneIds(node: IdeLayoutNode | null | undefined): string[] {
  if (!node) return [];
  if (node.type === 'leaf') return [node.paneId];
  return [...collectLeafPaneIds(node.first), ...collectLeafPaneIds(node.second)];
}

function pruneLayoutTree(
  node: IdeLayoutNode | null | undefined,
  validPaneIds: Set<string>
): IdeLayoutNode | null {
  if (!node) return null;
  if (node.type === 'leaf') {
    return validPaneIds.has(node.paneId) ? node : null;
  }
  const first = pruneLayoutTree(node.first, validPaneIds);
  const second = pruneLayoutTree(node.second, validPaneIds);
  if (first && second) return { ...node, first, second };
  return first || second || null;
}

function splitPaneInTree(
  node: IdeLayoutNode,
  targetPaneId: string,
  newPaneId: string,
  direction: 'horizontal' | 'vertical',
  insertBefore: boolean
): IdeLayoutNode {
  if (node.type === 'leaf') {
    if (node.paneId !== targetPaneId) return node;
    const targetLeaf: IdeLayoutNode = { type: 'leaf', paneId: targetPaneId };
    const newLeaf: IdeLayoutNode = { type: 'leaf', paneId: newPaneId };
    return {
      type: 'split',
      id: `split-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      direction,
      ratio: 0.5,
      first: insertBefore ? newLeaf : targetLeaf,
      second: insertBefore ? targetLeaf : newLeaf,
    };
  }
  return {
    ...node,
    first: splitPaneInTree(node.first, targetPaneId, newPaneId, direction, insertBefore),
    second: splitPaneInTree(node.second, targetPaneId, newPaneId, direction, insertBefore),
  };
}

function removePaneFromTree(
  node: IdeLayoutNode | null,
  paneIdToRemove: string
): IdeLayoutNode | null {
  if (!node) return null;
  if (node.type === 'leaf') {
    return node.paneId === paneIdToRemove ? null : node;
  }
  const first = removePaneFromTree(node.first, paneIdToRemove);
  const second = removePaneFromTree(node.second, paneIdToRemove);
  if (first && second) return { ...node, first, second };
  return first || second || null;
}

function updateSplitRatioInTree(
  node: IdeLayoutNode,
  splitId: string,
  ratio: number
): IdeLayoutNode {
  if (node.type === 'leaf') return node;
  const clamped = Math.max(0.18, Math.min(0.82, ratio));
  if (node.id === splitId) {
    return { ...node, ratio: clamped };
  }
  return {
    ...node,
    first: updateSplitRatioInTree(node.first, splitId, clamped),
    second: updateSplitRatioInTree(node.second, splitId, clamped),
  };
}

function reconcilePanesAndTree(
  files: IdeFile[],
  rawPanes?: IdeEditorPane[],
  rawTree?: IdeLayoutNode | null,
  rawActivePaneId?: string | null,
  legacyTabs?: string[],
  legacyActiveFileId?: string | null
): {
  panes: IdeEditorPane[];
  layoutTree: IdeLayoutNode;
  activePaneId: string;
  openTabIds: string[];
  activeFileId: string | null;
} {
  const existingFileIds = new Set(files.map((f) => f.id));

  let panes: IdeEditorPane[] =
    Array.isArray(rawPanes) && rawPanes.length > 0
      ? rawPanes.map((p) => {
          const validTabs = (p.tabIds || []).filter((id) => existingFileIds.has(id));
          const active =
            p.activeFileId && existingFileIds.has(p.activeFileId)
              ? p.activeFileId
              : validTabs[0] || null;
          return {
            id: p.id,
            tabIds: active && !validTabs.includes(active) ? [...validTabs, active] : validTabs,
            activeFileId: active,
          };
        })
      : [
          {
            id: 'pane-main',
            tabIds: (legacyTabs || []).filter((id) => existingFileIds.has(id)),
            activeFileId:
              legacyActiveFileId && existingFileIds.has(legacyActiveFileId)
                ? legacyActiveFileId
                : null,
          },
        ];

  // Collapse completely empty split panes if another pane exists
  if (panes.length > 1) {
    const nonEmpty = panes.filter((p) => p.tabIds.length > 0);
    if (nonEmpty.length > 0) {
      panes = nonEmpty;
    } else {
      panes = [panes[0]];
    }
  }

  // Ensure lone pane opens first file if initialized without tabs
  if (panes.length === 1 && panes[0].tabIds.length === 0 && !rawPanes && files[0]) {
    panes = [
      {
        ...panes[0],
        tabIds: [files[0].id],
        activeFileId: files[0].id,
      },
    ];
  }

  const paneIdSet = new Set(panes.map((p) => p.id));
  let layoutTree = pruneLayoutTree(rawTree, paneIdSet);
  const treeLeafIds = new Set(collectLeafPaneIds(layoutTree));

  for (const pane of panes) {
    if (!treeLeafIds.has(pane.id)) {
      if (!layoutTree) {
        layoutTree = { type: 'leaf', paneId: pane.id };
      } else {
        const anchorId = collectLeafPaneIds(layoutTree)[0];
        layoutTree = splitPaneInTree(layoutTree, anchorId, pane.id, 'horizontal', false);
      }
      treeLeafIds.add(pane.id);
    }
  }

  if (!layoutTree) {
    layoutTree = { type: 'leaf', paneId: panes[0].id };
  }

  const activePaneId =
    rawActivePaneId && paneIdSet.has(rawActivePaneId) ? rawActivePaneId : panes[0].id;
  const activePane = panes.find((p) => p.id === activePaneId) || panes[0];

  const allTabIds = Array.from(new Set(panes.flatMap((p) => p.tabIds)));

  return {
    panes,
    layoutTree,
    activePaneId,
    openTabIds: allTabIds,
    activeFileId: activePane?.activeFileId || null,
  };
}

function buildDefaultProject(_label = 'Aether IDE'): IdeProjectData {
  const now = Date.now();
  const fileId = `ide-file-${now}`;
  const mainPane: IdeEditorPane = {
    id: 'pane-main',
    tabIds: [fileId],
    activeFileId: fileId,
  };
  return {
    folders: [],
    files: [
      {
        id: fileId,
        name: 'untitled (1).py',
        folderId: null,
        language: 'python',
        order: 0,
        updatedAt: 'Just now',
        content: '',
        needsInitialRename: true,
      },
    ],
    openTabIds: [fileId],
    activeFileId: fileId,
    panes: [mainPane],
    layoutTree: { type: 'leaf', paneId: 'pane-main' },
    activePaneId: 'pane-main',
  };
}

function normalizeProject(raw?: IdeProjectData, label = 'Aether IDE'): IdeProjectData {
  if (!raw || !Array.isArray(raw.files) || !Array.isArray(raw.folders)) {
    return buildDefaultProject(label);
  }
  const folders = raw.folders.map((f, i) => ({
    ...f,
    parentId: f.parentId || null,
    order: typeof f.order === 'number' ? f.order : i,
  }));
  const files = raw.files.map((f, i) => ({
    ...f,
    folderId: f.folderId || null,
    order: typeof f.order === 'number' ? f.order : i,
  }));
  const layout = reconcilePanesAndTree(
    files,
    raw.panes,
    raw.layoutTree,
    raw.activePaneId,
    raw.openTabIds,
    raw.activeFileId
  );
  return {
    folders,
    files,
    openTabIds: layout.openTabIds,
    activeFileId: layout.activeFileId,
    panes: layout.panes,
    layoutTree: layout.layoutTree,
    activePaneId: layout.activePaneId,
  };
}

type EditorDropZone = 'center' | 'left' | 'right' | 'top' | 'bottom';

interface EditorDropPreview {
  paneId: string;
  zone: EditorDropZone;
}

interface FloatingDragSession {
  source: 'explorer' | 'tab' | 'external';
  fileIds: string[];
  sourcePaneId?: string;
  label: string;
  dotColor: string;
  count: number;
  x: number;
  y: number;
}

type ContextMenuState =
  | { kind: 'file'; id: string; x: number; y: number }
  | { kind: 'folder'; id: string; x: number; y: number }
  | null;

// Exact Aether-Note spring parameters for Explorer page/file/folder reordering
const AETHER_NOTE_REORDER_SPRING = {
  layout: { type: 'spring' as const, stiffness: 320, damping: 30, mass: 0.82 },
};
const AETHER_NOTE_DRAG_TRANSITION = { bounceStiffness: 290, bounceDamping: 28 };
const AETHER_NOTE_WHILE_DRAG = {
  scale: 1.02,
  zIndex: 60,
  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
};

export const AetherIdeModal: React.FC<AetherIdeModalProps> = ({
  isOpen,
  onClose,
  workspaceId = 'standalone-ide',
  workspaceName = 'Aether IDE',
  ideProject,
  onChangeIdeProject,
  darkMode,
  activePalette,
  standalone = false,
}) => {
  const storageKey = `aether_ide_local_proj_${workspaceId}`;

  const [localProject, setLocalProject] = useState<IdeProjectData>(() => {
    if (ideProject) return normalizeProject(ideProject, workspaceName);
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return normalizeProject(JSON.parse(saved), workspaceName);
    } catch {
      // ignore storage errors
    }
    return buildDefaultProject(workspaceName);
  });

  const project = useMemo(
    () => (ideProject ? normalizeProject(ideProject, workspaceName) : localProject),
    [ideProject, localProject, workspaceName]
  );

  const projectRef = useRef(project);
  projectRef.current = project;

  const commitProject = useCallback(
    (updater: IdeProjectData | ((prev: IdeProjectData) => IdeProjectData)) => {
      const rawNext =
        typeof updater === 'function' ? updater(projectRef.current) : updater;
      const next = normalizeProject(rawNext, workspaceName);
      if (onChangeIdeProject) {
        onChangeIdeProject(next);
      } else {
        setLocalProject(next);
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // ignore
        }
      }
    },
    [onChangeIdeProject, storageKey, workspaceName]
  );

  const panes = project.panes || [
    {
      id: 'pane-main',
      tabIds: project.openTabIds || [],
      activeFileId: project.activeFileId || null,
    },
  ];
  const layoutTree: IdeLayoutNode = project.layoutTree || {
    type: 'leaf',
    paneId: panes[0].id,
  };
  const activePaneId = project.activePaneId || panes[0].id;
  const activePane = panes.find((p) => p.id === activePaneId) || panes[0];

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const lastClickedFileIdRef = useRef<string | null>(null);

  const [renamingItem, setRenamingItem] = useState<{
    kind: 'file' | 'folder';
    id: string;
    value: string;
    isNew?: boolean;
    fallbackName?: string;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);

  // Explorer Reorder animation tracking (matches Aether-Note page reordering)
  const [activeReorderGroupKey, setActiveReorderGroupKey] = useState<string | null>(null);
  const didDragAtRef = useRef<number>(0);

  // External file upload drop state in Explorer
  const [externalFileDropOver, setExternalFileDropOver] = useState<string | null>(null);

  // VS Code Multi-Pane Drag & Split state
  const [floatingDrag, setFloatingDrag] = useState<FloatingDragSession | null>(null);
  const [editorDropPreview, setEditorDropPreview] = useState<EditorDropPreview | null>(null);
  const floatingDragRef = useRef<FloatingDragSession | null>(null);
  floatingDragRef.current = floatingDrag;
  const editorDropPreviewRef = useRef<EditorDropPreview | null>(null);
  editorDropPreviewRef.current = editorDropPreview;

  // Resizer sash state
  const [resizingSplit, setResizingSplit] = useState<{
    splitId: string;
    direction: 'horizontal' | 'vertical';
    containerRect: DOMRect;
  } | null>(null);

  const explorerRef = useRef<HTMLElement | null>(null);
  const editorStageRef = useRef<HTMLDivElement | null>(null);
  const paneElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const renameStartedAtRef = useRef<number>(0);
  const lastUsedLanguageRef = useRef<string>('python');
  const autoTriggeredInitialIdsRef = useRef<Set<string>>(new Set());

  const activeFileId = activePane?.activeFileId || null;
  const activeFile = useMemo(
    () => (activeFileId ? project.files.find((f) => f.id === activeFileId) || null : null),
    [project.files, activeFileId]
  );

  // Keep selectedFileIds pruned to existing files
  useEffect(() => {
    const existing = new Set(project.files.map((f) => f.id));
    setSelectedFileIds((prev) => {
      const next = prev.filter((id) => existing.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [project.files]);

  // Track last language used across file opens and editor selections
  useEffect(() => {
    if (activeFile?.language) {
      lastUsedLanguageRef.current = activeFile.language;
    }
  }, [activeFile?.id, activeFile?.language]);

  const startRename = useCallback(
    (next: {
      kind: 'file' | 'folder';
      id: string;
      value: string;
      isNew?: boolean;
      fallbackName?: string;
    }) => {
      renameStartedAtRef.current = Date.now();
      setRenamingItem(next);
    },
    []
  );

  // Ensure inline rename input reliably grabs focus immediately on creation/launch
  useEffect(() => {
    if (!renamingItem) return;
    const focusInput = () => {
      const el = renameInputRef.current;
      if (!el) return;
      if (document.activeElement !== el) {
        el.focus();
      }
      if (!renamingItem.isNew && renamingItem.value) {
        el.select();
      }
    };
    focusInput();
    const raf = requestAnimationFrame(focusInput);
    const timer = window.setTimeout(focusInput, 45);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [renamingItem?.kind, renamingItem?.id, renamingItem?.isNew, sidebarOpen]);

  // Prompt immediate rename when launching a fresh Open IDE workspace with a single starter file
  useEffect(() => {
    if (!isOpen && !standalone) return;
    const pendingFile = project.files.find(
      (f) => f.needsInitialRename && !autoTriggeredInitialIdsRef.current.has(f.id)
    );
    if (!pendingFile) return;
    autoTriggeredInitialIdsRef.current.add(pendingFile.id);
    if (pendingFile.folderId) {
      setCollapsedFolders((prev) => ({ ...prev, [pendingFile.folderId as string]: false }));
    }
    setSidebarOpen(true);
    startRename({
      kind: 'file',
      id: pendingFile.id,
      value: '',
      isNew: true,
      fallbackName: pendingFile.name,
    });
  }, [isOpen, standalone, workspaceId, project.files, startRename]);

  // Close context menu on outside pointerdown or Escape (ignore clicks inside menu)
  useEffect(() => {
    if (!contextMenu) return;
    const closeMenu = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('pointerdown', closeMenu);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', closeMenu);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  // Ctrl+B sidebar toggle & Escape fullscreen close
  useEffect(() => {
    if (!isOpen && !standalone) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      }
      if (e.key === 'Escape' && isFullscreen && !standalone) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, standalone, isFullscreen]);

  // Compute which editor pane + directional zone a viewport (x, y) hovers
  const hitTestEditorDropTarget = useCallback(
    (clientX: number, clientY: number): EditorDropPreview | null => {
      const stage = editorStageRef.current;
      if (!stage) return null;
      const stageRect = stage.getBoundingClientRect();
      if (
        clientX < stageRect.left ||
        clientX > stageRect.right ||
        clientY < stageRect.top ||
        clientY > stageRect.bottom
      ) {
        return null;
      }

      for (const [paneId, el] of paneElementsRef.current.entries()) {
        if (!el.isConnected) continue;
        const rect = el.getBoundingClientRect();
        if (
          clientX >= rect.left &&
          clientX <= rect.right &&
          clientY >= rect.top &&
          clientY <= rect.bottom
        ) {
          const pane = projectRef.current.panes?.find((p) => p.id === paneId);
          // If pane currently has no open files at all, drop fills center directly
          if (pane && pane.tabIds.length === 0) {
            return { paneId, zone: 'center' };
          }
          const relX = (clientX - rect.left) / Math.max(1, rect.width);
          const relY = (clientY - rect.top) / Math.max(1, rect.height);
          const edgeThreshold = 0.24;

          const distLeft = relX;
          const distRight = 1 - relX;
          const distTop = relY;
          const distBottom = 1 - relY;
          const minEdge = Math.min(distLeft, distRight, distTop, distBottom);

          let zone: EditorDropZone = 'center';
          if (minEdge < edgeThreshold) {
            if (minEdge === distLeft) zone = 'left';
            else if (minEdge === distRight) zone = 'right';
            else if (minEdge === distTop) zone = 'top';
            else zone = 'bottom';
          }
          return { paneId, zone };
        }
      }
      return null;
    },
    []
  );

  // Drop or split fileIds into target pane + zone
  const applyFilesDropToPane = useCallback(
    (
      fileIds: string[],
      targetPaneId: string,
      zone: EditorDropZone,
      options?: { sourcePaneId?: string; removeFromSource?: boolean }
    ) => {
      const validIds = Array.from(new Set(fileIds)).filter((id) =>
        projectRef.current.files.some((f) => f.id === id)
      );
      if (validIds.length === 0) return;

      commitProject((prev) => {
        const curPanes = prev.panes || [
          {
            id: 'pane-main',
            tabIds: prev.openTabIds || [],
            activeFileId: prev.activeFileId || null,
          },
        ];
        const curTree: IdeLayoutNode = prev.layoutTree || {
          type: 'leaf',
          paneId: curPanes[0].id,
        };

        const srcPane = options?.sourcePaneId
          ? curPanes.find((p) => p.id === options.sourcePaneId)
          : undefined;
        const shouldRemoveFromSource =
          Boolean(options?.removeFromSource && srcPane) &&
          !(options?.sourcePaneId === targetPaneId && zone === 'center');

        if (zone === 'center') {
          let nextPanes = curPanes.map((pane) => {
            if (pane.id === targetPaneId) {
              const merged = [...pane.tabIds];
              for (const fid of validIds) {
                if (!merged.includes(fid)) merged.push(fid);
              }
              return {
                ...pane,
                tabIds: merged,
                activeFileId: validIds[validIds.length - 1],
              };
            }
            if (shouldRemoveFromSource && pane.id === options?.sourcePaneId) {
              const remaining = pane.tabIds.filter((id) => !validIds.includes(id));
              const nextActive =
                pane.activeFileId && remaining.includes(pane.activeFileId)
                  ? pane.activeFileId
                  : remaining[0] || null;
              return { ...pane, tabIds: remaining, activeFileId: nextActive };
            }
            return pane;
          });

          let nextTree: IdeLayoutNode | null = curTree;
          if (shouldRemoveFromSource && options?.sourcePaneId && nextPanes.length > 1) {
            const emptied = nextPanes.find(
              (p) => p.id === options.sourcePaneId && p.tabIds.length === 0
            );
            if (emptied) {
              nextPanes = nextPanes.filter((p) => p.id !== emptied.id);
              nextTree = removePaneFromTree(nextTree, emptied.id) || nextTree;
            }
          }

          return {
            ...prev,
            panes: nextPanes,
            layoutTree: nextTree,
            activePaneId: targetPaneId,
          };
        }

        // Don't split a single-tab pane with only its own sole tab
        if (
          shouldRemoveFromSource &&
          options?.sourcePaneId === targetPaneId &&
          srcPane &&
          srcPane.tabIds.length <= validIds.length
        ) {
          return prev;
        }

        // Split into a new pane in direction
        const newPaneId = `pane-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newPane: IdeEditorPane = {
          id: newPaneId,
          tabIds: validIds,
          activeFileId: validIds[validIds.length - 1],
        };

        let nextPanes = [...curPanes];
        let nextTree: IdeLayoutNode = splitPaneInTree(
          curTree,
          targetPaneId,
          newPaneId,
          zone === 'left' || zone === 'right' ? 'horizontal' : 'vertical',
          zone === 'left' || zone === 'top'
        );

        if (shouldRemoveFromSource && options?.sourcePaneId) {
          nextPanes = nextPanes.map((pane) => {
            if (pane.id !== options.sourcePaneId) return pane;
            const remaining = pane.tabIds.filter((id) => !validIds.includes(id));
            const nextActive =
              pane.activeFileId && remaining.includes(pane.activeFileId)
                ? pane.activeFileId
                : remaining[0] || null;
            return { ...pane, tabIds: remaining, activeFileId: nextActive };
          });
          const emptied = nextPanes.find(
            (p) => p.id === options.sourcePaneId && p.tabIds.length === 0
          );
          if (emptied) {
            nextPanes = nextPanes.filter((p) => p.id !== emptied.id);
            nextTree = removePaneFromTree(nextTree, emptied.id) || nextTree;
          }
        }

        nextPanes.push(newPane);

        return {
          ...prev,
          panes: nextPanes,
          layoutTree: nextTree,
          activePaneId: newPaneId,
        };
      });
    },
    [commitProject]
  );

  // Split resizer sash pointer tracking
  useEffect(() => {
    if (!resizingSplit) return;
    const onMove = (e: PointerEvent) => {
      const { splitId, direction, containerRect } = resizingSplit;
      const rawRatio =
        direction === 'horizontal'
          ? (e.clientX - containerRect.left) / Math.max(1, containerRect.width)
          : (e.clientY - containerRect.top) / Math.max(1, containerRect.height);
      commitProject((prev) => {
        if (!prev.layoutTree) return prev;
        return {
          ...prev,
          layoutTree: updateSplitRatioInTree(prev.layoutTree, splitId, rawRatio),
        };
      });
    };
    const onUp = () => setResizingSplit(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [resizingSplit, commitProject]);

  const handleSelectFileInPane = useCallback(
    (fileId: string, paneId: string = activePaneId) => {
      commitProject((prev) => {
        const curPanes = prev.panes || [
          {
            id: 'pane-main',
            tabIds: prev.openTabIds || [],
            activeFileId: prev.activeFileId || null,
          },
        ];
        const targetId = curPanes.some((p) => p.id === paneId) ? paneId : curPanes[0].id;
        return {
          ...prev,
          activePaneId: targetId,
          panes: curPanes.map((pane) => {
            if (pane.id !== targetId) return pane;
            return {
              ...pane,
              tabIds: pane.tabIds.includes(fileId) ? pane.tabIds : [...pane.tabIds, fileId],
              activeFileId: fileId,
            };
          }),
        };
      });
    },
    [activePaneId, commitProject]
  );

  const handleCloseTabInPane = useCallback(
    (e: React.MouseEvent, paneId: string, fileId: string) => {
      e.stopPropagation();
      commitProject((prev) => {
        const curPanes = prev.panes || [];
        const target = curPanes.find((p) => p.id === paneId);
        if (!target) return prev;

        const nextTabs = target.tabIds.filter((id) => id !== fileId);
        // If last tab closed and more than 1 pane open, collapse pane cleanly like VS Code
        if (nextTabs.length === 0 && curPanes.length > 1) {
          const nextPanes = curPanes.filter((p) => p.id !== paneId);
          const nextTree = removePaneFromTree(prev.layoutTree || null, paneId);
          return {
            ...prev,
            panes: nextPanes,
            layoutTree: nextTree,
            activePaneId:
              prev.activePaneId === paneId ? nextPanes[0]?.id || null : prev.activePaneId,
          };
        }

        let nextActive = target.activeFileId;
        if (nextActive === fileId) {
          const closedIdx = target.tabIds.indexOf(fileId);
          nextActive = nextTabs[Math.min(closedIdx, nextTabs.length - 1)] || nextTabs[0] || null;
        }
        return {
          ...prev,
          panes: curPanes.map((p) =>
            p.id === paneId ? { ...p, tabIds: nextTabs, activeFileId: nextActive } : p
          ),
        };
      });
    },
    [commitProject]
  );

  const handleClosePane = useCallback(
    (paneId: string) => {
      commitProject((prev) => {
        const curPanes = prev.panes || [];
        if (curPanes.length <= 1) return prev;
        const nextPanes = curPanes.filter((p) => p.id !== paneId);
        const nextTree = removePaneFromTree(prev.layoutTree || null, paneId);
        return {
          ...prev,
          panes: nextPanes,
          layoutTree: nextTree,
          activePaneId:
            prev.activePaneId === paneId ? nextPanes[0]?.id || null : prev.activePaneId,
        };
      });
    },
    [commitProject]
  );

  const makeUniqueName = useCallback((desired: string, existingNames: string[]): string => {
    const lowerSet = new Set(existingNames.map((n) => n.toLowerCase()));
    if (!lowerSet.has(desired.toLowerCase())) return desired;
    const dotIdx = desired.lastIndexOf('.');
    const stem = dotIdx > 0 ? desired.slice(0, dotIdx) : desired;
    const ext = dotIdx > 0 ? desired.slice(dotIdx) : '';
    let counter = 2;
    while (lowerSet.has(`${stem}_${counter}${ext}`.toLowerCase())) {
      counter += 1;
    }
    return `${stem}_${counter}${ext}`;
  }, []);

  const makeUntitledFileName = useCallback((ext: string, existingNames: string[]): string => {
    const lowerSet = new Set(existingNames.map((n) => n.toLowerCase()));
    const cleanExt = ext.replace(/^\.+/, '') || 'py';
    let index = 1;
    while (lowerSet.has(`untitled (${index}).${cleanExt}`.toLowerCase())) {
      index += 1;
    }
    return `untitled (${index}).${cleanExt}`;
  }, []);

  const makeUntitledFolderName = useCallback((existingNames: string[]): string => {
    const lowerSet = new Set(existingNames.map((n) => n.toLowerCase()));
    let index = 1;
    while (lowerSet.has(`untitled folder (${index})`.toLowerCase())) {
      index += 1;
    }
    return `untitled folder (${index})`;
  }, []);

  const handleCreateFile = useCallback(
    (targetFolderId: string | null = selectedFolderId) => {
      const now = Date.now();
      const newId = `ide-file-${now}-${Math.random().toString(36).slice(2, 5)}`;
      const siblingFiles = projectRef.current.files.filter(
        (f) => (f.folderId || null) === (targetFolderId || null)
      );
      const siblingNames = siblingFiles.map((f) => f.name);
      const lastLang = lastUsedLanguageRef.current || activeFile?.language || 'python';
      const lastExt = getExtForLang(lastLang);
      const fallbackName = makeUntitledFileName(lastExt, siblingNames);
      const siblingOrders = siblingFiles.map((f) => f.order);
      const nextOrder = siblingOrders.length > 0 ? Math.max(...siblingOrders) + 1 : 0;

      const newFile: IdeFile = {
        id: newId,
        name: fallbackName,
        folderId: targetFolderId || null,
        language: lastLang,
        content: '',
        order: nextOrder,
        updatedAt: 'Just now',
      };

      if (targetFolderId) {
        setCollapsedFolders((prev) => ({ ...prev, [targetFolderId]: false }));
      }
      setSidebarOpen(true);

      commitProject((prev) => {
        const curPanes = prev.panes || [
          { id: 'pane-main', tabIds: prev.openTabIds || [], activeFileId: prev.activeFileId || null },
        ];
        const targetPane =
          curPanes.find((p) => p.id === (prev.activePaneId || curPanes[0].id)) || curPanes[0];
        return {
          ...prev,
          files: [...prev.files, newFile],
          panes: curPanes.map((p) =>
            p.id === targetPane.id
              ? { ...p, tabIds: [...p.tabIds, newId], activeFileId: newId }
              : p
          ),
          activePaneId: targetPane.id,
        };
      });

      startRename({
        kind: 'file',
        id: newId,
        value: '',
        isNew: true,
        fallbackName,
      });
    },
    [selectedFolderId, activeFile?.language, makeUntitledFileName, commitProject, startRename]
  );

  const handleCreateFolder = useCallback(
    (parentFolderId: string | null = selectedFolderId) => {
      const now = Date.now();
      const newId = `ide-fld-${now}-${Math.random().toString(36).slice(2, 5)}`;
      const siblingFolders = projectRef.current.folders.filter(
        (f) => (f.parentId || null) === (parentFolderId || null)
      );
      const siblingNames = siblingFolders.map((f) => f.name);
      const fallbackName = makeUntitledFolderName(siblingNames);
      const siblingOrders = siblingFolders.map((f) => f.order);
      const nextOrder = siblingOrders.length > 0 ? Math.max(...siblingOrders) + 1 : 0;

      const newFolder: IdeFolder = {
        id: newId,
        name: fallbackName,
        parentId: parentFolderId || null,
        order: nextOrder,
      };

      if (parentFolderId) {
        setCollapsedFolders((prev) => ({ ...prev, [parentFolderId]: false }));
      }
      setSidebarOpen(true);
      setSelectedFolderId(newId);

      commitProject((prev) => ({
        ...prev,
        folders: [...prev.folders, newFolder],
      }));
      startRename({
        kind: 'folder',
        id: newId,
        value: '',
        isNew: true,
        fallbackName,
      });
    },
    [selectedFolderId, makeUntitledFolderName, commitProject, startRename]
  );

  const applyFallbackOrClearRename = useCallback(
    (current: NonNullable<typeof renamingItem>, trimmedValue: string) => {
      commitProject((prev) => {
        if (current.kind === 'file') {
          const target = prev.files.find((f) => f.id === current.id);
          if (!target) return prev;
          const siblingNames = prev.files
            .filter(
              (f) => f.id !== current.id && (f.folderId || null) === (target.folderId || null)
            )
            .map((f) => f.name);

          let finalName = target.name;
          let nextLang = target.language;
          if (trimmedValue) {
            finalName = makeUniqueName(trimmedValue, siblingNames);
            nextLang = inferLangFromFilename(finalName, target.language);
            lastUsedLanguageRef.current = nextLang;
          } else if (current.isNew) {
            const lang = lastUsedLanguageRef.current || target.language || 'python';
            const ext = getExtForLang(lang);
            finalName = makeUntitledFileName(ext, siblingNames);
            nextLang = inferLangFromFilename(finalName, lang);
          }

          return {
            ...prev,
            files: prev.files.map((f) => {
              if (f.id !== current.id) return f;
              const { needsInitialRename: _discard, ...rest } = f;
              return {
                ...rest,
                name: finalName,
                language: nextLang,
                updatedAt: 'Just now',
              };
            }),
          };
        }

        const targetFolder = prev.folders.find((f) => f.id === current.id);
        if (!targetFolder) return prev;
        const siblingNames = prev.folders
          .filter(
            (f) => f.id !== current.id && (f.parentId || null) === (targetFolder.parentId || null)
          )
          .map((f) => f.name);
        const finalName = trimmedValue
          ? makeUniqueName(trimmedValue, siblingNames)
          : current.isNew
          ? makeUntitledFolderName(siblingNames)
          : targetFolder.name;
        return {
          ...prev,
          folders: prev.folders.map((f) =>
            f.id === current.id ? { ...f, name: finalName } : f
          ),
        };
      });
    },
    [commitProject, makeUniqueName, makeUntitledFileName, makeUntitledFolderName]
  );

  const handleCommitRename = useCallback(() => {
    if (!renamingItem) return;
    const trimmed = renamingItem.value.trim();
    const current = renamingItem;
    setRenamingItem(null);
    if (!trimmed && !current.isNew) return;
    applyFallbackOrClearRename(current, trimmed);
  }, [renamingItem, applyFallbackOrClearRename]);

  const handleSkipRename = useCallback(() => {
    if (!renamingItem) return;
    const current = renamingItem;
    setRenamingItem(null);
    if (current.isNew) {
      applyFallbackOrClearRename(current, '');
    }
  }, [renamingItem, applyFallbackOrClearRename]);

  const handleDownloadFile = useCallback((file: IdeFile) => {
    if (typeof document === 'undefined') return;
    const blob = new Blob([file.content || ''], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name || `script.${getExtForLang(file.language)}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, []);

  const handleDuplicateFile = useCallback(
    (file: IdeFile) => {
      const now = Date.now();
      const newId = `ide-file-${now}-${Math.random().toString(36).slice(2, 5)}`;
      const siblingNames = projectRef.current.files
        .filter((f) => (f.folderId || null) === (file.folderId || null))
        .map((f) => f.name);
      const dotIdx = file.name.lastIndexOf('.');
      const stem = dotIdx > 0 ? file.name.slice(0, dotIdx) : file.name;
      const ext = dotIdx > 0 ? file.name.slice(dotIdx) : '';
      const copyName = makeUniqueName(`${stem}_copy${ext}`, siblingNames);

      const copyFile: IdeFile = {
        ...file,
        id: newId,
        name: copyName,
        order: file.order + 0.5,
        updatedAt: 'Just now',
      };

      commitProject((prev) => {
        const nextFiles = [...prev.files, copyFile].sort((a, b) => a.order - b.order);
        const curPanes = prev.panes || [
          { id: 'pane-main', tabIds: prev.openTabIds || [], activeFileId: prev.activeFileId || null },
        ];
        const targetPane =
          curPanes.find((p) => p.id === (prev.activePaneId || curPanes[0].id)) || curPanes[0];
        return {
          ...prev,
          files: nextFiles.map((f, i) => ({ ...f, order: i })),
          panes: curPanes.map((p) =>
            p.id === targetPane.id
              ? { ...p, tabIds: [...p.tabIds, newId], activeFileId: newId }
              : p
          ),
          activePaneId: targetPane.id,
        };
      });
    },
    [makeUniqueName, commitProject]
  );

  const collectDescendantFolderIds = useCallback(
    (rootId: string, folders: IdeFolder[]): Set<string> => {
      const result = new Set<string>([rootId]);
      let added = true;
      while (added) {
        added = false;
        for (const f of folders) {
          if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
            result.add(f.id);
            added = true;
          }
        }
      }
      return result;
    },
    []
  );

  const handleDeleteFile = useCallback(
    (fileId: string) => {
      commitProject((prev) => ({
        ...prev,
        files: prev.files.filter((f) => f.id !== fileId),
      }));
    },
    [commitProject]
  );

  const handleDeleteFolder = useCallback(
    (folderId: string) => {
      commitProject((prev) => {
        const removeFolderIds = collectDescendantFolderIds(folderId, prev.folders);
        const removedFileIds = new Set(
          prev.files
            .filter((f) => f.folderId && removeFolderIds.has(f.folderId))
            .map((f) => f.id)
        );
        return {
          ...prev,
          folders: prev.folders.filter((f) => !removeFolderIds.has(f.id)),
          files: prev.files.filter((f) => !removedFileIds.has(f.id)),
        };
      });
      if (selectedFolderId === folderId) {
        setSelectedFolderId(null);
      }
    },
    [collectDescendantFolderIds, commitProject, selectedFolderId]
  );

  // Import dropped / uploaded external files into Explorer and optionally directly into a specific Editor pane + zone
  const handleImportExternalFiles = useCallback(
    async (
      fileList: FileList | File[],
      targetFolderId: string | null,
      paneDrop?: EditorDropPreview | null
    ) => {
      const filesArr = Array.from(fileList);
      if (filesArr.length === 0) return;

      const imported: IdeFile[] = [];
      const existingNames = projectRef.current.files
        .filter((f) => (f.folderId || null) === (targetFolderId || null))
        .map((f) => f.name);
      const siblingOrders = projectRef.current.files
        .filter((f) => (f.folderId || null) === (targetFolderId || null))
        .map((f) => f.order);
      let nextOrder = siblingOrders.length > 0 ? Math.max(...siblingOrders) + 1 : 0;

      for (const rawFile of filesArr) {
        if (rawFile.size > 2_000_000) continue;
        try {
          const text = await rawFile.text();
          const finalName = makeUniqueName(rawFile.name || 'imported.txt', existingNames);
          existingNames.push(finalName);
          imported.push({
            id: `ide-file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: finalName,
            folderId: targetFolderId || null,
            language: inferLangFromFilename(finalName),
            content: text,
            order: nextOrder++,
            updatedAt: 'Imported just now',
          });
        } catch {
          // ignore unreadable files
        }
      }

      if (imported.length === 0) return;
      if (targetFolderId) {
        setCollapsedFolders((prev) => ({ ...prev, [targetFolderId]: false }));
      }

      const importedIds = imported.map((f) => f.id);
      commitProject((prev) => {
        const curPanes = prev.panes || [
          { id: 'pane-main', tabIds: prev.openTabIds || [], activeFileId: prev.activeFileId || null },
        ];
        const curTree: IdeLayoutNode = prev.layoutTree || { type: 'leaf', paneId: curPanes[0].id };

        if (paneDrop && paneDrop.zone !== 'center') {
          const newPaneId = `pane-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const newPane: IdeEditorPane = {
            id: newPaneId,
            tabIds: importedIds,
            activeFileId: importedIds[0],
          };
          const nextTree = splitPaneInTree(
            curTree,
            paneDrop.paneId,
            newPaneId,
            paneDrop.zone === 'left' || paneDrop.zone === 'right' ? 'horizontal' : 'vertical',
            paneDrop.zone === 'left' || paneDrop.zone === 'top'
          );
          return {
            ...prev,
            files: [...prev.files, ...imported],
            panes: [...curPanes, newPane],
            layoutTree: nextTree,
            activePaneId: newPaneId,
          };
        }

        const targetPaneId =
          paneDrop?.paneId || prev.activePaneId || curPanes[0].id;
        return {
          ...prev,
          files: [...prev.files, ...imported],
          panes: curPanes.map((p) => {
            if (p.id !== targetPaneId) return p;
            const merged = [...p.tabIds];
            for (const id of importedIds) {
              if (!merged.includes(id)) merged.push(id);
            }
            return { ...p, tabIds: merged, activeFileId: importedIds[0] };
          }),
          activePaneId: targetPaneId,
        };
      });
    },
    [makeUniqueName, commitProject]
  );

  // Move a file or folder to another folder or root
  const handleMoveItemToFolder = useCallback(
    (kind: 'file' | 'folder', itemId: string, destFolderId: string | null) => {
      commitProject((prev) => {
        if (kind === 'folder') {
          const descendants = collectDescendantFolderIds(itemId, prev.folders);
          if (destFolderId && descendants.has(destFolderId)) return prev;
          const siblings = prev.folders
            .filter((f) => f.id !== itemId && (f.parentId || null) === destFolderId)
            .sort((a, b) => a.order - b.order);
          const nextOrder = siblings.length > 0 ? siblings[siblings.length - 1].order + 1 : 0;
          if (destFolderId) {
            setCollapsedFolders((c) => ({ ...c, [destFolderId]: false }));
          }
          return {
            ...prev,
            folders: prev.folders.map((f) =>
              f.id === itemId ? { ...f, parentId: destFolderId, order: nextOrder } : f
            ),
          };
        }

        const siblings = prev.files
          .filter((f) => f.id !== itemId && (f.folderId || null) === destFolderId)
          .sort((a, b) => a.order - b.order);
        const nextOrder = siblings.length > 0 ? siblings[siblings.length - 1].order + 1 : 0;
        if (destFolderId) {
          setCollapsedFolders((c) => ({ ...c, [destFolderId]: false }));
        }
        return {
          ...prev,
          files: prev.files.map((f) =>
            f.id === itemId ? { ...f, folderId: destFolderId, order: nextOrder } : f
          ),
        };
      });
    },
    [collectDescendantFolderIds, commitProject]
  );

  // Reorder sibling folders (matches OneNoteWorkspace handleReorderPages)
  const handleReorderSiblingFolders = useCallback(
    (parentId: string | null, reordered: IdeFolder[]) => {
      commitProject((prev) => {
        const orderMap = new Map<string, number>();
        reordered.forEach((f, idx) => orderMap.set(f.id, idx));
        const rankMap = new Map(reordered.map((f, idx) => [f.id, idx]));
        const nextFolders = prev.folders.map((f) => {
          const nextOrder = orderMap.get(f.id);
          return nextOrder !== undefined ? { ...f, order: nextOrder } : f;
        });
        nextFolders.sort((a, b) => {
          if ((a.parentId || null) === parentId && (b.parentId || null) === parentId) {
            return (rankMap.get(a.id) ?? a.order) - (rankMap.get(b.id) ?? b.order);
          }
          return a.order - b.order;
        });
        return { ...prev, folders: nextFolders };
      });
    },
    [commitProject]
  );

  // Reorder sibling files (matches OneNoteWorkspace handleReorderPages)
  const handleReorderSiblingFiles = useCallback(
    (folderId: string | null, reordered: IdeFile[]) => {
      commitProject((prev) => {
        const orderMap = new Map<string, number>();
        reordered.forEach((f, idx) => orderMap.set(f.id, idx));
        const rankMap = new Map(reordered.map((f, idx) => [f.id, idx]));
        const nextFiles = prev.files.map((f) => {
          const nextOrder = orderMap.get(f.id);
          return nextOrder !== undefined ? { ...f, order: nextOrder } : f;
        });
        nextFiles.sort((a, b) => {
          if ((a.folderId || null) === folderId && (b.folderId || null) === folderId) {
            return (rankMap.get(a.id) ?? a.order) - (rankMap.get(b.id) ?? b.order);
          }
          return a.order - b.order;
        });
        return { ...prev, files: nextFiles };
      });
    },
    [commitProject]
  );

  // Start dragging an editor tab with pointer tracking across split panes
  const handleStartTabPointerDrag = useCallback(
    (e: React.PointerEvent, sourcePaneId: string, file: IdeFile) => {
      if (e.button !== 0) return;
      const startX = e.clientX;
      const startY = e.clientY;
      let draggingStarted = false;
      const theme = getLanguageTheme(file.language);

      const onMove = (ev: PointerEvent) => {
        const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
        if (!draggingStarted && dist > 6) {
          draggingStarted = true;
          const session: FloatingDragSession = {
            source: 'tab',
            fileIds: [file.id],
            sourcePaneId,
            label: file.name,
            dotColor: theme.dotColor,
            count: 1,
            x: ev.clientX,
            y: ev.clientY,
          };
          setFloatingDrag(session);
        }
        if (draggingStarted) {
          setFloatingDrag((prev) =>
            prev ? { ...prev, x: ev.clientX, y: ev.clientY } : null
          );
          const preview = hitTestEditorDropTarget(ev.clientX, ev.clientY);
          setEditorDropPreview(preview);
        }
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (draggingStarted) {
          didDragAtRef.current = Date.now();
          const finalPreview = hitTestEditorDropTarget(ev.clientX, ev.clientY);
          if (finalPreview) {
            applyFilesDropToPane([file.id], finalPreview.paneId, finalPreview.zone, {
              sourcePaneId,
              removeFromSource: !ev.altKey && !ev.ctrlKey,
            });
          }
          setFloatingDrag(null);
          setEditorDropPreview(null);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [hitTestEditorDropTarget, applyFilesDropToPane]
  );

  const explorerEscapeActiveRef = useRef(false);
  const handleStartExplorerEscapeWatcher = useCallback(
    (e: React.PointerEvent, fileIdsToDrag: string[], leadFile: IdeFile) => {
      if (e.button !== 0) return;
      explorerEscapeActiveRef.current = false;
      const t = getLanguageTheme(leadFile.language);
      const label =
        fileIdsToDrag.length > 1 ? `${fileIdsToDrag.length} files` : leadFile.name;

      const onMove = (ev: PointerEvent) => {
        const explorerRight =
          explorerRef.current?.getBoundingClientRect().right ?? 280;
        if (!explorerEscapeActiveRef.current && ev.clientX > explorerRight + 6) {
          explorerEscapeActiveRef.current = true;
          didDragAtRef.current = Date.now();
          setFloatingDrag({
            source: 'explorer',
            fileIds: fileIdsToDrag,
            label,
            dotColor: t.dotColor,
            count: fileIdsToDrag.length,
            x: ev.clientX,
            y: ev.clientY,
          });
          setEditorDropPreview(hitTestEditorDropTarget(ev.clientX, ev.clientY));
        } else if (explorerEscapeActiveRef.current) {
          setFloatingDrag((prev) =>
            prev ? { ...prev, x: ev.clientX, y: ev.clientY } : null
          );
          setEditorDropPreview(hitTestEditorDropTarget(ev.clientX, ev.clientY));
        }
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (explorerEscapeActiveRef.current) {
          explorerEscapeActiveRef.current = false;
          didDragAtRef.current = Date.now();
          const dropHit = hitTestEditorDropTarget(ev.clientX, ev.clientY);
          if (dropHit) {
            applyFilesDropToPane(fileIdsToDrag, dropHit.paneId, dropHit.zone);
          }
          setFloatingDrag(null);
          setEditorDropPreview(null);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [hitTestEditorDropTarget, applyFilesDropToPane]
  );

  // Per-file editing handlers
  const handleFileContentChange = useCallback(
    (fileId: string, nextVal: string) => {
      commitProject((prev) => ({
        ...prev,
        files: prev.files.map((f) =>
          f.id === fileId ? { ...f, content: nextVal, updatedAt: 'Just now' } : f
        ),
      }));
    },
    [commitProject]
  );

  const handleFileLanguageChange = useCallback(
    (fileId: string, nextLang: string) => {
      lastUsedLanguageRef.current = nextLang;
      commitProject((prev) => ({
        ...prev,
        files: prev.files.map((f) =>
          f.id === fileId ? { ...f, language: nextLang, updatedAt: 'Just now' } : f
        ),
      }));
    },
    [commitProject]
  );

  const getBreadcrumbForFile = useCallback(
    (file: IdeFile | null): string[] => {
      if (!file) return [];
      const chain: string[] = [];
      let curParent = file.folderId;
      let guard = 0;
      while (curParent && guard < 12) {
        const fld = project.folders.find((f) => f.id === curParent);
        if (!fld) break;
        chain.unshift(fld.name);
        curParent = fld.parentId;
        guard += 1;
      }
      chain.push(file.name);
      return chain;
    },
    [project.folders]
  );

  const activeBreadcrumb = useMemo(
    () => getBreadcrumbForFile(activeFile),
    [getBreadcrumbForFile, activeFile]
  );
  const activeLanguage = activeFile ? activeFile.language : 'python';
  const activeTheme = getLanguageTheme(activeLanguage);
  const activeLineCount = Math.max(1, (activeFile?.content || '').split('\n').length);

  // Recursive Explorer tree renderer using exact Aether-Note Reorder.Group + Reorder.Item spring animations
  const searchLower = searchQuery.trim().toLowerCase();

  const folderMatchesSearch = useCallback(
    (folderId: string): boolean => {
      if (!searchLower) return true;
      const fld = project.folders.find((f) => f.id === folderId);
      if (fld && fld.name.toLowerCase().includes(searchLower)) return true;
      const hasMatchingFile = project.files.some(
        (f) =>
          (f.folderId || null) === folderId &&
          (f.name.toLowerCase().includes(searchLower) ||
            f.content.toLowerCase().includes(searchLower))
      );
      if (hasMatchingFile) return true;
      return project.folders.some(
        (sub) => (sub.parentId || null) === folderId && folderMatchesSearch(sub.id)
      );
    },
    [searchLower, project.folders, project.files]
  );

  const renderTreeNodes = (parentId: string | null, depth: number): React.ReactNode => {
    const childFolders = project.folders
      .filter((f) => (f.parentId || null) === parentId && folderMatchesSearch(f.id))
      .sort((a, b) => a.order - b.order);

    const childFiles = project.files
      .filter(
        (f) =>
          (f.folderId || null) === parentId &&
          (!searchLower ||
            f.name.toLowerCase().includes(searchLower) ||
            f.content.toLowerCase().includes(searchLower) ||
            f.language.toLowerCase().includes(searchLower))
      )
      .sort((a, b) => a.order - b.order);

    const folderGroupKey = `folders:${parentId || 'root'}`;
    const fileGroupKey = `files:${parentId || 'root'}`;

    return (
      <>
        {childFolders.length > 0 && (
          <Reorder.Group
            key={folderGroupKey}
            axis="y"
            values={childFolders}
            onReorder={(nextOrder) => handleReorderSiblingFolders(parentId, nextOrder)}
            layoutScroll
            data-onenote-reorder-group="true"
            data-reordering={activeReorderGroupKey === folderGroupKey ? 'true' : undefined}
            className="space-y-1"
          >
            {childFolders.map((folder) => {
              const isCollapsed = searchLower ? false : Boolean(collapsedFolders[folder.id]);
              const isSelectedFld = selectedFolderId === folder.id;
              const isRenaming =
                renamingItem?.kind === 'folder' && renamingItem.id === folder.id;
              const isDropExt = externalFileDropOver === folder.id;

              return (
                <Reorder.Item
                  key={folder.id}
                  value={folder}
                  layout="position"
                  dragListener={!isRenaming}
                  dragElastic={0.08}
                  dragTransition={AETHER_NOTE_DRAG_TRANSITION}
                  transition={AETHER_NOTE_REORDER_SPRING}
                  onDragStart={() => {
                    didDragAtRef.current = Date.now();
                    setActiveReorderGroupKey(folderGroupKey);
                  }}
                  onDragEnd={() => {
                    didDragAtRef.current = Date.now();
                    setActiveReorderGroupKey((cur) => (cur === folderGroupKey ? null : cur));
                  }}
                  whileDrag={AETHER_NOTE_WHILE_DRAG}
                  className={
                    isRenaming
                      ? 'select-none'
                      : 'cursor-grab active:cursor-grabbing select-none'
                  }
                >
                  <div
                    data-ide-tree-row="true"
                    onDragOver={(e) => {
                      if (e.dataTransfer.types.includes('Files')) {
                        e.preventDefault();
                        e.stopPropagation();
                        setExternalFileDropOver(folder.id);
                      }
                    }}
                    onDragLeave={(e) => {
                      e.stopPropagation();
                      if (externalFileDropOver === folder.id) {
                        setExternalFileDropOver(null);
                      }
                    }}
                    onDrop={(e) => {
                      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                        e.preventDefault();
                        e.stopPropagation();
                        setExternalFileDropOver(null);
                        void handleImportExternalFiles(e.dataTransfer.files, folder.id);
                      }
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (Date.now() - didDragAtRef.current < 160) return;
                      setSelectedFolderId(folder.id);
                      setCollapsedFolders((prev) => ({
                        ...prev,
                        [folder.id]: !prev[folder.id],
                      }));
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      startRename({
                        kind: 'folder',
                        id: folder.id,
                        value: folder.name,
                        isNew: false,
                      });
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedFolderId(folder.id);
                      setContextMenu({
                        kind: 'folder',
                        id: folder.id,
                        x: e.clientX,
                        y: e.clientY,
                      });
                    }}
                    style={{
                      paddingLeft: `${depth * 12 + 8}px`,
                      borderColor:
                        isDropExt ||
                        (contextMenu?.kind === 'folder' && contextMenu.id === folder.id)
                          ? activePalette.primary
                          : 'transparent',
                      backgroundColor: isDropExt
                        ? `${activePalette.primary}22`
                        : contextMenu?.kind === 'folder' && contextMenu.id === folder.id
                        ? `${activePalette.primary}18`
                        : isSelectedFld
                        ? darkMode
                          ? 'rgba(255,255,255,0.07)'
                          : 'rgba(15,23,42,0.06)'
                        : undefined,
                    }}
                    className={`group flex items-center gap-1.5 pr-2 py-1.5 rounded-xl border text-xs font-medium transition-colors select-none ${
                      darkMode
                        ? 'hover:bg-white/[0.06] text-slate-200'
                        : 'hover:bg-slate-900/[0.05] text-slate-800'
                    }`}
                  >
                    {isCollapsed ? (
                      <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-65" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-65" />
                    )}
                    {isCollapsed ? (
                      <Folder className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                    ) : (
                      <FolderOpen className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                    )}
                    {isRenaming ? (
                      <input
                        key={`rename-folder-${folder.id}`}
                        ref={(el) => {
                          if (isRenaming) renameInputRef.current = el;
                        }}
                        type="text"
                        autoFocus
                        value={renamingItem.value}
                        onMouseDown={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setSelectedFolderId(folder.id);
                          setContextMenu({
                            kind: 'folder',
                            id: folder.id,
                            x: e.clientX,
                            y: e.clientY,
                          });
                        }}
                        onChange={(e) =>
                          setRenamingItem((prev) => (prev ? { ...prev, value: e.target.value } : prev))
                        }
                        onBlur={() => {
                          if (Date.now() - renameStartedAtRef.current < 90) {
                            requestAnimationFrame(() => renameInputRef.current?.focus());
                            return;
                          }
                          handleCommitRename();
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleCommitRename();
                          }
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            handleSkipRename();
                          }
                        }}
                        className={`flex-1 min-w-0 px-1.5 py-0.5 rounded text-xs border focus:outline-none ${
                          darkMode
                            ? 'bg-black/40 border-white/25 text-white'
                            : 'bg-white border-slate-400 text-slate-900'
                        }`}
                      />
                    ) : (
                      <span className="truncate flex-1">{folder.name}</span>
                    )}
                  </div>

                  {!isCollapsed && (
                    <div className="mt-1 space-y-1">
                      {renderTreeNodes(folder.id, depth + 1)}
                    </div>
                  )}
                </Reorder.Item>
              );
            })}
          </Reorder.Group>
        )}

        {childFiles.length > 0 && (
          <Reorder.Group
            key={fileGroupKey}
            axis="y"
            values={childFiles}
            onReorder={(nextOrder) => handleReorderSiblingFiles(parentId, nextOrder)}
            layoutScroll
            data-onenote-reorder-group="true"
            data-reordering={activeReorderGroupKey === fileGroupKey ? 'true' : undefined}
            className="space-y-1"
          >
            {childFiles.map((file) => {
              const t = getLanguageTheme(file.language);
              const isSelected = activeFileId === file.id;
              const isMultiSelected = selectedFileIds.includes(file.id);
              const isRenaming = renamingItem?.kind === 'file' && renamingItem.id === file.id;
              const dragPayloadIds =
                isMultiSelected && selectedFileIds.length > 1 ? selectedFileIds : [file.id];

              return (
                <Reorder.Item
                  key={file.id}
                  value={file}
                  layout="position"
                  dragListener={!isRenaming}
                  dragElastic={0.08}
                  dragTransition={AETHER_NOTE_DRAG_TRANSITION}
                  transition={AETHER_NOTE_REORDER_SPRING}
                  onDragStart={(_event, info) => {
                    didDragAtRef.current = Date.now();
                    setActiveReorderGroupKey(fileGroupKey);
                    const explorerRight =
                      explorerRef.current?.getBoundingClientRect().right ?? 280;
                    if (info.point.x > explorerRight + 8) {
                      setFloatingDrag({
                        source: 'explorer',
                        fileIds: dragPayloadIds,
                        label:
                          dragPayloadIds.length > 1
                            ? `${dragPayloadIds.length} files`
                            : file.name,
                        dotColor: t.dotColor,
                        count: dragPayloadIds.length,
                        x: info.point.x,
                        y: info.point.y,
                      });
                    }
                  }}
                  onDrag={(_event, info) => {
                    const explorerRight =
                      explorerRef.current?.getBoundingClientRect().right ?? 280;
                    if (info.point.x > explorerRight + 8) {
                      setFloatingDrag({
                        source: 'explorer',
                        fileIds: dragPayloadIds,
                        label:
                          dragPayloadIds.length > 1
                            ? `${dragPayloadIds.length} files`
                            : file.name,
                        dotColor: t.dotColor,
                        count: dragPayloadIds.length,
                        x: info.point.x,
                        y: info.point.y,
                      });
                      setEditorDropPreview(
                        hitTestEditorDropTarget(info.point.x, info.point.y)
                      );
                    } else if (floatingDragRef.current?.source === 'explorer') {
                      setFloatingDrag(null);
                      setEditorDropPreview(null);
                    }
                  }}
                  onDragEnd={(_event, info) => {
                    didDragAtRef.current = Date.now();
                    setActiveReorderGroupKey((cur) => (cur === fileGroupKey ? null : cur));
                    if (!explorerEscapeActiveRef.current) {
                      const dropHit = hitTestEditorDropTarget(info.point.x, info.point.y);
                      if (dropHit) {
                        applyFilesDropToPane(dragPayloadIds, dropHit.paneId, dropHit.zone);
                      }
                      setFloatingDrag(null);
                      setEditorDropPreview(null);
                    }
                  }}
                  whileDrag={AETHER_NOTE_WHILE_DRAG}
                  className={
                    isRenaming
                      ? 'select-none'
                      : 'cursor-grab active:cursor-grabbing select-none'
                  }
                >
                  <div
                    data-ide-tree-row="true"
                    onPointerDown={(e) => {
                      if (!isRenaming) {
                        handleStartExplorerEscapeWatcher(e, dragPayloadIds, file);
                      }
                    }}
                    onDragOver={(e) => {
                      if (e.dataTransfer.types.includes('Files')) {
                        e.preventDefault();
                        e.stopPropagation();
                        setExternalFileDropOver(file.folderId || '__root__');
                      }
                    }}
                    onDrop={(e) => {
                      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                        e.preventDefault();
                        e.stopPropagation();
                        setExternalFileDropOver(null);
                        void handleImportExternalFiles(
                          e.dataTransfer.files,
                          file.folderId || null
                        );
                      }
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (Date.now() - didDragAtRef.current < 160) return;

                      if (e.metaKey || e.ctrlKey) {
                        setSelectedFileIds((prev) =>
                          prev.includes(file.id)
                            ? prev.filter((id) => id !== file.id)
                            : [...prev, file.id]
                        );
                        lastClickedFileIdRef.current = file.id;
                        return;
                      }

                      if (e.shiftKey && lastClickedFileIdRef.current) {
                        const a = childFiles.findIndex((f) => f.id === lastClickedFileIdRef.current);
                        const b = childFiles.findIndex((f) => f.id === file.id);
                        if (a !== -1 && b !== -1) {
                          const [lo, hi] = a <= b ? [a, b] : [b, a];
                          setSelectedFileIds(childFiles.slice(lo, hi + 1).map((f) => f.id));
                          return;
                        }
                      }

                      lastClickedFileIdRef.current = file.id;
                      setSelectedFileIds([file.id]);
                      setSelectedFolderId(file.folderId || null);
                      handleSelectFileInPane(file.id);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      startRename({ kind: 'file', id: file.id, value: file.name, isNew: false });
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleSelectFileInPane(file.id);
                      setContextMenu({
                        kind: 'file',
                        id: file.id,
                        x: e.clientX,
                        y: e.clientY,
                      });
                    }}
                    style={{
                      paddingLeft: `${depth * 12 + 12}px`,
                      backgroundColor:
                        contextMenu?.kind === 'file' && contextMenu.id === file.id
                          ? `${activePalette.primary}26`
                          : isMultiSelected || isSelected
                          ? `${activePalette.primary}1a`
                          : undefined,
                      borderColor:
                        contextMenu?.kind === 'file' && contextMenu.id === file.id
                          ? activePalette.primary
                          : isMultiSelected && selectedFileIds.length > 1
                          ? `${activePalette.primary}75`
                          : isSelected
                          ? `${activePalette.primary}45`
                          : 'transparent',
                    }}
                    className={`group flex items-center gap-2 pr-2 py-1.5 rounded-xl border text-xs transition-colors select-none ${
                      isSelected || isMultiSelected
                        ? darkMode
                          ? 'text-white font-semibold'
                          : 'text-slate-950 font-semibold shadow-xs'
                        : darkMode
                        ? 'hover:bg-white/[0.06] text-slate-300'
                        : 'hover:bg-slate-900/[0.05] text-slate-700'
                    }`}
                    title={`${file.name} (${t.name}) — Drag vertically to reorder, drag right into editor to split, right-click for menu`}
                  >
                    <FileCode2
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: t.dotColor }}
                    />
                    {isRenaming ? (
                      <input
                        key={`rename-file-${file.id}`}
                        ref={(el) => {
                          if (isRenaming) renameInputRef.current = el;
                        }}
                        type="text"
                        autoFocus
                        value={renamingItem.value}
                        onMouseDown={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setContextMenu({
                            kind: 'file',
                            id: file.id,
                            x: e.clientX,
                            y: e.clientY,
                          });
                        }}
                        onChange={(e) =>
                          setRenamingItem((prev) => (prev ? { ...prev, value: e.target.value } : prev))
                        }
                        onBlur={() => {
                          if (Date.now() - renameStartedAtRef.current < 90) {
                            requestAnimationFrame(() => renameInputRef.current?.focus());
                            return;
                          }
                          handleCommitRename();
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleCommitRename();
                          }
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            handleSkipRename();
                          }
                        }}
                        className={`flex-1 min-w-0 px-1.5 py-0.5 rounded text-xs border focus:outline-none ${
                          darkMode
                            ? 'bg-black/40 border-white/25 text-white'
                            : 'bg-white border-slate-400 text-slate-900'
                        }`}
                      />
                    ) : (
                      <span className="truncate flex-1">{file.name}</span>
                    )}
                  </div>
                </Reorder.Item>
              );
            })}
          </Reorder.Group>
        )}
      </>
    );
  };

  // Recursive VS Code Editor Pane Tree Renderer
  const renderEditorLayoutNode = (node: IdeLayoutNode): React.ReactNode => {
    if (node.type === 'leaf') {
      const pane = panes.find((p) => p.id === node.paneId);
      if (!pane) return null;
      const isPaneFocused = pane.id === activePaneId;
      const paneActiveFile =
        pane.activeFileId ? project.files.find((f) => f.id === pane.activeFileId) || null : null;
      const paneBreadcrumb = getBreadcrumbForFile(paneActiveFile);
      const paneTheme = getLanguageTheme(paneActiveFile?.language || 'python');
      const dropHere =
        editorDropPreview?.paneId === pane.id ? editorDropPreview.zone : null;

      const overlayRect =
        dropHere === 'left'
          ? { left: '1.5%', top: '1.5%', width: '48.5%', height: '97%' }
          : dropHere === 'right'
          ? { left: '50%', top: '1.5%', width: '48.5%', height: '97%' }
          : dropHere === 'top'
          ? { left: '1.5%', top: '1.5%', width: '97%', height: '48.5%' }
          : dropHere === 'bottom'
          ? { left: '1.5%', top: '50%', width: '97%', height: '48.5%' }
          : { left: '1.5%', top: '1.5%', width: '97%', height: '97%' };

      const dropActionLabel =
        dropHere === 'left'
          ? 'Split Left'
          : dropHere === 'right'
          ? 'Split Right'
          : dropHere === 'top'
          ? 'Split Up'
          : dropHere === 'bottom'
          ? 'Split Down'
          : 'Open in Group';

      return (
        <div
          key={pane.id}
          data-ide-pane-id={pane.id}
          ref={(el) => {
            if (el) paneElementsRef.current.set(pane.id, el);
            else paneElementsRef.current.delete(pane.id);
          }}
          onPointerDown={() => {
            if (!isPaneFocused) {
              commitProject((prev) => ({ ...prev, activePaneId: pane.id }));
            }
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              e.stopPropagation();
              const hit = hitTestEditorDropTarget(e.clientX, e.clientY);
              setEditorDropPreview(hit || { paneId: pane.id, zone: 'center' });
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setEditorDropPreview((cur) => (cur?.paneId === pane.id ? null : cur));
            }
          }}
          onDrop={(e) => {
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              e.preventDefault();
              e.stopPropagation();
              const hit = hitTestEditorDropTarget(e.clientX, e.clientY) || {
                paneId: pane.id,
                zone: 'center' as EditorDropZone,
              };
              setEditorDropPreview(null);
              void handleImportExternalFiles(e.dataTransfer.files, selectedFolderId, hit);
            }
          }}
          className={`relative flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden transition-colors ${
            panes.length > 1 && isPaneFocused
              ? darkMode
                ? 'ring-1 ring-inset ring-white/15'
                : 'ring-1 ring-inset ring-slate-300'
              : ''
          }`}
        >
          {/* Independent Pane Tab Strip + Split Controls */}
          <div
            className={`h-9 shrink-0 flex items-center justify-between gap-1 px-2 border-b ${
              darkMode
                ? 'bg-slate-950/35 border-white/10'
                : 'bg-white/50 border-slate-200/80'
            }`}
          >
            <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar">
              {pane.tabIds.map((tabId) => {
                const f = project.files.find((item) => item.id === tabId);
                if (!f) return null;
                const isTabActive = pane.activeFileId === tabId;
                const t = getLanguageTheme(f.language);

                return (
                  <div
                    key={`${pane.id}-${tabId}`}
                    role="tab"
                    aria-selected={isTabActive}
                    onPointerDown={(e) => handleStartTabPointerDrag(e, pane.id, f)}
                    onClick={() => {
                      if (Date.now() - didDragAtRef.current < 160) return;
                      handleSelectFileInPane(tabId, pane.id);
                    }}
                    className={`h-7 px-2.5 rounded-xl flex items-center gap-1.5 text-xs border transition cursor-grab active:cursor-grabbing shrink-0 select-none ${
                      isTabActive
                        ? darkMode
                          ? 'bg-white/12 border-white/20 text-white font-semibold shadow-xs'
                          : 'bg-white border-slate-300 text-slate-950 font-semibold shadow-xs'
                        : darkMode
                        ? 'border-transparent text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
                        : 'border-transparent text-slate-600 hover:bg-white/60'
                    }`}
                    style={
                      isTabActive && isPaneFocused
                        ? { boxShadow: `inset 0 -2px 0 ${activePalette.primary}` }
                        : isTabActive
                        ? { boxShadow: `inset 0 -2px 0 ${activePalette.primary}70` }
                        : undefined
                    }
                    title={`${f.name} — Drag onto any pane edge to split`}
                  >
                    <FileCode2
                      className="w-3 h-3 shrink-0"
                      style={{ color: t.dotColor }}
                    />
                    <span className="whitespace-nowrap">{f.name}</span>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => handleCloseTabInPane(e, pane.id, tabId)}
                      className="p-0.5 rounded-md hover:bg-white/15 opacity-60 hover:opacity-100 cursor-pointer"
                      aria-label={`Close ${f.name}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Per-pane Quick Split & Close Actions */}
            <div className="flex items-center gap-0.5 shrink-0 pl-1">
              {paneActiveFile && (
                <>
                  <button
                    type="button"
                    onClick={() => applyFilesDropToPane([paneActiveFile.id], pane.id, 'right')}
                    className={`p-1 rounded-lg transition cursor-pointer ${
                      darkMode
                        ? 'text-slate-400 hover:text-white hover:bg-white/10'
                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                    }`}
                    title="Split Editor Right"
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFilesDropToPane([paneActiveFile.id], pane.id, 'bottom')}
                    className={`p-1 rounded-lg transition cursor-pointer ${
                      darkMode
                        ? 'text-slate-400 hover:text-white hover:bg-white/10'
                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                    }`}
                    title="Split Editor Down"
                  >
                    <Rows2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              {panes.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleClosePane(pane.id)}
                  className={`p-1 rounded-lg transition cursor-pointer ${
                    darkMode
                      ? 'text-slate-400 hover:text-rose-300 hover:bg-rose-500/15'
                      : 'text-slate-500 hover:text-rose-600 hover:bg-rose-100'
                  }`}
                  title="Close Editor Pane"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Breadcrumb Strip */}
          <div
            className={`h-6.5 px-3 flex items-center justify-between gap-2 text-[11px] border-b shrink-0 ${
              darkMode
                ? 'bg-slate-950/20 border-white/8 text-slate-400'
                : 'bg-white/35 border-slate-200/70 text-slate-600'
            }`}
          >
            <div className="truncate flex items-center gap-1.5">
              {paneActiveFile ? (
                paneBreadcrumb.map((seg, i) => (
                  <React.Fragment key={`${pane.id}-bc-${seg}-${i}`}>
                    {i > 0 && <span className="opacity-50">›</span>}
                    <span
                      className={i === paneBreadcrumb.length - 1 ? 'font-semibold font-mono' : ''}
                      style={
                        i === paneBreadcrumb.length - 1
                          ? { color: activePalette.primary }
                          : undefined
                      }
                    >
                      {seg}
                    </span>
                  </React.Fragment>
                ))
              ) : (
                <span>Drop a file here or click one in Explorer</span>
              )}
            </div>
            <div className="text-[10.5px] font-mono tabular-nums shrink-0 opacity-75">
              {paneActiveFile ? paneTheme.name : 'Empty Group'}
            </div>
          </div>

          {/* Pane CodeEditor Stage */}
          <div className="flex-1 min-h-0 overflow-y-auto p-2 sm:p-2.5">
            {paneActiveFile ? (
              <div
                className={`rounded-2xl border overflow-hidden shadow-md ${
                  darkMode
                    ? 'bg-slate-950/45 border-white/12'
                    : 'bg-white/75 border-slate-200/90'
                }`}
                style={{ backdropFilter: 'blur(12px)' }}
              >
                <CodeEditor
                  key={`${pane.id}-${paneActiveFile.id}`}
                  value={paneActiveFile.content}
                  onChange={(nextVal) => handleFileContentChange(paneActiveFile.id, nextVal)}
                  language={paneActiveFile.language}
                  onLanguageChange={(nextLang) =>
                    handleFileLanguageChange(paneActiveFile.id, nextLang)
                  }
                  darkMode={darkMode}
                  themeColor={activePalette.primary}
                  minHeight={panes.length > 2 ? 220 : 380}
                  isCompanion={true}
                  placeholder=""
                />
              </div>
            ) : (
              <div
                className={`h-full min-h-[260px] rounded-2xl border border-dashed flex flex-col items-center justify-center gap-3 p-6 text-center ${
                  darkMode
                    ? 'bg-slate-950/25 border-white/14 text-slate-300'
                    : 'bg-white/55 border-slate-300 text-slate-700'
                }`}
              >
                <Code2 className="w-8 h-8 opacity-60" style={{ color: activePalette.primary }} />
                <div className="space-y-1">
                  <p className="text-sm font-semibold">Open IDE Ready</p>
                  <p className="text-xs opacity-75 max-w-sm">
                    Create a file or drag multiple files from Explorer into any edge to open side-by-side split views.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleCreateFile(selectedFolderId)}
                    className="px-3.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition hover:opacity-90"
                    style={{
                      backgroundColor: `${activePalette.primary}20`,
                      borderColor: `${activePalette.primary}50`,
                      color: activePalette.primary,
                    }}
                  >
                    <FilePlus className="w-3.5 h-3.5" />
                    <span>New File</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`px-3.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                      darkMode
                        ? 'bg-white/[0.06] border-white/15 text-slate-200 hover:bg-white/[0.12]'
                        : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import Files</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* VS Code Translucent Directional Split Drop Overlay */}
          <AnimatePresence>
            {dropHere && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="absolute inset-0 pointer-events-none z-40"
              >
                <motion.div
                  animate={{
                    left: overlayRect.left,
                    top: overlayRect.top,
                    width: overlayRect.width,
                    height: overlayRect.height,
                  }}
                  transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                  className="absolute rounded-2xl border-2 flex items-center justify-center shadow-2xl"
                  style={{
                    borderColor: activePalette.primary,
                    backgroundColor: darkMode
                      ? `${activePalette.primary}24`
                      : `${activePalette.primary}1c`,
                    backdropFilter: 'blur(3px)',
                  }}
                >
                  <div
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold shadow-lg backdrop-blur-md flex items-center gap-2 ${
                      darkMode
                        ? 'bg-slate-950/85 border-white/20 text-white'
                        : 'bg-white/90 border-slate-300 text-slate-900'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: activePalette.primary }}
                    />
                    <span>{dropActionLabel}</span>
                    {floatingDrag?.label && (
                      <span className="opacity-75 font-mono text-[11px]">
                        · {floatingDrag.label}
                      </span>
                    )}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      );
    }

    // Split container with draggable divider sash
    const isHoriz = node.direction === 'horizontal';
    const pctFirst = `${Math.round(node.ratio * 1000) / 10}%`;
    const pctSecond = `${Math.round((1 - node.ratio) * 1000) / 10}%`;

    return (
      <div
        key={node.id}
        className={`flex-1 min-w-0 min-h-0 flex ${isHoriz ? 'flex-row' : 'flex-col'} overflow-hidden`}
      >
        <div
          style={{ flexBasis: pctFirst }}
          className="min-w-0 min-h-0 flex overflow-hidden grow-0 shrink-0"
        >
          {renderEditorLayoutNode(node.first)}
        </div>

        <div
          onPointerDown={(e) => {
            e.preventDefault();
            const container = e.currentTarget.parentElement;
            if (!container) return;
            setResizingSplit({
              splitId: node.id,
              direction: node.direction,
              containerRect: container.getBoundingClientRect(),
            });
          }}
          className={`${
            isHoriz
              ? 'w-1 cursor-col-resize hover:w-1.5'
              : 'h-1 cursor-row-resize hover:h-1.5'
          } shrink-0 transition-all relative z-30 ${
            darkMode
              ? 'bg-white/10 hover:bg-white/30'
              : 'bg-slate-200 hover:bg-slate-400'
          }`}
          title="Drag to resize panes"
        />

        <div
          style={{ flexBasis: pctSecond }}
          className="min-w-0 min-h-0 flex overflow-hidden flex-1"
        >
          {renderEditorLayoutNode(node.second)}
        </div>
      </div>
    );
  };

  // Context Menu Portal (No ripple, crisp fast menu reveal, works even from rename mode)
  const contextMenuElement =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {contextMenu && (
              <motion.div
                key={`${contextMenu.kind}-${contextMenu.id}-${contextMenu.x}-${contextMenu.y}`}
                data-no-ripple="true"
                data-custom-context-menu="true"
                initial={{ opacity: 0, scale: 0.96, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: -2 }}
                transition={{ duration: 0.13, ease: [0.16, 1, 0.3, 1] }}
                onPointerDown={(e) => e.stopPropagation()}
                onContextMenu={(e) => e.preventDefault()}
                style={{
                  left: Math.min(
                    typeof window !== 'undefined' ? window.innerWidth - 220 : contextMenu.x,
                    Math.max(8, contextMenu.x)
                  ),
                  top: Math.min(
                    typeof window !== 'undefined' ? window.innerHeight - 300 : contextMenu.y,
                    Math.max(8, contextMenu.y)
                  ),
                  transformOrigin: 'top left',
                  backdropFilter: 'blur(22px) saturate(1.5)',
                  WebkitBackdropFilter: 'blur(22px) saturate(1.5)',
                  boxShadow: darkMode
                    ? `0 18px 42px -10px rgba(0,0,0,0.75), 0 0 0 1px ${activePalette.primary}22`
                    : `0 16px 36px -10px rgba(15,23,42,0.18), 0 0 0 1px ${activePalette.primary}20`,
                }}
                className={`aether-ide-surface fixed z-[320] w-52 rounded-2xl border p-1.5 space-y-0.5 ${
                  darkMode
                    ? 'bg-slate-900/90 border-white/18 text-slate-100'
                    : 'bg-white/92 border-slate-200/90 text-slate-800'
                }`}
              >
                {contextMenu.kind === 'file'
                  ? (() => {
                      const targetFile = project.files.find((f) => f.id === contextMenu.id);
                      if (!targetFile) return null;
                      const otherFolders = project.folders.filter(
                        (fld) => fld.id !== (targetFile.folderId || null)
                      );
                      return (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              handleSelectFileInPane(targetFile.id);
                              setContextMenu(null);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                              darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                            }`}
                          >
                            <FileCode2 className="w-3.5 h-3.5 opacity-75" />
                            <span>Open in Active Pane</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              applyFilesDropToPane([targetFile.id], activePaneId, 'right');
                              setContextMenu(null);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                              darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                            }`}
                          >
                            <Columns2 className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                            <span>Open to the Side</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleDownloadFile(targetFile);
                              setContextMenu(null);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                              darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5 opacity-80" />
                            <span>Download</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              startRename({
                                kind: 'file',
                                id: targetFile.id,
                                value: targetFile.name,
                                isNew: false,
                              });
                              setContextMenu(null);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                              darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                            }`}
                          >
                            <Edit3 className="w-3.5 h-3.5 opacity-75" />
                            <span>Rename</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleDuplicateFile(targetFile);
                              setContextMenu(null);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                              darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                            }`}
                          >
                            <Copy className="w-3.5 h-3.5 opacity-75" />
                            <span>Duplicate</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(targetFile.content || '');
                              setContextMenu(null);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                              darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                            }`}
                          >
                            <Copy className="w-3.5 h-3.5 opacity-75" />
                            <span>Copy Code</span>
                          </button>
                          {targetFile.folderId && (
                            <button
                              type="button"
                              onClick={() => {
                                handleMoveItemToFolder('file', targetFile.id, null);
                                setContextMenu(null);
                              }}
                              className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                                darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                              }`}
                            >
                              <CornerUpLeft className="w-3.5 h-3.5 opacity-75" />
                              <span>Move to Root</span>
                            </button>
                          )}
                          {otherFolders.slice(0, 3).map((fld) => (
                            <button
                              key={`mv-${fld.id}`}
                              type="button"
                              onClick={() => {
                                handleMoveItemToFolder('file', targetFile.id, fld.id);
                                setContextMenu(null);
                              }}
                              className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                                darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                              }`}
                            >
                              <FolderInput className="w-3.5 h-3.5 opacity-75" />
                              <span className="truncate">Move to {fld.name}</span>
                            </button>
                          ))}
                          <div className={`my-1 border-t ${darkMode ? 'border-white/10' : 'border-slate-200'}`} />
                          <button
                            type="button"
                            onClick={() => {
                              handleDeleteFile(targetFile.id);
                              setContextMenu(null);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 text-rose-400 hover:bg-rose-500/15 transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete File</span>
                          </button>
                        </>
                      );
                    })()
                  : (() => {
                      const targetFolder = project.folders.find((f) => f.id === contextMenu.id);
                      if (!targetFolder) return null;
                      return (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              handleCreateFile(targetFolder.id);
                              setContextMenu(null);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                              darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                            }`}
                          >
                            <FilePlus className="w-3.5 h-3.5 opacity-75" />
                            <span>New File Inside</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleCreateFolder(targetFolder.id);
                              setContextMenu(null);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                              darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                            }`}
                          >
                            <FolderPlus className="w-3.5 h-3.5 opacity-75" />
                            <span>New Folder Inside</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              startRename({
                                kind: 'folder',
                                id: targetFolder.id,
                                value: targetFolder.name,
                                isNew: false,
                              });
                              setContextMenu(null);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                              darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                            }`}
                          >
                            <Edit3 className="w-3.5 h-3.5 opacity-75" />
                            <span>Rename Folder</span>
                          </button>
                          {targetFolder.parentId && (
                            <button
                              type="button"
                              onClick={() => {
                                handleMoveItemToFolder('folder', targetFolder.id, null);
                                setContextMenu(null);
                              }}
                              className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                                darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                              }`}
                            >
                              <CornerUpLeft className="w-3.5 h-3.5 opacity-75" />
                              <span>Move to Root</span>
                            </button>
                          )}
                          <div className={`my-1 border-t ${darkMode ? 'border-white/10' : 'border-slate-200'}`} />
                          <button
                            type="button"
                            onClick={() => {
                              handleDeleteFolder(targetFolder.id);
                              setContextMenu(null);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 text-rose-400 hover:bg-rose-500/15 transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete Folder</span>
                          </button>
                        </>
                      );
                    })()}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  // Floating VS Code Cursor Drag Pill (shown when dragging tabs or Explorer files across editor stage)
  const floatingDragGhostElement =
    typeof document !== 'undefined' && floatingDrag
      ? createPortal(
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            style={{
              left: floatingDrag.x + 12,
              top: floatingDrag.y + 12,
              borderColor: `${activePalette.primary}70`,
            }}
            className={`fixed z-[350] pointer-events-none px-2.5 py-1.5 rounded-xl border text-xs font-semibold shadow-2xl backdrop-blur-xl flex items-center gap-2 ${
              darkMode
                ? 'bg-slate-900/90 text-white'
                : 'bg-white/95 text-slate-900'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5 shrink-0" style={{ color: floatingDrag.dotColor }} />
            <span className="font-mono whitespace-nowrap">{floatingDrag.label}</span>
          </motion.div>,
          document.body
        )
      : null;

  const ideShell = (
    <div
      data-lenis-prevent
      data-no-ripple="true"
      data-custom-context-menu="true"
      className={`aether-ide-surface liquid-glass relative flex-1 min-h-0 w-full h-full flex flex-col overflow-hidden ${
        standalone
          ? darkMode
            ? 'text-slate-100'
            : 'text-slate-900'
          : ''
      }`}
      style={{
        background: darkMode
          ? `radial-gradient(1000px 520px at 8% -12%, ${activePalette.primary}1e, transparent 62%), radial-gradient(820px 460px at 96% 110%, ${activePalette.accent}18, transparent 62%), rgba(10, 15, 28, 0.72)`
          : `radial-gradient(1000px 520px at 8% -12%, ${activePalette.primary}14, transparent 62%), radial-gradient(820px 460px at 96% 110%, ${activePalette.accent}12, transparent 62%), rgba(248, 250, 252, 0.76)`,
        backdropFilter: 'blur(22px) saturate(1.4)',
        WebkitBackdropFilter: 'blur(22px) saturate(1.4)',
      }}
    >
      {/* Hidden input for click-to-import multiple files */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            void handleImportExternalFiles(e.target.files, selectedFolderId);
            e.target.value = '';
          }
        }}
      />

      {/* Aether Liquid Glass Titlebar */}
      <div
        className={`h-11 shrink-0 px-3 sm:px-4 flex items-center justify-between gap-3 border-b ${
          darkMode
            ? 'bg-slate-950/35 border-white/12 text-slate-200'
            : 'bg-white/55 border-slate-200/85 text-slate-800'
        }`}
      >
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          {standalone && (
            <button
              type="button"
              onClick={onClose}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-semibold transition cursor-pointer shrink-0 whitespace-nowrap ${
                darkMode
                  ? 'bg-white/[0.06] border-white/14 text-slate-200 hover:text-white hover:bg-white/[0.12]'
                  : 'bg-white/85 border-slate-200/90 text-slate-700 hover:text-slate-950 hover:bg-white'
              }`}
              title="Back to Library"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Library</span>
            </button>
          )}
          <div
            className="w-7 h-7 rounded-xl flex items-center justify-center border shrink-0 shadow-xs"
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
              {workspaceName || 'Aether IDE'}
            </span>
            {activeFile && (
              <>
                <span className={`hidden sm:inline text-xs ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                  /
                </span>
                <span className={`hidden sm:inline text-xs truncate font-medium ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                  {activeBreadcrumb.join(' / ')}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {selectedFileIds.length > 1 && (
            <button
              type="button"
              onClick={() => {
                const rest = selectedFileIds.slice(1);
                handleSelectFileInPane(selectedFileIds[0], activePaneId);
                if (rest.length > 0) {
                  applyFilesDropToPane(rest, activePaneId, 'right');
                }
              }}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
              style={{
                backgroundColor: `${activePalette.primary}1e`,
                borderColor: `${activePalette.primary}55`,
                color: activePalette.primary,
              }}
              title="Open selected files side by side"
            >
              <Columns2 className="w-3 h-3" />
              <span>Split {selectedFileIds.length} Selected</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              darkMode
                ? 'bg-white/[0.06] border-white/14 text-slate-200 hover:bg-white/[0.12] hover:text-white'
                : 'bg-white/80 border-slate-200/90 text-slate-700 hover:bg-white hover:text-slate-950'
            }`}
            title="Import files from computer (or drag & drop directly onto Explorer / Editor)"
          >
            <Upload className="w-3 h-3" style={{ color: activePalette.primary }} />
            <span>Import</span>
          </button>

          {activeFile && (
            <button
              type="button"
              onClick={() => handleDownloadFile(activeFile)}
              className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                darkMode
                  ? 'bg-white/[0.06] border-white/14 text-slate-200 hover:bg-white/[0.12] hover:text-white'
                  : 'bg-white/80 border-slate-200/90 text-slate-700 hover:bg-white hover:text-slate-950'
              }`}
              title={`Download ${activeFile.name}`}
            >
              <Download className="w-3 h-3" style={{ color: activePalette.primary }} />
              <span>Export</span>
            </button>
          )}

          {!standalone && (
            <>
              <button
                type="button"
                onClick={() => setIsFullscreen((f) => !f)}
                className={`p-1.5 rounded-xl border transition cursor-pointer ${
                  darkMode
                    ? 'bg-white/[0.06] border-white/14 text-slate-300 hover:text-white hover:bg-white/[0.12]'
                    : 'bg-white/80 border-slate-200 text-slate-600 hover:text-slate-950 hover:bg-white'
                }`}
                title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen IDE'}
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={onClose}
                className={`p-1.5 rounded-xl border transition cursor-pointer ${
                  darkMode
                    ? 'bg-white/[0.06] border-white/14 text-slate-300 hover:text-white hover:bg-white/[0.12]'
                    : 'bg-white/80 border-slate-200 text-slate-600 hover:text-slate-950 hover:bg-white'
                }`}
                aria-label="Close Aether IDE"
              >
                <X className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Workspace: Activity Rail + Explorer Drawer + Multi-Pane Split Editor Stage */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Far-left Activity Bar */}
        <div
          className={`w-11 shrink-0 flex flex-col items-center py-2.5 gap-2 border-r ${
            darkMode
              ? 'bg-slate-950/35 border-white/10'
              : 'bg-white/45 border-slate-200/80'
          }`}
        >
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className={`w-8 h-8 rounded-xl flex items-center justify-center border transition cursor-pointer ${
              sidebarOpen
                ? darkMode
                  ? 'bg-white/12 border-white/20 text-white shadow-xs'
                  : 'bg-white border-slate-300 text-slate-900 shadow-xs'
                : darkMode
                ? 'border-transparent text-slate-500 hover:text-slate-200 hover:bg-white/[0.06]'
                : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-white/60'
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
            className={`w-8 h-8 rounded-xl flex items-center justify-center border transition cursor-pointer ${
              searchVisible
                ? darkMode
                  ? 'bg-white/12 border-white/20 text-white shadow-xs'
                  : 'bg-white border-slate-300 text-slate-900 shadow-xs'
                : darkMode
                ? 'border-transparent text-slate-500 hover:text-slate-200 hover:bg-white/[0.06]'
                : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-white/60'
            }`}
            title="Filter Files & Folders"
          >
            <Search className="w-4 h-4" />
          </button>

          <div className="mt-auto pt-2 flex flex-col items-center gap-1.5">
            <span
              title="Integrated PTY Terminal active inside editor"
              className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-500"
            >
              <Terminal className="w-4 h-4" />
            </span>
          </div>
        </div>

        {/* Liquid Glass Left Explorer Drawer (Aether-Note page-style spring reordering + drag out to split editor) */}
        {sidebarOpen && (
          <aside
            ref={explorerRef}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault();
                setExternalFileDropOver('__root__');
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setExternalFileDropOver(null);
              }
            }}
            onDrop={(e) => {
              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                e.preventDefault();
                setExternalFileDropOver(null);
                void handleImportExternalFiles(e.dataTransfer.files, selectedFolderId);
              }
            }}
            className={`relative w-64 sm:w-68 shrink-0 border-r flex flex-col min-h-0 transition-colors ${
              darkMode
                ? 'bg-slate-950/30 border-white/10 text-slate-300'
                : 'bg-white/45 border-slate-200/80 text-slate-700'
            }`}
          >
            {/* Explorer Header with New File + New Folder buttons right next to each other */}
            <div
              className={`h-10 px-2.5 flex items-center justify-between gap-1.5 border-b shrink-0 ${
                darkMode ? 'border-white/10' : 'border-slate-200/80'
              }`}
            >
              <span className="text-[11px] font-bold uppercase tracking-wider opacity-75 truncate pl-1">
                Explorer
              </span>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCreateFile(selectedFolderId)}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    darkMode
                      ? 'bg-white/[0.06] hover:bg-white/[0.14] border-white/12 text-slate-100'
                      : 'bg-white/85 hover:bg-white border-slate-200/90 text-slate-800'
                  }`}
                  title="New File"
                >
                  <FilePlus className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                  <span>File</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCreateFolder(selectedFolderId)}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    darkMode
                      ? 'bg-white/[0.06] hover:bg-white/[0.14] border-white/12 text-slate-100'
                      : 'bg-white/85 hover:bg-white border-slate-200/90 text-slate-800'
                  }`}
                  title="New Folder"
                >
                  <FolderPlus className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                  <span>Folder</span>
                </button>
              </div>
            </div>

            {searchVisible && (
              <div className={`p-2 border-b shrink-0 ${darkMode ? 'border-white/10' : 'border-slate-200/80'}`}>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter files & folders..."
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs border focus:outline-none focus:ring-1 ${
                    darkMode
                      ? 'bg-black/35 border-white/15 text-white placeholder:text-slate-500'
                      : 'bg-white/90 border-slate-300 text-slate-900 placeholder:text-slate-400'
                  }`}
                  autoFocus
                />
              </div>
            )}

            {/* File Tree Container */}
            <div
              onClick={() => {
                setSelectedFolderId(null);
                setSelectedFileIds([]);
              }}
              className="flex-1 overflow-y-auto no-scrollbar p-2 space-y-1.5 relative"
            >
              {project.folders.length === 0 && project.files.length === 0 ? (
                <div
                  className={`m-1 p-3.5 rounded-2xl border border-dashed text-center space-y-2 ${
                    darkMode
                      ? 'border-white/15 bg-white/[0.03] text-slate-400'
                      : 'border-slate-300 bg-white/60 text-slate-600'
                  }`}
                >
                  <p className="text-xs font-medium">No files yet</p>
                  <p className="text-[11px] opacity-80">
                    Create a file or folder above, or drag &amp; drop files here to import.
                  </p>
                </div>
              ) : (
                renderTreeNodes(null, 0)
              )}
            </div>

            {/* External File Drag-and-Drop Overlay */}
            {externalFileDropOver && (
              <div
                className="absolute inset-2 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 pointer-events-none z-20"
                style={{
                  borderColor: activePalette.primary,
                  backgroundColor: darkMode ? 'rgba(9, 14, 28, 0.82)' : 'rgba(255, 255, 255, 0.86)',
                  backdropFilter: 'blur(12px)',
                }}
              >
                <Upload className="w-6 h-6" style={{ color: activePalette.primary }} />
                <span className="text-xs font-bold">Drop files to import</span>
              </div>
            )}
          </aside>
        )}

        {/* Main VS Code Multi-Pane Editor Viewport */}
        <div
          ref={editorStageRef}
          className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden relative"
        >
          {renderEditorLayoutNode(layoutTree)}
        </div>
      </div>

      {/* Bottom Frosted Status Bar */}
      <div
        className={`h-7 shrink-0 px-3.5 flex items-center justify-between text-[11px] font-mono border-t tabular-nums ${
          darkMode
            ? 'bg-slate-950/40 border-white/10 text-slate-400'
            : 'bg-white/55 border-slate-200/80 text-slate-600'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 truncate">
          <span className="font-semibold" style={{ color: activePalette.primary }}>
            Aether IDE
          </span>
          <span className="hidden sm:inline">
            {project.files.length} files · {project.folders.length} folders · {panes.length} {panes.length === 1 ? 'pane' : 'panes'}
          </span>
          <span className="hidden md:inline opacity-75">Ctrl+B Explorer · Drag to edge to split</span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span>Ln {activeLineCount}</span>
          <span>Spaces 4</span>
          <span>{activeTheme.name}</span>
        </div>
      </div>

      {contextMenuElement}
      {floatingDragGhostElement}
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
          aria-label="Aether IDE"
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
              darkMode ? 'border-white/15' : 'border-slate-300/90'
            }`}
          >
            {ideShell}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
