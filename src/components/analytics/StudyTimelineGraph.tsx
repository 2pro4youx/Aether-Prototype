import React, { useMemo, useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Calendar, CalendarDays, CalendarRange, ChevronDown } from 'lucide-react';
import { ColorPalette } from '../../types';

export type TimelineGranularity = 'day' | 'month' | 'year';

interface StudyTimelineGraphProps {
  dailyStudySeconds: Record<string, number>;
  darkMode: boolean;
  activePalette: ColorPalette;
  compact?: boolean;
  title?: string;
}

interface DataPoint {
  key: string;
  label: string;
  fullLabel: string;
  hours: number;
  segmentBreakAfter?: boolean;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function formatHoursCompact(hours: number): string {
  if (hours <= 0) return '0h';
  if (hours < 1) {
    const mins = Math.max(1, Math.round(hours * 60));
    return `${mins}m`;
  }
  return `${hours.toFixed(1)}h`;
}

/**
 * Generates a smooth Catmull-Rom cubic Bezier SVG path through points,
 * clamped so curves never dip below the baseline or overshoot unnaturally.
 */
function buildSmoothSplinePath(
  pts: Array<{ x: number; y: number }>,
  baselineY: number
): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;

  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const tension = 0.22;
    let cp1x = p1.x + (p2.x - p0.x) * tension;
    let cp1y = p1.y + (p2.y - p0.y) * tension;
    let cp2x = p2.x - (p3.x - p1.x) * tension;
    let cp2y = p2.y - (p3.y - p1.y) * tension;

