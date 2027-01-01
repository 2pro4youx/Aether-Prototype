import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Layers,
  Plus,
  Check,
  X,
  BookOpen,
  FileText,
  Bot,
  Folder,
  ArrowRight,
  Pencil,
  Sparkles,
  GripHorizontal,
} from 'lucide-react';
import { motion, AnimatePresence, Reorder, useDragControls } from 'motion/react';
import { Workspace, ColorPalette } from '../types';
import { useSmoothHoverHorizontalScroll } from '../hooks/useSmoothHoverHorizontalScroll';
import { useLowEndMode } from '../utils/lowEndMode';
import { SPOTLIGHT_TRACK_FRAME_EVENT } from '../hooks/usePointerSpotlightEngine';

interface WorkspaceSelectorBarProps {
  isOpen: boolean;
  onClose: () => void;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  onSelectWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: (name?: string, description?: string) => void;
  onUpdateWorkspace?: (workspaceId: string, updates: Partial<Workspace>) => void;
  onCloseWorkspace?: (workspaceId: string) => void;
  onDeleteWorkspace?: (workspaceId: string) => void;
  onReorderWorkspaces?: (reorderedOpenWorkspaces: Workspace[]) => void;
  onOpenCreationStudio?: () => void;
  activePalette: ColorPalette;
  darkMode: boolean;
}

interface WorkspaceStudioItemProps {
  ws: Workspace;
  wsIdx: number;
  isDesktop: boolean;
  isOpen: boolean;
  isActive: boolean;
  isHighlighted: boolean;
  isDragged: boolean;
  darkMode: boolean;
  lowEndMode: boolean;
  activePalette: ColorPalette;
  justDraggedRef: React.MutableRefObject<boolean>;
  onDragStartItem: (wsId: string) => void;
  onDragEndItem: () => void;
  onSelectWorkspace: (wsId: string) => void;
  onHoverEnter: (wsId: string) => void;
  onHoverLeave: () => void;
  onStartEdit: (ws: Workspace) => void;
  onCloseCard: (e: React.MouseEvent, wsId: string) => void;
  registerCardRef: (wsId: string, el: HTMLDivElement | null) => void;
}

