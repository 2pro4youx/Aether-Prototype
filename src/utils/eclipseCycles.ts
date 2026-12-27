import { useEffect, useState } from 'react';

export type EclipseCycleId =
  | 'new-moon'
  | 'waxing-crescent'
  | 'first-quarter'
  | 'waxing-gibbous'
  | 'full-moon'
  | 'penumbral-eclipse'
  | 'partial-eclipse'
  | 'total-solar-eclipse'
  | 'annular-eclipse'
  | 'blood-moon-totality'
  | 'waning-gibbous'
  | 'last-quarter'
  | 'waning-crescent';

export type MoonFestivalTheme = 'default' | 'weekend' | 'new-year' | 'lunar-new-year';

export interface EclipseCycleSpec {
  id: EclipseCycleId;
  name: string;
  description: string;
  /** Default lit portion tint */
  rimColor: string;
  /** Default disc highlight tint */
  litColor: string;
  /** Default shadowed umbra tint */
  umbraColor: string;
  /** Baseline apparent orbital scale multiplier for this cycle */
  baseScale: number;
}

export const ECLIPSE_CYCLES: readonly EclipseCycleSpec[] = [
  {
    id: 'new-moon',
    name: 'New Moon',
    description: 'Unlit lunar sphere traced by a thin horizon rim.',
    rimColor: '#94a3b8',
    litColor: '#cbd5e1',
    umbraColor: '#090d16',
    baseScale: 0.84,
  },
  {
    id: 'waxing-crescent',
    name: 'Waxing Crescent',
    description: 'Early eastern silver crescent emerging after conjunction.',
    rimColor: '#e2e8f0',
    litColor: '#f1f5f9',
    umbraColor: '#0b0f19',
    baseScale: 0.9,
  },
  {
    id: 'first-quarter',
    name: 'First Quarter',
    description: 'Balanced half-lit lunar face divided along the central terminator.',
    rimColor: '#e2e8f0',
    litColor: '#f8fafc',
    umbraColor: '#0b0f19',
    baseScale: 0.96,
  },
  {
    id: 'waxing-gibbous',
    name: 'Waxing Gibbous',
    description: 'Three-quarter luminous sphere swelling steadily toward full moon.',
    rimColor: '#f1f5f9',
    litColor: '#f8fafc',
    umbraColor: '#0d1320',
    baseScale: 1.04,
  },
  {
    id: 'full-moon',
    name: 'Full Moon',
    description: 'Fully illuminated lunar disc revealing mare topography.',
    rimColor: '#f8fafc',
    litColor: '#f1f5f9',
    umbraColor: '#cbd5e1',
    baseScale: 1.14,
  },
  {
    id: 'penumbral-eclipse',
    name: 'Penumbral Eclipse',
    description: 'Soft dusk penumbra veiling the northern lunar hemisphere.',
    rimColor: '#cbd5e1',
    litColor: '#e2e8f0',
    umbraColor: '#1e293b',
    baseScale: 1.1,
  },
  {
    id: 'partial-eclipse',
    name: 'Partial Eclipse',
    description: 'Curved dark umbral shadow encroaching across the lunar disc.',
    rimColor: '#fcd34d',
    litColor: '#fef9c3',
    umbraColor: '#0b0e16',
    baseScale: 1.06,
  },
  {
    id: 'total-solar-eclipse',
    name: 'Total Solar Eclipse',
    description: 'Lunar disc aligned over the sun with a crisp corona rim.',
    rimColor: '#fbbf24',
    litColor: '#fef3c7',
    umbraColor: '#090c14',
    baseScale: 1.02,
  },
  {
    id: 'annular-eclipse',
    name: 'Annular Eclipse',
    description: 'Centered umbra encircled by an unbroken luminous ring.',
    rimColor: '#f59e0b',
    litColor: '#fde68a',
    umbraColor: '#080b12',
    baseScale: 0.96,
  },
  {
    id: 'blood-moon-totality',
    name: 'Lunar Totality',
    description: 'Earth’s deepest umbra casting warm refracted twilight.',
    rimColor: '#f87171',
    litColor: '#fca5a5',
    umbraColor: '#3b1014',
    baseScale: 1.12,
  },
  {
    id: 'waning-gibbous',
    name: 'Waning Gibbous',
    description: 'Soft illumination receding across the western lunar highlands.',
    rimColor: '#e2e8f0',
    litColor: '#f1f5f9',
    umbraColor: '#0d1320',
    baseScale: 1.05,
  },
  {
    id: 'last-quarter',
    name: 'Last Quarter',
    description: 'Half-illuminated waning disc preparing for late crescent.',
    rimColor: '#cbd5e1',
    litColor: '#e2e8f0',
    umbraColor: '#0b0f19',
    baseScale: 0.95,
  },
  {
    id: 'waning-crescent',
    name: 'Waning Crescent',
    description: 'Quiet closing crescent lingering before conjunction.',
    rimColor: '#cbd5e1',
    litColor: '#e2e8f0',
    umbraColor: '#090d16',
    baseScale: 0.88,
  },
];

