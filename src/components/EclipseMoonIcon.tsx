import React, { useId } from 'react';

interface EclipseMoonIconProps {
  size?: number;
  className?: string;
}

/**
 * Custom Solar-Lunar Eclipse vector emblem:
 * Dark eclipsing moon disc overlapping upper-left of a radiant solar crescent & warm corona.
 */
export const EclipseMoonIcon: React.FC<EclipseMoonIconProps> = ({
  size = 18,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const coronaGradId = `eclipse-corona-${uid}`;
  const sunGradId = `eclipse-sun-${uid}`;
  const moonGradId = `eclipse-moon-${uid}`;
  const rimGradId = `eclipse-rim-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      data-icon-preserve="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <radialGradient id={coronaGradId} cx="62%" cy="62%" r="54%">
          <stop offset="0%" stopColor="#fffbeb" stopOpacity="0.95" />
          <stop offset="48%" stopColor="#fbbf24" stopOpacity="0.58" />
          <stop offset="78%" stopColor="#ea580c" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#ea580c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={sunGradId} cx="52%" cy="52%" r="56%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="48%" stopColor="#fef3c7" />
          <stop offset="82%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#f59e0b" />
        </radialGradient>
        <linearGradient id={moonGradId} x1="20%" y1="15%" x2="88%" y2="88%">
          <stop offset="0%" stopColor="#08090d" />
          <stop offset="72%" stopColor="#12141c" />
          <stop offset="100%" stopColor="#1d1a18" />
        </linearGradient>
        <linearGradient id={rimGradId} x1="25%" y1="85%" x2="88%" y2="25%">
          <stop offset="0%" stopColor="#fef3c7" stopOpacity="0.85" />
          <stop offset="55%" stopColor="#fbbf24" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#ea580c" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Soft solar corona glow */}
      <circle cx="13.8" cy="13.8" r="10.2" fill={`url(#${coronaGradId})`} />

      {/* Luminous eclipsing solar disc behind the moon */}
      <circle cx="13.6" cy="13.6" r="6.85" fill={`url(#${sunGradId})`} />

      {/* Dark lunar disc eclipsing from top-left */}
      <circle
        cx="9.85"
        cy="9.85"
        r="6.95"
        fill={`url(#${moonGradId})`}
        stroke={`url(#${rimGradId})`}
        strokeWidth="0.65"
      />
    </svg>
  );
};
