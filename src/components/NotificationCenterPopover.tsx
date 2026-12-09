import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  Clock,
  GraduationCap,
  Layers,
  Sparkles,
  Trash2,
  AlertTriangle,
  X,
  MousePointerClick,
  ArrowRight,
} from 'lucide-react';
import { ColorPalette } from '../types';
import { getBlurTransitionTimings, useBlurTransitionSpeed } from '../utils/blurTransitionSpeed';

export interface AppNotificationItem {
  id: string;
  kind: 'task' | 'exam' | 'calendar' | 'planner' | 'source' | 'activity' | 'feature';
  title: string;
  subtitle: string;
  timeLabel?: string;
  urgent?: boolean;
  badge?: string;
  featured?: boolean;
  ctaLabel?: string;
  onCtaClick?: () => void;
  onAction?: () => void;
}

interface NotificationCenterPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  notifications: AppNotificationItem[];
  readIds: Set<string>;
  dismissedIds: Set<string>;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDismiss: (id: string) => void;
  onClearAll: () => void;
  activePalette: ColorPalette;
  darkMode: boolean;
}

type NotificationTab = 'all' | 'upcoming';

export const NotificationCenterPopover: React.FC<NotificationCenterPopoverProps> = React.memo(
  ({
    isOpen,
    onClose,
    anchorRef,
    notifications,
    readIds,
    dismissedIds,
    onMarkRead,
    onMarkAllRead,
    onDismiss,
    onClearAll,
    activePalette,
    darkMode,
  }) => {
    const panelRef = useRef<HTMLDivElement | null>(null);
    const [activeFilter, setActiveFilter] = useState<NotificationTab>('all');
    const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
    const [blurTransitionSpeed] = useBlurTransitionSpeed();
    const blurTimings = useMemo(
      () => getBlurTransitionTimings(blurTransitionSpeed),
      [blurTransitionSpeed]
    );

    const visibleNotifications = useMemo(
      () => notifications.filter((item) => !dismissedIds.has(item.id)),
      [notifications, dismissedIds]
    );

    const filteredNotifications = useMemo(() => {
      if (activeFilter === 'all') return visibleNotifications;
      return visibleNotifications.filter(
        (n) =>
          n.kind === 'task' ||
          n.kind === 'exam' ||
          n.kind === 'calendar' ||
          n.kind === 'planner' ||
          n.kind === 'source'
      );
    }, [visibleNotifications, activeFilter]);

    const unreadCount = useMemo(
      () => visibleNotifications.filter((n) => !readIds.has(n.id)).length,
      [visibleNotifications, readIds]
    );

    // Position the popover directly below the header bell icon, clamped inside the viewport
    useEffect(() => {
      if (!isOpen) return;

      const updatePosition = () => {
        const anchor = anchorRef.current;
        if (!anchor) return;
        const rect = anchor.getBoundingClientRect();
        const width = Math.min(372, window.innerWidth - 24);
        const margin = 12;
        // Right-align to the bell button so it drops cleanly under the header's right end
        let left = rect.right - width + 14;
        left = Math.max(margin, Math.min(window.innerWidth - width - margin, left));
        const top = Math.max(margin, rect.bottom + 14);
        setPos({ top, left, width });
      };

      updatePosition();

      const handleOutsidePointerDown = (e: MouseEvent) => {
        const target = e.target as Node | null;
        if (
          target &&
          !panelRef.current?.contains(target) &&
          !anchorRef.current?.contains(target)
        ) {
          onClose();
        }
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      };

      window.addEventListener('resize', updatePosition, { passive: true });
      window.addEventListener('scroll', updatePosition, { passive: true, capture: true });
      document.addEventListener('mousedown', handleOutsidePointerDown);
      window.addEventListener('keydown', handleKeyDown, true);
      return () => {
        window.removeEventListener('resize', updatePosition);
        window.removeEventListener('scroll', updatePosition, true);
        document.removeEventListener('mousedown', handleOutsidePointerDown);
        window.removeEventListener('keydown', handleKeyDown, true);
      };
    }, [isOpen, anchorRef, onClose]);

    const enterDuration = Math.max(0.18, blurTimings.eclipseInSec * 0.8);
    const exitDuration = Math.max(0.14, blurTimings.eclipseOutSec);

    const renderKindIcon = (item: AppNotificationItem) => {
      switch (item.kind) {
        case 'exam':
          return <GraduationCap className="w-3.5 h-3.5" />;
        case 'calendar':
          return <CalendarClock className="w-3.5 h-3.5" />;
        case 'planner':
          return <Clock className="w-3.5 h-3.5" />;
        case 'source':
          return <AlertTriangle className="w-3.5 h-3.5" />;
        case 'task':
          return <CheckCircle2 className="w-3.5 h-3.5" />;
        case 'feature':
          return <MousePointerClick className="w-3.5 h-3.5" />;
        default:
          return <Layers className="w-3.5 h-3.5" />;
      }
    };

    const filterTabs: Array<{ id: NotificationTab; label: string }> = [
      { id: 'all', label: 'All' },
      { id: 'upcoming', label: 'Upcoming' },
    ];

    if (typeof document === 'undefined') return null;

    return createPortal(
      <AnimatePresence>
        {isOpen && pos && (
          <motion.div
            ref={panelRef}
            key="header-notification-center"
            data-lenis-prevent
            data-lenis-prevent-wheel
            initial={{ opacity: 0, filter: 'blur(16px)', scale: 0.93, y: -10 }}
            animate={{ opacity: 1, filter: 'blur(0px)', scale: 1, y: 0 }}
            exit={{
              opacity: 0,
              filter: 'blur(14px)',
              scale: 0.95,
              y: -8,
              transition: { duration: exitDuration, ease: [0.32, 0, 0.24, 1] },
            }}
            transition={{ duration: enterDuration, ease: [0.16, 1, 0.3, 1] }}
            style={{
              position: 'fixed',
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              width: `${pos.width}px`,
              transformOrigin: 'top right',
              zIndex: 380,
              borderColor: darkMode
                ? `${activePalette.primary}45`
                : `${activePalette.primary}38`,
              boxShadow: darkMode
                ? `0 28px 64px -16px rgba(0, 0, 0, 0.85), 0 0 34px -10px ${activePalette.primary}38, inset 0 1px 0 rgba(255, 255, 255, 0.16)`
                : `0 24px 56px -14px rgba(15, 23, 42, 0.22), 0 0 26px -10px ${activePalette.primary}26, inset 0 1px 0 rgba(255, 255, 255, 0.96)`,
            }}
            className={`rounded-3xl border overflow-hidden flex flex-col backdrop-blur-2xl select-none ${
              darkMode
                ? 'bg-[#0b101d]/86 text-slate-100 border-white/15'
                : 'bg-white/90 text-slate-900 border-slate-200/90'
            }`}
            role="dialog"
            aria-label="Notifications"
          >
            {/* Liquid Glass Specular Rim & Ambient Accent Aura */}
            <div
              className="pointer-events-none absolute inset-x-6 top-0 h-px opacity-85 z-20"
              style={{
                background: `linear-gradient(90deg, transparent, rgba(255,255,255,0.52), ${activePalette.primary}75, transparent)`,
              }}
            />
            <div
              className="pointer-events-none absolute -top-14 -right-10 w-36 h-36 rounded-full blur-3xl opacity-25"
              style={{
                background: `radial-gradient(circle, ${activePalette.primary} 0%, ${activePalette.accent} 70%, transparent 100%)`,
              }}
            />

            {/* Header Row */}
            <div
              className={`relative z-10 flex items-center justify-between gap-2 px-4 py-3 border-b ${
                darkMode
                  ? 'border-white/10 bg-white/[0.025]'
                  : 'border-slate-200/80 bg-white/45'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-7 h-7 rounded-xl border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: `${activePalette.primary}20`,
                    borderColor: `${activePalette.primary}52`,
                    color: activePalette.primary,
                    boxShadow: darkMode
                      ? `0 0 14px -4px ${activePalette.primary}55, inset 0 1px 0 rgba(255,255,255,0.16)`
                      : `0 4px 10px -4px ${activePalette.primary}38`,
                  }}
                >
                  <Bell className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-xs font-bold tracking-tight">Notifications</h3>
                    {unreadCount > 0 && (
                      <span
                        className="px-1.5 py-0.5 rounded-md text-[9.5px] font-mono font-bold border leading-none"
                        style={{
                          backgroundColor: `${activePalette.primary}20`,
                          borderColor: `${activePalette.primary}48`,
                          color: darkMode ? '#ffffff' : activePalette.primary,
                        }}
                      >
                        {unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {unreadCount > 0 && (
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.94 }}
                    type="button"
                    onClick={onMarkAllRead}
                    className={`h-7 px-2 rounded-xl text-[10.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                      darkMode
                        ? 'text-slate-300 hover:text-white hover:bg-white/10'
                        : 'text-slate-600 hover:text-slate-950 hover:bg-slate-900/[0.06]'
                    }`}
                    title="Mark all as read"
                  >
                    <CheckCheck className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                    <span>Read all</span>
                  </motion.button>
                )}

                {visibleNotifications.length > 0 && (
                  <motion.button
                    whileHover={{ scale: 1.07 }}
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={onClearAll}
                    className={`w-7 h-7 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                      darkMode
                        ? 'text-slate-400 hover:text-rose-300 hover:bg-rose-500/15'
                        : 'text-slate-500 hover:text-rose-600 hover:bg-rose-500/10'
                    }`}
                    title="Clear all notifications"
                    aria-label="Clear all notifications"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </motion.button>
                )}

                <motion.button
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  type="button"
                  onClick={onClose}
                  className={`w-7 h-7 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                    darkMode
                      ? 'text-slate-400 hover:text-white hover:bg-white/10'
                      : 'text-slate-500 hover:text-slate-950 hover:bg-slate-900/[0.06]'
                  }`}
                  title="Close notifications"
                  aria-label="Close notifications"
                >
                  <X className="w-3.5 h-3.5" />
                </motion.button>
              </div>
            </div>

            {/* Filter Switcher */}
            <div
              className={`relative z-10 px-3 py-2 border-b ${
                darkMode ? 'border-white/10' : 'border-slate-200/80'
              }`}
            >
              <div
                className={`flex items-center p-0.5 rounded-xl border ${
                  darkMode
                    ? 'bg-white/[0.035] border-white/10 shadow-inner'
                    : 'bg-slate-900/[0.04] border-slate-200/90'
                }`}
              >
                {filterTabs.map((tab) => {
                  const isActive = activeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveFilter(tab.id)}
                      className={`relative flex-1 px-2 py-1 text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        isActive
                          ? darkMode
                            ? 'text-white'
                            : 'text-slate-950'
                          : darkMode
                          ? 'text-slate-400 hover:text-slate-200'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="header-notification-tab-pill"
                          transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                          className="absolute inset-0 rounded-lg border"
                          style={{
                            backgroundColor: `${activePalette.primary}24`,
                            borderColor: `${activePalette.primary}58`,
                            boxShadow: darkMode
                              ? `inset 0 1px 0 rgba(255,255,255,0.16), 0 0 12px -4px ${activePalette.primary}45`
                              : `inset 0 1px 0 rgba(255,255,255,0.9), 0 2px 8px -4px ${activePalette.primary}30`,
                          }}
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Notification Items List */}
            <div className="relative z-10 max-h-[min(390px,54vh)] overflow-y-auto custom-scrollbar overscroll-contain p-2 space-y-1">
              {filteredNotifications.length === 0 ? (
                <div
                  className={`px-4 py-8 text-center space-y-2 ${
                    darkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  <div
                    className={`w-10 h-10 mx-auto rounded-2xl border flex items-center justify-center ${
                      darkMode
                        ? 'bg-white/[0.04] border-white/10 text-slate-400'
                        : 'bg-slate-900/[0.04] border-slate-200/80 text-slate-500'
                    }`}
                  >
                    <Sparkles className="w-4 h-4" style={{ color: activePalette.primary }} />
                  </div>
                  <p className="text-xs font-semibold">All caught up</p>
                  <p className="text-[11px] opacity-75">
                    {activeFilter === 'upcoming'
                      ? 'No upcoming tasks, exams, or scheduled sessions right now.'
                      : 'You have no new notifications right now.'}
                  </p>
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {filteredNotifications.map((item) => {
                    const isUnread = !readIds.has(item.id);
                    const isFeatured = Boolean(item.featured);
                    return (
                      <motion.div
                        key={item.id}
                        layout="position"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: 16, transition: { duration: 0.16 } }}
                        onClick={() => {
                          onMarkRead(item.id);
                          if (item.onAction) {
                            item.onAction();
                            onClose();
                          }
                        }}
                        className={`group relative w-full text-left px-3 py-2.5 rounded-2xl border transition-colors flex items-start gap-2.5 ${
                          item.onAction ? 'cursor-pointer' : 'cursor-default'
                        } ${
                          isFeatured
                            ? darkMode
                              ? 'bg-white/[0.07] hover:bg-white/[0.1]'
                              : 'bg-white/90 hover:bg-white'
                            : isUnread
                            ? darkMode
                              ? 'bg-white/[0.06] border-white/12 hover:bg-white/[0.09]'
                              : 'bg-white/75 border-slate-200/90 hover:bg-white'
                            : darkMode
                            ? 'bg-transparent border-transparent hover:bg-white/[0.04] hover:border-white/[0.08]'
                            : 'bg-transparent border-transparent hover:bg-slate-900/[0.035] hover:border-slate-200/70'
                        }`}
                        style={
                          isFeatured
                            ? {
                                background: darkMode
                                  ? `linear-gradient(135deg, ${activePalette.primary}1c, ${activePalette.accent}12)`
                                  : `linear-gradient(135deg, ${activePalette.primary}18, ${activePalette.accent}10)`,
                                borderColor: `${activePalette.primary}58`,
                                boxShadow: darkMode
                                  ? `0 10px 24px -14px ${activePalette.primary}66, inset 0 1px 0 rgba(255,255,255,0.14)`
                                  : `0 10px 22px -14px ${activePalette.primary}45, inset 0 1px 0 rgba(255,255,255,0.92)`,
                              }
                            : isUnread
                            ? {
                                borderColor: item.urgent
                                  ? 'rgba(244, 63, 94, 0.36)'
                                  : `${activePalette.primary}42`,
                              }
                            : undefined
                        }
                      >
                        <div
                          className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                            item.urgent
                              ? darkMode
                                ? 'bg-rose-500/15 border-rose-400/35 text-rose-300'
                                : 'bg-rose-50 border-rose-200 text-rose-600'
                              : darkMode
                              ? 'bg-white/[0.05] border-white/10 text-slate-300'
                              : 'bg-slate-900/[0.04] border-slate-200/90 text-slate-600'
                          }`}
                          style={
                            isFeatured
                              ? {
                                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                  borderColor: 'transparent',
                                  color: '#0f172a',
                                  boxShadow: `0 4px 12px -4px ${activePalette.primary}85`,
                                }
                              : !item.urgent && isUnread
                              ? {
                                  backgroundColor: `${activePalette.primary}1c`,
                                  borderColor: `${activePalette.primary}45`,
                                  color: activePalette.primary,
                                }
                              : undefined
                          }
                        >
                          {renderKindIcon(item)}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <p
                                className={`text-xs font-bold truncate ${
                                  darkMode ? 'text-slate-100' : 'text-slate-900'
                                }`}
                              >
                                {item.title}
                              </p>
                              {item.badge && (
                                <span
                                  className="px-1.5 py-0.5 rounded-md text-[9px] font-mono font-extrabold tracking-wider uppercase border shrink-0 leading-none"
                                  style={{
                                    backgroundColor: `${activePalette.primary}22`,
                                    borderColor: `${activePalette.primary}58`,
                                    color: darkMode ? '#ffffff' : activePalette.primary,
                                  }}
                                >
                                  {item.badge}
                                </span>
                              )}
                            </div>
                            {item.timeLabel && (
                              <span
                                className={`text-[10px] font-mono shrink-0 ${
                                  item.urgent
                                    ? 'text-rose-400 font-semibold'
                                    : isFeatured
                                    ? darkMode
                                      ? 'text-slate-200 font-semibold'
                                      : 'text-slate-700 font-semibold'
                                    : darkMode
                                    ? 'text-slate-400'
                                    : 'text-slate-500'
                                }`}
                              >
                                {item.timeLabel}
                              </span>
                            )}
                          </div>
                          <p
                            className={`text-[11px] leading-snug mt-0.5 ${
                              isFeatured ? 'line-clamp-3' : 'line-clamp-2'
                            } ${
                              darkMode ? 'text-slate-300/90' : 'text-slate-600'
                            }`}
                          >
                            {item.subtitle}
                          </p>

                          {item.ctaLabel && item.onCtaClick && (
                            <div className="mt-2.5 flex items-center gap-2">
                              <motion.button
                                type="button"
                                whileHover={{ scale: 1.03 }}
                                whileTap={{ scale: 0.96 }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onMarkRead(item.id);
                                  item.onCtaClick?.();
                                  onClose();
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold text-slate-950 shadow-md cursor-pointer transition-all"
                                style={{
                                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                  boxShadow: `0 6px 16px -6px ${activePalette.primary}85`,
                                }}
                              >
                                <span>{item.ctaLabel}</span>
                                <ArrowRight className="w-3 h-3" />
                              </motion.button>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0 mt-0.5">
                          {isUnread && (
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{
                                backgroundColor: item.urgent ? '#f43f5e' : activePalette.primary,
                                boxShadow: `0 0 8px ${
                                  item.urgent ? '#f43f5e' : activePalette.primary
                                }`,
                              }}
                            />
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDismiss(item.id);
                            }}
                            className={`w-5 h-5 rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ${
                              darkMode
                                ? 'text-slate-400 hover:text-white hover:bg-white/10'
                                : 'text-slate-400 hover:text-slate-800 hover:bg-slate-900/[0.06]'
                            }`}
                            title="Dismiss"
                            aria-label={`Dismiss ${item.title}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body
    );
  }
);
