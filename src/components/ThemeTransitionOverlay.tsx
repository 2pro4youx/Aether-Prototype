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
    const [lowEndMode] = useLowEndMode();

    useEffect(() => {
      if (!transition) return;

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      setStage('enter');

      const morphDelay = prefersReducedMotion ? 50 : 175;
      const exitDelay = prefersReducedMotion ? 160 : 350;

      const morphTimer = window.setTimeout(() => {
        setStage('morph');
      }, morphDelay);

      const exitTimer = window.setTimeout(() => {
        setStage('exit');
      }, exitDelay);

      return () => {
        window.clearTimeout(morphTimer);
        window.clearTimeout(exitTimer);
      };
    }, [transition?.id]);

    if (typeof document === 'undefined') return null;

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

    return createPortal(
      <>
        <AnimatePresence>
          {transition && (
            /* Pure GPU compositor veil (static backdrop-filter never animates radius per frame) */
            <motion.div
              key={`theme-backdrop-${transition.id}`}
              data-theme-overlay="true"
              aria-hidden="true"
              className="fixed inset-0 z-[120] pointer-events-none select-none"
              initial={{ opacity: 0 }}
              animate={{ opacity: isRevealing ? 0 : 1 }}
              exit={{ opacity: 0 }}
              transition={{
                duration: lowEndMode ? 0.14 : isRevealing ? 0.28 : 0.17,
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{
                transform: 'translateZ(0)',
                willChange: 'opacity',
                ...(lowEndMode
                  ? {}
                  : {
                      backdropFilter: 'blur(14px) saturate(1.25)',
                      WebkitBackdropFilter: 'blur(14px) saturate(1.25)',
                    }),
                background: visualDark
                  ? `radial-gradient(circle at 50% 48%, ${activePalette.primary}1a 0%, rgba(6, 10, 22, ${lowEndMode ? '0.78' : '0.62'}) 54%, rgba(4, 7, 16, ${lowEndMode ? '0.90' : '0.78'}) 100%)`
                  : `radial-gradient(circle at 50% 48%, ${activePalette.primary}14 0%, rgba(248, 250, 252, ${lowEndMode ? '0.82' : '0.66'}) 54%, rgba(241, 245, 249, ${lowEndMode ? '0.92' : '0.80'}) 100%)`,
              }}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {transition && (
            /* Crisp foreground celestial medallion floating cleanly on GPU transform/opacity layers */
            <motion.div
              key={`theme-medallion-stage-${transition.id}`}
              data-theme-overlay="true"
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: isRevealing ? 0 : 1 }}
              exit={{ opacity: 0 }}
              transition={{
                duration: isRevealing ? 0.26 : 0.16,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="fixed inset-0 z-[121] pointer-events-none flex items-center justify-center select-none overflow-hidden"
              style={{
                transform: 'translateZ(0)',
                willChange: 'opacity',
              }}
            >
              {/* Soft atmospheric radial halo behind center medallion (pure gradient, zero blur filter) */}
              <motion.div
                className="absolute w-72 h-72 rounded-full pointer-events-none"
                animate={{
                  scale: stage === 'enter' ? 0.85 : stage === 'morph' ? 1.12 : 1.24,
                  opacity: isRevealing ? 0 : 0.72,
                }}
                transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  background: visualDark
                    ? `radial-gradient(circle, ${moonGlow}38 0%, ${activePalette.accent}18 38%, transparent 68%)`
                    : `radial-gradient(circle, ${sunGlow}38 0%, ${activePalette.primary}1a 38%, transparent 68%)`,
                  willChange: 'transform, opacity',
                }}
              />

              {/* Expanding ripple pulse at exact Sun <-> Moon morph moment */}
              {isMorphed && (
                <motion.div
                  key={`theme-pulse-${transition.id}`}
                  initial={{ scale: 0.75, opacity: 0.6 }}
                  animate={{ scale: 1.85, opacity: 0 }}
                  transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute w-24 h-24 rounded-[28px] border pointer-events-none"
                  style={{
                    borderColor: transition.toDark
                      ? `${activePalette.primary}75`
                      : 'rgba(245, 158, 11, 0.65)',
                    willChange: 'transform, opacity',
                  }}
                />
              )}

              {/* Centered Liquid Glass Celestial Medallion */}
              <motion.div
                initial={{ scale: 0.82, opacity: 0, y: 6 }}
                animate={
                  isRevealing
                    ? { scale: 0.92, opacity: 0, y: -4 }
                    : { scale: 1, opacity: 1, y: 0 }
                }
                transition={{
                  type: 'spring',
                  stiffness: 440,
                  damping: 30,
                  mass: 0.7,
                }}
                className="relative flex flex-col items-center gap-3"
                style={{ willChange: 'transform, opacity' }}
              >
                <div
                  className="relative w-22 h-22 rounded-[26px] flex items-center justify-center border overflow-hidden"
                  style={{
                    background: visualDark
                      ? 'linear-gradient(145deg, rgba(18, 25, 43, 0.86), rgba(9, 13, 25, 0.78))'
                      : 'linear-gradient(145deg, rgba(255, 255, 255, 0.94), rgba(241, 245, 249, 0.86))',
                    borderColor: visualDark
                      ? `${activePalette.primary}55`
                      : 'rgba(245, 158, 11, 0.42)',
                    boxShadow: visualDark
                      ? `0 18px 40px -12px rgba(0, 0, 0, 0.65), 0 0 26px -4px ${activePalette.primary}38, inset 0 1px 0 rgba(255, 255, 255, 0.2)`
                      : `0 18px 40px -12px rgba(15, 23, 42, 0.16), 0 0 26px -4px rgba(245, 158, 11, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.95)`,
                  }}
                >
                  {/* Specular glass top sheen */}
                  <div
                    className="absolute inset-x-2 top-1 h-8 rounded-t-[20px] pointer-events-none"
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
                        ? { opacity: 0, scale: 0.45, rotate: -75 }
                        : { opacity: 1, scale: 1, rotate: 0 }
                    }
                    animate={
                      visualDark
                        ? { opacity: 0, scale: 0.42, rotate: 75 }
                        : { opacity: 1, scale: 1, rotate: 0 }
                    }
                    transition={{
                      type: 'spring',
                      stiffness: 380,
                      damping: 24,
                      mass: 0.72,
                    }}
                    style={{ willChange: 'transform, opacity' }}
                  >
                    <Sun
                      className="w-10 h-10"
                      strokeWidth={1.85}
                      style={{
                        color: sunGlow,
                        fill: `${sunCore}30`,
                      }}
                    />
                  </motion.div>

                  {/* Moon Icon Layer */}
                  <motion.div
                    className="absolute inset-0 flex items-center justify-center"
                    initial={
                      transition.fromDark
                        ? { opacity: 1, scale: 1, rotate: 0 }
                        : { opacity: 0, scale: 0.45, rotate: -75 }
                    }
                    animate={
                      visualDark
                        ? { opacity: 1, scale: 1, rotate: 0 }
                        : { opacity: 0, scale: 0.42, rotate: 75 }
                    }
                    transition={{
                      type: 'spring',
                      stiffness: 380,
                      damping: 24,
                      mass: 0.72,
                    }}
                    style={{ willChange: 'transform, opacity' }}
                  >
                    <Moon
                      className="w-9 h-9"
                      strokeWidth={1.85}
                      style={{
                        color: moonCore,
                        fill: `${moonGlow}35`,
                      }}
                    />
                  </motion.div>
                </div>

                {/* Minimal liquid-glass mode pill caption */}
                <div
                  className="px-3.5 py-1 rounded-full border text-[11px] font-semibold tracking-[0.14em] uppercase"
                  style={{
                    background: visualDark
                      ? 'rgba(15, 23, 42, 0.76)'
                      : 'rgba(255, 255, 255, 0.88)',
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
