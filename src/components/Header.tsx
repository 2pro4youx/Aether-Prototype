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
  ChevronsDown,
  Bot,
  BookOpen,
  FileText,
  AppWindow,
} from 'lucide-react';
import { motion } from 'motion/react';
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
  const [isDraggingExit, setIsDraggingExit] = useState(false);
  const [isDragExitReady, setIsDragExitReady] = useState(false);
  const [showDragHintNudge, setShowDragHintNudge] = useState(false);
  const navHoveredRef = useRef(false);
  const draggingExitRef = useRef(false);
  const suppressNextClickRef = useRef(false);
  const navRef = useRef<HTMLElement | null>(null);
  const dragContainerRef = useRef<HTMLDivElement | null>(null);
  const dragProgressRef = useRef<HTMLDivElement | null>(null);
  const prevHiddenRef = useRef(false);
  const prevStudioModeRef = useRef(false);
  const popOutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const DRAG_EXIT_THRESHOLD = 48;

  // Reset to Workspace Header whenever entering or leaving a Studio workspace context
  useEffect(() => {
    if (isStudioMode && !prevStudioModeRef.current) {
      setShowLegacyBar(false);
      setShowDragHintNudge(false);
    } else if (!isStudioMode && prevStudioModeRef.current) {
      setShowLegacyBar(false);
      setShowDragHintNudge(false);
    }
    prevStudioModeRef.current = isStudioMode;
  }, [isStudioMode]);

  useEffect(() => {
    return () => {
      if (dragHintTimerRef.current) clearTimeout(dragHintTimerRef.current);
    };
  }, []);

  const triggerDragHintNudge = useCallback(() => {
    setShowDragHintNudge(true);
    if (dragHintTimerRef.current) clearTimeout(dragHintTimerRef.current);
    const el = dragContainerRef.current;
    if (el) {
      el.style.transition = 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'translate3d(0, 18px, 0)';
      window.setTimeout(() => {
        if (!draggingExitRef.current && dragContainerRef.current) {
          dragContainerRef.current.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
          dragContainerRef.current.style.transform = 'translate3d(0, 0px, 0)';
        }
      }, 170);
    }
    dragHintTimerRef.current = setTimeout(() => {
      setShowDragHintNudge(false);
      dragHintTimerRef.current = null;
    }, 2200);
  }, []);

  const startHeaderExitDrag = useCallback(
    (e: React.PointerEvent, fromTopHandle: boolean) => {
      if (e.button !== 0) return;
      if (fromTopHandle) {
        e.preventDefault();
      }
      const startY = e.clientY;
      const startX = e.clientX;
      let dragActivated = fromTopHandle;
      let lastDampenedY = 0;
      let readyState = false;

      const applyVisualOffset = (rawDy: number) => {
        const clampedPositive = Math.max(0, rawDy);
        // Rubber-band damping past threshold so pull feels tactile and responsive
        const dampened =
          clampedPositive <= DRAG_EXIT_THRESHOLD
            ? clampedPositive
            : DRAG_EXIT_THRESHOLD + (clampedPositive - DRAG_EXIT_THRESHOLD) * 0.35;
        lastDampenedY = Math.min(82, dampened);

        if (dragContainerRef.current) {
          dragContainerRef.current.style.transition = 'none';
          dragContainerRef.current.style.transform = `translate3d(0, ${lastDampenedY.toFixed(1)}px, 0)`;
        }
        if (dragProgressRef.current) {
          const progress = Math.min(1, clampedPositive / DRAG_EXIT_THRESHOLD);
          dragProgressRef.current.style.transform = `scaleX(${progress.toFixed(3)})`;
        }

        const nowReady = clampedPositive >= DRAG_EXIT_THRESHOLD;
        if (nowReady !== readyState) {
          readyState = nowReady;
          setIsDragExitReady(nowReady);
        }
      };

      if (fromTopHandle) {
        draggingExitRef.current = true;
        setIsDraggingExit(true);
        setShowDragHintNudge(false);
      }

      const handlePointerMove = (moveEvent: PointerEvent) => {
        const dy = moveEvent.clientY - startY;
        const dx = Math.abs(moveEvent.clientX - startX);

        if (!dragActivated) {
          if (dy > 8 && dy > dx * 1.15) {
            dragActivated = true;
            draggingExitRef.current = true;
            suppressNextClickRef.current = true;
            setIsDraggingExit(true);
            setShowDragHintNudge(false);
          } else {
            return;
          }
        }

        applyVisualOffset(dy);
      };

      const cleanupAndFinish = (endEvent?: PointerEvent) => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerCancel);

        const finalDy = endEvent ? endEvent.clientY - startY : 0;
        const didExit = dragActivated && finalDy >= DRAG_EXIT_THRESHOLD;

        draggingExitRef.current = false;
        setIsDraggingExit(false);
        setIsDragExitReady(false);

        if (dragProgressRef.current) {
          dragProgressRef.current.style.transform = 'scaleX(0)';
        }

        if (dragContainerRef.current) {
          dragContainerRef.current.style.transition = 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)';
          dragContainerRef.current.style.transform = 'translate3d(0, 0px, 0)';
        }

        if (didExit) {
          suppressNextClickRef.current = true;
          setIsEdgeRevealed(true);
          setShowLegacyBar(true);
          window.setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 120);
        } else if (fromTopHandle && Math.abs(finalDy) < 10) {
          // User clicked the top Back handle without dragging -> nudge downward & highlight drag cue
          triggerDragHintNudge();
        } else if (suppressNextClickRef.current) {
          window.setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 80);
        }
      };

      const handlePointerUp = (upEvent: PointerEvent) => cleanupAndFinish(upEvent);
      const handlePointerCancel = () => cleanupAndFinish();

      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerCancel);
    },
    [triggerDragHintNudge]
  );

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
      if (draggingExitRef.current) return;
      if (e.clientY <= 26) {
        setIsEdgeRevealed(true);
      } else if (e.clientY > 124 && !navHoveredRef.current) {
        setIsEdgeRevealed(false);
      }
    };

    const handlePointerLeaveWindow = () => {
      if (!navHoveredRef.current && !draggingExitRef.current) {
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

  const getStudioTabStyle = (surface: StudioSurface) => {
    if (activeStudioSurface === surface) {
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
    (autoHideOnTopEdge && !isEdgeRevealed && !isNavHovered && !isDraggingExit);

  // Clear stale spotlight coordinates when hidden and suppress phantom mid-flight hover glow while popping out
  useEffect(() => {
    if (popOutTimerRef.current) {
      clearTimeout(popOutTimerRef.current);
      popOutTimerRef.current = null;
    }

    if (isHeaderHidden) {
      setIsPoppingOut(false);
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

  const isWorkspaceHeader = isStudioMode && !showLegacyBar;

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
              initial={{ y: isHeaderHidden ? -120 : 0 }}
              animate={{
                y: isHeaderHidden ? -120 : 0,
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
              className={`fixed ${
                isWorkspaceHeader ? 'top-1.5' : 'top-4'
              } inset-x-0 z-[350] hidden md:flex justify-center items-start pointer-events-none px-4`}
            >
              <div
                ref={dragContainerRef}
                onPointerEnter={() => {
                  navHoveredRef.current = true;
                  setIsNavHovered(true);
                  if (autoHideOnTopEdge) setIsEdgeRevealed(true);
                }}
                onPointerLeave={(e) => {
                  navHoveredRef.current = false;
                  setIsNavHovered(false);
                  if (autoHideOnTopEdge && e.clientY > 124 && !draggingExitRef.current) {
                    setIsEdgeRevealed(false);
                  }
                }}
                onClickCapture={(e) => {
                  if (suppressNextClickRef.current) {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
                className="flex flex-col items-center pointer-events-none select-none"
              >
                {/* Top Back Icon Handle — Drag Header Down to Exit Workspace Bar */}
                {isWorkspaceHeader && (
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label="Drag header down to exit back to main navigation bar"
                    title="Drag downward to return to the original Aether header bar"
                    onPointerDown={(e) => startHeaderExitDrag(e, true)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setIsEdgeRevealed(true);
                        setShowLegacyBar(true);
                      }
                    }}
                    style={{
                      borderColor:
                        isDragExitReady || showDragHintNudge
                          ? `${activePalette.primary}90`
                          : isDraggingExit
                          ? `${activePalette.primary}60`
                          : darkMode
                          ? 'rgba(255,255,255,0.18)'
                          : 'rgba(15,23,42,0.14)',
                      backgroundColor: isDragExitReady
                        ? `${activePalette.primary}34`
                        : showDragHintNudge
                        ? `${activePalette.primary}26`
                        : darkMode
                        ? 'rgba(15,23,42,0.82)'
                        : 'rgba(255,255,255,0.9)',
                      boxShadow:
                        isDragExitReady || showDragHintNudge
                          ? `0 4px 18px -2px ${activePalette.primary}55`
                          : darkMode
                          ? '0 4px 14px rgba(0,0,0,0.45)'
                          : '0 4px 12px rgba(15,23,42,0.1)',
                    }}
                    className={`${
                      isHeaderHidden ? 'pointer-events-none' : 'pointer-events-auto'
                    } relative overflow-hidden mb-1 px-3 py-1 rounded-full border backdrop-blur-md flex items-center gap-1.5 text-[10px] font-semibold tracking-wide transition-[border-color,background-color,box-shadow,color] duration-150 ${
                      isDraggingExit ? 'cursor-grabbing' : 'cursor-grab'
                    } ${
                      isDragExitReady || showDragHintNudge
                        ? darkMode
                          ? 'text-white'
                          : 'text-slate-950'
                        : darkMode
                        ? 'text-slate-200 hover:text-white'
                        : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    <ArrowLeft
                      className="w-3 h-3 shrink-0"
                      style={{ color: activePalette.primary }}
                    />
                    <span className="whitespace-nowrap">
                      {isDragExitReady
                        ? 'Release to exit'
                        : isDraggingExit
                        ? 'Keep dragging down...'
                        : showDragHintNudge
                        ? 'Drag header down to exit'
                        : 'Drag down to exit'}
                    </span>
                    <ChevronsDown
                      className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
                        isDragExitReady
                          ? 'translate-y-0.5'
                          : showDragHintNudge
                          ? 'animate-bounce'
                          : 'opacity-75'
                      }`}
                      style={
                        isDragExitReady || showDragHintNudge
                          ? { color: activePalette.primary }
                          : undefined
                      }
                    />
                    {/* Live pull-to-exit progress fill along bottom edge (zero React re-renders) */}
                    <div
                      ref={dragProgressRef}
                      style={{
                        backgroundColor: activePalette.primary,
                        transform: 'scaleX(0)',
                        transformOrigin: 'left center',
                      }}
                      className="absolute bottom-0 inset-x-0 h-[2px] pointer-events-none"
                    />
                  </div>
                )}

              {/* Floating Pill Container with Frosted Liquid Glass - exact same dimensions & style for both main and workspace headers */}
              <nav
                ref={navRef}
                aria-label={isWorkspaceHeader ? 'Workspace Navigation' : 'Main Navigation'}
                onPointerDown={
                  isWorkspaceHeader
                    ? (e) => startHeaderExitDrag(e, false)
                    : undefined
                }
                onFocusCapture={() => {
                  navHoveredRef.current = true;
                  setIsNavHovered(true);
                  if (autoHideOnTopEdge) setIsEdgeRevealed(true);
                }}
                onBlurCapture={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    navHoveredRef.current = false;
                    setIsNavHovered(false);
                    if (autoHideOnTopEdge && !draggingExitRef.current) setIsEdgeRevealed(false);
                  }
                }}
                className={`${
                  isHeaderHidden ? 'pointer-events-none' : 'pointer-events-auto'
                } ${
                  isPoppingOut ? 'header-popping-out' : ''
                } rounded-full px-5 py-2 gap-2 sm:gap-3 min-h-[60px] flex items-center shadow-2xl transition-[border-color,box-shadow,background-color] duration-200 liquid-glass no-lift overflow-hidden ${
                  isWorkspaceHeader && isDraggingExit ? 'cursor-grabbing' : ''
                } ${
                  darkMode ? 'text-slate-200' : 'text-slate-800'
                }`}
              >
                {isWorkspaceHeader ? (
                  <>
                    {/* Workspace anchor (in place of Aether Lander anchor) */}
                    <button
                      type="button"
                      onClick={onOpenNotebookLM}
                      className="flex items-center gap-2 px-2 py-1 text-xs font-bold tracking-tight transition shrink-0 group rounded-full hover:bg-white/10 cursor-pointer"
                      title="View & switch active workspaces"
                    >
                      <div
                        className="w-5 h-5 rounded-full border border-white/30 bg-white/10 flex items-center justify-center shrink-0 shadow-inner group-hover:scale-105 transition-transform"
                        style={
                          isWorkspaceSelectorOpen
                            ? {
                                backgroundColor: `${activePalette.primary}35`,
                                borderColor: `${activePalette.primary}85`,
                              }
                            : undefined
                        }
                      >
                        <Layers className="w-3 h-3 text-white" />
                      </div>
                      <span
                        className={`hidden md:inline font-sans text-[11px] uppercase tracking-wider font-extrabold ${
                          darkMode ? 'text-white' : 'text-slate-900'
                        }`}
                      >
                        WORKSPACE
                      </span>
                    </button>

                    {/* Thin vertical divider matching original header */}
                    <div
                      className={`w-px h-3.5 shrink-0 rounded-full ${
                        darkMode ? 'bg-white/20' : 'bg-slate-900/15'
                      }`}
                      aria-hidden="true"
                    />

                    {/* Gemini Workspace (in place of Dashboard) */}
                    {workspaceMode !== 'onenote-only' && (
                      <button
                        type="button"
                        onClick={() => onSelectStudioSurface?.('gemini')}
                        style={getStudioTabStyle('gemini')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition whitespace-nowrap shrink-0 border border-transparent cursor-pointer ${
                          activeStudioSurface === 'gemini'
                            ? 'font-bold'
                            : darkMode
                            ? 'text-slate-300 hover:text-white hover:bg-white/5'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        <Bot className="w-3.5 h-3.5" />
                        <span>Gemini Workspace</span>
                      </button>
                    )}

                    {/* Aether Notebook (in place of My Library) */}
                    {workspaceMode !== 'onenote-only' && (
                      <button
                        type="button"
                        onClick={() => onSelectStudioSurface?.('notebooklm')}
                        style={getStudioTabStyle('notebooklm')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition whitespace-nowrap shrink-0 border border-transparent cursor-pointer ${
                          activeStudioSurface === 'notebooklm'
                            ? 'font-bold'
                            : darkMode
                            ? 'text-slate-300 hover:text-white hover:bg-white/5'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Aether Notebook</span>
                      </button>
                    )}

                    {/* Aether Notes (in place of Workspace) */}
                    <button
                      type="button"
                      onClick={() => onSelectStudioSurface?.('onenote')}
                      style={getStudioTabStyle('onenote')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition whitespace-nowrap shrink-0 border border-transparent cursor-pointer ${
                        activeStudioSurface === 'onenote'
                          ? 'font-bold'
                          : darkMode
                          ? 'text-slate-300 hover:text-white hover:bg-white/5'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Aether Notes</span>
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
              </div>
            </motion.header>
          </>,
          document.body
        )}
    </>
  );
});