    cp1y = Math.min(baselineY, cp1y);
    cp2y = Math.min(baselineY, cp2y);

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export const StudyTimelineGraph: React.FC<StudyTimelineGraphProps> = ({
  dailyStudySeconds,
  darkMode,
  activePalette,
  compact = false,
  title = 'Work Timeline',
}) => {
  const currentDate = useMemo(() => new Date(), []);
  const currentYear = currentDate.getFullYear();
  const currentMonth = currentDate.getMonth();

  const [granularity, setGranularity] = useState<TimelineGranularity>('month');
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [yearMenuOpen, setYearMenuOpen] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const yearBtnRef = useRef<HTMLDivElement | null>(null);
  const svgContainerRef = useRef<HTMLDivElement | null>(null);
  const uid = useRef(`stg-${Math.random().toString(36).slice(2, 8)}`).current;

  // Build available years list (current year + past 4 years + any historical year in data)
  const availableYears = useMemo(() => {
    const set = new Set<number>([
      currentYear,
      currentYear - 1,
      currentYear - 2,
      currentYear - 3,
    ]);
    for (const dateKey of Object.keys(dailyStudySeconds)) {
      const y = Number(dateKey.slice(0, 4));
      if (Number.isFinite(y) && y >= 2000 && y <= currentYear + 1) {
        set.add(y);
      }
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [dailyStudySeconds, currentYear]);

  // Close tiny year popover on outside click
  useEffect(() => {
    if (!yearMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (yearBtnRef.current && !yearBtnRef.current.contains(e.target as Node)) {
        setYearMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [yearMenuOpen]);

  // Compute data points according to active granularity & selected year
  const dataPoints = useMemo<DataPoint[]>(() => {
    if (granularity === 'month') {
      const totals = Array.from({ length: 12 }, () => 0);
      for (const [dateStr, secs] of Object.entries(dailyStudySeconds)) {
        if (!secs || secs <= 0) continue;
        const y = Number(dateStr.slice(0, 4));
        const m = Number(dateStr.slice(5, 7)) - 1;
        if (y === selectedYear && m >= 0 && m < 12) {
          totals[m] += secs / 3600;
        }
      }
      return MONTH_SHORT.map((shortLabel, idx) => ({
        key: `${selectedYear}-${String(idx + 1).padStart(2, '0')}`,
        label: shortLabel,
        fullLabel: `${MONTH_FULL[idx]} ${selectedYear}`,
        hours: +totals[idx].toFixed(2),
        segmentBreakAfter: idx === 2 || idx === 5 || idx === 8,
      }));
    }

    if (granularity === 'day') {
      const monthIndex = selectedYear === currentYear ? selectedMonth : selectedMonth;
      const daysInMonth = new Date(selectedYear, monthIndex + 1, 0).getDate();
      const points: DataPoint[] = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const key = `${selectedYear}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const secs = dailyStudySeconds[key] || 0;
        points.push({
          key,
          label: d === 1 || d % 5 === 0 || d === daysInMonth ? String(d) : '',
          fullLabel: `${MONTH_SHORT[monthIndex]} ${d}, ${selectedYear}`,
          hours: +(secs / 3600).toFixed(2),
          segmentBreakAfter: d === 7 || d === 14 || d === 21,
        });
      }
      return points;
    }

    // Year view: compare up to 6 years chronologically ending at currentYear
    const sortedYears = [...availableYears].sort((a, b) => a - b).slice(-6);
    const yearTotals = new Map<number, number>();
    for (const y of sortedYears) yearTotals.set(y, 0);
    for (const [dateStr, secs] of Object.entries(dailyStudySeconds)) {
      if (!secs || secs <= 0) continue;
      const y = Number(dateStr.slice(0, 4));
      if (yearTotals.has(y)) {
        yearTotals.set(y, (yearTotals.get(y) || 0) + secs / 3600);
      }
    }
    return sortedYears.map((y) => ({
      key: String(y),
      label: String(y),
      fullLabel: `Year ${y}`,
      hours: +(yearTotals.get(y) || 0).toFixed(2),
    }));
  }, [dailyStudySeconds, granularity, selectedYear, selectedMonth, currentYear, availableYears]);

  const totalHours = useMemo(
    () => dataPoints.reduce((sum, p) => sum + p.hours, 0),
    [dataPoints]
  );

  const peakPoint = useMemo(() => {
    if (dataPoints.length === 0) return null;
    return dataPoints.reduce((best, cur) => (cur.hours > best.hours ? cur : best), dataPoints[0]);
  }, [dataPoints]);

  // SVG coordinate system
  const svgW = compact ? 540 : 760;
  const svgH = compact ? 168 : 224;
  const padLeft = 40;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 26;
  const plotW = svgW - padLeft - padRight;
  const plotH = svgH - padTop - padBottom;
  const baselineY = padTop + plotH;

  // Compute clean Y-axis ceiling in hours
  const maxDataHours = useMemo(() => {
    const rawMax = Math.max(...dataPoints.map((p) => p.hours), 0);
    if (rawMax <= 0) return granularity === 'day' ? 4 : granularity === 'month' ? 20 : 100;
    const step = rawMax <= 4 ? 1 : rawMax <= 12 ? 2 : rawMax <= 40 ? 5 : rawMax <= 120 ? 20 : 50;
    return Math.ceil((rawMax * 1.18) / step) * step;
  }, [dataPoints, granularity]);

  const yTicks = useMemo(() => {
    return [0, 0.33, 0.66, 1].map((ratio) => {
      const value = maxDataHours * ratio;
      const y = baselineY - ratio * plotH;
      return {
        y,
        label: value === 0 ? '0h' : value < 10 && !Number.isInteger(value) ? `${value.toFixed(1)}h` : `${Math.round(value)}h`,
      };
    });
  }, [maxDataHours, baselineY, plotH]);

  const plotted = useMemo(() => {
    const count = dataPoints.length;
    return dataPoints.map((pt, idx) => {
      const x = count <= 1 ? padLeft + plotW / 2 : padLeft + (idx / (count - 1)) * plotW;
      const ratio = maxDataHours > 0 ? Math.min(1, pt.hours / maxDataHours) : 0;
      // Subtle floor elevation (1.5px) so zero baseline still gleams crisply like the reference waveform
      const y = pt.hours > 0 ? baselineY - Math.max(3, ratio * plotH) : baselineY - 1;
      return { ...pt, x, y };
    });
  }, [dataPoints, padLeft, plotW, maxDataHours, baselineY, plotH]);

  const strokePath = useMemo(() => buildSmoothSplinePath(plotted, baselineY), [plotted, baselineY]);
  const areaPath = useMemo(() => {
    if (plotted.length === 0) return '';
    const first = plotted[0];
    const last = plotted[plotted.length - 1];
    return `${strokePath} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;
  }, [strokePath, plotted, baselineY]);

  // Subtle vertical segment slit positions (matching the reference image's sleek quarter/week slits)
  const slitXs = useMemo(() => {
    const xs: number[] = [];
    for (let i = 0; i < plotted.length - 1; i++) {
      if (plotted[i].segmentBreakAfter) {
        xs.push((plotted[i].x + plotted[i + 1].x) / 2);
      }
    }
    return xs;
  }, [plotted]);

  const activePoint = hoveredIdx !== null ? plotted[hoveredIdx] : null;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (plotted.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * svgW;
    let nearestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < plotted.length; i++) {
      const d = Math.abs(plotted[i].x - relX);
      if (d < bestDist) {
        bestDist = d;
        nearestIdx = i;
      }
    }
    setHoveredIdx(nearestIdx);
  };

  const viewOptions: Array<{
    id: TimelineGranularity;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'day', label: 'Day view', icon: <CalendarDays className="w-3.5 h-3.5" /> },
    { id: 'month', label: 'Month view', icon: <CalendarRange className="w-3.5 h-3.5" /> },
    { id: 'year', label: 'Year view', icon: <Calendar className="w-3.5 h-3.5" /> },
  ];

  const subtitleText =
    granularity === 'month'
      ? `${selectedYear} · Hours by month`
      : granularity === 'day'
      ? `${MONTH_FULL[selectedMonth]} ${selectedYear} · Daily hours`
      : `${availableYears[availableYears.length - 1] ?? currentYear}–${availableYears[0] ?? currentYear} · Yearly hours`;

  return (
    <div className="flex flex-col h-full min-h-0 w-full select-none">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 mb-2.5 shrink-0">
        <div className="min-w-0 flex items-baseline gap-2.5 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3
                className={`${compact ? 'text-sm' : 'text-base'} font-bold tracking-tight truncate ${
                  darkMode ? 'text-white' : 'text-slate-900'
                }`}
              >
                {title}
              </h3>
              {/* Single small year switcher button */}
              {granularity !== 'year' && (
                <div ref={yearBtnRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setYearMenuOpen((o) => !o)}
                    className={`h-6 px-2 rounded-lg border text-[11px] font-mono font-semibold tabular-nums flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 ${
                      darkMode
                        ? 'bg-white/[0.05] border-white/12 text-slate-200 hover:bg-white/[0.1]'
                        : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                    }`}
                    title="Switch analytics year"
                  >
                    <span>{selectedYear}</span>
                    <ChevronDown className={`w-3 h-3 opacity-70 transition-transform ${yearMenuOpen ? 'rotate-180' : ''}`} />
                  </button>

                  <AnimatePresence>
                    {yearMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -4, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.96 }}
                        transition={{ duration: 0.14 }}
                        className={`absolute left-0 top-full mt-1.5 z-40 min-w-[78px] rounded-xl border p-1 shadow-xl backdrop-blur-xl ${
                          darkMode
                            ? 'bg-slate-950/95 border-white/15 text-slate-200'
                            : 'bg-white/95 border-slate-200 text-slate-800'
                        }`}
                      >
                        {availableYears.map((yr) => {
                          const isSelected = yr === selectedYear;
                          return (
                            <button
                              key={yr}
                              type="button"
                              onClick={() => {
                                setSelectedYear(yr);
                                setYearMenuOpen(false);
                              }}
                              className={`w-full px-2.5 py-1 rounded-lg text-[11px] font-mono tabular-nums text-left transition cursor-pointer flex items-center justify-between ${
                                isSelected
                                  ? 'font-bold'
                                  : darkMode
                                  ? 'hover:bg-white/10 text-slate-300'
                                  : 'hover:bg-slate-100 text-slate-700'
                              }`}
                              style={
                                isSelected
                                  ? {
                                      backgroundColor: `${activePalette.primary}22`,
                                      color: darkMode ? '#ffffff' : activePalette.primary,
                                    }
                                  : undefined
                              }
                            >
                              <span>{yr}</span>
                            </button>
                          );
                        })}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}

              {granularity === 'day' && (
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className={`h-6 px-1.5 rounded-lg border text-[11px] font-mono font-medium cursor-pointer focus:outline-none ${
                    darkMode
                      ? 'bg-white/[0.05] border-white/12 text-slate-200'
                      : 'bg-slate-100 border-slate-300 text-slate-800'
                  }`}
                  aria-label="Select month"
                >
                  {MONTH_SHORT.map((m, idx) => (
                    <option
                      key={m}
                      value={idx}
                      className={darkMode ? 'bg-slate-900 text-slate-100' : 'bg-white text-slate-900'}
                    >
                      {m}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <p className={`text-[11px] font-mono mt-0.5 tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {subtitleText} · <span className={darkMode ? 'text-slate-200 font-semibold' : 'text-slate-800 font-semibold'}>{formatHoursCompact(totalHours)}</span>
              {peakPoint && peakPoint.hours > 0 && !compact && (
                <span> · Peak {peakPoint.label || peakPoint.fullLabel} ({formatHoursCompact(peakPoint.hours)})</span>
              )}
            </p>
          </div>
        </div>

        {/* Top-Right 3 View Icons: Day / Month / Year */}
        <div
          className={`flex items-center gap-0.5 p-0.5 rounded-xl border shrink-0 ${
            darkMode
              ? 'bg-white/[0.04] border-white/10'
              : 'bg-slate-100/90 border-slate-200'
          }`}
          role="tablist"
          aria-label="Timeline granularity"
        >
          {viewOptions.map((opt) => {
            const isActive = granularity === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setGranularity(opt.id);
                  setHoveredIdx(null);
                }}
                title={opt.label}
                aria-label={opt.label}
                className={`relative p-1.5 rounded-lg transition cursor-pointer flex items-center justify-center ${
                  isActive
                    ? darkMode
                      ? 'text-white'
                      : 'text-slate-950'
                    : darkMode
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId={`${uid}-granularity-bg`}
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg border"
                    style={{
                      backgroundColor: `${activePalette.primary}28`,
                      borderColor: `${activePalette.primary}60`,
                    }}
                  />
                )}
                <span className="relative z-10">{opt.icon}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Luminous Area Curve Graphic */}
      <div
        ref={svgContainerRef}
        className={`relative flex-1 min-h-[132px] w-full rounded-xl border overflow-hidden ${
          darkMode
            ? 'bg-black/45 border-white/[0.07]'
            : 'bg-slate-950/[0.03] border-slate-200/90'
        }`}
      >
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          preserveAspectRatio="none"
          className="w-full h-full block overflow-visible"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoveredIdx(null)}
        >
          <defs>
            {/* Theme-colored vertical luminance gradient matching the sleek reference graphic */}
            <linearGradient id={`${uid}-area-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={activePalette.primary} stopOpacity={darkMode ? 0.56 : 0.44} />
              <stop offset="45%" stopColor={activePalette.accent || activePalette.primary} stopOpacity={darkMode ? 0.22 : 0.16} />
              <stop offset="100%" stopColor={activePalette.primary} stopOpacity={0.01} />
            </linearGradient>

            <linearGradient id={`${uid}-stroke`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={activePalette.primary} stopOpacity={0.85} />
              <stop offset="50%" stopColor={activePalette.accent || activePalette.primary} stopOpacity={1} />
              <stop offset="100%" stopColor={activePalette.primary} stopOpacity={0.85} />
            </linearGradient>

            <filter id={`${uid}-glow`} x="-10%" y="-30%" width="120%" height="160%">
              <feGaussianBlur stdDeviation="2.6" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Subtle horizontal Y-axis gridlines & hour labels */}
          {yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={tick.y}
                x2={svgW - padRight}
                y2={tick.y}
                stroke={darkMode ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.08)'}
                strokeWidth="1"
                strokeDasharray={idx === 0 ? undefined : '3 4'}
              />
              <text
                x={padLeft - 8}
                y={tick.y + 3.5}
                textAnchor="end"
                fontSize="9.5"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                fill={darkMode ? 'rgba(148,163,184,0.72)' : 'rgba(71,85,105,0.82)'}
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* Filled Area Curve */}
          <motion.path
            key={`${granularity}-${selectedYear}-${selectedMonth}-area`}
            d={areaPath}
            fill={`url(#${uid}-area-fill)`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          />

          {/* Glowing Spline Crest Stroke */}
          <motion.path
            key={`${granularity}-${selectedYear}-${selectedMonth}-stroke`}
            d={strokePath}
            fill="none"
            stroke={`url(#${uid}-stroke)`}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter={`url(#${uid}-glow)`}
            initial={{ pathLength: 0.15, opacity: 0.3 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          />

          {/* Crisp dark-surface vertical timeline slits matching the reference waveform aesthetic */}
          {slitXs.map((sx, idx) => (
            <line
              key={idx}
              x1={sx}
              y1={padTop}
              x2={sx}
              y2={baselineY + 1}
              stroke={darkMode ? 'rgba(3,7,18,0.88)' : 'rgba(248,250,252,0.92)'}
              strokeWidth={compact ? '2.5' : '3.5'}
            />
          ))}

          {/* Interactive Hover Hairline & Active Node */}
          {activePoint && (
            <g>
              <line
                x1={activePoint.x}
                y1={padTop}
                x2={activePoint.x}
                y2={baselineY}
                stroke={activePalette.primary}
                strokeOpacity="0.45"
                strokeWidth="1.2"
                strokeDasharray="2 3"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="6.5"
                fill={activePalette.primary}
                fillOpacity="0.22"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="3.4"
                fill={darkMode ? '#ffffff' : activePalette.primary}
                stroke={activePalette.primary}
                strokeWidth="1.8"
              />
            </g>
          )}

          {/* X-axis Labels (Months / Days / Years) */}
          {plotted.map((pt, idx) => {
            if (!pt.label) return null;
            const isHovered = hoveredIdx === idx;
            return (
              <text
                key={pt.key}
                x={pt.x}
                y={svgH - 7}
                textAnchor="middle"
                fontSize={compact ? '9' : '10'}
                fontWeight={isHovered ? '700' : '500'}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                fill={
                  isHovered
                    ? darkMode
                      ? '#ffffff'
                      : activePalette.primary
                    : darkMode
                    ? 'rgba(148,163,184,0.72)'
                    : 'rgba(71,85,105,0.85)'
                }
              >
                {pt.label}
              </text>
            );
          })}
        </svg>

        {/* Sleek Floating Hover Tooltip */}
        <AnimatePresence>
          {activePoint && (
            <motion.div
              initial={{ opacity: 0, y: 4, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.96 }}
              transition={{ duration: 0.12 }}
              className={`pointer-events-none absolute top-2.5 z-20 px-2.5 py-1.5 rounded-xl border shadow-lg backdrop-blur-xl ${
                darkMode
                  ? 'bg-slate-950/90 border-white/15 text-slate-100'
                  : 'bg-white/95 border-slate-200 text-slate-900'
              }`}
              style={{
                left: `${Math.min(82, Math.max(18, (activePoint.x / svgW) * 100))}%`,
                transform: 'translateX(-50%)',
              }}
            >
              <div className="text-[10px] font-mono opacity-75 whitespace-nowrap">
                {activePoint.fullLabel}
              </div>
              <div className="text-xs font-mono font-bold tabular-nums flex items-center gap-1.5 mt-0.5">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: activePalette.primary }}
                />
                <span>{formatHoursCompact(activePoint.hours)}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
