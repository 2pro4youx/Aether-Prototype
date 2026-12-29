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
  let lastFrameTs = 0;
  let virtualClock = performance.now();
  let destroyed = false;

  // Keep Lenis's internal clock synchronized with our clamped virtual clock so waking from idle
  // NEVER injects a multi-second deltaTime spike (which caused 1-frame teleport jitter).
  const syncClockForIdleWake = () => {
    lastFrameTs = 0;
    (lenis as any).time = virtualClock;
  };

  const tick = (time: number) => {
    if (destroyed) {
      rafId = null;
      return;
    }

    // Clamp every frame delta to <= 34ms so idle wakes, tab switches, or brief GC pauses
    // NEVER cause sudden scroll jumps or lurches.
    const dt = lastFrameTs > 0 ? Math.min(34, Math.max(1, time - lastFrameTs)) : 16.6667;
    lastFrameTs = time;
    virtualClock += dt;
    lenis.raf(virtualClock);

    const stillMoving =
      Boolean(lenis.isScrolling) ||
      Math.abs(lenis.velocity || 0) > 0.004 ||
      Math.abs((lenis.targetScroll ?? 0) - (lenis.animatedScroll ?? 0)) > 0.18;

    if (stillMoving || performance.now() - lastWakeTime < 160) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
      lastFrameTs = 0;
    }
  };

  const wake = () => {
    if (destroyed) return;
    lastWakeTime = performance.now();
    if (rafId === null) {
      syncClockForIdleWake();
      rafId = requestAnimationFrame(tick);
    }
  };

  // Wrap lenis.scrollTo so programmatic scrolls always sync the clock and wake the RAF loop cleanly
  const originalScrollTo = lenis.scrollTo.bind(lenis);
  (lenis as any).scrollTo = (...args: Parameters<Lenis['scrollTo']>) => {
    if (rafId === null && !destroyed) {
      syncClockForIdleWake();
    }
    const res = originalScrollTo(...args);
    wake();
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

  const onWheelWake = (e: WheelEvent) => {
    if (
      target === window &&
      e.target instanceof Element &&
      e.target.closest('.aether-notebook-root, [data-chat-scroll-container="true"], [data-lenis-prevent]')
    ) {
      return;
    }
    wake();
  };

  // Capture phase ensures wake() syncs the clock BEFORE Lenis's bubble-phase VirtualScroll listener runs
  target.addEventListener('wheel', onWheelWake as EventListener, { capture: true, passive: true });
  target.addEventListener('touchstart', wake, { capture: true, passive: true });
  target.addEventListener('touchmove', wake, { capture: true, passive: true });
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
      target.removeEventListener('wheel', onWheelWake as EventListener, { capture: true });
      target.removeEventListener('touchstart', wake, { capture: true });
      target.removeEventListener('touchmove', wake, { capture: true });
      target.removeEventListener('scroll', wake);
      if (target === window) {
        window.removeEventListener('keydown', onKeyDown);
      }
    },
  };
}

/**
 * Checks whether an element (outside the Dashboard) is inside a genuinely scrollable
 * nested vertical container that still has scroll room in the wheel direction.
 */
