import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ActiveTab } from '../types';
import { LOW_END_MODE_ATTR, LOW_END_MODE_CHANGE_EVENT } from '../utils/lowEndMode';

export const GLOW_MULTIPLIER_STORAGE_KEY = 'aether_glow_multiplier_v3';
export const GLOW_MULTIPLIER_CHANGE_EVENT = 'aether-glow-multiplier-change';
export const SPOTLIGHT_TRACK_FRAME_EVENT = 'aether-spotlight-track-frame';

interface UsePointerSpotlightEngineOptions {
  activeTabRef: React.MutableRefObject<ActiveTab>;
  windowBlurPhaseRef: React.MutableRefObject<'idle' | 'out' | 'hold' | 'in'>;
  invalidateCachedRectsRef: React.MutableRefObject<(() => void) | null>;
}

export function clampGlowMultiplier(val: number): number {
  if (!Number.isFinite(val)) return 0.95;
  return Math.max(0.15, Math.min(2.5, Math.round(val * 100) / 100));
}

export function usePointerSpotlightEngine({
  activeTabRef,
  windowBlurPhaseRef,
  invalidateCachedRectsRef,
}: UsePointerSpotlightEngineOptions) {
  const [glowMultiplier, setGlowMultiplier] = useState<number>(() => {
    const saved = localStorage.getItem(GLOW_MULTIPLIER_STORAGE_KEY);
    return saved ? clampGlowMultiplier(parseFloat(saved)) : 0.95;
  });
  const [isHudMounted, setIsHudMounted] = useState(false);
  const [isHudVisible, setIsHudVisible] = useState(false);
  const isHudMountedRef = useRef(false);
  isHudMountedRef.current = isHudMounted;
  const [isAdjustingGlow, setIsAdjustingGlow] = useState(false);

  const glowMultiplierRef = useRef(glowMultiplier);
  glowMultiplierRef.current = glowMultiplier;

  const isRightClickHeldRef = useRef(false);
  const dragStartYRef = useRef(0);
  const startMultiplierRef = useRef(0.95);
  const hasDraggedRef = useRef(false);
  const hideHudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountHudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerRafRef = useRef<number | null>(null);
  const lastPointerPosRef = useRef<{
    clientX: number;
    clientY: number;
    target: EventTarget | null;
    buttons?: number;
  } | null>(null);
  const activeHoverTileRef = useRef<HTMLElement | null>(null);
  const activeParentCardRef = useRef<HTMLElement | null>(null);
  const pressedTileRef = useRef<HTMLElement | null>(null);
  const pressedCandidateRef = useRef<HTMLElement | null>(null);
  const isLeftClickDownRef = useRef(false);
  const wasHoldTriggeredRef = useRef(false);
  const leftClickHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollGlowRafRef = useRef<number | null>(null);
  const subcardScrollRafRef = useRef<number | null>(null);
  const scrollFadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRestoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isGlobalScrollingRef = useRef(false);
  const clickedCardRef = useRef<HTMLElement | null>(null);

  const hudBadgeRef = useRef<HTMLSpanElement | null>(null);
  const hudInputRef = useRef<HTMLInputElement | null>(null);
  const hudRafRef = useRef<number | null>(null);

  const showHud = useCallback(() => {
    if (hideHudTimerRef.current) {
      clearTimeout(hideHudTimerRef.current);
      hideHudTimerRef.current = null;
    }
    if (unmountHudTimerRef.current) {
      clearTimeout(unmountHudTimerRef.current);
      unmountHudTimerRef.current = null;
    }
    if (!isHudMountedRef.current) {
      isHudMountedRef.current = true;
      setIsHudMounted(true);
      setIsHudVisible(false);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setIsHudVisible(true);
        });
      });
    } else {
      setIsHudVisible(true);
    }
  }, []);

  const dismissHud = useCallback((delayMs = 0) => {
    if (hideHudTimerRef.current) {
      clearTimeout(hideHudTimerRef.current);
      hideHudTimerRef.current = null;
    }
    if (unmountHudTimerRef.current) {
      clearTimeout(unmountHudTimerRef.current);
      unmountHudTimerRef.current = null;
    }
    if (delayMs <= 0) {
      setIsHudVisible(false);
      unmountHudTimerRef.current = setTimeout(() => {
        isHudMountedRef.current = false;
        setIsHudMounted(false);
      }, 300);
      return;
    }
    hideHudTimerRef.current = setTimeout(() => {
      setIsHudVisible(false);
      unmountHudTimerRef.current = setTimeout(() => {
        isHudMountedRef.current = false;
        setIsHudMounted(false);
      }, 300);
    }, delayMs);
  }, []);

  const updateGlowMultiplier = useCallback((val: number) => {
    const clamped = clampGlowMultiplier(val);
    document.documentElement.style.setProperty('--glow-opacity-multiplier', String(clamped));
    return clamped;
  }, []);

  useEffect(() => {
    updateGlowMultiplier(glowMultiplier);
  }, [glowMultiplier, updateGlowMultiplier]);

  useEffect(() => {
    const applyExternalGlow = (val: number) => {
      const clamped = clampGlowMultiplier(val);
      glowMultiplierRef.current = clamped;
      document.documentElement.style.setProperty('--glow-opacity-multiplier', String(clamped));
      setGlowMultiplier((prev) => (Math.abs(prev - clamped) < 0.001 ? prev : clamped));
      if (hudBadgeRef.current) {
        hudBadgeRef.current.textContent = `${Math.round(clamped * 100)}%`;
      }
      if (hudInputRef.current) {
        hudInputRef.current.value = String(clamped);
        const pct = Math.round(((clamped - 0.15) / 2.35) * 100);
        hudInputRef.current.style.background = `linear-gradient(to right, var(--palette-primary, #f59e0b) 0%, var(--palette-accent, #ef4444) ${pct}%, rgba(100, 116, 139, 0.25) ${pct}%)`;
      }
    };

    const onGlowEvent = (e: Event) => {
      const detail = (e as CustomEvent<number>).detail;
      if (typeof detail === 'number') {
        applyExternalGlow(detail);
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === GLOW_MULTIPLIER_STORAGE_KEY && e.newValue) {
        applyExternalGlow(parseFloat(e.newValue));
      }
    };

    window.addEventListener(GLOW_MULTIPLIER_CHANGE_EVENT, onGlowEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(GLOW_MULTIPLIER_CHANGE_EVENT, onGlowEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const triggerAllSurfacesGlowRipple = useCallback(
    (clientX: number, clientY: number, clickedTarget: HTMLElement | null = null) => {
      if (
        activeTabRef.current === 'lander' ||
        document.documentElement.hasAttribute(LOW_END_MODE_ATTR)
      ) {
        return;
      }

      try {
        const BASE_TEXTURE_PX = 220;
        const MAX_RIPPLE_SURFACES = 14;
        const MAX_CONCURRENT_WAVES_PER_CARD = 4;
        const winWidth = window.innerWidth;
        const winHeight = window.innerHeight;

        const maxCornerDist = Math.max(
          Math.hypot(clientX, clientY),
          Math.hypot(winWidth - clientX, clientY),
          Math.hypot(clientX, winHeight - clientY),
          Math.hypot(winWidth - clientX, winHeight - clientY)
        );
        const targetDiameter = Math.max(960, maxCornerDist * 2.15);
        const endScale = Math.min(
          26,
          Math.max(4.5, Math.round((targetDiameter / BASE_TEXTURE_PX) * 100) / 100)
        );

        const isEligibleSurface = (el: HTMLElement): boolean => {
          if (
            el instanceof HTMLInputElement ||
            el.tagName === 'INPUT' ||
            el.tagName === 'TEXTAREA' ||
            el.closest(
              '[data-no-ripple="true"], .aether-ide-surface, .onenote-editor-canvas, .gemini-chat-canvas, .eclipse-scroll-surface, [data-eclipse-scroll="true"], .floating-gemini-tile, .eclipse-chat-window, .eclipse-motion-surface, [data-motion-animating="true"], [data-size-animating="true"]'
            )
          ) {
            return false;
          }
          return true;
        };

        const rawSurfaces = Array.from(document.querySelectorAll<HTMLElement>('.liquid-glass'));
        const candidateSet = new Set<HTMLElement>();

        if (clickedTarget && clickedTarget.isConnected && isEligibleSurface(clickedTarget)) {
          const topHost =
            (clickedTarget.closest('.liquid-glass') as HTMLElement | null) || clickedTarget;
          if (isEligibleSurface(topHost)) {
            candidateSet.add(topHost);
          }
        }

        for (const el of rawSurfaces) {
          if (!isEligibleSurface(el)) continue;
          const parentGlass = el.parentElement?.closest('.liquid-glass');
          if (parentGlass && parentGlass !== el) continue;
          candidateSet.add(el);
        }

        if (candidateSet.size === 0) return;

        interface RippleMeasurement {
          card: HTMLElement;
          clickX: number;
          clickY: number;
          distSq: number;
          isClicked: boolean;
        }

        const measurements: RippleMeasurement[] = [];
        for (const card of candidateSet) {
          const rect = card.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          if (rect.bottom < 0 || rect.top > winHeight || rect.right < 0 || rect.left > winWidth) {
            continue;
          }

          const invScaleX = card.offsetWidth > 0 ? card.offsetWidth / rect.width : 1;
          const invScaleY = card.offsetHeight > 0 ? card.offsetHeight / rect.height : 1;
          const rawClickX = clientX - rect.left;
          const rawClickY = clientY - rect.top;
          const clampedX = Math.max(0, Math.min(rect.width, rawClickX));
          const clampedY = Math.max(0, Math.min(rect.height, rawClickY));
          const dx = rawClickX - clampedX;
          const dy = rawClickY - clampedY;
          const distSq = dx * dx + dy * dy;

          measurements.push({
            card,
            clickX: Math.round(rawClickX * invScaleX),
            clickY: Math.round(rawClickY * invScaleY),
            distSq,
            isClicked: Boolean(
              clickedTarget && (card === clickedTarget || card.contains(clickedTarget))
            ),
          });
        }

        if (measurements.length === 0) return;

        measurements.sort((a, b) => {
          if (a.isClicked !== b.isClicked) return a.isClicked ? -1 : 1;
          return a.distSq - b.distSq;
        });

        const targets = measurements.slice(0, MAX_RIPPLE_SURFACES);

        requestAnimationFrame(() => {
          for (const item of targets) {
            const { card, clickX, clickY } = item;
            if (!card.isConnected) continue;

            let clip = card.querySelector(':scope > .card-glow-ripple-clip') as HTMLSpanElement | null;
            if (!clip) {
              clip = document.createElement('span');
              clip.className = 'card-glow-ripple-clip';
              clip.setAttribute('aria-hidden', 'true');
              card.prepend(clip);
            }

            while (
              clip.childElementCount >= MAX_CONCURRENT_WAVES_PER_CARD &&
              clip.firstElementChild
            ) {
              clip.firstElementChild.remove();
            }

            const ripple = document.createElement('span');
            ripple.className = 'card-glow-ripple';
            ripple.style.left = `${clickX}px`;
            ripple.style.top = `${clickY}px`;
            ripple.style.setProperty('--ripple-end-scale', String(endScale));

            clip.appendChild(ripple);

            const hostClip = clip;
            const cleanup = () => {
              if (ripple.parentNode === hostClip) {
                hostClip.removeChild(ripple);
              }
              if (hostClip.childElementCount === 0 && hostClip.parentNode === card) {
                card.removeChild(hostClip);
              }
            };

            ripple.addEventListener('animationend', cleanup, { once: true });
            setTimeout(cleanup, 1020);
          }
        });
      } catch {
        // Graceful fallback
      }
    },
    [activeTabRef]
  );

  useEffect(() => {
    const isLowEndActive = () => document.documentElement.hasAttribute(LOW_END_MODE_ATTR);

    const handlePointerDown = (e: MouseEvent | PointerEvent) => {
      if (e.button === 2) {
        dismissHud(0);
      }

      if (activeTabRef.current === 'lander' || isLowEndActive()) {
        return;
      }

      if (e.button === 0) {
        if (leftClickHoldTimerRef.current) {
          clearTimeout(leftClickHoldTimerRef.current);
          leftClickHoldTimerRef.current = null;
        }
        isLeftClickDownRef.current = true;
        wasHoldTriggeredRef.current = false;

        const isInteractiveInput = Boolean(
          (e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]')
        );
        if (!isInteractiveInput) {
          const card = (e.target as HTMLElement | null)?.closest?.(
            '.liquid-glass-tile'
          ) as HTMLElement | null;
          if (
            card &&
            !card.classList.contains('no-lift') &&
            !card.closest('.onenote-editor-canvas')
          ) {
            card.classList.remove('card-rebound');
            pressedCandidateRef.current = card;

            const clickClientX = e.clientX;
            const clickClientY = e.clientY;
            leftClickHoldTimerRef.current = setTimeout(() => {
              if (isLeftClickDownRef.current && pressedCandidateRef.current === card) {
                wasHoldTriggeredRef.current = true;
                card.classList.add('card-pressed');
                pressedTileRef.current = card;

                const rect = card.getBoundingClientRect();
                const x = clickClientX - rect.left;
                const y = clickClientY - rect.top;
                const centerX = rect.width / 2;
                const centerY = rect.height / 2;
                const normX = Math.max(-1, Math.min(1, (x - centerX) / (centerX || 1)));
                const normY = Math.max(-1, Math.min(1, (y - centerY) / (centerY || 1)));
                const tiltX = Math.round(normY * 0.5 * 1000) / 1000;
                const tiltY = Math.round(-normX * 0.5 * 1000) / 1000;
                card.style.setProperty('--tilt-x', `${tiltX}deg`);
                card.style.setProperty('--tilt-y', `${tiltY}deg`);
              }
            }, 110);
          }
        }
      }

      if (e.button === 2) {
        const isInteractiveBlock = Boolean(
          (e.target as HTMLElement | null)?.closest?.(
            '[data-no-ripple="true"], .aether-ide-surface, [data-custom-context-menu="true"], .onenote-table-block, [data-table-block], [data-drawing-block], [data-diagram-block]'
          )
        );
        if (isInteractiveBlock) {
          return;
        }

        dismissHud(0);
        isRightClickHeldRef.current = true;
        dragStartYRef.current = e.clientY;
        startMultiplierRef.current = glowMultiplierRef.current;
        hasDraggedRef.current = false;

        const card = (e.target as HTMLElement | null)?.closest?.(
          '.liquid-glass, .liquid-glass-tile'
        ) as HTMLElement | null;
        clickedCardRef.current = card;
      }
    };

    const finishRightClick = (e: MouseEvent | PointerEvent) => {
      if (!isRightClickHeldRef.current) return;
      isRightClickHeldRef.current = false;
      document.body.classList.remove('glow-tuning-active', 'glow-rightclick-tuning');
      setIsAdjustingGlow(false);
      dismissHud(0);

      if (hasDraggedRef.current) {
        const finalVal = glowMultiplierRef.current;
        setGlowMultiplier(finalVal);
        localStorage.setItem(GLOW_MULTIPLIER_STORAGE_KEY, String(finalVal));
        window.dispatchEvent(new CustomEvent<number>(GLOW_MULTIPLIER_CHANGE_EVENT, { detail: finalVal }));
      } else if (activeTabRef.current !== 'lander') {
        const isInteractiveInput = (e.target as HTMLElement | null)?.closest?.(
          'input, textarea, select, a, button'
        );
        const isTable = Boolean(
          (e.target as HTMLElement | null)?.closest?.('.onenote-table-block, [data-table-block]')
        );
        if (!isInteractiveInput && !isTable) {
          triggerAllSurfacesGlowRipple(e.clientX, e.clientY, clickedCardRef.current);
        }
      }
      clickedCardRef.current = null;
    };

    const resolveTargetElement = (t: EventTarget | null): HTMLElement | null => {
      if (!t) return null;
      if (t instanceof HTMLElement) return t;
      if (t instanceof Element) return t as unknown as HTMLElement;
      return (t as Node).parentElement || null;
    };

    const handlePointerMove = (e: MouseEvent | PointerEvent) => {
      if ('pointerType' in e && e.pointerType === 'touch') {
        return;
      }
      if (isLowEndActive()) {
        return;
      }

      const isLander = activeTabRef.current === 'lander';
      const targetElem = resolveTargetElement(e.target);

      if (
        !isLander &&
        !isRightClickHeldRef.current &&
        targetElem?.closest?.('[data-drawing-block], [data-diagram-block], .eclipse-chat-window')
      ) {
        if (activeGlowChain.length > 0 && targetElem?.closest?.('.eclipse-chat-window')) {
          for (let i = 0; i < activeGlowChain.length; i++) {
            activeGlowChain[i].classList.remove('glow-hover-active');
          }
          activeGlowChain = [];
          activeHoverTileRef.current = null;
        }
        return;
      }

      if (!isLander && (e.buttons & 1) && !isRightClickHeldRef.current) {
        const isInteractiveInput = Boolean(
          targetElem?.closest?.('input, textarea, [contenteditable="true"]')
        );
        const tileUnderCursor = isInteractiveInput
          ? null
          : (targetElem?.closest?.('.liquid-glass-tile') as HTMLElement | null);

        if (tileUnderCursor !== pressedTileRef.current) {
          if (pressedTileRef.current) {
            pressedTileRef.current.classList.remove('card-pressed');
            pressedTileRef.current.style.setProperty('--tilt-x', '0deg');
            pressedTileRef.current.style.setProperty('--tilt-y', '0deg');
          }
          if (
            tileUnderCursor &&
            !tileUnderCursor.classList.contains('no-lift') &&
            !tileUnderCursor.closest('.onenote-editor-canvas, .gemini-chat-canvas, .eclipse-scroll-surface, [data-eclipse-scroll="true"]')
          ) {
            tileUnderCursor.classList.add('card-pressed');
            pressedTileRef.current = tileUnderCursor;
          } else {
            pressedTileRef.current = null;
          }
        }
      }

      if (!isLander && isRightClickHeldRef.current) {
        if (e.buttons !== undefined && !(e.buttons & 2)) {
          finishRightClick(e);
          return;
        }

        const deltaY = dragStartYRef.current - e.clientY;
        if (Math.abs(deltaY) > 2) {
          if (!hasDraggedRef.current) {
            hasDraggedRef.current = true;
            document.body.classList.add('glow-tuning-active', 'glow-rightclick-tuning');
            showHud();
            setIsAdjustingGlow(true);
          }
        }

        if (hasDraggedRef.current) {
          const change = deltaY / 150;
          const clamped = Math.max(
            0.15,
            Math.min(2.5, Math.round((startMultiplierRef.current + change) * 100) / 100)
          );
          glowMultiplierRef.current = clamped;

          document.documentElement.style.setProperty('--glow-opacity-multiplier', String(clamped));

          if (!hudRafRef.current) {
            hudRafRef.current = requestAnimationFrame(() => {
              hudRafRef.current = null;
              const cur = glowMultiplierRef.current;
              if (hudBadgeRef.current) {
                hudBadgeRef.current.textContent = `${Math.round(cur * 100)}%`;
              }
              if (hudInputRef.current) {
                hudInputRef.current.value = String(cur);
                const pct = Math.round(((cur - 0.15) / 2.35) * 100);
                hudInputRef.current.style.background = `linear-gradient(to right, var(--palette-primary, #f59e0b) 0%, var(--palette-accent, #ef4444) ${pct}%, rgba(100, 116, 139, 0.25) ${pct}%)`;
              }
            });
          }
        }

        return;
      }

      if (activeTabRef.current === 'lander') {
        return;
      }
      if (
        document.documentElement.hasAttribute('data-cards-dragging') ||
        windowBlurPhaseRef.current === 'out' ||
        windowBlurPhaseRef.current === 'hold'
      ) {
        return;
      }

      // Fast-exit when pointer moves inside Aether-Note / Gemini editor canvases (except explicit hover tiles)
      if (
        targetElem?.closest?.('.onenote-editor-canvas, .gemini-chat-canvas, .eclipse-scroll-surface, [data-eclipse-scroll="true"]') &&
        !targetElem?.closest?.('.onenote-page-tile, .onenote-section-tile, .gemini-chat-tile, .gemini-button-tile')
      ) {
        if (activeGlowChain.length > 0) {
          for (let i = 0; i < activeGlowChain.length; i++) {
            activeGlowChain[i].classList.remove('glow-hover-active');
          }
          activeGlowChain = [];
          activeHoverTileRef.current = null;
        }
        return;
      }

      lastPointerPosRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        target: e.target,
        buttons: e.buttons,
      };

      if (isGlobalScrollingRef.current) {
        if (pointerRafRef.current) {
          cancelAnimationFrame(pointerRafRef.current);
          pointerRafRef.current = null;
        }
        return;
      }

      if (!pointerRafRef.current) {
        pointerRafRef.current = requestAnimationFrame(() => {
          pointerRafRef.current = null;
          if (document.documentElement.hasAttribute('data-cards-dragging')) {
            return;
          }
          const pos = lastPointerPosRef.current;
          if (!pos) return;

          const targetEl = resolveTargetElement(pos.target);
          if (!targetEl) return;

          updateSpotlightForTarget(
            targetEl,
            pos.clientX,
            pos.clientY,
            pos.buttons ?? 0,
            false
          );
        });
      }
    };

    type LastPointerWrite = {
      lastX: number;
      lastY: number;
      lastShiftA: number;
      lastShiftB: number;
      lastAngle: number;
      cachedRect?: DOMRect;
      cachedW?: number;
      cachedH?: number;
      rectTs?: number;
    };
    const lastWriteMap = new WeakMap<HTMLElement, LastPointerWrite>();
    let rectEpoch = 0;
    let activeGlowChain: HTMLElement[] = [];
    let isTileTilted = false;

    const resolveEligibleGlowChain = (targetEl: HTMLElement | null): HTMLElement[] => {
      if (!targetEl) return [];
      const chain: HTMLElement[] = [];
      let cursor: HTMLElement | null = targetEl;

      while (cursor) {
        const rawTile = cursor.closest?.(
          '.liquid-glass-tile, .liquid-glass, .glow-button'
        ) as HTMLElement | null;
        if (!rawTile) break;

        const isDisallowed =
          rawTile.classList.contains('eclipse-chat-window') ||
          rawTile.classList.contains('floating-gemini-tile') ||
          rawTile.classList.contains('eclipse-motion-surface') ||
          rawTile.classList.contains('gemini-conv-tile') ||
          rawTile.classList.contains('notebook-deck-panel') ||
          rawTile.classList.contains('creation-frost-panel') ||
          rawTile.classList.contains('creator-studio-tile-disabled') ||
          rawTile.dataset.sizeAnimating === 'true' ||
          rawTile.dataset.motionAnimating === 'true' ||
          rawTile.classList.contains('onenote-editor-canvas') ||
          rawTile.classList.contains('gemini-chat-canvas') ||
          (Boolean(
            rawTile.closest(
              '.onenote-editor-canvas, .gemini-chat-canvas, .eclipse-scroll-surface, [data-eclipse-scroll="true"]'
            )
          ) &&
            !rawTile.classList.contains('onenote-page-tile') &&
            !rawTile.classList.contains('onenote-section-tile') &&
            !rawTile.classList.contains('gemini-chat-tile') &&
            !rawTile.classList.contains('gemini-button-tile'));

        if (!isDisallowed) {
          chain.push(rawTile);
        }
        cursor = rawTile.parentElement;
      }

      return chain;
    };

    const updateSpotlightForTarget = (
      targetEl: HTMLElement | null,
      clientX: number,
      clientY: number,
      buttons: number,
      forceFreshWrite: boolean
    ) => {
      const chain = resolveEligibleGlowChain(targetEl);
      const primaryTile = chain[0] ?? null;

      for (let i = 0; i < activeGlowChain.length; i++) {
        const prevEl = activeGlowChain[i];
        if (!chain.includes(prevEl)) {
          prevEl.classList.remove('glow-hover-active');
        }
      }
      for (let i = 0; i < chain.length; i++) {
        const nextEl = chain[i];
        if (!nextEl.classList.contains('glow-hover-active')) {
          nextEl.classList.add('glow-hover-active');
        }
      }

      if (activeHoverTileRef.current && activeHoverTileRef.current !== primaryTile) {
        if (isTileTilted) {
          activeHoverTileRef.current.style.setProperty('--tilt-x', '0deg');
          activeHoverTileRef.current.style.setProperty('--tilt-y', '0deg');
          isTileTilted = false;
        }
      }
      activeHoverTileRef.current = primaryTile;
      activeGlowChain = chain;

      if (chain.length === 0) return;

      const isTransitioning = document.documentElement.hasAttribute('data-window-transitioning');

      const measurements: Array<{
        tile: HTMLElement;
        rect: DOMRect;
        w: number;
        h: number;
        x: number;
        y: number;
      }> = [];

      const nowTs = performance.now();
      for (let i = 0; i < chain.length; i++) {
        const tile = chain[i];
        if (isTransitioning && tile.tagName !== 'NAV') continue;
        let cachedEntry = lastWriteMap.get(tile);
        const canReuseRect =
          !forceFreshWrite &&
          cachedEntry?.cachedRect &&
          cachedEntry.rectTs !== undefined &&
          cachedEntry.lastShiftA !== -2 &&
          rectEpoch === cachedEntry.lastAngle &&
          nowTs - cachedEntry.rectTs < 180;

        let rect: DOMRect;
        let layoutW: number;
        let layoutH: number;
        if (canReuseRect && cachedEntry?.cachedRect) {
          rect = cachedEntry.cachedRect;
          layoutW = cachedEntry.cachedW || rect.width || 1;
          layoutH = cachedEntry.cachedH || rect.height || 1;
        } else {
          rect = tile.getBoundingClientRect();
          layoutW = tile.offsetWidth || rect.width || 1;
          layoutH = tile.offsetHeight || rect.height || 1;
          if (!cachedEntry) {
            cachedEntry = {
              lastX: -9999,
              lastY: -9999,
              lastShiftA: -1,
              lastShiftB: -1,
              lastAngle: rectEpoch,
              cachedRect: rect,
              cachedW: layoutW,
              cachedH: layoutH,
              rectTs: nowTs,
            };
            lastWriteMap.set(tile, cachedEntry);
          } else {
            cachedEntry.cachedRect = rect;
            cachedEntry.cachedW = layoutW;
            cachedEntry.cachedH = layoutH;
            cachedEntry.rectTs = nowTs;
            cachedEntry.lastAngle = rectEpoch;
          }
        }

        const invScaleX = rect.width > 0 && layoutW > 0 ? layoutW / rect.width : 1;
        const invScaleY = rect.height > 0 && layoutH > 0 ? layoutH / rect.height : 1;
        const x = Math.round((clientX - rect.left) * invScaleX);
        const y = Math.round((clientY - rect.top) * invScaleY);
        measurements.push({
          tile,
          rect,
          w: layoutW,
          h: layoutH,
          x,
          y,
        });
      }

      for (let i = 0; i < measurements.length; i++) {
        const { tile, rect, w, h, x, y } = measurements[i];
        let prev = lastWriteMap.get(tile);
        if (!prev) {
          prev = {
            lastX: -9999,
            lastY: -9999,
            lastShiftA: -1,
            lastShiftB: -1,
            lastAngle: rectEpoch,
          };
          lastWriteMap.set(tile, prev);
        }

        if (forceFreshWrite || x !== prev.lastX || y !== prev.lastY) {
          prev.lastX = x;
          prev.lastY = y;
          tile.style.setProperty('--pointer-x', `${x}px`);
          tile.style.setProperty('--pointer-y', `${y}px`);
          const isGlowBtn = tile.classList.contains('glow-button');
          const glowBtnSpan = isGlowBtn
            ? (tile.querySelector(':scope > span') as HTMLElement | null)
            : null;
          if (glowBtnSpan) {
            glowBtnSpan.style.setProperty('--pointer-x', `${x}px`);
            glowBtnSpan.style.setProperty('--pointer-y', `${y}px`);
          }

          // Only mutate gradient color-shift variables on compact .glow-button controls;
          // larger glass panels & tiles keep a pre-rasterized gradient disc translated strictly via transform: translate3d
          if (isGlowBtn) {
            const nx = Math.max(0, Math.min(1, x / w));
            const ny = Math.max(0, Math.min(1, y / h));
            const shiftA = Math.round(
              (1 - nx) * (1 - ny) * 96 +
                nx * (1 - ny) * 58 +
                (1 - nx) * ny * 34 +
                nx * ny * 6
            );
            const shiftB = Math.round(
              (1 - nx) * (1 - ny) * 14 +
                nx * (1 - ny) * 62 +
                (1 - nx) * ny * 76 +
                nx * ny * 98
            );

            if (
              forceFreshWrite ||
              Math.abs(shiftA - prev.lastShiftA) >= 6 ||
              Math.abs(shiftB - prev.lastShiftB) >= 6
            ) {
              prev.lastShiftA = shiftA;
              prev.lastShiftB = shiftB;
              tile.style.setProperty('--glow-shift-a', `${shiftA}%`);
              tile.style.setProperty('--glow-shift-b', `${shiftB}%`);
              if (glowBtnSpan) {
                glowBtnSpan.style.setProperty('--glow-shift-a', `${shiftA}%`);
              }
            }

            if (rect.width > 0) {
              const ratio = Math.round(nx * 100) / 100;
              tile.style.setProperty('--pointer-ratio', String(ratio));
            }
          }
        }
      }

      if (primaryTile) {
        const isLeftClickHeld = Boolean(
          (buttons & 1) && primaryTile.classList.contains('card-pressed')
        );

        if (
          isLeftClickHeld &&
          !primaryTile.classList.contains('no-lift') &&
          !primaryTile.classList.contains('no-tilt') &&
          !primaryTile.closest('.onenote-editor-canvas, .gemini-chat-canvas')
        ) {
          const primaryRect = measurements[0].rect;
          const x = clientX - primaryRect.left;
          const y = clientY - primaryRect.top;
          const centerX = primaryRect.width / 2;
          const centerY = primaryRect.height / 2;
          const normX = Math.max(-1, Math.min(1, (x - centerX) / (centerX || 1)));
          const normY = Math.max(-1, Math.min(1, (y - centerY) / (centerY || 1)));

          const maxAngle = 0.5;
          const tiltX = Math.round(normY * maxAngle * 1000) / 1000;
          const tiltY = Math.round(-normX * maxAngle * 1000) / 1000;

          primaryTile.style.setProperty('--tilt-x', `${tiltX}deg`);
          primaryTile.style.setProperty('--tilt-y', `${tiltY}deg`);
          isTileTilted = true;
        } else if (isTileTilted) {
          primaryTile.style.setProperty('--tilt-x', '0deg');
          primaryTile.style.setProperty('--tilt-y', '0deg');
          isTileTilted = false;
        }
      }
    };

    const invalidateCachedRects = () => {
      rectEpoch += 1;
      if (activeTabRef.current === 'lander' || isLowEndActive()) return;
      if (
        document.documentElement.hasAttribute('data-cards-dragging') ||
        windowBlurPhaseRef.current !== 'idle'
      ) {
        return;
      }
      const pos = lastPointerPosRef.current;
      if (!pos) return;
      const hitEl = document.elementFromPoint(pos.clientX, pos.clientY) as HTMLElement | null;
      if (hitEl) {
        pos.target = hitEl;
        updateSpotlightForTarget(hitEl, pos.clientX, pos.clientY, 0, true);
      }
    };

    let clickGlowRaf1: number | null = null;
    let clickGlowSettleTimer: number | null = null;
    const handleClickInvalidateRect = (e: MouseEvent) => {
      rectEpoch += 1;
      if (activeTabRef.current === 'lander' || isLowEndActive()) return;
      if (
        document.documentElement.hasAttribute('data-cards-dragging') ||
        document.documentElement.hasAttribute('data-window-transitioning') ||
        windowBlurPhaseRef.current !== 'idle'
      ) {
        return;
      }
      const targetEl = resolveTargetElement(e.target);
      if (
        targetEl?.closest?.(
          '[data-onenote-canvas="true"], [data-eclipse-scroll="true"], .eclipse-chat-window'
        )
      ) {
        return;
      }
      if (e.clientX !== 0 || e.clientY !== 0) {
        lastPointerPosRef.current = {
          clientX: e.clientX,
          clientY: e.clientY,
          target: targetEl,
          buttons: e.buttons ?? 0,
        };
      }
      const refreshUnderPointer = () => {
        if (
          windowBlurPhaseRef.current !== 'idle' ||
          document.documentElement.hasAttribute('data-window-transitioning')
        ) {
          return;
        }
        const pos = lastPointerPosRef.current;
        if (!pos) return;
        const hitEl = document.elementFromPoint(pos.clientX, pos.clientY) as HTMLElement | null;
        if (hitEl) {
          pos.target = hitEl;
          updateSpotlightForTarget(hitEl, pos.clientX, pos.clientY, 0, true);
        }
      };
      if (clickGlowRaf1) cancelAnimationFrame(clickGlowRaf1);
      if (clickGlowSettleTimer) window.clearTimeout(clickGlowSettleTimer);
      clickGlowRaf1 = requestAnimationFrame(() => {
        clickGlowRaf1 = null;
        refreshUnderPointer();
      });
      clickGlowSettleTimer = window.setTimeout(() => {
        clickGlowSettleTimer = null;
        refreshUnderPointer();
      }, 250);
    };

    const syncGlowAfterScrollSettle = () => {
      scrollGlowRafRef.current = null;
      if (activeTabRef.current === 'lander' || isLowEndActive()) return;
      if (
        isGlobalScrollingRef.current ||
        document.documentElement.hasAttribute('data-cards-dragging') ||
        windowBlurPhaseRef.current !== 'idle'
      ) {
        return;
      }
      const pos = lastPointerPosRef.current;
      if (!pos) return;

      const hitEl = document.elementFromPoint(pos.clientX, pos.clientY) as HTMLElement | null;
      if (hitEl) {
        pos.target = hitEl;
        updateSpotlightForTarget(hitEl, pos.clientX, pos.clientY, pos.buttons ?? 0, true);
      }
    };

    const isSubcardScrollTarget = (target: EventTarget | null): target is HTMLElement => {
      if (!(target instanceof HTMLElement)) return false;
      if (
        target === document.documentElement ||
        target === document.body ||
        target.matches(
          '[data-eclipse-scroll="true"], .eclipse-scroll-surface, .onenote-scroll-stage, .gemini-chat-canvas'
        )
      ) {
        return false;
      }
      return Boolean(
        target.closest(
          '[data-dashboard-card], [data-dashboard-scroll="true"], [data-card-scroll-area="true"], .workspace-studio-panel, .notebook-deck-panel, .creation-frost-panel, .liquid-glass, .liquid-glass-tile'
        ) ||
          target.querySelector(
            '.liquid-glass-tile, .workspace-studio-subcard, .creator-studio-tile, .onenote-page-tile, .onenote-section-tile, .gemini-chat-tile'
          )
      );
    };

    const finishGlobalScrollFade = () => {
      scrollFadeTimerRef.current = null;
      if (!isGlobalScrollingRef.current) return;
      isGlobalScrollingRef.current = false;
      rectEpoch += 1;
      if (subcardScrollRafRef.current !== null) {
        cancelAnimationFrame(subcardScrollRafRef.current);
        subcardScrollRafRef.current = null;
      }
      if (scrollGlowRafRef.current !== null) {
        cancelAnimationFrame(scrollGlowRafRef.current);
      }
      scrollGlowRafRef.current = requestAnimationFrame(() => {
        scrollGlowRafRef.current = null;
        if (isGlobalScrollingRef.current) return;
        syncGlowAfterScrollSettle();
        if (scrollRestoreTimerRef.current !== null) {
          clearTimeout(scrollRestoreTimerRef.current);
        }
        document.documentElement.setAttribute('data-aether-scroll-restoring', 'true');
        document.documentElement.removeAttribute('data-aether-scrolling');
        scrollRestoreTimerRef.current = setTimeout(() => {
          scrollRestoreTimerRef.current = null;
          document.documentElement.removeAttribute('data-aether-scroll-restoring');
        }, 600);
      });
    };

    const scheduleScrollPointerTrack = () => {
      if (subcardScrollRafRef.current !== null) return;
      subcardScrollRafRef.current = requestAnimationFrame(() => {
        subcardScrollRafRef.current = null;
        if (
          activeTabRef.current === 'lander' ||
          isLowEndActive() ||
          isGlobalScrollingRef.current ||
          document.documentElement.hasAttribute('data-cards-dragging') ||
          windowBlurPhaseRef.current !== 'idle'
        ) {
          return;
        }
        const pos = lastPointerPosRef.current;
        if (!pos) return;
        const hitEl = document.elementFromPoint(pos.clientX, pos.clientY) as HTMLElement | null;
        if (hitEl) {
          pos.target = hitEl;
          updateSpotlightForTarget(hitEl, pos.clientX, pos.clientY, pos.buttons ?? 0, true);
        }
      });
    };

    const handleScrollGlow = (e: Event) => {
      if (activeTabRef.current === 'lander' || isLowEndActive()) return;

      // Scrolling inside subcards/cards keeps hover glow visible and actively tracking the cursor
      if (isSubcardScrollTarget(e.target) && !isGlobalScrollingRef.current) {
        rectEpoch += 1;
        scheduleScrollPointerTrack();
        return;
      }

      if (scrollRestoreTimerRef.current !== null) {
        clearTimeout(scrollRestoreTimerRef.current);
        scrollRestoreTimerRef.current = null;
      }
      if (!isGlobalScrollingRef.current) {
        isGlobalScrollingRef.current = true;
        rectEpoch += 1;
        if (document.documentElement.hasAttribute('data-aether-scroll-restoring')) {
          document.documentElement.removeAttribute('data-aether-scroll-restoring');
        }
        document.documentElement.setAttribute('data-aether-scrolling', 'true');
      }
      if (scrollFadeTimerRef.current !== null) {
        clearTimeout(scrollFadeTimerRef.current);
      }
      scrollFadeTimerRef.current = setTimeout(finishGlobalScrollFade, 150);
    };

    const handlePointerUp = (e: MouseEvent | PointerEvent) => {
      if (leftClickHoldTimerRef.current) {
        clearTimeout(leftClickHoldTimerRef.current);
        leftClickHoldTimerRef.current = null;
      }
      isLeftClickDownRef.current = false;
      const clickedCard = pressedCandidateRef.current;
      const wasHeld = wasHoldTriggeredRef.current;
      pressedCandidateRef.current = null;

      if (activeTabRef.current === 'lander') {
        return;
      }

      if (e.button === 2 || isRightClickHeldRef.current) {
        finishRightClick(e);
      }

      if (e.button === 0 && !wasHeld && clickedCard) {
        clickedCard.classList.remove('card-glow-surge');
        requestAnimationFrame(() => {
          if (!clickedCard.isConnected) return;
          clickedCard.classList.add('card-glow-surge');
          setTimeout(() => {
            clickedCard.classList.remove('card-glow-surge');
          }, 1000);
        });
      }

      if (e.button === 0 || !(e.buttons & 1)) {
        if (pressedTileRef.current) {
          const tile = pressedTileRef.current;
          const curTiltX = tile.style.getPropertyValue('--tilt-x') || '0deg';
          const curTiltY = tile.style.getPropertyValue('--tilt-y') || '0deg';
          tile.style.setProperty('--release-tilt-x', curTiltX);
          tile.style.setProperty('--release-tilt-y', curTiltY);
          tile.classList.remove('card-pressed', 'card-rebound');
          requestAnimationFrame(() => {
            if (!tile.isConnected) return;
            tile.classList.add('card-rebound');
            setTimeout(() => {
              tile.classList.remove('card-rebound');
              tile.style.setProperty('--tilt-x', '0deg');
              tile.style.setProperty('--tilt-y', '0deg');
            }, 420);
          });
          pressedTileRef.current = null;
        }
      }
    };

    const handlePointerCancel = () => {
      if (leftClickHoldTimerRef.current) {
        clearTimeout(leftClickHoldTimerRef.current);
        leftClickHoldTimerRef.current = null;
      }
      isLeftClickDownRef.current = false;
      pressedCandidateRef.current = null;
      wasHoldTriggeredRef.current = false;

      if (pressedTileRef.current) {
        const tile = pressedTileRef.current;
        const curTiltX = tile.style.getPropertyValue('--tilt-x') || '0deg';
        const curTiltY = tile.style.getPropertyValue('--tilt-y') || '0deg';
        tile.style.setProperty('--release-tilt-x', curTiltX);
        tile.style.setProperty('--release-tilt-y', curTiltY);
        tile.classList.remove('card-pressed', 'card-rebound');
        requestAnimationFrame(() => {
          if (!tile.isConnected) return;
          tile.classList.add('card-rebound');
          setTimeout(() => {
            tile.classList.remove('card-rebound');
            tile.style.setProperty('--tilt-x', '0deg');
            tile.style.setProperty('--tilt-y', '0deg');
          }, 420);
        });
        pressedTileRef.current = null;
      }
      if (activeHoverTileRef.current) {
        activeHoverTileRef.current.style.setProperty('--tilt-x', '0deg');
        activeHoverTileRef.current.style.setProperty('--tilt-y', '0deg');
      }
      if (activeParentCardRef.current) {
        activeParentCardRef.current.style.setProperty('--tilt-x', '0deg');
        activeParentCardRef.current.style.setProperty('--tilt-y', '0deg');
      }
      for (let i = 0; i < activeGlowChain.length; i++) {
        activeGlowChain[i].classList.remove('glow-hover-active');
      }
      activeGlowChain = [];
    };

    const handleContextMenu = (e: MouseEvent) => {
      const targetEl = resolveTargetElement(e.target);
      const isInput = targetEl?.closest?.('input, textarea');

      if (activeTabRef.current === 'lander') {
        if (!isInput) {
          e.preventDefault();
        }
        return;
      }

      const isInteractiveBlock = Boolean(
        targetEl?.closest?.(
          '.onenote-table-block, [data-table-block], [data-drawing-block], [data-diagram-block]'
        )
      );
      if (isInteractiveBlock) {
        e.preventDefault();
        return;
      }

      const isDashboardCard = Boolean(targetEl?.closest?.('[data-dashboard-card]'));
      if (isDashboardCard && !hasDraggedRef.current && !isInput) {
        e.preventDefault();
        return;
      }

      const isCustomMenuSurface = Boolean(
        targetEl?.closest?.('[data-custom-context-menu="true"], .aether-ide-surface')
      );
      if (isCustomMenuSurface) {
        // Let React onContextMenu handlers inside custom-menu surfaces (like Aether IDE Explorer) receive the event cleanly
        hasDraggedRef.current = false;
        return;
      }

      if (hasDraggedRef.current || !isInput) {
        e.preventDefault();
        e.stopPropagation();
        hasDraggedRef.current = false;
      }
    };

    invalidateCachedRectsRef.current = invalidateCachedRects;

    let lastFrameTrackTs = 0;
    let motionTrackRafId: number | null = null;
    const handleTrackMotionFrame = (event?: Event) => {
      if (
        !lastPointerPosRef.current ||
        activeTabRef.current === 'lander' ||
        isLowEndActive() ||
        windowBlurPhaseRef.current !== 'idle' ||
        document.documentElement.hasAttribute('data-cards-dragging')
      ) {
        return;
      }
      const force = Boolean((event as CustomEvent<{ force?: boolean }> | undefined)?.detail?.force);
      if (motionTrackRafId !== null) return;
      const now = performance.now();
      if (!force && now - lastFrameTrackTs < 28) return;
      motionTrackRafId = requestAnimationFrame(() => {
        motionTrackRafId = null;
        lastFrameTrackTs = performance.now();
        invalidateCachedRects();
      });
    };

    let spotlightListenersAttached = false;
    const attachSpotlightListeners = () => {
      if (spotlightListenersAttached) return;
      spotlightListenersAttached = true;
      window.addEventListener('pointerdown', handlePointerDown, { capture: true });
      window.addEventListener('pointerover', handlePointerMove, { capture: true, passive: true });
      window.addEventListener('pointermove', handlePointerMove, { capture: true, passive: true });
      window.addEventListener('click', handleClickInvalidateRect, { capture: true, passive: true });
      window.addEventListener('scroll', handleScrollGlow, { capture: true, passive: true });
      window.addEventListener('resize', invalidateCachedRects, { passive: true });
      window.addEventListener(SPOTLIGHT_TRACK_FRAME_EVENT, handleTrackMotionFrame, { passive: true });
      window.addEventListener('pointerup', handlePointerUp, { capture: true });
      window.addEventListener('pointercancel', handlePointerCancel, { capture: true });
      window.addEventListener('blur', handlePointerCancel);
      document.addEventListener('mouseleave', handlePointerCancel);
    };

    const detachSpotlightListeners = () => {
      if (!spotlightListenersAttached) return;
      spotlightListenersAttached = false;
      if (motionTrackRafId !== null) {
        cancelAnimationFrame(motionTrackRafId);
        motionTrackRafId = null;
      }
      window.removeEventListener('pointerdown', handlePointerDown, { capture: true });
      window.removeEventListener('pointerover', handlePointerMove, { capture: true });
      window.removeEventListener('pointermove', handlePointerMove, { capture: true });
      window.removeEventListener('click', handleClickInvalidateRect, { capture: true });
      window.removeEventListener('scroll', handleScrollGlow, { capture: true });
      window.removeEventListener('resize', invalidateCachedRects);
      window.removeEventListener(SPOTLIGHT_TRACK_FRAME_EVENT, handleTrackMotionFrame);
      window.removeEventListener('pointerup', handlePointerUp, { capture: true });
      window.removeEventListener('pointercancel', handlePointerCancel, { capture: true });
      window.removeEventListener('blur', handlePointerCancel);
      document.removeEventListener('mouseleave', handlePointerCancel);
    };

    const handleLowEndModeChange = (e: Event) => {
      const enabled = (e as CustomEvent<boolean>).detail;
      if (enabled) {
        handlePointerCancel();
        if (pointerRafRef.current) {
          cancelAnimationFrame(pointerRafRef.current);
          pointerRafRef.current = null;
        }
        if (scrollGlowRafRef.current) {
          cancelAnimationFrame(scrollGlowRafRef.current);
          scrollGlowRafRef.current = null;
        }
        if (subcardScrollRafRef.current) {
          cancelAnimationFrame(subcardScrollRafRef.current);
          subcardScrollRafRef.current = null;
        }
        detachSpotlightListeners();
      } else {
        attachSpotlightListeners();
      }
    };

    if (!isLowEndActive()) {
      attachSpotlightListeners();
    }

    window.addEventListener(LOW_END_MODE_CHANGE_EVENT, handleLowEndModeChange);
    window.addEventListener('contextmenu', handleContextMenu, { capture: true });

    return () => {
      invalidateCachedRectsRef.current = null;
      window.removeEventListener(LOW_END_MODE_CHANGE_EVENT, handleLowEndModeChange);
      detachSpotlightListeners();
      window.removeEventListener('contextmenu', handleContextMenu, { capture: true });
      if (hideHudTimerRef.current) clearTimeout(hideHudTimerRef.current);
      if (unmountHudTimerRef.current) clearTimeout(unmountHudTimerRef.current);
      if (hudRafRef.current) cancelAnimationFrame(hudRafRef.current);
      if (leftClickHoldTimerRef.current) clearTimeout(leftClickHoldTimerRef.current);
      if (scrollGlowRafRef.current) cancelAnimationFrame(scrollGlowRafRef.current);
      if (subcardScrollRafRef.current) cancelAnimationFrame(subcardScrollRafRef.current);
      if (scrollFadeTimerRef.current) {
        clearTimeout(scrollFadeTimerRef.current);
        scrollFadeTimerRef.current = null;
      }
      if (scrollRestoreTimerRef.current) {
        clearTimeout(scrollRestoreTimerRef.current);
        scrollRestoreTimerRef.current = null;
      }
      isGlobalScrollingRef.current = false;
      document.documentElement.removeAttribute('data-aether-scrolling');
      document.documentElement.removeAttribute('data-aether-scroll-restoring');
      if (pointerRafRef.current) cancelAnimationFrame(pointerRafRef.current);
      if (clickGlowRaf1) cancelAnimationFrame(clickGlowRaf1);
      if (clickGlowSettleTimer) window.clearTimeout(clickGlowSettleTimer);
    };
  }, [activeTabRef, dismissHud, invalidateCachedRectsRef, showHud, triggerAllSurfacesGlowRipple, windowBlurPhaseRef]);

  return {
    glowMultiplier,
    glowMultiplierRef,
    setGlowMultiplier,
    updateGlowMultiplier,
    isHudMounted,
    isHudVisible,
    setIsHudVisible,
    isAdjustingGlow,
    setIsAdjustingGlow,
    isRightClickHeldRef,
    isHudMountedRef,
    hideHudTimerRef,
    unmountHudTimerRef,
    hudBadgeRef,
    hudInputRef,
    showHud,
    dismissHud,
  };
}
