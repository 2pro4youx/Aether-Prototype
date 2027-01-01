import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlarmClock, BellRing, CalendarClock, Timer, X } from 'lucide-react';
import { ColorPalette } from '../types';
import {
  INAPP_NOTIFICATION_DISMISS_EVENT,
  INAPP_NOTIFICATION_EVENT,
  InAppNotificationAction,
  InAppNotificationPayload,
  stopAlarmRingLoop,
} from '../utils/systemNotifications';

interface AetherNotificationToastStackProps {
  activePalette: ColorPalette;
  darkMode: boolean;
  lowEndMode?: boolean;
}

export const AetherNotificationToastStack: React.FC<AetherNotificationToastStackProps> = React.memo(
  ({ activePalette, darkMode, lowEndMode = false }) => {
    const [toasts, setToasts] = useState<InAppNotificationPayload[]>([]);

    const dismissToast = useCallback((id: string) => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, []);

    useEffect(() => {
      const onIncoming = (e: Event) => {
        const payload = (e as CustomEvent<InAppNotificationPayload>).detail;
        if (!payload || !payload.id) return;

        setToasts((prev) => {
          const withoutSameTag = payload.tag
            ? prev.filter((t) => t.tag !== payload.tag)
            : prev;
          return [payload, ...withoutSameTag].slice(0, 3);
        });
      };

      const onDismissByTagOrId = (e: Event) => {
        const detail = (e as CustomEvent<{ id?: string; tag?: string }>).detail;
        if (!detail) return;
        setToasts((prev) =>
          prev.filter((t) => {
            if (detail.id && t.id === detail.id) return false;
            if (detail.tag && t.tag === detail.tag) return false;
            return true;
          })
        );
      };

      window.addEventListener(INAPP_NOTIFICATION_EVENT, onIncoming);
      window.addEventListener(INAPP_NOTIFICATION_DISMISS_EVENT, onDismissByTagOrId);
      return () => {
        window.removeEventListener(INAPP_NOTIFICATION_EVENT, onIncoming);
        window.removeEventListener(INAPP_NOTIFICATION_DISMISS_EVENT, onDismissByTagOrId);
      };
    }, []);

    useEffect(() => {
      const timers: number[] = [];
      for (const toast of toasts) {
        if (toast.persistent || !toast.autoDismissMs) continue;
        const remaining = Math.max(800, toast.createdAt + toast.autoDismissMs - Date.now());
        const id = window.setTimeout(() => {
          dismissToast(toast.id);
        }, remaining);
        timers.push(id);
      }
      return () => {
        for (const id of timers) window.clearTimeout(id);
      };
    }, [toasts, dismissToast]);

    const handleRunAction = (toast: InAppNotificationPayload, action: InAppNotificationAction) => {
      window.dispatchEvent(new CustomEvent(action.eventName, { detail: action.detail }));
      if (toast.category === 'alarms' && typeof toast.tag === 'string' && toast.tag.startsWith('aether-alarm-')) {
        stopAlarmRingLoop(toast.tag.replace('aether-alarm-', ''));
      }
      dismissToast(toast.id);
    };

    const handleDismiss = (toast: InAppNotificationPayload) => {
      if (toast.category === 'alarms' && typeof toast.tag === 'string' && toast.tag.startsWith('aether-alarm-')) {
        stopAlarmRingLoop(toast.tag.replace('aether-alarm-', ''));
      }
      dismissToast(toast.id);
    };

    const renderIcon = (category: InAppNotificationPayload['category']) => {
      switch (category) {
        case 'alarms':
          return <AlarmClock className="w-4 h-4" />;
        case 'timers':
          return <Timer className="w-4 h-4" />;
        case 'timetableTasks':
          return <CalendarClock className="w-4 h-4" />;
        case 'reminders':
        default:
          return <BellRing className="w-4 h-4" />;
      }
    };

    if (typeof document === 'undefined' || toasts.length === 0) return null;

    return createPortal(
      <div
        aria-live="polite"
        aria-label="Live Alerts"
        className="pointer-events-none fixed top-16 right-3 sm:right-5 z-[420] flex flex-col gap-2.5 w-[calc(100vw-24px)] max-w-[356px]"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              layout="position"
              initial={
                lowEndMode
                  ? { opacity: 0, y: -8, scale: 0.98 }
                  : { opacity: 0, y: -12, scale: 0.96, filter: 'blur(8px)' }
              }
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                ...(lowEndMode ? {} : { filter: 'blur(0px)', transitionEnd: { filter: 'none' } }),
              }}
              exit={
                lowEndMode
                  ? { opacity: 0, x: 18 }
                  : { opacity: 0, x: 24, scale: 0.96, filter: 'blur(6px)' }
              }
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => {
                if (toast.onClickEvent) {
                  window.dispatchEvent(
                    new CustomEvent(toast.onClickEvent.eventName, {
                      detail: toast.onClickEvent.detail,
                    })
                  );
                  if (!toast.persistent) {
                    dismissToast(toast.id);
                  }
                }
              }}
              className={`pointer-events-auto relative rounded-2xl border p-3.5 shadow-2xl ${
                lowEndMode ? '' : 'backdrop-blur-2xl'
              } ${toast.onClickEvent ? 'cursor-pointer' : ''} ${
                darkMode
                  ? 'bg-[#0b101d]/92 border-white/15 text-slate-100'
                  : 'bg-white/95 border-slate-200 text-slate-900'
              }`}
              style={{
                borderColor: toast.urgent ? `${activePalette.primary}85` : `${activePalette.primary}45`,
                boxShadow: darkMode
                  ? `0 20px 48px -14px rgba(0,0,0,0.8), 0 0 24px -10px ${activePalette.primary}45`
                  : `0 18px 42px -14px rgba(15,23,42,0.22), 0 0 20px -10px ${activePalette.primary}30`,
              }}
            >
              <div className="flex items-start gap-2.5">
                <div
                  className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5"
                  style={{
                    backgroundColor: `${activePalette.primary}20`,
                    borderColor: `${activePalette.primary}55`,
                    color: activePalette.primary,
                  }}
                >
                  {renderIcon(toast.category)}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {toast.badge && (
                        <span
                          className="text-[9.5px] font-mono font-bold uppercase tracking-wider shrink-0"
                          style={{ color: activePalette.primary }}
                        >
                          {toast.badge}
                        </span>
                      )}
                      {toast.badge && (
                        <span aria-hidden="true" className="text-[10px] opacity-40">
                          ·
                        </span>
                      )}
                      <p className="text-xs font-bold truncate">{toast.title}</p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDismiss(toast);
                      }}
                      className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                        darkMode
                          ? 'text-slate-400 hover:text-white hover:bg-white/10'
                          : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                      aria-label={`Dismiss ${toast.title}`}
                      title="Dismiss"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <p
                    className={`text-[11px] leading-snug mt-0.5 tabular-nums ${
                      darkMode ? 'text-slate-300/90' : 'text-slate-600'
                    }`}
                  >
                    {toast.body}
                  </p>

                  {(toast.primaryAction || toast.secondaryAction) && (
                    <div className="mt-2.5 flex items-center gap-2">
                      {toast.primaryAction && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRunAction(toast, toast.primaryAction!);
                          }}
                          className="px-3 py-1 rounded-xl text-[11px] font-bold text-slate-950 shadow-sm cursor-pointer transition hover:opacity-95 whitespace-nowrap shrink-0"
                          style={{
                            background: activePalette.isSolid
                              ? activePalette.primary
                              : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                          }}
                        >
                          {toast.primaryAction.label}
                        </button>
                      )}
                      {toast.secondaryAction && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRunAction(toast, toast.secondaryAction!);
                          }}
                          className={`px-2.5 py-1 rounded-xl border text-[11px] font-semibold cursor-pointer transition whitespace-nowrap shrink-0 ${
                            darkMode
                              ? 'bg-white/[0.06] border-white/15 text-slate-200 hover:bg-white/12'
                              : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {toast.secondaryAction.label}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>,
      document.body
    );
  }
);