// Astronomical constants
const SYNODIC_MONTH_DAYS = 29.53058867;
const ANOMALISTIC_MONTH_DAYS = 27.55455;
// Reference New Moon epoch: 2000-01-06 18:14 UTC
const KNOWN_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
// Reference Perigee epoch: 1999-12-22 10:55 UTC
const KNOWN_PERIGEE_MS = Date.UTC(1999, 11, 22, 10, 55, 0);
const MS_PER_DAY = 86_400_000;

/**
 * Exact Gregorian dates of Chinese Lunar New Year (1st day of 1st lunar month) for 2024–2040.
 * Lunar New Year celebration spans LNY Eve (day -1) through Lantern Festival (day +14) — full 16-day event weeks.
 */
const LUNAR_NEW_YEAR_DATES: Record<number, [number, number]> = {
  2024: [2, 10],
  2025: [1, 29],
  2026: [2, 17],
  2027: [2, 6],
  2028: [1, 26],
  2029: [2, 13],
  2030: [2, 3],
  2031: [1, 23],
  2032: [2, 11],
  2033: [1, 31],
  2034: [2, 19],
  2035: [2, 8],
  2036: [1, 28],
  2037: [2, 15],
  2038: [2, 4],
  2039: [1, 24],
  2040: [2, 12],
};

function getLunarNewYearWindow(year: number): { startMs: number; endMs: number } | null {
  const tuple = LUNAR_NEW_YEAR_DATES[year];
  if (!tuple) return null;
  const [month1, day] = tuple;
  const lnyMidnight = new Date(year, month1 - 1, day, 0, 0, 0, 0).getTime();
  // LNY Eve (day before) through Lantern Festival (day +14 inclusive) = 16 days (the full event weeks)
  return {
    startMs: lnyMidnight - MS_PER_DAY,
    endMs: lnyMidnight + 15 * MS_PER_DAY - 1,
  };
}

function isLunarNewYearDynamicFallback(date: Date): boolean {
  try {
    const fmt = new Intl.DateTimeFormat('en-u-ca-chinese', {
      month: 'numeric',
      day: 'numeric',
    });
    const parts = fmt.formatToParts(date);
    const monthVal = Number(parts.find((p) => p.type === 'month')?.value);
    const dayVal = Number(parts.find((p) => p.type === 'day')?.value);
    if (monthVal === 1 && dayVal >= 1 && dayVal <= 15) {
      return true;
    }
    // Check if tomorrow is 1st of month 1 (LNY Eve)
    const tomorrow = new Date(date.getTime() + MS_PER_DAY);
    const tParts = fmt.formatToParts(tomorrow);
    const tMonth = Number(tParts.find((p) => p.type === 'month')?.value);
    const tDay = Number(tParts.find((p) => p.type === 'day')?.value);
    if (tMonth === 1 && tDay === 1) return true;
  } catch {
    // Ignore Intl calendar fallback errors
  }
  return false;
}

