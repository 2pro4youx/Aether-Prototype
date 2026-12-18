import React, { useMemo, useRef, useEffect, useCallback } from 'react';

interface UsePromptHistoryNavigationOptions {
  /** User prompts in chronological order (oldest -> newest). */
  prompts: string[];
  /** Controlled input string value. */
  value: string;
  /** Controlled state setter for the input box. */
  onChange: (nextValue: string) => void;
  /** Optional ref to the textarea so caret placement and height auto-fit stay clean. */
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  /** Changes (e.g. active workspace or conversation ID) reset active history browsing state. */
  resetKey?: string;
  /** Optional min height floor (px) when syncing textarea height programmatically. */
  minTextareaHeight?: number;
  /** Optional max height cap (px) when syncing textarea height programmatically. */
  maxTextareaHeight?: number;
}

/**
 * Enables shell-style Up/Down Arrow navigation through previously submitted user prompts
 * inside multi-line agent chat composers without interfering with in-draft cursor movement.
 */
export function usePromptHistoryNavigation({
  prompts,
  value,
  onChange,
  textareaRef,
  resetKey,
  minTextareaHeight,
  maxTextareaHeight,
}: UsePromptHistoryNavigationOptions) {
  const orderedPrompts = useMemo(() => {
    const cleaned: string[] = [];
    for (const raw of prompts) {
      if (typeof raw !== 'string') continue;
      const trimmed = raw.trim();
      if (!trimmed) continue;
      if (cleaned.length === 0 || cleaned[cleaned.length - 1] !== raw) {
        cleaned.push(raw);
      }
    }
    return cleaned;
  }, [prompts]);

  const historyIdxRef = useRef<number>(-1);
  const draftBeforeHistoryRef = useRef<string>('');
  const lastRecalledValueRef = useRef<string | null>(null);

  useEffect(() => {
    historyIdxRef.current = -1;
    draftBeforeHistoryRef.current = '';
    lastRecalledValueRef.current = null;
  }, [resetKey]);

  // If the user edits a recalled prompt or submits/clears the composer, leave history browsing cleanly.
  useEffect(() => {
    if (historyIdxRef.current !== -1 && value !== lastRecalledValueRef.current) {
      historyIdxRef.current = -1;
      lastRecalledValueRef.current = null;
      if (value === '') {
        draftBeforeHistoryRef.current = '';
      }
    }
  }, [value]);

  const applyRecalledValue = useCallback(
    (nextVal: string) => {
      onChange(nextVal);
      if (typeof window === 'undefined') return;
      window.requestAnimationFrame(() => {
        const el = textareaRef?.current;
        if (!el) return;
        if (typeof minTextareaHeight === 'number' && typeof maxTextareaHeight === 'number') {
          el.style.height = 'auto';
          el.style.height = `${Math.min(maxTextareaHeight, Math.max(minTextareaHeight, el.scrollHeight))}px`;
        }
        try {
          const end = nextVal.length;
          el.setSelectionRange(end, end);
        } catch {
          // ignore selection errors on detached nodes
        }
      });
    },
    [onChange, textareaRef, minTextareaHeight, maxTextareaHeight]
  );

  const handlePromptHistoryKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>): boolean => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.nativeEvent.isComposing) {
        return false;
      }

      const isBrowsing =
        historyIdxRef.current !== -1 && value === lastRecalledValueRef.current;

      if (e.key === 'ArrowUp') {
        if (orderedPrompts.length === 0) return false;
        const el = e.currentTarget;
        const atStartOfText =
          value.length === 0 ||
          (el.selectionStart === 0 && el.selectionEnd === 0);

        if (!isBrowsing && !atStartOfText) {
          return false;
        }

        e.preventDefault();
        if (!isBrowsing) {
          draftBeforeHistoryRef.current = value;
          const nextIdx = orderedPrompts.length - 1;
          historyIdxRef.current = nextIdx;
          const nextVal = orderedPrompts[nextIdx];
          lastRecalledValueRef.current = nextVal;
          applyRecalledValue(nextVal);
        } else {
          const nextIdx = Math.max(0, historyIdxRef.current - 1);
          historyIdxRef.current = nextIdx;
          const nextVal = orderedPrompts[nextIdx];
          lastRecalledValueRef.current = nextVal;
          applyRecalledValue(nextVal);
        }
        return true;
      }

      if (e.key === 'ArrowDown' && isBrowsing) {
        e.preventDefault();
        if (historyIdxRef.current < orderedPrompts.length - 1) {
          const nextIdx = historyIdxRef.current + 1;
          historyIdxRef.current = nextIdx;
          const nextVal = orderedPrompts[nextIdx];
          lastRecalledValueRef.current = nextVal;
          applyRecalledValue(nextVal);
        } else {
          const restoreDraft = draftBeforeHistoryRef.current;
          historyIdxRef.current = -1;
          lastRecalledValueRef.current = null;
          applyRecalledValue(restoreDraft);
        }
        return true;
      }

      return false;
    },
    [orderedPrompts, value, applyRecalledValue]
  );

  return { handlePromptHistoryKeyDown };
}
