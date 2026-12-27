import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LiquidGlassTooltip } from './LiquidGlassTooltip';
import { useEclipseCycle } from '../utils/eclipseCycles';
import { useLowEndMode } from '../utils/lowEndMode';

interface HeaderConnectivityMoonProps {
  isOnline: boolean;
  darkMode: boolean;
  accentColor: string;
  pendingOfflineCount?: number;
  size?: number;
  tooltipSide?: 'bottom' | 'right';
}

/**
 * Icon-only top-header connectivity indicator:
 * - Full Moon when Online, Crescent Moon when Offline.
 * - Multi-stage orbital corona + diamond-ring eclipse morph animation whenever connectivity flips or cycle shifts.
 * - Hovering reveals frosted liquid-glass tooltip text matching Aether Note.
 * - Supports Lunar New Year (red moon) & New Year (yellow whole moon) palettes.
 */
export const HeaderConnectivityMoon: React.FC<HeaderConnectivityMoonProps> = ({
  isOnline,
  darkMode,
  accentColor,
  pendingOfflineCount = 0,
  size = 16,
  tooltipSide = 'bottom',
}) => {
  const uid = useId().replace(/:/g, '');
  const maskId = `header-moon-mask-${uid}`;
  const glowGradId = `header-moon-corona-${uid}`;
  const { cycle, festivalTheme, sizeScale } = useEclipseCycle();
  const [lowEndMode] = useLowEndMode();

  const isFirstRender = useRef(true);
  const prevCycleRef = useRef(cycle.id);
  const [transitionPulse, setTransitionPulse] = useState(0);
  const [isBursting, setIsBursting] = useState(false);

  // Subtle initial arrival shimmer on Dashboard mount + dramatic eclipse burst on connectivity or lunar cycle switches
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      const timer = window.setTimeout(() => {
        setTransitionPulse(1);
        setIsBursting(true);
      }, 180);
      const endTimer = window.setTimeout(() => {
        setIsBursting(false);
      }, 1450);
      return () => {
        window.clearTimeout(timer);
        window.clearTimeout(endTimer);
      };
    }

    setTransitionPulse((prev) => prev + 1);
    setIsBursting(true);
    const endTimer = window.setTimeout(() => setIsBursting(false), 1550);
    return () => window.clearTimeout(endTimer);
  }, [isOnline]);

  useEffect(() => {
    if (prevCycleRef.current === cycle.id) return;
    prevCycleRef.current = cycle.id;
    setTransitionPulse((prev) => prev + 1);
    setIsBursting(true);
    const endTimer = window.setTimeout(() => setIsBursting(false), 1400);
    return () => window.clearTimeout(endTimer);
  }, [cycle.id]);

  // Subtle day-to-day orbital size variance scaled appropriately for the header capsule
  const scaledSize = Math.max(
    13,
    Math.min(19, Math.round(size * (0.9 + (sizeScale - 0.82) * 0.45)))
  );

  // Determine moon palette honoring festival weeks (Lunar New Year crimson, New Year yellow) & Weekends (glowing green)
  const isWeekendGlow = festivalTheme === 'weekend';
  const weekendHaloGradId = `header-moon-weekend-halo-${uid}`;

  const litFill =
    festivalTheme === 'lunar-new-year'
      ? '#ef4444'
      : festivalTheme === 'new-year'
      ? '#fde047'
      : isWeekendGlow
      ? '#4ade80'
      : isOnline
      ? darkMode
        ? '#f8fafc'
        : '#f1f5f9'
      : darkMode
      ? '#e2e8f0'
      : '#f8fafc';

  const discBackFill =
    festivalTheme === 'lunar-new-year'
      ? '#450a0a'
      : festivalTheme === 'new-year'
      ? isOnline
        ? '#fde047'
        : '#1e1b09'
      : isWeekendGlow
      ? '#052e16'
      : darkMode
      ? '#0b0f1a'
      : '#1e293b';

  const rimStroke =
    festivalTheme === 'lunar-new-year'
      ? '#f87171'
      : festivalTheme === 'new-year'
      ? '#facc15'
      : isWeekendGlow
      ? '#86efac'
      : isOnline
      ? darkMode
        ? 'rgba(255,255,255,0.65)'
        : 'rgba(15,23,42,0.45)'
      : darkMode
      ? 'rgba(251,191,36,0.65)'
      : 'rgba(180,83,9,0.6)';

  const craterFill =
    festivalTheme === 'lunar-new-year'
      ? '#991b1b'
      : festivalTheme === 'new-year'
      ? '#ca8a04'
      : isWeekendGlow
      ? '#15803d'
      : '#94a3b8';

  const tooltipTitle = isOnline ? 'Online' : 'Offline';

  const tooltipAccent =
    festivalTheme === 'lunar-new-year'
      ? '#ef4444'
      : festivalTheme === 'new-year'
      ? '#facc15'
      : isWeekendGlow
      ? '#22c55e'
      : isOnline
      ? accentColor
      : '#f59e0b';

  const morphDuration = lowEndMode ? 0.34 : 0.96;

  return (
    <LiquidGlassTooltip
      title={tooltipTitle}
      darkMode={darkMode}
      accentColor={tooltipAccent}
      isActive={!isOnline || festivalTheme !== 'default'}
      side={tooltipSide}
    >
      <div
        role="status"
        tabIndex={0}
        aria-label={tooltipTitle}
        className="relative w-6 h-6 rounded-full flex items-center justify-center shrink-0 cursor-default focus:outline-none overflow-visible"
      >
        {/* Multi-Stage Orbital Eclipse Burst on Connectivity Flip or Cycle Rollover */}
        <AnimatePresence>
          {isBursting && transitionPulse > 0 && (
            <React.Fragment key={`moon-fx-group-${transitionPulse}`}>
              {/* Outer expanding corona shockwave */}
              <motion.span
                initial={{ opacity: 0.92, scale: 0.55 }}
                animate={{ opacity: 0, scale: 2.15 }}
                exit={{ opacity: 0 }}
                transition={{ duration: lowEndMode ? 0.45 : 1.18, ease: [0.16, 1, 0.3, 1] }}
                aria-hidden="true"
                className="absolute inset-0 rounded-full pointer-events-none"
                style={{
                  border: `1.5px solid ${tooltipAccent}`,
                  boxShadow: lowEndMode ? undefined : `0 0 14px ${tooltipAccent}95`,
                }}
              />

              {/* Counter-rotating segmented orbital astrolabe ring */}
              <motion.svg
                viewBox="0 0 36 36"
                fill="none"
                aria-hidden="true"
                data-icon-preserve="true"
                initial={{ opacity: 0.9, scale: 0.72, rotate: isOnline ? -110 : 110 }}
                animate={{ opacity: 0, scale: 1.95, rotate: isOnline ? 95 : -95 }}
                exit={{ opacity: 0 }}
                transition={{ duration: lowEndMode ? 0.42 : 1.05, ease: [0.22, 1, 0.36, 1] }}
                className="absolute -inset-1.5 w-9 h-9 pointer-events-none"
              >
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  stroke={tooltipAccent}
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeDasharray="16 8 4 8"
                />
              </motion.svg>

              {/* Diamond-ring totality flare */}
              {!lowEndMode && (
                <motion.span
                  initial={{ opacity: 0, scale: 0.6, rotate: 0 }}
                  animate={{ opacity: [0, 0.95, 0], scale: [0.65, 1.55, 1.1], rotate: isOnline ? 75 : -75 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.92, ease: [0.22, 1, 0.36, 1] }}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full pointer-events-none"
                  style={{
                    background: `radial-gradient(circle, ${tooltipAccent}66 0%, transparent 72%)`,
                  }}
                />
              )}
            </React.Fragment>
          )}
        </AnimatePresence>

        {/* Diamond glint spark anchoring on connectivity transition */}
        {isBursting && transitionPulse > 0 && (
          <motion.span
            key={`moon-spark-${transitionPulse}`}
            initial={{ opacity: 0, scale: 0.2, x: isOnline ? -5 : 5, y: -5 }}
            animate={{
              opacity: [0, 1, 0],
              scale: [0.3, 1.35, 0.4],
              x: isOnline ? [5, 7, 5] : [-5, -7, -5],
              y: [-6, -7, -5],
            }}
            transition={{ duration: lowEndMode ? 0.38 : 0.88, ease: [0.16, 1, 0.3, 1] }}
            aria-hidden="true"
            className="absolute w-1.5 h-1.5 rounded-full pointer-events-none"
            style={{
              backgroundColor: isOnline ? '#ffffff' : '#fde68a',
              boxShadow: lowEndMode ? undefined : `0 0 8px ${tooltipAccent}`,
            }}
          />
        )}

        <motion.div
          key={`moon-scale-${transitionPulse}`}
          initial={false}
          animate={
            transitionPulse > 0
              ? {
                  scale: lowEndMode ? [1, 1.18, 1] : [1, 1.34, 0.92, 1.08, 1],
                  rotate: lowEndMode ? 0 : isOnline ? [0, -14, 6, 0] : [0, 16, -6, 0],
                }
              : { scale: 1, rotate: 0 }
          }
          transition={{ duration: morphDuration, ease: [0.22, 1, 0.36, 1] }}
          className="flex items-center justify-center relative"
          style={{
            filter: isWeekendGlow
              ? 'drop-shadow(0 0 7px rgba(74, 222, 128, 0.85)) drop-shadow(0 0 13px rgba(34, 197, 94, 0.48))'
              : !lowEndMode && isOnline
              ? `drop-shadow(0 0 5px ${tooltipAccent}45)`
              : undefined,
          }}
        >
          <svg
            width={scaledSize}
            height={scaledSize}
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            data-icon-preserve="true"
            className="shrink-0 overflow-visible transition-[width,height] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
          >
            <defs>
              <radialGradient id={glowGradId} cx="38%" cy="34%" r="68%">
                <stop offset="0%" stopColor={isWeekendGlow ? '#86efac' : litFill} stopOpacity="1" />
                <stop offset="100%" stopColor={litFill} stopOpacity="0.92" />
              </radialGradient>
              {isWeekendGlow && (
                <radialGradient id={weekendHaloGradId} cx="50%" cy="50%" r="50%">
                  <stop offset="50%" stopColor="#4ade80" stopOpacity="0.52" />
                  <stop offset="100%" stopColor="#22c55e" stopOpacity="0" />
                </radialGradient>
              )}
              <mask id={maskId}>
                <rect width="24" height="24" fill="white" />
                <motion.circle
                  initial={false}
                  animate={
                    isOnline
                      ? { cx: -7, cy: 12, r: 6.4 }
                      : { cx: 8.4, cy: 12, r: 7.75 }
                  }
                  transition={{
                    duration: lowEndMode ? 0.32 : 0.94,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  fill="black"
                />
              </mask>
            </defs>

            {isWeekendGlow && (
              <circle cx="12" cy="12" r="11.6" fill={`url(#${weekendHaloGradId})`} />
            )}

            {/* Dark cosmic lunar backdrop disc so moon silhouette pops cleanly on light & dark chrome */}
            <circle
              cx="12"
              cy="12"
              r="8.4"
              fill={discBackFill}
              stroke={rimStroke}
              strokeWidth="0.95"
            />

            {/* Illuminated Full Moon (Online) or smoothly carved Crescent (Offline) */}
            <circle
              cx="12"
              cy="12"
              r="8.2"
              fill={`url(#${glowGradId})`}
              mask={`url(#${maskId})`}
            />

            {/* Subtle mare craters visible on Full Moon */}
            <motion.g
              initial={false}
              animate={{ opacity: isOnline ? 1 : 0, scale: isOnline ? 1 : 0.85 }}
              transition={{ duration: lowEndMode ? 0.22 : 0.55 }}
              style={{ transformOrigin: '12px 12px' }}
            >
              <circle cx="9.6" cy="9.9" r="1.55" fill={craterFill} fillOpacity="0.24" />
              <circle cx="14.2" cy="13.4" r="2.0" fill={craterFill} fillOpacity="0.2" />
              <circle cx="13.2" cy="8.8" r="1.05" fill={craterFill} fillOpacity="0.2" />
            </motion.g>
          </svg>
        </motion.div>
      </div>
    </LiquidGlassTooltip>
  );
};
