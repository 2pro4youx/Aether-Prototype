import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Folder,
  FolderPlus,
  Search,
  ArrowUpDown,
  FileText,
  BookOpen,
  Layers,
  Star,
  Plus,
  Trash2,
  Check,
  Bot,
  ArrowLeft,
  ArrowRight,
  X,
  AlertTriangle,
  FolderMinus,
  Download,
  Upload,
  Pencil,
  GitBranch,
  ChevronRight,
  ChevronDown,
  Loader2,
  MessageSquare,
  Lock,
  GripVertical,
  ShieldCheck,
  Eye,
  EyeOff,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { getBlurTransitionTimings, useBlurTransitionSpeed } from '../utils/blurTransitionSpeed';
import { LibraryItem, Workspace, ColorPalette } from '../types';
import {
  AetherBackupFileV1,
  BackupSummary,
  WorkspaceExportOptions,
  downloadLibraryAssetAet,
  parseAndValidateImportBytes,
} from '../utils/dataBackup';
import { getLenis } from '../hooks/useSmoothScroll';
import { getReadableAccentTextColor } from '../utils/contrastUtils';

const ASSORTED_FOLDER = 'Assorted Workspaces';
const STARRED_FOLDER = 'Starred';
const FOLDER_SEP = ' / ';

function isReservedFolder(name: string): boolean {
  return name === ASSORTED_FOLDER || name === STARRED_FOLDER;
}

function getFolderLeafName(path: string): string {
  const parts = path.split(FOLDER_SEP);
  return parts[parts.length - 1] || path;
}

function getParentFolderPath(path: string): string {
  const parts = path.split(FOLDER_SEP);
  return parts.length > 1 ? parts.slice(0, -1).join(FOLDER_SEP) : '';
}

function isDescendantFolder(candidate: string, ancestor: string): boolean {
  return candidate.startsWith(`${ancestor}${FOLDER_SEP}`);
}

function isFolderOrDescendant(candidate: string | undefined, target: string): boolean {
  if (!candidate) return false;
  return candidate === target || candidate.startsWith(`${target}${FOLDER_SEP}`);
}

interface LibraryViewProps {
  items: LibraryItem[];
  folders: string[];
  workspaces?: Workspace[];
  onOpenItem: (item: LibraryItem) => void;
  onAddFolder: (name: string, parentFolder?: string) => void;
  onRenameFolder?: (oldFolderPath: string, nextLeafName: string, nextParentPath?: string) => string | null;
  onDeleteFolder?: (folderName: string) => void;
  onReorderFolders?: (newFolders: string[]) => void;
  onReorderItems?: (reorderedItems: LibraryItem[]) => void;
  onToggleStar: (id: string) => void;
  onSelectWorkspace?: (workspaceId: string) => void;
  onAssignWorkspaceToFolder?: (workspaceId: string, folder: string) => void;
  onRemoveWorkspaceFromFolder?: (workspaceId: string) => void;
  onUpdateWorkspace?: (workspaceId: string, updates: Partial<Workspace>) => void;
  onDeleteWorkspacePermanently?: (workspaceId: string) => void;
  onCreateWorkspaceInFolder?: (folder: string) => void;
  onExportWorkspace?: (
    workspaceId: string,
    options?: WorkspaceExportOptions & { passphrase?: string }
  ) =>
    | { filename: string; sizeBytes: number }
    | null
    | Promise<{ filename: string; sizeBytes: number } | null>;
  onExportFolder?: (
    folderName: string,
    options?: { passphrase?: string }
  ) =>
    | { filename: string; sizeBytes: number }
    | null
    | Promise<{ filename: string; sizeBytes: number } | null>;
  onImportLibraryPackage?: (
    backup: AetherBackupFileV1,
    options?: { targetFolder?: string; conflictMode?: 'merge' | 'duplicate' }
  ) => Promise<{ ok: boolean; importedWorkspaces: number; importedFolders: number; error?: string }>;
  folderSignal?: { folder: string; nonce: number } | null;
  activePalette: ColorPalette;
  darkMode: boolean;
  isActive?: boolean;
}

type FolderSortMode = 'custom' | 'name-asc' | 'name-desc' | 'count-desc';
type LibraryDragScope = 'root-folder' | 'branch-folder' | 'item';

// In-memory session snapshot: remembers where the user left the Library while navigating
// within the app, and resets cleanly whenever the website is reloaded or reopened.
interface LibrarySessionState {
  activeFolder: string;
  activeType: string;
  searchFilter: string;
  folderSortMode: FolderSortMode;
  scrollY: number;
  lastHandledSignalNonce: number | null;
}

const librarySessionState: LibrarySessionState = {
  activeFolder: 'all',
  activeType: 'all',
  searchFilter: '',
  folderSortMode: 'custom',
  scrollY: 0,
  lastHandledSignalNonce: null,
};

const ROOT_DROP_SENTINEL = '__ROOT__';

interface ActiveLibraryDrag {
  scope: LibraryDragScope;
  id: string;
  title: string;
  subtitle: string;
  kind: 'folder' | 'branch' | 'workspace' | 'asset';
  workspaceId?: string;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  initialX: number;
  initialY: number;
}

interface ActiveLibraryDropTarget {
  path: string;
  label: string;
  viaHeader: boolean;
}

// Match Workspaces Studio card reordering spring physics & hover settle
const CARD_LAYOUT_SPRING = {
  layout: { type: 'spring' as const, stiffness: 220, damping: 26, mass: 0.9 },
};

const LIBRARY_SORT_OPTIONS: Array<{
  id: FolderSortMode;
  label: string;
  subtitle: string;
}> = [
  { id: 'custom', label: 'Custom Order', subtitle: 'Drag cards freely to arrange' },
  { id: 'name-asc', label: 'A to Z', subtitle: 'Alphabetical ascending' },
  { id: 'name-desc', label: 'Z to A', subtitle: 'Alphabetical descending' },
  { id: 'count-desc', label: 'Most Items', subtitle: 'Largest folders first' },
];

const MODAL_BACKDROP_MOTION = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const },
};

