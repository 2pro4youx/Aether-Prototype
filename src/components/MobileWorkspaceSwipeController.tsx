import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Bot,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
  Home,
} from 'lucide-react';
import { ColorPalette } from '../types';
import { StudioSurface } from './Header';

export const MOBILE_WORKSPACE_GUIDE_STORAGE_KEY = 'aether_mobile_workspace_gestures_seen_v2';
export const REPLAY_MOBILE_WORKSPACE_GUIDE_EVENT = 'aether-replay-mobile-workspace-guide';

interface MobileWorkspaceSwipeControllerProps {
  isActive: boolean;
  blocked?: boolean;
  darkMode: boolean;
  activePalette: ColorPalette;
  workspaceMode: 'full' | 'onenote-only';
  activeSurface: StudioSurface;
  geminiName?: string;
  onSelectSurface: (surface: StudioSurface) => void;
  onExitWorkspace: () => void;
}

interface DragFeedbackState {
  kind: 'horizontal' | 'vertical-exit';
  dx: number;
  dy: number;
  targetSurface?: StudioSurface;
  ready: boolean;
}

const SURFACE_META: Record<
  StudioSurface,
  { shortLabel: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  gemini: { shortLabel: 'Gemini', Icon: Bot },
  notebooklm: { shortLabel: 'Chat', Icon: BookOpen },
  onenote: { shortLabel: 'Notes', Icon: FileText },
};

function hasScrollableHorizontalAncestor(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur && cur !== document.body) {
    if (cur.hasAttribute('data-workspace-swipe-header')) {
      return false;
    }
    if (cur.hasAttribute('data-no-workspace-swipe') || cur.hasAttribute('data-onenote-reorder-group')) {
      return true;
    }
    const style = window.getComputedStyle(cur);
    const ox = style.overflowX;
    if (
      (ox === 'auto' || ox === 'scroll') &&
      cur.scrollWidth > cur.clientWidth + 6
    ) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function isInteractiveInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable="true"], canvas, [data-drawing-canvas], [data-diagram-canvas], [data-no-workspace-swipe]'
    )
  );
}

function detectTouchOrPenCapability(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.innerWidth < 768) return true;
  if (typeof window.matchMedia === 'function') {
    if (window.matchMedia('(any-pointer: coarse)').matches) return true;
    if (window.matchMedia('(pointer: coarse)').matches) return true;
  }
  if (typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 0) {
    return true;
  }
  return false;
}

