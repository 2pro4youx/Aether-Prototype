import { useEffect, RefObject } from 'react';

interface SmoothHoverHorizontalScrollOptions {
  /** Edge zone fraction (0..0.45) where hovering starts gently panning horizontally */
  edgeZoneRatio?: number;
  /** Maximum hover-pan speed in px per 60fps frame */
  maxHoverSpeed?: number;
  /** Wheel scroll sensitivity multiplier */
  wheelMultiplier?: number;
  /** Smooth lerp factor (0.05..0.35) for silky inertia */
  lerpFactor?: number;
  /** Enable/disable hover-edge auto-panning (wheel-to-horizontal always active when hovered) */
  enableEdgeHoverPan?: boolean;
  /** Toggle listener attachment (useful when the scroll bar mounts conditionally) */
  enabled?: boolean;
}

/**
 * Smoothly translates vertical mouse wheel scrolling into horizontal scrolling
 * while the cursor rests over a horizontally scrollable toolbar/bar, AND provides
 * gentle smooth edge-hover panning left/right so users can reach off-screen tiles effortlessly.
 */
export function useSmoothHoverHorizontalScroll<T extends HTMLElement>(
  ref: RefObject<T | null>,
  options: SmoothHoverHorizontalScrollOptions = {}
) {
  const {
    edgeZoneRatio = 0.22,
    maxHoverSpeed = 5.5,
    wheelMultiplier = 1.15,
    lerpFactor = 0.18,
    enableEdgeHoverPan = true,
    enabled = true,
  } = options;

  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;

    let rafId: number | null = null;
    let targetScrollLeft = el.scrollLeft;
    let isPointerInside = false;
    let hoverVelocity = 0;
    let wheelActive = false;
    let lastTimestamp = 0;

    const getMaxScroll = () => Math.max(0, el.scrollWidth - el.clientWidth);

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTimestamp = 0;
    };

    const tick = (now: number) => {
      const maxScroll = getMaxScroll();
      if (maxScroll <= 1) {
        wheelActive = false;
        hoverVelocity = 0;
        stopLoop();
        return;
      }

      const dt = lastTimestamp ? Math.min(32, now - lastTimestamp) / 16.6667 : 1;
      lastTimestamp = now;

      if (Math.abs(hoverVelocity) > 0.05 && isPointerInside) {
        targetScrollLeft = Math.max(0, Math.min(maxScroll, targetScrollLeft + hoverVelocity * dt));
      }

      const diff = targetScrollLeft - el.scrollLeft;
      if (Math.abs(diff) > 0.35) {
        el.scrollLeft += diff * Math.min(1, lerpFactor * dt);
        rafId = requestAnimationFrame(tick);
      } else {
        el.scrollLeft = targetScrollLeft;
        wheelActive = false;
        if (Math.abs(hoverVelocity) > 0.05 && isPointerInside) {
          rafId = requestAnimationFrame(tick);
        } else {
          stopLoop();
        }
      }
    };

    const startLoop = () => {
      if (rafId === null) {
        lastTimestamp = 0;
        rafId = requestAnimationFrame(tick);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      const maxScroll = getMaxScroll();
      if (maxScroll <= 1) return;

      // Normalize delta across pixel / line / page modes
      const unitScale = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? el.clientWidth * 0.8 : 1;
      const rawDelta =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX * unitScale : e.deltaY * unitScale;

      if (Math.abs(rawDelta) < 0.01) return;

      e.preventDefault();
      e.stopPropagation();

      if (!wheelActive) {
        targetScrollLeft = el.scrollLeft;
      }
      wheelActive = true;
      targetScrollLeft = Math.max(
        0,
        Math.min(maxScroll, targetScrollLeft + rawDelta * wheelMultiplier)
      );
      startLoop();
    };

    const handlePointerEnter = () => {
      isPointerInside = true;
      targetScrollLeft = el.scrollLeft;
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!enableEdgeHoverPan || e.pointerType === 'touch') return;
      const maxScroll = getMaxScroll();
      if (maxScroll <= 1) {
        hoverVelocity = 0;
        return;
      }

      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;

      const relX = (e.clientX - rect.left) / rect.width;
      if (relX < edgeZoneRatio && el.scrollLeft > 0.5) {
        const strength = (edgeZoneRatio - relX) / edgeZoneRatio;
        hoverVelocity = -Math.pow(strength, 1.45) * maxHoverSpeed;
        if (!wheelActive) targetScrollLeft = el.scrollLeft;
        startLoop();
      } else if (relX > 1 - edgeZoneRatio && el.scrollLeft < maxScroll - 0.5) {
        const strength = (relX - (1 - edgeZoneRatio)) / edgeZoneRatio;
        hoverVelocity = Math.pow(strength, 1.45) * maxHoverSpeed;
        if (!wheelActive) targetScrollLeft = el.scrollLeft;
        startLoop();
      } else {
        hoverVelocity = 0;
      }
    };

    const handlePointerLeave = () => {
      isPointerInside = false;
      hoverVelocity = 0;
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    el.addEventListener('pointerenter', handlePointerEnter, { passive: true });
    el.addEventListener('pointermove', handlePointerMove, { passive: true });
    el.addEventListener('pointerleave', handlePointerLeave, { passive: true });

    return () => {
      stopLoop();
      el.removeEventListener('wheel', handleWheel);
      el.removeEventListener('pointerenter', handlePointerEnter);
      el.removeEventListener('pointermove', handlePointerMove);
      el.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [ref, edgeZoneRatio, maxHoverSpeed, wheelMultiplier, lerpFactor, enableEdgeHoverPan, enabled]);
}
