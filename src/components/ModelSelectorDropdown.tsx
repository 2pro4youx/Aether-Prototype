import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Bot, ChevronDown, Check } from 'lucide-react';
import { AVAILABLE_GEMINI_MODELS, GeminiModelInfo } from '../utils/geminiClient';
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
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  } | null>(null);

  const activeModelObj = models.find((m) => m.id === selectedModel) || models[0];

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = compact ? 256 : 292;
    const estimatedHeight = Math.min(340, models.length * 54 + 54);
    const margin = 12;

    let left = align === 'right' ? rect.right - menuWidth : rect.left;
    left = Math.max(margin, Math.min(left, window.innerWidth - menuWidth - margin));

    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
    const top = openUp ? Math.max(margin, rect.top - 8) : Math.min(window.innerHeight - margin, rect.bottom + 8);

    setMenuPos({ top, left, width: menuWidth, openUp });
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
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        requestAnimationFrame(updatePosition);
      }
      return next;
    });
  };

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
          style={{ color: activePalette.primary }}
          title={title}
        >
          <span className="truncate min-w-0 flex-1 text-left">{activeModelObj.name}</span>
          <ChevronDown
            className={`w-2.5 h-2.5 shrink-0 opacity-70 transition-transform duration-150 ${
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
              width: `${menuPos.width}px`,
              transform: menuPos.openUp ? 'translateY(-100%)' : undefined,
              zIndex: 9999,
            }}
            className={`max-w-[calc(100vw-1.5rem)] rounded-2xl border p-2 shadow-2xl space-y-1.5 backdrop-blur-xl ${
              darkMode
                ? 'bg-slate-950/95 border-white/20 text-slate-100 shadow-black/80 ring-1 ring-white/10'
                : 'bg-white/98 border-slate-300 text-slate-900 shadow-slate-400/50 ring-1 ring-black/5'
            }`}
          >
            <div
              className={`px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider border-b flex items-center justify-between ${
                darkMode ? 'text-slate-400 border-white/10' : 'text-slate-500 border-slate-200'
              }`}
            >
              <span>{headerLabel}</span>
              <span className="text-[9px] text-cyan-400 font-bold">{models.length} Active · By Limit</span>
            </div>
            <div className="max-h-72 overflow-y-auto space-y-1 custom-scrollbar pr-0.5">
              {models.map((m) => {
                const isSelected = selectedModel === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onSelectModel(m.id);
                      setIsOpen(false);
                    }}
                    className={`w-full text-left p-2.5 rounded-xl text-xs flex items-center justify-between gap-2 cursor-pointer transition select-none border ${
                      isSelected
                        ? darkMode
                          ? 'bg-slate-800/95 border-white/25 text-white font-semibold shadow-xs'
                          : 'bg-slate-100 border-slate-300 text-slate-950 font-semibold shadow-xs'
                        : darkMode
                        ? 'border-transparent text-slate-300 hover:bg-white/10 hover:text-white'
                        : 'border-transparent text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor: isSelected
                            ? activePalette.primary
                            : darkMode
                            ? 'rgba(255,255,255,0.22)'
                            : 'rgba(15,23,42,0.2)',
                        }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="font-semibold truncate">{m.name}</p>
                          {m.limitTier && (
                            <span
                              className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold border ${
                                darkMode
                                  ? 'bg-white/5 border-white/10 text-slate-300'
                                  : 'bg-slate-200/70 border-slate-300 text-slate-700'
                              }`}
                            >
                              {m.limitTier}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-400 font-mono truncate mt-0.5">
                          {m.tag || m.badge}
                        </p>
                      </div>
                    </div>
                    {isSelected && <Check className="w-4 h-4 shrink-0 text-emerald-400" />}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
