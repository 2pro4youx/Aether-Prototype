import React, { useState } from 'react';
import {
  Zap,
  ShieldCheck,
  Keyboard,
  MousePointerClick,
  RotateCcw,
  Sparkles,
  Trash2,
  CheckCircle2,
  Eye,
  Lock,
  Layers,
} from 'lucide-react';
import { motion } from 'motion/react';
import { ColorPalette } from '../types';
import {
  formatNightcoreSeconds,
  NIGHTCORE_DEFAULT_DWELL_MS,
  NIGHTCORE_MAX_DWELL_MS,
  NIGHTCORE_MIN_DWELL_MS,
  NightcoreMouseConfig,
} from '../utils/nightcoreMouse';

interface NightcoreMouseSettingsPanelProps {
  config: NightcoreMouseConfig;
  onUpdateConfig: (
    updater:
      | Partial<NightcoreMouseConfig>
      | ((prev: NightcoreMouseConfig) => NightcoreMouseConfig)
  ) => void;
  activePalette: ColorPalette;
  darkMode: boolean;
}

const SUPPORTED_WORKSPACES = [
  'Dashboard',
  'My Library',
  'Aether-Notebook',
  'Aether-Note',
  'Gemini Workspace',
  'Eclipse Agent',
  'Analytics & Header',
];

const DWELL_PRESETS = [
  { label: 'Fast (0.5s)', ms: 500 },
  { label: 'Nightcore (1.2s)', ms: 1200 },
  { label: 'Relaxed (2.0s)', ms: 2000 },
];

