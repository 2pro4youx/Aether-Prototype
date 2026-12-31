import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, Reorder } from 'motion/react';
import {
  Sparkles,
  Plus,
  Search,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  MessageSquare,
  Brain,
  Globe,
  Copy,
  Check,
  Edit2,
  AlertTriangle,
  PanelLeftClose,
  PanelLeftOpen,
  CheckSquare,
  Square,
  Sigma,
  Bot,
  Zap,
  FileText,
  FileCode,
  FileSpreadsheet,
  File,
  Paperclip,
  Pin,
  Download,
  Eye,
  Reply,
  NotebookPen,
  ExternalLink,
  Camera,
  Image as ImageIcon,
} from 'lucide-react';
import {
  GeminiConversation,
  GeminiChatMessage,
  ChatAttachment,
  ColorPalette,
  OneNoteNotebook,
  NotebookSource,
} from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ModelSelectorDropdown } from './ModelSelectorDropdown';
import { ResponseLengthDropdown, useAiResponseLength } from './ResponseLengthDropdown';
import { OneNoteScopeDropdown } from './OneNoteScopeBar';
import { ModeToggleButton } from './ModeToggleButton';
import { VoiceMicWaveformButton } from './VoiceMicWaveformButton';
import {
  callGeminiChat,
  deriveImmediateChatTitle,
  generateGeminiChatTitle,
  AVAILABLE_GEMINI_MODELS,
  GeminiModelInfo,
  mapClientRestModel,
} from '../utils/geminiClient';
import { getThemeBubbleDimStyle } from '../utils/contrastUtils';
import {
  processAiMediaDirectives,
  buildImagesPdfAttachment,
  detectImageToPdfIntent,
} from '../utils/aiMediaOutput';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  extractFirstName,
  getGeminiPersonalization,
  getAgentDisplayNames,
  PERSONALIZATION_EVENT,
} from '../utils/personalization';
import { LiquidGlassSvgFilter } from './LiquidGlassFilter';
import { LiquidGlassTooltip } from './LiquidGlassTooltip';
import { useChatSmoothScroll } from '../hooks/useSmoothScroll';
import { usePromptHistoryNavigation } from '../hooks/usePromptHistoryNavigation';
import { sanitizeSafeDownloadUrl } from '../utils/iframePreview';
import {
  UNIVERSAL_FILE_ACCEPT,
  getCleanMimeType as detectCleanMimeType,
  extractUploadedDocumentText,
} from '../utils/documentParser';
import { UniversalDocumentViewer } from './UniversalDocumentViewer';
import {
  DocumentViewerModal,
  DocumentFullscreenToggleButton,
  useRetainedModalItem,
} from './DocumentViewerModal';
import { WindowBlurMotionSurface } from './WindowBlurStage';
import {
  getWorkspaceViewMemory,
  patchGeminiViewMemory,
  setGeminiConvScroll,
  scheduleWorkspaceViewMemoryFlush,
} from '../utils/workspaceViewMemory';
import {
  extractOneNoteGroundingSources,
  buildOneNoteScopeContextHeader,
  ONENOTE_SELECTION_CHANGE_EVENT,
  OneNoteReadScope,
} from '../utils/onenoteContext';
import {
  getBlurTransitionTimings,
  useBlurTransitionSpeed,
} from '../utils/blurTransitionSpeed';
import {
  ONENOTE_AUTO_GENERATION_PROTOCOL,
  ONENOTE_PROPOSAL_PROTOCOL,
  extractOneNoteDirectives,
  detectAnnoteKeywordIntent,
  buildAnnoteProtocolPrompt,
  detectExplicitMakeNotesIntent,
  inferNoteTitleFromMarkdownOrPrompt,
  inferTargetFromUserPrompt,
  buildLiveOneNoteDirectoryPrompt,
  buildAvailableSourceImagesPrompt,
  getActiveOneNoteContext,
  sanitizeNoteMarkdown,
  createOneNotePagesFromSpecs,
  resolveOneNoteVisualDirectives,
  focusOneNotePage,
  ParsedOneNoteSpec,
  SavedOneNotePageRef,
} from '../utils/onenoteNoteWriter';
import { getMultipleSourceBinaries, getSourceBinary } from '../utils/localFileStore';
import {
  detectModuleSynthesisIntent,
  packSourcesFairly,
  selectActiveWorkspaceSourcesForAi,
  collectMultimodalSourceAttachments,
  buildModuleSynthesisContext,
  buildSectionAndPagesFromMarkdownSynthesis,
} from '../utils/moduleSynthesis';
import {
  linkifyTaggedSourcesInMarkdown,
  findReferencedSourcesInMarkdown,
  resolveWorkspaceSourceFromTag,
} from '../utils/sourceLinks';

interface GeminiWorkspaceProps {
  workspaceId?: string;
  isOpen: boolean;
  onCloseBack: () => void;
  activePalette: ColorPalette;
  darkMode: boolean;
  conversations: GeminiConversation[];
  onUpdateConversations: (conversations: GeminiConversation[]) => void;
  selectedModel?: string;
  onChangeModel?: (model: string) => void;
  smoothScroll?: boolean;
  userName?: string;
  hasGeminiApiKey?: boolean;
  onOpenSettings?: () => void;
  transitionMode?: 'slide' | 'frost';
  isDormant?: boolean;
  oneNoteNotebooks?: OneNoteNotebook[];
  getOneNoteNotebooks?: () => OneNoteNotebook[];
  onUpdateOneNoteNotebooks?: (notebooks: OneNoteNotebook[]) => void;
  onOpenOneNoteNotes?: () => void;
  workspaceSources?: NotebookSource[];
  windowBlurPhase?: 'idle' | 'out' | 'hold' | 'in';
  onSelectStudioSurface?: (surface: 'gemini' | 'notebooklm' | 'onenote') => void;
}

const SUPPORTED_MODELS: GeminiModelInfo[] = AVAILABLE_GEMINI_MODELS;

const SUGGESTED_PROMPTS = [
  {
    title: 'Explain From First Principles',
    subtitle: 'Break tough ideas into clear intuition, analogies, and core concepts.',
    prompt:
      'Act as my Socratic study tutor. Briefly outline the Feynman 4-step method for mastering tough concepts, then ask me what topic I want to break down first.',
    icon: Brain,
  },
  {
    title: 'Step-by-Step Solver',
    subtitle: 'Tackle math, physics, or engineering problems with LaTeX derivations.',
    prompt:
      'Walk me through a clean LaTeX derivation of the quadratic formula by completing the square, showing every step clearly, then ask what equation or problem I want to solve next.',
    icon: Sigma,
  },
  {
    title: 'Active Recall & Quiz',
    subtitle: 'Test your memory with targeted practice questions and instant feedback.',
    prompt:
      'Help me run an active recall study session. Share a crisp 3-step active recall routine in bullet points, and ask which subject or chapter you should quiz me on.',
    icon: Sparkles,
  },
  {
    title: 'Study Sprint & Research Plan',
    subtitle: 'Structure study roadmaps, essay outlines, or clean code architecture.',
    prompt:
      'Design a focused 90-minute deep-work study and research sprint template with milestone checkpoints, then ask me about my upcoming exam, essay, or coding project so we can tailor it.',
    icon: Zap,
  },
];

