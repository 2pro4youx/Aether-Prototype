import React, { useSyncExternalStore } from 'react';
import {
  BlurTransitionTimings,
  getBlurTransitionTimings,
} from '../utils/blurTransitionSpeed';
import { useLowEndMode } from '../utils/lowEndMode';

export type WindowBlurPhase = 'idle' | 'out' | 'hold' | 'in';
export type WindowBlurPreset = 'default' | 'workspace-open';

interface WindowBlurSnapshot {
  phase: WindowBlurPhase;
  timings: BlurTransitionTimings;
  preset: WindowBlurPreset;
}

let currentSnapshot: WindowBlurSnapshot = {
  phase: 'idle',
  timings: getBlurTransitionTimings(),
  preset: 'default',
};

const listeners = new Set<() => void>();

export function getWindowBlurSnapshot(): WindowBlurSnapshot {
  return currentSnapshot;
}

export function setWindowBlurSnapshot(
  phase: WindowBlurPhase,
  timings?: BlurTransitionTimings,
  preset?: WindowBlurPreset
): void {
  const nextTimings = timings ?? currentSnapshot.timings;
  const nextPreset = phase === 'idle' ? 'default' : preset ?? currentSnapshot.preset;
  if (
    currentSnapshot.phase === phase &&
    currentSnapshot.timings === nextTimings &&
    currentSnapshot.preset === nextPreset
  ) {
    return;
  }
  currentSnapshot = {
    phase,
    timings: nextTimings,
    preset: nextPreset,
  };
  if (typeof document !== 'undefined') {
    if (phase !== 'idle') {
      document.documentElement.setAttribute('data-window-transitioning', 'true');
    } else {
      document.documentElement.removeAttribute('data-window-transitioning');
    }
  }
  listeners.forEach((listener) => listener());
}

