import React, { useState, useRef, useEffect } from 'react';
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
import { motion, AnimatePresence, Reorder } from 'motion/react';
import { Workspace, ColorPalette } from '../types';
import { useSmoothHoverHorizontalScroll } from '../hooks/useSmoothHoverHorizontalScroll';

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
  activePalette: ColorPalette;
  darkMode: boolean;
}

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
  activePalette,
  darkMode,
}) => {
  const [hoveredWorkspaceId, setHoveredWorkspaceId] = useState<string | null>(null);
  const [editingWs, setEditingWs] = useState<Workspace | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [draggedWorkspaceId, setDraggedWorkspaceId] = useState<string | null>(null);
  const justDraggedRef = useRef(false);
  const carouselRef = useRef<HTMLDivElement>(null);
  const studioPanelRef = useRef<HTMLDivElement>(null);
  const studioOrbRef = useRef<HTMLDivElement>(null);
  const studioOrbRafRef = useRef<number | null>(null);
  const studioOrbPosRef = useRef<{ x: number; y: number } | null>(null);
  const turbulenceRef = useRef<SVGFETurbulenceElement | null>(null);
  const dispMapRef = useRef<SVGFEDisplacementMapElement | null>(null);
  const liquidSurgeRef = useRef<number>(0);

  // Optimized realtime liquid displacement loop: runs only while Studio is open and not actively dragging cards
  useEffect(() => {
    if (!isOpen || draggedWorkspaceId) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    let rafId: number | null = null;
    let lastTick = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      if (now - lastTick >= 33) {
        lastTick = now;
        const t = (now - startTime) * 0.001;
        liquidSurgeRef.current *= 0.9;
        const surge = liquidSurgeRef.current;
        const fx = (0.0108 + Math.sin(t * 0.78) * 0.0022 + surge * 0.002).toFixed(4);
        const fy = (0.0176 + Math.cos(t * 0.62) * 0.0025 + surge * 0.0025).toFixed(4);
        const scale = Math.round(18 + Math.sin(t * 1.1) * 5.5 + surge * 14);
        turbulenceRef.current?.setAttribute('baseFrequency', `${fx} ${fy}`);
        dispMapRef.current?.setAttribute('scale', String(scale));
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isOpen, draggedWorkspaceId]);

  useEffect(() => {
    return () => {
      if (studioOrbRafRef.current !== null) {
        cancelAnimationFrame(studioOrbRafRef.current);
        studioOrbRafRef.current = null;
      }
    };
  }, []);

  const handleStudioPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    liquidSurgeRef.current = Math.min(1, liquidSurgeRef.current + 0.14);
    const panelEl = studioPanelRef.current;
    const orbEl = studioOrbRef.current;
    if (!panelEl || !orbEl) return;
    const rect = panelEl.getBoundingClientRect();
    studioOrbPosRef.current = {
      x: Math.round(e.clientX - rect.left),
      y: Math.round(e.clientY - rect.top),
    };
    if (studioOrbRafRef.current === null) {
      studioOrbRafRef.current = requestAnimationFrame(() => {
        studioOrbRafRef.current = null;
        const pos = studioOrbPosRef.current;
        if (!pos || !studioOrbRef.current) return;
        studioOrbRef.current.style.transform = `translate3d(${pos.x - 280}px, ${pos.y - 280}px, 0)`;
        studioOrbRef.current.setAttribute('data-orb-active', 'true');
      });
    }
  };

  const handleStudioPointerLeave = () => {
    if (studioOrbRef.current) {
      studioOrbRef.current.removeAttribute('data-orb-active');
    }
  };

  useSmoothHoverHorizontalScroll(carouselRef, {
    enabled: isOpen,
    edgeZoneRatio: 0.14,
    maxHoverSpeed: 5.5,
    wheelMultiplier: 1.2,
    lerpFactor: 0.18,
  });

  // Modal to prompt name & description before creating new workspace
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsDesc, setNewWsDesc] = useState('');

  useEffect(() => {
    if (!isOpen && hoveredWorkspaceId !== null) {
      // Clear after outer slide-out finishes so the glimpse drawer doesn't trigger a height reflow mid-exit
      const t = window.setTimeout(() => {
        setHoveredWorkspaceId(null);
      }, 280);
      return () => window.clearTimeout(t);
    }
  }, [isOpen, hoveredWorkspaceId]);

  const openWorkspaces = React.useMemo(() => {
    return workspaces.filter((w) => !w.isClosed);
  }, [workspaces]);

  const hoveredWorkspace = React.useMemo(() => {
    if (!hoveredWorkspaceId || !isOpen) return undefined;
    return openWorkspaces.find((w) => w.id === hoveredWorkspaceId) || workspaces.find((w) => w.id === hoveredWorkspaceId);
  }, [hoveredWorkspaceId, isOpen, openWorkspaces, workspaces]);

  const handleStartEdit = (ws: Workspace) => {
    setEditingWs(ws);
    setEditName(ws.name);
    setEditDesc(ws.description || '');
  };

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
    const nextCount = workspaces.length + 1;
    setNewWsName(`Assorted Workspace ${nextCount}`);
    setNewWsDesc('Synchronized research workspace with exclusive Aether-Notebook sources, Aether-Note canvas, and Gemini AI.');
    setShowCreateModal(true);
  };

  const handleConfirmCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    onCreateWorkspace(newWsName.trim(), newWsDesc.trim());
    setShowCreateModal(false);
    onClose();
  };

  const handleCloseCard = (e: React.MouseEvent, wsId: string) => {
    e.stopPropagation();
    if (hoveredWorkspaceId === wsId) {
      setHoveredWorkspaceId(null);
    }
    if (onCloseWorkspace) {
      onCloseWorkspace(wsId);
    } else if (onDeleteWorkspace) {
      onDeleteWorkspace(wsId);
    }
  };

  const content = (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[370] pointer-events-none overflow-hidden">
          {/* Background Frosted Dim Backdrop + Subtle Ambient Back Texture */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={onClose}
            className={`fixed inset-0 pointer-events-auto backdrop-blur-[5px] ${
              darkMode ? 'bg-slate-950/46' : 'bg-slate-900/24'
            }`}
          >
            <div
              className="absolute inset-0 bg-topo opacity-65 pointer-events-none"
              aria-hidden="true"
            />
          </motion.div>

          {/* Scoped Realtime Liquid Displacement SVG Filter (only active while Workspace Studio is open) */}
          <svg
            aria-hidden="true"
            width="0"
            height="0"
            className="fixed pointer-events-none opacity-0"
          >
            <defs>
              <filter
                id="workspace-liquid-displacement"
                x="-10%"
                y="-10%"
                width="120%"
                height="120%"
                colorInterpolationFilters="sRGB"
              >
                <feTurbulence
                  ref={turbulenceRef}
                  type="fractalNoise"
                  baseFrequency="0.0108 0.0176"
                  numOctaves={2}
                  seed={7}
                  result="liquidNoise"
                />
                <feGaussianBlur in="liquidNoise" stdDeviation="1.6" result="softLiquidMap" />
                <feDisplacementMap
                  ref={dispMapRef}
                  in="SourceGraphic"
                  in2="softLiquidMap"
                  scale={18}
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              </filter>
            </defs>
          </svg>

          {/* Outer Slide Wrapper: GPU-smooth slide + glass scale settle */}
          <motion.div
            initial={{ y: '-100%', opacity: 0.9, scale: 0.992 }}
            animate={{
              y: 0,
              opacity: 1,
              scale: 1,
              transition: { duration: 0.28, ease: [0.16, 1, 0.3, 1] },
            }}
            exit={{
              y: '-100%',
              opacity: 0.92,
              scale: 0.994,
              transition: { duration: 0.2, ease: [0.4, 0, 1, 1] },
            }}
            style={{ willChange: 'transform, opacity', transformOrigin: 'top center' }}
            className={`relative z-10 w-full ${isOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}
          >
            {/* Workspace Selector Top Bar — Unified Single-Pass Frosted Liquid Glass Studio */}
            <div
              ref={studioPanelRef}
              onPointerMove={handleStudioPointerMove}
              onPointerLeave={handleStudioPointerLeave}
              data-studio-dragging={draggedWorkspaceId ? 'true' : undefined}
              className={`relative w-full border-b rounded-b-2xl md:rounded-b-3xl shadow-2xl overflow-hidden liquid-glass liquid-glass-tile floating-gemini-tile no-lift workspace-studio-panel ${
                darkMode
                  ? 'text-slate-100'
                  : 'text-slate-900 shadow-slate-300/60'
              }`}
              style={{
                borderColor: `${activePalette.primary}45`,
                boxShadow: darkMode
                  ? `0 24px 62px -12px rgba(0,0,0,0.78), 0 0 24px -6px ${activePalette.primary}22, inset 0 1px 1px rgba(255, 255, 255, 0.18)`
                  : `0 24px 62px -12px rgba(0,0,0,0.14), 0 0 18px -6px ${activePalette.primary}1a, inset 0 1px 1px rgba(255, 255, 255, 0.65)`,
              }}
            >
        {/* Realtime Displaced Liquid Caustics Flow */}
        <div className="workspace-liquid-flow" aria-hidden="true" />
        {/* Pure GPU Liquid Glass Ambient Refraction Orb */}
        <div ref={studioOrbRef} className="workspace-studio-orb" aria-hidden="true" />
        {/* Liquid Glass Chromatic Specular Layer */}
        <div className="liquidglass pointer-events-none z-0" aria-hidden="true" />

        <div className="max-w-[1720px] mx-auto px-3 md:px-8 py-2.5 md:py-4 space-y-2 md:space-y-4 relative z-20 isolate max-h-[78dvh] overflow-y-auto md:max-h-none md:overflow-visible">
          {/* Bar Header */}
          <div className="flex flex-nowrap md:flex-wrap items-center justify-between gap-2 relative z-20">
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
                </div>
                <p className={`hidden md:block text-xs relative z-20 font-medium ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                  Select a workspace context. Each workspace stores its own independent sources, Aether-Note canvas, and AI chat.
                </p>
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
                className="px-2.5 py-1 md:px-3 md:py-1.5 rounded-lg md:rounded-xl border text-[11px] md:text-xs font-semibold flex items-center gap-1 md:gap-1.5 transition hover:scale-105 active:scale-95 shadow-sm cursor-pointer relative z-20"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                <span className="md:hidden">New</span>
                <span className="hidden md:inline">New Workspace</span>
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

          {/* Workspace Cards Carousel / Grid with Drag-and-Drop Reorder, Smooth Horizontal Scroll & Removal Animation */}
          <div
            ref={carouselRef}
            data-lenis-prevent
            data-lenis-prevent-wheel
            className="pt-1 pb-2 px-1 md:pt-14 md:pb-16 md:px-12 overflow-x-auto no-scrollbar [scroll-behavior:auto] [overflow-anchor:none] overscroll-x-contain"
          >
            {openWorkspaces.length > 0 && (
              <Reorder.Group
                axis="x"
                values={openWorkspaces}
                onReorder={(newOrder) => onReorderWorkspaces?.(newOrder)}
                layoutScroll
                className="flex items-stretch gap-3 md:gap-6 w-max min-w-full"
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  {openWorkspaces.map((ws, wsIdx) => {
                    const isActive = ws.id === activeWorkspaceId;
                    const isHovered = ws.id === hoveredWorkspaceId;
                    const isDragged = draggedWorkspaceId === ws.id;

                    return (
                      <Reorder.Item
                        key={ws.id}
                        value={ws}
                        layout="position"
                        initial={{ opacity: 0, scale: 0.9, y: -12 }}
                        animate={{
                          opacity: 1,
                          scale: isDragged ? 1.03 : 1,
                          y: 0,
                          transition: {
                            type: 'spring',
                            stiffness: 420,
                            damping: 30,
                            mass: 0.65,
                          },
                        }}
                        exit={{
                          opacity: 0,
                          scale: 0.78,
                          y: -28,
                          filter: 'blur(6px)',
                          transition: { duration: 0.24, ease: [0.16, 1, 0.3, 1] },
                        }}
                        whileHover={{
                          y: -6,
                          scale: 1.02,
                        }}
                        whileDrag={{
                          scale: 1.04,
                          y: -8,
                          zIndex: 60,
                        }}
                        onDragStart={() => {
                          justDraggedRef.current = true;
                          setDraggedWorkspaceId(ws.id);
                        }}
                        onDragEnd={() => {
                          setDraggedWorkspaceId(null);
                          setTimeout(() => {
                            justDraggedRef.current = false;
                          }, 80);
                        }}
                        style={{ willChange: 'transform, opacity' }}
                        className={`relative group shrink-0 select-none ${
                          isDragged ? 'cursor-grabbing z-50' : 'cursor-grab active:cursor-grabbing'
                        }`}
                        onClick={() => {
                          if (justDraggedRef.current || !isOpen) return;
                          onSelectWorkspace(ws.id);
                        }}
                        onMouseEnter={() => {
                          if (isOpen && !draggedWorkspaceId) setHoveredWorkspaceId(ws.id);
                        }}
                        onMouseLeave={() => setHoveredWorkspaceId(null)}
                      >
                        <div
                          onPointerLeave={() => {
                            setHoveredWorkspaceId(null);
                          }}
                          data-active-workspace={isActive ? 'true' : undefined}
                          style={
                            {
                              borderColor: isActive
                                ? activePalette.primary
                                : isHovered
                                ? `${activePalette.primary}95`
                                : darkMode
                                ? `${activePalette.primary}45`
                                : `${activePalette.primary}50`,
                              '--ws-card-shadow': isActive
                                ? `inset 0 1.5px 2px rgba(255, 255, 255, ${darkMode ? 0.38 : 0.90}), 0 14px 40px -8px rgba(0, 0, 0, ${darkMode ? 0.48 : 0.16}), 0 0 28px -2px ${activePalette.primary}52`
                                : undefined,
                              '--ws-card-hover-shadow': `inset 0 1.5px 2px rgba(255, 255, 255, ${darkMode ? 0.44 : 0.94}), 0 14px 38px -6px rgba(0, 0, 0, ${darkMode ? 0.45 : 0.18}), 0 0 26px -2px ${activePalette.primary}44`,
                              '--sheen-delay': `${Math.min(wsIdx * 65 + 70, 420)}ms`,
                            } as React.CSSProperties
                          }
                          className={`w-[220px] sm:w-[250px] md:w-84 md:max-w-none h-full rounded-2xl md:rounded-3xl p-3 md:p-5 border transition-[border-color,background-color] duration-300 flex flex-col justify-between relative overflow-hidden liquid-glass liquid-glass-tile workspace-studio-card ${
                            isActive ? 'shadow-2xl' : 'shadow-sm'
                          }`}
                        >
                          {/* Liquid Glass Specular Bevel & Crystalline Grain Layer */}
                          <div className="liquidglass pointer-events-none" aria-hidden="true" />
                          {/* Realtime Displaced Liquid Caustics Layer */}
                          <div className="workspace-liquid-flow" aria-hidden="true" />
                          {/* Pure GPU Caustic Specular Sweep Ribbon */}
                          <div className="workspace-card-sheen" aria-hidden="true" />

                  <div className="space-y-1.5 md:space-y-2 relative z-20 isolate">
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1 md:gap-1.5 text-[10px] md:text-[11px] font-mono text-slate-400 relative z-20 min-w-0">
                            <GripHorizontal className="w-3 h-3 md:w-3.5 md:h-3.5 opacity-45 group-hover:opacity-90 transition-opacity shrink-0" />
                            <Folder className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[74px] md:max-w-[100px]">{ws.folder || 'Assorted Workspaces'}</span>
                          </div>

                          {/* Actions: Edit pencil, Close tab, and Active Badge */}
                          <div
                            className="flex items-center gap-0.5 md:gap-1 relative z-20 shrink-0"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleStartEdit(ws)}
                              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                              title="Edit workspace name & description"
                            >
                              <Pencil className="w-3 h-3 md:w-3.5 md:h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={(e) => handleCloseCard(e, ws.id)}
                              className="p-1 rounded-md text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 transition cursor-pointer"
                              title="Remove workspace from studio (saved in My Library)"
                            >
                              <X className="w-3 h-3 md:w-3.5 md:h-3.5" />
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
                            <span className="hidden md:inline">Active</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <h3
                      className={`text-xs md:text-sm font-bold truncate transition relative z-20 ${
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
                      className={`hidden md:block text-xs line-clamp-2 leading-relaxed relative z-20 ${
                        darkMode ? 'text-slate-400' : 'text-slate-600'
                      }`}
                    >
                      {ws.description || 'Dedicated workspace with independent sources, Aether-Note canvas, and AI chats.'}
                    </p>
                  </div>

                  {/* Synchronized Components Metrics */}
                  <div
                    className={`mt-2.5 pt-2 md:mt-4 md:pt-3 border-t flex items-center justify-between text-[10px] md:text-[11px] font-medium relative z-20 isolate ${
                      darkMode ? 'border-white/10 text-slate-400' : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-2 md:gap-3 relative z-20">
                      {ws.mode !== 'onenote-only' ? (
                        <span className="flex items-center gap-1" title="Exclusive sources in Aether-Notebook">
                          <BookOpen className="w-3 h-3" style={{ color: activePalette.primary }} />
                          <span>{ws.sources?.length || 0}</span>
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
                      {ws.mode !== 'onenote-only' && (
                        <span className="flex items-center gap-1" title="Exclusive Gemini conversations">
                          <Bot className="w-3 h-3 text-emerald-400" />
                          <span>{ws.conversations?.length || 0}</span>
                        </span>
                      )}
                    </div>

                    <span className="text-[10px] text-slate-400 group-hover:translate-x-0.5 transition-transform flex items-center gap-0.5 md:gap-1 relative z-20">
                      <span>Open</span>
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              </Reorder.Item>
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

              {/* Zoomed-Out Glimpse Preview Drawer matching Workspace Studio Style (slides in smoothly) */}
              <AnimatePresence initial={false}>
                {hoveredWorkspace && (
                  <motion.div
                    key="workspace-glimpse-drawer"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{
                      height: { duration: 0.24, ease: [0.16, 1, 0.3, 1] },
                      opacity: { duration: 0.18, ease: 'easeOut' },
                    }}
                    style={{ willChange: 'height, opacity' }}
                    className="overflow-hidden hidden md:block"
                  >
                    <motion.div
                      initial={{ y: -16, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: -16, opacity: 0 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      style={{ willChange: 'transform, opacity' }}
                    >
                      <div
                        className={`py-3.5 relative liquid-glass liquid-glass-tile no-lift workspace-studio-panel border-t ${
                          darkMode
                            ? 'text-slate-100'
                            : 'text-slate-900'
                        }`}
                        style={{
                          borderColor: `${activePalette.primary}50`,
                          boxShadow: darkMode
                            ? `inset 0 1px 0 ${activePalette.primary}38, 0 0 28px -4px ${activePalette.primary}30`
                            : `inset 0 1px 0 ${activePalette.primary}28, 0 0 20px -4px ${activePalette.primary}20`,
                        }}
                      >
                        {/* Liquid Glass Chromatic Specular Layer matching Workspace Studio */}
                        <div className="liquidglass pointer-events-none z-0" aria-hidden="true" />
                        <div className="workspace-liquid-flow" aria-hidden="true" />

                        <motion.div
                          key={hoveredWorkspace.id}
                          initial={{ y: 8, opacity: 0 }}
                          animate={{ y: 0, opacity: 1 }}
                          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                          className="max-w-[1720px] mx-auto px-4 sm:px-8 flex flex-col md:flex-row items-center justify-between gap-4 relative z-20 isolate"
                        >
                          <div className="flex items-center gap-3 min-w-0 relative z-20 isolate">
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
                              {hoveredWorkspace.name}
                            </span>
                            <span className={`text-xs hidden sm:inline relative z-20 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                              ·
                            </span>
                            <span className={`text-xs hidden sm:inline relative z-20 font-medium ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                              {hoveredWorkspace.mode === 'onenote-only'
                                ? `${hoveredWorkspace.notebooks?.length || 0} Aether-Note Books · ${hoveredWorkspace.notebooks?.[0]?.sections?.length || 0} Sections`
                                : `${hoveredWorkspace.sources?.length || 0} Sources · ${hoveredWorkspace.notebooks?.length || 0} Aether-Note Books · ${hoveredWorkspace.conversations?.length || 0} Gemini Dialogs`}
                            </span>
                          </div>

                          {/* Miniature Layout Representation */}
                          <div className="flex items-center gap-2 relative z-20 isolate">
                            {hoveredWorkspace.mode !== 'onenote-only' && (
                              <div
                                className={`px-3 py-1 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 relative z-20 shadow-xs ${
                                  darkMode ? 'bg-slate-900/80 text-slate-200' : 'bg-white/90 text-slate-800'
                                }`}
                                style={{ borderColor: `${activePalette.primary}35` }}
                              >
                                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: activePalette.primary }} />
                                <span className="truncate max-w-[180px]">
                                  Aether-Notebook: {hoveredWorkspace.sources?.[0]?.title?.slice(0, 22) || 'No sources added'}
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
                                Aether-Note: {hoveredWorkspace.notebooks?.[0]?.title?.slice(0, 22) || 'No notebooks added'}
                              </span>
                            </div>
                          </div>
                        </motion.div>
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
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
