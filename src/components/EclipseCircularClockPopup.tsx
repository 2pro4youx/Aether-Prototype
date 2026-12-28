import React, { useId } from 'react';
import { ColorPalette } from '../types';
import { formatClockTimerDigits, formatStopwatchDigits } from '../utils/eclipseClock';

interface EclipseCircularClockPopupProps {
  activePalette: ColorPalette;
  darkMode: boolean;
  label?: string;
  remainingMs: number;
  totalMs: number;
  nowMs: number;
  checkpointNote?: string;
  isCompleted?: boolean;
  isAlarm?: boolean;
  alarmTime12h?: { digits: string; meridiem: string };
  isStopwatch?: boolean;
  stopwatchMs?: number;
  isStopwatchPaused?: boolean;
  compact?: boolean;
  sizeOverridePx?: number;
}

/**
 * Minimal, centered modern COD/iOS aesthetic circular clock graphic:
 * - Ticking 60-mark perimeter ring + 12hr cardinal pips + circular progress arc
 * - Dim palette-colored Moon overlay behind centered time that changes size as time passes
 * - Centered monospace time digits right between the Moon and circle — zero extra bloat
 */
export const EclipseCircularClockPopup: React.FC<EclipseCircularClockPopupProps> = React.memo(({
  activePalette,
  darkMode,
  label,
  remainingMs,
  totalMs,
  nowMs,
  checkpointNote,
  isCompleted = false,
  isAlarm = false,
  alarmTime12h,
  isStopwatch = false,
  stopwatchMs = 0,
  isStopwatchPaused = false,
  compact = false,
  sizeOverridePx,
}) => {
  const uid = useId().replace(/:/g, '');
  const ringGradId = `ec-ring-${uid}`;
  const moonGradId = `ec-moon-${uid}`;
  const umbraMaskId = `ec-umbra-${uid}`;

  const safeTotal = Math.max(1000, totalMs);
  const clampedRemaining = Math.max(0, Math.min(safeTotal, remainingMs));

  // Progress ratio depends on mode (timer countdown vs stopwatch 60s sweep vs alarm ring)
  const swCycleRatio = isStopwatch ? ((stopwatchMs % 60_000) / 60_000) : 0;
  const elapsedRatio = isAlarm
    ? 0.88
    : isStopwatch
    ? swCycleRatio
    : isCompleted
    ? 1
    : Math.max(0, Math.min(1, 1 - clampedRemaining / safeTotal));
  const arcRatio = isAlarm ? 1 : isStopwatch ? swCycleRatio : Math.max(0, Math.min(1, 1 - elapsedRatio));

  const sizePx = sizeOverridePx ?? (compact ? 124 : 138);
  const cx = 60;
  const cy = 60;
  const r = 49;
  const circumference = 2 * Math.PI * r;
  const progressOffset = circumference * (1 - arcRatio);

  // Orbiting tick dot synced cleanly
  const currentTickIndex = isStopwatch
    ? Math.floor(stopwatchMs / 1000) % 60
    : Math.floor(nowMs / 1000) % 60;
  const tickAngleDeg = isStopwatch ? swCycleRatio * 360 - 90 : currentTickIndex * 6 - 90;
  const secRad = (tickAngleDeg * Math.PI) / 180;
  const tickDotX = cx + r * Math.cos(secRad);
  const tickDotY = cy + r * Math.sin(secRad);

  // Dim Moon overlay behind center time scales smoothly as time passes
  const moonScale = isAlarm ? 0.92 : isStopwatch ? 0.72 + Math.sin(swCycleRatio * Math.PI) * 0.14 : 0.54 + elapsedRatio * 0.5;
  const moonRadius = 30 * moonScale;
  const shadowOffsetX = 11 * (1 - elapsedRatio * 0.85);

  const swDigits = isStopwatch ? formatStopwatchDigits(stopwatchMs) : null;
  const now12hParts = (() => {
    const d = new Date(nowMs);
    const h24 = d.getHours();
    const h12 = h24 % 12 || 12;
    const min = String(d.getMinutes()).padStart(2, '0');
    return {
      digits: `${String(h12).padStart(2, '0')}:${min}`,
      meridiem: h24 >= 12 ? 'PM' : 'AM',
    };
  })();

  const mainDigits = isAlarm
    ? alarmTime12h?.digits || now12hParts.digits
    : isStopwatch && swDigits
    ? swDigits.main
    : isCompleted
    ? '00:00'
    : formatClockTimerDigits(clampedRemaining);

  const subTag = isAlarm
    ? alarmTime12h?.meridiem || now12hParts.meridiem
    : isStopwatch && swDigits
    ? isStopwatchPaused
      ? `.${swDigits.centis} · PAUSED`
      : `.${swDigits.centis}`
    : isCompleted
    ? 'DONE'
    : `${Math.round(elapsedRatio * 100)}%`;

  return (
    <div className="w-full flex flex-col items-center justify-center py-3 px-4 select-none">
      {/* Centered Circular Clock Graphic with Dim Scaling Moon Behind Time */}
      <div
        className="relative flex items-center justify-center shrink-0"
        style={{ width: sizePx, height: sizePx }}
      >
        <div
          className="absolute inset-1 rounded-full pointer-events-none transition-opacity duration-500"
          style={{
            background: `radial-gradient(circle, ${activePalette.primary}${
              isCompleted || isAlarm ? '34' : '1d'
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
                stopOpacity={isCompleted || isAlarm ? '0.42' : '0.28'}
              />
              <stop
                offset="65%"
                stopColor={activePalette.primary}
                stopOpacity={isCompleted || isAlarm ? '0.28' : '0.18'}
              />
              <stop offset="100%" stopColor={activePalette.primary} stopOpacity="0.05" />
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

          {/* Subtle COD HUD dashed outer reticle */}
          <circle
            cx={cx}
            cy={cy}
            r={58.5}
            fill="none"
            stroke={darkMode ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.08)'}
            strokeWidth="0.6"
            strokeDasharray="1.5 4.5"
          />

          {/* 60 circular ticking clock marks */}
          {Array.from({ length: 60 }).map((_, idx) => {
            const isMajor = idx % 5 === 0;
            const isCardinal = idx % 15 === 0;
            const isCurrentTick = !isCompleted && !isStopwatchPaused && idx === currentTickIndex;
            const angle = ((idx * 6 - 90) * Math.PI) / 180;
            const rOuter = 56;
            const rInner = isCardinal ? 50.6 : isMajor ? 52 : 53.7;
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
                strokeOpacity={isCurrentTick ? 0.95 : isCardinal ? 0.4 : isMajor ? 0.25 : 0.11}
                strokeWidth={isCurrentTick ? 1.8 : isCardinal ? 1.4 : isMajor ? 1.15 : 0.75}
                strokeLinecap="round"
              />
            );
          })}

          {/* Dim Moon Overlay behind centered time — scales smoothly as time passes */}
          <g style={{ transition: 'transform 0.7s cubic-bezier(0.22, 1, 0.36, 1)' }}>
            <circle
              cx={cx}
              cy={cy}
              r={moonRadius + 4}
              fill={activePalette.primary}
              fillOpacity={isCompleted ? 0.13 : 0.07}
            />
            <circle
              cx={cx}
              cy={cy}
              r={moonRadius}
              fill={`url(#${moonGradId})`}
              stroke={activePalette.primary}
              strokeOpacity={isCompleted ? 0.42 : 0.22}
              strokeWidth="0.85"
              mask={`url(#${umbraMaskId})`}
            />
          </g>

          {/* Base circular track */}
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={darkMode ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)'}
            strokeWidth="2.5"
          />

          {/* Progress arc */}
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={`url(#${ringGradId})`}
            strokeWidth="3.1"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={isCompleted || isAlarm ? 0 : progressOffset}
            transform={`rotate(-90 ${cx} ${cy})`}
            style={{ transition: 'stroke-dashoffset 0.25s linear' }}
          />

          {/* Orbiting live tick dot */}
          {!isCompleted && !isAlarm && (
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

        {/* Centered Time Digits Right Between Moon & Circle */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-10 px-2 text-center">
          <span
            className={`font-mono font-bold tabular-nums tracking-tight leading-none ${
              mainDigits.length > 5 ? 'text-[15px]' : 'text-[18.5px]'
            } ${darkMode ? 'text-white' : 'text-slate-950'}`}
            style={{
              textShadow: darkMode
                ? `0 0 14px ${activePalette.primary}58`
                : '0 1px 2px rgba(255,255,255,0.9)',
            }}
          >
            {mainDigits}
          </span>
          <span
            className="mt-1 text-[9px] font-mono font-semibold uppercase tracking-widest tabular-nums"
            style={{ color: isCompleted || isAlarm || isStopwatchPaused ? activePalette.primary : undefined }}
          >
            {subTag}
          </span>
          {label && !checkpointNote && (
            <span
              className={`mt-0.5 max-w-[80px] truncate text-[8.5px] font-mono ${
                darkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              {label}
            </span>
          )}
        </div>
      </div>

      {/* Minimal 1-line caption ONLY when an automated timer checkpoint alert fires */}
      {checkpointNote && (
        <p
          className={`mt-1.5 text-[10.5px] font-mono text-center truncate max-w-full ${
            darkMode ? 'text-slate-300' : 'text-slate-700'
          }`}
          style={{ color: isAlarm || isCompleted ? activePalette.primary : undefined }}
        >
          {checkpointNote}
        </p>
      )}
    </div>
  );
});
EclipseCircularClockPopup.displayName = 'EclipseCircularClockPopup';
