import React, { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { LiquidGlassTooltip } from './LiquidGlassTooltip';
import { useEclipseCycle } from '../utils/eclipseCycles';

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
 * - Smoothly morphs phase with an orbital halo pulse whenever connectivity changes.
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
  const { festivalTheme, sizeScale } = useEclipseCycle();

  const isFirstRender = useRef(true);
  const [transitionPulse, setTransitionPulse] = useState(0);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    setTransitionPulse((prev) => prev + 1);
  }, [isOnline]);

  // Subtle day-to-day orbital size variance scaled appropriately for the header capsule
  const scaledSize = Math.max(
    13,
    Math.min(19, Math.round(size * (0.9 + (sizeScale - 0.82) * 0.45)))
  );

  // Determine moon palette honoring festival weeks (Lunar New Year crimson, New Year yellow)
  const litFill =
    festivalTheme === 'lunar-new-year'
      ? '#ef4444'
      : festivalTheme === 'new-year'
      ? '#fde047'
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
      : darkMode
      ? '#0b0f1a'
      : '#1e293b';

  const rimStroke =
    festivalTheme === 'lunar-new-year'
      ? '#f87171'
      : festivalTheme === 'new-year'
      ? '#facc15'
      : isOnline
      ? darkMode
        ? 'rgba(255,255,255,0.55)'
        : 'rgba(15,23,42,0.42)'
      : darkMode
      ? 'rgba(251,191,36,0.55)'
      : 'rgba(180,83,9,0.55)';

  const craterFill =
    festivalTheme === 'lunar-new-year'
      ? '#991b1b'
      : festivalTheme === 'new-year'
      ? '#ca8a04'
      : '#94a3b8';

  const tooltipTitle = isOnline ? 'Online' : 'Offline';
  const tooltipMeta = isOnline
    ? 'Cloud sync & AI connected'
    : pendingOfflineCount > 0
    ? `${pendingOfflineCount} pending local ${pendingOfflineCount === 1 ? 'change' : 'changes'}`
    : 'Working locally';

  const tooltipAccent =
    festivalTheme === 'lunar-new-year'
      ? '#ef4444'
      : festivalTheme === 'new-year'
      ? '#facc15'
      : isOnline
      ? accentColor
      : '#f59e0b';

  return (
    <LiquidGlassTooltip
      title={tooltipTitle}
      meta={tooltipMeta}
      darkMode={darkMode}
      accentColor={tooltipAccent}
      isActive={!isOnline || festivalTheme !== 'default'}
      side={tooltipSide}
    >
      <div
        role="status"
        tabIndex={0}
        aria-label={`${tooltipTitle} — ${tooltipMeta}`}
        className="relative w-6 h-6 rounded-full flex items-center justify-center shrink-0 cursor-default focus:outline-none"
      >
        {/* Expanding halo pulse whenever connectivity switches */}
        {transitionPulse > 0 && (
          <motion.span
            key={`moon-halo-${transitionPulse}`}
            initial={{ opacity: 0.78, scale: 0.75 }}
            animate={{ opacity: 0, scale: 1.95 }}
            transition={{ duration: 1.15, ease: [0.16, 1, 0.3, 1] }}
            aria-hidden="true"
            className="absolute inset-0 rounded-full pointer-events-none"
            style={{
              border: `1.5px solid ${tooltipAccent}`,
              boxShadow: `0 0 12px ${tooltipAccent}80`,
            }}
          />
        )}

        <motion.div
          animate={
            transitionPulse > 0
              ? {
                  scale: [1, 1.24, 1],
                }
              : { scale: 1 }
          }
          key={`moon-scale-${transitionPulse}`}
          transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
          className="flex items-center justify-center"
        >
          <svg
            width={scaledSize}
            height={scaledSize}
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            data-icon-preserve="true"
            className="shrink-0 overflow-visible"
          >
            <defs>
              <mask id={maskId}>
                <rect width="24" height="24" fill="white" />
                <motion.circle
                  initial={false}
                  animate={
                    isOnline
                      ? { cx: -6, cy: 12, r: 6.8 }
                      : { cx: 8.6, cy: 12, r: 7.7 }
                  }
                  transition={{
                    duration: 0.92,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  fill="black"
                />
              </mask>
            </defs>

            {/* Dark cosmic lunar backdrop disc so moon silhouette pops on both light & dark glass */}
            <circle
              cx="12"
              cy="12"
              r="8.4"
              fill={discBackFill}
              stroke={rimStroke}
              strokeWidth="0.95"
            />

            {/* Illuminated Full Moon (Online) or smoothly masked Crescent (Offline) */}
            <circle
              cx="12"
              cy="12"
              r="8.2"
              fill={litFill}
              mask={`url(#${maskId})`}
            />

            {/* Subtle mare craters visible on Full Moon */}
            <motion.g
              initial={false}
              animate={{ opacity: isOnline ? 1 : 0 }}
              transition={{ duration: 0.55 }}
            >
              <circle cx="9.6" cy="9.9" r="1.55" fill={craterFill} fillOpacity="0.22" />
              <circle cx="14.2" cy="13.4" r="2.0" fill={craterFill} fillOpacity="0.18" />
              <circle cx="13.2" cy="8.8" r="1.05" fill={craterFill} fillOpacity="0.18" />
            </motion.g>
          </svg>
        </motion.div>
      </div>
    </LiquidGlassTooltip>
  );
};
