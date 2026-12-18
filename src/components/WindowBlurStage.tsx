import React, { useSyncExternalStore } from 'react';
import { motion } from 'motion/react';
import {
  BlurTransitionTimings,
  getBlurTransitionTimings,
} from '../utils/blurTransitionSpeed';

export type WindowBlurPhase = 'idle' | 'out' | 'hold' | 'in';

interface WindowBlurSnapshot {
  phase: WindowBlurPhase;
  timings: BlurTransitionTimings;
}

let currentSnapshot: WindowBlurSnapshot = {
  phase: 'idle',
  timings: getBlurTransitionTimings(),
};

const listeners = new Set<() => void>();

export function getWindowBlurSnapshot(): WindowBlurSnapshot {
  return currentSnapshot;
}

export function setWindowBlurSnapshot(
  phase: WindowBlurPhase,
  timings?: BlurTransitionTimings
): void {
  const nextTimings = timings ?? currentSnapshot.timings;
  if (
    currentSnapshot.phase === phase &&
    currentSnapshot.timings === nextTimings
  ) {
    return;
  }
  currentSnapshot = {
    phase,
    timings: nextTimings,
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
    const { phase, timings } = useWindowBlurSnapshot();

    return (
      <motion.main
        data-window-blur-stage="main"
        initial={false}
        animate={
          phase === 'out'
            ? { opacity: 0, filter: 'blur(7px)', y: -4, scale: 0.994 }
            : phase === 'hold'
            ? { opacity: 0, filter: 'blur(7px)', y: 6, scale: 0.994 }
            : phase === 'in'
            ? { opacity: 1, filter: 'blur(0px)', y: 0, scale: 1 }
            : { opacity: 1, filter: 'none', y: 0, scale: 1 }
        }
        transition={
          phase === 'hold' || phase === 'idle'
            ? { duration: 0 }
            : phase === 'out'
            ? { duration: timings.outSec, ease: [0.32, 0, 0.24, 1] }
            : { duration: timings.inSec, ease: [0.22, 1, 0.36, 1] }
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
    const { phase, timings } = useWindowBlurSnapshot();
    const useWindowBlurMotion = !standalone && transitionMode === 'frost';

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
              ? { opacity: 0, filter: 'blur(7px)', y: -6, scale: 0.994 }
              : phase === 'hold'
              ? { opacity: 0, filter: 'blur(7px)', y: 8, scale: 0.994 }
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
              ? { duration: timings.outSec, ease: [0.32, 0, 0.24, 1] }
              : { duration: timings.inSec, ease: [0.22, 1, 0.36, 1] }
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
