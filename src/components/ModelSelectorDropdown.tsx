import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Bot, ChevronDown, Check } from 'lucide-react';
import { AVAILABLE_GEMINI_MODELS, GeminiModelInfo } from '../utils/geminiClient';
import { getBlurTransitionTimings } from '../utils/blurTransitionSpeed';
import { ColorPalette } from '../types';

interface ModelSelectorDropdownProps {
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  activePalette: ColorPalette;
  darkMode: boolean;
  models?: GeminiModelInfo[];
  align?: 'left' | 'right';
  compact?: boolean;
  triggerClassName?: string;
  title?: string;
  headerLabel?: string;
}

export const ModelSelectorDropdown: React.FC<ModelSelectorDropdownProps> = ({
  selectedModel,
  onSelectModel,
  activePalette,
  darkMode,
  models = AVAILABLE_GEMINI_MODELS,
  align = 'right',
  compact = false,
  triggerClassName,
  title = 'Select Google Gemini Model',
  headerLabel = 'Select Model',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    openUp: boolean;
  } | null>(null);

  const activeModelObj = models.find((m) => m.id === selectedModel) || models[0];

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = compact ? 260 : 296;
    const estimatedHeight = Math.min(350, models.length * 56 + 58);
    const margin = 12;

    let left = align === 'right' ? rect.right - menuWidth : rect.left;
    left = Math.max(margin, Math.min(left, window.innerWidth - menuWidth - margin));

    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

    if (openUp) {
      setMenuPos({
        bottom: Math.max(margin, window.innerHeight - rect.top + 8),
        left,
        width: menuWidth,
        openUp: true,
      });
    } else {
      setMenuPos({
        top: Math.max(margin, Math.min(window.innerHeight - margin - 120, rect.bottom + 8)),
        left,
        width: menuWidth,
        openUp: false,
      });
    }
  }, [align, compact, models.length]);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();
    const onResizeOrScroll = () => updatePosition();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    window.addEventListener('resize', onResizeOrScroll, { passive: true });
    window.addEventListener('scroll', onResizeOrScroll, true);
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [isOpen, updatePosition]);

  const toggleOpen = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isOpen) {
      updatePosition();
    }
    setIsOpen((prev) => !prev);
  };

  const blurTimings = isOpen ? getBlurTransitionTimings() : null;

  return (
    <>
      {compact ? (
        <button
          ref={triggerRef}
          type="button"
          onClick={toggleOpen}
          className={
            triggerClassName ||
            'font-semibold shrink-0 flex items-center gap-1 hover:underline cursor-pointer'
          }
          style={{
            color: activePalette.primary,
            borderColor: isOpen ? `${activePalette.primary}75` : undefined,
          }}
          title={title}
          aria-expanded={isOpen}
        >
          <span className="truncate min-w-0 flex-1 text-left">{activeModelObj.name}</span>
          <ChevronDown
            className={`w-2.5 h-2.5 shrink-0 opacity-70 transition-transform duration-200 ${
              isOpen ? 'rotate-180' : 'rotate-0'
            }`}
          />
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          onClick={toggleOpen}
          className={
            triggerClassName ||
            `px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition select-none liquid-glass-tile cursor-pointer ${
              darkMode
                ? 'bg-slate-900/90 border-white/15 text-slate-200 hover:text-white hover:bg-slate-800'
                : 'bg-white/95 border-slate-300 text-slate-800 hover:text-slate-950 hover:bg-white shadow-xs'
            }`
          }
          style={{
            borderColor: isOpen ? `${activePalette.primary}80` : undefined,
          }}
          title={title}
          aria-expanded={isOpen}
        >
          <Bot className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
          <span className="font-semibold truncate">{activeModelObj.name}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 opacity-60 ${
              isOpen ? 'rotate-180' : 'rotate-0'
            }`}
          />
        </button>
      )}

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
                  width: `${menuPos.width}px`,
                  transformOrigin: `${menuPos.openUp ? 'bottom' : 'top'} ${align}`,
                  zIndex: 9999,
                  borderColor: `${activePalette.primary}45`,
                  boxShadow: darkMode
                    ? `0 24px 56px -14px rgba(0, 0, 0, 0.85), 0 0 28px -8px ${activePalette.primary}35, inset 0 1px 0 rgba(255, 255, 255, 0.16)`
                    : `0 22px 48px -14px rgba(15, 23, 42, 0.22), 0 0 24px -8px ${activePalette.primary}26, inset 0 1px 0 rgba(255, 255, 255, 0.95)`,
                }}
                className={`max-w-[calc(100vw-1.5rem)] rounded-2xl border p-2 backdrop-blur-2xl overflow-hidden select-none ${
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
                  className="pointer-events-none absolute -top-10 -right-10 w-28 h-28 rounded-full blur-2xl opacity-25"
                  style={{ background: activePalette.primary }}
                />

                <div
                  className={`relative px-2.5 pt-1 pb-2 mb-1.5 text-[10px] font-mono uppercase tracking-[0.12em] border-b flex items-center justify-between gap-2 ${
                    darkMode ? 'text-slate-300 border-white/10' : 'text-slate-600 border-slate-200/80'
                  }`}
                >
                  <span className="flex items-center gap-1.5 font-bold">
                    <Bot className="w-3 h-3 shrink-0" style={{ color: activePalette.primary }} />
                    <span>{headerLabel}</span>
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded-md text-[8.5px] font-bold border"
                    style={{
                      backgroundColor: `${activePalette.primary}1c`,
                      borderColor: `${activePalette.primary}45`,
                      color: activePalette.primary,
                    }}
                  >
                    {models.length} Active
                  </span>
                </div>

                <div className="relative max-h-72 overflow-y-auto space-y-1 custom-scrollbar pr-0.5">
                  {models.map((m) => {
                    const isSelected = selectedModel === m.id;
                    return (
                      <motion.button
                        key={m.id}
                        type="button"
                        whileHover={{ x: 2 }}
                        whileTap={{ scale: 0.985 }}
                        onClick={() => {
                          onSelectModel(m.id);
                          setIsOpen(false);
                        }}
                        className={`w-full text-left p-2.5 rounded-xl text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors select-none border ${
                          isSelected
                            ? darkMode
                              ? 'text-white font-semibold'
                              : 'text-slate-950 font-semibold'
                            : darkMode
                            ? 'border-transparent text-slate-300 hover:bg-white/[0.07] hover:text-white'
                            : 'border-transparent text-slate-700 hover:bg-slate-900/[0.05] hover:text-slate-950'
                        }`}
                        style={
                          isSelected
                            ? {
                                backgroundColor: `${activePalette.primary}20`,
                                borderColor: `${activePalette.primary}55`,
                                boxShadow: darkMode
                                  ? `inset 0 1px 0 rgba(255,255,255,0.12), 0 0 14px -4px ${activePalette.primary}38`
                                  : `inset 0 1px 0 rgba(255,255,255,0.85)`,
                              }
                            : undefined
                        }
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 transition-transform"
                            style={{
                              backgroundColor: isSelected
                                ? activePalette.primary
                                : darkMode
                                ? 'rgba(255,255,255,0.22)'
                                : 'rgba(15,23,42,0.2)',
                              boxShadow: isSelected ? `0 0 10px ${activePalette.primary}` : undefined,
                            }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <p className="font-semibold truncate">{m.name}</p>
                              {m.limitTier && (
                                <span
                                  className={`shrink-0 px-1.5 py-0.5 rounded-md text-[9px] font-mono font-semibold border ${
                                    darkMode
                                      ? 'bg-white/[0.06] border-white/12 text-slate-300'
                                      : 'bg-slate-200/75 border-slate-300/80 text-slate-700'
                                  }`}
                                >
                                  {m.limitTier}
                                </span>
                              )}
                            </div>
                            <p
                              className={`text-[10px] font-mono truncate mt-0.5 ${
                                darkMode ? 'text-slate-400' : 'text-slate-500'
                              }`}
                            >
                              {m.tag || m.badge}
                            </p>
                          </div>
                        </div>
                        {isSelected && (
                          <Check
                            className="w-4 h-4 shrink-0 stroke-[2.5]"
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
};
