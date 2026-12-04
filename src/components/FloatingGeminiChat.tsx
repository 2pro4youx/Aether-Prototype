import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Sparkles,
  Send,
  Square,
  X,
  Loader2,
  Bot,
  ChevronLeft,
  ChevronRight,
  Copy,
  Trash2,
  Download,
  FileText,
  NotebookPen,
  ExternalLink,
  RotateCcw,
  Check,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { ColorPalette, OneNoteNotebook, ChatAttachment } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ModelSelectorDropdown } from './ModelSelectorDropdown';
import { LiquidGlassSvgFilter } from './LiquidGlassFilter';
import { UniversalDocumentViewer } from './UniversalDocumentViewer';
import { callGeminiChat } from '../utils/geminiClient';
import { processAiMediaDirectives } from '../utils/aiMediaOutput';
import { sanitizeSafeDownloadUrl } from '../utils/iframePreview';
import { extractFirstName } from '../utils/personalization';
import { useChatSmoothScroll } from '../hooks/useSmoothScroll';
import type { FloatingChatMessage } from '../utils/firebaseSync';
import {
  ONENOTE_AUTO_GENERATION_PROTOCOL,
  extractOneNoteDirectives,
  detectExplicitMakeNotesIntent,
  inferNoteTitleFromMarkdownOrPrompt,
  createOneNotePagesFromSpecs,
  focusOneNotePage,
  ParsedOneNoteSpec,
  SavedOneNotePageRef,
} from '../utils/onenoteNoteWriter';
import { extractOneNoteGroundingSources } from '../utils/onenoteContext';

const DEFAULT_PANEL_WIDTH = 384; // matches md:w-96 — strict minimum width
const DEFAULT_PANEL_HEIGHT = 520; // matches md:h-[520px] — strict minimum height
const MIN_NOTES_VISIBLE_WIDTH = 360;
const PANEL_EDGE_GAP = 24; // matches md:right-6 / md:bottom-6

interface FloatingGeminiChatProps {
  selectedModel: string;
  onChangeModel?: (model: string) => void;
  enableThinking: boolean;
  activePalette: ColorPalette;
  darkMode: boolean;
  hidden?: boolean;
  smoothScroll?: boolean;
  messages?: FloatingChatMessage[];
  onUpdateMessages?: (messages: FloatingChatMessage[]) => void;
  userName?: string;
  settingsHiddenOnMobile?: boolean;
  workspaceId?: string;
  oneNoteNotebooks?: OneNoteNotebook[];
  onUpdateOneNoteNotebooks?: (notebooks: OneNoteNotebook[]) => void;
  onOpenOneNoteNotes?: () => void;
  isOneNoteVisible?: boolean;
  hasRightEdgeBar?: boolean;
}

type Message = FloatingChatMessage;

function detectReferencesExistingNotes(query: string): boolean {
  return /\b(my\s+notes?|aether[\s-]?note|onenote|existing\s+notes?|notes?\s+page|my\s+notebook|from\s+my\s+notes?)\b/i.test(
    query || ''
  );
}

