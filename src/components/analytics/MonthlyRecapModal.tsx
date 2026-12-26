import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Award,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  FolderOpen,
  Layers,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { AuditLog, ColorPalette, TaskItem, Workspace } from '../../types';
import {
  computeMonthlyRecapStats,
  formatRecapDurationCompact,
  getAvailableRecapMonths,
  getMonthlyRecapMonthKey,
  markMonthlyRecapSeen,
} from '../../utils/monthlyRecap';
import { useEclipseCycle } from '../../utils/eclipseCycles';
import { EclipseMoonIcon } from '../EclipseMoonIcon';
import { useLowEndMode } from '../../utils/lowEndMode';
import { getReadableAccentTextColor } from '../../utils/contrastUtils';

interface MonthlyRecapModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspaces: Workspace[];
  folders: string[];
  workspaceSeconds: Record<string, number>;
  workspaceInteractions: Record<string, number>;
  dailyStudySeconds: Record<string, number>;
  auditLogs: AuditLog[];
  tasks?: TaskItem[];
  activePalette: ColorPalette;
  darkMode: boolean;
  onJumpToAnalytics?: () => void;
}

type RevealStage = 'converge' | 'totality' | 'burst' | 'revealed';

export const MonthlyRecapModal: React.FC<MonthlyRecapModalProps> = React.memo(
  ({
    isOpen,
    onClose,
    workspaces,
    folders,
    workspaceSeconds,
    workspaceInteractions,
    dailyStudySeconds,
    auditLogs,
    tasks = [],
    activePalette,
    darkMode,
    onJumpToAnalytics,
  }) => {
    const [lowEndMode] = useLowEndMode();
    const { cycle: activeCycle, festivalTheme, sizeScale } = useEclipseCycle();
    const accentText = getReadableAccentTextColor(activePalette.primary, darkMode);

    const availableMonths = useMemo(
      () => getAvailableRecapMonths(dailyStudySeconds, auditLogs, new Date()),
      [dailyStudySeconds, auditLogs]
    );

    const [selectedMonthKey, setSelectedMonthKey] = useState<string>(() =>
      getMonthlyRecapMonthKey(new Date())
    );
    const [revealStage, setRevealStage] = useState<RevealStage>('converge');
    const [hoveredBarDay, setHoveredBarDay] = useState<number | null>(null);
    const stageTimersRef = useRef<number[]>([]);

    const clearStageTimers = useCallback(() => {
      for (const id of stageTimersRef.current) {
        window.clearTimeout(id);
      }
      stageTimersRef.current = [];
    }, []);

    const startEclipseReveal = useCallback(() => {
      clearStageTimers();
      if (
        lowEndMode ||
        (typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      ) {
        setRevealStage('totality');
        const t = window.setTimeout(() => setRevealStage('revealed'), 340);
        stageTimersRef.current = [t];
        return;
      }

      setRevealStage('converge');
      const t1 = window.setTimeout(() => setRevealStage('totality'), 1120);
      const t2 = window.setTimeout(() => setRevealStage('burst'), 1820);
      const t3 = window.setTimeout(() => setRevealStage('revealed'), 2420);
      stageTimersRef.current = [t1, t2, t3];
    }, [clearStageTimers, lowEndMode]);

    useEffect(() => {
      if (!isOpen) {
        clearStageTimers();
        return;
      }
      const currentKey = getMonthlyRecapMonthKey(new Date());
      setSelectedMonthKey(currentKey);
      markMonthlyRecapSeen(currentKey);
      setHoveredBarDay(null);
      startEclipseReveal();

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      };
      window.addEventListener('keydown', onKeyDown, true);
      return () => {
        clearStageTimers();
        window.removeEventListener('keydown', onKeyDown, true);
      };
    }, [isOpen, clearStageTimers, onClose, startEclipseReveal]);

    const stats = useMemo(
      () =>
        computeMonthlyRecapStats({
          monthKey: selectedMonthKey,
          dailyStudySeconds,
          workspaceSeconds,
          workspaceInteractions,
          workspaces,
          folders,
          auditLogs,
          tasks,
          activeCycle,
        }),
      [
        selectedMonthKey,
        dailyStudySeconds,
        workspaceSeconds,
        workspaceInteractions,
        workspaces,
        folders,
        auditLogs,
        tasks,
        activeCycle,
      ]
    );

    const monthIndex = Math.max(
      0,
      availableMonths.findIndex((m) => m.monthKey === selectedMonthKey)
    );
    const hasPrevMonth = monthIndex < availableMonths.length - 1;
    const hasNextMonth = monthIndex > 0;

    const hoveredBar = useMemo(
      () =>
        hoveredBarDay !== null
          ? stats.dailyBars.find((b) => b.day === hoveredBarDay) || null
          : null,
      [hoveredBarDay, stats.dailyBars]
    );

    const auditSegments = useMemo(() => {
      const { ai, note, source, task } = stats.categoryCounts;
      const total = ai + note + source + task;
      return [
        { label: 'AI', count: ai, color: activePalette.primary },
        { label: 'Notes', count: note, color: activePalette.accent },
        { label: 'Sources', count: source, color: '#10b981' },
        { label: 'Tasks', count: task, color: '#f59e0b' },
      ].map((seg) => ({
        ...seg,
        pct: total > 0 ? Math.round((seg.count / total) * 100) : 0,
      }));
    }, [stats.categoryCounts, activePalette.primary, activePalette.accent]);

    if (typeof document === 'undefined') return null;

    const coronaColor =
      festivalTheme === 'lunar-new-year'
        ? '#ef4444'
        : festivalTheme === 'new-year'
        ? '#facc15'
        : activePalette.primary;
    const secondaryCoronaColor =
      festivalTheme === 'lunar-new-year'
        ? '#fb7185'
        : festivalTheme === 'new-year'
        ? '#fef08a'
        : activePalette.accent;

    const ringRadius = 24;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringOffset =
      ringCircumference - (stats.taskCompletionPct / 100) * ringCircumference;

    return createPortal(
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="monthly-recap-portal-root"
            initial={{ opacity: 0 }}
            animate={{
              opacity: 1,
              transition: { duration: lowEndMode ? 0.16 : 0.3, ease: [0.22, 1, 0.36, 1] },
            }}
            exit={{
              opacity: 0,
              transition: { duration: lowEndMode ? 0.16 : 0.28, ease: [0.22, 1, 0.36, 1] },
            }}
            className="fixed inset-0 z-[445] flex items-center justify-center p-2.5 sm:p-5 pointer-events-auto"
          >
            {/* Cosmic Backdrop */}
            <div
              onClick={onClose}
              aria-hidden="true"
              className={`fixed inset-0 ${lowEndMode ? '' : 'backdrop-blur-xl'} ${
                darkMode ? 'bg-slate-950/88' : 'bg-slate-900/55'
              }`}
            />

            {/* Modal Exit Envelope — ensures either reveal stage or wrapped sheet exits seamlessly in unison with the backdrop */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{
                opacity: 1,
                scale: 1,
                y: 0,
                transition: { duration: lowEndMode ? 0.16 : 0.32, ease: [0.22, 1, 0.36, 1] },
              }}
              exit={{
                opacity: 0,
                scale: 0.955,
                y: 12,
                transition: { duration: lowEndMode ? 0.14 : 0.24, ease: [0.22, 1, 0.36, 1] },
              }}
              style={{ willChange: 'transform, opacity' }}
              className="relative z-10 w-full flex items-center justify-center pointer-events-none"
            >
              {/* STAGE A: Ultra-Cooked Multi-Stage Eclipse Reveal Sequence */}
              <AnimatePresence mode="wait" initial={false}>
                {revealStage !== 'revealed' ? (
                  <motion.div
                    key="eclipse-reveal-stage"
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{
                      opacity: 0,
                      scale: 1.06,
                      transition: { duration: lowEndMode ? 0.16 : 0.36, ease: [0.22, 1, 0.36, 1] },
                    }}
                    className="pointer-events-auto relative w-full max-w-2xl aspect-[4/3] sm:aspect-[16/10] rounded-3xl overflow-hidden border flex flex-col items-center justify-center select-none shadow-2xl"
                    style={{
                      backgroundColor: '#04060b',
                      borderColor: `${coronaColor}45`,
                      boxShadow: `0 32px 96px -16px rgba(0,0,0,0.9), 0 0 80px -24px ${coronaColor}45`,
                    }}
                  >
                  {/* Orbital Starfield / Subtle Coordinate Grid */}
                  <div
                    className="absolute inset-0 pointer-events-none opacity-30"
                    style={{
                      backgroundImage: `radial-gradient(circle at 50% 50%, ${coronaColor}22 0%, transparent 62%), radial-gradient(rgba(255,255,255,0.16) 1px, transparent 1px)`,
                      backgroundSize: '100% 100%, 26px 26px',
                    }}
                  />

                  {/* Expanding Coronal Flare Glow */}
                  <motion.div
                    className="absolute w-72 h-72 rounded-full pointer-events-none"
                    animate={
                      revealStage === 'converge'
                        ? { scale: 0.72, opacity: 0.28 }
                        : revealStage === 'totality'
                        ? { scale: 1.18, opacity: 0.78 }
                        : { scale: 3.1, opacity: 0 }
                    }
                    transition={{
                      duration: revealStage === 'burst' ? 0.62 : 0.95,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    style={{
                      background: `radial-gradient(circle, ${secondaryCoronaColor}55 0%, ${coronaColor}38 38%, transparent 72%)`,
                    }}
                  />

                  {/* Precision Outer Orbital Rings */}
                  <motion.div
                    className="relative w-52 h-52 sm:w-60 sm:h-60 flex items-center justify-center"
                    animate={
                      revealStage === 'burst'
                        ? { scale: 1.5, opacity: 0 }
                        : { scale: 1, opacity: 1 }
                    }
                    transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {/* Outer Dashed Telemetry Ring */}
                    <motion.svg
                      viewBox="0 0 220 220"
                      className="absolute inset-0 w-full h-full"
                      animate={{ rotate: 360 }}
                      transition={{ duration: 16, repeat: Infinity, ease: 'linear' }}
                    >
                      <circle
                        cx="110"
                        cy="110"
                        r="102"
                        fill="none"
                        stroke={coronaColor}
                        strokeOpacity="0.28"
                        strokeWidth="1"
                        strokeDasharray="4 8"
                      />
                      <circle
                        cx="110"
                        cy="110"
                        r="86"
                        fill="none"
                        stroke={secondaryCoronaColor}
                        strokeOpacity="0.45"
                        strokeWidth="1.2"
                        strokeDasharray="48 110"
                        strokeLinecap="round"
                      />
                    </motion.svg>

                    {/* Counter-Rotating Inner Syzygy Arc */}
                    <motion.svg
                      viewBox="0 0 220 220"
                      className="absolute inset-0 w-full h-full"
                      animate={{ rotate: -360 }}
                      transition={{ duration: 11, repeat: Infinity, ease: 'linear' }}
                    >
                      <circle
                        cx="110"
                        cy="110"
                        r="70"
                        fill="none"
                        stroke="#ffffff"
                        strokeOpacity="0.2"
                        strokeWidth="0.9"
                        strokeDasharray="24 68"
                      />
                    </motion.svg>

                    {/* Totality Shockwave Aperture */}
                    <motion.div
                      className="absolute w-32 h-32 rounded-full border pointer-events-none"
                      animate={
                        revealStage === 'totality'
                          ? { scale: [0.95, 1.55], opacity: [0.85, 0] }
                          : revealStage === 'burst'
                          ? { scale: 3.4, opacity: 0 }
                          : { scale: 0.9, opacity: 0 }
                      }
                      transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                      style={{
                        borderColor: secondaryCoronaColor,
                        borderWidth: '1.5px',
                        boxShadow: `0 0 24px ${coronaColor}`,
                      }}
                    />

                    {/* Solar Disc (Radiant Back Disc) */}
                    <motion.div
                      className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full flex items-center justify-center"
                      animate={
                        revealStage === 'totality'
                          ? {
                              boxShadow: `0 0 42px 6px ${coronaColor}95, 0 0 90px 14px ${secondaryCoronaColor}50`,
                              scale: 1.04,
                            }
                          : {
                              boxShadow: `0 0 26px 2px ${coronaColor}55`,
                              scale: 1,
                            }
                      }
                      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                      style={{
                        background: `radial-gradient(circle at 38% 36%, #ffffff 0%, ${secondaryCoronaColor} 45%, ${coronaColor} 100%)`,
                      }}
                    >
                      {/* Advancing Lunar Umbra Shadow Disc */}
                      <motion.div
                        className="absolute inset-[2px] rounded-full"
                        initial={{ x: -34, y: -10, scale: 0.96 }}
                        animate={
                          revealStage === 'converge'
                            ? { x: -8, y: -2, scale: 0.985 }
                            : revealStage === 'totality'
                            ? { x: 0, y: 0, scale: 0.99 }
                            : { x: 0, y: 0, scale: 1.01 }
                        }
                        transition={{ duration: 1.02, ease: [0.22, 1, 0.36, 1] }}
                        style={{
                          background: 'radial-gradient(circle at 35% 35%, #111623 0%, #05070c 72%, #020306 100%)',
                          boxShadow: `inset 0 0 12px ${coronaColor}55`,
                        }}
                      />

                      {/* Diamond Ring Flash Node at Rim */}
                      <motion.div
                        className="absolute -top-1.5 right-3 w-4 h-4 rounded-full pointer-events-none"
                        animate={
                          revealStage === 'totality'
                            ? { opacity: [0, 1, 0.9], scale: [0.4, 1.55, 1.1] }
                            : revealStage === 'burst'
                            ? { opacity: 0, scale: 2.2 }
                            : { opacity: 0, scale: 0.3 }
                        }
                        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                        style={{
                          background: 'radial-gradient(circle, #ffffff 0%, #fef9c3 40%, transparent 75%)',
                          boxShadow: '0 0 18px 6px rgba(255,255,255,0.85)',
                        }}
                      />
                    </motion.div>
                  </motion.div>

                  {/* Astronomical Stage Caption */}
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="relative z-10 mt-6 text-center space-y-1.5 px-6"
                  >
                    <p
                      className="text-[11px] font-mono uppercase tracking-[0.28em]"
                      style={{ color: secondaryCoronaColor }}
                    >
                      {revealStage === 'converge'
                        ? `Aligning Syzygy · ${stats.shortMonthLabel}`
                        : revealStage === 'totality'
                        ? `Totality Locked · ${stats.monthName} Recap`
                        : 'Unveiling Monthly Wrapped'}
                    </p>
                    <h2 className="font-serif italic text-2xl sm:text-3xl text-white/95 tracking-tight">
                      {stats.monthName} {stats.year}
                    </h2>
                  </motion.div>

                  {/* Skip Reveal Button */}
                  <button
                    type="button"
                    onClick={() => {
                      clearStageTimers();
                      setRevealStage('revealed');
                    }}
                    className="absolute bottom-4 right-4 px-3 py-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-[11px] font-mono text-slate-300 hover:text-white transition cursor-pointer"
                  >
                    Skip Reveal
                  </button>
                </motion.div>
              ) : (
                <motion.div
                  key="eclipse-wrapped-sheet"
                  role="dialog"
                  aria-modal="true"
                  aria-label={`${stats.monthName} ${stats.year} Monthly Recap`}
                  initial={{ opacity: 0, scale: 0.96, y: 12 }}
                  animate={{
                    opacity: 1,
                    scale: 1,
                    y: 0,
                    transition: { duration: lowEndMode ? 0.16 : 0.4, ease: [0.22, 1, 0.36, 1] },
                  }}
                  exit={{
                    opacity: 0,
                    scale: 0.96,
                    y: 10,
                    transition: { duration: lowEndMode ? 0.14 : 0.24, ease: [0.22, 1, 0.36, 1] },
                  }}
                  style={{
                    borderColor: `${activePalette.primary}48`,
                    boxShadow: darkMode
                      ? `0 28px 80px -16px rgba(0,0,0,0.88), 0 0 42px -12px ${activePalette.primary}28`
                      : `0 28px 80px -16px rgba(15,23,42,0.22), 0 0 36px -12px ${activePalette.primary}20`,
                  }}
                  className={`pointer-events-auto relative w-full max-w-4xl max-h-[92dvh] overflow-y-auto rounded-3xl border shadow-2xl ${
                    darkMode
                      ? 'bg-slate-950/96 text-slate-100'
                      : 'bg-white/96 text-slate-900'
                  }`}
                >
                  {/* STAGE B: Single-Page Compact Wrapped Sheet */}
                  {/* Subtle Ambient Top Halo */}
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-36 opacity-25"
                    style={{
                      background: `radial-gradient(ellipse 80% 100% at 50% 0%, ${coronaColor}45, transparent 72%)`,
                    }}
                  />

                  <div className="relative p-4 sm:p-6 space-y-3.5 sm:space-y-4">
                    {/* Compact Masthead */}
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 pb-3 border-b ${
                        darkMode ? 'border-white/10' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: darkMode ? '#090c14' : '#0f172a',
                            borderColor: `${coronaColor}55`,
                            boxShadow: `0 0 18px -4px ${coronaColor}55`,
                          }}
                        >
                          <EclipseMoonIcon
                            size={Math.round(22 * Math.min(1.12, sizeScale))}
                            cycleId={activeCycle.id}
                            festivalTheme={festivalTheme}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[10.5px] font-mono uppercase tracking-[0.14em]">
                            <span style={{ color: accentText }} className="font-bold">
                              Monthly Wrapped
                            </span>
                            <span className={darkMode ? 'text-slate-600' : 'text-slate-400'}>·</span>
                            <span className={darkMode ? 'text-slate-400' : 'text-slate-600'}>
                              {stats.lunarCycleName}
                            </span>
                            {stats.isLastFiveDays && (
                              <>
                                <span className={darkMode ? 'text-slate-600' : 'text-slate-400'}>·</span>
                                <span className="font-semibold text-amber-500 tabular-nums">
                                  {stats.daysRemainingInclusive === 1
                                    ? 'Final day of month'
                                    : `${stats.daysRemainingInclusive}d left`}
                                </span>
                              </>
                            )}
                          </div>
                          <h2
                            className={`text-lg sm:text-xl font-extrabold tracking-tight truncate ${
                              darkMode ? 'text-white' : 'text-slate-950'
                            }`}
                          >
                            {stats.monthName} {stats.year} Recap
                          </h2>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {availableMonths.length > 1 && (
                          <div
                            className={`flex items-center rounded-xl border px-1 py-0.5 ${
                              darkMode
                                ? 'border-white/10 bg-white/[0.03]'
                                : 'border-slate-200 bg-slate-50'
                            }`}
                          >
                            <button
                              type="button"
                              disabled={!hasPrevMonth}
                              onClick={() => {
                                if (hasPrevMonth) {
                                  setSelectedMonthKey(availableMonths[monthIndex + 1].monthKey);
                                }
                              }}
                              className="p-1 rounded-lg hover:bg-white/10 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                              title="Previous month"
                              aria-label="Previous month"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-1.5 text-[11px] font-mono tabular-nums">
                              {stats.shortMonthLabel}
                            </span>
                            <button
                              type="button"
                              disabled={!hasNextMonth}
                              onClick={() => {
                                if (hasNextMonth) {
                                  setSelectedMonthKey(availableMonths[monthIndex - 1].monthKey);
                                }
                              }}
                              className="p-1 rounded-lg hover:bg-white/10 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                              title="Next month"
                              aria-label="Next month"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={startEclipseReveal}
                          className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                            darkMode
                              ? 'border-white/10 bg-white/[0.04] text-slate-300 hover:text-white hover:bg-white/10'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                          title="Replay Eclipse Reveal Animation"
                        >
                          <RotateCcw className="w-3 h-3" style={{ color: accentText }} />
                          <span className="hidden sm:inline">Replay Eclipse</span>
                        </button>

                        <button
                          type="button"
                          onClick={onClose}
                          className={`p-1.5 rounded-xl border transition cursor-pointer ${
                            darkMode
                              ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                              : 'border-slate-200 text-slate-500 hover:text-slate-950 hover:bg-slate-100'
                          }`}
                          aria-label="Close Monthly Recap"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Row 1: Hero Study Focus + 31-Day Rhythm Equalizer */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                      {/* Total Focus & Consistency Card */}
                      <div
                        className={`lg:col-span-5 rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                          darkMode
                            ? 'border-white/10 bg-white/[0.03]'
                            : 'border-slate-200/90 bg-slate-50/75'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span
                              className={`text-[10px] font-mono uppercase tracking-wider ${
                                darkMode ? 'text-slate-400' : 'text-slate-500'
                              }`}
                            >
                              Focus Logged ({stats.shortMonthLabel})
                            </span>
                            <div className="flex items-baseline gap-2.5 mt-0.5">
                              <span
                                className="text-3xl sm:text-4xl font-extrabold tabular-nums tracking-tight"
                                style={{ color: darkMode ? '#ffffff' : activePalette.primary }}
                              >
                                {formatRecapDurationCompact(stats.totalMonthSeconds)}
                              </span>
                              {stats.deltaVsPrevPercent !== null && (
                                <span
                                  className={`text-[11px] font-mono font-bold tabular-nums ${
                                    stats.deltaVsPrevPercent >= 0
                                      ? 'text-emerald-500'
                                      : 'text-amber-500'
                                  }`}
                                >
                                  {stats.deltaVsPrevPercent >= 0 ? '+' : ''}
                                  {stats.deltaVsPrevPercent}% vs last mo
                                </span>
                              )}
                            </div>
                            <p
                              className="text-[11.5px] font-mono font-bold tabular-nums mt-1"
                              style={{ color: accentText }}
                            >
                              {stats.consistencyPct}% consistency
                            </p>
                          </div>
                          <Clock className="w-4 h-4 shrink-0 opacity-75" style={{ color: accentText }} />
                        </div>

                        {/* Micro Stats Trio */}
                        <div
                          className={`grid grid-cols-3 gap-2 pt-2.5 border-t ${
                            darkMode ? 'border-white/10' : 'border-slate-200/80'
                          }`}
                        >
                          <div>
                            <span
                              className={`block text-[10px] font-mono uppercase ${
                                darkMode ? 'text-slate-400' : 'text-slate-500'
                              }`}
                            >
                              Active Days
                            </span>
                            <span className="text-sm font-bold font-mono tabular-nums">
                              {stats.activeDaysCount}/{stats.daysInMonth}
                            </span>
                          </div>
                          <div>
                            <span
                              className={`block text-[10px] font-mono uppercase ${
                                darkMode ? 'text-slate-400' : 'text-slate-500'
                              }`}
                            >
                              Best Streak
                            </span>
                            <span className="text-sm font-bold font-mono tabular-nums flex items-center gap-1">
                              <Flame className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                              {stats.longestStreakDays}d
                            </span>
                          </div>
                          <div>
                            <span
                              className={`block text-[10px] font-mono uppercase ${
                                darkMode ? 'text-slate-400' : 'text-slate-500'
                              }`}
                            >
                              Peak Day
                            </span>
                            <span className="text-sm font-bold font-mono tabular-nums truncate block">
                              {stats.peakDay
                                ? `${stats.peakDay.label.split(' ')[1]} · ${formatRecapDurationCompact(
                                    stats.peakDay.seconds
                                  )}`
                                : '—'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* 31-Day Rhythm Equalizer & Editorial Archetype */}
                      <div
                        className={`lg:col-span-7 rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                          darkMode
                            ? 'border-white/10 bg-white/[0.03]'
                            : 'border-slate-200/90 bg-slate-50/75'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span
                              className={`text-[10px] font-mono uppercase tracking-wider ${
                                darkMode ? 'text-slate-400' : 'text-slate-500'
                              }`}
                            >
                              Orbit Signature
                            </span>
                            <div className="flex items-baseline gap-2 flex-wrap">
                              <h3
                                className="font-serif italic text-xl sm:text-2xl font-semibold tracking-tight"
                                style={{ color: accentText }}
                              >
                                {stats.archetype.title}
                              </h3>
                              <span
                                className={`text-[11px] font-mono tabular-nums ${
                                  darkMode ? 'text-slate-400' : 'text-slate-500'
                                }`}
                              >
                                Avg {formatRecapDurationCompact(stats.dailyAverageSeconds)}/active day
                              </span>
                            </div>
                            <p
                              className={`text-xs mt-0.5 leading-snug ${
                                darkMode ? 'text-slate-300' : 'text-slate-600'
                              }`}
                            >
                              {stats.archetype.subtitle}
                            </p>
                          </div>

                          <div className="text-right shrink-0">
                            <span
                              className={`text-[10px] font-mono uppercase block ${
                                darkMode ? 'text-slate-400' : 'text-slate-500'
                              }`}
                            >
                              {hoveredBar ? `${stats.shortMonthLabel} ${hoveredBar.day}` : 'Daily Rhythm'}
                            </span>
                            <span
                              className="text-xs font-mono font-bold tabular-nums"
                              style={{ color: accentText }}
                            >
                              {hoveredBar
                                ? formatRecapDurationCompact(hoveredBar.seconds)
                                : stats.peakDay
                                ? `Peak ${formatRecapDurationCompact(stats.peakDay.seconds)}`
                                : '31d Window'}
                            </span>
                          </div>
                        </div>

                        {/* Interactive Daily Skyline Bars */}
                        <div
                          className="h-16 sm:h-20 flex items-end gap-[3px] pt-2"
                          onMouseLeave={() => setHoveredBarDay(null)}
                        >
                          {stats.dailyBars.map((bar) => {
                            const heightPct =
                              bar.seconds > 0 ? Math.max(14, Math.round(bar.intensity * 100)) : 8;
                            const isPeak = stats.peakDay?.dateKey === bar.dateKey;
                            const isHovered = hoveredBarDay === bar.day;
                            return (
                              <div
                                key={bar.dateKey}
                                onMouseEnter={() => setHoveredBarDay(bar.day)}
                                title={`${stats.shortMonthLabel} ${bar.day}: ${formatRecapDurationCompact(
                                  bar.seconds
                                )}`}
                                className="flex-1 h-full flex items-end cursor-pointer group"
                              >
                                <div
                                  className="w-full rounded-t-sm transition-all duration-150"
                                  style={{
                                    height: `${heightPct}%`,
                                    backgroundColor:
                                      bar.seconds === 0
                                        ? darkMode
                                          ? 'rgba(255,255,255,0.08)'
                                          : 'rgba(15,23,42,0.1)'
                                        : isPeak || isHovered
                                        ? secondaryCoronaColor
                                        : activePalette.primary,
                                    opacity: bar.seconds === 0 ? 1 : isPeak || isHovered ? 1 : 0.72,
                                  }}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Row 2: Compact Wrapped Trio */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {/* 1. Top Workspaces & Top Folder */}
                      <div
                        className={`rounded-2xl border p-3.5 space-y-2.5 ${
                          darkMode
                            ? 'border-white/10 bg-white/[0.025]'
                            : 'border-slate-200/90 bg-white/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10.5px] font-mono uppercase tracking-wider font-semibold flex items-center gap-1.5 ${
                              darkMode ? 'text-slate-300' : 'text-slate-700'
                            }`}
                          >
                            <Layers className="w-3.5 h-3.5" style={{ color: accentText }} />
                            Top Workspaces
                          </span>
                          {stats.topFolder && (
                            <span
                              className={`text-[10px] font-mono truncate max-w-[130px] flex items-center gap-1 ${
                                darkMode ? 'text-slate-400' : 'text-slate-500'
                              }`}
                              title={`Top Folder: ${stats.topFolder.name}`}
                            >
                              <FolderOpen className="w-3 h-3 shrink-0" />
                              {stats.topFolder.name}
                            </span>
                          )}
                        </div>

                        {stats.topWorkspaces.length === 0 ? (
                          <p className={`text-xs py-3 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                            Open a workspace to build your ranked workspace breakdown.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {stats.topWorkspaces.map((ws, idx) => (
                              <div key={ws.id} className="space-y-1">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="font-mono text-[10px] opacity-60 tabular-nums">
                                      0{idx + 1}
                                    </span>
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: ws.color }}
                                    />
                                    <span className="font-semibold truncate">{ws.name}</span>
                                  </div>
                                  <span className="font-mono text-[11px] tabular-nums shrink-0 opacity-85">
                                    {formatRecapDurationCompact(ws.seconds)}
                                  </span>
                                </div>
                                <div
                                  className={`h-1 w-full rounded-full overflow-hidden ${
                                    darkMode ? 'bg-white/10' : 'bg-slate-200'
                                  }`}
                                >
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${Math.max(8, ws.percentage)}%`,
                                      backgroundColor: ws.color,
                                    }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* 2. Activity & Tasks Execution */}
                      <div
                        className={`rounded-2xl border p-3.5 space-y-2.5 flex flex-col justify-between ${
                          darkMode
                            ? 'border-white/10 bg-white/[0.025]'
                            : 'border-slate-200/90 bg-white/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10.5px] font-mono uppercase tracking-wider font-semibold flex items-center gap-1.5 ${
                              darkMode ? 'text-slate-300' : 'text-slate-700'
                            }`}
                          >
                            <Activity className="w-3.5 h-3.5" style={{ color: accentText }} />
                            Activity Mix
                          </span>
                          <span
                            className="text-[11px] font-mono font-bold tabular-nums"
                            style={{ color: accentText }}
                          >
                            {stats.monthAuditCount} actions
                          </span>
                        </div>

                        {/* Segmented Bar + Compact Legend */}
                        <div className="space-y-2">
                          <div
                            className={`w-full h-2 rounded-full overflow-hidden flex ${
                              darkMode ? 'bg-white/10' : 'bg-slate-200'
                            }`}
                          >
                            {stats.monthAuditCount > 0 ? (
                              auditSegments
                                .filter((s) => s.count > 0)
                                .map((s) => (
                                  <div
                                    key={s.label}
                                    style={{
                                      width: `${Math.max(6, s.pct)}%`,
                                      backgroundColor: s.color,
                                    }}
                                    title={`${s.label}: ${s.count}`}
                                  />
                                ))
                            ) : (
                              <div
                                className="h-full w-full opacity-35"
                                style={{ backgroundColor: activePalette.primary }}
                              />
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                            {auditSegments.map((s) => (
                              <div key={s.label} className="flex items-center justify-between gap-1">
                                <span className="flex items-center gap-1.5 opacity-80">
                                  <span
                                    className="w-1.5 h-1.5 rounded-full"
                                    style={{ backgroundColor: s.color }}
                                  />
                                  {s.label}
                                </span>
                                <span className="font-mono tabular-nums font-semibold">
                                  {s.count}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div
                          className={`pt-2 border-t text-[11px] flex items-center justify-between ${
                            darkMode ? 'border-white/10 text-slate-400' : 'border-slate-200/80 text-slate-500'
                          }`}
                        >
                          <span>Top Mode</span>
                          <span className={`font-semibold ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                            {stats.topAuditCategory}
                          </span>
                        </div>
                      </div>

                      {/* 3. Task Completion & Orbit Milestones */}
                      <div
                        className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 ${
                          darkMode
                            ? 'border-white/10 bg-white/[0.025]'
                            : 'border-slate-200/90 bg-white/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10.5px] font-mono uppercase tracking-wider font-semibold flex items-center gap-1.5 ${
                              darkMode ? 'text-slate-300' : 'text-slate-700'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" style={{ color: accentText }} />
                            Task Orbit
                          </span>
                          <Award className="w-3.5 h-3.5 opacity-70" style={{ color: secondaryCoronaColor }} />
                        </div>

                        <div className="flex items-center gap-3.5">
                          <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
                            <svg className="w-14 h-14 -rotate-90" viewBox="0 0 60 60">
                              <circle
                                cx="30"
                                cy="30"
                                r={ringRadius}
                                fill="none"
                                stroke={darkMode ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)'}
                                strokeWidth="5"
                              />
                              <circle
                                cx="30"
                                cy="30"
                                r={ringRadius}
                                fill="none"
                                stroke={activePalette.primary}
                                strokeWidth="5"
                                strokeLinecap="round"
                                strokeDasharray={ringCircumference}
                                strokeDashoffset={ringOffset}
                              />
                            </svg>
                            <span className="absolute text-xs font-mono font-extrabold tabular-nums">
                              {stats.taskCompletionPct}%
                            </span>
                          </div>

                          <div className="min-w-0 space-y-0.5">
                            <p className="text-sm font-bold tabular-nums">
                              {stats.tasksCompleted} / {stats.tasksTotal} Done
                            </p>
                            <p
                              className={`text-[11px] leading-snug ${
                                darkMode ? 'text-slate-400' : 'text-slate-500'
                              }`}
                            >
                              {stats.totalInteractions.toLocaleString()} total studio interactions ·{' '}
                              {workspaces.length} {workspaces.length === 1 ? 'workspace' : 'workspaces'}
                            </p>
                          </div>
                        </div>

                        <div
                          className={`pt-2 border-t flex items-center justify-between gap-2 text-[11px] ${
                            darkMode ? 'border-white/10' : 'border-slate-200/80'
                          }`}
                        >
                          <span className={`font-mono ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                            All-Time: {formatRecapDurationCompact(stats.totalAllTimeSeconds)}
                          </span>
                          {onJumpToAnalytics ? (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onJumpToAnalytics();
                              }}
                              className="font-semibold flex items-center gap-1 cursor-pointer hover:underline"
                              style={{ color: accentText }}
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>Full Analytics</span>
                            </button>
                          ) : (
                            <span className="flex items-center gap-1 font-mono opacity-75">
                              <Calendar className="w-3 h-3" />
                              {stats.shortMonthLabel}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body
    );
  }
);

MonthlyRecapModal.displayName = 'MonthlyRecapModal';
