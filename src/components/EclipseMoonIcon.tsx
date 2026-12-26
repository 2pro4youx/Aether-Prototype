import React, { useId } from 'react';
import { EclipseCycleId, ECLIPSE_CYCLES, useEclipseCycle } from '../utils/eclipseCycles';

interface EclipseMoonIconProps {
  size?: number;
  className?: string;
  /** Optional explicit cycle override (defaults to synced live virtual eclipse cycle) */
  cycleId?: EclipseCycleId;
  /** Render muted/dimmed appearance (e.g. when offline) */
  dimmed?: boolean;
}

/**
 * Minimal geometric solar-lunar eclipse emblem synced dynamically to all 12 virtual eclipse cycles.
 * Pure crisp vector geometry with zero heavy blur bloat.
 */
export const EclipseMoonIcon: React.FC<EclipseMoonIconProps> = ({
  size = 18,
  className = '',
  cycleId,
  dimmed = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const { cycle: liveCycle } = useEclipseCycle();
  const activeCycle = cycleId
    ? ECLIPSE_CYCLES.find((c) => c.id === cycleId) || liveCycle
    : liveCycle;

  const maskId = `eclipse-cycle-${uid}`;
  const clipId = `eclipse-disc-${uid}`;
  const penumbraGradId = `eclipse-penumbra-${uid}`;
  const resolvedId = activeCycle.id;

  const opacity = dimmed ? 0.52 : 1;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      data-icon-preserve="true"
      style={{ opacity }}
      className={`shrink-0 transition-opacity duration-500 ${className}`}
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="12" cy="12" r="8.2" />
        </clipPath>

        {resolvedId === 'total-solar-eclipse' && (
          <mask id={maskId}>
            <rect width="24" height="24" fill="white" />
            <circle cx="9.6" cy="9.6" r="7.2" fill="black" />
          </mask>
        )}

        {resolvedId === 'partial-eclipse' && (
          <mask id={maskId}>
            <rect width="24" height="24" fill="white" />
            <circle cx="16.4" cy="9.2" r="6.6" fill="black" />
          </mask>
        )}

        {resolvedId === 'waxing-crescent' && (
          <mask id={maskId}>
            <rect width="24" height="24" fill="white" />
            <circle cx="9.2" cy="12" r="7.7" fill="black" />
          </mask>
        )}

        {resolvedId === 'waning-crescent' && (
          <mask id={maskId}>
            <rect width="24" height="24" fill="white" />
            <circle cx="14.8" cy="12" r="7.7" fill="black" />
          </mask>
        )}

        {resolvedId === 'penumbral-eclipse' && (
          <linearGradient id={penumbraGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#090d16" stopOpacity="0.9" />
            <stop offset="52%" stopColor="#1e293b" stopOpacity="0.58" />
            <stop offset="100%" stopColor={activeCycle.litColor} stopOpacity="0.06" />
          </linearGradient>
        )}
      </defs>

      {resolvedId === 'total-solar-eclipse' && (
        <>
          <circle
            cx="13.2"
            cy="13.2"
            r="7.1"
            fill={activeCycle.litColor}
            mask={`url(#${maskId})`}
          />
          <circle
            cx="9.6"
            cy="9.6"
            r="6.8"
            fill={activeCycle.umbraColor}
            stroke={activeCycle.rimColor}
            strokeOpacity="0.45"
            strokeWidth="0.9"
          />
        </>
      )}

      {resolvedId === 'annular-eclipse' && (
        <>
          <circle
            cx="12"
            cy="12"
            r="8.1"
            fill="none"
            stroke={activeCycle.rimColor}
            strokeWidth="1.9"
          />
          <circle
            cx="12"
            cy="12"
            r="6.1"
            fill={activeCycle.umbraColor}
            stroke={activeCycle.litColor}
            strokeOpacity="0.32"
            strokeWidth="0.65"
          />
        </>
      )}

      {resolvedId === 'partial-eclipse' && (
        <>
          <circle
            cx="11.4"
            cy="12.6"
            r="7.6"
            fill={activeCycle.litColor}
            mask={`url(#${maskId})`}
          />
          <circle
            cx="16.4"
            cy="9.2"
            r="6.5"
            fill={activeCycle.umbraColor}
            stroke={activeCycle.rimColor}
            strokeOpacity="0.38"
            strokeWidth="0.8"
          />
        </>
      )}

      {resolvedId === 'penumbral-eclipse' && (
        <>
          <circle cx="12" cy="12" r="8.2" fill={activeCycle.litColor} />
          <circle cx="12" cy="12" r="8.2" fill={`url(#${penumbraGradId})`} />
          <circle
            cx="12"
            cy="12"
            r="8.2"
            stroke={activeCycle.rimColor}
            strokeOpacity="0.45"
            strokeWidth="0.8"
          />
        </>
      )}

      {resolvedId === 'blood-moon-totality' && (
        <>
          <circle cx="12" cy="12" r="8.2" fill={activeCycle.umbraColor} />
          <circle
            cx="10.4"
            cy="10.4"
            r="5.6"
            fill={activeCycle.litColor}
            fillOpacity="0.16"
            clipPath={`url(#${clipId})`}
          />
          <circle
            cx="12"
            cy="12"
            r="8.2"
            stroke={activeCycle.rimColor}
            strokeOpacity="0.72"
            strokeWidth="1.05"
          />
        </>
      )}

      {resolvedId === 'new-moon' && (
        <circle
          cx="12"
          cy="12"
          r="8.1"
          fill={activeCycle.umbraColor}
          stroke={activeCycle.rimColor}
          strokeOpacity="0.42"
          strokeWidth="1"
        />
      )}

      {resolvedId === 'waxing-crescent' && (
        <>
          <circle
            cx="12"
            cy="12"
            r="8.1"
            fill={activeCycle.umbraColor}
            stroke={activeCycle.rimColor}
            strokeOpacity="0.22"
            strokeWidth="0.8"
          />
          <circle
            cx="12"
            cy="12"
            r="8.1"
            fill={activeCycle.litColor}
            mask={`url(#${maskId})`}
          />
        </>
      )}

      {resolvedId === 'waning-crescent' && (
        <>
          <circle
            cx="12"
            cy="12"
            r="8.1"
            fill={activeCycle.umbraColor}
            stroke={activeCycle.rimColor}
            strokeOpacity="0.22"
            strokeWidth="0.8"
          />
          <circle
            cx="12"
            cy="12"
            r="8.1"
            fill={activeCycle.litColor}
            mask={`url(#${maskId})`}
          />
        </>
      )}

      {resolvedId === 'first-quarter' && (
        <>
          <circle
            cx="12"
            cy="12"
            r="8.1"
            fill={activeCycle.umbraColor}
            stroke={activeCycle.rimColor}
            strokeOpacity="0.28"
            strokeWidth="0.85"
          />
          <path
            d="M12 3.9 A8.1 8.1 0 0 1 12 20.1 Z"
            fill={activeCycle.litColor}
          />
        </>
      )}

      {resolvedId === 'waxing-gibbous' && (
        <>
          <circle
            cx="12"
            cy="12"
            r="8.1"
            fill={activeCycle.umbraColor}
            stroke={activeCycle.rimColor}
            strokeOpacity="0.28"
            strokeWidth="0.85"
          />
          <path
            d="M12 3.9 A8.1 8.1 0 0 1 12 20.1 A4.3 8.1 0 0 1 12 3.9 Z"
            fill={activeCycle.litColor}
          />
        </>
      )}

      {resolvedId === 'full-moon' && (
        <>
          <circle
            cx="12"
            cy="12"
            r="8.1"
            fill={activeCycle.litColor}
            stroke={activeCycle.rimColor}
            strokeOpacity="0.65"
            strokeWidth="0.9"
          />
          {/* Subtle minimal mare markings */}
          <circle cx="9.6" cy="9.8" r="1.7" fill="#94a3b8" fillOpacity="0.22" />
          <circle cx="14.2" cy="13.5" r="2.1" fill="#94a3b8" fillOpacity="0.18" />
          <circle cx="13.4" cy="8.8" r="1.1" fill="#94a3b8" fillOpacity="0.18" />
        </>
      )}

      {resolvedId === 'waning-gibbous' && (
        <>
          <circle
            cx="12"
            cy="12"
            r="8.1"
            fill={activeCycle.umbraColor}
            stroke={activeCycle.rimColor}
            strokeOpacity="0.28"
            strokeWidth="0.85"
          />
          <path
            d="M12 3.9 A8.1 8.1 0 0 0 12 20.1 A4.3 8.1 0 0 0 12 3.9 Z"
            fill={activeCycle.litColor}
          />
        </>
      )}
    </svg>
  );
};
