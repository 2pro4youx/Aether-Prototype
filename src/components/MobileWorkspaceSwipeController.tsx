import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  BookOpen,
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
  Home,
  Sparkles,
  X,
} from 'lucide-react';
import { ColorPalette } from '../types';
import { StudioSurface } from './Header';

export const MOBILE_WORKSPACE_GUIDE_STORAGE_KEY = 'aether_mobile_workspace_gestures_seen_v3';
export const MOBILE_ECLIPSE_PULL_HINT_STORAGE_KEY = 'aether_mobile_eclipse_pull_hint_seen_v1';
export const REPLAY_MOBILE_WORKSPACE_GUIDE_EVENT = 'aether-replay-mobile-workspace-guide';

interface MobileWorkspaceSwipeControllerProps {
  isActive: boolean;
  blocked?: boolean;
  darkMode: boolean;
  activePalette: ColorPalette;
  workspaceMode: 'full' | 'onenote-only' | 'ide-only';
  activeSurface: StudioSurface;
  geminiName?: string;
  eclipseName?: string;
  isEclipseOpen?: boolean;
  onSelectSurface: (surface: StudioSurface) => void;
  onExitWorkspace: () => void;
  onOpenEclipse?: () => void;
}

interface DragFeedbackState {
  kind: 'horizontal' | 'vertical-exit' | 'vertical-eclipse';
  dx: number;
  dy: number;
  targetSurface?: StudioSurface;
  ready: boolean;
}

type GuideSlideId = 'horizontal' | 'eclipse' | 'exit';

const SURFACE_META: Record<
  StudioSurface,
  { shortLabel: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  gemini: { shortLabel: 'Gemini', Icon: Bot },
  notebooklm: { shortLabel: 'Chat', Icon: BookOpen },
  onenote: { shortLabel: 'Notes', Icon: FileText },
};