export const NightcoreMouseSettingsPanel: React.FC<NightcoreMouseSettingsPanelProps> = React.memo(
  ({ config, onUpdateConfig, activePalette, darkMode }) => {
    const [testClickCount, setTestClickCount] = useState(0);
    const [lastTestMessage, setLastTestMessage] = useState<string>(
      'Hover over the test button without clicking to trigger an automatic left click.'
    );

    const renderSwitch = (
      checked: boolean,
      onToggle: () => void,
      ariaLabel: string,
      disabled = false
    ) => (
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={onToggle}
        style={{
          backgroundColor: checked
            ? activePalette.primary
            : darkMode
            ? 'rgba(255,255,255,0.12)'
            : 'rgba(15,23,42,0.14)',
        }}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${
          disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-md transition-transform duration-200 ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    );

    const failsafeRows: Array<{
      key: keyof Pick<
        NightcoreMouseConfig,
        'typingAndScrollGuard' | 'destructiveShield' | 'requireFreshEntry' | 'showVisualRing' | 'modifierSuppress'
      >;
      title: string;
      description: string;
      icon: React.ReactNode;
    }> = [
      {
        key: 'typingAndScrollGuard',
        title: 'Typing, Scroll, Drag & Canvas Guard',
        description:
          'Automatically suspends dwell timers while you type on the keyboard, scroll pages, select text, drag cards, or draw on Aether-Note canvases.',
        icon: <Keyboard className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />,
      },
      {
        key: 'destructiveShield',
        title: 'Destructive Action Shield',
        description:
          'Blocks automatic clicks on Delete, Remove, Reset, Clear All, and Sign Out buttons so resting the pointer over dangerous controls never triggers them.',
        icon: <ShieldCheck className="w-4 h-4 shrink-0 text-rose-400" />,
      },
      {
        key: 'requireFreshEntry',
        title: 'Fresh Entry & Anti-Repeat Lock',
        description:
          'Requires deliberate pointer movement onto a button, ignores newly opened modals appearing under an idle mouse, and never repeat-clicks until you move away.',
        icon: <Lock className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />,
      },
      {
        key: 'showVisualRing',
        title: 'Live Radial Charge Ring',
        description:
          'Displays a smooth countdown ring around your cursor while dwelling so you always see a click coming and can slide off effortlessly to cancel.',
        icon: <Eye className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />,
      },
      {
        key: 'modifierSuppress',
        title: 'Instant Escape & Modifier Abort',
        description:
          'Press Esc to cancel any charging click immediately, hold Ctrl / Alt / Meta to temporarily pause dwell, or press Alt + N anywhere to toggle Nightcore Mouse.',
        icon: <Zap className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />,
      },
    ];

    return (
      <div className="space-y-4 md:space-y-6 onenote-page-content-reveal">
        {/* Hero Enable Card */}
        <div
          className="liquid-glass rounded-2xl p-4 md:p-6 shadow-xl border relative overflow-hidden"
          style={{
            borderColor: config.enabled
              ? `${activePalette.primary}58`
              : darkMode
              ? 'rgba(255,255,255,0.12)'
              : 'rgba(148,163,184,0.35)',
          }}
        >
          <div
            className="pointer-events-none absolute -top-16 -right-12 w-48 h-48 rounded-full blur-3xl opacity-20"
            style={{
              background: `radial-gradient(circle, ${activePalette.primary} 0%, ${activePalette.accent} 70%, transparent 100%)`,
            }}
          />

          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div
                className="w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 shadow-md"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}30, ${activePalette.accent}24)`,
                  borderColor: `${activePalette.primary}58`,
                  color: activePalette.primary,
                }}
              >
                <MousePointerClick className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3
                    className={`text-base md:text-lg font-extrabold tracking-tight ${
                      darkMode ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    Nightcore Mouse
                  </h3>
                  <span
                    className="px-2 py-0.5 rounded-md text-[10px] font-mono font-extrabold uppercase tracking-wider border"
                    style={{
                      backgroundColor: `${activePalette.primary}22`,
                      borderColor: `${activePalette.primary}55`,
                      color: darkMode ? '#ffffff' : activePalette.primary,
                    }}
                  >
                    Beta
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold border ${
                      config.enabled
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-400'
                        : darkMode
                        ? 'bg-white/5 border-white/10 text-slate-400'
                        : 'bg-slate-200/70 border-slate-300 text-slate-600'
                    }`}
                  >
                    {config.enabled
                      ? `ACTIVE · ${formatNightcoreSeconds(config.dwellMs)}`
                      : 'DISABLED'}
                  </span>
                </div>
                <p className={`text-xs md:text-sm leading-relaxed max-w-2xl ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                  Hands-free precision clicking for everything across Aether — buttons, workspace blocks,
                  header controls, cards, menus, and inputs. Keep your cursor over any control for{' '}
                  <strong className={darkMode ? 'text-white' : 'text-slate-900'}>
                    {formatNightcoreSeconds(config.dwellMs)}
                  </strong>{' '}
                  to automatically left-click, backed by smart failsafes while typing, scrolling, or dragging.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 self-start sm:self-center">
              <div className="text-right hidden md:block">
                <p className={`text-[11px] font-bold ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                  {config.enabled ? 'Enabled' : 'Disabled'}
                </p>
                <p className="text-[10px] font-mono opacity-65">Hotkey: Alt + N</p>
              </div>
              {renderSwitch(
                config.enabled,
                () => onUpdateConfig((prev) => ({ ...prev, enabled: !prev.enabled })),
                'Toggle Nightcore Mouse'
              )}
            </div>
          </div>

          {/* Supported Workspaces Strip */}
          <div
            className={`relative mt-4 pt-3.5 border-t flex items-center gap-2 flex-wrap ${
              darkMode ? 'border-white/10' : 'border-slate-200/80'
            }`}
          >
            <span className="text-[10px] font-mono uppercase tracking-wider opacity-65 flex items-center gap-1 mr-1">
              <Layers className="w-3 h-3" style={{ color: activePalette.primary }} />
              <span>Active Across:</span>
            </span>
            {SUPPORTED_WORKSPACES.map((ws) => (
              <span
                key={ws}
                className={`text-[10.5px] font-medium px-2 py-0.5 rounded-lg border ${
                  darkMode
                    ? 'bg-white/[0.04] border-white/10 text-slate-300'
                    : 'bg-white/75 border-slate-200/90 text-slate-700'
                }`}
              >
                {ws}
              </span>
            ))}
          </div>
        </div>

        {/* Dwell Timing & Calibration */}
        <div className="liquid-glass overflow-hidden rounded-2xl p-4 md:p-6 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4
                className={`text-sm md:text-base font-bold flex items-center gap-2 ${
                  darkMode ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                <Zap className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />
                <span>Hover Dwell Threshold</span>
              </h4>
              <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                Tune dwell timing from <strong>0.10s</strong> to <strong>2.00s</strong> — Nightcore preset is <strong>1.20s</strong>.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className="text-xs font-mono font-extrabold px-3 py-1 rounded-xl border tabular-nums"
                style={{
                  backgroundColor: `${activePalette.primary}1e`,
                  borderColor: `${activePalette.primary}50`,
                  color: darkMode ? '#ffffff' : activePalette.primary,
                }}
              >
                {formatNightcoreSeconds(config.dwellMs)}
              </span>
              {config.dwellMs !== NIGHTCORE_DEFAULT_DWELL_MS && (
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ dwellMs: NIGHTCORE_DEFAULT_DWELL_MS })}
                  className={`px-2.5 py-1 rounded-xl border text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                    darkMode
                      ? 'bg-white/5 border-white/12 text-slate-300 hover:text-white hover:bg-white/10'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                  title="Reset to 1.20s Nightcore default"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>1.20s</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <input
              type="range"
              min={NIGHTCORE_MIN_DWELL_MS}
              max={NIGHTCORE_MAX_DWELL_MS}
              step={10}
              value={config.dwellMs}
              onChange={(e) => onUpdateConfig({ dwellMs: Number(e.target.value) })}
              className="w-full accent-amber-400 cursor-pointer"
              style={{ accentColor: activePalette.primary }}
              aria-label="Nightcore Mouse dwell time in milliseconds"
            />
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {DWELL_PRESETS.map((preset) => {
                  const isActive = config.dwellMs === preset.ms;
                  return (
                    <button
                      key={preset.ms}
                      type="button"
                      onClick={() => onUpdateConfig({ dwellMs: preset.ms })}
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
              <span className="text-[10.5px] font-mono opacity-60">
                Range: 0.10s – 2.00s
              </span>
            </div>
          </div>
        </div>

        {/* Smart Failsafes Grid */}
        <div className="liquid-glass overflow-hidden rounded-2xl p-4 md:p-6 shadow-xl space-y-4">
          <div>
            <h4
              className={`text-sm md:text-base font-bold flex items-center gap-2 ${
                darkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />
              <span>Failsafes & Accidental Click Prevention</span>
            </h4>
            <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              Multi-layer protection ensures Nightcore Mouse never triggers clicks when your mouse isn&apos;t actively being used to click.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {failsafeRows.map((row) => {
              const isOn = config[row.key];
              return (
                <div
                  key={row.key}
                  className={`p-3.5 rounded-2xl border flex items-start justify-between gap-3 transition-colors ${
                    darkMode
                      ? 'bg-white/[0.03] border-white/10'
                      : 'bg-white/65 border-slate-200/85'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                        darkMode
                          ? 'bg-white/[0.04] border-white/10'
                          : 'bg-slate-900/[0.03] border-slate-200/90'
                      }`}
                    >
                      {row.icon}
                    </div>
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-bold ${
                          darkMode ? 'text-slate-100' : 'text-slate-900'
                        }`}
                      >
                        {row.title}
                      </p>
                      <p
                        className={`text-[11px] leading-relaxed mt-0.5 ${
                          darkMode ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        {row.description}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 mt-0.5">
                    {renderSwitch(
                      isOn,
                      () => onUpdateConfig((prev) => ({ ...prev, [row.key]: !prev[row.key] })),
                      `Toggle ${row.title}`
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Interactive Live Test Sandbox */}
        <div className="liquid-glass overflow-hidden rounded-2xl p-4 md:p-6 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4
                className={`text-sm md:text-base font-bold flex items-center gap-2 ${
                  darkMode ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                <Sparkles className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />
                <span>Live Test Pad</span>
              </h4>
              <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                {config.enabled
                  ? `Rest your cursor on the target button for ${formatNightcoreSeconds(config.dwellMs)} to test hands-free clicking, or hover the protected button to verify the failsafe.`
                  : 'Turn on Nightcore Mouse above, then hover over the buttons below to try it live.'}
              </p>
            </div>
            <span
              className={`text-[11px] font-mono font-bold px-2.5 py-1 rounded-xl border shrink-0 self-start sm:self-center ${
                darkMode
                  ? 'bg-white/[0.04] border-white/10 text-slate-300'
                  : 'bg-white/80 border-slate-200 text-slate-700'
              }`}
            >
              Triggered: {testClickCount}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              type="button"
              data-nightcore-safe="true"
              onClick={() => {
                setTestClickCount((c) => c + 1);
                setLastTestMessage(
                  `Nightcore click triggered at ${new Date().toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })} — move off & back to re-arm.`
                );
              }}
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                color: '#0f172a',
                boxShadow: `0 10px 24px -10px ${activePalette.primary}90`,
              }}
              className="px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 cursor-pointer shadow-md"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Hover {formatNightcoreSeconds(config.dwellMs)} to Auto-Click</span>
            </motion.button>

            <button
              type="button"
              data-nightcore-destructive="true"
              onClick={() => {
                setLastTestMessage(
                  config.destructiveShield
                    ? 'Manual click worked! Destructive Shield blocks only hands-free auto-clicks.'
                    : 'Destructive Shield is currently OFF — turn it ON to protect destructive buttons.'
                );
              }}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 border transition cursor-pointer ${
                darkMode
                  ? 'bg-rose-500/15 border-rose-400/35 text-rose-300 hover:bg-rose-500/25'
                  : 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100'
              }`}
            >
              <Trash2 className="w-4 h-4" />
              <span>Protected Delete Button Test</span>
            </button>
          </div>

          <p className={`text-[11px] font-mono ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
            {lastTestMessage}
          </p>
        </div>
      </div>
    );
  }
);