const MODAL_PANEL_MOTION = {
  initial: { opacity: 0, scale: 0.94, y: 14, filter: 'blur(6px)' },
  animate: { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' },
  exit: { opacity: 0, scale: 0.96, y: 8, filter: 'blur(4px)' },
  transition: { type: 'spring' as const, stiffness: 420, damping: 32, mass: 0.72 },
};

export const LibraryView: React.FC<LibraryViewProps> = React.memo(({
  items,
  folders,
  workspaces = [],
  onOpenItem,
  onAddFolder,
  onRenameFolder,
  onDeleteFolder,
  onReorderFolders,
  onReorderItems,
  onToggleStar,
  onSelectWorkspace,
  onAssignWorkspaceToFolder,
  onRemoveWorkspaceFromFolder,
  onUpdateWorkspace,
  onDeleteWorkspacePermanently,
  onCreateWorkspaceInFolder,
  onExportWorkspace,
  onExportFolder,
  onImportLibraryPackage,
  folderSignal,
  activePalette,
  darkMode,
  isActive = true,
}) => {
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const [activeFolder, setActiveFolder] = useState<string>(() => librarySessionState.activeFolder);
  const [activeType, setActiveType] = useState<string>(() => librarySessionState.activeType);
  const [searchFilter, setSearchFilter] = useState(() => librarySessionState.searchFilter);

  // Create Folder / Branch Folder Modal
  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderParent, setNewFolderParent] = useState<string>('');

  // Edit Folder Modal (Rename + Re-parent / Branch)
  const [editingFolderPath, setEditingFolderPath] = useState<string | null>(null);
  const [editFolderLeaf, setEditFolderLeaf] = useState('');
  const [editFolderParent, setEditFolderParent] = useState<string>('');
  const [editFolderError, setEditFolderError] = useState<string | null>(null);

  const [showAddWorkspaceModal, setShowAddWorkspaceModal] = useState(false);
  const [folderSortMode, setFolderSortMode] = useState<FolderSortMode>(() => librarySessionState.folderSortMode);
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
  const sortTriggerRef = useRef<HTMLButtonElement | null>(null);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const [sortMenuPos, setSortMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const [blurTransitionSpeed] = useBlurTransitionSpeed();
  const blurTimings = useMemo(
    () => getBlurTransitionTimings(blurTransitionSpeed),
    [blurTransitionSpeed]
  );
  const blurTimingsRef = useRef(blurTimings);
  blurTimingsRef.current = blurTimings;

  const [folderBlurPhase, setFolderBlurPhase] = useState<'idle' | 'out' | 'hold' | 'in'>('idle');
  const folderBlurPhaseRef = useRef<'idle' | 'out' | 'hold' | 'in'>('idle');
  folderBlurPhaseRef.current = folderBlurPhase;
  const folderBlurTimersRef = useRef<{
    outTimer: number | null;
    inTimer: number | null;
    raf1: number | null;
    raf2: number | null;
  }>({ outTimer: null, inTimer: null, raf1: null, raf2: null });

  const clearFolderBlurTimers = useCallback(() => {
    const timers = folderBlurTimersRef.current;
    if (timers.outTimer !== null) {
      window.clearTimeout(timers.outTimer);
      timers.outTimer = null;
    }
    if (timers.inTimer !== null) {
      window.clearTimeout(timers.inTimer);
      timers.inTimer = null;
    }
    if (timers.raf1 !== null) {
      window.cancelAnimationFrame(timers.raf1);
      timers.raf1 = null;
    }
    if (timers.raf2 !== null) {
      window.cancelAnimationFrame(timers.raf2);
      timers.raf2 = null;
    }
  }, []);

  useEffect(() => {
    return () => clearFolderBlurTimers();
  }, [clearFolderBlurTimers]);

  const scheduleFolderBlurCommit = useCallback(
    (commit: () => void) => {
      clearFolderBlurTimers();
      const timings = blurTimingsRef.current;
      const alreadyHidden =
        folderBlurPhaseRef.current === 'out' || folderBlurPhaseRef.current === 'hold';
      if (!alreadyHidden) {
        setFolderBlurPhase('out');
      }
      folderBlurTimersRef.current.outTimer = window.setTimeout(
        () => {
          folderBlurTimersRef.current.outTimer = null;
          setFolderBlurPhase('hold');
          commit();
          folderBlurTimersRef.current.raf1 = window.requestAnimationFrame(() => {
            folderBlurTimersRef.current.raf1 = null;
            folderBlurTimersRef.current.raf2 = window.requestAnimationFrame(() => {
              folderBlurTimersRef.current.raf2 = null;
              setFolderBlurPhase('in');
              folderBlurTimersRef.current.inTimer = window.setTimeout(() => {
                folderBlurTimersRef.current.inTimer = null;
                setFolderBlurPhase('idle');
              }, blurTimingsRef.current.inCleanupMs);
            });
          });
        },
        alreadyHidden ? timings.alreadyHiddenDelayMs : timings.outDelayMs
      );
    },
    [clearFolderBlurTimers]
  );

  // Position and dismiss the custom liquid-glass Sort dropdown cleanly
  useEffect(() => {
    if (!isSortMenuOpen) return;

    const updatePosition = () => {
      const btn = sortTriggerRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const menuW = 224;
      const menuH = 228;
      let left = rect.right - menuW;
      left = Math.max(10, Math.min(window.innerWidth - menuW - 10, left));
      let top = rect.bottom + 8;
      if (top + menuH > window.innerHeight - 10) {
        top = Math.max(10, rect.top - menuH - 8);
      }
      setSortMenuPos({ top, left, width: menuW });
    };

    updatePosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (sortTriggerRef.current?.contains(target) || sortMenuRef.current?.contains(target)) {
        return;
      }
      setIsSortMenuOpen(false);
    };

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsSortMenuOpen(false);
    };

    window.addEventListener('resize', updatePosition, { passive: true });
    window.addEventListener('scroll', updatePosition, { passive: true, capture: true });
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isSortMenuOpen]);

  // Smooth 2D pointer-driven drag-to-rearrange state (folders, branch folders & workspace/asset cards)
  const [activeDrag, setActiveDrag] = useState<ActiveLibraryDrag | null>(null);
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const [dropTargetFolder, setDropTargetFolder] = useState<ActiveLibraryDropTarget | null>(null);
  // Delay Framer Motion layout projection until after mount/window blur-in settles,
  // and keep drag layout active briefly after drop so cards glide smoothly without ever jumping on tab switch
  const [isLayoutProjectionReady, setIsLayoutProjectionReady] = useState(false);
  const [isPostDragSettling, setIsPostDragSettling] = useState(false);
  const postDragSettleTimerRef = useRef<number | null>(null);
  const activeDragRef = useRef<ActiveLibraryDrag | null>(null);
  const dragOrderRef = useRef<string[] | null>(null);
  const dropTargetFolderRef = useRef<ActiveLibraryDropTarget | null>(null);
  const floatingDragCardRef = useRef<HTMLDivElement | null>(null);
  const justDraggedRef = useRef(false);
  const justDraggedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const readyTimer = window.setTimeout(() => {
      setIsLayoutProjectionReady(true);
    }, Math.max(420, blurTimingsRef.current.inCleanupMs + 120));
    return () => {
      window.clearTimeout(readyTimer);
      if (postDragSettleTimerRef.current !== null) {
        window.clearTimeout(postDragSettleTimerRef.current);
        postDragSettleTimerRef.current = null;
      }
    };
  }, []);
  const lastSwapTimeRef = useRef(0);
  const pendingDragRef = useRef<{
    scope: LibraryDragScope;
    id: string;
    title: string;
    subtitle: string;
    kind: 'folder' | 'branch' | 'workspace' | 'asset';
    workspaceId?: string;
    startX: number;
    startY: number;
    rect: DOMRect;
    initialOrder: string[];
  } | null>(null);

  // Import Exported Folder / Workspace Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFileName, setImportFileName] = useState<string>('');
  const [parsedImport, setParsedImport] = useState<{
    backup: AetherBackupFileV1;
    summary: BackupSummary;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);
  const [isImportingFile, setIsImportingFile] = useState(false);
  const [isImportDragOver, setIsImportDragOver] = useState(false);
  const [importIntoCurrentFolder, setImportIntoCurrentFolder] = useState(false);
  const [importConflictMode, setImportConflictMode] = useState<'merge' | 'duplicate'>('merge');
  const [lockedImportBytes, setLockedImportBytes] = useState<{
    filename: string;
    bytes: Uint8Array;
  } | null>(null);
  const [importPassphrase, setImportPassphrase] = useState('');
  const [showImportPassphrase, setShowImportPassphrase] = useState(false);
  const [isDecryptingImport, setIsDecryptingImport] = useState(false);
  const importFileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Visual export feedback badge (stores exported key for 1.6s)
  const [exportedKey, setExportedKey] = useState<string | null>(null);

  // Selective Workspace Export Modal
  const [workspaceExportTarget, setWorkspaceExportTarget] = useState<{
    workspace: Workspace;
    itemId: string;
  } | null>(null);
  const [workspaceExportPassphrase, setWorkspaceExportPassphrase] = useState('');
  const [showWorkspaceExportPassphrase, setShowWorkspaceExportPassphrase] = useState(false);
  const [exportOptions, setExportOptions] = useState<WorkspaceExportOptions>({
    includeGeminiChats: true,
    includeNotebookChats: true,
    includeNotebookSources: true,
    includeAetherNotes: true,
  });
  const [exportCompleteInfo, setExportCompleteInfo] = useState<string | null>(null);

  // Edit & Deletion Modals
  const [workspaceToEdit, setWorkspaceToEdit] = useState<Workspace | null>(null);
  const [editWorkspaceTitle, setEditWorkspaceTitle] = useState('');
  const [editWorkspaceDescription, setEditWorkspaceDescription] = useState('');
  const [folderToDelete, setFolderToDelete] = useState<string | null>(null);
  const [workspaceToDelete, setWorkspaceToDelete] = useState<Workspace | null>(null);

  // Normalize all custom folders including any implied ancestor paths from branch paths
  const normalizedCustomFolders = useMemo(() => {
    const set = new Set<string>();
    const addWithAncestors = (raw: string) => {
      const cleaned = raw.trim();
      if (!cleaned || isReservedFolder(cleaned)) return;
      const parts = cleaned.split(FOLDER_SEP).map((s) => s.trim()).filter(Boolean);
      let acc = '';
      for (const seg of parts) {
        acc = acc ? `${acc}${FOLDER_SEP}${seg}` : seg;
        if (!isReservedFolder(acc)) {
          set.add(acc);
        }
      }
    };
    folders.forEach(addWithAncestors);
    workspaces.forEach((w) => {
      if (w.folder) addWithAncestors(w.folder);
    });
    // Preserve exact user-defined custom folder order (sorted dynamically when a sort mode other than 'custom' is active)
    return Array.from(set);
  }, [folders, workspaces]);

  // Keep in-memory Library session state synchronized during this website session
  useEffect(() => {
    librarySessionState.activeFolder = activeFolder;
    librarySessionState.activeType = activeType;
    librarySessionState.searchFilter = searchFilter;
    librarySessionState.folderSortMode = folderSortMode;
  }, [activeFolder, activeType, searchFilter, folderSortMode]);

  // If the remembered folder was deleted while away, fall back to its nearest surviving parent or 'all'
  useEffect(() => {
    if (
      activeFolder === 'all' ||
      activeFolder === ASSORTED_FOLDER ||
      activeFolder === STARRED_FOLDER ||
      normalizedCustomFolders.includes(activeFolder)
    ) {
      return;
    }
    let candidate = getParentFolderPath(activeFolder);
    while (candidate && !normalizedCustomFolders.includes(candidate)) {
      candidate = getParentFolderPath(candidate);
    }
    const fallback = candidate || 'all';
    setActiveFolder(fallback);
    librarySessionState.activeFolder = fallback;
  }, [activeFolder, normalizedCustomFolders]);

  // Restore & track Library scroll position while Library tab is active
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isActive) {
      setIsSortMenuOpen(false);
      setActiveDrag(null);
      setDragOrder(null);
      activeDragRef.current = null;
      dragOrderRef.current = null;
      pendingDragRef.current = null;
      return;
    }

    const hasFreshSignal =
      Boolean(folderSignal) && folderSignal!.nonce !== librarySessionState.lastHandledSignalNonce;
    const savedScrollY = hasFreshSignal ? 0 : librarySessionState.scrollY;
    let userScrolled = false;
    const markUserScrolled = () => {
      userScrolled = true;
    };

    const applySavedScroll = () => {
      if (userScrolled || !isActiveRef.current) return;
      const lenis = getLenis();
      if (lenis) {
        lenis.resize();
        const clamped = Math.max(0, Math.min(savedScrollY, Math.max(0, lenis.limit)));
        lenis.scrollTo(clamped, { immediate: true, force: true });
      }
      window.scrollTo({ top: savedScrollY, behavior: 'auto' });
    };

    window.addEventListener('wheel', markUserScrolled, { passive: true, once: true });
    window.addEventListener('touchstart', markUserScrolled, { passive: true, once: true });

    let raf1: number | null = null;
    let raf2: number | null = null;
    if (savedScrollY > 0) {
      applySavedScroll();
      raf1 = window.requestAnimationFrame(() => {
        applySavedScroll();
        raf2 = window.requestAnimationFrame(() => {
          applySavedScroll();
        });
      });
    } else {
      librarySessionState.scrollY = 0;
      const lenis = getLenis();
      if (lenis) {
        lenis.scrollTo(0, { immediate: true, force: true });
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    }

    const recordScroll = () => {
      if (!isActiveRef.current) return;
      const lenis = getLenis();
      const y =
        lenis && typeof lenis.actualScroll === 'number'
          ? lenis.actualScroll
          : window.scrollY || document.documentElement.scrollTop || 0;
      librarySessionState.scrollY = Math.max(0, Math.round(y));
    };

    window.addEventListener('scroll', recordScroll, { passive: true });
    return () => {
      if (raf1 !== null) window.cancelAnimationFrame(raf1);
      if (raf2 !== null) window.cancelAnimationFrame(raf2);
      window.removeEventListener('scroll', recordScroll);
      window.removeEventListener('wheel', markUserScrolled);
      window.removeEventListener('touchstart', markUserScrolled);
    };
  }, [isActive]);

  useEffect(() => {
    if (!folderSignal) return;
    if (folderSignal.nonce === librarySessionState.lastHandledSignalNonce) return;
    librarySessionState.lastHandledSignalNonce = folderSignal.nonce;
    const target = folderSignal.folder;
    const resolved =
      target === 'all' ||
      target === ASSORTED_FOLDER ||
      target === STARRED_FOLDER ||
      normalizedCustomFolders.includes(target)
        ? target
        : 'all';
    librarySessionState.activeFolder = resolved;
    librarySessionState.activeType = 'all';
    librarySessionState.searchFilter = '';
    librarySessionState.scrollY = 0;
    scheduleFolderBlurCommit(() => {
      setActiveFolder(resolved);
      setActiveType('all');
      setSearchFilter('');
    });
  }, [folderSignal, normalizedCustomFolders, scheduleFolderBlurCommit]);

  // Combine standard library items and workspace items with accurate synced starred state
  const allDisplayItems: LibraryItem[] = useMemo(() => {
    const wsById = new Map(workspaces.map((w) => [w.id, w]));
    const list: LibraryItem[] = items.map((it) => {
      const linkedWs = it.workspaceId ? wsById.get(it.workspaceId) : undefined;
      if (linkedWs) {
        return {
          ...it,
          title: linkedWs.name,
          folder: linkedWs.folder || ASSORTED_FOLDER,
          updatedAt: linkedWs.updatedAt,
          description:
            linkedWs.description ||
            it.description ||
            'Synchronized Aether Studio, Aether-Note & Gemini research suite.',
          star: Boolean(linkedWs.starred),
        };
      }
      return it;
    });

    workspaces.forEach((ws) => {
      const alreadyExists = list.some((i) => i.id === `item-ws-${ws.id}` || i.workspaceId === ws.id);
      if (!alreadyExists) {
        list.push({
          id: `item-ws-${ws.id}`,
          title: ws.name,
          type: 'workspace',
          folder: ws.folder || ASSORTED_FOLDER,
          updatedAt: ws.updatedAt,
          tags: ['Workspace', 'Aether Studio', 'Aether-Note', 'Gemini'],
          description: ws.description || 'Synchronized Aether Studio, Aether-Note & Gemini research suite.',
          star: Boolean(ws.starred),
          workspaceId: ws.id,
        });
      }
    });
    return list;
  }, [items, workspaces]);

  const triggerExportFeedback = (key: string) => {
    setExportedKey(key);
    window.setTimeout(() => {
      setExportedKey((curr) => (curr === key ? null : curr));
    }, 1600);
  };

  const handleExportFolderClick = async (e: React.MouseEvent, folderName: string) => {
    e.stopPropagation();
    if (!onExportFolder) return;
    const res = await onExportFolder(folderName);
    if (res) triggerExportFeedback(`folder:${folderName}`);
  };

  const handleExportItemClick = async (e: React.MouseEvent, item: LibraryItem) => {
    e.stopPropagation();
    if (item.type === 'workspace' && item.workspaceId && onExportWorkspace) {
      const targetWs = workspaces.find((w) => w.id === item.workspaceId);
      if (targetWs) {
        setExportCompleteInfo(null);
        setWorkspaceExportPassphrase('');
        setShowWorkspaceExportPassphrase(false);
        setExportOptions({
          includeGeminiChats: true,
          includeNotebookChats: true,
          includeNotebookSources: true,
          includeAetherNotes: true,
        });
        setWorkspaceExportTarget({ workspace: targetWs, itemId: item.id });
        return;
      }
      const res = await onExportWorkspace(item.workspaceId);
      if (res) triggerExportFeedback(`item:${item.id}`);
      return;
    }
    // Fallback for standalone non-workspace library items — encrypted as .aet
    await downloadLibraryAssetAet(item);
    triggerExportFeedback(`item:${item.id}`);
  };

  const handleConfirmWorkspaceExport = async () => {
    if (!workspaceExportTarget || !onExportWorkspace) return;
    const anySelected =
      exportOptions.includeGeminiChats ||
      exportOptions.includeNotebookChats ||
      exportOptions.includeNotebookSources ||
      exportOptions.includeAetherNotes;
    if (!anySelected) return;

    const trimmedPass = workspaceExportPassphrase.trim();
    const res = await onExportWorkspace(workspaceExportTarget.workspace.id, {
      ...exportOptions,
      ...(trimmedPass ? { passphrase: trimmedPass } : {}),
    });
    if (res) {
      triggerExportFeedback(`item:${workspaceExportTarget.itemId}`);
      setExportCompleteInfo(res.filename);
      window.setTimeout(() => {
        setWorkspaceExportTarget(null);
        setExportCompleteInfo(null);
        setWorkspaceExportPassphrase('');
      }, 650);
    }
  };

  const resetImportModalState = () => {
    setImportFileName('');
    setParsedImport(null);
    setImportError(null);
    setImportSuccessMsg(null);
    setIsImportingFile(false);
    setIsImportDragOver(false);
    setImportIntoCurrentFolder(false);
    setImportConflictMode('merge');
    setLockedImportBytes(null);
    setImportPassphrase('');
    setShowImportPassphrase(false);
    setIsDecryptingImport(false);
  };

  const openImportModal = () => {
    resetImportModalState();
    setShowImportModal(true);
  };

  // Escape-key dismissal for Library popup modals
  useEffect(() => {
    const anyModalOpen =
      showNewFolderModal ||
      Boolean(editingFolderPath) ||
      Boolean(workspaceToEdit) ||
      showAddWorkspaceModal ||
      Boolean(folderToDelete) ||
      Boolean(workspaceToDelete) ||
      showImportModal ||
      Boolean(workspaceExportTarget);
    if (!anyModalOpen) return;

    const handleModalEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (workspaceToDelete) {
        setWorkspaceToDelete(null);
      } else if (workspaceToEdit) {
        setWorkspaceToEdit(null);
      } else if (folderToDelete) {
        setFolderToDelete(null);
      } else if (workspaceExportTarget) {
        setWorkspaceExportTarget(null);
        setExportCompleteInfo(null);
      } else if (showImportModal) {
        if (!isImportingFile) {
          setShowImportModal(false);
          resetImportModalState();
        }
      } else if (editingFolderPath) {
        setEditingFolderPath(null);
      } else if (showAddWorkspaceModal) {
        setShowAddWorkspaceModal(false);
      } else if (showNewFolderModal) {
        setShowNewFolderModal(false);
      }
    };
    window.addEventListener('keydown', handleModalEsc);
    return () => window.removeEventListener('keydown', handleModalEsc);
  }, [
    showNewFolderModal,
    editingFolderPath,
    workspaceToEdit,
    showAddWorkspaceModal,
    folderToDelete,
    workspaceToDelete,
    showImportModal,
    isImportingFile,
    workspaceExportTarget,
  ]);

  const handleReadImportFile = async (file: File) => {
    setImportError(null);
    setImportSuccessMsg(null);
    setParsedImport(null);
    setLockedImportBytes(null);
    setImportPassphrase('');
    setShowImportPassphrase(false);
    setImportFileName(file.name);
    const lowerName = file.name.toLowerCase();
    if (
      !lowerName.endsWith('.aet') &&
      !lowerName.endsWith('.json') &&
      file.type &&
      !file.type.includes('json') &&
      !file.type.includes('aether')
    ) {
      setImportError('Please select a valid Aether .aet (or legacy .json) export file.');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const validated = await parseAndValidateImportBytes(bytes);
      if (!validated.ok) {
        if (validated.needsPassphrase) {
          setLockedImportBytes({ filename: file.name, bytes });
          return;
        }
        setImportError(validated.error || 'This file is not a valid Aether folder or workspace export.');
        return;
      }
      if (
        validated.backup.data.workspaces.length === 0 &&
        validated.backup.data.folders.length === 0 &&
        validated.backup.data.libraryItems.length === 0
      ) {
        setImportError('This export file does not contain any folders, workspaces, or assets to import.');
        return;
      }
      setParsedImport({ backup: validated.backup, summary: validated.summary });
    } catch {
      setImportError('Failed to read the selected file. Please try again.');
    }
  };

  const handleUnlockLibraryImport = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!lockedImportBytes || isDecryptingImport) return;
    const trimmed = importPassphrase.trim();
    if (!trimmed) {
      setImportError('Enter the archive passphrase to decrypt.');
      return;
    }
    setIsDecryptingImport(true);
    setImportError(null);
    try {
      const validated = await parseAndValidateImportBytes(lockedImportBytes.bytes, trimmed);
      if (!validated.ok) {
        setImportError(validated.error);
        return;
      }
      if (
        validated.backup.data.workspaces.length === 0 &&
        validated.backup.data.folders.length === 0 &&
        validated.backup.data.libraryItems.length === 0
      ) {
        setImportError('This export file does not contain any folders, workspaces, or assets to import.');
        return;
      }
      setParsedImport({ backup: validated.backup, summary: validated.summary });
      setLockedImportBytes(null);
      setImportPassphrase('');
    } finally {
      setIsDecryptingImport(false);
    }
  };

  const handleConfirmLibraryImport = async () => {
    if (!parsedImport || !onImportLibraryPackage || isImportingFile) return;
    setIsImportingFile(true);
    setImportError(null);
    try {
      const targetFolder =
        importIntoCurrentFolder && activeFolder !== 'all' && !isReservedFolder(activeFolder)
          ? activeFolder
          : undefined;
      const result = await onImportLibraryPackage(parsedImport.backup, {
        targetFolder,
        conflictMode: importConflictMode,
      });
      if (!result.ok) {
        setImportError(result.error || 'Import failed.');
      } else {
        setImportSuccessMsg(
          `Imported ${result.importedWorkspaces} workspace${result.importedWorkspaces === 1 ? '' : 's'}${
            result.importedFolders > 0
              ? ` across ${result.importedFolders} folder${result.importedFolders === 1 ? '' : 's'}`
              : ''
          } into your Library.`
        );
        window.setTimeout(() => {
          setShowImportModal(false);
          resetImportModalState();
        }, 1200);
      }
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Unable to import file.');
    } finally {
      setIsImportingFile(false);
    }
  };

  const importedConflictCount = useMemo(() => {
    if (!parsedImport) return 0;
    const existingIds = new Set(workspaces.map((w) => w.id));
    return parsedImport.backup.data.workspaces.filter((w) => existingIds.has(w.id)).length;
  }, [parsedImport, workspaces]);

  // Trigger smooth blur-out -> hold -> blur-in animation when switching folders or sorting
  const handleSelectFolder = useCallback(
    (folderName: string, resetType = false) => {
      if (folderName === activeFolder && !resetType) return;
      scheduleFolderBlurCommit(() => {
        if (resetType) setActiveType('all');
        setActiveFolder(folderName);
      });
    },
    [activeFolder, scheduleFolderBlurCommit]
  );

  const handleSortChange = useCallback(
    (mode: FolderSortMode) => {
      if (mode === folderSortMode) return;
      scheduleFolderBlurCommit(() => {
        setFolderSortMode(mode);
      });
    },
    [folderSortMode, scheduleFolderBlurCommit]
  );

  const handleSelectTypeFilter = useCallback(
    (typeId: string) => {
      if (typeId === activeType) return;
      scheduleFolderBlurCommit(() => {
        setActiveType(typeId);
      });
    },
    [activeType, scheduleFolderBlurCommit]
  );

  const sortFolderList = (list: string[]): string[] => {
    const copy = [...list];
    if (folderSortMode === 'name-asc') {
      copy.sort((a, b) => getFolderLeafName(a).localeCompare(getFolderLeafName(b)));
    } else if (folderSortMode === 'name-desc') {
      copy.sort((a, b) => getFolderLeafName(b).localeCompare(getFolderLeafName(a)));
    } else if (folderSortMode === 'count-desc') {
      copy.sort((a, b) => {
        const countA = allDisplayItems.filter((i) => isFolderOrDescendant(i.folder, a)).length;
        const countB = allDisplayItems.filter((i) => isFolderOrDescendant(i.folder, b)).length;
        return countB - countA;
      });
    }
    return copy;
  };

  // Root-level folders: pin 'Assorted Workspaces' and 'Starred', followed by top-level custom folders
  const rootFolders = useMemo(() => {
    const topLevelCustom = normalizedCustomFolders.filter((f) => !f.includes(FOLDER_SEP));
    const q = searchFilter.trim().toLowerCase();
    const sorted = sortFolderList(topLevelCustom);
    const allRoot = [ASSORTED_FOLDER, STARRED_FOLDER, ...sorted];
    if (!q) return allRoot;
    return allRoot.filter((folderName) => {
      if (folderName.toLowerCase().includes(q)) return true;
      if (folderName === STARRED_FOLDER) {
        return allDisplayItems.some((i) => i.star && i.title.toLowerCase().includes(q));
      }
      return (
        normalizedCustomFolders.some(
          (sub) => isDescendantFolder(sub, folderName) && sub.toLowerCase().includes(q)
        ) ||
        allDisplayItems.some(
          (i) => isFolderOrDescendant(i.folder, folderName) && i.title.toLowerCase().includes(q)
        )
      );
    });
  }, [normalizedCustomFolders, folderSortMode, allDisplayItems, searchFilter]);

  // Direct branch subfolders inside the currently active folder
  const directChildFolders = useMemo(() => {
    if (activeFolder === 'all' || isReservedFolder(activeFolder)) return [];
    const prefix = `${activeFolder}${FOLDER_SEP}`;
    const children = normalizedCustomFolders.filter((f) => {
      if (!f.startsWith(prefix)) return false;
      const remainder = f.slice(prefix.length);
      return !remainder.includes(FOLDER_SEP);
    });
    const q = searchFilter.trim().toLowerCase();
    const filtered = q
      ? children.filter(
          (f) =>
            getFolderLeafName(f).toLowerCase().includes(q) ||
            allDisplayItems.some(
              (i) => isFolderOrDescendant(i.folder, f) && i.title.toLowerCase().includes(q)
            )
        )
      : children;
    return sortFolderList(filtered);
  }, [activeFolder, normalizedCustomFolders, folderSortMode, allDisplayItems, searchFilter]);

  // Items strictly inside activeFolder (or all starred items when inside Starred)
  const filteredItems = useMemo(() => {
    return allDisplayItems.filter((item) => {
      if (activeFolder === STARRED_FOLDER) {
        if (!item.star) return false;
      } else if (activeFolder !== 'all') {
        if (item.folder !== activeFolder) return false;
      }
      if (activeType !== 'all' && item.type !== activeType) return false;
      if (
        searchFilter &&
        !item.title.toLowerCase().includes(searchFilter.toLowerCase()) &&
        !item.tags.some((t) => t.toLowerCase().includes(searchFilter.toLowerCase()))
      ) {
        return false;
      }
      return true;
    });
  }, [allDisplayItems, activeFolder, activeType, searchFilter]);

  // Live visual order arrays: reflect real-time 2D drag swaps smoothly with zero parent churn while dragging
  const displayedRootFolders = useMemo(() => {
    if (activeDrag?.scope !== 'root-folder' || !dragOrder) return rootFolders;
    const pinned = rootFolders.filter((f) => isReservedFolder(f));
    const customSet = new Set(rootFolders.filter((f) => !isReservedFolder(f)));
    const orderedCustom = dragOrder.filter((f) => customSet.has(f));
    const missing = rootFolders.filter((f) => !isReservedFolder(f) && !orderedCustom.includes(f));
    return [...pinned, ...orderedCustom, ...missing];
  }, [rootFolders, activeDrag, dragOrder]);

  const displayedChildFolders = useMemo(() => {
    if (activeDrag?.scope !== 'branch-folder' || !dragOrder) return directChildFolders;
    const visibleSet = new Set(directChildFolders);
    const ordered = dragOrder.filter((f) => visibleSet.has(f));
    const missing = directChildFolders.filter((f) => !ordered.includes(f));
    return [...ordered, ...missing];
  }, [directChildFolders, activeDrag, dragOrder]);

  const displayedItems = useMemo(() => {
    if (activeDrag?.scope !== 'item' || !dragOrder) return filteredItems;
    const byId = new Map(filteredItems.map((it) => [it.id, it]));
    const ordered = dragOrder
      .map((id) => byId.get(id))
      .filter((it): it is LibraryItem => Boolean(it));
    const orderedSet = new Set(ordered.map((it) => it.id));
    const missing = filteredItems.filter((it) => !orderedSet.has(it.id));
    return [...ordered, ...missing];
  }, [filteredItems, activeDrag, dragOrder]);

  // Commit final reordered folders or items cleanly on drop
  const commitReorder = useCallback(
    (scope: LibraryDragScope, finalOrder: string[]) => {
      if (finalOrder.length < 2) return;

      if (scope === 'root-folder' || scope === 'branch-folder') {
        if (!onReorderFolders) return;
        const orderSet = new Set(finalOrder);
        const base = [ASSORTED_FOLDER, ...normalizedCustomFolders];
        let cursor = 0;
        const nextFolders = base.map((entry) =>
          orderSet.has(entry) ? finalOrder[cursor++] : entry
        );
        // Append any missing entries defensively
        finalOrder.forEach((f) => {
          if (!nextFolders.includes(f)) nextFolders.push(f);
        });
        onReorderFolders(nextFolders);
      } else if (scope === 'item') {
        if (!onReorderItems) return;
        const byId = new Map(allDisplayItems.map((it) => [it.id, it]));
        const reorderedSubset = finalOrder
          .map((id) => byId.get(id))
          .filter((it): it is LibraryItem => Boolean(it));
        if (reorderedSubset.length >= 2) {
          onReorderItems(reorderedSubset);
        }
      }
    },
    [onReorderFolders, onReorderItems, normalizedCustomFolders, allDisplayItems]
  );

  // Sync live refs for pointer listeners
  activeDragRef.current = activeDrag;
  dragOrderRef.current = dragOrder;
  dropTargetFolderRef.current = dropTargetFolder;

  const commitReorderRef = useRef(commitReorder);
  commitReorderRef.current = commitReorder;
  const onRenameFolderRef = useRef(onRenameFolder);
  onRenameFolderRef.current = onRenameFolder;
  const onAssignWorkspaceToFolderRef = useRef(onAssignWorkspaceToFolder);
  onAssignWorkspaceToFolderRef.current = onAssignWorkspaceToFolder;
  const onRemoveWorkspaceFromFolderRef = useRef(onRemoveWorkspaceFromFolder);
  onRemoveWorkspaceFromFolderRef.current = onRemoveWorkspaceFromFolder;
  const activeFolderRef = useRef(activeFolder);
  activeFolderRef.current = activeFolder;

  // Global pointer tracking for silky 120fps Workspace-Studio drag-to-rearrange + folder/header nesting
  useEffect(() => {
    const setNextDropTarget = (next: ActiveLibraryDropTarget | null) => {
      const prev = dropTargetFolderRef.current;
      if (
        prev?.path === next?.path &&
        prev?.viaHeader === next?.viaHeader &&
        prev?.label === next?.label
      ) {
        return;
      }
      dropTargetFolderRef.current = next;
      setDropTargetFolder(next);
    };

    const isValidDropTargetForDrag = (
      drag: ActiveLibraryDrag,
      targetPath: string
    ): boolean => {
      if (!targetPath) return false;
      if (drag.scope === 'root-folder' || drag.scope === 'branch-folder') {
        if (!onRenameFolderRef.current) return false;
        const curParent = getParentFolderPath(drag.id);
        if (targetPath === ROOT_DROP_SENTINEL) {
          // Only valid if folder is currently a nested branch (has a non-empty parent)
          return Boolean(curParent);
        }
        if (isReservedFolder(targetPath)) return false;
        if (targetPath === drag.id) return false;
        if (isDescendantFolder(targetPath, drag.id)) return false;
        if (targetPath === curParent) return false;
        return true;
      }
      if (drag.scope === 'item' && drag.workspaceId) {
        const curFolder = activeFolderRef.current;
        if (targetPath === ROOT_DROP_SENTINEL || targetPath === ASSORTED_FOLDER) {
          return (
            Boolean(onRemoveWorkspaceFromFolderRef.current || onAssignWorkspaceToFolderRef.current) &&
            curFolder !== ASSORTED_FOLDER
          );
        }
        if (!onAssignWorkspaceToFolderRef.current) return false;
        return targetPath !== curFolder;
      }
      return false;
    };

    const finishDrag = (shouldCommit: boolean) => {
      const currentDrag = activeDragRef.current;
      const currentOrder = dragOrderRef.current;
      const currentDrop = dropTargetFolderRef.current;
      pendingDragRef.current = null;

      if (currentDrag) {
        if (shouldCommit && currentDrop) {
          if (currentDrag.scope === 'root-folder' || currentDrag.scope === 'branch-folder') {
            const renameFn = onRenameFolderRef.current;
            if (renameFn) {
              const targetParent =
                currentDrop.path === ROOT_DROP_SENTINEL ? '' : currentDrop.path;
              renameFn(currentDrag.id, getFolderLeafName(currentDrag.id), targetParent);
            }
          } else if (currentDrag.scope === 'item' && currentDrag.workspaceId) {
            if (
              currentDrop.path === ROOT_DROP_SENTINEL ||
              currentDrop.path === ASSORTED_FOLDER
            ) {
              if (onRemoveWorkspaceFromFolderRef.current) {
                onRemoveWorkspaceFromFolderRef.current(currentDrag.workspaceId);
              } else {
                onAssignWorkspaceToFolderRef.current?.(
                  currentDrag.workspaceId,
                  ASSORTED_FOLDER
                );
              }
            } else {
              onAssignWorkspaceToFolderRef.current?.(
                currentDrag.workspaceId,
                currentDrop.path
              );
            }
          }
        } else if (shouldCommit && currentOrder && currentOrder.length >= 2) {
          commitReorderRef.current(currentDrag.scope, currentOrder);
        }

        document.body.style.userSelect = '';
        document.body.style.cursor = '';
        activeDragRef.current = null;
        dragOrderRef.current = null;
        dropTargetFolderRef.current = null;
        setActiveDrag(null);
        setDragOrder(null);
        setDropTargetFolder(null);
        setIsPostDragSettling(true);
        if (postDragSettleTimerRef.current !== null) {
          window.clearTimeout(postDragSettleTimerRef.current);
        }
        postDragSettleTimerRef.current = window.setTimeout(() => {
          setIsPostDragSettling(false);
          postDragSettleTimerRef.current = null;
        }, 480);

        if (justDraggedTimerRef.current) window.clearTimeout(justDraggedTimerRef.current);
        justDraggedTimerRef.current = window.setTimeout(() => {
          justDraggedRef.current = false;
          justDraggedTimerRef.current = null;
        }, 180);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const pending = pendingDragRef.current;
      if (pending && !activeDragRef.current) {
        const dist = Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY);
        if (dist < 8) return;

        // Activate live drag cleanly
        justDraggedRef.current = true;
        if (pending.scope === 'root-folder' || pending.scope === 'branch-folder') {
          setFolderSortMode((curr) => (curr === 'custom' ? curr : 'custom'));
        }
        const nextDrag: ActiveLibraryDrag = {
          scope: pending.scope,
          id: pending.id,
          title: pending.title,
          subtitle: pending.subtitle,
          kind: pending.kind,
          workspaceId: pending.workspaceId,
          width: pending.rect.width,
          height: pending.rect.height,
          offsetX: pending.startX - pending.rect.left,
          offsetY: pending.startY - pending.rect.top,
          initialX: e.clientX - (pending.startX - pending.rect.left),
          initialY: e.clientY - (pending.startY - pending.rect.top),
        };
        activeDragRef.current = nextDrag;
        dragOrderRef.current = pending.initialOrder;
        dropTargetFolderRef.current = null;
        setActiveDrag(nextDrag);
        setDragOrder(pending.initialOrder);
        setDropTargetFolder(null);
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'grabbing';
        return;
      }

      const drag = activeDragRef.current;
      if (!drag) return;

      // Direct GPU transform update on floating preview (0 React renders per pixel)
      const ghostEl = floatingDragCardRef.current;
      if (ghostEl) {
        const tx = e.clientX - drag.offsetX;
        const ty = e.clientY - drag.offsetY;
        ghostEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(1.025)`;
      }

      // Gentle viewport edge auto-scroll during long drags
      const edgeZone = 64;
      if (e.clientY < edgeZone) {
        window.scrollBy({ top: -10, behavior: 'auto' });
      } else if (e.clientY > window.innerHeight - edgeZone) {
        window.scrollBy({ top: 10, behavior: 'auto' });
      }

      const els = document.elementsFromPoint(e.clientX, e.clientY);

      // 1) Check Header Breadcrumb / Directory drop targets first (move dragged folder or workspace to parent/root dir)
      let headerDropEl: HTMLElement | null = null;
      for (let i = 0; i < els.length; i++) {
        const candidate = (els[i] as HTMLElement).closest?.(
          '[data-lib-drop-folder][data-lib-drop-via="header"]'
        ) as HTMLElement | null;
        if (candidate && candidate.dataset.libDropFolder) {
          headerDropEl = candidate;
          break;
        }
      }

      if (headerDropEl) {
        const headerTargetPath = headerDropEl.dataset.libDropFolder || '';
        const headerLabel =
          headerDropEl.dataset.libDropLabel ||
          (headerTargetPath === ROOT_DROP_SENTINEL
            ? 'Library'
            : getFolderLeafName(headerTargetPath));
        if (isValidDropTargetForDrag(drag, headerTargetPath)) {
          setNextDropTarget({
            path: headerTargetPath,
            label: headerLabel,
            viaHeader: true,
          });
          return;
        }
      }

      // 2) Check Folder Cards (center zone nests folder/item inside folder; outer edges reorder siblings smoothly)
      let cardEl: HTMLElement | null = null;
      let folderDropEl: HTMLElement | null = null;
      for (let i = 0; i < els.length; i++) {
        const el = els[i] as HTMLElement;
        if (!folderDropEl) {
          const dropCandidate = el.closest?.(
            '[data-lib-drop-folder]:not([data-lib-drop-via="header"])'
          ) as HTMLElement | null;
          if (dropCandidate && dropCandidate.dataset.libDropFolder) {
            folderDropEl = dropCandidate;
          }
        }
        if (!cardEl) {
          const dragCard = el.closest?.('[data-lib-drag-id]') as HTMLElement | null;
          if (dragCard && dragCard.dataset.libDragScope === drag.scope && dragCard.dataset.libDragId) {
            cardEl = dragCard;
          }
        }
        if (folderDropEl && cardEl) break;
      }

      if (folderDropEl) {
        const folderPath = folderDropEl.dataset.libDropFolder || '';
        const validNest = isValidDropTargetForDrag(drag, folderPath);
        if (validNest) {
          // If pointer is hovering a different-scope card (e.g. workspace item -> branch folder), whole card accepts drop;
          // if dragging a sibling folder over another folder card, center ~56% nests into folder, outer edges reorder!
          const sameScopeCard =
            cardEl &&
            cardEl.dataset.libDragScope === drag.scope &&
            cardEl.dataset.libDragId === folderPath;
          let shouldNestIntoCard = true;
          if (sameScopeCard && drag.scope !== 'item') {
            const rect = folderDropEl.getBoundingClientRect();
            const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
            const relY = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
            shouldNestIntoCard =
              relX >= 0.22 && relX <= 0.78 && relY >= 0.14 && relY <= 0.88;
          }

          if (shouldNestIntoCard) {
            setNextDropTarget({
              path: folderPath,
              label:
                folderDropEl.dataset.libDropLabel || getFolderLeafName(folderPath),
              viaHeader: false,
            });
            return;
          }
        }
      }

      setNextDropTarget(null);

      // 3) Live 2D grid hit-test with anti-jitter cooldown for Workspace Studio sibling reordering
      const now = performance.now();
      if (now - lastSwapTimeRef.current < 135) return;

      const targetId = cardEl?.dataset.libDragId || null;
      if (!targetId || targetId === drag.id) return;
      const curOrder = dragOrderRef.current;
      if (!curOrder) return;
      const fromIdx = curOrder.indexOf(drag.id);
      const toIdx = curOrder.indexOf(targetId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;

      const nextOrder = [...curOrder];
      const [moved] = nextOrder.splice(fromIdx, 1);
      nextOrder.splice(toIdx, 0, moved);
      lastSwapTimeRef.current = now;
      dragOrderRef.current = nextOrder;
      setDragOrder(nextOrder);
    };

    const handlePointerUp = () => finishDrag(true);
    const handlePointerCancel = () => finishDrag(false);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeDragRef.current) {
        finishDrag(false);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      if (justDraggedTimerRef.current) window.clearTimeout(justDraggedTimerRef.current);
    };
  }, []);

  const beginCardDragCandidate = (
    e: React.PointerEvent<HTMLElement>,
    params: {
      scope: LibraryDragScope;
      id: string;
      title: string;
      subtitle: string;
      kind: 'folder' | 'branch' | 'workspace' | 'asset';
      workspaceId?: string;
      initialOrder: string[];
    }
  ) => {
    if (e.button !== 0 || params.initialOrder.length === 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [data-no-drag]')) return;
    // On touch screens, only start drag from the explicit drag grip so normal page scrolling stays effortless
    if (e.pointerType === 'touch' && !target?.closest('[data-drag-handle]')) return;

    const cardEl = e.currentTarget as HTMLElement;
    const rect = cardEl.getBoundingClientRect();
    pendingDragRef.current = {
      ...params,
      startX: e.clientX,
      startY: e.clientY,
      rect,
    };
  };

  const openCreateFolderModal = (parentPath = '') => {
    setNewFolderName('');
    setNewFolderParent(parentPath);
    setShowNewFolderModal(true);
  };

  const openEditFolderModal = (e: React.MouseEvent, folderPath: string) => {
    e.stopPropagation();
    setEditingFolderPath(folderPath);
    setEditFolderLeaf(getFolderLeafName(folderPath));
    setEditFolderParent(getParentFolderPath(folderPath));
    setEditFolderError(null);
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    onAddFolder(trimmed, newFolderParent || undefined);
    setNewFolderName('');
    setNewFolderParent('');
    setShowNewFolderModal(false);
  };

  const handleSaveEditedFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFolderPath || !onRenameFolder) return;
    const trimmed = editFolderLeaf.trim();
    if (!trimmed) {
      setEditFolderError('Please enter a folder name.');
      return;
    }
    const nextPath = onRenameFolder(editingFolderPath, trimmed, editFolderParent);
    if (!nextPath) {
      setEditFolderError('A folder with that name already exists in this location or the name is reserved.');
      return;
    }
    // Keep current view aligned if user renamed the active folder or one of its ancestors
    if (activeFolder === editingFolderPath) {
      setActiveFolder(nextPath);
    } else if (isDescendantFolder(activeFolder, editingFolderPath)) {
      const suffix = activeFolder.slice(`${editingFolderPath}${FOLDER_SEP}`.length);
      setActiveFolder(`${nextPath}${FOLDER_SEP}${suffix}`);
    }
    setEditingFolderPath(null);
    setEditFolderError(null);
  };

  const handleConfirmDeleteFolder = () => {
    if (folderToDelete && onDeleteFolder) {
      const parentOfDeleted = getParentFolderPath(folderToDelete);
      onDeleteFolder(folderToDelete);
      if (activeFolder === folderToDelete || isDescendantFolder(activeFolder, folderToDelete)) {
        setActiveFolder(parentOfDeleted || 'all');
      }
    }
    setFolderToDelete(null);
  };

  const handleConfirmDeleteWorkspace = () => {
    if (workspaceToDelete && onDeleteWorkspacePermanently) {
      onDeleteWorkspacePermanently(workspaceToDelete.id);
    }
    setWorkspaceToDelete(null);
  };

  const openEditWorkspaceModal = (ws: Workspace) => {
    setEditWorkspaceTitle(ws.name || '');
    setEditWorkspaceDescription(ws.description || '');
    setWorkspaceToEdit(ws);
  };

  const handleSaveEditedWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceToEdit || !onUpdateWorkspace) return;
    const trimmedTitle = editWorkspaceTitle.trim();
    if (!trimmedTitle) return;
    onUpdateWorkspace(workspaceToEdit.id, {
      name: trimmedTitle,
      description: editWorkspaceDescription.trim() || undefined,
    });
    setWorkspaceToEdit(null);
  };

  const handleNavigateBack = () => {
    if (activeFolder === 'all' || isReservedFolder(activeFolder)) {
      handleSelectFolder('all', true);
      return;
    }
    const parent = getParentFolderPath(activeFolder);
    handleSelectFolder(parent || 'all', true);
  };

  // Breadcrumb segments for nested branch folders
  const activeBreadcrumbs = useMemo(() => {
    if (activeFolder === 'all') return [];
    if (isReservedFolder(activeFolder)) return [{ label: activeFolder, path: activeFolder }];
    const parts = activeFolder.split(FOLDER_SEP);
    return parts.map((label, idx) => ({
      label,
      path: parts.slice(0, idx + 1).join(FOLDER_SEP),
    }));
  }, [activeFolder]);

  // Valid parent choices when editing a folder (excludes itself and its own descendants)
  const validEditParentOptions = useMemo(() => {
    if (!editingFolderPath) return [];
    return normalizedCustomFolders.filter(
      (f) => f !== editingFolderPath && !isDescendantFolder(f, editingFolderPath)
    );
  }, [editingFolderPath, normalizedCustomFolders]);

  const currentFolderTarget = activeFolder === 'all' ? ASSORTED_FOLDER : activeFolder;
  const canBranchInsideActive = activeFolder !== 'all' && !isReservedFolder(activeFolder);

  const renderFolderCard = (folderName: string, isBranchCard = false) => {
    const isStarred = folderName === STARRED_FOLDER;
    const isAssorted = folderName === ASSORTED_FOLDER;
    const isReserved = isStarred || isAssorted;

    const folderItems = isStarred
      ? allDisplayItems.filter((i) => Boolean(i.star))
      : allDisplayItems.filter((i) => isFolderOrDescendant(i.folder, folderName));
    const folderWorkspaces = isStarred
      ? workspaces.filter((w) => Boolean(w.starred))
      : workspaces.filter((w) => isFolderOrDescendant(w.folder || ASSORTED_FOLDER, folderName));
    const branchCount = isReserved
      ? 0
      : normalizedCustomFolders.filter((f) => isDescendantFolder(f, folderName)).length;
    const displayName = isBranchCard ? getFolderLeafName(folderName) : folderName;
    const isExported = exportedKey === `folder:${folderName}`;
    const dragScope: LibraryDragScope = isBranchCard ? 'branch-folder' : 'root-folder';
    const siblingOrder = isBranchCard
      ? displayedChildFolders
      : displayedRootFolders.filter((f) => !isReservedFolder(f));
    const canDragFolder = !isReserved && (Boolean(onReorderFolders) || Boolean(onRenameFolder));
    const isBeingDragged = activeDrag?.scope === dragScope && activeDrag.id === folderName;
    const isFolderDropHighlighted =
      Boolean(activeDrag) &&
      !dropTargetFolder?.viaHeader &&
      dropTargetFolder?.path === folderName &&
      !isBeingDragged;
    const folderSubtitle = `${
      branchCount > 0 ? `${branchCount} branch${branchCount !== 1 ? 'es' : ''} · ` : ''
    }${folderWorkspaces.length} workspace${folderWorkspaces.length !== 1 ? 's' : ''} · ${
      folderItems.length
    } item${folderItems.length !== 1 ? 's' : ''}`;

    const enableFolderLayout =
      (activeDrag?.scope === dragScope || isPostDragSettling) && folderBlurPhase === 'idle';

    return (
      <motion.div
        layout={enableFolderLayout ? 'position' : false}
        transition={CARD_LAYOUT_SPRING}
        whileHover={
          !activeDrag && !isBeingDragged
            ? {
                y: -4,
                scale: 1.015,
                transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] },
              }
            : undefined
        }
        key={folderName}
        data-lib-drag-scope={canDragFolder ? dragScope : undefined}
        data-lib-drag-id={canDragFolder ? folderName : undefined}
        data-lib-drop-folder={
          !isReserved || (activeDrag?.scope === 'item' && activeDrag.kind === 'workspace')
            ? folderName
            : undefined
        }
        data-lib-drop-label={displayName}
        onPointerDown={
          canDragFolder
            ? (e) =>
                beginCardDragCandidate(e, {
                  scope: dragScope,
                  id: folderName,
                  title: displayName,
                  subtitle: folderSubtitle,
                  kind: isBranchCard ? 'branch' : 'folder',
                  initialOrder: siblingOrder,
                })
            : undefined
        }
        onClick={() => {
          if (justDraggedRef.current) return;
          handleSelectFolder(folderName);
        }}
        className={`liquid-glass no-tilt relative overflow-hidden rounded-2xl md:rounded-3xl p-3 md:p-6 shadow-xl flex flex-col justify-between group transition-[opacity,box-shadow,border-color,background-color] duration-200 ${
          isBeingDragged
            ? 'border-2 border-dashed opacity-30 scale-[0.985] cursor-grabbing'
            : isFolderDropHighlighted
            ? 'border-2 cursor-copy scale-[1.02]'
            : 'border cursor-pointer'
        }`}
        style={{
          borderColor: isBeingDragged
            ? `${activePalette.primary}90`
            : isFolderDropHighlighted
            ? activePalette.primary
            : isStarred
            ? `${activePalette.primary}50`
            : isBranchCard
            ? `${activePalette.primary}34`
            : darkMode
            ? 'rgba(255, 255, 255, 0.12)'
            : 'rgba(148, 163, 184, 0.38)',
          ...(isFolderDropHighlighted
            ? {
                boxShadow: `0 18px 42px -10px rgba(0,0,0,0.45), 0 0 28px ${activePalette.primary}42`,
              }
            : {}),
        }}
      >
        {isFolderDropHighlighted && (
          <div
            className="absolute inset-0 pointer-events-none z-10 transition-opacity duration-150"
            style={{
              background: `radial-gradient(circle at center, ${activePalette.primary}26 0%, ${activePalette.primary}0b 65%, transparent 100%)`,
            }}
          />
        )}
        {isFolderDropHighlighted && (
          <div
            className="mb-2 inline-flex items-center gap-1.5 self-start px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide border relative z-30 shadow-sm"
            style={{
              backgroundColor: `${activePalette.primary}26`,
              borderColor: `${activePalette.primary}75`,
              color: getReadableAccentTextColor(activePalette.primary, darkMode),
            }}
          >
            <ArrowRight className="w-3 h-3" />
            <span>
              {activeDrag?.kind === 'workspace' ? `Move into ${displayName}` : `Drop inside ${displayName}`}
            </span>
          </div>
        )}
        <div className="space-y-2 md:space-y-3 relative z-20">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              {canDragFolder && (
                <span
                  data-drag-handle
                  className="p-0.5 -ml-1 rounded-md text-slate-400/75 hover:text-slate-200 opacity-55 md:opacity-0 md:group-hover:opacity-100 transition-opacity cursor-grab active:cursor-grabbing shrink-0 touch-none"
                  title="Drag to rearrange folder"
                  aria-label={`Drag ${displayName} folder`}
                >
                  <GripVertical className="w-3.5 h-3.5 md:w-4 md:h-4" />
                </span>
              )}
              <div
                className="w-7 h-7 md:w-10 md:h-10 rounded-xl md:rounded-2xl flex items-center justify-center shadow-md shrink-0"
                style={{
                  backgroundColor: `${activePalette.primary}25`,
                  color: activePalette.primary,
                }}
              >
                {isStarred ? (
                  <Star className="w-3.5 h-3.5 md:w-5 md:h-5 fill-current" />
                ) : isBranchCard ? (
                  <GitBranch className="w-3.5 h-3.5 md:w-5 md:h-5" />
                ) : (
                  <Folder className="w-3.5 h-3.5 md:w-5 md:h-5" />
                )}
              </div>
            </div>

            <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
              {/* Export whole folder (including nested branches & workspaces) */}
              {onExportFolder && (
                <button
                  type="button"
                  onClick={(e) => handleExportFolderClick(e, folderName)}
                  className={`p-1 md:p-1.5 rounded-lg transition cursor-pointer ${
                    isExported
                      ? darkMode
                        ? 'text-emerald-400 bg-emerald-500/15 opacity-100'
                        : 'text-emerald-700 bg-emerald-500/15 opacity-100'
                      : darkMode
                      ? 'opacity-80 md:opacity-0 md:group-hover:opacity-100 text-slate-400 hover:text-cyan-300 hover:bg-cyan-500/15'
                      : 'opacity-80 md:opacity-0 md:group-hover:opacity-100 text-slate-500 hover:text-cyan-700 hover:bg-cyan-500/15'
                  }`}
                  title={isExported ? 'Folder exported!' : `Export "${displayName}" folder`}
                  aria-label={`Export ${displayName} folder`}
                >
                  {isExported ? (
                    <Check className="w-3.5 h-3.5 md:w-4 md:h-4" />
                  ) : (
                    <Download className="w-3.5 h-3.5 md:w-4 md:h-4" />
                  )}
                </button>
              )}

              {/* Create Branch Subfolder */}
              {!isReserved && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openCreateFolderModal(folderName);
                  }}
                  className={`opacity-80 md:opacity-0 md:group-hover:opacity-100 transition p-1 md:p-1.5 rounded-lg cursor-pointer ${
                    darkMode
                      ? 'text-slate-400 hover:text-emerald-300 hover:bg-emerald-500/15'
                      : 'text-slate-500 hover:text-emerald-700 hover:bg-emerald-500/15'
                  }`}
                  title={`Create branch folder inside "${displayName}"`}
                  aria-label={`Branch folder inside ${displayName}`}
                >
                  <GitBranch className="w-3.5 h-3.5 md:w-4 md:h-4" />
                </button>
              )}

              {/* Edit / Rename / Move Folder */}
              {!isReserved && onRenameFolder && (
                <button
                  type="button"
                  onClick={(e) => openEditFolderModal(e, folderName)}
                  className={`opacity-80 md:opacity-0 md:group-hover:opacity-100 transition p-1 md:p-1.5 rounded-lg cursor-pointer ${
                    darkMode
                      ? 'text-slate-400 hover:text-amber-300 hover:bg-amber-500/15'
                      : 'text-slate-500 hover:text-amber-700 hover:bg-amber-500/15'
                  }`}
                  title={`Edit "${displayName}" folder`}
                  aria-label={`Edit ${displayName} folder`}
                >
                  <Pencil className="w-3.5 h-3.5 md:w-4 md:h-4" />
                </button>
              )}

              {/* Delete Folder */}
              {!isReserved && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFolderToDelete(folderName);
                  }}
                  className={`opacity-80 md:opacity-0 md:group-hover:opacity-100 transition p-1 md:p-1.5 rounded-lg cursor-pointer ${
                    darkMode
                      ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/15'
                      : 'text-slate-500 hover:text-rose-600 hover:bg-rose-500/15'
                  }`}
                  title="Delete folder"
                  aria-label={`Delete ${displayName} folder`}
                >
                  <Trash2 className="w-3.5 h-3.5 md:w-4 md:h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3
                className={`text-xs md:text-base font-bold transition-colors truncate md:whitespace-normal ${
                  darkMode
                    ? 'text-white group-hover:text-cyan-300'
                    : 'text-slate-900 group-hover:text-slate-950'
                }`}
              >
                {displayName}
              </h3>
              {isBranchCard && (
                <span
                  className="hidden sm:inline-flex text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-md border shrink-0"
                  style={{
                    backgroundColor: `${activePalette.primary}15`,
                    borderColor: `${activePalette.primary}35`,
                    color: getReadableAccentTextColor(activePalette.primary, darkMode),
                  }}
                >
                  Branch
                </span>
              )}
            </div>
            <p className={`text-[10px] md:text-xs mt-0.5 md:mt-1 leading-tight md:leading-relaxed ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              <span className="md:hidden">
                {branchCount > 0 ? `${branchCount} br · ` : ''}
                {folderWorkspaces.length} ws · {folderItems.length} items
              </span>
              <span className="hidden md:inline">
                {branchCount > 0 ? `${branchCount} branch${branchCount !== 1 ? 'es' : ''} · ` : ''}
                {folderWorkspaces.length} workspace{folderWorkspaces.length !== 1 ? 's' : ''} · {folderItems.length} total asset{folderItems.length !== 1 ? 's' : ''}
              </span>
            </p>
          </div>
        </div>

        <div
          className={`hidden md:flex mt-5 pt-3 border-t items-center justify-between text-xs relative z-20 ${
            darkMode ? 'border-white/10 text-slate-400' : 'border-slate-300/65 text-slate-500'
          }`}
        >
          <span className="font-mono text-[11px]">
            {isStarred ? 'Pinned starred projects' : isBranchCard ? 'Open branch folder' : 'Click to view contents'}
          </span>
          <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
        </div>
      </motion.div>
    );
  };

  return (
    <div className="relative min-h-[100dvh] md:min-h-screen pt-5 pb-24 md:pt-28 md:pb-16 px-3.5 md:px-8 lg:px-12 max-w-[1720px] w-full mx-auto space-y-4 md:space-y-8 select-none transition-colors duration-300">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="pr-28 md:pr-0">
          <h1
            className={`text-3xl sm:text-4xl font-extrabold tracking-tight ${
              darkMode ? 'text-slate-100' : 'text-slate-900'
            }`}
          >
            Library
          </h1>
        </div>

        {/* Search & New Folder / Branch Button */}
        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 md:w-80">
            <Search
              className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none ${
                darkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Search library folders and workspaces..."
              className={`w-full pl-10 pr-4 py-2.5 rounded-xl text-xs focus:outline-none focus:ring-2 border transition ${
                darkMode
                  ? 'bg-slate-950/20 border-white/10 text-slate-100 placeholder-slate-400'
                  : 'bg-white/90 border-slate-300 text-slate-900 placeholder-slate-500 shadow-sm'
              }`}
              style={{ borderColor: `${activePalette.primary}30` }}
            />
          </div>

          {onImportLibraryPackage && (
            <button
              type="button"
              onClick={openImportModal}
              className={`adaptive-icon-btn px-3 sm:px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap shadow-sm cursor-pointer ${
                darkMode
                  ? 'bg-slate-900/60 border-white/15 text-slate-200 hover:bg-white/10 hover:text-white'
                  : 'bg-white/90 border-slate-300 text-slate-700 hover:bg-white hover:text-slate-950'
              }`}
              title="Import exported folder or workspace (.aet)"
              aria-label="Import library package"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span className="adaptive-icon-label">Import</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => openCreateFolderModal(canBranchInsideActive ? activeFolder : '')}
            style={{
              backgroundColor: `${activePalette.primary}25`,
              borderColor: `${activePalette.primary}60`,
              color: getReadableAccentTextColor(activePalette.primary, darkMode),
            }}
            className="adaptive-icon-btn px-3 sm:px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap hover:opacity-90 shadow-sm cursor-pointer"
            title={canBranchInsideActive ? 'Create branch folder' : 'Create new folder'}
            aria-label={canBranchInsideActive ? 'New Branch' : 'New Folder'}
          >
            {canBranchInsideActive ? (
              <>
                <GitBranch className="w-4 h-4 shrink-0" />
                <span className="adaptive-icon-label">New Branch</span>
              </>
            ) : (
              <>
                <FolderPlus className="w-4 h-4 shrink-0" />
                <span className="adaptive-icon-label">New Folder</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Breadcrumb Navigation & Folder Actions Bar */}
      <div
        data-lib-header-drop-zone="true"
        className={`flex flex-wrap items-center justify-between gap-3 border-b pb-4 ${
          darkMode ? 'border-white/10' : 'border-slate-300/65'
        }`}
      >
        {activeFolder !== 'all' ? (
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            {(() => {
              const parentDropPath = isReservedFolder(activeFolder)
                ? ROOT_DROP_SENTINEL
                : getParentFolderPath(activeFolder) || ROOT_DROP_SENTINEL;
              const parentDropLabel =
                parentDropPath === ROOT_DROP_SENTINEL
                  ? activeDrag?.scope === 'item'
                    ? ASSORTED_FOLDER
                    : 'Library Root'
                  : getFolderLeafName(parentDropPath);
              const isBackDropTargeted =
                Boolean(activeDrag) &&
                dropTargetFolder?.viaHeader &&
                dropTargetFolder.path === parentDropPath;
              return (
                <button
                  type="button"
                  data-lib-drop-folder={parentDropPath}
                  data-lib-drop-label={parentDropLabel}
                  data-lib-drop-via="header"
                  onClick={handleNavigateBack}
                  className={`p-2 rounded-xl border transition-all duration-150 cursor-pointer flex items-center justify-center shrink-0 ${
                    isBackDropTargeted
                      ? 'scale-105'
                      : darkMode
                      ? 'bg-slate-900/60 border-white/15 text-slate-200 hover:bg-white/10 hover:text-white'
                      : 'bg-white/90 border-slate-300 text-slate-700 hover:bg-white hover:text-slate-950 shadow-sm'
                  }`}
                  style={
                    isBackDropTargeted
                      ? {
                          backgroundColor: `${activePalette.primary}28`,
                          borderColor: activePalette.primary,
                          color: getReadableAccentTextColor(activePalette.primary, darkMode),
                          boxShadow: `0 0 18px ${activePalette.primary}40`,
                        }
                      : undefined
                  }
                  title={`Back (or drop here to move into ${parentDropLabel})`}
                  aria-label="Back to parent folder"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              );
            })()}

            {/* Clickable + Drag-Accepting Header Directory Breadcrumbs */}
            <div className="flex items-center gap-1 text-sm font-bold flex-wrap min-w-0">
              {(() => {
                const isRootHeaderTargeted =
                  Boolean(activeDrag) &&
                  dropTargetFolder?.viaHeader &&
                  dropTargetFolder.path === ROOT_DROP_SENTINEL;
                const showRootDropCue =
                  activeDrag !== null &&
                  ((activeDrag.scope === 'branch-folder' &&
                    Boolean(getParentFolderPath(activeDrag.id))) ||
                    (activeDrag.scope === 'item' && activeDrag.kind === 'workspace'));
                return (
                  <button
                    type="button"
                    data-lib-drop-folder={ROOT_DROP_SENTINEL}
                    data-lib-drop-label={
                      activeDrag?.scope === 'item' ? ASSORTED_FOLDER : 'Library Root'
                    }
                    data-lib-drop-via="header"
                    onClick={() => handleSelectFolder('all', true)}
                    className={`text-xs font-semibold px-2 py-1 rounded-lg transition-all duration-150 cursor-pointer border ${
                      isRootHeaderTargeted
                        ? 'scale-105'
                        : showRootDropCue
                        ? darkMode
                          ? 'border-dashed border-white/25 bg-white/[0.04] text-slate-200'
                          : 'border-dashed border-slate-300 bg-slate-100/80 text-slate-800'
                        : darkMode
                        ? 'border-transparent text-slate-400 hover:text-white hover:bg-white/5'
                        : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                    style={
                      isRootHeaderTargeted
                        ? {
                            backgroundColor: `${activePalette.primary}28`,
                            borderColor: activePalette.primary,
                            color: getReadableAccentTextColor(activePalette.primary, darkMode),
                            boxShadow: `0 0 16px ${activePalette.primary}38`,
                          }
                        : undefined
                    }
                    title={
                      showRootDropCue
                        ? 'Drop here to move to top-level Library'
                        : 'Return to Library overview'
                    }
                  >
                    Library
                  </button>
                );
              })()}
              {activeBreadcrumbs.map((crumb, idx) => {
                const isLast = idx === activeBreadcrumbs.length - 1;
                const isCrumbTargeted =
                  !isLast &&
                  Boolean(activeDrag) &&
                  dropTargetFolder?.viaHeader &&
                  dropTargetFolder.path === crumb.path;
                const showCrumbDropCue =
                  !isLast &&
                  activeDrag !== null &&
                  !isReservedFolder(crumb.path) &&
                  ((activeDrag.scope === 'branch-folder' &&
                    getParentFolderPath(activeDrag.id) !== crumb.path &&
                    activeDrag.id !== crumb.path) ||
                    (activeDrag.scope === 'item' && activeDrag.kind === 'workspace'));
                return (
                  <React.Fragment key={crumb.path}>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <button
                      type="button"
                      data-lib-drop-folder={!isLast ? crumb.path : undefined}
                      data-lib-drop-label={crumb.label}
                      data-lib-drop-via={!isLast ? 'header' : undefined}
                      onClick={() => {
                        if (!isLast) {
                          handleSelectFolder(crumb.path, true);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg transition-all duration-150 border ${
                        isLast
                          ? darkMode
                            ? 'border-transparent text-slate-100 cursor-default'
                            : 'border-transparent text-slate-900 cursor-default'
                          : isCrumbTargeted
                          ? 'scale-105 text-xs font-semibold cursor-copy'
                          : showCrumbDropCue
                          ? darkMode
                            ? 'border-dashed border-white/25 bg-white/[0.04] text-slate-200 cursor-pointer text-xs font-semibold'
                            : 'border-dashed border-slate-300 bg-slate-100/80 text-slate-800 cursor-pointer text-xs font-semibold'
                          : darkMode
                          ? 'border-transparent text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer text-xs font-semibold'
                          : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer text-xs font-semibold'
                      }`}
                      style={
                        isCrumbTargeted
                          ? {
                              backgroundColor: `${activePalette.primary}28`,
                              borderColor: activePalette.primary,
                              color: getReadableAccentTextColor(activePalette.primary, darkMode),
                              boxShadow: `0 0 16px ${activePalette.primary}38`,
                            }
                          : undefined
                      }
                      title={
                        !isLast
                          ? `Open ${crumb.label} (or drop dragged item here)`
                          : crumb.label
                      }
                    >
                      {isLast && (
                        activeFolder === STARRED_FOLDER ? (
                          <Star className="w-4 h-4 shrink-0 fill-current" style={{ color: activePalette.primary }} />
                        ) : idx > 0 ? (
                          <GitBranch className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />
                        ) : (
                          <Folder className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />
                        )
                      )}
                      <span>{crumb.label}</span>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            {/* Active Folder Quick Actions: Edit & Export */}
            <div className="flex items-center gap-1 ml-1">
              {canBranchInsideActive && onRenameFolder && (
                <button
                  type="button"
                  onClick={(e) => openEditFolderModal(e, activeFolder)}
                  className={`adaptive-icon-btn px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                    darkMode
                      ? 'bg-white/5 border-white/10 text-slate-300 hover:text-amber-300 hover:border-amber-400/40'
                      : 'bg-white border-slate-200 text-slate-700 hover:text-amber-700 hover:border-amber-300'
                  }`}
                  title="Edit or move this folder"
                  aria-label="Edit folder"
                >
                  <Pencil className="w-3 h-3 shrink-0" />
                  <span className="adaptive-icon-label">Edit</span>
                </button>
              )}
              {onExportFolder && (
                <button
                  type="button"
                  onClick={(e) => handleExportFolderClick(e, activeFolder)}
                  className={`adaptive-icon-btn px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                    exportedKey === `folder:${activeFolder}`
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-400'
                      : darkMode
                      ? 'bg-white/5 border-white/10 text-slate-300 hover:text-cyan-300 hover:border-cyan-400/40'
                      : 'bg-white border-slate-200 text-slate-700 hover:text-cyan-700 hover:border-cyan-300'
                  }`}
                  title="Export entire folder"
                  aria-label="Export folder"
                >
                  {exportedKey === `folder:${activeFolder}` ? (
                    <>
                      <Check className="w-3 h-3 shrink-0" />
                      <span className="adaptive-icon-label">Exported</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3 h-3 shrink-0" />
                      <span className="adaptive-icon-label">Export</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className={`text-xs font-mono ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {rootFolders.length} {rootFolders.length === 1 ? 'folder' : 'folders'}
            {normalizedCustomFolders.some((f) => f.includes(FOLDER_SEP)) && (
              <span> · {normalizedCustomFolders.filter((f) => f.includes(FOLDER_SEP)).length} branch folders</span>
            )}
          </div>
        )}

        {/* Sorting Dropdown (Liquid-Glass UI & Animated Menu) */}
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
          <span className={`adaptive-icon-btn text-[11px] font-mono flex items-center gap-1 select-none ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            <ArrowUpDown className="w-3 h-3 shrink-0" style={{ color: activePalette.primary }} />
            <span className="adaptive-icon-label">Sort:</span>
          </span>
          <button
            ref={sortTriggerRef}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsSortMenuOpen((prev) => !prev);
            }}
            aria-expanded={isSortMenuOpen}
            aria-haspopup="listbox"
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all duration-200 select-none cursor-pointer liquid-glass-tile ${
              darkMode
                ? 'bg-slate-900/70 border-white/14 text-slate-100 hover:bg-slate-800/80 hover:border-white/25'
                : 'bg-white/90 border-slate-300/90 text-slate-800 hover:bg-white hover:border-slate-400 shadow-xs'
            }`}
            style={
              isSortMenuOpen
                ? {
                    borderColor: `${activePalette.primary}85`,
                    backgroundColor: `${activePalette.primary}18`,
                    color: darkMode ? '#ffffff' : activePalette.primary,
                    boxShadow: `0 0 18px ${activePalette.primary}28`,
                  }
                : undefined
            }
          >
            <span>
              {LIBRARY_SORT_OPTIONS.find((opt) => opt.id === folderSortMode)?.label || 'Custom Order'}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 opacity-75 transition-transform duration-200 ${
                isSortMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {typeof document !== 'undefined' &&
            createPortal(
              <AnimatePresence>
                {isSortMenuOpen && sortMenuPos && (
                  <motion.div
                    ref={sortMenuRef}
                    role="listbox"
                    aria-label="Sort library items"
                    onClick={(e) => e.stopPropagation()}
                    initial={{ opacity: 0, y: -8, scale: 0.96, filter: 'blur(4px)' }}
                    animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -6, scale: 0.96, filter: 'blur(3px)' }}
                    transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.65 }}
                    style={{
                      position: 'fixed',
                      top: `${sortMenuPos.top}px`,
                      left: `${sortMenuPos.left}px`,
                      width: `${sortMenuPos.width}px`,
                      zIndex: 9999,
                      borderColor: `${activePalette.primary}45`,
                      boxShadow: darkMode
                        ? `0 22px 48px -12px rgba(0,0,0,0.75), 0 0 24px ${activePalette.primary}1e`
                        : `0 18px 40px -12px rgba(15,23,42,0.18), 0 0 18px ${activePalette.primary}16`,
                    }}
                    className={`rounded-2xl p-1.5 border shadow-2xl backdrop-blur-2xl ${
                      darkMode
                        ? 'bg-slate-950/92 text-slate-100'
                        : 'bg-white/95 text-slate-900'
                    }`}
                  >
                    <div className="px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider opacity-60 flex items-center justify-between select-none">
                      <span>Sort Library</span>
                      <span className="font-mono text-[8.5px]" style={{ color: activePalette.primary }}>
                        {LIBRARY_SORT_OPTIONS.find((opt) => opt.id === folderSortMode)?.label}
                      </span>
                    </div>
                    <div className="space-y-0.5 mt-0.5">
                      {LIBRARY_SORT_OPTIONS.map((opt) => {
                        const isSelected = opt.id === folderSortMode;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              handleSortChange(opt.id);
                              setIsSortMenuOpen(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-all duration-150 cursor-pointer ${
                              isSelected
                                ? darkMode
                                  ? 'bg-white/12 text-white'
                                  : 'bg-slate-900/[0.06] text-slate-950'
                                : darkMode
                                ? 'hover:bg-white/[0.07] text-slate-200'
                                : 'hover:bg-slate-100/90 text-slate-800'
                            }`}
                            style={
                              isSelected
                                ? {
                                    borderLeft: `2px solid ${activePalette.primary}`,
                                  }
                                : undefined
                            }
                          >
                            <div className="min-w-0">
                              <p className="text-[11.5px] font-semibold leading-tight">{opt.label}</p>
                              <p className="text-[9.5px] opacity-60 truncate mt-0.5">{opt.subtitle}</p>
                            </div>
                            {isSelected && (
                              <motion.span
                                initial={{ scale: 0.6, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                              >
                                <Check
                                  className="w-3.5 h-3.5 shrink-0"
                                  style={{ color: activePalette.primary }}
                                />
                              </motion.span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>,
              document.body
            )}
        </div>
      </div>

      {/* Type Filter Controls (only shown when inside a specific folder) */}
      {activeFolder !== 'all' && (
        <div className="flex items-center justify-between gap-4 flex-wrap text-xs">
          <div
            className={`flex items-center gap-1 p-0.5 rounded-lg border overflow-x-auto max-w-full no-scrollbar md:overflow-visible ${
              darkMode ? 'bg-slate-900/20 border-white/10' : 'bg-white/20 border-slate-200/50'
            }`}
          >
            {(['all', 'workspace', 'notebook', 'onenote', 'project', 'planner', 'document'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleSelectTypeFilter(t)}
                style={
                  activeType === t
                    ? {
                        backgroundColor: `${activePalette.primary}25`,
                        color: activePalette.primary,
                      }
                    : {}
                }
                className={`px-2.5 py-1 rounded-md capitalize transition font-medium cursor-pointer shrink-0 ${
                  activeType === t
                    ? 'font-bold'
                    : darkMode
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t === 'all' ? 'All' : t === 'workspace' ? 'Workspaces' : t === 'notebook' ? 'Aether Studio' : t}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-400 font-mono">
            {directChildFolders.length > 0 && (
              <span>{directChildFolders.length} branch{directChildFolders.length !== 1 ? 'es' : ''} · </span>
            )}
            Showing {filteredItems.length} item{filteredItems.length !== 1 ? 's' : ''} in "{getFolderLeafName(activeFolder)}"
          </div>
        </div>
      )}

      {/* MAIN CONTENT AREA WITH RELIABLE BLUR-OUT -> HOLD -> BLUR-IN TRANSITION */}
      <div className="relative min-h-[300px]">
        <motion.div
          data-library-folder-stage="true"
          initial={false}
          animate={
            folderBlurPhase === 'out'
              ? { opacity: 0, filter: 'blur(16px)', y: -6, scale: 0.992 }
              : folderBlurPhase === 'hold'
              ? { opacity: 0, filter: 'blur(16px)', y: 8, scale: 0.992 }
              : folderBlurPhase === 'in'
              ? { opacity: 1, filter: 'blur(0px)', y: 0, scale: 1 }
              : { opacity: 1, filter: 'none', y: 0, scale: 1 }
          }
          transition={
            folderBlurPhase === 'hold'
              ? { duration: 0 }
              : folderBlurPhase === 'out'
              ? { duration: blurTimings.outSec, ease: [0.32, 0, 0.24, 1] }
              : folderBlurPhase === 'in'
              ? { duration: blurTimings.inSec, ease: [0.22, 1, 0.36, 1] }
              : { duration: 0 }
          }
          style={{
            transformOrigin: 'center top',
            willChange: folderBlurPhase === 'idle' ? 'auto' : 'opacity, filter, transform',
            pointerEvents:
              folderBlurPhase === 'out' || folderBlurPhase === 'hold' ? 'none' : 'auto',
          }}
          className="space-y-6"
        >
          {/* ================= IF ACTIVE FOLDER IS 'ALL', RENDER ROOT FOLDER CARDS ================= */}
          {activeFolder === 'all' ? (
            <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-3 gap-2.5 md:gap-6">
              {/* New Folder Creation Card */}
              <div
                onClick={() => openCreateFolderModal('')}
                style={{ borderColor: `${activePalette.primary}70` }}
                className={`col-span-2 md:col-span-1 border-2 border-dashed rounded-2xl md:rounded-3xl p-3 md:p-6 flex flex-row md:flex-col items-center justify-center text-left md:text-center gap-2.5 md:gap-3 transition-[translate,box-shadow,border-color,background-color] duration-200 cursor-pointer group min-h-0 md:min-h-[200px] hover:-translate-y-0.5 shadow-sm select-none ${
                  darkMode ? 'hover:bg-white/5 bg-slate-950/20' : 'hover:bg-slate-50 bg-white/40'
                }`}
              >
                <div
                  className="w-8 h-8 md:w-12 md:h-12 rounded-xl md:rounded-2xl flex items-center justify-center transition group-hover:scale-110 shadow-md shrink-0"
                  style={{
                    backgroundColor: `${activePalette.primary}25`,
                    color: activePalette.primary,
                  }}
                >
                  <FolderPlus className="w-4 h-4 md:w-6 md:h-6 stroke-[2.2]" />
                </div>
                <div>
                  <h3
                    className="text-xs md:text-sm font-bold tracking-tight"
                    style={{ color: activePalette.id === 'black-night' ? '#ffffff' : activePalette.primary }}
                  >
                    + Create New Folder
                  </h3>
                  <p className={`hidden md:block text-xs mt-1 max-w-[220px] leading-relaxed ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Add a dedicated repository or branch hierarchy to organize workspaces, notes, and planners.
                  </p>
                </div>
              </div>

              {/* Root Folder Cards (Assorted Workspaces, Starred, + Drag-Rearrangeable Custom Folders) */}
              {displayedRootFolders.map((folderName) => renderFolderCard(folderName, false))}
            </div>
          ) : (
            /* ================= INSIDE A SPECIFIC FOLDER OR BRANCH ================= */
            <>
              {/* Direct Branch Subfolders Section (for custom folders) */}
              {canBranchInsideActive && displayedChildFolders.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-slate-400">
                      <GitBranch className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                      <span>Branch Folders</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-3 gap-2.5 md:gap-5">
                    {displayedChildFolders.map((childPath) => renderFolderCard(childPath, true))}
                  </div>
                </div>
              )}

              {/* Workspaces & Assets Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {/* Dotted border Add Workspace Card */}
                <div
                  onClick={() => setShowAddWorkspaceModal(true)}
                  style={{
                    borderColor: `${activePalette.primary}80`,
                  }}
                  className={`border-2 border-dashed rounded-3xl p-6 flex flex-col items-center justify-center text-center gap-3 transition-[translate,box-shadow,border-color,background-color] duration-200 cursor-pointer group min-h-[220px] hover:-translate-y-0.5 shadow-sm select-none relative overflow-hidden ${
                    darkMode ? 'hover:bg-white/5 bg-slate-950/20' : 'hover:bg-slate-50 bg-white/40'
                  }`}
                  title={
                    activeFolder === STARRED_FOLDER
                      ? 'Star existing workspaces or create a new starred workspace'
                      : `Add or link a workspace to ${currentFolderTarget}`
                  }
                >
                  <div
                    className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none -z-10"
                    style={{
                      background: `radial-gradient(circle at center, ${activePalette.primary}25 0%, transparent 70%)`,
                    }}
                  />

                  <div
                    className="w-12 h-12 rounded-2xl flex items-center justify-center transition group-hover:scale-110 shadow-md"
                    style={{
                      backgroundColor: `${activePalette.primary}25`,
                      color: activePalette.primary,
                    }}
                  >
                    {activeFolder === STARRED_FOLDER ? (
                      <Star className="w-6 h-6 stroke-[2.2]" />
                    ) : (
                      <Layers className="w-6 h-6 stroke-[2.2]" />
                    )}
                  </div>
                  <div>
                    <h3
                      className="text-sm font-bold tracking-tight"
                      style={{ color: activePalette.id === 'black-night' ? '#ffffff' : activePalette.primary }}
                    >
                      {activeFolder === STARRED_FOLDER ? '+ Star a Workspace' : '+ Add Workspace'}
                    </h3>
                    <p className={`text-xs mt-1 max-w-[240px] leading-relaxed ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      {activeFolder === STARRED_FOLDER
                        ? 'Pin favorite workspaces to Starred or start a brand new starred suite'
                        : `Attach existing workspaces or start a new synchronized suite in "${getFolderLeafName(activeFolder)}"`}
                    </p>
                  </div>
                </div>

                {/* Items in Active Folder (drag-to-rearrange with live 2D spring layout glides) */}
                <AnimatePresence mode="popLayout" initial={false}>
                  {displayedItems.map((item) => {
                    const isWorkspace = item.type === 'workspace';
                    const wsData = isWorkspace && workspaces.find((w) => w.id === item.workspaceId || w.name === item.title);
                    const isItemExported = exportedKey === `item:${item.id}`;
                    const canDragItem =
                      Boolean(onReorderItems) ||
                      Boolean(isWorkspace && item.workspaceId && onAssignWorkspaceToFolder);
                    const isBeingDragged = activeDrag?.scope === 'item' && activeDrag.id === item.id;
                    const itemSubtitle =
                      isWorkspace && wsData
                        ? `${wsData.sources?.length || 0} src · ${wsData.notebooks?.length || 0} nb · ${wsData.conversations?.length || 0} chats`
                        : item.description || item.type;
                    const enableItemLayout =
                      (isLayoutProjectionReady || activeDrag?.scope === 'item' || isPostDragSettling) &&
                      folderBlurPhase === 'idle';

                    return (
                      <motion.div
                        layout={enableItemLayout ? 'position' : false}
                        transition={CARD_LAYOUT_SPRING}
                        initial={{ opacity: 0, scale: 0.96 }}
                        animate={{ opacity: isBeingDragged ? 0.3 : 1, scale: isBeingDragged ? 0.985 : 1 }}
                        whileHover={
                          !activeDrag && !isBeingDragged
                            ? {
                                y: -4,
                                scale: 1.015,
                                transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] },
                              }
                            : undefined
                        }
                        exit={{
                          opacity: 0,
                          scale: 0.85,
                          filter: 'blur(12px)',
                          transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] },
                        }}
                        key={item.id}
                        data-lib-drag-scope={canDragItem ? 'item' : undefined}
                        data-lib-drag-id={canDragItem ? item.id : undefined}
                        onPointerDown={
                          canDragItem
                            ? (e) =>
                                beginCardDragCandidate(e, {
                                  scope: 'item',
                                  id: item.id,
                                  title: item.title,
                                  subtitle: itemSubtitle,
                                  kind: isWorkspace ? 'workspace' : 'asset',
                                  workspaceId: isWorkspace ? item.workspaceId : undefined,
                                  initialOrder: displayedItems.map((it) => it.id),
                                })
                            : undefined
                        }
                        onClick={() => {
                          if (justDraggedRef.current) return;
                          if (isWorkspace && item.workspaceId && onSelectWorkspace) {
                            onSelectWorkspace(item.workspaceId);
                          } else {
                            onOpenItem(item);
                          }
                        }}
                        className={`liquid-glass no-tilt rounded-3xl p-5 shadow-xl gap-4 transition-[box-shadow,border-color,background-color] duration-200 flex flex-col justify-between group overflow-hidden ${
                          isBeingDragged
                            ? 'border-2 border-dashed cursor-grabbing'
                            : `cursor-pointer ${isWorkspace ? 'border-2' : ''}`
                        }`}
                        style={
                          isBeingDragged
                            ? {
                                borderColor: `${activePalette.primary}90`,
                              }
                            : isWorkspace
                            ? {
                                borderColor: `${activePalette.primary}50`,
                              }
                            : undefined
                        }
                      >
                        <div className="space-y-3 relative z-20">
                          {/* Type Badge, Drag Handle, Export, Folder Actions & Star */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {canDragItem && (
                                <span
                                  data-drag-handle
                                  className="p-0.5 -ml-1 rounded-md text-slate-400/75 hover:text-slate-200 opacity-55 md:opacity-0 md:group-hover:opacity-100 transition-opacity cursor-grab active:cursor-grabbing shrink-0 touch-none"
                                  title="Drag to rearrange card"
                                  aria-label={`Drag ${item.title}`}
                                >
                                  <GripVertical className="w-3.5 h-3.5" />
                                </span>
                              )}
                              <span
                                className="text-[10px] font-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border flex items-center gap-1 shrink-0"
                                style={{
                                  backgroundColor: `${activePalette.primary}18`,
                                  borderColor: `${activePalette.primary}40`,
                                  color: getReadableAccentTextColor(activePalette.primary, darkMode),
                                }}
                              >
                                {isWorkspace && <Layers className="w-3 h-3" />}
                                <span>{item.type === 'notebook' ? 'Aether Studio' : item.type}</span>
                              </span>
                            </div>

                            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              {/* Export Workspace / Project */}
                              <button
                                type="button"
                                onClick={(e) => handleExportItemClick(e, item)}
                                className={`p-1 rounded-lg transition cursor-pointer ${
                                  isItemExported
                                    ? darkMode
                                      ? 'text-emerald-400 bg-emerald-500/15'
                                      : 'text-emerald-700 bg-emerald-500/15'
                                    : darkMode
                                    ? 'text-slate-400 hover:text-cyan-300 hover:bg-cyan-500/15'
                                    : 'text-slate-500 hover:text-cyan-700 hover:bg-cyan-500/15'
                                }`}
                                title={
                                  isItemExported
                                    ? 'Exported!'
                                    : isWorkspace
                                    ? 'Export whole workspace'
                                    : 'Export asset'
                                }
                                aria-label={`Export ${item.title}`}
                              >
                                {isItemExported ? (
                                  <Check className="w-3.5 h-3.5" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                              </button>

                              {/* Remove from folder action (moves back to Assorted Workspaces) */}
                              {isWorkspace &&
                                item.workspaceId &&
                                activeFolder !== STARRED_FOLDER &&
                                item.folder !== ASSORTED_FOLDER && (
                                  <button
                                    type="button"
                                    onClick={() => onRemoveWorkspaceFromFolder?.(item.workspaceId!)}
                                    className={`p-1 rounded-lg transition cursor-pointer ${
                                      darkMode
                                        ? 'text-slate-400 hover:text-amber-300 hover:bg-amber-500/10'
                                        : 'text-slate-500 hover:text-amber-700 hover:bg-amber-500/15'
                                    }`}
                                    title="Remove workspace from folder (moves to Assorted Workspaces)"
                                  >
                                    <FolderMinus className="w-3.5 h-3.5" />
                                  </button>
                                )}

                              {/* Edit workspace title & description */}
                              {isWorkspace && wsData && onUpdateWorkspace && (
                                <button
                                  type="button"
                                  onClick={() => openEditWorkspaceModal(wsData)}
                                  className={`p-1 rounded-lg transition cursor-pointer ${
                                    darkMode
                                      ? 'text-slate-400 hover:text-amber-300 hover:bg-amber-500/15'
                                      : 'text-slate-500 hover:text-amber-700 hover:bg-amber-500/15'
                                  }`}
                                  title="Edit workspace title and description"
                                  aria-label={`Edit ${item.title}`}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Permanently delete workspace from library */}
                              {isWorkspace && wsData && (
                                <button
                                  type="button"
                                  onClick={() => setWorkspaceToDelete(wsData)}
                                  className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 transition cursor-pointer"
                                  title="Permanently delete workspace from library"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Star Toggle (adds/removes from Starred folder) */}
                              <button
                                type="button"
                                onClick={() => onToggleStar(item.id)}
                                className="p-1 rounded-lg transition cursor-pointer hover:bg-white/10"
                                style={{ color: item.star ? activePalette.primary : undefined }}
                                title={item.star ? 'Remove from Starred' : 'Add to Starred folder'}
                                aria-label={item.star ? 'Unstar project' : 'Star project'}
                              >
                                <Star
                                  className={`w-4 h-4 transition-transform active:scale-90 ${
                                    item.star
                                      ? 'fill-current scale-105'
                                      : darkMode
                                      ? 'text-slate-500 hover:text-white'
                                      : 'text-slate-400 hover:text-slate-900'
                                  }`}
                                />
                              </button>
                            </div>
                          </div>

                          <div>
                            <h3
                              className={`text-base font-bold tracking-tight line-clamp-1 transition-colors ${
                                darkMode
                                  ? 'text-white group-hover:text-cyan-300'
                                  : 'text-slate-900 group-hover:text-slate-950'
                              }`}
                            >
                              {item.title}
                            </h3>
                            {activeFolder === STARRED_FOLDER && item.folder && (
                              <div
                                className={`mt-1 flex items-center gap-1 text-[10px] font-mono truncate ${
                                  darkMode ? 'text-slate-400' : 'text-slate-500'
                                }`}
                              >
                                <Folder
                                  className="w-2.5 h-2.5 shrink-0"
                                  style={{ color: getReadableAccentTextColor(activePalette.primary, darkMode) }}
                                />
                                <span className="truncate">{item.folder}</span>
                              </div>
                            )}
                            <p
                              className={`text-xs mt-1 line-clamp-2 leading-relaxed ${
                                darkMode ? 'text-slate-400' : 'text-slate-600'
                              }`}
                            >
                              {item.description}
                            </p>
                          </div>

                          {/* Synchronized Workspace Stats Deck */}
                          {isWorkspace && wsData && (
                            <div
                              className={`p-2.5 rounded-xl border flex items-center justify-between text-[11px] font-mono ${
                                darkMode ? 'bg-slate-950/40 border-white/10 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
                              }`}
                            >
                              <span className="flex items-center gap-1" title="Sources in Aether Studio">
                                <BookOpen
                                  className="w-3.5 h-3.5"
                                  style={{ color: getReadableAccentTextColor(activePalette.primary, darkMode) }}
                                />
                                <span>{wsData.sources?.length || 0} src</span>
                              </span>
                              <span className="flex items-center gap-1" title="Notebooks in Aether-Note">
                                <FileText className={`w-3.5 h-3.5 ${darkMode ? 'text-cyan-400' : 'text-cyan-600'}`} />
                                <span>{wsData.notebooks?.length || 0} nb</span>
                              </span>
                              <span className="flex items-center gap-1" title="Gemini chats">
                                <Bot className={`w-3.5 h-3.5 ${darkMode ? 'text-emerald-400' : 'text-emerald-600'}`} />
                                <span>{wsData.conversations?.length || 0} chats</span>
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Footer Row */}
                        <div
                          className={`pt-3 border-t flex items-center justify-between text-xs relative z-20 ${
                            darkMode ? 'border-white/10 text-slate-400' : 'border-slate-300/65 text-slate-500'
                          }`}
                        >
                          <span className="font-mono text-[11px]">{item.updatedAt}</span>
                          <span className="flex items-center gap-1 text-[11px] font-bold group-hover:translate-x-0.5 transition-transform">
                            <span>Open</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            </>
          )}
        </motion.div>
      </div>

      {/* Create Folder / Branch Folder Modal */}
      <AnimatePresence>
        {showNewFolderModal && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
            <motion.div
              {...MODAL_BACKDROP_MOTION}
              className="fixed inset-0 bg-black/70 backdrop-blur-md"
              onClick={() => setShowNewFolderModal(false)}
            />
            <motion.div
              {...MODAL_PANEL_MOTION}
              className={`relative w-full max-w-md rounded-3xl p-6 border shadow-2xl z-10 space-y-4 acrylic-glass-panel ${
                darkMode ? 'bg-slate-900/95 border-white/20 text-slate-100' : 'bg-white/95 border-slate-300 text-slate-900'
              }`}
              style={{
                borderColor: `${activePalette.primary}60`,
                boxShadow: `0 24px 64px -12px rgba(0,0,0,0.7), 0 0 32px ${activePalette.primary}25`,
              }}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold flex items-center gap-2">
                  {newFolderParent ? (
                    <GitBranch className="w-5 h-5" style={{ color: activePalette.primary }} />
                  ) : (
                    <FolderPlus className="w-5 h-5" style={{ color: activePalette.primary }} />
                  )}
                  <span>{newFolderParent ? 'Create Branch Folder' : 'Create New Folder'}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowNewFolderModal(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateFolder} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    Folder Name
                  </label>
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder={newFolderParent ? 'e.g. Dynamic Programming' : 'e.g. Theoretical Computer Science'}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none focus:ring-2 ${
                      darkMode ? 'bg-slate-950/70 border-white/15 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                    style={{ borderColor: `${activePalette.primary}50` }}
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    Branch Under Parent Folder (Optional)
                  </label>
                  <select
                    value={newFolderParent}
                    onChange={(e) => setNewFolderParent(e.target.value)}
                    className={`w-full px-3 py-2.5 rounded-xl border text-xs focus:outline-none cursor-pointer ${
                      darkMode ? 'bg-slate-950/70 border-white/15 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    <option value="">None (Top-Level Folder)</option>
                    {normalizedCustomFolders.map((folderPath) => (
                      <option key={folderPath} value={folderPath}>
                        {folderPath}
                      </option>
                    ))}
                  </select>
                  {newFolderParent && (
                    <p className="text-[11px] text-slate-400 mt-1.5 font-mono truncate">
                      Path: {newFolderParent} / {newFolderName.trim() || '...'}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowNewFolderModal(false)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                      darkMode ? 'border-white/10 text-slate-300 hover:bg-white/5' : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newFolderName.trim()}
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                    className="px-5 py-2 rounded-xl text-xs font-bold text-slate-950 shadow-md hover:scale-105 active:scale-95 transition disabled:opacity-50 cursor-pointer"
                  >
                    {newFolderParent ? 'Create Branch' : 'Create Folder'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Folder Modal (Rename & Move/Re-branch) */}
      <AnimatePresence>
        {editingFolderPath && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
            <motion.div
              {...MODAL_BACKDROP_MOTION}
              className="fixed inset-0 bg-black/70 backdrop-blur-md"
              onClick={() => setEditingFolderPath(null)}
            />
            <motion.div
              {...MODAL_PANEL_MOTION}
              className={`relative w-full max-w-md rounded-3xl p-6 border shadow-2xl z-10 space-y-4 acrylic-glass-panel ${
                darkMode ? 'bg-slate-900/95 border-white/20 text-slate-100' : 'bg-white/95 border-slate-300 text-slate-900'
              }`}
              style={{
                borderColor: `${activePalette.primary}60`,
                boxShadow: `0 24px 64px -12px rgba(0,0,0,0.7), 0 0 32px ${activePalette.primary}25`,
              }}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Pencil className="w-4 h-4" style={{ color: activePalette.primary }} />
                  <span>Edit Folder</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingFolderPath(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveEditedFolder} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    Folder Name
                  </label>
                  <input
                    type="text"
                    value={editFolderLeaf}
                    onChange={(e) => {
                      setEditFolderLeaf(e.target.value);
                      setEditFolderError(null);
                    }}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none focus:ring-2 ${
                      darkMode ? 'bg-slate-950/70 border-white/15 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                    style={{ borderColor: `${activePalette.primary}50` }}
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    Parent Folder (Move or Branch)
                  </label>
                  <select
                    value={editFolderParent}
                    onChange={(e) => {
                      setEditFolderParent(e.target.value);
                      setEditFolderError(null);
                    }}
                    className={`w-full px-3 py-2.5 rounded-xl border text-xs focus:outline-none cursor-pointer ${
                      darkMode ? 'bg-slate-950/70 border-white/15 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    <option value="">None (Top-Level Folder)</option>
                    {validEditParentOptions.map((folderPath) => (
                      <option key={folderPath} value={folderPath}>
                        {folderPath}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400 mt-1.5 font-mono truncate">
                    Result: {editFolderParent ? `${editFolderParent} / ` : ''}{editFolderLeaf.trim() || '...'}
                  </p>
                </div>

                {editFolderError && (
                  <p className="text-xs text-rose-400 font-medium">{editFolderError}</p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingFolderPath(null)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                      darkMode ? 'border-white/10 text-slate-300 hover:bg-white/5' : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!editFolderLeaf.trim()}
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                    className="px-5 py-2 rounded-xl text-xs font-bold text-slate-950 shadow-md hover:scale-105 active:scale-95 transition disabled:opacity-50 cursor-pointer"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add / Link Workspace to Folder Modal */}
      <AnimatePresence>
        {showAddWorkspaceModal && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
            <motion.div
              {...MODAL_BACKDROP_MOTION}
              className="fixed inset-0 bg-black/70 backdrop-blur-md"
              onClick={() => setShowAddWorkspaceModal(false)}
            />
            <motion.div
              {...MODAL_PANEL_MOTION}
              className={`relative w-full max-w-lg rounded-3xl p-6 border shadow-2xl z-10 space-y-4 acrylic-glass-panel ${
                darkMode ? 'bg-slate-900/95 border-white/20 text-slate-100' : 'bg-white/95 border-slate-300 text-slate-900'
              }`}
              style={{
                borderColor: `${activePalette.primary}60`,
                boxShadow: `0 24px 64px -12px rgba(0,0,0,0.7), 0 0 32px ${activePalette.primary}25`,
              }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div
                    className="w-8 h-8 rounded-xl flex items-center justify-center shadow-xs"
                    style={{ backgroundColor: `${activePalette.primary}25`, color: activePalette.primary }}
                  >
                    {currentFolderTarget === STARRED_FOLDER ? (
                      <Star className="w-4 h-4 fill-current" />
                    ) : (
                      <Layers className="w-4 h-4 stroke-[2.5]" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold">
                      {currentFolderTarget === STARRED_FOLDER ? 'Add Workspace to Starred' : 'Attach Workspace to Folder'}
                    </h3>
                    <p className="text-xs text-slate-400">
                      Target: <span className="text-white font-semibold">"{currentFolderTarget}"</span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAddWorkspaceModal(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* List of workspaces */}
              <div className="space-y-2.5 max-h-80 overflow-y-auto no-scrollbar pr-1">
                {workspaces.map((ws) => {
                  const isAlreadyInThisFolder =
                    currentFolderTarget === STARRED_FOLDER
                      ? Boolean(ws.starred)
                      : ws.folder === currentFolderTarget;

                  return (
                    <div
                      key={ws.id}
                      className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition ${
                        darkMode
                          ? 'bg-slate-950/40 border-white/10 hover:border-white/20'
                          : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className={`text-xs font-bold truncate ${darkMode ? 'text-white' : 'text-slate-900'}`}>{ws.name}</h4>
                          <span className="text-[10px] font-mono text-slate-400 px-1.5 py-0.5 rounded bg-white/5 border border-white/10 truncate max-w-[160px]">
                            {ws.folder || ASSORTED_FOLDER}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-400">
                          <span>{ws.sources?.length || 0} sources</span>
                          <span>·</span>
                          <span>{ws.notebooks?.length || 0} notebooks</span>
                          <span>·</span>
                          <span>{ws.conversations?.length || 0} chats</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (!isAlreadyInThisFolder && onAssignWorkspaceToFolder) {
                              onAssignWorkspaceToFolder(ws.id, currentFolderTarget);
                            }
                            setShowAddWorkspaceModal(false);
                          }}
                          style={
                            isAlreadyInThisFolder
                              ? undefined
                              : {
                                  backgroundColor: `${activePalette.primary}25`,
                                  borderColor: `${activePalette.primary}60`,
                                  color: darkMode ? '#ffffff' : activePalette.primary,
                                }
                          }
                          className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1 transition ${
                            isAlreadyInThisFolder
                              ? 'bg-white/5 border-white/10 text-slate-400 cursor-default'
                              : 'hover:scale-105 shadow-sm cursor-pointer'
                          }`}
                        >
                          {isAlreadyInThisFolder ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span>{currentFolderTarget === STARRED_FOLDER ? 'Starred' : 'In Folder'}</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3 h-3" />
                              <span>{currentFolderTarget === STARRED_FOLDER ? 'Star' : 'Add'}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}

                {workspaces.length === 0 && (
                  <p className="text-xs text-slate-400 text-center py-6">
                    No existing workspaces found. Click below to create a new one!
                  </p>
                )}
              </div>

              {/* Quick Create New Workspace inside this Folder */}
              <div className="pt-2 border-t border-white/10 flex justify-between items-center">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddWorkspaceModal(false);
                    onCreateWorkspaceInFolder?.(currentFolderTarget);
                  }}
                  style={{
                    backgroundColor: `${activePalette.primary}25`,
                    borderColor: `${activePalette.primary}60`,
                    color: darkMode ? '#ffffff' : activePalette.primary,
                  }}
                  className="w-full py-2.5 rounded-2xl border text-xs font-bold flex items-center justify-center gap-1.5 transition hover:scale-[1.01] shadow-md cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>Create Brand New Workspace in "{getFolderLeafName(currentFolderTarget)}"</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Folder Full-Viewport Confirmation Modal */}
      <AnimatePresence>
        {folderToDelete && (
          <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
            <motion.div
              {...MODAL_BACKDROP_MOTION}
              className="fixed inset-0 bg-black/75 backdrop-blur-md"
              onClick={() => setFolderToDelete(null)}
            />
            <motion.div
              {...MODAL_PANEL_MOTION}
              className={`relative w-full max-w-md rounded-3xl p-6 border shadow-2xl z-10 space-y-4 acrylic-glass-panel ${
                darkMode ? 'bg-slate-900/95 border-rose-500/30 text-slate-100' : 'bg-white border-rose-300 text-slate-900'
              }`}
              style={{
                boxShadow: '0 24px 64px -12px rgba(225, 29, 72, 0.25)',
              }}
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Delete Folder</h3>
                  <p className="text-xs text-slate-400">Permanently remove folder grouping</p>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-300">
                Are you sure you want to delete the folder <span className="font-bold text-white">"{folderToDelete}"</span>
                {normalizedCustomFolders.some((f) => isDescendantFolder(f, folderToDelete))
                  ? ' and its nested branch folders'
                  : ''}
                ? Any workspaces and items inside will be safely moved to{' '}
                <span className="text-cyan-300 font-semibold">
                  {getParentFolderPath(folderToDelete) || ASSORTED_FOLDER}
                </span>
                .
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setFolderToDelete(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-white/10 text-slate-300 hover:bg-white/5 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteFolder}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-900/50 transition cursor-pointer"
                >
                  Delete Folder
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Workspace Title & Description Liquid Glass Modal */}
      <AnimatePresence>
        {workspaceToEdit && (
          <div className="fixed inset-0 z-[85] flex items-center justify-center p-4" data-lenis-prevent>
            <motion.div
              {...MODAL_BACKDROP_MOTION}
              className="fixed inset-0 bg-black/60 backdrop-blur-md cursor-pointer"
              onClick={() => setWorkspaceToEdit(null)}
            />
            <motion.div
              {...MODAL_PANEL_MOTION}
              onClick={(e) => e.stopPropagation()}
              className={`creation-frost-panel relative w-full max-w-md overflow-hidden rounded-3xl p-6 shadow-2xl z-10 ${
                darkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
              style={{
                borderColor: `${activePalette.primary}65`,
                boxShadow: darkMode
                  ? `0 28px 72px -14px rgba(0,0,0,0.75), 0 0 34px ${activePalette.primary}26`
                  : `0 26px 64px -14px rgba(15,23,42,0.22), 0 0 28px ${activePalette.primary}22`,
              }}
            >
              <div className="liquidglass pointer-events-none absolute inset-0 z-0" aria-hidden="true" />
              <div className="relative z-10 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center border shrink-0 shadow-md"
                      style={{
                        backgroundColor: `${activePalette.primary}22`,
                        borderColor: `${activePalette.primary}50`,
                        color: activePalette.primary,
                      }}
                    >
                      <Pencil className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold leading-tight">Edit Workspace</h3>
                      <p className={`text-xs truncate ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                        Update title and description
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWorkspaceToEdit(null)}
                    className={`p-1.5 rounded-xl transition cursor-pointer ${
                      darkMode ? 'text-slate-400 hover:text-white hover:bg-white/10' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                    }`}
                    aria-label="Close Edit Workspace modal"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleSaveEditedWorkspace} className="space-y-4">
                  <div>
                    <label
                      htmlFor="library-edit-workspace-title"
                      className={`block text-xs font-semibold mb-1.5 ${
                        darkMode ? 'text-slate-300' : 'text-slate-700'
                      }`}
                    >
                      Workspace Title
                    </label>
                    <input
                      id="library-edit-workspace-title"
                      type="text"
                      value={editWorkspaceTitle}
                      onChange={(e) => setEditWorkspaceTitle(e.target.value)}
                      placeholder="Enter workspace title..."
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-xs transition focus:outline-none focus:ring-2 ${
                        darkMode
                          ? 'bg-slate-950/60 border-white/15 text-white placeholder:text-slate-500'
                          : 'bg-white/85 border-slate-300 text-slate-900 placeholder:text-slate-400'
                      }`}
                      style={{
                        borderColor: `${activePalette.primary}58`,
                        ['--tw-ring-color' as string]: `${activePalette.primary}50`,
                      }}
                      autoFocus
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="library-edit-workspace-description"
                      className={`block text-xs font-semibold mb-1.5 ${
                        darkMode ? 'text-slate-300' : 'text-slate-700'
                      }`}
                    >
                      Description{' '}
                      <span className={darkMode ? 'text-slate-500 font-normal' : 'text-slate-400 font-normal'}>
                        (optional)
                      </span>
                    </label>
                    <textarea
                      id="library-edit-workspace-description"
                      rows={3}
                      value={editWorkspaceDescription}
                      onChange={(e) => setEditWorkspaceDescription(e.target.value)}
                      placeholder="Outline key topics, study goals, or source context..."
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-xs transition focus:outline-none focus:ring-2 resize-none ${
                        darkMode
                          ? 'bg-slate-950/60 border-white/15 text-white placeholder:text-slate-500'
                          : 'bg-white/85 border-slate-300 text-slate-900 placeholder:text-slate-400'
                      }`}
                      style={{
                        borderColor: `${activePalette.primary}58`,
                        ['--tw-ring-color' as string]: `${activePalette.primary}50`,
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setWorkspaceToEdit(null)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        darkMode
                          ? 'border-white/12 text-slate-300 hover:bg-white/8'
                          : 'border-slate-300 text-slate-700 hover:bg-slate-100/80'
                      }`}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={!editWorkspaceTitle.trim()}
                      style={{
                        background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      }}
                      className="px-5 py-2 rounded-xl text-xs font-bold text-slate-950 shadow-md hover:scale-[1.03] active:scale-[0.97] transition disabled:opacity-45 disabled:hover:scale-100 cursor-pointer"
                    >
                      Save Changes
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Workspace Permanently Full-Viewport Confirmation Modal */}
      <AnimatePresence>
        {workspaceToDelete && (
          <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
            <motion.div
              {...MODAL_BACKDROP_MOTION}
              className="fixed inset-0 bg-black/75 backdrop-blur-md"
              onClick={() => setWorkspaceToDelete(null)}
            />
            <motion.div
              {...MODAL_PANEL_MOTION}
              className={`relative w-full max-w-md rounded-3xl p-6 border shadow-2xl z-10 space-y-4 acrylic-glass-panel ${
                darkMode ? 'bg-slate-900/95 border-rose-500/30 text-slate-100' : 'bg-white border-rose-300 text-slate-900'
              }`}
              style={{
                boxShadow: '0 24px 64px -12px rgba(225, 29, 72, 0.25)',
              }}
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Permanently Delete Workspace</h3>
                  <p className="text-xs text-slate-400">Irreversible action</p>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-300">
                Are you sure you want to permanently delete workspace <span className="font-bold text-white">"{workspaceToDelete.name}"</span>? All associated sources, Aether-Note canvas blocks, and Gemini dialogs will be deleted.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setWorkspaceToDelete(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-white/10 text-slate-300 hover:bg-white/5 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteWorkspace}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-900/50 transition cursor-pointer"
                >
                  Delete Permanently
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Import Exported Folder / Workspace Modal */}
      <AnimatePresence>
        {showImportModal && (
          <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
            <motion.div
              {...MODAL_BACKDROP_MOTION}
              className="fixed inset-0 bg-black/75 backdrop-blur-md"
              onClick={() => {
                if (!isImportingFile) {
                  setShowImportModal(false);
                  resetImportModalState();
                }
              }}
            />
            <motion.div
              {...MODAL_PANEL_MOTION}
              className={`relative w-full max-w-lg rounded-3xl p-6 border shadow-2xl z-10 space-y-4 acrylic-glass-panel ${
                darkMode ? 'bg-slate-900/95 border-white/15 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
              }`}
              style={{
                borderColor: `${activePalette.primary}45`,
                boxShadow: darkMode
                  ? `0 28px 70px -16px rgba(0,0,0,0.75), 0 0 28px ${activePalette.primary}22`
                  : `0 24px 60px -14px rgba(15,23,42,0.18), 0 0 20px ${activePalette.primary}18`,
              }}
            >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: `${activePalette.primary}20`,
                    color: activePalette.primary,
                  }}
                >
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Import Folder or Workspace</h3>
                  <p className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Restore encrypted projects, nested branches, notes &amp; sources (.aet)
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isImportingFile}
                onClick={() => {
                  setShowImportModal(false);
                  resetImportModalState();
                }}
                className={`p-1.5 rounded-xl transition cursor-pointer ${
                  darkMode ? 'text-slate-400 hover:bg-white/10 hover:text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                }`}
                aria-label="Close import modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              ref={importFileInputRef}
              type="file"
              accept=".aet,.json,application/json,application/octet-stream"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleReadImportFile(file);
              }}
            />

            {/* Dropzone */}
            <div
              onClick={() => importFileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!isImportDragOver) setIsImportDragOver(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setIsImportDragOver(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsImportDragOver(false);
                const file = e.dataTransfer?.files?.[0];
                if (file) void handleReadImportFile(file);
              }}
              className={`rounded-2xl border-2 border-dashed p-5 text-center transition cursor-pointer ${
                isImportDragOver
                  ? darkMode
                    ? 'bg-white/10 border-amber-400'
                    : 'bg-amber-50/70 border-amber-500'
                  : darkMode
                  ? 'bg-slate-950/40 border-white/15 hover:border-white/30'
                  : 'bg-slate-50 border-slate-300 hover:border-slate-400'
              }`}
              style={isImportDragOver ? { borderColor: activePalette.primary } : undefined}
            >
              <Upload
                className="w-6 h-6 mx-auto mb-2"
                style={{ color: activePalette.primary }}
              />
              <p className="text-xs font-semibold">
                {importFileName ? `Selected: ${importFileName}` : 'Click to choose or drop an exported .aet file'}
              </p>
              <p className={`text-[11px] mt-1 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                Supports encrypted .aet workspaces, folders, assets &amp; legacy .json backups
              </p>
            </div>

            {lockedImportBytes && (
              <form
                onSubmit={(e) => void handleUnlockLibraryImport(e)}
                className={`rounded-2xl border p-3.5 space-y-2.5 text-xs ${
                  darkMode
                    ? 'bg-slate-950/70 border-amber-500/35 text-slate-200'
                    : 'bg-amber-50/70 border-amber-300 text-slate-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 shrink-0 text-amber-400" />
                  <span className="font-semibold truncate">
                    Passphrase required to unlock {lockedImportBytes.filename}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 flex items-center">
                    <input
                      type={showImportPassphrase ? 'text' : 'password'}
                      value={importPassphrase}
                      onChange={(e) => setImportPassphrase(e.target.value)}
                      placeholder="Enter .aet passphrase..."
                      autoFocus
                      className={`w-full pr-8 pl-3 py-1.5 rounded-xl text-xs border outline-none transition ${
                        darkMode
                          ? 'bg-slate-900 border-white/15 text-slate-100 placeholder-slate-500'
                          : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowImportPassphrase((p) => !p)}
                      className={`absolute right-2 p-0.5 rounded cursor-pointer ${
                        darkMode ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'
                      }`}
                      aria-label={showImportPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                    >
                      {showImportPassphrase ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={isDecryptingImport}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      color: '#0f172a',
                    }}
                  >
                    {isDecryptingImport ? 'Decrypting...' : 'Decrypt'}
                  </button>
                </div>
              </form>
            )}

            {/* Validation Preview */}
            {parsedImport && (
              <div
                className={`rounded-2xl border p-3.5 space-y-2.5 text-xs ${
                  darkMode ? 'bg-slate-950/55 border-white/10' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold flex items-center gap-1.5 text-emerald-400">
                    <Check className="w-4 h-4" />
                    <span>Valid Export Ready to Import</span>
                  </span>
                  <span className={`text-[10px] font-mono ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    {parsedImport.backup.exportScope === 'workspace'
                      ? 'Standalone Workspace'
                      : `${parsedImport.backup.data.workspaces.length} workspace${
                          parsedImport.backup.data.workspaces.length === 1 ? '' : 's'
                        }${
                          parsedImport.backup.data.folders.filter((f) => !isReservedFolder(f)).length > 0
                            ? ` · ${parsedImport.backup.data.folders.filter((f) => !isReservedFolder(f)).length} folder${
                                parsedImport.backup.data.folders.filter((f) => !isReservedFolder(f)).length === 1 ? '' : 's'
                              }`
                            : ''
                        }`}
                  </span>
                </div>

                {/* Folder preview chips (hidden for standalone workspace exports) */}
                {parsedImport.backup.exportScope !== 'workspace' &&
                  parsedImport.backup.data.folders.filter((f) => !isReservedFolder(f)).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {parsedImport.backup.data.folders
                      .filter((f) => !isReservedFolder(f))
                      .slice(0, 6)
                      .map((f) => (
                        <span
                          key={f}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-mono border ${
                            darkMode
                              ? 'bg-white/5 border-white/10 text-slate-300'
                              : 'bg-white border-slate-200 text-slate-700'
                          }`}
                        >
                          <Folder className="w-2.5 h-2.5" style={{ color: activePalette.primary }} />
                          <span className="truncate max-w-[180px]">{f}</span>
                        </span>
                      ))}
                  </div>
                )}

                {/* Workspace preview chips */}
                {parsedImport.backup.data.workspaces.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {parsedImport.backup.data.workspaces.slice(0, 6).map((ws) => (
                      <span
                        key={ws.id}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold border ${
                          darkMode
                            ? 'bg-cyan-500/10 border-cyan-500/25 text-cyan-200'
                            : 'bg-cyan-50 border-cyan-200 text-cyan-900'
                        }`}
                      >
                        <Layers className="w-2.5 h-2.5" />
                        <span className="truncate max-w-[160px]">{ws.name}</span>
                      </span>
                    ))}
                    {parsedImport.backup.data.workspaces.length > 6 && (
                      <span className="text-[10px] font-mono text-slate-400 self-center">
                        +{parsedImport.backup.data.workspaces.length - 6} more
                      </span>
                    )}
                  </div>
                )}

                {/* Optional placement inside current folder */}
                {activeFolder !== 'all' && !isReservedFolder(activeFolder) && (
                  <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={importIntoCurrentFolder}
                      onChange={(e) => setImportIntoCurrentFolder(e.target.checked)}
                      className="rounded border-white/20 accent-amber-500"
                    />
                    <span className={darkMode ? 'text-slate-300' : 'text-slate-700'}>
                      Place imported items inside <strong className="font-semibold">"{activeFolder}"</strong>
                    </span>
                  </label>
                )}

                {/* Conflict mode if matching workspace IDs already exist */}
                {importedConflictCount > 0 && (
                  <div className="pt-1.5 border-t border-white/10 space-y-1.5">
                    <p className={`text-[11px] ${darkMode ? 'text-amber-300' : 'text-amber-800'}`}>
                      {importedConflictCount} imported workspace{importedConflictCount === 1 ? '' : 's'} already exist in your Library:
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setImportConflictMode('merge')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                          importConflictMode === 'merge'
                            ? 'border-transparent text-slate-950'
                            : darkMode
                            ? 'border-white/15 text-slate-300 hover:bg-white/10'
                            : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                        style={
                          importConflictMode === 'merge'
                            ? { backgroundColor: activePalette.primary }
                            : undefined
                        }
                      >
                        Update Existing
                      </button>
                      <button
                        type="button"
                        onClick={() => setImportConflictMode('duplicate')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                          importConflictMode === 'duplicate'
                            ? 'border-transparent text-slate-950'
                            : darkMode
                            ? 'border-white/15 text-slate-300 hover:bg-white/10'
                            : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                        style={
                          importConflictMode === 'duplicate'
                            ? { backgroundColor: activePalette.primary }
                            : undefined
                        }
                      >
                        Import as New Copy
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {importError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{importError}</span>
              </div>
            )}

            {importSuccessMsg && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>{importSuccessMsg}</span>
              </div>
            )}

            <div className={`flex items-center justify-end gap-2.5 pt-3 border-t ${darkMode ? 'border-white/10' : 'border-slate-200'}`}>
              <button
                type="button"
                disabled={isImportingFile}
                onClick={() => {
                  setShowImportModal(false);
                  resetImportModalState();
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  darkMode
                    ? 'border-white/10 text-slate-300 hover:bg-white/5'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!parsedImport || isImportingFile || Boolean(importSuccessMsg)}
                onClick={handleConfirmLibraryImport}
                className="px-4 py-2 rounded-xl text-xs font-bold shadow-lg transition flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  color: '#0f172a',
                }}
              >
                {isImportingFile ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Importing...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import to Library</span>
                  </>
                )}
              </button>
            </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Selective Workspace Export Modal (4 granular categories; Eclipse chats remain unsharable) */}
      <AnimatePresence>
        {workspaceExportTarget && (() => {
          const ws = workspaceExportTarget.workspace;
          const geminiConvCount = ws.conversations?.length || 0;
          const geminiMsgCount = (ws.conversations || []).reduce(
            (sum, c) => sum + (c.messages?.length || 0),
            0
          );
          const notebookChatCount = ws.chatMessages?.length || 0;
          const notebookSourceCount = ws.sources?.length || 0;
          const aetherNotebookCount = ws.notebooks?.length || 0;
          const aetherPageCount = (ws.notebooks || []).reduce(
            (sum, nb) =>
              sum +
              (nb.sections || []).reduce((secSum, sec) => secSum + (sec.pages?.length || 0), 0),
            0
          );

          const selectedCount = [
            exportOptions.includeGeminiChats,
            exportOptions.includeNotebookChats,
            exportOptions.includeNotebookSources,
            exportOptions.includeAetherNotes,
          ].filter(Boolean).length;

          const allSelected = selectedCount === 4;

          const optionRows: Array<{
            key: keyof WorkspaceExportOptions;
            title: string;
            subtitle: string;
            countLabel: string;
            icon: React.ReactNode;
          }> = [
            {
              key: 'includeGeminiChats',
              title: 'Gemini Chats',
              subtitle: 'Full AI conversations & prompt threads',
              countLabel:
                geminiConvCount > 0
                  ? `${geminiConvCount} chat${geminiConvCount === 1 ? '' : 's'} · ${geminiMsgCount} msg${geminiMsgCount === 1 ? '' : 's'}`
                  : 'Empty',
              icon: <Bot className="w-4 h-4" />,
            },
            {
              key: 'includeNotebookChats',
              title: 'Aether Studio Chats',
              subtitle: 'Grounded Q&A history in Aether Studio',
              countLabel:
                notebookChatCount > 0
                  ? `${notebookChatCount} message${notebookChatCount === 1 ? '' : 's'}`
                  : 'Empty',
              icon: <MessageSquare className="w-4 h-4" />,
            },
            {
              key: 'includeNotebookSources',
              title: 'Aether Studio Sources',
              subtitle: 'Uploaded PDFs, documents, excerpts & references',
              countLabel:
                notebookSourceCount > 0
                  ? `${notebookSourceCount} source${notebookSourceCount === 1 ? '' : 's'}`
                  : 'Empty',
              icon: <BookOpen className="w-4 h-4" />,
            },
            {
              key: 'includeAetherNotes',
              title: 'Aether-Notes',
              subtitle: 'Notebooks, sections, pages, tables & canvas blocks',
              countLabel:
                aetherPageCount > 0
                  ? `${aetherNotebookCount} notebook${aetherNotebookCount === 1 ? '' : 's'} · ${aetherPageCount} page${aetherPageCount === 1 ? '' : 's'}`
                  : 'Empty',
              icon: <FileText className="w-4 h-4" />,
            },
          ];

          return (
            <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 bg-black/72 backdrop-blur-md"
                onClick={() => {
                  if (!exportCompleteInfo) setWorkspaceExportTarget(null);
                }}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.94, y: 14, filter: 'blur(6px)' }}
                animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, scale: 0.96, y: 8, filter: 'blur(4px)' }}
                transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.72 }}
                className={`relative w-full max-w-md rounded-3xl p-6 border shadow-2xl z-10 space-y-4 acrylic-glass-panel ${
                  darkMode
                    ? 'bg-slate-900/95 border-white/15 text-slate-100'
                    : 'bg-white border-slate-200 text-slate-900'
                }`}
                style={{
                  borderColor: `${activePalette.primary}45`,
                  boxShadow: darkMode
                    ? `0 28px 70px -16px rgba(0,0,0,0.75), 0 0 0 1px ${activePalette.primary}20`
                    : `0 24px 60px -14px rgba(15,23,42,0.18), 0 0 0 1px ${activePalette.primary}25`,
                }}
              >
                {/* Header */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: `${activePalette.primary}20`,
                        color: activePalette.primary,
                      }}
                    >
                      <Download className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold leading-tight">Export Workspace</h3>
                      <p
                        className={`text-xs truncate ${
                          darkMode ? 'text-slate-400' : 'text-slate-500'
                        }`}
                        title={ws.name}
                      >
                        {ws.name}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWorkspaceExportTarget(null)}
                    className={`p-1.5 rounded-xl transition cursor-pointer shrink-0 ${
                      darkMode
                        ? 'text-slate-400 hover:bg-white/10 hover:text-white'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                    aria-label="Close export modal"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Selection Header */}
                <div className="flex items-center justify-between text-[11px] pt-0.5">
                  <span className={darkMode ? 'text-slate-400 font-medium' : 'text-slate-500 font-medium'}>
                    Choose what to include
                  </span>
                  <div className="flex items-center gap-2.5">
                    <span className={`font-mono tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      {selectedCount}/4 selected
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextVal = !allSelected;
                        setExportOptions({
                          includeGeminiChats: nextVal,
                          includeNotebookChats: nextVal,
                          includeNotebookSources: nextVal,
                          includeAetherNotes: nextVal,
                        });
                      }}
                      className="font-semibold transition hover:underline cursor-pointer"
                      style={{ color: activePalette.primary }}
                    >
                      {allSelected ? 'Clear all' : 'Select all'}
                    </button>
                  </div>
                </div>

                {/* 4 Selective Export Options */}
                <div className="space-y-2">
                  {optionRows.map((opt, idx) => {
                    const checked = exportOptions[opt.key];
                    return (
                      <motion.button
                        key={opt.key}
                        type="button"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          delay: idx * 0.035,
                          duration: 0.2,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        onClick={() =>
                          setExportOptions((prev) => ({
                            ...prev,
                            [opt.key]: !prev[opt.key],
                          }))
                        }
                        className={`w-full p-3 rounded-2xl border text-left flex items-center gap-3 transition-all duration-150 cursor-pointer active:scale-[0.99] ${
                          checked
                            ? darkMode
                              ? 'bg-white/[0.06] text-white'
                              : 'bg-slate-50 text-slate-900'
                            : darkMode
                            ? 'bg-slate-950/35 border-white/8 text-slate-400 hover:border-white/20 hover:bg-white/[0.03]'
                            : 'bg-white/60 border-slate-200/80 text-slate-500 hover:border-slate-300 hover:bg-slate-50/70'
                        }`}
                        style={
                          checked
                            ? {
                                borderColor: `${activePalette.primary}65`,
                                boxShadow: `0 6px 20px -10px ${activePalette.primary}55`,
                              }
                            : undefined
                        }
                      >
                        {/* Icon Container */}
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                            checked
                              ? ''
                              : darkMode
                              ? 'bg-white/5 text-slate-400'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                          style={
                            checked
                              ? {
                                  backgroundColor: `${activePalette.primary}22`,
                                  color: activePalette.primary,
                                }
                              : undefined
                          }
                        >
                          {opt.icon}
                        </div>

                        {/* Label & Live Count */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold truncate">{opt.title}</span>
                            <span
                              className={`text-[10px] font-mono tabular-nums shrink-0 ${
                                checked
                                  ? darkMode
                                    ? 'text-slate-300'
                                    : 'text-slate-600'
                                  : darkMode
                                  ? 'text-slate-500'
                                  : 'text-slate-400'
                              }`}
                            >
                              {opt.countLabel}
                            </span>
                          </div>
                          <p
                            className={`text-[11px] truncate mt-0.5 ${
                              darkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            {opt.subtitle}
                          </p>
                        </div>

                        {/* Animated Selection Checkbox */}
                        <div
                          className={`w-5 h-5 rounded-lg border flex items-center justify-center shrink-0 transition-all duration-150 ${
                            checked
                              ? 'border-transparent'
                              : darkMode
                              ? 'border-white/20 bg-transparent'
                              : 'border-slate-300 bg-white'
                          }`}
                          style={
                            checked
                              ? {
                                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                  color: '#0f172a',
                                }
                              : undefined
                          }
                        >
                          <AnimatePresence initial={false}>
                            {checked && (
                              <motion.span
                                initial={{ scale: 0.4, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.4, opacity: 0 }}
                                transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                                className="flex items-center justify-center"
                              >
                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>

                {/* Optional Encryption Passphrase for .aet Workspace Export */}
                <div
                  className={`rounded-2xl border px-3.5 py-2.5 space-y-2 ${
                    darkMode
                      ? 'bg-slate-950/55 border-white/10 text-slate-300'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2 text-[11px] font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                    <span>Optional .aet Passphrase Lock (leave blank for automatic secure encryption)</span>
                  </div>
                  <div className="relative flex items-center">
                    <input
                      type={showWorkspaceExportPassphrase ? 'text' : 'password'}
                      value={workspaceExportPassphrase}
                      onChange={(e) => setWorkspaceExportPassphrase(e.target.value)}
                      placeholder="Optional passphrase to lock this .aet file..."
                      className={`w-full pr-8 pl-3 py-1.5 rounded-xl text-xs border outline-none transition ${
                        darkMode
                          ? 'bg-slate-900 border-white/15 text-slate-100 placeholder-slate-500'
                          : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowWorkspaceExportPassphrase((p) => !p)}
                      className={`absolute right-2 p-0.5 rounded cursor-pointer ${
                        darkMode ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'
                      }`}
                      aria-label={showWorkspaceExportPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                    >
                      {showWorkspaceExportPassphrase ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Privacy & Standalone Scope Note */}
                <div
                  className={`rounded-2xl border px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] leading-relaxed ${
                    darkMode
                      ? 'bg-slate-950/50 border-white/8 text-slate-400'
                      : 'bg-slate-50 border-slate-200/80 text-slate-600'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                  <span>
                    Exports as an encrypted <span className="font-mono font-semibold">.aet</span> archive. Eclipse chats stay private and are never shared.
                  </span>
                </div>

                {/* Export Success Banner */}
                <AnimatePresence>
                  {exportCompleteInfo && (
                    <motion.div
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2"
                    >
                      <Check className="w-4 h-4 shrink-0 text-emerald-400" />
                      <span className="truncate">Exported {exportCompleteInfo}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Actions */}
                <div
                  className={`flex items-center justify-end gap-2.5 pt-3 border-t ${
                    darkMode ? 'border-white/10' : 'border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setWorkspaceExportTarget(null)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                      darkMode
                        ? 'border-white/10 text-slate-300 hover:bg-white/5'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={selectedCount === 0 || Boolean(exportCompleteInfo)}
                    onClick={handleConfirmWorkspaceExport}
                    className="px-4 py-2 rounded-xl text-xs font-bold shadow-lg transition flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:brightness-105 active:scale-[0.98]"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      color: '#0f172a',
                    }}
                  >
                    {exportCompleteInfo ? (
                      <>
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>Exported</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>Export Workspace (.aet)</span>
                      </>
                    )}
                  </button>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* Lifted Acrylic Glass Floating Drag Preview (GPU-composited via direct transform) */}
      {activeDrag &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={floatingDragCardRef}
            className={`fixed top-0 left-0 z-[220] pointer-events-none rounded-2xl md:rounded-3xl border-2 p-4 md:p-5 backdrop-blur-2xl select-none flex flex-col justify-between ${
              darkMode
                ? 'bg-slate-900/92 text-white'
                : 'bg-white/94 text-slate-900'
            }`}
            style={{
              width: activeDrag.width,
              minHeight: Math.min(activeDrag.height, 148),
              transform: `translate3d(${activeDrag.initialX}px, ${activeDrag.initialY}px, 0) scale(1.03)`,
              willChange: 'transform',
              borderColor: `${activePalette.primary}95`,
              boxShadow: darkMode
                ? `0 26px 60px -12px rgba(0,0,0,0.82), 0 0 34px -4px ${activePalette.primary}42, inset 0 1px 1px rgba(255,255,255,0.2)`
                : `0 24px 50px -12px rgba(15,23,42,0.24), 0 0 28px -4px ${activePalette.primary}34`,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-md"
                  style={{
                    backgroundColor: `${activePalette.primary}28`,
                    color: activePalette.primary,
                  }}
                >
                  {activeDrag.kind === 'branch' ? (
                    <GitBranch className="w-4.5 h-4.5" />
                  ) : activeDrag.kind === 'folder' ? (
                    <Folder className="w-4.5 h-4.5" />
                  ) : activeDrag.kind === 'workspace' ? (
                    <Layers className="w-4.5 h-4.5" />
                  ) : (
                    <FileText className="w-4.5 h-4.5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{activeDrag.title}</div>
                  <div
                    className={`text-[11px] font-mono truncate mt-0.5 ${
                      darkMode ? 'text-slate-400' : 'text-slate-600'
                    }`}
                  >
                    {dropTargetFolder
                      ? `Drop to move into "${dropTargetFolder.label}"`
                      : activeDrag.subtitle}
                  </div>
                </div>
              </div>
              <GripVertical className="w-4 h-4 shrink-0 opacity-70" style={{ color: activePalette.primary }} />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
});