/**
 * Determines festival & weekend moon coloring by calendar date:
 * - Lunar New Year (Eve through Lantern Festival ~2+ event weeks): 'lunar-new-year' (red moon)
 * - New Year (Dec 31 – Jan 3): 'new-year' (yellow whole moon)
 * - Weekends (Saturday & Sunday): 'weekend' (glowing green moon)
 */
export function getMoonFestivalTheme(now: Date = new Date()): MoonFestivalTheme {
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed
  const day = now.getDate();

  // Check Lunar New Year event weeks first (both current year & next year if late Jan overlap)
  for (const checkYear of [year, year + 1]) {
    const win = getLunarNewYearWindow(checkYear);
    if (win) {
      const t = now.getTime();
      if (t >= win.startMs && t <= win.endMs) {
        return 'lunar-new-year';
      }
    }
  }
  if (!LUNAR_NEW_YEAR_DATES[year] && isLunarNewYearDynamicFallback(now)) {
    return 'lunar-new-year';
  }

  // Gregorian New Year (New Year's Eve through Jan 3)
  if ((month === 11 && day === 31) || (month === 0 && day >= 1 && day <= 3)) {
    return 'new-year';
  }

  // Weekends (Sunday = 0, Saturday = 6) -> glowing green moon
  const weekday = now.getDay();
  if (weekday === 0 || weekday === 6) {
    return 'weekend';
  }

  return 'default';
}

function getCycleById(id: EclipseCycleId): EclipseCycleSpec {
  return ECLIPSE_CYCLES.find((c) => c.id === id) || ECLIPSE_CYCLES[4];
}

/**
 * Computes the automatic astronomical moon & eclipse cycle for the current day.
 * Read-only: progresses naturally as days pass (cannot be manually overridden).
 * Size scale evolves continuously across the day and synodic/anomalistic orbit.
 */
