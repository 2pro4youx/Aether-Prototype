import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ColorPalette } from '../types';
import {
  isDestructiveTarget,
  isEditableElement,
  isElementDisabledOrHidden,
  NightcoreMouseConfig,
  resolveNightcoreTarget,
  setNightcoreMouseConfig,
} from '../utils/nightcoreMouse';

interface NightcoreMouseControllerProps {
  config: NightcoreMouseConfig;
  activePalette: ColorPalette;
  darkMode: boolean;
}

const RING_RADIUS = 16;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const SCROLL_COOLDOWN_MS = 500;
const TYPING_COOLDOWN_MS = 1100;
const MANUAL_POINTER_COOLDOWN_MS = 380;
const JITTER_TOLERANCE_PX = 12;

export const NightcoreMouseController: React.FC<NightcoreMouseControllerProps> = React.memo(
  ({ config, activePalette, darkMode }) => {
    const configRef = useRef(config);
    configRef.current = config;

    const paletteRef = useRef(activePalette);
    paletteRef.current = activePalette;

    const ringWrapperRef = useRef<HTMLDivElement | null>(null);
    const progressCircleRef = useRef<SVGCircleElement | null>(null);
    const pulseRingRef = useRef<HTMLDivElement | null>(null);
    const shieldBadgeRef = useRef<HTMLDivElement | null>(null);
    const labelRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      if (!config.enabled) return;

      let activeTarget: HTMLElement | null = null;
      let lockedTarget: HTMLElement | null = null;
      let dwellStartAt = 0;
      let anchorX = 0;
      let anchorY = 0;
      let pointerX = -999;
      let pointerY = -999;
      let isShieldedHover = false;
      let suppressUntil = 0;
      let typingPauseUntil = 0;
      let modifierHeld = false;
      let rafId: number | null = null;
      let pulseTimer: number | null = null;
      let hasUserMovedPointer = false;

      const hideVisuals = () => {
        if (ringWrapperRef.current) {
          ringWrapperRef.current.style.opacity = '0';
        }
        if (progressCircleRef.current) {
          progressCircleRef.current.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;
        }
        if (shieldBadgeRef.current) {
          shieldBadgeRef.current.style.opacity = '0';
        }
      };

      const stopRaf = () => {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      };

      const cancelDwell = (lockCurrent = false) => {
        if (lockCurrent && activeTarget) {
          lockedTarget = activeTarget;
        }
        activeTarget = null;
        isShieldedHover = false;
        dwellStartAt = 0;
        stopRaf();
        hideVisuals();
      };

      const showPulseAt = (x: number, y: number) => {
        const pulseEl = pulseRingRef.current;
        if (!pulseEl || !configRef.current.showVisualRing) return;
        if (pulseTimer !== null) {
          window.clearTimeout(pulseTimer);
          pulseTimer = null;
        }
        pulseEl.style.transition = 'none';
        pulseEl.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(0.55)`;
        pulseEl.style.opacity = '0.95';
        // Force style commit for crisp expansion ripple
        void pulseEl.offsetWidth;
        pulseEl.style.transition =
          'transform 340ms cubic-bezier(0.16, 1, 0.3, 1), opacity 340ms ease-out';
        pulseEl.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(1.65)`;
        pulseEl.style.opacity = '0';
        pulseTimer = window.setTimeout(() => {
          pulseTimer = null;
          if (pulseRingRef.current) {
            pulseRingRef.current.style.opacity = '0';
          }
        }, 360);
      };

      const isBlockedByGlobalFailsafes = (now: number): boolean => {
        const cfg = configRef.current;
        if (!cfg.enabled) return true;
        if (document.visibilityState !== 'visible' || !document.hasFocus()) return true;
        if (now < suppressUntil) return true;
        if (cfg.modifierSuppress && modifierHeld) return true;
        if (cfg.typingAndScrollGuard) {
          if (now < typingPauseUntil) return true;
          const sel = window.getSelection();
          if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return true;
        }
        return false;
      };

      const performSafeLeftClick = (target: HTMLElement) => {
        if (!target.isConnected || isElementDisabledOrHidden(target)) return;
        // Double-check element at current pointer coordinates still belongs to target (no unexpected overlay slid over it)
        const topAtPoint = document.elementFromPoint(pointerX, pointerY);
        if (!topAtPoint || (!target.contains(topAtPoint) && topAtPoint !== target)) {
          return;
        }

        const clickX = pointerX;
        const clickY = pointerY;
        const postCooldown = Math.min(380, Math.max(90, Math.round(configRef.current.dwellMs * 0.42)));

        // Lock this target so keeping the cursor parked on it NEVER causes repeat clicks
        lockedTarget = target;
        activeTarget = null;
        dwellStartAt = 0;
        suppressUntil = performance.now() + postCooldown;
        stopRaf();
        hideVisuals();
        showPulseAt(clickX, clickY);

        try {
          // Handle range sliders smoothly by projecting pointer X onto [min, max]
          if (target instanceof HTMLInputElement && target.type === 'range') {
            const rect = target.getBoundingClientRect();
            const min = target.min !== '' ? Number(target.min) : 0;
            const max = target.max !== '' ? Number(target.max) : 100;
            const step = target.step && target.step !== 'any' ? Number(target.step) : 1;
            if (rect.width > 0 && Number.isFinite(min) && Number.isFinite(max) && max > min) {
              const ratio = Math.min(1, Math.max(0, (clickX - rect.left) / rect.width));
              const rawVal = min + ratio * (max - min);
              const snapped =
                Number.isFinite(step) && step > 0
                  ? Math.round((rawVal - min) / step) * step + min
                  : rawVal;
              const clampedVal = Math.min(max, Math.max(min, snapped));
              const valueSetter = Object.getOwnPropertyDescriptor(
                window.HTMLInputElement.prototype,
                'value'
              )?.set;
              if (valueSetter) {
                valueSetter.call(target, String(clampedVal));
              } else {
                target.value = String(clampedVal);
              }
              target.dispatchEvent(new Event('input', { bubbles: true }));
              target.dispatchEvent(new Event('change', { bubbles: true }));
              target.focus({ preventScroll: true });
              return;
            }
          }

          // Dispatch full mouse + click lifecycle on the exact element under the cursor (which bubbles to target)
          const dispatchNode =
            topAtPoint instanceof HTMLElement && target.contains(topAtPoint)
              ? topAtPoint
              : target;

          dispatchNode.dispatchEvent(
            new PointerEvent('pointerdown', {
              bubbles: true,
              cancelable: true,
              pointerId: 1,
              pointerType: 'mouse',
              button: 0,
              buttons: 1,
              clientX: clickX,
              clientY: clickY,
            })
          );
          dispatchNode.dispatchEvent(
            new MouseEvent('mousedown', {
              bubbles: true,
              cancelable: true,
              button: 0,
              buttons: 1,
              clientX: clickX,
              clientY: clickY,
            })
          );
          dispatchNode.dispatchEvent(
            new PointerEvent('pointerup', {
              bubbles: true,
              cancelable: true,
              pointerId: 1,
              pointerType: 'mouse',
              button: 0,
              buttons: 0,
              clientX: clickX,
              clientY: clickY,
            })
          );
          dispatchNode.dispatchEvent(
            new MouseEvent('mouseup', {
              bubbles: true,
              cancelable: true,
              button: 0,
              buttons: 0,
              clientX: clickX,
              clientY: clickY,
            })
          );
          target.click();

          // Focus text inputs, textareas, contentEditable regions, and open native <select> pickers
          if (
            target instanceof HTMLInputElement ||
            target instanceof HTMLTextAreaElement ||
            target.isContentEditable
          ) {
            target.focus({ preventScroll: true });
          } else if (target instanceof HTMLSelectElement) {
            target.focus({ preventScroll: true });
            const picker = (target as HTMLSelectElement & { showPicker?: () => void }).showPicker;
            if (typeof picker === 'function') {
              try {
                picker.call(target);
              } catch {
                // Ignore browser gesture restrictions on showPicker
              }
            }
          }
        } catch {
          try {
            target.click();
          } catch {
            // Ignore synthetic click failure on detached nodes
          }
        }
      };

      const tick = (now: number) => {
        if (!activeTarget) {
          rafId = null;
          hideVisuals();
          return;
        }

        if (isBlockedByGlobalFailsafes(now) || isElementDisabledOrHidden(activeTarget)) {
          cancelDwell(false);
          return;
        }

        const topAtPoint = document.elementFromPoint(pointerX, pointerY);
        if (!topAtPoint || (!activeTarget.contains(topAtPoint) && topAtPoint !== activeTarget)) {
          cancelDwell(false);
          return;
        }

        const cfg = configRef.current;
        const elapsed = now - dwellStartAt;
        const dwellMs = cfg.dwellMs;
        const revealDelayMs = Math.min(120, Math.round(dwellMs * 0.22));

        if (isShieldedHover) {
          if (cfg.showVisualRing && ringWrapperRef.current && shieldBadgeRef.current) {
            ringWrapperRef.current.style.transform = `translate3d(${pointerX}px, ${pointerY}px, 0) translate(-50%, -50%)`;
            ringWrapperRef.current.style.opacity = elapsed > revealDelayMs ? '1' : '0';
            shieldBadgeRef.current.style.opacity = elapsed > revealDelayMs ? '1' : '0';
            if (progressCircleRef.current) {
              progressCircleRef.current.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;
            }
            if (labelRef.current) {
              labelRef.current.textContent = 'SAFE';
            }
          }
          rafId = window.requestAnimationFrame(tick);
          return;
        }

        const rawProgress = Math.min(1, Math.max(0, elapsed / dwellMs));

        if (cfg.showVisualRing && ringWrapperRef.current && progressCircleRef.current) {
          ringWrapperRef.current.style.transform = `translate3d(${pointerX}px, ${pointerY}px, 0) translate(-50%, -50%)`;
          if (shieldBadgeRef.current) {
            shieldBadgeRef.current.style.opacity = '0';
          }
          if (elapsed >= revealDelayMs) {
            ringWrapperRef.current.style.opacity = '1';
            const visualProgress =
              (elapsed - revealDelayMs) / Math.max(1, dwellMs - revealDelayMs);
            const clamped = Math.min(1, Math.max(0, visualProgress));
            progressCircleRef.current.style.strokeDashoffset = `${
              RING_CIRCUMFERENCE * (1 - clamped)
            }`;
            if (labelRef.current) {
              const remainingSec = Math.max(0, (dwellMs - elapsed) / 1000);
              labelRef.current.textContent = `${remainingSec.toFixed(1)}s`;
            }
          } else {
            ringWrapperRef.current.style.opacity = '0';
          }
        }

        if (rawProgress >= 1) {
          performSafeLeftClick(activeTarget);
          return;
        }

        rafId = window.requestAnimationFrame(tick);
      };

      const startDwellOn = (target: HTMLElement, x: number, y: number) => {
        const cfg = configRef.current;
        activeTarget = target;
        isShieldedHover = cfg.destructiveShield && isDestructiveTarget(target);
        dwellStartAt = performance.now();
        anchorX = x;
        anchorY = y;
        stopRaf();
        rafId = window.requestAnimationFrame(tick);
      };

      const handlePointerMove = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        const cfg = configRef.current;
        if (!cfg.enabled) return;

        pointerX = e.clientX;
        pointerY = e.clientY;
        hasUserMovedPointer = true;

        // If any mouse button is held down (dragging / selecting), suppress immediately
        if (e.buttons !== 0) {
          suppressUntil = performance.now() + MANUAL_POINTER_COOLDOWN_MS;
          cancelDwell(false);
          return;
        }

        if (cfg.modifierSuppress && (e.ctrlKey || e.metaKey || e.altKey)) {
          modifierHeld = true;
          cancelDwell(false);
          return;
        } else {
          modifierHeld = false;
        }

        const now = performance.now();
        if (isBlockedByGlobalFailsafes(now)) {
          cancelDwell(false);
          return;
        }

        const resolved = resolveNightcoreTarget(e.target);

        // Unlock previously clicked element once pointer leaves it
        if (lockedTarget && (!resolved || resolved !== lockedTarget)) {
          lockedTarget = null;
        }

        if (!resolved) {
          if (activeTarget) cancelDwell(false);
          return;
        }

        // Respect anti-repeat lock until pointer moves away from the clicked button
        if (cfg.requireFreshEntry && lockedTarget === resolved) {
          return;
        }

        // Already charging this same target: tolerate natural small hand tremors without resetting timer
        if (activeTarget === resolved) {
          const movedDist = Math.hypot(e.clientX - anchorX, e.clientY - anchorY);
          const revealDelayMs = Math.min(120, Math.round(cfg.dwellMs * 0.22));
          if (movedDist > JITTER_TOLERANCE_PX && now - dwellStartAt < revealDelayMs) {
            anchorX = e.clientX;
            anchorY = e.clientY;
          }
          if (ringWrapperRef.current) {
            ringWrapperRef.current.style.transform = `translate3d(${pointerX}px, ${pointerY}px, 0) translate(-50%, -50%)`;
          }
          return;
        }

        if (!hasUserMovedPointer && cfg.requireFreshEntry) {
          return;
        }

        startDwellOn(resolved, e.clientX, e.clientY);
      };

      const handlePointerDown = (e: PointerEvent) => {
        // Ignore our own synthetic pointerdown fired right before click
        if (!e.isTrusted) return;
        suppressUntil = performance.now() + MANUAL_POINTER_COOLDOWN_MS;
        cancelDwell(true);
      };

      const handleWheelOrScroll = () => {
        if (!configRef.current.typingAndScrollGuard) return;
        suppressUntil = Math.max(suppressUntil, performance.now() + SCROLL_COOLDOWN_MS);
        if (activeTarget) cancelDwell(false);
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        // Quick global toggle shortcut: Alt+N toggles Nightcore Mouse (ignored while editing text)
        if (
          e.altKey &&
          !e.ctrlKey &&
          !e.metaKey &&
          (e.key === 'n' || e.key === 'N') &&
          !isEditableElement(document.activeElement)
        ) {
          e.preventDefault();
          cancelDwell(false);
          setNightcoreMouseConfig((prev) => ({ ...prev, enabled: !prev.enabled }));
          return;
        }

        if (e.key === 'Escape') {
          if (activeTarget) {
            cancelDwell(true);
          }
          return;
        }

        if (configRef.current.modifierSuppress && (e.key === 'Control' || e.key === 'Meta' || e.key === 'Alt')) {
          modifierHeld = true;
          if (activeTarget) cancelDwell(false);
          return;
        }

        if (configRef.current.typingAndScrollGuard) {
          typingPauseUntil = performance.now() + TYPING_COOLDOWN_MS;
          if (activeTarget) cancelDwell(false);
        }
      };

      const handleKeyUp = (e: KeyboardEvent) => {
        if (e.key === 'Control' || e.key === 'Meta' || e.key === 'Alt') {
          modifierHeld = e.ctrlKey || e.metaKey || e.altKey;
        }
      };

      const handleDragStart = () => {
        suppressUntil = performance.now() + SCROLL_COOLDOWN_MS;
        cancelDwell(false);
      };

      const handleWindowBlurOrHide = () => {
        modifierHeld = false;
        cancelDwell(false);
      };

      window.addEventListener('pointermove', handlePointerMove, { passive: true, capture: true });
      window.addEventListener('pointerdown', handlePointerDown, { passive: true, capture: true });
      window.addEventListener('wheel', handleWheelOrScroll, { passive: true, capture: true });
      window.addEventListener('scroll', handleWheelOrScroll, { passive: true, capture: true });
      window.addEventListener('keydown', handleKeyDown, { capture: true });
      window.addEventListener('keyup', handleKeyUp, { passive: true, capture: true });
      window.addEventListener('dragstart', handleDragStart, { passive: true, capture: true });
      window.addEventListener('blur', handleWindowBlurOrHide);
      document.addEventListener('visibilitychange', handleWindowBlurOrHide);
      document.addEventListener('mouseleave', handleWindowBlurOrHide);

      return () => {
        cancelDwell(false);
        if (pulseTimer !== null) {
          window.clearTimeout(pulseTimer);
        }
        window.removeEventListener('pointermove', handlePointerMove, { capture: true });
        window.removeEventListener('pointerdown', handlePointerDown, { capture: true });
        window.removeEventListener('wheel', handleWheelOrScroll, { capture: true });
        window.removeEventListener('scroll', handleWheelOrScroll, { capture: true });
        window.removeEventListener('keydown', handleKeyDown, { capture: true });
        window.removeEventListener('keyup', handleKeyUp, { capture: true });
        window.removeEventListener('dragstart', handleDragStart, { capture: true });
        window.removeEventListener('blur', handleWindowBlurOrHide);
        document.removeEventListener('visibilitychange', handleWindowBlurOrHide);
        document.removeEventListener('mouseleave', handleWindowBlurOrHide);
      };
    }, [config.enabled]);

    if (!config.enabled || typeof document === 'undefined') return null;

    return createPortal(
      <>
        {/* Sleek Radial Dwell Countdown Ring synced at 120fps to real pointer coordinates */}
        <div
          ref={ringWrapperRef}
          aria-hidden="true"
          className="fixed top-0 left-0 z-[99998] pointer-events-none select-none"
          style={{
            opacity: 0,
            transition: 'opacity 140ms ease-out',
            willChange: 'transform, opacity',
          }}
        >
          <div className="relative w-11 h-11 flex items-center justify-center">
            <svg
              width="44"
              height="44"
              viewBox="0 0 44 44"
              className="-rotate-90 drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]"
            >
              <defs>
                <linearGradient id="nightcoreRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={activePalette.primary} />
                  <stop offset="100%" stopColor={activePalette.accent} />
                </linearGradient>
              </defs>
              {/* Subtle frosted track */}
              <circle
                cx="22"
                cy="22"
                r={RING_RADIUS}
                fill="none"
                stroke={darkMode ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.16)'}
                strokeWidth="3"
              />
              {/* Active progress arc */}
              <circle
                ref={progressCircleRef}
                cx="22"
                cy="22"
                r={RING_RADIUS}
                fill="none"
                stroke="url(#nightcoreRingGrad)"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={RING_CIRCUMFERENCE}
              />
            </svg>

            {/* Destructive Action Shield Overlay */}
            <div
              ref={shieldBadgeRef}
              className="absolute inset-0 flex items-center justify-center rounded-full border border-rose-400/70 bg-rose-500/20 backdrop-blur-sm"
              style={{ opacity: 0, transition: 'opacity 120ms ease-out' }}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-rose-400 shadow-[0_0_10px_#fb7185]" />
            </div>

            {/* Tiny crisp countdown / SAFE tag below ring */}
            <div
              ref={labelRef}
              className={`absolute -bottom-4 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold tracking-tight border whitespace-nowrap shadow-md backdrop-blur-md ${
                darkMode
                  ? 'bg-slate-950/85 border-white/15 text-slate-100'
                  : 'bg-white/92 border-slate-300/90 text-slate-900'
              }`}
              style={{
                borderColor: `${activePalette.primary}55`,
              }}
            >
              1.2s
            </div>
          </div>
        </div>

        {/* Click Confirmation Ripple */}
        <div
          ref={pulseRingRef}
          aria-hidden="true"
          className="fixed top-0 left-0 z-[99997] pointer-events-none select-none w-10 h-10 rounded-full border-2"
          style={{
            opacity: 0,
            borderColor: activePalette.primary,
            boxShadow: `0 0 18px ${activePalette.primary}80`,
            willChange: 'transform, opacity',
          }}
        />
      </>,
      document.body
    );
  }
);
