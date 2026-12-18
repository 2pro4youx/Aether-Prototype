import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Maximize2, Minimize2 } from 'lucide-react';

export function useRetainedModalItem<T>(item: T | null): [T | null, () => void] {
  const [retained, setRetained] = useState<T | null>(item);
  useEffect(() => {
    if (item !== null) {
      setRetained(item);
    }
  }, [item]);
  const clearRetained = useCallback(() => {
    if (item === null) {
      setRetained(null);
    }
  }, [item]);
  return [item ?? retained, clearRetained];
}

interface DocumentFullscreenToggleButtonProps {
  isExpanded: boolean;
  onToggle: () => void;
  darkMode: boolean;
  accentHex?: string;
}

export const DocumentFullscreenToggleButton: React.FC<DocumentFullscreenToggleButtonProps> = ({
  isExpanded,
  onToggle,
  darkMode,
  accentHex,
}) => {
  return (
    <motion.button
      type="button"
      onClick={onToggle}
      whileHover={{ scale: 1.06 }}
      whileTap={{ scale: 0.92 }}
      transition={{ type: 'spring', stiffness: 520, damping: 28 }}
      className={`p-1.5 rounded-xl border text-xs transition-colors cursor-pointer relative overflow-hidden ${
        isExpanded
          ? darkMode
            ? 'bg-white/15 border-white/25 text-white shadow-sm'
            : 'bg-slate-200/90 border-slate-300 text-slate-900 shadow-xs'
          : darkMode
          ? 'bg-white/5 border-white/12 text-slate-300 hover:text-white hover:bg-white/10'
          : 'bg-slate-100 border-slate-200 text-slate-700 hover:text-slate-900'
      }`}
      style={
        isExpanded && accentHex
          ? { borderColor: `${accentHex}70`, boxShadow: `0 0 14px -2px ${accentHex}45` }
          : undefined
      }
      title={isExpanded ? 'Exit fullscreen (Esc)' : 'Enter fullscreen'}
      aria-label={isExpanded ? 'Exit fullscreen' : 'Enter fullscreen'}
    >
      <AnimatePresence mode="wait" initial={false}>
        {isExpanded ? (
          <motion.span
            key="minimize"
            initial={{ opacity: 0, scale: 0.65, rotate: 45 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.65, rotate: -45 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-center justify-center"
          >
            <Minimize2 className="w-4 h-4" />
          </motion.span>
        ) : (
          <motion.span
            key="maximize"
            initial={{ opacity: 0, scale: 0.65, rotate: -45 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.65, rotate: 45 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-center justify-center"
          >
            <Maximize2 className="w-4 h-4" />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
};

interface DocumentViewerModalProps {
  isOpen: boolean;
  isExpanded: boolean;
  onExitExpanded?: () => void;
  onClose: () => void;
  onExitComplete?: () => void;
  zIndexClassName?: string;
  darkMode: boolean;
  accentHex?: string;
  compactWindowHeight?: boolean;
  panelClassName?: string;
  header: React.ReactNode;
  children: React.ReactNode;
}

const MODAL_SIZE_SPRING = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 31,
  mass: 0.82,
};

export const DocumentViewerModal: React.FC<DocumentViewerModalProps> = ({
  isOpen,
  isExpanded,
  onExitExpanded,
  onClose,
  onExitComplete,
  zIndexClassName = 'z-[95]',
  darkMode,
  accentHex = '#38bdf8',
  compactWindowHeight = false,
  panelClassName = '',
  header,
  children,
}) => {
  const [viewport, setViewport] = useState<{ vw: number; vh: number }>(() =>
    typeof window !== 'undefined'
      ? { vw: window.innerWidth, vh: window.innerHeight }
      : { vw: 1280, vh: 800 }
  );
  const prevExpandedRef = useRef<boolean>(isExpanded);
  const [transitionMode, setTransitionMode] = useState<'enter' | 'leave' | null>(null);
  const [pulseSeq, setPulseSeq] = useState(0);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const syncSize = () => {
      setViewport({ vw: window.innerWidth, vh: window.innerHeight });
    };
    syncSize();
    window.addEventListener('resize', syncSize, { passive: true });
    return () => window.removeEventListener('resize', syncSize);
  }, [isOpen]);

  // Trigger sleek edge flare + optical settle whenever fullscreen toggles while open
  useEffect(() => {
    if (!isOpen) {
      prevExpandedRef.current = isExpanded;
      setTransitionMode(null);
      return;
    }
    if (prevExpandedRef.current !== isExpanded) {
      setTransitionMode(isExpanded ? 'enter' : 'leave');
      setPulseSeq((s) => s + 1);
      prevExpandedRef.current = isExpanded;
      const timer = window.setTimeout(() => {
        setTransitionMode(null);
      }, 460);
      return () => window.clearTimeout(timer);
    }
  }, [isExpanded, isOpen]);

  // Escape exits fullscreen cleanly before closing modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (isExpanded && onExitExpanded) {
        onExitExpanded();
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, isExpanded, onExitExpanded, onClose]);

  if (typeof document === 'undefined') return null;

  const { vw, vh } = viewport;
  const isSmall = vw < 640;

  const windowedW = Math.max(280, Math.min(896, vw - (isSmall ? 24 : 40)));
  const windowedH = Math.max(
    320,
    Math.min(Math.round(vh * (compactWindowHeight ? 0.8 : 0.86)), compactWindowHeight ? 620 : 800)
  );
  const fullW = Math.max(280, vw - (isSmall ? 12 : 22));
  const fullH = Math.max(320, vh - (isSmall ? 12 : 22));

  const targetW = isExpanded ? fullW : windowedW;
  const targetH = isExpanded ? fullH : windowedH;
  const targetRadius = isExpanded ? 16 : 22;
  const targetPadding = isExpanded ? (isSmall ? 14 : 20) : isSmall ? 16 : 24;

  return createPortal(
    <AnimatePresence onExitComplete={onExitComplete}>
      {isOpen && (
        <motion.div
          key="document-viewer-backdrop"
          data-lenis-prevent
          initial={{ opacity: 0, backgroundColor: 'rgba(0, 0, 0, 0)' }}
          animate={{
            opacity: 1,
            backgroundColor: isExpanded ? 'rgba(2, 6, 23, 0.86)' : 'rgba(2, 6, 23, 0.72)',
          }}
          exit={{ opacity: 0, backgroundColor: 'rgba(0, 0, 0, 0)' }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          onClick={onClose}
          className={`fixed inset-0 ${zIndexClassName} pointer-events-auto flex items-center justify-center backdrop-blur-md`}
        >
          <motion.div
            key="document-viewer-shell"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            initial={{
              opacity: 0,
              scale: 0.94,
              y: 14,
              width: targetW,
              height: targetH,
              borderRadius: targetRadius,
              padding: targetPadding,
            }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              width: targetW,
              height: targetH,
              borderRadius: targetRadius,
              padding: targetPadding,
            }}
            exit={{
              opacity: 0,
              scale: 0.95,
              y: 10,
              transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] },
            }}
            transition={{
              opacity: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
              scale: { type: 'spring', stiffness: 360, damping: 30 },
              y: { type: 'spring', stiffness: 360, damping: 30 },
              width: MODAL_SIZE_SPRING,
              height: MODAL_SIZE_SPRING,
              borderRadius: MODAL_SIZE_SPRING,
              padding: MODAL_SIZE_SPRING,
            }}
            className={`relative border shadow-2xl flex flex-col overflow-hidden ${
              isExpanded ? 'gap-3' : 'gap-4'
            } ${
              darkMode
                ? 'bg-slate-900/95 border-white/20 text-slate-100'
                : 'bg-white/95 border-slate-200 text-slate-900'
            } ${panelClassName}`}
            style={{
              willChange: 'width, height, transform, opacity, border-radius',
              borderColor: isExpanded ? `${accentHex}75` : undefined,
            }}
          >
            {/* Sleek optical border pulse when entering / leaving fullscreen */}
            {pulseSeq > 0 && transitionMode && (
              <motion.div
                key={`fs-pulse-${pulseSeq}`}
                aria-hidden="true"
                initial={{
                  opacity: 0.72,
                  scale: transitionMode === 'enter' ? 0.985 : 1.012,
                }}
                animate={{
                  opacity: 0,
                  scale: 1,
                }}
                transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-none absolute inset-0 z-30 rounded-[inherit]"
                style={{
                  boxShadow: `inset 0 0 0 1.5px ${accentHex}, inset 0 0 36px ${accentHex}24`,
                }}
              />
            )}

            {/* Modal Header */}
            {header}

            {/* Document Viewport Body with subtle kinetic settle */}
            <motion.div
              animate={
                transitionMode
                  ? {
                      scale: transitionMode === 'enter' ? [0.988, 1] : [1.008, 1],
                      opacity: [0.88, 1],
                    }
                  : { scale: 1, opacity: 1 }
              }
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="flex-1 min-h-0 flex flex-col rounded-xl overflow-hidden"
            >
              {children}
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
