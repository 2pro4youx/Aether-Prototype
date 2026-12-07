import React, { useEffect, useRef, useState } from 'react';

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

function getStudioIndex(isGeminiOpen: boolean, isOneNoteOpen: boolean): number {
  if (isGeminiOpen) return 0; // Left: Gemini Workspace
  if (isOneNoteOpen) return 2; // Right: Aether-Note
  return 1; // Center: Aether-Notebook
}

/**
 * Isolated GPU-composited window & studio surface transition veil.
 * - Top-header tab switches get a sleek top-radiating luminous mist veil.
 * - Studio switches (Gemini / Aether-Notebook / Aether-Note) get a directional
 *   soft flash + subtle single-pass frosted diffusion sweep.
 * Runs locally without re-rendering <App /> and unmounts cleanly on completion.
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

      const prevStudioIdx = getStudioIndex(prev.isGeminiWorkspaceOpen, prev.isOneNoteOpen);
      const nextStudioIdx = getStudioIndex(isGeminiWorkspaceOpen, isOneNoteOpen);

      prevRef.current = {
        mounted: true,
        activeTab,
        isOneNoteOpen,
        isGeminiWorkspaceOpen,
        activeWorkspaceId,
        transitionNonce,
      };

      if (!anySurfaceChanged) return;

      // Skip overlay when returning to or leaving the full-canvas lander splash
      if (activeTab === 'lander') return;

      if (transitionMode === 'slide' && studioSurfaceChanged && !tabChanged) {
        if (enteredOneNote || exitedGemini) {
          setEffect({ key: ++counterRef.current, variant: 'onenote' });
        } else {
          setEffect({ key: ++counterRef.current, variant: 'gemini' });
        }
        return;
      }

      // Studio surface switch (Aether-Notebook <-> Aether-Note <-> Gemini Workspace)
      if (studioSurfaceChanged && !tabChanged) {
        const direction: TransitionVariant =
          nextStudioIdx > prevStudioIdx
            ? 'studio-right'
            : nextStudioIdx < prevStudioIdx
            ? 'studio-left'
            : 'studio';
        setEffect({ key: ++counterRef.current, variant: direction });
        return;
      }

      // Top-header window/tab change or workspace switch
      if (tabChanged) {
        setEffect({ key: ++counterRef.current, variant: 'header' });
      } else {
        setEffect({ key: ++counterRef.current, variant: 'studio' });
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