export const MobileWorkspaceSwipeController: React.FC<MobileWorkspaceSwipeControllerProps> = ({
  isActive,
  blocked = false,
  darkMode,
  activePalette,
  workspaceMode,
  activeSurface,
  geminiName = 'Gemini',
  onSelectSurface,
  onExitWorkspace,
}) => {
  const [gesturesEnabled, setGesturesEnabled] = useState<boolean>(() =>
    detectTouchOrPenCapability()
  );
  const [dragFeedback, setDragFeedback] = useState<DragFeedbackState | null>(null);
  const [flashModePill, setFlashModePill] = useState<StudioSurface | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideStep, setGuideStep] = useState<0 | 1>(0);
  const [guideAnimBeat, setGuideAnimBeat] = useState(0);

  const flashTimerRef = useRef<number | null>(null);
  const guideOpenedOnceRef = useRef(false);

  const surfaceOrder: StudioSurface[] =
    workspaceMode === 'onenote-only' ? ['onenote'] : ['gemini', 'notebooklm', 'onenote'];

  const activeIndex = Math.max(0, surfaceOrder.indexOf(activeSurface));

  // Track viewport size, coarse pointer capability, AND live touch/pen input on tablet/desktop
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => {
      setGesturesEnabled((prev) => prev || detectTouchOrPenCapability());
    };
    const mqWidth = window.matchMedia('(max-width: 767px)');
    const mqCoarse = window.matchMedia('(any-pointer: coarse)');
    const onPointerDetect = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        setGesturesEnabled(true);
      }
    };
    sync();
    mqWidth.addEventListener('change', sync);
    mqCoarse.addEventListener('change', sync);
    window.addEventListener('pointerdown', onPointerDetect, { passive: true, capture: true });
    return () => {
      mqWidth.removeEventListener('change', sync);
      mqCoarse.removeEventListener('change', sync);
      window.removeEventListener('pointerdown', onPointerDetect, true);
    };
  }, []);

  // Show narrative onboarding animation once on workspace entry for touch/pen devices
  useEffect(() => {
    if (!isActive || !gesturesEnabled || blocked) return;
    if (guideOpenedOnceRef.current) return;
    try {
      if (localStorage.getItem(MOBILE_WORKSPACE_GUIDE_STORAGE_KEY) === '1') {
        guideOpenedOnceRef.current = true;
        return;
      }
    } catch {
      // Ignore storage access restrictions
    }

    const timer = window.setTimeout(() => {
      guideOpenedOnceRef.current = true;
      setGuideStep(workspaceMode === 'onenote-only' ? 1 : 0);
      setGuideOpen(true);
    }, 340);

    return () => window.clearTimeout(timer);
  }, [isActive, gesturesEnabled, blocked, workspaceMode]);

  // Listen for manual replay trigger
  useEffect(() => {
    const handleReplay = () => {
      if (!isActive || !gesturesEnabled) return;
      setGuideStep(workspaceMode === 'onenote-only' ? 1 : 0);
      setGuideOpen(true);
    };
    window.addEventListener(REPLAY_MOBILE_WORKSPACE_GUIDE_EVENT, handleReplay);
    return () => window.removeEventListener(REPLAY_MOBILE_WORKSPACE_GUIDE_EVENT, handleReplay);
  }, [isActive, gesturesEnabled, workspaceMode]);

  // Narrative choreography beat inside overlay (animates Act 1 showcase cards cleanly)
  useEffect(() => {
    if (!guideOpen) return;
    setGuideAnimBeat(0);
    const interval = window.setInterval(() => {
      setGuideAnimBeat((b) => (b + 1) % 3);
    }, 1450);

    let autoAdvance: number | null = null;
    if (guideStep === 0 && workspaceMode !== 'onenote-only') {
      autoAdvance = window.setTimeout(() => {
        setGuideStep(1);
      }, 4800);
    }

    return () => {
      window.clearInterval(interval);
      if (autoAdvance !== null) window.clearTimeout(autoAdvance);
    };
  }, [guideOpen, guideStep, workspaceMode]);

  const dismissGuide = useCallback(() => {
    setGuideOpen(false);
    try {
      localStorage.setItem(MOBILE_WORKSPACE_GUIDE_STORAGE_KEY, '1');
    } catch {
      // Ignore
    }
  }, []);

  const triggerModeFlash = useCallback((surface: StudioSurface) => {
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    setFlashModePill(surface);
    flashTimerRef.current = window.setTimeout(() => {
      flashTimerRef.current = null;
      setFlashModePill(null);
    }, 1150);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  // Latest state refs so global touch listeners stay rock solid with zero rebind churn
  const latestRef = useRef({
    activeSurface,
    activeIndex,
    surfaceOrder,
    workspaceMode,
    onSelectSurface,
    onExitWorkspace,
    triggerModeFlash,
  });
  latestRef.current = {
    activeSurface,
    activeIndex,
    surfaceOrder,
    workspaceMode,
    onSelectSurface,
    onExitWorkspace,
    triggerModeFlash,
  };

  // Global mobile touch gesture handler for horizontal mode switch + bottom swipe-up exit
  // Global non-mouse pointer/touch gesture handler (supports finger touch & drawing pen on mobile/tablet/desktop)
  useEffect(() => {
    if (!isActive || !gesturesEnabled || blocked || guideOpen) {
      setDragFeedback(null);
      return;
    }

    let activePointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let lock: 'none' | 'horizontal' | 'vertical-exit' | 'cancelled' = 'none';
    let allowHorizontal = false;
    let allowVerticalExit = false;

    const reset = () => {
      activePointerId = null;
      lock = 'none';
      allowHorizontal = false;
      allowVerticalExit = false;
      setDragFeedback(null);
    };

    const onPointerDown = (e: PointerEvent) => {
      // Strictly ignore mouse events so desktop mouse dragging/selection never misfires
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (activePointerId !== null && activePointerId !== e.pointerId) {
        // Multi-touch pinch/zoom -> cancel single-finger/pen swipe
        reset();
        return;
      }

      const target = e.target as Element | null;
      const onSwipeHeader = Boolean(target?.closest('[data-workspace-swipe-header="true"]'));
      const onExitGrabber = Boolean(target?.closest('[data-workspace-exit-grabber="true"]'));

      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      startTime = performance.now();
      lock = 'none';

      const vh = window.innerHeight || 800;
      const inBottomZone = startY >= vh - 56;
      const interactiveHit = isInteractiveInputTarget(target);
      const buttonHit = Boolean(target?.closest('button, a, [role="button"]'));

      allowVerticalExit =
        onExitGrabber || (inBottomZone && !interactiveHit && !buttonHit);

      allowHorizontal =
        latestRef.current.workspaceMode !== 'onenote-only' &&
        (onSwipeHeader ||
          (!interactiveHit && !hasScrollableHorizontalAncestor(target)));
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId || lock === 'cancelled') return;
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);

      if (lock === 'none') {
        if (absX < 10 && absY < 10) return;

        // Prioritize bottom swipe-up exit when originating in the bottom edge / grabber
        if (allowVerticalExit && dy < -10 && absY > absX * 1.15) {
          lock = 'vertical-exit';
        } else if (allowHorizontal && absX > 12 && absX > absY * 1.32) {
          lock = 'horizontal';
        } else {
          lock = 'cancelled';
          return;
        }
      }

      if (lock === 'vertical-exit') {
        const clampedDy = Math.min(0, Math.max(-130, dy));
        setDragFeedback({
          kind: 'vertical-exit',
          dx: 0,
          dy: clampedDy,
          ready: -dy >= 52,
        });
      } else if (lock === 'horizontal') {
        const { activeIndex: curIdx, surfaceOrder: order } = latestRef.current;
        const nextIdx = dx < 0 ? curIdx + 1 : curIdx - 1;
        const targetSurface =
          nextIdx >= 0 && nextIdx < order.length ? order[nextIdx] : undefined;
        setDragFeedback({
          kind: 'horizontal',
          dx,
          dy: 0,
          targetSurface,
          ready: Boolean(targetSurface) && absX >= 56,
        });
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId) return;
      const currentLock = lock;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const elapsed = Math.max(16, performance.now() - startTime);
      const velX = Math.abs(dx) / elapsed;
      const velY = -dy / elapsed;

      reset();

      if (currentLock === 'vertical-exit') {
        if (-dy >= 52 || (-dy >= 28 && velY >= 0.38)) {
          latestRef.current.onExitWorkspace();
        }
        return;
      }

      if (currentLock === 'horizontal') {
        const { activeIndex: curIdx, surfaceOrder: order, onSelectSurface: commitSurface, triggerModeFlash: flash } =
          latestRef.current;
        const absX = Math.abs(dx);
        if (absX >= 56 || (absX >= 30 && velX >= 0.4)) {
          const nextIdx = dx < 0 ? curIdx + 1 : curIdx - 1;
          if (nextIdx >= 0 && nextIdx < order.length) {
            const nextSurface = order[nextIdx];
            flash(nextSurface);
            commitSurface(nextSurface);
          }
        }
      }
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', reset, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', reset);
    };
  }, [isActive, gesturesEnabled, blocked, guideOpen]);

  if (!isActive || !gesturesEnabled || typeof document === 'undefined') {
    return null;
  }

  const getSurfaceLabel = (surface: StudioSurface) =>
    surface === 'gemini' ? geminiName : SURFACE_META[surface].shortLabel;

  const isVerticalDragReady = dragFeedback?.kind === 'vertical-exit' && dragFeedback.ready;
  const verticalLiftPx =
    dragFeedback?.kind === 'vertical-exit'
      ? Math.max(-52, dragFeedback.dy * 0.45)
      : 0;

  return createPortal(
    <>
      {/* 1. Horizontal Swipe Live Preview Pill + Post-Switch Mode Toast */}
      <AnimatePresence>
        {(dragFeedback?.kind === 'horizontal' || flashModePill) && !blocked && (
          <motion.div
            key="mobile-swipe-mode-hud"
            initial={{ opacity: 0, y: -10, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.94 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="fixed top-[calc(3.9rem+env(safe-area-inset-top,0px))] inset-x-0 z-[225] flex justify-center pointer-events-none px-4"
          >
            {dragFeedback?.kind === 'horizontal' ? (
              <div
                className={`px-3.5 py-1.5 rounded-full border liquid-glass shadow-xl flex items-center gap-2 text-xs font-bold ${
                  darkMode
                    ? 'bg-slate-950/90 text-slate-100 border-white/15'
                    : 'bg-white/95 text-slate-900 border-slate-200'
                }`}
                style={
                  dragFeedback.ready
                    ? {
                        borderColor: activePalette.primary,
                        boxShadow: `0 8px 24px -4px ${activePalette.primary}45`,
                      }
                    : undefined
                }
              >
                {dragFeedback.targetSurface ? (
                  <>
                    {dragFeedback.dx > 0 && (
                      <ChevronLeft
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: activePalette.primary }}
                      />
                    )}
                    {React.createElement(SURFACE_META[dragFeedback.targetSurface].Icon, {
                      className: 'w-3.5 h-3.5 shrink-0',
                    })}
                    <span>{getSurfaceLabel(dragFeedback.targetSurface)}</span>
                    {dragFeedback.dx < 0 && (
                      <ChevronRight
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: activePalette.primary }}
                      />
                    )}
                  </>
                ) : (
                  <span className="opacity-65 font-medium">
                    {dragFeedback.dx > 0 ? 'First mode' : 'Last mode'}
                  </span>
                )}
              </div>
            ) : (
              <div
                className={`p-1 rounded-full border liquid-glass shadow-xl flex items-center gap-1 ${
                  darkMode
                    ? 'bg-slate-950/90 border-white/15 text-slate-200'
                    : 'bg-white/95 border-slate-200 text-slate-700'
                }`}
              >
                {surfaceOrder.map((surf) => {
                  const active = surf === (flashModePill || activeSurface);
                  const Icon = SURFACE_META[surf].Icon;
                  return (
                    <span
                      key={surf}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 transition-colors ${
                        active ? '' : 'opacity-55'
                      }`}
                      style={
                        active
                          ? {
                              backgroundColor: `${activePalette.primary}26`,
                              color: darkMode ? '#ffffff' : activePalette.primary,
                            }
                          : undefined
                      }
                    >
                      <Icon className="w-3 h-3 shrink-0" />
                      <span>{getSurfaceLabel(surf)}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. Bottom Swipe-Up-to-Return Home Indicator & Live Pull Pill */}
      {!blocked && (
        <div
          data-workspace-exit-grabber="true"
          className="fixed bottom-0 left-1/4 right-1/4 md:left-[38%] md:right-[38%] h-7 z-[195] flex items-end justify-center pb-[calc(0.28rem+env(safe-area-inset-bottom,0px))] touch-none select-none"
          aria-label="Swipe up to return to main app"
        >
          <div
            style={{
              transform: `translate3d(0, ${verticalLiftPx.toFixed(1)}px, 0)`,
              transition:
                dragFeedback?.kind === 'vertical-exit'
                  ? 'none'
                  : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="flex flex-col items-center gap-1.5 pointer-events-none"
          >
            {dragFeedback?.kind === 'vertical-exit' && (
              <div
                className={`px-3 py-1 rounded-full border liquid-glass shadow-xl flex items-center gap-1.5 text-[11px] font-bold ${
                  darkMode
                    ? 'bg-slate-950/92 text-slate-100 border-white/15'
                    : 'bg-white/95 text-slate-900 border-slate-200'
                }`}
                style={
                  isVerticalDragReady
                    ? {
                        borderColor: activePalette.primary,
                        boxShadow: `0 6px 22px -4px ${activePalette.primary}55`,
                      }
                    : undefined
                }
              >
                <ChevronUp
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: activePalette.primary }}
                />
                <span>{isVerticalDragReady ? 'Release for Main App' : 'Swipe up'}</span>
              </div>
            )}

            <div
              className="h-1 rounded-full transition-all duration-200"
              style={{
                width:
                  dragFeedback?.kind === 'vertical-exit'
                    ? isVerticalDragReady
                      ? '56px'
                      : '44px'
                    : '38px',
                backgroundColor:
                  dragFeedback?.kind === 'vertical-exit'
                    ? activePalette.primary
                    : darkMode
                    ? 'rgba(255,255,255,0.34)'
                    : 'rgba(15,23,42,0.28)',
                boxShadow: isVerticalDragReady
                  ? `0 0 12px ${activePalette.primary}`
                  : undefined,
              }}
            />
          </div>
        </div>
      )}

      {/* 3. Sleek Narrative Onboarding Overlay Animation */}
      <AnimatePresence>
        {guideOpen && !blocked && (
          <motion.div
            key="mobile-workspace-narrative-guide"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            onClick={dismissGuide}
            className="fixed inset-0 z-[380] bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-5 select-none"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-[316px] rounded-3xl border p-5 shadow-2xl liquid-glass relative overflow-hidden ${
                darkMode
                  ? 'bg-slate-950/90 border-white/15 text-slate-100'
                  : 'bg-white/95 border-slate-200 text-slate-900'
              }`}
              style={{
                borderColor: `${activePalette.primary}45`,
                boxShadow: `0 24px 60px -12px rgba(0,0,0,0.6), 0 0 32px -10px ${activePalette.primary}35`,
              }}
            >
              {/* Top Step Progress Track */}
              {workspaceMode !== 'onenote-only' && (
                <div className="flex items-center gap-1.5 mb-4">
                  {[0, 1].map((idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setGuideStep(idx as 0 | 1)}
                      className="flex-1 h-1 rounded-full overflow-hidden bg-white/12 cursor-pointer"
                      aria-label={`Step ${idx + 1}`}
                    >
                      <motion.div
                        className="h-full rounded-full"
                        initial={false}
                        animate={{
                          width: guideStep === idx ? '100%' : guideStep > idx ? '100%' : '0%',
                          opacity: guideStep >= idx ? 1 : 0.25,
                        }}
                        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                        style={{ backgroundColor: activePalette.primary }}
                      />
                    </button>
                  ))}
                </div>
              )}

              <AnimatePresence mode="wait">
                {guideStep === 0 && workspaceMode !== 'onenote-only' ? (
                  <motion.div
                    key="guide-act-horizontal"
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-4"
                  >
                    {/* Animated Miniature WebUI Stage: Horizontal Mode Swipe */}
                    <div
                      className={`h-32 rounded-2xl border relative overflow-hidden flex flex-col items-center justify-center px-3 ${
                        darkMode
                          ? 'bg-slate-900/75 border-white/10'
                          : 'bg-slate-100/90 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-2 w-full">
                        {(['gemini', 'notebooklm', 'onenote'] as StudioSurface[]).map((surf, idx) => {
                          const Icon = SURFACE_META[surf].Icon;
                          const isBeatActive = guideAnimBeat === idx;
                          return (
                            <motion.div
                              key={surf}
                              animate={{
                                scale: isBeatActive ? 1.06 : 0.94,
                                opacity: isBeatActive ? 1 : 0.5,
                                y: isBeatActive ? -2 : 0,
                              }}
                              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                              className={`flex-1 py-2.5 px-2 rounded-xl border flex flex-col items-center gap-1 ${
                                darkMode ? 'bg-slate-950/80 border-white/10' : 'bg-white border-slate-200'
                              }`}
                              style={
                                isBeatActive
                                  ? {
                                      borderColor: `${activePalette.primary}90`,
                                      boxShadow: `0 6px 18px -4px ${activePalette.primary}45`,
                                    }
                                  : undefined
                              }
                            >
                              <span
                                className="inline-flex items-center justify-center"
                                style={isBeatActive ? { color: activePalette.primary } : undefined}
                              >
                                <Icon className="w-4 h-4" />
                              </span>
                              <span className="text-[10px] font-bold">
                                {getSurfaceLabel(surf)}
                              </span>
                            </motion.div>
                          );
                        })}
                      </div>

                      {/* Sleek Horizontal Touch Orb Glide */}
                      <div className="mt-3 relative w-40 h-2 rounded-full bg-white/10 overflow-hidden">
                        <motion.div
                          animate={{ x: ['-10%', '135%', '10%'] }}
                          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                          className="w-16 h-full rounded-full"
                          style={{
                            background: `linear-gradient(90deg, transparent, ${activePalette.primary}, ${activePalette.accent})`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="text-center space-y-1">
                      <h3 className="text-sm font-extrabold tracking-tight">
                        Swipe Between Modes
                      </h3>
                      <p className={`text-xs leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                        Swipe left or right to switch across {geminiName}, Chat, and Notes.
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={dismissGuide}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                          darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        Skip
                      </button>
                      <button
                        type="button"
                        onClick={() => setGuideStep(1)}
                        className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 flex items-center gap-1 cursor-pointer active:scale-95 transition"
                        style={{
                          background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        }}
                      >
                        <span>Next</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="guide-act-exit"
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-4"
                  >
                    {/* Animated Miniature WebUI Stage: Swipe Up from Bottom to Main App */}
                    <div
                      className={`h-32 rounded-2xl border relative overflow-hidden flex flex-col items-center justify-center ${
                        darkMode
                          ? 'bg-slate-900/75 border-white/10'
                          : 'bg-slate-100/90 border-slate-200'
                      }`}
                    >
                      {/* Destination Main App Icon Reveal Behind */}
                      <div className="flex flex-col items-center gap-1 opacity-55">
                        <Home className="w-5 h-5" style={{ color: activePalette.primary }} />
                        <span className="text-[9px] font-bold uppercase tracking-wider">
                          Main App
                        </span>
                      </div>

                      {/* Workspace Card Rising Smoothly Upward */}
                      <motion.div
                        animate={{
                          y: [18, -28, 18],
                          opacity: [0.95, 0.25, 0.95],
                          scale: [1, 0.92, 1],
                        }}
                        transition={{ duration: 2.3, repeat: Infinity, ease: [0.22, 1, 0.36, 1] }}
                        className={`absolute inset-x-7 bottom-4 h-16 rounded-xl border backdrop-blur-md flex flex-col items-center justify-between py-2 ${
                          darkMode
                            ? 'bg-slate-950/90 border-white/15'
                            : 'bg-white/95 border-slate-200 shadow-sm'
                        }`}
                        style={{
                          borderColor: `${activePalette.primary}55`,
                        }}
                      >
                        <ChevronUp
                          className="w-4 h-4"
                          style={{ color: activePalette.primary }}
                        />
                        <span
                          className="w-9 h-1 rounded-full"
                          style={{ backgroundColor: activePalette.primary }}
                        />
                      </motion.div>
                    </div>

                    <div className="text-center space-y-1">
                      <h3 className="text-sm font-extrabold tracking-tight">
                        Swipe Up to Return
                      </h3>
                      <p className={`text-xs leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                        Swipe up from the bottom bar anytime to return to the main app.
                      </p>
                    </div>

                    <div className="flex items-center justify-end pt-1">
                      <button
                        type="button"
                        onClick={dismissGuide}
                        className="w-full py-2.5 rounded-xl text-xs font-bold text-slate-950 cursor-pointer active:scale-95 transition shadow-md"
                        style={{
                          background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        }}
                      >
                        Got it
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body
  );
};
