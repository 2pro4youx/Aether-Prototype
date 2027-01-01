import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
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
} from 'lucide-react';
import type {
  ColorPalette,
  IdeFolder,
  IdeFile,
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

function buildDefaultProject(_label = 'Aether IDE'): IdeProjectData {
  const now = Date.now();
  const fileId = `ide-file-${now}`;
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
  return {
    folders,
    files,
    openTabIds: Array.isArray(raw.openTabIds) ? raw.openTabIds : files[0] ? [files[0].id] : [],
    activeFileId:
      raw.activeFileId && files.some((f) => f.id === raw.activeFileId)
        ? raw.activeFileId
        : files[0]?.id || null,
  };
}

type DragPayload =
  | { kind: 'file'; id: string }
  | { kind: 'folder'; id: string };

type DropTarget = {
  kind: 'file' | 'folder' | 'root';
  id: string | null;
  pos: 'before' | 'inside' | 'after';
};

type ContextMenuState =
  | { kind: 'file'; id: string; x: number; y: number }
  | { kind: 'folder'; id: string; x: number; y: number }
  | null;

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
      const next =
        typeof updater === 'function' ? updater(projectRef.current) : updater;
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
    [onChangeIdeProject, storageKey]
  );

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [renamingItem, setRenamingItem] = useState<{
    kind: 'file' | 'folder';
    id: string;
    value: string;
    isNew?: boolean;
    fallbackName?: string;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [dragItem, setDragItem] = useState<DragPayload | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [externalFileDropOver, setExternalFileDropOver] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const renameStartedAtRef = useRef<number>(0);
  const lastUsedLanguageRef = useRef<string>('python');
  const autoTriggeredInitialIdsRef = useRef<Set<string>>(new Set());

  // Maintain active & open tab state inside UI if not explicitly provided
  const openTabIds = useMemo(() => {
    const existing = new Set(project.files.map((f) => f.id));
    const valid = (project.openTabIds || []).filter((id) => existing.has(id));
    if (valid.length > 0) return valid;
    return project.files[0] ? [project.files[0].id] : [];
  }, [project.files, project.openTabIds]);

  const activeFileId = useMemo(() => {
    if (project.activeFileId && project.files.some((f) => f.id === project.activeFileId)) {
      return project.activeFileId;
    }
    return openTabIds[0] || project.files[0]?.id || null;
  }, [project.activeFileId, project.files, openTabIds]);

  const activeFile = useMemo(
    () => (activeFileId ? project.files.find((f) => f.id === activeFileId) || null : null),
    [project.files, activeFileId]
  );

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

  // Close context menu on global pointer down or Escape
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

  const handleSelectFile = useCallback(
    (fileId: string) => {
      commitProject((prev) => {
        const tabs = prev.openTabIds || [];
        return {
          ...prev,
          openTabIds: tabs.includes(fileId) ? tabs : [...tabs, fileId],
          activeFileId: fileId,
        };
      });
    },
    [commitProject]
  );

  const handleCloseTab = useCallback(
    (e: React.MouseEvent, fileId: string) => {
      e.stopPropagation();
      commitProject((prev) => {
        const curTabs = prev.openTabIds || [];
        const nextTabs = curTabs.filter((id) => id !== fileId);
        let nextActive = prev.activeFileId;
        if (nextActive === fileId) {
          const closedIdx = curTabs.indexOf(fileId);
          nextActive = nextTabs[Math.min(closedIdx, nextTabs.length - 1)] || nextTabs[0] || null;
        }
        return {
          ...prev,
          openTabIds: nextTabs,
          activeFileId: nextActive,
        };
      });
    },
    [commitProject]
  );

  const makeUniqueName = useCallback(
    (desired: string, existingNames: string[]): string => {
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
    },
    []
  );

  const makeUntitledFileName = useCallback(
    (ext: string, existingNames: string[]): string => {
      const lowerSet = new Set(existingNames.map((n) => n.toLowerCase()));
      const cleanExt = ext.replace(/^\.+/, '') || 'py';
      let index = 1;
      while (lowerSet.has(`untitled (${index}).${cleanExt}`.toLowerCase())) {
        index += 1;
      }
      return `untitled (${index}).${cleanExt}`;
    },
    []
  );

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

      commitProject((prev) => ({
        ...prev,
        files: [...prev.files, newFile],
        openTabIds: [...(prev.openTabIds || []), newId],
        activeFileId: newId,
      }));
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
        return {
          ...prev,
          files: nextFiles.map((f, i) => ({ ...f, order: i })),
          openTabIds: [...(prev.openTabIds || []), newId],
          activeFileId: newId,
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
      commitProject((prev) => {
        const remainingFiles = prev.files.filter((f) => f.id !== fileId);
        const nextTabs = (prev.openTabIds || []).filter((id) => id !== fileId);
        const nextActive =
          prev.activeFileId === fileId
            ? nextTabs[0] || remainingFiles[0]?.id || null
            : prev.activeFileId;
        return {
          ...prev,
          files: remainingFiles,
          openTabIds: nextTabs.length > 0 ? nextTabs : remainingFiles[0] ? [remainingFiles[0].id] : [],
          activeFileId: nextActive,
        };
      });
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
        const remainingFiles = prev.files.filter((f) => !removedFileIds.has(f.id));
        const remainingFolders = prev.folders.filter((f) => !removeFolderIds.has(f.id));
        const nextTabs = (prev.openTabIds || []).filter((id) => !removedFileIds.has(id));
        const nextActive =
          prev.activeFileId && removedFileIds.has(prev.activeFileId)
            ? nextTabs[0] || remainingFiles[0]?.id || null
            : prev.activeFileId;
        return {
          ...prev,
          folders: remainingFolders,
          files: remainingFiles,
          openTabIds: nextTabs.length > 0 ? nextTabs : remainingFiles[0] ? [remainingFiles[0].id] : [],
          activeFileId: nextActive,
        };
      });
      if (selectedFolderId === folderId) {
        setSelectedFolderId(null);
      }
    },
    [collectDescendantFolderIds, commitProject, selectedFolderId]
  );

  // Import dropped / uploaded external files into target folder
  const handleImportExternalFiles = useCallback(
    async (fileList: FileList | File[], targetFolderId: string | null) => {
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
        if (rawFile.size > 2_000_000) continue; // skip huge binaries safely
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

      commitProject((prev) => ({
        ...prev,
        files: [...prev.files, ...imported],
        openTabIds: [...(prev.openTabIds || []), imported[0].id],
        activeFileId: imported[0].id,
      }));
    },
    [makeUniqueName, commitProject]
  );

  // Move / Rearrange dragged internal file or folder cleanly
  const handleApplyInternalDrop = useCallback(
    (payload: DragPayload, target: DropTarget) => {
      commitProject((prev) => {
        if (payload.kind === 'folder') {
          const dragged = prev.folders.find((f) => f.id === payload.id);
          if (!dragged) return prev;

          const descendants = collectDescendantFolderIds(dragged.id, prev.folders);

          let destParentId: string | null = dragged.parentId || null;
          let targetIndexInSiblings = -1;

          if (target.kind === 'root') {
            destParentId = null;
          } else if (target.kind === 'folder') {
            if (!target.id || descendants.has(target.id)) return prev;
            if (target.pos === 'inside') {
              destParentId = target.id;
            } else {
              const targetFolder = prev.folders.find((f) => f.id === target.id);
              if (!targetFolder) return prev;
              destParentId = targetFolder.parentId || null;
            }
          } else if (target.kind === 'file') {
            const targetFile = prev.files.find((f) => f.id === target.id);
            if (!targetFile) return prev;
            if (targetFile.folderId && descendants.has(targetFile.folderId)) return prev;
            destParentId = targetFile.folderId || null;
          }

          const remaining = prev.folders.filter((f) => f.id !== dragged.id);
          const siblings = remaining
            .filter((f) => (f.parentId || null) === destParentId)
            .sort((a, b) => a.order - b.order);

          if (target.kind === 'folder' && target.id && target.pos !== 'inside') {
            const idx = siblings.findIndex((s) => s.id === target.id);
            if (idx !== -1) {
              targetIndexInSiblings = target.pos === 'before' ? idx : idx + 1;
            }
          }

          const updatedDragged: IdeFolder = { ...dragged, parentId: destParentId };
          if (targetIndexInSiblings >= 0) {
            siblings.splice(targetIndexInSiblings, 0, updatedDragged);
          } else {
            siblings.push(updatedDragged);
          }

          const reindexedSiblings = siblings.map((s, idx) => ({ ...s, order: idx }));
          const siblingMap = new Map(reindexedSiblings.map((s) => [s.id, s]));
          const others = remaining.filter((f) => (f.parentId || null) !== destParentId);

          if (destParentId) {
            setCollapsedFolders((c) => ({ ...c, [destParentId as string]: false }));
          }

          return {
            ...prev,
            folders: [...others, ...Array.from(siblingMap.values())],
          };
        }

        // Moving a file
        const dragged = prev.files.find((f) => f.id === payload.id);
        if (!dragged) return prev;

        let destFolderId: string | null = dragged.folderId || null;
        let targetFileAnchorId: string | null = null;
        let anchorPos: 'before' | 'after' = 'after';

        if (target.kind === 'root') {
          destFolderId = null;
        } else if (target.kind === 'folder' && target.id) {
          if (target.pos === 'inside') {
            destFolderId = target.id;
          } else {
            const targetFolder = prev.folders.find((f) => f.id === target.id);
            destFolderId = targetFolder ? targetFolder.parentId || null : null;
          }
        } else if (target.kind === 'file' && target.id) {
          if (target.id === dragged.id) return prev;
          const targetFile = prev.files.find((f) => f.id === target.id);
          if (!targetFile) return prev;
          destFolderId = targetFile.folderId || null;
          targetFileAnchorId = targetFile.id;
          anchorPos = target.pos === 'before' ? 'before' : 'after';
        }

        const remaining = prev.files.filter((f) => f.id !== dragged.id);
        const siblings = remaining
          .filter((f) => (f.folderId || null) === destFolderId)
          .sort((a, b) => a.order - b.order);

        const updatedDragged: IdeFile = { ...dragged, folderId: destFolderId };
        if (targetFileAnchorId) {
          const idx = siblings.findIndex((f) => f.id === targetFileAnchorId);
          if (idx !== -1) {
            siblings.splice(anchorPos === 'before' ? idx : idx + 1, 0, updatedDragged);
          } else {
            siblings.push(updatedDragged);
          }
        } else {
          siblings.push(updatedDragged);
        }

        const reindexedSiblings = siblings.map((f, idx) => ({ ...f, order: idx }));
        const others = remaining.filter((f) => (f.folderId || null) !== destFolderId);

        if (destFolderId) {
          setCollapsedFolders((c) => ({ ...c, [destFolderId as string]: false }));
        }

        return {
          ...prev,
          files: [...others, ...reindexedSiblings],
        };
      });
    },
    [collectDescendantFolderIds, commitProject]
  );

  // Build folder breadcrumb string for active file
  const activeBreadcrumb = useMemo(() => {
    if (!activeFile) return [] as string[];
    const chain: string[] = [];
    let curParent = activeFile.folderId;
    let guard = 0;
    while (curParent && guard < 12) {
      const fld = project.folders.find((f) => f.id === curParent);
      if (!fld) break;
      chain.unshift(fld.name);
      curParent = fld.parentId;
      guard += 1;
    }
    chain.push(activeFile.name);
    return chain;
  }, [activeFile, project.folders]);

  const handleEditorChange = useCallback(
    (nextVal: string) => {
      if (!activeFile) return;
      commitProject((prev) => ({
        ...prev,
        files: prev.files.map((f) =>
          f.id === activeFile.id ? { ...f, content: nextVal, updatedAt: 'Just now' } : f
        ),
      }));
    },
    [activeFile, commitProject]
  );

  const handleEditorLanguageChange = useCallback(
    (nextLang: string) => {
      lastUsedLanguageRef.current = nextLang;
      if (!activeFile) return;
      commitProject((prev) => ({
        ...prev,
        files: prev.files.map((f) =>
          f.id === activeFile.id ? { ...f, language: nextLang, updatedAt: 'Just now' } : f
        ),
      }));
    },
    [activeFile, commitProject]
  );

  const activeContent = activeFile ? activeFile.content : '';
  const activeLanguage = activeFile ? activeFile.language : 'python';
  const activeTheme = getLanguageTheme(activeLanguage);
  const activeLineCount = Math.max(1, (activeContent || '').split('\n').length);

  // Recursive explorer renderer (supports search filter, folders, inline rename, context menu, and drag reordering)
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

    return (
      <>
        {childFolders.map((folder) => {
          const isCollapsed = searchLower ? false : Boolean(collapsedFolders[folder.id]);
          const isSelectedFld = selectedFolderId === folder.id;
          const isRenaming =
            renamingItem?.kind === 'folder' && renamingItem.id === folder.id;
          const isDropBefore =
            dropTarget?.kind === 'folder' && dropTarget.id === folder.id && dropTarget.pos === 'before';
          const isDropInside =
            (dropTarget?.kind === 'folder' && dropTarget.id === folder.id && dropTarget.pos === 'inside') ||
            externalFileDropOver === folder.id;
          const isDropAfter =
            dropTarget?.kind === 'folder' && dropTarget.id === folder.id && dropTarget.pos === 'after';

          return (
            <div key={folder.id} className="relative">
              {isDropBefore && (
                <div
                  className="h-0.5 rounded-full mx-1 mb-0.5 pointer-events-none"
                  style={{ backgroundColor: activePalette.primary }}
                />
              )}
              <div
                draggable={!isRenaming}
                onDragStart={(e) => {
                  e.stopPropagation();
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('application/x-aether-ide-item', JSON.stringify({ kind: 'folder', id: folder.id }));
                  setDragItem({ kind: 'folder', id: folder.id });
                }}
                onDragEnd={() => {
                  setDragItem(null);
                  setDropTarget(null);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.dataTransfer.types.includes('Files')) {
                    setExternalFileDropOver(folder.id);
                    return;
                  }
                  if (!dragItem || (dragItem.kind === 'folder' && dragItem.id === folder.id)) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
                  const pos: 'before' | 'inside' | 'after' =
                    relY < 0.25 ? 'before' : relY > 0.75 ? 'after' : 'inside';
                  setDropTarget({ kind: 'folder', id: folder.id, pos });
                }}
                onDragLeave={(e) => {
                  e.stopPropagation();
                  if (externalFileDropOver === folder.id) {
                    setExternalFileDropOver(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    setExternalFileDropOver(null);
                    void handleImportExternalFiles(e.dataTransfer.files, folder.id);
                    return;
                  }
                  if (dragItem && dropTarget) {
                    handleApplyInternalDrop(dragItem, dropTarget);
                  } else if (dragItem) {
                    handleApplyInternalDrop(dragItem, { kind: 'folder', id: folder.id, pos: 'inside' });
                  }
                  setDragItem(null);
                  setDropTarget(null);
                }}
                onClick={() => {
                  setSelectedFolderId(folder.id);
                  setCollapsedFolders((prev) => ({
                    ...prev,
                    [folder.id]: !prev[folder.id],
                  }));
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelectedFolderId(folder.id);
                  setContextMenu({ kind: 'folder', id: folder.id, x: e.clientX, y: e.clientY });
                }}
                style={{
                  paddingLeft: `${depth * 12 + 8}px`,
                  borderColor:
                    isDropInside ||
                    (contextMenu?.kind === 'folder' && contextMenu.id === folder.id)
                      ? activePalette.primary
                      : undefined,
                  backgroundColor: isDropInside
                    ? `${activePalette.primary}22`
                    : contextMenu?.kind === 'folder' && contextMenu.id === folder.id
                    ? `${activePalette.primary}18`
                    : isSelectedFld
                    ? darkMode
                      ? 'rgba(255,255,255,0.06)'
                      : 'rgba(15,23,42,0.05)'
                    : undefined,
                }}
                className={`group flex items-center gap-1.5 pr-2 py-1.5 rounded-xl border border-transparent text-xs font-medium cursor-pointer transition-all select-none ${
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
              {isDropAfter && (
                <div
                  className="h-0.5 rounded-full mx-1 mt-0.5 pointer-events-none"
                  style={{ backgroundColor: activePalette.primary }}
                />
              )}

              {!isCollapsed && (
                <div className="mt-0.5 space-y-0.5">
                  {renderTreeNodes(folder.id, depth + 1)}
                </div>
              )}
            </div>
          );
        })}

        {childFiles.map((file) => {
          const t = getLanguageTheme(file.language);
          const isSelected = activeFileId === file.id;
          const isRenaming = renamingItem?.kind === 'file' && renamingItem.id === file.id;
          const isDropBefore =
            dropTarget?.kind === 'file' && dropTarget.id === file.id && dropTarget.pos === 'before';
          const isDropAfter =
            dropTarget?.kind === 'file' && dropTarget.id === file.id && dropTarget.pos === 'after';

          return (
            <div key={file.id} className="relative">
              {isDropBefore && (
                <div
                  className="h-0.5 rounded-full mx-1 mb-0.5 pointer-events-none"
                  style={{ backgroundColor: activePalette.primary }}
                />
              )}
              <div
                draggable={!isRenaming}
                onDragStart={(e) => {
                  e.stopPropagation();
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('application/x-aether-ide-item', JSON.stringify({ kind: 'file', id: file.id }));
                  setDragItem({ kind: 'file', id: file.id });
                }}
                onDragEnd={() => {
                  setDragItem(null);
                  setDropTarget(null);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.dataTransfer.types.includes('Files')) {
                    setExternalFileDropOver(file.folderId || '__root__');
                    return;
                  }
                  if (!dragItem || (dragItem.kind === 'file' && dragItem.id === file.id)) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
                  setDropTarget({
                    kind: 'file',
                    id: file.id,
                    pos: relY < 0.5 ? 'before' : 'after',
                  });
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    setExternalFileDropOver(null);
                    void handleImportExternalFiles(e.dataTransfer.files, file.folderId || null);
                    return;
                  }
                  if (dragItem && dropTarget) {
                    handleApplyInternalDrop(dragItem, dropTarget);
                  }
                  setDragItem(null);
                  setDropTarget(null);
                }}
                onClick={() => {
                  setSelectedFolderId(file.folderId || null);
                  handleSelectFile(file.id);
                }}
                onDoubleClick={() => {
                  startRename({ kind: 'file', id: file.id, value: file.name, isNew: false });
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleSelectFile(file.id);
                  setContextMenu({ kind: 'file', id: file.id, x: e.clientX, y: e.clientY });
                }}
                style={{
                  paddingLeft: `${depth * 12 + 12}px`,
                  backgroundColor:
                    contextMenu?.kind === 'file' && contextMenu.id === file.id
                      ? `${activePalette.primary}24`
                      : isSelected
                      ? `${activePalette.primary}1a`
                      : undefined,
                  borderColor:
                    contextMenu?.kind === 'file' && contextMenu.id === file.id
                      ? activePalette.primary
                      : isSelected
                      ? `${activePalette.primary}45`
                      : 'transparent',
                }}
                className={`group flex items-center gap-2 pr-2 py-1.5 rounded-xl border text-xs cursor-pointer transition-all select-none ${
                  isSelected
                    ? darkMode
                      ? 'text-white font-semibold'
                      : 'text-slate-950 font-semibold shadow-xs'
                    : darkMode
                    ? 'hover:bg-white/[0.06] text-slate-300'
                    : 'hover:bg-slate-900/[0.05] text-slate-700'
                }`}
                title={`${file.name} (${t.name}) — Drag to rearrange, right-click for options`}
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
              {isDropAfter && (
                <div
                  className="h-0.5 rounded-full mx-1 mt-0.5 pointer-events-none"
                  style={{ backgroundColor: activePalette.primary }}
                />
              )}
            </div>
          );
        })}
      </>
    );
  };

  const contextMenuElement =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {contextMenu && (
              <motion.div
                key={`${contextMenu.kind}-${contextMenu.id}-${contextMenu.x}-${contextMenu.y}`}
                initial={{ opacity: 0, scale: 0.9, y: -6, filter: 'blur(6px)' }}
                animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, scale: 0.92, y: -4, filter: 'blur(4px)' }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                onPointerDown={(e) => e.stopPropagation()}
                onContextMenu={(e) => e.preventDefault()}
                style={{
                  left: Math.min(
                    typeof window !== 'undefined' ? window.innerWidth - 210 : contextMenu.x,
                    Math.max(8, contextMenu.x)
                  ),
                  top: Math.min(
                    typeof window !== 'undefined' ? window.innerHeight - 260 : contextMenu.y,
                    Math.max(8, contextMenu.y)
                  ),
                  transformOrigin: 'top left',
                  backdropFilter: 'blur(22px) saturate(1.5)',
                  WebkitBackdropFilter: 'blur(22px) saturate(1.5)',
                  boxShadow: darkMode
                    ? `0 18px 42px -10px rgba(0,0,0,0.75), 0 0 0 1px ${activePalette.primary}22`
                    : `0 16px 36px -10px rgba(15,23,42,0.18), 0 0 0 1px ${activePalette.primary}20`,
                }}
                className={`fixed z-[300] w-48 rounded-2xl border p-1.5 space-y-0.5 ${
                  darkMode
                    ? 'bg-slate-900/86 border-white/18 text-slate-100'
                    : 'bg-white/90 border-slate-200/90 text-slate-800'
                }`}
              >
            {contextMenu.kind === 'file'
              ? (() => {
                  const targetFile = project.files.find((f) => f.id === contextMenu.id);
                  if (!targetFile) return null;
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectFile(targetFile.id);
                          setContextMenu(null);
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                          darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                        }`}
                      >
                        <FileCode2 className="w-3.5 h-3.5 opacity-75" />
                        <span>Open in Tab</span>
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
                        <Download className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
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
                            handleApplyInternalDrop(
                              { kind: 'file', id: targetFile.id },
                              { kind: 'root', id: null, pos: 'inside' }
                            );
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
                            handleApplyInternalDrop(
                              { kind: 'folder', id: targetFolder.id },
                              { kind: 'root', id: null, pos: 'inside' }
                            );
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

  const ideShell = (
    <div
      data-lenis-prevent
      className={`liquid-glass relative flex-1 min-h-0 w-full h-full flex flex-col overflow-hidden ${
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
      {/* Hidden input for click-to-import files if desired */}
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
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              darkMode
                ? 'bg-white/[0.06] border-white/14 text-slate-200 hover:bg-white/[0.12] hover:text-white'
                : 'bg-white/80 border-slate-200/90 text-slate-700 hover:bg-white hover:text-slate-950'
            }`}
            title="Import files from computer (or drag & drop directly onto Explorer)"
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

      {/* Main Workspace: Translucent Activity Rail + Liquid Glass Explorer Drawer + CodeEditor Stage */}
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

        {/* Liquid Glass Left Explorer Drawer (supports external file drop + internal rearrangement) */}
        {sidebarOpen && (
          <aside
            onDragOver={(e) => {
              e.preventDefault();
              if (e.dataTransfer.types.includes('Files')) {
                setExternalFileDropOver('__root__');
              } else if (dragItem) {
                setDropTarget({ kind: 'root', id: null, pos: 'inside' });
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setExternalFileDropOver(null);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                setExternalFileDropOver(null);
                void handleImportExternalFiles(e.dataTransfer.files, selectedFolderId);
                return;
              }
              if (dragItem) {
                handleApplyInternalDrop(dragItem, { kind: 'root', id: null, pos: 'inside' });
              }
              setDragItem(null);
              setDropTarget(null);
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
              onClick={() => setSelectedFolderId(null)}
              className="flex-1 overflow-y-auto no-scrollbar p-2 space-y-0.5 relative"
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
                <span className="text-xs font-bold">
                  Drop files to import
                </span>
              </div>
            )}
          </aside>
        )}

        {/* Main Translucent Editor Viewport */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {/* Frosted Tab Bar */}
          <div
            className={`h-10 shrink-0 flex items-center gap-1 px-2 border-b overflow-x-auto no-scrollbar ${
              darkMode
                ? 'bg-slate-950/30 border-white/10'
                : 'bg-white/45 border-slate-200/80'
            }`}
          >
            {openTabIds.map((tabId) => {
              const f = project.files.find((item) => item.id === tabId);
              if (!f) return null;
              const isSelected = activeFileId === tabId;
              const t = getLanguageTheme(f.language);

              return (
                <div
                  key={tabId}
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleSelectFile(tabId)}
                  className={`h-7 px-2.5 rounded-xl flex items-center gap-1.5 text-xs border transition cursor-pointer shrink-0 select-none ${
                    isSelected
                      ? darkMode
                        ? 'bg-white/12 border-white/20 text-white font-semibold shadow-xs'
                        : 'bg-white border-slate-300 text-slate-950 font-semibold shadow-xs'
                      : darkMode
                      ? 'border-transparent text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
                      : 'border-transparent text-slate-600 hover:bg-white/60'
                  }`}
                  style={
                    isSelected
                      ? { boxShadow: `inset 0 -2px 0 ${activePalette.primary}` }
                      : undefined
                  }
                >
                  <FileCode2
                    className="w-3 h-3 shrink-0"
                    style={{ color: t.dotColor }}
                  />
                  <span className="whitespace-nowrap">{f.name}</span>
                  <button
                    type="button"
                    onClick={(e) => handleCloseTab(e, tabId)}
                    className="p-0.5 rounded-md hover:bg-white/15 opacity-60 hover:opacity-100 cursor-pointer"
                    aria-label={`Close ${f.name}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Breadcrumb Strip */}
          <div
            className={`h-7 px-3.5 flex items-center justify-between gap-2 text-[11px] border-b shrink-0 ${
              darkMode
                ? 'bg-slate-950/20 border-white/8 text-slate-400'
                : 'bg-white/35 border-slate-200/70 text-slate-600'
            }`}
          >
            <div className="truncate flex items-center gap-1.5">
              {activeFile ? (
                activeBreadcrumb.map((seg, i) => (
                  <React.Fragment key={`${seg}-${i}`}>
                    {i > 0 && <span className="opacity-50">›</span>}
                    <span
                      className={
                        i === activeBreadcrumb.length - 1
                          ? 'font-semibold font-mono'
                          : ''
                      }
                      style={
                        i === activeBreadcrumb.length - 1
                          ? { color: activePalette.primary }
                          : undefined
                      }
                    >
                      {seg}
                    </span>
                  </React.Fragment>
                ))
              ) : (
                <span>Select or create a file in Explorer to begin coding</span>
              )}
            </div>
            <div className="text-[11px] font-mono tabular-nums shrink-0 opacity-75">
              {activeFile ? activeTheme.name : 'No active file'}
            </div>
          </div>

          {/* Embedded CodeEditor Stage Inside Liquid Glass Frame */}
          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-3.5">
            {activeFile ? (
              <div
                className={`rounded-2xl border overflow-hidden shadow-lg ${
                  darkMode
                    ? 'bg-slate-950/45 border-white/12'
                    : 'bg-white/70 border-slate-200/90'
                }`}
                style={{ backdropFilter: 'blur(12px)' }}
              >
                <CodeEditor
                  key={activeFile.id}
                  value={activeContent}
                  onChange={handleEditorChange}
                  language={activeLanguage}
                  onLanguageChange={handleEditorLanguageChange}
                  darkMode={darkMode}
                  themeColor={activePalette.primary}
                  minHeight={440}
                  isCompanion={true}
                  placeholder=""
                />
              </div>
            ) : (
              <div
                className={`h-full min-h-[320px] rounded-2xl border border-dashed flex flex-col items-center justify-center gap-3 p-6 text-center ${
                  darkMode
                    ? 'bg-slate-950/25 border-white/14 text-slate-300'
                    : 'bg-white/55 border-slate-300 text-slate-700'
                }`}
              >
                <Code2 className="w-8 h-8 opacity-60" style={{ color: activePalette.primary }} />
                <div className="space-y-1">
                  <p className="text-sm font-semibold">Open IDE Ready</p>
                  <p className="text-xs opacity-75 max-w-sm">
                    Create a new file or folder from Explorer, or drag and drop source files to start editing.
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
            {project.files.length} files · {project.folders.length} folders
          </span>
          <span className="hidden md:inline opacity-75">Ctrl+B Explorer</span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span>Ln {activeLineCount}</span>
          <span>Spaces 4</span>
          <span>{activeTheme.name}</span>
        </div>
      </div>

      {contextMenuElement}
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
