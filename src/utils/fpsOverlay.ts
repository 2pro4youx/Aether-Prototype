import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'aether_fps_overlay_enabled_v1';
export const FPS_OVERLAY_CHANGE_EVENT = 'aether-fps-overlay-change';

export function getFpsOverlayEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw === 'true' || raw === '1';
  } catch {
    return false;
  }
}

export function setFpsOverlayEnabled(enabled: boolean): boolean {
  const next = Boolean(enabled);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? 'true' : 'false');
    } catch {
      // ignore storage quota errors
    }
    window.dispatchEvent(new CustomEvent<boolean>(FPS_OVERLAY_CHANGE_EVENT, { detail: next }));
  }
  return next;
}

export function useFpsOverlayEnabled(): [boolean, (enabled: boolean) => void] {
  const [enabled, setEnabledState] = useState<boolean>(() => getFpsOverlayEnabled());

  useEffect(() => {
    const onCustomChange = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') {
        setEnabledState(detail);
      } else {
        setEnabledState(getFpsOverlayEnabled());
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setEnabledState(getFpsOverlayEnabled());
      }
    };

    window.addEventListener(FPS_OVERLAY_CHANGE_EVENT, onCustomChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(FPS_OVERLAY_CHANGE_EVENT, onCustomChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateEnabled = useCallback((next: boolean) => {
    const applied = setFpsOverlayEnabled(next);
    setEnabledState(applied);
  }, []);

  return [enabled, updateEnabled];
}