function subscribeWindowBlur(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useWindowBlurSnapshot(): WindowBlurSnapshot {
  return useSyncExternalStore(
    subscribeWindowBlur,
    getWindowBlurSnapshot,
    getWindowBlurSnapshot
  );
}

interface WindowBlurMotionMainProps {
  className?: string;
  isOccluded?: boolean;
  children: React.ReactNode;
}

export const WindowBlurMotionMain: React.FC<WindowBlurMotionMainProps> = React.memo(
  ({ className, isOccluded = false, children }) => {
    const { phase, timings, preset } = useWindowBlurSnapshot();
    const [lowEndMode] = useLowEndMode();
    const isWorkspaceOpen = preset === 'workspace-open';

    let stageStyle: React.CSSProperties;
    if (isOccluded) {
      stageStyle = {
        opacity: 0,
        visibility: 'hidden',
        pointerEvents: 'none',
        transform: 'none',
      };
    } else if (phase === 'idle') {
      stageStyle = {
        opacity: 1,
        transform: 'none',
      };
    } else if (lowEndMode) {
      if (phase === 'out') {
        stageStyle = {
          opacity: 0,
          transform: 'translate3d(0, 4px, 0)',
          backfaceVisibility: 'hidden',
          willChange: 'opacity, transform',
          transition:
            'opacity 0.13s cubic-bezier(0.32, 0, 0.24, 1), transform 0.13s cubic-bezier(0.32, 0, 0.24, 1)',
        };
      } else if (phase === 'hold') {
        stageStyle = {
          opacity: 0,
          transform: 'translate3d(0, -3px, 0)',
          backfaceVisibility: 'hidden',
          willChange: 'opacity, transform',
          transition: 'none',
        };
      } else {
        stageStyle = {
          opacity: 1,
          transform: 'translate3d(0, 0, 0)',
          backfaceVisibility: 'hidden',
          willChange: 'opacity, transform',
          transition:
            'opacity 0.2s cubic-bezier(0.22, 1, 0.36, 1), transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)',
        };
      }
    } else if (phase === 'out') {
      const ease = isWorkspaceOpen
        ? 'cubic-bezier(0.32, 0, 0.2, 1)'
        : 'cubic-bezier(0.32, 0, 0.24, 1)';
      stageStyle = {
        opacity: 0,
        transform: 'translate3d(0, 6px, 0)',
        backfaceVisibility: 'hidden',
        willChange: 'opacity, transform',
        transition: `opacity ${timings.outSec}s ${ease}, transform ${timings.outSec}s ${ease}`,
      };
    } else if (phase === 'hold') {
      stageStyle = {
        opacity: 0,
        transform: 'translate3d(0, -5px, 0)',
        backfaceVisibility: 'hidden',
        willChange: 'opacity, transform',
        transition: 'none',
      };
    } else {
      // phase === 'in'
      const ease = isWorkspaceOpen
        ? 'cubic-bezier(0.16, 1, 0.3, 1)'
        : 'cubic-bezier(0.22, 1, 0.36, 1)';
      stageStyle = {
        opacity: 1,
        transform: 'translate3d(0, 0, 0)',
        backfaceVisibility: 'hidden',
        willChange: 'opacity, transform',
        transition: `opacity ${timings.inSec}s ${ease}, transform ${timings.inSec}s ${ease}`,
      };
    }

    return (
      <main
        data-window-blur-stage="main"
        style={stageStyle}
        className={className}
      >
        {children}
      </main>
    );
  }
);

WindowBlurMotionMain.displayName = 'WindowBlurMotionMain';

interface WindowBlurMotionSurfaceProps {
  stage: 'onenote' | 'gemini';
  rootAttrName?: 'data-onenote-root' | 'data-gemini-workspace-root';
  standalone?: boolean;
  isOpen: boolean;
  transitionMode: 'slide' | 'frost';
  className: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export const WindowBlurMotionSurface: React.FC<WindowBlurMotionSurfaceProps> = React.memo(
  ({
    stage,
    rootAttrName,
    standalone = false,
    isOpen,
    transitionMode,
    className,
    style,
    children,
  }) => {
    const { phase, timings, preset } = useWindowBlurSnapshot();
    const [lowEndMode] = useLowEndMode();
    const useWindowBlurMotion = !standalone && transitionMode === 'frost';
    const isWorkspaceOpen = preset === 'workspace-open';

    let mergedStyle: React.CSSProperties | undefined = style;

    if (useWindowBlurMotion) {
      if (!isOpen) {
        mergedStyle = {
          ...style,
          opacity: 0,
          transform: 'none',
          transition: 'none',
          willChange: 'auto',
        };
      } else if (lowEndMode) {
        if (phase === 'out') {
          mergedStyle = {
            ...style,
            opacity: 0,
            transform: 'translate3d(0, 4px, 0)',
            backfaceVisibility: 'hidden',
            willChange: 'opacity, transform',
            transition:
              'opacity 0.13s cubic-bezier(0.32, 0, 0.24, 1), transform 0.13s cubic-bezier(0.32, 0, 0.24, 1)',
          };
        } else if (phase === 'hold') {
          mergedStyle = {
            ...style,
            opacity: 0,
            transform: 'translate3d(0, -3px, 0)',
            backfaceVisibility: 'hidden',
            willChange: 'opacity, transform',
            transition: 'none',
          };
        } else {
          mergedStyle = {
            ...style,
            opacity: 1,
            transform: 'translate3d(0, 0, 0)',
            backfaceVisibility: 'hidden',
            willChange: phase === 'in' ? 'opacity, transform' : 'auto',
            transition:
              phase === 'in'
                ? 'opacity 0.2s cubic-bezier(0.22, 1, 0.36, 1), transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)'
                : undefined,
          };
        }
      } else if (phase === 'out') {
        const ease = isWorkspaceOpen
          ? 'cubic-bezier(0.32, 0, 0.2, 1)'
          : 'cubic-bezier(0.32, 0, 0.24, 1)';
        mergedStyle = {
          ...style,
          opacity: 0,
          transform: 'translate3d(0, 6px, 0)',
          backfaceVisibility: 'hidden',
          willChange: 'opacity, transform',
          transition: `opacity ${timings.outSec}s ${ease}, transform ${timings.outSec}s ${ease}`,
        };
      } else if (phase === 'hold') {
        mergedStyle = {
          ...style,
          opacity: 0,
          transform: 'translate3d(0, -5px, 0)',
          backfaceVisibility: 'hidden',
          willChange: 'opacity, transform',
          transition: 'none',
        };
      } else if (phase === 'in') {
        const ease = isWorkspaceOpen
          ? 'cubic-bezier(0.16, 1, 0.3, 1)'
          : 'cubic-bezier(0.22, 1, 0.36, 1)';
        mergedStyle = {
          ...style,
          opacity: 1,
          transform: 'translate3d(0, 0, 0)',
          backfaceVisibility: 'hidden',
          willChange: 'opacity, transform',
          transition: `opacity ${timings.inSec}s ${ease}, transform ${timings.inSec}s ${ease}`,
        };
      } else {
        // phase === 'idle' — settled state
        mergedStyle = {
          ...style,
          opacity: 1,
          transform: 'none',
        };
      }
    }

    return (
      <div
        {...(rootAttrName ? { [rootAttrName]: 'true' } : {})}
        data-window-blur-stage={useWindowBlurMotion ? stage : undefined}
        aria-hidden={!isOpen}
        className={className}
        style={mergedStyle}
      >
        {children}
      </div>
    );
  }
);

WindowBlurMotionSurface.displayName = 'WindowBlurMotionSurface';
