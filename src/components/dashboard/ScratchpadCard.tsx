import React, { useMemo, useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  FilePenLine,
  Plus,
  Trash2,
  Copy,
  Check,
  Pin,
  Clock,
  Eraser,
} from 'lucide-react';
import { ColorPalette, ScratchpadNote } from '../../types';

interface ScratchpadCardProps {
  notes: ScratchpadNote[];
  onChangeNotes: (next: ScratchpadNote[]) => void;
  darkMode: boolean;
  activePalette: ColorPalette;
}

function createDefaultNote(index: number): ScratchpadNote {
  return {
    id: `pad-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: index === 1 ? 'Quick Pad' : `Pad ${index}`,
    content: '',
    updatedAt: new Date().toISOString(),
  };
}

function formatShortTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Just now';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return 'Just now';
  }
}

export const ScratchpadCard: React.FC<ScratchpadCardProps> = ({
  notes,
  onChangeNotes,
  darkMode,
  activePalette,
}) => {
  const defaultPadCreatedAtRef = useRef<string>(new Date().toISOString());
  const safeNotes = useMemo<ScratchpadNote[]>(() => {
    if (notes && notes.length > 0) return notes;
    return [
      {
        id: 'pad-default',
        title: 'Quick Pad',
        content: '',
        updatedAt: defaultPadCreatedAtRef.current,
      },
    ];
  }, [notes]);

  const [activeId, setActiveId] = useState<string>(safeNotes[0].id);
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!safeNotes.some((n) => n.id === activeId)) {
      setActiveId(safeNotes[0].id);
    }
  }, [safeNotes, activeId]);

  const activeNote = useMemo(
    () => safeNotes.find((n) => n.id === activeId) || safeNotes[0],
    [safeNotes, activeId]
  );

  const latestNotesRef = useRef<ScratchpadNote[]>(notes && notes.length > 0 ? notes : safeNotes);
  latestNotesRef.current = notes && notes.length > 0 ? notes : safeNotes;
  const activeNoteIdRef = useRef<string>(activeNote.id);
  activeNoteIdRef.current = activeNote.id;

  const sortedTabs = useMemo(() => {
    return [...safeNotes].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return 0;
    });
  }, [safeNotes]);

  const ensurePersisted = (updater: (list: ScratchpadNote[]) => ScratchpadNote[]) => {
    const base = latestNotesRef.current.length > 0 ? latestNotesRef.current : safeNotes;
    const next = updater(base);
    latestNotesRef.current = next;
    onChangeNotes(next);
  };

  const handleContentChange = (value: string) => {
    const now = new Date().toISOString();
    const targetId = activeNoteIdRef.current;
    ensurePersisted((list) =>
      list.map((n) =>
        n.id === targetId ? { ...n, content: value, updatedAt: now } : n
      )
    );
  };

  const handleRename = (id: string, nextTitle: string) => {
    const cleaned = nextTitle.trim() || 'Untitled Pad';
    const now = new Date().toISOString();
    ensurePersisted((list) =>
      list.map((n) => (n.id === id ? { ...n, title: cleaned, updatedAt: now } : n))
    );
  };

  const handleAddTab = () => {
    const nextNote = createDefaultNote(latestNotesRef.current.length + 1);
    ensurePersisted((list) => [...list, nextNote]);
    activeNoteIdRef.current = nextNote.id;
    setActiveId(nextNote.id);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleDeleteTab = (id: string) => {
    const current = latestNotesRef.current;
    if (current.length <= 1) {
      handleContentChange('');
      return;
    }
    const remaining = current.filter((n) => n.id !== id);
    latestNotesRef.current = remaining;
    onChangeNotes(remaining);
    if (activeId === id && remaining.length > 0) {
      activeNoteIdRef.current = remaining[0].id;
      setActiveId(remaining[0].id);
    }
  };

  const handleTogglePin = (id: string) => {
    const now = new Date().toISOString();
    ensurePersisted((list) =>
      list.map((n) => (n.id === id ? { ...n, pinned: !n.pinned, updatedAt: now } : n))
    );
  };

  const handleCopy = () => {
    if (!activeNote.content) return;
    navigator.clipboard.writeText(activeNote.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleInsertTimestamp = () => {
    const stamp = `[${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}] `;
    const prefix = activeNote.content && !activeNote.content.endsWith('\n') ? '\n' : '';
    handleContentChange(`${activeNote.content}${prefix}${stamp}`);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.scrollTop = textareaRef.current.scrollHeight;
      }
    });
  };

  const wordCount = useMemo(() => {
    const trimmed = activeNote.content.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).filter(Boolean).length;
  }, [activeNote.content]);

  const charCount = activeNote.content.length;

  return (
    <div className="flex flex-col h-full min-h-0 w-full">
      {/* Header & Quick Actions */}
      <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <FilePenLine className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />
          <span className={`text-[11px] font-mono tabular-nums truncate ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {safeNotes.length} {safeNotes.length === 1 ? 'pad' : 'pads'} · Saved {formatShortTime(activeNote.updatedAt)}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleInsertTimestamp}
            className={`p-1.5 rounded-lg border text-[11px] transition cursor-pointer ${
              darkMode
                ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
                : 'bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title="Insert timestamp"
          >
            <Clock className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => handleTogglePin(activeNote.id)}
            className={`p-1.5 rounded-lg border text-[11px] transition cursor-pointer ${
              activeNote.pinned
                ? 'border-amber-400/40 bg-amber-500/15 text-amber-400'
                : darkMode
                ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
                : 'bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title={activeNote.pinned ? 'Unpin pad' : 'Pin pad'}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!activeNote.content}
            className={`p-1.5 rounded-lg border text-[11px] transition cursor-pointer disabled:opacity-40 ${
              copied
                ? ''
                : darkMode
                ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
                : 'bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            style={
              copied
                ? {
                    backgroundColor: `${activePalette.primary}22`,
                    borderColor: `${activePalette.primary}55`,
                    color: activePalette.primary,
                  }
                : undefined
            }
            title={copied ? 'Copied!' : 'Copy scratchpad'}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => handleContentChange('')}
            disabled={!activeNote.content}
            className={`p-1.5 rounded-lg border text-[11px] transition cursor-pointer disabled:opacity-40 ${
              darkMode
                ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-red-300 hover:bg-red-500/10'
                : 'bg-slate-100 border-slate-200 text-slate-600 hover:text-red-600 hover:bg-red-50'
            }`}
            title="Clear current pad"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Animated Multi-Pad Tab Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2 shrink-0">
        {sortedTabs.map((tab) => {
          const isActive = tab.id === activeNote.id;
          return (
            <motion.div
              key={tab.id}
              layout="position"
              transition={{ type: 'spring', stiffness: 450, damping: 32 }}
              onClick={() => setActiveId(tab.id)}
              onDoubleClick={() => setEditingTitleId(tab.id)}
              className={`group relative flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                isActive
                  ? darkMode
                    ? 'text-white'
                    : 'text-slate-950'
                  : darkMode
                  ? 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-slate-200 hover:bg-white/[0.06]'
                  : 'bg-slate-100/80 border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
              style={
                isActive
                  ? {
                      backgroundColor: `${activePalette.primary}20`,
                      borderColor: `${activePalette.primary}55`,
                    }
                  : undefined
              }
            >
              {tab.pinned && <Pin className="w-2.5 h-2.5 text-amber-400 shrink-0" />}
              {editingTitleId === tab.id ? (
                <input
                  autoFocus
                  defaultValue={tab.title}
                  onClick={(e) => e.stopPropagation()}
                  onBlur={(e) => {
                    handleRename(tab.id, e.target.value);
                    setEditingTitleId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleRename(tab.id, (e.target as HTMLInputElement).value);
                      setEditingTitleId(null);
                    } else if (e.key === 'Escape') {
                      setEditingTitleId(null);
                    }
                  }}
                  className={`w-20 bg-transparent outline-none text-[11px] font-semibold ${
                    darkMode ? 'text-white' : 'text-slate-900'
                  }`}
                />
              ) : (
                <span className="max-w-[110px] truncate" title="Double-click to rename">
                  {tab.title}
                </span>
              )}

              {safeNotes.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteTab(tab.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-red-500/20 hover:text-red-400 transition cursor-pointer"
                  title="Delete pad"
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              )}
            </motion.div>
          );
        })}

        <button
          type="button"
          onClick={handleAddTab}
          className={`p-1.5 rounded-xl border transition cursor-pointer shrink-0 ${
            darkMode
              ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
              : 'bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900'
          }`}
          title="New scratchpad tab"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Animated Scratchpad Editor Surface */}
      <div
        className={`relative flex-1 min-h-[120px] rounded-xl border overflow-hidden transition-colors ${
          darkMode
            ? 'bg-black/30 border-white/10 focus-within:border-white/25'
            : 'bg-white/80 border-slate-200 focus-within:border-slate-400'
        }`}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activeNote.id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="h-full w-full flex flex-col"
          >
            <textarea
              ref={textareaRef}
              data-dashboard-scroll="true"
              value={activeNote.content}
              onChange={(e) => handleContentChange(e.target.value)}
              placeholder="Jot down formulas, fleeting ideas, reminders, or quick snippets..."
              spellCheck
              className={`w-full flex-1 resize-none bg-transparent p-3.5 text-xs sm:text-[13px] leading-relaxed font-sans outline-none overflow-y-auto overscroll-contain no-scrollbar ${
                darkMode
                  ? 'text-slate-100 placeholder-slate-500'
                  : 'text-slate-800 placeholder-slate-400'
              }`}
            />
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Footer Telemetry Line */}
      <div
        className={`flex items-center justify-between pt-2 text-[10px] font-mono tabular-nums shrink-0 ${
          darkMode ? 'text-slate-500' : 'text-slate-500'
        }`}
      >
        <span>Double-click tab to rename</span>
        <span>
          {wordCount} {wordCount === 1 ? 'word' : 'words'} · {charCount} chars
        </span>
      </div>
    </div>
  );
};
