import React, { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Gauge, Rocket, X, Check } from 'lucide-react';
import { ColorPalette } from '../types';
import {
  GpuTierChoice,
  getLowEndHardwareReport,
  getStoredGpuTierChoice,
  useLowEndMode,
} from '../utils/lowEndMode';
import { getReadableAccentTextColor } from '../utils/contrastUtils';

interface GpuHardwarePromptModalProps {
  isOpen: boolean;
  onSelectChoice: (choice: GpuTierChoice) => void;
  onDismissKeepCurrent: () => void;
  activePalette: ColorPalette;
  darkMode: boolean;
}

export const GpuHardwarePromptModal: React.FC<GpuHardwarePromptModalProps> = React.memo(
  ({ isOpen, onSelectChoice, onDismissKeepCurrent, activePalette, darkMode }) => {
    const [lowEndMode] = useLowEndMode();
    const hardwareReport = useMemo(() => getLowEndHardwareReport(), []);
    const storedChoice = useMemo(
      () => (isOpen ? getStoredGpuTierChoice() : null),
      [isOpen]
    );
    const accentTextColor = useMemo(
      () => getReadableAccentTextColor(activePalette.primary, darkMode),
      [activePalette.primary, darkMode]
    );

    useEffect(() => {
      if (!isOpen) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onDismissKeepCurrent();
        } else if (e.key === '1') {
          e.preventDefault();
          onSelectChoice('nasa-gpu');
        } else if (e.key === '2') {
          e.preventDefault();
          onSelectChoice('integrated-laptop');
        }
      };
      window.addEventListener('keydown', handleKeyDown, { capture: true });
      return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
    }, [isOpen, onDismissKeepCurrent, onSelectChoice]);

    if (!isOpen || typeof document === 'undefined') return null;

    const isNasaActive = storedChoice ? storedChoice === 'nasa-gpu' : !lowEndMode;
    const isLaptopActive = storedChoice ? storedChoice === 'integrated-laptop' : lowEndMode;

    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="aether-gpu-prompt-title"
        className="fixed inset-0 z-[520] flex items-center justify-center p-4 overflow-y-auto"
      >
        <div
          className={`fixed inset-0 ${
            lowEndMode ? 'bg-slate-950/76' : 'bg-slate-950/68 backdrop-blur-md'
          }`}
          onClick={onDismissKeepCurrent}
        />

        <div
          className={`relative z-10 w-full max-w-md rounded-3xl border p-5 sm:p-6 my-auto ${
            lowEndMode
              ? darkMode
                ? 'bg-slate-900 border-white/15 text-slate-100 shadow-lg'
                : 'bg-white border-slate-300 text-slate-900 shadow-lg'
              : darkMode
              ? 'liquid-glass no-lift bg-slate-900/90 border-white/15 text-slate-100 shadow-2xl'
              : 'liquid-glass no-lift bg-white/94 border-slate-300/80 text-slate-900 shadow-2xl'
          }`}
        >
          {/* Minimal Header */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2
                id="aether-gpu-prompt-title"
                className={`text-lg font-extrabold tracking-tight ${
                  darkMode ? 'text-white' : 'text-slate-900'
                }`}
              >
                Got a NASA PC or nah?
              </h2>
              <p
                className={`text-xs mt-1 ${
                  darkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Pick how Aether handles visuals. Changeable anytime.
              </p>
            </div>

            <button
              type="button"
              onClick={onDismissKeepCurrent}
              aria-label="Skip graphics setup"
              className={`p-1.5 rounded-xl border transition shrink-0 cursor-pointer ${
                darkMode
                  ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                  : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Two Abstracted 1-Glance Choices */}
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {/* Choice 1: NASA PC */}
            <button
              type="button"
              onClick={() => onSelectChoice('nasa-gpu')}
              className={`group text-left rounded-2xl border p-4 transition cursor-pointer flex flex-col justify-between gap-4 ${
                darkMode
                  ? 'bg-slate-950/55 hover:bg-slate-900/80 border-white/12 hover:border-white/25'
                  : 'bg-slate-50/90 hover:bg-white border-slate-200 hover:border-slate-300'
              }`}
              style={
                isNasaActive
                  ? {
                      borderColor: `${activePalette.primary}75`,
                      backgroundColor: darkMode
                        ? `${activePalette.primary}14`
                        : `${activePalette.primary}0d`,
                    }
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-2">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    color: '#0f172a',
                  }}
                >
                  <Rocket className="w-4 h-4" />
                </div>
                {storedChoice === 'nasa-gpu' ? (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : !hardwareReport.isLowEnd ? (
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: accentTextColor }}
                  >
                    Suggested
                  </span>
                ) : null}
              </div>

              <div>
                <div
                  className={`text-sm font-bold ${
                    darkMode ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  Yes · Dedicated GPU
                </div>
                <div
                  className={`text-xs mt-0.5 ${
                    darkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  Full Liquid Glass &amp; FX
                </div>
              </div>
            </button>

            {/* Choice 2: Standard / Laptop */}
            <button
              type="button"
              onClick={() => onSelectChoice('integrated-laptop')}
              className={`group text-left rounded-2xl border p-4 transition cursor-pointer flex flex-col justify-between gap-4 ${
                darkMode
                  ? 'bg-slate-950/55 hover:bg-slate-900/80 border-white/12 hover:border-white/25'
                  : 'bg-slate-50/90 hover:bg-white border-slate-200 hover:border-slate-300'
              }`}
              style={
                isLaptopActive
                  ? {
                      borderColor: `${activePalette.primary}75`,
                      backgroundColor: darkMode
                        ? `${activePalette.primary}14`
                        : `${activePalette.primary}0d`,
                    }
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-2">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${
                    darkMode
                      ? 'bg-slate-800 border-white/15 text-slate-100'
                      : 'bg-slate-200/80 border-slate-300 text-slate-800'
                  }`}
                >
                  <Gauge className="w-4 h-4" />
                </div>
                {storedChoice === 'integrated-laptop' ? (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : hardwareReport.isLowEnd ? (
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: accentTextColor }}
                  >
                    Suggested
                  </span>
                ) : null}
              </div>

              <div>
                <div
                  className={`text-sm font-bold ${
                    darkMode ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  Nah · Standard Laptop
                </div>
                <div
                  className={`text-xs mt-0.5 ${
                    darkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  Fast &amp; lightweight
                </div>
              </div>
            </button>
          </div>

          {/* Minimal Dismiss */}
          <div className="mt-4 flex items-center justify-end">
            <button
              type="button"
              onClick={onDismissKeepCurrent}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                darkMode
                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              Skip for now
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  }
);

GpuHardwarePromptModal.displayName = 'GpuHardwarePromptModal';