export function getDailyEclipseMoonState(nowMs: number = Date.now()): {
  cycle: EclipseCycleSpec;
  festivalTheme: MoonFestivalTheme;
  /** Size multiplier (~0.82 to ~1.20) driven naturally by lunar phase & orbital distance as day passes */
  sizeScale: number;
  /** True pixel size recommended for Dashboard display (20px..30px) */
  dashboardMoonSizePx: number;
  /** Fraction of lunar cycle [0..1) */
  lunarPhaseFraction: number;
} {
  const now = new Date(nowMs);
  const festivalTheme = getMoonFestivalTheme(now);

  const daysSinceNew = (nowMs - KNOWN_NEW_MOON_MS) / MS_PER_DAY;
  const lunarAge = ((daysSinceNew % SYNODIC_MONTH_DAYS) + SYNODIC_MONTH_DAYS) % SYNODIC_MONTH_DAYS;
  const lunarPhaseFraction = lunarAge / SYNODIC_MONTH_DAYS;

  const daysSincePerigee = (nowMs - KNOWN_PERIGEE_MS) / MS_PER_DAY;
  const anomalisticPhase =
    (((daysSincePerigee % ANOMALISTIC_MONTH_DAYS) + ANOMALISTIC_MONTH_DAYS) %
      ANOMALISTIC_MONTH_DAYS) /
    ANOMALISTIC_MONTH_DAYS;

  // Pick cycle strictly from today's synodic lunar age (with subtle nodal eclipse windows)
  let cycleId: EclipseCycleId;
  if (lunarAge < 1.2 || lunarAge >= 28.4) {
    // Solar eclipse window on aligned node day
    cycleId = lunarAge < 0.5 ? 'total-solar-eclipse' : lunarAge < 0.9 ? 'annular-eclipse' : 'new-moon';
  } else if (lunarAge < 6.4) {
    cycleId = lunarAge < 2.2 ? 'partial-eclipse' : 'waxing-crescent';
  } else if (lunarAge < 8.4) {
    cycleId = 'first-quarter';
  } else if (lunarAge < 13.4) {
    cycleId = 'waxing-gibbous';
  } else if (lunarAge < 16.4) {
    cycleId =
      lunarAge >= 14.3 && lunarAge <= 15.1
        ? 'blood-moon-totality'
        : lunarAge >= 15.1 && lunarAge <= 15.7
        ? 'penumbral-eclipse'
        : 'full-moon';
  } else if (lunarAge < 21.2) {
    cycleId = 'waning-gibbous';
  } else if (lunarAge < 23.2) {
    cycleId = 'last-quarter';
  } else {
    cycleId = 'waning-crescent';
  }

  const baseCycle = getCycleById(cycleId);

  // Override palette colors during Lunar New Year (red), New Year (yellow whole moon), & Weekends (glowing green)
  let cycle: EclipseCycleSpec = baseCycle;
  if (festivalTheme === 'lunar-new-year') {
    cycle = {
      ...baseCycle,
      rimColor: '#ef4444',
      litColor: '#ef4444',
      umbraColor: '#7f1d1d',
    };
  } else if (festivalTheme === 'new-year') {
    cycle = {
      ...baseCycle,
      rimColor: '#facc15',
      litColor: '#fde047',
      umbraColor: '#facc15',
    };
  } else if (festivalTheme === 'weekend') {
    cycle = {
      ...baseCycle,
      rimColor: '#4ade80',
      litColor: '#4ade80',
      umbraColor: '#052e16',
    };
  }

  // Smooth continuous illumination factor (0 at New Moon -> 1 at Full Moon)
  const illuminationFactor = (1 - Math.cos(lunarPhaseFraction * Math.PI * 2)) / 2;
  // Anomalistic perigee-apogee wobble (+/- 8%)
  const orbitalDistanceFactor = 0.92 + 0.16 * ((1 + Math.cos(anomalisticPhase * Math.PI * 2)) / 2);

  // Apparent size changes continuously as the day progresses (perigee/apogee + daily illumination)
  const rawScale = (0.84 + illuminationFactor * 0.3) * orbitalDistanceFactor;
  const sizeScale = Number(Math.max(0.82, Math.min(1.22, rawScale)).toFixed(3));
  const dashboardMoonSizePx = Math.round(18 + ((sizeScale - 0.82) / 0.4) * 11);

  return {
    cycle,
    festivalTheme,
    sizeScale,
    dashboardMoonSizePx,
    lunarPhaseFraction,
  };
}

/**
 * Reactive read-only hook tracking the live astronomical moon state.
 * Updates automatically on live ticks, day rollover, connectivity changes, and focus so moon phase & size stay live.
 */
export function useEclipseCycle(): {
  cycle: EclipseCycleSpec;
  festivalTheme: MoonFestivalTheme;
  sizeScale: number;
  dashboardMoonSizePx: number;
  lunarPhaseFraction: number;
} {
  const [state, setState] = useState(() => getDailyEclipseMoonState());

  useEffect(() => {
    const sync = () => {
      const next = getDailyEclipseMoonState();
      setState((prev) =>
        prev.cycle.id === next.cycle.id &&
        prev.festivalTheme === next.festivalTheme &&
        prev.sizeScale === next.sizeScale &&
        prev.dashboardMoonSizePx === next.dashboardMoonSizePx
          ? prev
          : next
      );
    };

    sync();
    const timer = window.setInterval(sync, 20_000);

    // Schedule exact midnight rollover update so day change transitions cleanly right at 00:00
    const now = new Date();
    const nextMidnightMs =
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1).getTime() -
      now.getTime();
    const midnightTimer = window.setTimeout(sync, Math.max(1000, nextMidnightMs));

    const onVisibility = () => {
      if (document.visibilityState === 'visible') sync();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', sync);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);

    return () => {
      window.clearInterval(timer);
      window.clearTimeout(midnightTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', sync);
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);

  return state;
}
