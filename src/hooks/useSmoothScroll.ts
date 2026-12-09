import { useEffect, useRef, useCallback } from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

let activeLenisInstance: Lenis | null = null;
let wakeActiveLenis: (() => void) | null = null;
let lastDashboardPageScrollAtGlobal = 0;

/**
 * Returns true while the user is actively scrolling the Dashboard page (momentum or recent wheel),
 * so horizontal strips inside cards don't hijack vertical page scrolling.
 */
export function isDashboardPageScrolling(): boolean {
  const lenisVel = Math.abs(activeLenisInstance?.velocity || 0);
  return lenisVel > 0.35 || performance.now() - lastDashboardPageScrollAtGlobal < 460;
}

/**
 * Returns the currently active Lenis smooth scroll instance, if enabled.
 */
export function getLenis(): Lenis | null {
  return activeLenisInstance;
}

/**
 * Forces Lenis to recalculate dimensions and limits.
 */
export function resizeLenis(): void {
  activeLenisInstance?.resize();
}

/**
 * Attaches an idle-sleeping, on-demand requestAnimationFrame scheduler to a Lenis instance.
 * Runs at native display refresh rate (60–120Hz) while scrolling or decelerating, then
 * automatically sleeps with 0% idle CPU/GPU wakeups once momentum settles.
 */
export function attachOnDemandLenisRaf(
  lenis: Lenis,
  target: Window | HTMLElement
): { wake: () => void; cleanup: () => void } {
  let rafId: number | null = null;
  let lastWakeTime = 0;
  let lastTickTime = 0;
  let destroyed = false;

  const tick = (time: number) => {
    if (destroyed) {
      rafId = null;
      return;
    }

    const safeTime = Math.max(time, lastTickTime);
    lastTickTime = safeTime;
    lenis.raf(safeTime);

    const stillMoving =
      Boolean(lenis.isScrolling) ||
      Math.abs(lenis.velocity || 0) > 0.008 ||
      Math.abs((lenis.targetScroll ?? 0) - (lenis.animatedScroll ?? 0)) > 0.25;

    if (stillMoving || performance.now() - lastWakeTime < 240) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
    }
  };

  const wakeInternal = (skipPrime: boolean) => {
    if (destroyed) return;
    lastWakeTime = performance.now();
    if (rafId === null) {
      if (!skipPrime) {
        // Prime internal timestamp when waking from idle so the first active wheel frame has a normal ~16ms delta
        const primeNow = performance.now();
        lastTickTime = primeNow;
        lenis.raf(primeNow);
      }
      rafId = requestAnimationFrame(tick);
    }
  };

  const wake = () => {
    wakeInternal(false);
  };

  // Wrap lenis.scrollTo so programmatic scrolls always prime the idle clock once and wake the RAF loop cleanly
  const originalScrollTo = lenis.scrollTo.bind(lenis);
  (lenis as any).scrollTo = (...args: Parameters<Lenis['scrollTo']>) => {
    const needsPrime = rafId === null && !destroyed;
    if (needsPrime) {
      const primeNow = performance.now();
      lastTickTime = primeNow;
      lenis.raf(primeNow);
    }
    const res = originalScrollTo(...args);
    wakeInternal(needsPrime);
    return res;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (
      e.key === 'ArrowDown' ||
      e.key === 'ArrowUp' ||
      e.key === 'PageDown' ||
      e.key === 'PageUp' ||
      e.key === 'Home' ||
      e.key === 'End' ||
      e.key === ' '
    ) {
      wake();
    }
  };

  target.addEventListener('wheel', wake, { passive: true });
  target.addEventListener('touchstart', wake, { passive: true });
  target.addEventListener('touchmove', wake, { passive: true });
  target.addEventListener('scroll', wake, { passive: true });
  if (target === window) {
    window.addEventListener('keydown', onKeyDown, { passive: true });
  }

  return {
    wake,
    cleanup: () => {
      destroyed = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      target.removeEventListener('wheel', wake);
      target.removeEventListener('touchstart', wake);
      target.removeEventListener('touchmove', wake);
      target.removeEventListener('scroll', wake);
      if (target === window) {
        window.removeEventListener('keydown', onKeyDown);
      }
    },
  };
}

