import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Sun,
  Moon,
  Palette,
  Cpu,
  Brain,
  Check,
  Sparkles,
  RefreshCw,
  MousePointer,
  Sliders,
  Waves,
  Key,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Bot,
  ChevronDown,
  ExternalLink,
  Wand2,
  Shuffle,
  Copy,
  User,
  Trash2,
  Plus,
  RotateCcw,
  FileText,
  Save,
  Download,
  Upload,
  HardDrive,
  ShieldCheck,
  MousePointerClick,
  Pencil,
  Layers,
  Compass,
  Gauge,
  AlertTriangle,
  Archive,
  Lock,
  Eye,
  EyeOff,
  Activity,
  WifiOff,
  Zap,
  Shield,
} from 'lucide-react';
import {
  PALETTES,
  SOLID_PALETTES,
  DEFAULT_CUSTOM_SOLID_PALETTE_CONFIG,
  isSolidPaletteId,
  getCounterpartPaletteId,
} from '../data/mockData';
import {
  ColorPaletteId,
  ColorPalette,
  CustomPaletteConfig,
  SavedCustomPalette,
  CursorStyleId,
  IconPackId,
  BackgroundTextureId,
} from '../types';
import { CURSOR_OPTIONS, CursorOption, getCursorGradient, generateCursorSvg, normalizeCursorStyle } from '../utils/cursorUtils';
import { getReadableAccentTextColor } from '../utils/contrastUtils';
import { getLenis } from '../hooks/useSmoothScroll';
import { getActiveGeminiApiKey, setActiveGeminiApiKey, verifyGeminiApiKey, AVAILABLE_GEMINI_MODELS } from '../utils/geminiClient';
import { ModelSelectorDropdown } from './ModelSelectorDropdown';
import { ModeToggleButton } from './ModeToggleButton';
import { EclipseMoonIcon } from './EclipseMoonIcon';
import {
  DEFAULT_ECLIPSE_AGENT_NAME,
  DEFAULT_GEMINI_AGENT_NAME,
  extractFirstName,
  GEMINI_INSTRUCTION_STARTERS,
  GeminiPersonalizationConfig,
  getAgentDisplayNames,
  getGeminiPersonalization,
  getMemoryTierInfo,
  MemoryCategory,
  resolvePreferredNames,
  setGeminiPersonalization,
} from '../utils/personalization';
import { motion } from 'motion/react';
import { getQuotaUpgradeUrl, isQuotaExceededError } from '../utils/firebaseSync';
import {
  DEFAULT_BLUR_TRANSITION_SPEED,
  formatBlurSpeedLabel,
  getBlurTransitionTimings,
  MAX_BLUR_TRANSITION_SPEED,
  MIN_BLUR_TRANSITION_SPEED,
  useBlurTransitionSpeed,
} from '../utils/blurTransitionSpeed';
import {
  AetherBackupFileV1,
  BackupSummary,
  formatBackupSize,
  parseAndValidateImportBytes,
} from '../utils/dataBackup';
import { NightcoreMouseConfig } from '../utils/nightcoreMouse';
import { NightcoreMouseSettingsPanel } from './NightcoreMouseSettingsPanel';
import {
  getLowEndHardwareReport,
  getStoredGpuTierChoice,
  openGpuHardwarePrompt,
  useLowEndMode,
} from '../utils/lowEndMode';
import { useFpsOverlayEnabled } from '../utils/fpsOverlay';
import { useSourceArchivingDisabled } from '../utils/sourceRetention';
import {
  useEclipseAutoConfirm,
  useEclipseEnabled,
  useEclipseSuggestionsEnabled,
} from '../utils/eclipseSuggestions';
import {
  clampGlowMultiplier,
  GLOW_MULTIPLIER_CHANGE_EVENT,
  GLOW_MULTIPLIER_STORAGE_KEY,
} from '../hooks/usePointerSpotlightEngine';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { PWAInstallButton } from './PWAInstallButton';
import { LegalDocsModal, LegalDocTab } from './LegalDocsModal';

export type SettingsTabId = 'general' | 'gemini-model' | 'gemini-personalization' | 'nightcore-mouse';

interface SettingsViewProps {
  darkMode: boolean;
  onToggleDarkMode: (dark: boolean) => void;
  activePaletteId: ColorPaletteId;
  activePalette: ColorPalette;
  onSelectPalette: (id: ColorPaletteId) => void;
  customPaletteConfig: CustomPaletteConfig;
  onUpdateCustomPalette: (updates: Partial<CustomPaletteConfig>, activate?: boolean) => void;
  savedCustomPalettes?: SavedCustomPalette[];
  onSaveCustomPalette?: (config: CustomPaletteConfig, existingId?: string) => string | void;
  onDeleteSavedCustomPalette?: (id: string) => void;
  customSolidPaletteConfig?: CustomPaletteConfig;
  onUpdateCustomSolidPalette?: (updates: Partial<CustomPaletteConfig>, activate?: boolean) => void;
  savedCustomSolidPalettes?: SavedCustomPalette[];
  onSaveCustomSolidPalette?: (config: CustomPaletteConfig, existingId?: string) => string | void;
  onDeleteSavedCustomSolidPalette?: (id: string) => void;
  iconPack?: IconPackId;
  onChangeIconPack?: (pack: IconPackId) => void;
  backgroundTexture?: BackgroundTextureId;
  onChangeBackgroundTexture?: (texture: BackgroundTextureId) => void;
  selectedModel: string;
  onChangeModel: (model: string) => void;
  enableThinking: boolean;
  onToggleThinking: (enable: boolean) => void;
  onResetData: () => void;
  cursorStyle: CursorStyleId;
  onChangeCursorStyle: (style: CursorStyleId) => void;
  cursorColorAdapter: number;
  onChangeCursorColorAdapter: (adapter: number) => void;
  smoothScroll: boolean;
  onToggleSmoothScroll: (enabled: boolean) => void;
  onSignOut?: () => void | Promise<void>;
  authenticatedEmail?: string;
  authenticatedName?: string;
  accountBaseName?: string;
  isGuestSession?: boolean;
  personalization?: GeminiPersonalizationConfig;
  onUpdatePersonalization?: (
    updater:
      | Partial<GeminiPersonalizationConfig>
      | ((prev: GeminiPersonalizationConfig) => GeminiPersonalizationConfig)
  ) => void;
  cloudSyncStatus?: 'idle' | 'syncing' | 'synced' | 'error';
  cloudSyncError?: string | null;
  lastCloudSyncAt?: string | null;
  onForceCloudSync?: () => Promise<void>;
  onConnectGoogleAccount?: () => Promise<{ ok: boolean; error?: string }>;
  isSigningOut?: boolean;
  workspaceCount?: number;
  folderCount?: number;
  taskCount?: number;
  onExportData?: (options?: { passphrase?: string }) =>
    | { filename: string; sizeBytes: number; summary: BackupSummary }
    | Promise<{ filename: string; sizeBytes: number; summary: BackupSummary }>;
  onImportData?: (
    backup: AetherBackupFileV1,
    mode: 'merge' | 'replace'
  ) => Promise<{ ok: boolean; syncedToCloud: boolean; error?: string }>;
  nightcoreMouseConfig?: NightcoreMouseConfig;
  onUpdateNightcoreMouseConfig?: (
    updater:
      | Partial<NightcoreMouseConfig>
      | ((prev: NightcoreMouseConfig) => NightcoreMouseConfig)
  ) => void;
  settingsTabSignal?: { tab: SettingsTabId; nonce: number } | null;
  glowMultiplier?: number;
  onChangeGlowMultiplier?: (val: number) => void;
  isActive?: boolean;
  isOnline?: boolean;
  pendingOfflineCount?: number;
}

interface PrecisionCursorSectionProps {
  cursorStyle: CursorStyleId;
  onChangeCursorStyle: (style: CursorStyleId) => void;
  activePalette: ColorPalette;
  cursorColorAdapter: number;
  onChangeCursorColorAdapter: (adapter: number) => void;
  darkMode: boolean;
}

const PrecisionCursorSection: React.FC<PrecisionCursorSectionProps> = React.memo(({
  cursorStyle,
  onChangeCursorStyle,
  activePalette,
  cursorColorAdapter,
  onChangeCursorColorAdapter,
  darkMode,
}) => {
  const sliderRef = useRef<HTMLInputElement>(null);
  const badgeRef = useRef<HTMLSpanElement>(null);
  const headerBadgeRef = useRef<HTMLSpanElement>(null);
  const sectionRef = useRef<HTMLDivElement>(null);
  const testZoneDotRef = useRef<HTMLSpanElement>(null);
  const rafIdRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);
  const lastCommittedRef = useRef(cursorColorAdapter);

  const activeCursorOption = CURSOR_OPTIONS.find((c) => c.id === normalizeCursorStyle(cursorStyle));

  // SVGs are generated ONCE using CSS custom property bindings (--cursor-color-1 & --cursor-color-2).
  // Zero string generation or DOM innerHTML replacements while dragging!
  const cursorPreviews = useMemo(() => {
    return CURSOR_OPTIONS.map((opt: CursorOption) => ({
      ...opt,
      svgCode: generateCursorSvg(opt.id, 'var(--cursor-color-1, #ffffff)', 'var(--cursor-color-2, #ffffff)'),
    }));
  }, []);

  const commitValue = useCallback(
    (val: number) => {
      document.body.classList.remove('glow-tuning-active', 'cursor-tuning-active');
      const { color1, color2 } = getCursorGradient(activePalette, val);
      document.documentElement.style.setProperty('--cursor-color-1', color1);
      document.documentElement.style.setProperty('--cursor-color-2', color2);
      if (lastCommittedRef.current !== val) {
        lastCommittedRef.current = val;
        onChangeCursorColorAdapter(val);
      }
    },
    [activePalette, onChangeCursorColorAdapter]
  );

  // Clean up RAF on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
      document.body.classList.remove('glow-tuning-active', 'cursor-tuning-active');
    };
  }, []);

  // Global pointer release listener ensures value commits cleanly even if cursor releases outside the slider
  useEffect(() => {
    const handleGlobalRelease = () => {
      if (isDraggingRef.current) {
        isDraggingRef.current = false;
        if (sliderRef.current) {
          commitValue(Number(sliderRef.current.value));
        }
      }
    };
    window.addEventListener('pointerup', handleGlobalRelease);
    window.addEventListener('mouseup', handleGlobalRelease);
    window.addEventListener('pointercancel', handleGlobalRelease);
    return () => {
      window.removeEventListener('pointerup', handleGlobalRelease);
      window.removeEventListener('mouseup', handleGlobalRelease);
      window.removeEventListener('pointercancel', handleGlobalRelease);
    };
  }, [commitValue]);

  // Sync native input & text when cursorColorAdapter or activePalette changes externally
  useEffect(() => {
    // If user is actively dragging the slider, do not overwrite the native input value
    if (isDraggingRef.current) return;

    if (sliderRef.current && Number(sliderRef.current.value) !== cursorColorAdapter) {
      sliderRef.current.value = String(cursorColorAdapter);
    }
    lastCommittedRef.current = cursorColorAdapter;

    const { color1, color2 } = getCursorGradient(activePalette, cursorColorAdapter);
    document.documentElement.style.setProperty('--cursor-color-1', color1);
    document.documentElement.style.setProperty('--cursor-color-2', color2);

    const stop1 = document.getElementById('smoothCursorStop1');
    const stop2 = document.getElementById('smoothCursorStop2');
    if (stop1) stop1.setAttribute('stop-color', color1);
    if (stop2) stop2.setAttribute('stop-color', color2);

    if (sectionRef.current) {
      sectionRef.current.style.setProperty('--cursor-color-1', color1);
      sectionRef.current.style.setProperty('--cursor-color-2', color2);
    }

    if (testZoneDotRef.current) {
      testZoneDotRef.current.style.background = `linear-gradient(135deg, ${color1}, ${color2})`;
    }

    if (badgeRef.current) {
      badgeRef.current.textContent =
        cursorColorAdapter === 0
          ? '0% · Pure White'
          : cursorColorAdapter === 100
          ? '100% · Full Gradient'
          : `${cursorColorAdapter}% · Curated Blend`;
    }
    if (headerBadgeRef.current) {
      headerBadgeRef.current.textContent = `${activeCursorOption?.name || cursorStyle} (${cursorColorAdapter}%)`;
    }
  }, [cursorColorAdapter, activePalette, activeCursorOption, cursorStyle]);

  // Zero-latency native input handler: coalesces GPU updates to VSYNC frame rate with ZERO React re-renders
  const handleSliderInput = (e: React.FormEvent<HTMLInputElement>) => {
    const val = Number(e.currentTarget.value);

    // 1. Instant text update
    if (badgeRef.current) {
      badgeRef.current.textContent =
        val === 0 ? '0% · Pure White' : val === 100 ? '100% · Full Gradient' : `${val}% · Curated Blend`;
    }
    if (headerBadgeRef.current) {
      headerBadgeRef.current.textContent = `${activeCursorOption?.name || cursorStyle} (${val}%)`;
    }

    // 2. Coalesce GPU visual updates to exactly 1 per VSYNC display frame (60Hz / 120Hz / 144Hz)
    // Runs in sub-millisecond time by avoiding global CSS recalculations on document root
    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        if (!sliderRef.current) return;
        const curVal = Number(sliderRef.current.value);
        const { color1, color2 } = getCursorGradient(activePalette, curVal);

        // A. Ultra-fast direct SVG stop-color manipulation for live cursor (0.001ms execution)
        const stop1 = document.getElementById('smoothCursorStop1');
        const stop2 = document.getElementById('smoothCursorStop2');
        if (stop1) stop1.setAttribute('stop-color', color1);
        if (stop2) stop2.setAttribute('stop-color', color2);

        // B. Update local section CSS variables only (isolated sub-tree, zero global style recalculation)
        if (sectionRef.current) {
          sectionRef.current.style.setProperty('--cursor-color-1', color1);
          sectionRef.current.style.setProperty('--cursor-color-2', color2);
        }

        // C. Update live preview dot directly
        if (testZoneDotRef.current) {
          testZoneDotRef.current.style.background = `linear-gradient(135deg, ${color1}, ${color2})`;
        }
      });
    }
  };

  const handlePointerDown = () => {
    isDraggingRef.current = true;
    document.body.classList.add('glow-tuning-active', 'cursor-tuning-active');
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLInputElement>) => {
    isDraggingRef.current = false;
    const val = Number(e.currentTarget.value);
    commitValue(val);
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const val = Number(e.currentTarget.value);
    commitValue(val);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    isDraggingRef.current = false;
    const val = Number(e.currentTarget.value);
    commitValue(val);
  };

  const handlePresetClick = (val: number) => {
    if (sliderRef.current) {
      sliderRef.current.value = String(val);
    }
    const { color1, color2 } = getCursorGradient(activePalette, val);
    document.documentElement.style.setProperty('--cursor-color-1', color1);
    document.documentElement.style.setProperty('--cursor-color-2', color2);

    const stop1 = document.getElementById('smoothCursorStop1');
    const stop2 = document.getElementById('smoothCursorStop2');
    if (stop1) stop1.setAttribute('stop-color', color1);
    if (stop2) stop2.setAttribute('stop-color', color2);

    if (sectionRef.current) {
      sectionRef.current.style.setProperty('--cursor-color-1', color1);
      sectionRef.current.style.setProperty('--cursor-color-2', color2);
    }

    if (testZoneDotRef.current) {
      testZoneDotRef.current.style.background = `linear-gradient(135deg, ${color1}, ${color2})`;
    }

    if (badgeRef.current) {
      badgeRef.current.textContent =
        val === 0 ? '0% · Pure White' : val === 100 ? '100% · Full Gradient' : `${val}% · Curated Blend`;
    }
    if (headerBadgeRef.current) {
      headerBadgeRef.current.textContent = `${activeCursorOption?.name || cursorStyle} (${val}%)`;
    }
    commitValue(val);
  };

  return (
    <div ref={sectionRef} className="liquid-glass overflow-hidden rounded-2xl p-3.5 md:p-6 shadow-xl flex flex-col gap-3.5 md:gap-6">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 md:gap-3">
        <div className="flex items-center gap-2">
          <MousePointer className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" style={{ color: activePalette.primary }} />
          <h3 className={`text-sm md:text-base font-bold ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
            Precision Cursor &amp; Color Adapter
          </h3>
        </div>

        {/* Active status pill */}
        <div className="flex items-center gap-2">
          <span
            className="text-[10px] md:text-[11px] font-mono font-semibold px-2.5 py-0.5 md:px-3 md:py-1 rounded-full border flex items-center gap-1.5 shadow-sm"
            style={{
              backgroundColor: `${activePalette.primary}20`,
              borderColor: `${activePalette.primary}50`,
              color: darkMode ? '#ffffff' : activePalette.primary,
            }}
          >
            <span
              className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full animate-pulse"
              style={{ backgroundColor: activePalette.primary }}
            />
            <span ref={headerBadgeRef}>
              {activeCursorOption?.name || cursorStyle} ({cursorColorAdapter}%)
            </span>
          </span>
        </div>
      </div>

      {/* 6 Precision Cursor Choice Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2 md:gap-3">
        {cursorPreviews.map((opt: CursorOption & { svgCode: string }) => {
          const isSelected = normalizeCursorStyle(cursorStyle) === opt.id;

          return (
            <div
              key={opt.id}
              onClick={() => onChangeCursorStyle(opt.id)}
              style={
                isSelected
                  ? {
                      borderColor: activePalette.primary,
                      backgroundColor: darkMode ? `${activePalette.primary}18` : `${activePalette.primary}12`,
                      boxShadow: `0 0 18px ${activePalette.primary}30`,
                    }
                  : {}
              }
              className={`p-2.5 md:p-3.5 rounded-xl border transition cursor-pointer flex flex-col justify-between group liquid-glass-tile relative overflow-hidden ${
                isSelected ? 'ring-1 ring-offset-1 ring-amber-400/50' : ''
              }`}
            >
              {/* Active indicator dot */}
              {isSelected && (
                <div
                  className="absolute top-2 right-2 md:top-2.5 md:right-2.5 w-1.5 h-1.5 md:w-2 md:h-2 rounded-full shadow"
                  style={{ backgroundColor: activePalette.primary }}
                />
              )}

              {/* Top preview box */}
              <div className="flex items-center justify-between mb-2 md:mb-3">
                <div
                  className="w-9 h-9 md:w-12 md:h-12 rounded-lg md:rounded-xl flex items-center justify-center border shadow-inner transition-transform group-hover:scale-110"
                  style={{
                    backgroundColor: darkMode ? 'rgba(15, 23, 42, 0.7)' : 'rgba(255, 255, 255, 0.85)',
                    borderColor: isSelected
                      ? `${activePalette.primary}80`
                      : darkMode
                      ? 'rgba(255, 255, 255, 0.1)'
                      : 'rgba(0, 0, 0, 0.1)',
                  }}
                >
                  <div
                    className="w-6 h-6 md:w-8 md:h-8 flex items-center justify-center pointer-events-none"
                    dangerouslySetInnerHTML={{ __html: opt.svgCode }}
                  />
                </div>

                <div
                  className={`w-4 h-4 md:w-5 md:h-5 rounded-full border flex items-center justify-center shrink-0 transition ${
                    isSelected
                      ? 'text-slate-950 font-bold'
                      : darkMode
                      ? 'border-slate-600 bg-transparent'
                      : 'border-slate-400 bg-transparent'
                  }`}
                  style={
                    isSelected
                      ? {
                          backgroundColor: activePalette.primary,
                          borderColor: activePalette.primary,
                        }
                      : {}
                  }
                >
                  {isSelected && <Check className="w-3 h-3 md:w-3.5 md:h-3.5 stroke-[3]" />}
                </div>
              </div>

              {/* Info */}
              <div className="space-y-0.5">
                <h4
                  className={`text-[11px] md:text-xs font-bold truncate ${
                    isSelected
                      ? darkMode
                        ? 'text-white'
                        : 'text-slate-900'
                      : darkMode
                      ? 'text-slate-200 group-hover:text-white'
                      : 'text-slate-800 group-hover:text-slate-950'
                  }`}
                >
                  {opt.name}
                </h4>
              </div>

              {/* Bottom badge */}
              <div
                className={`mt-2 md:mt-3 pt-1.5 md:pt-2 border-t flex items-center justify-between ${
                  darkMode ? 'border-white/5' : 'border-slate-200/80'
                }`}
              >
                <span
                  className="text-[9px] font-mono font-bold uppercase px-1.5 md:px-2 py-0.5 rounded-md border truncate max-w-full"
                  style={{
                    backgroundColor: isSelected ? `${activePalette.primary}20` : 'transparent',
                    borderColor: isSelected
                      ? `${activePalette.primary}40`
                      : darkMode
                      ? 'rgba(255,255,255,0.08)'
                      : 'rgba(0,0,0,0.08)',
                    color: isSelected ? activePalette.primary : darkMode ? '#94a3b8' : '#64748b',
                  }}
                >
                  {opt.badge}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Dynamic Color Adapter Slider */}
      <div
        className={`p-3 md:p-4 rounded-xl border flex flex-col gap-2.5 md:gap-3.5 transition-colors ${
          darkMode ? 'bg-slate-900/60 border-white/10' : 'bg-slate-50/80 border-slate-200'
        }`}
      >
        <div className="flex flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
            <Sliders className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
            <h4 className={`text-xs font-bold truncate ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>
              Color Adapter
            </h4>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              ref={badgeRef}
              className="text-[11px] md:text-xs font-mono font-bold px-2 md:px-2.5 py-0.5 md:py-1 rounded-lg border shadow-sm"
              style={{
                backgroundColor: `${activePalette.primary}20`,
                borderColor: `${activePalette.primary}50`,
                color: darkMode ? '#ffffff' : activePalette.primary,
              }}
            >
              {cursorColorAdapter === 0
                ? '0% · Pure White'
                : cursorColorAdapter === 100
                ? '100% · Full Gradient'
                : `${cursorColorAdapter}% · Curated Blend`}
            </span>
          </div>
        </div>

        {/* Native Hardware-Accelerated Slider */}
        <div className="space-y-1.5 md:space-y-2">
          <div className="relative flex items-center">
            <input
              ref={sliderRef}
              type="range"
              min="0"
              max="100"
              step="1"
              defaultValue={cursorColorAdapter}
              onInput={handleSliderInput}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onKeyUp={handleKeyUp}
              onBlur={handleBlur}
              className="smooth-adapter-slider w-full h-6 md:h-7 rounded-lg appearance-none cursor-pointer focus:outline-none select-none touch-none"
              style={{
                '--slider-track-bg': `linear-gradient(to right, #ffffff 0%, ${activePalette.primary} 50%, ${activePalette.accent} 100%)`,
              } as React.CSSProperties}
            />
          </div>

          <div className="flex justify-between items-center text-[10px] font-mono text-slate-400">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-white border border-slate-400 inline-block" />
              <span>0% Pure White</span>
            </span>
            <span className="flex items-center gap-1">
              <span>100% Theme Gradient</span>
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                }}
              />
            </span>
          </div>
        </div>

        {/* Quick Presets & Live Sandbox Preview */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 md:gap-3 pt-2 border-t border-white/5">
          <div className="flex items-center gap-1.5 self-start sm:self-auto flex-wrap">
            <span className={`text-[10px] font-semibold mr-1 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Presets:
            </span>
            {[
              { label: 'Pure White (0%)', val: 0 },
              { label: 'Subtle (35%)', val: 35 },
              { label: 'Vibrant (70%)', val: 70 },
              { label: 'Full Theme (100%)', val: 100 },
            ].map((p) => (
              <button
                key={p.val}
                type="button"
                onClick={() => handlePresetClick(p.val)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition ${
                  cursorColorAdapter === p.val
                    ? 'border-transparent font-bold shadow-sm'
                    : darkMode
                    ? 'bg-slate-800 text-slate-300 border-white/10 hover:text-white'
                    : 'bg-white text-slate-700 border-slate-300 hover:text-slate-900'
                }`}
                style={
                  cursorColorAdapter === p.val
                    ? {
                        background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        color: '#0f172a',
                      }
                    : {}
                }
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Interactive Cursor Test Playground Area with live CSS variable gradient */}
          <div
            className="hidden md:flex w-full sm:w-auto px-4 py-2 rounded-xl border items-center justify-center gap-2.5 text-xs font-medium transition"
            style={{
              borderColor: `${activePalette.primary}40`,
              backgroundColor: darkMode ? `${activePalette.primary}10` : `${activePalette.primary}08`,
            }}
          >
            <span
              ref={testZoneDotRef}
              className="w-3 h-3 rounded-full shadow-sm"
              style={{
                background: 'linear-gradient(135deg, var(--cursor-color-1, #ffffff), var(--cursor-color-2, #ffffff))',
              }}
            />
            <span className={darkMode ? 'text-slate-300' : 'text-slate-700'}>
              Hover Test Zone
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});

