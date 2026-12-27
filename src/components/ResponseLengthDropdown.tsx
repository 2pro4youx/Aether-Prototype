import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { AlignLeft, Check, ChevronDown } from 'lucide-react';
import { ColorPalette } from '../types';
import { getBlurTransitionTimings } from '../utils/blurTransitionSpeed';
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
  ultraCompactMobile?: boolean;
  align?: 'left' | 'right';
  direction?: 'up' | 'down';
}

export const ResponseLengthDropdown: React.FC<ResponseLengthDropdownProps> = React.memo(({
  value,
  onChange,
  activePalette,
  darkMode,
  compact = false,
  ultraCompactMobile = false,
  align = 'left',
  direction = 'up',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    openUp: boolean;
  } | null>(null);

  const activeOpt =
    RESPONSE_LENGTH_OPTIONS.find((opt) => opt.id === value) || RESPONSE_LENGTH_OPTIONS[1];

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuW = 236;
    const menuH = 228;
    const margin = 10;

    let left = align === 'right' ? rect.right - menuW : rect.left;
    left = Math.max(margin, Math.min(window.innerWidth - menuW - margin, left));

    const spaceAbove = rect.top - margin;
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    let openUp = direction === 'up';
    if (openUp && spaceAbove < menuH && spaceBelow > spaceAbove) {
      openUp = false;
    } else if (!openUp && spaceBelow < menuH && spaceAbove > spaceBelow) {
      openUp = true;
    }

    if (openUp) {
      setMenuPos({
        bottom: Math.max(margin, window.innerHeight - rect.top + 8),
        left,
        openUp: true,
      });
    } else {
      setMenuPos({
        top: Math.max(margin, Math.min(window.innerHeight - margin - 120, rect.bottom + 8)),
        left,
        openUp: false,
      });
    }
  }, [align, direction]);

  useEffect(() => {
    if (!isOpen) return;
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
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
      }
    };

    window.addEventListener('resize', updatePosition, { passive: true });
    window.addEventListener('scroll', updatePosition, { passive: true, capture: true });
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc, true);
    };
  }, [isOpen, updatePosition]);

  const blurTimings = isOpen ? getBlurTransitionTimings() : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (!isOpen) updatePosition();
          setIsOpen((prev) => !prev);
        }}
        className={`inline-flex items-center gap-1 rounded-lg border transition select-none cursor-pointer shrink-0 ${
          compact
            ? ultraCompactMobile
              ? 'px-1.5 py-0.5 text-[10px] max-md:h-5 max-md:px-1.5 max-md:py-0 max-md:gap-0.5 max-md:text-[8.5px] max-md:leading-none font-semibold'
              : 'px-1.5 py-0.5 text-[10px] font-semibold'
            : ultraCompactMobile
            ? 'h-9 md:h-auto max-md:h-5 max-md:px-1.5 max-md:py-0 max-md:gap-0.5 max-md:text-[8.5px] max-md:leading-none px-2.5 py-1.5 md:py-1 text-[11px] md:text-[10px] font-semibold rounded-xl md:rounded-lg'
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
          className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} ${ultraCompactMobile ? 'max-md:w-2 max-md:h-2' : ''} shrink-0`}
          style={{ color: activePalette.primary }}
        />
        <span className="truncate">{activeOpt.shortLabel}</span>
        <ChevronDown
          className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} ${ultraCompactMobile ? 'max-md:w-2 max-md:h-2' : ''} opacity-70 transition-transform duration-200 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && menuPos && (
              <motion.div
                ref={menuRef}
                data-lenis-prevent
                onClick={(e) => e.stopPropagation()}
                initial={{
                  opacity: 0,
                  filter: 'blur(12px)',
                  scale: 0.94,
                  y: menuPos.openUp ? 8 : -8,
                }}
                animate={{ opacity: 1, filter: 'blur(0px)', scale: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  filter: 'blur(10px)',
                  scale: 0.95,
                  y: menuPos.openUp ? 6 : -6,
                }}
                transition={{
                  duration: Math.max(0.14, (blurTimings?.eclipseInSec ?? 0.36) * 0.68),
                  ease: [0.16, 1, 0.3, 1],
                }}
                style={{
                  position: 'fixed',
                  top: menuPos.top !== undefined ? `${menuPos.top}px` : undefined,
                  bottom: menuPos.bottom !== undefined ? `${menuPos.bottom}px` : undefined,
                  left: `${menuPos.left}px`,
                  width: '236px',
                  transformOrigin: `${menuPos.openUp ? 'bottom' : 'top'} ${align}`,
                  zIndex: 9999,
                  borderColor: `${activePalette.primary}45`,
                  boxShadow: darkMode
                    ? `0 24px 56px -14px rgba(0, 0, 0, 0.85), 0 0 26px -8px ${activePalette.primary}34, inset 0 1px 0 rgba(255, 255, 255, 0.16)`
                    : `0 22px 48px -14px rgba(15, 23, 42, 0.22), 0 0 24px -8px ${activePalette.primary}25, inset 0 1px 0 rgba(255, 255, 255, 0.95)`,
                }}
                className={`rounded-2xl p-2 border backdrop-blur-2xl overflow-hidden select-none ${
                  darkMode
                    ? 'bg-[#0b101d]/88 text-slate-100'
                    : 'bg-white/90 text-slate-900'
                }`}
              >
                {/* Liquid Glass Specular Rim & Ambient Sheen */}
                <div
                  className="pointer-events-none absolute inset-x-5 top-0 h-px opacity-80"
                  style={{
                    background: `linear-gradient(90deg, transparent, rgba(255,255,255,0.45), ${activePalette.primary}66, transparent)`,
                  }}
                />
                <div
                  className="pointer-events-none absolute -top-10 -right-10 w-24 h-24 rounded-full blur-2xl opacity-25"
                  style={{ background: activePalette.primary }}
                />

                <div
                  className={`relative px-2.5 pt-1 pb-2 mb-1.5 border-b flex items-center justify-between gap-2 ${
                    darkMode ? 'border-white/10' : 'border-slate-200/80'
                  }`}
                >
                  <span
                    className={`flex items-center gap-1.5 text-[9.5px] font-mono uppercase tracking-[0.12em] font-bold ${
                      darkMode ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    <AlignLeft className="w-3 h-3 shrink-0" style={{ color: activePalette.primary }} />
                    <span>Response Length</span>
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded-md font-mono text-[8.5px] font-bold border"
                    style={{
                      backgroundColor: `${activePalette.primary}1c`,
                      borderColor: `${activePalette.primary}45`,
                      color: activePalette.primary,
                    }}
                  >
                    {activeOpt.shortLabel}
                  </span>
                </div>

                <div className="relative space-y-1">
                  {RESPONSE_LENGTH_OPTIONS.map((opt) => {
                    const isSelected = opt.id === value;
                    return (
                      <motion.button
                        key={opt.id}
                        type="button"
                        whileHover={{ x: 2 }}
                        whileTap={{ scale: 0.985 }}
                        onClick={() => {
                          onChange(opt.id);
                          setIsOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer border ${
                          isSelected
                            ? darkMode
                              ? 'text-white'
                              : 'text-slate-950'
                            : darkMode
                            ? 'border-transparent hover:bg-white/[0.07] text-slate-200'
                            : 'border-transparent hover:bg-slate-900/[0.05] text-slate-800'
                        }`}
                        style={
                          isSelected
                            ? {
                                backgroundColor: `${activePalette.primary}20`,
                                borderColor: `${activePalette.primary}55`,
                                boxShadow: darkMode
                                  ? `inset 0 1px 0 rgba(255,255,255,0.12), 0 0 14px -4px ${activePalette.primary}34`
                                  : `inset 0 1px 0 rgba(255,255,255,0.85)`,
                              }
                            : undefined
                        }
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold leading-tight flex items-center gap-1.5">
                            <span>{opt.label}</span>
                            {opt.id === 'concise' && (
                              <span
                                className={`text-[8.5px] font-mono px-1.5 py-0.5 rounded-md border ${
                                  darkMode
                                    ? 'bg-white/[0.06] border-white/12 text-slate-300'
                                    : 'bg-slate-200/70 border-slate-300/80 text-slate-600'
                                }`}
                              >
                                Default
                              </span>
                            )}
                          </p>
                          <p
                            className={`text-[9.5px] truncate mt-0.5 ${
                              darkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            {opt.subtitle}
                          </p>
                        </div>
                        {isSelected && (
                          <Check
                            className="w-3.5 h-3.5 shrink-0 stroke-[2.6]"
                            style={{ color: activePalette.primary }}
                          />
                        )}
                      </motion.button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
});
