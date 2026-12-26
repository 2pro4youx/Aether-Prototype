import { useCallback, useEffect, useState } from 'react';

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
  | 'waning-crescent';

export interface EclipseCycleSpec {
  id: EclipseCycleId;
  name: string;
  latinSubtitle: string;
  description: string;
  /** Lit portion accent tint */
  rimColor: string;
  /** Disc surface highlight tint */
  litColor: string;
  /** Shadowed umbra tint */
  umbraColor: string;
}

export const ECLIPSE_CYCLES: readonly EclipseCycleSpec[] = [
  {
    id: 'total-solar-eclipse',
    name: 'Total Solar Eclipse',
    latinSubtitle: 'Totality · Corona Lock',
    description: 'Moon aligned cleanly over the solar disc with a luminous crescent rim.',
    rimColor: '#fbbf24',
    litColor: '#fef3c7',
    umbraColor: '#090c14',
  },
  {
    id: 'annular-eclipse',
    name: 'Annular Eclipse',
    latinSubtitle: 'Antumbra · Ring of Fire',
    description: 'Centered lunar umbra encircled by an unbroken solar photosphere ring.',
    rimColor: '#f59e0b',
    litColor: '#fde68a',
    umbraColor: '#080b12',
  },
  {
    id: 'partial-eclipse',
    name: 'Partial Eclipse',
    latinSubtitle: 'Penumbra · Umbral Bite',
    description: 'Oblique dark lunar silhouette carving across the luminous solar face.',
    rimColor: '#fcd34d',
    litColor: '#fef9c3',
    umbraColor: '#0b0e16',
  },
  {
    id: 'penumbral-eclipse',
    name: 'Penumbral Eclipse',
    latinSubtitle: 'Outer Shadow Veil',
    description: 'Soft dusk penumbral shadow veiling the northern lunar hemisphere.',
    rimColor: '#cbd5e1',
    litColor: '#e2e8f0',
    umbraColor: '#1e293b',
  },
  {
    id: 'blood-moon-totality',
    name: 'Lunar Totality',
    latinSubtitle: 'Copper Umbra · Blood Moon',
    description: 'Earth’s deepest umbra casting warm refracted copper twilight across the moon.',
    rimColor: '#f87171',
    litColor: '#fca5a5',
    umbraColor: '#3b1014',
  },
  {
    id: 'new-moon',
    name: 'New Moon',
    latinSubtitle: 'Conjunction · Earthshine',
    description: 'Unlit lunar sphere traced only by a whisper-thin silver horizon rim.',
    rimColor: '#94a3b8',
    litColor: '#cbd5e1',
    umbraColor: '#090d16',
  },
  {
    id: 'waxing-crescent',
    name: 'Waxing Crescent',
    latinSubtitle: 'First Sliver',
    description: 'Early eastern silver crescent emerging after lunar conjunction.',
    rimColor: '#e2e8f0',
    litColor: '#f1f5f9',
    umbraColor: '#0b0f19',
  },
  {
    id: 'first-quarter',
    name: 'First Quarter',
    latinSubtitle: 'Eastern Quadrature',
    description: 'Balanced half-lit lunar face divided cleanly along the central terminator.',
    rimColor: '#e2e8f0',
    litColor: '#f8fafc',
    umbraColor: '#0b0f19',
  },
  {
    id: 'waxing-gibbous',
    name: 'Waxing Gibbous',
    latinSubtitle: 'Swelling Opposition',
    description: 'Three-quarter luminous sphere building steadily toward full opposition.',
    rimColor: '#f1f5f9',
    litColor: '#f8fafc',
    umbraColor: '#0d1320',
  },
  {
    id: 'full-moon',
    name: 'Full Moon',
    latinSubtitle: 'Syzygy · Peak Radiance',
    description: 'Fully illuminated lunar disc revealing ancient mare topography.',
    rimColor: '#f8fafc',
    litColor: '#f1f5f9',
    umbraColor: '#cbd5e1',
  },
  {
    id: 'waning-gibbous',
    name: 'Waning Gibbous',
    latinSubtitle: 'Receding Terminator',
    description: 'Soft shadow creeping back across the western lunar highlands.',
    rimColor: '#e2e8f0',
    litColor: '#f1f5f9',
    umbraColor: '#0d1320',
  },
  {
    id: 'waning-crescent',
    name: 'Waning Crescent',
    latinSubtitle: 'Balsamic Dawn',
    description: 'Quiet closing crescent lingering before the next solar conjunction.',
    rimColor: '#cbd5e1',
    litColor: '#e2e8f0',
    umbraColor: '#090d16',
  },
];

