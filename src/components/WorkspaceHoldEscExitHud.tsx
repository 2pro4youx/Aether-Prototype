import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { LogOut } from 'lucide-react';
import { ColorPalette } from '../types';
import { useLowEndMode } from '../utils/lowEndMode';

interface WorkspaceHoldEscExitHudProps {
  enabled: boolean;
  darkMode: boolean;
  activePalette: ColorPalette;
  workspaceName?: string;
  onExitWorkspace: () => void;
}

const SHOW_DELAY_MS = 135;
const COMPLETE_HOLD_MS = 920;
const RING_RADIUS = 17;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Displays a smooth circular progress timer HUD when the user holds Escape inside
 * an active, unobstructed workspace, exiting cleanly once the ring fills.
 */
export const WorkspaceHoldEscExitHud: React.FC<WorkspaceHoldEscExitHudProps> = ({
  enabled,
  darkMode,
  activePalette,
  workspaceName,
  onExitWorkspace,
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [lowEndMode] = useLowEndMode();
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const onExitRef = useRef(onExitWorkspace);
  onExitRef.current = onExitWorkspace;

  const progressArcRef = useRef<SVGCircleElement | null>(null);
  const percentTextRef = useRef<HTMLSpanElement | null>(null);

  const activeHoldRef = useRef(false);
  const holdStartTsRef = useRef(0);
  const showTimerRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const completedRef = useRef(false);

  const cancelHold = () => {
    activeHoldRef.current = false;
    completedRef.current = false;
    if (showTimerRef.current !== null) {
      window.clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
    }
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    setIsVisible(false);
  };

  useEffect(() => {
    if (!enabled) {
      cancelHold();
    }
  }, [enabled]);

  useEffect(() => {
    if (!isVisible) return;
    let alive = true;

    const tick = () => {
      if (!alive || !activeHoldRef.current || completedRef.current) return;
      const elapsed = performance.now() - holdStartTsRef.current;
      const rawProgress = Math.max(0, Math.min(1, elapsed / COMPLETE_HOLD_MS));

      if (progressArcRef.current) {
        const offset = RING_CIRCUMFERENCE * (1 - rawProgress);
        progressArcRef.current.style.strokeDashoffset = offset.toFixed(2);
      }
      if (percentTextRef.current) {
        const pct = Math.min(100, Math.round(rawProgress * 100));
        percentTextRef.current.textContent = `${pct}%`;
      }

      if (rawProgress >= 1) {
        completedRef.current = true;
        activeHoldRef.current = false;
        rafIdRef.current = null;
        setIsVisible(false);
        onExitRef.current();
        return;
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);
    return () => {
      alive = false;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [isVisible]);

  useEffect(() => {
    const isBlockingModalOpen = () =>
      typeof document !== 'undefined' &&
      Boolean(
        document.querySelector(
          '[aria-modal="true"], [role="dialog"]:not([data-hold-esc-ignore="true"])'
        )
      );

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!enabledRef.current) return;
      if (e.key !== 'Escape') return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (e.defaultPrevented) return;

      if (e.repeat) {
        if (activeHoldRef.current) {
          e.preventDefault();
        }
        return;
      }

      if (activeHoldRef.current) return;
      if (isBlockingModalOpen()) return;

      activeHoldRef.current = true;
      completedRef.current = false;
      holdStartTsRef.current = performance.now();

      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
      }
      showTimerRef.current = window.setTimeout(() => {
        showTimerRef.current = null;
        if (!activeHoldRef.current || !enabledRef.current || isBlockingModalOpen()) {
          cancelHold();
          return;
        }
        setIsVisible(true);
      }, SHOW_DELAY_MS);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeHoldRef.current) {
        cancelHold();
      }
    };

    const handleBlurOrHide = () => {
      if (activeHoldRef.current) {
        cancelHold();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible' && activeHoldRef.current) {
        cancelHold();
      }
    };

    window.addEventListener('keydown', handleKeyDown, false);
    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('blur', handleBlurOrHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, false);
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('blur', handleBlurOrHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      cancelHold();
    };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="workspace-hold-esc-exit-hud"
          initial={{ opacity: 0, y: -14, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.95 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          role="status"
          aria-live="polite"
          className="fixed top-6 inset-x-0 z-[450] flex justify-center pointer-events-none px-4"
        >
          <div
            className={`flex items-center gap-3.5 pl-3 pr-4 py-2.5 rounded-2xl border shadow-2xl ${
              lowEndMode ? '' : 'backdrop-blur-2xl'
            } ${
              darkMode
                ? 'bg-slate-950/92 text-slate-100 border-white/15'
                : 'bg-white/95 text-slate-900 border-slate-300/90'
            }`}
            style={{
              borderColor: `${activePalette.primary}65`,
              boxShadow: lowEndMode
                ? '0 12px 28px rgba(0,0,0,0.35)'
                : `0 18px 44px -8px rgba(0,0,0,0.48), 0 0 24px -6px ${activePalette.primary}45`,
            }}
          >
            {/* Circular SVG Progress Ring */}
            <div className="relative w-11 h-11 flex items-center justify-center shrink-0">
              <svg
                width="44"
                height="44"
                viewBox="0 0 44 44"
                className="-rotate-90"
                data-icon-preserve="true"
                aria-hidden="true"
              >
                <circle
                  cx="22"
                  cy="22"
                  r={RING_RADIUS}
                  fill="none"
                  stroke={darkMode ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)'}
                  strokeWidth="3.25"
                />
                <circle
                  ref={progressArcRef}
                  cx="22"
                  cy="22"
                  r={RING_RADIUS}
                  fill="none"
                  stroke={activePalette.primary}
                  strokeWidth="3.25"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={RING_CIRCUMFERENCE}
                />
              </svg>
              <LogOut
                className="w-3.5 h-3.5 absolute"
                style={{ color: activePalette.primary }}
              />
            </div>

            <div className="min-w-0 pr-1">
              <div className="flex items-center gap-2">
                <p className="text-xs font-bold leading-tight whitespace-nowrap">
                  Hold <kbd className="font-mono">Esc</kbd> to exit workspace
                </p>
                <span
                  ref={percentTextRef}
                  className="text-[11px] font-mono font-bold tabular-nums shrink-0"
                  style={{ color: activePalette.primary }}
                >
                  15%
                </span>
              </div>
              {workspaceName?.trim() && (
                <p
                  className={`text-[10.5px] truncate max-w-[200px] mt-0.5 ${
                    darkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  Returning from {workspaceName.trim()}
                </p>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
