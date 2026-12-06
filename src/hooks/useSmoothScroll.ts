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
function attachOnDemandLenisRaf(
  lenis: Lenis,
  target: Window | HTMLElement
): { wake: () => void; cleanup: () => void } {
  let rafId: number | null = null;
  let lastWakeTime = 0;
  let destroyed = false;

  const tick = (time: number) => {
    if (destroyed) {
      rafId = null;
      return;
    }

    lenis.raf(time);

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

  const wake = () => {
    if (destroyed) return;
    lastWakeTime = performance.now();
    if (rafId === null) {
      rafId = requestAnimationFrame(tick);
    }
  };

  // Wrap lenis.scrollTo so programmatic scrolls always wake the RAF loop immediately
  const originalScrollTo = lenis.scrollTo.bind(lenis);
  (lenis as any).scrollTo = (...args: Parameters<Lenis['scrollTo']>) => {
    wake();
    return originalScrollTo(...args);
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

    const stopCardSmoothScroll = () => {
      if (smoothCardRaf !== null) {
        cancelAnimationFrame(smoothCardRaf);
        smoothCardRaf = null;
      }
      smoothCardEl = null;
    };

    const tickCardSmoothScroll = () => {
      if (!smoothCardEl || !smoothCardEl.isConnected) {
        smoothCardRaf = null;
        smoothCardEl = null;
        return;
      }
      const maxScroll = Math.max(0, smoothCardEl.scrollHeight - smoothCardEl.clientHeight);
      smoothCardTarget = Math.max(0, Math.min(maxScroll, smoothCardTarget));
      const diff = smoothCardTarget - smoothCardCurrent;
      if (Math.abs(diff) <= 0.45) {
        smoothCardCurrent = smoothCardTarget;
        smoothCardEl.scrollTop = smoothCardCurrent;
        smoothCardRaf = null;
        return;
      }
      smoothCardCurrent += diff * 0.24;
      smoothCardEl.scrollTop = smoothCardCurrent;
      smoothCardRaf = requestAnimationFrame(tickCardSmoothScroll);
    };

    const driveCardSmoothScroll = (el: HTMLElement, deltaY: number) => {
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (smoothCardEl !== el || Math.abs(el.scrollTop - smoothCardCurrent) > 14) {
        smoothCardEl = el;
        smoothCardCurrent = el.scrollTop;
        smoothCardTarget = el.scrollTop;
      }
      smoothCardTarget = Math.max(0, Math.min(maxScroll, smoothCardTarget + deltaY));
      if (smoothCardRaf === null) {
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

        // 1) Scrolling over Dashboard background, card headers, padding, or non-scrollable regions -> Page scroll
        if (!cardScrollEl) {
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
          intentMode = 'page';
          lockedCardEl = null;
          lastPageScrollAt = now;
          lastDashboardPageScrollAtGlobal = now;
          if (wheelEv.cancelable) wheelEv.preventDefault();
          wakeActiveLenis?.();
          lenis.scrollTo(lenis.targetScroll + deltaY, {
            programmatic: false,
            lerp: lenis.options.lerp,
          });
          return false;
        }

        const currentTop =
          smoothCardEl === cardScrollEl ? smoothCardTarget : cardScrollEl.scrollTop;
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

        intentMode = 'page';
        lockedCardEl = null;
        lastPageScrollAt = now;
        lastDashboardPageScrollAtGlobal = now;
        if (wheelEv.cancelable) wheelEv.preventDefault();
        wakeActiveLenis?.();
        lenis.scrollTo(lenis.targetScroll + deltaY, {
          programmatic: false,
          lerp: lenis.options.lerp,
        });
        return false;
      },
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
}) {
  const { enabled = true, deps = [] } = options || {};
  const wrapperRef = useRef<TWrapper | null>(null);
  const contentRef = useRef<TContent | null>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const wakeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!enabled || !wrapperRef.current) {
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
      }
      wakeRef.current = null;
      return;
    }

    const wrapper = wrapperRef.current;
    const content = contentRef.current || (wrapper.firstElementChild as HTMLElement) || wrapper;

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
    const rafController = attachOnDemandLenisRaf(lenis, wrapper);
    wakeRef.current = rafController.wake;
    lenis.resize();

    return () => {
      rafController.cleanup();
      lenis.destroy();
      lenisRef.current = null;
      wakeRef.current = null;
    };
  }, [enabled]);

  // Debounced dimension recalculation on content or message change (prevents layout thrashing during streaming)
  useEffect(() => {
    if (!lenisRef.current) return;
    const timer = setTimeout(() => {
      lenisRef.current?.resize();
    }, 90);
    return () => clearTimeout(timer);
  }, deps);

  const scrollToBottom = useCallback((immediate: boolean = false) => {
    if (lenisRef.current) {
      lenisRef.current.resize();
      const target = Math.max(0, lenisRef.current.limit);
      wakeRef.current?.();
      lenisRef.current.scrollTo(
        target,
        immediate
          ? { immediate: true, force: true }
          : {
              immediate: false,
              force: true,
              duration: 0.55,
              easing: (t: number) => 1 - Math.pow(1 - t, 3),
            }
      );
      if (wrapperRef.current && immediate) {
        wrapperRef.current.scrollTop = wrapperRef.current.scrollHeight;
      }
    } else if (wrapperRef.current) {
      if (immediate) {
        wrapperRef.current.scrollTop = wrapperRef.current.scrollHeight;
      } else {
        wrapperRef.current.scrollTo({
          top: wrapperRef.current.scrollHeight,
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
      const currentScroll = lenisRef.current ? lenisRef.current.scroll : wrapper.scrollTop;
      const maxScroll = lenisRef.current
        ? lenisRef.current.limit
        : Math.max(0, wrapper.scrollHeight - wrapper.clientHeight);
      const targetTop = Math.max(
        0,
        Math.min(maxScroll, currentScroll + (elRect.top - wrapperRect.top) - topOffset)
      );

      if (lenisRef.current) {
        lenisRef.current.resize();
        wakeRef.current?.();
        lenisRef.current.scrollTo(targetTop, { immediate });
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
    const safeTop = Math.max(0, Math.round(top));
    if (lenisRef.current) {
      lenisRef.current.resize();
      const clamped = Math.min(safeTop, Math.max(0, lenisRef.current.limit));
      wakeRef.current?.();
      lenisRef.current.scrollTo(clamped, { immediate, force: true });
      if (wrapperRef.current && immediate) {
        wrapperRef.current.scrollTop = clamped;
      }
    } else if (wrapperRef.current) {
      const maxScroll = Math.max(0, wrapperRef.current.scrollHeight - wrapperRef.current.clientHeight);
      const clamped = Math.min(safeTop, maxScroll);
      wrapperRef.current.scrollTo({
        top: clamped,
        behavior: immediate ? 'instant' : 'smooth',
      });
    }
  }, []);

  // Silence unused helper warning while preserving module API
  void wakeActiveLenis;

  return { wrapperRef, contentRef, lenisRef, scrollToBottom, scrollToElementTop, scrollToPosition };
}