function hasScrollableHorizontalRoom(el: Element | null, dx: number): boolean {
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
      cur.scrollWidth > cur.clientWidth + 10
    ) {
      if (dx > 0 && cur.scrollLeft > 2) return true;
      if (dx < 0 && cur.scrollLeft + cur.clientWidth < cur.scrollWidth - 2) return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function hasScrollableVerticalRoomUp(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur && cur !== document.body) {
    if (cur.hasAttribute('data-workspace-swipe-header')) {
      return false;
    }
    if (cur.hasAttribute('data-no-workspace-swipe')) {
      return true;
    }
    const style = window.getComputedStyle(cur);
    const oy = style.overflowY;
    if (
      (oy === 'auto' || oy === 'scroll') &&
      cur.scrollHeight > cur.clientHeight + 6 &&
      cur.scrollTop > 3
    ) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function hasScrollableVerticalRoomDown(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur && cur !== document.body) {
    if (cur.hasAttribute('data-workspace-swipe-header')) {
      return false;
    }
    if (cur.hasAttribute('data-no-workspace-swipe')) {
      return true;
    }
    const style = window.getComputedStyle(cur);
    const oy = style.overflowY;
    if (
      (oy === 'auto' || oy === 'scroll') &&
      cur.scrollHeight > cur.clientHeight + 6 &&
      cur.scrollTop + cur.clientHeight < cur.scrollHeight - 4
    ) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function isInteractiveInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target.closest(
      'select, input[type="range"], canvas, [data-drawing-canvas], [data-diagram-canvas], [data-no-workspace-swipe]'
    )
  ) {
    return true;
  }
  const activeEditable = target.closest('input, textarea, [contenteditable="true"]');
  if (
    activeEditable &&
    document.activeElement &&
    (activeEditable === document.activeElement || activeEditable.contains(document.activeElement))
  ) {
    return true;
  }
  return false;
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
  eclipseName = 'Eclipse',
  isEclipseOpen = false,
  onSelectSurface,
  onExitWorkspace,
  onOpenEclipse,
}) => {
  const [gesturesEnabled, setGesturesEnabled] = useState<boolean>(() =>
    detectTouchOrPenCapability()
  );
  const [dragFeedback, setDragFeedback] = useState<DragFeedbackState | null>(null);
  const [flashModePill, setFlashModePill] = useState<StudioSurface | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideStepIdx, setGuideStepIdx] = useState<number>(0);
  const [guideAnimBeat, setGuideAnimBeat] = useState(0);
  const [pullHintDismissed, setPullHintDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MOBILE_ECLIPSE_PULL_HINT_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const flashTimerRef = useRef<number | null>(null);
  const guideOpenedOnceRef = useRef(false);

  const surfaceOrder: StudioSurface[] =
    workspaceMode === 'onenote-only'
      ? ['onenote']
      : workspaceMode === 'ide-only'
      ? ['notebooklm']
      : ['gemini', 'notebooklm', 'onenote'];

  const guideSlides = useMemo<GuideSlideId[]>(() => {
    const slides: GuideSlideId[] = [];
    if (workspaceMode === 'full') {
      slides.push('horizontal');
    }
    if (onOpenEclipse) {
      slides.push('eclipse');
    }
    slides.push('exit');
    return slides;
  }, [workspaceMode, onOpenEclipse]);

  const activeGuideSlide: GuideSlideId =
    guideSlides[Math.min(guideStepIdx, guideSlides.length - 1)] || 'exit';

  const activeIndex = Math.max(0, surfaceOrder.indexOf(activeSurface));

  const markPullHintSeen = useCallback(() => {
    setPullHintDismissed(true);
    try {
      localStorage.setItem(MOBILE_ECLIPSE_PULL_HINT_STORAGE_KEY, '1');
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  const triggerOpenEclipse = useCallback(() => {
    markPullHintSeen();
    onOpenEclipse?.();
  }, [markPullHintSeen, onOpenEclipse]);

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
      setGuideStepIdx(0);
      setGuideOpen(true);
    }, 340);

    return () => window.clearTimeout(timer);
  }, [isActive, gesturesEnabled, blocked]);

  // Listen for manual replay trigger
  useEffect(() => {
    const handleReplay = () => {
      if (!isActive || !gesturesEnabled) return;
      setGuideStepIdx(0);
      setGuideOpen(true);
    };
    window.addEventListener(REPLAY_MOBILE_WORKSPACE_GUIDE_EVENT, handleReplay);
    return () => window.removeEventListener(REPLAY_MOBILE_WORKSPACE_GUIDE_EVENT, handleReplay);
  }, [isActive, gesturesEnabled]);

  // Narrative choreography beat inside overlay
  useEffect(() => {
    if (!guideOpen) return;
    setGuideAnimBeat(0);
    const interval = window.setInterval(() => {
      setGuideAnimBeat((b) => (b + 1) % 3);
    }, 1450);

    return () => {
      window.clearInterval(interval);
    };
  }, [guideOpen, guideStepIdx]);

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
    isEclipseOpen,
    onSelectSurface,
    onExitWorkspace,
    triggerOpenEclipse,
    hasOpenEclipse: Boolean(onOpenEclipse),
    triggerModeFlash,
  });
  latestRef.current = {
    activeSurface,
    activeIndex,
    surfaceOrder,
    workspaceMode,
    isEclipseOpen,
    onSelectSurface,
    onExitWorkspace,
    triggerOpenEclipse,
    hasOpenEclipse: Boolean(onOpenEclipse),
    triggerModeFlash,
  };

  // Global touch & pen gesture handler (supports middle-screen horizontal slides, middle/header pull-down Eclipse, and bottom/edge swipe-up back)
  useEffect(() => {
    if (!isActive || !gesturesEnabled || blocked || guideOpen) {
      setDragFeedback(null);
      return;
    }

    let activeTouchId: number | null = null;
    let activePenId: number | null = null;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let startTarget: Element | null = null;
    let lock: 'none' | 'horizontal' | 'vertical-exit' | 'vertical-eclipse' | 'cancelled' = 'none';
    let allowHorizontalBase = false;
    let allowVerticalExit = false;
    let allowVerticalEclipse = false;

    const reset = () => {
      activeTouchId = null;
      activePenId = null;
      startTarget = null;
      lock = 'none';
      allowHorizontalBase = false;
      allowVerticalExit = false;
      allowVerticalEclipse = false;
      setDragFeedback(null);
    };

    const beginGesture = (clientX: number, clientY: number, target: Element | null) => {
      const onSwipeHeader = Boolean(target?.closest('[data-workspace-swipe-header="true"]'));
      startX = clientX;
      startY = clientY;
      startTime = performance.now();
      startTarget = target;
      lock = 'none';

      const blockedInput = isInteractiveInputTarget(target);
      const inBottomExitZone = clientY >= window.innerHeight - 96;

      allowVerticalEclipse =
        latestRef.current.hasOpenEclipse &&
        (onSwipeHeader || (!blockedInput && !hasScrollableVerticalRoomUp(target)));

      allowVerticalExit =
        onSwipeHeader ||
        inBottomExitZone ||
        (!blockedInput && !hasScrollableVerticalRoomDown(target));

      allowHorizontalBase =
        latestRef.current.workspaceMode === 'full' &&
        (onSwipeHeader || !blockedInput);
    };

    const moveGesture = (clientX: number, clientY: number): boolean => {
      if (lock === 'cancelled') return false;
      const dx = clientX - startX;
      const dy = clientY - startY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);

      if (lock === 'none') {
        if (absX < 10 && absY < 10) return false;

        if (allowVerticalEclipse && dy > 10 && absY > absX * 1.15) {
          lock = 'vertical-eclipse';
        } else if (allowVerticalExit && dy < -10 && absY > absX * 1.15) {
          lock = 'vertical-exit';
        } else if (
          allowHorizontalBase &&
          absX > 11 &&
          absX > absY * 1.12 &&
          !hasScrollableHorizontalRoom(startTarget, dx)
        ) {
          lock = 'horizontal';
        } else {
          lock = 'cancelled';
          return false;
        }
      }

      if (lock === 'vertical-eclipse') {
        const clampedDy = Math.max(0, Math.min(130, dy));
        setDragFeedback({
          kind: 'vertical-eclipse',
          dx: 0,
          dy: clampedDy,
          ready: dy >= 40,
        });
        return true;
      }

      if (lock === 'vertical-exit') {
        const clampedDy = Math.min(0, Math.max(-130, dy));
        setDragFeedback({
          kind: 'vertical-exit',
          dx: 0,
          dy: clampedDy,
          ready: -dy >= 48,
        });
        return true;
      }

      if (lock === 'horizontal') {
        const { activeIndex: curIdx, surfaceOrder: order } = latestRef.current;
        const nextIdx = dx < 0 ? curIdx + 1 : curIdx - 1;
        const targetSurface =
          nextIdx >= 0 && nextIdx < order.length ? order[nextIdx] : undefined;
        setDragFeedback({
          kind: 'horizontal',
          dx,
          dy: 0,
          targetSurface,
          ready: Boolean(targetSurface) && absX >= 48,
        });
        return true;
      }

      return false;
    };

    const endGesture = (clientX: number, clientY: number) => {
      const currentLock = lock;
      const dx = clientX - startX;
      const dy = clientY - startY;
      const elapsed = Math.max(16, performance.now() - startTime);
      const velX = Math.abs(dx) / elapsed;
      const velYUp = -dy / elapsed;
      const velYDown = dy / elapsed;

      reset();

      if (currentLock === 'vertical-eclipse') {
        if (dy >= 40 || (dy >= 22 && velYDown >= 0.3)) {
          latestRef.current.triggerOpenEclipse();
        }
        return;
      }

      if (currentLock === 'vertical-exit') {
        if (-dy >= 48 || (-dy >= 26 && velYUp >= 0.32)) {
          latestRef.current.onExitWorkspace();
        }
        return;
      }

      if (currentLock === 'horizontal') {
        const {
          activeIndex: curIdx,
          surfaceOrder: order,
          onSelectSurface: commitSurface,
          triggerModeFlash: flash,
        } = latestRef.current;
        const absX = Math.abs(dx);
        if (absX >= 48 || (absX >= 26 && velX >= 0.34)) {
          const nextIdx = dx < 0 ? curIdx + 1 : curIdx - 1;
          if (nextIdx >= 0 && nextIdx < order.length) {
            const nextSurface = order[nextIdx];
            flash(nextSurface);
            commitSurface(nextSurface);
          }
        }
      }
    };

    // Primary finger-touch path: non-passive touchmove prevents mobile browser pointercancel/pan hijacks mid-swipe
    const onTouchStart = (e: TouchEvent) => {
      if (latestRef.current.isEclipseOpen) return;
      if (e.touches.length !== 1) {
        if (activeTouchId !== null) reset();
        return;
      }
      const touch = e.touches[0];
      activeTouchId = touch.identifier;
      activePenId = null;
      beginGesture(touch.clientX, touch.clientY, e.target as Element | null);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId === null || lock === 'cancelled') return;
      if (e.touches.length !== 1) {
        reset();
        return;
      }
      let touch: Touch | null = null;
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === activeTouchId) {
          touch = e.touches[i];
          break;
        }
      }
      if (!touch) return;
      const engaged = moveGesture(touch.clientX, touch.clientY);
      if (engaged && e.cancelable) {
        e.preventDefault();
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (activeTouchId === null) return;
      let touch: Touch | null = null;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === activeTouchId) {
          touch = e.changedTouches[i];
          break;
        }
      }
      if (!touch) return;
      endGesture(touch.clientX, touch.clientY);
    };

    // Stylus/pen fallback (keeps mouse untouched and avoids duplicate firing on touch)
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'pen' || latestRef.current.isEclipseOpen) return;
      activePenId = e.pointerId;
      activeTouchId = null;
      beginGesture(e.clientX, e.clientY, e.target as Element | null);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'pen' || e.pointerId !== activePenId) return;
      moveGesture(e.clientX, e.clientY);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType !== 'pen' || e.pointerId !== activePenId) return;
      endGesture(e.clientX, e.clientY);
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true, capture: true });
    window.addEventListener('touchcancel', reset, { passive: true, capture: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', reset, { passive: true });

    return () => {
      window.removeEventListener('touchstart', onTouchStart, true);
      window.removeEventListener('touchmove', onTouchMove, true);
      window.removeEventListener('touchend', onTouchEnd, true);
      window.removeEventListener('touchcancel', reset, true);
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

  const isEclipsePullReady = dragFeedback?.kind === 'vertical-eclipse' && dragFeedback.ready;
  const eclipsePullPx =
    dragFeedback?.kind === 'vertical-eclipse'
      ? Math.min(48, dragFeedback.dy * 0.42)
      : 0;

  const showOnScreenPullTutorial =
    !blocked &&
    !guideOpen &&
    !isEclipseOpen &&
    !pullHintDismissed &&
    !dragFeedback &&
    !flashModePill &&
    Boolean(onOpenEclipse);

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

      {/* 1b. Live Pull-Down Header HUD for Eclipse Popup */}
      <AnimatePresence>
        {!blocked && dragFeedback?.kind === 'vertical-eclipse' && (
          <motion.div
            key="mobile-swipe-eclipse-hud"
            initial={{ opacity: 0, y: -12, scale: 0.92 }}
            animate={{ opacity: 1, y: eclipsePullPx * 0.45, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.94 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="fixed top-[calc(3.4rem+env(safe-area-inset-top,0px))] inset-x-0 z-[225] flex justify-center pointer-events-none px-4"
          >
            <div
              className={`px-3.5 py-1.5 rounded-full border liquid-glass shadow-xl flex items-center gap-1.5 text-[11px] font-bold ${
                darkMode
                  ? 'bg-slate-950/92 text-slate-100 border-white/15'
                  : 'bg-white/95 text-slate-900 border-slate-200'
              }`}
              style={
                isEclipsePullReady
                  ? {
                      borderColor: activePalette.primary,
                      boxShadow: `0 6px 22px -4px ${activePalette.primary}55`,
                    }
                  : undefined
              }
            >
              <Sparkles
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: activePalette.primary }}
              />
              <span>
                {isEclipsePullReady
                  ? `Release for ${eclipseName}`
                  : `Pull down for ${eclipseName}`}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                  isEclipsePullReady ? 'translate-y-0.5' : ''
                }`}
                style={{ color: activePalette.primary }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1c. On-Screen Mobile Header Pull-Down Tutorial Pill */}
      <AnimatePresence>
        {showOnScreenPullTutorial && (
          <motion.div
            key="mobile-eclipse-pull-hint"
            initial={{ opacity: 0, y: -8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="md:hidden fixed top-[calc(3.4rem+env(safe-area-inset-top,0px))] inset-x-0 z-[190] flex justify-center pointer-events-none px-4"
          >
            <div
              className={`pointer-events-auto inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full border liquid-glass shadow-lg text-[11px] font-semibold ${
                darkMode
                  ? 'bg-slate-950/88 text-slate-100 border-white/15'
                  : 'bg-white/95 text-slate-900 border-slate-200'
              }`}
              style={{
                borderColor: `${activePalette.primary}55`,
                boxShadow: `0 8px 24px -6px ${activePalette.primary}40`,
              }}
            >
              <button
                type="button"
                onClick={triggerOpenEclipse}
                className="flex items-center gap-1.5 cursor-pointer active:scale-95 transition"
              >
                <motion.span
                  animate={{ y: [0, 2.5, 0] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                  className="inline-flex items-center justify-center"
                  style={{ color: activePalette.primary }}
                >
                  <ArrowDown className="w-3 h-3" />
                </motion.span>
                <span>Pull down top bar for {eclipseName}</span>
              </button>
              <button
                type="button"
                onClick={markPullHintSeen}
                aria-label={`Dismiss ${eclipseName} hint`}
                className={`w-5 h-5 rounded-full flex items-center justify-center transition cursor-pointer ${
                  darkMode ? 'hover:bg-white/10 text-slate-400' : 'hover:bg-slate-200/70 text-slate-500'
                }`}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. Live Swipe-Up-to-Return Pull HUD (only visible during active full-screen swipe up; zero persistent bar) */}
      <AnimatePresence>
        {!blocked && dragFeedback?.kind === 'vertical-exit' && (
          <motion.div
            key="mobile-swipe-exit-hud"
            initial={{ opacity: 0, y: 12, scale: 0.92 }}
            animate={{ opacity: 1, y: verticalLiftPx * 0.4, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.94 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="fixed bottom-[calc(0.85rem+env(safe-area-inset-bottom,0px))] inset-x-0 z-[225] flex justify-center pointer-events-none px-4"
          >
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
          </motion.div>
        )}
      </AnimatePresence>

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
              {guideSlides.length > 1 && (
                <div className="flex items-center gap-1.5 mb-4">
                  {guideSlides.map((slideId, idx) => (
                    <button
                      key={slideId}
                      type="button"
                      onClick={() => setGuideStepIdx(idx)}
                      className="flex-1 h-1 rounded-full overflow-hidden bg-white/12 cursor-pointer"
                      aria-label={`Step ${idx + 1}`}
                    >
                      <motion.div
                        className="h-full rounded-full"
                        initial={false}
                        animate={{
                          width: guideStepIdx === idx ? '100%' : guideStepIdx > idx ? '100%' : '0%',
                          opacity: guideStepIdx >= idx ? 1 : 0.25,
                        }}
                        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                        style={{ backgroundColor: activePalette.primary }}
                      />
                    </button>
                  ))}
                </div>
              )}

              <AnimatePresence mode="wait">
                {activeGuideSlide === 'horizontal' ? (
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
                        Swipe left or right across the middle of the screen to switch between {geminiName}, Chat, and Notes.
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
                        onClick={() => setGuideStepIdx((i) => Math.min(guideSlides.length - 1, i + 1))}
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
                ) : activeGuideSlide === 'eclipse' ? (
                  <motion.div
                    key="guide-act-eclipse"
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-4"
                  >
                    {/* Animated Miniature WebUI Stage: Pull Down Header to Reveal Eclipse */}
                    <div
                      className={`h-32 rounded-2xl border relative overflow-hidden flex flex-col items-center pt-2.5 px-3 ${
                        darkMode
                          ? 'bg-slate-900/75 border-white/10'
                          : 'bg-slate-100/90 border-slate-200'
                      }`}
                    >
                      {/* Mock Top Workspace Header Pulling Down Slightly */}
                      <motion.div
                        animate={{ y: [0, 8, 0] }}
                        transition={{ duration: 2.3, repeat: Infinity, ease: [0.22, 1, 0.36, 1] }}
                        className={`w-full h-7 rounded-xl border px-2 flex items-center justify-between ${
                          darkMode ? 'bg-slate-950/90 border-white/15' : 'bg-white border-slate-200 shadow-xs'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: activePalette.primary }}
                          />
                          <span className="text-[9px] font-bold opacity-80">Header</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="w-1 h-1 rounded-full bg-current opacity-35" />
                          <span className="w-2.5 h-1 rounded-full" style={{ backgroundColor: activePalette.primary }} />
                          <span className="w-1 h-1 rounded-full bg-current opacity-35" />
                        </div>
                      </motion.div>

                      {/* Animated Pull-Down Arrow Cue */}
                      <motion.div
                        animate={{ y: [-2, 6, -2], opacity: [0.5, 1, 0.5] }}
                        transition={{ duration: 2.3, repeat: Infinity, ease: [0.22, 1, 0.36, 1] }}
                        className="my-1"
                        style={{ color: activePalette.primary }}
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </motion.div>

                      {/* Emerging Eclipse Floating Panel Card */}
                      <motion.div
                        animate={{
                          scale: [0.88, 1.02, 0.88],
                          opacity: [0.45, 1, 0.45],
                          y: [-4, 0, -4],
                        }}
                        transition={{ duration: 2.3, repeat: Infinity, ease: [0.22, 1, 0.36, 1] }}
                        className={`w-4/5 rounded-xl border px-3 py-2 flex items-center justify-center gap-2 shadow-lg ${
                          darkMode ? 'bg-slate-950/95 border-white/15' : 'bg-white border-slate-200'
                        }`}
                        style={{
                          borderColor: `${activePalette.primary}65`,
                          boxShadow: `0 6px 18px -4px ${activePalette.primary}45`,
                        }}
                      >
                        <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                        <span className="text-[11px] font-bold">{eclipseName} Assistant</span>
                      </motion.div>
                    </div>

                    <div className="text-center space-y-1">
                      <h3 className="text-sm font-extrabold tracking-tight">
                        Pull Down for {eclipseName}
                      </h3>
                      <p className={`text-xs leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                        Pull down the top header—or slide down from the middle when at the top—to open {eclipseName}.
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
                        onClick={() => setGuideStepIdx((i) => Math.min(guideSlides.length - 1, i + 1))}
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
                        className={`absolute inset-x-7 bottom-4 h-16 rounded-xl border backdrop-blur-md flex items-center justify-center py-2 ${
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
                      </motion.div>
                    </div>

                    <div className="text-center space-y-1">
                      <h3 className="text-sm font-extrabold tracking-tight">
                        Swipe Up or Back to Return
                      </h3>
                      <p className={`text-xs leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                        Swipe up from the bottom—or use your device back gesture—to return to the main app.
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
