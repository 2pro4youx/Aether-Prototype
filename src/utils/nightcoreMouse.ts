import { useCallback, useEffect, useState } from 'react';

export const NIGHTCORE_DEFAULT_DWELL_MS = 1200;
export const NIGHTCORE_MIN_DWELL_MS = 100;
export const NIGHTCORE_MAX_DWELL_MS = 2000;

export const NIGHTCORE_STORAGE_KEY = 'aether_nightcore_mouse_v1';
export const NIGHTCORE_CHANGE_EVENT = 'aether-nightcore-mouse-change';

export interface NightcoreMouseConfig {
  enabled: boolean;
  dwellMs: number;
  typingAndScrollGuard: boolean;
  destructiveShield: boolean;
  requireFreshEntry: boolean;
  showVisualRing: boolean;
  modifierSuppress: boolean;
}

export const DEFAULT_NIGHTCORE_MOUSE_CONFIG: NightcoreMouseConfig = {
  enabled: false,
  dwellMs: NIGHTCORE_DEFAULT_DWELL_MS,
  typingAndScrollGuard: true,
  destructiveShield: true,
  requireFreshEntry: true,
  showVisualRing: true,
  modifierSuppress: true,
};

export function clampNightcoreDwellMs(ms: number): number {
  if (!Number.isFinite(ms)) return NIGHTCORE_DEFAULT_DWELL_MS;
  return Math.round(Math.min(NIGHTCORE_MAX_DWELL_MS, Math.max(NIGHTCORE_MIN_DWELL_MS, ms)));
}

export function formatNightcoreSeconds(ms: number): string {
  return `${(clampNightcoreDwellMs(ms) / 1000).toFixed(2)}s`;
}

export function getNightcoreMouseConfig(): NightcoreMouseConfig {
  if (typeof window === 'undefined') return DEFAULT_NIGHTCORE_MOUSE_CONFIG;
  try {
    const raw = localStorage.getItem(NIGHTCORE_STORAGE_KEY);
    if (!raw) return DEFAULT_NIGHTCORE_MOUSE_CONFIG;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_NIGHTCORE_MOUSE_CONFIG;
    return {
      enabled: Boolean(parsed.enabled),
      dwellMs: clampNightcoreDwellMs(
        typeof parsed.dwellMs === 'number' ? parsed.dwellMs : NIGHTCORE_DEFAULT_DWELL_MS
      ),
      typingAndScrollGuard:
        typeof parsed.typingAndScrollGuard === 'boolean'
          ? parsed.typingAndScrollGuard
          : DEFAULT_NIGHTCORE_MOUSE_CONFIG.typingAndScrollGuard,
      destructiveShield:
        typeof parsed.destructiveShield === 'boolean'
          ? parsed.destructiveShield
          : DEFAULT_NIGHTCORE_MOUSE_CONFIG.destructiveShield,
      requireFreshEntry:
        typeof parsed.requireFreshEntry === 'boolean'
          ? parsed.requireFreshEntry
          : DEFAULT_NIGHTCORE_MOUSE_CONFIG.requireFreshEntry,
      showVisualRing:
        typeof parsed.showVisualRing === 'boolean'
          ? parsed.showVisualRing
          : DEFAULT_NIGHTCORE_MOUSE_CONFIG.showVisualRing,
      modifierSuppress:
        typeof parsed.modifierSuppress === 'boolean'
          ? parsed.modifierSuppress
          : DEFAULT_NIGHTCORE_MOUSE_CONFIG.modifierSuppress,
    };
  } catch {
    return DEFAULT_NIGHTCORE_MOUSE_CONFIG;
  }
}

export function setNightcoreMouseConfig(
  updater:
    | Partial<NightcoreMouseConfig>
    | ((prev: NightcoreMouseConfig) => NightcoreMouseConfig)
): NightcoreMouseConfig {
  const prev = getNightcoreMouseConfig();
  const rawNext = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
  const next: NightcoreMouseConfig = {
    enabled: Boolean(rawNext.enabled),
    dwellMs: clampNightcoreDwellMs(rawNext.dwellMs),
    typingAndScrollGuard: Boolean(rawNext.typingAndScrollGuard),
    destructiveShield: Boolean(rawNext.destructiveShield),
    requireFreshEntry: Boolean(rawNext.requireFreshEntry),
    showVisualRing: Boolean(rawNext.showVisualRing),
    modifierSuppress: Boolean(rawNext.modifierSuppress),
  };
  try {
    localStorage.setItem(NIGHTCORE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NIGHTCORE_CHANGE_EVENT, { detail: next }));
  }
  return next;
}

