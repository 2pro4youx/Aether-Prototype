import React, { useRef, useState } from 'react';
import { Reorder, useDragControls } from 'motion/react';
import { ColorPalette } from '../../types';
import {
  CARD_ITEM_INITIAL,
  CARD_ITEM_ANIMATE,
  CARD_ITEM_EXIT,
  CARD_CHIP_INITIAL,
  CARD_CHIP_ANIMATE,
  CARD_CHIP_EXIT,
} from './cardItemMotion';

interface SubCardReorderItemProps<T> {
  value: T;
  axis?: 'x' | 'y';
  disabled?: boolean;
  variant?: 'row' | 'chip';
  activePalette: ColorPalette;
  darkMode: boolean;
  className?: string;
  onCardClick?: () => void;
  children: (ctx: {
    isDragging: boolean;
    wasJustDragged: () => boolean;
    startDragFromHandle: (e: React.PointerEvent) => void;
  }) => React.ReactNode;
}

const SPRING_TRANSITION = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 30,
  mass: 0.65,
};

const INTERACTIVE_SELECTOR =
  'button, input, textarea, select, option, a, label, [data-no-drag="true"]';

/**
 * Sleek Workspace-Studio-matched Reorder.Item wrapper for Dashboard sub-cards.
 * - Isolates pointer drags from parent Dashboard card drag handlers ([data-subcard-drag="true"]).
 * - Lets interactive buttons/sliders/inputs work natively while allowing smooth drag-to-reorder
 *   from anywhere on the tile or grip handle with Workspace Studio spring physics & lift glow.
 */
export function SubCardReorderItem<T>({
  value,
  axis = 'y',
  disabled = false,
  variant = 'row',
  activePalette,
  darkMode,
  className = '',
  children,
}: SubCardReorderItemProps<T>) {
  const dragControls = useDragControls();
  const [isDragging, setIsDragging] = useState(false);
  const justDraggedRef = useRef(false);
  const resetTimerRef = useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const isChip = variant === 'chip';

  const triggerDragStart = (e: React.PointerEvent) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    dragControls.start(e);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    // Always shield from parent Dashboard card drag / metaverse drag
    e.stopPropagation();
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const target = e.target as HTMLElement | null;
    // Allow explicit grip handle to always initiate drag (mouse & touch)
    if (target?.closest('[data-subcard-grip="true"]')) {
      dragControls.start(e);
      return;
    }
    // On touch devices, let vertical row touches scroll the list natively unless using the grip handle
    if (e.pointerType === 'touch' && !isChip) return;
    // For chips, the whole chip is a button, so allow drag directly on chip unless marked data-no-drag
    if (isChip) {
      if (target?.closest('[data-no-drag="true"]')) return;
      dragControls.start(e);
      return;
    }
    // For rows, skip drag initiation on nested interactive buttons/inputs/sliders
    if (target?.closest(INTERACTIVE_SELECTOR)) return;

    dragControls.start(e);
  };

  const wasJustDragged = () => justDraggedRef.current;

  return (
    <Reorder.Item
      as="div"
      value={value}
      layout="position"
      dragListener={false}
      dragControls={dragControls}
      drag={disabled ? false : axis}
      dragElastic={0.14}
      dragTransition={{ bounceStiffness: 460, bounceDamping: 32 }}
      data-subcard-drag="true"
      draggable={false}
      onDragStart={() => {
        if (resetTimerRef.current !== null) {
          window.clearTimeout(resetTimerRef.current);
          resetTimerRef.current = null;
        }
        justDraggedRef.current = true;
        setIsDragging(true);
      }}
      onDragEnd={() => {
        setIsDragging(false);
        resetTimerRef.current = window.setTimeout(() => {
          justDraggedRef.current = false;
          resetTimerRef.current = null;
        }, 120);
      }}
      onPointerDown={handlePointerDown}
      initial={isChip ? CARD_CHIP_INITIAL : CARD_ITEM_INITIAL}
      animate={{
        ...(isChip ? CARD_CHIP_ANIMATE : CARD_ITEM_ANIMATE),
        scale: isDragging ? (isChip ? 1.05 : 1.025) : 1,
        transition: SPRING_TRANSITION,
      }}
      exit={isChip ? CARD_CHIP_EXIT : CARD_ITEM_EXIT}
      whileDrag={{
        scale: isChip ? 1.05 : 1.025,
        y: isChip ? -2 : -2,
        zIndex: 80,
        boxShadow: darkMode
          ? `0 16px 34px -8px rgba(0, 0, 0, 0.58), 0 0 20px -2px ${activePalette.primary}45`
          : `0 14px 30px -8px rgba(15, 23, 42, 0.22), 0 0 18px -2px ${activePalette.primary}38`,
      }}
      transition={{
        layout: SPRING_TRANSITION,
        scale: SPRING_TRANSITION,
        opacity: { duration: 0.2, ease: [0.22, 1, 0.36, 1] },
      }}
      style={{
        position: 'relative',
        zIndex: isDragging ? 80 : undefined,
        transformOrigin: 'center center',
        willChange: isDragging ? 'transform' : undefined,
        borderRadius: isChip ? '0.5rem' : '0.75rem',
        touchAction: isDragging ? 'none' : isChip ? undefined : 'pan-y',
      }}
      className={`dashboard-item-motion select-none ${
        isDragging ? 'z-[80] cursor-grabbing' : ''
      } ${className}`}
    >
      {children({
        isDragging,
        wasJustDragged,
        startDragFromHandle: triggerDragStart,
      })}
    </Reorder.Item>
  );
}
