import { playSoftTickOrAlarmChime } from './eclipseClock';
import { playReminderAlertChime } from './eclipseReminders';

export type NotificationCategory = 'timers' | 'reminders' | 'timetableTasks' | 'alarms';

export interface NotificationPrefs {
  enabled: boolean;
  timers: boolean;
  reminders: boolean;
  timetableTasks: boolean;
  alarms: boolean;
  soundEnabled: boolean;
  timetableLeadMinutes: number;
}

export interface InAppNotificationAction {
  label: string;
  eventName: string;
  detail?: Record<string, unknown>;
}

export interface InAppNotificationPayload {
  id: string;
  dedupeKey?: string;
  category: NotificationCategory;
  title: string;
  body: string;
  badge?: string;
  urgent?: boolean;
  createdAt: number;
  autoDismissMs?: number;
  persistent?: boolean;
  tag?: string;
  primaryAction?: InAppNotificationAction;
  secondaryAction?: InAppNotificationAction;
  onClickEvent?: {
    eventName: string;
    detail?: Record<string, unknown>;
  };
}

export const NOTIFICATION_PREFS_STORAGE_KEY = 'aether_notification_prefs_v1';
export const FIRED_NOTIFICATIONS_STORAGE_KEY = 'aether_fired_notifications_v1';
export const AUTO_PROMPT_PERMISSION_KEY = 'aether_notif_auto_prompted_v1';

export const NOTIFICATION_PREFS_CHANGE_EVENT = 'aether-notification-prefs-changed';
export const NOTIFICATION_PERMISSION_CHANGE_EVENT = 'aether-notification-permission-changed';
export const INAPP_NOTIFICATION_EVENT = 'aether-inapp-notification';
export const INAPP_NOTIFICATION_DISMISS_EVENT = 'aether-inapp-notification-dismiss';
export const NOTIFICATION_CLICK_EVENT = 'aether-notification-clicked';

const DEFAULT_PREFS: NotificationPrefs = {
  enabled: true,
  timers: true,
  reminders: true,
  timetableTasks: true,
  alarms: true,
  soundEnabled: true,
  timetableLeadMinutes: 10,
};

const FIRED_TTL_MS = 48 * 60 * 60_000;
const MAX_FIRED_KEYS = 350;

export function getNotificationPrefs(): NotificationPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_PREFS };
  try {
    const raw = window.localStorage.getItem(NOTIFICATION_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    const lead = Number(parsed.timetableLeadMinutes);
    return {
      enabled: parsed.enabled !== false,
      timers: parsed.timers !== false,
      reminders: parsed.reminders !== false,
      timetableTasks: parsed.timetableTasks !== false,
      alarms: parsed.alarms !== false,
      soundEnabled: parsed.soundEnabled !== false,
      timetableLeadMinutes:
        Number.isFinite(lead) && lead >= 0 && lead <= 60 ? Math.round(lead) : 10,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveNotificationPrefs(patch: Partial<NotificationPrefs>): NotificationPrefs {
  const current = getNotificationPrefs();
  const next: NotificationPrefs = {
    ...current,
    ...patch,
    timetableLeadMinutes:
      patch.timetableLeadMinutes !== undefined
        ? Math.max(0, Math.min(60, Math.round(patch.timetableLeadMinutes)))
        : current.timetableLeadMinutes,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(NOTIFICATION_PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    window.dispatchEvent(
      new CustomEvent<NotificationPrefs>(NOTIFICATION_PREFS_CHANGE_EVENT, { detail: next })
    );
  }
  return next;
}

export function getSystemNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestSystemNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const perm = await Notification.requestPermission();
    window.dispatchEvent(
      new CustomEvent<NotificationPermission>(NOTIFICATION_PERMISSION_CHANGE_EVENT, { detail: perm })
    );
    return perm;
  } catch {
    return Notification.permission;
  }
}

/**
 * Called directly from user gestures (setting an alarm, starting a timer, adding a reminder)
 * so browsers allow requesting OS notification permission once without unsolicited page-load popups.
 */
export async function ensureNotificationPermissionOnUserIntent(): Promise<void> {
  const perm = getSystemNotificationPermission();
  if (perm !== 'default' || typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem(AUTO_PROMPT_PERMISSION_KEY) === '1') return;
    window.localStorage.setItem(AUTO_PROMPT_PERMISSION_KEY, '1');
  } catch {
    // ignore storage errors
  }
  await requestSystemNotificationPermission();
}

function readFiredLedger(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FIRED_NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const now = Date.now();
    const cleaned: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && now - v < FIRED_TTL_MS) {
        cleaned[k] = v;
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

function writeFiredLedger(ledger: Record<string, number>): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(ledger)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_FIRED_KEYS);
    window.localStorage.setItem(
      FIRED_NOTIFICATIONS_STORAGE_KEY,
      JSON.stringify(Object.fromEntries(entries))
    );
  } catch {
    // Ignore quota errors
  }
}

export function hasFiredNotification(dedupeKey: string): boolean {
  if (!dedupeKey) return false;
  const ledger = readFiredLedger();
  return typeof ledger[dedupeKey] === 'number';
}

export function markFiredNotification(dedupeKey: string): void {
  if (!dedupeKey) return;
  const ledger = readFiredLedger();
  ledger[dedupeKey] = Date.now();
  writeFiredLedger(ledger);
}

// Active ringing alarm intervals keyed by alarmId
const activeAlarmRings = new Map<
  string,
  { intervalId: number; cycles: number }
>();

