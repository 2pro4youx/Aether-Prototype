import React, { useId } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { FileText, FolderOpen, BookOpen, Layers } from 'lucide-react';
import { ColorPalette } from '../types';
import { OneNoteGroundingBundle, OneNoteReadScope } from '../utils/onenoteContext';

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

const SCOPE_OPTIONS: Array<{
  id: OneNoteReadScope;
  shortLabel: string;
  fullLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'current_page', shortLabel: 'Page', fullLabel: 'Current Page', icon: FileText },
  { id: 'current_section', shortLabel: 'Section', fullLabel: 'Current Section', icon: FolderOpen },
  { id: 'current_notebook', shortLabel: 'Notebook', fullLabel: 'Current Notebook', icon: BookOpen },
  { id: 'all_notebooks', shortLabel: 'All', fullLabel: 'All Notebooks', icon: Layers },
];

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
        {SCOPE_OPTIONS.map((opt) => {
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
                  ? 'px-1.5 py-1 text-[9.5px] leading-none'
                  : 'px-1.5 py-1.5 text-[10px] leading-none'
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
                // Keep focus ring aligned to active palette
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
                      ? `linear-gradient(180deg, ${activePalette.accent}34 0%, ${activePalette.primary}22 100%)`
                      : `linear-gradient(180deg, ${activePalette.accent}24 0%, ${activePalette.primary}14 100%)`,
                    borderColor: `${activePalette.accent}68`,
                    boxShadow: darkMode
                      ? `0 1px 10px -2px ${activePalette.accent}42, inset 0 1px 0 ${activePalette.accent}55`
                      : `0 1px 6px -1px ${activePalette.accent}28, inset 0 1px 0 rgba(255,255,255,0.85)`,
                  }}
                />
              )}
              <Icon
                className={`${isCompact ? 'w-2.5 h-2.5' : 'w-3 h-3'} shrink-0 transition-transform duration-150 ${
                  isSelected ? 'scale-105' : 'opacity-75'
                }`}
              />
              <span className="truncate">{opt.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Live Scope Target Readout (clean unboxed metadata, tabular numerals, smooth crossfade) */}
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
