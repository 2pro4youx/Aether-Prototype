import React, { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Cpu, Gauge, Rocket, Sparkles, X, Check } from 'lucide-react';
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

    const detectedSummary = [
      hardwareReport.cpuCores ? `${hardwareReport.cpuCores} threads` : null,
      hardwareReport.memoryGb ? `${hardwareReport.memoryGb} GB RAM` : null,
      hardwareReport.gpuRenderer || null,
    ]
      .filter(Boolean)
      .join(' · ');

    const isNasaActive = storedChoice ? storedChoice === 'nasa-gpu' : !lowEndMode;
    const isLaptopActive = storedChoice ? storedChoice === 'integrated-laptop' : lowEndMode;

    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="aether-gpu-prompt-title"
        className="fixed inset-0 z-[520] flex items-center justify-center p-3.5 sm:p-6 overflow-y-auto"
      >
        {/* Lightweight scrim without heavy nested blur lag in Low-End Mode */}
        <div
          className={`fixed inset-0 ${
            lowEndMode ? 'bg-slate-950/78' : 'bg-slate-950/72 backdrop-blur-md'
          }`}
          onClick={onDismissKeepCurrent}
        />

        <div
          className={`relative z-10 w-full max-w-xl rounded-3xl border p-4 sm:p-6 my-auto ${
            lowEndMode
              ? darkMode
                ? 'bg-slate-900 border-white/15 text-slate-100 shadow-lg'
                : 'bg-white border-slate-300 text-slate-900 shadow-lg'
              : darkMode
              ? 'liquid-glass no-lift bg-slate-900/90 border-white/15 text-slate-100 shadow-2xl'
              : 'liquid-glass no-lift bg-white/94 border-slate-300/80 text-slate-900 shadow-2xl'
          }`}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}22, ${activePalette.accent}18)`,
                  borderColor: `${activePalette.primary}45`,
                }}
              >
                <Cpu className="w-5 h-5" style={{ color: accentTextColor }} />
              </div>
              <div className="min-w-0">
                <span
                  className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border mb-1.5"
                  style={{
                    backgroundColor: `${activePalette.primary}18`,
                    borderColor: `${activePalette.primary}45`,
                    color: accentTextColor,
                  }}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Graphics &amp; Performance Setup</span>
                </span>
                <h2
                  id="aether-gpu-prompt-title"
                  className={`text-base sm:text-lg font-extrabold tracking-tight ${
                    darkMode ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  Got a NASA PC (Dedicated GPU) or nah?
                </h2>
                <p
                  className={`text-xs sm:text-[13px] mt-1 leading-relaxed ${
                    darkMode ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  Pick how your machine handles visual shaders, frosted liquid glass, and smooth
                  animations. You can change this anytime in Settings.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onDismissKeepCurrent}
              aria-label="Keep current performance mode"
              className={`p-1.5 rounded-xl border transition shrink-0 cursor-pointer ${
                darkMode
                  ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                  : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Detected Hardware Hint */}
          {detectedSummary && (
            <div
              className={`mt-3.5 px-3 py-2 rounded-xl border text-[11px] flex items-center gap-2 ${
                darkMode
                  ? 'bg-slate-950/60 border-white/10 text-slate-300'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <Gauge className="w-3.5 h-3.5 shrink-0" style={{ color: accentTextColor }} />
              <span className="truncate font-mono">{detectedSummary}</span>
            </div>
          )}

          {/* Two Interactive Performance Choices */}
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Choice 1: NASA PC (Dedicated GPU -> Low-End Mode OFF) */}
            <button
              type="button"
              onClick={() => onSelectChoice('nasa-gpu')}
              className={`group text-left rounded-2xl border p-4 transition cursor-pointer flex flex-col justify-between gap-3 ${
                darkMode
                  ? 'bg-slate-950/55 hover:bg-slate-900/80 border-white/12 hover:border-white/25'
                  : 'bg-slate-50/90 hover:bg-white border-slate-200 hover:border-slate-300'
              }`}
              style={
                !hardwareReport.isLowEnd || isNasaActive
                  ? {
                      borderColor: `${activePalette.primary}68`,
                      backgroundColor: darkMode
                        ? `${activePalette.primary}12`
                        : `${activePalette.primary}0c`,
                    }
                  : undefined
              }
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center border"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      borderColor: 'transparent',
                      color: '#0f172a',
                    }}
                  >
                    <Rocket className="w-4.5 h-4.5" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {!hardwareReport.isLowEnd && (
                      <span
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border"
                        style={{
                          backgroundColor: `${activePalette.primary}20`,
                          borderColor: `${activePalette.primary}50`,
                          color: accentTextColor,
                        }}
                      >
                        Detected
                      </span>
                    )}
                    {isNasaActive && storedChoice === 'nasa-gpu' && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/35">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <div
                    className={`text-sm font-extrabold flex items-center gap-1.5 ${
                      darkMode ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    <span>Yes — NASA PC / GPU</span>
                  </div>
                  <p
                    className={`text-[11px] mt-1 leading-relaxed ${
                      darkMode ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    RTX / Radeon RX / Apple Silicon. Keeps full Liquid Glass blur, pointer
                    spotlight glow, custom cursor, and 3D facets active.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/10 text-[11px] font-semibold">
                <span style={{ color: accentTextColor }}>Low-End Mode: OFF</span>
                <span className="font-mono opacity-60">Key 1</span>
              </div>
            </button>

            {/* Choice 2: Nah / Study Laptop -> Low-End Mode ON */}
            <button
              type="button"
              onClick={() => onSelectChoice('integrated-laptop')}
              className={`group text-left rounded-2xl border p-4 transition cursor-pointer flex flex-col justify-between gap-3 ${
                darkMode
                  ? 'bg-slate-950/55 hover:bg-slate-900/80 border-white/12 hover:border-white/25'
                  : 'bg-slate-50/90 hover:bg-white border-slate-200 hover:border-slate-300'
              }`}
              style={
                hardwareReport.isLowEnd || isLaptopActive
                  ? {
                      borderColor: `${activePalette.primary}68`,
                      backgroundColor: darkMode
                        ? `${activePalette.primary}12`
                        : `${activePalette.primary}0c`,
                    }
                  : undefined
              }
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                      darkMode
                        ? 'bg-slate-800 border-white/15 text-slate-100'
                        : 'bg-slate-200/80 border-slate-300 text-slate-800'
                    }`}
                  >
                    <Gauge className="w-4.5 h-4.5" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {hardwareReport.isLowEnd && (
                      <span
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border"
                        style={{
                          backgroundColor: `${activePalette.primary}20`,
                          borderColor: `${activePalette.primary}50`,
                          color: accentTextColor,
                        }}
                      >
                        Recommended
                      </span>
                    )}
                    {isLaptopActive && storedChoice === 'integrated-laptop' && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/35">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <div
                    className={`text-sm font-extrabold flex items-center gap-1.5 ${
                      darkMode ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    <span>Nah — Study Laptop / iGPU</span>
                  </div>
                  <p
                    className={`text-[11px] mt-1 leading-relaxed ${
                      darkMode ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    Integrated graphics or CPU-focused laptop. Enables Fast Mode: zero heavy
                    shaders, flat blur-free panels, and instant snaps.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/10 text-[11px] font-semibold">
                <span style={{ color: accentTextColor }}>Low-End Mode: ON</span>
                <span className="font-mono opacity-60">Key 2</span>
              </div>
            </button>
          </div>

          {/* Footer helper */}
          <div className="mt-3.5 flex items-center justify-between gap-2 text-[11px]">
            <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>
              Current status: <strong>{lowEndMode ? 'Low-End Mode ON' : 'Full Liquid Glass'}</strong>
            </span>
            <button
              type="button"
              onClick={onDismissKeepCurrent}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                darkMode
                  ? 'text-slate-300 hover:text-white hover:bg-white/10'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              Keep Auto ({lowEndMode ? 'ON' : 'OFF'})
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  }
);

GpuHardwarePromptModal.displayName = 'GpuHardwarePromptModal';
