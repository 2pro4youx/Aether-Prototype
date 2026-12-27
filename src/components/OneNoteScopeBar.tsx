import React, { useId, useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { FileText, FolderOpen, BookOpen, Layers, ChevronDown, Check, NotebookPen } from 'lucide-react';
import { ColorPalette } from '../types';
import { OneNoteGroundingBundle, OneNoteReadScope } from '../utils/onenoteContext';
import { getBlurTransitionTimings } from '../utils/blurTransitionSpeed';

interface OneNoteScopeBarProps {
  scope: OneNoteReadScope;
  onChangeScope: (scope: OneNoteReadScope) => void;
  bundle?: OneNoteGroundingBundle;
  activePalette: ColorPalette;
  darkMode: boolean;
  variant?: 'full' | 'compact';
  disabled?: boolean;
  className?: string;
}

export const ONENOTE_SCOPE_OPTIONS: Array<{
  id: OneNoteReadScope;
  shortLabel: string;
  fullLabel: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}> = [
  { id: 'current_page', shortLabel: 'Page', fullLabel: 'Current Page', icon: FileText },
  { id: 'current_section', shortLabel: 'Section', fullLabel: 'Current Section', icon: FolderOpen },
  { id: 'current_notebook', shortLabel: 'Notebook', fullLabel: 'Current Notebook', icon: BookOpen },
  { id: 'all_notebooks', shortLabel: 'All', fullLabel: 'All Notebooks', icon: Layers },
];

function getScopeOptionSubtitle(optId: OneNoteReadScope, bundle?: OneNoteGroundingBundle): string {
  if (!bundle || bundle.allPagesCount === 0) return 'No Aether-Note pages yet';
  switch (optId) {
    case 'current_page':
      return bundle.activePageTitle || 'Active page';
    case 'current_section':
      return bundle.activeSectionTitle || 'Active section';
    case 'current_notebook':
      return bundle.activeNotebookTitle || 'Active notebook';
    case 'all_notebooks':
    default:
      return `${bundle.allPagesCount} ${bundle.allPagesCount === 1 ? 'page' : 'pages'} · ${bundle.allWordsCount.toLocaleString()} words`;
  }
}

export const OneNoteScopeBar: React.FC<OneNoteScopeBarProps> = React.memo(({
  scope,
  onChangeScope,
  bundle,
  activePalette,
  darkMode,
  variant = 'full',
  disabled = false,
  className = '',
}) => {
  const uid = useId();
  const layoutId = `aether-onenote-scope-indicator-${uid}`;
  const isCompact = variant === 'compact';

  const getOptionTooltip = (optId: OneNoteReadScope, fullLabel: string): string => {
    if (!bundle || bundle.allPagesCount === 0) return `${fullLabel} (no Aether-Note pages yet)`;
    switch (optId) {
      case 'current_page':
        return `Current Page: "${bundle.activePageTitle}"`;
      case 'current_section':
        return `Current Section: "${bundle.activeSectionTitle}"`;
      case 'current_notebook':
        return `Current Notebook: "${bundle.activeNotebookTitle}"`;
      case 'all_notebooks':
      default:
        return `All Notebooks (${bundle.allPagesCount} ${bundle.allPagesCount === 1 ? 'page' : 'pages'}, ${bundle.allWordsCount.toLocaleString()} words)`;
    }
  };

  const targetDescriptor = (() => {
    if (!bundle || bundle.allPagesCount === 0) return 'No Aether-Note pages yet';
    switch (scope) {
      case 'current_page':
        return `${bundle.activePageTitle} · ${bundle.totalWords.toLocaleString()} words`;
      case 'current_section':
        return `${bundle.activeSectionTitle} · ${bundle.totalPages} ${bundle.totalPages === 1 ? 'page' : 'pages'} · ${bundle.totalWords.toLocaleString()} words`;
      case 'current_notebook':
        return `${bundle.activeNotebookTitle} · ${bundle.totalPages} ${bundle.totalPages === 1 ? 'page' : 'pages'} · ${bundle.totalWords.toLocaleString()} words`;
      case 'all_notebooks':
      default:
        return `All notebooks · ${bundle.totalPages} ${bundle.totalPages === 1 ? 'page' : 'pages'} · ${bundle.totalWords.toLocaleString()} words`;
    }
  })();

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`select-none ${disabled ? 'opacity-60' : ''} ${className}`}
    >
      {/* Segmented Scope Selector Track */}
      <div
        role="tablist"
        aria-label="Aether-Note AI reading scope"
        className={`relative grid grid-cols-4 gap-0.5 rounded-lg border p-0.5 transition-colors ${
          darkMode
            ? 'bg-slate-950/55 border-white/10'
            : 'bg-slate-100/90 border-slate-200/90'
        }`}
      >
        {ONENOTE_SCOPE_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const isSelected = scope === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              title={getOptionTooltip(opt.id, opt.fullLabel)}
              onClick={(e) => {
                e.stopPropagation();
                onChangeScope(opt.id);
              }}
              className={`relative z-10 flex items-center justify-center gap-1 rounded-md font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 ${
                isCompact
                  ? 'px-1.5 py-1 text-[10px] leading-snug'
                  : 'px-1.5 py-1.5 text-[10.5px] leading-snug'
              } ${
                isSelected
                  ? darkMode
                    ? 'text-white'
                    : 'text-slate-950'
                  : darkMode
                  ? 'text-slate-400 hover:text-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              style={{
                ['--tw-ring-color' as string]: activePalette.accent,
              }}
            >
              {isSelected && (
                <motion.span
                  layoutId={layoutId}
                  transition={{
                    type: 'spring',
                    stiffness: 520,
                    damping: 36,
                    mass: 0.72,
                  }}
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 rounded-md border"
                  style={{
                    background: darkMode
                      ? `linear-gradient(180deg, ${activePalette.accent}28 0%, ${activePalette.primary}18 100%)`
                      : `linear-gradient(180deg, ${activePalette.accent}1c 0%, ${activePalette.primary}10 100%)`,
                    borderColor: `${activePalette.accent}52`,
                    boxShadow: darkMode
                      ? `0 1px 6px -2px ${activePalette.accent}26, inset 0 1px 0 ${activePalette.accent}34`
                      : `0 1px 4px -1px ${activePalette.accent}1c, inset 0 1px 0 rgba(255,255,255,0.8)`,
                  }}
                />
              )}
              <Icon
                className={`${isCompact ? 'w-2.5 h-2.5' : 'w-3 h-3'} shrink-0 transition-transform duration-150 ${
                  isSelected ? 'scale-105' : 'opacity-75'
                }`}
              />
              <span className="truncate py-px">{opt.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Live Scope Target Readout */}
      {!isCompact && (
        <div className="mt-1.5 min-h-[15px] overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={`${scope}-${bundle?.activePageId || ''}-${bundle?.totalPages || 0}-${bundle?.totalWords || 0}`}
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className={`text-[10px] font-mono tabular-nums truncate ${
                darkMode ? 'text-slate-400' : 'text-slate-600'
              }`}
              title={targetDescriptor}
            >
              {targetDescriptor}
            </motion.p>
          </AnimatePresence>
        </div>
      )}
    </div>
  );
});

OneNoteScopeBar.displayName = 'OneNoteScopeBar';

interface OneNoteScopeDropdownProps {
  enabled: boolean;
  onToggleEnabled: () => void;
  scope: OneNoteReadScope;
  onChangeScope: (scope: OneNoteReadScope) => void;
  bundle?: OneNoteGroundingBundle;
  activePalette: ColorPalette;
  darkMode: boolean;
  align?: 'left' | 'right';
  direction?: 'up' | 'down';
  compact?: boolean;
  ultraCompactMobile?: boolean;
}

/**
 * Split Notes control for Gemini Workspace & Eclipse:
 * - Left button toggles live Aether-Note grounding ON/OFF
 * - Right arrow opens a vertical portal dropdown to pick Page / Section / Notebook / All
 */
export const OneNoteScopeDropdown: React.FC<OneNoteScopeDropdownProps> = React.memo(({
  enabled,
  onToggleEnabled,
  scope,
  onChangeScope,
  bundle,
  activePalette,
  darkMode,
  align = 'left',
  direction = 'up',
  compact = false,
  ultraCompactMobile = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const groupRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    openUp: boolean;
  } | null>(null);

  const activeOpt =
    ONENOTE_SCOPE_OPTIONS.find((opt) => opt.id === scope) || ONENOTE_SCOPE_OPTIONS[0];

  const updatePosition = useCallback(() => {
    const anchor = groupRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const menuW = 256;
    const menuH = 264;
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
      if (groupRef.current?.contains(target) || menuRef.current?.contains(target)) {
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
  }, [isOpen, updatePosition]);

  return (
    <>
      <div
        ref={groupRef}
        className={`inline-flex items-stretch ${
          compact ? 'rounded-lg' : 'h-9 md:h-auto rounded-xl md:rounded-lg'
        } border transition select-none shrink-0 overflow-hidden ${
          enabled || isOpen
            ? ''
            : darkMode
            ? 'text-slate-300 border-white/12 hover:border-white/22 bg-white/[0.04]'
            : 'text-slate-600 border-slate-300/80 hover:border-slate-400 bg-white/80'
        }`}
        style={
          enabled || isOpen
            ? {
                backgroundColor: enabled ? `${activePalette.accent}20` : `${activePalette.accent}10`,
                borderColor: `${activePalette.accent}${enabled ? '58' : '42'}`,
                color: enabled ? (darkMode ? '#f8fafc' : activePalette.accent) : undefined,
              }
            : undefined
        }
      >
        {/* Main Notes Toggle (ON / OFF) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleEnabled();
          }}
          className={`${
            compact
              ? ultraCompactMobile
                ? 'px-1.5 py-0.5 text-[10px] max-md:h-5 max-md:px-1.5 max-md:py-0 max-md:gap-0.5 max-md:text-[8.5px] max-md:leading-none font-semibold'
                : 'px-1.5 py-0.5 text-[10px] font-semibold'
              : ultraCompactMobile
              ? 'px-2.5 md:px-2 py-1.5 md:py-1 text-[11px] md:text-[10px] max-md:h-5 max-md:px-1.5 max-md:py-0 max-md:gap-0.5 max-md:text-[8.5px] max-md:leading-none font-semibold md:font-medium'
              : 'px-2.5 md:px-2 py-1.5 md:py-1 text-[11px] md:text-[10px] font-semibold md:font-medium'
          } flex items-center gap-1 transition cursor-pointer active:scale-95 whitespace-nowrap ${
            enabled
              ? ''
              : darkMode
              ? 'hover:bg-white/[0.06] hover:text-white'
              : 'hover:bg-slate-100 hover:text-slate-900'
          }`}
          title={
            enabled
              ? `Aether-Note reading ON (${activeOpt.fullLabel}) — click to turn OFF`
              : 'Enable live Aether-Note reading & page awareness'
          }
          aria-pressed={enabled}
        >
          <NotebookPen
            className={`${compact ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5 md:w-3 md:h-3'} ${ultraCompactMobile ? 'max-md:w-2 max-md:h-2' : ''} shrink-0`}
            style={{ color: enabled ? activePalette.accent : undefined }}
          />
          <span>Notes</span>
          {enabled && (
            <span
              className={`${compact ? 'text-[9px]' : 'text-[9.5px] hidden sm:inline'} ${ultraCompactMobile ? 'max-md:text-[7.5px]' : ''} font-mono opacity-85`}
              style={{ color: activePalette.accent }}
            >
              · {activeOpt.shortLabel}
            </span>
          )}
        </button>

        {/* Vertical Divider */}
        <span
          aria-hidden="true"
          className="w-px self-stretch my-1"
          style={{
            backgroundColor: enabled
              ? `${activePalette.accent}42`
              : darkMode
              ? 'rgba(255,255,255,0.12)'
              : 'rgba(148,163,184,0.35)',
          }}
        />

        {/* Vertical Scope Dropdown Arrow Trigger */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (!isOpen) updatePosition();
            setIsOpen((prev) => !prev);
          }}
          className={`${
            compact
              ? ultraCompactMobile
                ? 'px-1 py-0.5 max-md:h-5 max-md:px-1 max-md:py-0'
                : 'px-1 py-0.5'
              : ultraCompactMobile
              ? 'px-1.5 py-1.5 md:py-1 max-md:h-5 max-md:px-1 max-md:py-0'
              : 'px-1.5 py-1.5 md:py-1'
          } flex items-center justify-center transition cursor-pointer ${
            darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-200/70'
          }`}
          title={`Select Aether-Note scope (${activeOpt.fullLabel})`}
          aria-label="Choose Aether-Note reading scope"
          aria-expanded={isOpen}
        >
          <ChevronDown
            className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} ${ultraCompactMobile ? 'max-md:w-2 max-md:h-2' : ''} transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
            style={{ color: enabled || isOpen ? activePalette.accent : undefined }}
          />
        </button>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && menuPos && (() => {
              const blurTimings = getBlurTransitionTimings();
              return (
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
                    duration: Math.max(0.14, blurTimings.eclipseInSec * 0.68),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  style={{
                    position: 'fixed',
                    top: menuPos.top !== undefined ? `${menuPos.top}px` : undefined,
                    bottom: menuPos.bottom !== undefined ? `${menuPos.bottom}px` : undefined,
                    left: `${menuPos.left}px`,
                    width: '256px',
                    transformOrigin: `${menuPos.openUp ? 'bottom' : 'top'} ${align}`,
                    zIndex: 9999,
                    borderColor: `${activePalette.accent}48`,
                    boxShadow: darkMode
                      ? `0 24px 56px -14px rgba(0, 0, 0, 0.85), 0 0 28px -8px ${activePalette.accent}36, inset 0 1px 0 rgba(255, 255, 255, 0.16)`
                      : `0 22px 48px -14px rgba(15, 23, 42, 0.22), 0 0 24px -8px ${activePalette.accent}26, inset 0 1px 0 rgba(255, 255, 255, 0.95)`,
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
                      background: `linear-gradient(90deg, transparent, rgba(255,255,255,0.45), ${activePalette.accent}66, transparent)`,
                    }}
                  />
                  <div
                    className="pointer-events-none absolute -top-10 -right-10 w-24 h-24 rounded-full blur-2xl opacity-25"
                    style={{ background: activePalette.accent }}
                  />

                  <div
                    className={`relative px-2.5 pt-1 pb-2 flex items-center justify-between gap-2 border-b mb-1.5 ${
                      darkMode ? 'border-white/10' : 'border-slate-200/80'
                    }`}
                  >
                    <span
                      className={`flex items-center gap-1.5 text-[9.5px] font-mono font-bold uppercase tracking-[0.12em] ${
                        darkMode ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      <NotebookPen className="w-3 h-3 shrink-0" style={{ color: activePalette.accent }} />
                      <span>Aether-Note Scope</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleEnabled()}
                      className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-md border transition cursor-pointer ${
                        enabled
                          ? ''
                          : darkMode
                          ? 'bg-white/[0.04] border-white/12 text-slate-400 hover:text-slate-200'
                          : 'bg-slate-100 border-slate-300 text-slate-500 hover:text-slate-800'
                      }`}
                      style={
                        enabled
                          ? {
                              backgroundColor: `${activePalette.accent}20`,
                              borderColor: `${activePalette.accent}55`,
                              color: activePalette.accent,
                            }
                          : undefined
                      }
                    >
                      {enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="relative flex flex-col gap-1">
                    {ONENOTE_SCOPE_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const isSelected = scope === opt.id;
                      const subtitle = getScopeOptionSubtitle(opt.id, bundle);
                      return (
                        <motion.button
                          key={opt.id}
                          type="button"
                          whileHover={{ x: 2 }}
                          whileTap={{ scale: 0.985 }}
                          onClick={() => {
                            onChangeScope(opt.id);
                            if (!enabled) onToggleEnabled();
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
                                  backgroundColor: `${activePalette.accent}20`,
                                  borderColor: `${activePalette.accent}55`,
                                  boxShadow: darkMode
                                    ? `inset 0 1px 0 rgba(255,255,255,0.12), 0 0 14px -4px ${activePalette.accent}34`
                                    : `inset 0 1px 0 rgba(255,255,255,0.85)`,
                                }
                              : undefined
                          }
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border ${
                                darkMode
                                  ? 'bg-white/[0.05] border-white/10'
                                  : 'bg-slate-100/90 border-slate-200/80'
                              }`}
                              style={
                                isSelected
                                  ? {
                                      backgroundColor: `${activePalette.accent}24`,
                                      borderColor: `${activePalette.accent}58`,
                                      color: activePalette.accent,
                                    }
                                  : undefined
                              }
                            >
                              <Icon
                                className="w-3.5 h-3.5 shrink-0"
                                style={{
                                  color: isSelected ? activePalette.accent : undefined,
                                  opacity: isSelected ? 1 : 0.72,
                                }}
                              />
                            </span>
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold leading-snug">
                                {opt.fullLabel}
                              </p>
                              <p
                                className={`text-[9.5px] truncate mt-0.5 font-mono tabular-nums ${
                                  darkMode ? 'text-slate-400' : 'text-slate-500'
                                }`}
                              >
                                {subtitle}
                              </p>
                            </div>
                          </div>
                          {isSelected && (
                            <Check
                              className="w-3.5 h-3.5 shrink-0 stroke-[2.6]"
                              style={{ color: activePalette.accent }}
                            />
                          )}
                        </motion.button>
                      );
                    })}
                  </div>
                </motion.div>
              );
            })()}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
});

OneNoteScopeDropdown.displayName = 'OneNoteScopeDropdown';
