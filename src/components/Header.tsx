import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  LayoutDashboard,
  Library,
  BarChart3,
  Settings,
  Layers,
  ArrowLeft,
  ChevronDown,
  Bot,
  BookOpen,
  FileText,
  AppWindow,
  Check,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ActiveTab, ColorPalette } from '../types';

export type StudioSurface = 'gemini' | 'notebooklm' | 'onenote';

interface HeaderProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenCreate: () => void;
  onOpenNotebookLM: () => void;
  darkMode: boolean;
  activePalette: ColorPalette;
  isWorkspaceSelectorOpen?: boolean;
  isAuthenticated?: boolean;
  autoHideOnTopEdge?: boolean;
  isStageHidden?: boolean;
  onToggleMobileSettings?: () => void;
  isStudioMode?: boolean;
  workspaceMode?: 'full' | 'onenote-only';
  activeStudioSurface?: StudioSurface;
  onSelectStudioSurface?: (surface: StudioSurface) => void;
}

export const Header: React.FC<HeaderProps> = React.memo(({
  activeTab,
  onSelectTab,
  onOpenCreate,
  onOpenNotebookLM,
  darkMode,
  activePalette,
  isWorkspaceSelectorOpen = false,
  isAuthenticated = true,
  autoHideOnTopEdge = false,
  isStageHidden = false,
  onToggleMobileSettings,
  isStudioMode = false,
  workspaceMode = 'full',
  activeStudioSurface = 'notebooklm',
  onSelectStudioSurface,
}) => {
  const isInitialMount = useRef(true);
  const [spinCount, setSpinCount] = useState(0);
  const [isEdgeRevealed, setIsEdgeRevealed] = useState(false);
  const [isNavHovered, setIsNavHovered] = useState(false);
  const [isPoppingOut, setIsPoppingOut] = useState(false);
  const [showLegacyBar, setShowLegacyBar] = useState(false);
  const [isStudiosMenuOpen, setIsStudiosMenuOpen] = useState(false);
  const [studiosMenuPos, setStudiosMenuPos] = useState<{ top: number; left: number } | null>(null);
  const navHoveredRef = useRef(false);
  const studiosOpenRef = useRef(false);
  const navRef = useRef<HTMLElement | null>(null);
  const studiosBtnRef = useRef<HTMLButtonElement | null>(null);
  const studiosMenuRef = useRef<HTMLDivElement | null>(null);
  const prevHiddenRef = useRef(false);
  const prevStudioModeRef = useRef(false);
  const popOutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  studiosOpenRef.current = isStudiosMenuOpen;

  // Reset to compact Studio Header whenever entering a Studio workspace context
  useEffect(() => {
    if (isStudioMode && !prevStudioModeRef.current) {
      setShowLegacyBar(false);
      setIsStudiosMenuOpen(false);
    } else if (!isStudioMode && prevStudioModeRef.current) {
      setShowLegacyBar(false);
      setIsStudiosMenuOpen(false);
    }
    prevStudioModeRef.current = isStudioMode;
  }, [isStudioMode]);

  const updateStudiosMenuPos = useCallback(() => {
    const btn = studiosBtnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 248;
    const centeredLeft = rect.left + rect.width / 2 - menuWidth / 2;
    const clampedLeft = Math.max(12, Math.min(centeredLeft, window.innerWidth - menuWidth - 12));
    setStudiosMenuPos({
      top: Math.round(rect.bottom + 12),
      left: Math.round(clampedLeft),
    });
  }, []);

  useEffect(() => {
    if (!isStudiosMenuOpen) return;
    updateStudiosMenuPos();

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !studiosBtnRef.current?.contains(target) &&
        !studiosMenuRef.current?.contains(target)
      ) {
        setIsStudiosMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsStudiosMenuOpen(false);
    };
    window.addEventListener('resize', updateStudiosMenuPos, { passive: true });
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('resize', updateStudiosMenuPos);
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isStudiosMenuOpen, updateStudiosMenuPos]);

  // Trigger blur spinning animation on '+' icon when theme palette changes via lander/home interactions
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    setSpinCount((prev) => prev + 1);
  }, [activePalette.id]);

  // Auto-hide header above viewport and slide down whenever cursor approaches the top edge
  useEffect(() => {
    if (!autoHideOnTopEdge) {
      setIsEdgeRevealed(false);
      setIsNavHovered(false);
      navHoveredRef.current = false;
      return;
    }

    const handlePointerMove = (e: PointerEvent) => {
      if (e.clientY <= 26) {
        setIsEdgeRevealed(true);
      } else if (e.clientY > 108 && !navHoveredRef.current && !studiosOpenRef.current) {
        setIsEdgeRevealed(false);
      }
    };

    const handlePointerLeaveWindow = () => {
      if (!navHoveredRef.current && !studiosOpenRef.current) {
        setIsEdgeRevealed(false);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeaveWindow);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeaveWindow);
    };
  }, [autoHideOnTopEdge]);

  useEffect(() => {
    if (isWorkspaceSelectorOpen) {
      setIsEdgeRevealed(false);
      setIsNavHovered(false);
      setIsStudiosMenuOpen(false);
      navHoveredRef.current = false;
    }
  }, [isWorkspaceSelectorOpen]);

  const getTabStyle = (tab: ActiveTab) => {
    if (activeTab === tab) {
      return {
        backgroundColor: `${activePalette.primary}25`,
        borderColor: `${activePalette.primary}60`,
        color: darkMode ? '#ffffff' : activePalette.primary,
        boxShadow: `0 2px 10px ${activePalette.primary}20`,
      };
    }
    return {};
  };

  const isHeaderHidden =
    isWorkspaceSelectorOpen ||
    (autoHideOnTopEdge && !isEdgeRevealed && !isNavHovered && !isStudiosMenuOpen);

  // Clear stale spotlight coordinates when hidden and suppress phantom mid-flight hover glow while popping out
  useEffect(() => {
    if (popOutTimerRef.current) {
      clearTimeout(popOutTimerRef.current);
      popOutTimerRef.current = null;
    }

    if (isHeaderHidden) {
      setIsPoppingOut(false);
      setIsStudiosMenuOpen(false);
      if (navRef.current) {
        navRef.current.style.setProperty('--pointer-x', '-999px');
        navRef.current.style.setProperty('--pointer-y', '-999px');
      }
    } else if (prevHiddenRef.current) {
      setIsPoppingOut(true);
      if (navRef.current) {
        navRef.current.style.setProperty('--pointer-x', '-999px');
        navRef.current.style.setProperty('--pointer-y', '-999px');
      }
      popOutTimerRef.current = setTimeout(() => {
        setIsPoppingOut(false);
        popOutTimerRef.current = null;
      }, 340);
    }

    prevHiddenRef.current = isHeaderHidden;
    return () => {
      if (popOutTimerRef.current) {
        clearTimeout(popOutTimerRef.current);
        popOutTimerRef.current = null;
      }
    };
  }, [isHeaderHidden]);

  const accessibleStudios: Array<{
    id: StudioSurface;
    label: string;
    subtitle: string;
    Icon: React.FC<{ className?: string; style?: React.CSSProperties }>;
  }> =
    workspaceMode === 'onenote-only'
      ? [
          {
            id: 'onenote',
            label: 'Aether-Note',
            subtitle: 'Single Note Book Canvas',
            Icon: FileText,
          },
        ]
      : [
          {
            id: 'gemini',
            label: 'Gemini Workspace',
            subtitle: 'AI Chat & Reasoning Studio',
            Icon: Bot,
          },
          {
            id: 'notebooklm',
            label: 'Aether-Notebook',
            subtitle: 'Grounded Sources & Synthesis',
            Icon: BookOpen,
          },
          {
            id: 'onenote',
            label: 'Aether-Note',
            subtitle: 'Rich Blocks & Notes Canvas',
            Icon: FileText,
          },
        ];

  const isCompactStudioHeader = isStudioMode && !showLegacyBar;

  if (!isAuthenticated) return null;

  return (
    <>

      {/* ================= ANDROID / MOBILE CHROME (< 768px ONLY) ================= */}
      {/* Portaled directly to document.body so parent transforms (.hyprland-slide) never break position: fixed */}
      {typeof document !== 'undefined' &&
        !isWorkspaceSelectorOpen &&
        !isStageHidden &&
        createPortal(
          <>
            {/* Floating Settings Button (replaces mobile top header; click again to return to previous view) */}
            <button
              type="button"
              onClick={() => (onToggleMobileSettings ? onToggleMobileSettings() : onSelectTab('settings'))}
              style={
                activeTab === 'settings'
                  ? {
                      backgroundColor: `${activePalette.primary}30`,
                      borderColor: `${activePalette.primary}80`,
                      color: darkMode ? '#ffffff' : activePalette.primary,
                      boxShadow: `0 8px 24px -4px ${activePalette.primary}55`,
                    }
                  : {
                      borderColor: darkMode ? 'rgba(255,255,255,0.18)' : 'rgba(148,163,184,0.4)',
                    }
              }
              className={`md:hidden fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] right-3 z-40 w-11 h-11 rounded-2xl border backdrop-blur-2xl shadow-xl flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                activeTab === 'settings'
                  ? 'font-bold'
                  : darkMode
                  ? 'bg-slate-950/88 text-slate-100 shadow-black/50'
                  : 'bg-white/92 text-slate-700 shadow-slate-400/25'
              }`}
              aria-label={activeTab === 'settings' ? 'Return to previous view' : 'Settings'}
              title={activeTab === 'settings' ? 'Return to previous view' : 'Settings'}
            >
              <Settings
                className="w-5 h-5"
                style={activeTab === 'settings' ? { color: activePalette.primary } : undefined}
              />
            </button>

            {/* Sticky Bottom Navigation Dock (hidden on mobile when Settings view is active) */}
            {activeTab !== 'settings' && (
            <nav
              aria-label="Mobile Bottom Navigation"
              className={`md:hidden fixed bottom-0 inset-x-0 z-40 pb-[env(safe-area-inset-bottom,0px)] border-t backdrop-blur-2xl shadow-2xl transition-colors duration-300 ${
                darkMode
                  ? 'bg-slate-950/92 border-white/10 text-slate-300 shadow-black/60'
                  : 'bg-white/92 border-slate-200/90 text-slate-600 shadow-slate-400/25'
              }`}
            >
              <div className="h-16 px-1.5 grid grid-cols-5 items-center max-w-lg mx-auto">
                {/* 1. Home / Dashboard */}
                <button
                  type="button"
                  onClick={() => onSelectTab('dashboard')}
                  className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl active:scale-95 transition-transform"
                  style={
                    activeTab === 'dashboard'
                      ? { color: darkMode ? '#ffffff' : activePalette.primary }
                      : undefined
                  }
                >
                  <div
                    className="px-3 py-1 rounded-full transition-colors"
                    style={
                      activeTab === 'dashboard'
                        ? { backgroundColor: `${activePalette.primary}25` }
                        : undefined
                    }
                  >
                    <LayoutDashboard
                      className="w-4 h-4"
                      style={activeTab === 'dashboard' ? { color: activePalette.primary } : undefined}
                    />
                  </div>
                  <span className={`text-[10px] leading-none ${activeTab === 'dashboard' ? 'font-bold' : 'font-medium'}`}>
                    Home
                  </span>
                </button>

                {/* 2. Library */}
                <button
                  type="button"
                  onClick={() => onSelectTab('library')}
                  className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl active:scale-95 transition-transform"
                  style={
                    activeTab === 'library'
                      ? { color: darkMode ? '#ffffff' : activePalette.primary }
                      : undefined
                  }
                >
                  <div
                    className="px-3 py-1 rounded-full transition-colors"
                    style={
                      activeTab === 'library'
                        ? { backgroundColor: `${activePalette.primary}25` }
                        : undefined
                    }
                  >
                    <Library
                      className="w-4 h-4"
                      style={activeTab === 'library' ? { color: activePalette.primary } : undefined}
                    />
                  </div>
                  <span className={`text-[10px] leading-none ${activeTab === 'library' ? 'font-bold' : 'font-medium'}`}>
                    Library
                  </span>
                </button>

                {/* 3. Center '+' Creation FAB */}
                <div className="flex items-center justify-center">
                  <button
                    type="button"
                    onClick={onOpenCreate}
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      boxShadow: `0 6px 18px -2px ${activePalette.primary}60`,
                    }}
                    className={`w-12 h-11 rounded-2xl text-slate-950 flex items-center justify-center border-2 active:scale-92 transition-transform ${
                      darkMode ? 'border-slate-950' : 'border-white'
                    }`}
                    aria-label="Create New Item"
                    title="Create New"
                  >
                    <Plus className="w-6 h-6 stroke-[3] text-slate-950" />
                  </button>
                </div>

                {/* 4. Workspaces (opens Workspaces selector) */}
                <button
                  type="button"
                  onClick={onOpenNotebookLM}
                  className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl active:scale-95 transition-transform"
                  style={
                    isWorkspaceSelectorOpen || activeTab === 'notebooklm'
                      ? { color: darkMode ? '#ffffff' : activePalette.primary }
                      : undefined
                  }
                >
                  <div
                    className="px-3 py-1 rounded-full transition-colors"
                    style={
                      isWorkspaceSelectorOpen || activeTab === 'notebooklm'
                        ? { backgroundColor: `${activePalette.primary}25` }
                        : undefined
                    }
                  >
                    <Layers
                      className="w-4 h-4"
                      style={
                        isWorkspaceSelectorOpen || activeTab === 'notebooklm'
                          ? { color: activePalette.primary }
                          : undefined
                      }
                    />
                  </div>
                  <span
                    className={`text-[10px] leading-none ${
                      isWorkspaceSelectorOpen || activeTab === 'notebooklm' ? 'font-bold' : 'font-medium'
                    }`}
                  >
                    Workspace
                  </span>
                </button>

                {/* 5. Analytics */}
                <button
                  type="button"
                  onClick={() => onSelectTab('analytics')}
                  className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl active:scale-95 transition-transform"
                  style={
                    activeTab === 'analytics'
                      ? { color: darkMode ? '#ffffff' : activePalette.primary }
                      : undefined
                  }
                >
                  <div
                    className="px-3 py-1 rounded-full transition-colors"
                    style={
                      activeTab === 'analytics'
                        ? { backgroundColor: `${activePalette.primary}25` }
                        : undefined
                    }
                  >
                    <BarChart3
                      className="w-4 h-4"
                      style={activeTab === 'analytics' ? { color: activePalette.primary } : undefined}
                    />
                  </div>
                  <span className={`text-[10px] leading-none ${activeTab === 'analytics' ? 'font-bold' : 'font-medium'}`}>
                    Stats
                  </span>
                </button>
              </div>
            </nav>
            )}
          </>,
          document.body
        )}

      {/* ================= DESKTOP FLOATING PILL HEADER (>= 768px) ================= */}
      {/* Portaled directly to document.body so parent transforms/fullscreen overlays (OneNote, Gemini, NotebookLM) never hide or trap it */}
      {typeof document !== 'undefined' &&
        createPortal(
          <>
            {autoHideOnTopEdge && !isWorkspaceSelectorOpen && (
              <div
                onPointerEnter={() => setIsEdgeRevealed(true)}
                className="hidden md:flex fixed top-0 inset-x-0 h-5 z-[355] justify-center items-start pt-1.5 pointer-events-auto"
                aria-hidden="true"
              >
                {isHeaderHidden && (
                  <div
                    className={`w-14 h-1 rounded-full transition-all duration-200 opacity-55 hover:opacity-100 hover:w-20 ${
                      darkMode ? 'bg-white/40 shadow-[0_0_8px_rgba(255,255,255,0.25)]' : 'bg-slate-900/25'
                    }`}
                  />
                )}
              </div>
            )}

            {/* Animate pure Y translation (no opacity/scale reduction) so frosted backdrop-filter stays live on every frame */}
            <motion.header
              initial={{ y: isHeaderHidden ? -96 : 0 }}
              animate={{
                y: isHeaderHidden ? -96 : 0,
              }}
              onAnimationComplete={() => {
                if (!isHeaderHidden && isPoppingOut) {
                  setIsPoppingOut(false);
                }
              }}
              transition={{
                type: 'spring',
                stiffness: 380,
                damping: 32,
                mass: 0.65,
              }}
              className="fixed top-4 inset-x-0 z-[350] hidden md:flex justify-center items-center pointer-events-none px-4"
            >
              {/* Floating Pill Container with Frosted Liquid Glass - seamless smooth edges with zero gap */}
              <nav
                ref={navRef}
                aria-label="Main Navigation"
                onFocusCapture={() => {
                  navHoveredRef.current = true;
                  setIsNavHovered(true);
                  if (autoHideOnTopEdge) setIsEdgeRevealed(true);
                }}
                onBlurCapture={(e) => {
                  if (
                    !e.currentTarget.contains(e.relatedTarget as Node | null) &&
                    !studiosMenuRef.current?.contains(e.relatedTarget as Node | null)
                  ) {
                    navHoveredRef.current = false;
                    setIsNavHovered(false);
                    if (autoHideOnTopEdge && !studiosOpenRef.current) setIsEdgeRevealed(false);
                  }
                }}
                onPointerEnter={() => {
                  navHoveredRef.current = true;
                  setIsNavHovered(true);
                  if (autoHideOnTopEdge) setIsEdgeRevealed(true);
                }}
                onPointerLeave={(e) => {
                  navHoveredRef.current = false;
                  setIsNavHovered(false);
                  if (autoHideOnTopEdge && e.clientY > 108 && !studiosOpenRef.current) {
                    setIsEdgeRevealed(false);
                  }
                }}
                className={`${
                  isHeaderHidden ? 'pointer-events-none' : 'pointer-events-auto'
                } ${
                  isPoppingOut ? 'header-popping-out' : ''
                } rounded-full ${
                  isCompactStudioHeader ? 'px-3.5 py-2 gap-2' : 'px-5 py-2 gap-2 sm:gap-3'
                } flex items-center shadow-2xl transition-[border-color,box-shadow,background-color] duration-200 liquid-glass no-lift overflow-hidden ${
                  darkMode ? 'text-slate-200' : 'text-slate-800'
                }`}
              >
                {isCompactStudioHeader ? (
                  <>
                    {/* Back button: reveals original full legacy header UI */}
                    <button
                      type="button"
                      onClick={() => {
                        setIsStudiosMenuOpen(false);
                        setShowLegacyBar(true);
                      }}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-semibold transition whitespace-nowrap shrink-0 border border-transparent cursor-pointer ${
                        darkMode
                          ? 'text-slate-300 hover:text-white hover:bg-white/10'
                          : 'text-slate-700 hover:text-slate-950 hover:bg-slate-900/5'
                      }`}
                      title="Return to full Aether header bar"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back</span>
                    </button>

                    <div
                      className={`w-px h-4 shrink-0 rounded-full ${
                        darkMode ? 'bg-white/20' : 'bg-slate-900/15'
                      }`}
                      aria-hidden="true"
                    />

                    {/* Workspaces button: opens active Workspaces Selector bar */}
                    <button
                      type="button"
                      onClick={() => {
                        setIsStudiosMenuOpen(false);
                        onOpenNotebookLM();
                      }}
                      className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition whitespace-nowrap shrink-0 border cursor-pointer ${
                        isWorkspaceSelectorOpen
                          ? 'font-bold'
                          : darkMode
                          ? 'border-transparent text-slate-200 hover:text-white hover:bg-white/10'
                          : 'border-transparent text-slate-700 hover:text-slate-950 hover:bg-slate-900/5'
                      }`}
                      style={
                        isWorkspaceSelectorOpen
                          ? {
                              backgroundColor: `${activePalette.primary}25`,
                              borderColor: `${activePalette.primary}60`,
                              color: darkMode ? '#ffffff' : activePalette.primary,
                            }
                          : undefined
                      }
                      title="View & switch active workspaces"
                    >
                      <Layers className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                      <span>Workspaces</span>
                    </button>

                    <div
                      className={`w-px h-4 shrink-0 rounded-full ${
                        darkMode ? 'bg-white/20' : 'bg-slate-900/15'
                      }`}
                      aria-hidden="true"
                    />

                    {/* Open Studios button: opens accessible windows switcher for this workspace */}
                    <button
                      ref={studiosBtnRef}
                      type="button"
                      onClick={() => {
                        setIsStudiosMenuOpen((prev) => {
                          const next = !prev;
                          if (next) requestAnimationFrame(updateStudiosMenuPos);
                          return next;
                        });
                      }}
                      style={
                        isStudiosMenuOpen
                          ? {
                              backgroundColor: `${activePalette.primary}28`,
                              borderColor: `${activePalette.primary}65`,
                              color: darkMode ? '#ffffff' : activePalette.primary,
                              boxShadow: `0 2px 12px ${activePalette.primary}25`,
                            }
                          : {
                              backgroundColor: `${activePalette.primary}16`,
                              borderColor: `${activePalette.primary}40`,
                              color: darkMode ? '#ffffff' : activePalette.primary,
                            }
                      }
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition whitespace-nowrap shrink-0 border cursor-pointer"
                      title="Switch between accessible studio windows in this workspace"
                    >
                      <AppWindow className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                      <span>Open Studios</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 opacity-80 transition-transform duration-200 ${
                          isStudiosMenuOpen ? 'rotate-180' : 'rotate-0'
                        }`}
                      />
                    </button>
                  </>
                ) : (
                  <>
        {/* Brand / Home anchor with clean white A icon */}
        <button
          onClick={() => onSelectTab('lander')}
          className="flex items-center gap-2 px-2 py-1 text-xs font-bold tracking-tight transition shrink-0 group rounded-full hover:bg-white/10"
          title="Return to Lander & Polygon Mesh"
        >
          <div className="w-5 h-5 rounded-full border border-white/30 bg-white/10 flex items-center justify-center shrink-0 shadow-inner group-hover:scale-105 transition-transform">
            <span className="text-[11px] font-black text-white leading-none tracking-normal font-sans">A</span>
          </div>
          <span className="hidden md:inline font-sans text-[11px] uppercase tracking-wider font-extrabold text-white">
            AETHER
          </span>
        </button>

        {/* Small thin line dividing Brand and Navigation links */}
        <div
          className={`w-px h-3.5 shrink-0 rounded-full ${
            darkMode ? 'bg-white/20' : 'bg-slate-900/15'
          }`}
          aria-hidden="true"
        />

        {/* Dashboard Link */}
        <button
          onClick={() => onSelectTab('dashboard')}
          style={getTabStyle('dashboard')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition whitespace-nowrap shrink-0 border border-transparent ${
            activeTab === 'dashboard'
              ? 'font-bold'
              : darkMode
              ? 'text-slate-300 hover:text-white hover:bg-white/5'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <LayoutDashboard className="w-3.5 h-3.5" />
          <span>Dashboard</span>
        </button>

        {/* My Library Link */}
        <button
          onClick={() => onSelectTab('library')}
          style={getTabStyle('library')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition whitespace-nowrap shrink-0 border border-transparent ${
            activeTab === 'library'
              ? 'font-bold'
              : darkMode
              ? 'text-slate-300 hover:text-white hover:bg-white/5'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Library className="w-3.5 h-3.5" />
          <span>My Library</span>
        </button>

        {/* DOMINATING '+' ICON (Gold/Palette and Black with Theme Change Blur Spinning Animation) */}
        <div className="relative px-1 shrink-0 flex items-center justify-center">
          {/* Animated Glow Aura when theme changes */}
          <motion.div
            key={`pulse-${spinCount}`}
            initial={false}
            animate={
              spinCount > 0
                ? {
                    opacity: [0, 0.85, 0],
                    scale: [0.9, 1.4, 1.65],
                  }
                : { opacity: 0 }
            }
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 rounded-2xl pointer-events-none -z-10"
            style={{
              boxShadow: `0 0 24px 6px ${activePalette.primary}88`,
            }}
          />

          <button
            onClick={onOpenCreate}
            style={{
              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
            }}
            className={`group relative flex items-center justify-center w-11 h-11 rounded-2xl text-slate-950 shadow-lg hover:scale-105 active:scale-95 transition-all duration-200 border-2 focus:outline-none ${
              darkMode ? 'border-slate-950 shadow-black/40' : 'border-white shadow-slate-400/40'
            }`}
            title="Create new note, project, notebook, document, or planner"
            aria-label="Create New Item"
          >
            {/* Concentric inner border matching outer 16px curve with 2px inset = 14px radius */}
            <div className="absolute inset-0.5 rounded-[14px] border border-white/40 pointer-events-none" />
            <motion.div
              animate={
                spinCount > 0
                  ? {
                      rotate: spinCount * 360,
                      filter: ['blur(0px)', 'blur(5px)', 'blur(0px)'],
                      scale: [1, 1.22, 1],
                    }
                  : { rotate: 0, filter: 'blur(0px)', scale: 1 }
              }
              whileHover={{ rotate: spinCount * 360 + 90 }}
              transition={{
                rotate: { duration: 0.42, ease: [0.16, 1, 0.3, 1] },
                filter: { duration: 0.42, times: [0, 0.35, 1], ease: 'easeInOut' },
                scale: { duration: 0.42, times: [0, 0.3, 1], ease: [0.16, 1, 0.3, 1] },
              }}
              className="flex items-center justify-center pointer-events-none"
            >
              <Plus className="w-6 h-6 stroke-[3] text-slate-950" />
            </motion.div>
          </button>
        </div>

        {/* Workspace Tab */}
        <button
          onClick={onOpenNotebookLM}
          style={getTabStyle('notebooklm')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition whitespace-nowrap shrink-0 border border-transparent ${
            activeTab === 'notebooklm'
              ? 'font-bold'
              : darkMode
              ? 'text-slate-300 hover:text-white hover:bg-white/5'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
          title="Switch Workspaces & Open Knowledge Studio"
        >
          <Layers className="w-3.5 h-3.5 text-white" />
          <span>Workspace</span>
        </button>

        {/* Analytics Link */}
        <button
          onClick={() => onSelectTab('analytics')}
          style={getTabStyle('analytics')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition whitespace-nowrap shrink-0 border border-transparent ${
            activeTab === 'analytics'
              ? 'font-bold'
              : darkMode
              ? 'text-slate-300 hover:text-white hover:bg-white/5'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>Analytics</span>
        </button>

        {/* Settings Link */}
        <button
          onClick={() => onSelectTab('settings')}
          style={getTabStyle('settings')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition whitespace-nowrap shrink-0 border border-transparent ${
            activeTab === 'settings'
              ? 'font-bold'
              : darkMode
              ? 'text-slate-300 hover:text-white hover:bg-white/5'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Settings</span>
        </button>

        {/* Quick return to compact Studio Bar when inside a workspace */}
        {isStudioMode && (
          <>
            <div
              className={`w-px h-3.5 shrink-0 rounded-full ${
                darkMode ? 'bg-white/20' : 'bg-slate-900/15'
              }`}
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={() => setShowLegacyBar(false)}
              style={{
                backgroundColor: `${activePalette.primary}20`,
                borderColor: `${activePalette.primary}50`,
                color: darkMode ? '#ffffff' : activePalette.primary,
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition whitespace-nowrap shrink-0 border cursor-pointer"
              title="Return to Studio Switcher header"
            >
              <AppWindow className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
              <span>Studios</span>
            </button>
          </>
        )}
                  </>
                )}
              </nav>
            </motion.header>

            {/* Portaled Open Studios Dropdown Menu */}
            <AnimatePresence>
              {isCompactStudioHeader && isStudiosMenuOpen && studiosMenuPos && !isHeaderHidden && (
                <motion.div
                  ref={studiosMenuRef}
                  initial={{ opacity: 0, y: -8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.96 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  onPointerEnter={() => {
                    navHoveredRef.current = true;
                    setIsNavHovered(true);
                  }}
                  onPointerLeave={(e) => {
                    navHoveredRef.current = false;
                    setIsNavHovered(false);
                    if (autoHideOnTopEdge && e.clientY > 108 && !studiosOpenRef.current) {
                      setIsEdgeRevealed(false);
                    }
                  }}
                  style={{
                    position: 'fixed',
                    top: `${studiosMenuPos.top}px`,
                    left: `${studiosMenuPos.left}px`,
                    width: '248px',
                    zIndex: 365,
                    borderColor: `${activePalette.primary}45`,
                    boxShadow: darkMode
                      ? `0 20px 48px -10px rgba(0,0,0,0.85), 0 0 24px -6px ${activePalette.primary}35`
                      : `0 20px 48px -10px rgba(15,23,42,0.18), 0 0 18px -6px ${activePalette.primary}25`,
                  }}
                  className={`hidden md:block rounded-2xl border p-2 backdrop-blur-xl ${
                    darkMode
                      ? 'bg-slate-950/94 text-slate-100'
                      : 'bg-white/96 text-slate-900'
                  }`}
                >
                  <div
                    className={`px-2.5 py-1.5 mb-1 border-b flex items-center justify-between text-[10px] font-mono uppercase tracking-wider ${
                      darkMode ? 'border-white/10 text-slate-400' : 'border-slate-200 text-slate-500'
                    }`}
                  >
                    <span>Accessible Studios</span>
                    <span style={{ color: activePalette.primary }} className="font-bold">
                      {accessibleStudios.length} {accessibleStudios.length === 1 ? 'Window' : 'Windows'}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {accessibleStudios.map(({ id, label, subtitle, Icon }) => {
                      const isActive = activeStudioSurface === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setIsStudiosMenuOpen(false);
                            onSelectStudioSurface?.(id);
                          }}
                          style={
                            isActive
                              ? {
                                  backgroundColor: `${activePalette.primary}22`,
                                  borderColor: `${activePalette.primary}55`,
                                }
                              : undefined
                          }
                          className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                            isActive
                              ? darkMode
                                ? 'text-white font-semibold'
                                : 'text-slate-950 font-semibold'
                              : darkMode
                              ? 'border-transparent text-slate-300 hover:bg-white/8 hover:text-white'
                              : 'border-transparent text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border"
                              style={{
                                backgroundColor: isActive
                                  ? `${activePalette.primary}30`
                                  : darkMode
                                  ? 'rgba(255,255,255,0.06)'
                                  : 'rgba(15,23,42,0.05)',
                                borderColor: isActive
                                  ? `${activePalette.primary}60`
                                  : darkMode
                                  ? 'rgba(255,255,255,0.1)'
                                  : 'rgba(15,23,42,0.08)',
                                color: isActive ? activePalette.primary : undefined,
                              }}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{label}</div>
                              <div
                                className={`text-[10px] truncate ${
                                  darkMode ? 'text-slate-400' : 'text-slate-500'
                                }`}
                              >
                                {subtitle}
                              </div>
                            </div>
                          </div>
                          {isActive && (
                            <Check
                              className="w-4 h-4 shrink-0"
                              style={{ color: activePalette.primary }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </>,
          document.body
        )}
    </>
  );
});