const WorkspaceStudioItem: React.FC<WorkspaceStudioItemProps> = React.memo(({
  ws,
  wsIdx,
  isDesktop,
  isOpen,
  isActive,
  isHighlighted,
  isDragged,
  darkMode,
  lowEndMode,
  activePalette,
  justDraggedRef,
  onDragStartItem,
  onDragEndItem,
  onSelectWorkspace,
  onHoverEnter,
  onHoverLeave,
  onStartEdit,
  onCloseCard,
  registerCardRef,
}) => {
  const dragControls = useDragControls();
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const [isHoldArmed, setIsHoldArmed] = useState(false);

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  useEffect(() => clearHoldTimer, []);

  return (
    <Reorder.Item
      value={ws}
      layout="position"
      dragListener={isDesktop}
      dragControls={dragControls}
      exit={{
        opacity: 0,
        scale: 0.92,
        transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
      }}
      transition={{
        layout: {
          type: 'spring',
          stiffness: 300,
          damping: 28,
          mass: 0.78,
        },
      }}
      dragTransition={{
        bounceStiffness: 300,
        bounceDamping: 28,
        power: 0.16,
        timeConstant: 210,
      }}
      whileHover={
        isDesktop
          ? {
              y: -4,
              scale: 1.015,
              transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] },
            }
          : undefined
      }
      whileDrag={{
        scale: 1.025,
        y: isDesktop ? -6 : 0,
        zIndex: 60,
        transition: { duration: 0.16, ease: [0.16, 1, 0.3, 1] },
      }}
      onPointerDown={(e) => {
        pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
        justDraggedRef.current = false;
        if (!isDesktop) {
          const target = e.target as HTMLElement | null;
          if (target?.closest('[data-ws-card-action="true"], button')) return;
          clearHoldTimer();
          holdTimerRef.current = window.setTimeout(() => {
            holdTimerRef.current = null;
            justDraggedRef.current = true;
            setIsHoldArmed(true);
            try {
              if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                navigator.vibrate(14);
              }
            } catch {
              // ignore haptic restrictions
            }
            dragControls.start(e);
          }, 280);
        }
      }}
      onPointerMove={(e) => {
        if (!isDesktop && holdTimerRef.current !== null && pointerDownPosRef.current) {
          const dist = Math.hypot(
            e.clientX - pointerDownPosRef.current.x,
            e.clientY - pointerDownPosRef.current.y
          );
          if (dist > 8) {
            clearHoldTimer();
          }
        }
      }}
      onPointerUp={() => {
        clearHoldTimer();
        setIsHoldArmed(false);
        if (justDraggedRef.current) {
          window.setTimeout(() => {
            justDraggedRef.current = false;
          }, 120);
        }
      }}
      onPointerCancel={() => {
        clearHoldTimer();
        setIsHoldArmed(false);
      }}
      onDragStart={() => {
        onDragStartItem(ws.id);
      }}
      onDrag={(_e, info) => {
        if (
          !justDraggedRef.current &&
          Math.hypot(info.offset.x, info.offset.y) >= 8
        ) {
          justDraggedRef.current = true;
        }
      }}
      onDragEnd={() => {
        clearHoldTimer();
        setIsHoldArmed(false);
        onDragEndItem();
        if (justDraggedRef.current) {
          window.setTimeout(() => {
            justDraggedRef.current = false;
          }, 100);
        }
      }}
      style={{ willChange: 'transform' }}
      className={`relative group shrink-0 select-none ${
        !isDesktop ? (isHoldArmed || isDragged ? 'w-full touch-none z-50' : 'w-full touch-pan-y') : ''
      } ${isDragged || isHoldArmed ? 'cursor-grabbing z-50' : 'cursor-grab active:cursor-grabbing'}`}
      onClick={(e) => {
        const downPos = pointerDownPosRef.current;
        pointerDownPosRef.current = null;
        const movedFar =
          downPos !== null &&
          Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) >= 8;
        if (justDraggedRef.current || isHoldArmed || movedFar || !isOpen) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('[data-ws-card-action="true"], button')) return;
        onSelectWorkspace(ws.id);
      }}
      onMouseEnter={() => {
        if (isDesktop && isOpen && !isDragged) {
          onHoverEnter(ws.id);
        }
      }}
      onMouseLeave={onHoverLeave}
    >
      <div
        ref={(el) => {
          registerCardRef(ws.id, el);
        }}
        data-active={isActive ? 'true' : 'false'}
        data-focused={isHighlighted ? 'true' : 'false'}
        style={{
          borderColor:
            isHoldArmed || isDragged
              ? activePalette.primary
              : isHighlighted
              ? activePalette.primary
              : isActive
              ? `${activePalette.primary}75`
              : darkMode
              ? 'rgba(255,255,255,0.12)'
              : 'rgba(148,163,184,0.38)',
          boxShadow: lowEndMode
            ? isHighlighted || isHoldArmed
              ? `0 0 0 1px ${activePalette.primary}`
              : undefined
            : isHoldArmed || isDragged
            ? `0 0 28px -2px ${activePalette.primary}85, 0 0 0 1.5px ${activePalette.primary}, 0 14px 32px -10px rgba(0,0,0,0.55)`
            : isHighlighted
            ? `0 0 26px -3px ${activePalette.primary}68, 0 0 0 1px ${activePalette.primary}90, 0 12px 30px -10px rgba(0,0,0,0.48)`
            : isActive
            ? `0 0 16px -6px ${activePalette.primary}34`
            : undefined,
        }}
        className={`${
          isDesktop ? 'w-84 h-full' : 'w-full'
        } rounded-2xl md:rounded-3xl p-3.5 md:p-5 border transition-[border-color,background-color] duration-150 flex flex-col justify-between relative overflow-hidden workspace-studio-subcard liquid-glass-tile no-lift ${
          isHighlighted ? 'shadow-xl' : 'shadow-sm'
        } ${isHoldArmed && !isDesktop ? 'scale-[1.015]' : ''}`}
      >
        {/* Liquid Glass Chromatic Specular Layer */}
        <div className="liquidglass pointer-events-none" aria-hidden="true" />

        <div className="space-y-1.5 md:space-y-2 relative z-20 isolate">
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 text-[10px] md:text-[11px] font-mono text-slate-400 relative z-20 min-w-0">
              <GripHorizontal className="w-3.5 h-3.5 opacity-55 group-hover:opacity-90 transition-opacity shrink-0" />
              <Folder className="w-3 h-3 shrink-0" />
              <span className="truncate max-w-[140px] md:max-w-[100px]">{ws.folder || 'Assorted Workspaces'}</span>
            </div>

            {/* Actions: Edit pencil, Close tab, and Active Badge */}
            <div
              data-ws-card-action="true"
              className="flex items-center gap-0.5 md:gap-1 relative z-20 shrink-0"
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => onStartEdit(ws)}
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                title="Edit workspace name & description"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={(e) => onCloseCard(e, ws.id)}
                className="p-1 rounded-md text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 transition cursor-pointer"
                title="Remove workspace from studio (saved in My Library)"
              >
                <X className="w-3.5 h-3.5" />
              </button>

              {isActive && (
                <span
                  className="flex items-center gap-0.5 md:gap-1 text-[9px] md:text-[10px] font-bold uppercase tracking-wider px-1.5 md:px-2 py-0.5 rounded-full ml-0.5 md:ml-1"
                  style={{
                    backgroundColor: `${activePalette.primary}25`,
                    color: activePalette.primary,
                  }}
                >
                  <Check className="w-2.5 h-2.5 md:w-3 md:h-3 stroke-[3]" />
                  <span>Active</span>
                </span>
              )}
            </div>
          </div>

          <h3
            className={`text-sm font-bold truncate transition relative z-20 ${
              isActive
                ? darkMode
                  ? 'text-white'
                  : 'text-slate-950'
                : darkMode
                ? 'text-slate-200 group-hover:text-white'
                : 'text-slate-800 group-hover:text-slate-950'
            }`}
          >
            {ws.name}
          </h3>

          <p
            className={`text-xs line-clamp-1 md:line-clamp-2 leading-relaxed relative z-20 ${
              darkMode ? 'text-slate-400' : 'text-slate-600'
            }`}
          >
            {ws.description || 'Dedicated workspace with independent sources, Aether-Note canvas, and AI chats.'}
          </p>
        </div>

        {/* Synchronized Components Metrics */}
        <div
          className={`mt-2.5 pt-2 md:mt-4 md:pt-3 border-t flex items-center justify-between text-[10.5px] md:text-[11px] font-medium relative z-20 isolate ${
            darkMode ? 'border-white/10 text-slate-400' : 'border-slate-200 text-slate-600'
          }`}
        >
          <div className="flex items-center gap-2.5 md:gap-3 relative z-20">
            {ws.mode === 'full' || !ws.mode ? (
              <span className="flex items-center gap-1" title="Exclusive sources in Aether Studio">
                <BookOpen className="w-3 h-3" style={{ color: activePalette.primary }} />
                <span>{ws.sources?.length || 0}</span>
              </span>
            ) : ws.mode === 'ide-only' ? (
              <span
                className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded border"
                style={{
                  borderColor: 'rgba(56, 189, 248, 0.4)',
                  color: '#38bdf8',
                  backgroundColor: 'rgba(56, 189, 248, 0.14)',
                }}
              >
                Standalone IDE
              </span>
            ) : (
              <span
                className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded border"
                style={{
                  borderColor: `${activePalette.primary}40`,
                  color: activePalette.primary,
                  backgroundColor: `${activePalette.primary}15`,
                }}
              >
                Aether-Note Only
              </span>
            )}
            <span className="flex items-center gap-1" title="Exclusive notebooks in Aether-Note">
              <FileText className="w-3 h-3 text-cyan-400" />
              <span>{ws.notebooks?.length || 0}</span>
            </span>
            {(ws.mode === 'full' || !ws.mode) && (
              <span className="flex items-center gap-1" title="Exclusive Gemini conversations">
                <Bot className="w-3 h-3 text-emerald-400" />
                <span>{ws.conversations?.length || 0}</span>
              </span>
            )}
          </div>

          <span className="flex items-center gap-2 relative z-20">
            {wsIdx < 9 && (
              <span
                className={`hidden md:inline font-mono text-[9.5px] tabular-nums ${
                  isHighlighted
                    ? darkMode
                      ? 'text-slate-200 font-semibold'
                      : 'text-slate-800 font-semibold'
                    : darkMode
                    ? 'text-slate-500'
                    : 'text-slate-400'
                }`}
              >
                Alt+{wsIdx + 1}
              </span>
            )}
            <span className="adaptive-icon-btn text-[10px] text-slate-400 group-hover:translate-x-0.5 transition-transform flex items-center gap-0.5 md:gap-1">
              <span className="mobile-hide-icon-text">Open</span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </span>
          </span>
        </div>
      </div>
    </Reorder.Item>
  );
});

