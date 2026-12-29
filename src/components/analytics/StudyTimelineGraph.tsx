import React, { useMemo, useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Calendar, CalendarDays, CalendarRange, ChevronDown } from 'lucide-react';
import { ColorPalette } from '../../types';

export type TimelineGranularity = 'day' | 'month' | 'year';

export interface TimelineGraphViewState {
  granularity: TimelineGranularity;
  selectedYear?: number;
  selectedMonth?: number;
}

export const TIMELINE_GRAPH_VIEW_STORAGE_KEY = 'aether_timeline_graph_view_v1';
export const TIMELINE_GRAPH_VIEW_EVENT = 'aether-timeline-graph-view-changed';

export function sanitizeTimelineGraphView(raw: unknown): TimelineGraphViewState {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { granularity: 'month', selectedYear: currentYear, selectedMonth: currentMonth };
  }
  const obj = raw as Record<string, unknown>;
  const granularity: TimelineGranularity =
    obj.granularity === 'day' || obj.granularity === 'month' || obj.granularity === 'year'
      ? obj.granularity
      : 'month';
  const rawYear = typeof obj.selectedYear === 'number' ? Math.trunc(obj.selectedYear) : currentYear;
  const selectedYear =
    Number.isFinite(rawYear) && rawYear >= 2000 && rawYear <= currentYear + 1 ? rawYear : currentYear;
  const rawMonth = typeof obj.selectedMonth === 'number' ? Math.trunc(obj.selectedMonth) : currentMonth;
  const selectedMonth =
    Number.isFinite(rawMonth) && rawMonth >= 0 && rawMonth <= 11 ? rawMonth : currentMonth;
  return { granularity, selectedYear, selectedMonth };
}

export function getStoredTimelineGraphView(): TimelineGraphViewState {
  if (typeof window === 'undefined') {
    return sanitizeTimelineGraphView(null);
  }
  try {
    const raw = window.localStorage.getItem(TIMELINE_GRAPH_VIEW_STORAGE_KEY);
    if (!raw) return sanitizeTimelineGraphView(null);
    return sanitizeTimelineGraphView(JSON.parse(raw));
  } catch {
    return sanitizeTimelineGraphView(null);
  }
}

export function setStoredTimelineGraphView(
  next: Partial<TimelineGraphViewState>,
  options?: { silent?: boolean }
): TimelineGraphViewState {
  const merged = sanitizeTimelineGraphView({
    ...getStoredTimelineGraphView(),
    ...next,
  });
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TIMELINE_GRAPH_VIEW_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage quota errors
    }
    if (!options?.silent) {
      window.dispatchEvent(
        new CustomEvent<TimelineGraphViewState>(TIMELINE_GRAPH_VIEW_EVENT, { detail: merged })
      );
    }
  }
  return merged;
}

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
  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
}

/**
 * Generates a smooth monotone-clamped cubic Bezier SVG path through points
 * so curves never dip below the baseline or overshoot peaks unnaturally.
 */
function buildSmoothSplinePath(
  pts: Array<{ x: number; y: number }>,
  baselineY: number,
  topY: number
): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;

  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const tension = 0.2;
    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp1y = Math.max(topY, Math.min(baselineY, p1.y + (p2.y - p0.y) * tension));
    const cp2y = Math.max(topY, Math.min(baselineY, p2.y - (p3.y - p1.y) * tension));

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

/**
 * Picks a clean Y-axis ceiling that divides evenly into 3 intervals (4 ticks),
 * avoiding awkward decimals like 8.3h or 17h.
 */
