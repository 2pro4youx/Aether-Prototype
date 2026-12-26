import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { ColorPalette } from '../types';
import { useLowEndMode } from '../utils/lowEndMode';

export interface ThemeTransitionRequest {
  id: number;
  fromDark: boolean;
  toDark: boolean;
}

interface ThemeTransitionOverlayProps {
  transition: ThemeTransitionRequest | null;
  activePalette: ColorPalette;
}

type TransitionStage = 'enter' | 'morph' | 'exit';

/**
 * Seamless Light <-> Dark celestial transition overlay.
 * Renders the full-screen backdrop-filter blur directly as a top-level portal sibling
 * (with NO ancestor opacity/transform backdrop-root) so Chromium/Safari genuinely blur
 * the entire live app background optically from 0px -> 32px -> 0px while the crisp
 * centered Sun <-> Moon liquid-glass medallion morphs in front.
 */
export const ThemeTransitionOverlay: React.FC<ThemeTransitionOverlayProps> = React.memo(
  ({ transition, activePalette }) => {
    const [stage, setStage] = useState<TransitionStage>('enter');
    const [isBlurActive, setIsBlurActive] = useState(false);
    const [lowEndMode] = useLowEndMode();

    useEffect(() => {
      if (!transition) {
        setIsBlurActive(false);
        return;
      }

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      setStage('enter');
      setIsBlurActive(false);

      let enterRaf2 = 0;
      const enterRaf1 = window.requestAnimationFrame(() => {
        enterRaf2 = window.requestAnimationFrame(() => {
          setIsBlurActive(true);
        });
      });

      const morphDelay = prefersReducedMotion ? 70 : 270;
      const exitDelay = prefersReducedMotion ? 220 : 650;

      const morphTimer = window.setTimeout(() => {
        setStage('morph');
      }, morphDelay);

      const exitTimer = window.setTimeout(() => {
        setStage('exit');
        setIsBlurActive(false);
      }, exitDelay);

      return () => {
        window.cancelAnimationFrame(enterRaf1);
        if (enterRaf2) window.cancelAnimationFrame(enterRaf2);
        window.clearTimeout(morphTimer);
        window.clearTimeout(exitTimer);
      };
    }, [transition?.id]);

    if (typeof document === 'undefined') return null;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const isRevealing = stage === 'exit';
    const isMorphed = stage === 'morph' || stage === 'exit';
    const visualDark = transition
      ? isMorphed
        ? transition.toDark
        : transition.fromDark
      : true;

    const sunGlow = '#f59e0b';
    const sunCore = '#fbbf24';
    const moonGlow = activePalette.primary || '#818cf8';
    const moonCore = '#e0e7ff';

    const activeBackdrop =
      lowEndMode || prefersReducedMotion || !isBlurActive
        ? 'blur(0px) saturate(1)'
        : 'blur(32px) saturate(1.45)';
    const blurDurationMs = isRevealing ? 380 : 270;

    return createPortal(
      <>
        <AnimatePresence>
          {transition && (
            /* Top-level full-viewport optical background blur veil (NO parent backdrop-root!) */
            <motion.div
              key={`theme-backdrop-${transition.id}`}
              data-theme-overlay="true"
              aria-hidden="true"
              className="fixed inset-0 z-[300] pointer-events-none select-none"
              initial={{ opacity: 0 }}
              animate={{ opacity: isRevealing ? 0 : 1 }}
              exit={{ opacity: 0 }}
              transition={{
                duration: lowEndMode ? 0.14 : isRevealing ? 0.38 : 0.27,
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{
                ...(lowEndMode
                  ? {}
                  : {
                      backdropFilter: activeBackdrop,
                      WebkitBackdropFilter: activeBackdrop,
                      transition: `backdrop-filter ${blurDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1), -webkit-backdrop-filter ${blurDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1), background 320ms cubic-bezier(0.22, 1, 0.36, 1)`,
                    }),
                background: visualDark
                  ? `radial-gradient(circle at 50% 48%, ${moonGlow}24 0%, rgba(6, 10, 22, ${lowEndMode ? '0.68' : '0.42'}) 56%, rgba(4, 7, 16, ${lowEndMode ? '0.82' : '0.58'}) 100%)`
                  : `radial-gradient(circle at 50% 48%, ${sunGlow}20 0%, rgba(248, 250, 252, ${lowEndMode ? '0.72' : '0.44'}) 56%, rgba(241, 245, 249, ${lowEndMode ? '0.84' : '0.58'}) 100%)`,
              }}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {transition && (
            /* Crisp foreground celestial medallion layer floating cleanly above the blurred background */
            <motion.div
              key={`theme-medallion-stage-${transition.id}`}
              data-theme-overlay="true"
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: isRevealing ? 0 : 1 }}
              exit={{ opacity: 0 }}
              transition={{
                duration: isRevealing ? 0.32 : 0.24,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="fixed inset-0 z-[301] pointer-events-none flex items-center justify-center select-none overflow-hidden"
              style={{
                willChange: 'opacity',
              }}
            >
              {/* Soft atmospheric halo behind center medallion */}
              <motion.div
                className="absolute w-72 h-72 rounded-full pointer-events-none"
                animate={{
                  scale: stage === 'enter' ? 0.82 : stage === 'morph' ? 1.12 : 1.24,
                  opacity: isRevealing ? 0 : 0.85,
                }}
                transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  background: visualDark
                    ? `radial-gradient(circle, ${moonGlow}48 0%, ${activePalette.accent}20 42%, transparent 72%)`
                    : `radial-gradient(circle, ${sunGlow}46 0%, ${activePalette.primary}20 44%, transparent 72%)`,
                  ...(lowEndMode ? {} : { filter: 'blur(28px)' }),
                  willChange: 'transform, opacity',
                }}
              />

              {/* Expanding liquid-glass ripple pulse at the exact Sun <-> Moon morph moment */}
              {isMorphed && (
                <motion.div
                  key={`theme-pulse-${transition.id}`}
                  initial={{ scale: 0.72, opacity: 0.65 }}
                  animate={{ scale: 1.95, opacity: 0 }}
                  transition={{ duration: 0.56, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute w-28 h-28 rounded-[34px] border pointer-events-none"
                  style={{
                    borderColor: transition.toDark
                      ? `${moonGlow}75`
                      : 'rgba(245, 158, 11, 0.65)',
                    boxShadow: transition.toDark
                      ? `0 0 28px ${moonGlow}45`
                      : '0 0 28px rgba(245, 158, 11, 0.38)',
                    willChange: 'transform, opacity',
                  }}
                />
              )}

              {/* Centered Liquid Glass Celestial Medallion */}
              <motion.div
                initial={{ scale: 0.78, opacity: 0, y: 8 }}
                animate={
                  isRevealing
                    ? { scale: 0.9, opacity: 0, y: -6 }
                    : { scale: 1, opacity: 1, y: 0 }
                }
                transition={{
                  type: 'spring',
                  stiffness: 380,
                  damping: 28,
                  mass: 0.78,
                }}
                className="relative flex flex-col items-center gap-3.5"
                style={{ willChange: 'transform, opacity' }}
              >
                <div
                  className="relative w-24 h-24 rounded-[28px] flex items-center justify-center border transition-all duration-300 overflow-hidden"
                  style={{
                    background: visualDark
                      ? 'linear-gradient(145deg, rgba(18, 25, 43, 0.78), rgba(9, 13, 25, 0.64))'
                      : 'linear-gradient(145deg, rgba(255, 255, 255, 0.88), rgba(241, 245, 249, 0.72))',
                    borderColor: visualDark
                      ? `${moonGlow}58`
                      : 'rgba(245, 158, 11, 0.42)',
                    boxShadow: visualDark
                      ? `0 22px 48px -12px rgba(0, 0, 0, 0.65), 0 0 32px -4px ${moonGlow}40, inset 0 1px 0 rgba(255, 255, 255, 0.22)`
                      : `0 22px 48px -12px rgba(15, 23, 42, 0.16), 0 0 32px -4px rgba(245, 158, 11, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.95)`,
                  }}
                >
                  {/* Specular glass top sheen */}
                  <div
                    className="absolute inset-x-2 top-1 h-9 rounded-t-[22px] pointer-events-none"
                    style={{
                      background: visualDark
                        ? 'linear-gradient(180deg, rgba(255,255,255,0.16) 0%, transparent 100%)'
                        : 'linear-gradient(180deg, rgba(255,255,255,0.85) 0%, transparent 100%)',
                    }}
                  />

                  {/* Sun Icon Layer */}
                  <motion.div
                    className="absolute inset-0 flex items-center justify-center"
                    initial={
                      transition.fromDark
                        ? { opacity: 0, scale: 0.38, rotate: -85 }
                        : { opacity: 1, scale: 1, rotate: 0 }
                    }
                    animate={
                      visualDark
                        ? { opacity: 0, scale: 0.35, rotate: 85 }
                        : { opacity: 1, scale: 1, rotate: 0 }
                    }
                    transition={{
                      type: 'spring',
                      stiffness: 320,
                      damping: 22,
                      mass: 0.82,
                    }}
                    style={{ willChange: 'transform, opacity' }}
                  >
                    <Sun
                      className="w-11 h-11"
                      strokeWidth={1.85}
                      style={{
                        color: sunGlow,
                        fill: `${sunCore}30`,
                        filter: lowEndMode ? undefined : `drop-shadow(0 0 12px ${sunGlow}80)`,
                      }}
                    />
                  </motion.div>

                  {/* Moon Icon Layer */}
                  <motion.div
                    className="absolute inset-0 flex items-center justify-center"
                    initial={
                      transition.fromDark
                        ? { opacity: 1, scale: 1, rotate: 0 }
                        : { opacity: 0, scale: 0.38, rotate: -85 }
                    }
                    animate={
                      visualDark
                        ? { opacity: 1, scale: 1, rotate: 0 }
                        : { opacity: 0, scale: 0.35, rotate: 85 }
                    }
                    transition={{
                      type: 'spring',
                      stiffness: 320,
                      damping: 22,
                      mass: 0.82,
                    }}
                    style={{ willChange: 'transform, opacity' }}
                  >
                    <Moon
                      className="w-10 h-10"
                      strokeWidth={1.85}
                      style={{
                        color: moonCore,
                        fill: `${moonGlow}35`,
                        filter: lowEndMode ? undefined : `drop-shadow(0 0 12px ${moonGlow}80)`,
                      }}
                    />
                  </motion.div>
                </div>

                {/* Minimal liquid-glass mode pill caption */}
                <div
                  className="px-3.5 py-1 rounded-full border text-[11px] font-semibold tracking-[0.14em] uppercase transition-colors duration-300"
                  style={{
                    background: visualDark
                      ? 'rgba(15, 23, 42, 0.68)'
                      : 'rgba(255, 255, 255, 0.82)',
                    borderColor: visualDark
                      ? 'rgba(255, 255, 255, 0.14)'
                      : 'rgba(15, 23, 42, 0.1)',
                    color: visualDark ? '#e2e8f0' : '#1e293b',
                    boxShadow: visualDark
                      ? '0 8px 20px rgba(0, 0, 0, 0.35)'
                      : '0 8px 20px rgba(15, 23, 42, 0.08)',
                  }}
                >
                  {visualDark ? 'Dark Mode' : 'Light Mode'}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </>,
      document.body
    );
  }
);

ThemeTransitionOverlay.displayName = 'ThemeTransitionOverlay';
