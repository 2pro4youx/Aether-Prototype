import { useCallback, useEffect, useState } from 'react';

export const ECLIPSE_ENABLED_KEY = 'aether_eclipse_enabled_v1';
export const ECLIPSE_ENABLED_CHANGE_EVENT = 'aether-eclipse-enabled-change';
export const ECLIPSE_AUTO_CONFIRM_KEY = 'aether_eclipse_auto_confirm_v1';
export const ECLIPSE_AUTO_CONFIRM_CHANGE_EVENT = 'aether-eclipse-auto-confirm-change';
export const ECLIPSE_SUGGESTIONS_ENABLED_KEY = 'aether_eclipse_suggestions_enabled_v1';
export const ECLIPSE_SUGGESTION_LAST_SHOWN_KEY = 'aether_eclipse_suggestion_last_shown_v1';
export const ECLIPSE_SUGGESTIONS_CHANGE_EVENT = 'aether-eclipse-suggestions-change';
export const OPEN_ECLIPSE_WITH_PROMPT_EVENT = 'aether-open-eclipse-with-prompt';
export const OPEN_ECLIPSE_ASSISTANT_EVENT = 'aether-open-eclipse-assistant';

export interface EclipseSuggestionTip {
  id: string;
  headline: string;
  body: string;
  prompt: string;
  ctaLabel: string;
}

export const ECLIPSE_DASHBOARD_TIPS: readonly EclipseSuggestionTip[] = [
  {
    id: 'tip-add-tasks',
    headline: 'Let Eclipse organize your tasks',
    body: 'Ask Eclipse to add tasks, assign priorities, set repeating weekdays, or check items off hands-free.',
    prompt: 'Add a high-priority task to review today’s core notes by 8 PM',
    ctaLabel: 'Try Task Prompt',
  },
  {
    id: 'tip-timetable-cards',
    headline: 'Build Timetable & Cards with Eclipse',
    body: 'Tell Eclipse to schedule weekly timetable blocks, add dashboard cards, or switch tabs for you.',
    prompt: 'Create a 90-minute Deep Work block on my timetable for tomorrow morning',
    ctaLabel: 'Schedule with Eclipse',
  },
  {
    id: 'tip-workspaces-notes',
    headline: 'Create Notebooks & Notes in one message',
    body: 'Eclipse can spin up new Workspaces, draft Aether-Note pages from summaries, or tidy Library folders.',
    prompt: 'Create a fresh study workspace in Library and suggest how to structure it',
    ctaLabel: 'Ask Eclipse',
  },
  {
    id: 'tip-stats-control',
    headline: 'Ask Eclipse for instant insights & themes',
    body: 'Check study hours, toggle dark mode or palettes, adjust glow settings, or audit progress from chat.',
    prompt: 'Show my top workspaces and study time summary so far',
    ctaLabel: 'Check Insights',
  },
];

export function getEclipseEnabled(): boolean {
  try {
    const raw = localStorage.getItem(ECLIPSE_ENABLED_KEY);
    if (raw === null) return true;
    return raw !== 'false' && raw !== '0';
  } catch {
    return true;
  }
}

export function setEclipseEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ECLIPSE_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(ECLIPSE_ENABLED_CHANGE_EVENT, { detail: { enabled } })
    );
  }
}

export function useEclipseEnabled(): [boolean, (next: boolean) => void] {
  const [enabled, setEnabledState] = useState<boolean>(() => getEclipseEnabled());

  useEffect(() => {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>)?.detail;
      if (typeof detail?.enabled === 'boolean') {
        setEnabledState(detail.enabled);
      } else {
        setEnabledState(getEclipseEnabled());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === ECLIPSE_ENABLED_KEY || e.key === null) {
        setEnabledState(getEclipseEnabled());
      }
    };
    window.addEventListener(ECLIPSE_ENABLED_CHANGE_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ECLIPSE_ENABLED_CHANGE_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const update = useCallback((next: boolean) => {
    setEnabledState(next);
    setEclipseEnabled(next);
  }, []);

  return [enabled, update];
}

export function getEclipseAutoConfirm(): boolean {
  try {
    const raw = localStorage.getItem(ECLIPSE_AUTO_CONFIRM_KEY);
    return raw === 'true' || raw === '1';
  } catch {
    return false;
  }
}

export function setEclipseAutoConfirm(enabled: boolean): void {
  try {
    localStorage.setItem(ECLIPSE_AUTO_CONFIRM_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(ECLIPSE_AUTO_CONFIRM_CHANGE_EVENT, { detail: { enabled } })
    );
  }
}

export function useEclipseAutoConfirm(): [boolean, (next: boolean) => void] {
  const [enabled, setEnabledState] = useState<boolean>(() => getEclipseAutoConfirm());

  useEffect(() => {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>)?.detail;
      if (typeof detail?.enabled === 'boolean') {
        setEnabledState(detail.enabled);
      } else {
        setEnabledState(getEclipseAutoConfirm());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === ECLIPSE_AUTO_CONFIRM_KEY || e.key === null) {
        setEnabledState(getEclipseAutoConfirm());
      }
    };
    window.addEventListener(ECLIPSE_AUTO_CONFIRM_CHANGE_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ECLIPSE_AUTO_CONFIRM_CHANGE_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const update = useCallback((next: boolean) => {
    setEnabledState(next);
    setEclipseAutoConfirm(next);
  }, []);

  return [enabled, update];
}

export function getEclipseSuggestionsEnabled(): boolean {
  try {
    const raw = localStorage.getItem(ECLIPSE_SUGGESTIONS_ENABLED_KEY);
    if (raw === null) return true;
    return raw !== 'false' && raw !== '0';
  } catch {
    return true;
  }
}

export function setEclipseSuggestionsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ECLIPSE_SUGGESTIONS_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(ECLIPSE_SUGGESTIONS_CHANGE_EVENT, { detail: { enabled } })
    );
  }
}

export function useEclipseSuggestionsEnabled(): [boolean, (next: boolean) => void] {
  const [enabled, setEnabledState] = useState<boolean>(() => getEclipseSuggestionsEnabled());

  useEffect(() => {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>)?.detail;
      if (typeof detail?.enabled === 'boolean') {
        setEnabledState(detail.enabled);
      } else {
        setEnabledState(getEclipseSuggestionsEnabled());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === ECLIPSE_SUGGESTIONS_ENABLED_KEY || e.key === null) {
        setEnabledState(getEclipseSuggestionsEnabled());
      }
    };
    window.addEventListener(ECLIPSE_SUGGESTIONS_CHANGE_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ECLIPSE_SUGGESTIONS_CHANGE_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const update = useCallback((next: boolean) => {
    setEnabledState(next);
    setEclipseSuggestionsEnabled(next);
  }, []);

  return [enabled, update];
}

export function dispatchOpenEclipseWithPrompt(prompt: string, autoSend = false): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(OPEN_ECLIPSE_WITH_PROMPT_EVENT, { detail: { prompt, autoSend } })
  );
}