/**
 * useSmoothScroll
 * Implements Studio Freight / Darkroom Engineering Lenis for ultra-smooth momentum scrolling
 * with zero-idle-cost on-demand RAF scheduling and smart Dashboard card scroll arbitration.
 */
export function useSmoothScroll(enabled: boolean = true) {
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    // If smooth scrolling is disabled by user setting
    if (!enabled) {
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
      }
      activeLenisInstance = null;
      wakeActiveLenis = null;
      document.documentElement.classList.remove('lenis', 'lenis-smooth', 'smooth-scroll');
      return;
    }

    // Smart Intent-Aware Dashboard Scroll Arbitration:
    // 1. Page-scroll momentum glides seamlessly past scrollable cards without stopping or snagging.
    // 2. Deliberately scrolling inside a card list scrolls smoothly and latches strictly at top/bottom
    //    boundaries so reaching the end of a card NEVER bleeds into scrolling the whole Dashboard page.
    let intentMode: 'idle' | 'page' | 'card' = 'idle';
    let lockedCardEl: HTMLElement | null = null;
    let lastPageScrollAt = 0;
    let lastCardScrollAt = 0;

    let smoothCardEl: HTMLElement | null = null;
    let smoothCardTarget = 0;
    let smoothCardCurrent = 0;
    let smoothCardRaf: number | null = null;
    let smoothCardLastTs = 0;

    const stopCardSmoothScroll = () => {
      if (smoothCardRaf !== null) {
        cancelAnimationFrame(smoothCardRaf);
        smoothCardRaf = null;
      }
      smoothCardLastTs = 0;
      smoothCardEl = null;
    };

    const tickCardSmoothScroll = (ts: number) => {
      if (!smoothCardEl || !smoothCardEl.isConnected) {
        smoothCardRaf = null;
        smoothCardLastTs = 0;
        smoothCardEl = null;
        return;
      }
      const dt = smoothCardLastTs ? Math.min(40, Math.max(4, ts - smoothCardLastTs)) : 16.67;
      smoothCardLastTs = ts;

      const maxScroll = Math.max(0, smoothCardEl.scrollHeight - smoothCardEl.clientHeight);
      smoothCardTarget = Math.max(0, Math.min(maxScroll, smoothCardTarget));
      const diff = smoothCardTarget - smoothCardCurrent;
      if (Math.abs(diff) <= 0.35) {
        smoothCardCurrent = smoothCardTarget;
        smoothCardEl.scrollTop = smoothCardCurrent;
        smoothCardRaf = null;
        smoothCardLastTs = 0;
        return;
      }
      // Frame-rate independent exponential smoothing (equivalent to 0.22 at 60fps)
      const alpha = 1 - Math.pow(1 - 0.22, dt / 16.67);
      smoothCardCurrent += diff * alpha;
      smoothCardEl.scrollTop = smoothCardCurrent;
      smoothCardRaf = requestAnimationFrame(tickCardSmoothScroll);
    };

    const driveCardSmoothScroll = (el: HTMLElement, deltaY: number) => {
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (smoothCardEl !== el) {
        stopCardSmoothScroll();
        smoothCardEl = el;
        smoothCardCurrent = el.scrollTop;
        smoothCardTarget = el.scrollTop;
      } else if (smoothCardRaf === null) {
        // Only resync from DOM scrollTop when idle (never mid-flight, avoiding subpixel snap-back)
        smoothCardCurrent = el.scrollTop;
        smoothCardTarget = el.scrollTop;
      }
      smoothCardTarget = Math.max(0, Math.min(maxScroll, smoothCardTarget + deltaY));
      if (smoothCardRaf === null) {
        smoothCardLastTs = 0;
        smoothCardRaf = requestAnimationFrame(tickCardSmoothScroll);
      }
    };

    const handlePointerMoveArbitration = (e: PointerEvent) => {
      if (lockedCardEl && e.target instanceof Node && !lockedCardEl.contains(e.target)) {
        lockedCardEl = null;
        if (intentMode === 'card') {
          intentMode = 'idle';
        }
      }
    };
    window.addEventListener('pointermove', handlePointerMoveArbitration, {
      capture: true,
      passive: true,
    });

    // Initialize ultra-smooth Lenis instance with pure frame-rate independent physics
    // driven by an idle-sleeping on-demand RAF loop (identical momentum feel, 0% idle overhead).
    const lenis = new Lenis({
      autoRaf: false,
      smoothWheel: true,
      syncTouch: false,
      wheelMultiplier: 1.0,
      touchMultiplier: 1.0,
      lerp: 0.14,
      naiveDimensions: true,
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      infinite: false,
      autoResize: true,
      allowNestedScroll: true,
      overscroll: true,
      respectReducedMotion: false,
      virtualScroll: ({ deltaX, deltaY, event }) => {
        if (event.type !== 'wheel') return true;
        const wheelEv = event as WheelEvent;
        if (wheelEv.ctrlKey || wheelEv.shiftKey) return true;
        if (deltaY === 0 || Math.abs(deltaX) > Math.abs(deltaY)) return true;

        const targetEl =
          wheelEv.target instanceof HTMLElement
            ? wheelEv.target
            : (wheelEv.target as Node | null)?.parentElement || null;
        if (!targetEl) return true;

        const isInDashboard = Boolean(targetEl.closest('[data-dashboard-root="true"]'));
        if (!isInDashboard) return true;

        // Ignore wheel events inside open modals over the dashboard
        if (targetEl.closest('[data-lenis-prevent], .lenis-prevent')) return true;

        const now = performance.now();
        const cardScrollEl = targetEl.closest('[data-dashboard-scroll="true"]') as HTMLElement | null;

        const scrollPageSmoothly = (dy: number) => {
          stopCardSmoothScroll();
          intentMode = 'page';
          lockedCardEl = null;
          lastPageScrollAt = now;
          lastDashboardPageScrollAtGlobal = now;
          if (wheelEv.cancelable) wheelEv.preventDefault();
          wakeActiveLenis?.();
          const maxPageScroll = Math.max(0, lenis.limit || 0);
          const nextTarget = Math.max(0, Math.min(maxPageScroll, lenis.targetScroll + dy));
          lenis.scrollTo(nextTarget, {
            programmatic: false,
            lerp: lenis.options.lerp,
          });
        };

        // 1) Scrolling over Dashboard background, card headers, padding, or non-scrollable regions -> Page scroll
        if (!cardScrollEl) {
          stopCardSmoothScroll();
          intentMode = 'page';
          lockedCardEl = null;
          lastPageScrollAt = now;
          lastDashboardPageScrollAtGlobal = now;
          return true;
        }

        const maxScroll = Math.max(0, cardScrollEl.scrollHeight - cardScrollEl.clientHeight);
        const hasOverflow = maxScroll > 2;

        // 2) Card list fits completely without scrolling -> pass straight through to Dashboard page
        if (!hasOverflow) {
          stopCardSmoothScroll();
          intentMode = 'page';
          lockedCardEl = null;
          lastPageScrollAt = now;
          lastDashboardPageScrollAtGlobal = now;
          return true;
        }

        // 3) Seamless Page-Scroll Pass-Through: while the Dashboard page is actively scrolling,
        //    cards gliding beneath the cursor NEVER stop or hijack page momentum
        const isPageMomentumActive =
          (intentMode === 'page' && now - lastPageScrollAt < 480) ||
          Math.abs(lenis.velocity || 0) > 0.35;

        if (isPageMomentumActive) {
          scrollPageSmoothly(deltaY);
          return false;
        }

        const currentTop =
          smoothCardEl === cardScrollEl && smoothCardRaf !== null
            ? smoothCardTarget
            : cardScrollEl.scrollTop;
        const canScrollUp = currentTop > 0.5;
        const canScrollDown = currentTop < maxScroll - 0.5;
        const canScrollInDir = (deltaY > 0 && canScrollDown) || (deltaY < 0 && canScrollUp);

        // 4) Active Card Scroll with Hard End-of-Card Containment:
        //    Reaching the very top or bottom of a card strictly absorbs wheel & trackpad inertia
        //    so the outer Dashboard page NEVER jumps or scrolls accidentally.
        if (intentMode === 'card' && lockedCardEl === cardScrollEl) {
          lastCardScrollAt = now;
          if (canScrollInDir) {
            driveCardSmoothScroll(cardScrollEl, deltaY);
          }
          if (wheelEv.cancelable) wheelEv.preventDefault();
          return false;
        }

        // 5) Fresh gesture starting inside a stationary scrollable card
        if (canScrollInDir) {
          intentMode = 'card';
          lockedCardEl = cardScrollEl;
          lastCardScrollAt = now;
          driveCardSmoothScroll(cardScrollEl, deltaY);
          if (wheelEv.cancelable) wheelEv.preventDefault();
          return false;
        }

        // Card is already at boundary: absorb lingering inertia tail after card scrolling,
        // otherwise hand off smoothly to the Dashboard page so the user is never trapped.
        if (lockedCardEl === cardScrollEl && now - lastCardScrollAt < 1100) {
          if (wheelEv.cancelable) wheelEv.preventDefault();
          return false;
        }

        scrollPageSmoothly(deltaY);
        return false;
      },
      prevent: (node: HTMLElement) => {
        return (
          node.hasAttribute('data-lenis-prevent') ||
          node.hasAttribute('data-onenote-root') ||
          node.classList.contains('lenis-prevent') ||
          node.tagName === 'TEXTAREA' ||
          node.tagName === 'SELECT'
        );
      },
    });

    lenisRef.current = lenis;
    activeLenisInstance = lenis;

    const rafController = attachOnDemandLenisRaf(lenis, window);
    wakeActiveLenis = rafController.wake;

    document.documentElement.classList.add('lenis', 'lenis-smooth', 'smooth-scroll');

    // Force dimension calculation once mounted
    lenis.resize();

    // Debounced resize handler prevents layout thrashing during window drags
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    const handleResize = () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        lenis.resize();
      }, 120);
    };
    window.addEventListener('resize', handleResize, { passive: true });

    return () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMoveArbitration, { capture: true });
      stopCardSmoothScroll();
      rafController.cleanup();
      lenis.destroy();
      lenisRef.current = null;
      activeLenisInstance = null;
      wakeActiveLenis = null;
      document.documentElement.classList.remove('lenis', 'lenis-smooth', 'smooth-scroll');
    };
  }, [enabled]);

  return lenisRef;
}

