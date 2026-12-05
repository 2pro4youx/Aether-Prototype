import { useEffect, useRef, useCallback } from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

let activeLenisInstance: Lenis | null = null;
let wakeActiveLenis: (() => void) | null = null;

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
 * with zero-idle-cost on-demand RAF scheduling.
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
