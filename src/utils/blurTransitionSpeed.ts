import { useState, useEffect, useCallback } from 'react';

const STORAGE_KEY = 'aether_blur_transition_speed_v1';
export const BLUR_SPEED_CHANGE_EVENT = 'aether-blur-transition-speed-change';

export const MIN_BLUR_TRANSITION_SPEED = 0.4;
export const MAX_BLUR_TRANSITION_SPEED = 2.5;
export const DEFAULT_BLUR_TRANSITION_SPEED = 1.0;

export function clampBlurTransitionSpeed(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_BLUR_TRANSITION_SPEED;
  const clamped = Math.min(MAX_BLUR_TRANSITION_SPEED, Math.max(MIN_BLUR_TRANSITION_SPEED, raw));
  return Math.round(clamped * 20) / 20; // 0.05 increments
}

export function getBlurTransitionSpeed(): number {
  if (typeof window === 'undefined') return DEFAULT_BLUR_TRANSITION_SPEED;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_BLUR_TRANSITION_SPEED;
    const parsed = parseFloat(raw);
    return clampBlurTransitionSpeed(parsed);
  } catch {
    return DEFAULT_BLUR_TRANSITION_SPEED;
  }
}

export function setBlurTransitionSpeed(speed: number): number {
  const next = clampBlurTransitionSpeed(speed);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // ignore storage quota errors
    }
    window.dispatchEvent(new CustomEvent<number>(BLUR_SPEED_CHANGE_EVENT, { detail: next }));
  }
  return next;
}

export function formatBlurSpeedLabel(speed: number): string {
  if (speed <= 0.6) return 'Cinematic';
  if (speed < 0.9) return 'Gentle';
  if (speed <= 1.15) return 'Balanced';
  if (speed <= 1.65) return 'Brisk';
  return 'Snappy';
}

export interface BlurTransitionTimings {
  speed: number;
  /** Outgoing blur-out Framer Motion duration in seconds */
  outSec: number;
  /** Delay before committing new state during blur-out (ms) */
  outDelayMs: number;
  /** Shortened delay when already blurred out during rapid switching (ms) */
  alreadyHiddenDelayMs: number;
  /** Incoming blur-in Framer Motion duration in seconds for standard switches */
  inSec: number;
  /** Incoming blur-in duration for medium switches (e.g. Aether-Note section) */
  inSectionSec: number;
  /** Incoming blur-in duration for heavy switches (e.g. Aether-Note notebook) */
  inNotebookSec: number;
  /** Cleanup timeout after starting blur-in (ms) */
  inCleanupMs: number;
  inSectionCleanupMs: number;
  inNotebookCleanupMs: number;
  /** Eclipse hide/reappear blur-out & blur-in durations (seconds) */
  eclipseOutSec: number;
  eclipseInSec: number;
}

/**
 * Computes scaled durations for the reliable blur-out -> hold -> blur-in sequence
 * from the exact Aether-Note reference baseline (at speed = 1.0).
 * Higher speed = shorter durations (faster); lower speed = longer durations (slower).
 */
export function getBlurTransitionTimings(speed = getBlurTransitionSpeed()): BlurTransitionTimings {
  const s = clampBlurTransitionSpeed(speed);
  const outSec = Math.max(0.08, +(0.27 / s).toFixed(3));
  const inSec = Math.max(0.14, +(0.5 / s).toFixed(3));
  const inSectionSec = Math.max(0.16, +(0.56 / s).toFixed(3));
  const inNotebookSec = Math.max(0.18, +(0.6 / s).toFixed(3));

  return {
    speed: s,
    outSec,
    outDelayMs: Math.max(85, Math.round(280 / s)),
    alreadyHiddenDelayMs: Math.max(35, Math.round(90 / s)),
    inSec,
    inSectionSec,
    inNotebookSec,
    inCleanupMs: Math.round(inSec * 1000) + 45,
    inSectionCleanupMs: Math.round(inSectionSec * 1000) + 45,
    inNotebookCleanupMs: Math.round(inNotebookSec * 1000) + 45,
    eclipseOutSec: Math.max(0.09, +(0.24 / s).toFixed(3)),
    eclipseInSec: Math.max(0.14, +(0.42 / s).toFixed(3)),
  };
}

/**
 * React hook keeping any component live-synced with the global Blur Transition Speed setting.
 */
export function useBlurTransitionSpeed(): [number, (speed: number) => void] {
  const [speed, setSpeedState] = useState<number>(() => getBlurTransitionSpeed());

  useEffect(() => {
    const onSpeedChange = (e: Event) => {
      const detail = (e as CustomEvent<number>).detail;
      if (typeof detail === 'number') {
        setSpeedState(clampBlurTransitionSpeed(detail));
      } else {
        setSpeedState(getBlurTransitionSpeed());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setSpeedState(getBlurTransitionSpeed());
      }
    };
    window.addEventListener(BLUR_SPEED_CHANGE_EVENT, onSpeedChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(BLUR_SPEED_CHANGE_EVENT, onSpeedChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateSpeed = useCallback((next: number) => {
    const clamped = setBlurTransitionSpeed(next);
    setSpeedState(clamped);
  }, []);

  return [speed, updateSpeed];
}