function computeCleanAxisCeiling(rawMax: number, granularity: TimelineGranularity): number {
  if (rawMax <= 0) return granularity === 'day' ? 6 : granularity === 'month' ? 24 : 90;
  const target = rawMax * 1.15;
  const niceSteps = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200];
  const desiredStep = target / 3;
  const step = niceSteps.find((s) => s >= desiredStep) ?? Math.ceil(desiredStep / 50) * 50;
  return step * 3;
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

  const initialView = useMemo(() => getStoredTimelineGraphView(), []);
  const [granularity, setGranularity] = useState<TimelineGranularity>(initialView.granularity);
  const [selectedYear, setSelectedYear] = useState<number>(initialView.selectedYear ?? currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(initialView.selectedMonth ?? currentMonth);
  const [yearMenuOpen, setYearMenuOpen] = useState(false);
  const [monthMenuOpen, setMonthMenuOpen] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [chartSize, setChartSize] = useState<{ width: number; height: number }>({
    width: compact ? 520 : 880,
    height: compact ? 156 : 210,
  });

  const yearBtnRef = useRef<HTMLDivElement | null>(null);
  const monthBtnRef = useRef<HTMLDivElement | null>(null);
  const svgContainerRef = useRef<HTMLDivElement | null>(null);
  const uid = useRef(`stg-${Math.random().toString(36).slice(2, 8)}`).current;

  const updateViewState = (patch: Partial<TimelineGraphViewState>) => {
    const saved = setStoredTimelineGraphView({
      granularity,
      selectedYear,
      selectedMonth,
      ...patch,
    });
    setGranularity(saved.granularity);
    if (typeof saved.selectedYear === 'number') setSelectedYear(saved.selectedYear);
    if (typeof saved.selectedMonth === 'number') setSelectedMonth(saved.selectedMonth);
  };

  // Sync live across Dashboard + Analytics graph instances and backup imports
  useEffect(() => {
    const handleSync = (e: Event) => {
      const detail = (e as CustomEvent<TimelineGraphViewState>).detail;
      const next = detail ? sanitizeTimelineGraphView(detail) : getStoredTimelineGraphView();
      setGranularity(next.granularity);
      if (typeof next.selectedYear === 'number') setSelectedYear(next.selectedYear);
      if (typeof next.selectedMonth === 'number') setSelectedMonth(next.selectedMonth);
      setHoveredIdx(null);
    };
    window.addEventListener(TIMELINE_GRAPH_VIEW_EVENT, handleSync);
    return () => window.removeEventListener(TIMELINE_GRAPH_VIEW_EVENT, handleSync);
  }, []);

  // Measure real container pixel dimensions so SVG renders 1:1 with zero text or stroke stretching
  useEffect(() => {
    const el = svgContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width));
      const h = Math.max(124, Math.round(rect.height));
      setChartSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Build available years list (current year + past 3 years + any historical year in data)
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

  // Close year / month popovers on outside click or Escape
  useEffect(() => {
    if (!yearMenuOpen && !monthMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (yearMenuOpen && yearBtnRef.current && !yearBtnRef.current.contains(target)) {
        setYearMenuOpen(false);
      }
      if (monthMenuOpen && monthBtnRef.current && !monthBtnRef.current.contains(target)) {
        setMonthMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setYearMenuOpen(false);
        setMonthMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [yearMenuOpen, monthMenuOpen]);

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
      }));
    }

    if (granularity === 'day') {
      const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
      const points: DataPoint[] = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const key = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const secs = dailyStudySeconds[key] || 0;
        points.push({
          key,
          label: d === 1 || d % 5 === 0 || d === daysInMonth ? String(d) : '',
          fullLabel: `${MONTH_SHORT[selectedMonth]} ${d}, ${selectedYear}`,
          hours: +(secs / 3600).toFixed(2),
        });
      }
      return points;
    }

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
  }, [dailyStudySeconds, granularity, selectedYear, selectedMonth, availableYears]);

  const totalHours = useMemo(
    () => dataPoints.reduce((sum, p) => sum + p.hours, 0),
    [dataPoints]
  );

  const peakPoint = useMemo(() => {
    if (dataPoints.length === 0) return null;
    return dataPoints.reduce((best, cur) => (cur.hours > best.hours ? cur : best), dataPoints[0]);
  }, [dataPoints]);

  // 1:1 true pixel coordinate system (zero aspect distortion)
  const svgW = chartSize.width;
  const svgH = chartSize.height;
  const padLeft = 38;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 26;
  const plotW = Math.max(60, svgW - padLeft - padRight);
  const plotH = Math.max(60, svgH - padTop - padBottom);
  const baselineY = padTop + plotH;

  const maxDataHours = useMemo(() => {
    const rawMax = Math.max(...dataPoints.map((p) => p.hours), 0);
    return computeCleanAxisCeiling(rawMax, granularity);
  }, [dataPoints, granularity]);

  const yTicks = useMemo(() => {
    return [0, 1 / 3, 2 / 3, 1].map((ratio) => {
      const value = Math.round(maxDataHours * ratio);
      const y = baselineY - ratio * plotH;
      return { y, label: `${value}h` };
    });
  }, [maxDataHours, baselineY, plotH]);

  const plotted = useMemo(() => {
    const count = dataPoints.length;
    return dataPoints.map((pt, idx) => {
      const x = count <= 1 ? padLeft + plotW / 2 : padLeft + (idx / (count - 1)) * plotW;
      const ratio = maxDataHours > 0 ? Math.min(1, pt.hours / maxDataHours) : 0;
      const y = pt.hours > 0 ? baselineY - Math.max(2.5, ratio * plotH) : baselineY - 0.75;
      return { ...pt, x, y };
    });
  }, [dataPoints, padLeft, plotW, maxDataHours, baselineY, plotH]);

  const strokePath = useMemo(
    () => buildSmoothSplinePath(plotted, baselineY, padTop),
    [plotted, baselineY, padTop]
  );

  const areaPath = useMemo(() => {
    if (plotted.length === 0) return '';
    const first = plotted[0];
    const last = plotted[plotted.length - 1];
    return `${strokePath} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;
  }, [strokePath, plotted, baselineY]);

  const activePoint = hoveredIdx !== null ? plotted[hoveredIdx] : null;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (plotted.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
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

  const modernSans = 'var(--font-sans, "Plus Jakarta Sans", Inter, Ubuntu, Cantarell, "Noto Sans", "Liberation Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif)';

  return (
    <div className="flex flex-col h-full min-h-0 w-full select-none font-sans">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 mb-2.5 shrink-0">
        <div className="min-w-0 flex items-baseline gap-2.5 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3
                className={`${compact ? 'text-sm' : 'text-[15px]'} font-semibold tracking-tight truncate ${
                  darkMode ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                {title}
              </h3>

              {/* Single small year switcher button */}
              {granularity !== 'year' && (
                <div ref={yearBtnRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setYearMenuOpen((o) => !o);
                      setMonthMenuOpen(false);
                    }}
                    className={`h-6 px-2 rounded-lg border text-[11px] font-medium tabular-nums flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 ${
                      darkMode
                        ? 'bg-white/[0.04] border-white/10 text-slate-200 hover:bg-white/[0.09]'
                        : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                    }`}
                    title="Switch analytics year"
                  >
                    <span>{selectedYear}</span>
                    <ChevronDown
                      className={`w-3 h-3 opacity-65 transition-transform ${
                        yearMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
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
                                updateViewState({ selectedYear: yr });
                                setYearMenuOpen(false);
                              }}
                              className={`w-full px-2.5 py-1 rounded-lg text-[11px] font-medium tabular-nums text-left transition cursor-pointer flex items-center justify-between ${
                                isSelected
                                  ? 'font-semibold'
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

              {/* Matching sleek month dropdown for Day view */}
              {granularity === 'day' && (
                <div ref={monthBtnRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setMonthMenuOpen((o) => !o);
                      setYearMenuOpen(false);
                    }}
                    className={`h-6 px-2 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 ${
                      darkMode
                        ? 'bg-white/[0.04] border-white/10 text-slate-200 hover:bg-white/[0.09]'
                        : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                    }`}
                    title="Switch month"
                    aria-label="Select month"
                    aria-expanded={monthMenuOpen}
                  >
                    <span>{MONTH_SHORT[selectedMonth]}</span>
                    <ChevronDown
                      className={`w-3 h-3 opacity-65 transition-transform ${
                        monthMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  <AnimatePresence>
                    {monthMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -4, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.96 }}
                        transition={{ duration: 0.14 }}
                        className={`absolute left-0 top-full mt-1.5 z-40 w-[164px] rounded-xl border p-1.5 shadow-xl backdrop-blur-xl grid grid-cols-3 gap-0.5 ${
                          darkMode
                            ? 'bg-slate-950/95 border-white/15 text-slate-200'
                            : 'bg-white/95 border-slate-200 text-slate-800'
                        }`}
                      >
                        {MONTH_SHORT.map((m, idx) => {
                          const isSelected = idx === selectedMonth;
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => {
                                updateViewState({ selectedMonth: idx });
                                setMonthMenuOpen(false);
                                setHoveredIdx(null);
                              }}
                              className={`px-2 py-1 rounded-lg text-[11px] font-medium text-center transition cursor-pointer ${
                                isSelected
                                  ? 'font-semibold'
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
                              {m}
                            </button>
                          );
                        })}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>
            <p
              className={`text-[11px] font-normal tracking-tight mt-0.5 tabular-nums ${
                darkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              {subtitleText} ·{' '}
              <span className={darkMode ? 'text-slate-100 font-medium' : 'text-slate-800 font-medium'}>
                {formatHoursCompact(totalHours)}
              </span>
              {peakPoint && peakPoint.hours > 0 && !compact && (
                <span>
                  {' '}
                  · Peak {peakPoint.label || peakPoint.fullLabel} ({formatHoursCompact(peakPoint.hours)})
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Top-Right 3 View Icons: Day / Month / Year */}
        <div
          className={`flex items-center gap-0.5 p-0.5 rounded-xl border shrink-0 ${
            darkMode
              ? 'bg-white/[0.035] border-white/10'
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
                  updateViewState({ granularity: opt.id });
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
                      backgroundColor: `${activePalette.primary}26`,
                      borderColor: `${activePalette.primary}58`,
                    }}
                  />
                )}
                <span className="relative z-10">{opt.icon}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Seamless 1:1 Pixel Luminous Textured Area Curve */}
      <div
        ref={svgContainerRef}
        className={`relative flex-1 min-h-[132px] w-full rounded-xl border overflow-clip ${
          darkMode
            ? 'bg-slate-950/30 border-white/[0.06]'
            : 'bg-slate-900/[0.025] border-slate-200/80'
        }`}
      >
        <svg
          width={svgW}
          height={svgH}
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full h-full block"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoveredIdx(null)}
        >
          <defs>
            {/* Theme-colored vertical luminance gradient */}
            <linearGradient id={`${uid}-area-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={activePalette.primary} stopOpacity={darkMode ? 0.36 : 0.30} />
              <stop offset="48%" stopColor={activePalette.accent || activePalette.primary} stopOpacity={darkMode ? 0.14 : 0.11} />
              <stop offset="100%" stopColor={activePalette.primary} stopOpacity={0.01} />
            </linearGradient>

            {/* Fine diagonal + micro-dot architectural line texture clipped inside area */}
            <pattern
              id={`${uid}-area-texture`}
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 0 8 L 8 0"
                stroke={activePalette.primary}
                strokeOpacity={darkMode ? 0.13 : 0.11}
                strokeWidth="0.7"
              />
              <circle
                cx="2"
                cy="2"
                r="0.55"
                fill={activePalette.accent || activePalette.primary}
                fillOpacity={darkMode ? 0.22 : 0.16}
              />
            </pattern>

            {/* Primary luminous crest stroke */}
            <linearGradient id={`${uid}-stroke`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={activePalette.primary} stopOpacity={0.82} />
              <stop offset="50%" stopColor={activePalette.accent || activePalette.primary} stopOpacity={1} />
              <stop offset="100%" stopColor={activePalette.primary} stopOpacity={0.82} />
            </linearGradient>

            {/* Crisp specular highlight ridge */}
            <linearGradient id={`${uid}-specular`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#ffffff" stopOpacity={darkMode ? 0.18 : 0.32} />
              <stop offset="50%" stopColor="#ffffff" stopOpacity={darkMode ? 0.62 : 0.55} />
              <stop offset="100%" stopColor="#ffffff" stopOpacity={darkMode ? 0.18 : 0.32} />
            </linearGradient>

            {/* Soft atmospheric glow filter (true 1:1 pixel blur, never stretched) */}
            <filter id={`${uid}-glow`} x="-6%" y="-40%" width="112%" height="180%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <clipPath id={`${uid}-area-clip`}>
              <path d={areaPath} />
            </clipPath>
          </defs>

          {/* Subtle horizontal Y-axis hairlines & crisp minimal sans labels */}
          {yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={tick.y}
                x2={svgW - padRight}
                y2={tick.y}
                stroke={
                  idx === 0
                    ? darkMode
                      ? 'rgba(255,255,255,0.09)'
                      : 'rgba(15,23,42,0.11)'
                    : darkMode
                    ? 'rgba(255,255,255,0.05)'
                    : 'rgba(15,23,42,0.065)'
                }
                strokeWidth="1"
                strokeDasharray={idx === 0 ? undefined : '2 5'}
              />
              <text
                x={padLeft - 9}
                y={tick.y + 3.5}
                textAnchor="end"
                fontSize="10"
                fontWeight="400"
                fontFamily={modernSans}
                style={{ fontVariantNumeric: 'tabular-nums' }}
                fill={darkMode ? 'rgba(148,163,184,0.68)' : 'rgba(71,85,105,0.78)'}
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* Very faint vertical cadence guide ticks aligned to labeled X-axis points */}
          {plotted.map((pt) => {
            if (!pt.label) return null;
            return (
              <line
                key={`vguide-${pt.key}`}
                x1={pt.x}
                y1={padTop}
                x2={pt.x}
                y2={baselineY}
                stroke={darkMode ? 'rgba(255,255,255,0.025)' : 'rgba(15,23,42,0.035)'}
                strokeWidth="1"
              />
            );
          })}

          {/* Layer 1: Smooth gradient fill under the curve */}
          <motion.path
            key={`${granularity}-${selectedYear}-${selectedMonth}-area`}
            d={areaPath}
            fill={`url(#${uid}-area-fill)`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.32, ease: 'easeOut' }}
          />

          {/* Layer 2: Fine architectural woven line + micro-dot texture clipped inside area */}
          <rect
            x={padLeft}
            y={padTop}
            width={plotW}
            height={plotH}
            fill={`url(#${uid}-area-texture)`}
            clipPath={`url(#${uid}-area-clip)`}
            pointerEvents="none"
          />

          {/* Layer 3: Soft atmospheric bloom under-ribbon */}
          <motion.path
            key={`${granularity}-${selectedYear}-${selectedMonth}-bloom`}
            d={strokePath}
            fill="none"
            stroke={activePalette.primary}
            strokeOpacity={darkMode ? 0.28 : 0.2}
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter={`url(#${uid}-glow)`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
          />

          {/* Layer 4: Delicate textured filament dash halo along the spline */}
          <path
            d={strokePath}
            fill="none"
            stroke={activePalette.accent || activePalette.primary}
            strokeOpacity={darkMode ? 0.48 : 0.36}
            strokeWidth="3.2"
            strokeDasharray="1.4 4.2"
            strokeLinecap="round"
            pointerEvents="none"
          />

          {/* Layer 5: Primary crisp theme-gradient spline stroke */}
          <motion.path
            key={`${granularity}-${selectedYear}-${selectedMonth}-stroke`}
            d={strokePath}
            fill="none"
            stroke={`url(#${uid}-stroke)`}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0.12, opacity: 0.35 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
          />

          {/* Layer 6: Ultra-fine luminous specular ridge for sculpted tactile line texture */}
          <path
            d={strokePath}
            fill="none"
            stroke={`url(#${uid}-specular)`}
            strokeWidth="0.85"
            strokeLinecap="round"
            strokeLinejoin="round"
            transform="translate(0, -0.55)"
            pointerEvents="none"
          />

          {/* Subtle circular micro-nodes on non-zero data points */}
          {plotted.map((pt, idx) => {
            if (pt.hours <= 0 || hoveredIdx === idx) return null;
            return (
              <circle
                key={`node-${pt.key}`}
                cx={pt.x}
                cy={pt.y}
                r={granularity === 'day' ? 1.8 : 2.3}
                fill={darkMode ? '#0b1120' : '#ffffff'}
                stroke={activePalette.primary}
                strokeWidth="1.35"
                strokeOpacity={0.85}
                pointerEvents="none"
              />
            );
          })}

          {/* Interactive Hover Hairline & Crisp Circular Active Node */}
          {activePoint && (
            <g pointerEvents="none">
              <line
                x1={activePoint.x}
                y1={padTop}
                x2={activePoint.x}
                y2={baselineY}
                stroke={activePalette.primary}
                strokeOpacity="0.42"
                strokeWidth="1"
                strokeDasharray="2.5 3.5"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="7.5"
                fill={activePalette.primary}
                fillOpacity="0.18"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="3.5"
                fill={darkMode ? '#ffffff' : activePalette.primary}
                stroke={activePalette.primary}
                strokeWidth="1.75"
              />
            </g>
          )}

          {/* Crisp Modern Minimal X-axis Labels */}
          {plotted.map((pt, idx) => {
            if (!pt.label) return null;
            const isHovered = hoveredIdx === idx;
            return (
              <text
                key={pt.key}
                x={pt.x}
                y={svgH - 8}
                textAnchor="middle"
                fontSize={compact ? '10' : '10.5'}
                fontWeight={isHovered ? '600' : '400'}
                fontFamily={modernSans}
                style={{ fontVariantNumeric: 'tabular-nums', letterSpacing: '0.01em' }}
                fill={
                  isHovered
                    ? darkMode
                      ? '#ffffff'
                      : activePalette.primary
                    : darkMode
                    ? 'rgba(148,163,184,0.68)'
                    : 'rgba(71,85,105,0.82)'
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
                  ? 'bg-slate-950/90 border-white/12 text-slate-100'
                  : 'bg-white/95 border-slate-200 text-slate-900'
              }`}
              style={{
                left: `${Math.min(82, Math.max(18, (activePoint.x / svgW) * 100))}%`,
                transform: 'translateX(-50%)',
              }}
            >
              <div className="text-[10px] font-medium opacity-70 whitespace-nowrap">
                {activePoint.fullLabel}
              </div>
              <div className="text-xs font-semibold tabular-nums flex items-center gap-1.5 mt-0.5">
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
