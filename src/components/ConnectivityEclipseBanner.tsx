import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ColorPalette } from '../types';
import { useLowEndMode } from '../utils/lowEndMode';

interface ConnectivityEclipseBannerProps {
  isOnline: boolean;
  darkMode: boolean;
  activePalette: ColorPalette;
  pendingOfflineCount?: number;
  /** True when the centered desktop header pill is visible so the banner steps cleanly below it */
  isDesktopHeaderVisible?: boolean;
}

interface EclipseConnectivityTransition {
  key: number;
  kind: 'back-online' | 'went-offline';
}

const ANIMATION_VISIBLE_MS = 4200;

/**
 * Seamless, zero-blocker top Eclipse connectivity animation.
 * - Internet returns ("eclipse is back"): separated lunar & solar discs orbit slowly into Totality
 *   over ~2.8s while the corona blooms and displays clear "Online" status.
 * - Internet drops ("eclipse is gone"): aligned lunar occultation slowly drifts away and dims
 *   over ~2.8s into quiet darkness while displaying clear "Offline" status.
 * - Zero full-screen loading overlays; purely GPU transform/opacity composited.
 */
export const ConnectivityEclipseBanner: React.FC<ConnectivityEclipseBannerProps> = React.memo(
  ({
    isOnline,
    darkMode,
    activePalette,
    pendingOfflineCount = 0,
    isDesktopHeaderVisible = true,
  }) => {
    const uid = useId().replace(/:/g, '');
    const [lowEndMode] = useLowEndMode();
    const prevOnlineRef = useRef<boolean>(isOnline);
    const seqRef = useRef(0);
    const hideTimerRef = useRef<number | null>(null);
    const [transition, setTransition] = useState<EclipseConnectivityTransition | null>(null);

    useEffect(() => {
      if (prevOnlineRef.current === isOnline) return;
      prevOnlineRef.current = isOnline;

      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }

      const nextKey = ++seqRef.current;
      setTransition({
        key: nextKey,
        kind: isOnline ? 'back-online' : 'went-offline',
      });

      hideTimerRef.current = window.setTimeout(() => {
        setTransition((cur) => (cur?.key === nextKey ? null : cur));
        hideTimerRef.current = null;
      }, ANIMATION_VISIBLE_MS);
    }, [isOnline]);

    useEffect(() => {
      return () => {
        if (hideTimerRef.current !== null) {
          window.clearTimeout(hideTimerRef.current);
        }
      };
    }, []);

    if (typeof document === 'undefined') return null;

    const isBackOnline = transition?.kind === 'back-online';

    return createPortal(
      <AnimatePresence mode="wait">
        {transition && (
          <motion.div
            key={`eclipse-net-${transition.key}-${transition.kind}`}
            initial={{ opacity: 0, y: -22, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.96 }}
            transition={{
              duration: 0.58,
              ease: [0.22, 1, 0.36, 1],
            }}
            role="status"
            aria-live="polite"
            className={`fixed inset-x-0 z-[390] flex justify-center px-3 pointer-events-none select-none ${
              isDesktopHeaderVisible ? 'top-[4.15rem] md:top-[5.35rem]' : 'top-4 md:top-5'
            }`}
          >
            <div
              className={`relative overflow-hidden flex items-center gap-3.5 px-4 py-2.5 rounded-2xl border shadow-2xl ${
                lowEndMode ? '' : 'backdrop-blur-2xl'
              } ${
                darkMode
                  ? 'bg-slate-950/90 border-white/15 text-slate-100 shadow-black/70'
                  : 'bg-white/94 border-slate-300/80 text-slate-900 shadow-slate-500/20'
              }`}
              style={{
                borderColor: isBackOnline
                  ? `${activePalette.primary}55`
                  : darkMode
                  ? 'rgba(148,163,184,0.22)'
                  : 'rgba(100,116,139,0.28)',
                boxShadow: isBackOnline
                  ? `0 14px 38px -10px ${activePalette.primary}45`
                  : undefined,
              }}
            >
              {/* Soft expanding orbital sheen inside banner */}
              <motion.div
                aria-hidden="true"
                initial={{ opacity: isBackOnline ? 0 : 0.38, scale: isBackOnline ? 0.65 : 1.05 }}
                animate={{ opacity: isBackOnline ? 0.24 : 0, scale: isBackOnline ? 1.2 : 0.7 }}
                transition={{ duration: 2.9, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 pointer-events-none"
                style={{
                  background: isBackOnline
                    ? `radial-gradient(circle at 26px 50%, ${activePalette.primary}45, transparent 62%)`
                    : 'radial-gradient(circle at 26px 50%, rgba(148,163,184,0.28), transparent 62%)',
                }}
              />

              {/* Animated Celestial Eclipse Emblem (2.8s long smooth orbital convergence / separation) */}
              <div className="relative w-10 h-10 shrink-0 flex items-center justify-center">
                {/* Outer Corona Glow Ring */}
                <motion.span
                  aria-hidden="true"
                  initial={{
                    opacity: isBackOnline ? 0.08 : 0.78,
                    scale: isBackOnline ? 0.62 : 1,
                  }}
                  animate={{
                    opacity: isBackOnline ? [0.12, 0.92, 0.65] : [0.78, 0.25, 0],
                    scale: isBackOnline ? [0.68, 1.12, 1] : [1, 0.88, 0.68],
                  }}
                  transition={{
                    duration: 2.85,
                    times: [0, 0.74, 1],
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="absolute inset-0 rounded-full border pointer-events-none"
                  style={{
                    borderColor: isBackOnline ? activePalette.primary : 'rgba(148,163,184,0.45)',
                    boxShadow: isBackOnline
                      ? `0 0 18px ${activePalette.primary}75`
                      : '0 0 10px rgba(148,163,184,0.22)',
                  }}
                />

                <svg
                  width="36"
                  height="36"
                  viewBox="0 0 40 40"
                  fill="none"
                  aria-hidden="true"
                  data-icon-preserve="true"
                  className="relative z-10 overflow-visible"
                >
                  <defs>
                    <radialGradient id={`sun-orb-${uid}`} cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#fef3c7" />
                      <stop offset="72%" stopColor="#fbbf24" />
                      <stop offset="100%" stopColor={activePalette.primary} />
                    </radialGradient>
                  </defs>

                  {/* Solar Disc */}
                  <motion.circle
                    cx="20"
                    cy="20"
                    r="10.5"
                    fill={`url(#sun-orb-${uid})`}
                    initial={{
                      opacity: isBackOnline ? 0.32 : 0.95,
                      scale: isBackOnline ? 0.88 : 1,
                    }}
                    animate={{
                      opacity: isBackOnline ? [0.32, 0.95, 1] : [0.95, 0.45, 0.16],
                      scale: isBackOnline ? [0.88, 1.04, 1] : [1, 0.92, 0.82],
                    }}
                    transition={{
                      duration: 2.85,
                      times: [0, 0.72, 1],
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    style={{ transformOrigin: '20px 20px' }}
                  />

                  {/* Moving Lunar Occultation Disc:
                      - back-online: glides smoothly from offset (+14, -4) into totality lock (0, 0)
                      - went-offline: starts locked in totality (0, 0) and drifts outward until eclipse is gone */}
                  <motion.circle
                    cx="20"
                    cy="20"
                    r="9.8"
                    initial={{
                      x: isBackOnline ? 14 : 0,
                      y: isBackOnline ? -4 : 0,
                      opacity: isBackOnline ? 0.72 : 1,
                    }}
                    animate={{
                      x: isBackOnline ? 0 : -15,
                      y: isBackOnline ? 0 : 4,
                      opacity: isBackOnline ? 1 : [1, 0.65, 0.25],
                    }}
                    transition={{
                      duration: 2.85,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    fill={darkMode ? '#070910' : '#0f172a'}
                    stroke={isBackOnline ? '#fde68a' : '#64748b'}
                    strokeOpacity={isBackOnline ? 0.7 : 0.4}
                    strokeWidth="0.9"
                  />

                  {/* Totality Diamond Rim Flash (blooms once aligned on return, extinguishes on drop) */}
                  <motion.circle
                    cx="20"
                    cy="20"
                    r="11.2"
                    fill="none"
                    stroke="#fef3c7"
                    strokeWidth="1.25"
                    initial={{
                      opacity: isBackOnline ? 0 : 0.68,
                      scale: isBackOnline ? 0.92 : 1,
                    }}
                    animate={{
                      opacity: isBackOnline ? [0, 0, 0.95, 0.55] : [0.68, 0.12, 0],
                      scale: isBackOnline ? [0.92, 0.95, 1.03, 1] : [1, 1.06, 1.1],
                    }}
                    transition={{
                      duration: 2.95,
                      times: [0, 0.56, 0.78, 1],
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    style={{ transformOrigin: '20px 20px' }}
                  />
                </svg>
              </div>

              {/* Explicit Online / Offline Status Typography */}
              <div className="relative z-10 flex flex-col min-w-0 pr-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-extrabold tracking-wide uppercase ${
                      isBackOnline
                        ? darkMode
                          ? 'text-emerald-300'
                          : 'text-emerald-700'
                        : darkMode
                        ? 'text-slate-300'
                        : 'text-slate-700'
                    }`}
                  >
                    {isBackOnline ? 'Online' : 'Offline'}
                  </span>
                  <span
                    className={`text-[11px] font-medium ${
                      darkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {isBackOnline ? '· Eclipse is back' : '· Eclipse is gone'}
                  </span>
                </div>
                <p
                  className={`text-[11px] leading-snug whitespace-nowrap ${
                    darkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {isBackOnline
                    ? pendingOfflineCount > 0
                      ? `Connection restored · Syncing ${pendingOfflineCount} local ${
                          pendingOfflineCount === 1 ? 'change' : 'changes'
                        }`
                      : 'Connection restored · Cloud sync active'
                    : 'Saving locally · Notes remain available offline'}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body
    );
  }
);

ConnectivityEclipseBanner.displayName = 'ConnectivityEclipseBanner';
