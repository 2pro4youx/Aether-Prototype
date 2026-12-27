import React from 'react';
import { Globe, Brain, Flame, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';

export type AgentModeKind = 'web' | 'thinking' | 'unhinged' | 'grounded';

interface ModeTheme {
  accentDark: string;
  accentLight: string;
  bgDark: string;
  bgLight: string;
  borderDark: string;
  borderLight: string;
  glowDark: string;
  glowLight: string;
  dotColorDark: string;
  dotColorLight: string;
  dotGlow: string;
  iconGlow: string;
}

const MODE_THEMES: Record<AgentModeKind, ModeTheme> = {
  web: {
    accentDark: '#7dd3fc',
    accentLight: '#0369a1',
    bgDark: 'linear-gradient(135deg, rgba(14, 165, 233, 0.34) 0%, rgba(56, 189, 248, 0.16) 100%)',
    bgLight: 'linear-gradient(135deg, rgba(14, 165, 233, 0.19) 0%, rgba(56, 189, 248, 0.09) 100%)',
    borderDark: 'rgba(56, 189, 248, 0.78)',
    borderLight: 'rgba(2, 132, 199, 0.56)',
    glowDark: '0 0 15px -2px rgba(56, 189, 248, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.24)',
    glowLight: '0 2px 10px -2px rgba(2, 132, 199, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
    dotColorDark: '#7dd3fc',
    dotColorLight: '#0284c7',
    dotGlow: '0 0 8px rgba(56, 189, 248, 0.95)',
    iconGlow: 'drop-shadow(0 0 5px rgba(56, 189, 248, 0.7))',
  },
  thinking: {
    accentDark: '#e9d5ff',
    accentLight: '#6d28d9',
    bgDark: 'linear-gradient(135deg, rgba(168, 85, 247, 0.36) 0%, rgba(139, 92, 246, 0.18) 100%)',
    bgLight: 'linear-gradient(135deg, rgba(168, 85, 247, 0.19) 0%, rgba(139, 92, 246, 0.09) 100%)',
    borderDark: 'rgba(192, 132, 252, 0.82)',
    borderLight: 'rgba(124, 58, 237, 0.56)',
    glowDark: '0 0 16px -2px rgba(168, 85, 247, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.24)',
    glowLight: '0 2px 10px -2px rgba(124, 58, 237, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
    dotColorDark: '#d8b4fe',
    dotColorLight: '#7c3aed',
    dotGlow: '0 0 8px rgba(192, 132, 252, 0.95)',
    iconGlow: 'drop-shadow(0 0 5px rgba(192, 132, 252, 0.78))',
  },
  unhinged: {
    accentDark: '#fecdd3',
    accentLight: '#be123c',
    bgDark: 'linear-gradient(135deg, rgba(244, 63, 94, 0.38) 0%, rgba(249, 115, 22, 0.22) 100%)',
    bgLight: 'linear-gradient(135deg, rgba(244, 63, 94, 0.19) 0%, rgba(249, 115, 22, 0.11) 100%)',
    borderDark: 'rgba(251, 113, 133, 0.84)',
    borderLight: 'rgba(225, 29, 72, 0.58)',
    glowDark: '0 0 17px -2px rgba(244, 63, 94, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.24)',
    glowLight: '0 2px 10px -2px rgba(225, 29, 72, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
    dotColorDark: '#fda4af',
    dotColorLight: '#e11d48',
    dotGlow: '0 0 9px rgba(251, 113, 133, 0.95)',
    iconGlow: 'drop-shadow(0 0 6px rgba(251, 113, 133, 0.82))',
  },
  grounded: {
    accentDark: '#6ee7b7',
    accentLight: '#047857',
    bgDark: 'linear-gradient(135deg, rgba(16, 185, 129, 0.32) 0%, rgba(20, 184, 166, 0.16) 100%)',
    bgLight: 'linear-gradient(135deg, rgba(16, 185, 129, 0.18) 0%, rgba(20, 184, 166, 0.08) 100%)',
    borderDark: 'rgba(52, 211, 153, 0.78)',
    borderLight: 'rgba(5, 150, 105, 0.56)',
    glowDark: '0 0 15px -2px rgba(16, 185, 129, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.24)',
    glowLight: '0 2px 10px -2px rgba(5, 150, 105, 0.26), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
    dotColorDark: '#6ee7b7',
    dotColorLight: '#059669',
    dotGlow: '0 0 8px rgba(52, 211, 153, 0.95)',
    iconGlow: 'drop-shadow(0 0 5px rgba(52, 211, 153, 0.72))',
  },
};

export interface ModeIconProps {
  mode: AgentModeKind;
  enabled: boolean;
  darkMode: boolean;
  className?: string;
}

/**
 * High-clarity state icon for Web, Thinking, and Unhinged modes:
 * - Enabled: full-saturation lit icon (filled ember flame / glowing brain / crisp globe)
 * - Disabled: dimmed icon with an animated diagonal strike-off slash so OFF is unmistakable at a glance
 */
export const ModeStateIcon: React.FC<ModeIconProps> = ({
  mode,
  enabled,
  darkMode,
  className = 'w-3.5 h-3.5',
}) => {
  const theme = MODE_THEMES[mode];
  const cutoutStroke = darkMode ? 'rgba(9, 14, 26, 0.92)' : 'rgba(255, 255, 255, 0.95)';

  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
      {mode === 'web' && (
        <Globe
          className={`w-full h-full transition-all duration-200 ${
            enabled ? 'opacity-100 scale-105' : 'opacity-45 scale-95'
          }`}
          style={{
            color: enabled ? (darkMode ? theme.accentDark : theme.accentLight) : undefined,
            filter: enabled && darkMode ? theme.iconGlow : undefined,
          }}
        />
      )}
      {mode === 'thinking' && (
        <Brain
          className={`w-full h-full transition-all duration-200 ${
            enabled ? 'opacity-100 scale-105' : 'opacity-45 scale-95'
          }`}
          style={{
            color: enabled ? (darkMode ? theme.accentDark : theme.accentLight) : undefined,
            fill: enabled
              ? darkMode
                ? 'rgba(192, 132, 252, 0.24)'
                : 'rgba(124, 58, 237, 0.16)'
              : 'none',
            filter: enabled && darkMode ? theme.iconGlow : undefined,
          }}
        />
      )}
      {mode === 'unhinged' && (
        <Flame
          className={`w-full h-full transition-all duration-200 ${
            enabled ? 'opacity-100 scale-110' : 'opacity-45 scale-95'
          }`}
          style={{
            color: enabled ? (darkMode ? '#fda4af' : '#e11d48') : undefined,
            fill: enabled
              ? darkMode
                ? 'rgba(251, 146, 60, 0.72)'
                : 'rgba(249, 115, 22, 0.58)'
              : 'none',
            filter: enabled && darkMode ? theme.iconGlow : undefined,
          }}
        />
      )}
      {mode === 'grounded' && (
        <ShieldCheck
          className={`w-full h-full transition-all duration-200 ${
            enabled ? 'opacity-100 scale-105' : 'opacity-45 scale-95'
          }`}
          style={{
            color: enabled ? (darkMode ? theme.accentDark : theme.accentLight) : undefined,
            fill: enabled
              ? darkMode
                ? 'rgba(52, 211, 153, 0.18)'
                : 'rgba(5, 150, 105, 0.12)'
              : 'none',
            filter: enabled && darkMode ? theme.iconGlow : undefined,
          }}
        />
      )}

      {/* Animated diagonal OFF slash — immediately signals disabled state even in peripheral vision */}
      <svg
        viewBox="0 0 16 16"
        aria-hidden="true"
        className="pointer-events-none absolute -inset-[1px] w-[calc(100%+2px)] h-[calc(100%+2px)] overflow-visible"
      >
        <motion.line
          x1="2.2"
          y1="13.8"
          x2="13.8"
          y2="2.2"
          stroke={cutoutStroke}
          strokeWidth="2.8"
          strokeLinecap="round"
          initial={false}
          animate={{
            pathLength: enabled ? 0 : 1,
            opacity: enabled ? 0 : 0.9,
          }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        />
        <motion.line
          x1="2.2"
          y1="13.8"
          x2="13.8"
          y2="2.2"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          initial={false}
          animate={{
            pathLength: enabled ? 0 : 1,
            opacity: enabled ? 0 : 0.78,
          }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
    </span>
  );
};

export interface ModeToggleButtonProps {
  mode: AgentModeKind;
  enabled: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  darkMode: boolean;
  label: string;
  subtitle?: string;
  title?: string;
  size?: 'xs' | 'dock' | 'sm' | 'md' | 'tile';
  iconOnly?: boolean;
  className?: string;
}

/**
 * Sleek, unmistakably clear ON/OFF toggle button for Web Search, Deep Thinking, Grounded, and Unhinged modes.
 * Uses explicit background gradients (never clobbered by `.liquid-glass-tile`), a lit/hollow status dot,
 * and an animated icon slash when disabled.
 */
export const ModeToggleButton: React.FC<ModeToggleButtonProps> = ({
  mode,
  enabled,
  onClick,
  darkMode,
  label,
  subtitle,
  title,
  size = 'sm',
  iconOnly = false,
  className = '',
}) => {
  const theme = MODE_THEMES[mode];

  if (iconOnly) {
    const dim =
      size === 'xs'
        ? 'w-6 h-6 rounded-lg'
        : size === 'md'
        ? 'w-8 h-8 rounded-xl'
        : 'w-7 h-7 rounded-lg';
    const iconDim = size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5';

    return (
      <motion.button
        type="button"
        whileTap={{ scale: 0.92 }}
        onClick={onClick}
        aria-pressed={enabled}
        aria-label={label}
        title={title || label}
        className={`inline-flex items-center justify-center border transition-all duration-200 select-none cursor-pointer shrink-0 ${dim} ${
          enabled
            ? ''
            : darkMode
            ? 'bg-white/[0.03] border-white/10 text-slate-400/75 hover:text-slate-200 hover:bg-white/[0.08] hover:border-white/20'
            : 'bg-slate-900/[0.03] border-slate-300/80 text-slate-500/85 hover:text-slate-800 hover:bg-slate-200/60 hover:border-slate-400/70'
        } ${className}`}
        style={
          enabled
            ? {
                background: darkMode ? theme.bgDark : theme.bgLight,
                borderColor: darkMode ? theme.borderDark : theme.borderLight,
                color: darkMode ? theme.accentDark : theme.accentLight,
                boxShadow: darkMode ? theme.glowDark : theme.glowLight,
              }
            : undefined
        }
      >
        <ModeStateIcon mode={mode} enabled={enabled} darkMode={darkMode} className={iconDim} />
      </motion.button>
    );
  }

  if (size === 'tile') {
    return (
      <motion.button
        type="button"
        whileTap={{ scale: 0.97 }}
        onClick={onClick}
        aria-pressed={enabled}
        title={title}
        className={`min-h-[52px] px-3 py-2 rounded-2xl border flex items-center justify-between gap-2.5 text-left transition-all duration-200 cursor-pointer ${
          enabled
            ? ''
            : darkMode
            ? 'bg-white/[0.03] border-white/10 text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
            : 'bg-slate-50/90 border-slate-200/90 text-slate-500 hover:bg-slate-100 hover:text-slate-700'
        } ${className}`}
        style={
          enabled
            ? {
                background: darkMode ? theme.bgDark : theme.bgLight,
                borderColor: darkMode ? theme.borderDark : theme.borderLight,
                color: darkMode ? theme.accentDark : theme.accentLight,
                boxShadow: darkMode ? theme.glowDark : theme.glowLight,
              }
            : undefined
        }
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <ModeStateIcon mode={mode} enabled={enabled} darkMode={darkMode} className="w-4 h-4" />
          <div className="min-w-0">
            <p className={`text-xs font-bold leading-tight truncate ${enabled ? '' : 'opacity-80'}`}>
              {label}
            </p>
            <p className="text-[10px] font-semibold tracking-wide opacity-80">
              {subtitle ?? (enabled ? 'ON' : 'OFF')}
            </p>
          </div>
        </div>

        {/* Mini liquid toggle pill */}
        <span
          aria-hidden="true"
          className={`w-8 h-4.5 rounded-full p-0.5 flex items-center shrink-0 transition-colors duration-200 border ${
            enabled
              ? 'justify-end border-transparent'
              : darkMode
              ? 'justify-start bg-slate-900/90 border-white/12'
              : 'justify-start bg-slate-200 border-slate-300/80'
          }`}
          style={
            enabled
              ? {
                  backgroundColor: darkMode ? theme.dotColorDark : theme.dotColorLight,
                  boxShadow: theme.dotGlow,
                }
              : undefined
          }
        >
          <motion.span
            layout
            transition={{ type: 'spring', stiffness: 520, damping: 32 }}
            className={`w-3.5 h-3.5 rounded-full shadow-xs ${
              enabled
                ? darkMode
                  ? 'bg-slate-950'
                  : 'bg-white'
                : darkMode
                ? 'bg-slate-500'
                : 'bg-white'
            }`}
          />
        </span>
      </motion.button>
    );
  }

  const sizeStyles =
    size === 'xs'
      ? {
          btn: 'px-1.5 py-0.5 rounded-lg text-[10px] gap-1',
          icon: 'w-2.5 h-2.5',
          dot: 'w-1.5 h-1.5',
        }
      : size === 'dock'
      ? {
          btn: 'h-9 md:h-auto px-2.5 md:px-2 py-1.5 md:py-1 rounded-xl md:rounded-lg text-[11px] md:text-[10px] gap-1.5 md:gap-1',
          icon: 'w-3.5 h-3.5 md:w-3 md:h-3',
          dot: 'w-1.5 h-1.5',
        }
      : size === 'md'
      ? {
          btn: 'h-9 px-3 rounded-xl text-xs gap-1.5',
          icon: 'w-3.5 h-3.5',
          dot: 'w-2 h-2',
        }
      : {
          btn: 'px-2.5 py-1 rounded-xl text-xs gap-1.5',
          icon: 'w-3.5 h-3.5',
          dot: 'w-1.5 h-1.5',
        };

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.94 }}
      onClick={onClick}
      aria-pressed={enabled}
      title={title}
      className={`inline-flex items-center font-semibold border transition-all duration-200 select-none cursor-pointer shrink-0 ${sizeStyles.btn} ${
        enabled
          ? ''
          : darkMode
          ? 'bg-white/[0.025] border-white/10 text-slate-400/75 hover:text-slate-200 hover:bg-white/[0.07] hover:border-white/20'
          : 'bg-slate-900/[0.03] border-slate-300/80 text-slate-500/85 hover:text-slate-800 hover:bg-slate-200/60 hover:border-slate-400/70'
      } ${className}`}
      style={
        enabled
          ? {
              background: darkMode ? theme.bgDark : theme.bgLight,
              borderColor: darkMode ? theme.borderDark : theme.borderLight,
              color: darkMode ? theme.accentDark : theme.accentLight,
              boxShadow: darkMode ? theme.glowDark : theme.glowLight,
            }
          : undefined
      }
    >
      <ModeStateIcon mode={mode} enabled={enabled} darkMode={darkMode} className={sizeStyles.icon} />
      <span className={enabled ? 'font-bold tracking-[0.01em]' : 'font-medium opacity-80'}>
        {label}
      </span>
      <span
        aria-hidden="true"
        className={`rounded-full shrink-0 transition-all duration-200 ${sizeStyles.dot} ${
          enabled
            ? ''
            : darkMode
            ? 'border border-slate-500/70 bg-transparent'
            : 'border border-slate-400/80 bg-transparent'
        }`}
        style={
          enabled
            ? {
                backgroundColor: darkMode ? theme.dotColorDark : theme.dotColorLight,
                boxShadow: theme.dotGlow,
              }
            : undefined
        }
      />
    </motion.button>
  );
};