export function stopAlarmRingLoop(alarmId?: string): void {
  if (typeof window === 'undefined') return;
  if (alarmId) {
    const existing = activeAlarmRings.get(alarmId);
    if (existing) {
      window.clearInterval(existing.intervalId);
      activeAlarmRings.delete(alarmId);
    }
    window.dispatchEvent(
      new CustomEvent<{ tag?: string; id?: string }>(INAPP_NOTIFICATION_DISMISS_EVENT, {
        detail: { tag: `aether-alarm-${alarmId}` },
      })
    );
    return;
  }
  for (const [id, entry] of activeAlarmRings.entries()) {
    window.clearInterval(entry.intervalId);
    activeAlarmRings.delete(id);
  }
}

export function startAlarmRingLoop(alarmId: string): void {
  if (typeof window === 'undefined') return;
  if (activeAlarmRings.has(alarmId)) return;

  const prefs = getNotificationPrefs();
  if (prefs.enabled && prefs.alarms && prefs.soundEnabled) {
    playSoftTickOrAlarmChime('alarm');
  }

  const intervalId = window.setInterval(() => {
    const entry = activeAlarmRings.get(alarmId);
    if (!entry) {
      window.clearInterval(intervalId);
      return;
    }
    entry.cycles += 1;
    if (entry.cycles >= 22) {
      // Safety cap after ~70 seconds so unattended tabs do not chime indefinitely
      window.clearInterval(intervalId);
      activeAlarmRings.delete(alarmId);
      return;
    }
    const latestPrefs = getNotificationPrefs();
    if (latestPrefs.enabled && latestPrefs.alarms && latestPrefs.soundEnabled) {
      playSoftTickOrAlarmChime('alarm');
    }
  }, 3200);

  activeAlarmRings.set(alarmId, { intervalId, cycles: 0 });
}

export function dismissInAppNotificationByTag(tag: string): void {
  if (typeof window === 'undefined' || !tag) return;
  window.dispatchEvent(
    new CustomEvent<{ tag?: string; id?: string }>(INAPP_NOTIFICATION_DISMISS_EVENT, {
      detail: { tag },
    })
  );
}

export interface SendSystemNotificationOptions {
  category: NotificationCategory;
  title: string;
  body: string;
  tag?: string;
  dedupeKey?: string;
  requireInteraction?: boolean;
  renotify?: boolean;
  badge?: string;
  urgent?: boolean;
  persistent?: boolean;
  autoDismissMs?: number;
  sound?: 'none' | 'timer' | 'reminder' | 'timetable' | 'alarm';
  inApp?: boolean;
  primaryAction?: InAppNotificationAction;
  secondaryAction?: InAppNotificationAction;
  onClickEvent?: {
    eventName: string;
    detail?: Record<string, unknown>;
  };
}

export async function sendSystemNotification(
  options: SendSystemNotificationOptions
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const prefs = getNotificationPrefs();
  if (!prefs.enabled || !prefs[options.category]) {
    return false;
  }

  if (options.dedupeKey) {
    if (hasFiredNotification(options.dedupeKey)) {
      return false;
    }
    markFiredNotification(options.dedupeKey);
  }

  if (prefs.soundEnabled && options.sound && options.sound !== 'none') {
    if (options.sound === 'alarm') {
      playSoftTickOrAlarmChime('alarm');
    } else if (options.sound === 'timer') {
      playSoftTickOrAlarmChime('completed');
    } else {
      playReminderAlertChime();
    }
  }

  if (options.inApp !== false) {
    const payload: InAppNotificationPayload = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      dedupeKey: options.dedupeKey,
      category: options.category,
      title: options.title,
      body: options.body,
      badge: options.badge,
      urgent: options.urgent,
      createdAt: Date.now(),
      persistent: options.persistent,
      autoDismissMs: options.persistent ? undefined : options.autoDismissMs ?? 9000,
      tag: options.tag,
      primaryAction: options.primaryAction,
      secondaryAction: options.secondaryAction,
      onClickEvent: options.onClickEvent,
    };
    window.dispatchEvent(
      new CustomEvent<InAppNotificationPayload>(INAPP_NOTIFICATION_EVENT, { detail: payload })
    );
  }

  if ('Notification' in window && Notification.permission === 'granted') {
    const swOptions: NotificationOptions & { renotify?: boolean } = {
      body: options.body,
      tag: options.tag,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      requireInteraction: Boolean(options.requireInteraction),
      ...(options.renotify ? { renotify: true } : {}),
      data: {
        category: options.category,
        onClickEvent: options.onClickEvent,
      },
    };

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && reg.active && typeof reg.showNotification === 'function') {
          await reg.showNotification(options.title, swOptions);
          return true;
        }
      }
    } catch {
      // Fall through to window.Notification fallback
    }

    try {
      const n = new Notification(options.title, {
        body: options.body,
        tag: options.tag,
        icon: '/pwa-192x192.png',
        requireInteraction: Boolean(options.requireInteraction),
      });
      n.onclick = () => {
        try {
          window.focus();
          if (options.onClickEvent) {
            window.dispatchEvent(
              new CustomEvent(options.onClickEvent.eventName, {
                detail: options.onClickEvent.detail,
              })
            );
          }
          window.dispatchEvent(
            new CustomEvent(NOTIFICATION_CLICK_EVENT, {
              detail: { category: options.category, tag: options.tag },
            })
          );
          n.close();
        } catch {
          // ignore
        }
      };
      return true;
    } catch {
      // Ignore native Notification constructor failures on strict mobile WebViews
    }
  }

  return true;
}