function hasScrollableNestedAncestorInDir(startEl: HTMLElement | null, deltaY: number): boolean {
  let node: HTMLElement | null = startEl;
  const docEl = document.documentElement;
  const body = document.body;
  while (node && node !== docEl && node !== body) {
    const maxScroll = node.scrollHeight - node.clientHeight;
    if (maxScroll > 3) {
      const overflowY = window.getComputedStyle(node).overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') {
        const canScrollInDir =
          (deltaY > 0 && node.scrollTop < maxScroll - 1) ||
          (deltaY < 0 && node.scrollTop > 1);
        if (canScrollInDir) return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

/**
 * useSmoothScroll
 * Implements Studio Freight / Darkroom Engineering Lenis for ultra-smooth momentum scrolling
 * with zero-idle-cost on-demand RAF scheduling and smart Dashboard card scroll arbitration.
 */
export function useSmoothScroll(enabled: boolean = true) {
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    // If smooth scrolling is disabled by user setting or Low-End Mode
    if (!enabled) {
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
      }
      activeLenisInstance = null;
      wakeActiveLenis = null;
      document.documentElement.classList.remove(
        'lenis',
        'lenis-smooth',
        'lenis-stopped',
        'smooth-scroll'
      );

      // Zero-RAF native wheel arbitration on Dashboard when Lenis is off (e.g. Low-End Mode):
      // Keeps active page wheel momentum gliding cleanly past scrollable cards instead of snagging,
      // and releases card boundaries promptly so page scrolling never feels stuck.
      let nativeIntent: 'idle' | 'page' | 'card' = 'idle';
      let nativeLockedCard: HTMLElement | null = null;
      let lastNativePageScrollAt = 0;
      let lastNativeCardScrollAt = 0;
      let lastNativeWindowScrollAt = 0;

      const normalizeWheelDeltaY = (ev: WheelEvent): number => {
        if (ev.deltaMode === 1) return ev.deltaY * 36;
        if (ev.deltaMode === 2) return ev.deltaY * window.innerHeight;
        return ev.deltaY;
      };

      const onNativeWindowScroll = () => {
        lastNativeWindowScrollAt = performance.now();
      };

      const onNativePointerMove = (e: PointerEvent) => {
        if (nativeLockedCard && e.target instanceof Node && !nativeLockedCard.contains(e.target)) {
          nativeLockedCard = null;
          if (nativeIntent === 'card') {
            nativeIntent = 'idle';
          }
        }
      };

      const onNativeWheel = (wheelEv: WheelEvent) => {
        if (wheelEv.ctrlKey || wheelEv.shiftKey || wheelEv.defaultPrevented) return;
        const dy = normalizeWheelDeltaY(wheelEv);
        if (dy === 0 || Math.abs(wheelEv.deltaX) > Math.abs(wheelEv.deltaY)) return;

        const targetEl =
          wheelEv.target instanceof HTMLElement
            ? wheelEv.target
            : (wheelEv.target as Node | null)?.parentElement || null;
        if (!targetEl) return;
        if (!targetEl.closest('[data-dashboard-root="true"]')) return;
        if (targetEl.closest('[data-lenis-prevent], .lenis-prevent')) return;

        const now = performance.now();
        const cardScrollEl = targetEl.closest('[data-dashboard-scroll="true"]') as HTMLElement | null;

        const forwardToWindow = () => {
          nativeIntent = 'page';
          nativeLockedCard = null;
          lastNativePageScrollAt = now;
          lastDashboardPageScrollAtGlobal = now;
        };

        if (!cardScrollEl) {
          forwardToWindow();
          return;
        }

        const maxScroll = Math.max(0, cardScrollEl.scrollHeight - cardScrollEl.clientHeight);
        if (maxScroll <= 3) {
          forwardToWindow();
          return;
        }

        const isPageMomentumActive =
          (nativeIntent === 'page' && now - lastNativePageScrollAt < 520) ||
          (nativeIntent !== 'card' && now - lastNativeWindowScrollAt < 260);

        if (isPageMomentumActive) {
          forwardToWindow();
          if (wheelEv.cancelable) {
            wheelEv.preventDefault();
            window.scrollBy(0, dy);
          }
          return;
        }

        const currentTop = cardScrollEl.scrollTop;
        const canScrollInDir =
          (dy > 0 && currentTop < maxScroll - 0.5) || (dy < 0 && currentTop > 0.5);

        if (canScrollInDir) {
          nativeIntent = 'card';
          nativeLockedCard = cardScrollEl;
          lastNativeCardScrollAt = now;
          return;
        }

        if (
          nativeIntent === 'card' &&
          nativeLockedCard === cardScrollEl &&
          now - lastNativeCardScrollAt < 160
        ) {
          if (wheelEv.cancelable) wheelEv.preventDefault();
          return;
        }

        forwardToWindow();
      };

      window.addEventListener('scroll', onNativeWindowScroll, { passive: true });
      window.addEventListener('pointermove', onNativePointerMove, { capture: true, passive: true });
      window.addEventListener('wheel', onNativeWheel, { passive: false });

      return () => {
        window.removeEventListener('scroll', onNativeWindowScroll);
        window.removeEventListener('pointermove', onNativePointerMove, { capture: true });
        window.removeEventListener('wheel', onNativeWheel);
      };
    }

    // Smart Intent-Aware Dashboard Scroll Arbitration:
    // 1. Page-scroll momentum glides seamlessly past scrollable cards without stopping or snagging.
    // 2. Deliberately scrolling inside a scrollable card glides smoothly, then releases cleanly to the
    //    Dashboard page shortly after hitting the top/bottom boundary so scrolling never feels stuck.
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
      const dt = smoothCardLastTs ? Math.min(34, Math.max(4, ts - smoothCardLastTs)) : 16.67;
      smoothCardLastTs = ts;

      const maxScroll = Math.max(0, smoothCardEl.scrollHeight - smoothCardEl.clientHeight);
      smoothCardTarget = Math.max(0, Math.min(maxScroll, smoothCardTarget));
      const diff = smoothCardTarget - smoothCardCurrent;
      if (Math.abs(diff) <= 0.25) {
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
    // NOTE: allowNestedScroll is intentionally false so Lenis's internal hasNestedScroll never
    // blocks page scroll on 1-2px subpixel overflow or overscroll-behavior: contain boundaries.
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
      allowNestedScroll: false,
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

        // Ignore wheel events inside open modals/popovers marked with data-lenis-prevent
        if (targetEl.closest('[data-lenis-prevent], .lenis-prevent')) return true;

        // Aether-Notebook and dedicated chat scroll containers manage their own scrolling cleanly
        if (targetEl.closest('.aether-notebook-root, [data-chat-scroll-container="true"]')) {
          return false;
        }

        const isInDashboard = Boolean(targetEl.closest('[data-dashboard-root="true"]'));
        if (!isInDashboard) {
          // Outside Dashboard, yield cleanly to nested vertical scroll boxes ONLY when they can scroll in this direction
          if (hasScrollableNestedAncestorInDir(targetEl, deltaY)) {
            return false;
          }
          return true;
        }

        const now = performance.now();
        const cardScrollEl = targetEl.closest('[data-dashboard-scroll="true"]') as HTMLElement | null;

        const continuePageScroll = () => {
          stopCardSmoothScroll();
          intentMode = 'page';
          lockedCardEl = null;
          lastPageScrollAt = now;
          lastDashboardPageScrollAtGlobal = now;
          return true;
        };

        // 1) Scrolling over Dashboard background, card headers, borders, or non-scrollable regions -> Page scroll
        if (!cardScrollEl) {
          // If cursor is over a non-Dashboard-marked textarea that genuinely overflows in this direction, yield cleanly
          if (targetEl.tagName === 'TEXTAREA') {
            const ta = targetEl as HTMLTextAreaElement;
            const taMax = Math.max(0, ta.scrollHeight - ta.clientHeight);
            const isPageMomActive =
              (intentMode === 'page' && now - lastPageScrollAt < 650) ||
              Math.abs(lenis.velocity || 0) > 0.15;
            if (!isPageMomActive && taMax > 3) {
              const canTaScroll =
                (deltaY > 0 && ta.scrollTop < taMax - 0.5) ||
                (deltaY < 0 && ta.scrollTop > 0.5);
              if (canTaScroll) {
                intentMode = 'card';
                lockedCardEl = ta;
                lastCardScrollAt = now;
                driveCardSmoothScroll(ta, deltaY);
                if (wheelEv.cancelable) wheelEv.preventDefault();
                return false;
              }
            }
          }
          return continuePageScroll();
        }

        const maxScroll = Math.max(0, cardScrollEl.scrollHeight - cardScrollEl.clientHeight);
        const hasOverflow = maxScroll > 3;

        // 2) Card list fits completely without scrolling -> pass straight through to Dashboard page
        if (!hasOverflow) {
          return continuePageScroll();
        }

        // 3) Seamless Page-Scroll Pass-Through: while the Dashboard page is actively scrolling,
        //    cards gliding beneath the cursor NEVER stop or hijack page momentum
        const isPageMomentumActive =
          (intentMode === 'page' && now - lastPageScrollAt < 650) ||
          Math.abs(lenis.velocity || 0) > 0.15;

        if (isPageMomentumActive) {
          return continuePageScroll();
        }

        const currentTop =
          smoothCardEl === cardScrollEl && smoothCardRaf !== null
            ? smoothCardTarget
            : cardScrollEl.scrollTop;
        const canScrollUp = currentTop > 0.5;
        const canScrollDown = currentTop < maxScroll - 0.5;
        const canScrollInDir = (deltaY > 0 && canScrollDown) || (deltaY < 0 && canScrollUp);

        // 4) Scrollable card has room in the wheel direction -> smooth card scroll
        if (canScrollInDir) {
          intentMode = 'card';
          lockedCardEl = cardScrollEl;
          lastCardScrollAt = now;
          driveCardSmoothScroll(cardScrollEl, deltaY);
          if (wheelEv.cancelable) wheelEv.preventDefault();
          return false;
        }

        // 5) Card is at top/bottom boundary: briefly absorb lingering trackpad tail (220ms) after an
        //    active card scroll, then release smoothly to Dashboard page scroll so it NEVER feels stuck.
        if (intentMode === 'card' && lockedCardEl === cardScrollEl && now - lastCardScrollAt < 220) {
          if (wheelEv.cancelable) wheelEv.preventDefault();
          return false;
        }

        return continuePageScroll();
      },
      prevent: (node: HTMLElement) => {
        return (
          node.hasAttribute('data-lenis-prevent') ||
          node.hasAttribute('data-onenote-root') ||
          node.classList.contains('lenis-prevent') ||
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
        if (lenis.isScrolling === 'smooth' || Math.abs(lenis.targetScroll - lenis.animatedScroll) > 0.5) {
          lenis.dimensions.resize();
        } else {
          lenis.resize();
        }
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
  const prevResetKeyRef = useRef<string | number | undefined>(resetKey);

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
      naiveDimensions: true,
      infinite: false,
      autoResize: false,
      overscroll: false,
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
    boundWrapperRef.current = wrapper;
    wrapper.classList.remove('lenis-stopped');
    const rafController = attachOnDemandLenisRaf(lenis, wrapper);
    wakeRef.current = rafController.wake;

    // Observe dynamic size changes (new messages, expanded markdown, loaded images) to keep lenis.limit exact
    // without wiping active scroll momentum or forcing a synchronous mount-time layout read.
    let resizeRaf: number | null = requestAnimationFrame(() => {
      resizeRaf = null;
      lenis.resize();
    });
    const scheduleResize = () => {
      if (wrapper.closest('[data-size-animating="true"]')) return;
      if (resizeRaf !== null) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = null;
        if (wrapper.closest('[data-size-animating="true"]')) return;
        if (
          lenis.isScrolling === 'smooth' ||
          Math.abs(lenis.targetScroll - lenis.animatedScroll) > 0.5
        ) {
          lenis.dimensions.resize();
        } else {
          lenis.resize();
        }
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
  }, [enabled]);

  // Reset active scroll momentum smoothly on workspace/chat switch without tearing down Lenis & ResizeObserver.
  // Never call lenis.stop() here because .lenis-stopped adds overflow: clip, locking scrolling and breaking flex min-height.
  useEffect(() => {
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;
    const lenis = lenisRef.current;
    if (!lenis) return;
    lenis.scrollTo(wrapperRef.current?.scrollTop ?? 0, { immediate: true, force: true });
    wrapperRef.current?.classList.remove('lenis-stopped');
  }, [resetKey]);

  // Debounced dimension recalculation on content or message change (never interrupts active glide)
  useEffect(() => {
    if (!lenisRef.current) return;
    const timer = setTimeout(() => {
      const lenis = lenisRef.current;
      if (!lenis) return;
      if (
        lenis.isScrolling === 'smooth' ||
        Math.abs(lenis.targetScroll - lenis.animatedScroll) > 0.5
      ) {
        lenis.dimensions.resize();
      } else {
        lenis.resize();
      }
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
      if (!immediate || Math.abs(lenis.limit - domMax) > 2) {
        lenis.resize();
      }
      const target = Math.max(domMax, lenis.limit);
      wakeRef.current?.();
      if (immediate) {
        if (Math.abs(wrapper.scrollTop - target) > 2 || Math.abs(lenis.scroll - target) > 2) {
          lenis.scrollTo(target, { immediate: true, force: true });
          wrapper.scrollTop = target;
        }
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
        if (Math.abs(wrapper.scrollTop - domMax) > 2) {
          wrapper.scrollTop = domMax;
        }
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
      if (!immediate || Math.abs(lenis.limit - domMax) > 2) {
        lenis.resize();
      }
      const clamped = Math.min(safeTop, Math.max(domMax, lenis.limit));
      wakeRef.current?.();
      if (!immediate || Math.abs(wrapper.scrollTop - clamped) > 2 || Math.abs(lenis.scroll - clamped) > 2) {
        lenis.scrollTo(clamped, { immediate, force: true });
        if (immediate) {
          wrapper.scrollTop = clamped;
        }
      }
    } else {
      const clamped = Math.min(safeTop, domMax);
      if (!immediate || Math.abs(wrapper.scrollTop - clamped) > 2) {
        wrapper.scrollTo({
          top: clamped,
          behavior: immediate ? 'instant' : 'smooth',
        });
      }
    }
  }, []);

  // Silence unused helper warning while preserving module API
  void wakeActiveLenis;

  return { wrapperRef, contentRef, lenisRef, scrollToBottom, scrollToElementTop, scrollToPosition };
}
