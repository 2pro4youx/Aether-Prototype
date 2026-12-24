import { useState, useEffect, useCallback } from 'react';

const STORAGE_KEY = 'aether_low_end_mode_v1';
export const LOW_END_MODE_CHANGE_EVENT = 'aether-low-end-mode-change';
export const LOW_END_MODE_ATTR = 'data-low-end-mode';

export function syncLowEndModeDom(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  if (enabled) {
    document.documentElement.setAttribute(LOW_END_MODE_ATTR, 'true');
  } else {
    document.documentElement.removeAttribute(LOW_END_MODE_ATTR);
  }
}

export function getLowEndMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw === 'true' || raw === '1';
  } catch {
    return false;
  }
}

// Synchronize root DOM attribute immediately on module load so frame 0 renders cleanly.
syncLowEndModeDom(getLowEndMode());

export function setLowEndMode(enabled: boolean): boolean {
  const next = Boolean(enabled);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? 'true' : 'false');
    } catch {
      // ignore storage quota errors
    }
    syncLowEndModeDom(next);
    window.dispatchEvent(new CustomEvent<boolean>(LOW_END_MODE_CHANGE_EVENT, { detail: next }));
  }
  return next;
}

/**
 * React hook keeping any component live-synced with global Low-End Mode (Beta).
 */
export function useLowEndMode(): [boolean, (enabled: boolean) => void] {
  const [lowEndMode, setLowEndModeState] = useState<boolean>(() => getLowEndMode());

  useEffect(() => {
    const syncState = (val: boolean) => {
      syncLowEndModeDom(val);
      setLowEndModeState(val);
    };

    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') {
        syncState(detail);
      } else {
        syncState(getLowEndMode());
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        syncState(getLowEndMode());
      }
    };

    window.addEventListener(LOW_END_MODE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(LOW_END_MODE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateLowEndMode = useCallback((next: boolean) => {
    const applied = setLowEndMode(next);
    setLowEndModeState(applied);
  }, []);

  return [lowEndMode, updateLowEndMode];
}
