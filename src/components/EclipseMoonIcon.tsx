import React, { useId } from 'react';

interface EclipseMoonIconProps {
  size?: number;
  className?: string;
}

/**
 * Minimal geometric solar-lunar eclipse emblem:
 * Crisp crescent rim & subtle eclipsed lunar disc with zero multi-stop corona blur bloat.
 */
export const EclipseMoonIcon: React.FC<EclipseMoonIconProps> = ({
  size = 18,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const maskId = `eclipse-min-${uid}`;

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
        <mask id={maskId}>
          <rect width="24" height="24" fill="white" />
          <circle cx="9.6" cy="9.6" r="7.2" fill="black" />
        </mask>
      </defs>

      {/* Luminous minimal eclipsed crescent */}
      <circle
        cx="13.2"
        cy="13.2"
        r="7.1"
        fill="#fef3c7"
        mask={`url(#${maskId})`}
      />

      {/* Crisp minimal lunar disc rim */}
      <circle
        cx="9.6"
        cy="9.6"
        r="6.8"
        fill="#0b0e16"
        stroke="#fbbf24"
        strokeOpacity="0.42"
        strokeWidth="0.9"
      />
    </svg>
  );
};
