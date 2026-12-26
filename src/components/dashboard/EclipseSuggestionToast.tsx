import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Sparkles, X } from 'lucide-react';
import { ColorPalette } from '../../types';
import { EclipseMoonIcon } from '../EclipseMoonIcon';
import { useEclipseCycle } from '../../utils/eclipseCycles';
import {
  dispatchOpenEclipseWithPrompt,
  ECLIPSE_DASHBOARD_TIPS,
  ECLIPSE_SUGGESTION_LAST_SHOWN_KEY,
  EclipseSuggestionTip,
  useEclipseSuggestionsEnabled,
} from '../../utils/eclipseSuggestions';
import { useLowEndMode } from '../../utils/lowEndMode';
import { getReadableAccentTextColor } from '../../utils/contrastUtils';

interface EclipseSuggestionToastProps {
  active: boolean;
  blocked?: boolean;
  isOnline: boolean;
  activePalette: ColorPalette;
  darkMode: boolean;
  onOpenSettings?: () => void;
}

const DISPLAY_DURATION_MS = 20_000;
const INITIAL_DELAY_MS = 10_000;
const COOLDOWN_MS = 2 * 60 * 60 * 1000; // Appear occasionally (~at most once every 2h)

export const EclipseSuggestionToast: React.FC<EclipseSuggestionToastProps> = React.memo(
  ({ active, blocked = false, isOnline, activePalette, darkMode, onOpenSettings }) => {
    const [suggestionsEnabled] = useEclipseSuggestionsEnabled();
    const [lowEndMode] = useLowEndMode();
    const { cycle, festivalTheme } = useEclipseCycle();
    const accentText = getReadableAccentTextColor(activePalette.primary, darkMode);

    const [visibleTip, setVisibleTip] = useState<EclipseSuggestionTip | null>(null);
    const [isPaused, setIsPaused] = useState(false);
    const [remainingMs, setRemainingMs] = useState(DISPLAY_DURATION_MS);
    const triggeredThisMountRef = useRef(false);

    // Schedule occasional appearance when settled on Dashboard
    useEffect(() => {
      if (!active || blocked || !suggestionsEnabled || triggeredThisMountRef.current || visibleTip) {
        return;
      }

      let lastShown = 0;
      try {
        lastShown = Number(localStorage.getItem(ECLIPSE_SUGGESTION_LAST_SHOWN_KEY) || '0') || 0;
      } catch {
        lastShown = 0;
      }
      if (lastShown > 0 && Date.now() - lastShown < COOLDOWN_MS) {
        return;
      }

      const timer = window.setTimeout(() => {
        if (triggeredThisMountRef.current) return;
        triggeredThisMountRef.current = true;
        const tipIndex = Math.floor(Math.random() * ECLIPSE_DASHBOARD_TIPS.length);
        const chosen = ECLIPSE_DASHBOARD_TIPS[tipIndex] || ECLIPSE_DASHBOARD_TIPS[0];
        try {
          localStorage.setItem(ECLIPSE_SUGGESTION_LAST_SHOWN_KEY, String(Date.now()));
        } catch {
          // Ignore storage errors
        }
        setRemainingMs(DISPLAY_DURATION_MS);
        setVisibleTip(chosen);
      }, INITIAL_DELAY_MS);

      return () => window.clearTimeout(timer);
    }, [active, blocked, suggestionsEnabled, visibleTip]);

    // Dismiss immediately if suggestions are disabled or Dashboard leaves
    useEffect(() => {
      if (!suggestionsEnabled || !active || blocked) {
        setVisibleTip(null);
      }
    }, [suggestionsEnabled, active, blocked]);

    // Accurate 20-second auto-dismiss timer (pauses cleanly while hovered)
    useEffect(() => {
      if (!visibleTip || isPaused) return;
      const startedAt = Date.now();
      const targetAt = startedAt + remainingMs;

      const interval = window.setInterval(() => {
        const left = Math.max(0, targetAt - Date.now());
        setRemainingMs(left);
        if (left <= 0) {
          setVisibleTip(null);
        }
      }, 200);

      return () => window.clearInterval(interval);
    }, [visibleTip, isPaused]); // eslint-disable-line react-hooks/exhaustive-deps

    const progressPct = Math.max(0, Math.min(1, remainingMs / DISPLAY_DURATION_MS));
    const secondsLeft = Math.max(1, Math.ceil(remainingMs / 1000));

    return (
      <AnimatePresence>
        {visibleTip && (
          <motion.aside
            key={visibleTip.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: { duration: lowEndMode ? 0.16 : 0.3, ease: [0.22, 1, 0.36, 1] },
            }}
            exit={{
              opacity: 0,
              y: 10,
              scale: 0.96,
              transition: { duration: lowEndMode ? 0.12 : 0.2 },
            }}
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
            style={{
              borderColor: `${activePalette.primary}55`,
              boxShadow: darkMode
                ? `0 20px 50px -12px rgba(0,0,0,0.85), 0 0 24px -8px ${activePalette.primary}35`
                : `0 20px 50px -12px rgba(15,23,42,0.18), 0 0 20px -8px ${activePalette.primary}25`,
            }}
            className={`fixed bottom-20 right-3.5 md:bottom-24 md:right-6 z-[165] w-[min(340px,calc(100vw-28px))] rounded-2xl border overflow-hidden liquid-glass no-lift ${
              darkMode
                ? 'bg-slate-950/92 text-slate-100'
                : 'bg-white/95 text-slate-900'
            }`}
          >
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: '#0b0f18',
                      borderColor: `${activePalette.primary}50`,
                    }}
                  >
                    <EclipseMoonIcon
                      size={18}
                      cycleId={cycle.id}
                      festivalTheme={festivalTheme}
                      dimmed={!isOnline}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider">
                      <Sparkles className="w-3 h-3 shrink-0" style={{ color: accentText }} />
                      <span style={{ color: accentText }} className="font-bold">
                        Eclipse Tip
                      </span>
                      <span className={darkMode ? 'text-slate-600' : 'text-slate-400'}>·</span>
                      <span className={`tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                        {isPaused ? 'Paused' : `${secondsLeft}s`}
                      </span>
                    </div>
                    <h4 className="text-xs font-bold leading-snug truncate">
                      {visibleTip.headline}
                    </h4>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setVisibleTip(null)}
                  className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                    darkMode
                      ? 'text-slate-400 hover:text-white hover:bg-white/10'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  aria-label="Dismiss Eclipse tip"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className={`text-[11.5px] leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                {visibleTip.body}
              </p>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                {onOpenSettings ? (
                  <button
                    type="button"
                    onClick={() => {
                      setVisibleTip(null);
                      onOpenSettings();
                    }}
                    className={`text-[10.5px] underline-offset-2 hover:underline cursor-pointer ${
                      darkMode ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Turn off in Settings
                  </button>
                ) : (
                  <span className={`text-[10.5px] ${darkMode ? 'text-slate-500' : 'text-slate-500'}`}>
                    Disable in Settings
                  </span>
                )}

                <button
                  type="button"
                  disabled={!isOnline}
                  title={
                    isOnline
                      ? 'Open Eclipse with this prompt'
                      : 'Reconnect to ask Eclipse'
                  }
                  onClick={() => {
                    const prompt = visibleTip.prompt;
                    setVisibleTip(null);
                    dispatchOpenEclipseWithPrompt(prompt);
                  }}
                  style={{
                    backgroundColor: `${activePalette.primary}22`,
                    borderColor: `${activePalette.primary}55`,
                    color: accentText,
                  }}
                  className="px-2.5 py-1 rounded-xl border text-[11px] font-semibold flex items-center gap-1 transition hover:opacity-90 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <span>{visibleTip.ctaLabel}</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* 20s Countdown Progress Rail */}
            <div className={`h-[2px] w-full ${darkMode ? 'bg-white/10' : 'bg-slate-200'}`}>
              <div
                className="h-full origin-left transition-transform duration-200 ease-linear"
                style={{
                  transform: `scaleX(${progressPct})`,
                  background: `linear-gradient(90deg, ${activePalette.primary}, ${activePalette.accent})`,
                }}
              />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    );
  }
);

EclipseSuggestionToast.displayName = 'EclipseSuggestionToast';
