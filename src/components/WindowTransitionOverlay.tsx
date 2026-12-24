import React, { useEffect, useRef, useState } from 'react';
import { useWindowBlurSnapshot } from './WindowBlurStage';
import { useLowEndMode } from '../utils/lowEndMode';

interface WindowTransitionOverlayProps {
  activeTab: string;
  isOneNoteOpen: boolean;
  isGeminiWorkspaceOpen: boolean;
  activeWorkspaceId: string;
  transitionNonce: number;
  transitionMode?: 'slide' | 'frost';
}

type TransitionVariant = 'header' | 'studio-left' | 'studio-right' | 'studio' | 'onenote' | 'gemini';

interface ActiveEffect {
  key: number;
  variant: TransitionVariant;
}

/**
 * Isolated GPU-composited window & studio surface transition veil.
 * - In frost mode: renders a single viewport-fixed frosted backdrop veil whose opacity alone
 *   glides in sync with useWindowBlurSnapshot() (constant blur kernel, zero DOM blur passes).
 * - In slide mode: renders directional slide sheen sweep and unmounts cleanly on completion.
 */
export const WindowTransitionOverlay: React.FC<WindowTransitionOverlayProps> = React.memo(
  ({
    activeTab,
    isOneNoteOpen,
    isGeminiWorkspaceOpen,
    activeWorkspaceId,
    transitionNonce,
    transitionMode = 'frost',
  }) => {
    const [effect, setEffect] = useState<ActiveEffect | null>(null);
    const { phase, timings, preset } = useWindowBlurSnapshot();
    const [lowEndMode] = useLowEndMode();
    const [frostEntered, setFrostEntered] = useState(false);
    const counterRef = useRef(0);
    const prevRef = useRef({
      mounted: false,
      activeTab,
      isOneNoteOpen,
      isGeminiWorkspaceOpen,
      activeWorkspaceId,
      transitionNonce,
    });

    useEffect(() => {
      if (transitionMode !== 'frost' || activeTab === 'lander' || phase === 'idle') {
        setFrostEntered(false);
        return;
      }
      if (phase === 'out') {
        setFrostEntered(false);
        const raf = window.requestAnimationFrame(() => {
          setFrostEntered(true);
        });
        return () => window.cancelAnimationFrame(raf);
      }
      if (phase === 'hold') {
        setFrostEntered(true);
      } else if (phase === 'in') {
        setFrostEntered(false);
      }
    }, [phase, transitionMode, activeTab]);

    useEffect(() => {
      const prev = prevRef.current;
      if (!prev.mounted) {
        prevRef.current = {
          mounted: true,
          activeTab,
          isOneNoteOpen,
          isGeminiWorkspaceOpen,
          activeWorkspaceId,
          transitionNonce,
        };
        return;
      }

      const tabChanged = prev.activeTab !== activeTab;
      const enteredOneNote = isOneNoteOpen && !prev.isOneNoteOpen;
      const exitedOneNote = !isOneNoteOpen && prev.isOneNoteOpen;
      const enteredGemini = isGeminiWorkspaceOpen && !prev.isGeminiWorkspaceOpen;
      const exitedGemini = !isGeminiWorkspaceOpen && prev.isGeminiWorkspaceOpen;
      const studioSurfaceChanged =
        enteredOneNote || exitedOneNote || enteredGemini || exitedGemini;
      const workspaceChanged = prev.activeWorkspaceId !== activeWorkspaceId;
      const nonceChanged = prev.transitionNonce !== transitionNonce;
      const anySurfaceChanged =
        tabChanged || studioSurfaceChanged || workspaceChanged || nonceChanged;

      prevRef.current = {
        mounted: true,
        activeTab,
        isOneNoteOpen,
        isGeminiWorkspaceOpen,
        activeWorkspaceId,
        transitionNonce,
      };

      if (!anySurfaceChanged) return;

      if (activeTab === 'lander' || transitionMode === 'frost') return;

      if (transitionMode === 'slide' && studioSurfaceChanged && !tabChanged) {
        if (enteredOneNote || exitedGemini) {
          setEffect({ key: ++counterRef.current, variant: 'onenote' });
        } else {
          setEffect({ key: ++counterRef.current, variant: 'gemini' });
        }
      }
    }, [
      activeTab,
      isOneNoteOpen,
      isGeminiWorkspaceOpen,
      activeWorkspaceId,
      transitionNonce,
      transitionMode,
    ]);

    // Safety cleanup if CSS animations are reduced/disabled by OS accessibility settings
    useEffect(() => {
      if (!effect) return;
      const activeKey = effect.key;
      const timer = window.setTimeout(() => {
        setEffect((cur) => (cur?.key === activeKey ? null : cur));
      }, 420);
      return () => window.clearTimeout(timer);
    }, [effect]);

    if (lowEndMode) return null;

    if (transitionMode === 'frost' && phase !== 'idle' && activeTab !== 'lander') {
      const zClass = isOneNoteOpen || isGeminiWorkspaceOpen ? 'z-[58]' : 'z-[35]';
      const isWorkspaceOpen = preset === 'workspace-open';
      const easeOut = isWorkspaceOpen
        ? 'cubic-bezier(0.32, 0, 0.2, 1)'
        : 'cubic-bezier(0.32, 0, 0.24, 1)';
      const easeIn = isWorkspaceOpen
        ? 'cubic-bezier(0.16, 1, 0.3, 1)'
        : 'cubic-bezier(0.22, 1, 0.36, 1)';

      const opacity =
        phase === 'out'
          ? frostEntered
            ? 0.78
            : 0
          : phase === 'hold'
          ? 0.78
          : 0;

      const transition =
        phase === 'out'
          ? `opacity ${timings.outSec}s ${easeOut}`
          : phase === 'hold'
          ? 'none'
          : `opacity ${timings.inSec}s ${easeIn}`;

      return (
        <div
          aria-hidden="true"
          className={`fixed inset-0 ${zClass} pointer-events-none`}
          style={{
            contain: 'strict',
            opacity,
            transition,
            willChange: 'opacity',
            backdropFilter: 'blur(6px) saturate(1.06)',
            WebkitBackdropFilter: 'blur(6px) saturate(1.06)',
          }}
        />
      );
    }

    if (!effect) return null;

    if (effect.variant === 'onenote' || effect.variant === 'gemini') {
      const className =
        effect.variant === 'onenote'
          ? 'onenote-enter-frost-sweep'
          : 'onenote-enter-frost-sweep gemini-enter-frost-sweep';
      return (
        <div
          key={`window-fx-${effect.key}`}
          className={className}
          aria-hidden="true"
          onAnimationEnd={() => {
            const activeKey = effect.key;
            setEffect((cur) => (cur?.key === activeKey ? null : cur));
          }}
        />
      );
    }

    if (effect.variant === 'header') {
      return (
        <div
          key={`window-fx-${effect.key}`}
          className="header-window-veil"
          aria-hidden="true"
          onAnimationEnd={(e) => {
            if (e.target !== e.currentTarget) return;
            const activeKey = effect.key;
            setEffect((cur) => (cur?.key === activeKey ? null : cur));
          }}
        >
          <div className="header-window-glow" />
        </div>
      );
    }

    const dirClass =
      effect.variant === 'studio-right'
        ? 'studio-flash-sheen-right'
        : effect.variant === 'studio-left'
        ? 'studio-flash-sheen-left'
        : 'studio-flash-sheen-center';

    return (
      <div
        key={`window-fx-${effect.key}`}
        className="studio-flash-veil"
        aria-hidden="true"
        onAnimationEnd={(e) => {
          if (e.target !== e.currentTarget) return;
          const activeKey = effect.key;
          setEffect((cur) => (cur?.key === activeKey ? null : cur));
        }}
      >
        <div className={`studio-flash-sheen ${dirClass}`} />
      </div>
    );
  }
);

WindowTransitionOverlay.displayName = 'WindowTransitionOverlay';
