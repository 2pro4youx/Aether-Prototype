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
    if (isOccluded || phase === 'idle') {
      stageStyle = {
        opacity: 1,
      };
    } else if (lowEndMode) {
      if (phase === 'out') {
        stageStyle = {
          opacity: 0,
          transition: 'opacity 0.09s ease-out',
        };
      } else if (phase === 'hold') {
        stageStyle = {
          opacity: 0,
          transition: 'none',
        };
      } else {
        stageStyle = {
          opacity: 1,
          transition: 'opacity 0.12s ease-out',
        };
      }
    } else if (phase === 'out') {
      const ease = isWorkspaceOpen
        ? 'cubic-bezier(0.32, 0, 0.2, 1)'
        : 'cubic-bezier(0.32, 0, 0.24, 1)';
      stageStyle = {
        opacity: 0,
        transform: isWorkspaceOpen
          ? 'translate3d(0, -6px, 0) scale(0.992)'
          : 'translate3d(0, -4px, 0) scale(0.994)',
        transition: `opacity ${timings.outSec}s ${ease}, transform ${timings.outSec}s ${ease}`,
        willChange: 'opacity, transform',
      };
    } else if (phase === 'hold') {
      stageStyle = {
        opacity: 0,
        transform: isWorkspaceOpen
          ? 'translate3d(0, 12px, 0) scale(0.986)'
          : 'translate3d(0, 6px, 0) scale(0.994)',
        transition: 'none',
        willChange: 'opacity, transform',
      };
    } else {
      // phase === 'in'
      const ease = isWorkspaceOpen
        ? 'cubic-bezier(0.16, 1, 0.3, 1)'
        : 'cubic-bezier(0.22, 1, 0.36, 1)';
      stageStyle = {
        opacity: 1,
        transform: 'translate3d(0, 0, 0) scale(1)',
        transition: `opacity ${timings.inSec}s ${ease}, transform ${timings.inSec}s ${ease}`,
        willChange: 'opacity, transform',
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
          transition: 'none',
          willChange: 'auto',
        };
      } else if (lowEndMode) {
        if (phase === 'out') {
          mergedStyle = {
            ...style,
            opacity: 0,
            transition: 'opacity 0.09s ease-out',
          };
        } else if (phase === 'hold') {
          mergedStyle = {
            ...style,
            opacity: 0,
            transition: 'none',
          };
        } else {
          mergedStyle = {
            ...style,
            opacity: 1,
            transition: phase === 'in' ? 'opacity 0.12s ease-out' : undefined,
          };
        }
      } else if (phase === 'out') {
        const ease = isWorkspaceOpen
          ? 'cubic-bezier(0.32, 0, 0.2, 1)'
          : 'cubic-bezier(0.32, 0, 0.24, 1)';
        mergedStyle = {
          ...style,
          opacity: 0,
          transform: isWorkspaceOpen
            ? 'translate3d(0, -7px, 0) scale(0.992)'
            : 'translate3d(0, -6px, 0) scale(0.994)',
          transition: `opacity ${timings.outSec}s ${ease}, transform ${timings.outSec}s ${ease}`,
          willChange: 'opacity, transform',
        };
      } else if (phase === 'hold') {
        mergedStyle = {
          ...style,
          opacity: 0,
          transform: isWorkspaceOpen
            ? 'translate3d(0, 12px, 0) scale(0.986)'
            : 'translate3d(0, 8px, 0) scale(0.994)',
          transition: 'none',
          willChange: 'opacity, transform',
        };
      } else if (phase === 'in') {
        const ease = isWorkspaceOpen
          ? 'cubic-bezier(0.16, 1, 0.3, 1)'
          : 'cubic-bezier(0.22, 1, 0.36, 1)';
        mergedStyle = {
          ...style,
          opacity: 1,
          transform: 'translate3d(0, 0, 0) scale(1)',
          transition: `opacity ${timings.inSec}s ${ease}, transform ${timings.inSec}s ${ease}`,
          willChange: 'opacity, transform',
        };
      } else {
        // phase === 'idle' — always guarantee opacity: 1 when open
        mergedStyle = {
          ...style,
          opacity: 1,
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