export function useNightcoreMouseConfig(): [
  NightcoreMouseConfig,
  (
    updater:
      | Partial<NightcoreMouseConfig>
      | ((prev: NightcoreMouseConfig) => NightcoreMouseConfig)
  ) => void
] {
  const [config, setConfig] = useState<NightcoreMouseConfig>(() => getNightcoreMouseConfig());

  useEffect(() => {
    const sync = (event?: Event) => {
      const detail = (event as CustomEvent<NightcoreMouseConfig> | undefined)?.detail;
      setConfig(detail ? detail : getNightcoreMouseConfig());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === NIGHTCORE_STORAGE_KEY) {
        setConfig(getNightcoreMouseConfig());
      }
    };
    window.addEventListener(NIGHTCORE_CHANGE_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(NIGHTCORE_CHANGE_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const update = useCallback(
    (
      updater:
        | Partial<NightcoreMouseConfig>
        | ((prev: NightcoreMouseConfig) => NightcoreMouseConfig)
    ) => {
      const next = setNightcoreMouseConfig(updater);
      setConfig(next);
    },
    []
  );

  return [config, update];
}

const IGNORE_ANCESTOR_SELECTOR = [
  '[data-nightcore-ignore="true"]',
  '[data-drag-handle]',
  '[data-resize-handle]',
  '.cursor-grabbing',
  '.cursor-col-resize',
  '.cursor-ew-resize',
  '.cursor-ns-resize',
  '.cursor-nwse-resize',
].join(',');

const DESTRUCTIVE_KEYWORDS_RE =
  /\b(delete|remove|reset|clear all|sign out|log out|logout|permanently|wipe|purge|erase|factory reset|destroy|revoke)\b/i;

const SAFE_CLEAR_EXCEPTIONS_RE =
  /\b(clear query|clear search|clear filter|close|cancel|dismiss|try now|test)\b/i;

const NATIVE_INTERACTIVE_TAGS = new Set([
  'BUTTON',
  'A',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'SUMMARY',
  'LABEL',
  'OPTION',
]);

const INTERACTIVE_ROLES = new Set([
  'button',
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'switch',
  'checkbox',
  'radio',
  'link',
  'slider',
  'combobox',
  'textbox',
  'searchbox',
  'treeitem',
]);

export function isEditableElement(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'CANVAS') {
    return true;
  }
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return (
      type !== 'checkbox' &&
      type !== 'radio' &&
      type !== 'range' &&
      type !== 'button' &&
      type !== 'submit' &&
      type !== 'reset' &&
      type !== 'color' &&
      type !== 'file'
    );
  }
  if (el.isContentEditable) return true;
  return Boolean(el.closest('[contenteditable="true"]'));
}

export function isElementDisabledOrHidden(el: HTMLElement): boolean {
  if (!el.isConnected) return true;
  if ((el as HTMLButtonElement).disabled) return true;
  if (el.getAttribute('aria-disabled') === 'true') return true;
  if (el.hasAttribute('disabled')) return true;
  const rect = el.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return true;
  const style = window.getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    style.pointerEvents === 'none' ||
    parseFloat(style.opacity || '1') <= 0.05
  ) {
    return true;
  }
  return false;
}

