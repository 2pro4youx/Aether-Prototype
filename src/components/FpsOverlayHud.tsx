import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useFpsOverlayEnabled } from '../utils/fpsOverlay';
import { useLowEndMode } from '../utils/lowEndMode';

interface FpsOverlayHudProps {
  darkMode?: boolean;
  accentColor?: string;
}

/**
 * Lightweight zero-rerender FPS & frame-time overlay.
 * Writes directly to DOM text nodes every ~400ms and pauses automatically when hidden.
 */
export const FpsOverlayHud: React.FC<FpsOverlayHudProps> = React.memo(
  ({ darkMode = true, accentColor = '#f59e0b' }) => {
    const [enabled] = useFpsOverlayEnabled();
    const [lowEndMode] = useLowEndMode();
    const fpsValueRef = useRef<HTMLSpanElement | null>(null);
    const frameTimeRef = useRef<HTMLSpanElement | null>(null);
    const statusDotRef = useRef<HTMLSpanElement | null>(null);

    useEffect(() => {
      if (!enabled) return;

      let rafId = 0;
      let frames = 0;
      let lastSampleAt = performance.now();
      let hidden = typeof document !== 'undefined' && document.hidden;

      const tick = (now: number) => {
        if (hidden) {
          rafId = 0;
          return;
        }
        frames += 1;
        const elapsed = now - lastSampleAt;
        if (elapsed >= 400) {
          const fps = Math.max(1, Math.round((frames * 1000) / elapsed));
          const frameMs = (elapsed / frames).toFixed(1);

          if (fpsValueRef.current) {
            fpsValueRef.current.textContent = `${fps}`;
          }
          if (frameTimeRef.current) {
            frameTimeRef.current.textContent = `${frameMs}ms`;
          }
          if (statusDotRef.current) {
            statusDotRef.current.style.backgroundColor =
              fps >= 52 ? '#34d399' : fps >= 28 ? '#fbbf24' : '#f43f5e';
          }

          frames = 0;
          lastSampleAt = now;
        }
        rafId = requestAnimationFrame(tick);
      };

      const handleVisibility = () => {
        hidden = document.hidden;
        if (!hidden && rafId === 0) {
          frames = 0;
          lastSampleAt = performance.now();
          rafId = requestAnimationFrame(tick);
        } else if (hidden && rafId !== 0) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      };

      document.addEventListener('visibilitychange', handleVisibility);
      if (!hidden) {
        rafId = requestAnimationFrame(tick);
      }

      return () => {
        if (rafId !== 0) cancelAnimationFrame(rafId);
        document.removeEventListener('visibilitychange', handleVisibility);
      };
    }, [enabled]);

    if (!enabled || typeof document === 'undefined') return null;

    return createPortal(
      <div
        aria-live="off"
        className={`fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] left-3.5 z-[460] pointer-events-none select-none flex items-center gap-2 px-2.5 py-1 rounded-xl border font-mono text-[11px] tabular-nums ${
          lowEndMode
            ? darkMode
              ? 'bg-slate-950/88 border-white/15 text-slate-100 shadow-sm'
              : 'bg-white/92 border-slate-300 text-slate-900 shadow-sm'
            : darkMode
            ? 'bg-slate-950/75 border-white/15 text-slate-100 backdrop-blur-md shadow-lg'
            : 'bg-white/84 border-slate-300/85 text-slate-900 backdrop-blur-md shadow-md'
        }`}
      >
        <span
          ref={statusDotRef}
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: '#34d399' }}
        />
        <span className="font-bold tracking-tight">
          <span ref={fpsValueRef}>60</span>{' '}
          <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>FPS</span>
        </span>
        <span className={`text-[10px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
          <span ref={frameTimeRef}>16.7ms</span>
        </span>
        <span
          className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider border"
          style={{
            backgroundColor: `${accentColor}1c`,
            borderColor: `${accentColor}45`,
            color: darkMode ? '#f8fafc' : '#0f172a',
          }}
        >
          {lowEndMode ? 'LOW-END' : 'GPU'}
        </span>
      </div>,
      document.body
    );
  }
);

FpsOverlayHud.displayName = 'FpsOverlayHud';