interface BlurTransitionSpeedCardProps {
  activePalette: ColorPalette;
  darkMode: boolean;
}

const BLUR_SPEED_PRESETS = [
  { label: 'Cinematic', value: 0.55 },
  { label: 'Balanced', value: DEFAULT_BLUR_TRANSITION_SPEED },
  { label: 'Brisk', value: 1.5 },
  { label: 'Snappy', value: 2.2 },
];

const BlurTransitionSpeedCard: React.FC<BlurTransitionSpeedCardProps> = React.memo(
  ({ activePalette, darkMode }) => {
    const [blurSpeed, setBlurSpeed] = useBlurTransitionSpeed();
    const timings = useMemo(() => getBlurTransitionTimings(blurSpeed), [blurSpeed]);
    const [previewPhase, setPreviewPhase] = useState<'idle' | 'out' | 'hold' | 'in'>('idle');
    const [previewSlide, setPreviewSlide] = useState(0);
    const previewTimersRef = useRef<{
      out?: ReturnType<typeof setTimeout>;
      in?: ReturnType<typeof setTimeout>;
      raf1?: number;
      raf2?: number;
    }>({});

    const clearPreviewTimers = useCallback(() => {
      const t = previewTimersRef.current;
      if (t.out) clearTimeout(t.out);
      if (t.in) clearTimeout(t.in);
      if (t.raf1 !== undefined) cancelAnimationFrame(t.raf1);
      if (t.raf2 !== undefined) cancelAnimationFrame(t.raf2);
      previewTimersRef.current = {};
    }, []);

    useEffect(() => clearPreviewTimers, [clearPreviewTimers]);

    const triggerPreview = useCallback(
      (overrideSpeed?: number) => {
        clearPreviewTimers();
        const t = getBlurTransitionTimings(overrideSpeed ?? blurSpeed);
        setPreviewPhase('out');
        previewTimersRef.current.out = setTimeout(() => {
          setPreviewPhase('hold');
          setPreviewSlide((s) => (s + 1) % 3);
          previewTimersRef.current.raf1 = requestAnimationFrame(() => {
            previewTimersRef.current.raf2 = requestAnimationFrame(() => {
              setPreviewPhase('in');
              previewTimersRef.current.in = setTimeout(() => {
                setPreviewPhase('idle');
              }, t.inCleanupMs);
            });
          });
        }, t.outDelayMs);
      },
      [blurSpeed, clearPreviewTimers]
    );

    const previewLabels = [
      'Aether-Note · Section & Page Switch',
      'Eclipse · Hide & Reappear Motion',
      'Library & Gemini · Folder & Thread Blur',
    ];

    const speedPercent =
      ((blurSpeed - MIN_BLUR_TRANSITION_SPEED) /
        (MAX_BLUR_TRANSITION_SPEED - MIN_BLUR_TRANSITION_SPEED)) *
      100;

    return (
      <div className="liquid-glass overflow-hidden rounded-xl p-3 md:p-4 shadow-md flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Sliders
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: activePalette.primary }}
            />
            <h3
              className={`text-xs md:text-sm font-bold truncate ${
                darkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              Transition Speed
            </h3>
            <span
              className="text-[10.5px] font-mono font-bold px-2 py-0.5 rounded-full border shrink-0"
              style={{
                backgroundColor: `${activePalette.primary}16`,
                borderColor: `${activePalette.primary}45`,
                color: darkMode ? '#ffffff' : activePalette.primary,
              }}
            >
              {blurSpeed.toFixed(2).replace(/0$/, '')}x · {formatBlurSpeedLabel(blurSpeed)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {BLUR_SPEED_PRESETS.map((preset) => {
              const isActive = Math.abs(blurSpeed - preset.value) < 0.04;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setBlurSpeed(preset.value);
                    triggerPreview(preset.value);
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold border transition cursor-pointer ${
                    isActive
                      ? 'text-slate-950 shadow-xs'
                      : darkMode
                      ? 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                  style={
                    isActive
                      ? {
                          background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                          borderColor: activePalette.primary,
                        }
                      : undefined
                  }
                >
                  {preset.value.toFixed(1)}x {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact Slider & Live Preview Row */}
        <div
          className={`px-3 py-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center gap-3 transition-colors ${
            darkMode ? 'bg-slate-900/55 border-white/10' : 'bg-slate-50/80 border-slate-200'
          }`}
        >
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>Cinematic</span>
              <span className={`font-mono ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                {Math.round(timings.outSec * 1000)}ms / {Math.round(timings.inSec * 1000)}ms
              </span>
              <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>Snappy</span>
            </div>
            <input
              type="range"
              min={MIN_BLUR_TRANSITION_SPEED}
              max={MAX_BLUR_TRANSITION_SPEED}
              step={0.05}
              value={blurSpeed}
              onChange={(e) => {
                const next = parseFloat(e.target.value);
                setBlurSpeed(next);
              }}
              onPointerUp={() => triggerPreview()}
              onKeyUp={() => triggerPreview()}
              aria-label="Blur transition animation speed"
              className="smooth-adapter-slider w-full h-5 rounded-lg appearance-none cursor-pointer focus:outline-none select-none touch-none"
              style={
                {
                  '--slider-track-bg': `linear-gradient(to right, ${activePalette.primary} 0%, ${activePalette.accent} ${speedPercent}%, ${
                    darkMode ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)'
                  } ${speedPercent}%)`,
                  '--slider-thumb-color': activePalette.primary,
                  '--slider-thumb-glow': `${activePalette.primary}75`,
                } as React.CSSProperties
              }
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium min-w-[156px] text-center overflow-hidden ${
                darkMode
                  ? 'bg-slate-950/70 border-white/10 text-slate-200'
                  : 'bg-white border-slate-200 text-slate-800'
              }`}
            >
              <motion.span
                className="inline-block"
                initial={false}
                animate={
                  previewPhase === 'out'
                    ? { opacity: 0, filter: 'blur(14px)', y: -4, scale: 0.985 }
                    : previewPhase === 'hold'
                    ? { opacity: 0, filter: 'blur(14px)', y: 5, scale: 0.985 }
                    : { opacity: 1, filter: 'blur(0px)', y: 0, scale: 1 }
                }
                transition={
                  previewPhase === 'hold'
                    ? { duration: 0 }
                    : previewPhase === 'out'
                    ? { duration: timings.outSec, ease: [0.32, 0, 0.24, 1] }
                    : previewPhase === 'in'
                    ? { duration: timings.inSec, ease: [0.22, 1, 0.36, 1] }
                    : { duration: 0 }
                }
              >
                {previewLabels[previewSlide]}
              </motion.span>
            </div>
            <button
              type="button"
              onClick={() => triggerPreview()}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition shrink-0 hover:brightness-110 active:scale-[0.98] cursor-pointer"
              style={{
                borderColor: `${activePalette.primary}45`,
                backgroundColor: `${activePalette.primary}15`,
                color: darkMode ? '#ffffff' : activePalette.primary,
              }}
            >
              Preview
            </button>
          </div>
        </div>
      </div>
    );
  }
);

export const SettingsView: React.FC<SettingsViewProps> = React.memo(({
  darkMode,
  onToggleDarkMode,
  activePaletteId,
  activePalette,
  onSelectPalette,
  customPaletteConfig,
  onUpdateCustomPalette,
  savedCustomPalettes = [],
  onSaveCustomPalette,
  onDeleteSavedCustomPalette,
  customSolidPaletteConfig = DEFAULT_CUSTOM_SOLID_PALETTE_CONFIG,
  onUpdateCustomSolidPalette,
  savedCustomSolidPalettes = [],
  onSaveCustomSolidPalette,
  onDeleteSavedCustomSolidPalette,
  iconPack = 'gradient',
  onChangeIconPack,
  backgroundTexture = 'none',
  onChangeBackgroundTexture,
  selectedModel,
  onChangeModel,
  enableThinking,
  onToggleThinking,
  onResetData,
  cursorStyle,
  onChangeCursorStyle,
  cursorColorAdapter,
  onChangeCursorColorAdapter,
  smoothScroll,
  onToggleSmoothScroll,
  onSignOut,
  authenticatedEmail,
  authenticatedName,
  accountBaseName,
  isGuestSession = false,
  personalization: controlledPersonalization,
  onUpdatePersonalization,
  cloudSyncStatus = 'idle',
  cloudSyncError = null,
  lastCloudSyncAt = null,
  onForceCloudSync,
  onConnectGoogleAccount,
  isSigningOut = false,
  workspaceCount = 0,
  folderCount = 1,
  taskCount = 0,
  onExportData,
  onImportData,
  nightcoreMouseConfig,
  onUpdateNightcoreMouseConfig,
  settingsTabSignal = null,
  glowMultiplier: glowMultiplierProp,
  onChangeGlowMultiplier,
  isActive = true,
  isOnline: isOnlineProp,
  pendingOfflineCount = 0,
}) => {
  const [lowEndMode, setLowEndMode] = useLowEndMode();
  const [fpsOverlayEnabled, setFpsOverlayEnabled] = useFpsOverlayEnabled();
  const gpuTierChoice = getStoredGpuTierChoice();
  const hardwareReport = useMemo(() => getLowEndHardwareReport(), []);
  const [blurSpeed] = useBlurTransitionSpeed();
  const [archivingDisabled, setArchivingDisabled] = useSourceArchivingDisabled();
  const [eclipseEnabled, setEclipseEnabled] = useEclipseEnabled();
  const [eclipseAutoConfirm, setEclipseAutoConfirm] = useEclipseAutoConfirm();
  const [eclipseSuggestionsEnabled, setEclipseSuggestionsEnabled] = useEclipseSuggestionsEnabled();
  const [legalDocTab, setLegalDocTab] = useState<LegalDocTab | null>(null);
  const [localGlowMultiplier, setLocalGlowMultiplier] = useState<number>(() => {
    if (typeof glowMultiplierProp === 'number') return clampGlowMultiplier(glowMultiplierProp);
    try {
      const saved = localStorage.getItem(GLOW_MULTIPLIER_STORAGE_KEY);
      return saved ? clampGlowMultiplier(parseFloat(saved)) : 0.95;
    } catch {
      return 0.95;
    }
  });
  useEffect(() => {
    if (typeof glowMultiplierProp === 'number') {
      setLocalGlowMultiplier(clampGlowMultiplier(glowMultiplierProp));
    }
  }, [glowMultiplierProp]);
  useEffect(() => {
    const onExternalGlow = (e: Event) => {
      const detail = (e as CustomEvent<number>).detail;
      if (typeof detail === 'number') {
        setLocalGlowMultiplier(clampGlowMultiplier(detail));
      }
    };
    window.addEventListener(GLOW_MULTIPLIER_CHANGE_EVENT, onExternalGlow);
    return () => window.removeEventListener(GLOW_MULTIPLIER_CHANGE_EVENT, onExternalGlow);
  }, []);

  const commitGlowMultiplier = useCallback(
    (rawVal: number, persist = true) => {
      const clamped = clampGlowMultiplier(rawVal);
      setLocalGlowMultiplier(clamped);
      document.documentElement.style.setProperty('--glow-opacity-multiplier', String(clamped));
      if (persist) {
        try {
          localStorage.setItem(GLOW_MULTIPLIER_STORAGE_KEY, String(clamped));
        } catch {
          // ignore storage quota errors
        }
        window.dispatchEvent(new CustomEvent<number>(GLOW_MULTIPLIER_CHANGE_EVENT, { detail: clamped }));
        onChangeGlowMultiplier?.(clamped);
      }
      return clamped;
    },
    [onChangeGlowMultiplier]
  );

  const initialTab = settingsTabSignal?.tab ?? 'general';
  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsTabId>(initialTab);
  const [displayedSettingsTab, setDisplayedSettingsTab] = useState<SettingsTabId>(initialTab);
  const [subpageBlurPhase, setSubpageBlurPhase] = useState<'idle' | 'out' | 'hold' | 'in'>('idle');
  const subpageTimersRef = useRef<{ out?: number; in?: number; hold?: number; raf1?: number; raf2?: number }>({});

  const clearSubpageTimers = useCallback(() => {
    const t = subpageTimersRef.current;
    if (t.out !== undefined) window.clearTimeout(t.out);
    if (t.in !== undefined) window.clearTimeout(t.in);
    if (t.hold !== undefined) window.clearTimeout(t.hold);
    if (t.raf1 !== undefined) window.cancelAnimationFrame(t.raf1);
    if (t.raf2 !== undefined) window.cancelAnimationFrame(t.raf2);
    subpageTimersRef.current = {};
  }, []);

  useEffect(() => () => clearSubpageTimers(), [clearSubpageTimers]);

  const switchSettingsTab = useCallback(
    (nextTab: SettingsTabId) => {
      setActiveSettingsTab(nextTab);
      if (nextTab === displayedSettingsTab && subpageBlurPhase === 'idle') return;

      clearSubpageTimers();
      const timings = getBlurTransitionTimings(blurSpeed);
      const outMs = lowEndMode ? 120 : Math.max(90, Math.round(timings.outDelayMs * 0.72));
      const inMs = lowEndMode ? 200 : Math.max(150, Math.round(timings.inSec * 1000 * 0.84));

      setSubpageBlurPhase('out');
      subpageTimersRef.current.out = window.setTimeout(() => {
        setSubpageBlurPhase('hold');
        setDisplayedSettingsTab(nextTab);
        let startedIn = false;
        const enterIn = () => {
          if (startedIn) return;
          startedIn = true;
          setSubpageBlurPhase('in');
          subpageTimersRef.current.in = window.setTimeout(() => {
            setSubpageBlurPhase('idle');
          }, inMs + 25);
        };
        subpageTimersRef.current.hold = window.setTimeout(enterIn, 48);
        subpageTimersRef.current.raf1 = window.requestAnimationFrame(() => {
          subpageTimersRef.current.raf2 = window.requestAnimationFrame(enterIn);
        });
      }, outMs);
    },
    [blurSpeed, clearSubpageTimers, displayedSettingsTab, lowEndMode, subpageBlurPhase]
  );

  useEffect(() => {
    if (settingsTabSignal?.tab) {
      switchSettingsTab(settingsTabSignal.tab);
    }
  }, [settingsTabSignal?.tab, settingsTabSignal?.nonce]);

  const subpageTimings = getBlurTransitionTimings(blurSpeed);
  const subpageOutSec = lowEndMode ? 0.12 : +(Math.max(0.09, subpageTimings.outSec * 0.72)).toFixed(3);
  const subpageInSec = lowEndMode ? 0.2 : +(Math.max(0.15, subpageTimings.inSec * 0.84)).toFixed(3);
  const subpageContainerStyle: React.CSSProperties =
    subpageBlurPhase === 'idle'
      ? { opacity: 1, filter: 'none', transform: 'none' }
      : lowEndMode
      ? {
          opacity: subpageBlurPhase === 'out' || subpageBlurPhase === 'hold' ? 0 : 1,
          transform:
            subpageBlurPhase === 'out'
              ? 'translate3d(0, 5px, 0)'
              : subpageBlurPhase === 'hold'
              ? 'translate3d(0, -4px, 0)'
              : 'translate3d(0, 0, 0)',
          transition:
            subpageBlurPhase === 'hold'
              ? 'none'
              : `opacity ${subpageBlurPhase === 'out' ? subpageOutSec : subpageInSec}s cubic-bezier(0.22, 1, 0.36, 1), transform ${
                  subpageBlurPhase === 'out' ? subpageOutSec : subpageInSec
                }s cubic-bezier(0.22, 1, 0.36, 1)`,
        }
      : subpageBlurPhase === 'out'
      ? {
          opacity: 0,
          filter: 'blur(12px)',
          transform: 'translate3d(0, 4px, 0) scale(0.996)',
          transition: `opacity ${subpageOutSec}s cubic-bezier(0.32, 0, 0.24, 1), filter ${subpageOutSec}s cubic-bezier(0.32, 0, 0.24, 1), transform ${subpageOutSec}s cubic-bezier(0.32, 0, 0.24, 1)`,
          willChange: 'opacity, filter, transform',
        }
      : subpageBlurPhase === 'hold'
      ? {
          opacity: 0,
          filter: 'blur(12px)',
          transform: 'translate3d(0, -4px, 0) scale(0.996)',
          transition: 'none',
          willChange: 'opacity, filter, transform',
        }
      : {
          opacity: 1,
          filter: 'blur(0px)',
          transform: 'translate3d(0, 0, 0) scale(1)',
          transition: `opacity ${subpageInSec}s cubic-bezier(0.16, 1, 0.3, 1), filter ${subpageInSec}s cubic-bezier(0.16, 1, 0.3, 1), transform ${subpageInSec}s cubic-bezier(0.16, 1, 0.3, 1)`,
          willChange: 'opacity, filter, transform',
        };
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [googleConnectError, setGoogleConnectError] = useState<string | null>(null);
  const [confirmGuestSignOut, setConfirmGuestSignOut] = useState(false);
  const importFileInputRef = useRef<HTMLInputElement>(null);
  const [pendingImport, setPendingImport] = useState<{
    filename: string;
    sizeBytes: number;
    backup: AetherBackupFileV1;
    summary: BackupSummary;
  } | null>(null);
  const [isImportingData, setIsImportingData] = useState(false);
  const [isExportingData, setIsExportingData] = useState(false);
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [showExportPassphrase, setShowExportPassphrase] = useState(false);
  const [lockedImportBytes, setLockedImportBytes] = useState<{
    filename: string;
    sizeBytes: number;
    bytes: Uint8Array;
  } | null>(null);
  const [importPassphrase, setImportPassphrase] = useState('');
  const [showImportPassphrase, setShowImportPassphrase] = useState(false);
  const [isDecryptingImport, setIsDecryptingImport] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleExportClick = async () => {
    if (!onExportData || isExportingData) return;
    setBackupFeedback(null);
    setIsExportingData(true);
    try {
      const trimmedPass = exportPassphrase.trim();
      const res = await onExportData(trimmedPass ? { passphrase: trimmedPass } : undefined);
      const filesCount = res.summary.embeddedFileCount ?? 0;
      setBackupFeedback({
        type: 'success',
        message: `Exported encrypted ${res.filename} (${formatBackupSize(res.sizeBytes)})${
          trimmedPass ? ' [Passphrase-Locked]' : ''
        } · ${res.summary.workspaceCount} workspace${
          res.summary.workspaceCount === 1 ? '' : 's'
        }, ${res.summary.sourceCount} source${
          res.summary.sourceCount === 1 ? '' : 's'
        }${filesCount > 0 ? ` (${filesCount} file${filesCount === 1 ? '' : 's'} bundled)` : ''}, ${res.summary.cardLayoutCount} dashboard card${
          res.summary.cardLayoutCount === 1 ? '' : 's'
        }, ${res.summary.taskCount} task${
          res.summary.taskCount === 1 ? '' : 's'
        } & settings`,
      });
    } catch (err) {
      setBackupFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to export encrypted .aet archive.',
      });
    } finally {
      setIsExportingData(false);
    }
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupFeedback(null);
    setPendingImport(null);
    setLockedImportBytes(null);
    setImportPassphrase('');
    setShowImportPassphrase(false);

    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const parsed = await parseAndValidateImportBytes(bytes);
      if (!parsed.ok) {
        if (parsed.needsPassphrase) {
          setLockedImportBytes({
            filename: file.name,
            sizeBytes: file.size,
            bytes,
          });
          return;
        }
        setBackupFeedback({ type: 'error', message: parsed.error });
        return;
      }
      setPendingImport({
        filename: file.name,
        sizeBytes: file.size,
        backup: parsed.backup,
        summary: parsed.summary,
      });
    } catch {
      setBackupFeedback({
        type: 'error',
        message: 'Failed to read the selected archive file.',
      });
    }
  };

  const handleUnlockLockedImport = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!lockedImportBytes || isDecryptingImport) return;
    const trimmed = importPassphrase.trim();
    if (!trimmed) {
      setBackupFeedback({ type: 'error', message: 'Enter the archive passphrase to decrypt.' });
      return;
    }
    setIsDecryptingImport(true);
    setBackupFeedback(null);
    try {
      const parsed = await parseAndValidateImportBytes(lockedImportBytes.bytes, trimmed);
      if (!parsed.ok) {
        setBackupFeedback({ type: 'error', message: parsed.error });
        return;
      }
      setPendingImport({
        filename: lockedImportBytes.filename,
        sizeBytes: lockedImportBytes.sizeBytes,
        backup: parsed.backup,
        summary: parsed.summary,
      });
      setLockedImportBytes(null);
      setImportPassphrase('');
    } finally {
      setIsDecryptingImport(false);
    }
  };

  const handleConfirmImport = async (mode: 'merge' | 'replace') => {
    if (!pendingImport || !onImportData || isImportingData) return;
    setIsImportingData(true);
    setBackupFeedback(null);
    try {
      const res = await onImportData(pendingImport.backup, mode);
      if (!res.ok) {
        setBackupFeedback({
          type: 'error',
          message: res.error || 'Import failed. Your current data was kept intact.',
        });
        return;
      }
      const syncNote = isGuestSession
        ? 'Saved locally on this browser.'
        : res.syncedToCloud
        ? 'Saved locally & synced to your Google Cloud.'
        : 'Saved locally (will auto-sync to Google Cloud once connected).';
      setBackupFeedback({
        type: 'success',
        message: `${mode === 'merge' ? 'Merged' : 'Restored'} ${pendingImport.summary.workspaceCount} workspace${
          pendingImport.summary.workspaceCount === 1 ? '' : 's'
        } and ${pendingImport.summary.taskCount} task${
          pendingImport.summary.taskCount === 1 ? '' : 's'
        }. ${syncNote}`,
      });
      setPendingImport(null);
    } finally {
      setIsImportingData(false);
    }
  };
  const [internalPersonalization, setInternalPersonalization] = useState<GeminiPersonalizationConfig>(() =>
    getGeminiPersonalization()
  );
  const activePersonalization = controlledPersonalization || internalPersonalization;

  const updatePersonalization = useCallback(
    (
      updater:
        | Partial<GeminiPersonalizationConfig>
        | ((prev: GeminiPersonalizationConfig) => GeminiPersonalizationConfig)
    ) => {
      if (onUpdatePersonalization) {
        onUpdatePersonalization(updater);
      } else {
        setInternalPersonalization((prev) => {
          const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
          return setGeminiPersonalization(next);
        });
      }
    },
    [onUpdatePersonalization]
  );

  // Personalization draft state for responsive typing and instant auto-apply
  const [draftCustomName, setDraftCustomName] = useState(activePersonalization.customName);
  const [nameSavedBadge, setNameSavedBadge] = useState(false);
  const [draftGeminiName, setDraftGeminiName] = useState(activePersonalization.geminiName || DEFAULT_GEMINI_AGENT_NAME);
  const [draftEclipseName, setDraftEclipseName] = useState(activePersonalization.eclipseName || DEFAULT_ECLIPSE_AGENT_NAME);
  const [agentNamesSavedBadge, setAgentNamesSavedBadge] = useState(false);
  const [editingAgentTab, setEditingAgentTab] = useState<'gemini' | 'eclipse'>('gemini');
  const [sliderMemoryLevel, setSliderMemoryLevel] = useState(activePersonalization.memoryLevel);
  const [sliderEclipseMemoryLevel, setSliderEclipseMemoryLevel] = useState(activePersonalization.eclipseMemoryLevel);
  const memoryCommitTimerRef = useRef<number | null>(null);
  const pendingMemoryPatchRef = useRef<Partial<GeminiPersonalizationConfig> | null>(null);
  const nameCommitTimerRef = useRef<number | null>(null);
  const agentNamesCommitTimerRef = useRef<number | null>(null);
  const instructionsCommitTimerRef = useRef<number | null>(null);
  const latestDraftsRef = useRef({
    customName: activePersonalization.customName,
    geminiName: activePersonalization.geminiName || DEFAULT_GEMINI_AGENT_NAME,
    eclipseName: activePersonalization.eclipseName || DEFAULT_ECLIPSE_AGENT_NAME,
    customInstructions: activePersonalization.customInstructions,
    eclipseCustomInstructions: activePersonalization.eclipseCustomInstructions,
  });
  const updatePersonalizationRef = useRef(updatePersonalization);
  updatePersonalizationRef.current = updatePersonalization;
  const activePersonalizationRef = useRef(activePersonalization);
  activePersonalizationRef.current = activePersonalization;
  const [newMemoryInput, setNewMemoryInput] = useState('');
  const [newMemoryCategory, setNewMemoryCategory] = useState<MemoryCategory>('trait');
  const [confirmClearMemories, setConfirmClearMemories] = useState(false);
  const [draftInstructions, setDraftInstructions] = useState(activePersonalization.customInstructions);
  const [draftEclipseInstructions, setDraftEclipseInstructions] = useState(activePersonalization.eclipseCustomInstructions);
  const [instructionsSavedBadge, setInstructionsSavedBadge] = useState(false);

  latestDraftsRef.current = {
    customName: draftCustomName,
    geminiName: draftGeminiName,
    eclipseName: draftEclipseName,
    customInstructions: draftInstructions,
    eclipseCustomInstructions: draftEclipseInstructions,
  };

  useEffect(() => {
    if (draftCustomName.trim() !== activePersonalization.customName.trim()) {
      setDraftCustomName(activePersonalization.customName);
    }
  }, [activePersonalization.customName]);

  useEffect(() => {
    const target = activePersonalization.geminiName || DEFAULT_GEMINI_AGENT_NAME;
    if ((draftGeminiName.trim() || DEFAULT_GEMINI_AGENT_NAME) !== target) {
      setDraftGeminiName(target);
    }
  }, [activePersonalization.geminiName]);

  useEffect(() => {
    const target = activePersonalization.eclipseName || DEFAULT_ECLIPSE_AGENT_NAME;
    if ((draftEclipseName.trim() || DEFAULT_ECLIPSE_AGENT_NAME) !== target) {
      setDraftEclipseName(target);
    }
  }, [activePersonalization.eclipseName]);

  useEffect(() => {
    setSliderMemoryLevel(activePersonalization.memoryLevel);
  }, [activePersonalization.memoryLevel]);

  useEffect(() => {
    setSliderEclipseMemoryLevel(activePersonalization.eclipseMemoryLevel);
  }, [activePersonalization.eclipseMemoryLevel]);

  useEffect(() => {
    if (draftInstructions !== activePersonalization.customInstructions) {
      setDraftInstructions(activePersonalization.customInstructions);
    }
  }, [activePersonalization.customInstructions]);

  useEffect(() => {
    if (draftEclipseInstructions !== activePersonalization.eclipseCustomInstructions) {
      setDraftEclipseInstructions(activePersonalization.eclipseCustomInstructions);
    }
  }, [activePersonalization.eclipseCustomInstructions]);

  const flushPendingPersonalization = useCallback(() => {
    const patch: Partial<GeminiPersonalizationConfig> = {};
    let hasPending = false;
    if (memoryCommitTimerRef.current !== null) {
      window.clearTimeout(memoryCommitTimerRef.current);
      memoryCommitTimerRef.current = null;
      if (pendingMemoryPatchRef.current) {
        Object.assign(patch, pendingMemoryPatchRef.current);
        pendingMemoryPatchRef.current = null;
        hasPending = true;
      }
    }
    if (nameCommitTimerRef.current !== null) {
      window.clearTimeout(nameCommitTimerRef.current);
      nameCommitTimerRef.current = null;
      patch.customName = latestDraftsRef.current.customName.trim().slice(0, 80);
      hasPending = true;
    }
    if (agentNamesCommitTimerRef.current !== null) {
      window.clearTimeout(agentNamesCommitTimerRef.current);
      agentNamesCommitTimerRef.current = null;
      patch.geminiName = latestDraftsRef.current.geminiName.trim().slice(0, 40) || DEFAULT_GEMINI_AGENT_NAME;
      patch.eclipseName = latestDraftsRef.current.eclipseName.trim().slice(0, 40) || DEFAULT_ECLIPSE_AGENT_NAME;
      hasPending = true;
    }
    if (instructionsCommitTimerRef.current !== null) {
      window.clearTimeout(instructionsCommitTimerRef.current);
      instructionsCommitTimerRef.current = null;
      patch.customInstructions = latestDraftsRef.current.customInstructions.slice(0, 4000);
      patch.eclipseCustomInstructions = latestDraftsRef.current.eclipseCustomInstructions.slice(0, 4000);
      hasPending = true;
    }
    if (hasPending) {
      updatePersonalizationRef.current(patch);
    }
  }, []);

  // Flush any pending personalization edits when leaving Settings or unmounting
  useEffect(() => {
    if (!isActive) {
      flushPendingPersonalization();
    }
  }, [isActive, flushPendingPersonalization]);

  useEffect(() => {
    return () => {
      flushPendingPersonalization();
    };
  }, [flushPendingPersonalization]);

  const isSolidActive = isSolidPaletteId(activePaletteId);
  const [paletteFinishTab, setPaletteFinishTab] = useState<'gradient' | 'solid'>(() =>
    isSolidActive ? 'solid' : 'gradient'
  );
  useEffect(() => {
    const nextSolid = isSolidPaletteId(activePaletteId);
    setPaletteFinishTab(nextSolid ? 'solid' : 'gradient');
  }, [activePaletteId]);

  const handleSwitchPaletteFinish = useCallback(
    (targetSolid: boolean) => {
      setPaletteFinishTab(targetSolid ? 'solid' : 'gradient');
      const counterpartId = getCounterpartPaletteId(activePaletteId, targetSolid);
      if (counterpartId !== activePaletteId) {
        onSelectPalette(counterpartId);
      }
    },
    [activePaletteId, onSelectPalette]
  );

  const [isCustomBuilderOpen, setIsCustomBuilderOpen] = useState(
    activePaletteId === 'custom' ||
      activePaletteId.startsWith('custom:') ||
      activePaletteId === 'custom-solid' ||
      activePaletteId.startsWith('custom-solid:')
  );
  const [editingSavedPaletteId, setEditingSavedPaletteId] = useState<string | null>(
    activePaletteId.startsWith('custom:') ? activePaletteId.slice('custom:'.length) : null
  );
  const [editingSavedSolidPaletteId, setEditingSavedSolidPaletteId] = useState<string | null>(
    activePaletteId.startsWith('custom-solid:') ? activePaletteId.slice('custom-solid:'.length) : null
  );
  const [paletteSaveFeedback, setPaletteSaveFeedback] = useState<string | null>(null);
  const paletteSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (paletteSaveTimerRef.current) clearTimeout(paletteSaveTimerRef.current);
    };
  }, []);
  const triggerPaletteSaveFeedback = (msg: string) => {
    setPaletteSaveFeedback(msg);
    if (paletteSaveTimerRef.current) clearTimeout(paletteSaveTimerRef.current);
    paletteSaveTimerRef.current = setTimeout(() => setPaletteSaveFeedback(null), 2200);
  };
  const [apiKeyInput, setApiKeyInput] = useState(() => getActiveGeminiApiKey());
  const [isTestingKey, setIsTestingKey] = useState(false);
  const [isJustReset, setIsJustReset] = useState(false);
  const [keyStatus, setKeyStatus] = useState<{
    tested: boolean;
    success: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    const syncKeyInput = (e: Event) => {
      const custom = e as CustomEvent<string>;
      const next = typeof custom.detail === 'string' ? custom.detail : getActiveGeminiApiKey();
      if (next) {
        setApiKeyInput(next);
      }
    };
    window.addEventListener('aether-gemini-key-updated', syncKeyInput);
    return () => window.removeEventListener('aether-gemini-key-updated', syncKeyInput);
  }, []);

  const browserOnline = useOnlineStatus();
  const effectiveOnline = isOnlineProp ?? browserOnline;

  const handleSaveAndTestKey = async () => {
    if (!effectiveOnline) {
      setKeyStatus({
        tested: true,
        success: false,
        message: 'Offline — connect to the internet to verify your Gemini API key.',
      });
      return;
    }
    const trimmedKey = apiKeyInput.trim();
    setIsTestingKey(true);
    setKeyStatus(null);
    setActiveGeminiApiKey(trimmedKey);

    try {
      const res = await verifyGeminiApiKey(trimmedKey);

      if (res.valid) {
        setKeyStatus({
          tested: true,
          success: true,
          message: `Live Connection Confirmed · ${res.model || selectedModel} ready`,
        });
      } else {
        setKeyStatus({
          tested: true,
          success: false,
          message: res.error || 'Failed to verify key. Please check key format.',
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Connection test failed';
      setKeyStatus({
        tested: true,
        success: false,
        message: msg,
      });
    } finally {
      setIsTestingKey(false);
    }
  };

  const [isModelDropdownOpen, setIsModelDropdownOpen] = useState(false);
  const modelDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (modelDropdownRef.current && !modelDropdownRef.current.contains(e.target as Node)) {
        setIsModelDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const modelOptions = AVAILABLE_GEMINI_MODELS;
  const activeModelObj = AVAILABLE_GEMINI_MODELS.find((m) => m.id === selectedModel) || AVAILABLE_GEMINI_MODELS[0];

  return (
    <div className="relative min-h-[100dvh] md:min-h-screen pt-4 pb-10 md:pt-28 md:pb-16 px-3.5 md:px-8 lg:px-12 max-w-[1560px] w-full mx-auto space-y-4 md:space-y-8 select-none transition-colors duration-300">
      {/* Title */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-2.5 md:gap-4">
        <div className="pr-28 md:pr-0">
          <h1
            className={`text-2xl md:text-4xl font-extrabold tracking-tight ${
              darkMode ? 'text-slate-100' : 'text-slate-900'
            }`}
          >
            Settings & Model Hub
          </h1>
        </div>

        {/* Clean Settings Navigation Tabs — hides labels on smaller viewports so tabs always stay on one clean row */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className={`inline-flex flex-nowrap items-center gap-1 p-1 md:p-1.5 rounded-xl md:rounded-2xl border liquid-glass overflow-hidden w-auto max-w-full self-start lg:self-auto ${
            darkMode ? 'bg-slate-900/75 border-white/10' : 'bg-white/85 border-slate-300/80'
          }`}
        >
          {(
            [
              { id: 'general' as SettingsTabId, label: 'Studio & Theme', icon: Sliders },
              { id: 'gemini-model' as SettingsTabId, label: 'Gemini Model & API', icon: Cpu },
              { id: 'gemini-personalization' as SettingsTabId, label: 'Gemini Personalization', icon: Sparkles },
              { id: 'nightcore-mouse' as SettingsTabId, label: 'Nightcore Mouse', icon: MousePointerClick },
            ]
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSettingsTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={tab.label}
                title={tab.label}
                onClick={() => switchSettingsTab(tab.id)}
                style={
                  isActive
                    ? {
                        background: activePalette.isSolid
                          ? activePalette.primary
                          : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        color: '#0f172a',
                      }
                    : {}
                }
                className={`px-2.5 py-2 xl:px-3.5 xl:py-2 rounded-lg md:rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                  isActive
                    ? 'shadow-md'
                    : darkMode
                    ? 'text-slate-400 hover:text-white hover:bg-white/5'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xl:inline whitespace-nowrap">{tab.label}</span>
                {tab.id === 'gemini-personalization' && activePersonalization.memories.length > 0 && (
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.2 rounded-md shrink-0 ${
                      isActive
                        ? 'bg-slate-950/20 text-slate-950'
                        : darkMode
                        ? 'bg-white/10 text-slate-300'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {activePersonalization.memories.length}
                  </span>
                )}
                {tab.id === 'nightcore-mouse' && (
                  <span className="hidden xl:inline-flex items-center gap-1 shrink-0">
                    {nightcoreMouseConfig?.enabled && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isActive ? 'bg-slate-950' : 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]'
                        }`}
                      />
                    )}
                    <span
                      className={`text-[9px] font-mono font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-md leading-none ${
                        isActive
                          ? 'bg-slate-950/20 text-slate-950'
                          : darkMode
                          ? 'bg-white/10 text-slate-200'
                          : 'bg-slate-200/90 text-slate-700'
                      }`}
                    >
                      BETA
                    </span>
                  </span>
                )}
                {tab.id === 'nightcore-mouse' && nightcoreMouseConfig?.enabled && (
                  <span
                    className={`xl:hidden w-1.5 h-1.5 rounded-full shrink-0 ${
                      isActive ? 'bg-slate-950' : 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div style={subpageContainerStyle} className="space-y-3.5 md:space-y-8">
      {displayedSettingsTab === 'general' && (
      <div className="space-y-3.5 md:space-y-8">

      {/* Top Inline Row: Compact Appearance & Low-End Mode */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-3">
        {/* Theme: Dark or Light */}
        <div className="liquid-glass overflow-hidden rounded-xl px-3 py-2.5 md:px-4 md:py-3 shadow-md flex items-center justify-between gap-2.5">
          <h3
            className={`text-xs md:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap ${
              darkMode ? 'text-slate-100' : 'text-slate-900'
            }`}
          >
            {darkMode ? (
              <Moon className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
            ) : (
              <Sun className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
            )}
            <span>Appearance</span>
          </h3>

          <div
            className={`inline-flex items-center gap-0.5 p-0.5 rounded-lg border shrink-0 ${
              darkMode ? 'bg-slate-900 border-white/10' : 'bg-slate-100 border-slate-300'
            }`}
          >
            <button
              type="button"
              onClick={() => onToggleDarkMode(false)}
              style={
                !darkMode
                  ? {
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      color: '#0f172a',
                    }
                  : {}
              }
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
                !darkMode
                  ? 'shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Sun className="w-3 h-3 shrink-0" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleDarkMode(true)}
              style={
                darkMode
                  ? {
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      color: '#0f172a',
                    }
                  : {}
              }
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
                darkMode
                  ? 'shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Moon className="w-3 h-3 shrink-0" />
              <span>Dark</span>
            </button>
          </div>
        </div>

        {/* Low-End Mode (Compact) */}
        <div
          className="liquid-glass overflow-hidden rounded-xl px-3 py-2.5 md:px-4 md:py-3 shadow-md flex flex-col justify-center gap-2 border"
          style={{
            borderColor: lowEndMode
              ? `${activePalette.primary}60`
              : darkMode
              ? 'rgba(255,255,255,0.12)'
              : 'rgba(148,163,184,0.34)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Gauge className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
              <h3
                className={`text-xs md:text-sm font-bold whitespace-nowrap ${
                  darkMode ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                Low-End Mode
              </h3>
              <span
                className="px-1 py-0.2 rounded text-[9px] font-mono font-bold uppercase border shrink-0"
                style={{
                  backgroundColor: `${activePalette.primary}18`,
                  borderColor: `${activePalette.primary}45`,
                  color: darkMode ? '#ffffff' : activePalette.primary,
                }}
              >
                Beta
              </span>
              {hardwareReport.isLowEnd && !lowEndMode && (
                <span className="text-[10px] text-amber-400 font-medium truncate hidden sm:inline">
                  · Rec.
                </span>
              )}
            </div>

            <div
              role="group"
              aria-label="Low-End Mode"
              className={`inline-flex items-center gap-0.5 p-0.5 rounded-lg border shrink-0 ${
                darkMode ? 'bg-slate-900 border-white/10' : 'bg-slate-100 border-slate-300'
              }`}
            >
              <button
                type="button"
                aria-pressed={!lowEndMode}
                onClick={() => setLowEndMode(false)}
                style={
                  !lowEndMode
                    ? {
                        background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        color: '#0f172a',
                      }
                    : {}
                }
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                  !lowEndMode
                    ? 'shadow-xs'
                    : darkMode
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Off
              </button>
              <button
                type="button"
                aria-pressed={lowEndMode}
                onClick={() => setLowEndMode(true)}
                style={
                  lowEndMode
                    ? {
                        background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        color: '#0f172a',
                      }
                    : {}
                }
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                  lowEndMode
                    ? 'shadow-xs'
                    : darkMode
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                On
              </button>
            </div>
          </div>

          <div
            className={`pt-1.5 border-t flex items-center justify-between gap-2 text-[10.5px] ${
              darkMode ? 'border-white/10' : 'border-slate-200/80'
            }`}
          >
            <button
              type="button"
              onClick={openGpuHardwarePrompt}
              className={`px-2 py-0.5 rounded-md border font-medium flex items-center gap-1 transition cursor-pointer ${
                darkMode
                  ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                  : 'bg-slate-50 border-slate-300/80 text-slate-700 hover:bg-slate-100'
              }`}
              title="Re-run GPU hardware check"
            >
              <Cpu className="w-3 h-3 shrink-0" style={{ color: activePalette.primary }} />
              <span>
                {gpuTierChoice === 'nasa-gpu'
                  ? 'NASA PC'
                  : gpuTierChoice === 'integrated-laptop'
                  ? 'Standard GPU'
                  : 'GPU Check'}
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={fpsOverlayEnabled}
              aria-label="Toggle live FPS overlay HUD"
              onClick={() => setFpsOverlayEnabled(!fpsOverlayEnabled)}
              className={`px-2 py-0.5 rounded-md border font-medium flex items-center gap-1 transition cursor-pointer ${
                fpsOverlayEnabled
                  ? 'text-slate-950 font-bold border-transparent shadow-xs'
                  : darkMode
                  ? 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                  : 'bg-slate-100 border-slate-300 text-slate-600 hover:text-slate-900'
              }`}
              style={
                fpsOverlayEnabled
                  ? { background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})` }
                  : undefined
              }
            >
              <Activity className="w-3 h-3 shrink-0" />
              <span>FPS: {fpsOverlayEnabled ? 'On' : 'Off'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Curated Color Palettes + Gradient/Solid Slider + Make Your Own Custom Theme */}
      <div className="liquid-glass overflow-hidden rounded-2xl p-3.5 md:p-6 shadow-xl flex flex-col gap-2.5 md:gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <h3
            className={`text-sm md:text-base font-bold flex items-center gap-2 min-w-0 ${
              darkMode ? 'text-slate-100' : 'text-slate-900'
            }`}
          >
            <Palette className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" style={{ color: activePalette.primary }} />
            <span className="truncate">Color Themes &amp; Custom Palette</span>
          </h3>

          <div className="flex items-center gap-2 shrink-0">
            {/* Interactable Icon-Only Gradient <-> Solid Switcher Button */}
            <motion.button
              type="button"
              whileHover={{ scale: 1.07 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => handleSwitchPaletteFinish(paletteFinishTab !== 'solid')}
              title={
                paletteFinishTab === 'solid'
                  ? 'Solid mode active — click to switch to Gradient themes'
                  : 'Gradient mode active — click to switch to Solid themes'
              }
              aria-label={
                paletteFinishTab === 'solid'
                  ? 'Switch to Gradient themes'
                  : 'Switch to Solid themes'
              }
              aria-pressed={paletteFinishTab === 'solid'}
              style={{
                borderColor: `${activePalette.primary}55`,
                backgroundColor: darkMode ? 'rgba(15, 23, 42, 0.85)' : 'rgba(248, 250, 252, 0.95)',
                boxShadow: `0 0 14px ${activePalette.primary}22`,
              }}
              className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer relative overflow-hidden transition-colors"
            >
              <motion.span
                key={paletteFinishTab}
                initial={{ opacity: 0, rotate: -35, scale: 0.7 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="flex items-center justify-center"
              >
                {paletteFinishTab === 'solid' ? (
                  <svg
                    data-icon-preserve="true"
                    viewBox="0 0 24 24"
                    className="w-4 h-4"
                    fill="none"
                    aria-hidden="true"
                  >
                    <rect
                      x="4"
                      y="4"
                      width="16"
                      height="16"
                      rx="5"
                      fill={getReadableAccentTextColor(activePalette.primary, darkMode) === '#0f172a' ? '#0f172a' : activePalette.primary}
                      stroke={darkMode ? 'rgba(255,255,255,0.45)' : 'rgba(15,23,42,0.35)'}
                      strokeWidth="1.5"
                    />
                  </svg>
                ) : (
                  <svg
                    data-icon-preserve="true"
                    viewBox="0 0 24 24"
                    className="w-4 h-4"
                    fill="none"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="aether-toggle-grad-icon" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor={activePalette.primary} />
                        <stop offset="100%" stopColor={activePalette.accent} />
                      </linearGradient>
                    </defs>
                    <circle
                      cx="9.5"
                      cy="9.5"
                      r="5.5"
                      fill="url(#aether-toggle-grad-icon)"
                      fillOpacity="0.92"
                    />
                    <circle
                      cx="14.5"
                      cy="14.5"
                      r="5.5"
                      fill={activePalette.accent}
                      fillOpacity="0.55"
                      stroke={darkMode ? 'rgba(255,255,255,0.65)' : 'rgba(15,23,42,0.35)'}
                      strokeWidth="1.3"
                    />
                  </svg>
                )}
              </motion.span>
            </motion.button>
          </div>
        </div>

        {paletteFinishTab === 'gradient' ? (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 md:gap-3.5 pt-1 md:pt-2">
              {PALETTES.map((pal) => {
                const isSelected = activePaletteId === pal.id;
                const isOled = pal.id === 'oled-gradient';
                if (isOled) {
                  return (
                    <motion.button
                      key={pal.id}
                      type="button"
                      whileHover={{ scale: 1.025, y: -2 }}
                      whileTap={{ scale: 0.975 }}
                      onClick={() => {
                        setEditingSavedPaletteId(null);
                        onSelectPalette(pal.id);
                      }}
                      style={{
                        backgroundColor: '#000000',
                        borderColor: isSelected ? '#38bdf8' : 'rgba(255,255,255,0.22)',
                        boxShadow: isSelected
                          ? '0 0 22px rgba(56, 189, 248, 0.35), inset 0 0 18px rgba(56, 189, 248, 0.14)'
                          : '0 6px 20px rgba(0, 0, 0, 0.5)',
                      }}
                      className={`relative overflow-hidden text-left p-2.5 md:p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between group ${
                        isSelected ? 'ring-1 ring-offset-1 ring-sky-300/70' : ''
                      }`}
                    >
                      <motion.span
                        aria-hidden="true"
                        animate={{ x: ['-120%', '220%'] }}
                        transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut', repeatDelay: 0.8 }}
                        className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12 opacity-40"
                        style={{
                          background: 'linear-gradient(90deg, transparent, rgba(56, 189, 248, 0.28), rgba(255,255,255,0.18), transparent)',
                        }}
                      />
                      <div className="relative z-10 flex items-center gap-2 md:gap-3 min-w-0">
                        <div className="relative w-7 h-7 md:w-10 md:h-10 rounded-lg md:rounded-xl shrink-0 border border-white/30 bg-black flex items-center justify-center overflow-hidden shadow-inner">
                          <motion.span
                            aria-hidden="true"
                            animate={{ rotate: 360 }}
                            transition={{ duration: 5, repeat: Infinity, ease: 'linear' }}
                            className="absolute -inset-1 opacity-75"
                            style={{
                              background: 'conic-gradient(from 0deg, transparent 0%, #38bdf8 30%, #e2e8f0 55%, transparent 80%)',
                            }}
                          />
                          <span className="relative w-[82%] h-[82%] rounded-[7px] md:rounded-[9px] bg-black flex items-center justify-center text-white">
                            {isSelected ? (
                              <Check className="w-3.5 h-3.5 md:w-4 md:h-4 stroke-[3] text-sky-300" data-icon-preserve="true" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-sky-300" data-icon-preserve="true" />
                            )}
                          </span>
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <h4 className="text-[11px] md:text-xs font-bold truncate text-white">
                              {pal.name}
                            </h4>
                            <span className="hidden sm:inline-block text-[9px] font-mono uppercase px-1.5 py-0.5 rounded-full border border-sky-400/45 bg-sky-500/15 text-sky-200 shrink-0">
                              OLED
                            </span>
                          </div>
                          <p className="hidden md:block text-[10px] truncate text-slate-400">
                            {pal.description}
                          </p>
                        </div>
                      </div>
                      <div className="relative z-10 hidden sm:flex items-center gap-1.5 pl-2 shrink-0">
                        <motion.span
                          animate={{ opacity: [0.45, 1, 0.45], scale: [0.9, 1.15, 0.9] }}
                          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                          className="w-2.5 h-2.5 rounded-full border border-white/40"
                          style={{ background: 'linear-gradient(135deg, #e2e8f0, #38bdf8)' }}
                        />
                      </div>
                    </motion.button>
                  );
                }

                return (
                  <div
                    key={pal.id}
                    onClick={() => {
                      setEditingSavedPaletteId(null);
                      onSelectPalette(pal.id);
                    }}
                    style={
                      isSelected
                        ? {
                            borderColor: pal.primary,
                            backgroundColor: darkMode ? `${pal.primary}18` : `${pal.primary}15`,
                            boxShadow: `0 0 16px ${pal.primary}30`,
                          }
                        : {}
                    }
                    className={`p-2.5 md:p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between group liquid-glass-tile ${
                      isSelected ? 'ring-1 ring-offset-1 ring-amber-400/50' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 md:gap-3 min-w-0">
                      {/* Color Swatch */}
                      <div
                        className="w-7 h-7 md:w-10 md:h-10 rounded-lg md:rounded-xl shrink-0 shadow-md border border-white/30 flex items-center justify-center text-white"
                        style={{
                          background: `linear-gradient(135deg, ${pal.primary}, ${pal.accent})`,
                        }}
                      >
                        {isSelected && <Check className="w-4 h-4 md:w-5 md:h-5 drop-shadow-md stroke-[3]" />}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <h4
                          className={`text-[11px] md:text-xs font-bold truncate ${
                            isSelected
                              ? darkMode
                                ? 'text-white'
                                : 'text-slate-900'
                              : darkMode
                              ? 'text-slate-200 group-hover:text-white'
                              : 'text-slate-800 group-hover:text-slate-950'
                          }`}
                        >
                          {pal.name}
                        </h4>
                        <p className={`hidden md:block text-[10px] truncate ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                          {pal.description}
                        </p>
                      </div>
                    </div>

                    <div className="hidden sm:flex items-center gap-1.5 pl-2 shrink-0">
                      <span
                        className="w-3 h-3 rounded-full border border-white/20"
                        style={{ backgroundColor: pal.primary }}
                        title="Primary"
                      />
                      <span
                        className="w-3 h-3 rounded-full border border-white/20"
                        style={{ backgroundColor: pal.accent }}
                        title="Accent"
                      />
                    </div>
                  </div>
                );
              })}

              {/* User-Saved Custom Gradient Palettes */}
              {savedCustomPalettes.map((savedPal) => {
                const savedPalId = `custom:${savedPal.id}` as ColorPaletteId;
                const isSelected = activePaletteId === savedPalId;
                return (
                  <div
                    key={savedPal.id}
                    onClick={() => {
                      onSelectPalette(savedPalId);
                      setEditingSavedPaletteId(savedPal.id);
                    }}
                    style={
                      isSelected
                        ? {
                            borderColor: savedPal.primary,
                            backgroundColor: darkMode ? `${savedPal.primary}18` : `${savedPal.primary}15`,
                            boxShadow: `0 0 18px ${savedPal.primary}35`,
                          }
                        : {}
                    }
                    className={`p-2.5 md:p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between group liquid-glass-tile ${
                      isSelected ? 'ring-1 ring-offset-1 ring-white/40' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 md:gap-3 min-w-0">
                      <div
                        className="w-7 h-7 md:w-10 md:h-10 rounded-lg md:rounded-xl shrink-0 shadow-md border border-white/30 flex items-center justify-center text-white"
                        style={{
                          background: `linear-gradient(135deg, ${savedPal.primary}, ${savedPal.accent})`,
                        }}
                      >
                        {isSelected && <Check className="w-4 h-4 md:w-5 md:h-5 drop-shadow-md stroke-[3]" />}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <h4
                            className={`text-[11px] md:text-xs font-bold truncate ${
                              isSelected
                                ? darkMode
                                  ? 'text-white'
                                  : 'text-slate-900'
                                : darkMode
                                ? 'text-slate-200 group-hover:text-white'
                                : 'text-slate-800 group-hover:text-slate-950'
                            }`}
                          >
                            {savedPal.name || 'Saved Palette'}
                          </h4>
                          <span
                            className="hidden sm:inline-block text-[9px] font-mono uppercase px-1.5 py-0.5 rounded-full border shrink-0"
                            style={{
                              borderColor: `${savedPal.primary}50`,
                              color: darkMode ? '#ffffff' : savedPal.primary,
                              backgroundColor: `${savedPal.primary}18`,
                            }}
                          >
                            Saved
                          </span>
                        </div>
                        <p className={`hidden md:block text-[10px] font-mono truncate ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                          {savedPal.primary.toUpperCase()} · {savedPal.accent.toUpperCase()}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 pl-1.5 shrink-0">
                      <div className="hidden lg:flex items-center gap-1 mr-1 group-hover:hidden">
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/25"
                          style={{ backgroundColor: savedPal.primary }}
                          title="Primary"
                        />
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/25"
                          style={{ backgroundColor: savedPal.accent }}
                          title="Accent"
                        />
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/25"
                          style={{ backgroundColor: savedPal.bgDark }}
                          title="Canvas Dark Base"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateCustomPalette(
                            {
                              name: savedPal.name,
                              primary: savedPal.primary,
                              accent: savedPal.accent,
                              bgDark: savedPal.bgDark,
                            },
                            false
                          );
                          setEditingSavedPaletteId(savedPal.id);
                          setIsCustomBuilderOpen(true);
                          onSelectPalette(savedPalId);
                        }}
                        title="Edit saved palette"
                        aria-label={`Edit ${savedPal.name}`}
                        className={`p-1.5 rounded-lg border transition cursor-pointer opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 ${
                          darkMode
                            ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/15'
                            : 'border-slate-300 bg-white/80 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      {onDeleteSavedCustomPalette && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteSavedCustomPalette(savedPal.id);
                            if (editingSavedPaletteId === savedPal.id) {
                              setEditingSavedPaletteId(null);
                            }
                          }}
                          title="Delete saved palette"
                          aria-label={`Delete ${savedPal.name}`}
                          className={`p-1.5 rounded-lg border transition cursor-pointer opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 ${
                            darkMode
                              ? 'border-rose-400/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/25'
                              : 'border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100'
                          }`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Custom Gradient Studio Draft Card — expands cleanly to fill the row (3 whole blocks when 0 saved) */}
              {(() => {
                const isCustomSelected = activePaletteId === 'custom';
                const savedCount = savedCustomPalettes.length;
                const smSpanClass = savedCount % 2 === 0 ? 'col-span-2' : 'col-span-1';
                const lgSpanClass =
                  savedCount % 3 === 0
                    ? 'lg:col-span-3'
                    : savedCount % 3 === 1
                    ? 'lg:col-span-2'
                    : 'lg:col-span-1';
                return (
                  <div
                    onClick={() => {
                      setEditingSavedPaletteId(null);
                      onSelectPalette('custom');
                      setIsCustomBuilderOpen(true);
                    }}
                    style={
                      isCustomSelected
                        ? {
                            borderColor: customPaletteConfig.primary,
                            backgroundColor: darkMode
                              ? `${customPaletteConfig.primary}18`
                              : `${customPaletteConfig.primary}15`,
                            boxShadow: `0 0 18px ${customPaletteConfig.primary}35`,
                          }
                        : {}
                    }
                    className={`${smSpanClass} ${lgSpanClass} p-2.5 md:p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between group liquid-glass-tile ${
                      isCustomSelected ? 'ring-1 ring-offset-1 ring-white/40' : 'border-dashed'
                    }`}
                  >
                    <div className="flex items-center gap-2 md:gap-3 min-w-0">
                      <div
                        className="w-7 h-7 md:w-10 md:h-10 rounded-lg md:rounded-xl shrink-0 shadow-md border border-white/30 flex items-center justify-center text-white"
                        style={{
                          background: `linear-gradient(135deg, ${customPaletteConfig.primary}, ${customPaletteConfig.accent})`,
                        }}
                      >
                        {isCustomSelected ? (
                          <Check className="w-4 h-4 md:w-5 md:h-5 drop-shadow-md stroke-[3]" />
                        ) : (
                          <Wand2 className="w-3.5 h-3.5 md:w-4 md:h-4 drop-shadow-md" />
                        )}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <h4
                            className={`text-[11px] md:text-xs font-bold truncate ${
                              isCustomSelected
                                ? darkMode
                                  ? 'text-white'
                                  : 'text-slate-900'
                                : darkMode
                                ? 'text-slate-200 group-hover:text-white'
                                : 'text-slate-800 group-hover:text-slate-950'
                            }`}
                          >
                            {customPaletteConfig.name || 'Custom Studio'}
                          </h4>
                          <span
                            className="hidden sm:inline-block text-[9px] font-mono uppercase px-1.5 py-0.5 rounded-full border shrink-0"
                            style={{
                              borderColor: `${customPaletteConfig.primary}50`,
                              color: darkMode ? '#ffffff' : customPaletteConfig.primary,
                              backgroundColor: `${customPaletteConfig.primary}18`,
                            }}
                          >
                            Studio
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="hidden sm:flex items-center gap-1.5 pl-2 shrink-0">
                      <span
                        className="w-3 h-3 rounded-full border border-white/25"
                        style={{ backgroundColor: customPaletteConfig.primary }}
                        title="Custom Primary"
                      />
                      <span
                        className="w-3 h-3 rounded-full border border-white/25"
                        style={{ backgroundColor: customPaletteConfig.accent }}
                        title="Custom Accent"
                      />
                      <span
                        className="w-3 h-3 rounded-full border border-white/25"
                        style={{ backgroundColor: customPaletteConfig.bgDark }}
                        title="Custom Dark Canvas"
                      />
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Custom Gradient Palette Builder Studio */}
            {(isCustomBuilderOpen || activePaletteId === 'custom' || activePaletteId.startsWith('custom:')) && (
              <div
                className={`mt-1.5 md:mt-2 p-3.5 md:p-5 rounded-xl md:rounded-2xl border space-y-3 md:space-y-4 transition-colors ${
                  darkMode
                    ? 'bg-slate-950/60 border-white/10'
                    : 'bg-white/80 border-slate-200/90 shadow-sm'
                }`}
                style={{
                  borderColor: `${customPaletteConfig.primary}45`,
                }}
              >
                <div
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b ${
                    darkMode ? 'border-white/10' : 'border-slate-200/90'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-white shadow-sm"
                      style={{
                        background: `linear-gradient(135deg, ${customPaletteConfig.primary}, ${customPaletteConfig.accent})`,
                      }}
                    >
                      <Wand2 className="w-4 h-4" />
                    </div>
                      <h4 className={`text-xs font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                        Custom Palette Studio
                      </h4>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activePaletteId !== 'custom' && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCustomPalette(
                            {
                              name: `${activePalette.name.split(' ')[0]} Remix`,
                              primary: activePalette.primary,
                              accent: activePalette.accent,
                              bgDark: activePalette.bgDark,
                            },
                            true
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                          darkMode
                            ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                        title="Copy currently active preset colors into your custom palette"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Clone Current</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const hue = Math.floor(Math.random() * 360);
                        const hue2 = (hue + 38 + Math.floor(Math.random() * 45)) % 360;
                        const hslToHex = (h: number, s: number, l: number) => {
                          s /= 100;
                          l /= 100;
                          const a = s * Math.min(l, 1 - l);
                          const f = (n: number) => {
                            const k = (n + h / 30) % 12;
                            const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
                            return Math.round(255 * color)
                              .toString(16)
                              .padStart(2, '0');
                          };
                          return `#${f(0)}${f(8)}${f(4)}`;
                        };
                        onUpdateCustomPalette(
                          {
                            primary: hslToHex(hue, 84, 58),
                            accent: hslToHex(hue2, 82, 56),
                            bgDark: hslToHex(hue, 38, 6),
                          },
                          true
                        );
                      }}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                        darkMode
                          ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                      title="Generate a fresh harmonious color combination"
                    >
                      <Shuffle className="w-3 h-3" />
                      <span>Randomize</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 md:gap-4">
                  {/* Theme Name */}
                  <div className="space-y-1.5">
                    <label className={`block text-[11px] font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                      Theme Name
                    </label>
                    <input
                      type="text"
                      maxLength={28}
                      value={customPaletteConfig.name}
                      onChange={(e) => onUpdateCustomPalette({ name: e.target.value }, true)}
                      placeholder="My Custom Theme"
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-medium focus:outline-none focus:ring-2 ${
                        darkMode
                          ? 'bg-slate-900/80 border-white/15 text-white focus:ring-white/20'
                          : 'bg-white border-slate-300 text-slate-900 focus:ring-slate-300'
                      }`}
                    />
                  </div>

                  {/* Primary Color Picker */}
                  <div className="space-y-1.5">
                    <label className={`block text-[11px] font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                      Primary Color
                    </label>
                    <div
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${
                        darkMode ? 'bg-slate-900/80 border-white/15' : 'bg-white border-slate-300'
                      }`}
                    >
                      <input
                        type="color"
                        value={customPaletteConfig.primary}
                        onChange={(e) => onUpdateCustomPalette({ primary: e.target.value }, true)}
                        className="w-7 h-7 rounded-lg border-0 bg-transparent cursor-pointer shrink-0 p-0"
                        aria-label="Pick primary color"
                      />
                      <input
                        type="text"
                        value={customPaletteConfig.primary.toUpperCase()}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                            onUpdateCustomPalette({ primary: val }, true);
                          } else if (/^#[0-9A-Fa-f]{0,6}$/.test(val)) {
                            onUpdateCustomPalette({ primary: val }, false);
                          }
                        }}
                        className={`w-full bg-transparent text-xs font-mono focus:outline-none ${
                          darkMode ? 'text-slate-100' : 'text-slate-900'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Accent Color Picker */}
                  <div className="space-y-1.5">
                    <label className={`block text-[11px] font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                      Accent Color
                    </label>
                    <div
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${
                        darkMode ? 'bg-slate-900/80 border-white/15' : 'bg-white border-slate-300'
                      }`}
                    >
                      <input
                        type="color"
                        value={customPaletteConfig.accent}
                        onChange={(e) => onUpdateCustomPalette({ accent: e.target.value }, true)}
                        className="w-7 h-7 rounded-lg border-0 bg-transparent cursor-pointer shrink-0 p-0"
                        aria-label="Pick accent color"
                      />
                      <input
                        type="text"
                        value={customPaletteConfig.accent.toUpperCase()}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                            onUpdateCustomPalette({ accent: val }, true);
                          } else if (/^#[0-9A-Fa-f]{0,6}$/.test(val)) {
                            onUpdateCustomPalette({ accent: val }, false);
                          }
                        }}
                        className={`w-full bg-transparent text-xs font-mono focus:outline-none ${
                          darkMode ? 'text-slate-100' : 'text-slate-900'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Dark Canvas Base Picker */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className={`text-[11px] font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                        Canvas Dark Base
                      </label>
                      <div className="flex items-center gap-1">
                        {['#090d16', '#050507', '#060b19', '#12081c'].map((bgHex) => (
                          <button
                            key={bgHex}
                            type="button"
                            onClick={() => onUpdateCustomPalette({ bgDark: bgHex }, true)}
                            className="w-3.5 h-3.5 rounded-full border border-white/30 cursor-pointer hover:scale-110 transition-transform"
                            style={{ backgroundColor: bgHex }}
                            title={`Set base ${bgHex}`}
                          />
                        ))}
                      </div>
                    </div>
                    <div
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${
                        darkMode ? 'bg-slate-900/80 border-white/15' : 'bg-white border-slate-300'
                      }`}
                    >
                      <input
                        type="color"
                        value={customPaletteConfig.bgDark}
                        onChange={(e) => onUpdateCustomPalette({ bgDark: e.target.value }, true)}
                        className="w-7 h-7 rounded-lg border-0 bg-transparent cursor-pointer shrink-0 p-0"
                        aria-label="Pick dark background base color"
                      />
                      <input
                        type="text"
                        value={customPaletteConfig.bgDark.toUpperCase()}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                            onUpdateCustomPalette({ bgDark: val }, true);
                          } else if (/^#[0-9A-Fa-f]{0,6}$/.test(val)) {
                            onUpdateCustomPalette({ bgDark: val }, false);
                          }
                        }}
                        className={`w-full bg-transparent text-xs font-mono focus:outline-none ${
                          darkMode ? 'text-slate-100' : 'text-slate-900'
                        }`}
                      />
                    </div>
                  </div>
                </div>

                {/* Custom Cursor Color Override */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <MousePointer className="w-3.5 h-3.5 shrink-0" style={{ color: customPaletteConfig.cursorColor || customPaletteConfig.primary }} />
                    <span className={`text-[11px] font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                      Cursor Color
                    </span>
                    <span className={`text-[10.5px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      {customPaletteConfig.cursorColor ? 'Custom override active' : 'Synced with theme colors'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div
                      className={`flex items-center gap-2 px-2.5 py-1 rounded-xl border ${
                        darkMode ? 'bg-slate-900/80 border-white/15' : 'bg-white border-slate-300'
                      }`}
                    >
                      <input
                        type="color"
                        value={
                          customPaletteConfig.cursorColor && /^#[0-9A-Fa-f]{6}$/.test(customPaletteConfig.cursorColor)
                            ? customPaletteConfig.cursorColor
                            : customPaletteConfig.primary
                        }
                        onChange={(e) => onUpdateCustomPalette({ cursorColor: e.target.value }, true)}
                        className="w-6 h-6 rounded-md border-0 bg-transparent cursor-pointer shrink-0 p-0"
                        aria-label="Pick custom cursor color"
                      />
                      <input
                        type="text"
                        value={(customPaletteConfig.cursorColor || customPaletteConfig.primary).toUpperCase()}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                            onUpdateCustomPalette({ cursorColor: val }, true);
                          } else if (/^#[0-9A-Fa-f]{0,6}$/.test(val)) {
                            onUpdateCustomPalette({ cursorColor: val }, false);
                          }
                        }}
                        className={`w-[72px] bg-transparent text-xs font-mono focus:outline-none ${
                          darkMode ? 'text-slate-100' : 'text-slate-900'
                        }`}
                      />
                    </div>
                    {customPaletteConfig.cursorColor && (
                      <button
                        type="button"
                        onClick={() => onUpdateCustomPalette({ cursorColor: undefined, cursorAccent: undefined }, true)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[10.5px] font-semibold transition cursor-pointer ${
                          darkMode
                            ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                        title="Sync cursor color back to theme primary & accent"
                      >
                        Reset to Theme
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Gradient & Surface Preview */}
                <div
                  className="rounded-xl p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  style={{
                    backgroundColor: darkMode ? customPaletteConfig.bgDark : '#f8fafc',
                    borderColor: `${customPaletteConfig.primary}45`,
                  }}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="h-7 w-24 rounded-lg shadow-sm border border-white/25"
                      style={{
                        background: `linear-gradient(135deg, ${customPaletteConfig.primary}, ${customPaletteConfig.accent})`,
                      }}
                    />
                    <span className={`text-xs font-medium ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                      Live preview
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                    {paletteSaveFeedback && (
                      <span className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1 px-2">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {paletteSaveFeedback}
                      </span>
                    )}
                    {onSaveCustomPalette && editingSavedPaletteId && (
                      <button
                        type="button"
                        onClick={() => {
                          const updatedId = onSaveCustomPalette(customPaletteConfig, editingSavedPaletteId);
                          if (typeof updatedId === 'string') setEditingSavedPaletteId(updatedId);
                          triggerPaletteSaveFeedback('Updated');
                        }}
                        className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-950 shadow-sm hover:opacity-90 transition cursor-pointer flex items-center gap-1.5"
                        style={{
                          background: `linear-gradient(135deg, ${customPaletteConfig.primary}, ${customPaletteConfig.accent})`,
                        }}
                      >
                        <Save className="w-3.5 h-3.5" />
                        Update Saved
                      </button>
                    )}
                    {onSaveCustomPalette && (
                      <button
                        type="button"
                        onClick={() => {
                          const newId = onSaveCustomPalette(customPaletteConfig);
                          if (typeof newId === 'string') setEditingSavedPaletteId(newId);
                          triggerPaletteSaveFeedback('Saved to themes');
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold shadow-sm transition cursor-pointer flex items-center gap-1.5 ${
                          editingSavedPaletteId
                            ? darkMode
                              ? 'border border-white/20 bg-white/10 text-white hover:bg-white/15'
                              : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                            : 'text-slate-950 hover:opacity-90'
                        }`}
                        style={
                          editingSavedPaletteId
                            ? undefined
                            : {
                                background: `linear-gradient(135deg, ${customPaletteConfig.primary}, ${customPaletteConfig.accent})`,
                              }
                        }
                      >
                        {editingSavedPaletteId ? <Plus className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                        {editingSavedPaletteId ? 'Save as New' : 'Save Palette'}
                      </button>
                    )}
                    {activePaletteId === 'custom' ? (
                      <span
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                          darkMode ? 'border-white/15 bg-white/5 text-slate-200' : 'border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        Live Draft
                      </span>
                    ) : activePaletteId.startsWith('custom:') ? (
                      <span
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                          darkMode ? 'border-white/15 bg-white/5 text-slate-200' : 'border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        Active Saved
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectPalette('custom')}
                        className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-950 shadow-sm hover:opacity-90 transition cursor-pointer"
                        style={{
                          background: `linear-gradient(135deg, ${customPaletteConfig.primary}, ${customPaletteConfig.accent})`,
                        }}
                      >
                        Apply Draft
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Solid Mode: 11 Solid Themes + Saved Solid Theme Saver + Custom Solid Creator */}
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 md:gap-3.5 pt-1 md:pt-2">
              {SOLID_PALETTES.map((pal) => {
                const isSelected = activePaletteId === pal.id;
                const isOled = pal.id === 'oled-solid';
                if (isOled) {
                  return (
                    <motion.button
                      key={pal.id}
                      type="button"
                      whileHover={{ scale: 1.025, y: -2 }}
                      whileTap={{ scale: 0.975 }}
                      onClick={() => {
                        setEditingSavedSolidPaletteId(null);
                        onSelectPalette(pal.id);
                      }}
                      style={{
                        backgroundColor: '#000000',
                        borderColor: isSelected ? '#ffffff' : 'rgba(255,255,255,0.22)',
                        boxShadow: isSelected
                          ? '0 0 22px rgba(255, 255, 255, 0.28), inset 0 0 18px rgba(255, 255, 255, 0.08)'
                          : '0 6px 20px rgba(0, 0, 0, 0.5)',
                      }}
                      className={`relative overflow-hidden text-left p-2.5 md:p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between group ${
                        isSelected ? 'ring-1 ring-offset-1 ring-white/80' : ''
                      }`}
                    >
                      <motion.span
                        aria-hidden="true"
                        animate={{ x: ['-120%', '220%'] }}
                        transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut', repeatDelay: 0.9 }}
                        className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12 opacity-30"
                        style={{
                          background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.26), transparent)',
                        }}
                      />
                      <div className="relative z-10 flex items-center gap-2 md:gap-3 min-w-0">
                        <div className="relative w-7 h-7 md:w-10 md:h-10 rounded-lg md:rounded-xl shrink-0 border border-white/40 bg-black flex items-center justify-center overflow-hidden shadow-inner">
                          <motion.span
                            aria-hidden="true"
                            animate={{ rotate: 360 }}
                            transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
                            className="absolute -inset-1 opacity-60"
                            style={{
                              background: 'conic-gradient(from 0deg, transparent 0%, #ffffff 35%, transparent 70%)',
                            }}
                          />
                          <span className="relative w-[82%] h-[82%] rounded-[7px] md:rounded-[9px] bg-black flex items-center justify-center text-white">
                            {isSelected ? (
                              <Check className="w-3.5 h-3.5 md:w-4 md:h-4 stroke-[3] text-white" data-icon-preserve="true" />
                            ) : (
                              <Moon className="w-3.5 h-3.5 text-white" data-icon-preserve="true" />
                            )}
                          </span>
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <h4 className="text-[11px] md:text-xs font-bold truncate text-white">
                              {pal.name}
                            </h4>
                            <span className="hidden sm:inline-block text-[9px] font-mono uppercase px-1.5 py-0.5 rounded-full border border-white/35 bg-white/10 text-white shrink-0">
                              OLED
                            </span>
                          </div>
                          <p className="hidden md:block text-[10px] truncate text-slate-400">
                            {pal.description}
                          </p>
                        </div>
                      </div>
                      <div className="relative z-10 hidden sm:flex items-center gap-1.5 pl-2 shrink-0">
                        <motion.span
                          animate={{ opacity: [0.5, 1, 0.5], scale: [0.9, 1.15, 0.9] }}
                          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                          className="w-2.5 h-2.5 rounded-full bg-white border border-white/60"
                        />
                      </div>
                    </motion.button>
                  );
                }

                return (
                  <div
                    key={pal.id}
                    onClick={() => {
                      setEditingSavedSolidPaletteId(null);
                      onSelectPalette(pal.id);
                    }}
                    style={
                      isSelected
                        ? {
                            borderColor: pal.primary,
                            backgroundColor: darkMode ? `${pal.primary}18` : `${pal.primary}15`,
                            boxShadow: `0 0 16px ${pal.primary}30`,
                          }
                        : {}
                    }
                    className={`p-2.5 md:p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between group liquid-glass-tile ${
                      isSelected ? 'ring-1 ring-offset-1 ring-white/50' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 md:gap-3 min-w-0">
                      <div
                        className="w-7 h-7 md:w-10 md:h-10 rounded-lg md:rounded-xl shrink-0 shadow-md border border-white/30 flex items-center justify-center text-white"
                        style={{ backgroundColor: pal.primary }}
                      >
                        {isSelected && <Check className="w-4 h-4 md:w-5 md:h-5 drop-shadow-md stroke-[3]" />}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <h4
                          className={`text-[11px] md:text-xs font-bold truncate ${
                            isSelected
                              ? darkMode
                                ? 'text-white'
                                : 'text-slate-900'
                              : darkMode
                              ? 'text-slate-200 group-hover:text-white'
                              : 'text-slate-800 group-hover:text-slate-950'
                          }`}
                        >
                          {pal.name}
                        </h4>
                        <p className={`hidden md:block text-[10px] truncate ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                          {pal.description}
                        </p>
                      </div>
                    </div>

                    <div className="hidden sm:flex items-center gap-1.5 pl-2 shrink-0">
                      <span
                        className="w-3 h-3 rounded-full border border-white/25"
                        style={{ backgroundColor: pal.primary }}
                        title={`Solid ${pal.primary}`}
                      />
                    </div>
                  </div>
                );
              })}

              {/* 1 Saved Solid Theme Slot Card(s) */}
              {savedCustomSolidPalettes.map((savedPal) => {
                const savedPalId = `custom-solid:${savedPal.id}` as ColorPaletteId;
                const isSelected = activePaletteId === savedPalId;
                return (
                  <div
                    key={savedPal.id}
                    onClick={() => {
                      onSelectPalette(savedPalId);
                      setEditingSavedSolidPaletteId(savedPal.id);
                    }}
                    style={
                      isSelected
                        ? {
                            borderColor: savedPal.primary,
                            backgroundColor: darkMode ? `${savedPal.primary}18` : `${savedPal.primary}15`,
                            boxShadow: `0 0 18px ${savedPal.primary}35`,
                          }
                        : {}
                    }
                    className={`p-2.5 md:p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between group liquid-glass-tile ${
                      isSelected ? 'ring-1 ring-offset-1 ring-white/40' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 md:gap-3 min-w-0">
                      <div
                        className="w-7 h-7 md:w-10 md:h-10 rounded-lg md:rounded-xl shrink-0 shadow-md border border-white/30 flex items-center justify-center text-white"
                        style={{ backgroundColor: savedPal.primary }}
                      >
                        {isSelected && <Check className="w-4 h-4 md:w-5 md:h-5 drop-shadow-md stroke-[3]" />}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <h4
                            className={`text-[11px] md:text-xs font-bold truncate ${
                              isSelected
                                ? darkMode
                                  ? 'text-white'
                                  : 'text-slate-900'
                                : darkMode
                                ? 'text-slate-200 group-hover:text-white'
                                : 'text-slate-800 group-hover:text-slate-950'
                            }`}
                          >
                            {savedPal.name || 'Saved Solid Theme'}
                          </h4>
                          <span
                            className="hidden sm:inline-block text-[9px] font-mono uppercase px-1.5 py-0.5 rounded-full border shrink-0"
                            style={{
                              borderColor: `${savedPal.primary}50`,
                              color: darkMode ? '#ffffff' : savedPal.primary,
                              backgroundColor: `${savedPal.primary}18`,
                            }}
                          >
                            Saved
                          </span>
                        </div>
                        <p className={`hidden md:block text-[10px] font-mono truncate ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                          SOLID · {savedPal.primary.toUpperCase()}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 pl-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateCustomSolidPalette?.(
                            {
                              name: savedPal.name,
                              primary: savedPal.primary,
                              accent: savedPal.primary,
                              bgDark: savedPal.bgDark,
                              isSolid: true,
                            },
                            false
                          );
                          setEditingSavedSolidPaletteId(savedPal.id);
                          setIsCustomBuilderOpen(true);
                          onSelectPalette(savedPalId);
                        }}
                        title="Edit saved solid theme"
                        aria-label={`Edit ${savedPal.name}`}
                        className={`p-1.5 rounded-lg border transition cursor-pointer opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 ${
                          darkMode
                            ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/15'
                            : 'border-slate-300 bg-white/80 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      {onDeleteSavedCustomSolidPalette && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteSavedCustomSolidPalette(savedPal.id);
                            if (editingSavedSolidPaletteId === savedPal.id) {
                              setEditingSavedSolidPaletteId(null);
                            }
                          }}
                          title="Delete saved solid theme"
                          aria-label={`Delete ${savedPal.name}`}
                          className={`p-1.5 rounded-lg border transition cursor-pointer opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 ${
                            darkMode
                              ? 'border-rose-400/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/25'
                              : 'border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100'
                          }`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* 1 Custom Solid Creator Card — expands cleanly to fill the row */}
              {(() => {
                const isCustomSolidSelected = activePaletteId === 'custom-solid';
                const savedSolidCount = savedCustomSolidPalettes.length;
                const smSpanClass = savedSolidCount % 2 === 0 ? 'col-span-2' : 'col-span-1';
                const lgSpanClass =
                  savedSolidCount % 3 === 0
                    ? 'lg:col-span-3'
                    : savedSolidCount % 3 === 1
                    ? 'lg:col-span-2'
                    : 'lg:col-span-1';
                return (
                  <div
                    onClick={() => {
                      setEditingSavedSolidPaletteId(null);
                      onSelectPalette('custom-solid');
                      setIsCustomBuilderOpen(true);
                    }}
                    style={
                      isCustomSolidSelected
                        ? {
                            borderColor: customSolidPaletteConfig.primary,
                            backgroundColor: darkMode
                              ? `${customSolidPaletteConfig.primary}18`
                              : `${customSolidPaletteConfig.primary}15`,
                            boxShadow: `0 0 18px ${customSolidPaletteConfig.primary}35`,
                          }
                        : {}
                    }
                    className={`${smSpanClass} ${lgSpanClass} p-2.5 md:p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between group liquid-glass-tile ${
                      isCustomSolidSelected ? 'ring-1 ring-offset-1 ring-white/40' : 'border-dashed'
                    }`}
                  >
                    <div className="flex items-center gap-2 md:gap-3 min-w-0">
                      <div
                        className="w-7 h-7 md:w-10 md:h-10 rounded-lg md:rounded-xl shrink-0 shadow-md border border-white/30 flex items-center justify-center text-white"
                        style={{ backgroundColor: customSolidPaletteConfig.primary }}
                      >
                        {isCustomSolidSelected ? (
                          <Check className="w-4 h-4 md:w-5 md:h-5 drop-shadow-md stroke-[3]" />
                        ) : (
                          <Wand2 className="w-3.5 h-3.5 md:w-4 md:h-4 drop-shadow-md" />
                        )}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <h4
                            className={`text-[11px] md:text-xs font-bold truncate ${
                              isCustomSolidSelected
                                ? darkMode
                                  ? 'text-white'
                                  : 'text-slate-900'
                                : darkMode
                                ? 'text-slate-200 group-hover:text-white'
                                : 'text-slate-800 group-hover:text-slate-950'
                            }`}
                          >
                            {customSolidPaletteConfig.name || 'Solid Studio'}
                          </h4>
                          <span
                            className="hidden sm:inline-block text-[9px] font-mono uppercase px-1.5 py-0.5 rounded-full border shrink-0"
                            style={{
                              borderColor: `${customSolidPaletteConfig.primary}50`,
                              color: darkMode ? '#ffffff' : customSolidPaletteConfig.primary,
                              backgroundColor: `${customSolidPaletteConfig.primary}18`,
                            }}
                          >
                            Creator
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="hidden sm:flex items-center gap-1.5 pl-2 shrink-0">
                      <span
                        className="w-3 h-3 rounded-full border border-white/25"
                        style={{ backgroundColor: customSolidPaletteConfig.primary }}
                        title="Custom Solid Hue"
                      />
                      <span
                        className="w-3 h-3 rounded-full border border-white/25"
                        style={{ backgroundColor: customSolidPaletteConfig.bgDark }}
                        title="Canvas Dark Base"
                      />
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Custom Solid Theme Creator & Solid Theme Saver Studio */}
            {(isCustomBuilderOpen ||
              activePaletteId === 'custom-solid' ||
              activePaletteId.startsWith('custom-solid:')) && (
              <div
                className={`mt-1.5 md:mt-2 p-3.5 md:p-5 rounded-xl md:rounded-2xl border space-y-3 md:space-y-4 transition-colors ${
                  darkMode
                    ? 'bg-slate-950/60 border-white/10'
                    : 'bg-white/80 border-slate-200/90 shadow-sm'
                }`}
                style={{
                  borderColor: `${customSolidPaletteConfig.primary}45`,
                }}
              >
                <div
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b ${
                    darkMode ? 'border-white/10' : 'border-slate-200/90'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-white shadow-sm"
                      style={{ backgroundColor: customSolidPaletteConfig.primary }}
                    >
                      <Wand2 className="w-4 h-4" />
                    </div>
                    <h4 className={`text-xs font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                      Custom Solid Studio &amp; Theme Saver
                    </h4>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activePaletteId !== 'custom-solid' && onUpdateCustomSolidPalette && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCustomSolidPalette(
                            {
                              name: `${activePalette.name.replace(/^Solid\s+/i, '')} Custom`,
                              primary: activePalette.primary,
                              accent: activePalette.primary,
                              bgDark: activePalette.bgDark,
                              isSolid: true,
                            },
                            true
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                          darkMode
                            ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                        title="Copy currently active solid color into your solid creator"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Clone Current</span>
                      </button>
                    )}

                    {onUpdateCustomSolidPalette && (
                      <button
                        type="button"
                        onClick={() => {
                          const hue = Math.floor(Math.random() * 360);
                          const hslToHex = (h: number, s: number, l: number) => {
                            s /= 100;
                            l /= 100;
                            const a = s * Math.min(l, 1 - l);
                            const f = (n: number) => {
                              const k = (n + h / 30) % 12;
                              const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
                              return Math.round(255 * color)
                                .toString(16)
                                .padStart(2, '0');
                            };
                            return `#${f(0)}${f(8)}${f(4)}`;
                          };
                          const hex = hslToHex(hue, 80, 56);
                          onUpdateCustomSolidPalette(
                            {
                              primary: hex,
                              accent: hex,
                              bgDark: hslToHex(hue, 34, 6),
                              isSolid: true,
                            },
                            true
                          );
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                          darkMode
                            ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                        title="Generate a crisp single-hue solid color"
                      >
                        <Shuffle className="w-3 h-3" />
                        <span>Randomize</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 md:gap-4">
                  {/* Solid Theme Name */}
                  <div className="space-y-1.5">
                    <label className={`block text-[11px] font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                      Solid Theme Name
                    </label>
                    <input
                      type="text"
                      maxLength={28}
                      value={customSolidPaletteConfig.name}
                      onChange={(e) =>
                        onUpdateCustomSolidPalette?.({ name: e.target.value, isSolid: true }, true)
                      }
                      placeholder="Solid Studio"
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-medium focus:outline-none focus:ring-2 ${
                        darkMode
                          ? 'bg-slate-900/80 border-white/15 text-white focus:ring-white/20'
                          : 'bg-white border-slate-300 text-slate-900 focus:ring-slate-300'
                      }`}
                    />
                  </div>

                  {/* Single Solid Signature Color */}
                  <div className="space-y-1.5">
                    <label className={`block text-[11px] font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                      Solid Color
                    </label>
                    <div
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${
                        darkMode ? 'bg-slate-900/80 border-white/15' : 'bg-white border-slate-300'
                      }`}
                    >
                      <input
                        type="color"
                        value={customSolidPaletteConfig.primary}
                        onChange={(e) =>
                          onUpdateCustomSolidPalette?.(
                            { primary: e.target.value, accent: e.target.value, isSolid: true },
                            true
                          )
                        }
                        className="w-7 h-7 rounded-lg border-0 bg-transparent cursor-pointer shrink-0 p-0"
                        aria-label="Pick solid theme color"
                      />
                      <input
                        type="text"
                        value={customSolidPaletteConfig.primary.toUpperCase()}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                            onUpdateCustomSolidPalette?.(
                              { primary: val, accent: val, isSolid: true },
                              true
                            );
                          } else if (/^#[0-9A-Fa-f]{0,6}$/.test(val)) {
                            onUpdateCustomSolidPalette?.(
                              { primary: val, accent: val, isSolid: true },
                              false
                            );
                          }
                        }}
                        className={`w-full bg-transparent text-xs font-mono focus:outline-none ${
                          darkMode ? 'text-slate-100' : 'text-slate-900'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Canvas Dark Base Picker */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className={`text-[11px] font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                        Canvas Dark Base
                      </label>
                      <div className="flex items-center gap-1">
                        {['#090d16', '#050507', '#060b19', '#12081c'].map((bgHex) => (
                          <button
                            key={bgHex}
                            type="button"
                            onClick={() =>
                              onUpdateCustomSolidPalette?.({ bgDark: bgHex, isSolid: true }, true)
                            }
                            className="w-3.5 h-3.5 rounded-full border border-white/30 cursor-pointer hover:scale-110 transition-transform"
                            style={{ backgroundColor: bgHex }}
                            title={`Set base ${bgHex}`}
                          />
                        ))}
                      </div>
                    </div>
                    <div
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${
                        darkMode ? 'bg-slate-900/80 border-white/15' : 'bg-white border-slate-300'
                      }`}
                    >
                      <input
                        type="color"
                        value={customSolidPaletteConfig.bgDark}
                        onChange={(e) =>
                          onUpdateCustomSolidPalette?.({ bgDark: e.target.value, isSolid: true }, true)
                        }
                        className="w-7 h-7 rounded-lg border-0 bg-transparent cursor-pointer shrink-0 p-0"
                        aria-label="Pick solid theme dark canvas base color"
                      />
                      <input
                        type="text"
                        value={customSolidPaletteConfig.bgDark.toUpperCase()}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                            onUpdateCustomSolidPalette?.({ bgDark: val, isSolid: true }, true);
                          } else if (/^#[0-9A-Fa-f]{0,6}$/.test(val)) {
                            onUpdateCustomSolidPalette?.({ bgDark: val, isSolid: true }, false);
                          }
                        }}
                        className={`w-full bg-transparent text-xs font-mono focus:outline-none ${
                          darkMode ? 'text-slate-100' : 'text-slate-900'
                        }`}
                      />
                    </div>
                  </div>
                </div>

                {/* Custom Solid Cursor Color Override */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <MousePointer className="w-3.5 h-3.5 shrink-0" style={{ color: customSolidPaletteConfig.cursorColor || customSolidPaletteConfig.primary }} />
                    <span className={`text-[11px] font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                      Cursor Color
                    </span>
                    <span className={`text-[10.5px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      {customSolidPaletteConfig.cursorColor ? 'Custom override active' : 'Synced with solid color'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div
                      className={`flex items-center gap-2 px-2.5 py-1 rounded-xl border ${
                        darkMode ? 'bg-slate-900/80 border-white/15' : 'bg-white border-slate-300'
                      }`}
                    >
                      <input
                        type="color"
                        value={
                          customSolidPaletteConfig.cursorColor && /^#[0-9A-Fa-f]{6}$/.test(customSolidPaletteConfig.cursorColor)
                            ? customSolidPaletteConfig.cursorColor
                            : customSolidPaletteConfig.primary
                        }
                        onChange={(e) =>
                          onUpdateCustomSolidPalette?.({ cursorColor: e.target.value, isSolid: true }, true)
                        }
                        className="w-6 h-6 rounded-md border-0 bg-transparent cursor-pointer shrink-0 p-0"
                        aria-label="Pick solid custom cursor color"
                      />
                      <input
                        type="text"
                        value={(customSolidPaletteConfig.cursorColor || customSolidPaletteConfig.primary).toUpperCase()}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                            onUpdateCustomSolidPalette?.({ cursorColor: val, isSolid: true }, true);
                          } else if (/^#[0-9A-Fa-f]{0,6}$/.test(val)) {
                            onUpdateCustomSolidPalette?.({ cursorColor: val, isSolid: true }, false);
                          }
                        }}
                        className={`w-[72px] bg-transparent text-xs font-mono focus:outline-none ${
                          darkMode ? 'text-slate-100' : 'text-slate-900'
                        }`}
                      />
                    </div>
                    {customSolidPaletteConfig.cursorColor && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCustomSolidPalette?.({ cursorColor: undefined, isSolid: true }, true)
                        }
                        className={`px-2.5 py-1.5 rounded-lg border text-[10.5px] font-semibold transition cursor-pointer ${
                          darkMode
                            ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                        title="Sync cursor color back to solid theme color"
                      >
                        Reset to Theme
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Solid Preview & Solid Theme Saver */}
                <div
                  className="rounded-xl p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  style={{
                    backgroundColor: darkMode ? customSolidPaletteConfig.bgDark : '#f8fafc',
                    borderColor: `${customSolidPaletteConfig.primary}45`,
                  }}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="h-7 w-24 rounded-lg shadow-sm border border-white/25"
                      style={{ backgroundColor: customSolidPaletteConfig.primary }}
                    />
                    <span className={`text-xs font-medium ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                      Live preview
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                    {paletteSaveFeedback && (
                      <span className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1 px-2">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {paletteSaveFeedback}
                      </span>
                    )}
                    {onSaveCustomSolidPalette && editingSavedSolidPaletteId && (
                      <button
                        type="button"
                        onClick={() => {
                          const updatedId = onSaveCustomSolidPalette(
                            { ...customSolidPaletteConfig, accent: customSolidPaletteConfig.primary, isSolid: true },
                            editingSavedSolidPaletteId
                          );
                          if (typeof updatedId === 'string') setEditingSavedSolidPaletteId(updatedId);
                          triggerPaletteSaveFeedback('Updated');
                        }}
                        className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-950 shadow-sm hover:opacity-90 transition cursor-pointer flex items-center gap-1.5"
                        style={{ backgroundColor: customSolidPaletteConfig.primary }}
                      >
                        <Save className="w-3.5 h-3.5" />
                        Update Saved
                      </button>
                    )}
                    {onSaveCustomSolidPalette && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetSlotId =
                            editingSavedSolidPaletteId ||
                            savedCustomSolidPalettes[0]?.id ||
                            undefined;
                          const savedId = onSaveCustomSolidPalette(
                            { ...customSolidPaletteConfig, accent: customSolidPaletteConfig.primary, isSolid: true },
                            targetSlotId
                          );
                          if (typeof savedId === 'string') setEditingSavedSolidPaletteId(savedId);
                          triggerPaletteSaveFeedback(targetSlotId ? 'Saved slot updated' : 'Saved solid theme');
                        }}
                        className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-950 shadow-sm hover:opacity-90 transition cursor-pointer flex items-center gap-1.5"
                        style={{ backgroundColor: customSolidPaletteConfig.primary }}
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savedCustomSolidPalettes.length > 0 && !editingSavedSolidPaletteId
                          ? 'Overwrite Saved Slot'
                          : 'Save Solid Theme'}
                      </button>
                    )}
                    {activePaletteId === 'custom-solid' ? (
                      <span
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                          darkMode ? 'border-white/15 bg-white/5 text-slate-200' : 'border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        Live Draft
                      </span>
                    ) : activePaletteId.startsWith('custom-solid:') ? (
                      <span
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                          darkMode ? 'border-white/15 bg-white/5 text-slate-200' : 'border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        Active Saved
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectPalette('custom-solid')}
                        className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-950 shadow-sm hover:opacity-90 transition cursor-pointer"
                        style={{ backgroundColor: customSolidPaletteConfig.primary }}
                      >
                        Apply Draft
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Icon Pack Selector */}
      <div className="liquid-glass overflow-hidden rounded-2xl p-3.5 md:p-6 shadow-xl flex flex-col gap-2.5 md:gap-4">
        <h3
          className={`text-sm md:text-base font-bold flex items-center gap-2 min-w-0 ${
            darkMode ? 'text-slate-100' : 'text-slate-900'
          }`}
        >
          <Layers className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" style={{ color: activePalette.primary }} />
          <span className="truncate">Icon Pack</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 md:gap-3.5">
          {[
            {
              id: 'gradient' as IconPackId,
              label: 'Gradient',
              badge: 'Default',
            },
            {
              id: 'white' as IconPackId,
              label: 'All White',
              badge: 'Mono Light',
            },
            {
              id: 'black' as IconPackId,
              label: 'All Black',
              badge: 'Mono Dark',
            },
          ].map((pack) => {
            const isSelected = iconPack === pack.id;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => onChangeIconPack?.(pack.id)}
                style={
                  isSelected
                    ? {
                        borderColor: activePalette.primary,
                        backgroundColor: darkMode ? `${activePalette.primary}18` : `${activePalette.primary}14`,
                        boxShadow: `0 0 18px ${activePalette.primary}28`,
                      }
                    : undefined
                }
                className={`p-3 md:p-4 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-3 group liquid-glass-tile ${
                  isSelected ? 'ring-1 ring-offset-1 ring-white/40' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {/* True-color Icon Pack Preview Badge (always preserved regardless of active pack) */}
                  <div
                    data-icon-preserve="true"
                    className="w-11 h-11 rounded-xl shrink-0 border flex items-center justify-center shadow-sm"
                    style={
                      pack.id === 'gradient'
                        ? {
                            background: `linear-gradient(135deg, ${activePalette.primary}28, ${activePalette.accent}28)`,
                            borderColor: `${activePalette.primary}55`,
                          }
                        : pack.id === 'white'
                        ? {
                            backgroundColor: '#0f172a',
                            borderColor: 'rgba(255, 255, 255, 0.22)',
                          }
                        : {
                            backgroundColor: '#f8fafc',
                            borderColor: 'rgba(15, 23, 42, 0.18)',
                          }
                    }
                  >
                    {pack.id === 'gradient' ? (
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <defs>
                          <linearGradient id="aether-pack-preview-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor={activePalette.primary} />
                            <stop offset="100%" stopColor={activePalette.accent} />
                          </linearGradient>
                        </defs>
                        <path d="M12 3l1.9 4.7L19 9.5l-5.1 1.8L12 16l-1.9-4.7L5 9.5l5.1-1.8L12 3z" stroke="url(#aether-pack-preview-grad)" />
                        <circle cx="18.5" cy="17.5" r="2.2" stroke={activePalette.accent} />
                        <circle cx="6.5" cy="17.5" r="1.5" stroke={activePalette.primary} />
                      </svg>
                    ) : pack.id === 'white' ? (
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 3l1.9 4.7L19 9.5l-5.1 1.8L12 16l-1.9-4.7L5 9.5l5.1-1.8L12 3z" />
                        <circle cx="18.5" cy="17.5" r="2.2" />
                        <circle cx="6.5" cy="17.5" r="1.5" />
                      </svg>
                    ) : (
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#000000" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 3l1.9 4.7L19 9.5l-5.1 1.8L12 16l-1.9-4.7L5 9.5l5.1-1.8L12 3z" />
                        <circle cx="18.5" cy="17.5" r="2.2" />
                        <circle cx="6.5" cy="17.5" r="1.5" />
                      </svg>
                    )}
                  </div>

                  <div className="min-w-0 flex items-center gap-1.5">
                    <h4
                      className={`text-xs font-bold truncate ${
                        darkMode ? 'text-slate-100' : 'text-slate-900'
                      }`}
                    >
                      {pack.label}
                    </h4>
                    <span
                      className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded-full border shrink-0 ${
                        darkMode
                          ? 'border-white/15 bg-white/5 text-slate-300'
                          : 'border-slate-300 bg-slate-100 text-slate-600'
                      }`}
                    >
                      {pack.badge}
                    </span>
                  </div>
                </div>

                {isSelected && (
                  <div
                    className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-slate-950"
                    style={{ backgroundColor: activePalette.primary }}
                  >
                    <Check className="w-3.5 h-3.5 stroke-[3]" data-icon-preserve="true" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Background Texture Customisation */}
      <div className="liquid-glass overflow-hidden rounded-2xl p-3.5 md:p-6 shadow-xl flex flex-col gap-2.5 md:gap-4">
        <h3
          className={`text-sm md:text-base font-bold flex items-center gap-2 min-w-0 ${
            darkMode ? 'text-slate-100' : 'text-slate-900'
          }`}
        >
          <Compass className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" style={{ color: activePalette.primary }} />
          <span className="truncate">Background Texture</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 md:gap-3.5">
          {[
            {
              id: 'none' as BackgroundTextureId,
              label: 'Clean Canvas',
              badge: 'Default',
            },
            {
              id: 'dots' as BackgroundTextureId,
              label: 'Micro Dots',
              badge: 'Grid',
            },
            {
              id: 'topographic' as BackgroundTextureId,
              label: 'Topographic',
              badge: 'Contours',
            },
          ].map((tex) => {
            const isSelected = backgroundTexture === tex.id;
            return (
              <button
                key={tex.id}
                type="button"
                onClick={() => onChangeBackgroundTexture?.(tex.id)}
                style={
                  isSelected
                    ? {
                        borderColor: activePalette.primary,
                        backgroundColor: darkMode ? `${activePalette.primary}18` : `${activePalette.primary}14`,
                        boxShadow: `0 0 18px ${activePalette.primary}28`,
                      }
                    : undefined
                }
                className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col gap-2.5 group liquid-glass-tile ${
                  isSelected ? 'ring-1 ring-offset-1 ring-white/40' : ''
                }`}
              >
                {/* Miniature Texture Preview */}
                <div
                  className="relative h-16 w-full rounded-lg overflow-hidden border"
                  style={{
                    backgroundColor: darkMode ? activePalette.bgDark : '#f8fafc',
                    borderColor: isSelected ? `${activePalette.primary}60` : darkMode ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)',
                    backgroundImage:
                      tex.id === 'dots'
                        ? activePalette.isSolid
                          ? darkMode
                            ? 'radial-gradient(rgba(255,255,255,0.22) 1px, transparent 1px)'
                            : 'radial-gradient(rgba(15,23,42,0.18) 1px, transparent 1px)'
                          : darkMode
                          ? `radial-gradient(rgba(255,255,255,0.22) 1px, transparent 1px), radial-gradient(circle at 22% 28%, ${activePalette.primary}32, transparent 70%)`
                          : `radial-gradient(rgba(15,23,42,0.18) 1px, transparent 1px), radial-gradient(circle at 22% 28%, ${activePalette.primary}24, transparent 70%)`
                        : tex.id === 'topographic'
                        ? activePalette.isSolid
                          ? darkMode
                            ? "url('/assets/topo-dark.svg')"
                            : "url('/assets/topo-light.svg')"
                          : darkMode
                          ? `url('/assets/topo-dark.svg'), radial-gradient(circle at 22% 28%, ${activePalette.primary}28, transparent 70%)`
                          : `url('/assets/topo-light.svg'), radial-gradient(circle at 22% 28%, ${activePalette.primary}22, transparent 70%)`
                        : activePalette.isSolid
                        ? 'none'
                        : `radial-gradient(circle at 22% 28%, ${activePalette.primary}30, transparent 70%)`,
                    backgroundSize:
                      tex.id === 'dots'
                        ? activePalette.isSolid
                          ? '10px 10px'
                          : '10px 10px, 100% 100%'
                        : tex.id === 'topographic'
                        ? activePalette.isSolid
                          ? '220px 128px'
                          : '220px 128px, 100% 100%'
                        : '100% 100%',
                    backgroundRepeat: tex.id === 'none' ? 'no-repeat' : 'repeat',
                  }}
                >
                  {isSelected && (
                    <div
                      className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-slate-950 shadow-sm"
                      style={{ backgroundColor: activePalette.primary }}
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" data-icon-preserve="true" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex items-center justify-between gap-1.5">
                  <h4
                    className={`text-xs font-bold truncate ${
                      darkMode ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    {tex.label}
                  </h4>
                  <span
                    className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded-full border shrink-0 ${
                      darkMode
                        ? 'border-white/15 bg-white/5 text-slate-300'
                        : 'border-slate-300 bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tex.badge}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Precision Cursor Selector & Dynamic Color Adapter */}
      <PrecisionCursorSection
        cursorStyle={cursorStyle}
        onChangeCursorStyle={onChangeCursorStyle}
        activePalette={activePalette}
        cursorColorAdapter={cursorColorAdapter}
        onChangeCursorColorAdapter={onChangeCursorColorAdapter}
        darkMode={darkMode}
      />

      {/* Smooth Scrolling Support (Momentum & Inertia) */}
      <div className="liquid-glass overflow-hidden rounded-2xl p-3.5 md:p-6 shadow-xl">
        <div className="flex flex-row items-center justify-between gap-3">
          <h3
            className={`text-sm md:text-base font-bold flex items-center gap-2 min-w-0 ${
              darkMode ? 'text-slate-100' : 'text-slate-900'
            }`}
          >
            <Waves className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" style={{ color: activePalette.primary }} />
            <span className="truncate">Smooth Scrolling</span>
          </h3>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const targetY = window.scrollY > 200 ? 0 : document.documentElement.scrollHeight;
                const lenis = getLenis();
                if (lenis && smoothScroll) {
                  lenis.scrollTo(targetY, { duration: 1.25 });
                } else {
                  window.scrollTo({
                    top: targetY,
                    behavior: smoothScroll ? 'smooth' : 'auto',
                  });
                }
              }}
              className="hidden md:inline-flex px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition shrink-0 hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              style={{
                borderColor: `${activePalette.primary}40`,
                backgroundColor: `${activePalette.primary}15`,
                color: darkMode ? '#ffffff' : activePalette.primary,
              }}
            >
              {window.scrollY > 200 ? 'Test Top ↑' : 'Test Bottom ↓'}
            </button>

            <span
              className="hidden sm:flex text-[11px] font-mono font-bold px-3 py-1 rounded-full border shadow-sm items-center gap-1.5"
              style={{
                backgroundColor: smoothScroll ? `${activePalette.primary}20` : 'transparent',
                borderColor: smoothScroll
                  ? `${activePalette.primary}50`
                  : darkMode
                  ? 'rgba(255,255,255,0.1)'
                  : 'rgba(0,0,0,0.1)',
                color: smoothScroll
                  ? darkMode
                    ? '#ffffff'
                    : activePalette.primary
                  : darkMode
                  ? '#94a3b8'
                  : '#64748b',
              }}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{
                  backgroundColor: smoothScroll ? activePalette.primary : '#94a3b8',
                }}
              />
              <span>{smoothScroll ? 'ON' : 'OFF'}</span>
            </span>

            {/* Accessible Pill Toggle Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={smoothScroll}
              onClick={() => onToggleSmoothScroll(!smoothScroll)}
              className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                smoothScroll ? '' : darkMode ? 'bg-slate-800' : 'bg-slate-300'
              }`}
              style={
                smoothScroll
                  ? {
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      boxShadow: `0 0 16px ${activePalette.primary}40`,
                    }
                  : {}
              }
              title={`Toggle Smooth Scrolling ${smoothScroll ? 'OFF' : 'ON'}`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-5.5 w-5.5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                  smoothScroll ? 'translate-x-6' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Blur Transition Speed Controller (Aether-Note, Eclipse, Library, Gemini Workspace) */}
      <BlurTransitionSpeedCard activePalette={activePalette} darkMode={darkMode} />

      {/* Pointer Glow Opacity Slider (Synced with Right-Click Glow HUD) */}
      <div className="liquid-glass overflow-hidden rounded-2xl p-4 md:p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h4
            className={`text-sm md:text-base font-bold flex items-center gap-2 ${
              darkMode ? 'text-slate-100' : 'text-slate-900'
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />
            <span>Pointer Glow Opacity</span>
          </h4>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className="text-xs font-mono font-extrabold px-3 py-1 rounded-xl border tabular-nums"
              style={{
                backgroundColor: `${activePalette.primary}1e`,
                borderColor: `${activePalette.primary}50`,
                color: darkMode ? '#ffffff' : activePalette.primary,
              }}
            >
              {Math.round(localGlowMultiplier * 100)}%
            </span>
            {Math.abs(localGlowMultiplier - 0.95) >= 0.01 && (
              <button
                type="button"
                onClick={() => commitGlowMultiplier(0.95, true)}
                className={`px-2.5 py-1 rounded-xl border text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                  darkMode
                    ? 'bg-white/5 border-white/12 text-slate-300 hover:text-white hover:bg-white/10'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
                title="Reset glow opacity to 95% default"
              >
                <RotateCcw className="w-3 h-3" />
                <span>95%</span>
              </button>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <input
            type="range"
            min={0.15}
            max={2.5}
            step={0.05}
            value={localGlowMultiplier}
            onInput={(e) => {
              const next = parseFloat((e.target as HTMLInputElement).value);
              commitGlowMultiplier(next, false);
            }}
            onChange={(e) => {
              commitGlowMultiplier(parseFloat(e.target.value), true);
            }}
            onPointerUp={(e) => {
              commitGlowMultiplier(parseFloat((e.target as HTMLInputElement).value), true);
            }}
            className="w-full cursor-pointer"
            style={{ accentColor: activePalette.primary }}
            aria-label="Pointer hover glow opacity multiplier"
          />
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { label: 'Subtle · 45%', val: 0.45 },
                { label: 'Balanced · 95%', val: 0.95 },
                { label: 'Vivid · 145%', val: 1.45 },
                { label: 'Max · 220%', val: 2.2 },
              ].map((preset) => {
                const isActive = Math.abs(localGlowMultiplier - preset.val) < 0.04;
                return (
                  <button
                    key={preset.val}
                    type="button"
                    onClick={() => commitGlowMultiplier(preset.val, true)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition cursor-pointer ${
                      isActive
                        ? darkMode
                          ? 'text-white'
                          : 'text-slate-950'
                        : darkMode
                        ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10'
                        : 'bg-white/80 border-slate-200 text-slate-700 hover:bg-white'
                    }`}
                    style={
                      isActive
                        ? {
                            backgroundColor: `${activePalette.primary}24`,
                            borderColor: `${activePalette.primary}58`,
                          }
                        : undefined
                    }
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <span className="text-[10.5px] font-mono opacity-60 tabular-nums">
              Range: 15% – 250%
            </span>
          </div>
          {lowEndMode && (
            <p className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              Pointer hover glow rendering is paused while Low-End Mode is enabled.
            </p>
          )}
        </div>
      </div>

      {/* Compact Storage & Assistant Preferences */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-3">
        {/* Source Archiving */}
        <div
          className="liquid-glass overflow-hidden rounded-xl p-3 md:p-4 shadow-md flex items-center justify-between gap-3"
          title="Archiving keeps inactive file payloads compact after 14 days. Disabling it stores all uploaded documents locally until manually deleted."
        >
          <div className="min-w-0 space-y-0.5">
            <h4
              className={`text-xs md:text-sm font-bold flex items-center gap-1.5 ${
                darkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              <Archive className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
              <span className="truncate">Disable Source Archiving</span>
            </h4>
            <p className={`text-[11px] truncate ${archivingDisabled ? 'text-amber-400 font-medium' : darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              {archivingDisabled
                ? 'Local storage grows until manual deletion'
                : 'Auto-archives inactive uploads after 14 days'}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={archivingDisabled}
            onClick={() => setArchivingDisabled(!archivingDisabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              archivingDisabled ? '' : darkMode ? 'bg-slate-800' : 'bg-slate-300'
            }`}
            style={
              archivingDisabled
                ? {
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    boxShadow: `0 0 12px ${activePalette.primary}40`,
                  }
                : {}
            }
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition duration-200 ease-in-out ${
                archivingDisabled ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        {/* Eclipse Dashboard Suggestions */}
        <div className="liquid-glass overflow-hidden rounded-xl p-3 md:p-4 shadow-md flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <h4
              className={`text-xs md:text-sm font-bold flex items-center gap-1.5 ${
                darkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              <EclipseMoonIcon size={14} />
              <span className="truncate">Eclipse Dashboard Tips</span>
            </h4>
            <p className={`text-[11px] truncate ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              Occasional 20s prompt hints on Dashboard
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={eclipseSuggestionsEnabled}
            onClick={() => setEclipseSuggestionsEnabled(!eclipseSuggestionsEnabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              eclipseSuggestionsEnabled ? '' : darkMode ? 'bg-slate-800' : 'bg-slate-300'
            }`}
            style={
              eclipseSuggestionsEnabled
                ? {
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    boxShadow: `0 0 12px ${activePalette.primary}40`,
                  }
                : {}
            }
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition duration-200 ease-in-out ${
                eclipseSuggestionsEnabled ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      </div>
      </div>
      )}

      {displayedSettingsTab === 'gemini-model' && (
      <div className="space-y-3.5 md:space-y-8">
      {/* Gemini AI Model Changer & Thinking Mode */}
      <div className="liquid-glass overflow-hidden rounded-2xl p-3.5 md:p-6 shadow-xl flex flex-col gap-3.5 md:gap-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 md:gap-3">
          <h3
            className={`text-sm md:text-base font-bold flex items-center gap-2 ${
              darkMode ? 'text-slate-100' : 'text-slate-900'
            }`}
          >
            <Cpu className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" style={{ color: activePalette.primary }} />
            <span>Gemini Intelligence Model Engine</span>
          </h3>

          <div className="flex items-center gap-2 md:gap-2.5 flex-wrap w-full sm:w-auto">
            {/* Portal-Backed Quick On-the-Go Model Selector Dropdown */}
            <ModelSelectorDropdown
              selectedModel={selectedModel}
              onSelectModel={onChangeModel}
              activePalette={activePalette}
              darkMode={darkMode}
              models={modelOptions}
              align="right"
              headerLabel="Quick Select Model"
              title="Change active Gemini model on the go"
              triggerClassName={`px-2.5 py-1.5 md:px-3.5 md:py-2 rounded-xl text-[11px] md:text-xs font-bold flex items-center gap-1.5 md:gap-2 border transition select-none liquid-glass-tile cursor-pointer shadow-sm ${
                darkMode
                  ? 'bg-slate-900 border-white/15 text-slate-100 hover:bg-slate-800'
                  : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
              }`}
            />

            {/* High Thinking Mode Toggle */}
            <ModeToggleButton
              mode="thinking"
              enabled={enableThinking}
              onClick={() => onToggleThinking(!enableThinking)}
              darkMode={darkMode}
              label={`High Thinking: ${enableThinking ? 'ON' : 'OFF'}`}
              size="md"
              title={enableThinking ? 'High Thinking ON — click to disable' : 'High Thinking OFF — click to enable'}
            />
          </div>
        </div>

        {/* API Key Connection & Live Verification Card */}
        <div
          className={`p-3 md:p-4 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 md:gap-3 ${
            darkMode
              ? 'bg-slate-900/70 border-white/10'
              : 'bg-white/80 border-slate-300/80 shadow-xs'
          }`}
          style={{ borderColor: `${activePalette.primary}35` }}
        >
          <div className="flex-1 w-full space-y-1">
            <div className="flex items-center gap-2">
              <Key className="w-4 h-4" style={{ color: activePalette.primary }} />
              <h4 className="text-xs font-bold uppercase tracking-wider">
                Gemini API Key Connection
              </h4>
              {apiKeyInput.trim() ? (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                  <CheckCircle2 className="w-2.5 h-2.5" />
                  Key Loaded
                </span>
              ) : (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                  <AlertCircle className="w-2.5 h-2.5" />
                  Required
                </span>
              )}
            </div>
            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 pt-1">
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="Paste your Gemini API key (AQ... or AIza...)"
                className={`flex-1 px-3 py-1.5 rounded-lg border text-xs font-mono focus:outline-none focus:ring-1 ${
                  darkMode
                    ? 'bg-slate-950 border-white/15 text-slate-100 placeholder-slate-500'
                    : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
              <button
                type="button"
                onClick={handleSaveAndTestKey}
                disabled={isTestingKey || !effectiveOnline}
                title={
                  !effectiveOnline
                    ? 'Offline — API key verification requires an internet connection'
                    : 'Save and verify your Gemini API key'
                }
                className="px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  color: '#0f172a',
                }}
              >
                {!effectiveOnline ? (
                  <>
                    <WifiOff className="w-3.5 h-3.5" />
                    <span>Offline</span>
                  </>
                ) : isTestingKey ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Testing...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Save & Test</span>
                  </>
                )}
              </button>
            </div>

            {/* Helper links directly underneath the input box */}
            <div className="text-[11px] text-slate-400 pt-1 flex items-center justify-between gap-2 flex-wrap">
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline hover:brightness-125 transition inline-flex items-center gap-1"
                style={{ color: activePalette.primary }}
              >
                <span>Get a free Gemini API key</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <span className={`inline-flex items-center gap-1 ${darkMode ? 'text-emerald-300/90' : 'text-emerald-700'}`}>
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Stored locally on device</span>
              </span>
            </div>
            {keyStatus && (
              <p
                className={`text-[11px] font-mono mt-1 flex items-center gap-1.5 ${
                  keyStatus.success ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {keyStatus.success ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{keyStatus.message}</span>
              </p>
            )}
          </div>
        </div>

        {/* Model Options */}
        <div className="space-y-2 md:space-y-3">
          {modelOptions.map((opt) => {
            const isSelected = selectedModel === opt.id;
            return (
              <div
                key={opt.id}
                onClick={() => onChangeModel(opt.id)}
                style={
                  isSelected
                    ? {
                        borderColor: activePalette.primary,
                        backgroundColor: darkMode ? `${activePalette.primary}15` : `${activePalette.primary}10`,
                      }
                    : {}
                }
                className="p-3 md:p-4 rounded-xl border transition cursor-pointer flex items-start justify-between gap-2.5 md:gap-4 liquid-glass-tile"
              >
                <div className="space-y-0.5 md:space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 md:gap-2 flex-wrap">
                    <h4
                      className={`text-xs md:text-sm font-bold ${
                        darkMode ? 'text-slate-100' : 'text-slate-900'
                      }`}
                    >
                      {opt.name}
                    </h4>
                    <span
                      className="text-[9px] md:text-[10px] font-mono font-bold uppercase px-1.5 md:px-2 py-0.5 rounded-full border"
                      style={{
                        backgroundColor: `${activePalette.primary}20`,
                        borderColor: `${activePalette.primary}40`,
                        color: activePalette.primary,
                      }}
                    >
                      {opt.badge}
                    </span>
                  </div>
                  <p
                    className={`text-[11px] md:text-xs leading-snug md:leading-relaxed max-w-xl line-clamp-2 md:line-clamp-none ${
                      darkMode ? 'text-slate-400' : 'text-slate-600'
                    }`}
                  >
                    {opt.description}
                  </p>
                </div>

                <div
                  className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-1 transition ${
                    isSelected
                      ? 'text-slate-950 font-bold'
                      : darkMode
                      ? 'border-slate-600 bg-transparent'
                      : 'border-slate-400 bg-transparent'
                  }`}
                  style={
                    isSelected
                      ? {
                          backgroundColor: activePalette.primary,
                          borderColor: activePalette.primary,
                        }
                      : {}
                  }
                >
                  {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Eclipse Floating Copilot Toggle */}
      <div className="liquid-glass overflow-hidden rounded-xl p-3 md:p-4 shadow-md flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: '#0b0f18',
              borderColor: `${activePalette.primary}45`,
            }}
          >
            <EclipseMoonIcon size={16} dimmed={!eclipseEnabled} />
          </div>
          <div className="min-w-0">
            <h4
              className={`text-xs md:text-sm font-bold truncate ${
                darkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              Eclipse Floating Copilot
            </h4>
            <p className={`text-[11px] truncate ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              {eclipseEnabled
                ? 'Enabled across Dashboard and Workspaces'
                : 'Completely hidden (Gemini Workspace stays active)'}
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={eclipseEnabled}
          aria-label="Enable or disable floating Eclipse assistant"
          onClick={() => setEclipseEnabled(!eclipseEnabled)}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
            eclipseEnabled ? '' : darkMode ? 'bg-slate-800' : 'bg-slate-300'
          }`}
          style={
            eclipseEnabled
              ? {
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  boxShadow: `0 0 12px ${activePalette.primary}40`,
                }
              : {}
          }
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition duration-200 ease-in-out ${
              eclipseEnabled ? 'translate-x-5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      {/* Eclipse Auto-Confirm Prompts Toggle */}
      <div
        className={`liquid-glass overflow-hidden rounded-xl p-3 md:p-4 shadow-md flex items-center justify-between gap-3 transition-opacity ${
          eclipseEnabled ? 'opacity-100' : 'opacity-55'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: darkMode ? '#0b0f18' : 'rgba(241, 245, 249, 0.9)',
              borderColor: `${activePalette.primary}45`,
              color: activePalette.primary,
            }}
          >
            <Zap className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h4
              className={`text-xs md:text-sm font-bold truncate ${
                darkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              Auto-Confirm Eclipse Prompts
            </h4>
            <p className={`text-[11px] truncate ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              {eclipseAutoConfirm
                ? 'Automatically confirms and applies proposed Eclipse actions right away'
                : 'Shows interactive Confirm & Apply cards before applying changes'}
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={eclipseAutoConfirm}
          aria-label="Automatically confirm and apply proposed Eclipse actions"
          onClick={() => setEclipseAutoConfirm(!eclipseAutoConfirm)}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
            eclipseAutoConfirm ? '' : darkMode ? 'bg-slate-800' : 'bg-slate-300'
          }`}
          style={
            eclipseAutoConfirm
              ? {
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  boxShadow: `0 0 12px ${activePalette.primary}40`,
                }
              : {}
          }
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition duration-200 ease-in-out ${
              eclipseAutoConfirm ? 'translate-x-5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>
      </div>
      )}

      {displayedSettingsTab === 'gemini-personalization' && (() => {
        const { geminiName: savedGeminiName, eclipseName: savedEclipseName } =
          getAgentDisplayNames(activePersonalization);
        const isShared = activePersonalization.sharePersonalizationSettings !== false;
        const activeAgentTarget: 'gemini' | 'eclipse' = isShared ? 'gemini' : editingAgentTab;
        const activeTargetLabel =
          activeAgentTarget === 'eclipse' ? savedEclipseName : savedGeminiName;
        const currentSliderLevel =
          activeAgentTarget === 'eclipse' ? sliderEclipseMemoryLevel : sliderMemoryLevel;
        const currentDraftInstructions =
          activeAgentTarget === 'eclipse' ? draftEclipseInstructions : draftInstructions;
        const currentSavedInstructions =
          activeAgentTarget === 'eclipse'
            ? activePersonalization.eclipseCustomInstructions
            : activePersonalization.customInstructions;

        const tierInfo = getMemoryTierInfo(currentSliderLevel);
        const { firstName: previewFirstName } = resolvePreferredNames(
          accountBaseName || authenticatedName,
          draftCustomName
        );
        const { firstName: savedFirstName } = resolvePreferredNames(
          accountBaseName || authenticatedName,
          activePersonalization.customName
        );
        const hasUnsavedInstructions =
          currentDraftInstructions !== currentSavedInstructions;
        const hasUnsavedName =
          draftCustomName.trim() !== activePersonalization.customName.trim();
        const hasUnsavedAgentNames =
          (draftGeminiName.trim() || DEFAULT_GEMINI_AGENT_NAME) !== savedGeminiName ||
          (draftEclipseName.trim() || DEFAULT_ECLIPSE_AGENT_NAME) !== savedEclipseName;

        const handleCommitMemoryLevel = (level: number) => {
          const clamped = Math.max(0, Math.min(100, Math.round(level)));
          const memPatch: Partial<GeminiPersonalizationConfig> =
            activeAgentTarget === 'eclipse'
              ? { eclipseMemoryLevel: clamped }
              : { memoryLevel: clamped };
          if (activeAgentTarget === 'eclipse') {
            setSliderEclipseMemoryLevel(clamped);
          } else {
            setSliderMemoryLevel(clamped);
          }
          pendingMemoryPatchRef.current = memPatch;
          if (memoryCommitTimerRef.current !== null) {
            window.clearTimeout(memoryCommitTimerRef.current);
          }
          memoryCommitTimerRef.current = window.setTimeout(() => {
            memoryCommitTimerRef.current = null;
            pendingMemoryPatchRef.current = null;
            updatePersonalization(memPatch);
          }, 90);
        };

        const handleChangeCustomName = (nextVal: string) => {
          setDraftCustomName(nextVal);
          latestDraftsRef.current.customName = nextVal;
          if (nameCommitTimerRef.current !== null) {
            window.clearTimeout(nameCommitTimerRef.current);
          }
          nameCommitTimerRef.current = window.setTimeout(() => {
            nameCommitTimerRef.current = null;
            const cleaned = nextVal.trim().slice(0, 80);
            if (cleaned !== activePersonalizationRef.current.customName.trim()) {
              updatePersonalization({ customName: cleaned });
            }
          }, 180);
        };

        const handleSaveCustomName = (e?: React.FormEvent) => {
          if (e) e.preventDefault();
          if (nameCommitTimerRef.current !== null) {
            window.clearTimeout(nameCommitTimerRef.current);
            nameCommitTimerRef.current = null;
          }
          const cleaned = draftCustomName.trim().slice(0, 80);
          setDraftCustomName(cleaned);
          updatePersonalization({ customName: cleaned });
          setNameSavedBadge(true);
          window.setTimeout(() => setNameSavedBadge(false), 1800);
        };

        const scheduleAgentNamesCommit = (nextGVal: string, nextEVal: string) => {
          if (agentNamesCommitTimerRef.current !== null) {
            window.clearTimeout(agentNamesCommitTimerRef.current);
          }
          agentNamesCommitTimerRef.current = window.setTimeout(() => {
            agentNamesCommitTimerRef.current = null;
            const nextG = nextGVal.trim().slice(0, 40) || DEFAULT_GEMINI_AGENT_NAME;
            const nextE = nextEVal.trim().slice(0, 40) || DEFAULT_ECLIPSE_AGENT_NAME;
            if (
              nextG !== activePersonalizationRef.current.geminiName ||
              nextE !== activePersonalizationRef.current.eclipseName
            ) {
              updatePersonalization({ geminiName: nextG, eclipseName: nextE });
            }
          }, 180);
        };

        const handleSaveAgentNames = (e?: React.FormEvent) => {
          if (e) e.preventDefault();
          if (agentNamesCommitTimerRef.current !== null) {
            window.clearTimeout(agentNamesCommitTimerRef.current);
            agentNamesCommitTimerRef.current = null;
          }
          const nextG = draftGeminiName.trim().slice(0, 40) || DEFAULT_GEMINI_AGENT_NAME;
          const nextE = draftEclipseName.trim().slice(0, 40) || DEFAULT_ECLIPSE_AGENT_NAME;
          setDraftGeminiName(nextG);
          setDraftEclipseName(nextE);
          updatePersonalization({ geminiName: nextG, eclipseName: nextE });
          setAgentNamesSavedBadge(true);
          window.setTimeout(() => setAgentNamesSavedBadge(false), 1800);
        };

        const handleToggleSharedPersonalization = (checked: boolean) => {
          updatePersonalization((prev) => ({
            ...prev,
            sharePersonalizationSettings: checked,
            // When decoupling for the first time, seed Eclipse from Gemini if empty so nothing feels abruptly wiped
            ...(!checked && !prev.eclipseCustomInstructions.trim()
              ? {
                  eclipseMemoryLevel: prev.memoryLevel,
                  eclipseCustomInstructions: prev.customInstructions,
                }
              : {}),
          }));
          if (checked) {
            setEditingAgentTab('gemini');
          }
        };

        const handleAddManualMemory = (e: React.FormEvent) => {
          e.preventDefault();
          const clean = newMemoryInput.trim().slice(0, 220);
          if (clean.length < 3) return;
          updatePersonalization((prev) => ({
            ...prev,
            memories: [
              {
                id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                text: clean,
                category: newMemoryCategory,
                createdAt: new Date().toISOString(),
                source: 'manual' as const,
              },
              ...prev.memories.filter(
                (m) => m.text.toLowerCase() !== clean.toLowerCase()
              ),
            ].slice(0, 40),
          }));
          setNewMemoryInput('');
        };

        const handleDeleteMemory = (id: string) => {
          updatePersonalization((prev) => ({
            ...prev,
            memories: prev.memories.filter((m) => m.id !== id),
          }));
        };

        const handleChangeInstructions = (nextVal: string) => {
          const clipped = nextVal.slice(0, 4000);
          if (activeAgentTarget === 'eclipse') {
            setDraftEclipseInstructions(clipped);
            latestDraftsRef.current.eclipseCustomInstructions = clipped;
          } else {
            setDraftInstructions(clipped);
            latestDraftsRef.current.customInstructions = clipped;
          }
          if (instructionsCommitTimerRef.current !== null) {
            window.clearTimeout(instructionsCommitTimerRef.current);
          }
          const target = activeAgentTarget;
          instructionsCommitTimerRef.current = window.setTimeout(() => {
            instructionsCommitTimerRef.current = null;
            if (target === 'eclipse') {
              updatePersonalization({ eclipseCustomInstructions: clipped });
            } else {
              updatePersonalization({ customInstructions: clipped });
            }
          }, 220);
        };

        const handleSaveInstructions = () => {
          if (instructionsCommitTimerRef.current !== null) {
            window.clearTimeout(instructionsCommitTimerRef.current);
            instructionsCommitTimerRef.current = null;
          }
          const trimmed = currentDraftInstructions.slice(0, 4000);
          if (activeAgentTarget === 'eclipse') {
            setDraftEclipseInstructions(trimmed);
            updatePersonalization({ eclipseCustomInstructions: trimmed });
          } else {
            setDraftInstructions(trimmed);
            updatePersonalization({ customInstructions: trimmed });
          }
          setInstructionsSavedBadge(true);
          window.setTimeout(() => setInstructionsSavedBadge(false), 1800);
        };

        const handleAppendStarter = (starterText: string) => {
          const current = currentDraftInstructions.trim();
          if (current.toLowerCase().includes(starterText.toLowerCase())) return;
          const next = (current ? `${current}\n- ${starterText}` : `- ${starterText}`).slice(0, 4000);
          if (instructionsCommitTimerRef.current !== null) {
            window.clearTimeout(instructionsCommitTimerRef.current);
            instructionsCommitTimerRef.current = null;
          }
          if (activeAgentTarget === 'eclipse') {
            setDraftEclipseInstructions(next);
            updatePersonalization({ eclipseCustomInstructions: next });
          } else {
            setDraftInstructions(next);
            updatePersonalization({ customInstructions: next });
          }
        };

        return (
          <div className="space-y-3.5 md:space-y-6">
            {/* 1. Customize Your Name Card */}
            <div className="liquid-glass overflow-hidden rounded-2xl p-3.5 md:p-6 shadow-xl space-y-3 md:space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 md:gap-3">
                <h3
                  className={`text-sm md:text-base font-bold flex items-center gap-2 ${
                    darkMode ? 'text-slate-100' : 'text-slate-900'
                  }`}
                >
                  <User className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" style={{ color: activePalette.primary }} />
                  <span>1. Customize Your Name</span>
                </h3>

                {savedFirstName && (
                  <div
                    className="px-2.5 py-1 md:px-3 md:py-1.5 rounded-xl border text-[11px] md:text-xs font-mono font-semibold flex items-center gap-2 self-start sm:self-auto"
                    style={{
                      backgroundColor: `${activePalette.primary}18`,
                      borderColor: `${activePalette.primary}45`,
                      color: darkMode ? '#ffffff' : activePalette.primary,
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full"
                      style={{ backgroundColor: activePalette.primary }}
                    />
                    <span>Calling you: {savedFirstName}</span>
                  </div>
                )}
              </div>

              <form onSubmit={handleSaveCustomName} className="space-y-2.5 md:space-y-3">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 md:gap-2.5">
                  <input
                    type="text"
                    maxLength={80}
                    value={draftCustomName}
                    onChange={(e) => handleChangeCustomName(e.target.value)}
                    onBlur={() => {
                      if (nameCommitTimerRef.current !== null) {
                        window.clearTimeout(nameCommitTimerRef.current);
                        nameCommitTimerRef.current = null;
                      }
                      const cleaned = draftCustomName.trim().slice(0, 80);
                      if (cleaned !== activePersonalization.customName.trim()) {
                        updatePersonalization({ customName: cleaned });
                      }
                    }}
                    placeholder={
                      accountBaseName
                        ? `Account name: ${accountBaseName} (enter custom name to override)`
                        : 'Enter your preferred name...'
                    }
                    className={`flex-1 px-3 py-2 md:px-4 md:py-2.5 rounded-xl border text-xs md:text-sm font-medium focus:outline-none transition ${
                      darkMode
                        ? 'bg-slate-950/75 border-white/15 text-slate-100 placeholder-slate-500 focus:border-white/35'
                        : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-slate-500'
                    }`}
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="px-3 py-2 md:px-4 md:py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer hover:brightness-105"
                      style={{
                        background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        color: '#0f172a',
                      }}
                    >
                      {nameSavedBadge ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                      <span>{nameSavedBadge ? 'Saved' : hasUnsavedName ? 'Save Name' : 'Save'}</span>
                    </button>

                    {(draftCustomName.trim() || activePersonalization.customName.trim()) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (nameCommitTimerRef.current !== null) {
                            window.clearTimeout(nameCommitTimerRef.current);
                            nameCommitTimerRef.current = null;
                          }
                          setDraftCustomName('');
                          updatePersonalization({ customName: '' });
                        }}
                        title="Revert to account profile name"
                        className={`px-3 py-2 md:py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                          darkMode
                            ? 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-white/10'
                            : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Use Account Name</span>
                      </button>
                    )}
                  </div>
                </div>

                <div
                  className={`p-2.5 md:p-3 rounded-xl border text-[11px] md:text-xs flex items-center justify-between gap-2 ${
                    darkMode
                      ? 'bg-slate-900/55 border-white/10 text-slate-300'
                      : 'bg-slate-50/90 border-slate-200 text-slate-700'
                  }`}
                >
                  <span className="truncate">
                    Greeting preview:{' '}
                    <strong className={darkMode ? 'text-white' : 'text-slate-950'}>
                      {previewFirstName
                        ? `"Hey ${previewFirstName}, what are we mastering today?"`
                        : '"Hey, what are we mastering today?"'}
                    </strong>
                  </span>
                  <span className="hidden sm:inline text-[11px] font-mono text-slate-400 shrink-0">
                    {extractFirstName(accountBaseName) ? `Account: ${extractFirstName(accountBaseName)}` : 'First-name mode'}
                  </span>
                </div>
              </form>
            </div>

            {/* 2. Agent Names, Distinct Personalities & Shared Settings Toggle */}
            <div className="liquid-glass overflow-hidden rounded-2xl p-3.5 md:p-6 shadow-xl space-y-3.5 md:space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3
                  className={`text-sm md:text-base font-bold flex items-center gap-2 ${
                    darkMode ? 'text-slate-100' : 'text-slate-900'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" style={{ color: activePalette.primary }} />
                  <span>2. Agent Identities &amp; Personalities</span>
                </h3>
              </div>

              <form onSubmit={handleSaveAgentNames} className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Gemini Agent Identity */}
                  <div
                    className={`p-3 md:p-3.5 rounded-xl border space-y-2 ${
                      darkMode ? 'bg-slate-900/55 border-white/10' : 'bg-slate-50/90 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className={`text-xs font-bold ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                        Workspace Strategist Name
                      </label>
                      <span className="text-[10px] font-mono text-slate-400">Default: Gemini</span>
                    </div>
                    <input
                      type="text"
                      maxLength={40}
                      value={draftGeminiName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftGeminiName(val);
                        latestDraftsRef.current.geminiName = val;
                        scheduleAgentNamesCommit(val, draftEclipseName);
                      }}
                      onBlur={() => {
                        if (agentNamesCommitTimerRef.current !== null) {
                          window.clearTimeout(agentNamesCommitTimerRef.current);
                          agentNamesCommitTimerRef.current = null;
                        }
                        const nextG = draftGeminiName.trim().slice(0, 40) || DEFAULT_GEMINI_AGENT_NAME;
                        if (nextG !== savedGeminiName) {
                          updatePersonalization({ geminiName: nextG });
                        }
                      }}
                      placeholder={DEFAULT_GEMINI_AGENT_NAME}
                      className={`w-full px-3 py-2 rounded-xl border text-xs md:text-sm font-medium focus:outline-none transition ${
                        darkMode
                          ? 'bg-slate-950/75 border-white/15 text-slate-100 placeholder-slate-500 focus:border-white/35'
                          : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-slate-500'
                      }`}
                    />
                  </div>

                  {/* Eclipse Agent Identity */}
                  <div
                    className={`p-3 md:p-3.5 rounded-xl border space-y-2 ${
                      darkMode ? 'bg-slate-900/55 border-white/10' : 'bg-slate-50/90 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className={`text-xs font-bold flex items-center gap-2 ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                        <span className="w-5 h-5 rounded-md bg-[#0a0c12] border border-white/15 flex items-center justify-center shrink-0">
                          <EclipseMoonIcon size={14} />
                        </span>
                        <span>Floating Copilot Name</span>
                      </label>
                      <span className="text-[10px] font-mono text-slate-400">Default: Eclipse</span>
                    </div>
                    <input
                      type="text"
                      maxLength={40}
                      value={draftEclipseName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftEclipseName(val);
                        latestDraftsRef.current.eclipseName = val;
                        scheduleAgentNamesCommit(draftGeminiName, val);
                      }}
                      onBlur={() => {
                        if (agentNamesCommitTimerRef.current !== null) {
                          window.clearTimeout(agentNamesCommitTimerRef.current);
                          agentNamesCommitTimerRef.current = null;
                        }
                        const nextE = draftEclipseName.trim().slice(0, 40) || DEFAULT_ECLIPSE_AGENT_NAME;
                        if (nextE !== savedEclipseName) {
                          updatePersonalization({ eclipseName: nextE });
                        }
                      }}
                      placeholder={DEFAULT_ECLIPSE_AGENT_NAME}
                      className={`w-full px-3 py-2 rounded-xl border text-xs md:text-sm font-medium focus:outline-none transition ${
                        darkMode
                          ? 'bg-slate-950/75 border-white/15 text-slate-100 placeholder-slate-500 focus:border-white/35'
                          : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-slate-500'
                      }`}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer hover:brightness-105"
                      style={{
                        background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        color: '#0f172a',
                      }}
                    >
                      {agentNamesSavedBadge ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                      <span>
                        {agentNamesSavedBadge
                          ? 'Agent Names Saved'
                          : hasUnsavedAgentNames
                          ? 'Save Agent Names'
                          : 'Save'}
                      </span>
                    </button>

                    {(savedGeminiName !== DEFAULT_GEMINI_AGENT_NAME ||
                      savedEclipseName !== DEFAULT_ECLIPSE_AGENT_NAME) && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftGeminiName(DEFAULT_GEMINI_AGENT_NAME);
                          setDraftEclipseName(DEFAULT_ECLIPSE_AGENT_NAME);
                          updatePersonalization({
                            geminiName: DEFAULT_GEMINI_AGENT_NAME,
                            eclipseName: DEFAULT_ECLIPSE_AGENT_NAME,
                          });
                        }}
                        className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                          darkMode
                            ? 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-white/10'
                            : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset Names</span>
                      </button>
                    )}
                  </div>
                </div>
              </form>

              {/* Checkbox: Follow same personalization settings */}
              <label
                className={`flex items-start gap-3 p-3 md:p-3.5 rounded-xl border cursor-pointer transition ${
                  darkMode
                    ? 'bg-slate-900/55 border-white/10 hover:border-white/20'
                    : 'bg-slate-50/90 border-slate-200 hover:border-slate-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isShared}
                  onChange={(e) => handleToggleSharedPersonalization(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-current cursor-pointer shrink-0"
                  style={{ color: activePalette.primary }}
                />
                <div className={`text-xs md:text-sm font-semibold ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                  Use the same personalization settings for both {savedGeminiName} and {savedEclipseName}
                </div>
              </label>

              {!isShared && (
                <div className="flex items-center gap-2 pt-0.5">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mr-1">
                    Editing settings for:
                  </span>
                  {(['gemini', 'eclipse'] as const).map((agentKey) => {
                    const label = agentKey === 'eclipse' ? savedEclipseName : savedGeminiName;
                    const active = editingAgentTab === agentKey;
                    return (
                      <button
                        key={agentKey}
                        type="button"
                        onClick={() => setEditingAgentTab(agentKey)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
                          active
                            ? 'text-slate-950 shadow-sm'
                            : darkMode
                            ? 'bg-slate-900/70 border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                            : 'bg-white border-slate-300 text-slate-700 hover:text-slate-950'
                        }`}
                        style={
                          active
                            ? {
                                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                borderColor: 'transparent',
                              }
                            : undefined
                        }
                      >
                        {agentKey === 'eclipse' ? (
                          <span className="w-4 h-4 rounded-md bg-[#0a0c12] flex items-center justify-center shrink-0">
                            <EclipseMoonIcon size={12} />
                          </span>
                        ) : (
                          <Bot className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3. Functional Characteristic Memory Slider Card */}
            <div className="liquid-glass overflow-hidden rounded-2xl p-3.5 md:p-6 shadow-xl space-y-3.5 md:space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 md:gap-3">
                <h3
                  className={`text-sm md:text-base font-bold flex items-center gap-2 ${
                    darkMode ? 'text-slate-100' : 'text-slate-900'
                  }`}
                >
                  <Brain className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" style={{ color: activePalette.primary }} />
                  <span>
                    3. Adaptive Characteristics{!isShared ? ` (${activeTargetLabel})` : ''}
                  </span>
                </h3>

                <div
                  className="px-2.5 py-1 md:px-3 md:py-1.5 rounded-xl border text-[11px] md:text-xs font-mono font-bold flex items-center gap-2 self-start sm:self-auto"
                  style={{
                    backgroundColor: currentSliderLevel > 0 ? `${activePalette.primary}20` : undefined,
                    borderColor:
                      currentSliderLevel > 0
                        ? `${activePalette.primary}50`
                        : darkMode
                        ? 'rgba(255,255,255,0.12)'
                        : 'rgba(0,0,0,0.12)',
                    color:
                      currentSliderLevel > 0
                        ? darkMode
                          ? '#ffffff'
                          : activePalette.primary
                        : undefined,
                  }}
                >
                  <span>{tierInfo.label}</span>
                  <span className="opacity-70">· {currentSliderLevel}%</span>
                </div>
              </div>

              {/* Interactive Range Slider */}
              <div
                className={`p-3 md:p-4 rounded-xl border space-y-2.5 md:space-y-3 ${
                  darkMode ? 'bg-slate-900/60 border-white/10' : 'bg-slate-50/90 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className={darkMode ? 'text-slate-400' : 'text-slate-600'}>
                    Characteristic Depth{!isShared ? ` · ${activeTargetLabel}` : ''}
                  </span>
                  <span style={{ color: activePalette.primary }} className="font-bold">
                    {currentSliderLevel === 0
                      ? 'Paused (0 traits injected)'
                      : `Up to ${tierInfo.maxRecallCount} traits injected into ${isShared ? 'agent' : activeTargetLabel} context`}
                  </span>
                </div>

                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  aria-label="Adaptive characteristics level"
                  value={currentSliderLevel}
                  onChange={(e) => handleCommitMemoryLevel(Number(e.target.value))}
                  className="w-full h-2.5 rounded-lg appearance-none cursor-pointer accent-current"
                  style={{
                    color: activePalette.primary,
                    background: `linear-gradient(to right, ${activePalette.primary} 0%, ${activePalette.accent} ${currentSliderLevel}%, ${
                      darkMode ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.14)'
                    } ${currentSliderLevel}%, ${
                      darkMode ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.14)'
                    } 100%)`,
                  }}
                />

                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                  {[
                    { val: 0, text: '0% Off' },
                    { val: 25, text: '25% Light' },
                    { val: 65, text: '65% Balanced' },
                    { val: 100, text: '100% Deep' },
                  ].map((mark) => (
                    <button
                      key={mark.val}
                      type="button"
                      onClick={() => handleCommitMemoryLevel(mark.val)}
                      className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                        Math.abs(currentSliderLevel - mark.val) <= 8
                          ? 'font-bold text-white'
                          : 'hover:text-slate-200'
                      }`}
                      style={
                        Math.abs(currentSliderLevel - mark.val) <= 8
                          ? { backgroundColor: `${activePalette.primary}30`, color: activePalette.primary }
                          : {}
                      }
                    >
                      {mark.text}
                    </button>
                  ))}
                </div>
              </div>

              {/* Learned Characteristics Bank + Manual Add */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h4 className={`text-xs font-bold uppercase tracking-wider ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                    Learned Characteristics ({activePersonalization.memories.length}/40)
                  </h4>

                  {activePersonalization.memories.length > 0 && (
                    confirmClearMemories ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            updatePersonalization({ memories: [] });
                            setConfirmClearMemories(false);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[11px] font-bold cursor-pointer"
                        >
                          Confirm Clear
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearMemories(false)}
                          className={`px-2 py-1 rounded-lg border text-[11px] cursor-pointer ${
                            darkMode ? 'border-white/10 text-slate-400' : 'border-slate-300 text-slate-600'
                          }`}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClearMemories(true)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                          darkMode
                            ? 'border-white/10 text-slate-400 hover:text-rose-300 hover:border-rose-500/30'
                            : 'border-slate-300 text-slate-600 hover:text-rose-600 hover:border-rose-300'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Clear All</span>
                      </button>
                    )
                  )}
                </div>

                {/* Add a characteristic manually */}
                <form onSubmit={handleAddManualMemory} className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={newMemoryCategory}
                    onChange={(e) => setNewMemoryCategory(e.target.value as MemoryCategory)}
                    className={`px-3 py-2 rounded-xl border text-xs font-mono focus:outline-none ${
                      darkMode
                        ? 'bg-slate-950/75 border-white/15 text-slate-200'
                        : 'bg-white border-slate-300 text-slate-800'
                    }`}
                  >
                    <option value="trait">Trait</option>
                    <option value="style">Learning Style</option>
                    <option value="preference">Preference</option>
                    <option value="background">Background</option>
                  </select>
                  <input
                    type="text"
                    maxLength={220}
                    value={newMemoryInput}
                    onChange={(e) => setNewMemoryInput(e.target.value)}
                    placeholder="Add a personal trait or style (e.g. Visual learner who prefers first-principles analogies)..."
                    className={`flex-1 px-3.5 py-2 rounded-xl border text-xs focus:outline-none ${
                      darkMode
                        ? 'bg-slate-950/75 border-white/15 text-slate-100 placeholder-slate-500'
                        : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={newMemoryInput.trim().length < 3}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-40"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      color: '#0f172a',
                    }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Trait</span>
                  </button>
                </form>

                {activePersonalization.memories.length === 0 ? (
                  <div
                    className={`p-5 rounded-xl border border-dashed text-center text-xs ${
                      darkMode
                        ? 'border-white/15 bg-slate-950/40 text-slate-400'
                        : 'border-slate-300 bg-slate-50/70 text-slate-500'
                    }`}
                  >
                    No learned traits yet.
                  </div>
                ) : (
                  <div className="max-h-64 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                    {activePersonalization.memories.map((mem, idx) => {
                      const isActiveInRecall =
                        currentSliderLevel > 0 && idx < tierInfo.maxRecallCount;
                      return (
                        <div
                          key={mem.id}
                          className={`p-3 rounded-xl border flex items-start justify-between gap-3 transition ${
                            darkMode
                              ? 'bg-slate-900/65 border-white/10'
                              : 'bg-white/90 border-slate-200'
                          } ${!isActiveInRecall && currentSliderLevel > 0 ? 'opacity-55' : ''}`}
                        >
                          <div className="space-y-1 min-w-0">
                            <p className={`text-xs leading-relaxed ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                              {mem.text}
                            </p>
                            <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400 flex-wrap">
                              <span
                                className="px-1.5 py-0.5 rounded-md uppercase font-semibold"
                                style={{
                                  backgroundColor: `${activePalette.primary}18`,
                                  color: activePalette.primary,
                                }}
                              >
                                {mem.category}
                              </span>
                              <span>{mem.source === 'manual' ? 'Added by you' : 'Learned trait'}</span>
                              <span>·</span>
                              <span>{isActiveInRecall ? 'Active in prompt' : currentSliderLevel === 0 ? 'Paused' : 'Queued'}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleDeleteMemory(mem.id)}
                            title="Forget this characteristic"
                            className={`p-1.5 rounded-lg border transition cursor-pointer shrink-0 ${
                              darkMode
                                ? 'border-white/10 text-slate-400 hover:text-rose-300 hover:bg-rose-500/10'
                                : 'border-slate-200 text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 4. Custom Instructions Card */}
            <div className="liquid-glass overflow-hidden rounded-2xl p-3.5 md:p-6 shadow-xl space-y-3 md:space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 md:gap-3">
                <h3
                  className={`text-sm md:text-base font-bold flex items-center gap-2 ${
                    darkMode ? 'text-slate-100' : 'text-slate-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" style={{ color: activePalette.primary }} />
                  <span>
                    4. Instructions for {isShared ? `${savedGeminiName} & ${savedEclipseName}` : activeTargetLabel}
                  </span>
                </h3>

                <span
                  className={`text-[10px] md:text-[11px] font-mono px-2 md:px-2.5 py-0.5 md:py-1 rounded-lg border self-start sm:self-auto ${
                    currentSavedInstructions.trim()
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : darkMode
                      ? 'bg-slate-900 text-slate-400 border-white/10'
                      : 'bg-slate-100 text-slate-500 border-slate-300'
                  }`}
                >
                  {currentSavedInstructions.trim()
                    ? hasUnsavedInstructions
                      ? 'Unsaved Edits'
                      : 'Instructions Active'
                    : 'No Instructions Set'}
                </span>
              </div>

              {/* Starter Prompt Chips */}
              <div className="space-y-1.5 md:space-y-2">
                <span className="text-[10px] md:text-[11px] font-mono uppercase tracking-wider text-slate-400">
                  Quick Starters (Click to add)
                </span>
                <div className="flex flex-wrap gap-1.5 md:gap-2">
                  {GEMINI_INSTRUCTION_STARTERS.map((starter) => (
                    <button
                      key={starter.id}
                      type="button"
                      onClick={() => handleAppendStarter(starter.instruction)}
                      className={`px-2.5 py-1 md:px-3 md:py-1.5 rounded-xl border text-[11px] md:text-xs font-semibold flex items-center gap-1 md:gap-1.5 transition cursor-pointer ${
                        darkMode
                          ? 'bg-slate-900/75 border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                          : 'bg-white border-slate-300 text-slate-700 hover:text-slate-950 hover:border-slate-400'
                      }`}
                    >
                      <Plus className="w-3 h-3" style={{ color: activePalette.primary }} />
                      <span>{starter.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <textarea
                  rows={4}
                  maxLength={4000}
                  value={currentDraftInstructions}
                  onChange={(e) => handleChangeInstructions(e.target.value)}
                  onBlur={() => {
                    if (instructionsCommitTimerRef.current !== null) {
                      window.clearTimeout(instructionsCommitTimerRef.current);
                      instructionsCommitTimerRef.current = null;
                    }
                    const clipped = currentDraftInstructions.slice(0, 4000);
                    if (clipped !== currentSavedInstructions) {
                      if (activeAgentTarget === 'eclipse') {
                        updatePersonalization({ eclipseCustomInstructions: clipped });
                      } else {
                        updatePersonalization({ customInstructions: clipped });
                      }
                    }
                  }}
                  placeholder={`Examples for ${activeTargetLabel}:\n- Always explain math step-by-step using LaTeX equations.\n- Keep summaries concise unless I ask for an exhaustive deep dive.\n- Use Python and TypeScript for coding examples.`}
                  className={`w-full p-3 md:p-4 rounded-xl border text-xs sm:text-sm leading-relaxed focus:outline-none transition resize-y min-h-[100px] md:min-h-[140px] ${
                    darkMode
                      ? 'bg-slate-950/75 border-white/15 text-slate-100 placeholder-slate-500 focus:border-white/35'
                      : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-slate-500'
                  }`}
                />

                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 md:gap-3 pt-1">
                  <span className="text-[10px] md:text-[11px] font-mono text-slate-400">
                    {currentDraftInstructions.length} / 4000 characters
                  </span>

                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    {(currentDraftInstructions.trim() || currentSavedInstructions.trim()) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (instructionsCommitTimerRef.current !== null) {
                            window.clearTimeout(instructionsCommitTimerRef.current);
                            instructionsCommitTimerRef.current = null;
                          }
                          if (activeAgentTarget === 'eclipse') {
                            setDraftEclipseInstructions('');
                            updatePersonalization({ eclipseCustomInstructions: '' });
                          } else {
                            setDraftInstructions('');
                            updatePersonalization({ customInstructions: '' });
                          }
                        }}
                        className={`px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                          darkMode
                            ? 'border-white/10 text-slate-300 hover:bg-white/10'
                            : 'border-slate-300 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        Clear
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleSaveInstructions}
                      className="px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer hover:brightness-105"
                      style={{
                        background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        color: '#0f172a',
                      }}
                    >
                      {instructionsSavedBadge ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {instructionsSavedBadge
                          ? 'Instructions Saved'
                          : hasUnsavedInstructions
                          ? 'Save Instructions'
                          : 'Save'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {displayedSettingsTab === 'nightcore-mouse' &&
        nightcoreMouseConfig &&
        onUpdateNightcoreMouseConfig && (
          <NightcoreMouseSettingsPanel
            config={nightcoreMouseConfig}
            onUpdateConfig={onUpdateNightcoreMouseConfig}
            activePalette={activePalette}
            darkMode={darkMode}
          />
        )}

      {/* Account Session & Reset Controls (Visible cleanly across Settings) */}
      {displayedSettingsTab !== 'gemini-personalization' &&
        displayedSettingsTab !== 'nightcore-mouse' && (
      <>
      {/* Authenticated Account & Session Management */}
      <div className="p-3.5 md:p-5 rounded-2xl liquid-glass overflow-hidden flex flex-col gap-3 md:gap-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 md:gap-4">
          <div className={`text-xs space-y-1 md:space-y-1.5 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="w-2 h-2 rounded-full"
                style={{
                  backgroundColor: isGuestSession
                    ? '#f59e0b'
                    : cloudSyncStatus === 'error'
                    ? '#f43f5e'
                    : cloudSyncStatus === 'synced'
                    ? '#10b981'
                    : activePalette.primary,
                }}
              />
              <p className={`text-xs md:text-sm font-bold ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                Authenticated Studio Session
              </p>

              {!effectiveOnline ? (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono border bg-amber-500/10 text-amber-300 border-amber-500/30"
                  title="You are offline. Changes are saved locally in IndexedDB and will sync automatically when reconnected."
                >
                  <WifiOff className="w-2.5 h-2.5" />
                  <span>
                    Offline · Saved Locally{pendingOfflineCount > 0 ? ` (${pendingOfflineCount} pending)` : ''}
                  </span>
                </span>
              ) : !isGuestSession ? (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                    cloudSyncStatus === 'error'
                      ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                      : cloudSyncStatus === 'syncing'
                      ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                      : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  }`}
                >
                  {cloudSyncStatus === 'syncing' ? (
                    <>
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                      <span>Syncing to Cloud...</span>
                    </>
                  ) : cloudSyncStatus === 'error' ? (
                    <>
                      <AlertCircle className="w-2.5 h-2.5" />
                      <span>
                        {cloudSyncError && isQuotaExceededError(cloudSyncError)
                          ? 'Sync Paused (Quota)'
                          : 'Cloud Sync Issue'}
                      </span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      <span>
                        Cloud Synced{lastCloudSyncAt ? ` · ${lastCloudSyncAt}` : ''}
                      </span>
                    </>
                  )}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono border bg-amber-500/10 text-amber-400 border-amber-500/30">
                  Local Browser Only (Guest)
                </span>
              )}
            </div>

            <p className="text-[11px] md:text-xs">
              Connected as{' '}
              <span className={`font-mono font-semibold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                {authenticatedEmail
                  ? authenticatedName
                    ? `${authenticatedName} (${authenticatedEmail})`
                    : authenticatedEmail
                  : authenticatedName
                  ? `${authenticatedName} · Guest Session`
                  : 'Guest Session'}
              </span>
            </p>

            {isGuestSession && (
              <p className="hidden sm:block text-[11px] text-amber-400/90">
                Guest sessions stay local to this browser. Connect Google to sync across devices.
              </p>
            )}

            {!isGuestSession && effectiveOnline && cloudSyncStatus === 'error' && cloudSyncError && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-mono text-rose-400 leading-relaxed">
                  {cloudSyncError}
                </p>
                {isQuotaExceededError(cloudSyncError) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                    <a
                      href={getQuotaUpgradeUrl()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-amber-400 hover:text-amber-300 underline underline-offset-2"
                    >
                      <span>Open Firestore Console</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="https://firebase.google.com/pricing#cloud-firestore"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1 underline underline-offset-2 ${
                        darkMode ? 'text-slate-300 hover:text-white' : 'text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      <span>View Quota &amp; Plans</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <PWAInstallButton activePalette={activePalette} darkMode={darkMode} />

            {isGuestSession && onConnectGoogleAccount && (
              <button
                type="button"
                disabled={isConnectingGoogle || !effectiveOnline}
                title={
                  !effectiveOnline
                    ? 'Offline — connecting Google Sign-In requires an internet connection'
                    : 'Connect Google account to sync across devices'
                }
                onClick={async () => {
                  if (!effectiveOnline) return;
                  setIsConnectingGoogle(true);
                  setGoogleConnectError(null);
                  const res = await onConnectGoogleAccount();
                  if (!res.ok && res.error) {
                    setGoogleConnectError(res.error);
                  }
                  setIsConnectingGoogle(false);
                }}
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  color: '#0f172a',
                }}
                className="px-3 py-1.5 md:px-4 md:py-2 rounded-xl text-[11px] md:text-xs font-bold shadow-sm transition flex items-center gap-1.5 cursor-pointer hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isConnectingGoogle ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Connecting Google...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Connect Google Mail to Sync</span>
                  </>
                )}
              </button>
            )}

            {!isGuestSession && onForceCloudSync && (
              <button
                type="button"
                disabled={cloudSyncStatus === 'syncing' || !effectiveOnline}
                title={
                  !effectiveOnline
                    ? 'Offline — cloud sync will resume automatically when your connection returns'
                    : cloudSyncStatus === 'error'
                    ? 'Retry syncing changes to cloud'
                    : 'Sync changes to cloud now'
                }
                onClick={() => {
                  if (!effectiveOnline) return;
                  void onForceCloudSync();
                }}
                className={`px-3 py-1.5 md:px-3.5 md:py-2 rounded-xl text-[11px] md:text-xs font-semibold border transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  darkMode
                    ? 'bg-slate-900/70 hover:bg-white/10 text-slate-200 border-white/15'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                <span>{!effectiveOnline ? 'Sync Queued' : cloudSyncStatus === 'error' ? 'Retry Sync' : 'Sync Now'}</span>
              </button>
            )}

            {onSignOut && (
              <button
                type="button"
                disabled={isSigningOut}
                onClick={() => {
                  if (isGuestSession && (workspaceCount > 0 || folderCount > 1) && !confirmGuestSignOut) {
                    setConfirmGuestSignOut(true);
                    return;
                  }
                  setConfirmGuestSignOut(false);
                  void onSignOut();
                }}
                className={`px-3 py-1.5 md:px-4 md:py-2 rounded-xl text-[11px] md:text-xs font-semibold border transition flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60 ${
                  confirmGuestSignOut
                    ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-500'
                    : darkMode
                    ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/30'
                    : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                }`}
              >
                {isSigningOut ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving &amp; Signing Out...</span>
                  </>
                ) : confirmGuestSignOut ? (
                  <span>Confirm Wipe &amp; Sign Out</span>
                ) : (
                  <span>Sign Out &amp; Disconnect</span>
                )}
              </button>
            )}
          </div>
        </div>

        {confirmGuestSignOut && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-rose-300">
            <span>
              You are in Guest mode with {workspaceCount} {workspaceCount === 1 ? 'workspace' : 'workspaces'}. Signing out clears local browser data — click &ldquo;Connect Google Mail to Sync&rdquo; first to keep them.
            </span>
            <button
              type="button"
              onClick={() => setConfirmGuestSignOut(false)}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        {googleConnectError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-mono text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{googleConnectError}</span>
          </div>
        )}
      </div>

      {/* Data Backup & Restore (Export / Import) */}
      {(onExportData || onImportData) && (
        <div className="p-4 md:p-5 rounded-2xl liquid-glass overflow-hidden space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}22, ${activePalette.accent}22)`,
                  borderColor: `${activePalette.primary}40`,
                  color: activePalette.primary,
                }}
              >
                <HardDrive className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className={`text-sm font-semibold ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                    Data Backup &amp; Restore
                  </p>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                      darkMode
                        ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    Secure Encrypted (.aet) · API keys excluded
                  </span>
                </div>
                <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  Export or import an encrypted <span className="font-mono font-semibold">.aet</span> archive of your workspaces ({workspaceCount}), folders ({folderCount}), tasks ({taskCount}), and settings. Legacy <span className="font-mono">.json</span> backups remain supported.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <input
                ref={importFileInputRef}
                type="file"
                accept=".aet,.json,application/json,application/octet-stream"
                className="hidden"
                onChange={(e) => void handleImportFileChange(e)}
              />
              {onExportData && (
                <button
                  type="button"
                  disabled={isExportingData}
                  onClick={() => void handleExportClick()}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white transition flex items-center gap-1.5 shadow-sm cursor-pointer hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isExportingData ? 'Encrypting .aet...' : 'Export Data (.aet)'}</span>
                </button>
              )}
              {onImportData && (
                <button
                  type="button"
                  disabled={isImportingData}
                  onClick={() => importFileInputRef.current?.click()}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60 ${
                    darkMode
                      ? 'bg-white/5 hover:bg-white/10 text-slate-100 border-white/15'
                      : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import (.aet / .json)</span>
                </button>
              )}
            </div>
          </div>

          {onExportData && (
            <div
              className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center gap-2.5 ${
                darkMode
                  ? 'bg-slate-950/45 border-white/10 text-slate-300'
                  : 'bg-slate-50/80 border-slate-200/90 text-slate-700'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                <span className="text-[11px] font-medium truncate">
                  Optional Export Passphrase (leave empty for automatic secure Aether encryption)
                </span>
              </div>
              <div className="relative flex items-center sm:w-64 shrink-0">
                <input
                  type={showExportPassphrase ? 'text' : 'password'}
                  value={exportPassphrase}
                  onChange={(e) => setExportPassphrase(e.target.value)}
                  placeholder="Optional .aet passphrase..."
                  className={`w-full pr-8 pl-3 py-1.5 rounded-lg text-xs border outline-none transition ${
                    darkMode
                      ? 'bg-slate-900/80 border-white/15 text-slate-100 placeholder-slate-500 focus:border-white/35'
                      : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-slate-400'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowExportPassphrase((p) => !p)}
                  className={`absolute right-2 p-0.5 rounded cursor-pointer ${
                    darkMode ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'
                  }`}
                  aria-label={showExportPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                >
                  {showExportPassphrase ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          )}

          {lockedImportBytes && (
            <form
              onSubmit={(e) => void handleUnlockLockedImport(e)}
              className={`p-3.5 rounded-xl border space-y-2.5 ${
                darkMode
                  ? 'bg-slate-900/75 border-amber-500/35 text-slate-200'
                  : 'bg-amber-50/70 border-amber-300 text-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Lock className="w-4 h-4 shrink-0 text-amber-400" />
                  <p className="text-xs font-semibold truncate">
                    Passphrase required to decrypt {lockedImportBytes.filename} ({formatBackupSize(lockedImportBytes.sizeBytes)})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLockedImportBytes(null);
                    setImportPassphrase('');
                    setBackupFeedback(null);
                  }}
                  className={`text-[11px] font-medium px-2 py-0.5 rounded-md cursor-pointer ${
                    darkMode ? 'hover:bg-white/10 text-slate-400' : 'hover:bg-slate-200 text-slate-600'
                  }`}
                >
                  Cancel
                </button>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative flex-1 flex items-center">
                  <input
                    type={showImportPassphrase ? 'text' : 'password'}
                    value={importPassphrase}
                    onChange={(e) => setImportPassphrase(e.target.value)}
                    placeholder="Enter .aet archive passphrase..."
                    autoFocus
                    className={`w-full pr-8 pl-3 py-1.5 rounded-lg text-xs border outline-none transition ${
                      darkMode
                        ? 'bg-slate-950/80 border-white/15 text-slate-100 placeholder-slate-500 focus:border-amber-400/60'
                        : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-amber-500'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowImportPassphrase((p) => !p)}
                    className={`absolute right-2 p-0.5 rounded cursor-pointer ${
                      darkMode ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'
                    }`}
                    aria-label={showImportPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                  >
                    {showImportPassphrase ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={isDecryptingImport}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 hover:brightness-110 shrink-0"
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                >
                  {isDecryptingImport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>Decrypt Archive</span>
                </button>
              </div>
            </form>
          )}

          {pendingImport && (
            <div
              className={`p-3.5 rounded-xl border space-y-3 ${
                darkMode
                  ? 'bg-slate-900/70 border-white/15 text-slate-200'
                  : 'bg-slate-50/90 border-slate-200 text-slate-800'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">
                    Ready to import: {pendingImport.filename} ({formatBackupSize(pendingImport.sizeBytes)})
                  </p>
                  <p className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    Exported {new Date(pendingImport.summary.exportedAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px] font-medium">
                  {pendingImport.summary.profileName && (
                    <span className={`px-2 py-0.5 rounded-md ${darkMode ? 'bg-white/10' : 'bg-white border border-slate-200'}`}>
                      Profile: {pendingImport.summary.profileName}
                    </span>
                  )}
                  {pendingImport.summary.hasPersonalization && (
                    <span className={`px-2 py-0.5 rounded-md ${darkMode ? 'bg-white/10' : 'bg-white border border-slate-200'}`}>
                      AI Personalisations{pendingImport.summary.learnedMemoryCount > 0 ? ` (${pendingImport.summary.learnedMemoryCount} traits)` : ''}
                    </span>
                  )}
                  <span className={`px-2 py-0.5 rounded-md ${darkMode ? 'bg-white/10' : 'bg-white border border-slate-200'}`}>
                    {pendingImport.summary.workspaceCount} Workspaces
                  </span>
                  {(pendingImport.summary.sourceCount > 0 || (pendingImport.summary.embeddedFileCount ?? 0) > 0) && (
                    <span className={`px-2 py-0.5 rounded-md ${darkMode ? 'bg-white/10' : 'bg-white border border-slate-200'}`}>
                      {pendingImport.summary.sourceCount} Sources{(pendingImport.summary.embeddedFileCount ?? 0) > 0 ? ` (${pendingImport.summary.embeddedFileCount} files)` : ''}
                    </span>
                  )}
                  <span className={`px-2 py-0.5 rounded-md ${darkMode ? 'bg-white/10' : 'bg-white border border-slate-200'}`}>
                    {pendingImport.summary.libraryItemCount} Library Items
                  </span>
                  <span className={`px-2 py-0.5 rounded-md ${darkMode ? 'bg-white/10' : 'bg-white border border-slate-200'}`}>
                    {pendingImport.summary.cardLayoutCount} Dashboard Cards
                  </span>
                  <span className={`px-2 py-0.5 rounded-md ${darkMode ? 'bg-white/10' : 'bg-white border border-slate-200'}`}>
                    {pendingImport.summary.taskCount} Tasks
                  </span>
                  <span className={`px-2 py-0.5 rounded-md ${darkMode ? 'bg-white/10' : 'bg-white border border-slate-200'}`}>
                    {pendingImport.summary.auditCount} Audits
                  </span>
                  <span className={`px-2 py-0.5 rounded-md ${darkMode ? 'bg-white/10' : 'bg-white border border-slate-200'}`}>
                    {pendingImport.summary.studyDayCount} Study Days
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isImportingData}
                  onClick={() => void handleConfirmImport('merge')}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60 hover:brightness-110"
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                >
                  {isImportingData ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>Merge with Current Data (Recommended)</span>
                </button>
                <button
                  type="button"
                  disabled={isImportingData}
                  onClick={() => void handleConfirmImport('replace')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer disabled:opacity-60 ${
                    darkMode
                      ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/35'
                      : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                  }`}
                >
                  Replace All Data
                </button>
                <button
                  type="button"
                  disabled={isImportingData}
                  onClick={() => setPendingImport(null)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                    darkMode
                      ? 'bg-white/5 hover:bg-white/10 text-slate-300'
                      : 'bg-slate-200/70 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {backupFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                backupFeedback.type === 'success'
                  ? darkMode
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : darkMode
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {backupFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{backupFeedback.message}</span>
            </div>
          )}
        </div>
      )}

      {/* Reset & Storage info */}
      <div className="p-3.5 md:p-4 rounded-2xl liquid-glass overflow-hidden flex flex-row items-center justify-between gap-2.5 md:gap-3">
        <div className={`text-xs min-w-0 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
          <p className={`font-semibold truncate ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>
            {isGuestSession ? 'Local Browser Storage (Guest)' : 'Cloud & Local Storage'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            onResetData();
            setIsJustReset(true);
            setTimeout(() => setIsJustReset(false), 1800);
          }}
          className={`px-3 py-1.5 rounded-xl text-[11px] md:text-xs border transition flex items-center gap-1.5 cursor-pointer shrink-0 ${
            isJustReset
              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
              : darkMode
              ? 'bg-slate-900 hover:bg-red-950/60 hover:text-red-300 text-slate-400 border-white/10'
              : 'bg-white hover:bg-red-50 hover:text-red-600 text-slate-600 border-slate-200'
          }`}
        >
          {isJustReset ? <Check className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
          <span>{isJustReset ? 'Account Reset' : 'Reset Account'}</span>
        </button>
      </div>
      </>
      )}
      </div>

      {/* Legal Policies & Downloadable Logo */}
      <div className="p-3.5 md:p-4 rounded-2xl liquid-glass overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/aether-logo.svg"
            alt="Aether Logo"
            className="w-10 h-10 rounded-xl border border-white/15 shrink-0 shadow-sm"
          />
          <div className="min-w-0">
            <p className={`text-xs font-bold truncate ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
              Legal Policies &amp; Official Brand Logo
            </p>
            <p className={`text-[11px] truncate ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              Privacy Policy, Terms &amp; Conditions, and vector/PNG Aether emblem downloads
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setLegalDocTab('privacy')}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
              darkMode
                ? 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/12'
                : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-200'
            }`}
          >
            <Shield className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
            <span>Privacy</span>
          </button>
          <button
            type="button"
            onClick={() => setLegalDocTab('terms')}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
              darkMode
                ? 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/12'
                : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
            <span>Terms</span>
          </button>
          <a
            href="/aether-logo.svg"
            download="aether-logo.svg"
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
              darkMode
                ? 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/12'
                : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-200'
            }`}
            title="Download Aether vector logo (.SVG)"
          >
            <Download className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
            <span>Logo .SVG</span>
          </a>
          <a
            href="/pwa-512x512.png"
            download="aether-logo-512x512.png"
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
              darkMode
                ? 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/12'
                : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-200'
            }`}
            title="Download Aether high-res logo (.PNG)"
          >
            <Download className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
            <span>Logo .PNG</span>
          </a>
        </div>
      </div>

      {/* Minimal App Version */}
      <div
        className={`pt-1 text-center text-[11px] font-mono tracking-wide select-none ${
          darkMode ? 'text-slate-500/80' : 'text-slate-400'
        }`}
      >
        Aether v2.77
      </div>

      <LegalDocsModal
        isOpen={Boolean(legalDocTab)}
        initialTab={legalDocTab || 'privacy'}
        onClose={() => setLegalDocTab(null)}
        darkMode={darkMode}
        activePalette={activePalette}
      />
    </div>
  );
});