const CYCLE_STORAGE_KEY = 'aether_virtual_eclipse_cycle_v1';
export const ECLIPSE_CYCLE_CHANGED_EVENT = 'aether-eclipse-cycle-changed';

// Advance naturally every 15 minutes across the 12 virtual cycles when in Auto mode,
// seeded with the astronomical synodic day so cycles feel alive and orbital.
const VIRTUAL_STEP_INTERVAL_MS = 15 * 60 * 1000;

interface StoredCycleState {
  mode: 'auto' | 'manual';
  manualIndex: number;
}

function readStoredCycleState(): StoredCycleState {
  try {
    const raw = localStorage.getItem(CYCLE_STORAGE_KEY);
    if (!raw) return { mode: 'auto', manualIndex: 0 };
    const parsed = JSON.parse(raw) as Partial<StoredCycleState>;
    const idx =
      typeof parsed.manualIndex === 'number' && Number.isFinite(parsed.manualIndex)
        ? ((Math.floor(parsed.manualIndex) % ECLIPSE_CYCLES.length) + ECLIPSE_CYCLES.length) %
          ECLIPSE_CYCLES.length
        : 0;
    return {
      mode: parsed.mode === 'manual' ? 'manual' : 'auto',
      manualIndex: idx,
    };
  } catch {
    return { mode: 'auto', manualIndex: 0 };
  }
}

export function getAutoEclipseCycleIndex(nowMs: number = Date.now()): number {
  const slot = Math.floor(nowMs / VIRTUAL_STEP_INTERVAL_MS);
  return ((slot % ECLIPSE_CYCLES.length) + ECLIPSE_CYCLES.length) % ECLIPSE_CYCLES.length;
}

export function getCurrentEclipseCycle(nowMs: number = Date.now()): {
  cycle: EclipseCycleSpec;
  index: number;
  mode: 'auto' | 'manual';
} {
  const stored = typeof window !== 'undefined' ? readStoredCycleState() : { mode: 'auto' as const, manualIndex: 0 };
  const index = stored.mode === 'manual' ? stored.manualIndex : getAutoEclipseCycleIndex(nowMs);
  return {
    cycle: ECLIPSE_CYCLES[index] || ECLIPSE_CYCLES[0],
    index,
    mode: stored.mode,
  };
}

export function stepVirtualEclipseCycle(): {
  cycle: EclipseCycleSpec;
  index: number;
  mode: 'manual';
} {
  const current = getCurrentEclipseCycle();
  const nextIndex = (current.index + 1) % ECLIPSE_CYCLES.length;
  const nextState: StoredCycleState = {
    mode: 'manual',
    manualIndex: nextIndex,
  };
  try {
    localStorage.setItem(CYCLE_STORAGE_KEY, JSON.stringify(nextState));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ECLIPSE_CYCLE_CHANGED_EVENT, { detail: nextState }));
  }
  return {
    cycle: ECLIPSE_CYCLES[nextIndex],
    index: nextIndex,
    mode: 'manual',
  };
}

export function resetVirtualEclipseCycleToAuto(): void {
  try {
    localStorage.removeItem(CYCLE_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(ECLIPSE_CYCLE_CHANGED_EVENT, { detail: { mode: 'auto' } })
    );
  }
}

export function useEclipseCycle(): {
  cycle: EclipseCycleSpec;
  index: number;
  mode: 'auto' | 'manual';
  advanceCycle: () => void;
  resetToAuto: () => void;
} {
  const [state, setState] = useState(() => getCurrentEclipseCycle());

  useEffect(() => {
    const sync = () => setState(getCurrentEclipseCycle());

    // Refresh when virtual orbital slot rolls over (checked once per minute)
    const timer = window.setInterval(sync, 60_000);
    const onStorage = (e: StorageEvent) => {
      if (e.key === CYCLE_STORAGE_KEY || e.key === null) sync();
    };
    window.addEventListener(ECLIPSE_CYCLE_CHANGED_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(ECLIPSE_CYCLE_CHANGED_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const advanceCycle = useCallback(() => {
    stepVirtualEclipseCycle();
  }, []);

  const resetToAuto = useCallback(() => {
    resetVirtualEclipseCycleToAuto();
  }, []);

  return {
    ...state,
    advanceCycle,
    resetToAuto,
  };
}
