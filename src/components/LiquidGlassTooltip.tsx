import React, { useState, useRef, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { hexToRgba } from '../utils/onenoteRichText';
import { useLowEndMode } from '../utils/lowEndMode';

export interface LiquidGlassTooltipProps {
  title: string;
  indexLabel?: string;
  meta?: string;
  darkMode: boolean;
  accentColor: string;
  isActive?: boolean;
  side?: 'right' | 'left' | 'bottom';
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Portal-rendered frosted liquid-glass tooltip box for minimized sidebar bubbles, header indicators & rail actions.
 * Renders directly in document.body with viewport clamping so overflow/contain
 * never clips the tooltip, ensuring consistent visual continuity across all workspaces.
 */
export const LiquidGlassTooltip: React.FC<LiquidGlassTooltipProps> = ({
  title,
  indexLabel,
  meta,
  darkMode,
  accentColor,
  isActive = false,
  side = 'right',
  disabled = false,
  children,
  className = 'relative inline-flex items-center justify-center shrink-0',
}) => {
  const triggerRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; x: number } | null>(null);
  const [lowEndMode] = useLowEndMode();

  const show = useCallback(() => {
    if (disabled) return;
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (side === 'bottom') {
      const top = Math.min(window.innerHeight - 52, rect.bottom + 10);
      const x = Math.max(84, Math.min(window.innerWidth - 84, rect.left + rect.width / 2));
      setPos({ top, x });
      return;
    }
    const clampedTop = Math.max(24, Math.min(window.innerHeight - 24, rect.top + rect.height / 2));
    const x = side === 'right' ? rect.right + 12 : rect.left - 12;
    setPos({ top: clampedTop, x });
  }, [disabled, side]);

  const hide = useCallback(() => {
    setPos(null);
  }, []);

  useEffect(() => {
    if (disabled && pos) {
      setPos(null);
    }
  }, [disabled, pos]);

  useEffect(() => {
    if (!pos) return;
    const handleDismiss = () => setPos(null);
    window.addEventListener('scroll', handleDismiss, { passive: true, capture: true });
    window.addEventListener('resize', handleDismiss, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleDismiss, true);
      window.removeEventListener('resize', handleDismiss);
    };
  }, [pos]);

  const displayTitle = title?.trim() || 'Untitled';
  const accentBorder = isActive ? hexToRgba(accentColor, darkMode ? 0.48 : 0.45) : undefined;

  return (
    <div
      ref={triggerRef}
      className={className}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onPointerDown={hide}
      onClick={hide}
    >
      {children}

      {pos &&
        !disabled &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            className={`fixed z-[420] pointer-events-none select-none rounded-xl border px-3 py-2 text-xs whitespace-nowrap ${
              side === 'right'
                ? 'onenote-bubble-tooltip-in'
                : side === 'bottom'
                ? 'onenote-bubble-tooltip-in-bottom'
                : 'onenote-bubble-tooltip-in-left'
            } ${
              darkMode
                ? 'bg-slate-950/90 border-white/15 text-slate-100 shadow-[0_14px_34px_rgba(0,0,0,0.62)]'
                : 'bg-white/94 border-slate-300/85 text-slate-900 shadow-[0_12px_28px_rgba(15,23,42,0.16)]'
            }`}
            style={{
              top: `${pos.top}px`,
              ...(side === 'right'
                ? { left: `${pos.x}px` }
                : side === 'bottom'
                ? { left: `${pos.x}px` }
                : { right: `${Math.max(12, window.innerWidth - pos.x)}px` }),
              ...(lowEndMode
                ? {}
                : {
                    backdropFilter: 'blur(20px) saturate(165%)',
                    WebkitBackdropFilter: 'blur(20px) saturate(165%)',
                  }),
              borderColor: accentBorder,
              boxShadow: isActive
                ? darkMode
                  ? `0 14px 34px rgba(0, 0, 0, 0.62), 0 0 18px ${hexToRgba(accentColor, 0.2)}, inset 0 1px 0 rgba(255, 255, 255, 0.1)`
                  : `0 12px 28px rgba(15, 23, 42, 0.14), 0 0 16px ${hexToRgba(accentColor, 0.16)}, inset 0 1px 0 rgba(255, 255, 255, 0.85)`
                : darkMode
                ? '0 14px 34px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.08)'
                : '0 12px 28px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
            }}
          >
            {/* Subtle directional glass caret */}
            <span
              aria-hidden="true"
              className={`absolute w-2.5 h-2.5 rotate-45 ${
                side === 'right'
                  ? 'top-1/2 -translate-y-1/2 -left-[5px] border-l border-b'
                  : side === 'bottom'
                  ? 'left-1/2 -translate-x-1/2 -top-[5px] border-l border-t'
                  : 'top-1/2 -translate-y-1/2 -right-[5px] border-r border-t'
              } ${
                darkMode ? 'bg-slate-950/90 border-white/15' : 'bg-white/94 border-slate-300/85'
              }`}
              style={accentBorder ? { borderColor: accentBorder } : undefined}
            />
            <div className="relative flex items-center gap-2">
              {indexLabel && (
                <span
                  className="font-mono tabular-nums text-[11px] font-bold shrink-0"
                  style={{ color: isActive ? accentColor : darkMode ? '#94a3b8' : '#64748b' }}
                >
                  {indexLabel}
                </span>
              )}
              <span className="max-w-[230px] truncate font-semibold tracking-tight">
                {displayTitle}
              </span>
              {meta && (
                <>
                  <span
                    aria-hidden="true"
                    className={darkMode ? 'text-slate-600' : 'text-slate-300'}
                  >
                    ·
                  </span>
                  <span
                    className={`text-[11px] tabular-nums shrink-0 ${
                      darkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {meta}
                  </span>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
