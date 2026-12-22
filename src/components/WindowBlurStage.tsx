import React, { useSyncExternalStore } from 'react';
import { motion } from 'motion/react';
import {
  BlurTransitionTimings,
  getBlurTransitionTimings,
} from '../utils/blurTransitionSpeed';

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
  children: React.ReactNode;
}

export const WindowBlurMotionMain: React.FC<WindowBlurMotionMainProps> = React.memo(
  ({ className, children }) => {
    const { phase, timings, preset } = useWindowBlurSnapshot();
    const isWorkspaceOpen = preset === 'workspace-open';

    return (
      <motion.main
        data-window-blur-stage="main"
        initial={false}
        animate={
          phase === 'out'
            ? {
                opacity: 0,
                filter: isWorkspaceOpen ? 'blur(8px)' : 'blur(7px)',
                y: isWorkspaceOpen ? -6 : -4,
                scale: isWorkspaceOpen ? 0.992 : 0.994,
              }
            : phase === 'hold'
            ? {
                opacity: 0,
                filter: isWorkspaceOpen ? 'blur(9px)' : 'blur(7px)',
                y: isWorkspaceOpen ? 14 : 6,
                scale: isWorkspaceOpen ? 0.985 : 0.994,
              }
            : phase === 'in'
            ? { opacity: 1, filter: 'blur(0px)', y: 0, scale: 1 }
            : { opacity: 1, filter: 'none', y: 0, scale: 1 }
        }
        transition={
          phase === 'hold' || phase === 'idle'
            ? { duration: 0 }
            : phase === 'out'
            ? {
                duration: timings.outSec,
                ease: isWorkspaceOpen ? [0.32, 0, 0.2, 1] : [0.32, 0, 0.24, 1],
              }
            : {
                duration: timings.inSec,
                ease: isWorkspaceOpen ? [0.16, 1, 0.3, 1] : [0.22, 1, 0.36, 1],
              }
        }
        style={{
          willChange: phase === 'idle' ? 'auto' : 'opacity, filter, transform',
        }}
        className={className}
      >
        {children}
      </motion.main>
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
    const useWindowBlurMotion = !standalone && transitionMode === 'frost';
    const isWorkspaceOpen = preset === 'workspace-open';

    const mergedStyle: React.CSSProperties | undefined = standalone
      ? style
      : {
          ...style,
          willChange:
            useWindowBlurMotion && isOpen && phase !== 'idle'
              ? 'opacity, filter, transform'
              : 'auto',
        };

    return (
      <motion.div
        {...(rootAttrName ? { [rootAttrName]: 'true' } : {})}
        data-window-blur-stage={useWindowBlurMotion ? stage : undefined}
        aria-hidden={!isOpen}
        initial={false}
        animate={
          useWindowBlurMotion
            ? !isOpen
              ? { opacity: 0, filter: 'none', y: 0, scale: 1 }
              : phase === 'out'
              ? {
                  opacity: 0,
                  filter: isWorkspaceOpen ? 'blur(8px)' : 'blur(7px)',
                  y: isWorkspaceOpen ? -7 : -6,
                  scale: isWorkspaceOpen ? 0.992 : 0.994,
                }
              : phase === 'hold'
              ? {
                  opacity: 0,
                  filter: isWorkspaceOpen ? 'blur(9px)' : 'blur(7px)',
                  y: isWorkspaceOpen ? 14 : 8,
                  scale: isWorkspaceOpen ? 0.985 : 0.994,
                }
              : phase === 'in'
              ? { opacity: 1, filter: 'blur(0px)', y: 0, scale: 1 }
              : { opacity: 1, filter: 'none', y: 0, scale: 1 }
            : undefined
        }
        transition={
          useWindowBlurMotion
            ? !isOpen || phase === 'hold' || phase === 'idle'
              ? { duration: 0 }
              : phase === 'out'
              ? {
                  duration: timings.outSec,
                  ease: isWorkspaceOpen ? [0.32, 0, 0.2, 1] : [0.32, 0, 0.24, 1],
                }
              : {
                  duration: timings.inSec,
                  ease: isWorkspaceOpen ? [0.16, 1, 0.3, 1] : [0.22, 1, 0.36, 1],
                }
            : undefined
        }
        className={className}
        style={mergedStyle}
      >
        {children}
      </motion.div>
    );
  }
);

WindowBlurMotionSurface.displayName = 'WindowBlurMotionSurface';
