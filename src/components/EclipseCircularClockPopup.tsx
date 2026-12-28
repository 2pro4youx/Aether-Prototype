import React, { useId } from 'react';
import { BellRing } from 'lucide-react';
import { ColorPalette } from '../types';
import { formatClockTimerDigits } from '../utils/eclipseClock';

interface EclipseCircularClockPopupProps {
  activePalette: ColorPalette;
  darkMode: boolean;
  label: string;
  remainingMs: number;
  totalMs: number;
  nowMs: number;
  statusLabel?: string;
  checkpointNote?: string;
  isCompleted?: boolean;
  isAlarm?: boolean;
  compact?: boolean;
}

/**
 * Modern aesthetic circular clock popup for the minimized Eclipse launcher:
 * - Ticking circular seconds ring + progress arc
 * - Dim palette-colored Moon overlay behind the center time that grows as time passes
 * - Centered monospace time digits between the moon & perimeter ring
 */
export const EclipseCircularClockPopup: React.FC<EclipseCircularClockPopupProps> = React.memo(({
  activePalette,
  darkMode,
  label,
  remainingMs,
  totalMs,
  nowMs,
  statusLabel,
  checkpointNote,
  isCompleted = false,
  isAlarm = false,
  compact = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const ringGradId = `ec-ring-${uid}`;
  const moonGradId = `ec-moon-${uid}`;
  const umbraMaskId = `ec-umbra-${uid}`;

  const safeTotal = Math.max(1000, totalMs);
  const clampedRemaining = Math.max(0, Math.min(safeTotal, remainingMs));
  const elapsedRatio = isCompleted ? 1 : Math.max(0, Math.min(1, 1 - clampedRemaining / safeTotal));
  const remainingRatio = Math.max(0, Math.min(1, 1 - elapsedRatio));

  // Circular ring geometry
  const sizePx = compact ? 104 : 118;
  const cx = 60;
  const cy = 60;
  const r = 49;
  const circumference = 2 * Math.PI * r;
  const progressOffset = circumference * (1 - remainingRatio);

  // Ticking second hand synced smoothly to current clock / remaining seconds
  const currentSec = Math.floor(nowMs / 1000) % 60;
  const secRad = ((currentSec * 6 - 90) * Math.PI) / 180;
  const tickDotX = cx + r * Math.cos(secRad);
  const tickDotY = cy + r * Math.sin(secRad);

  // Dim moon overlay scales smoothly as time passes (0.52 -> 1.04 relative radius)
  const moonScale = 0.54 + elapsedRatio * 0.5;
  const moonRadius = 29 * moonScale;
  // Crescent shadow sweeps out gradually as progress builds toward totality
  const shadowOffsetX = 11 * (1 - elapsedRatio * 0.85);
  const timeDigits = isAlarm
    ? new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : formatClockTimerDigits(clampedRemaining);

  return (
    <div className="flex items-center gap-3 px-3.5 pt-3 pb-2.5">
      {/* Circular Clock Dial + Dynamic Dim Moon Behind Time */}
      <div
        className="relative shrink-0 flex items-center justify-center select-none"
        style={{ width: sizePx, height: sizePx }}
      >
        {/* Soft outer palette halo */}
        <div
          className="absolute inset-1 rounded-full pointer-events-none transition-opacity duration-500"
          style={{
            background: `radial-gradient(circle, ${activePalette.primary}${
              isCompleted ? '36' : '20'
            } 0%, transparent 72%)`,
          }}
        />

        <svg
          viewBox="0 0 120 120"
          width={sizePx}
          height={sizePx}
          className="overflow-visible relative z-0"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={activePalette.primary} />
              <stop offset="100%" stopColor={activePalette.accent} />
            </linearGradient>
            <radialGradient id={moonGradId} cx="42%" cy="38%" r="65%">
              <stop
                offset="0%"
                stopColor={activePalette.accent}
                stopOpacity={isCompleted ? '0.46' : '0.32'}
              />
              <stop
                offset="65%"
                stopColor={activePalette.primary}
                stopOpacity={isCompleted ? '0.32' : '0.2'}
              />
              <stop offset="100%" stopColor={activePalette.primary} stopOpacity="0.06" />
            </radialGradient>
            <mask id={umbraMaskId}>
              <rect width="120" height="120" fill="white" />
              <circle
                cx={cx + shadowOffsetX}
                cy={cy - shadowOffsetX * 0.45}
                r={moonRadius * 0.78}
                fill="black"
                fillOpacity={0.62 - elapsedRatio * 0.45}
              />
            </mask>
          </defs>

          {/* 60 subtle clock tick marks around the circle */}
          {Array.from({ length: 60 }).map((_, idx) => {
            const isMajor = idx % 5 === 0;
            const isCurrentTick = !isCompleted && idx === currentSec;
            const angle = ((idx * 6 - 90) * Math.PI) / 180;
            const rOuter = 56;
            const rInner = isMajor ? 51.8 : 53.6;
            const x1 = cx + rInner * Math.cos(angle);
            const y1 = cy + rInner * Math.sin(angle);
            const x2 = cx + rOuter * Math.cos(angle);
            const y2 = cy + rOuter * Math.sin(angle);
            return (
              <line
                key={idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={
                  isCurrentTick
                    ? activePalette.primary
                    : darkMode
                    ? '#ffffff'
                    : '#0f172a'
                }
                strokeOpacity={isCurrentTick ? 0.95 : isMajor ? 0.28 : 0.12}
                strokeWidth={isCurrentTick ? 1.8 : isMajor ? 1.25 : 0.8}
                strokeLinecap="round"
              />
            );
          })}

          {/* Dim Moon Overlay behind the centered time — changes size smoothly as time passes */}
          <g
            style={{
              transition: 'transform 0.7s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <circle
              cx={cx}
              cy={cy}
              r={moonRadius + 4}
              fill={activePalette.primary}
              fillOpacity={isCompleted ? 0.14 : 0.08}
            />
            <circle
              cx={cx}
              cy={cy}
              r={moonRadius}
              fill={`url(#${moonGradId})`}
              stroke={activePalette.primary}
              strokeOpacity={isCompleted ? 0.45 : 0.24}
              strokeWidth="0.9"
              mask={`url(#${umbraMaskId})`}
            />
          </g>

          {/* Base ring track */}
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={darkMode ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)'}
            strokeWidth="2.6"
          />

          {/* Progress circular arc */}
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={`url(#${ringGradId})`}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={isCompleted ? 0 : progressOffset}
            transform={`rotate(-90 ${cx} ${cy})`}
            style={{
              transition: 'stroke-dashoffset 0.35s linear',
            }}
          />

          {/* Live ticking dot orbiting around the circle */}
          {!isCompleted && (
            <circle
              cx={tickDotX}
              cy={tickDotY}
              r="3"
              fill={activePalette.accent}
              stroke={darkMode ? '#090d16' : '#ffffff'}
              strokeWidth="1.2"
            />
          )}
        </svg>

        {/* Centered Time Digits Right Inside the Moon & Circle */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-10 px-2">
          <span
            className={`font-mono font-bold tabular-nums tracking-tight leading-none ${
              timeDigits.length > 5 ? 'text-[13px]' : 'text-[15.5px]'
            } ${darkMode ? 'text-white' : 'text-slate-950'}`}
            style={{
              textShadow: darkMode
                ? `0 0 12px ${activePalette.primary}55`
                : '0 1px 2px rgba(255,255,255,0.85)',
            }}
          >
            {isCompleted ? '00:00' : timeDigits}
          </span>
          <span
            className={`mt-0.5 text-[8.5px] font-mono uppercase tracking-wider tabular-nums ${
              darkMode ? 'text-slate-300/80' : 'text-slate-600'
            }`}
          >
            {isCompleted ? 'Done' : isAlarm ? 'Alarm' : `${Math.round(elapsedRatio * 100)}%`}
          </span>
        </div>
      </div>

      {/* Right Info Column: Status, Activity Name & Automated Milestone Notice */}
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-center gap-1.5 min-w-0">
          {(isCompleted || isAlarm) && (
            <BellRing
              className="w-3 h-3 shrink-0"
              style={{ color: activePalette.primary }}
            />
          )}
          <span
            className="text-[10px] font-mono font-bold uppercase tracking-wider truncate"
            style={{ color: activePalette.primary }}
          >
            {statusLabel || (isCompleted ? 'Timer Complete' : 'Active Timer')}
          </span>
        </div>

        <p
          className={`text-xs font-bold leading-snug line-clamp-2 ${
            darkMode ? 'text-white' : 'text-slate-900'
          }`}
        >
          {label}
        </p>

        {checkpointNote ? (
          <p
            className={`text-[10.5px] font-mono leading-snug line-clamp-2 ${
              darkMode ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            {checkpointNote}
          </p>
        ) : (
          <p
            className={`text-[10px] font-mono tabular-nums ${
              darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {isCompleted
              ? 'Finished just now'
              : `${formatClockTimerDigits(clampedRemaining)} left · ${formatClockTimerDigits(
                  safeTotal
                )} total`}
          </p>
        )}
      </div>
    </div>
  );
});
EclipseCircularClockPopup.displayName = 'EclipseCircularClockPopup';
