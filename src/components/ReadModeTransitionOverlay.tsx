import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Eye, Pencil } from 'lucide-react';
import { ColorPalette } from '../types';
import { useLowEndMode } from '../utils/lowEndMode';

export interface ReadModeTransitionRequest {
  id: number;
  fromReadMode: boolean;
  toReadMode: boolean;
}

interface ReadModeTransitionOverlayProps {
  transition: ReadModeTransitionRequest | null;
  darkMode: boolean;
  activePalette: ColorPalette;
}

type TransitionStage = 'enter' | 'morph' | 'exit';

/**
 * Seamless Edit <-> Read Mode optical frosted-blur transition overlay.
 * Mirrors ThemeTransitionOverlay: renders the full-viewport backdrop-filter blur
 * directly as a top-level portal sibling (NO ancestor opacity/transform backdrop-root)
 * so Chromium/Safari genuinely blur the live Aether-Note workspace from 0px -> 32px -> 0px
 * while the centered Pencil <-> Eye liquid-glass medallion morphs cleanly in front.
 */
export const ReadModeTransitionOverlay: React.FC<ReadModeTransitionOverlayProps> = React.memo(
  ({ transition, darkMode, activePalette }) => {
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
    const visualReadMode = transition
      ? isMorphed
        ? transition.toReadMode
        : transition.fromReadMode
      : false;

    const readGlow = activePalette.primary || '#818cf8';
    const readCore = darkMode ? '#f8fafc' : activePalette.primary || '#4f46e5';
    const editGlow = activePalette.accent || '#38bdf8';
    const editCore = darkMode ? '#e2e8f0' : '#334155';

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
              key={`readmode-backdrop-${transition.id}`}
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
                background: darkMode
                  ? visualReadMode
                    ? `radial-gradient(circle at 50% 48%, ${readGlow}24 0%, rgba(6, 10, 22, ${lowEndMode ? '0.68' : '0.42'}) 56%, rgba(4, 7, 16, ${lowEndMode ? '0.82' : '0.58'}) 100%)`
                    : `radial-gradient(circle at 50% 48%, ${editGlow}1e 0%, rgba(6, 10, 22, ${lowEndMode ? '0.64' : '0.38'}) 56%, rgba(4, 7, 16, ${lowEndMode ? '0.80' : '0.54'}) 100%)`
                  : visualReadMode
                  ? `radial-gradient(circle at 50% 48%, ${readGlow}1c 0%, rgba(248, 250, 252, ${lowEndMode ? '0.72' : '0.44'}) 56%, rgba(241, 245, 249, ${lowEndMode ? '0.84' : '0.58'}) 100%)`
                  : `radial-gradient(circle at 50% 48%, ${editGlow}18 0%, rgba(248, 250, 252, ${lowEndMode ? '0.68' : '0.40'}) 56%, rgba(241, 245, 249, ${lowEndMode ? '0.82' : '0.54'}) 100%)`,
              }}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {transition && (
            /* Crisp foreground liquid-glass medallion layer floating cleanly above the blurred background */
            <motion.div
              key={`readmode-medallion-stage-${transition.id}`}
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
                  background: visualReadMode
                    ? `radial-gradient(circle, ${readGlow}48 0%, ${activePalette.accent}20 42%, transparent 72%)`
                    : `radial-gradient(circle, ${editGlow}3e 0%, ${activePalette.primary}20 44%, transparent 72%)`,
                  filter: 'blur(28px)',
                  willChange: 'transform, opacity',
                }}
              />

              {/* Expanding liquid-glass ripple pulse at the exact Pencil <-> Eye morph moment */}
              {isMorphed && (
                <motion.div
                  key={`readmode-pulse-${transition.id}`}
                  initial={{ scale: 0.72, opacity: 0.65 }}
                  animate={{ scale: 1.95, opacity: 0 }}
                  transition={{ duration: 0.56, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute w-28 h-28 rounded-[34px] border pointer-events-none"
                  style={{
                    borderColor: transition.toReadMode
                      ? `${readGlow}75`
                      : `${editGlow}65`,
                    boxShadow: transition.toReadMode
                      ? `0 0 28px ${readGlow}45`
                      : `0 0 28px ${editGlow}38`,
                    willChange: 'transform, opacity',
                  }}
                />
              )}

              {/* Centered Liquid Glass Mode Medallion */}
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
                    background: darkMode
                      ? 'linear-gradient(145deg, rgba(18, 25, 43, 0.78), rgba(9, 13, 25, 0.64))'
                      : 'linear-gradient(145deg, rgba(255, 255, 255, 0.88), rgba(241, 245, 249, 0.72))',
                    borderColor: visualReadMode
                      ? `${readGlow}58`
                      : darkMode
                      ? 'rgba(255, 255, 255, 0.2)'
                      : 'rgba(15, 23, 42, 0.14)',
                    boxShadow: darkMode
                      ? `0 22px 48px -12px rgba(0, 0, 0, 0.65), 0 0 32px -4px ${visualReadMode ? readGlow : editGlow}40, inset 0 1px 0 rgba(255, 255, 255, 0.22)`
                      : `0 22px 48px -12px rgba(15, 23, 42, 0.16), 0 0 32px -4px ${visualReadMode ? readGlow : editGlow}32, inset 0 1px 0 rgba(255, 255, 255, 0.95)`,
                  }}
                >
                  {/* Specular glass top sheen */}
                  <div
                    className="absolute inset-x-2 top-1 h-9 rounded-t-[22px] pointer-events-none"
                    style={{
                      background: darkMode
                        ? 'linear-gradient(180deg, rgba(255,255,255,0.16) 0%, transparent 100%)'
                        : 'linear-gradient(180deg, rgba(255,255,255,0.85) 0%, transparent 100%)',
                    }}
                  />

                  {/* Edit Mode Icon Layer */}
                  <motion.div
                    className="absolute inset-0 flex items-center justify-center"
                    initial={
                      transition.fromReadMode
                        ? { opacity: 0, scale: 0.38, rotate: -85 }
                        : { opacity: 1, scale: 1, rotate: 0 }
                    }
                    animate={
                      visualReadMode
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
                    <Pencil
                      className="w-10 h-10"
                      strokeWidth={1.85}
                      style={{
                        color: editCore,
                        fill: `${editGlow}26`,
                        filter: `drop-shadow(0 0 12px ${editGlow}65)`,
                      }}
                    />
                  </motion.div>

                  {/* Read Mode Eye Icon Layer */}
                  <motion.div
                    className="absolute inset-0 flex items-center justify-center"
                    initial={
                      transition.fromReadMode
                        ? { opacity: 1, scale: 1, rotate: 0 }
                        : { opacity: 0, scale: 0.38, rotate: -85 }
                    }
                    animate={
                      visualReadMode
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
                    <Eye
                      className="w-11 h-11"
                      strokeWidth={1.85}
                      style={{
                        color: readCore,
                        fill: `${readGlow}2e`,
                        filter: `drop-shadow(0 0 12px ${readGlow}80)`,
                      }}
                    />
                  </motion.div>
                </div>

                {/* Minimal liquid-glass mode pill caption */}
                <div
                  className="px-3.5 py-1 rounded-full border text-[11px] font-semibold tracking-[0.14em] uppercase transition-colors duration-300"
                  style={{
                    background: darkMode
                      ? 'rgba(15, 23, 42, 0.68)'
                      : 'rgba(255, 255, 255, 0.82)',
                    borderColor: darkMode
                      ? 'rgba(255, 255, 255, 0.14)'
                      : 'rgba(15, 23, 42, 0.1)',
                    color: darkMode ? '#e2e8f0' : '#1e293b',
                    boxShadow: darkMode
                      ? '0 8px 20px rgba(0, 0, 0, 0.35)'
                      : '0 8px 20px rgba(15, 23, 42, 0.08)',
                  }}
                >
                  {visualReadMode ? 'Read Mode' : 'Edit Mode'}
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

ReadModeTransitionOverlay.displayName = 'ReadModeTransitionOverlay';
