import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlarmClock,
  Bell,
  BellOff,
  BellRing,
  Check,
  Clock,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { ColorPalette, EclipseReminder } from '../types';
import {
  formatReminderClockTime,
  formatReminderCountdown,
  parseReminderTimeExpression,
} from '../utils/eclipseReminders';
import {
  NOTIFICATION_PERMISSION_CHANGE_EVENT,
  ensureNotificationPermissionOnUserIntent,
  getSystemNotificationPermission,
  requestSystemNotificationPermission,
} from '../utils/systemNotifications';

interface EclipseRemindersPanelProps {
  reminders: EclipseReminder[];
  activePalette: ColorPalette;
  darkMode: boolean;
  workspaceId?: string;
  workspaceName?: string;
  onCreateReminder?: (input: {
    title: string;
    triggerAt: number;
    notes?: string;
    workspaceId?: string;
    workspaceName?: string;
    recurrence?: 'none' | 'daily' | 'weekdays';
  }) => EclipseReminder | void;
  onUpdateReminder?: (
    id: string,
    patch: Partial<EclipseReminder> & { snoozeMinutes?: number }
  ) => void;
  onDeleteReminder?: (id: string) => void;
  onBackToChat?: () => void;
  embeddedInClock?: boolean;
}

const QUICK_MINUTE_PRESETS = [
  { label: '5m', minutes: 5 },
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
];

