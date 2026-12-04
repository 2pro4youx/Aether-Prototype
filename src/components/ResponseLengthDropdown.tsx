import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlignLeft, Check, ChevronDown } from 'lucide-react';
import { ColorPalette } from '../types';
import {
  AiResponseLength,
  RESPONSE_LENGTH_OPTIONS,
  getStoredResponseLength,
  setStoredResponseLength,
  AI_RESPONSE_LENGTH_EVENT,
} from '../utils/geminiClient';

export function useAiResponseLength(): [AiResponseLength, (next: AiResponseLength) => void] {
  const [length, setLength] = useState<AiResponseLength>(() => getStoredResponseLength());

  useEffect(() => {
    const handleSync = (ev: Event) => {
      const detail = (ev as CustomEvent<AiResponseLength>).detail;
      if (detail) setLength(detail);
      else setLength(getStoredResponseLength());
    };
    window.addEventListener(AI_RESPONSE_LENGTH_EVENT, handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener(AI_RESPONSE_LENGTH_EVENT, handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const updateLength = (next: AiResponseLength) => {
    setLength(next);
    setStoredResponseLength(next);
  };

  return [length, updateLength];
}

interface ResponseLengthDropdownProps {
  value: AiResponseLength;
  onChange: (next: AiResponseLength) => void;
  activePalette: ColorPalette;
  darkMode: boolean;
  compact?: boolean;
  align?: 'left' | 'right';
  direction?: 'up' | 'down';
}

export const ResponseLengthDropdown: React.FC<ResponseLengthDropdownProps> = React.memo(({
  value,
  onChange,
  activePalette,
  darkMode,
  compact = false,
  align = 'left',
  direction = 'up',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);

  const activeOpt =
    RESPONSE_LENGTH_OPTIONS.find((opt) => opt.id === value) || RESPONSE_LENGTH_OPTIONS[1];

  useEffect(() => {
    if (!isOpen) return;

    const updatePosition = () => {
      const btn = triggerRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const menuW = 224;
      const menuH = 216;

      let left = align === 'right' ? rect.right - menuW : rect.left;
      left = Math.max(10, Math.min(window.innerWidth - menuW - 10, left));

      let top =
        direction === 'up'
          ? rect.top - menuH - 8
          : rect.bottom + 8;

      if (top < 10) {
        top = rect.bottom + 8;
      } else if (top + menuH > window.innerHeight - 10) {
        top = Math.max(10, rect.top - menuH - 8);
      }

      setMenuPos({ top, left });
    };

    updatePosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    window.addEventListener('resize', updatePosition, { passive: true });
    window.addEventListener('scroll', updatePosition, { passive: true, capture: true });
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen, align, direction]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        className={`inline-flex items-center gap-1 rounded-lg border transition select-none cursor-pointer shrink-0 ${
          compact
            ? 'px-1.5 py-0.5 text-[10px] font-semibold'
            : 'h-9 md:h-auto px-2.5 py-1.5 md:py-1 text-[11px] md:text-[10px] font-semibold rounded-xl md:rounded-lg'
        } ${
          darkMode
            ? 'bg-white/[0.06] border-white/14 text-slate-200 hover:bg-white/12 hover:text-white'
            : 'bg-white/85 border-slate-300/90 text-slate-700 hover:bg-slate-100 hover:text-slate-950'
        }`}
        style={
          isOpen
            ? {
                borderColor: `${activePalette.primary}85`,
                backgroundColor: `${activePalette.primary}18`,
                color: darkMode ? '#ffffff' : activePalette.primary,
              }
            : undefined
        }
        title={`AI Response Length: ${activeOpt.label} — ${activeOpt.subtitle}`}
        aria-label={`AI response length: ${activeOpt.label}`}
        aria-expanded={isOpen}
      >
        <AlignLeft
          className={compact ? 'w-2.5 h-2.5 shrink-0' : 'w-3 h-3 shrink-0'}
          style={{ color: activePalette.primary }}
        />
        <span className="truncate">{activeOpt.shortLabel}</span>
        <ChevronDown
          className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} opacity-70 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: `${menuPos.top}px`,
              left: `${menuPos.left}px`,
              width: '224px',
              zIndex: 9999,
            }}
            className={`rounded-2xl p-1.5 border shadow-2xl backdrop-blur-2xl ${
              darkMode
                ? 'bg-slate-950/94 border-white/16 text-slate-100 shadow-black/70'
                : 'bg-white/96 border-slate-200 text-slate-900 shadow-slate-400/30'
            }`}
          >
            <div className="px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider opacity-60 flex items-center justify-between">
              <span>Response Length</span>
              <span className="font-mono text-[8.5px]" style={{ color: activePalette.primary }}>
                {activeOpt.shortLabel}
              </span>
            </div>
            <div className="space-y-0.5 mt-0.5">
              {RESPONSE_LENGTH_OPTIONS.map((opt) => {
                const isSelected = opt.id === value;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onChange(opt.id);
                      setIsOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-left transition cursor-pointer ${
                      isSelected
                        ? darkMode
                          ? 'bg-white/12 text-white'
                          : 'bg-slate-900/6 text-slate-950'
                        : darkMode
                        ? 'hover:bg-white/[0.07] text-slate-200'
                        : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    style={
                      isSelected
                        ? {
                            borderLeft: `2px solid ${activePalette.primary}`,
                          }
                        : undefined
                    }
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold leading-tight flex items-center gap-1.5">
                        <span>{opt.label}</span>
                        {opt.id === 'concise' && (
                          <span className="text-[8.5px] font-mono px-1 py-0.2 rounded bg-white/10 opacity-75">
                            Default
                          </span>
                        )}
                      </p>
                      <p className="text-[9.5px] opacity-65 truncate mt-0.5">{opt.subtitle}</p>
                    </div>
                    {isSelected && (
                      <Check
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: activePalette.primary }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
});