/**
 * useChatSmoothScroll
 * Implements Lenis smooth momentum scrolling for chat message containers
 * with idle-sleeping on-demand RAF scheduling.
 */
export function useChatSmoothScroll<
  TWrapper extends HTMLElement = HTMLDivElement,
  TContent extends HTMLElement = HTMLDivElement
>(options?: {
  enabled?: boolean;
  deps?: any[];
  resetKey?: string | number;
}) {
  const { enabled = true, deps = [], resetKey } = options || {};
  const wrapperRef = useRef<TWrapper | null>(null);
  const contentRef = useRef<TContent | null>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const boundWrapperRef = useRef<HTMLElement | null>(null);
  const wakeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!enabled || !wrapperRef.current) {
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
      }
      boundWrapperRef.current = null;
      wakeRef.current = null;
      return;
    }

    const wrapper = wrapperRef.current;
    // Never bind Lenis content to a single message bubble; only use explicit contentRef or single child container, else wrapper itself
    const content =
      contentRef.current ||
      (wrapper.children.length === 1 ? (wrapper.firstElementChild as HTMLElement) : wrapper);

    const lenis = new Lenis({
      wrapper,
      content,
      autoRaf: false,
      smoothWheel: true,
      syncTouch: false,
      wheelMultiplier: 1.0,
      touchMultiplier: 1.0,
      lerp: 0.14,
      infinite: false,
      autoResize: true,
      prevent: (node: HTMLElement) => {
        return (
          node.hasAttribute('data-lenis-prevent') ||
          node.classList.contains('lenis-prevent') ||
          node.tagName === 'TEXTAREA' ||
          node.tagName === 'SELECT'
        );
      },
    });

    lenisRef.current = lenis;
    boundWrapperRef.current = wrapper;
    const rafController = attachOnDemandLenisRaf(lenis, wrapper);
    wakeRef.current = rafController.wake;
    lenis.resize();

    // Observe dynamic size changes (new messages, expanded markdown, loaded images) to keep lenis.limit exact
    let resizeRaf: number | null = null;
    const scheduleResize = () => {
      if (resizeRaf !== null) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = null;
        lenis.resize();
      });
    };

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleResize);
      ro.observe(wrapper);
      if (content && content !== wrapper) {
        ro.observe(content);
      }
    }

    return () => {
      if (resizeRaf !== null) cancelAnimationFrame(resizeRaf);
      ro?.disconnect();
      rafController.cleanup();
      lenis.destroy();
      lenisRef.current = null;
      boundWrapperRef.current = null;
      wakeRef.current = null;
    };
  }, [enabled, resetKey]);

  // Debounced dimension recalculation on content or message change (prevents layout thrashing during streaming)
  useEffect(() => {
    if (!lenisRef.current) return;
    const timer = setTimeout(() => {
      lenisRef.current?.resize();
    }, 60);
    return () => clearTimeout(timer);
  }, deps);

  const scrollToBottom = useCallback((immediate: boolean = false) => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const domMax = Math.max(0, wrapper.scrollHeight - wrapper.clientHeight);
    const lenis = lenisRef.current;
    const isLenisBoundToLiveWrapper = Boolean(lenis && boundWrapperRef.current === wrapper && wrapper.isConnected);

    if (isLenisBoundToLiveWrapper && lenis) {
      lenis.resize();
      const target = Math.max(domMax, lenis.limit);
      wakeRef.current?.();
      if (immediate) {
        lenis.scrollTo(target, { immediate: true, force: true });
        wrapper.scrollTop = wrapper.scrollHeight;
      } else if (lenis.limit >= Math.max(0, domMax - 8)) {
        lenis.scrollTo(target, {
          immediate: false,
          force: true,
          duration: 0.55,
          easing: (t: number) => 1 - Math.pow(1 - t, 3),
        });
      } else {
        // Defensive fallback if Lenis measured a shorter limit than the real DOM scrollHeight
        wrapper.scrollTo({
          top: wrapper.scrollHeight,
          behavior: 'smooth',
        });
        lenis.resize();
      }
    } else {
      if (immediate) {
        wrapper.scrollTop = wrapper.scrollHeight;
      } else {
        wrapper.scrollTo({
          top: wrapper.scrollHeight,
          behavior: 'smooth',
        });
      }
    }
  }, []);

  const scrollToElementTop = useCallback(
    (element: HTMLElement | null, topOffset: number = 14, immediate: boolean = false) => {
      if (!element || !wrapperRef.current) return;
      const wrapper = wrapperRef.current;
      const wrapperRect = wrapper.getBoundingClientRect();
      const elRect = element.getBoundingClientRect();
      const lenis = lenisRef.current;
      const isLenisLive = Boolean(lenis && boundWrapperRef.current === wrapper && wrapper.isConnected);
      const currentScroll = isLenisLive && lenis ? lenis.scroll : wrapper.scrollTop;
      const domMax = Math.max(0, wrapper.scrollHeight - wrapper.clientHeight);
      const maxScroll = isLenisLive && lenis ? Math.max(domMax, lenis.limit) : domMax;
      const targetTop = Math.max(
        0,
        Math.min(maxScroll, currentScroll + (elRect.top - wrapperRect.top) - topOffset)
      );

      if (isLenisLive && lenis) {
        lenis.resize();
        wakeRef.current?.();
        lenis.scrollTo(targetTop, { immediate, force: true });
      } else {
        wrapper.scrollTo({
          top: targetTop,
          behavior: immediate ? 'instant' : 'smooth',
        });
      }
    },
    []
  );

  const scrollToPosition = useCallback((top: number, immediate: boolean = true) => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const safeTop = Math.max(0, Math.round(top));
    const domMax = Math.max(0, wrapper.scrollHeight - wrapper.clientHeight);
    const lenis = lenisRef.current;
    const isLenisLive = Boolean(lenis && boundWrapperRef.current === wrapper && wrapper.isConnected);

    if (isLenisLive && lenis) {
      lenis.resize();
      const clamped = Math.min(safeTop, Math.max(domMax, lenis.limit));
      wakeRef.current?.();
      lenis.scrollTo(clamped, { immediate, force: true });
      if (immediate) {
        wrapper.scrollTop = clamped;
      }
    } else {
      const clamped = Math.min(safeTop, domMax);
      wrapper.scrollTo({
        top: clamped,
        behavior: immediate ? 'instant' : 'smooth',
      });
    }
  }, []);

  // Silence unused helper warning while preserving module API
  void wakeActiveLenis;

  return { wrapperRef, contentRef, lenisRef, scrollToBottom, scrollToElementTop, scrollToPosition };
}
