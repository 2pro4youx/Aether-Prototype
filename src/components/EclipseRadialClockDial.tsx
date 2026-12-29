import React, { useCallback, useId, useRef, useState } from 'react';
import { ColorPalette } from '../types';

export type RadialClockMode = 'timer-setup' | 'alarm-setup';
export type RadialActiveField = 'hour' | 'minute';

interface EclipseRadialClockDialProps {
  mode: RadialClockMode;
  hours12: number; // 0-12 for timer duration hours (or 1-12 for alarm clock)
  minutes: number; // 0-59
  meridiem?: 'AM' | 'PM'; // used in alarm-setup mode
  onChangeHours12: (hours: number) => void;
  onChangeMinutes: (minutes: number) => void;
  onChangeMeridiem?: (meridiem: 'AM' | 'PM') => void;
  activePalette: ColorPalette;
  darkMode: boolean;
  sizePx?: number;
}

/**
 * Minimal iOS + tactical monospace 12-hour circular radial clock dial.
 * - Drag or tap anywhere along the circular ring to scrub Hours (0-12hr circle) or Minutes (00-59).
 * - Tap centered HH or MM digits inside the ring to switch active scrubbing axis smoothly.
 */
export const EclipseRadialClockDial: React.FC<EclipseRadialClockDialProps> = ({
  mode,
  hours12,
  minutes,
  meridiem = 'AM',
  onChangeHours12,
  onChangeMinutes,
  onChangeMeridiem,
  activePalette,
  darkMode,
  sizePx = 212,
}) => {
  const uid = useId().replace(/:/g, '');
  const arcGradId = `erd-arc-${uid}`;
  const moonGradId = `erd-moon-${uid}`;
  const maskId = `erd-mask-${uid}`;

  const [activeField, setActiveField] = useState<RadialActiveField>('minute');
  const [isDragging, setIsDragging] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const cx = 110;
  const cy = 110;
  const ringR = 86;

  // Map pointer coordinates relative to dial center -> exact snapped hour or minute value
  const applyPointerAngle = useCallback(
    (clientX: number, clientY: number, isInitialPress = false) => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const dx = clientX - centerX;
      const dy = clientY - centerY;
      // Ignore accidental dead-center taps inside the digital readout area
      const dist = Math.hypot(dx, dy);
      if (dist < rect.width * 0.14) return;

      let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      if (deg < 0) deg += 360;

      if (activeField === 'hour') {
        const step = Math.round(deg / 30) % 12; // 0..11
        if (mode === 'alarm-setup') {
          onChangeHours12(step === 0 ? 12 : step); // 1..12 on 12hr clock
        } else if (step === 0) {
          // Support full 0..12hr timer selection smoothly without oscillation during drag
          if (isInitialPress) {
            onChangeHours12(hours12 === 12 ? 0 : 12);
          } else if (hours12 >= 7 && hours12 <= 11) {
            onChangeHours12(12);
          } else if (hours12 >= 1 && hours12 <= 5) {
            onChangeHours12(0);
          } else {
            onChangeHours12(hours12 === 12 ? 12 : 0);
          }
        } else {
          onChangeHours12(step); // 1..11 hours
        }
      } else {
        const minuteVal = Math.round(deg / 6) % 60; // 0..59
        onChangeMinutes(minuteVal);
      }
    },
    [activeField, hours12, mode, onChangeHours12, onChangeMinutes]
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    if (Math.hypot(dx, dy) < rect.width * 0.18) return;
    svg.setPointerCapture(e.pointerId);
    setIsDragging(true);
    applyPointerAngle(e.clientX, e.clientY, true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDragging) return;
    applyPointerAngle(e.clientX, e.clientY, false);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDragging) return;
    setIsDragging(false);
    try {
      svgRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
  };

  // Current angle for handle & glowing arc sweep (0..12hr circular scale for timer, 12hr for alarm)
  const activeStepFraction =
    activeField === 'hour'
      ? mode === 'timer-setup' && hours12 === 12
        ? 1
        : (hours12 % 12) / 12
      : minutes / 60;
  const activeDeg = activeStepFraction * 360;
  const activeRad = ((activeDeg - 90) * Math.PI) / 180;
  const handleX = cx + ringR * Math.cos(activeRad);
  const handleY = cy + ringR * Math.sin(activeRad);

  const circumference = 2 * Math.PI * ringR;
  const sweepFraction =
    activeStepFraction === 0
      ? activeField === 'minute' && minutes === 0
        ? 0
        : activeField === 'hour' && hours12 === 0
        ? 0
        : 1
      : activeStepFraction;
  const arcDashOffset = circumference * (1 - sweepFraction);

  const clampedHours = mode === 'alarm-setup' ? (hours12 === 0 ? 12 : hours12) : Math.max(0, Math.min(12, hours12));
  const hourDisplay = String(clampedHours).padStart(2, '0');
  const minuteDisplay = String(minutes).padStart(2, '0');

  const markerLabels =
    activeField === 'hour'
      ? mode === 'alarm-setup'
        ? ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11']
        : [hours12 >= 6 ? '12' : '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11']
      : ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];

  // Subtle Moon behind centered readout scales gently with selected angle
  const moonScale = 0.72 + sweepFraction * 0.24;
  const moonR = 48 * moonScale;

  return (
    <div
      className="relative flex items-center justify-center select-none mx-auto"
      style={{ width: sizePx, height: sizePx }}
    >
      {/* Subtle ambient palette halo */}
      <div
        className="absolute inset-3 rounded-full pointer-events-none"
        style={{
          background: `radial-gradient(circle, ${activePalette.primary}1e 0%, transparent 72%)`,
        }}
      />

      <svg
        ref={svgRef}
        viewBox="0 0 220 220"
        width={sizePx}
        height={sizePx}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative z-10 touch-none cursor-grab active:cursor-grabbing overflow-visible"
        role="slider"
        aria-label={activeField === 'hour' ? 'Adjust hours' : 'Adjust minutes'}
        aria-valuemin={0}
        aria-valuemax={activeField === 'hour' ? 12 : 59}
        aria-valuenow={activeField === 'hour' ? hours12 : minutes}
      >
        <defs>
          <linearGradient id={arcGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={activePalette.primary} />
            <stop offset="100%" stopColor={activePalette.accent} />
          </linearGradient>
          <radialGradient id={moonGradId} cx="42%" cy="38%" r="65%">
            <stop offset="0%" stopColor={activePalette.accent} stopOpacity="0.22" />
            <stop offset="65%" stopColor={activePalette.primary} stopOpacity="0.12" />
            <stop offset="100%" stopColor={activePalette.primary} stopOpacity="0.03" />
          </radialGradient>
          <mask id={maskId}>
            <rect width="220" height="220" fill="white" />
            <circle
              cx={cx + 12}
              cy={cy - 8}
              r={moonR * 0.78}
              fill="black"
              fillOpacity="0.52"
            />
          </mask>
        </defs>

        {/* Outer COD-style HUD hairline ring */}
        <circle
          cx={cx}
          cy={cy}
          r={102}
          fill="none"
          stroke={darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'}
          strokeWidth="0.9"
          strokeDasharray="2 6"
        />

        {/* Dim Palette Moon behind centered digits */}
        <circle
          cx={cx}
          cy={cy}
          r={moonR}
          fill={`url(#${moonGradId})`}
          stroke={activePalette.primary}
          strokeOpacity="0.18"
          strokeWidth="0.8"
          mask={`url(#${maskId})`}
        />

        {/* 60 Perimeter Tick Reticle */}
        {Array.from({ length: 60 }).map((_, idx) => {
          const isMajor = idx % 5 === 0;
          const rad = ((idx * 6 - 90) * Math.PI) / 180;
          const rOut = 97;
          const rIn = isMajor ? 90.5 : 93.5;
          const x1 = cx + rIn * Math.cos(rad);
          const y1 = cy + rIn * Math.sin(rad);
          const x2 = cx + rOut * Math.cos(rad);
          const y2 = cy + rOut * Math.sin(rad);

          const isSelectedTick =
            activeField === 'minute' ? idx === minutes : idx === (hours12 % 12) * 5;

          return (
            <line
              key={idx}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={
                isSelectedTick
                  ? activePalette.primary
                  : darkMode
                  ? '#ffffff'
                  : '#0f172a'
              }
              strokeOpacity={isSelectedTick ? 0.95 : isMajor ? 0.32 : 0.12}
              strokeWidth={isSelectedTick ? 2 : isMajor ? 1.3 : 0.75}
              strokeLinecap="round"
            />
          );
        })}

        {/* 12hr / 5m Numeric Markers around the inner dial */}
        {markerLabels.map((lbl, idx) => {
          const rad = ((idx * 30 - 90) * Math.PI) / 180;
          const textR = 68;
          const tx = cx + textR * Math.cos(rad);
          const ty = cy + textR * Math.sin(rad);
          const isCurrent =
            activeField === 'hour'
              ? idx === (hours12 % 12)
              : Math.round(minutes / 5) % 12 === idx && minutes % 5 === 0;

          return (
            <text
              key={lbl + idx}
              x={tx}
              y={ty}
              textAnchor="middle"
              dominantBaseline="central"
              className="font-mono select-none pointer-events-none"
              fontSize="9.5"
              fontWeight={isCurrent ? '700' : '500'}
              fill={
                isCurrent
                  ? activePalette.primary
                  : darkMode
                  ? 'rgba(226,232,240,0.55)'
                  : 'rgba(15,23,42,0.55)'
              }
            >
              {lbl}
            </text>
          );
        })}

        {/* Base Scrub Track */}
        <circle
          cx={cx}
          cy={cy}
          r={ringR}
          fill="none"
          stroke={darkMode ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.09)'}
          strokeWidth="3.2"
        />

        {/* Active Scrubbing Glow Arc */}
        {sweepFraction > 0 && (
          <circle
            cx={cx}
            cy={cy}
            r={ringR}
            fill="none"
            stroke={`url(#${arcGradId})`}
            strokeWidth="3.8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={arcDashOffset}
            transform={`rotate(-90 ${cx} ${cy})`}
          />
        )}

        {/* Scrub Handle Knob on the Circle */}
        <g>
          <circle
            cx={handleX}
            cy={handleY}
            r={isDragging ? 8.5 : 7}
            fill={activePalette.primary}
            fillOpacity="0.22"
          />
          <circle
            cx={handleX}
            cy={handleY}
            r={isDragging ? 5.2 : 4.4}
            fill={activePalette.accent}
            stroke={darkMode ? '#090d16' : '#ffffff'}
            strokeWidth="1.5"
          />
        </g>
      </svg>

      {/* Centered Minimal Interactive Monospace Readout Inside Dial */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-20">
        <div className="flex items-center gap-0.5 pointer-events-auto font-mono font-bold tabular-nums leading-none">
          <button
            type="button"
            onClick={() => setActiveField('hour')}
            className={`px-1 py-0.5 rounded-md transition cursor-pointer text-[23px] ${
              activeField === 'hour'
                ? ''
                : darkMode
                ? 'text-slate-300/75 hover:text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
            style={
              activeField === 'hour'
                ? {
                    color: activePalette.primary,
                    textShadow: darkMode ? `0 0 14px ${activePalette.primary}66` : undefined,
                  }
                : undefined
            }
            title="Click to adjust hours on circle"
          >
            {hourDisplay}
          </button>
          <span
            className={`text-[21px] pb-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}
          >
            :
          </span>
          <button
            type="button"
            onClick={() => setActiveField('minute')}
            className={`px-1 py-0.5 rounded-md transition cursor-pointer text-[23px] ${
              activeField === 'minute'
                ? ''
                : darkMode
                ? 'text-slate-300/75 hover:text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
            style={
              activeField === 'minute'
                ? {
                    color: activePalette.primary,
                    textShadow: darkMode ? `0 0 14px ${activePalette.primary}66` : undefined,
                  }
                : undefined
            }
            title="Click to adjust minutes on circle"
          >
            {minuteDisplay}
          </button>
        </div>

        {/* Sub-label inside dial: Hours/Mins cue OR iOS AM/PM toggle for Alarm */}
        {mode === 'alarm-setup' && onChangeMeridiem ? (
          <div className="mt-1.5 flex items-center gap-1 pointer-events-auto">
            {(['AM', 'PM'] as const).map((m) => {
              const selected = meridiem === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeMeridiem(m)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold transition cursor-pointer ${
                    selected
                      ? 'text-slate-950'
                      : darkMode
                      ? 'bg-white/[0.06] text-slate-400 hover:text-white'
                      : 'bg-slate-200/80 text-slate-600 hover:text-slate-900'
                  }`}
                  style={
                    selected
                      ? { backgroundColor: activePalette.primary }
                      : undefined
                  }
                >
                  {m}
                </button>
              );
            })}
          </div>
        ) : (
          <span
            className={`mt-1 text-[9.5px] font-mono tracking-widest uppercase ${
              darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {activeField === 'hour' ? 'Drag Hour' : 'Drag Min'}
          </span>
        )}
      </div>
    </div>
  );
};