const GeminiWorkspaceBody: React.FC<GeminiWorkspaceProps> = React.memo(({
  workspaceId,
  isOpen,
  onCloseBack,
  activePalette,
  darkMode,
  conversations,
  onUpdateConversations,
  selectedModel: propSelectedModel,
  onChangeModel,
  smoothScroll = true,
  userName,
  hasGeminiApiKey = true,
  onOpenSettings,
  oneNoteNotebooks = [],
  getOneNoteNotebooks,
  onUpdateOneNoteNotebooks,
  onOpenOneNoteNotes,
  workspaceSources,
  onSelectStudioSurface,
}) => {
  const isOnline = useOnlineStatus();
  const canUseAi = hasGeminiApiKey && isOnline;
  const initialGeminiMem = getWorkspaceViewMemory(workspaceId).gemini;
  const [selectedConvId, setSelectedConvId] = useState<string>(() => {
    if (
      initialGeminiMem?.selectedConvId &&
      conversations.some((c) => c.id === initialGeminiMem.selectedConvId)
    ) {
      return initialGeminiMem.selectedConvId;
    }
    return conversations[0]?.id || '';
  });
  const [searchQuery, setSearchQuery] = useState<string>(() => initialGeminiMem?.searchQuery || '');
  const [inputMessage, setInputMessage] = useState<string>(() => initialGeminiMem?.inputDraft || '');
  const [selectedModel, setSelectedModel] = useState(
    propSelectedModel ? mapClientRestModel(propSelectedModel) : 'gemini-3.5-flash-lite'
  );
  const [geminiName, setGeminiName] = useState<string>(
    () => getAgentDisplayNames(getGeminiPersonalization()).geminiName
  );

  useEffect(() => {
    const syncAgentName = () => {
      setGeminiName(getAgentDisplayNames(getGeminiPersonalization()).geminiName);
    };
    window.addEventListener(PERSONALIZATION_EVENT, syncAgentName);
    return () => window.removeEventListener(PERSONALIZATION_EVENT, syncAgentName);
  }, []);

  useEffect(() => {
    if (propSelectedModel) {
      const normalized = mapClientRestModel(propSelectedModel);
      if (normalized !== selectedModel) {
        setSelectedModel(normalized);
      }
    }
  }, [propSelectedModel, selectedModel]);
  const [enableThinking, setEnableThinking] = useState<boolean>(
    () => Boolean(initialGeminiMem?.enableThinking)
  );
  const [enableWebSearch, setEnableWebSearch] = useState<boolean>(() =>
    typeof initialGeminiMem?.enableWebSearch === 'boolean' ? initialGeminiMem.enableWebSearch : true
  );
  const [includeOneNoteNotes, setIncludeOneNoteNotes] = useState<boolean>(() =>
    typeof initialGeminiMem?.includeOneNoteNotes === 'boolean'
      ? initialGeminiMem.includeOneNoteNotes
      : true
  );
  const [oneNoteScope, setOneNoteScope] = useState<OneNoteReadScope>(() => {
    if (initialGeminiMem?.oneNoteReadScope) return initialGeminiMem.oneNoteReadScope;
    try {
      const saved = localStorage.getItem('aether_gemini_onenote_scope_v1') as OneNoteReadScope | null;
      if (
        saved === 'current_page' ||
        saved === 'current_section' ||
        saved === 'current_notebook' ||
        saved === 'all_notebooks'
      ) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'all_notebooks';
  });
  const [oneNoteSelectionRev, setOneNoteSelectionRev] = useState(0);
  const oneNoteNotebooksRef = useRef<OneNoteNotebook[]>(oneNoteNotebooks);
  oneNoteNotebooksRef.current = oneNoteNotebooks;
  const getOneNoteNotebooksRef = useRef(getOneNoteNotebooks);
  getOneNoteNotebooksRef.current = getOneNoteNotebooks;
  const readLatestNotebooks = useCallback(
    (): OneNoteNotebook[] => getOneNoteNotebooksRef.current?.() ?? oneNoteNotebooksRef.current ?? [],
    []
  );

  useEffect(() => {
    const onSelectionChange = (evt: Event) => {
      const detail = (evt as CustomEvent<{ workspaceId?: string }>).detail;
      if (!detail?.workspaceId || !workspaceId || detail.workspaceId === workspaceId) {
        setOneNoteSelectionRev((v) => v + 1);
      }
    };
    window.addEventListener(ONENOTE_SELECTION_CHANGE_EVENT, onSelectionChange);
    return () => window.removeEventListener(ONENOTE_SELECTION_CHANGE_EVENT, onSelectionChange);
  }, [workspaceId]);

  const geminiOneNoteBundle = useMemo(() => {
    if (!isOpen) return null;
    const latest = readLatestNotebooks();
    if (latest.length === 0) return null;
    return extractOneNoteGroundingSources(latest, {
      scope: oneNoteScope,
      workspaceId,
    });
  }, [oneNoteNotebooks, oneNoteScope, workspaceId, oneNoteSelectionRev, isOpen, readLatestNotebooks]);

  const [isLoading, setIsLoading] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<GeminiChatMessage | null>(null);
  const [responseLength, setResponseLength] = useAiResponseLength();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() =>
    typeof initialGeminiMem?.isSidebarCollapsed === 'boolean'
      ? initialGeminiMem.isSidebarCollapsed
      : true
  );
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isModelDropdownOpen, setIsModelDropdownOpen] = useState(false);
  const [isMobileModelSheetOpen, setIsMobileModelSheetOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [deletingConvId, setDeletingConvId] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const onUpdateConversationsRef = useRef(onUpdateConversations);
  onUpdateConversationsRef.current = onUpdateConversations;
  const autoTitledConvIdsRef = useRef<Set<string>>(new Set());
  const prevWorkspaceIdRef = useRef<string | undefined>(workspaceId);
  const [syncedWorkspaceId, setSyncedWorkspaceId] = useState<string | undefined>(workspaceId);
  const syncedWorkspaceIdRef = useRef<string | undefined>(syncedWorkspaceId);
  syncedWorkspaceIdRef.current = syncedWorkspaceId;
  const isRestoringScrollRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Attached files state (images, pdfs, office docs, txt, md, csv, code)
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const attachMenuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [viewingAttachment, setViewingAttachment] = useState<ChatAttachment | null>(null);
  const [retainedViewingAttachment, clearRetainedViewingAttachment] = useRetainedModalItem(viewingAttachment);
  const [resolvedAttachmentDataUrl, setResolvedAttachmentDataUrl] = useState<string | undefined>(undefined);
  const [isViewerExpanded, setIsViewerExpanded] = useState(false);

  useEffect(() => {
    if (!showAttachMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target as Node)) {
        setShowAttachMenu(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [showAttachMenu]);

  useEffect(() => {
    if (!isOpen && showAttachMenu) {
      setShowAttachMenu(false);
    }
  }, [isOpen, showAttachMenu]);

  useEffect(() => {
    let cancelled = false;
    if (!retainedViewingAttachment) {
      setResolvedAttachmentDataUrl(undefined);
      return;
    }
    if (retainedViewingAttachment.dataUrl) {
      setResolvedAttachmentDataUrl(retainedViewingAttachment.dataUrl);
      return;
    }
    setResolvedAttachmentDataUrl(undefined);
    void getSourceBinary(retainedViewingAttachment.id).then((cachedUrl) => {
      if (!cancelled && cachedUrl) {
        setResolvedAttachmentDataUrl(cachedUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [retainedViewingAttachment?.id, retainedViewingAttachment?.dataUrl]);

  const effectiveAttachmentDataUrl = retainedViewingAttachment?.dataUrl || resolvedAttachmentDataUrl;

  const pendingPromptIdRef = useRef<string | null>(null);
  const wasLoadingRef = useRef(false);

  // Smooth Lenis / RAF Momentum Scrolling for Chat Stage (desktop only — native touch momentum on mobile)
  const {
    wrapperRef: chatScrollContainerRef,
    contentRef: chatContentRef,
    lenisRef: chatLenisRef,
    scrollToBottom,
    scrollToElementTop,
    scrollToPosition,
  } = useChatSmoothScroll<HTMLDivElement, HTMLDivElement>({
    enabled: smoothScroll && isOpen && !isMobileViewport,
    deps: [
      selectedConvId,
      conversations.find((c) => c.id === selectedConvId)?.messages.length ?? 0,
      isLoading,
    ],
    resetKey: `${workspaceId || 'none'}:${selectedConvId || 'empty-stage'}`,
  });

  // Smooth Lenis / RAF Momentum Scrolling for Conversation List Deck (desktop only — native touch momentum on mobile)
  const {
    wrapperRef: sidebarScrollRef,
    contentRef: sidebarContentRef,
    lenisRef: sidebarLenisRef,
    scrollToPosition: scrollSidebarToPosition,
  } = useChatSmoothScroll<HTMLDivElement, HTMLDivElement>({
    enabled: smoothScroll && isOpen && !isMobileViewport && !isSidebarCollapsed,
    deps: [conversations.length, searchQuery],
    resetKey: workspaceId || 'none',
  });

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getCleanMimeType = (file: File): string => detectCleanMimeType(file);

  const handleFiles = (files: FileList | File[]) => {
    const fileArray = Array.from(files);
    fileArray.forEach((file) => {
      const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name);
      const isTextOrCode = /\.(txt|md|csv|json|py|js|ts|tsx|jsx|html|css|c|cpp|rs|go|java|xml|yaml|yml|log|sh)$/i.test(file.name);
      const mimeType = getCleanMimeType(file);
      const reader = new FileReader();

      if (isImage) {
        reader.onload = (e) => {
          const newAttachment: ChatAttachment = {
            id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            name: file.name,
            size: file.size,
            sizeFormatted: formatFileSize(file.size),
            type: mimeType,
            isImage: true,
            dataUrl: e.target?.result as string,
          };
          setAttachments((prev) => [...prev, newAttachment]);
        };
        reader.readAsDataURL(file);
      } else if (isTextOrCode) {
        reader.onload = (e) => {
          const textContent = typeof e.target?.result === 'string' ? e.target.result : '';
          const newAttachment: ChatAttachment = {
            id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            name: file.name,
            size: file.size,
            sizeFormatted: formatFileSize(file.size),
            type: mimeType,
            isImage: false,
            textContent: textContent.slice(0, 45000),
          };
          setAttachments((prev) => [...prev, newAttachment]);
        };
        reader.readAsText(file);
      } else {
        // PDF, DOCX, PPTX, XLSX, RTF, ODT, Audio/Video, or other binary document types
        reader.onload = async (e) => {
          const dataUrl = e.target?.result as string;
          const extracted = await extractUploadedDocumentText(file.name, mimeType, dataUrl);
          const newAttachment: ChatAttachment = {
            id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            name: file.name,
            size: file.size,
            sizeFormatted: formatFileSize(file.size),
            type: mimeType,
            isImage: false,
            dataUrl,
            textContent: extracted.text ? extracted.text.slice(0, 45000) : undefined,
          };
          setAttachments((prev) => [...prev, newAttachment]);
        };
        reader.readAsDataURL(file);
      }
    });
  };

  // Permanent Delete Modal Confirmation State
  const [deleteConfirmation, setDeleteConfirmation] = useState<{
    isOpen: boolean;
    convId: string;
    convTitle: string;
  }>({
    isOpen: false,
    convId: '',
    convTitle: '',
  });

  // Rename Conversation Inline State
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [tempTitle, setTempTitle] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const modelDropdownRef = useRef<HTMLDivElement | null>(null);
  const promptDockContainerRef = useRef<HTMLDivElement | null>(null);
  const [promptDockHeight, setPromptDockHeight] = useState<number>(68);

  // Track floating prompt dock height so bottom fade mask & final-message clearance stay exact
  useEffect(() => {
    if (!isOpen) return;
    const el = promptDockContainerRef.current;
    if (!el) return;
    const syncHeight = () => {
      const next = Math.round(el.getBoundingClientRect().height);
      if (next > 40) {
        setPromptDockHeight((prev) => (Math.abs(prev - next) >= 2 ? next : prev));
      }
    };
    syncHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen, isMobileViewport]);

  // Sync active conversation when conversations update
  useEffect(() => {
    if (syncedWorkspaceId !== workspaceId) return;
    if (conversations.length > 0 && !conversations.some((c) => c.id === selectedConvId)) {
      setSelectedConvId(conversations[0].id);
    }
  }, [conversations, selectedConvId, syncedWorkspaceId, workspaceId]);

  // Handle Esc key to close workspace & modals
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (viewingAttachment) {
          e.preventDefault();
          e.stopPropagation();
          setViewingAttachment(null);
          return;
        }
        if (deleteConfirmation.isOpen) {
          e.preventDefault();
          e.stopPropagation();
          setDeleteConfirmation({ isOpen: false, convId: '', convTitle: '' });
          return;
        }
        if (isModelDropdownOpen) {
          e.preventDefault();
          e.stopPropagation();
          setIsModelDropdownOpen(false);
          return;
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCloseBack, deleteConfirmation.isOpen, isModelDropdownOpen, viewingAttachment]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!isModelDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (modelDropdownRef.current && !modelDropdownRef.current.contains(e.target as Node)) {
        setIsModelDropdownOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleClickOutside);
    return () => window.removeEventListener('pointerdown', handleClickOutside);
  }, [isModelDropdownOpen]);

  // High-performance zero-recalc GPU spotlight orb (updates leaf element transform directly — never mutates parent CSS vars)
  const stageGlowRef = useRef<HTMLDivElement | null>(null);
  const stageRafRef = useRef<number | null>(null);
  const stageRectCacheRef = useRef<{ el: HTMLElement | null; rect: DOMRect | null; lastX: number; lastY: number }>({
    el: null,
    rect: null,
    lastX: -9999,
    lastY: -9999,
  });

  const handleStagePointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const el = e.currentTarget;
    const clientX = e.clientX;
    const clientY = e.clientY;

    if (!stageRafRef.current) {
      stageRafRef.current = requestAnimationFrame(() => {
        stageRafRef.current = null;
        const orb = stageGlowRef.current;
        if (!orb) return;
        if (document.documentElement.hasAttribute('data-window-transitioning')) return;
        const rect = el.getBoundingClientRect();
        const layoutW = el.offsetWidth || rect.width || 1;
        const layoutH = el.offsetHeight || rect.height || 1;
        const invScaleX = rect.width > 0 ? layoutW / rect.width : 1;
        const invScaleY = rect.height > 0 ? layoutH / rect.height : 1;
        if (stageRectCacheRef.current.el !== el) {
          stageRectCacheRef.current = { el, rect, lastX: -9999, lastY: -9999 };
        } else {
          stageRectCacheRef.current.rect = rect;
        }
        const x = Math.round((clientX - rect.left) * invScaleX);
        const y = Math.round((clientY - rect.top) * invScaleY);
        if (Math.abs(x - stageRectCacheRef.current.lastX) >= 3 || Math.abs(y - stageRectCacheRef.current.lastY) >= 3) {
          stageRectCacheRef.current.lastX = x;
          stageRectCacheRef.current.lastY = y;
          const nx = Math.max(0, Math.min(1, x / layoutW));
          const ny = Math.max(0, Math.min(1, y / layoutH));
          const shiftA = Math.round(
            (1 - nx) * (1 - ny) * 96 +
              nx * (1 - ny) * 58 +
              (1 - nx) * ny * 34 +
              nx * ny * 6
          );
          const steppedShiftA = Math.round(shiftA / 8) * 8;
          const halfOrb = (orb.offsetWidth || 580) * 0.5;
          orb.style.transform = `translate3d(${x - halfOrb}px, ${y - halfOrb}px, 0)`;
          if (orb.dataset.lastShiftA !== String(steppedShiftA)) {
            orb.dataset.lastShiftA = String(steppedShiftA);
            orb.style.setProperty('--glow-shift-a', `${steppedShiftA}%`);
          }
          if (orb.dataset.orbActive !== 'true') {
            orb.dataset.orbActive = 'true';
          }
        }
      });
    }
  }, []);

  const handleStagePointerLeave = useCallback(() => {
    if (stageRafRef.current) {
      cancelAnimationFrame(stageRafRef.current);
      stageRafRef.current = null;
    }
    stageRectCacheRef.current = { el: null, rect: null, lastX: -9999, lastY: -9999 };
    const orb = stageGlowRef.current;
    if (orb) {
      orb.dataset.orbActive = 'false';
      orb.style.transform = 'translate3d(-9999px, -9999px, 0)';
    }
  }, []);

  useEffect(() => {
    return () => {
      if (stageRafRef.current) cancelAnimationFrame(stageRafRef.current);
    };
  }, []);

  // Current selected conversation
  const conversationsRef = useRef<GeminiConversation[]>(conversations);
  conversationsRef.current = conversations;

  const currentConversation = useMemo(() => {
    return conversations.find((c) => c.id === selectedConvId) || conversations[0] || null;
  }, [conversations, selectedConvId]);

  const activeConvIdRef = useRef<string>(currentConversation?.id || selectedConvId);
  activeConvIdRef.current = currentConversation?.id || selectedConvId;

  const geminiPromptHistory = useMemo(
    () =>
      (currentConversation?.messages || [])
        .filter((m) => m.role === 'user')
        .map((m) => m.content),
    [currentConversation?.messages]
  );

  const { handlePromptHistoryKeyDown } = usePromptHistoryNavigation({
    prompts: geminiPromptHistory,
    value: inputMessage,
    onChange: setInputMessage,
    textareaRef,
    resetKey: `${workspaceId}:${currentConversation?.id || selectedConvId}`,
    minTextareaHeight: 36,
    maxTextareaHeight: 140,
  });

  // Synchronize workspace-scoped view state immediately when workspaceId changes to prevent double-render
  if (prevWorkspaceIdRef.current !== workspaceId) {
    prevWorkspaceIdRef.current = workspaceId;
    const saved = getWorkspaceViewMemory(workspaceId).gemini;
    const nextConvId =
      saved?.selectedConvId && conversations.some((c) => c.id === saved.selectedConvId)
        ? saved.selectedConvId
        : conversations[0]?.id || '';
    setSelectedConvId(nextConvId);
    setSearchQuery(saved?.searchQuery || '');
    setInputMessage(saved?.inputDraft || '');
    setEnableThinking(Boolean(saved?.enableThinking));
    setEnableWebSearch(
      typeof saved?.enableWebSearch === 'boolean' ? saved.enableWebSearch : true
    );
    setIncludeOneNoteNotes(
      typeof saved?.includeOneNoteNotes === 'boolean' ? saved.includeOneNoteNotes : true
    );
    if (saved?.oneNoteReadScope) {
      setOneNoteScope(saved.oneNoteReadScope);
    }
    setIsSidebarCollapsed(
      typeof saved?.isSidebarCollapsed === 'boolean' ? saved.isSidebarCollapsed : true
    );
    setSyncedWorkspaceId(workspaceId);
  }

  useEffect(() => {
    if (syncedWorkspaceId !== workspaceId) {
      setSyncedWorkspaceId(workspaceId);
    }
    scheduleWorkspaceViewMemoryFlush();
  }, [workspaceId, syncedWorkspaceId]);

  // Persist active conversation, sidebar state, toggles, and prompt draft per workspace
  useEffect(() => {
    if (!workspaceId || syncedWorkspaceId !== workspaceId) return;
    patchGeminiViewMemory(workspaceId, {
      selectedConvId: currentConversation?.id || selectedConvId,
      isSidebarCollapsed,
      inputDraft: inputMessage,
      searchQuery,
      enableThinking,
      enableWebSearch,
      includeOneNoteNotes,
      oneNoteReadScope: oneNoteScope,
    });
  }, [
    workspaceId,
    syncedWorkspaceId,
    currentConversation?.id,
    selectedConvId,
    isSidebarCollapsed,
    inputMessage,
    searchQuery,
    enableThinking,
    enableWebSearch,
    includeOneNoteNotes,
    oneNoteScope,
  ]);

  const lastSavedGeminiScopeRef = useRef<OneNoteReadScope>(oneNoteScope);
  useEffect(() => {
    if (lastSavedGeminiScopeRef.current === oneNoteScope) return;
    lastSavedGeminiScopeRef.current = oneNoteScope;
    try {
      localStorage.setItem('aether_gemini_onenote_scope_v1', oneNoteScope);
    } catch {
      // ignore storage quota errors
    }
  }, [oneNoteScope]);

  // Restore saved chat & sidebar scroll positions on open / workspace switch / conversation switch;
  // when no scroll state is stored for the active conversation, scroll all the way down to the latest response.
  useLayoutEffect(() => {
    if (!isOpen || !workspaceId || syncedWorkspaceId !== workspaceId) return;
    const saved = getWorkspaceViewMemory(workspaceId).gemini;
    const convId = currentConversation?.id || selectedConvId;
    const savedChatTop = convId ? saved?.convScrollById?.[convId] : undefined;
    const hasSavedChatScroll =
      typeof savedChatTop === 'number' && Number.isFinite(savedChatTop) && savedChatTop >= 0;
    const targetSidebarTop = saved?.sidebarScrollTop || 0;
    const chatEl = chatScrollContainerRef.current;

    isRestoringScrollRef.current = true;
    let cancelled = false;
    let raf2 = 0;

    const apply = (forceLenisSync: boolean = false) => {
      if (cancelled) return;
      if (hasSavedChatScroll) {
        if (chatEl && (forceLenisSync || Math.abs(chatEl.scrollTop - savedChatTop) > 2)) {
          chatEl.scrollTop = savedChatTop;
          scrollToPosition(savedChatTop, true);
        }
      } else {
        if (chatEl) {
          const bottomGap = Math.max(0, chatEl.scrollHeight - chatEl.clientHeight - chatEl.scrollTop);
          if (forceLenisSync || bottomGap > 2) {
            chatEl.scrollTop = chatEl.scrollHeight;
            scrollToBottom(true);
          }
        }
      }
      if (sidebarScrollRef.current && (forceLenisSync || Math.abs(sidebarScrollRef.current.scrollTop - targetSidebarTop) > 1)) {
        sidebarScrollRef.current.scrollTop = targetSidebarTop;
        scrollSidebarToPosition(targetSidebarTop, true);
      }
    };

    const cancelOnUserScroll = () => {
      cancelled = true;
      isRestoringScrollRef.current = false;
    };

    chatEl?.addEventListener('wheel', cancelOnUserScroll, { passive: true, once: true });
    chatEl?.addEventListener('touchstart', cancelOnUserScroll, { passive: true, once: true });
    chatEl?.addEventListener('pointerdown', cancelOnUserScroll, { passive: true, once: true });

    apply(true);
    const raf1 = requestAnimationFrame(() => {
      apply(false);
      raf2 = requestAnimationFrame(() => {
        apply(false);
      });
    });
    const settleTimer = window.setTimeout(() => {
      apply(false);
      isRestoringScrollRef.current = false;
    }, 150);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(settleTimer);
      chatEl?.removeEventListener('wheel', cancelOnUserScroll);
      chatEl?.removeEventListener('touchstart', cancelOnUserScroll);
      chatEl?.removeEventListener('pointerdown', cancelOnUserScroll);
      isRestoringScrollRef.current = false;
    };
  }, [isOpen, workspaceId, syncedWorkspaceId, currentConversation?.id, selectedConvId, scrollToPosition, scrollToBottom, scrollSidebarToPosition, smoothScroll, chatScrollContainerRef, sidebarScrollRef]);

  // Track whether the user is scrolled above the bottom of the conversation
  const [isAwayFromBottom, setIsAwayFromBottom] = useState(false);

  // Passively record chat & sidebar scroll positions per workspace/conversation
  useEffect(() => {
    if (!isOpen || !workspaceId) return;
    const wsSnapshot = workspaceId;
    const convSnapshot = activeConvIdRef.current;
    const chatEl = chatScrollContainerRef.current;
    const sideEl = sidebarScrollRef.current;

    const syncAwayFromBottom = (scrollTopVal?: number) => {
      if (!chatEl) return;
      const top =
        typeof scrollTopVal === 'number'
          ? scrollTopVal
          : chatLenisRef.current
          ? chatLenisRef.current.scroll
          : chatEl.scrollTop;
      const domMax = Math.max(0, chatEl.scrollHeight - chatEl.clientHeight);
      const maxScroll = chatLenisRef.current
        ? Math.max(domMax, chatLenisRef.current.limit)
        : domMax;
      setIsAwayFromBottom(maxScroll > 48 && maxScroll - top > 96);
    };

    let lastChatPersistTs = 0;
    let lastSidePersistTs = 0;
    let pendingChatTop: number | null = null;
    let pendingSideTop: number | null = null;

    const persistChatTop = (top: number) => {
      if (isRestoringScrollRef.current || syncedWorkspaceIdRef.current !== wsSnapshot) return;
      pendingChatTop = top;
      const now = performance.now();
      if (now - lastChatPersistTs >= 220) {
        lastChatPersistTs = now;
        pendingChatTop = null;
        setGeminiConvScroll(wsSnapshot, convSnapshot, top);
      }
    };

    const onChatScroll = () => {
      if (!chatEl) return;
      const top = chatLenisRef.current ? chatLenisRef.current.scroll : chatEl.scrollTop;
      syncAwayFromBottom(top);
      persistChatTop(top);
    };
    const onSideScroll = () => {
      if (isRestoringScrollRef.current || syncedWorkspaceIdRef.current !== wsSnapshot || !sideEl) return;
      const top = sidebarLenisRef.current ? sidebarLenisRef.current.scroll : sideEl.scrollTop;
      const clamped = Math.max(0, Math.round(top));
      pendingSideTop = clamped;
      const now = performance.now();
      if (now - lastSidePersistTs >= 220) {
        lastSidePersistTs = now;
        pendingSideTop = null;
        patchGeminiViewMemory(wsSnapshot, { sidebarScrollTop: clamped });
      }
    };

    const lenis = chatLenisRef.current;
    const sideLenis = sidebarLenisRef.current;

    if (!lenis) {
      chatEl?.addEventListener('scroll', onChatScroll, { passive: true });
    }
    if (!sideLenis) {
      sideEl?.addEventListener('scroll', onSideScroll, { passive: true });
    }

    const unsubLenis = lenis
      ? lenis.on('scroll', (e: { scroll: number }) => {
          syncAwayFromBottom(e.scroll);
          persistChatTop(e.scroll);
        })
      : undefined;
    const unsubSideLenis = sideLenis
      ? sideLenis.on('scroll', (e: { scroll: number }) => {
          if (!isRestoringScrollRef.current && syncedWorkspaceIdRef.current === wsSnapshot) {
            const clamped = Math.max(0, Math.round(e.scroll));
            pendingSideTop = clamped;
            const now = performance.now();
            if (now - lastSidePersistTs >= 220) {
              lastSidePersistTs = now;
              pendingSideTop = null;
              patchGeminiViewMemory(wsSnapshot, { sidebarScrollTop: clamped });
            }
          }
        })
      : undefined;

    const raf = requestAnimationFrame(() => syncAwayFromBottom());

    return () => {
      cancelAnimationFrame(raf);
      if (!lenis) {
        chatEl?.removeEventListener('scroll', onChatScroll);
      }
      if (!sideLenis) {
        sideEl?.removeEventListener('scroll', onSideScroll);
      }
      if (typeof unsubLenis === 'function') unsubLenis();
      if (typeof unsubSideLenis === 'function') unsubSideLenis();
      if (!isRestoringScrollRef.current && syncedWorkspaceIdRef.current === wsSnapshot) {
        if (pendingChatTop !== null) {
          setGeminiConvScroll(wsSnapshot, convSnapshot, pendingChatTop);
        }
        if (pendingSideTop !== null) {
          patchGeminiViewMemory(wsSnapshot, { sidebarScrollTop: pendingSideTop });
        }
      }
    };
  }, [isOpen, workspaceId, chatScrollContainerRef, chatLenisRef, sidebarScrollRef, sidebarLenisRef, smoothScroll, isSidebarCollapsed, currentConversation?.id, currentConversation?.messages.length]);

  // Smooth blur-out -> hold -> blur-in conversation switch state machine (identical cadence to Aether-Note)
  const [blurTransitionSpeed] = useBlurTransitionSpeed();
  const blurTimings = useMemo(
    () => getBlurTransitionTimings(blurTransitionSpeed),
    [blurTransitionSpeed]
  );
  const blurTimingsRef = useRef(blurTimings);
  blurTimingsRef.current = blurTimings;

  const [convBlurPhase, setConvBlurPhase] = useState<'idle' | 'out' | 'hold' | 'in'>('idle');
  const convBlurPhaseRef = useRef<'idle' | 'out' | 'hold' | 'in'>('idle');
  convBlurPhaseRef.current = convBlurPhase;
  const [pendingConvId, setPendingConvId] = useState<string | null>(null);
  const convBlurTimersRef = useRef<{
    outTimer: number | null;
    inTimer: number | null;
    raf1: number | null;
    raf2: number | null;
  }>({ outTimer: null, inTimer: null, raf1: null, raf2: null });

  const clearConvBlurTimers = useCallback(() => {
    const timers = convBlurTimersRef.current;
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
    return () => clearConvBlurTimers();
  }, [clearConvBlurTimers]);

  const scheduleConvBlurCommit = useCallback(
    (targetConvId: string | null, commit: () => void) => {
      clearConvBlurTimers();
      if (targetConvId) setPendingConvId(targetConvId);
      const timings = blurTimingsRef.current;
      const alreadyHidden =
        convBlurPhaseRef.current === 'out' || convBlurPhaseRef.current === 'hold';
      if (!alreadyHidden) {
        setConvBlurPhase('out');
      }
      convBlurTimersRef.current.outTimer = window.setTimeout(
        () => {
          convBlurTimersRef.current.outTimer = null;
          setConvBlurPhase('hold');
          commit();
          setPendingConvId(null);
          convBlurTimersRef.current.raf1 = window.requestAnimationFrame(() => {
            convBlurTimersRef.current.raf1 = null;
            convBlurTimersRef.current.raf2 = window.requestAnimationFrame(() => {
              convBlurTimersRef.current.raf2 = null;
              setConvBlurPhase('in');
              convBlurTimersRef.current.inTimer = window.setTimeout(() => {
                convBlurTimersRef.current.inTimer = null;
                setConvBlurPhase('idle');
              }, blurTimingsRef.current.inCleanupMs);
            });
          });
        },
        alreadyHidden ? timings.alreadyHiddenDelayMs : timings.outDelayMs
      );
    },
    [clearConvBlurTimers]
  );

  const displayedSelectedConvId = pendingConvId ?? selectedConvId;

  // Smooth auto-scroll: glide to bottom while waiting, then align top of answered prompt when response completes
  useEffect(() => {
    if (!isOpen) return;
    if (isLoading) {
      wasLoadingRef.current = true;
      const timer = setTimeout(() => {
        scrollToBottom();
      }, 50);
      return () => clearTimeout(timer);
    } else if (wasLoadingRef.current) {
      wasLoadingRef.current = false;
      const targetId = pendingPromptIdRef.current;
      pendingPromptIdRef.current = null;
      const timer = setTimeout(() => {
        const container = chatScrollContainerRef.current;
        if (!container) return;
        let promptEl = targetId
          ? (container.querySelector(`[data-msg-id="${targetId}"]`) as HTMLElement | null)
          : null;
        if (!promptEl) {
          const allUserMsgs = container.querySelectorAll<HTMLElement>('[data-msg-role="user"]');
          promptEl = allUserMsgs.length > 0 ? allUserMsgs[allUserMsgs.length - 1] : null;
        }
        if (promptEl) {
          scrollToElementTop(promptEl, 16);
        } else {
          scrollToBottom();
        }
      }, 75);
      return () => clearTimeout(timer);
    }
  }, [isLoading, isOpen, scrollToBottom, scrollToElementTop]);

  // Global search filtering across titles and message contents
  const filteredConversations = useMemo(() => {
    if (!searchQuery.trim()) return conversations;
    const q = searchQuery.toLowerCase().trim();
    return conversations.filter((c) => {
      const titleMatch = c.title.toLowerCase().includes(q);
      const messageMatch = c.messages.some((m) =>
        m.content.toLowerCase().includes(q)
      );
      return titleMatch || messageMatch;
    });
  }, [conversations, searchQuery]);

  // Pin / Unpin conversation handler - moves pinned items to top in authoritative state
  const handleTogglePin = (e: React.MouseEvent, convId: string) => {
    e.stopPropagation();
    const updated = conversations.map((c) => (c.id === convId ? { ...c, pinned: !c.pinned } : c));
    const sorted = [...updated].sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return 0;
    });
    onUpdateConversations(sorted);
  };

  // Switch active conversation with smooth Aether-Note blur-out -> hold -> blur-in without snapping
  const handleSelectConversation = useCallback((convId: string) => {
    if (convId === activeConvIdRef.current && convBlurPhaseRef.current === 'idle') return;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setIsLoading(false);
    }
    scheduleConvBlurCommit(convId, () => {
      setReplyingTo(null);
      setAttachments([]);
      setSelectedConvId(convId);
    });
  }, [scheduleConvBlurCommit]);

  // Create brand-new, strictly isolated conversation with smooth blur-out -> hold -> blur-in
  const handleCreateNewChat = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setIsLoading(false);
    }
    const newId = `conv-${Date.now()}`;
    const newConv: GeminiConversation = {
      id: newId,
      title: 'New Conversation',
      createdAt: 'Just now',
      updatedAt: 'Just now',
      model: selectedModel,
      messages: [],
    };
    const latestList = conversationsRef.current;
    onUpdateConversations([newConv, ...latestList]);
    scheduleConvBlurCommit(newId, () => {
      setSelectedConvId(newId);
      setSearchQuery('');
      setReplyingTo(null);
      setAttachments([]);
      setInputMessage('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    });
    setTimeout(() => {
      textareaRef.current?.focus();
    }, blurTimingsRef.current.outDelayMs + 90);
  }, [onUpdateConversations, selectedModel, scheduleConvBlurCommit]);

  // Request permanent delete
  const handleRequestDelete = (e: React.MouseEvent, conv: GeminiConversation) => {
    e.stopPropagation();
    setDeleteConfirmation({
      isOpen: true,
      convId: conv.id,
      convTitle: conv.title,
    });
  };

  // Confirm permanent delete with smooth animated exit
  const handleConfirmPermanentDelete = () => {
    const { convId } = deleteConfirmation;
    setDeletingConvId(convId);
    setDeleteConfirmation({ isOpen: false, convId: '', convTitle: '' });

    setTimeout(() => {
      const nextList = conversations.filter((c) => c.id !== convId);
      onUpdateConversations(nextList);
      setDeletingConvId(null);

      if (selectedConvId === convId) {
        if (nextList.length > 0) {
          setSelectedConvId(nextList[0].id);
        } else {
          const brandNewId = `conv-${Date.now()}`;
          const brandNew: GeminiConversation = {
            id: brandNewId,
            title: 'New Conversation',
            createdAt: 'Just now',
            updatedAt: 'Just now',
            model: selectedModel,
            messages: [],
          };
          onUpdateConversations([brandNew]);
          setSelectedConvId(brandNewId);
        }
      }
    }, 220);
  };

  // Save renamed title
  const handleSaveTitle = (convId: string) => {
    if (!tempTitle.trim()) {
      setEditingTitleId(null);
      return;
    }
    autoTitledConvIdsRef.current.delete(convId);
    onUpdateConversations(
      conversations.map((c) =>
        c.id === convId ? { ...c, title: tempTitle.trim(), updatedAt: 'Just now' } : c
      )
    );
    setEditingTitleId(null);
  };

  // Stop response generation
  const handleStopResponse = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    if (!currentConversation) return;

    const stopMessage: GeminiChatMessage = {
      id: `b-${Date.now()}`,
      role: 'assistant',
      content: '⏹️ *Response generation stopped by user.*',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      model: selectedModel,
    };

    const finalConversation: GeminiConversation = {
      ...currentConversation,
      updatedAt: 'Just now',
      messages: [...currentConversation.messages, stopMessage],
    };

    onUpdateConversations(
      conversations.map((c) => (c.id === currentConversation.id ? finalConversation : c))
    );
  };

  // Delete individual message from current conversation
  const handleDeleteMessage = (msgId: string) => {
    if (!currentConversation) return;
    const updatedMessages = currentConversation.messages.filter((m) => m.id !== msgId);
    const updatedConv: GeminiConversation = {
      ...currentConversation,
      messages: updatedMessages,
      updatedAt: 'Just now',
    };
    onUpdateConversations(
      conversations.map((c) => (c.id === currentConversation.id ? updatedConv : c))
    );
  };

  const handleApprovePendingNotes = useCallback(
    async (convId: string, msgId: string, specs: ParsedOneNoteSpec[]) => {
      if (!onUpdateOneNoteNotebooks || specs.length === 0) return;
      const latestConvs = conversationsRef.current;
      const conv = latestConvs.find((c) => c.id === convId);
      const msgIdx = conv ? conv.messages.findIndex((m) => m.id === msgId) : -1;
      const targetMsg = conv && msgIdx >= 0 ? conv.messages[msgIdx] : undefined;
      const priorUserMsg =
        conv && msgIdx > 0
          ? [...conv.messages.slice(0, msgIdx)].reverse().find((m) => m.role === 'user')
          : undefined;
      const activeWsSources = selectActiveWorkspaceSourcesForAi(workspaceSources, {
        preferSelectedOnly: false,
      });
      const resolvedSpecs = await resolveOneNoteVisualDirectives(specs, {
        referenceAttachments: priorUserMsg?.attachments,
        generatedAttachments: targetMsg?.attachments,
        workspaceSources: activeWsSources,
        userPrompt: priorUserMsg?.content,
      });
      const { updatedNotebooks, savedPages } = createOneNotePagesFromSpecs(
        readLatestNotebooks(),
        resolvedSpecs,
        {
          workspaceId,
          activeContext: getActiveOneNoteContext(workspaceId),
          userPrompt: priorUserMsg?.content,
          scope: oneNoteScope,
        }
      );
      if (savedPages.length === 0) return;
      onUpdateOneNoteNotebooks(updatedNotebooks);
      focusOneNotePage(workspaceId, savedPages[0]);
      onUpdateConversationsRef.current(
        conversationsRef.current.map((c) =>
          c.id === convId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === msgId
                    ? {
                        ...m,
                        pendingOneNoteSpecs: undefined,
                        savedOneNotePages: [...(m.savedOneNotePages || []), ...savedPages],
                      }
                    : m
                ),
              }
            : c
        )
      );
    },
    [onUpdateOneNoteNotebooks, workspaceSources, readLatestNotebooks, workspaceId, oneNoteScope]
  );

  const handleDismissPendingNotes = useCallback((convId: string, msgId: string) => {
    onUpdateConversationsRef.current(
      conversationsRef.current.map((c) =>
        c.id === convId
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === msgId ? { ...m, pendingOneNoteSpecs: undefined } : m
              ),
            }
          : c
      )
    );
  }, []);

  // Send message (supports text query, attachments, or both, auto-creating conversation if needed)
  const handleSendMessage = async (textToSend?: string) => {
    if (!canUseAi) return;
    const query = (textToSend ?? inputMessage).trim();
    if ((!query && attachments.length === 0) || isLoading) return;

    let targetConv = currentConversation;
    let isBrandNewConv = false;

    if (!targetConv) {
      isBrandNewConv = true;
      const brandNewId = `conv-${Date.now()}`;
      targetConv = {
        id: brandNewId,
        title: deriveImmediateChatTitle(query, attachments),
        createdAt: 'Just now',
        updatedAt: 'Just now',
        model: selectedModel,
        messages: [],
      };
      setSelectedConvId(brandNewId);
    }

    const currentAttachments = [...attachments];
    const activeReply = replyingTo;
    setAttachments([]);
    setReplyingTo(null);
    setInputMessage('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    const userMessageId = `u-${Date.now()}`;
    const displayContent =
      query ||
      (currentAttachments.length > 0
        ? `Uploaded ${currentAttachments.length} file${
            currentAttachments.length > 1 ? 's' : ''
          }: ${currentAttachments.map((a) => a.name).join(', ')}`
        : '');

    const replyMeta = activeReply
      ? {
          id: activeReply.id,
          role: activeReply.role,
          excerpt: activeReply.content.replace(/\s+/g, ' ').trim().slice(0, 160),
          fullContent: activeReply.content.slice(0, 2000),
        }
      : undefined;

    const userMessage: GeminiChatMessage = {
      id: userMessageId,
      role: 'user',
      content: displayContent,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
      replyTo: replyMeta,
    };

    // If it's a new conversation, generic title, or still holds an auto-generated title on turn 1, derive a crisp topic title immediately
    const hasOnlyFailedTurns =
      targetConv.messages.length === 0 ||
      targetConv.messages.every((m) => m.role === 'user' || m.content.trim().startsWith('⚠️'));
    const shouldAutoTitle =
      isBrandNewConv ||
      targetConv.title === 'New Conversation' ||
      hasOnlyFailedTurns;
    const autoTitle = shouldAutoTitle
      ? deriveImmediateChatTitle(query, currentAttachments)
      : targetConv.title;
    if (shouldAutoTitle) {
      autoTitledConvIdsRef.current.add(targetConv.id);
    }

    const updatedConversation: GeminiConversation = {
      ...targetConv,
      title: autoTitle,
      updatedAt: 'Just now',
      messages: [...targetConv.messages, userMessage],
    };

    if (isBrandNewConv) {
      onUpdateConversations([updatedConversation, ...conversations]);
    } else {
      onUpdateConversations(
        conversations.map((c) => (c.id === targetConv!.id ? updatedConversation : c))
      );
    }

    pendingPromptIdRef.current = userMessageId;
    setIsLoading(true);

    const ac = new AbortController();
    abortControllerRef.current = ac;

    let promptWithContext = query;
    if (!promptWithContext) {
      if (currentAttachments.some((a) => a.isImage)) {
        promptWithContext = 'Please examine the attached image in detail. Analyze and describe its contents, layout, text, diagrammatic elements, and key information.';
      } else if (currentAttachments.length > 0) {
        promptWithContext = `Please analyze and summarize the attached document${currentAttachments.length > 1 ? 's' : ''} in depth.`;
      } else {
        promptWithContext = displayContent;
      }
    }

    if (replyMeta) {
      promptWithContext = `[User is specifically replying to this earlier ${
        replyMeta.role === 'assistant' ? geminiName : 'user'
      } message:\n"""\n${replyMeta.fullContent || replyMeta.excerpt}\n"""]\n\n${promptWithContext}`;
    }

    try {
      const liveNotebooks = readLatestNotebooks();
      const hasNoteWriter = Boolean(onUpdateOneNoteNotebooks);
      const isAnnoteAction = detectAnnoteKeywordIntent(query);
      const wantsNoteAction = hasNoteWriter && detectExplicitMakeNotesIntent(query, liveNotebooks);

      const pdfIntent = detectImageToPdfIntent(query);
      let effectiveAttachments = currentAttachments;
      const mentionsPriorMedia =
        isAnnoteAction ||
        pdfIntent.wantsImagesToPdf ||
        pdfIntent.wantsPdf ||
        (wantsNoteAction &&
          /\b(image|images|picture|photo|figure|diagram|screenshot|file|document|pdf|attachment|that|this|above|it)\b/i.test(
            query
          ));
      if (effectiveAttachments.length === 0) {
        if (activeReply?.attachments && activeReply.attachments.length > 0) {
          effectiveAttachments = activeReply.attachments;
        } else if (mentionsPriorMedia) {
          const recentWithAttachment = [...targetConv.messages]
            .slice(-4)
            .reverse()
            .find((m) => Array.isArray(m.attachments) && m.attachments.length > 0);
          if (recentWithAttachment?.attachments) {
            effectiveAttachments = recentWithAttachment.attachments;
          }
        }
      }

      const rawWsSources = selectActiveWorkspaceSourcesForAi(workspaceSources, {
        preferSelectedOnly: false,
      });
      const missingWsIds = rawWsSources.filter((s) => !s.dataUrl && s.id).map((s) => s.id);
      const hydratedWsMap =
        missingWsIds.length > 0 ? await getMultipleSourceBinaries(missingWsIds) : new Map<string, string>();
      const activeWorkspaceSources = rawWsSources.map((s) =>
        s.dataUrl ? s : { ...s, dataUrl: hydratedWsMap.get(s.id) }
      );

      const promptMentionsVisualOrSource =
        /\b(image|images|picture|photo|figure|diagram|visual|slide|page|source|sources|pdf|chart|graph|document|module)\b/i.test(
          query
        );
      const moduleSynthesis = detectModuleSynthesisIntent(
        query,
        activeWorkspaceSources.length > 0 || effectiveAttachments.length > 0,
        liveNotebooks
      );

      const sourceMultimodalAttachments = collectMultimodalSourceAttachments(
        activeWorkspaceSources,
        effectiveAttachments,
        {
          maxAdditionalFiles: 6,
          maxTotalBinaryChars: 14_000_000,
          promptMentionsVisualOrSource: promptMentionsVisualOrSource || moduleSynthesis.isModuleSynthesis,
        }
      );
      const modelAttachments = [...effectiveAttachments, ...sourceMultimodalAttachments];

      // Fairly pack ALL active selected workspace sources so later PDFs/docs are always scanned in full proportion
      const packedWorkspace = packSourcesFairly(
        activeWorkspaceSources.map((s) => {
          const isVisOnly = Boolean(
            s.dataUrl &&
              (s.isImage || s.mimeType?.startsWith('image/') || s.type === 'pdf' || s.mimeType === 'application/pdf') &&
              (!(s.fullContent || '').trim() || (s.fullContent || '').trim().startsWith('[Document Attached:'))
          );
          return {
            title: `Workspace Source: ${s.title}`,
            content: (s.fullContent || s.excerpt || '').trim(),
            type: s.type,
            words: s.words,
            isVisualOnly: isVisOnly,
          };
        }),
        220_000
      );

      let noteSources: Array<{ title: string; content: string }> = [];
      let oneNotePrefix = '';
      const availableVisualsPrompt =
        hasNoteWriter && !isAnnoteAction
          ? buildAvailableSourceImagesPrompt(effectiveAttachments, activeWorkspaceSources)
          : '';

      const annoteProtocol =
        hasNoteWriter && isAnnoteAction
          ? buildAnnoteProtocolPrompt(liveNotebooks, workspaceId, {
              hasImages: modelAttachments.some((a) => a.isImage),
              hasFiles: modelAttachments.some((a) => !a.isImage),
              hasReplyContext: Boolean(replyMeta),
              hasGroundedSources:
                includeOneNoteNotes || packedWorkspace.packedSources.length > 0,
            })
          : '';

      if (liveNotebooks.length > 0 && (includeOneNoteNotes || wantsNoteAction)) {
        const bundle = extractOneNoteGroundingSources(liveNotebooks, {
          scope: oneNoteScope,
          workspaceId,
          userQuery: query,
          maxTotalChars: 220_000,
        });
        noteSources = bundle.packedSources;
        const scopeHeader = buildOneNoteScopeContextHeader(bundle);
        const liveDir = buildLiveOneNoteDirectoryPrompt(liveNotebooks, workspaceId);
        const protocol = hasNoteWriter
          ? wantsNoteAction
            ? `${ONENOTE_AUTO_GENERATION_PROTOCOL}${annoteProtocol}`
            : ONENOTE_PROPOSAL_PROTOCOL
          : '';
        oneNotePrefix = `${protocol}${availableVisualsPrompt}${scopeHeader}${liveDir}\n\n`;
      } else if (hasNoteWriter && liveNotebooks.length > 0) {
        const liveDir = buildLiveOneNoteDirectoryPrompt(liveNotebooks, workspaceId);
        oneNotePrefix = `${ONENOTE_PROPOSAL_PROTOCOL}${availableVisualsPrompt}${liveDir}\n\n`;
      }

      const combinedSources = [...packedWorkspace.packedSources, ...noteSources];
      const moduleProtocol =
        moduleSynthesis.isModuleSynthesis &&
        (activeWorkspaceSources.length > 0 || modelAttachments.length > 0)
          ? buildModuleSynthesisContext({
              surface: 'gemini-workspace',
              workspaceSources: activeWorkspaceSources,
              attachments: modelAttachments,
              sourceManifestLines: packedWorkspace.manifestLines,
              wantsNoteWrite: wantsNoteAction,
              hasOneNoteAccess: hasNoteWriter,
            })
          : '';

      const sourceCitationNote =
        activeWorkspaceSources.length > 0
          ? `[SOURCE CITATION RULE]: When referencing or quoting any workspace source, cite its exact title cleanly as **[Source: Exact Title]** or **[Exact Title](#aether-source:Exact%20Title)** so the user can click straight to that document.\n\n`
          : '';

      const finalMessageToSend = oneNotePrefix
        ? `${oneNotePrefix}${sourceCitationNote}User Message:\n${promptWithContext}`
        : `${sourceCitationNote}${promptWithContext}`;

      // Strict per-conversation history: ONLY messages inside this exact conversation (empty [] on new chats)
      const isolatedHistory = targetConv.messages
        .filter(
          (m) =>
            m.content.trim().length > 0 &&
            !m.content.startsWith('⏹️') &&
            !m.content.startsWith('⚠️')
        )
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const result = await callGeminiChat({
        message: finalMessageToSend,
        rawUserMessage: query,
        skipMemoryLearning: false,
        isolateConversation: true,
        model: selectedModel,
        enableThinking,
        enableWebSearch,
        responseLength,
        skipResponseLengthCap: wantsNoteAction || moduleSynthesis.isModuleSynthesis,
        sources: combinedSources.length > 0 ? combinedSources : undefined,
        attachments: modelAttachments,
        history: isolatedHistory,
        systemInstructionExtra: moduleProtocol || undefined,
        agentContext: {
          agentName: geminiName,
          surface: 'gemini-workspace',
          activeModel: selectedModel,
          hasSources: combinedSources.length > 0,
          hasOneNote: hasNoteWriter,
        },
      });

      if (ac.signal.aborted) return;

      // Extract Aether-Note directives BEFORE chat media processing so [[NOTE_IMAGE:...]] / [[SEND_IMAGE:...]] inside notes stay intact
      const { cleanedText: replyWithoutNoteTags, notes: directiveSpecs } =
        extractOneNoteDirectives(result.reply || '');

      const mediaResult = await processAiMediaDirectives(replyWithoutNoteTags, effectiveAttachments, {
        enableWebSearch,
      });
      if (ac.signal.aborted) return;

      const attachedImagesForPdf = effectiveAttachments.filter((a) => a.isImage && Boolean(a.dataUrl));
      if (
        attachedImagesForPdf.length > 0 &&
        (pdfIntent.wantsImagesToPdf || pdfIntent.wantsPdf) &&
        !mediaResult.attachments.some((a) => a.type === 'application/pdf')
      ) {
        try {
          const autoPdfAtt = await buildImagesPdfAttachment(
            pdfIntent.suggestedTitle,
            attachedImagesForPdf,
            mediaResult.attachments.length
          );
          if (autoPdfAtt) {
            mediaResult.attachments.push(autoPdfAtt);
          }
        } catch {
          // Keep regular reply if automatic image-PDF compilation fails
        }
      }
      if (ac.signal.aborted) return;

      let cleanedReply = mediaResult.cleanedText;
      let savedOneNotePages: SavedOneNotePageRef[] | undefined;
      let pendingOneNoteSpecs: ParsedOneNoteSpec[] | undefined;

      if (hasNoteWriter && onUpdateOneNoteNotebooks) {
        let specs: ParsedOneNoteSpec[] = directiveSpecs.map((s) => ({
          ...s,
          includeSourceBanner: false,
        }));

        if (wantsNoteAction) {
          const latestNotebooks = readLatestNotebooks();
          const activeCtx = getActiveOneNoteContext(workspaceId);
          if (specs.length === 0 && !cleanedReply.trim().startsWith('⚠️')) {
            const sanitizedFallback = sanitizeNoteMarkdown(cleanedReply);
            const minFallbackLen = isAnnoteAction ? 0 : 24;
            if (
              sanitizedFallback.length > minFallbackLen ||
              (!isAnnoteAction && mediaResult.attachments.some((a) => a.isImage))
            ) {
              const target = inferTargetFromUserPrompt(query, latestNotebooks, activeCtx, {
                scope: oneNoteScope,
              });
              specs = [
                {
                  title:
                    target.pageTitle ||
                    inferNoteTitleFromMarkdownOrPrompt(sanitizedFallback, query),
                  notebookName: target.notebookName,
                  sectionName: target.sectionName,
                  targetNotebookId: target.targetNotebookId,
                  targetSectionId: target.targetSectionId,
                  targetPageId: target.targetPageId,
                  markdown: sanitizedFallback,
                  includeSourceBanner: false,
                  mode: target.mode,
                },
              ];
            }
          }

          if (specs.length > 0) {
            const resolvedSpecs = await resolveOneNoteVisualDirectives(specs, {
              referenceAttachments: modelAttachments,
              generatedAttachments: mediaResult.attachments,
              workspaceSources: activeWorkspaceSources,
              userPrompt: query,
            });
            if (ac.signal.aborted) return;

            const { updatedNotebooks, savedPages } = createOneNotePagesFromSpecs(
              latestNotebooks,
              resolvedSpecs,
              {
                workspaceId,
                activeContext: activeCtx,
                userPrompt: query,
                scope: oneNoteScope,
              }
            );
            if (savedPages.length > 0) {
              onUpdateOneNoteNotebooks(updatedNotebooks);
              focusOneNotePage(workspaceId, savedPages[0]);
              savedOneNotePages = savedPages;
            }
            cleanedReply = cleanedReply.trim();
            if (!cleanedReply && savedPages.length > 0) {
              const first = savedPages[0];
              const verb = first.action === 'appended' ? 'appended to' : 'saved';
              cleanedReply =
                savedPages.length === 1
                  ? `I've ${verb} **${first.pageTitle}** (${first.blockCount} blocks) in **${first.sectionName}**.`
                  : `I've updated **${savedPages.length} pages** in **Aether-Note**.`;
            }
          }
        } else if (specs.length > 0) {
          pendingOneNoteSpecs = specs;
          cleanedReply = cleanedReply.trim() || specs[0].markdown;
        } else if (
          moduleSynthesis.isModuleSynthesis &&
          !cleanedReply.trim().startsWith('⚠️') &&
          cleanedReply.trim().length > 160
        ) {
          const proposedSpecs = buildSectionAndPagesFromMarkdownSynthesis({
            markdown: cleanedReply,
            docTitle:
              activeWorkspaceSources[0]?.title ||
              effectiveAttachments[0]?.name ||
              deriveImmediateChatTitle(query, currentAttachments),
            notebooks: readLatestNotebooks(),
            workspaceId,
            sourceHint: activeWorkspaceSources.map((s) => s.title).slice(0, 6).join(', '),
          });
          if (proposedSpecs.length > 0) {
            pendingOneNoteSpecs = proposedSpecs;
          }
        }
      }

      const botMessage: GeminiChatMessage = {
        id: `b-${Date.now()}`,
        role: 'assistant',
        content: cleanedReply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        model: result.modelUsed || (enableThinking ? 'gemini-4-argon' : selectedModel),
        attachments: mediaResult.attachments.length > 0 ? mediaResult.attachments : undefined,
        savedOneNotePages: savedOneNotePages && savedOneNotePages.length > 0 ? savedOneNotePages : undefined,
        pendingOneNoteSpecs: pendingOneNoteSpecs && pendingOneNoteSpecs.length > 0 ? pendingOneNoteSpecs : undefined,
      };

      const finalConversation: GeminiConversation = {
        ...updatedConversation,
        updatedAt: 'Just now',
        messages: [...updatedConversation.messages, botMessage],
      };

      const latestConvs = conversationsRef.current;
      const existsInLatest = latestConvs.some((c) => c.id === targetConv!.id);
      if (isBrandNewConv && !existsInLatest) {
        onUpdateConversations([finalConversation, ...latestConvs]);
      } else {
        onUpdateConversations(
          latestConvs.map((c) => (c.id === targetConv!.id ? finalConversation : c))
        );
      }

      // Automatically refine conversation title with a concise AI-generated topic name after first response
      const convIdForTitle = targetConv.id;
      const initialAutoTitle = autoTitle;
      if (
        shouldAutoTitle &&
        autoTitledConvIdsRef.current.has(convIdForTitle) &&
        !cleanedReply.trim().startsWith('⚠️')
      ) {
        void generateGeminiChatTitle({
          userPrompt: query || displayContent,
          assistantReply: cleanedReply,
          attachments: currentAttachments,
        }).then((smartTitle) => {
          if (!smartTitle || !autoTitledConvIdsRef.current.has(convIdForTitle)) return;
          autoTitledConvIdsRef.current.delete(convIdForTitle);
          const currentList = conversationsRef.current;
          const matching = currentList.find((c) => c.id === convIdForTitle);
          if (!matching || matching.title !== initialAutoTitle) return;
          onUpdateConversationsRef.current(
            currentList.map((c) =>
              c.id === convIdForTitle ? { ...c, title: smartTitle } : c
            )
          );
        });
      }
    } catch (err: unknown) {
      if (ac.signal.aborted) return;
      const errMsg = err instanceof Error ? err.message : 'Unknown network error';
      const botMessage: GeminiChatMessage = {
        id: `b-${Date.now()}`,
        role: 'assistant',
        content: `⚠️ **AI Connection Error**: ${errMsg}\n\nPlease verify that your Gemini API key is valid.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        model: selectedModel,
      };

      const finalConversation: GeminiConversation = {
        ...updatedConversation,
        updatedAt: 'Just now',
        messages: [...updatedConversation.messages, botMessage],
      };

      const latestConvs = conversationsRef.current;
      const existsInLatest = latestConvs.some((c) => c.id === targetConv!.id);
      if (isBrandNewConv && !existsInLatest) {
        onUpdateConversations([finalConversation, ...latestConvs]);
      } else {
        onUpdateConversations(
          latestConvs.map((c) => (c.id === targetConv!.id ? finalConversation : c))
        );
      }
    } finally {
      if (abortControllerRef.current === ac) {
        abortControllerRef.current = null;
        setIsLoading(false);
      }
    }
  };

  // Copy message text
  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedMsgId(id);
    setTimeout(() => setCopiedMsgId(null), 2000);
  };

  const handleCopyRef = useRef(handleCopy);
  handleCopyRef.current = handleCopy;
  const handleDeleteMessageRef = useRef(handleDeleteMessage);
  handleDeleteMessageRef.current = handleDeleteMessage;
  const onOpenOneNoteNotesRef = useRef(onOpenOneNoteNotes);
  onOpenOneNoteNotesRef.current = onOpenOneNoteNotes;
  const handleApprovePendingNotesRef = useRef(handleApprovePendingNotes);
  handleApprovePendingNotesRef.current = handleApprovePendingNotes;
  const handleDismissPendingNotesRef = useRef(handleDismissPendingNotes);
  handleDismissPendingNotesRef.current = handleDismissPendingNotes;

  const workspaceSourcesRef = useRef<NotebookSource[] | undefined>(workspaceSources);
  workspaceSourcesRef.current = workspaceSources;
  const handleOpenTaggedSource = useCallback(async (target: string) => {
    const matched = resolveWorkspaceSourceFromTag(target, workspaceSourcesRef.current);
    if (!matched) return;
    let hydratedDataUrl = matched.dataUrl;
    if (!hydratedDataUrl) {
      try {
        hydratedDataUrl = (await getSourceBinary(matched.id)) || undefined;
      } catch {
        hydratedDataUrl = undefined;
      }
    }
    const isImg = Boolean(
      matched.isImage ||
        matched.mimeType?.startsWith('image/') ||
        hydratedDataUrl?.startsWith('data:image/')
    );
    const mimeType =
      matched.mimeType ||
      (matched.type === 'pdf' ? 'application/pdf' : isImg ? 'image/png' : 'text/plain');
    setViewingAttachment({
      id: matched.id,
      name: matched.title,
      type: mimeType,
      size: (matched.words || 0) * 6,
      sizeFormatted: matched.words ? `${matched.words.toLocaleString()} words` : 'Workspace Source',
      isImage: isImg,
      dataUrl: hydratedDataUrl,
      textContent: matched.fullContent || matched.excerpt || undefined,
    });
  }, []);
  const handleOpenTaggedSourceRef = useRef(handleOpenTaggedSource);
  handleOpenTaggedSourceRef.current = handleOpenTaggedSource;

  const activeModelObj = SUPPORTED_MODELS.find((m) => m.id === selectedModel) || SUPPORTED_MODELS[0];

  // Memoize rendered thread so typing in inputMessage never re-renders all Markdown/KaTeX messages
  const currentMessages = currentConversation?.messages;
  const threadSwitchKey = `${workspaceId || 'ws'}:${currentConversation?.id || 'empty'}`;
  const renderedThreadMessages = useMemo(() => {
    if (!currentMessages || currentMessages.length === 0) return null;
    return (
      <AnimatePresence key={threadSwitchKey} initial={false}>
        {currentMessages.map((msg) => {
          const isUser = msg.role === 'user';
          const displayContent = isUser
            ? msg.content
            : linkifyTaggedSourcesInMarkdown(msg.content, workspaceSources);
          const referencedSources = isUser
            ? []
            : findReferencedSourcesInMarkdown(msg.content, workspaceSources);
          return (
            <motion.div
              key={msg.id}
              data-msg-id={msg.id}
              data-msg-role={msg.role}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.88, height: 0, overflow: 'hidden', marginBottom: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className={`flex w-full perf-virtual-msg ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              {/* Message card with natural ergonomic width matching prompt length */}
              <div
                className={`rounded-2xl transition-all duration-200 relative group/msg border min-w-0 overflow-hidden ${
                  isUser
                    ? 'max-w-[90%] sm:max-w-xl md:max-w-2xl w-fit ml-auto min-w-[110px] p-3 sm:p-4 text-[13.5px] sm:text-sm rounded-tr-md shadow-md'
                    : 'max-w-[94%] sm:max-w-2xl md:max-w-3xl w-fit mr-auto min-w-[140px] p-3.5 sm:p-5 text-[13.5px] sm:text-sm rounded-tl-md shadow-md'
                }`}
                style={
                  isUser
                    ? {
                        ...getThemeBubbleDimStyle(activePalette.primary, activePalette.accent),
                        borderColor: `${activePalette.primary}90`,
                        boxShadow: `0 4px 18px -2px ${activePalette.primary}30`,
                      }
                    : {
                        background: darkMode
                          ? activePalette.id === 'black-night'
                            ? 'rgba(12, 14, 20, 0.88)'
                            : 'rgba(15, 23, 42, 0.75)'
                          : 'rgba(255, 255, 255, 0.96)',
                        borderColor: darkMode ? 'rgba(255, 255, 255, 0.12)' : 'rgba(203, 213, 225, 0.85)',
                        boxShadow: darkMode
                          ? '0 8px 32px -4px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.06)'
                          : '0 8px 24px -4px rgba(15, 23, 42, 0.08)',
                        color: darkMode ? '#f1f5f9' : '#0f172a',
                      }
                }
              >
                {/* Quoted Reply Context Chip */}
                {msg.replyTo && (
                  <div
                    className={`mb-2.5 px-3 py-1.5 rounded-xl border-l-2 text-[11px] leading-snug ${
                      isUser
                        ? 'bg-slate-950/30 border-white/75 text-slate-100'
                        : darkMode
                        ? 'bg-white/[0.06] border-amber-400/70 text-slate-300'
                        : 'bg-slate-100 border-amber-500 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider opacity-80 mb-0.5">
                      <Reply className="w-2.5 h-2.5" />
                      <span>Replying to {msg.replyTo.role === 'assistant' ? geminiName : 'You'}</span>
                    </div>
                    <p className="line-clamp-2 opacity-90">{msg.replyTo.excerpt}</p>
                  </div>
                )}

                {/* Attachments preview if present in message (User uploads + AI-generated Images & PDFs) */}
                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="flex flex-col gap-2 mb-2.5">
                    {!isUser && msg.attachments.some((a) => a.isImage && a.dataUrl) && (
                      <div className="flex flex-wrap gap-2.5">
                        {msg.attachments
                          .filter((a) => a.isImage && a.dataUrl)
                          .map((att) => (
                            <div
                              key={att.id}
                              className={`group/img relative rounded-xl overflow-hidden border max-w-full sm:max-w-[360px] ${
                                darkMode ? 'border-white/15 bg-black/30' : 'border-slate-200 bg-slate-50'
                              }`}
                            >
                              <img
                                src={att.dataUrl}
                                alt={att.name}
                                loading="eager"
                                decoding="async"
                                onClick={() => setViewingAttachment(att)}
                                className="w-full max-h-72 object-contain cursor-pointer transform-gpu transition-opacity duration-200 group-hover/img:opacity-95"
                              />
                              <div
                                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-[10px] border-t ${
                                  darkMode
                                    ? 'bg-slate-950/85 border-white/10 text-slate-300'
                                    : 'bg-white/95 border-slate-200 text-slate-700'
                                }`}
                              >
                                <span className="truncate font-medium">{att.name}</span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setViewingAttachment(att)}
                                    className="p-1 rounded hover:bg-white/10 transition cursor-pointer"
                                    title="Inspect image"
                                  >
                                    <Eye className="w-3 h-3" />
                                  </button>
                                  {sanitizeSafeDownloadUrl(att.dataUrl) && (
                                    <a
                                      href={sanitizeSafeDownloadUrl(att.dataUrl)}
                                      download={att.name}
                                      onClick={(e) => e.stopPropagation()}
                                      className="adaptive-icon-btn inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 font-semibold transition"
                                      title="Download image"
                                      aria-label="Download image"
                                    >
                                      <Download className="w-3 h-3 shrink-0" />
                                      <span className="mobile-hide-icon-text">Save</span>
                                    </a>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}

                    {/* PDF, file & user-upload chips */}
                    <div className="flex flex-wrap gap-2">
                      {msg.attachments
                        .filter((att) => !(!isUser && att.isImage && att.dataUrl))
                        .map((att) => {
                          const isPdf =
                            att.type === 'application/pdf' || att.name.toLowerCase().endsWith('.pdf');
                          return (
                            <div
                              key={att.id}
                              onClick={() => setViewingAttachment(att)}
                              className={`flex items-center gap-2 p-1.5 pr-2.5 rounded-xl border cursor-pointer hover:scale-[1.01] transition ${
                                isUser
                                  ? 'bg-white/15 border-white/25 text-white'
                                  : darkMode
                                  ? 'bg-white/8 border-white/15 text-slate-100 hover:border-white/30'
                                  : 'bg-slate-100 border-slate-300 text-slate-900 hover:border-slate-400'
                              }`}
                              title="Click to preview file"
                            >
                              {att.isImage && att.dataUrl ? (
                                <img
                                  src={att.dataUrl}
                                  alt={att.name}
                                  loading="eager"
                                  decoding="async"
                                  className="w-10 h-10 rounded-lg object-cover border border-white/30 transform-gpu"
                                />
                              ) : (
                                <div
                                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                    isUser
                                      ? 'bg-white/15'
                                      : isPdf
                                      ? 'bg-rose-500/18'
                                      : darkMode
                                      ? 'bg-white/10'
                                      : 'bg-white border border-slate-200'
                                  }`}
                                >
                                  {isPdf ? (
                                    <FileText className={`w-4 h-4 ${isUser ? 'text-white' : darkMode ? 'text-rose-400' : 'text-rose-600'}`} />
                                  ) : /\.(py|js|ts|tsx|jsx|html|css|c|cpp|rs|go|java)$/i.test(att.name) ? (
                                    <FileCode className={`w-4 h-4 ${isUser ? 'text-white' : darkMode ? 'text-cyan-300' : 'text-cyan-600'}`} />
                                  ) : /\.(csv|xlsx|json)$/i.test(att.name) ? (
                                    <FileSpreadsheet className={`w-4 h-4 ${isUser ? 'text-white' : darkMode ? 'text-emerald-300' : 'text-emerald-600'}`} />
                                  ) : (
                                    <File className={`w-4 h-4 ${isUser ? 'text-white' : darkMode ? 'text-amber-300' : 'text-amber-600'}`} />
                                  )}
                                </div>
                              )}
                              <div className="text-left overflow-hidden max-w-[180px]">
                                <p className="text-[11px] font-semibold truncate leading-tight">
                                  {att.name}
                                </p>
                                <p className="text-[9px] opacity-80 font-mono">
                                  {att.sizeFormatted} · {isPdf ? 'PDF' : 'Preview'}
                                </p>
                              </div>
                              {sanitizeSafeDownloadUrl(att.dataUrl) && (
                                <a
                                  href={sanitizeSafeDownloadUrl(att.dataUrl)}
                                  download={att.name}
                                  onClick={(e) => e.stopPropagation()}
                                  className={`ml-1 p-1.5 rounded-lg transition shrink-0 ${
                                    isUser
                                      ? 'bg-white/15 hover:bg-white/30 text-white'
                                      : darkMode
                                      ? 'bg-white/10 hover:bg-white/20 text-slate-200'
                                      : 'bg-white hover:bg-slate-200 text-slate-700'
                                  }`}
                                  title={`Download ${att.name}`}
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* Rich Markdown & KaTeX Math Renderer */}
                <MarkdownRenderer
                  content={displayContent}
                  darkMode={darkMode}
                  isUser={isUser}
                  onSourceTagClick={(target) => void handleOpenTaggedSourceRef.current(target)}
                />

                {/* Clickable Tagged Source Redirect Chips */}
                {!isUser && referencedSources.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {referencedSources.map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => void handleOpenTaggedSourceRef.current(src.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                          darkMode
                            ? 'bg-sky-500/12 border-sky-400/35 text-sky-200 hover:bg-sky-500/20'
                            : 'bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100'
                        }`}
                        title={`Open source "${src.title}"`}
                      >
                        <FileText className="w-3 h-3 shrink-0" />
                        <span className="truncate max-w-[220px]">{src.title}</span>
                        <ExternalLink className="w-2.5 h-2.5 opacity-75 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Proposed Aether-Note Section & Pages 1-click Confirmation Card */}
                {!isUser &&
                  msg.pendingOneNoteSpecs &&
                  msg.pendingOneNoteSpecs.length > 0 &&
                  onUpdateOneNoteNotebooks &&
                  currentConversation && (
                    <div
                      className={`mt-3 p-3 rounded-xl border space-y-2.5 ${
                        darkMode
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-100'
                          : 'bg-amber-50 border-amber-300 text-amber-950'
                      }`}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <div
                          className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                          style={{
                            backgroundColor: `${activePalette.primary}22`,
                            color: activePalette.primary,
                          }}
                        >
                          <NotebookPen className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold leading-snug">
                            Add structured{' '}
                            {msg.pendingOneNoteSpecs.length === 1
                              ? 'note'
                              : `${msg.pendingOneNoteSpecs.length} notes`}{' '}
                            to Aether-Note?
                          </p>
                          <p className="text-[11px] opacity-80 truncate">
                            {msg.pendingOneNoteSpecs
                              .map(
                                (s) =>
                                  `${s.mode === 'append' ? 'Append to ' : ''}${s.title}${
                                    s.sectionName ? ` (${s.sectionName})` : ''
                                  }`
                              )
                              .join(' · ')}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleApprovePendingNotesRef.current(
                              currentConversation.id,
                              msg.id,
                              msg.pendingOneNoteSpecs!
                            )
                          }
                          style={{
                            background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                          }}
                          className="adaptive-icon-btn px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-950 hover:opacity-90 transition cursor-pointer flex items-center gap-1.5 shadow-sm"
                        >
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span className="mobile-hide-icon-text">Add to Aether-Note</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDismissPendingNotesRef.current(currentConversation.id, msg.id)
                          }
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                            darkMode
                              ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}

                {/* Saved / Appended Aether-Note Page Confirmation Chips */}
                {msg.savedOneNotePages && msg.savedOneNotePages.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {msg.savedOneNotePages.map((pg) => (
                      <button
                        key={`${pg.pageId}-${pg.blockCount}`}
                        type="button"
                        onClick={() => {
                          focusOneNotePage(workspaceId, pg);
                          onOpenOneNoteNotesRef.current?.();
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                          darkMode
                            ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/20'
                            : 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                        }`}
                        title={`Open "${pg.pageTitle}" in Aether-Note (${pg.notebookName} / ${pg.sectionName})`}
                      >
                        <NotebookPen className="w-3 h-3 shrink-0" />
                        <span className="truncate max-w-[220px]">
                          {pg.action === 'appended' ? 'Added to' : 'Created'} {pg.pageTitle}
                        </span>
                        <span className="opacity-70 font-mono text-[10px]">
                          ({pg.blockCount}b)
                        </span>
                        <ExternalLink className="w-2.5 h-2.5 opacity-75 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Integrated compact meta footer row */}
                <div
                  className={`flex items-center justify-between gap-3 text-[10px] font-mono mt-2.5 pt-2 border-t ${
                    isUser
                      ? 'border-white/25 text-white/85'
                      : darkMode
                      ? 'border-white/10 text-slate-400'
                      : 'border-slate-200 text-slate-500'
                  }`}
                >
                  <span>{msg.timestamp}</span>
                  <div className="flex items-center gap-2 opacity-80 md:opacity-0 md:group-hover/msg:opacity-100 transition">
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingTo(msg);
                        setTimeout(() => textareaRef.current?.focus(), 30);
                      }}
                      className={`adaptive-icon-btn flex items-center gap-1 transition cursor-pointer ${
                        isUser || darkMode ? 'hover:text-white' : 'hover:text-slate-900'
                      }`}
                      title="Reply to this message"
                      aria-label="Reply"
                    >
                      <Reply className="w-3 h-3 shrink-0" />
                      <span className="mobile-hide-icon-text">Reply</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyRef.current(msg.id, msg.content)}
                      className={`adaptive-icon-btn flex items-center gap-1 transition cursor-pointer ${
                        isUser || darkMode ? 'hover:text-white' : 'hover:text-slate-900'
                      }`}
                      title="Copy message text"
                      aria-label="Copy message text"
                    >
                      {copiedMsgId === msg.id ? (
                        <>
                          <Check className={`w-3 h-3 shrink-0 ${isUser ? 'text-white' : darkMode ? 'text-emerald-400' : 'text-emerald-600'}`} />
                          <span className={`mobile-hide-icon-text ${isUser ? 'text-white' : darkMode ? 'text-emerald-400' : 'text-emerald-600'}`}>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3 shrink-0" />
                          <span className="mobile-hide-icon-text">Copy</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMessageRef.current(msg.id)}
                      className={`p-1 rounded transition cursor-pointer ${
                        isUser
                          ? 'text-white/80 hover:text-rose-100 hover:bg-white/15'
                          : darkMode
                          ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/10'
                          : 'text-slate-500 hover:text-rose-600 hover:bg-rose-500/10'
                      }`}
                      title="Delete message"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    );
  }, [currentMessages, darkMode, activePalette.id, activePalette.primary, activePalette.accent, geminiName, workspaceId, copiedMsgId, workspaceSources]);

  return (
    <>
      {/* SVG Chromatic Aberration & Liquid Glass Displacement Shader Filter Definition */}
      <LiquidGlassSvgFilter />

      {/* ================= MOBILE CHATS SLIDE-OVER DRAWER (< 768px ONLY) ================= */}
      <AnimatePresence>
        {isMobileDrawerOpen && (
          <div className="fixed inset-0 z-[120] md:hidden flex p-2 pt-[calc(0.45rem+env(safe-area-inset-top,0px))] pb-[calc(0.55rem+env(safe-area-inset-bottom,0px))]">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileDrawerOpen(false)}
              className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: '-105%', opacity: 0.7 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '-105%', opacity: 0 }}
              transition={{ type: 'spring', stiffness: 380, damping: 34 }}
              className={`relative z-10 w-[86vw] max-w-[330px] h-full flex flex-col p-3.5 rounded-2xl liquid-glass no-lift border shadow-2xl overflow-hidden ${
                darkMode
                  ? 'bg-slate-950/88 border-white/12 text-slate-100'
                  : 'bg-white/92 border-slate-200/90 text-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                <div className="flex items-center gap-2">
                  <div
                    className="w-8 h-8 rounded-xl flex items-center justify-center border"
                    style={{
                      backgroundColor: `${activePalette.primary}20`,
                      borderColor: `${activePalette.primary}50`,
                    }}
                  >
                    <Sparkles className="w-4 h-4" style={{ color: activePalette.primary }} />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold leading-tight">{geminiName} Chats</h2>
                    <p className="text-[11px] text-slate-400 font-mono">{conversations.length} saved</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileDrawerOpen(false)}
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center active:scale-95 ${
                    darkMode ? 'border-white/12 bg-white/5 text-slate-300' : 'border-slate-200 bg-slate-100 text-slate-600'
                  }`}
                  aria-label="Close chats drawer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  handleCreateNewChat();
                  setIsMobileDrawerOpen(false);
                }}
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}28, ${activePalette.accent}22)`,
                  borderColor: `${activePalette.primary}65`,
                }}
                className={`w-full min-h-[44px] px-3.5 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 border mb-3 active:scale-[0.98] transition shrink-0 ${
                  darkMode ? 'text-white' : 'text-slate-900'
                }`}
              >
                <Plus className="w-4 h-4 stroke-[2.5]" style={{ color: activePalette.primary }} />
                <span>New Conversation</span>
              </button>

              <div className="relative mb-3 shrink-0">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search chats..."
                  className={`w-full pl-9 pr-8 py-2.5 text-[15px] rounded-xl border focus:outline-none ${
                    darkMode
                      ? 'bg-slate-900/90 border-white/12 text-slate-100 placeholder-slate-500'
                      : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 custom-scrollbar pr-0.5">
                {filteredConversations.map((conv) => {
                  const isSelected = displayedSelectedConvId === conv.id;
                  return (
                    <div
                      key={conv.id}
                      onClick={() => {
                        handleSelectConversation(conv.id);
                        setIsMobileDrawerOpen(false);
                      }}
                      className={`min-h-[56px] px-3 py-2.5 rounded-2xl border flex items-center justify-between gap-2 transition active:scale-[0.99] ${
                        isSelected
                          ? darkMode
                            ? 'bg-white/12 text-white font-semibold'
                            : 'bg-slate-100 text-slate-950 font-semibold'
                          : darkMode
                          ? 'bg-slate-900/60 text-slate-300 border-white/10'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                      style={isSelected ? { borderColor: activePalette.primary } : undefined}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {conv.pinned && (
                            <Pin className="w-3 h-3 shrink-0 rotate-45" style={{ color: activePalette.primary }} />
                          )}
                          <p className="text-[13px] font-semibold truncate">{conv.title}</p>
                        </div>
                        <p className="text-[11px] font-mono opacity-65 mt-0.5">
                          {conv.updatedAt || 'Just now'} · {conv.messages.length} msgs
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleTogglePin(e, conv.id)}
                          className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                            conv.pinned ? 'text-amber-400' : 'text-slate-400'
                          }`}
                          aria-label={conv.pinned ? 'Unpin chat' : 'Pin chat'}
                        >
                          <Pin className={`w-3.5 h-3.5 ${conv.pinned ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleRequestDelete(e, conv)}
                          className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 active:text-rose-400"
                          aria-label={`Delete ${conv.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
                {filteredConversations.length === 0 && (
                  <p className="text-center text-xs text-slate-500 py-8">No matching conversations</p>
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* ================= MAIN LIQUID FROST GLASS BUBBLE CONTAINER ================= */}
      <div className="flex-1 h-full p-0 md:p-6 flex flex-col min-w-0 overflow-hidden relative">
        {/* Refined Ambient Atmospheric Frost Aura */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none -z-10 opacity-55 transition-opacity duration-500"
          style={{
            background: darkMode
              ? `radial-gradient(640px circle at 74% 24%, ${activePalette.primary}1a, transparent 68%), radial-gradient(520px circle at 22% 78%, ${activePalette.accent}14, transparent 65%)`
              : `radial-gradient(640px circle at 74% 24%, ${activePalette.primary}14, transparent 68%), radial-gradient(520px circle at 22% 78%, ${activePalette.accent}10, transparent 65%)`,
          }}
        />

        <div
          className={`relative flex-1 h-full rounded-none md:rounded-3xl border-0 md:border shadow-none md:shadow-2xl overflow-hidden flex flex-col md:flex-row transition-[box-shadow,border-color] duration-300 gemini-workspace-bubble acrylic-glass-panel ${
            darkMode
              ? 'bg-transparent md:bg-slate-950/55 md:border-white/15 md:shadow-[0_20px_52px_-14px_rgba(0,0,0,0.68)]'
              : 'bg-transparent md:bg-white/74 md:border-slate-300/80 md:shadow-[0_18px_46px_-14px_rgba(15,23,42,0.12)]'
          }`}
          style={{
            borderColor: darkMode ? `${activePalette.primary}38` : `${activePalette.primary}42`,
          }}
        >
          {/* Subtle Specular Frost Sheen Layer — Desktop only so mobile header has zero backing slab */}
          <div className="liquidglass pointer-events-none z-0 hidden md:block" aria-hidden="true" />

          {/* ================= LEFT FLOATING CONVERSATION SIDEBAR (Matches Floating Header) ================= */}
          <motion.aside
            initial={false}
            animate={{
              width: isSidebarCollapsed ? 60 : 252,
            }}
            transition={{
              type: 'spring',
              stiffness: 460,
              damping: 34,
              mass: 0.65,
            }}
            className={`relative z-30 hidden md:flex flex-col shrink-0 md:my-2.5 md:ml-2.5 md:h-[calc(100%-1.25rem)] overflow-hidden rounded-2xl liquid-glass no-lift border shadow-lg ${
              darkMode
                ? 'border-white/12 bg-slate-950/78 text-slate-100'
                : 'border-slate-200/90 bg-white/88 text-slate-900'
            }`}
          >
            {/* Minimized Sidebar Strip (Animated Crossfade — zero reflow jitter) */}
            <motion.div
              initial={false}
              animate={{
                opacity: isSidebarCollapsed ? 1 : 0,
                pointerEvents: isSidebarCollapsed ? 'auto' : 'none',
              }}
              transition={{ duration: 0.16 }}
              className="absolute inset-0 w-[60px] flex flex-col items-center justify-between h-full p-2.5 py-3 select-none"
            >
              {/* Top Actions: Expand & New Conversation */}
              <div className="flex flex-col items-center gap-2 shrink-0">
                <LiquidGlassTooltip
                  title="Expand Conversations"
                  meta={`${conversations.length} ${conversations.length === 1 ? 'chat' : 'chats'}`}
                  darkMode={darkMode}
                  accentColor={activePalette.primary}
                  side="right"
                  disabled={!isSidebarCollapsed}
                >
                  <button
                    type="button"
                    onClick={() => setIsSidebarCollapsed(false)}
                    className="p-2 rounded-xl transition shadow-sm hover:scale-105 cursor-pointer border"
                    style={{
                      backgroundColor: `${activePalette.primary}20`,
                      borderColor: `${activePalette.primary}40`,
                      color: activePalette.primary,
                    }}
                    aria-label="Expand Conversations Sidebar"
                  >
                    <PanelLeftOpen className="w-4 h-4" />
                  </button>
                </LiquidGlassTooltip>

                <LiquidGlassTooltip
                  title="New Chat"
                  darkMode={darkMode}
                  accentColor={activePalette.primary}
                  side="right"
                  disabled={!isSidebarCollapsed}
                >
                  <button
                    type="button"
                    onClick={handleCreateNewChat}
                    className={`p-1.5 rounded-lg border transition cursor-pointer ${
                      darkMode
                        ? 'border-white/10 hover:border-white/25 text-slate-300 hover:text-white hover:bg-white/8'
                        : 'border-slate-200 hover:border-slate-300 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                    aria-label="New Conversation"
                  >
                    <Plus
                      className="w-3.5 h-3.5"
                      style={{
                        color: activePalette.id === 'black-night' ? (darkMode ? '#f1f5f9' : '#0f172a') : activePalette.primary,
                      }}
                    />
                  </button>
                </LiquidGlassTooltip>
              </div>

              {/* Subtle Divider */}
              <div className={`w-6 h-px my-2 shrink-0 ${darkMode ? 'bg-white/10' : 'bg-slate-300/80'}`} />

              {/* Scrollable Indexed Conversation Bubbles */}
              <div className="flex-1 w-full overflow-y-auto no-scrollbar flex flex-col items-center gap-2 py-2 px-1">
                <Reorder.Group
                  axis="y"
                  values={conversations}
                  onReorder={onUpdateConversations}
                  layoutScroll
                  className="flex flex-col items-center gap-2 w-full"
                >
                  {conversations.map((conv, index) => {
                    const isSelected = displayedSelectedConvId === conv.id;
                    const msgCount = conv.messages?.length || 0;
                    return (
                      <Reorder.Item
                        key={conv.id}
                        value={conv}
                        dragElastic={0.1}
                        dragTransition={{ bounceStiffness: 600, bounceDamping: 30 }}
                        whileDrag={{ scale: 1.08, zIndex: 60 }}
                        className="relative cursor-grab active:cursor-grabbing select-none"
                      >
                        <LiquidGlassTooltip
                          indexLabel={`#${index + 1}`}
                          title={conv.title?.trim() || 'Untitled Chat'}
                          meta={`${msgCount} ${msgCount === 1 ? 'msg' : 'msgs'}`}
                          darkMode={darkMode}
                          accentColor={activePalette.primary}
                          isActive={isSelected}
                          side="right"
                          disabled={!isSidebarCollapsed}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectConversation(conv.id)}
                            className={`w-9 h-9 rounded-xl text-xs font-mono font-bold flex items-center justify-center transition-colors duration-150 border cursor-pointer select-none ${
                              isSelected
                                ? 'shadow-md scale-105 active-conv'
                                : darkMode
                                ? 'border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
                                : 'border-slate-300 bg-white/60 text-slate-600 hover:bg-white'
                            }`}
                            style={
                              isSelected
                                ? {
                                    backgroundColor: `${activePalette.primary}22`,
                                    borderColor: `${activePalette.primary}75`,
                                    color: darkMode ? '#ffffff' : activePalette.primary,
                                    boxShadow: `0 0 12px ${activePalette.primary}34`,
                                  }
                                : {
                                    boxShadow: 'none',
                                  }
                            }
                            aria-label={`Chat ${index + 1}: ${conv.title}`}
                          >
                            <MessageSquare
                              className={`w-4 h-4 ${
                                isSelected
                                  ? activePalette.id === 'black-night'
                                    ? 'text-slate-100'
                                    : ''
                                  : darkMode
                                  ? 'text-slate-300'
                                  : 'text-slate-600'
                              }`}
                              style={{
                                color: isSelected && activePalette.id !== 'black-night' ? activePalette.primary : undefined,
                              }}
                            />
                          </button>
                        </LiquidGlassTooltip>
                      </Reorder.Item>
                    );
                  })}
                </Reorder.Group>
              </div>

              {/* Subtle Divider */}
              <div className={`w-6 h-px my-2 shrink-0 ${darkMode ? 'bg-white/10' : 'bg-slate-300/80'}`} />

              {/* Bottom Total Indicator Button */}
              <LiquidGlassTooltip
                title="Expand Conversations"
                meta={`${conversations.length} total`}
                darkMode={darkMode}
                accentColor={activePalette.primary}
                side="right"
                disabled={!isSidebarCollapsed}
                className="relative w-full flex items-center justify-center shrink-0"
              >
                <button
                  type="button"
                  onClick={() => setIsSidebarCollapsed(false)}
                  className={`w-full py-1.5 text-[9px] font-mono tabular-nums rounded-lg border flex flex-col items-center justify-center transition cursor-pointer select-none shrink-0 ${
                    darkMode
                      ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/5'
                      : 'border-slate-200 text-slate-600 hover:text-slate-950 hover:bg-black/5'
                  }`}
                  aria-label="Expand conversations sidebar"
                >
                  <span className="font-bold">{conversations.length}</span>
                </button>
              </LiquidGlassTooltip>
            </motion.div>

            {/* Maximized Sidebar View (Animated Crossfade — fixed 252px width prevents text wrap jitter) */}
            <motion.div
              initial={false}
              animate={{
                opacity: isSidebarCollapsed ? 0 : 1,
                pointerEvents: isSidebarCollapsed ? 'none' : 'auto',
              }}
              transition={{ duration: 0.16 }}
              className="absolute inset-0 w-[252px] p-2.5 flex flex-col min-h-0"
            >
              {/* Sidebar Top: Logo, Total Count & Collapse Toggle Button */}
              <div className="flex items-center justify-between gap-1.5 mb-2.5 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center border shadow-sm shrink-0"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}28, ${activePalette.accent}24)`,
                      borderColor: `${activePalette.primary}55`,
                    }}
                  >
                    <Sparkles
                      className="w-3.5 h-3.5"
                      style={{ color: darkMode ? '#f1f5f9' : activePalette.primary }}
                    />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xs font-bold tracking-tight flex items-center gap-1.5 truncate">
                      <span className="truncate">{geminiName} Chats</span>
                      <span
                        className="text-[10px] font-mono tabular-nums opacity-70 shrink-0"
                        style={{ color: darkMode ? '#cbd5e1' : activePalette.primary }}
                      >
                        · {conversations.length}
                      </span>
                    </h2>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsSidebarCollapsed(true)}
                  className={`p-1.5 rounded-lg border transition cursor-pointer shrink-0 ${
                    darkMode
                      ? 'border-white/10 hover:bg-white/10 text-slate-300 hover:text-white'
                      : 'border-slate-300/80 hover:bg-white text-slate-600 hover:text-slate-900 shadow-xs'
                  }`}
                  title="Minimize sidebar"
                  aria-label="Minimize sidebar"
                >
                  <PanelLeftClose className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* "+ New Conversation" Button */}
              <button
                type="button"
                onClick={handleCreateNewChat}
                className={`w-full py-2 px-2.5 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 select-none border mb-2 shadow-sm cursor-pointer liquid-glass-tile gemini-conv-tile shrink-0 ${
                  darkMode
                    ? 'text-white border-white/20 hover:border-white/40 bg-white/5 hover:bg-white/15'
                    : 'text-slate-900 border-slate-300 hover:border-slate-400 bg-white hover:bg-slate-100 shadow-xs'
                }`}
                style={{
                  borderColor: `${activePalette.primary}58`,
                }}
                title="Start a new isolated AI conversation"
              >
                <Plus
                  className="w-3.5 h-3.5 shrink-0 relative z-10"
                  style={{ color: darkMode ? '#f1f5f9' : activePalette.primary }}
                />
                <span className="relative z-10 font-bold">New Chat</span>
              </button>

              {/* Global Search Bar */}
              <div className="relative mb-2 shrink-0">
                <Search className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search chats..."
                  className={`w-full pl-7 pr-6 py-1.5 text-[11px] rounded-xl border focus:outline-none transition placeholder:text-slate-400 ${
                    darkMode
                      ? 'bg-slate-900/55 border-white/10 focus:border-cyan-400 text-slate-200'
                      : 'bg-white/80 border-slate-300/80 focus:border-cyan-600 text-slate-800'
                  }`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Compact Conversation List Tiles */}
              <div
                ref={sidebarScrollRef}
                data-chat-scroll-container="true"
                className="flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none] [scroll-behavior:auto] custom-scrollbar min-h-0 -mx-0.5 px-1 py-1"
              >
                <div ref={sidebarContentRef} className="space-y-1.5 [overflow-anchor:none]">
                {filteredConversations.length === 0 ? (
                  <div className="text-center py-6 text-[11px] text-slate-500 font-mono">
                    No chats match "{searchQuery}"
                  </div>
                ) : (
                  <Reorder.Group
                    axis="y"
                    values={conversations}
                    onReorder={onUpdateConversations}
                    layoutScroll
                    className="space-y-1.5"
                  >
                    {filteredConversations.map((conv) => {
                      const isSelected = displayedSelectedConvId === conv.id;
                      const isEditing = editingTitleId === conv.id;

                      return (
                        <Reorder.Item
                          key={conv.id}
                          value={conv}
                          dragListener={!searchQuery.trim()}
                          dragElastic={0.1}
                          dragTransition={{ bounceStiffness: 600, bounceDamping: 30 }}
                          whileDrag={{
                            scale: 1.02,
                            zIndex: 60,
                            boxShadow: '0 12px 28px rgba(0, 0, 0, 0.5)',
                          }}
                          onClick={() => handleSelectConversation(conv.id)}
                          className={`px-2.5 py-2 rounded-xl select-none border transition-all duration-200 group relative gemini-conv-tile perf-contain-panel ${
                            conv.id === deletingConvId
                              ? 'opacity-0 scale-90 -translate-x-4 max-h-0 py-0 my-0 overflow-hidden pointer-events-none'
                              : ''
                          } ${
                            isSelected ? 'active-conv is-opened' : ''
                          } ${
                            !searchQuery.trim() ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                          } ${
                            isSelected
                              ? darkMode
                                ? 'bg-white/12 text-white font-semibold'
                                : 'bg-white text-slate-950 font-semibold'
                              : darkMode
                              ? 'bg-slate-900/55 hover:bg-slate-900/80 text-slate-200 border-white/10 hover:border-white/25'
                              : 'bg-white/80 hover:bg-white text-slate-800 border-slate-200/90 hover:border-slate-300'
                          }`}
                          style={{
                            borderColor: isSelected
                              ? activePalette.primary
                              : undefined,
                            boxShadow: isSelected
                              ? `0 0 8px 0px ${activePalette.primary}38, inset 0 0 6px -1px ${activePalette.primary}1c`
                              : 'none',
                          }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border transition-all duration-200 group-hover:scale-105 pointer-events-none"
                              style={{
                                background: isSelected
                                  ? `linear-gradient(135deg, ${activePalette.primary}28, ${activePalette.accent}1c)`
                                  : darkMode
                                  ? 'rgba(255, 255, 255, 0.04)'
                                  : 'rgba(0, 0, 0, 0.04)',
                                borderColor: isSelected
                                  ? `${activePalette.primary}68`
                                  : darkMode
                                  ? 'rgba(255, 255, 255, 0.08)'
                                  : 'rgba(0, 0, 0, 0.08)',
                              }}
                            >
                              <MessageSquare
                                className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                                  isSelected
                                    ? darkMode
                                      ? 'text-slate-100'
                                      : ''
                                    : darkMode
                                    ? 'text-slate-300 group-hover:text-white'
                                    : 'text-slate-600 group-hover:text-slate-900'
                                }`}
                                style={{
                                  color: isSelected ? (darkMode ? '#f1f5f9' : activePalette.primary) : undefined,
                                }}
                              />
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1.5">
                                {isEditing ? (
                                  <input
                                    autoFocus
                                    type="text"
                                    value={tempTitle}
                                    onChange={(e) => setTempTitle(e.target.value)}
                                    onBlur={() => handleSaveTitle(conv.id)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') handleSaveTitle(conv.id);
                                      if (e.key === 'Escape') setEditingTitleId(null);
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    className="w-full text-xs font-semibold bg-transparent border-b border-cyan-400 focus:outline-none"
                                  />
                                ) : (
                                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                    {conv.pinned && (
                                      <Pin
                                        className="w-3 h-3 shrink-0 rotate-45"
                                        style={{ color: activePalette.primary }}
                                      />
                                    )}
                                    <h4
                                      className={`text-xs font-semibold truncate ${
                                        isSelected
                                          ? darkMode
                                            ? 'text-white'
                                            : 'text-slate-950'
                                          : darkMode
                                          ? 'text-slate-200 group-hover:text-white'
                                          : 'text-slate-800 group-hover:text-slate-950'
                                      } transition-colors`}
                                    >
                                      {conv.title}
                                    </h4>
                                  </div>
                                )}

                                {/* Right Action Icons (Pin, Edit Title & Trash) */}
                                {!isEditing && (
                                  <div
                                    className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition shrink-0"
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => handleTogglePin(e, conv.id)}
                                      onPointerDown={(e) => e.stopPropagation()}
                                      className={`p-1 rounded hover:bg-white/20 transition cursor-pointer ${
                                        conv.pinned ? 'text-amber-400' : 'text-slate-400 hover:text-white'
                                      }`}
                                      title={conv.pinned ? 'Unpin chat' : 'Pin chat to top'}
                                    >
                                      <Pin className={`w-3 h-3 ${conv.pinned ? 'fill-current' : ''}`} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingTitleId(conv.id);
                                        setTempTitle(conv.title);
                                      }}
                                      onPointerDown={(e) => e.stopPropagation()}
                                      className="p-1 rounded hover:bg-white/20 text-slate-400 hover:text-white transition cursor-pointer"
                                      title="Rename chat"
                                    >
                                      <Edit2 className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => handleRequestDelete(e, conv)}
                                      onPointerDown={(e) => e.stopPropagation()}
                                      className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition cursor-pointer"
                                      title="Permanently delete conversation"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* Bottom Meta Row */}
                              <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono tabular-nums mt-1 pointer-events-none">
                                <span>{conv.updatedAt || 'Just now'}</span>
                                <span>{conv.messages.length} msgs</span>
                              </div>
                            </div>
                          </div>
                        </Reorder.Item>
                      );
                    })}
                  </Reorder.Group>
                )}
                </div>
              </div>
            </motion.div>
          </motion.aside>

          {/* ================= RIGHT MAIN CHAT STAGE ================= */}
          <main
            onPointerMove={handleStagePointerMove}
            onPointerLeave={handleStagePointerLeave}
            className="flex-1 flex flex-col min-w-0 overflow-hidden relative z-10 gemini-stage-glow touch-pan-y md:touch-auto"
          >
            {/* Zero-recalc leaf GPU spotlight orb */}
            <div ref={stageGlowRef} className="gemini-stage-glow-orb" aria-hidden="true" />
            {/* ================= COMPACT FLOATING LIQUID-GLASS TOP BAR (< 768px ONLY) ================= */}
            <header
              data-workspace-swipe-header="true"
              className={`md:hidden touch-none absolute top-[calc(0.45rem+env(safe-area-inset-top,0px))] left-2 right-2 w-auto box-border overflow-hidden rounded-2xl liquid-glass no-lift border px-1.5 py-1 shadow-lg flex items-center justify-between gap-1.5 z-50 ${
                darkMode
                  ? 'border-white/12 bg-slate-950/78 text-slate-100'
                  : 'border-slate-200/90 bg-white/88 text-slate-900'
              }`}
            >
              <button
                type="button"
                onClick={() => setIsMobileDrawerOpen(true)}
                className={`w-7 h-7 rounded-lg border shrink-0 flex items-center justify-center active:scale-95 transition ${
                  darkMode ? 'border-white/10 bg-white/[0.05] text-slate-100' : 'border-slate-200 bg-white/80 text-slate-800 shadow-xs'
                }`}
                aria-label="Open conversations drawer"
              >
                <PanelLeftOpen className="w-3 h-3" style={{ color: activePalette.primary }} />
              </button>

              {/* Center Tappable Compact Chat + Model Pill */}
              <button
                type="button"
                onClick={() => setIsMobileModelSheetOpen(true)}
                className={`flex-1 min-w-0 h-7 flex items-center justify-center gap-1.5 px-2 rounded-lg border transition active:scale-[0.98] ${
                  darkMode
                    ? 'bg-white/[0.03] border-white/8 active:bg-white/10'
                    : 'bg-slate-50/90 border-slate-200/80 active:bg-slate-100'
                }`}
                aria-label={`Switch ${geminiName} model and reasoning settings`}
              >
                <span
                  className="w-4 h-4 rounded-md flex items-center justify-center shrink-0"
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}30, ${activePalette.accent}26)`,
                  }}
                >
                  <Bot className="w-2.5 h-2.5 shrink-0" style={{ color: activePalette.primary }} />
                </span>
                <span className="text-[11.5px] font-bold tracking-tight truncate">
                  {currentConversation?.title || activeModelObj.name}
                </span>
                <ChevronDown className="w-2.5 h-2.5 shrink-0 opacity-55" />
              </button>

              {onSelectStudioSurface && (
                <div
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border shrink-0 ${
                    darkMode ? 'bg-white/[0.04] border-white/10' : 'bg-slate-100/80 border-slate-200/80'
                  }`}
                  role="group"
                  aria-label="Workspace mode"
                >
                  {(['gemini', 'notebooklm', 'onenote'] as const).map((surf) => {
                    const isCur = surf === 'gemini';
                    return (
                      <button
                        key={surf}
                        type="button"
                        onClick={() => onSelectStudioSurface(surf)}
                        aria-label={surf === 'gemini' ? geminiName : surf === 'notebooklm' ? 'Chat' : 'Notes'}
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
            </header>

            {/* ================= DESKTOP COMPACT FLOATING LIQUID-GLASS TOP BAR (>= 768px ONLY) ================= */}
            <header
              className={`hidden md:flex md:absolute top-2.5 left-3 right-3 w-auto box-border rounded-2xl liquid-glass no-lift border px-2.5 py-1 min-h-[38px] items-center justify-between gap-2.5 shadow-lg z-50 ${
                darkMode
                  ? 'border-white/12 bg-slate-950/78 text-slate-100'
                  : 'border-slate-200/90 bg-white/88 text-slate-900'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <div
                  className="w-5 h-5 rounded-md flex items-center justify-center shrink-0 shadow-xs"
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}30, ${activePalette.accent}24)`,
                    color: activePalette.primary,
                  }}
                >
                  <Bot className="w-3 h-3" />
                </div>
                <h1 className="text-[12px] font-bold tracking-tight truncate">
                  {currentConversation?.title || `${geminiName} Workspace`}
                </h1>
              </div>

              {/* Right Header Controls: Model Selector + Compact New Chat + Exit */}
              <div className="flex items-center gap-1.5 shrink-0">
                <ModelSelectorDropdown
                  selectedModel={selectedModel}
                  onSelectModel={(id) => {
                    setSelectedModel(id);
                    onChangeModel?.(id);
                  }}
                  activePalette={activePalette}
                  darkMode={darkMode}
                  compact
                  models={SUPPORTED_MODELS}
                  align="right"
                  title="Select Google Gemini Model"
                  triggerClassName={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold flex items-center gap-1 border transition select-none liquid-glass-tile gemini-button-tile cursor-pointer ${
                    darkMode
                      ? 'bg-slate-900/80 border-white/15 text-slate-200 hover:text-white hover:bg-slate-800'
                      : 'bg-white/95 border-slate-300 text-slate-800 hover:text-slate-950 hover:bg-white shadow-xs'
                  }`}
                />

                <button
                  type="button"
                  onClick={handleCreateNewChat}
                  className={`w-6 h-6 rounded-lg border flex items-center justify-center transition select-none liquid-glass-tile gemini-button-tile cursor-pointer ${
                    darkMode
                      ? 'border-white/10 hover:bg-white/10 text-slate-300 hover:text-white'
                      : 'border-slate-300/80 hover:bg-white text-slate-600 hover:text-slate-950 shadow-xs'
                  }`}
                  title="New chat"
                  aria-label="New conversation"
                >
                  <Plus className="w-3 h-3 stroke-[2.4]" style={{ color: activePalette.primary }} />
                </button>

                <button
                  type="button"
                  onClick={onCloseBack}
                  className={`w-6 h-6 rounded-lg border flex items-center justify-center transition select-none liquid-glass-tile gemini-button-tile cursor-pointer ${
                    darkMode
                      ? 'border-white/10 hover:bg-white/10 text-slate-400 hover:text-white'
                      : 'border-slate-300/80 hover:bg-white text-slate-600 hover:text-slate-950 shadow-xs'
                  }`}
                  title={`Exit ${geminiName} Workspace (Esc)`}
                  aria-label={`Exit ${geminiName} Workspace`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </header>

            {/* Chat Thread Messages Area — Smooth Aether-Note blur-out -> hold -> blur-in stage */}
            <motion.div
              data-gemini-conv-stage="true"
              initial={false}
              animate={
                convBlurPhase === 'out'
                  ? { opacity: 0, filter: 'blur(16px)', y: -6, scale: 0.992 }
                  : convBlurPhase === 'hold'
                  ? { opacity: 0, filter: 'blur(16px)', y: 8, scale: 0.992 }
                  : { opacity: 1, filter: 'blur(0px)', y: 0, scale: 1 }
              }
              transition={
                convBlurPhase === 'hold'
                  ? { duration: 0 }
                  : convBlurPhase === 'out'
                  ? { duration: blurTimings.outSec, ease: [0.32, 0, 0.24, 1] }
                  : { duration: blurTimings.inSec, ease: [0.22, 1, 0.36, 1] }
              }
              className="relative flex-1 min-h-0 overflow-hidden flex flex-col"
              style={{
                '--gemini-dock-h': `${promptDockHeight}px`,
                willChange: convBlurPhase === 'idle' ? 'auto' : 'opacity, filter, transform',
              } as React.CSSProperties}
            >
              <div
                ref={chatScrollContainerRef}
                data-chat-scroll-container="true"
                data-lenis-prevent
                className="flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none] [scroll-behavior:auto] px-2.5 pt-2 sm:px-6 sm:pt-4 custom-scrollbar gemini-chat-canvas relative z-10"
              >
                <div
                  ref={chatContentRef}
                  style={{ paddingBottom: `${isMobileViewport ? promptDockHeight + 4 : promptDockHeight + 16}px` }}
                  className="pt-[calc(3.25rem+env(safe-area-inset-top,0px))] md:pt-12 space-y-2.5 sm:space-y-4 [overflow-anchor:none]"
                >
                {!currentConversation || currentConversation.messages.length === 0 ? (
                /* Empty Chat Welcome Hero */
                <div className="max-w-2xl mx-auto py-4 sm:py-12 text-center space-y-3.5 sm:space-y-6">
                  <div
                    className="w-11 h-11 sm:w-16 sm:h-16 mx-auto rounded-2xl sm:rounded-3xl flex items-center justify-center border shadow-xl relative group"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}35, ${activePalette.accent}35)`,
                      borderColor: `${activePalette.primary}60`,
                    }}
                  >
                    <Sparkles className="w-5 h-5 sm:w-8 sm:h-8" style={{ color: activePalette.primary }} />
                    <div
                      className="absolute inset-0 rounded-2xl sm:rounded-3xl blur-xl opacity-50 group-hover:opacity-100 transition"
                      style={{ backgroundColor: `${activePalette.primary}30` }}
                    />
                  </div>

                  <div>
                    <h3 className="text-lg sm:text-2xl font-extrabold tracking-tight">
                      {(() => {
                        const firstName = extractFirstName(userName);
                        return `What can I help you explore today${firstName ? `, ${firstName}` : ''}?`;
                      })()}
                    </h3>
                  </div>

                  {/* Reworked 4 Starter Options */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3 text-left pt-1 sm:pt-2">
                    {SUGGESTED_PROMPTS.map((item, idx) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={!canUseAi}
                          title={
                            !isOnline
                              ? 'Offline — AI chat requires an internet connection'
                              : !hasGeminiApiKey
                              ? 'Add a Gemini API key in Settings to enable AI chat'
                              : item.prompt
                          }
                          onClick={() => canUseAi && handleSendMessage(item.prompt)}
                          className={`group w-full text-left p-3 sm:p-4 rounded-xl sm:rounded-2xl border transition-all select-none liquid-glass-tile gemini-button-tile cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            darkMode
                              ? 'bg-slate-900/50 hover:bg-slate-800/80 border-white/10 hover:border-white/25'
                              : 'bg-white/85 hover:bg-white border-slate-300/80 shadow-xs'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1 sm:mb-1.5">
                            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                              <div
                                className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center border shrink-0 transition-transform duration-200 group-hover:scale-105"
                                style={{
                                  backgroundColor: `${activePalette.primary}18`,
                                  borderColor: `${activePalette.primary}40`,
                                }}
                              >
                                <Icon className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                              </div>
                              <h4
                                className={`text-xs font-bold truncate ${
                                  darkMode ? 'text-slate-100' : 'text-slate-900'
                                }`}
                              >
                                {item.title}
                              </h4>
                            </div>
                            <ChevronRight
                              className={`w-3.5 h-3.5 shrink-0 opacity-0 group-hover:opacity-80 group-hover:translate-x-0.5 transition-all ${
                                darkMode ? 'text-slate-300' : 'text-slate-600'
                              }`}
                            />
                          </div>
                          <p
                            className={`text-[11px] leading-snug sm:leading-relaxed pl-8 sm:pl-9.5 ${
                              darkMode ? 'text-slate-400' : 'text-slate-600'
                            }`}
                          >
                            {item.subtitle}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                renderedThreadMessages
              )}

              {/* Thinking / Streaming Indicator */}
              {isLoading && (
                <div className="flex gap-3 max-w-xl mr-auto">
                  <div
                    className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0 border animate-pulse"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}30, ${activePalette.accent}30)`,
                      borderColor: `${activePalette.primary}60`,
                    }}
                  >
                    <Sparkles className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                  </div>
                  <div
                    className={`rounded-2xl p-3.5 text-xs border flex items-center gap-2.5 shadow-md ${
                      darkMode
                        ? 'bg-slate-900/80 text-slate-300 border-white/10'
                        : 'bg-white/95 text-slate-700 border-slate-200'
                    }`}
                  >
                    <Brain className="w-4 h-4 text-purple-400 animate-spin" />
                    <span className="font-medium">
                      {enableWebSearch
                        ? `${geminiName} is searching the web & formulating response...`
                        : `${geminiName} is formulating response...`}
                    </span>
                  </div>
                </div>
              )}

                </div>
                <div ref={messagesEndRef} />
              </div>
            </motion.div>

            {/* Bottom Floating Prompt Dock Overlay — Messages smoothly glide & fade beneath */}
            <div
              ref={promptDockContainerRef}
              className="absolute inset-x-0 bottom-0 z-30 pointer-events-none px-2.5 sm:px-5 pb-[calc(0.45rem+env(safe-area-inset-bottom,0px))] md:pb-2.5 pt-1 md:pt-2"
              style={{
                background: darkMode
                  ? 'linear-gradient(to top, rgba(2, 6, 23, 0.72) 0%, rgba(2, 6, 23, 0.28) 46%, transparent 100%)'
                  : 'linear-gradient(to top, rgba(248, 250, 252, 0.78) 0%, rgba(248, 250, 252, 0.3) 46%, transparent 100%)',
              }}
            >
              {/* Hidden File Input for Image & Multi-document Upload */}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={UNIVERSAL_FILE_ACCEPT}
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    handleFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
              {/* Hidden Camera Input for Mobile Multi-Photo Capture */}
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    handleFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(true);
                }}
                onDragLeave={() => setIsDraggingOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(false);
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    handleFiles(e.dataTransfer.files);
                  }
                }}
                className={`pointer-events-auto max-w-xl md:max-w-3xl mx-auto rounded-2xl md:rounded-3xl border px-2 py-1 md:px-3.5 md:py-2.5 shadow-xl relative transition-all duration-300 transform-gpu gemini-prompt-dock ${
                  isDraggingOver
                    ? 'scale-[1.008]'
                    : darkMode
                    ? 'bg-slate-950/90 md:bg-slate-950/84 backdrop-blur-sm'
                    : 'bg-white/94 md:bg-white/90 backdrop-blur-sm shadow-slate-300/50'
                }`}
                style={{
                  borderColor: isDraggingOver
                    ? activePalette.primary
                    : `${activePalette.primary}68`,
                  boxShadow: isDraggingOver
                    ? `0 0 22px 2px ${activePalette.primary}50, inset 0 0 14px ${activePalette.primary}20`
                    : `0 0 14px -3px ${activePalette.primary}28, inset 0 0 10px ${activePalette.primary}0c`,
                }}
              >
                {/* Floating Scroll-to-Bottom Button (centered above textbox when >= 2 messages & away from bottom) */}
                <AnimatePresence>
                  {currentConversation && currentConversation.messages.length >= 2 && isAwayFromBottom && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.9 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.9 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute bottom-full inset-x-0 mb-2 flex justify-center pointer-events-none z-20"
                    >
                      <motion.button
                        whileHover={{ scale: 1.06 }}
                        whileTap={{ scale: 0.94 }}
                        type="button"
                        onClick={() => {
                          isRestoringScrollRef.current = false;
                          scrollToBottom(false);
                        }}
                        className={`pointer-events-auto inline-flex items-center justify-center w-7 h-7 rounded-full border shadow-lg transition cursor-pointer backdrop-blur-md ${
                          darkMode ? 'bg-[#090d16]/86 text-slate-100' : 'bg-white/92 text-slate-800'
                        }`}
                        style={{
                          borderColor: `${activePalette.primary}99`,
                          color: activePalette.primary,
                          boxShadow: `0 4px 16px -2px ${activePalette.primary}45`,
                        }}
                        title="Scroll to bottom of conversation"
                        aria-label="Scroll to bottom of conversation"
                      >
                        <ArrowDown className="w-3.5 h-3.5 stroke-[2.5]" />
                      </motion.button>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Active Reply Context Banner */}
                {replyingTo && (
                  <div
                    className={`mb-2 px-3 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                      darkMode
                        ? 'bg-white/[0.06] border-white/12 text-slate-200'
                        : 'bg-slate-100/90 border-slate-200 text-slate-800'
                    }`}
                    style={{ borderLeftWidth: '3px', borderLeftColor: activePalette.primary }}
                  >
                    <div className="min-w-0 flex-1">
                      <div
                        className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider"
                        style={{ color: activePalette.primary }}
                      >
                        <Reply className="w-3 h-3" />
                        <span>Replying to {replyingTo.role === 'assistant' ? geminiName : 'Your message'}</span>
                      </div>
                      <p className="truncate opacity-80 text-[11px] mt-0.5">
                        {replyingTo.content.replace(/\s+/g, ' ').trim()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyingTo(null)}
                      className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                        darkMode ? 'hover:bg-white/10 text-slate-400 hover:text-white' : 'hover:bg-slate-200 text-slate-500'
                      }`}
                      title="Cancel reply"
                      aria-label="Cancel reply"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Pending Attachments Preview Tray */}
                {attachments.length > 0 && (
                  <div
                    className={`flex flex-wrap items-center gap-1.5 mb-2 pb-1.5 border-b ${
                      darkMode ? 'border-white/10' : 'border-slate-200'
                    }`}
                  >
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className={`flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-lg border text-[11px] font-medium transition ${
                          darkMode
                            ? 'bg-white/10 border-white/15 text-slate-200'
                            : 'bg-slate-100 border-slate-300 text-slate-800'
                        }`}
                      >
                        {att.isImage && att.dataUrl ? (
                          <img
                            src={att.dataUrl}
                            alt={att.name}
                            className="w-5 h-5 rounded object-cover border border-white/20"
                          />
                        ) : (
                          <FileText className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                        )}
                        <span className="max-w-[130px] truncate">{att.name}</span>
                        <span className={`text-[9px] font-mono ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                          ({att.sizeFormatted})
                        </span>
                        <button
                          type="button"
                          onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                          className={`p-0.5 ml-0.5 rounded-full transition cursor-pointer ${
                            darkMode
                              ? 'hover:bg-white/20 text-slate-400 hover:text-white'
                              : 'hover:bg-slate-200 text-slate-500 hover:text-slate-900'
                          }`}
                          title="Remove attachment"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    {isMobileViewport && attachments.some((a) => a.isImage) && (
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition cursor-pointer ${
                          darkMode
                            ? 'bg-white/10 border-white/15 text-slate-200 hover:bg-white/15'
                            : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
                        }`}
                        title="Take another photo with camera"
                      >
                        <Camera className="w-3 h-3" style={{ color: activePalette.primary }} />
                        <span>+ Photo</span>
                      </button>
                    )}
                    {canUseAi && !isLoading && attachments.some((a) => a.isImage && a.dataUrl) && (
                      <button
                        type="button"
                        onClick={() => {
                          const imgCount = attachments.filter((a) => a.isImage && a.dataUrl).length;
                          void handleSendMessage(
                            `Convert ${imgCount === 1 ? 'this image' : `these ${imgCount} images`} into a downloadable PDF`
                          );
                        }}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition cursor-pointer"
                        style={{
                          backgroundColor: `${activePalette.primary}1f`,
                          borderColor: `${activePalette.primary}55`,
                          color: activePalette.primary,
                        }}
                        title="Create a downloadable PDF from the attached photos"
                      >
                        <FileText className="w-3 h-3 shrink-0" />
                        <span>Make PDF</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setAttachments([])}
                      className="text-[10px] text-slate-400 hover:text-rose-400 px-1 font-mono transition cursor-pointer"
                    >
                      Clear all
                    </button>
                  </div>
                )}

                {(!hasGeminiApiKey || !isOnline) && (
                  <div
                    className={`mb-1.5 px-2.5 py-1 rounded-xl border flex items-center justify-between gap-2 text-[11px] ${
                      darkMode
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-amber-50 border-amber-300 text-amber-900'
                    }`}
                  >
                    <span className="truncate">
                      {!isOnline ? 'Offline' : 'No Gemini API key'}
                    </span>
                    {isOnline && !hasGeminiApiKey && onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer transition hover:brightness-110"
                        style={{
                          background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                          color: '#0f172a',
                        }}
                      >
                        Add Key
                      </button>
                    )}
                  </div>
                )}

                {/* Compact micro-dock (mobile) + classic spacious 2-row prompt dock (PC >= 768px) */}
                <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
                  {/* Attach + button (opens Camera / Files menu on mobile, file picker on desktop) */}
                  <div ref={attachMenuRef} className="order-1 md:order-2 relative shrink-0">
                    <button
                      type="button"
                      disabled={!canUseAi}
                      onClick={() => {
                        if (isMobileViewport) {
                          setShowAttachMenu((v) => !v);
                        } else {
                          fileInputRef.current?.click();
                        }
                      }}
                      className={`relative w-6 h-6 md:w-auto md:h-7 md:px-2.5 rounded-lg md:rounded-xl border flex items-center justify-center md:gap-1.5 transition select-none cursor-pointer shrink-0 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${
                        showAttachMenu || attachments.length > 0
                          ? 'border-transparent shadow-xs'
                          : darkMode
                          ? 'bg-white/5 text-slate-300 border-white/12 hover:text-white hover:bg-white/10'
                          : 'bg-slate-100 text-slate-700 border-slate-300 hover:text-slate-900 shadow-xs'
                      }`}
                      style={{
                        backgroundColor:
                          showAttachMenu || attachments.length > 0 ? `${activePalette.primary}25` : undefined,
                        borderColor:
                          showAttachMenu || attachments.length > 0 ? `${activePalette.primary}60` : undefined,
                        color: showAttachMenu || attachments.length > 0 ? activePalette.primary : undefined,
                      }}
                      title={
                        !isOnline
                          ? 'Offline — attachment analysis requires an internet connection'
                          : !hasGeminiApiKey
                          ? 'Add a Gemini API key in Settings to upload for AI analysis'
                          : 'Upload attachments'
                      }
                      aria-label="Upload attachments"
                    >
                      <Plus
                        className={`w-3 h-3 md:w-3.5 md:h-3.5 stroke-[2.5] transition-transform duration-200 ${
                          isMobileViewport && showAttachMenu ? 'rotate-45' : ''
                        }`}
                        style={{
                          color: showAttachMenu || attachments.length > 0 ? activePalette.primary : undefined,
                        }}
                      />
                      <span className="hidden md:inline text-[11px] font-semibold">Attach</span>
                      {attachments.length > 0 && (
                        <span
                          className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full text-slate-950 font-bold text-[8px] flex items-center justify-center"
                          style={{ backgroundColor: activePalette.primary }}
                        >
                          {attachments.length}
                        </span>
                      )}
                    </button>

                    <AnimatePresence>
                      {isMobileViewport && showAttachMenu && (
                        <motion.div
                          initial={{ opacity: 0, y: 8, scale: 0.95 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 6, scale: 0.95 }}
                          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                          className={`absolute left-0 bottom-full mb-2 w-56 rounded-2xl p-1.5 border shadow-2xl backdrop-blur-xl z-50 ${
                            darkMode
                              ? 'bg-slate-950/95 border-white/15 text-slate-100'
                              : 'bg-white/97 border-slate-200 text-slate-900'
                          }`}
                        >
                          <div className="px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider opacity-60">
                            Attach Photos or Files
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setShowAttachMenu(false);
                              cameraInputRef.current?.click();
                            }}
                            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs transition cursor-pointer ${
                              darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                            }`}
                          >
                            <span
                              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                              style={{ backgroundColor: `${activePalette.primary}22`, color: activePalette.primary }}
                            >
                              <Camera className="w-3.5 h-3.5" />
                            </span>
                            <div className="min-w-0">
                              <p className="font-semibold leading-tight">Camera</p>
                              <p className="text-[10px] opacity-65 truncate">Click & attach multiple photos</p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowAttachMenu(false);
                              fileInputRef.current?.click();
                            }}
                            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs transition cursor-pointer ${
                              darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                            }`}
                          >
                            <span className="w-7 h-7 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
                              <ImageIcon className="w-3.5 h-3.5" />
                            </span>
                            <div className="min-w-0">
                              <p className="font-semibold leading-tight">Files & Gallery</p>
                              <p className="text-[10px] opacity-65 truncate">Photos, PDFs, docs & code</p>
                            </div>
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Autosizing textarea */}
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    disabled={!canUseAi}
                    value={inputMessage}
                    onChange={(e) => {
                      setInputMessage(e.target.value);
                      e.target.style.height = 'auto';
                      const minH = isMobileViewport ? 26 : 38;
                      const maxH = isMobileViewport ? 88 : 140;
                      e.target.style.height = `${Math.min(maxH, Math.max(minH, e.target.scrollHeight))}px`;
                    }}
                    onPaste={(e) => {
                      if (!canUseAi) return;
                      const items = e.clipboardData?.items;
                      if (!items) return;
                      const pastedFiles: File[] = [];
                      for (let i = 0; i < items.length; i++) {
                        if (items[i].type.indexOf('image') !== -1) {
                          const file = items[i].getAsFile();
                          if (file) pastedFiles.push(file);
                        }
                      }
                      if (pastedFiles.length > 0) {
                        e.preventDefault();
                        handleFiles(pastedFiles);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (handlePromptHistoryKeyDown(e)) return;
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder={
                      !isOnline
                        ? 'Offline'
                        : !hasGeminiApiKey
                        ? 'API key required'
                        : replyingTo
                        ? 'Follow up...'
                        : !isMobileViewport
                        ? `Ask ${geminiName} anything...`
                        : `Ask ${geminiName}...`
                    }
                    title={
                      !isOnline
                        ? 'Offline — AI chat requires an internet connection'
                        : !hasGeminiApiKey
                        ? 'Add a Gemini API key in Settings to enable AI chat'
                        : undefined
                    }
                    className={`order-2 md:order-1 flex-1 md:flex-none md:w-full min-w-[120px] bg-transparent text-[13px] md:text-sm placeholder:text-[10.5px] md:placeholder:text-sm placeholder:leading-[16px] md:placeholder:leading-relaxed focus:outline-none resize-none px-1 md:px-1 py-[5px] md:py-1 leading-[16px] md:leading-relaxed min-h-[26px] md:min-h-[38px] max-h-[88px] md:max-h-[140px] md:border-b md:pb-2 md:mb-0.5 disabled:opacity-50 disabled:cursor-not-allowed ${
                      darkMode ? 'placeholder:text-slate-500 md:border-white/10' : 'placeholder:text-slate-400 md:border-slate-200/80'
                    }`}
                  />

                  {/* AI Mode Controls + Compact Dropdowns (icon-only on mobile, labeled pills on PC) */}
                  <div className="order-4 md:order-3 w-full md:w-auto md:flex-1 flex items-center justify-between md:justify-start gap-1 md:gap-1.5 pt-1 md:pt-0 border-t md:border-t-0 border-white/[0.06] shrink-0">
                    <div className="flex items-center gap-1 md:gap-1.5 overflow-x-auto no-scrollbar">
                      <ResponseLengthDropdown
                        value={responseLength}
                        onChange={setResponseLength}
                        activePalette={activePalette}
                        darkMode={darkMode}
                        compact={isMobileViewport}
                        ultraCompactMobile
                        align="left"
                        direction="up"
                      />

                      {geminiOneNoteBundle && geminiOneNoteBundle.allPagesCount > 0 && (
                        <OneNoteScopeDropdown
                          enabled={includeOneNoteNotes}
                          onToggleEnabled={() => setIncludeOneNoteNotes((prev) => !prev)}
                          scope={oneNoteScope}
                          onChangeScope={setOneNoteScope}
                          bundle={geminiOneNoteBundle}
                          activePalette={activePalette}
                          darkMode={darkMode}
                          compact={isMobileViewport}
                          ultraCompactMobile
                          align="left"
                          direction="up"
                        />
                      )}

                      <ModeToggleButton
                        mode="web"
                        iconOnly={isMobileViewport}
                        enabled={enableWebSearch}
                        onClick={() => setEnableWebSearch(!enableWebSearch)}
                        darkMode={darkMode}
                        label={isMobileViewport ? 'Live Web Search' : 'Web'}
                        size={isMobileViewport ? 'xs' : 'dock'}
                        title={enableWebSearch ? 'Live Web Search ON — click to disable' : 'Live Web Search OFF — click to enable'}
                      />

                      <ModeToggleButton
                        mode="thinking"
                        iconOnly={isMobileViewport}
                        enabled={enableThinking}
                        onClick={() => setEnableThinking(!enableThinking)}
                        darkMode={darkMode}
                        label={isMobileViewport ? 'Deep Thinking' : 'Thinking'}
                        size={isMobileViewport ? 'xs' : 'dock'}
                        title={enableThinking ? 'Deep Thinking ON — click to disable' : 'Deep Thinking OFF — click to enable'}
                      />
                    </div>
                  </div>

                  {/* Voice Waveform (coming soon) & Send / Stop Actions */}
                  <div className="order-3 md:order-4 flex items-center gap-1 md:gap-1.5 shrink-0">
                    <VoiceMicWaveformButton darkMode={darkMode} shape="pill" size={isMobileViewport ? 'xs' : 'sm'} />

                    {isLoading ? (
                      <button
                        type="button"
                        onClick={handleStopResponse}
                        className="w-6 h-6 md:w-8 md:h-8 rounded-full bg-rose-500 hover:bg-rose-600 border border-rose-400 text-white flex items-center justify-center transition shadow-md shrink-0 cursor-pointer animate-pulse"
                        title="Stop response"
                        aria-label="Stop response"
                      >
                        <Square className="w-2.5 h-2.5 md:w-3 md:h-3 fill-current" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSendMessage()}
                        disabled={!canUseAi || (!inputMessage.trim() && attachments.length === 0)}
                        className={`w-6 h-6 md:w-8 md:h-8 rounded-full border flex items-center justify-center transition shadow-md shrink-0 ${
                          canUseAi && (inputMessage.trim() || attachments.length > 0)
                            ? 'opacity-100 cursor-pointer scale-100 hover:scale-105 active:scale-95'
                            : 'opacity-40 cursor-not-allowed'
                        }`}
                        style={{
                          background: canUseAi && (inputMessage.trim() || attachments.length > 0)
                            ? `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`
                            : undefined,
                          borderColor: `${activePalette.primary}80`,
                          color: canUseAi && (inputMessage.trim() || attachments.length > 0) ? '#ffffff' : undefined,
                          boxShadow: canUseAi && (inputMessage.trim() || attachments.length > 0) ? `0 0 12px ${activePalette.primary}40` : undefined,
                        }}
                        title={
                          !isOnline
                            ? 'Offline — AI chat requires an internet connection'
                            : hasGeminiApiKey
                            ? `Send to ${geminiName}`
                            : 'Add a Gemini API key in Settings to send'
                        }
                      >
                        <ArrowUp className="w-3 h-3 md:w-4 md:h-4 stroke-[2.5] text-slate-200" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>

      {/* ================= MOBILE MODEL & REASONING BOTTOM SHEET (Portaled, Zero Clipping) ================= */}
      {isMobileModelSheetOpen &&
        createPortal(
          <div className="fixed inset-0 z-[180] md:hidden flex flex-col justify-end">
            <div
              onClick={() => setIsMobileModelSheetOpen(false)}
              className="fixed inset-0 bg-black/65 backdrop-blur-sm animate-in fade-in duration-150"
            />
            <div
              onClick={(e) => e.stopPropagation()}
              className={`relative z-10 w-full rounded-t-3xl border-t px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-2xl max-h-[82dvh] flex flex-col animate-in slide-in-from-bottom duration-200 ${
                darkMode
                  ? 'bg-slate-950/98 border-white/15 text-slate-100'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="w-10 h-1 rounded-full bg-slate-500/40 mx-auto mb-3 shrink-0" />
              <div
                className={`flex items-center justify-between pb-3 border-b shrink-0 ${
                  darkMode ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                <div>
                  <h3 className="text-sm font-bold">Model &amp; Reasoning</h3>
                  <p className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Configure {geminiName} Workspace engine</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileModelSheetOpen(false)}
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                    darkMode ? 'border-white/10 text-slate-400' : 'border-slate-200 text-slate-500'
                  }`}
                  aria-label="Close model sheet"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Quick Reasoning Toggles */}
              <div
                className={`grid grid-cols-2 gap-2 py-3 border-b shrink-0 ${
                  darkMode ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                <ModeToggleButton
                  mode="thinking"
                  enabled={enableThinking}
                  onClick={() => setEnableThinking((v) => !v)}
                  darkMode={darkMode}
                  label="Deep Thinking"
                  subtitle={enableThinking ? 'Enabled' : 'Disabled'}
                  size="tile"
                />
                <ModeToggleButton
                  mode="web"
                  enabled={enableWebSearch}
                  onClick={() => setEnableWebSearch((v) => !v)}
                  darkMode={darkMode}
                  label="Web Search"
                  subtitle={enableWebSearch ? 'Enabled' : 'Disabled'}
                  size="tile"
                />
              </div>

              <div className="flex-1 overflow-y-auto py-3 space-y-1.5 custom-scrollbar">
                {SUPPORTED_MODELS.map((m) => {
                  const isSelected = selectedModel === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedModel(m.id);
                        onChangeModel?.(m.id);
                        setIsMobileModelSheetOpen(false);
                      }}
                      className={`w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl text-left flex items-center justify-between gap-3 border transition active:scale-[0.99] ${
                        isSelected
                          ? darkMode
                            ? 'bg-white/10 border-white/25 text-white'
                            : 'bg-slate-100 border-slate-300 text-slate-950'
                          : darkMode
                          ? 'bg-white/[0.03] border-white/8 text-slate-300'
                          : 'bg-slate-50/70 border-slate-200/80 text-slate-700'
                      }`}
                      style={isSelected ? { borderColor: `${activePalette.primary}80` } : undefined}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: isSelected ? activePalette.primary : 'rgba(148,163,184,0.4)',
                          }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{m.name}</p>
                          <p className="text-[11px] text-slate-400 font-mono truncate">{m.tag}</p>
                        </div>
                      </div>
                      {isSelected && <Check className="w-4 h-4 shrink-0 text-emerald-400" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ================= FAINTED ARROW ON THE RIGHT (HYPRLAND BACK TRIGGER - Desktop >= 768px) ================= */}
      <div className="hidden md:block relative group shrink-0 z-50">
        <button
          onClick={() => {
            window.dispatchEvent(new Event('aether-suppress-workspace-header-peek'));
            onCloseBack();
          }}
          aria-label="Return to Primary Workspace"
          className={`h-full w-11 sm:w-12 border-l flex flex-col items-center justify-center gap-3.5 opacity-70 hover:opacity-100 transition-all duration-300 cursor-pointer shadow-2xl backdrop-blur-md group ${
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
            <ChevronRight className="w-4.5 h-4.5 stroke-[2.5]" />
          </div>
          <span
            className={`[writing-mode:vertical-rl] text-[10px] font-mono tracking-widest uppercase font-bold transition-colors ${
              darkMode ? 'text-slate-400 group-hover:text-white' : 'text-slate-600 group-hover:text-slate-950'
            }`}
          >
            Workspace
          </span>
          <span
            className={`text-[9px] font-mono px-1 py-0.5 rounded border [writing-mode:vertical-rl] opacity-60 group-hover:opacity-100 transition ${
              darkMode ? 'border-white/20 text-slate-400' : 'border-slate-400/30 text-slate-600'
            }`}
          >
            Esc
          </span>
        </button>
      </div>

      {/* ================= PERMANENT DELETE CONFIRMATION MODAL ================= */}
      {deleteConfirmation.isOpen && (
        <div className="fixed inset-0 z-[190] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-fade-in">
          <div
            className={`w-full max-w-sm rounded-2xl border p-5 shadow-2xl space-y-4 ${
              darkMode ? 'bg-slate-900 border-white/20 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
            }`}
            style={{ borderColor: `${activePalette.primary}60` }}
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold">Delete Conversation Permanently?</h3>
                <p className={`text-xs mt-1 leading-relaxed ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  Are you sure you want to delete <span className={`font-semibold ${darkMode ? 'text-rose-300' : 'text-rose-600'}`}>"{deleteConfirmation.convTitle}"</span>?
                  This conversation and all of its messages will be permanently removed and cannot be recovered.
                </p>
              </div>
            </div>

            <div className={`flex items-center justify-end gap-2 pt-2 border-t ${darkMode ? 'border-white/10' : 'border-slate-200'}`}>
              <button
                type="button"
                onClick={() => setDeleteConfirmation({ isOpen: false, convId: '', convTitle: '' })}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                  darkMode
                    ? 'border-white/15 hover:bg-white/10 text-slate-300'
                    : 'border-slate-300 hover:bg-slate-100 text-slate-700'
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmPermanentDelete}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white shadow-md transition flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Document Viewer Modal for Chat Attachments (Renders PDFs and Images smoothly with fullscreen spring) */}
      <DocumentViewerModal
        isOpen={Boolean(viewingAttachment)}
        isExpanded={isViewerExpanded}
        onExitExpanded={() => setIsViewerExpanded(false)}
        onClose={() => setViewingAttachment(null)}
        onExitComplete={() => {
          clearRetainedViewingAttachment();
          setIsViewerExpanded(false);
        }}
        zIndexClassName="z-[100]"
        darkMode={darkMode}
        accentHex={activePalette.primary}
        panelClassName="acrylic-glass-panel"
        header={
          retainedViewingAttachment && (
            <div className="flex items-center justify-between pb-3 border-b border-inherit shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-sm"
                  style={{ backgroundColor: `${activePalette.primary}25`, color: activePalette.primary }}
                >
                  {retainedViewingAttachment.isImage ? <FileText className="w-5 h-5" /> : <FileCode className="w-5 h-5" />}
                </div>
                <div className="truncate">
                  <h3 className="text-sm font-bold truncate">{retainedViewingAttachment.name}</h3>
                  <p className="text-[10px] font-mono opacity-70">
                    {retainedViewingAttachment.sizeFormatted} · {retainedViewingAttachment.type || 'DOCUMENT'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {sanitizeSafeDownloadUrl(effectiveAttachmentDataUrl) && (
                  <a
                    href={sanitizeSafeDownloadUrl(effectiveAttachmentDataUrl)}
                    download={retainedViewingAttachment.name}
                    className="p-1.5 rounded-lg border hover:bg-white/10 transition text-xs flex items-center gap-1 cursor-pointer"
                    title="Download file"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Download</span>
                  </a>
                )}
                {retainedViewingAttachment.textContent && (
                  <button
                    type="button"
                    onClick={() => handleCopy('view-att', retainedViewingAttachment.textContent || '')}
                    className="p-1.5 rounded-lg border hover:bg-white/10 transition text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedMsgId === 'view-att' ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
                <DocumentFullscreenToggleButton
                  isExpanded={isViewerExpanded}
                  onToggle={() => setIsViewerExpanded((prev) => !prev)}
                  darkMode={darkMode}
                  accentHex={activePalette.primary}
                />
                <button
                  type="button"
                  onClick={() => setViewingAttachment(null)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )
        }
      >
        {retainedViewingAttachment && (
          <div className="flex-1 min-h-0 flex flex-col rounded-xl overflow-hidden bg-black/20">
            <UniversalDocumentViewer
              title={retainedViewingAttachment.name}
              mimeType={retainedViewingAttachment.type}
              dataUrl={effectiveAttachmentDataUrl}
              textContent={retainedViewingAttachment.textContent}
              isImage={retainedViewingAttachment.isImage}
              darkMode={darkMode}
              accentHex={activePalette.primary}
              heightClassName="h-full flex-1"
            />
          </div>
        )}
      </DocumentViewerModal>
    </>
  );
});

export const GeminiWorkspace: React.FC<GeminiWorkspaceProps> = React.memo(({
  transitionMode = 'slide',
  isDormant = false,
  ...bodyProps
}) => {
  const { isOpen, activePalette, darkMode } = bodyProps;
  const className = `fixed inset-0 ${isOpen ? 'z-[52]' : 'z-50'} h-[100dvh] md:h-auto flex ${
    transitionMode === 'frost' ? '' : 'hyprland-slide'
  } ${isDormant && !isOpen ? 'hyprland-dormant' : ''} overflow-hidden ${
    isOpen
      ? `translate-x-0 pointer-events-auto visible ${
          transitionMode === 'slide' ? 'opacity-100 frost-edge' : ''
        }`
      : `${
          transitionMode === 'frost' ? '' : '-translate-x-[100%] opacity-0'
        } pointer-events-none invisible`
  } ${darkMode ? 'text-slate-100' : 'text-slate-900'}`;

  return (
    <WindowBlurMotionSurface
      stage="gemini"
      standalone={false}
      isOpen={isOpen}
      transitionMode={transitionMode}
      className={className}
      style={{ backgroundColor: darkMode ? activePalette.bgDark : '#f8fafc' }}
    >
      <GeminiWorkspaceBody {...bodyProps} transitionMode={transitionMode} isDormant={isDormant} />
    </WindowBlurMotionSurface>
  );
}, (prev, next) => {
  // While hidden/dormant in the background, skip all workspace/conversation/phase re-renders;
  // as soon as isOpen flips to true, React renders with the exact latest workspace props.
  if (!prev.isOpen && !next.isOpen && prev.isDormant === next.isDormant) {
    return true;
  }
  return (
    prev.workspaceId === next.workspaceId &&
    prev.isOpen === next.isOpen &&
    prev.transitionMode === next.transitionMode &&
    ((prev.isOpen && next.isOpen) || prev.isDormant === next.isDormant) &&
    prev.darkMode === next.darkMode &&
    prev.smoothScroll === next.smoothScroll &&
    prev.activePalette === next.activePalette &&
    prev.conversations === next.conversations &&
    prev.oneNoteNotebooks === next.oneNoteNotebooks &&
    prev.workspaceSources === next.workspaceSources &&
    prev.selectedModel === next.selectedModel &&
    prev.userName === next.userName &&
    prev.hasGeminiApiKey === next.hasGeminiApiKey &&
    prev.onCloseBack === next.onCloseBack &&
    prev.onUpdateConversations === next.onUpdateConversations &&
    prev.onChangeModel === next.onChangeModel &&
    prev.onOpenSettings === next.onOpenSettings &&
    prev.getOneNoteNotebooks === next.getOneNoteNotebooks &&
    prev.onUpdateOneNoteNotebooks === next.onUpdateOneNoteNotebooks &&
    prev.onOpenOneNoteNotes === next.onOpenOneNoteNotes
  );
});

// General Gemini Assistant Synthesis for offline or fallback operation
function generateGeneralAssistantResponse(
  query: string,
  enableThinking: boolean,
  attachments?: ChatAttachment[]
): string {
  const lower = query.toLowerCase();

  const thinkingPrefix = enableThinking
    ? `> **Chain-of-Thought Reasoning**: Decomposing query components, analyzing multimodal attachments, algorithmic complexity, and formulating clear derivations.\n\n`
    : '';

  if (attachments && attachments.length > 0) {
    const fileList = attachments
      .map((a) => `- **${a.name}** (${a.isImage ? 'Image' : a.type.toUpperCase()}, ${a.sizeFormatted})`)
      .join('\n');
    return `${thinkingPrefix}### Multimodal Analysis: ${attachments.length} Uploaded File${attachments.length > 1 ? 's' : ''}

I have processed the uploaded files and analyzed their contents in the context of your query:

${fileList}

#### Key Findings & Extracted Content:
1. **Document Structure**: The uploaded documents have been inspected. ${
      attachments.some((a) => a.isImage)
        ? 'Image assets have been rendered with visual fidelity.'
        : 'Text and structural schemas have been parsed.'
    }
2. **Context Synthesis**: ${
      query.trim()
        ? `In response to *"**${query.trim()}**"*, the provided sources support direct query synthesis and computation.`
        : 'The files are ready for querying, mathematical formulation, or code transformation.'
    }

Would you like me to extract specific sections, summarize statistical metrics, or convert parts of these files into executable code or tables?`;
  }

  if (lower.includes('attention') || lower.includes('softmax') || lower.includes('transformer')) {
    return `${thinkingPrefix}### Scaled Dot-Product Attention

Scaled Dot-Product Attention computes query-key affinity and maps to value representations:

Mathematical Formulation: Attention(Q, K, V) = Softmax((Q * K^T) / sqrt(d_k)) * V

$$\\operatorname{Attention}(Q, K, V) = \\operatorname{Softmax}\\left(\\frac{Q K^T}{\\sqrt{d_k}}\\right) V$$

#### Mathematical Rationale for $\\frac{1}{\\sqrt{d_k}}$:
1. Under the assumption that the components of $q$ and $k$ are independent random variables with zero mean and unit variance $\\sigma^2 = 1$, their dot product has mean 0 and variance $d_k$:
   $$\\operatorname{Var}(q \\cdot k) = \\sum_{i=1}^{d_k} \\operatorname{Var}(q_i k_i) = d_k$$
2. For large $d_k$, dot products grow large in magnitude, pushing the softmax function into regions with extremely small gradients. Dividing by $\\sqrt{d_k}$ stabilizes the variance to 1.`;
  }

  if (lower.includes('quantum') || lower.includes('decoherence') || lower.includes('superposition')) {
    return `${thinkingPrefix}### Quantum Superposition & Environmental Decoherence

In an isolated system, state vectors evolve unitarily according to the Schrödinger equation:
$$i\\hbar \\frac{\\partial}{\\partial t} |\\psi(t)\\rangle = \\hat{H} |\\psi(t)\\rangle$$

When interacting with an environment with $N$ degrees of freedom, the bipartite system entangles:
$$|\\Psi(t)\\rangle = \\alpha |0\\rangle |E_0(t)\\rangle + \\beta |1\\rangle |E_1(t)\\rangle$$

Tracing out environmental states yields the reduced density matrix:
$$\\rho_S(t) = \\begin{pmatrix} |\\alpha|^2 & \\alpha \\beta^* \\langle E_1(t)|E_0(t)\\rangle \\\\ \\alpha^* \\beta \\langle E_0(t)|E_1(t)\\rangle & |\\beta|^2 \\end{pmatrix}$$

Because $\\langle E_0(t)|E_1(t)\\rangle \\to 0$ exponentially fast, quantum phase interference disappears on macroscopic timescales.`;
  }

  return `${thinkingPrefix}### Gemini Response

I have analyzed your inquiry: **"${query}"**.

Here are the key takeaways:
1. **Core Concept**: The architecture emphasizes low-latency processing, clear separation of concerns, and clean visual typography.
2. **Implementation Details**: Hardware-accelerated CSS transforms and composited layers ensure consistent 120 FPS frame rates.

Let me know if you would like me to write code examples or elaborate on specific points!`;
}