export const FloatingGeminiChat: React.FC<FloatingGeminiChatProps> = React.memo(({
  selectedModel,
  onChangeModel,
  enableThinking,
  activePalette,
  darkMode,
  hidden = false,
  smoothScroll = true,
  messages: controlledMessages,
  onUpdateMessages,
  userName,
  settingsHiddenOnMobile = false,
  workspaceId,
  oneNoteNotebooks = [],
  onUpdateOneNoteNotebooks,
  onOpenOneNoteNotes,
  isOneNoteVisible = false,
  hasRightEdgeBar = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isTucked, setIsTucked] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('aether_assistant_tucked_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [panelSize, setPanelSize] = useState<{ width: number; height: number } | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedManualIds, setSavedManualIds] = useState<Record<string, boolean>>({});
  const [viewingAttachment, setViewingAttachment] = useState<ChatAttachment | null>(null);

  const notebooksRef = useRef<OneNoteNotebook[]>(oneNoteNotebooks);
  notebooksRef.current = oneNoteNotebooks;

  const toggleTucked = (next: boolean) => {
    setIsTucked(next);
    if (next) {
      setIsOpen(false);
    }
    try {
      localStorage.setItem('aether_assistant_tucked_v1', next ? 'true' : 'false');
    } catch {
      // Ignore storage quota errors
    }
  };

  // Compute dynamic resize bounds so Eclip5e stays beneath the Insert Block bar
  // and always leaves enough room for Aether-Note notes to remain fully visible.
  const getResizeBounds = useCallback(() => {
    if (typeof window === 'undefined') {
      return {
        minWidth: DEFAULT_PANEL_WIDTH,
        maxWidth: 960,
        minHeight: DEFAULT_PANEL_HEIGHT,
        maxHeight: 760,
      };
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rightEdgeOffset = hasRightEdgeBar ? 64 : PANEL_EDGE_GAP;
    let maxWidth = Math.max(DEFAULT_PANEL_WIDTH, vw - rightEdgeOffset - PANEL_EDGE_GAP);
    let maxHeight = Math.max(DEFAULT_PANEL_HEIGHT, vh - PANEL_EDGE_GAP - 84);

    if (isOneNoteVisible) {
      const insertBar = document.querySelector<HTMLElement>('[data-onenote-insert-bar="true"]');
      if (insertBar) {
        const barRect = insertBar.getBoundingClientRect();
        if (barRect.bottom > 0) {
          const topCeiling = Math.max(88, Math.round(barRect.bottom + 8));
          maxHeight = Math.max(DEFAULT_PANEL_HEIGHT, vh - PANEL_EDGE_GAP - topCeiling);
        }
      }

      const notesCanvas = document.querySelector<HTMLElement>('[data-onenote-canvas="true"]');
      if (notesCanvas) {
        const canvasRect = notesCanvas.getBoundingClientRect();
        const reservedNotesWidth = Math.min(
          MIN_NOTES_VISIBLE_WIDTH,
          Math.max(280, Math.round(canvasRect.width * 0.38))
        );
        const minLeftEdge = Math.max(16, Math.round(canvasRect.left + reservedNotesWidth));
        maxWidth = Math.max(DEFAULT_PANEL_WIDTH, vw - rightEdgeOffset - minLeftEdge);
      } else {
        maxWidth = Math.max(DEFAULT_PANEL_WIDTH, vw - rightEdgeOffset - MIN_NOTES_VISIBLE_WIDTH);
      }
    }

    return {
      minWidth: DEFAULT_PANEL_WIDTH,
      maxWidth,
      minHeight: DEFAULT_PANEL_HEIGHT,
      maxHeight,
    };
  }, [isOneNoteVisible, hasRightEdgeBar]);

  // Keep desktop breakpoint and clamped panel size synced with viewport resizing
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleViewportResize = () => {
      const desktopNow = window.innerWidth >= 768;
      setIsDesktop(desktopNow);
      if (!desktopNow) return;
      setPanelSize((prev) => {
        if (!prev) return null;
        const bounds = getResizeBounds();
        const clampedW = Math.max(bounds.minWidth, Math.min(bounds.maxWidth, prev.width));
        const clampedH = Math.max(bounds.minHeight, Math.min(bounds.maxHeight, prev.height));
        if (clampedW <= DEFAULT_PANEL_WIDTH + 1 && clampedH <= DEFAULT_PANEL_HEIGHT + 1) {
          return null;
        }
        return { width: clampedW, height: clampedH };
      });
    };
    window.addEventListener('resize', handleViewportResize);
    return () => window.removeEventListener('resize', handleViewportResize);
  }, [getResizeBounds]);

  const activeWidth = panelSize ? panelSize.width : DEFAULT_PANEL_WIDTH;
  const activeHeight = panelSize ? panelSize.height : DEFAULT_PANEL_HEIGHT;
  const isResized =
    panelSize !== null &&
    (panelSize.width > DEFAULT_PANEL_WIDTH + 2 || panelSize.height > DEFAULT_PANEL_HEIGHT + 2);

  // Sync live CSS variable so Aether-Note notes react smoothly and remain fully visible
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (isOpen && !hidden && isDesktop && isOneNoteVisible) {
      const insetPx = Math.round(activeWidth + PANEL_EDGE_GAP + 12);
      root.style.setProperty('--aether-eclip5e-inset', `${insetPx}px`);
    } else {
      root.style.setProperty('--aether-eclip5e-inset', '0px');
    }
    return () => {
      root.style.setProperty('--aether-eclip5e-inset', '0px');
      root.removeAttribute('data-eclip5e-resizing');
    };
  }, [isOpen, hidden, isDesktop, isOneNoteVisible, activeWidth]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (isResizing) {
      document.documentElement.setAttribute('data-eclip5e-resizing', 'true');
    } else {
      document.documentElement.removeAttribute('data-eclip5e-resizing');
    }
  }, [isResizing]);

  const handleTopLeftResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDesktop) return;
    e.preventDefault();
    e.stopPropagation();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startW = activeWidth;
    const startH = activeHeight;
    const bounds = getResizeBounds();

    setIsResizing(true);
    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'nwse-resize';

    let rafId: number | null = null;
    let latestW = startW;
    let latestH = startH;

    const flush = () => {
      rafId = null;
      setPanelSize({ width: latestW, height: latestH });
      if (isOneNoteVisible) {
        document.documentElement.style.setProperty(
          '--aether-eclip5e-inset',
          `${Math.round(latestW + PANEL_EDGE_GAP + 12)}px`
        );
      }
    };

    const handleMove = (ev: PointerEvent) => {
      // Top-left corner drag: moving left increases width, moving up increases height
      const dx = startClientX - ev.clientX;
      const dy = startClientY - ev.clientY;
      latestW = Math.round(Math.max(bounds.minWidth, Math.min(bounds.maxWidth, startW + dx)));
      latestH = Math.round(Math.max(bounds.minHeight, Math.min(bounds.maxHeight, startH + dy)));
      if (rafId === null) {
        rafId = requestAnimationFrame(flush);
      }
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      setIsResizing(false);
      if (latestW <= DEFAULT_PANEL_WIDTH + 2 && latestH <= DEFAULT_PANEL_HEIGHT + 2) {
        setPanelSize(null);
      } else {
        setPanelSize({ width: latestW, height: latestH });
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleResetResize = () => {
    setPanelSize(null);
  };

  const firstName = extractFirstName(userName);
  const [internalMessages, setInternalMessages] = useState<Message[]>([
    {
      id: 'm-0',
      role: 'assistant',
      text: firstName ? `Hey ${firstName}! How can I help you today?` : 'Hey! How can I help you today?',
      timestamp: 'Just now',
    },
  ]);
  const rawMessages = controlledMessages && controlledMessages.length > 0 ? controlledMessages : internalMessages;
  const messages = rawMessages.map((msg, idx) =>
    idx === 0 && msg.id === 'm-0' && /^Hey(?: [^!]+)?! How can I help you today\?$/.test(msg.text)
      ? { ...msg, text: firstName ? `Hey ${firstName}! How can I help you today?` : 'Hey! How can I help you today?' }
      : msg
  );
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const setMessages = (updater: Message[] | ((prev: Message[]) => Message[])) => {
    const next = typeof updater === 'function' ? updater(messagesRef.current) : updater;
    if (onUpdateMessages) {
      onUpdateMessages(next);
    } else {
      setInternalMessages(next);
    }
  };
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const tileRafRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const pendingPromptIdRef = useRef<string | null>(null);
  const wasLoadingRef = useRef(false);

  const { wrapperRef: chatScrollRef, scrollToBottom, scrollToElementTop } = useChatSmoothScroll<HTMLDivElement>({
    enabled: smoothScroll && isOpen,
    deps: [messages, isLoading],
  });

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    setMessages((prev) => [
      ...prev,
      {
        id: `stop-${Date.now()}`,
        role: 'assistant',
        text: '⏹️ *Response stopped by user.*',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  // High-performance 120 FPS cursor tracking for the floating liquid glass tile (zero per-frame layout reads)
  const tileRectCacheRef = useRef<{ el: HTMLElement | null; rect: DOMRect | null }>({ el: null, rect: null });

  const handleTilePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (isResizing) return;
    const el = e.currentTarget;
    const clientX = e.clientX;
    const clientY = e.clientY;

    if (!tileRafRef.current) {
      tileRafRef.current = requestAnimationFrame(() => {
        tileRafRef.current = null;
        if (tileRectCacheRef.current.el !== el || !tileRectCacheRef.current.rect) {
          tileRectCacheRef.current = { el, rect: el.getBoundingClientRect() };
        }
        const rect = tileRectCacheRef.current.rect!;
        const x = clientX - rect.left;
        const y = clientY - rect.top;
        const ratio = Math.max(0, Math.min(1, x / (rect.width || 1)));
        el.style.setProperty('--pointer-x', `${Math.round(x)}px`);
        el.style.setProperty('--pointer-y', `${Math.round(y)}px`);
        el.style.setProperty('--pointer-ratio', `${Math.round(ratio * 1000) / 1000}`);
      });
    }
  };

  const handleTilePointerLeave = (e: React.PointerEvent<HTMLElement>) => {
    if (tileRafRef.current) {
      cancelAnimationFrame(tileRafRef.current);
      tileRafRef.current = null;
    }
    tileRectCacheRef.current = { el: null, rect: null };
    const el = e.currentTarget;
    el.style.setProperty('--pointer-x', '-999px');
    el.style.setProperty('--pointer-y', '-999px');
  };

  useEffect(() => {
    return () => {
      if (tileRafRef.current) cancelAnimationFrame(tileRafRef.current);
    };
  }, []);

  // Auto-scroll: glide to bottom while waiting on prompt, then align top of answered prompt when response completes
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
        const container = chatScrollRef.current;
        if (!container) return;
        let promptEl = targetId
          ? (container.querySelector(`[data-msg-id="${targetId}"]`) as HTMLElement | null)
          : null;
        if (!promptEl) {
          const allUserMsgs = container.querySelectorAll<HTMLElement>('[data-msg-role="user"]');
          promptEl = allUserMsgs.length > 0 ? allUserMsgs[allUserMsgs.length - 1] : null;
        }
        if (promptEl) {
          scrollToElementTop(promptEl, 12);
        } else {
          scrollToBottom();
        }
      }, 70);
      return () => clearTimeout(timer);
    }
  }, [isLoading, isOpen, scrollToBottom, scrollToElementTop]);

  // 1-click Save any assistant reply directly to Aether-Note
  const handleManualSaveToOneNote = (msg: Message) => {
    if (!onUpdateOneNoteNotebooks || !msg.text.trim()) return;
    const idx = messagesRef.current.findIndex((m) => m.id === msg.id);
    const prevUserPrompt =
      idx > 0
        ? [...messagesRef.current.slice(0, idx)].reverse().find((m) => m.role === 'user')?.text || ''
        : '';

    const inferredTitle = inferNoteTitleFromMarkdownOrPrompt(msg.text, prevUserPrompt);
    const spec: ParsedOneNoteSpec = {
      title: inferredTitle,
      markdown: msg.text,
      includeSourceBanner: false,
      mode: 'create',
    };

    const { updatedNotebooks, savedPages } = createOneNotePagesFromSpecs(
      notebooksRef.current || [],
      [spec]
    );
    if (savedPages.length === 0) return;

    onUpdateOneNoteNotebooks(updatedNotebooks);
    focusOneNotePage(workspaceId, savedPages[0]);
    setSavedManualIds((prev) => ({ ...prev, [msg.id]: true }));
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msg.id
          ? {
              ...m,
              savedOneNotePages: [...(m.savedOneNotePages || []), ...savedPages],
            }
          : m
      )
    );
  };

  const handleOpenSavedNote = (ref: SavedOneNotePageRef) => {
    focusOneNotePage(workspaceId, ref);
    onOpenOneNoteNotes?.();
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userText = input.trim();
    const userMsg: Message = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: userText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    // Snapshot recent conversation history before appending current turn
    const recentHistory = messagesRef.current
      .filter((m) => m.id !== 'm-0' && m.text.trim() && !m.text.startsWith('⏹️'))
      .slice(-16)
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.text,
      }));

    pendingPromptIdRef.current = userMsg.id;
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    const ac = new AbortController();
    abortControllerRef.current = ac;

    try {
      const currentNotebooks = notebooksRef.current || [];
      const hasNoteWriter = Boolean(onUpdateOneNoteNotebooks);
      const wantsNoteAction = detectExplicitMakeNotesIntent(userText);
      const referencesNotes = wantsNoteAction || detectReferencesExistingNotes(userText);

      // Build concise Aether-Note directory so Eclip5e can append to or create pages accurately
      let promptToSend = userText;
      let noteSources: Array<{ title: string; content: string }> = [];

      if (hasNoteWriter) {
        const existingSections = Array.from(
          new Set(
            currentNotebooks.flatMap((nb) => nb.sections.map((s) => s.title.trim())).filter(Boolean)
          )
        );
        const existingPages = currentNotebooks
          .flatMap((nb) =>
            nb.sections.flatMap((s) =>
              s.pages.map((p) => `"${p.title.trim()}" (in section "${s.title.trim()}")`)
            )
          )
          .slice(0, 24);

        const directoryHint =
          (existingSections.length > 0
            ? `\nExisting Aether-Note sections: ${existingSections.join(', ')}.`
            : '') +
          (existingPages.length > 0
            ? `\nExisting Aether-Note pages: ${existingPages.join('; ')}.`
            : '');

        promptToSend = `${ONENOTE_AUTO_GENERATION_PROTOCOL}${directoryHint}\n\nUser Message:\n${userText}`;
      }

      if (referencesNotes && currentNotebooks.length > 0) {
        const bundle = extractOneNoteGroundingSources(currentNotebooks);
        noteSources = bundle.sources.map((s) => ({
          title: s.title,
          content: s.content,
        }));
      }

      const result = await callGeminiChat({
        message: promptToSend,
        rawUserMessage: userText,
        model: selectedModel,
        enableThinking,
        sources: noteSources.length > 0 ? noteSources : undefined,
        history: recentHistory,
      });

      if (ac.signal.aborted) return;

      // 1. Extract Aether-Note directives first
      let workingReply = result.reply || '';
      let savedOneNotePages: SavedOneNotePageRef[] | undefined;

      if (hasNoteWriter && onUpdateOneNoteNotebooks) {
        const { cleanedText: replyWithoutNoteTags, notes: directiveSpecs } =
          extractOneNoteDirectives(workingReply);

        let specsToSave: ParsedOneNoteSpec[] = directiveSpecs.map((spec) => ({
          ...spec,
          includeSourceBanner: false,
        }));

        // Safety-net fallback if user explicitly asked to create/save notes and AI replied with Markdown directly
        if (
          specsToSave.length === 0 &&
          wantsNoteAction &&
          replyWithoutNoteTags.trim().length > 60 &&
          !replyWithoutNoteTags.trim().startsWith('⚠️')
        ) {
          specsToSave = [
            {
              title: inferNoteTitleFromMarkdownOrPrompt(replyWithoutNoteTags, userText),
              markdown: replyWithoutNoteTags.trim(),
              includeSourceBanner: false,
              mode: 'create',
            },
          ];
        }

        if (specsToSave.length > 0) {
          const { updatedNotebooks, savedPages } = createOneNotePagesFromSpecs(
            notebooksRef.current || [],
            specsToSave
          );
          if (savedPages.length > 0) {
            onUpdateOneNoteNotebooks(updatedNotebooks);
            focusOneNotePage(workspaceId, savedPages[0]);
            savedOneNotePages = savedPages;
          }

          workingReply = replyWithoutNoteTags.trim();
          if (!workingReply && savedPages.length > 0) {
            const titles = savedPages.map((p) => `**${p.pageTitle}**`).join(', ');
            workingReply = `I've saved ${titles} to **Aether-Note** covering strictly what you requested. Would you like me to add any extra information, such as examples, formulas, or practice questions?`;
          }
        }
      }

      // 2. Process image/PDF media directives
      const mediaResult = await processAiMediaDirectives(workingReply);
      if (ac.signal.aborted) return;

      const botMsg: Message = {
        id: `b-${Date.now()}`,
        role: 'assistant',
        text: mediaResult.cleanedText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        attachments: mediaResult.attachments.length > 0 ? mediaResult.attachments : undefined,
        savedOneNotePages,
      };

      setMessages((prev) => [...prev, botMsg]);
    } catch (err: unknown) {
      if (ac.signal.aborted) return;
      const errMsg = err instanceof Error ? err.message : 'Chat error';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: `⚠️ **API Note**: ${errMsg}. Verify that GEMINI_API_KEY is available in .env or Settings.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      abortControllerRef.current = null;
      setIsLoading(false);
    }
  };

  const widget = (
    <aside
      aria-label="Floating Eclipse Assistant"
      className={`fixed ${
        isTucked && !isOpen
          ? `top-[calc(0.85rem+env(safe-area-inset-top,0px))] right-0 md:top-auto md:bottom-7 ${
              hasRightEdgeBar ? 'md:right-12' : 'md:right-0'
            }`
          : `top-[calc(0.75rem+env(safe-area-inset-top,0px))] md:top-auto md:bottom-6 ${
              hasRightEdgeBar ? 'md:right-16' : 'md:right-6'
            } ${
              isOpen || settingsHiddenOnMobile ? 'right-3' : 'right-[4.25rem]'
            }`
      } z-[60] ${
        settingsHiddenOnMobile && !isOpen ? 'hidden md:flex' : 'flex'
      } flex-col items-end pointer-events-none transition-[transform,opacity,right,bottom] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        hidden ? '-translate-y-24 md:translate-y-28 opacity-0 pointer-events-none select-none invisible' : 'opacity-100'
      }`}
    >
      {/* SVG Chromatic Aberration & Liquid Glass Displacement Shader Filter Definition */}
      <LiquidGlassSvgFilter />

      <AnimatePresence mode="wait">
        {/* Tucked Edge Reveal Tab (when hidden via arrow) */}
        {!isOpen && isTucked ? (
          <motion.button
            key="gemini-tucked-tab"
            type="button"
            initial={{ x: 24, opacity: 0, scale: 0.92 }}
            animate={{ x: 0, opacity: 1, scale: 1 }}
            exit={{ x: 24, opacity: 0, scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 460, damping: 30 }}
            onClick={() => toggleTucked(false)}
            style={{
              borderColor: `${activePalette.primary}55`,
              boxShadow: `0 6px 24px ${activePalette.primary}22`,
            }}
            className={`pointer-events-auto liquid-glass no-lift border border-r-0 rounded-l-2xl rounded-r-none pl-2 pr-1.5 py-2.5 md:pl-2.5 md:pr-2 md:py-3 shadow-xl hover:pl-3.5 hover:pr-2.5 active:scale-95 transition-all duration-200 flex items-center gap-1 cursor-pointer group ${
              darkMode ? 'text-slate-200 hover:text-white' : 'text-slate-700 hover:text-slate-950'
            }`}
            title="Show Eclipse Assistant"
            aria-label="Show Eclipse Assistant"
          >
            <ChevronLeft
              className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-0.5"
              style={{ color: activePalette.primary }}
            />
            <span
              className="w-1.5 h-1.5 rounded-full animate-pulse"
              style={{ backgroundColor: activePalette.primary }}
            />
          </motion.button>
        ) : !isOpen ? (
          /* Floating Trigger Pill with integrated Hide Arrow (when closed & visible) */
          <motion.div
            key="gemini-trigger-btn"
            initial={{ scale: 0.85, opacity: 0, x: 20, filter: 'blur(10px)' }}
            animate={{
              scale: 1,
              opacity: 1,
              x: 0,
              filter: 'blur(0px)',
              transitionEnd: { filter: 'none' },
            }}
            exit={{ scale: 0.85, opacity: 0, x: 24, filter: 'blur(10px)' }}
            transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            onPointerMove={handleTilePointerMove}
            onPointerLeave={handleTilePointerLeave}
            style={{
              borderColor: `${activePalette.primary}60`,
              boxShadow: `0 8px 32px ${activePalette.primary}25`,
            }}
            className={`pointer-events-auto acrylic-glass-panel-minimized liquid-glass liquid-glass-tile no-lift floating-gemini-tile border group relative overflow-hidden rounded-2xl shadow-2xl transition-all duration-300 flex items-stretch ${
              darkMode ? 'text-slate-100' : 'text-slate-900'
            }`}
          >
            {/* Liquid Glass Chromatic Filter Layer */}
            <div className="liquidglass pointer-events-none" aria-hidden="true" />

            {/* Main Open Assistant Trigger */}
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              className="relative z-10 flex items-center gap-2.5 w-11 h-11 justify-center md:w-auto md:h-auto md:pl-3.5 md:pr-2.5 md:py-3 md:justify-start cursor-pointer hover:brightness-110 active:scale-[0.98] transition"
              title="Open Eclipse"
              aria-label="Open Eclipse Assistant"
            >
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-950 font-bold shadow-md relative shrink-0"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                }}
              >
                <Sparkles className="w-4 h-4 fill-slate-950" />
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-slate-950 animate-pulse" />
              </div>
              <div className="text-left pr-1 hidden md:block">
                <p className="text-xs font-bold transition flex items-center gap-1.5" style={{ color: activePalette.primary }}>
                  <span>Eclipse</span>
                </p>
                <p className={`text-[10px] font-mono ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  {enableThinking ? 'High Thinking' : selectedModel}
                </p>
              </div>
            </button>

            {/* Sleek Hide-to-Edge Arrow Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleTucked(true);
              }}
              className={`relative z-10 flex items-center justify-center px-1.5 md:px-2 border-l transition-colors cursor-pointer group/hide ${
                darkMode
                  ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                  : 'border-slate-300/70 text-slate-500 hover:text-slate-900 hover:bg-slate-900/5'
              }`}
              title="Hide Eclipse Assistant"
              aria-label="Hide Eclipse Assistant"
            >
              <ChevronRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover/hide:translate-x-0.5" />
            </button>
          </motion.div>
        ) : (
          /* Floating Chat Window (with hidden-until-hovered top-left drag-to-resize bar on desktop) */
          <motion.div
            key="gemini-chat-window"
            initial={{ scale: 0.88, opacity: 0, y: 16, filter: 'blur(16px)' }}
            animate={{
              scale: 1,
              opacity: 1,
              y: 0,
              filter: 'blur(0px)',
              transitionEnd: { filter: 'none' },
            }}
            exit={{ scale: 0.88, opacity: 0, y: 16, filter: 'blur(16px)' }}
            transition={{
              scale: { type: 'spring', stiffness: 400, damping: 26 },
              opacity: { duration: 0.22 },
              filter: { duration: 0.22 },
            }}
            onPointerMove={handleTilePointerMove}
            onPointerLeave={handleTilePointerLeave}
            className={`pointer-events-auto no-lift flex flex-col overflow-hidden relative ${
              isResizing
                ? ''
                : 'transition-[width,height,box-shadow,border-color,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]'
            } liquid-glass liquid-glass-tile floating-gemini-tile border rounded-3xl shadow-2xl origin-top-right md:origin-bottom-right w-[calc(100vw-1.5rem)] max-w-sm md:max-w-none h-[440px] max-h-[calc(100dvh-6rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] md:max-h-none border-white/20`}
            style={{
              borderColor: isResizing ? activePalette.primary : `${activePalette.primary}50`,
              ...(isDesktop
                ? {
                    width: `${activeWidth}px`,
                    height: `${activeHeight}px`,
                  }
                : {}),
            }}
          >
            {/* Hidden-Until-Hovered Top-Left Corner Drag-to-Resize Enlarger Bar (Desktop only) */}
            <div
              onPointerDown={handleTopLeftResizePointerDown}
              title="Drag top-left corner to resize Eclipse (min size is default)"
              aria-label="Drag to resize Eclipse assistant"
              className="hidden md:flex group/resize absolute top-0 left-0 z-40 w-10 h-10 cursor-nwse-resize items-start justify-start p-1.5 select-none touch-none"
            >
              <div
                className={`relative w-6 h-6 transition-opacity duration-200 ${
                  isResizing ? 'opacity-100' : 'opacity-0 group-hover/resize:opacity-100'
                }`}
              >
                {/* Glowing L-shaped corner enlarger bar */}
                <span
                  className="absolute top-0 left-0 w-5 h-[3.5px] rounded-full shadow-sm"
                  style={{
                    backgroundColor: activePalette.primary,
                    boxShadow: `0 0 10px ${activePalette.primary}90`,
                  }}
                />
                <span
                  className="absolute top-0 left-0 w-[3.5px] h-5 rounded-full shadow-sm"
                  style={{
                    backgroundColor: activePalette.primary,
                    boxShadow: `0 0 10px ${activePalette.primary}90`,
                  }}
                />
                <span
                  className="absolute top-[5px] left-[5px] w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: activePalette.accent }}
                />
              </div>
            </div>

            {/* Liquid Glass Chromatic Filter Layer */}
            <div className="liquidglass pointer-events-none" aria-hidden="true" />

            {/* Header */}
            <div
              className={`p-3.5 flex items-center justify-between shrink-0 select-none relative z-10 ${
                darkMode
                  ? 'border-b border-white/10 bg-white/[0.04]'
                  : 'border-b border-slate-200/60 bg-white/40'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-950 shadow-sm font-bold relative shrink-0"
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                >
                  <Bot className="w-4 h-4" />
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-1 ring-slate-950 animate-pulse" />
                </div>
                <div className="min-w-0 truncate">
                  <h4
                    className={`text-xs font-bold leading-tight truncate ${
                      darkMode ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    Eclipse
                  </h4>
                  <div
                    className={`flex items-center gap-1.5 text-[10px] font-mono leading-none mt-0.5 relative ${
                      darkMode ? 'text-slate-400' : 'text-slate-600'
                    }`}
                  >
                    <ModelSelectorDropdown
                      selectedModel={selectedModel}
                      onSelectModel={(id) => onChangeModel?.(id)}
                      activePalette={activePalette}
                      darkMode={darkMode}
                      compact={true}
                      align="left"
                      title="Switch Gemini model on the go"
                    />
                    {enableThinking ? (
                      <span className="text-red-400 font-bold shrink-0">· Thinking High</span>
                    ) : (
                      <span className="text-emerald-400 font-medium shrink-0">· Ready</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Window Controls: Reset Resize (when enlarged), Hide-to-Edge Arrow & Close Button */}
              <div className="flex items-center gap-1 shrink-0 ml-2">
                {isDesktop && isResized && (
                  <motion.button
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleResetResize();
                    }}
                    className={`px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 border transition-colors cursor-pointer ${
                      darkMode
                        ? 'bg-white/[0.06] hover:bg-white/15 border-white/12 text-slate-200'
                        : 'bg-white/80 hover:bg-slate-200/80 border-slate-300/80 text-slate-700'
                    }`}
                    title="Reset Eclipse to default size"
                    aria-label="Reset Eclipse size"
                  >
                    <RotateCcw className="w-3 h-3" style={{ color: activePalette.primary }} />
                    <span>Reset</span>
                  </motion.button>
                )}
                <motion.button
                  whileHover={{ scale: 1.12 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleTucked(true);
                  }}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    darkMode
                      ? 'hover:bg-white/10 hover:text-white text-slate-300'
                      : 'hover:bg-slate-200/80 hover:text-slate-900 text-slate-600'
                  }`}
                  title="Hide Eclipse to edge"
                  aria-label="Hide Eclipse to edge"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </motion.button>
                <motion.button
                  whileHover={{ scale: 1.15 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsOpen(false);
                  }}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    darkMode
                      ? 'hover:bg-red-500/20 hover:text-red-300 text-slate-300'
                      : 'hover:bg-red-100 hover:text-red-600 text-slate-600'
                  }`}
                  title="Minimize"
                  aria-label="Minimize Eclipse"
                >
                  <X className="w-3.5 h-3.5" />
                </motion.button>
              </div>
            </div>

            {/* Chat Body: Messages + Input Form */}
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {/* Message List */}
              <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 text-xs leading-relaxed custom-scrollbar relative z-10">
                <AnimatePresence initial={false}>
                  {messages.map((m) => {
                    const canManualSave =
                      Boolean(onUpdateOneNoteNotebooks) &&
                      m.role === 'assistant' &&
                      m.id !== 'm-0' &&
                      !m.text.startsWith('⚠️') &&
                      !m.text.startsWith('⏹️') &&
                      m.text.trim().length > 16;

                    return (
                      <motion.div
                        key={m.id}
                        data-msg-id={m.id}
                        data-msg-role={m.role}
                        initial={{ opacity: 0, y: 10, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.88, height: 0, overflow: 'hidden', marginBottom: 0 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[88%] p-3.5 rounded-2xl shadow-sm ${
                            m.role === 'user'
                              ? 'text-slate-950 font-semibold rounded-tr-none shadow-md'
                              : darkMode
                              ? 'bg-slate-900/60 text-slate-100 border border-white/14 rounded-tl-none shadow-md backdrop-blur-md'
                              : 'bg-white/90 text-slate-900 border border-slate-200/90 rounded-tl-none shadow-sm backdrop-blur-sm'
                          }`}
                          style={
                            m.role === 'user'
                              ? {
                                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                  boxShadow: `0 4px 14px ${activePalette.primary}35`,
                                }
                              : {}
                          }
                        >
                          {m.attachments && m.attachments.length > 0 && (
                            <div className="space-y-2 mb-2">
                              {m.attachments.map((att) => {
                                const safeUrl = sanitizeSafeDownloadUrl(att.dataUrl);
                                if (att.isImage && att.dataUrl) {
                                  return (
                                    <div
                                      key={att.id}
                                      className="rounded-lg overflow-hidden border border-white/15 bg-black/25"
                                    >
                                      <img
                                        src={att.dataUrl}
                                        alt={att.name}
                                        onClick={() => setViewingAttachment(att)}
                                        className="w-full max-h-48 object-contain cursor-pointer hover:opacity-95 transition"
                                        title="Click to inspect full image"
                                      />
                                      <div className="flex items-center justify-between px-2 py-1 text-[10px] bg-slate-950/70">
                                        <button
                                          type="button"
                                          onClick={() => setViewingAttachment(att)}
                                          className="truncate hover:underline text-left cursor-pointer"
                                        >
                                          {att.name}
                                        </button>
                                        {safeUrl && (
                                          <a
                                            href={safeUrl}
                                            download={att.name}
                                            className="inline-flex items-center gap-1 text-emerald-400 font-semibold hover:underline shrink-0 ml-2"
                                          >
                                            <Download className="w-2.5 h-2.5" />
                                            Save
                                          </a>
                                        )}
                                      </div>
                                    </div>
                                  );
                                }
                                return (
                                  <div
                                    key={att.id}
                                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-white/15 bg-white/8 hover:bg-white/12 transition"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => setViewingAttachment(att)}
                                      className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer flex-1"
                                      title="Click to preview document"
                                    >
                                      <FileText className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                      <span className="text-[11px] font-semibold truncate hover:underline">{att.name}</span>
                                      <span className="text-[9px] opacity-70 font-mono shrink-0">
                                        {att.sizeFormatted}
                                      </span>
                                    </button>
                                    {safeUrl && (
                                      <a
                                        href={safeUrl}
                                        download={att.name}
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 text-[10px] font-semibold shrink-0"
                                      >
                                        <Download className="w-2.5 h-2.5" />
                                        Save
                                      </a>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <MarkdownRenderer
                            content={m.text}
                            darkMode={darkMode}
                            isUser={m.role === 'user'}
                          />

                          {/* Interactive Saved to Aether-Note Cards */}
                          {m.savedOneNotePages && m.savedOneNotePages.length > 0 && (
                            <div className="mt-2.5 space-y-1.5">
                              {m.savedOneNotePages.map((saved, sIdx) => (
                                <div
                                  key={`${saved.pageId}-${sIdx}`}
                                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border ${
                                    darkMode
                                      ? 'bg-emerald-500/10 border-emerald-400/25 text-emerald-100'
                                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <NotebookPen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                    <div className="min-w-0">
                                      <p className="text-[11px] font-bold truncate leading-tight">
                                        {saved.pageTitle}
                                      </p>
                                      <p className="text-[10px] opacity-75 truncate leading-tight">
                                        Saved to Aether-Note · {saved.sectionName} ({saved.blockCount} blocks)
                                      </p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenSavedNote(saved)}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition ${
                                      darkMode
                                        ? 'bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-200'
                                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                    }`}
                                    title="Jump to this note in Aether-Note"
                                  >
                                    <span>Open Note</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2 mt-1.5 pt-1 border-t border-white/10 text-[9px] font-mono">
                            <span
                              className={
                                m.role === 'user'
                                  ? 'text-slate-950/75'
                                  : darkMode
                                  ? 'text-slate-400'
                                  : 'text-slate-500'
                              }
                            >
                              {m.timestamp}
                            </span>

                            <div className="flex items-center gap-1.5 opacity-85 hover:opacity-100">
                              {canManualSave && (
                                <button
                                  type="button"
                                  onClick={() => handleManualSaveToOneNote(m)}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded transition cursor-pointer ${
                                    savedManualIds[m.id]
                                      ? 'text-emerald-400 bg-emerald-500/15'
                                      : darkMode
                                      ? 'text-slate-300 hover:text-emerald-300 hover:bg-white/10'
                                      : 'text-slate-600 hover:text-emerald-700 hover:bg-slate-200/70'
                                  }`}
                                  title="Save reply to Aether-Note"
                                >
                                  {savedManualIds[m.id] ? (
                                    <>
                                      <Check className="w-2.5 h-2.5" />
                                      <span>Saved</span>
                                    </>
                                  ) : (
                                    <>
                                      <NotebookPen className="w-2.5 h-2.5" />
                                      <span>Save Note</span>
                                    </>
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(m.text);
                                  setCopiedId(m.id);
                                  window.setTimeout(() => setCopiedId((curr) => (curr === m.id ? null : curr)), 1200);
                                }}
                                className="p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                                title="Copy text"
                              >
                                {copiedId === m.id ? (
                                  <Check className="w-2.5 h-2.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-2.5 h-2.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setMessages((prev) => prev.filter((item) => item.id !== m.id))}
                                className="p-0.5 rounded hover:bg-rose-500/10 text-slate-400 hover:text-rose-400 cursor-pointer"
                                title="Delete message"
                              >
                                <Trash2 className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>

                {isLoading && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex items-center gap-2 text-xs font-mono p-2.5 bg-slate-950/70 text-amber-300 rounded-xl border border-white/14 shadow-sm backdrop-blur-md"
                  >
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                    <span>Eclipse is thinking...</span>
                  </motion.div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Translucent Frosted Acrylic Input Bar */}
              <form
                onSubmit={handleSend}
                className={`p-3 border-t flex items-center gap-2 shrink-0 relative z-10 ${
                  darkMode
                    ? 'border-white/10 bg-white/[0.04]'
                    : 'border-slate-200/60 bg-white/40'
                }`}
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask Eclipse or say 'add notes to Aether-Note'..."
                  className={`flex-1 px-3 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 transition ${
                    darkMode
                      ? 'bg-slate-950/50 border-white/14 text-slate-100 placeholder-slate-400 focus:border-amber-400/80 focus:ring-amber-400/20'
                      : 'bg-white/90 border-slate-300 text-slate-900 placeholder-slate-500 focus:border-amber-500 focus:ring-amber-500/20 shadow-inner'
                  }`}
                />
                {isLoading ? (
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    type="button"
                    onClick={handleStop}
                    className="p-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white transition font-bold shadow-md cursor-pointer flex items-center justify-center animate-pulse"
                    title="Stop response"
                    aria-label="Stop response"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </motion.button>
                ) : (
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    type="submit"
                    disabled={!input.trim()}
                    className="p-2 rounded-xl text-slate-950 disabled:opacity-40 transition font-bold shadow-md cursor-pointer disabled:cursor-not-allowed"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                    title="Send Prompt"
                  >
                    <Send className="w-3.5 h-3.5 fill-slate-950" />
                  </motion.button>
                )}
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* In-app Universal Document Viewer Modal for Eclip5e Attachments */}
      {viewingAttachment && (
        <div
          onClick={() => setViewingAttachment(null)}
          className="fixed inset-0 z-[110] pointer-events-auto flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-4xl rounded-3xl p-5 border shadow-2xl flex flex-col max-h-[88vh] space-y-3 ${
              darkMode ? 'bg-slate-900/95 border-white/20 text-slate-100' : 'bg-white/95 border-slate-300 text-slate-900'
            }`}
            style={{ borderColor: `${activePalette.primary}60` }}
          >
            <div className="flex items-center justify-between pb-3 border-b border-inherit shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: `${activePalette.primary}25`, color: activePalette.primary }}
                >
                  <FileText className="w-4 h-4" />
                </div>
                <div className="truncate">
                  <h3 className="text-sm font-bold truncate">{viewingAttachment.name}</h3>
                  <p className="text-[10px] font-mono opacity-70">
                    {viewingAttachment.sizeFormatted} · {viewingAttachment.type || 'DOCUMENT'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {sanitizeSafeDownloadUrl(viewingAttachment.dataUrl) && (
                  <a
                    href={sanitizeSafeDownloadUrl(viewingAttachment.dataUrl)}
                    download={viewingAttachment.name}
                    className="p-1.5 rounded-lg border border-white/15 hover:bg-white/10 transition text-xs flex items-center gap-1 cursor-pointer"
                    title="Download file"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Download</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setViewingAttachment(null)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0 flex flex-col rounded-xl overflow-hidden bg-black/20">
              <UniversalDocumentViewer
                title={viewingAttachment.name}
                mimeType={viewingAttachment.type}
                dataUrl={viewingAttachment.dataUrl}
                textContent={viewingAttachment.textContent}
                isImage={viewingAttachment.isImage}
                darkMode={darkMode}
                accentHex={activePalette.primary}
                heightClassName="h-[65vh]"
              />
            </div>
          </div>
        </div>
      )}
    </aside>
  );

  if (typeof document === 'undefined') return widget;
  return createPortal(widget, document.body);
});