export const EclipseRemindersPanel: React.FC<EclipseRemindersPanelProps> = ({
  reminders,
  activePalette,
  darkMode,
  workspaceId,
  workspaceName,
  onCreateReminder,
  onUpdateReminder,
  onDeleteReminder,
  onBackToChat,
  embeddedInClock = false,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<'preset' | 'custom'>('preset');
  const [selectedMinutes, setSelectedMinutes] = useState<number>(15);
  const [customTimeInput, setCustomTimeInput] = useState<string>(() => {
    const d = new Date(Date.now() + 30 * 60_000);
    const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);
    return localIso;
  });
  const [naturalText, setNaturalText] = useState('');
  const [recurrence, setRecurrence] = useState<'none' | 'daily' | 'weekdays'>('none');
  const [isComposerOpen, setIsComposerOpen] = useState<boolean>(reminders.length === 0);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getSystemNotificationPermission()
  );

  // Live 1-second tick for crisp tabular countdowns while viewing Reminders
  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    const syncPerm = () => setNotifPermission(getSystemNotificationPermission());
    window.addEventListener(NOTIFICATION_PERMISSION_CHANGE_EVENT, syncPerm);
    window.addEventListener('focus', syncPerm);
    return () => {
      window.clearInterval(id);
      window.removeEventListener(NOTIFICATION_PERMISSION_CHANGE_EVENT, syncPerm);
      window.removeEventListener('focus', syncPerm);
    };
  }, []);

  const dueReminders = useMemo(
    () =>
      reminders
        .filter((r) => r.status === 'triggered')
        .sort((a, b) => (b.triggeredAt || b.triggerAt) - (a.triggeredAt || a.triggerAt)),
    [reminders]
  );

  const scheduledReminders = useMemo(
    () =>
      reminders
        .filter((r) => r.status === 'scheduled')
        .sort((a, b) => a.triggerAt - b.triggerAt),
    [reminders]
  );

  const finishedReminders = useMemo(
    () =>
      reminders
        .filter((r) => r.status === 'completed' || r.status === 'dismissed')
        .sort((a, b) => (b.completedAt || b.triggerAt) - (a.completedAt || a.triggerAt)),
    [reminders]
  );

  const handleRequestBrowserNotif = async () => {
    const perm = await requestSystemNotificationPermission();
    setNotifPermission(perm);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateReminder) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    void ensureNotificationPermissionOnUserIntent();

    let triggerAt = nowMs + selectedMinutes * 60_000;
    if (mode === 'custom') {
      if (naturalText.trim()) {
        const parsed = parseReminderTimeExpression(naturalText.trim(), nowMs);
        if (parsed) {
          triggerAt = parsed.triggerAt;
        }
      } else if (customTimeInput) {
        const parsedDate = Date.parse(customTimeInput);
        if (!Number.isNaN(parsedDate) && parsedDate > nowMs + 1000) {
          triggerAt = parsedDate;
        }
      }
    }

    onCreateReminder({
      title: cleanTitle,
      triggerAt,
      workspaceId,
      workspaceName,
      recurrence,
    });
    setTitle('');
    setNaturalText('');
    setRecurrence('none');
    setIsComposerOpen(false);
  };

  const handleClearFinished = () => {
    if (!onDeleteReminder) return;
    for (const r of finishedReminders) {
      onDeleteReminder(r.id);
    }
  };

  const cardSurface = darkMode
    ? 'bg-white/[0.04] border-white/10 text-slate-100'
    : 'bg-white/80 border-slate-200/85 text-slate-900';

  return (
    <div className="flex-1 min-h-0 flex flex-col relative z-10 overflow-hidden">
      {/* Sub-header inside Reminders View */}
      <div
        className={`${embeddedInClock ? 'px-1 py-2 border-b' : 'px-3.5 py-2.5 border-b'} flex items-center justify-between gap-2 shrink-0 ${
          darkMode
            ? 'border-white/10 bg-transparent'
            : 'border-slate-200/75 bg-transparent'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {!embeddedInClock && (
            <div
              className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border"
              style={{
                backgroundColor: `${activePalette.primary}1c`,
                borderColor: `${activePalette.primary}45`,
                color: activePalette.primary,
              }}
            >
              <AlarmClock className="w-3.5 h-3.5" />
            </div>
          )}
          <div className="min-w-0">
            {!embeddedInClock && (
              <h5
                className={`text-xs font-bold leading-tight truncate ${
                  darkMode ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                Timed Reminders
              </h5>
            )}
            <p
              className={`text-[10px] font-mono tabular-nums truncate ${
                darkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              {dueReminders.length > 0
                ? `${dueReminders.length} due · ${scheduledReminders.length} upcoming`
                : `${scheduledReminders.length} active · ${finishedReminders.length} finished`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {notifPermission === 'default' && (
            <button
              type="button"
              onClick={handleRequestBrowserNotif}
              className={`px-2 py-1 rounded-lg border text-[10px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                darkMode
                  ? 'bg-white/[0.05] border-white/12 text-slate-300 hover:text-white hover:bg-white/10'
                  : 'bg-white/80 border-slate-200 text-slate-700 hover:bg-white'
              }`}
              title="Enable desktop notifications when reminders fire"
            >
              <Bell className="w-3 h-3" style={{ color: activePalette.primary }} />
              <span>Alerts</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsComposerOpen((v) => !v)}
            className="px-2 py-1 rounded-lg text-[10px] font-bold text-slate-950 flex items-center gap-1 transition cursor-pointer shadow-sm hover:opacity-95 active:scale-95"
            style={{
              background: activePalette.isSolid
                ? activePalette.primary
                : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
            }}
          >
            {isComposerOpen ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
            <span>{isComposerOpen ? 'Close' : 'Add'}</span>
          </button>
        </div>
      </div>

      {/* Scrollable Reminders Content Area — fits the whole Eclipse popup cleanly */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${
          embeddedInClock ? 'px-0.5 py-2.5' : 'px-3.5 py-3'
        } space-y-3 custom-scrollbar eclipse-scroll-surface`}
      >
        {/* Inline Quick-Add Composer */}
        <AnimatePresence initial={false}>
          {isComposerOpen && (
            <motion.form
              key="eclipse-reminder-composer"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onSubmit={handleCreateSubmit}
              className="overflow-hidden"
            >
              <div
                className={`p-3 rounded-2xl border space-y-2.5 ${
                  darkMode
                    ? 'bg-slate-900/75 border-white/15'
                    : 'bg-white/95 border-slate-300/80 shadow-sm'
                }`}
              >
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Remind me to..."
                  className={`w-full px-2.5 py-1.5 rounded-xl border text-xs outline-none transition ${
                    darkMode
                      ? 'bg-white/[0.05] border-white/12 text-white placeholder:text-slate-400 focus:border-white/30'
                      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-slate-400'
                  }`}
                  autoFocus
                />

                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <div className="flex items-center gap-1">
                    {QUICK_MINUTE_PRESETS.map((preset) => {
                      const active = mode === 'preset' && selectedMinutes === preset.minutes;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setMode('preset');
                            setSelectedMinutes(preset.minutes);
                          }}
                          className={`px-2 py-1 rounded-lg border text-[10.5px] font-mono font-semibold tabular-nums transition cursor-pointer ${
                            active
                              ? 'text-slate-950 border-transparent'
                              : darkMode
                              ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10'
                              : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/70'
                          }`}
                          style={
                            active
                              ? { backgroundColor: activePalette.primary }
                              : undefined
                          }
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setMode((m) => (m === 'custom' ? 'preset' : 'custom'))}
                      className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition cursor-pointer ${
                        mode === 'custom'
                          ? 'text-slate-950 border-transparent'
                          : darkMode
                          ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10'
                          : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/70'
                      }`}
                      style={
                        mode === 'custom'
                          ? { backgroundColor: activePalette.primary }
                          : undefined
                      }
                    >
                      Custom
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setRecurrence((prev) =>
                        prev === 'none' ? 'daily' : prev === 'daily' ? 'weekdays' : 'none'
                      )
                    }
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-semibold transition cursor-pointer ${
                      recurrence !== 'none'
                        ? darkMode
                          ? 'bg-white/10 border-white/25 text-white'
                          : 'bg-slate-900 text-white border-slate-900'
                        : darkMode
                        ? 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-slate-200'
                        : 'bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                    title="Cycle repeat frequency"
                  >
                    <Repeat className="w-2.5 h-2.5" />
                    <span>
                      {recurrence === 'none' ? 'Once' : recurrence === 'daily' ? 'Daily' : 'Weekdays'}
                    </span>
                  </button>
                </div>

                {mode === 'custom' && (
                  <div className="grid grid-cols-1 gap-1.5">
                    <input
                      type="text"
                      value={naturalText}
                      onChange={(e) => setNaturalText(e.target.value)}
                      placeholder='Type time e.g. "at 6:30 pm", "in 45m", "tomorrow 9am"'
                      className={`w-full px-2.5 py-1.5 rounded-xl border text-[11px] outline-none ${
                        darkMode
                          ? 'bg-white/[0.05] border-white/12 text-white placeholder:text-slate-400'
                          : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                      }`}
                    />
                    {!naturalText.trim() && (
                      <input
                        type="datetime-local"
                        value={customTimeInput}
                        onChange={(e) => setCustomTimeInput(e.target.value)}
                        className={`w-full px-2.5 py-1.5 rounded-xl border text-[11px] font-mono outline-none ${
                          darkMode
                            ? 'bg-white/[0.05] border-white/12 text-slate-200 [color-scheme:dark]'
                            : 'bg-slate-50 border-slate-200 text-slate-800'
                        }`}
                      />
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span
                    className={`text-[10px] font-mono ${
                      darkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {mode === 'preset'
                      ? `Notify ${formatReminderClockTime(nowMs + selectedMinutes * 60_000, nowMs)}`
                      : naturalText.trim()
                      ? parseReminderTimeExpression(naturalText.trim(), nowMs)?.label ||
                        'Unrecognized format — try "at 5:30 pm"'
                      : 'Custom date & time'}
                  </span>
                  <button
                    type="submit"
                    disabled={!title.trim()}
                    className="px-3 py-1 rounded-xl text-[11px] font-bold text-slate-950 disabled:opacity-45 cursor-pointer transition hover:opacity-95"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                  >
                    Set Reminder
                  </button>
                </div>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        {/* Empty State */}
        {reminders.length === 0 && (
          <div
            className={`px-4 py-6 rounded-2xl border text-center space-y-2 ${cardSurface}`}
          >
            <div
              className="w-10 h-10 mx-auto rounded-2xl border flex items-center justify-center"
              style={{
                backgroundColor: `${activePalette.primary}18`,
                borderColor: `${activePalette.primary}40`,
                color: activePalette.primary,
              }}
            >
              <BellRing className="w-4 h-4" />
            </div>
            <p className="text-xs font-bold">No timed reminders yet</p>
            <p
              className={`text-[11px] leading-relaxed ${
                darkMode ? 'text-slate-400' : 'text-slate-600'
              }`}
            >
              Add a quick reminder above or tell Eclipse{' '}
              <span className="font-semibold">“remind me in 15 mins to review flashcards”</span>.
            </p>
            {onBackToChat && (
              <button
                type="button"
                onClick={onBackToChat}
                className={`mt-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10.5px] font-semibold transition cursor-pointer ${
                  darkMode
                    ? 'border-white/15 bg-white/[0.05] text-slate-200 hover:bg-white/10'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                Ask Eclipse in Chat
              </button>
            )}
          </div>
        )}

        {/* Section 1: Due Now (Triggered Alerts) */}
        {dueReminders.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-0.5 text-[10px] font-mono uppercase tracking-wider">
              <span className="font-bold flex items-center gap-1" style={{ color: activePalette.primary }}>
                <BellRing className="w-3 h-3" />
                Due Now ({dueReminders.length})
              </span>
            </div>
            <AnimatePresence initial={false}>
              {dueReminders.map((rem) => (
                <motion.div
                  key={rem.id}
                  layout="position"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  className="p-2.5 rounded-2xl border space-y-2"
                  style={{
                    backgroundColor: darkMode
                      ? `${activePalette.primary}1a`
                      : `${activePalette.primary}12`,
                    borderColor: `${activePalette.primary}75`,
                  }}
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-snug break-words">{rem.title}</p>
                      <p
                        className={`text-[10.5px] font-mono tabular-nums mt-0.5 ${
                          darkMode ? 'text-slate-300' : 'text-slate-700'
                        }`}
                      >
                        Due {formatReminderCountdown(rem.triggerAt, nowMs)} ·{' '}
                        {formatReminderClockTime(rem.triggerAt, nowMs)}
                      </p>
                      {rem.notes && (
                        <p className="text-[10.5px] opacity-80 mt-0.5 leading-snug">{rem.notes}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onUpdateReminder?.(rem.id, { status: 'completed' })}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold text-slate-950 inline-flex items-center gap-1 cursor-pointer hover:opacity-90 transition"
                      style={{
                        background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      }}
                    >
                      <Check className="w-3 h-3" />
                      <span>Done</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateReminder?.(rem.id, { snoozeMinutes: 5 })}
                      className={`px-2 py-1 rounded-lg text-[10px] font-semibold border cursor-pointer transition ${
                        darkMode
                          ? 'bg-white/[0.06] border-white/15 text-slate-200 hover:bg-white/12'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      +5m
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateReminder?.(rem.id, { snoozeMinutes: 10 })}
                      className={`px-2 py-1 rounded-lg text-[10px] font-semibold border cursor-pointer transition ${
                        darkMode
                          ? 'bg-white/[0.06] border-white/15 text-slate-200 hover:bg-white/12'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      +10m
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateReminder?.(rem.id, { status: 'dismissed' })}
                      className={`ml-auto p-1 rounded-lg transition cursor-pointer ${
                        darkMode
                          ? 'text-slate-400 hover:text-white hover:bg-white/10'
                          : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                      }`}
                      title="Dismiss"
                      aria-label={`Dismiss ${rem.title}`}
                    >
                      <BellOff className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* Section 2: Scheduled Upcoming */}
        {scheduledReminders.length > 0 && (
          <div className="space-y-1.5">
            <div
              className={`flex items-center justify-between px-0.5 text-[10px] font-mono uppercase tracking-wider ${
                darkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              <span>Upcoming ({scheduledReminders.length})</span>
            </div>
            <AnimatePresence initial={false}>
              {scheduledReminders.map((rem) => {
                const isImminent = rem.triggerAt - nowMs <= 60_000;
                return (
                  <motion.div
                    key={rem.id}
                    layout="position"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: 12 }}
                    className={`p-2.5 rounded-2xl border flex items-start justify-between gap-2.5 transition ${cardSurface}`}
                    style={
                      isImminent
                        ? { borderColor: `${activePalette.primary}60` }
                        : undefined
                    }
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <Clock
                        className="w-3.5 h-3.5 shrink-0 mt-0.5"
                        style={{ color: isImminent ? activePalette.primary : undefined }}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold leading-snug break-words">
                          {rem.title}
                        </p>
                        <p
                          className={`text-[10.5px] font-mono tabular-nums mt-0.5 ${
                            darkMode ? 'text-slate-400' : 'text-slate-600'
                          }`}
                        >
                          <span
                            className="font-semibold"
                            style={isImminent ? { color: activePalette.primary } : undefined}
                          >
                            {formatReminderCountdown(rem.triggerAt, nowMs)}
                          </span>
                          {' · '}
                          {formatReminderClockTime(rem.triggerAt, nowMs)}
                          {rem.recurrence && rem.recurrence !== 'none'
                            ? ` · ${rem.recurrence === 'daily' ? 'Daily' : 'Weekdays'}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUpdateReminder?.(rem.id, { status: 'completed' })}
                        className={`p-1 rounded-lg transition cursor-pointer ${
                          darkMode
                            ? 'text-slate-400 hover:text-emerald-300 hover:bg-emerald-500/15'
                            : 'text-slate-500 hover:text-emerald-700 hover:bg-emerald-500/10'
                        }`}
                        title="Complete reminder"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteReminder?.(rem.id)}
                        className={`p-1 rounded-lg transition cursor-pointer ${
                          darkMode
                            ? 'text-slate-400 hover:text-rose-300 hover:bg-rose-500/15'
                            : 'text-slate-500 hover:text-rose-600 hover:bg-rose-500/10'
                        }`}
                        title="Delete reminder"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}

        {/* Section 3: Finished / Completed */}
        {finishedReminders.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div
              className={`flex items-center justify-between px-0.5 text-[10px] font-mono uppercase tracking-wider ${
                darkMode ? 'text-slate-500' : 'text-slate-500'
              }`}
            >
              <span>Finished ({finishedReminders.length})</span>
              <button
                type="button"
                onClick={handleClearFinished}
                className={`text-[10px] font-semibold normal-case tracking-normal hover:underline cursor-pointer ${
                  darkMode ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Clear finished
              </button>
            </div>
            <div className="space-y-1">
              {finishedReminders.slice(0, 8).map((rem) => (
                <div
                  key={rem.id}
                  className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 opacity-70 ${
                    darkMode
                      ? 'bg-white/[0.02] border-white/8 text-slate-300'
                      : 'bg-slate-100/70 border-slate-200/70 text-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium line-through truncate">{rem.title}</p>
                    <p className="text-[9.5px] font-mono opacity-75">
                      {rem.status === 'completed' ? 'Completed' : 'Dismissed'} ·{' '}
                      {formatReminderClockTime(rem.triggerAt, nowMs)}
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onUpdateReminder?.(rem.id, { snoozeMinutes: 15 })}
                      className={`p-1 rounded-lg transition cursor-pointer ${
                        darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-200'
                      }`}
                      title="Re-schedule in 15m"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteReminder?.(rem.id)}
                      className={`p-1 rounded-lg transition cursor-pointer ${
                        darkMode ? 'hover:bg-rose-500/15 hover:text-rose-300' : 'hover:bg-rose-500/10 hover:text-rose-600'
                      }`}
                      title="Delete"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