export function isDestructiveTarget(el: HTMLElement): boolean {
  if (el.dataset.nightcoreDestructive === 'true') return true;
  if (el.dataset.nightcoreSafe === 'true') return false;

  const role = (el.getAttribute('role') || '').toLowerCase();
  const isCompactActionControl =
    el.tagName === 'BUTTON' ||
    el.tagName === 'A' ||
    role === 'button' ||
    role === 'menuitem';

  // Never falsely classify large workspace/content cards just because a child icon/button mentions "Delete"
  if (!isCompactActionControl) return false;

  const ariaLabel = el.getAttribute('aria-label') || '';
  const title = el.getAttribute('title') || '';
  const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
  const combined = [ariaLabel, title, text.length <= 72 ? text : '']
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!combined) return false;
  if (
    SAFE_CLEAR_EXCEPTIONS_RE.test(combined) &&
    !/\b(delete|reset|wipe|sign out|clear all)\b/i.test(combined)
  ) {
    return false;
  }
  return DESTRUCTIVE_KEYWORDS_RE.test(combined);
}

function hasReactClickHandler(el: HTMLElement): boolean {
  const keys = Object.keys(el);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (key.startsWith('__reactProps$')) {
      const props = (el as unknown as Record<string, unknown>)[key] as
        | Record<string, unknown>
        | undefined;
      if (
        props &&
        (typeof props.onClick === 'function' ||
          typeof props.onDoubleClick === 'function')
      ) {
        return true;
      }
      break;
    }
  }
  return false;
}

function isFullscreenBackdropOrRoot(el: HTMLElement): boolean {
  if (el === document.body || el === document.documentElement || el.id === 'root') {
    return true;
  }
  if (NATIVE_INTERACTIVE_TAGS.has(el.tagName)) return false;
  const role = (el.getAttribute('role') || '').toLowerCase();
  if (INTERACTIVE_ROLES.has(role) || el.dataset.nightcoreClickable === 'true') return false;
  const rect = el.getBoundingClientRect();
  return rect.width >= window.innerWidth * 0.88 && rect.height >= window.innerHeight * 0.85;
}

function isAlreadyFocusedEditable(el: HTMLElement): boolean {
  if (!isEditableElement(el)) return false;
  const active = document.activeElement;
  if (!active) return false;
  return active === el || (el.isContentEditable && el.contains(active));
}

/**
 * Resolves ANY interactive UI element across all workspaces, headers, cards,
 * workspace blocks, inputs, textareas, dropdowns, modals, and portals.
 */
export function resolveNightcoreTarget(rawTarget: EventTarget | null): HTMLElement | null {
  if (!rawTarget || !(rawTarget instanceof Element)) return null;

  // Never trigger on explicitly ignored regions, active drags, or resize splitters
  if (rawTarget.closest(IGNORE_ANCESTOR_SELECTOR)) return null;

  let current: Element | null = rawTarget;
  let fallbackPointerEl: HTMLElement | null = null;

  while (current && current !== document.body && current !== document.documentElement) {
    if (current instanceof HTMLElement) {
      if (current.matches(IGNORE_ANCESTOR_SELECTOR)) return null;

      if (!isElementDisabledOrHidden(current) && !isFullscreenBackdropOrRoot(current)) {
        // Skip freehand drawing canvases so hovering while looking at a drawing never clicks
        if (current.tagName === 'CANVAS') {
          return null;
        }

        // Skip text fields/contentEditable that are ALREADY focused so typing/reading isn't interrupted
        if (isAlreadyFocusedEditable(current)) {
          return null;
        }

        const tag = current.tagName;
        const role = (current.getAttribute('role') || '').toLowerCase();
        const isExplicitClickable =
          current.dataset.nightcoreClickable === 'true' ||
          NATIVE_INTERACTIVE_TAGS.has(tag) ||
          INTERACTIVE_ROLES.has(role) ||
          current.isContentEditable ||
          (current.hasAttribute('tabindex') && current.getAttribute('tabindex') !== '-1');

        if (isExplicitClickable) {
          return current;
        }

        // Detect React onClick cards/blocks/tiles (Workspace cards, Library cards, Folders, Note blocks, etc.)
        if (hasReactClickHandler(current)) {
          return current;
        }

        // Keep track of nearest cursor:pointer element as universal fallback
        if (!fallbackPointerEl) {
          const style = window.getComputedStyle(current);
          if (style.cursor === 'pointer') {
            fallbackPointerEl = current;
          }
        }
      }
    }

    current = current.parentElement;
  }

  return fallbackPointerEl;
}