export const WorkspaceSelectorBar: React.FC<WorkspaceSelectorBarProps> = React.memo(({
  isOpen,
  onClose,
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onCreateWorkspace,
  onUpdateWorkspace,
  onCloseWorkspace,
  onDeleteWorkspace,
  onReorderWorkspaces,
  onOpenCreationStudio,
  activePalette,
  darkMode,
}) => {
  const [lowEndMode] = useLowEndMode();
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [hoveredWorkspaceId, setHoveredWorkspaceId] = useState<string | null>(null);
  const [focusedWorkspaceId, setFocusedWorkspaceId] = useState<string | null>(null);
  const [keyboardPreviewId, setKeyboardPreviewId] = useState<string | null>(null);
  const [editingWs, setEditingWs] = useState<Workspace | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [draggedWorkspaceId, setDraggedWorkspaceId] = useState<string | null>(null);
  const justDraggedRef = useRef(false);
  const carouselRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const hoverLeaveTimerRef = useRef<number | null>(null);
  const lastGlimpseWorkspaceRef = useRef<Workspace | null>(null);

  useEffect(() => {
    return () => {
      if (hoverLeaveTimerRef.current !== null) {
        window.clearTimeout(hoverLeaveTimerRef.current);
        hoverLeaveTimerRef.current = null;
      }
      if (typeof document !== 'undefined') {
        document.documentElement.removeAttribute('data-workspace-studio-sliding');
        document.documentElement.removeAttribute('data-cards-dragging');
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsDesktop(window.innerWidth >= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useSmoothHoverHorizontalScroll(carouselRef, {
    enabled: isOpen && isDesktop,
    edgeZoneRatio: 0.14,
    maxHoverSpeed: 5.5,
    wheelMultiplier: 1.2,
    lerpFactor: 0.18,
  });

  // Modal to prompt name & description before creating new workspace
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsDesc, setNewWsDesc] = useState('');

  const openWorkspaces = React.useMemo(() => {
    return workspaces.filter((w) => !w.isClosed);
  }, [workspaces]);

  useEffect(() => {
    if (isOpen) {
      const initialFocus =
        openWorkspaces.find((w) => w.id === activeWorkspaceId)?.id ||
        openWorkspaces[0]?.id ||
        null;
      setFocusedWorkspaceId(initialFocus);
      setKeyboardPreviewId(null);
    } else {
      if (hoverLeaveTimerRef.current !== null) {
        window.clearTimeout(hoverLeaveTimerRef.current);
        hoverLeaveTimerRef.current = null;
      }
      // Clear after outer slide-out finishes so the glimpse drawer doesn't trigger layout churn mid-exit
      const t = window.setTimeout(() => {
        setHoveredWorkspaceId(null);
        setKeyboardPreviewId(null);
        setFocusedWorkspaceId(null);
        lastGlimpseWorkspaceRef.current = null;
        if (typeof document !== 'undefined') {
          document.documentElement.removeAttribute('data-workspace-studio-sliding');
          document.documentElement.removeAttribute('data-cards-dragging');
        }
      }, 280);
      return () => window.clearTimeout(t);
    }
  }, [isOpen, activeWorkspaceId, openWorkspaces.length]);

  useEffect(() => {
    if (!isOpen) return;
    if (openWorkspaces.length === 0) {
      setFocusedWorkspaceId(null);
      setKeyboardPreviewId(null);
      return;
    }
    if (focusedWorkspaceId && !openWorkspaces.some((w) => w.id === focusedWorkspaceId)) {
      setFocusedWorkspaceId(openWorkspaces[0].id);
    }
  }, [isOpen, openWorkspaces, focusedWorkspaceId]);

  const glimpseWorkspaceId = hoveredWorkspaceId || keyboardPreviewId;

  const hoveredWorkspace = React.useMemo(() => {
    if (!glimpseWorkspaceId || !isOpen) return undefined;
    return openWorkspaces.find((w) => w.id === glimpseWorkspaceId) || workspaces.find((w) => w.id === glimpseWorkspaceId);
  }, [glimpseWorkspaceId, isOpen, openWorkspaces, workspaces]);

  if (hoveredWorkspace) {
    lastGlimpseWorkspaceRef.current = hoveredWorkspace;
  }
  const displayGlimpseWorkspace = hoveredWorkspace || lastGlimpseWorkspaceRef.current;

  const focusWorkspaceByIndex = React.useCallback(
    (idx: number) => {
      if (openWorkspaces.length === 0) return;
      const normalized = ((idx % openWorkspaces.length) + openWorkspaces.length) % openWorkspaces.length;
      const target = openWorkspaces[normalized];
      if (!target) return;
      setHoveredWorkspaceId(null);
      setFocusedWorkspaceId(target.id);
      setKeyboardPreviewId(target.id);
      const cardEl = cardRefs.current[target.id];
      if (cardEl) {
        cardEl.scrollIntoView({
          behavior: lowEndMode ? 'auto' : 'smooth',
          block: 'nearest',
          inline: 'center',
        });
      }
    },
    [openWorkspaces, lowEndMode]
  );

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        if (editingWs) {
          e.preventDefault();
          setEditingWs(null);
          return;
        }
        if (showCreateModal) {
          e.preventDefault();
          setShowCreateModal(false);
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (editingWs || showCreateModal) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const hasMod = e.metaKey || e.ctrlKey;
      if (hasMod) return;

      // Alt + 1..9 selects/focuses workspace by index in Workspaces Studio
      if (e.altKey) {
        const digitMatch = e.code.match(/^Digit([1-9])$/);
        if (digitMatch) {
          const idx = Number(digitMatch[1]) - 1;
          if (idx >= 0 && idx < openWorkspaces.length) {
            e.preventDefault();
            e.stopPropagation();
            focusWorkspaceByIndex(idx);
          }
          return;
        }
      }

      // Alt + Left/Right or plain Left/Right steps through open workspaces
      if (e.key === 'ArrowRight' || (e.altKey && e.code === 'ArrowRight')) {
        if (openWorkspaces.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        const currentIdx = openWorkspaces.findIndex((w) => w.id === focusedWorkspaceId);
        const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % openWorkspaces.length : 0;
        focusWorkspaceByIndex(nextIdx);
        return;
      }

      if (e.key === 'ArrowLeft' || (e.altKey && e.code === 'ArrowLeft')) {
        if (openWorkspaces.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        const currentIdx = openWorkspaces.findIndex((w) => w.id === focusedWorkspaceId);
        const prevIdx =
          currentIdx >= 0
            ? (currentIdx - 1 + openWorkspaces.length) % openWorkspaces.length
            : openWorkspaces.length - 1;
        focusWorkspaceByIndex(prevIdx);
        return;
      }

      if (e.key === 'Enter' && !e.altKey && focusedWorkspaceId) {
        e.preventDefault();
        e.stopPropagation();
        onSelectWorkspace(focusedWorkspaceId);
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [
    isOpen,
    editingWs,
    showCreateModal,
    openWorkspaces,
    focusedWorkspaceId,
    focusWorkspaceByIndex,
    onClose,
    onSelectWorkspace,
  ]);

  const handleStartEdit = useCallback((ws: Workspace) => {
    setEditingWs(ws);
    setEditName(ws.name);
    setEditDesc(ws.description || '');
  }, []);

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWs || !editName.trim()) return;
    onUpdateWorkspace?.(editingWs.id, {
      name: editName.trim(),
      description: editDesc.trim(),
      updatedAt: 'Just now',
    });
    setEditingWs(null);
  };

  const handleOpenCreateModal = () => {
    if (onOpenCreationStudio) {
      onClose();
      onOpenCreationStudio();
      return;
    }
    const nextCount = workspaces.length + 1;
    setNewWsName(`Assorted Workspace ${nextCount}`);
    setNewWsDesc('Synchronized research workspace with exclusive Aether Studio sources, Aether-Note canvas, and Gemini AI.');
    setShowCreateModal(true);
  };

  const handleConfirmCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    onCreateWorkspace(newWsName.trim(), newWsDesc.trim());
    setShowCreateModal(false);
    onClose();
  };

  const handleCloseCard = useCallback(
    (e: React.MouseEvent, wsId: string) => {
      e.preventDefault();
      e.stopPropagation();
      setHoveredWorkspaceId((prev) => (prev === wsId ? null : prev));
      if (onCloseWorkspace) {
        onCloseWorkspace(wsId);
      } else if (onDeleteWorkspace) {
        onDeleteWorkspace(wsId);
      }
    },
    [onCloseWorkspace, onDeleteWorkspace]
  );

  const handleDragStartItem = useCallback((id: string) => {
    if (hoverLeaveTimerRef.current !== null) {
      window.clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = null;
    }
    setHoveredWorkspaceId(null);
    setDraggedWorkspaceId(id);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-cards-dragging', 'true');
    }
  }, []);

  const handleDragEndItem = useCallback(() => {
    setDraggedWorkspaceId(null);
    if (typeof document !== 'undefined') {
      document.documentElement.removeAttribute('data-cards-dragging');
    }
  }, []);

  const handleHoverEnter = useCallback((id: string) => {
    if (hoverLeaveTimerRef.current !== null) {
      window.clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = null;
    }
    setHoveredWorkspaceId(id);
    setFocusedWorkspaceId(id);
    setKeyboardPreviewId(null);
  }, []);

  const handleHoverLeave = useCallback(() => {
    if (hoverLeaveTimerRef.current !== null) {
      window.clearTimeout(hoverLeaveTimerRef.current);
    }
    hoverLeaveTimerRef.current = window.setTimeout(() => {
      hoverLeaveTimerRef.current = null;
      setHoveredWorkspaceId(null);
    }, 85);
  }, []);

  const registerCardRef = useCallback((id: string, el: HTMLDivElement | null) => {
    cardRefs.current[id] = el;
  }, []);

  const handleReorder = useCallback(
    (newOrder: Workspace[]) => {
      onReorderWorkspaces?.(newOrder);
    },
    [onReorderWorkspaces]
  );

  const content = (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[370] pointer-events-none overflow-hidden">
          {/* Translucent Scrim Backdrop (avoids competing fullscreen blur behind the sliding glass studio) */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{
              opacity: 1,
              transition: { duration: lowEndMode ? 0.16 : 0.36, ease: [0.22, 1, 0.36, 1] },
            }}
            exit={{
              opacity: 0,
              transition: { duration: lowEndMode ? 0.14 : 0.22, ease: [0.22, 1, 0.36, 1] },
            }}
            onClick={onClose}
            style={{ willChange: 'opacity' }}
            className={`fixed inset-0 pointer-events-auto ${
              darkMode ? 'bg-slate-950/66' : 'bg-slate-900/32'
            }`}
          />

          {/* Outer Slide Wrapper: locked 60/120Hz downward Studio glide & crisp exit */}
          <motion.div
            initial={{ y: '-100%', opacity: 0.86 }}
            animate={{
              y: '0%',
              opacity: 1,
              transition: { duration: lowEndMode ? 0.2 : 0.46, ease: [0.22, 1, 0.36, 1] },
            }}
            exit={{
              y: '-100%',
              opacity: 0.9,
              transition: { duration: lowEndMode ? 0.16 : 0.26, ease: [0.32, 0, 0.24, 1] },
            }}
            onAnimationStart={() => {
              if (typeof document !== 'undefined') {
                document.documentElement.setAttribute('data-workspace-studio-sliding', 'true');
              }
            }}
            onUpdate={() => {
              if (!lowEndMode && typeof window !== 'undefined') {
                window.dispatchEvent(new Event(SPOTLIGHT_TRACK_FRAME_EVENT));
              }
            }}
            onAnimationComplete={() => {
              if (typeof document !== 'undefined') {
                document.documentElement.removeAttribute('data-workspace-studio-sliding');
              }
              if (!lowEndMode && typeof window !== 'undefined') {
                window.dispatchEvent(
                  new CustomEvent(SPOTLIGHT_TRACK_FRAME_EVENT, { detail: { force: true } })
                );
              }
            }}
            style={{ willChange: 'transform, opacity', transform: 'translate3d(0, 0, 0)' }}
            className={`relative z-10 w-full ${isOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}
          >
            {/* Workspace Selector Top Bar — Unified Single-Pass Frosted Liquid Glass Studio */}
            <div
              className={`relative w-full border-b rounded-b-2xl md:rounded-b-3xl shadow-2xl overflow-hidden liquid-glass no-lift workspace-studio-panel ${
                darkMode
                  ? 'text-slate-100'
                  : 'text-slate-900 shadow-slate-300/60'
              }`}
              style={{
                borderColor: `${activePalette.primary}45`,
                boxShadow: darkMode
                  ? '0 18px 44px -12px rgba(0,0,0,0.68)'
                  : '0 18px 44px -12px rgba(15,23,42,0.16)',
              }}
            >
        {/* Liquid Glass Chromatic Specular Layer */}
        <div className="liquidglass pointer-events-none z-0" aria-hidden="true" />

        <div className="max-w-[1720px] mx-auto px-3 md:px-8 py-2.5 md:py-4 flex flex-col max-h-[78dvh] md:block md:max-h-none space-y-2 md:space-y-4 relative z-20 isolate">
          {/* Bar Header */}
          <div className="flex flex-nowrap md:flex-wrap items-center justify-between gap-2 relative z-20 shrink-0">
            <div className="flex items-center gap-2 md:gap-3 min-w-0 relative z-20">
              <div
                className="w-7 h-7 md:w-8 md:h-8 rounded-lg md:rounded-xl flex items-center justify-center shadow-sm shrink-0"
                style={{
                  backgroundColor: `${activePalette.primary}25`,
                  color: activePalette.primary,
                }}
              >
                <Layers className="w-3.5 h-3.5 md:w-4 md:h-4 stroke-[2.5]" />
              </div>
              <div className="relative z-20 min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className={`text-xs md:text-sm font-bold tracking-tight truncate relative z-20 ${darkMode ? 'text-white' : 'text-slate-950'}`}>Workspaces Studio</h2>
                  <span
                    className="hidden md:inline-block text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full border relative z-20"
                    style={{
                      backgroundColor: `${activePalette.primary}15`,
                      borderColor: `${activePalette.primary}35`,
                      color: activePalette.primary,
                    }}
                  >
                    Independent Workspaces
                  </span>
                  {!isDesktop && openWorkspaces.length > 1 && (
                    <span className={`text-[9.5px] font-mono ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      Hold card to reorder
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 md:gap-2 shrink-0 relative z-20">
              <button
                onClick={handleOpenCreateModal}
                style={{
                  backgroundColor: `${activePalette.primary}20`,
                  borderColor: `${activePalette.primary}50`,
                  color: darkMode ? '#ffffff' : activePalette.primary,
                }}
                className="adaptive-icon-btn px-2.5 py-1 md:px-3 md:py-1.5 rounded-lg md:rounded-xl border text-[11px] md:text-xs font-semibold flex items-center gap-1 md:gap-1.5 transition hover:scale-105 active:scale-95 shadow-sm cursor-pointer relative z-20"
                title="Create New Workspace"
                aria-label="New Workspace"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
                <span className="mobile-hide-icon-text">New Workspace</span>
              </button>

              <button
                onClick={onClose}
                className={`p-1 md:p-1.5 rounded-lg md:rounded-xl border transition cursor-pointer relative z-20 ${
                  darkMode
                    ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/5'
                    : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
                title="Close selector (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Workspace Cards Carousel (Desktop Horizontal) / Stack (Mobile Vertical Up-Down Scroll + Hold-to-Drag) */}
          <div
            ref={carouselRef}
            data-lenis-prevent
            data-lenis-prevent-wheel
            className={
              isDesktop
                ? 'pt-14 pb-16 px-12 overflow-x-auto no-scrollbar [scroll-behavior:auto] [overflow-anchor:none] overscroll-x-contain'
                : 'flex-1 min-h-0 pt-1 pb-2 px-0.5 overflow-y-auto overflow-x-hidden custom-scrollbar [scroll-behavior:auto] [overflow-anchor:none] overscroll-y-contain touch-pan-y'
            }
          >
            {openWorkspaces.length > 0 && (
              <Reorder.Group
                axis={isDesktop ? 'x' : 'y'}
                values={openWorkspaces}
                onReorder={handleReorder}
                layoutScroll
                className={
                  isDesktop
                    ? 'flex items-stretch gap-6 w-max min-w-full'
                    : 'flex flex-col items-stretch gap-2.5 w-full'
                }
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  {openWorkspaces.map((ws, wsIdx) => {
                    const isActive = ws.id === activeWorkspaceId;
                    const isHovered = ws.id === hoveredWorkspaceId;
                    const isKeyboardFocused = ws.id === focusedWorkspaceId;
                    const isHighlighted = isHovered || isKeyboardFocused || (!focusedWorkspaceId && isActive);
                    const isDragged = draggedWorkspaceId === ws.id;

                    return (
                      <WorkspaceStudioItem
                        key={ws.id}
                        ws={ws}
                        wsIdx={wsIdx}
                        isDesktop={isDesktop}
                        isOpen={isOpen}
                        isActive={isActive}
                        isHighlighted={isHighlighted}
                        isDragged={isDragged}
                        darkMode={darkMode}
                        lowEndMode={lowEndMode}
                        activePalette={activePalette}
                        justDraggedRef={justDraggedRef}
                        onDragStartItem={handleDragStartItem}
                        onDragEndItem={handleDragEndItem}
                        onSelectWorkspace={onSelectWorkspace}
                        onHoverEnter={handleHoverEnter}
                        onHoverLeave={handleHoverLeave}
                        onStartEdit={handleStartEdit}
                        onCloseCard={handleCloseCard}
                        registerCardRef={registerCardRef}
                      />
                    );
                  })}
                </AnimatePresence>
              </Reorder.Group>
            )}

            {openWorkspaces.length === 0 && (
              <div
                onClick={handleOpenCreateModal}
                className={`w-full py-4 px-4 md:py-8 md:px-6 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center text-center cursor-pointer transition gap-2 md:gap-2.5 relative z-20 isolate ${
                  darkMode
                    ? 'border-white/15 hover:border-white/30 bg-white/5'
                    : 'border-slate-300 hover:border-slate-400 bg-slate-50'
                }`}
              >
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shadow-sm"
                  style={{ backgroundColor: `${activePalette.primary}25`, color: activePalette.primary }}
                >
                  <Plus className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div>
                  <p className="text-xs font-bold">{workspaces.length === 0 ? 'No workspaces created yet' : 'All workspaces closed'}</p>
                  <p className={`text-[11px] mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    {workspaces.length === 0
                      ? 'Click here to create your first clean synchronized workspace'
                      : 'All workspaces are safely saved in My Library. Click to create a new workspace or open one from Library.'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

              {/* Zoomed-Out Glimpse Preview Drawer — lightweight CSS grid collapse inside frosted outer panel */}
              <div
                aria-hidden={!hoveredWorkspace}
                className="hidden md:grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  gridTemplateRows: hoveredWorkspace ? '1fr' : '0fr',
                  opacity: hoveredWorkspace ? 1 : 0,
                }}
              >
                <div className="min-h-0 overflow-hidden">
                  {displayGlimpseWorkspace && (
                    <div
                      className={`py-3.5 relative overflow-hidden border-t transition-colors duration-150 ${
                        darkMode
                          ? 'bg-slate-950/38 text-slate-100'
                          : 'bg-white/48 text-slate-900'
                      }`}
                      style={{
                        borderColor: `${activePalette.primary}45`,
                        boxShadow: darkMode
                          ? `inset 0 1px 0 ${activePalette.primary}30`
                          : `inset 0 1px 0 ${activePalette.primary}22`,
                      }}
                    >
                      <div
                        key={displayGlimpseWorkspace.id}
                        className="max-w-[1720px] mx-auto px-4 sm:px-8 flex flex-col md:flex-row items-center justify-between gap-4 relative z-20"
                      >
                        <div className="flex items-center gap-3 min-w-0 relative z-20">
                          <span
                            className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0 relative z-20"
                            style={{
                              backgroundColor: `${activePalette.primary}15`,
                              borderColor: `${activePalette.primary}40`,
                              color: activePalette.primary,
                            }}
                          >
                            Workspace Glimpse
                          </span>
                          <span
                            className={`text-xs font-bold truncate relative z-20 ${
                              darkMode ? 'text-white' : 'text-slate-950'
                            }`}
                          >
                            {displayGlimpseWorkspace.name}
                          </span>
                          <span className={`text-xs hidden sm:inline relative z-20 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                            ·
                          </span>
                          <span className={`text-xs hidden sm:inline relative z-20 font-medium ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                            {displayGlimpseWorkspace.mode === 'onenote-only'
                              ? `${displayGlimpseWorkspace.notebooks?.length || 0} Aether-Note Books · ${displayGlimpseWorkspace.notebooks?.[0]?.sections?.length || 0} Sections`
                              : displayGlimpseWorkspace.mode === 'ide-only'
                              ? `Standalone Aether IDE · ${displayGlimpseWorkspace.notebooks?.reduce((acc, nb) => acc + nb.sections.reduce((sa, s) => sa + s.pages.reduce((pa, p) => pa + p.blocks.filter((b) => b.type === 'code').length, 0), 0), 0) || 0} Synced Code Files`
                              : `${displayGlimpseWorkspace.sources?.length || 0} Sources · ${displayGlimpseWorkspace.notebooks?.length || 0} Aether-Note Books · ${displayGlimpseWorkspace.conversations?.length || 0} Gemini Dialogs`}
                          </span>
                        </div>

                        {/* Miniature Layout Representation */}
                        <div className="flex items-center gap-2 relative z-20">
                          {displayGlimpseWorkspace.mode === 'ide-only' ? (
                            <div
                              className={`px-3 py-1 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 relative z-20 shadow-xs ${
                                darkMode ? 'bg-slate-900/80 text-sky-200' : 'bg-white/90 text-sky-800'
                              }`}
                              style={{ borderColor: 'rgba(56, 189, 248, 0.35)' }}
                            >
                              <span className="w-2 h-2 rounded-full shrink-0 bg-sky-400" />
                              <span className="truncate max-w-[200px]">
                                Aether IDE: Live VS Code + PTY
                              </span>
                            </div>
                          ) : displayGlimpseWorkspace.mode !== 'onenote-only' && (
                            <div
                              className={`px-3 py-1 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 relative z-20 shadow-xs ${
                                darkMode ? 'bg-slate-900/80 text-slate-200' : 'bg-white/90 text-slate-800'
                              }`}
                              style={{ borderColor: `${activePalette.primary}35` }}
                            >
                              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: activePalette.primary }} />
                              <span className="truncate max-w-[180px]">
                                Aether Studio: {displayGlimpseWorkspace.sources?.[0]?.title?.slice(0, 22) || 'No sources added'}
                              </span>
                            </div>
                          )}

                          <div
                            className={`px-3 py-1 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 relative z-20 shadow-xs ${
                              darkMode ? 'bg-slate-900/80 text-slate-200' : 'bg-white/90 text-slate-800'
                            }`}
                            style={{ borderColor: `${activePalette.primary}35` }}
                          >
                            <FileText className="w-3 h-3 text-cyan-400 shrink-0" />
                            <span className="truncate max-w-[180px]">
                              Aether-Note: {displayGlimpseWorkspace.notebooks?.[0]?.title?.slice(0, 22) || 'No notebooks added'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </motion.div>

          {/* Liquid Glass Modal Prompt before Creating New Workspace */}
          <AnimatePresence>
            {showCreateModal && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 pointer-events-auto"
        >
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-md"
            onClick={() => setShowCreateModal(false)}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={`relative w-full max-w-md rounded-3xl p-6 border shadow-2xl z-10 space-y-5 acrylic-glass-panel ${
              darkMode ? 'bg-slate-900/90 border-white/20 text-slate-100' : 'bg-white/95 border-slate-300 text-slate-900'
            }`}
            style={{
              borderColor: `${activePalette.primary}75`,
              boxShadow: `0 24px 64px -12px rgba(0,0,0,0.7), 0 0 32px ${activePalette.primary}25`,
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-9 h-9 rounded-2xl flex items-center justify-center shadow-md"
                  style={{
                    backgroundColor: `${activePalette.primary}25`,
                    color: activePalette.primary,
                  }}
                >
                  <Sparkles className="w-4 h-4 stroke-[2.2]" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Create New Workspace</h3>
                  <p className="text-xs text-slate-400">Configure workspace tab title and research focus</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  Workspace Name
                </label>
                <input
                  type="text"
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  placeholder="e.g. Distributed Consensus Systems"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none focus:ring-2 ${
                    darkMode ? 'bg-slate-950/60 border-white/15 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  style={{ borderColor: `${activePalette.primary}60` }}
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  Description & Context
                </label>
                <textarea
                  rows={3}
                  value={newWsDesc}
                  onChange={(e) => setNewWsDesc(e.target.value)}
                  placeholder="Outline key topics, research goals, or modules..."
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none focus:ring-2 resize-none ${
                    darkMode ? 'bg-slate-950/60 border-white/15 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  style={{ borderColor: `${activePalette.primary}60` }}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                    darkMode ? 'border-white/10 text-slate-300 hover:bg-white/5' : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newWsName.trim()}
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-slate-950 shadow-lg hover:scale-105 active:scale-95 transition disabled:opacity-50 cursor-pointer"
                >
                  Create Workspace
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Edit Workspace Name & Description Modal */}
      <AnimatePresence>
      {editingWs && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 pointer-events-auto"
        >
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-md"
            onClick={() => setEditingWs(null)}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={`relative w-full max-w-md rounded-3xl p-6 border shadow-2xl z-10 space-y-4 acrylic-glass-panel ${
              darkMode ? 'bg-slate-900/90 border-white/15 text-slate-100' : 'bg-white/95 border-slate-300 text-slate-900'
            }`}
            style={{
              borderColor: `${activePalette.primary}60`,
              boxShadow: `0 24px 64px -12px rgba(0,0,0,0.7), 0 0 32px ${activePalette.primary}20`,
            }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Pencil className="w-4 h-4" style={{ color: activePalette.primary }} />
                <span>Edit Workspace</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingWs(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  Workspace Name
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="e.g. Distributed Systems Capstone"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none focus:ring-2 ${
                    darkMode ? 'bg-slate-950/60 border-white/10 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  style={{ borderColor: `${activePalette.primary}50` }}
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  placeholder="Summarize research focus, tags, or context..."
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none focus:ring-2 resize-none ${
                    darkMode ? 'bg-slate-950/60 border-white/10 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  style={{ borderColor: `${activePalette.primary}50` }}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingWs(null)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                    darkMode ? 'border-white/10 text-slate-300 hover:bg-white/5' : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!editName.trim()}
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-slate-950 shadow-md hover:scale-105 active:scale-95 transition disabled:opacity-50"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return content;
  return createPortal(content, document.body);
});
