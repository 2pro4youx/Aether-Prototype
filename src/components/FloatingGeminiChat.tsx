import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Square,
  X,
  Loader2,
  ChevronLeft,
  ChevronRight,
  ArrowDown,
  ArrowUp,
  Copy,
  Trash2,
  Download,
  FileText,
  NotebookPen,
  ExternalLink,
  RotateCcw,
  RefreshCw,
  Check,
  Plus,
  Image as ImageIcon,
  FileSpreadsheet,
  FileCode,
  Reply,
  Paperclip,
  Maximize2,
  Globe,
  Layers,
  CheckCircle2,
  Calendar,
  LayoutGrid,
  FolderOpen,
  Compass,
  Sliders,
  Cpu,
  MousePointerClick,
  UserCheck,
  Camera,
  BellRing,
  ChevronDown,
  ChevronUp,
  Clock,
  Columns3,
  Pause,
  Play,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { EclipseMoonIcon } from './EclipseMoonIcon';
import { EclipseClockStudio, EclipseClockSubView } from './EclipseClockStudio';
import { EclipseCircularClockPopup } from './EclipseCircularClockPopup';
import { useEclipseCycle } from '../utils/eclipseCycles';

import {
  ColorPalette,
  OneNoteNotebook,
  ChatAttachment,
  GeminiChatMessage,
  GeminiConversation,
  NotebookSource,
  EclipseProposedAction,
  EclipseReminder,
} from '../types';
import {
  formatReminderClockTime,
  formatReminderCountdown,
  parseDirectClockOrReminderCommand,
  stripMarkdownForGlimpse,
} from '../utils/eclipseReminders';
import {
  ECLIPSE_CLOCK_CHANGE_EVENT,
  EclipseClockAlarm,
  EclipseClockMilestoneAlert,
  EclipseClockPreferences,
  EclipseClockState,
  EclipseClockTab,
  EclipseClockTimer,
  FINAL_STRETCH_THRESHOLD_MS,
  computeNextAlarmTriggerAt,
  evaluateTimerAutomatedMilestone,
  formatAlarmTimeLabel,
  formatClockDurationShort,
  formatClockTimerDigits,
  getStopwatchElapsedMs,
  getTimerRemainingMs,
  isSmallTimerDuration,
  loadEclipseClockState,
  playSoftTickOrAlarmChime,
  saveEclipseClockState,
} from '../utils/eclipseClock';
import {
  dismissInAppNotificationByTag,
  ensureNotificationPermissionOnUserIntent,
  sendSystemNotification,
  startAlarmRingLoop,
  stopAlarmRingLoop,
} from '../utils/systemNotifications';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ModelSelectorDropdown } from './ModelSelectorDropdown';
import { ResponseLengthDropdown, useAiResponseLength } from './ResponseLengthDropdown';
import { OneNoteScopeDropdown } from './OneNoteScopeBar';
import { ModeToggleButton, ModeStateIcon } from './ModeToggleButton';
import { VoiceMicWaveformButton } from './VoiceMicWaveformButton';
import { LiquidGlassSvgFilter } from './LiquidGlassFilter';
import { UniversalDocumentViewer } from './UniversalDocumentViewer';
import {
  DocumentViewerModal,
  DocumentFullscreenToggleButton,
  useRetainedModalItem,
} from './DocumentViewerModal';
import { callGeminiChat, deriveImmediateChatTitle } from '../utils/geminiClient';
import { processAiMediaDirectives } from '../utils/aiMediaOutput';
import { sanitizeSafeDownloadUrl } from '../utils/iframePreview';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  OPEN_ECLIPSE_WITH_PROMPT_EVENT,
  OPEN_ECLIPSE_ASSISTANT_EVENT,
  useEclipseAutoConfirm,
} from '../utils/eclipseSuggestions';
import { useLowEndMode } from '../utils/lowEndMode';
import {
  extractFirstName,
  getGeminiPersonalization,
  getAgentDisplayNames,
  PERSONALIZATION_EVENT,
} from '../utils/personalization';
import { useChatSmoothScroll } from '../hooks/useSmoothScroll';
import { getThemeBubbleDimStyle } from '../utils/contrastUtils';
import { usePromptHistoryNavigation } from '../hooks/usePromptHistoryNavigation';
import {
  getWorkspaceViewMemory,
  patchEclipseViewMemory,
  flushWorkspaceViewMemoryNow,
  scheduleWorkspaceViewMemoryFlush,
} from '../utils/workspaceViewMemory';
import type { FloatingChatMessage } from '../utils/firebaseSync';
import {
  UNIVERSAL_FILE_ACCEPT,
  getCleanMimeType,
  extractUploadedDocumentText,
} from '../utils/documentParser';
import { getMultipleSourceBinaries, getSourceBinary } from '../utils/localFileStore';
import {
  detectModuleSynthesisIntent,
  packSourcesFairly,
  selectActiveWorkspaceSourcesForAi,
  collectMultimodalSourceAttachments,
  buildModuleSynthesisContext,
  buildSectionAndPagesFromMarkdownSynthesis,
} from '../utils/moduleSynthesis';
import {
  linkifyTaggedSourcesInMarkdown,
  findReferencedSourcesInMarkdown,
  resolveWorkspaceSourceFromTag,
} from '../utils/sourceLinks';
import {
  ONENOTE_AUTO_GENERATION_PROTOCOL,
  ONENOTE_PROPOSAL_PROTOCOL,
  extractOneNoteDirectives,
  detectAnnoteKeywordIntent,
  buildAnnoteProtocolPrompt,
  detectExplicitMakeNotesIntent,
  inferNoteTitleFromMarkdownOrPrompt,
  inferTargetFromUserPrompt,
  buildLiveOneNoteDirectoryPrompt,
  buildAvailableSourceImagesPrompt,
  getActiveOneNoteContext,
  sanitizeNoteMarkdown,
  createOneNotePagesFromSpecs,
  resolveOneNoteVisualDirectives,
  appendToActiveOneNotePage,
  focusOneNotePage,
  ParsedOneNoteSpec,
  SavedOneNotePageRef,
} from '../utils/onenoteNoteWriter';
import {
  ONENOTE_SELECTION_CHANGE_EVENT,
  OneNoteReadScope,
  extractOneNoteGroundingSources,
  buildOneNoteScopeContextHeader,
} from '../utils/onenoteContext';
import {
  ECLIPSE_APP_NAVIGATION_GUIDE,
  ECLIPSE_LIVE_WORKSPACE_ACTIONS_PROTOCOL,
  EclipseAppControlContext,
  buildLiveAppControlContextPrompt,
  detectExplicitWorkspaceActionIntent,
  detectFollowUpConfirmPendingIntent,
  detectSamePromptAutoConfirmIntent,
  extractEclipseActionDirectives,
  enrichEclipseDashboardProposals,
  synthesizeFallbackEclipseProposals,
} from '../utils/eclipseActions';
import { getBlurTransitionTimings, useBlurTransitionSpeed } from '../utils/blurTransitionSpeed';

const DEFAULT_PANEL_WIDTH = 384; // matches md:w-96 — strict minimum width
const DEFAULT_PANEL_HEIGHT = 520; // matches md:h-[520px] — strict minimum height
const MIN_NOTES_VISIBLE_WIDTH = 380;
const PANEL_EDGE_GAP = 24; // matches md:right-6 / md:bottom-6
const DOCKED_EDGE_GAP = 14;

function formatFileBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface FloatingGeminiChatProps {
  selectedModel: string;
  onChangeModel?: (model: string) => void;
  enableThinking: boolean;
  activePalette: ColorPalette;
  darkMode: boolean;
  hidden?: boolean;
  windowKey?: string;
  smoothScroll?: boolean;
  messages?: FloatingChatMessage[];
  onUpdateMessages?: (
    messages: FloatingChatMessage[] | ((prev: FloatingChatMessage[]) => FloatingChatMessage[]),
    targetWorkspaceId?: string
  ) => void;
  userName?: string;
  settingsHiddenOnMobile?: boolean;
  workspaceId?: string;
  contextWorkspaceId?: string;
  workspaceName?: string;
  eclipseSyncMode?: 'local' | 'global';
  onToggleEclipseSyncMode?: () => void;
  workspaceChatMessages?: GeminiChatMessage[];
  workspaceConversations?: GeminiConversation[];
  workspaceSources?: NotebookSource[];
  oneNoteNotebooks?: OneNoteNotebook[];
  getOneNoteNotebooks?: () => OneNoteNotebook[];
  onUpdateOneNoteNotebooks?: (notebooks: OneNoteNotebook[]) => void;
  onOpenOneNoteNotes?: () => void;
  isOneNoteVisible?: boolean;
  hasGeminiApiKey?: boolean;
  onOpenSettings?: () => void;
  eclipseControlContext?: EclipseAppControlContext;
  getEclipseControlContext?: () => EclipseAppControlContext;
  onExecuteEclipseAction?: (proposal: EclipseProposedAction) => Promise<{ ok: boolean; summary: string }>;
  onOpenChange?: (isOpen: boolean) => void;
  reminders?: EclipseReminder[];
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
}

type Message = FloatingChatMessage;

function buildWorkspaceConversationContext(
  workspaceName: string | undefined,
  notebookMessages?: GeminiChatMessage[],
  geminiConversations?: GeminiConversation[]
): string {
  const sections: string[] = [];
  let budget = 6000;

  const isUsefulTurn = (role: string | undefined, content: string | undefined) => {
    const t = (content || '').trim();
    if (!t || t.startsWith('⚠️') || t.startsWith('⏹️')) return false;
    if (role === 'assistant' && /^Hey(?: [^!]+)?! How can I help you today\?$/.test(t)) return false;
    return true;
  };

  if (Array.isArray(notebookMessages) && notebookMessages.length > 0 && budget > 400) {
    const valid = notebookMessages
      .filter((m) => m.id !== 'm-0' && isUsefulTurn(m.role, m.content))
      .slice(-8);
    if (valid.length > 0) {
      const lines: string[] = [];
      for (const m of valid) {
        const speaker = m.role === 'user' ? 'User' : 'Aether Studio';
        const snippet = m.content.replace(/\s+/g, ' ').trim().slice(0, 420);
        const line = `- ${speaker}: ${snippet}`;
        if (budget - line.length < 200) break;
        budget -= line.length;
        lines.push(line);
      }
      if (lines.length > 0) {
        sections.push(`[Recent Aether Studio Chat in This Workspace]:\n${lines.join('\n')}`);
      }
    }
  }

  if (Array.isArray(geminiConversations) && geminiConversations.length > 0 && budget > 400) {
    const recentConvs = geminiConversations
      .filter((c) => Array.isArray(c.messages) && c.messages.length > 0)
      .slice(0, 3);
    const convBlocks: string[] = [];
    for (const conv of recentConvs) {
      const valid = conv.messages
        .filter((m) => isUsefulTurn(m.role, m.content))
        .slice(-6);
      if (valid.length === 0) continue;
      const lines: string[] = [];
      for (const m of valid) {
        const speaker = m.role === 'user' ? 'User' : 'Gemini';
        const snippet = m.content.replace(/\s+/g, ' ').trim().slice(0, 360);
        const line = `  - ${speaker}: ${snippet}`;
        if (budget - line.length < 150) break;
        budget -= line.length;
        lines.push(line);
      }
      if (lines.length > 0) {
        convBlocks.push(`Thread "${conv.title || 'Untitled'}":\n${lines.join('\n')}`);
      }
      if (budget < 200) break;
    }
    if (convBlocks.length > 0) {
      sections.push(`[Recent Gemini Workspace Threads in This Workspace]:\n${convBlocks.join('\n')}`);
    }
  }

  if (sections.length === 0) return '';
  return `[Current Workspace ("${workspaceName || 'Active Workspace'}") Recent Activity — scoped strictly to this workspace only]:\n${sections.join('\n\n')}`;
}

interface EclipseMessageItemProps {
  message: Message;
  eclipseName: string;
  darkMode: boolean;
  activePalette: ColorPalette;
  canManualSave: boolean;
  isSavedManually: boolean;
  isCopied: boolean;
  hasOneNoteUpdater: boolean;
  workspaceSources?: NotebookSource[];
  onOpenTaggedSource?: (target: string) => void;
  onViewAttachment: (att: ChatAttachment) => void;
  onOpenSavedNote: (ref: SavedOneNotePageRef) => void;
  onApprovePendingNotes: (msgId: string, specs: ParsedOneNoteSpec[]) => void;
  onDismissPendingNotes: (msgId: string) => void;
  onApproveActionProposal?: (msgId: string, proposalId: string) => void;
  onApproveAllActionProposals?: (msgId: string) => void;
  onDismissActionProposal?: (msgId: string, proposalId: string) => void;
  onManualSaveToOneNote: (msg: Message) => void;
  onReplyToMessage: (msg: Message) => void;
  onCopyMessage: (msgId: string, text: string) => void;
  onDeleteMessage: (msgId: string) => void;
}

const EclipseMessageItem: React.FC<EclipseMessageItemProps> = React.memo(({
  message: m,
  eclipseName,
  darkMode,
  activePalette,
  canManualSave,
  isSavedManually,
  isCopied,
  hasOneNoteUpdater,
  workspaceSources,
  onOpenTaggedSource,
  onViewAttachment,
  onOpenSavedNote,
  onApprovePendingNotes,
  onDismissPendingNotes,
  onApproveActionProposal,
  onApproveAllActionProposals,
  onDismissActionProposal,
  onManualSaveToOneNote,
  onReplyToMessage,
  onCopyMessage,
  onDeleteMessage,
}) => {
  const displayMarkdown = useMemo(
    () => (m.role === 'assistant' ? linkifyTaggedSourcesInMarkdown(m.text, workspaceSources) : m.text),
    [m.role, m.text, workspaceSources]
  );
  const referencedSources = useMemo(
    () => (m.role === 'assistant' ? findReferencedSourcesInMarkdown(m.text, workspaceSources) : []),
    [m.role, m.text, workspaceSources]
  );
  return (
    <div
      data-msg-id={m.id}
      data-msg-role={m.role}
      className={`perf-virtual-msg flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
    >
      <div
        className={`eclipse-message-bubble min-w-0 overflow-hidden rounded-2xl shadow-sm ${
          m.role === 'user'
            ? 'font-medium rounded-tr-none shadow-md'
            : darkMode
            ? 'bg-slate-900/80 text-slate-100 border border-white/14 rounded-tl-none shadow-md'
            : 'bg-white/95 text-slate-900 border border-slate-200/90 rounded-tl-none shadow-sm'
        }`}
        style={
          m.role === 'user'
            ? {
                ...getThemeBubbleDimStyle(activePalette.primary, activePalette.accent),
                boxShadow: `0 4px 14px ${activePalette.primary}35`,
              }
            : undefined
        }
      >
        {/* Quoted Reply Context Chip */}
        {m.replyTo && (
          <div
            className={`mb-2 px-2.5 py-1.5 rounded-xl border-l-2 text-[10px] leading-snug ${
              m.role === 'user'
                ? 'bg-slate-950/25 border-white/70 text-slate-100/95'
                : darkMode
                ? 'bg-white/[0.06] border-amber-400/70 text-slate-300'
                : 'bg-slate-100 border-amber-500 text-slate-700'
            }`}
          >
            <div className="flex items-center gap-1 font-bold uppercase tracking-wider text-[9px] opacity-80 mb-0.5">
              <Reply className="w-2.5 h-2.5" />
              <span>Replying to {m.replyTo.role === 'assistant' ? eclipseName : 'You'}</span>
            </div>
            <p className="line-clamp-2 opacity-90">{m.replyTo.excerpt}</p>
          </div>
        )}

        {m.attachments && m.attachments.length > 0 && (
          <div className="space-y-2 mb-2">
            {m.attachments.map((att) => {
              const safeUrl = sanitizeSafeDownloadUrl(att.dataUrl);
              if (att.isImage && att.dataUrl) {
                return (
                  <div
                    key={att.id}
                    className="rounded-lg overflow-hidden border border-white/15 bg-black/25"
                  >
                    <img
                      src={att.dataUrl}
                      alt={att.name}
                      loading="eager"
                      decoding="async"
                      onClick={() => onViewAttachment(att)}
                      className="w-full max-h-48 object-contain cursor-pointer transform-gpu transition-opacity duration-200 hover:opacity-95"
                      title="Click to inspect full image"
                    />
                    <div className="flex items-center justify-between px-2 py-1 text-[10px] bg-slate-950/70">
                      <button
                        type="button"
                        onClick={() => onViewAttachment(att)}
                        className="truncate hover:underline text-left cursor-pointer"
                      >
                        {att.name}
                      </button>
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          download={att.name}
                          className="inline-flex items-center gap-1 text-emerald-400 font-semibold hover:underline shrink-0 ml-2"
                        >
                          <Download className="w-2.5 h-2.5" />
                          Save
                        </a>
                      )}
                    </div>
                  </div>
                );
              }
              return (
                <div
                  key={att.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border transition ${
                    m.role === 'user'
                      ? 'border-white/20 bg-white/12 hover:bg-white/18 text-white'
                      : darkMode
                      ? 'border-white/15 bg-white/8 hover:bg-white/12 text-slate-100'
                      : 'border-slate-300/90 bg-slate-100 hover:bg-slate-200/80 text-slate-900'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onViewAttachment(att)}
                    className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer flex-1"
                    title="Click to preview document"
                  >
                    <FileText
                      className={`w-3.5 h-3.5 shrink-0 ${
                        m.role === 'user'
                          ? 'text-white'
                          : darkMode
                          ? 'text-rose-400'
                          : 'text-rose-600'
                      }`}
                    />
                    <span className="text-[11px] font-semibold truncate hover:underline">{att.name}</span>
                    <span className="text-[9px] opacity-75 font-mono shrink-0">
                      {att.sizeFormatted}
                    </span>
                  </button>
                  {safeUrl && (
                    <a
                      href={safeUrl}
                      download={att.name}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 transition ${
                        m.role === 'user'
                          ? 'bg-white/15 text-white hover:bg-white/25'
                          : darkMode
                          ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                          : 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                      }`}
                    >
                      <Download className="w-2.5 h-2.5" />
                      Save
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <MarkdownRenderer
          content={displayMarkdown}
          darkMode={darkMode}
          isUser={m.role === 'user'}
          onSourceTagClick={onOpenTaggedSource}
        />

        {/* Clickable Tagged Source Redirect Chips */}
        {m.role === 'assistant' && referencedSources.length > 0 && onOpenTaggedSource && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {referencedSources.map((src) => (
              <button
                key={src.id}
                type="button"
                onClick={() => onOpenTaggedSource(src.id)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-semibold transition cursor-pointer ${
                  darkMode
                    ? 'bg-sky-500/12 border-sky-400/30 text-sky-200 hover:bg-sky-500/22'
                    : 'bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100'
                }`}
                title={`Open "${src.title}"`}
              >
                <FileText className="w-3 h-3 shrink-0" />
                <span className="truncate max-w-[170px]">{src.title}</span>
                <ExternalLink className="w-2.5 h-2.5 opacity-75 shrink-0" />
              </button>
            ))}
          </div>
        )}

        {/* Interactive Saved to Aether-Note Cards */}
        {m.savedOneNotePages && m.savedOneNotePages.length > 0 && (
          <div className="mt-2.5 space-y-1.5">
            {m.savedOneNotePages.map((saved, sIdx) => (
              <div
                key={`${saved.pageId}-${sIdx}`}
                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border ${
                  darkMode
                    ? 'bg-emerald-500/10 border-emerald-400/25 text-emerald-100'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <NotebookPen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold truncate leading-tight">
                      {saved.pageTitle}
                    </p>
                    <p className="text-[10px] opacity-75 truncate leading-tight">
                      {saved.action === 'updated'
                        ? 'Updated in Aether-Note'
                        : saved.action === 'created'
                        ? 'Created in Aether-Note'
                        : saved.action === 'appended'
                        ? 'Appended in Aether-Note'
                        : 'Saved to Aether-Note'}{' '}
                      · {saved.sectionName} ({saved.blockCount} blocks)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSavedNote(saved)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition ${
                    darkMode
                      ? 'bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-200'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                  title="Jump to this note in Aether-Note"
                >
                  <span>Open Note</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Proposed Aether-Note Permission Banner */}
        {m.role === 'assistant' &&
          m.pendingOneNoteSpecs &&
          m.pendingOneNoteSpecs.length > 0 &&
          hasOneNoteUpdater && (
            <div
              className={`mt-2 p-2.5 rounded-xl border space-y-2 ${
                darkMode
                  ? 'bg-amber-500/12 border-amber-400/30 text-amber-100'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                <NotebookPen className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold leading-snug">
                    Add {m.pendingOneNoteSpecs.length === 1 ? 'note' : `${m.pendingOneNoteSpecs.length} notes`} to Aether-Note?
                  </p>
                  <p className="text-[10px] opacity-80 truncate">
                    {m.pendingOneNoteSpecs.map((s) => s.title).join(' · ')}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onApprovePendingNotes(m.id, m.pendingOneNoteSpecs!)}
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                  className="px-2.5 py-1 rounded-lg text-[10px] font-bold text-slate-950 hover:opacity-90 transition cursor-pointer inline-flex items-center gap-1"
                >
                  <Check className="w-3 h-3" />
                  <span>Add to Notes</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDismissPendingNotes(m.id)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition cursor-pointer ${
                    darkMode
                      ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

        {/* Interactive Schedule, Dashboard, Workspace & Folder Confirmation Cards */}
        {m.role === 'assistant' && m.actionProposals && m.actionProposals.length > 0 && (
          <div className="mt-2.5 space-y-2">
            {m.actionProposals.filter((p) => p.status === 'pending').length > 1 &&
              onApproveAllActionProposals && (
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-[10px] font-semibold opacity-75">
                    {m.actionProposals.filter((p) => p.status === 'pending').length} pending changes
                  </span>
                  <button
                    type="button"
                    onClick={() => onApproveAllActionProposals(m.id)}
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                    className="px-2.5 py-1 rounded-lg text-[10px] font-bold text-slate-950 hover:opacity-90 transition cursor-pointer inline-flex items-center gap-1"
                  >
                    <Check className="w-3 h-3" />
                    <span>Confirm All</span>
                  </button>
                </div>
              )}
            {m.actionProposals.map((proposal) => {
              const isTask = proposal.type.endsWith('_task');
              const isBoard =
                proposal.type === 'manage_board' || proposal.type === 'move_tasks_to_board';
              const isSlot = proposal.type.includes('timetable_slot');
              const isDashboard = proposal.type.includes('dashboard_card');
              const isFolder = proposal.type.includes('_folder');
              const isNavigate = proposal.type === 'navigate_app';
              const isAppearance = proposal.type === 'update_appearance_settings';
              const isAiSettings = proposal.type === 'update_ai_settings';
              const isPersonalization = proposal.type === 'update_personalization';
              const isNightcore = proposal.type === 'update_nightcore_mouse';
              const isReminder = proposal.type.includes('reminder');
              const categoryLabel = isReminder
                ? 'Reminder'
                : isBoard
                ? 'Board'
                : isTask
                ? 'Task'
                : isSlot
                ? 'Timetable'
                : isDashboard
                ? 'Dashboard'
                : isFolder
                ? 'Folder'
                : isNavigate
                ? 'Navigation'
                : isAppearance
                ? 'Appearance'
                : isAiSettings
                ? 'AI Settings'
                : isPersonalization
                ? 'Personalization'
                : isNightcore
                ? 'Nightcore'
                : 'Workspace';
              const ActionIcon = isReminder
                ? BellRing
                : isBoard
                ? Columns3
                : isTask
                ? CheckCircle2
                : isSlot
                ? Calendar
                : isDashboard
                ? LayoutGrid
                : isFolder
                ? FolderOpen
                : isNavigate
                ? Compass
                : isAppearance
                ? Sliders
                : isAiSettings
                ? Cpu
                : isPersonalization
                ? UserCheck
                : isNightcore
                ? MousePointerClick
                : Layers;
              const isPending = proposal.status === 'pending';
              const isApplied = proposal.status === 'applied';

              return (
                <div
                  key={proposal.id}
                  className={`p-2.5 rounded-xl border space-y-2 transition ${
                    isApplied
                      ? darkMode
                        ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-100'
                        : 'bg-emerald-50 border-emerald-300 text-emerald-950'
                      : proposal.status === 'dismissed'
                      ? darkMode
                        ? 'bg-slate-900/50 border-white/10 text-slate-400 opacity-75'
                        : 'bg-slate-100/80 border-slate-200 text-slate-500 opacity-75'
                      : darkMode
                      ? 'bg-slate-900/80 border-white/15 text-slate-100'
                      : 'bg-white/90 border-slate-300 text-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="flex items-start gap-2 min-w-0">
                      <ActionIcon
                        className="w-3.5 h-3.5 shrink-0 mt-0.5"
                        style={isPending ? { color: activePalette.primary } : undefined}
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-md border ${
                              darkMode
                                ? 'bg-white/5 border-white/15 text-slate-300'
                                : 'bg-slate-100 border-slate-200 text-slate-700'
                            }`}
                          >
                            {categoryLabel}
                          </span>
                          <p className="text-[11px] font-bold leading-snug truncate">
                            {proposal.title}
                          </p>
                        </div>
                        <p className="text-[10.5px] opacity-85 leading-snug">
                          {proposal.summary}
                        </p>
                        {proposal.details && proposal.details.length > 0 && (
                          <ul className="mt-1 space-y-0.5 text-[10px] opacity-75 list-disc pl-3.5">
                            {proposal.details.slice(0, 5).map((det, dIdx) => (
                              <li key={dIdx}>{det}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    {!isPending && (
                      <span
                        className={`text-[9.5px] font-mono font-bold px-2 py-0.5 rounded-md shrink-0 ${
                          isApplied
                            ? darkMode
                              ? 'bg-emerald-500/25 text-emerald-200'
                              : 'bg-emerald-600 text-white'
                            : darkMode
                            ? 'bg-white/10 text-slate-300'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {isApplied
                          ? proposal.autoApplied
                            ? 'Auto-Applied ✓'
                            : 'Saved ✓'
                          : 'Dismissed'}
                      </span>
                    )}
                  </div>

                  {isPending && onApproveActionProposal && onDismissActionProposal && (
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => onApproveActionProposal(m.id, proposal.id)}
                        style={{
                          background: activePalette.isSolid
                            ? activePalette.primary
                            : `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        }}
                        className="px-2.5 py-1 rounded-lg text-[10px] font-bold text-slate-950 hover:opacity-90 transition cursor-pointer inline-flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        <span>
                          {proposal.type === 'navigate_app' ||
                          proposal.type === 'open_workspace' ||
                          proposal.type === 'switch_studio_surface'
                            ? 'Open Now'
                            : 'Confirm & Apply'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDismissActionProposal(m.id, proposal.id)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition cursor-pointer ${
                          darkMode
                            ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 mt-1.5 pt-1 border-t border-white/10 text-[9px] font-mono">
          <span
            className={
              m.role === 'user'
                ? 'text-slate-100/80'
                : darkMode
                ? 'text-slate-400'
                : 'text-slate-500'
            }
          >
            {m.timestamp}
          </span>

          <div className="flex items-center gap-1.5 opacity-85 hover:opacity-100">
            {canManualSave && (
              <button
                type="button"
                onClick={() => onManualSaveToOneNote(m)}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded transition cursor-pointer ${
                  isSavedManually
                    ? 'text-emerald-400 bg-emerald-500/15'
                    : darkMode
                    ? 'text-slate-300 hover:text-emerald-300 hover:bg-white/10'
                    : 'text-slate-600 hover:text-emerald-700 hover:bg-slate-200/70'
                }`}
                title="Save reply to Aether-Note"
              >
                {isSavedManually ? (
                  <>
                    <Check className="w-2.5 h-2.5" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <NotebookPen className="w-2.5 h-2.5" />
                    <span>Save Note</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => onReplyToMessage(m)}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded transition cursor-pointer ${
                m.role === 'user'
                  ? 'text-slate-100/80 hover:text-white hover:bg-black/20'
                  : darkMode
                  ? 'text-slate-300 hover:text-white hover:bg-white/10'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
              }`}
              title="Reply to this message"
            >
              <Reply className="w-2.5 h-2.5" />
              <span className="eclipse-reply-label">Reply</span>
            </button>
            <button
              type="button"
              onClick={() => onCopyMessage(m.id, m.text)}
              className={`p-0.5 rounded cursor-pointer ${
                m.role === 'user'
                  ? 'hover:bg-black/20 text-slate-100/80 hover:text-white'
                  : 'hover:bg-white/10 text-slate-400 hover:text-white'
              }`}
              title="Copy text"
            >
              {isCopied ? (
                <Check className="w-2.5 h-2.5 text-emerald-400" />
              ) : (
                <Copy className="w-2.5 h-2.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onDeleteMessage(m.id)}
              className={`p-0.5 rounded cursor-pointer ${
                m.role === 'user'
                  ? 'hover:bg-black/20 text-slate-100/80 hover:text-rose-200'
                  : 'hover:bg-rose-500/10 text-slate-400 hover:text-rose-400'
              }`}
              title="Delete message"
            >
              <Trash2 className="w-2.5 h-2.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
EclipseMessageItem.displayName = 'EclipseMessageItem';

export const FloatingGeminiChat: React.FC<FloatingGeminiChatProps> = React.memo(({
  selectedModel,
  onChangeModel,
  enableThinking,
  activePalette,
  darkMode,
  hidden = false,
  windowKey,
  smoothScroll = true,
  messages: controlledMessages,
  onUpdateMessages,
  userName,
  settingsHiddenOnMobile = false,
  workspaceId,
  contextWorkspaceId,
  workspaceName,
  eclipseSyncMode = 'local',
  onToggleEclipseSyncMode,
  workspaceChatMessages,
  workspaceConversations,
  workspaceSources,
  oneNoteNotebooks = [],
  getOneNoteNotebooks,
  onUpdateOneNoteNotebooks,
  onOpenOneNoteNotes,
  isOneNoteVisible = false,
  hasGeminiApiKey = true,
  onOpenSettings,
  eclipseControlContext,
  getEclipseControlContext,
  onExecuteEclipseAction,
  onOpenChange,
  reminders = [],
  onCreateReminder,
  onUpdateReminder,
  onDeleteReminder,
}) => {
  const isOnline = useOnlineStatus();
  const [lowEndMode] = useLowEndMode();
  const [eclipseAutoConfirm] = useEclipseAutoConfirm();
  const eclipseAutoConfirmRef = useRef(eclipseAutoConfirm);
  eclipseAutoConfirmRef.current = eclipseAutoConfirm;
  const { cycle: eclipseCycle, festivalTheme, sizeScale } = useEclipseCycle();
  const canUseAi = hasGeminiApiKey && isOnline;
  const isGlobalSyncMode = eclipseSyncMode === 'global';
  const effectiveContextWsId =
    contextWorkspaceId !== undefined
      ? contextWorkspaceId
      : workspaceId && workspaceId !== '__general__' && workspaceId !== '__global__'
      ? workspaceId
      : undefined;
  const [isOpen, setIsOpen] = useState(false);
  const [isOpenMotionSettled, setIsOpenMotionSettled] = useState(false);
  const [isOpenOneNoteBundleReady, setIsOpenOneNoteBundleReady] = useState(false);
  const [isClockViewOpen, setIsClockViewOpen] = useState(false);
  const [clockInitialSubView, setClockInitialSubView] = useState<EclipseClockSubView>('hub');
  const [clockSubViewNonce, setClockSubViewNonce] = useState(0);
  const [dismissedGlimpseTokens, setDismissedGlimpseTokens] = useState<Record<string, true>>({});
  const [isGlimpsePeekForced, setIsGlimpsePeekForced] = useState(false);
  const [isGlimpseHovered, setIsGlimpseHovered] = useState(false);
  const [minimizedClockTick, setMinimizedClockTick] = useState<number>(() => Date.now());
  const [clockState, setClockState] = useState<EclipseClockState>(() => loadEclipseClockState());
  const clockStateRef = useRef(clockState);
  clockStateRef.current = clockState;
  const [activeMilestoneAlert, setActiveMilestoneAlert] =
    useState<EclipseClockMilestoneAlert | null>(null);
  const finalStretchEnteredRef = useRef<Set<string>>(new Set());

  const updateClockState = useCallback(
    (updater: EclipseClockState | ((prev: EclipseClockState) => EclipseClockState)) => {
      setClockState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        clockStateRef.current = next;
        saveEclipseClockState(next, { source: 'floating-chat' });
        return next;
      });
    },
    []
  );

  // Sync external clock mutations (e.g. dismissing or snoozing alarm from Notification Center / Toast Banner / background scheduler)
  useEffect(() => {
    const onClockChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ state?: EclipseClockState; source?: string }>).detail;
      if (!detail || detail.source === 'floating-chat' || !detail.state) return;
      clockStateRef.current = detail.state;
      setClockState(detail.state);
    };
    window.addEventListener(ECLIPSE_CLOCK_CHANGE_EVENT, onClockChanged);
    return () => window.removeEventListener(ECLIPSE_CLOCK_CHANGE_EVENT, onClockChanged);
  }, []);

  const handleStartClockTimer = useCallback(
    (durationMs: number, label?: string) => {
      const now = Date.now();
      const safeTotal = Math.max(1000, Math.round(durationMs));
      const cleanLabel = (label || '').trim() || 'Timer';
      const newTimer: EclipseClockTimer = {
        id: `tm-${now}-${Math.random().toString(36).slice(2, 6)}`,
        label: cleanLabel,
        totalMs: safeTotal,
        remainingMs: safeTotal,
        startedAt: now,
        endsAt: now + safeTotal,
        status: 'running',
        createdAt: now,
      };
      void ensureNotificationPermissionOnUserIntent();
      updateClockState((prev) => ({
        ...prev,
        activeTool: 'timer',
        timers: [newTimer, ...prev.timers.filter((t) => t.status !== 'completed')].slice(0, 8),
      }));
      return newTimer;
    },
    [updateClockState]
  );

  const handleToggleClockTimerPause = useCallback(
    (timerId: string) => {
      const now = Date.now();
      updateClockState((prev) => ({
        ...prev,
        timers: prev.timers.map((t) => {
          if (t.id !== timerId || t.status === 'completed') return t;
          if (t.status === 'running') {
            const rem = getTimerRemainingMs(t, now);
            return { ...t, status: 'paused', remainingMs: rem, endsAt: null, startedAt: null };
          }
          const rem = Math.max(1000, t.remainingMs || t.totalMs);
          return {
            ...t,
            status: 'running',
            startedAt: now,
            endsAt: now + rem,
          };
        }),
      }));
    },
    [updateClockState]
  );

  const handleResetClockTimer = useCallback(
    (timerId: string) => {
      finalStretchEnteredRef.current.delete(timerId);
      setDismissedGlimpseTokens((prev) => {
        const copy = { ...prev };
        delete copy[`clock-long:${timerId}`];
        delete copy[`clock-pin:${timerId}`];
        return copy;
      });
      updateClockState((prev) => ({
        ...prev,
        timers: prev.timers.map((t) =>
          t.id === timerId
            ? {
                ...t,
                status: 'paused',
                remainingMs: t.totalMs,
                endsAt: null,
                startedAt: null,
                completedAt: undefined,
                lastMilestoneKey: undefined,
              }
            : t
        ),
      }));
    },
    [updateClockState]
  );

  const handleExtendClockTimer = useCallback(
    (timerId: string, addMs: number) => {
      const now = Date.now();
      updateClockState((prev) => ({
        ...prev,
        timers: prev.timers.map((t) => {
          if (t.id !== timerId) return t;
          if (t.status === 'completed') {
            return {
              ...t,
              totalMs: Math.max(addMs, t.totalMs),
              remainingMs: addMs,
              status: 'running',
              startedAt: now,
              endsAt: now + addMs,
              completedAt: undefined,
              lastMilestoneKey: undefined,
            };
          }
          const curRem = getTimerRemainingMs(t, now);
          const nextRem = Math.max(1000, curRem + addMs);
          return {
            ...t,
            totalMs: Math.max(t.totalMs, nextRem),
            remainingMs: nextRem,
            endsAt: t.status === 'running' ? now + nextRem : null,
          };
        }),
      }));
    },
    [updateClockState]
  );

  const handleDeleteClockTimer = useCallback(
    (timerId: string) => {
      finalStretchEnteredRef.current.delete(timerId);
      dismissInAppNotificationByTag(`aether-timer-${timerId}`);
      updateClockState((prev) => ({
        ...prev,
        timers: prev.timers.filter((t) => t.id !== timerId),
      }));
      setActiveMilestoneAlert((prev) => (prev?.timerId === timerId ? null : prev));
    },
    [updateClockState]
  );

  const handleStopwatchStartPause = useCallback(() => {
    const now = Date.now();
    updateClockState((prev) => {
      const sw = prev.stopwatch;
      if (sw.status === 'running') {
        return {
          ...prev,
          stopwatch: {
            ...sw,
            status: 'paused',
            accumulatedMs: getStopwatchElapsedMs(sw, now),
            startedAt: null,
          },
        };
      }
      return {
        ...prev,
        stopwatch: {
          ...sw,
          status: 'running',
          startedAt: now,
        },
      };
    });
  }, [updateClockState]);

  const handleStopwatchLap = useCallback(() => {
    const now = Date.now();
    updateClockState((prev) => {
      const total = getStopwatchElapsedMs(prev.stopwatch, now);
      if (total <= 0) return prev;
      const lastTotal = prev.stopwatch.laps[0]?.totalMs || 0;
      const lapMs = Math.max(0, total - lastTotal);
      return {
        ...prev,
        stopwatch: {
          ...prev.stopwatch,
          laps: [
            { id: `lap-${now}-${Math.random().toString(36).slice(2, 5)}`, lapMs, totalMs: total },
            ...prev.stopwatch.laps,
          ].slice(0, 50),
        },
      };
    });
  }, [updateClockState]);

  const handleStopwatchReset = useCallback(() => {
    updateClockState((prev) => ({
      ...prev,
      stopwatch: { status: 'idle', accumulatedMs: 0, startedAt: null, laps: [] },
    }));
  }, [updateClockState]);

  const handleAddClockAlarm = useCallback(
    (
      hour: number,
      minute: number,
      label: string,
      recurrence: EclipseClockAlarm['recurrence']
    ) => {
      const now = Date.now();
      const nextTriggerAt = computeNextAlarmTriggerAt(hour, minute, recurrence, now);
      const alarm: EclipseClockAlarm = {
        id: `al-${now}-${Math.random().toString(36).slice(2, 6)}`,
        label: label.trim() || 'Alarm',
        hour,
        minute,
        enabled: true,
        recurrence,
        nextTriggerAt,
        status: 'scheduled',
      };
      void ensureNotificationPermissionOnUserIntent();
      updateClockState((prev) => ({
        ...prev,
        activeTool: 'alarm',
        alarms: [alarm, ...prev.alarms].slice(0, 20),
      }));
      return alarm;
    },
    [updateClockState]
  );

  const handleToggleClockAlarm = useCallback(
    (alarmId: string) => {
      const now = Date.now();
      stopAlarmRingLoop(alarmId);
      updateClockState((prev) => ({
        ...prev,
        alarms: prev.alarms.map((a) => {
          if (a.id !== alarmId) return a;
          const nextEnabled = !a.enabled;
          return {
            ...a,
            enabled: nextEnabled,
            status: nextEnabled ? 'scheduled' : 'off',
            nextTriggerAt: nextEnabled
              ? computeNextAlarmTriggerAt(a.hour, a.minute, a.recurrence, now)
              : null,
            triggeredAt: undefined,
          };
        }),
      }));
    },
    [updateClockState]
  );

  const handleDismissClockAlarm = useCallback(
    (alarmId: string) => {
      const now = Date.now();
      stopAlarmRingLoop(alarmId);
      updateClockState((prev) => ({
        ...prev,
        alarms: prev.alarms.map((a) => {
          if (a.id !== alarmId) return a;
          if (a.recurrence !== 'once') {
            return {
              ...a,
              enabled: true,
              status: 'scheduled',
              triggeredAt: undefined,
              nextTriggerAt: computeNextAlarmTriggerAt(a.hour, a.minute, a.recurrence, now + 60_000),
            };
          }
          return { ...a, enabled: false, status: 'off', nextTriggerAt: null, triggeredAt: undefined };
        }),
      }));
      setActiveMilestoneAlert((prev) => (prev?.timerId === alarmId ? null : prev));
    },
    [updateClockState]
  );

  const handleSnoozeClockAlarm = useCallback(
    (alarmId: string, minutes = 5) => {
      const now = Date.now();
      const snoozeMs = Math.max(1, Math.round(minutes)) * 60_000;
      stopAlarmRingLoop(alarmId);
      updateClockState((prev) => ({
        ...prev,
        alarms: prev.alarms.map((a) => {
          if (a.id !== alarmId) return a;
          return {
            ...a,
            enabled: true,
            status: 'scheduled',
            triggeredAt: undefined,
            nextTriggerAt: now + snoozeMs,
          };
        }),
      }));
      setActiveMilestoneAlert((prev) => (prev?.timerId === alarmId ? null : prev));
    },
    [updateClockState]
  );

  const handleDeleteClockAlarm = useCallback(
    (alarmId: string) => {
      stopAlarmRingLoop(alarmId);
      updateClockState((prev) => ({
        ...prev,
        alarms: prev.alarms.filter((a) => a.id !== alarmId),
      }));
      setActiveMilestoneAlert((prev) => (prev?.timerId === alarmId ? null : prev));
    },
    [updateClockState]
  );

  // Continuous background engine for Eclipse Timers, automated progress milestones & Alarms
  const hasRunningOrScheduledClockItems = useMemo(
    () =>
      clockState.timers.some((t) => t.status === 'running') ||
      clockState.alarms.some((a) => a.enabled && a.status === 'scheduled'),
    [clockState.timers, clockState.alarms]
  );

  useEffect(() => {
    if (!hasRunningOrScheduledClockItems) return;

    const tickEngine = () => {
      const now = Date.now();
      const cur = clockStateRef.current;
      let mutated = false;
      let nextMilestone: EclipseClockMilestoneAlert | null = null;

      const updatedTimers = cur.timers.map((t) => {
        if (t.status !== 'running' || t.endsAt === null) return t;
        const rem = t.endsAt - now;
        if (rem <= 0) {
          mutated = true;
          finalStretchEnteredRef.current.delete(t.id);
          nextMilestone = {
            id: `done-${t.id}-${now}`,
            timerId: t.id,
            label: t.label,
            message: `${t.label} timer finished`,
            remainingMs: 0,
            totalMs: t.totalMs,
            createdAt: now,
            kind: 'completed',
          };
          void sendSystemNotification({
            category: 'timers',
            title: `Timer Complete: ${t.label}`,
            body: `${formatClockDurationShort(t.totalMs)} countdown finished.`,
            tag: `aether-timer-${t.id}`,
            dedupeKey: `timer-done:${t.id}:${t.startedAt ?? t.createdAt}`,
            requireInteraction: true,
            renotify: true,
            badge: 'TIMER DONE',
            sound: 'timer',
            autoDismissMs: 14_000,
            primaryAction: {
              label: 'Clear Timer',
              eventName: 'aether-clock-dismiss-timer',
              detail: { timerId: t.id },
            },
            onClickEvent: {
              eventName: 'aether-open-eclipse-clock',
              detail: { subView: 'timer' },
            },
          });
          return {
            ...t,
            status: 'completed' as const,
            remainingMs: 0,
            completedAt: now,
          };
        }

        // Long timer entering final stretch (<= 60s): ensure pinned token is un-dismissed so popup pops back up!
        if (
          !isSmallTimerDuration(t.totalMs) &&
          rem <= FINAL_STRETCH_THRESHOLD_MS &&
          !finalStretchEnteredRef.current.has(t.id)
        ) {
          finalStretchEnteredRef.current.add(t.id);
          setDismissedGlimpseTokens((prev) => {
            if (!prev[`clock-pin:${t.id}`]) return prev;
            const copy = { ...prev };
            delete copy[`clock-pin:${t.id}`];
            return copy;
          });
        }

        // Non-AI automated checkpoint messages for long timers as time passes
        const checkpoint = evaluateTimerAutomatedMilestone(t, now);
        if (checkpoint && t.lastMilestoneKey !== checkpoint.milestoneKey) {
          mutated = true;
          playSoftTickOrAlarmChime('checkpoint');
          nextMilestone = {
            id: `chk-${checkpoint.milestoneKey}`,
            timerId: t.id,
            label: t.label,
            message: checkpoint.message,
            remainingMs: rem,
            totalMs: t.totalMs,
            createdAt: now,
            kind: 'checkpoint',
          };
          return {
            ...t,
            lastMilestoneKey: checkpoint.milestoneKey,
          };
        }

        return t;
      });

      const updatedAlarms = cur.alarms.map((a) => {
        if (!a.enabled || a.status !== 'scheduled' || a.nextTriggerAt === null) return a;
        if (a.nextTriggerAt <= now + 450) {
          mutated = true;
          startAlarmRingLoop(a.id);
          const alarmTimeLabel = formatAlarmTimeLabel(
            a.hour,
            a.minute,
            cur.preferences?.hourFormat || '12'
          );
          nextMilestone = {
            id: `al-${a.id}-${now}`,
            timerId: a.id,
            label: a.label,
            message: `${a.label} alarm ringing`,
            remainingMs: 0,
            totalMs: 60_000,
            createdAt: now,
            kind: 'alarm',
          };
          void sendSystemNotification({
            category: 'alarms',
            title: `Alarm: ${a.label}`,
            body: `Set for ${alarmTimeLabel} · Ringing now`,
            tag: `aether-alarm-${a.id}`,
            dedupeKey: `alarm-ring:${a.id}:${a.nextTriggerAt}`,
            requireInteraction: true,
            renotify: true,
            badge: 'ALARM',
            urgent: true,
            persistent: true,
            sound: 'none',
            primaryAction: {
              label: 'Stop Alarm',
              eventName: 'aether-clock-dismiss-alarm',
              detail: { alarmId: a.id },
            },
            secondaryAction: {
              label: 'Snooze 5m',
              eventName: 'aether-clock-snooze-alarm',
              detail: { alarmId: a.id, minutes: 5 },
            },
            onClickEvent: {
              eventName: 'aether-open-eclipse-clock',
              detail: { subView: 'alarm' },
            },
          });
          return {
            ...a,
            status: 'triggered' as const,
            triggeredAt: now,
          };
        }
        return a;
      });

      if (mutated) {
        updateClockState((prev) => ({
          ...prev,
          timers: updatedTimers,
          alarms: updatedAlarms,
        }));
      }
      if (nextMilestone) {
        setActiveMilestoneAlert(nextMilestone);
      }
    };

    tickEngine();
    const intervalId = window.setInterval(tickEngine, 1000);
    return () => window.clearInterval(intervalId);
  }, [hasRunningOrScheduledClockItems, updateClockState]);

  // Auto-clear transient automated checkpoint alert after 3 seconds
  useEffect(() => {
    if (!activeMilestoneAlert || activeMilestoneAlert.kind !== 'checkpoint') return;
    const id = window.setTimeout(() => {
      setActiveMilestoneAlert((prev) =>
        prev?.id === activeMilestoneAlert.id ? null : prev
      );
    }, 3000);
    return () => window.clearTimeout(id);
  }, [activeMilestoneAlert]);
  const [eclipseName, setEclipseName] = useState<string>(
    () => getAgentDisplayNames(getGeminiPersonalization()).eclipseName
  );
  useEffect(() => {
    const syncAgentName = () => {
      setEclipseName(getAgentDisplayNames(getGeminiPersonalization()).eclipseName);
    };
    window.addEventListener(PERSONALIZATION_EVENT, syncAgentName);
    return () => window.removeEventListener(PERSONALIZATION_EVENT, syncAgentName);
  }, []);
  const [isTucked, setIsTucked] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('aether_assistant_tucked_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [wasOpenBeforeTuck, setWasOpenBeforeTuck] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('aether_assistant_was_open_v1') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onTuckedSync = (e: Event) => {
      const detail = (e as CustomEvent<{ tucked?: boolean; wasOpen?: boolean }>).detail;
      if (typeof detail?.tucked === 'boolean') setIsTucked(detail.tucked);
      if (typeof detail?.wasOpen === 'boolean') setWasOpenBeforeTuck(detail.wasOpen);
    };
    window.addEventListener('aether-assistant-tucked-changed', onTuckedSync);
    return () => window.removeEventListener('aether-assistant-tucked-changed', onTuckedSync);
  }, []);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [viewMode, setViewMode] = useState<'default' | 'vertical' | 'horizontal'>('default');
  const [targetViewMode, setTargetViewMode] = useState<'default' | 'vertical' | 'horizontal'>('default');
  const [oneNoteDockedMode, setOneNoteDockedMode] = useState<'default' | 'vertical' | 'horizontal'>('default');
  const targetViewModeRef = useRef<'default' | 'vertical' | 'horizontal'>('default');
  const isHorizontallyExpanded = viewMode === 'horizontal';
  const isVerticallyMaximized = viewMode === 'vertical' || viewMode === 'horizontal';
  const [viewportTick, setViewportTick] = useState(0);
  const [dockedMetrics, setDockedMetrics] = useState<{ top: number; height: number; defaultWidth: number }>({
    top: 128,
    height: 600,
    defaultWidth: 416,
  });
  const panelRef = useRef<HTMLDivElement | null>(null);
  const panelGlassRef = useRef<HTMLDivElement | null>(null);
  const panelContentClipRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const prevMorphRectRef = useRef<{
    width: number;
    height: number;
    viewMode: 'default' | 'vertical' | 'horizontal';
    isOpen: boolean;
  } | null>(null);
  const activeMorphAnimsRef = useRef<Animation[]>([]);
  const triggerBtnRef = useRef<HTMLDivElement | null>(null);
  const tuckedTabRef = useRef<HTMLButtonElement | null>(null);
  const motionSurfaceTimersRef = useRef<WeakMap<HTMLElement, number>>(new WeakMap());
  const eclipseOrbRef = useRef<HTMLDivElement | null>(null);
  const eclipseOrbRectRef = useRef<DOMRect | null>(null);
  const eclipseOrbRafRef = useRef<number | null>(null);
  const eclipseOrbPosRef = useRef<{ x: number; y: number } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const dockOverlayRef = useRef<HTMLDivElement | null>(null);
  const dockFormRef = useRef<HTMLFormElement | null>(null);
  const dockHeightRef = useRef<number>(84);
  const chatScrollWrapperRef = useRef<HTMLDivElement | null>(null);
  const viewModeScrollAnchorRef = useRef<{
    distFromBottom: number;
    activeUntil: number;
  } | null>(null);
  const sizeAnimTimerRef = useRef<number | null>(null);
  const orientationPhaseTimersRef = useRef<number[]>([]);
  const captureViewModeAnchorRef = useRef<() => void>(() => {});
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const attachMenuRef = useRef<HTMLDivElement | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedManualIds, setSavedManualIds] = useState<Record<string, boolean>>({});
  const [viewingAttachment, setViewingAttachment] = useState<ChatAttachment | null>(null);
  const [retainedViewingAttachment, clearRetainedViewingAttachment] = useRetainedModalItem(viewingAttachment);
  const [resolvedAttachmentDataUrl, setResolvedAttachmentDataUrl] = useState<string | undefined>(undefined);
  const [isViewerExpanded, setIsViewerExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!retainedViewingAttachment) {
      setResolvedAttachmentDataUrl(undefined);
      return;
    }
    if (retainedViewingAttachment.dataUrl) {
      setResolvedAttachmentDataUrl(retainedViewingAttachment.dataUrl);
      return;
    }
    setResolvedAttachmentDataUrl(undefined);
    void getSourceBinary(retainedViewingAttachment.id).then((cachedUrl) => {
      if (!cancelled && cachedUrl) {
        setResolvedAttachmentDataUrl(cachedUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [retainedViewingAttachment?.id, retainedViewingAttachment?.dataUrl]);

  const effectiveAttachmentDataUrl = retainedViewingAttachment?.dataUrl || resolvedAttachmentDataUrl;
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [isProcessingFiles, setIsProcessingFiles] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [responseLength, setResponseLength] = useAiResponseLength();
  const [includeOneNoteNotes, setIncludeOneNoteNotes] = useState<boolean>(() => {
    const savedWs = getWorkspaceViewMemory(workspaceId)?.eclipse?.includeOneNoteNotes;
    if (typeof savedWs === 'boolean') return savedWs;
    try {
      const saved = localStorage.getItem('aether_eclipse_include_onenote_v1');
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch {
      // ignore storage errors
    }
    return true;
  });
  const [oneNoteScope, setOneNoteScope] = useState<OneNoteReadScope>(() => {
    const savedWs = getWorkspaceViewMemory(workspaceId)?.eclipse?.oneNoteReadScope;
    if (savedWs) return savedWs;
    try {
      const saved = localStorage.getItem('aether_eclipse_onenote_scope_v1') as OneNoteReadScope | null;
      if (
        saved === 'current_page' ||
        saved === 'current_section' ||
        saved === 'current_notebook' ||
        saved === 'all_notebooks'
      ) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'all_notebooks';
  });
  const [oneNoteSelectionRev, setOneNoteSelectionRev] = useState(0);

  useEffect(() => {
    const onSelectionChange = (evt: Event) => {
      const detail = (evt as CustomEvent<{ workspaceId?: string }>).detail;
      if (
        !detail?.workspaceId ||
        (!effectiveContextWsId && !workspaceId) ||
        detail.workspaceId === effectiveContextWsId ||
        detail.workspaceId === workspaceId
      ) {
        setOneNoteSelectionRev((v) => v + 1);
      }
    };
    window.addEventListener(ONENOTE_SELECTION_CHANGE_EVENT, onSelectionChange);
    return () => window.removeEventListener(ONENOTE_SELECTION_CHANGE_EVENT, onSelectionChange);
  }, [workspaceId, effectiveContextWsId]);

  useEffect(() => {
    const savedEclipse = getWorkspaceViewMemory(workspaceId)?.eclipse;
    if (savedEclipse?.oneNoteReadScope) setOneNoteScope(savedEclipse.oneNoteReadScope);
    if (typeof savedEclipse?.includeOneNoteNotes === 'boolean') {
      setIncludeOneNoteNotes(savedEclipse.includeOneNoteNotes);
    }
  }, [workspaceId]);

  useEffect(() => {
    if (workspaceId && workspaceId !== '__general__') {
      patchEclipseViewMemory(workspaceId, {
        includeOneNoteNotes,
        oneNoteReadScope: oneNoteScope,
      });
    }
    try {
      localStorage.setItem('aether_eclipse_include_onenote_v1', String(includeOneNoteNotes));
      localStorage.setItem('aether_eclipse_onenote_scope_v1', oneNoteScope);
    } catch {
      // ignore storage quota errors
    }
  }, [workspaceId, includeOneNoteNotes, oneNoteScope]);

  const notebooksRef = useRef<OneNoteNotebook[]>(oneNoteNotebooks);
  notebooksRef.current = oneNoteNotebooks;
  const getOneNoteNotebooksRef = useRef(getOneNoteNotebooks);
  getOneNoteNotebooksRef.current = getOneNoteNotebooks;
  const eclipseControlContextRef = useRef(eclipseControlContext);
  eclipseControlContextRef.current = eclipseControlContext;
  const getEclipseControlContextRef = useRef(getEclipseControlContext);
  getEclipseControlContextRef.current = getEclipseControlContext;
  const resolveEclipseControlContext = () =>
    eclipseControlContextRef.current ?? getEclipseControlContextRef.current?.();
  const onExecuteEclipseActionRef = useRef(onExecuteEclipseAction);
  onExecuteEclipseActionRef.current = onExecuteEclipseAction;

  useEffect(() => {
    if (!isOpen || hidden) {
      if (hidden) {
        setIsOpenMotionSettled(false);
        setIsOpenOneNoteBundleReady(false);
        return;
      }
      const clearTimer = window.setTimeout(() => {
        setIsOpenMotionSettled(false);
        setIsOpenOneNoteBundleReady(false);
      }, 190);
      return () => window.clearTimeout(clearTimer);
    }
    const settleSafetyTimer = window.setTimeout(() => {
      setIsOpenMotionSettled(true);
    }, 300);
    return () => {
      window.clearTimeout(settleSafetyTimer);
    };
  }, [isOpen, hidden]);

  useEffect(() => {
    if (!isOpen || hidden || !isOpenMotionSettled) return;
    const bundleTimer = window.setTimeout(() => {
      setIsOpenOneNoteBundleReady(true);
    }, 24);
    return () => {
      window.clearTimeout(bundleTimer);
    };
  }, [isOpen, hidden, isOpenMotionSettled]);

  const eclipseOneNoteBundle = useMemo(() => {
    if (!isOpen || hidden || !isOpenOneNoteBundleReady) {
      return null;
    }
    if (!onUpdateOneNoteNotebooks && (!oneNoteNotebooks || oneNoteNotebooks.length === 0)) {
      return null;
    }
    const latest =
      (getOneNoteNotebooksRef.current ? getOneNoteNotebooksRef.current() : notebooksRef.current) ||
      [];
    if (latest.length === 0) return null;
    return extractOneNoteGroundingSources(latest, {
      scope: oneNoteScope,
      workspaceId: effectiveContextWsId,
    });
  }, [
    isOpen,
    hidden,
    isOpenOneNoteBundleReady,
    oneNoteNotebooks,
    oneNoteScope,
    effectiveContextWsId,
    oneNoteSelectionRev,
    onUpdateOneNoteNotebooks,
  ]);
  const readLatestNotebooks = useCallback(
    (): OneNoteNotebook[] => getOneNoteNotebooksRef.current?.() ?? notebooksRef.current ?? [],
    []
  );
  const latestWorkspaceIdRef = useRef<string | undefined>(workspaceId);
  latestWorkspaceIdRef.current = workspaceId;
  const latestContextWsIdRef = useRef<string | undefined>(effectiveContextWsId);
  latestContextWsIdRef.current = effectiveContextWsId;
  const workspaceChatMessagesRef = useRef<GeminiChatMessage[] | undefined>(workspaceChatMessages);
  workspaceChatMessagesRef.current = workspaceChatMessages;
  const workspaceConversationsRef = useRef<GeminiConversation[] | undefined>(workspaceConversations);
  workspaceConversationsRef.current = workspaceConversations;
  const workspaceSourcesRef = useRef<NotebookSource[] | undefined>(workspaceSources);
  workspaceSourcesRef.current = workspaceSources;

  // Default size (384x520) overlays cleanly over Aether-Note without shifting text;
  // extended/enlarged versions (width-resized or vertically maximized) dock and shift the canvas as before.
  const isWidthResized = isHorizontallyExpanded;
  const isEnlarged = isVerticallyMaximized || isWidthResized;
  const isOpenInOneNote = isOpen && !hidden && isDesktop && isOneNoteVisible;
  const isDockedInOneNote = isOpenInOneNote && isEnlarged;
  // On mobile (< 768px), Eclipse permanently resides in the top utility slot and cannot be hidden/tucked.
  const effectiveIsTucked = isDesktop ? isTucked : false;

  const toggleTucked = (next: boolean) => {
    if (next && !isDesktop) {
      return;
    }
    if (next) {
      if (isOpen) {
        saveCurrentEclipseScrollNow(activeWsKey);
      }
      const shouldReopenOnUntuck = isOpen;
      setWasOpenBeforeTuck(shouldReopenOnUntuck);
      setIsTucked(true);
      setIsOpen(false);
      try {
        localStorage.setItem('aether_assistant_tucked_v1', 'true');
        localStorage.setItem('aether_assistant_was_open_v1', shouldReopenOnUntuck ? 'true' : 'false');
      } catch {
        // Ignore storage quota errors
      }
    } else {
      setIsTucked(false);
      if (wasOpenBeforeTuck) {
        setIsOpen(true);
        setWasOpenBeforeTuck(false);
      }
      try {
        localStorage.setItem('aether_assistant_tucked_v1', 'false');
        localStorage.setItem('aether_assistant_was_open_v1', 'false');
      } catch {
        // Ignore storage quota errors
      }
    }
  };

  // Close attachment dropdown on outside click
  useEffect(() => {
    if (!showAttachMenu) return;
    const handleOutside = (ev: MouseEvent) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(ev.target as Node)) {
        setShowAttachMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showAttachMenu]);

  // Measure live Aether-Note Insert Block bar (or Section Bar in Read Mode) ceiling so Eclipse docks dynamically underneath it
  const measureDockedMetrics = useCallback(() => {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let topCeiling = 128;
    const insertBar = document.querySelector<HTMLElement>('[data-onenote-insert-bar="true"]');
    const sectionBar = document.querySelector<HTMLElement>('[data-onenote-section-bar="true"]');
    const ceilingEl =
      insertBar && insertBar.getBoundingClientRect().bottom > 40 ? insertBar : sectionBar;
    if (ceilingEl) {
      const barRect = ceilingEl.getBoundingClientRect();
      if (barRect.bottom > 40) {
        topCeiling = Math.max(72, Math.round(barRect.bottom + 10));
      }
    }
    const availableH = Math.max(420, vh - topCeiling - DOCKED_EDGE_GAP);
    const dynamicDefaultW = Math.round(Math.max(384, Math.min(468, vw * 0.31)));
    setDockedMetrics((prev) =>
      prev.top === topCeiling &&
      prev.height === availableH &&
      prev.defaultWidth === dynamicDefaultW
        ? prev
        : {
            top: topCeiling,
            height: availableH,
            defaultWidth: dynamicDefaultW,
          }
    );
  }, []);

  // Keep docked metrics accurate whenever Eclipse is enlarged/docked in Aether-Note (skip redundant re-renders in default overlay size)
  useEffect(() => {
    if (!isOpen || hidden || !isDesktop || !isOneNoteVisible) return;
    if (viewMode !== 'default' || targetViewMode !== 'default') {
      measureDockedMetrics();
    }
    const handleLayoutUpdate = () => {
      if (targetViewModeRef.current !== 'default') {
        measureDockedMetrics();
      }
    };
    window.addEventListener('resize', handleLayoutUpdate);
    window.addEventListener('aether-onenote-layout-change', handleLayoutUpdate);
    return () => {
      window.removeEventListener('resize', handleLayoutUpdate);
      window.removeEventListener('aether-onenote-layout-change', handleLayoutUpdate);
    };
  }, [isOpen, hidden, isDesktop, isOneNoteVisible, viewMode, targetViewMode, measureDockedMetrics]);

  // Compute dynamic resize bounds so Eclipse stays beneath the Insert Block bar
  // and always leaves enough room for Aether-Note notes to remain fully visible.
  const getResizeBounds = useCallback(() => {
    if (typeof window === 'undefined') {
      return {
        minWidth: DEFAULT_PANEL_WIDTH,
        maxWidth: 960,
        minHeight: DEFAULT_PANEL_HEIGHT,
        maxHeight: 760,
      };
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rightEdgeOffset = isOneNoteVisible ? DOCKED_EDGE_GAP : PANEL_EDGE_GAP;
    // Maximum area Eclipse can ever cover is strictly half of the window (50vw)
    const halfWindowCap = Math.max(DEFAULT_PANEL_WIDTH, Math.floor(vw * 0.5) - rightEdgeOffset);
    let maxWidth = Math.min(halfWindowCap, Math.max(DEFAULT_PANEL_WIDTH, vw - rightEdgeOffset - PANEL_EDGE_GAP));
    let maxHeight = Math.max(DEFAULT_PANEL_HEIGHT, vh - rightEdgeOffset - 84);

    if (isOneNoteVisible) {
      const insertBar = document.querySelector<HTMLElement>('[data-onenote-insert-bar="true"]');
      const sectionBar = document.querySelector<HTMLElement>('[data-onenote-section-bar="true"]');
      const ceilingEl =
        insertBar && insertBar.getBoundingClientRect().bottom > 0 ? insertBar : sectionBar;
      if (ceilingEl) {
        const barRect = ceilingEl.getBoundingClientRect();
        if (barRect.bottom > 0) {
          const topCeiling = Math.max(72, Math.round(barRect.bottom + 10));
          maxHeight = Math.max(420, vh - DOCKED_EDGE_GAP - topCeiling);
        }
      }

      const notesCanvas = document.querySelector<HTMLElement>('[data-onenote-canvas="true"]');
      if (notesCanvas) {
        const canvasRect = notesCanvas.getBoundingClientRect();
        const reservedNotesWidth = Math.min(
          Math.max(MIN_NOTES_VISIBLE_WIDTH, Math.round(canvasRect.width * 0.42)),
          560
        );
        const minLeftEdge = Math.max(16, Math.round(canvasRect.left + reservedNotesWidth));
        maxWidth = Math.min(
          halfWindowCap,
          Math.max(DEFAULT_PANEL_WIDTH, vw - rightEdgeOffset - minLeftEdge)
        );
      } else {
        maxWidth = Math.min(
          halfWindowCap,
          Math.max(DEFAULT_PANEL_WIDTH, vw - rightEdgeOffset - MIN_NOTES_VISIBLE_WIDTH)
        );
      }
    }

    return {
      minWidth: Math.min(DEFAULT_PANEL_WIDTH, maxWidth),
      maxWidth,
      minHeight: DEFAULT_PANEL_HEIGHT,
      maxHeight,
    };
  }, [isOneNoteVisible]);

  // Keep desktop breakpoint and bounds synced with viewport resizing
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleViewportResize = () => {
      const desktopNow = window.innerWidth >= 768;
      setIsDesktop(desktopNow);
      setViewportTick((t) => t + 1);
    };
    window.addEventListener('resize', handleViewportResize);
    return () => window.removeEventListener('resize', handleViewportResize);
  }, []);

  const halfViewportMaxWidth =
    typeof window !== 'undefined' && isDesktop
      ? Math.max(DEFAULT_PANEL_WIDTH, Math.floor(window.innerWidth * 0.5) - (isOneNoteVisible ? DOCKED_EDGE_GAP : PANEL_EDGE_GAP))
      : 960;
  const horizontalExpandedWidth = useMemo(() => {
    void viewportTick;
    if (typeof window === 'undefined') return 540;
    const bounds = getResizeBounds();
    const targetWidth = Math.round(window.innerWidth * 0.38);
    return Math.max(
      bounds.minWidth,
      Math.min(bounds.maxWidth, Math.max(DEFAULT_PANEL_WIDTH, targetWidth))
    );
  }, [viewportTick, getResizeBounds]);
  const activeWidth = isHorizontallyExpanded
    ? Math.min(halfViewportMaxWidth, horizontalExpandedWidth)
    : DEFAULT_PANEL_WIDTH;
  const maximizedHeight = useMemo(() => {
    void viewportTick;
    const bounds = getResizeBounds();
    return isDockedInOneNote ? dockedMetrics.height : bounds.maxHeight;
  }, [viewportTick, getResizeBounds, isDockedInOneNote, dockedMetrics.height]);
  const activeHeight = isVerticallyMaximized ? maximizedHeight : DEFAULT_PANEL_HEIGHT;
  const isResized = isWidthResized;
  const isWideLayout = isDesktop && activeWidth >= 460;

  const isOneNoteOrientationDocked = !hidden && isDesktop && isOneNoteVisible && oneNoteDockedMode !== 'default';
  const oneNoteOrientationWidth =
    oneNoteDockedMode === 'horizontal'
      ? Math.min(halfViewportMaxWidth, horizontalExpandedWidth)
      : DEFAULT_PANEL_WIDTH;

  // Sync live CSS variable & docked attribute strictly on the Aether-Note canvas container
  // (avoids document-wide style invalidation on <html>) so Aether-Note glides smoothly alongside Eclipse.
  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    const canvasEl = document.querySelector<HTMLElement>('[data-onenote-canvas="true"]');
    window.dispatchEvent(new CustomEvent('aether-eclip5e-before-dock'));
    if (canvasEl) {
      if (isOneNoteOrientationDocked) {
        const insetPx = Math.round(oneNoteOrientationWidth + DOCKED_EDGE_GAP);
        canvasEl.style.setProperty('--aether-eclip5e-inset', `${insetPx}px`);
        canvasEl.setAttribute('data-eclip5e-docked', 'true');
      } else {
        canvasEl.style.setProperty('--aether-eclip5e-inset', '0px');
        canvasEl.removeAttribute('data-eclip5e-docked');
      }
    }
    window.dispatchEvent(new CustomEvent('aether-eclip5e-after-dock'));
  }, [isOneNoteOrientationDocked, oneNoteOrientationWidth]);

  useEffect(() => {
    return () => {
      if (typeof document === 'undefined') return;
      const canvasEl = document.querySelector<HTMLElement>('[data-onenote-canvas="true"]');
      if (canvasEl) {
        canvasEl.style.setProperty('--aether-eclip5e-inset', '0px');
        canvasEl.removeAttribute('data-eclip5e-docked');
      }
    };
  }, []);

  const [blurTransitionSpeed] = useBlurTransitionSpeed();
  const blurTimings = useMemo(
    () => getBlurTransitionTimings(blurTransitionSpeed),
    [blurTransitionSpeed]
  );

  const clearOrientationPhaseTimers = useCallback(() => {
    if (orientationPhaseTimersRef.current.length === 0) return;
    for (const id of orientationPhaseTimersRef.current) {
      window.clearTimeout(id);
    }
    orientationPhaseTimersRef.current = [];
  }, []);

  const beginMotionSurfaceAnim = useCallback((el: HTMLElement | null, safetyMs = 340) => {
    if (!el) return;
    el.dataset.motionAnimating = 'true';
    const prevTimer = motionSurfaceTimersRef.current.get(el);
    if (typeof prevTimer === 'number') {
      window.clearTimeout(prevTimer);
    }
    const nextTimer = window.setTimeout(() => {
      motionSurfaceTimersRef.current.delete(el);
      if (el.isConnected) {
        delete el.dataset.motionAnimating;
      }
    }, safetyMs);
    motionSurfaceTimersRef.current.set(el, nextTimer);
  }, []);

  const endMotionSurfaceAnim = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const prevTimer = motionSurfaceTimersRef.current.get(el);
    if (typeof prevTimer === 'number') {
      window.clearTimeout(prevTimer);
      motionSurfaceTimersRef.current.delete(el);
    }
    delete el.dataset.motionAnimating;
  }, []);

  const bindPanelRef = useCallback(
    (node: HTMLDivElement | null) => {
      panelRef.current = node;
      if (node) {
        beginMotionSurfaceAnim(node, 310);
      }
    },
    [beginMotionSurfaceAnim]
  );

  const bindTriggerBtnRef = useCallback(
    (node: HTMLDivElement | null) => {
      triggerBtnRef.current = node;
      if (node) {
        beginMotionSurfaceAnim(node, 250);
      }
    },
    [beginMotionSurfaceAnim]
  );

  const bindTuckedTabRef = useCallback(
    (node: HTMLButtonElement | null) => {
      tuckedTabRef.current = node;
      if (node) {
        beginMotionSurfaceAnim(node, 230);
      }
    },
    [beginMotionSurfaceAnim]
  );

  const beginSizeTransitionFlags = useCallback(() => {
    if (panelRef.current) {
      panelRef.current.dataset.sizeAnimating = 'true';
    }
    if (sizeAnimTimerRef.current !== null) {
      window.clearTimeout(sizeAnimTimerRef.current);
    }
    sizeAnimTimerRef.current = window.setTimeout(() => {
      sizeAnimTimerRef.current = null;
      if (chatContentRef.current) {
        chatContentRef.current.style.width = '';
        chatContentRef.current.style.maxWidth = '';
      }
      if (panelRef.current) delete panelRef.current.dataset.sizeAnimating;
    }, 560);
  }, []);

  // GPU-only pointer spotlight orb tracker for Eclipse (zero CSS var cascades, zero backdrop-filter repaints)
  const flushEclipseOrb = useCallback(() => {
    eclipseOrbRafRef.current = null;
    const orb = eclipseOrbRef.current;
    const panel = panelRef.current;
    const pos = eclipseOrbPosRef.current;
    if (!orb || !panel || !pos) return;
    if (lowEndMode || panel.dataset.sizeAnimating === 'true') {
      orb.removeAttribute('data-orb-active');
      return;
    }
    if (!eclipseOrbRectRef.current) {
      eclipseOrbRectRef.current = panel.getBoundingClientRect();
    }
    const rect = eclipseOrbRectRef.current;
    const x = Math.round(pos.x - rect.left - 270);
    const y = Math.round(pos.y - rect.top - 270);
    orb.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    if (orb.getAttribute('data-orb-active') !== 'true') {
      orb.setAttribute('data-orb-active', 'true');
    }
  }, [lowEndMode]);

  const handleEclipsePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (lowEndMode || e.pointerType === 'touch') return;
      eclipseOrbPosRef.current = { x: e.clientX, y: e.clientY };
      if (eclipseOrbRafRef.current === null) {
        eclipseOrbRafRef.current = requestAnimationFrame(flushEclipseOrb);
      }
    },
    [lowEndMode, flushEclipseOrb]
  );

  const handleEclipsePointerLeave = useCallback(() => {
    eclipseOrbPosRef.current = null;
    eclipseOrbRectRef.current = null;
    if (eclipseOrbRafRef.current !== null) {
      cancelAnimationFrame(eclipseOrbRafRef.current);
      eclipseOrbRafRef.current = null;
    }
    eclipseOrbRef.current?.removeAttribute('data-orb-active');
  }, []);

  // Couple Eclipse GPU FLIP morph and Aether-Note GPU FLIP glide cleanly without mid-glide layout reflow
  const runSeparatedOrientationTransition = useCallback(
    (nextMode: 'default' | 'vertical' | 'horizontal') => {
      clearOrientationPhaseTimers();
      targetViewModeRef.current = nextMode;
      setTargetViewMode(nextMode);
      eclipseOrbRectRef.current = null;

      if (!isOpenInOneNote || !isDesktop) {
        setOneNoteDockedMode('default');
        if (viewMode !== nextMode) {
          captureViewModeAnchorRef.current();
          beginSizeTransitionFlags();
          setViewMode(nextMode);
        }
        return;
      }

      if (oneNoteDockedMode !== nextMode) {
        measureDockedMetrics();
        setOneNoteDockedMode(nextMode);
      }
      if (viewMode !== nextMode) {
        captureViewModeAnchorRef.current();
        beginSizeTransitionFlags();
        setViewMode(nextMode);
      }
    },
    [
      clearOrientationPhaseTimers,
      isOpenInOneNote,
      isDesktop,
      viewMode,
      oneNoteDockedMode,
      measureDockedMetrics,
      beginSizeTransitionFlags,
    ]
  );

  // Sync Aether-Note docked mode cleanly whenever Eclipse opens/closes/hides while enlarged
  useEffect(() => {
    if (!isOpenInOneNote) {
      clearOrientationPhaseTimers();
      eclipseOrbRectRef.current = null;
      if (!isOneNoteVisible || !isDesktop) {
        setOneNoteDockedMode('default');
      } else if (oneNoteDockedMode !== 'default') {
        const exitWaitMs = Math.max(175, Math.round(blurTimings.eclipseOutSec * 1000) + 20);
        const restoreTimer = window.setTimeout(() => {
          setOneNoteDockedMode('default');
        }, exitWaitMs);
        orientationPhaseTimersRef.current.push(restoreTimer);
        return () => window.clearTimeout(restoreTimer);
      }
      return;
    }

    if (oneNoteDockedMode !== viewMode && targetViewMode === viewMode) {
      measureDockedMetrics();
      setOneNoteDockedMode(viewMode);
    }
  }, [
    isOpenInOneNote,
    isOneNoteVisible,
    isDesktop,
    viewMode,
    oneNoteDockedMode,
    targetViewMode,
    blurTimings.eclipseOutSec,
    clearOrientationPhaseTimers,
    measureDockedMetrics,
  ]);

  const handleResetResize = useCallback(() => {
    if (
      targetViewModeRef.current === 'default' &&
      viewMode === 'default' &&
      oneNoteDockedMode === 'default'
    ) {
      return;
    }
    runSeparatedOrientationTransition('default');
  }, [viewMode, oneNoteDockedMode, runSeparatedOrientationTransition]);

  const handleCycleViewMode = useCallback(() => {
    const cur = targetViewModeRef.current;
    const next = cur === 'default' ? 'vertical' : cur === 'vertical' ? 'horizontal' : 'default';
    runSeparatedOrientationTransition(next);
  }, [runSeparatedOrientationTransition]);

  const firstName = extractFirstName(userName);
  const welcomeGreetingText = firstName
    ? `Hey ${firstName}! How can I help you today?`
    : 'Hey! How can I help you today?';
  const [internalMessages, setInternalMessages] = useState<Message[]>([
    {
      id: 'm-0',
      role: 'assistant',
      text: welcomeGreetingText,
      timestamp: 'Just now',
    },
  ]);
  const fallbackMessages = useMemo<Message[]>(
    () => [
      {
        id: 'm-0',
        role: 'assistant',
        text: welcomeGreetingText,
        timestamp: 'Just now',
      },
    ],
    [welcomeGreetingText]
  );
  const rawMessages: Message[] = onUpdateMessages
    ? controlledMessages && controlledMessages.length > 0
      ? controlledMessages
      : fallbackMessages
    : controlledMessages && controlledMessages.length > 0
    ? controlledMessages
    : internalMessages;
  const messages = useMemo(
    () =>
      rawMessages.map((msg, idx) =>
        idx === 0 && msg.id === 'm-0' && /^Hey(?: [^!]+)?! How can I help you today\?$/.test(msg.text)
          ? { ...msg, text: welcomeGreetingText }
          : msg
      ),
    [rawMessages, welcomeGreetingText]
  );
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const activeWsKey = workspaceId || '__general__';
  const onUpdateMessagesRef = useRef(onUpdateMessages);
  onUpdateMessagesRef.current = onUpdateMessages;
  const workspaceIdRef = useRef(workspaceId);
  workspaceIdRef.current = workspaceId;
  const setMessages = useCallback(
    (
      updater: Message[] | ((prev: Message[]) => Message[]),
      targetWorkspaceId?: string
    ) => {
      if (onUpdateMessagesRef.current) {
        onUpdateMessagesRef.current(updater, targetWorkspaceId ?? workspaceIdRef.current);
      } else {
        setInternalMessages((prev) =>
          typeof updater === 'function' ? updater(prev) : updater
        );
      }
    },
    []
  );
  const [input, setInput] = useState('');

  useEffect(() => {
    const handleOpenWithPrompt = (ev: Event) => {
      const detail = (ev as CustomEvent<{ prompt?: string; autoSend?: boolean }>)?.detail;
      const prompt = detail?.prompt;
      const autoSend = Boolean(detail?.autoSend);
      setIsTucked(false);
      setClockInitialSubView('hub');
      setIsClockViewOpen(false);
      setIsOpen(true);
      if (typeof prompt === 'string' && prompt.trim()) {
        const cleaned = prompt.trim();
        if (autoSend) {
          setInput('');
          window.setTimeout(() => {
            if (handleSendRef.current) {
              void handleSendRef.current(undefined, cleaned);
            } else {
              setInput(cleaned);
            }
          }, 40);
        } else {
          setInput(cleaned);
        }
      }
    };
    const handleOpenAssistant = () => {
      setIsTucked(false);
      setIsOpen(true);
    };
    const handleOpenReminders = () => {
      setIsTucked(false);
      setClockInitialSubView('reminders');
      setClockSubViewNonce((n) => n + 1);
      setIsClockViewOpen(true);
      setIsOpen(true);
    };
    const handleOpenClockView = (evt: Event) => {
      const subView = (evt as CustomEvent<{ subView?: EclipseClockSubView }>).detail?.subView || 'hub';
      setIsTucked(false);
      setClockInitialSubView(subView);
      setClockSubViewNonce((n) => n + 1);
      setIsClockViewOpen(true);
      setIsOpen(true);
    };
    window.addEventListener(OPEN_ECLIPSE_WITH_PROMPT_EVENT, handleOpenWithPrompt);
    window.addEventListener(OPEN_ECLIPSE_ASSISTANT_EVENT, handleOpenAssistant);
    window.addEventListener('aether-open-eclipse-reminders', handleOpenReminders);
    window.addEventListener('aether-open-eclipse-clock', handleOpenClockView);
    return () => {
      window.removeEventListener(OPEN_ECLIPSE_WITH_PROMPT_EVENT, handleOpenWithPrompt);
      window.removeEventListener(OPEN_ECLIPSE_ASSISTANT_EVENT, handleOpenAssistant);
      window.removeEventListener('aether-open-eclipse-reminders', handleOpenReminders);
      window.removeEventListener('aether-open-eclipse-clock', handleOpenClockView);
    };
  }, []);

  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  useEffect(() => {
    onOpenChangeRef.current?.(isOpen);
  }, [isOpen]);
  const [loadingByWorkspace, setLoadingByWorkspace] = useState<Record<string, boolean>>({});
  const isLoading = Boolean(loadingByWorkspace[activeWsKey]);
  const abortControllersByWsRef = useRef<Record<string, AbortController>>({});
  const isRestoringScrollRef = useRef(false);

  const pendingPromptIdRef = useRef<string | null>(null);
  const wasLoadingRef = useRef(false);
  const [chatScrollNode, setChatScrollNode] = useState<HTMLDivElement | null>(null);
  const [enableWebSearch, setEnableWebSearch] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('aether_eclipse_web_search_v1');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('aether_eclipse_web_search_v1', String(enableWebSearch));
    } catch {
      // ignore storage errors
    }
  }, [enableWebSearch]);

  const {
    wrapperRef: chatScrollRef,
    contentRef: chatContentRef,
    lenisRef: chatLenisRef,
    scrollToBottom,
    scrollToElementTop,
    scrollToPosition,
  } = useChatSmoothScroll<HTMLDivElement, HTMLDivElement>({
    enabled: smoothScroll && isOpen && !hidden && isDesktop && Boolean(chatScrollNode) && isOpenMotionSettled,
    deps: [messages.length, isLoading, activeWsKey],
    resetKey: activeWsKey,
  });

  const handleChatScrollRef = useCallback(
    (node: HTMLDivElement | null) => {
      chatScrollRef.current = node;
      setChatScrollNode(node);
    },
    [chatScrollRef]
  );

  const applyViewModeScrollAnchor = useCallback(
    (forceSyncLenis = false) => {
      const anchor = viewModeScrollAnchorRef.current;
      const el = chatScrollRef.current;
      if (!anchor || !el) return;
      if (performance.now() > anchor.activeUntil) {
        viewModeScrollAnchorRef.current = null;
        return;
      }
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      const targetTop = Math.max(0, maxScroll - anchor.distFromBottom);
      if (Math.abs(el.scrollTop - targetTop) > 0.5) {
        el.scrollTop = targetTop;
      }
      const lenis = chatLenisRef.current;
      if (lenis) {
        if (forceSyncLenis) {
          lenis.dimensions.resize();
          lenis.scrollTo(targetTop, { immediate: true, force: true });
        } else {
          lenis.animatedScroll = targetTop;
          lenis.targetScroll = targetTop;
        }
      }
    },
    [chatScrollRef, chatLenisRef]
  );

  const captureViewModeScrollAnchor = useCallback(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    const lenis = chatLenisRef.current;
    const currentTop = lenis ? lenis.scroll : el.scrollTop;
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    const rawDist = Math.max(0, maxScroll - currentTop);
    viewModeScrollAnchorRef.current = {
      distFromBottom: rawDist <= 28 ? 0 : rawDist,
      activeUntil: performance.now() + 750,
    };
  }, [chatScrollRef, chatLenisRef]);
  captureViewModeAnchorRef.current = captureViewModeScrollAnchor;

  const saveCurrentEclipseScrollNow = useCallback(
    (wsKey: string) => {
      const chatEl = chatScrollRef.current;
      if (!chatEl || isRestoringScrollRef.current) return;
      const top = chatLenisRef.current ? chatLenisRef.current.scroll : chatEl.scrollTop;
      patchEclipseViewMemory(wsKey, { chatScrollTop: Math.max(0, Math.round(top)) });
      scheduleWorkspaceViewMemoryFlush();
    },
    [chatScrollRef, chatLenisRef]
  );

  const [confirmReloadChat, setConfirmReloadChat] = useState(false);
  const [reloadSpinCount, setReloadSpinCount] = useState(0);
  const [chatResetNonceByWs, setChatResetNonceByWs] = useState<Record<string, number>>({});
  const [syncSwitchNonce, setSyncSwitchNonce] = useState(0);
  const prevSyncModeRef = useRef(eclipseSyncMode);
  useEffect(() => {
    if (prevSyncModeRef.current !== eclipseSyncMode) {
      prevSyncModeRef.current = eclipseSyncMode;
      setSyncSwitchNonce((c) => c + 1);
    }
  }, [eclipseSyncMode]);

  // Reset transient composer state when switching workspaces so each workspace's Eclipse agent stays cleanly isolated
  useEffect(() => {
    setInput('');
    setReplyingTo(null);
    setAttachments([]);
    setShowAttachMenu(false);
    setViewingAttachment(null);
    setSavedManualIds({});
    setConfirmReloadChat(false);
    wasLoadingRef.current = false;
    pendingPromptIdRef.current = null;
  }, [activeWsKey]);

  useEffect(() => {
    if (!isOpen || hidden) {
      setConfirmReloadChat(false);
    }
  }, [isOpen, hidden]);

  useEffect(() => {
    if (!confirmReloadChat) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setConfirmReloadChat(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [confirmReloadChat]);

  const handleConfirmReloadChat = useCallback(() => {
    const controller = abortControllersByWsRef.current[activeWsKey];
    if (controller) {
      controller.abort();
      delete abortControllersByWsRef.current[activeWsKey];
    }
    setLoadingByWorkspace((prev) => ({ ...prev, [activeWsKey]: false }));
    setInput('');
    setReplyingTo(null);
    setAttachments([]);
    setShowAttachMenu(false);
    setViewingAttachment(null);
    setSavedManualIds({});
    wasLoadingRef.current = false;
    pendingPromptIdRef.current = null;
    setConfirmReloadChat(false);
    setReloadSpinCount((c) => c + 1);
    setChatResetNonceByWs((prev) => ({
      ...prev,
      [activeWsKey]: (prev[activeWsKey] || 0) + 1,
    }));
    patchEclipseViewMemory(activeWsKey, { chatScrollTop: 0 });
    flushWorkspaceViewMemoryNow();
    setMessages(
      [
        {
          id: 'm-0',
          role: 'assistant',
          text: welcomeGreetingText,
          timestamp: 'Just now',
        },
      ],
      workspaceId
    );
    requestAnimationFrame(() => {
      scrollToPosition(0);
    });
  }, [activeWsKey, workspaceId, welcomeGreetingText, scrollToPosition]);

  // Hide the Eclipse agent panel cleanly whenever the user switches windows (tabs, studio surfaces, or workspaces)
  const prevWindowKeyRef = useRef<string | undefined>(windowKey);
  const prevWsKeyForWindowRef = useRef<string>(activeWsKey);
  const isOpenRef = useRef<boolean>(isOpen);
  isOpenRef.current = isOpen;
  useEffect(() => {
    if (windowKey === undefined) return;
    if (prevWindowKeyRef.current !== windowKey) {
      prevWindowKeyRef.current = windowKey;
      if (isOpenRef.current) {
        saveCurrentEclipseScrollNow(prevWsKeyForWindowRef.current);
        setIsOpen(false);
      }
      setWasOpenBeforeTuck(false);
      try {
        localStorage.setItem('aether_assistant_was_open_v1', 'false');
      } catch {
        // Ignore storage quota errors
      }
    }
    prevWsKeyForWindowRef.current = activeWsKey;
  }, [windowKey, activeWsKey, saveCurrentEclipseScrollNow]);

  const handleStop = () => {
    const controller = abortControllersByWsRef.current[activeWsKey];
    if (controller) {
      controller.abort();
      delete abortControllersByWsRef.current[activeWsKey];
    }
    setLoadingByWorkspace((prev) => ({ ...prev, [activeWsKey]: false }));
    setMessages(
      (prev) => [
        ...prev,
        {
          id: `stop-${Date.now()}`,
          role: 'assistant',
          text: '⏹️ *Response stopped by user.*',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ],
      workspaceId
    );
  };

  const syncDockHeightNow = useCallback((isWide = false) => {
    const node = dockOverlayRef.current;
    const form = dockFormRef.current;
    if (!node) return;
    if (
      panelRef.current?.dataset.sizeAnimating === 'true' &&
      (sizeAnimTimerRef.current !== null || viewModeScrollAnchorRef.current !== null)
    ) {
      return;
    }
    let next: number;
    if (form && form.offsetHeight > 0) {
      const padBottom = isWide ? 12 : 10;
      next = Math.max(48, Math.ceil(form.offsetHeight + padBottom));
    } else {
      next = Math.max(64, Math.ceil(node.offsetHeight));
    }
    if (
      Math.abs(dockHeightRef.current - next) > 1 ||
      !chatContentRef.current?.style.paddingBottom
    ) {
      dockHeightRef.current = next;
      if (chatContentRef.current) {
        chatContentRef.current.style.paddingBottom = `${next + 8}px`;
      }
      if (chatScrollWrapperRef.current) {
        chatScrollWrapperRef.current.style.setProperty('--gemini-dock-h', `${next}px`);
      }
      if (viewModeScrollAnchorRef.current) {
        applyViewModeScrollAnchor(false);
      } else {
        chatLenisRef.current?.resize();
      }
    }
  }, [applyViewModeScrollAnchor, chatContentRef, chatLenisRef]);

  // Callback refs (bindPanelRef / bindTriggerBtnRef / bindTuckedTabRef) synchronously pre-arm data-motion-animating before first paint

  // Always open Eclipse chats scrolled to the bottom without mid-spring layout thrashing
  useLayoutEffect(() => {
    if (!isOpen || hidden || !chatScrollNode || isClockViewOpen) return;
    if (viewModeScrollAnchorRef.current) return;

    syncDockHeightNow(isWideLayout);

    isRestoringScrollRef.current = true;
    let cancelled = false;

    const applyBottomSnap = () => {
      if (cancelled || viewModeScrollAnchorRef.current) return;
      const target = chatScrollNode.scrollHeight;
      if (chatScrollNode.scrollTop !== target) {
        chatScrollNode.scrollTop = target;
      }
      const lenis = chatLenisRef.current;
      if (lenis) {
        lenis.animatedScroll = chatScrollNode.scrollTop;
        lenis.targetScroll = chatScrollNode.scrollTop;
      }
    };

    const cancelOnUserScroll = () => {
      cancelled = true;
      isRestoringScrollRef.current = false;
    };

    chatScrollNode.addEventListener('wheel', cancelOnUserScroll, { passive: true, once: true });
    chatScrollNode.addEventListener('touchstart', cancelOnUserScroll, { passive: true, once: true });
    chatScrollNode.addEventListener('pointerdown', cancelOnUserScroll, { passive: true, once: true });

    applyBottomSnap();
    const raf1 = requestAnimationFrame(() => {
      applyBottomSnap();
      isRestoringScrollRef.current = false;
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      chatScrollNode.removeEventListener('wheel', cancelOnUserScroll);
      chatScrollNode.removeEventListener('touchstart', cancelOnUserScroll);
      chatScrollNode.removeEventListener('pointerdown', cancelOnUserScroll);
      isRestoringScrollRef.current = false;
    };
  }, [isOpen, hidden, chatScrollNode, isClockViewOpen, activeWsKey, smoothScroll, syncDockHeightNow, isWideLayout, chatLenisRef]);

  const [isAwayFromBottom, setIsAwayFromBottom] = useState(false);

  // Passively record Eclipse scroll position per workspace without double-queuing RAFs during open/close motion
  useEffect(() => {
    if (!isOpen || hidden || !chatScrollNode || !isOpenMotionSettled) return;
    const wsKeySnapshot = activeWsKey;
    let rafId: number | null = null;
    let scrollIdleTimer: number | null = null;
    let scrollRestoreTimer: number | null = null;
    let isMarkedScrolling = false;
    let lastFlushTs = 0;

    const clearActiveScrollMark = (skipRestore = false) => {
      if (scrollIdleTimer !== null) {
        window.clearTimeout(scrollIdleTimer);
        scrollIdleTimer = null;
      }
      if (skipRestore) {
        if (scrollRestoreTimer !== null) {
          window.clearTimeout(scrollRestoreTimer);
          scrollRestoreTimer = null;
        }
        chatScrollNode.removeAttribute('data-eclipse-scroll-restoring');
        panelRef.current?.removeAttribute('data-eclipse-scroll-restoring');
      }
      if (isMarkedScrolling) {
        isMarkedScrolling = false;
        if (!skipRestore) {
          if (scrollRestoreTimer !== null) {
            window.clearTimeout(scrollRestoreTimer);
          }
          chatScrollNode.setAttribute('data-eclipse-scroll-restoring', 'true');
          panelRef.current?.setAttribute('data-eclipse-scroll-restoring', 'true');
          scrollRestoreTimer = window.setTimeout(() => {
            scrollRestoreTimer = null;
            chatScrollNode.removeAttribute('data-eclipse-scroll-restoring');
            panelRef.current?.removeAttribute('data-eclipse-scroll-restoring');
          }, 600);
        }
        chatScrollNode.removeAttribute('data-eclipse-scrolling');
        panelRef.current?.removeAttribute('data-eclipse-scrolling');
        if (!skipRestore && eclipseOrbPosRef.current && eclipseOrbRafRef.current === null) {
          eclipseOrbRafRef.current = requestAnimationFrame(flushEclipseOrb);
        }
      }
    };

    const markActiveScroll = () => {
      if (scrollRestoreTimer !== null) {
        window.clearTimeout(scrollRestoreTimer);
        scrollRestoreTimer = null;
      }
      chatScrollNode.removeAttribute('data-eclipse-scroll-restoring');
      panelRef.current?.removeAttribute('data-eclipse-scroll-restoring');
      if (!isMarkedScrolling) {
        isMarkedScrolling = true;
        chatScrollNode.setAttribute('data-eclipse-scrolling', 'true');
        panelRef.current?.setAttribute('data-eclipse-scrolling', 'true');
      }
      if (scrollIdleTimer !== null) {
        window.clearTimeout(scrollIdleTimer);
      }
      scrollIdleTimer = window.setTimeout(() => clearActiveScrollMark(false), 125);
    };

    const recordScroll = (scrollTopVal: number, forcePersist: boolean, fromScrollTick = false) => {
      if (fromScrollTick && !isRestoringScrollRef.current) {
        markActiveScroll();
      }
      const lenis = chatLenisRef.current;
      const maxScroll = lenis
        ? Math.max(0, lenis.limit)
        : Math.max(0, chatScrollNode.scrollHeight - chatScrollNode.clientHeight);
      const away = maxScroll > 48 && maxScroll - scrollTopVal > 96;
      setIsAwayFromBottom((prev) => (prev === away ? prev : away));

      const now = performance.now();
      if (!isRestoringScrollRef.current && !viewModeScrollAnchorRef.current && (forcePersist || now - lastFlushTs >= 240)) {
        lastFlushTs = now;
        patchEclipseViewMemory(wsKeySnapshot, { chatScrollTop: Math.max(0, Math.round(scrollTopVal)) });
        scheduleWorkspaceViewMemoryFlush(650);
      }
    };

    const onWheelActivity = () => {
      markActiveScroll();
    };

    const onPointerDownClear = () => {
      clearActiveScrollMark();
    };

    const onNativeScroll = () => {
      markActiveScroll();
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        recordScroll(chatScrollNode.scrollTop, false, false);
      });
    };

    const lenis = chatLenisRef.current;
    // Lenis emits 'scroll' inside its own RAF tick, so read directly without nesting another requestAnimationFrame
    const unsubLenis = lenis
      ? lenis.on('scroll', (e: { scroll: number }) => recordScroll(e.scroll, false, true))
      : undefined;

    chatScrollNode.addEventListener('wheel', onWheelActivity, { passive: true });
    chatScrollNode.addEventListener('pointerdown', onPointerDownClear, { passive: true, capture: true });
    if (!lenis) {
      chatScrollNode.addEventListener('scroll', onNativeScroll, { passive: true });
    }

    rafId = requestAnimationFrame(() => {
      rafId = null;
      const top = chatLenisRef.current ? chatLenisRef.current.scroll : chatScrollNode.scrollTop;
      recordScroll(top, true, false);
    });

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      clearActiveScrollMark(true);
      chatScrollNode.removeEventListener('wheel', onWheelActivity);
      chatScrollNode.removeEventListener('pointerdown', onPointerDownClear, { capture: true });
      if (!isRestoringScrollRef.current) {
        const finalTop = chatLenisRef.current ? chatLenisRef.current.scroll : chatScrollNode.scrollTop;
        patchEclipseViewMemory(wsKeySnapshot, { chatScrollTop: Math.max(0, Math.round(finalTop)) });
        scheduleWorkspaceViewMemoryFlush(650);
      }
      if (!lenis) {
        chatScrollNode.removeEventListener('scroll', onNativeScroll);
      }
      if (typeof unsubLenis === 'function') unsubLenis();
    };
  }, [isOpen, hidden, isOpenMotionSettled, chatScrollNode, activeWsKey, chatLenisRef, smoothScroll, isDesktop]);

  // Lightweight re-evaluation of the Latest pill whenever message count changes
  useEffect(() => {
    if (!isOpen || hidden || !chatScrollNode || !isOpenMotionSettled) return;
    const raf = requestAnimationFrame(() => {
      const lenis = chatLenisRef.current;
      const top = lenis ? lenis.scroll : chatScrollNode.scrollTop;
      const maxScroll = lenis
        ? Math.max(0, lenis.limit)
        : Math.max(0, chatScrollNode.scrollHeight - chatScrollNode.clientHeight);
      const away = maxScroll > 48 && maxScroll - top > 96;
      setIsAwayFromBottom((prev) => (prev === away ? prev : away));
    });
    return () => cancelAnimationFrame(raf);
  }, [messages.length, isOpen, hidden, isOpenMotionSettled, chatScrollNode, chatLenisRef]);

  // Auto-scroll: glide to bottom while waiting on prompt, then align top of answered prompt when response completes
  useEffect(() => {
    if (!isOpen) return;
    if (isLoading) {
      wasLoadingRef.current = true;
      const timer = setTimeout(() => {
        scrollToBottom();
      }, 50);
      return () => clearTimeout(timer);
    } else if (wasLoadingRef.current) {
      wasLoadingRef.current = false;
      const targetId = pendingPromptIdRef.current;
      pendingPromptIdRef.current = null;
      const timer = setTimeout(() => {
        const container = chatScrollRef.current;
        if (!container) return;
        let promptEl = targetId
          ? (container.querySelector(`[data-msg-id="${targetId}"]`) as HTMLElement | null)
          : null;
        if (!promptEl) {
          const allUserMsgs = container.querySelectorAll<HTMLElement>('[data-msg-role="user"]');
          promptEl = allUserMsgs.length > 0 ? allUserMsgs[allUserMsgs.length - 1] : null;
        }
        if (promptEl) {
          scrollToElementTop(promptEl, 12);
        } else {
          scrollToBottom();
        }
      }, 70);
      return () => clearTimeout(timer);
    }
  }, [isLoading, isOpen, scrollToBottom, scrollToElementTop]);

  // 1-click Save any assistant reply directly onto the active page of the active section on screen
  const handleManualSaveToOneNote = useCallback(
    (msg: Message) => {
      if (!onUpdateOneNoteNotebooks || !msg.text.trim()) return;
      const idx = messagesRef.current.findIndex((m) => m.id === msg.id);
      const prevUserPrompt =
        idx > 0
          ? [...messagesRef.current.slice(0, idx)].reverse().find((m) => m.role === 'user')?.text || ''
          : '';

      const inferredTitle = inferNoteTitleFromMarkdownOrPrompt(msg.text, prevUserPrompt);
      let markdownToSave = msg.text;
      const msgImages = (msg.attachments || []).filter((a) => a.isImage && a.dataUrl?.startsWith('data:image/'));
      if (msgImages.length > 0 && !/!\[[^\]]*\]\(data:image\//i.test(markdownToSave)) {
        const imgLines = msgImages
          .map((img) => {
            const cap = img.name.replace(/\.[^.]+$/, '').replace(/[\[\]()]/g, '').trim() || 'Visual';
            return `![${cap}](${img.dataUrl})`;
          })
          .join('\n\n');
        markdownToSave = `${markdownToSave.trim()}\n\n${imgLines}`;
      }
      const { updatedNotebooks, savedPages } = appendToActiveOneNotePage(
        readLatestNotebooks(),
        effectiveContextWsId,
        markdownToSave,
        {
          fallbackTitle: inferredTitle,
          includeSourceBanner: false,
        }
      );
      if (savedPages.length === 0) return;

      onUpdateOneNoteNotebooks(updatedNotebooks);
      focusOneNotePage(effectiveContextWsId, savedPages[0]);
      setSavedManualIds((prev) => ({ ...prev, [msg.id]: true }));
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                savedOneNotePages: [...(m.savedOneNotePages || []), ...savedPages],
              }
            : m
        )
      );
    },
    [onUpdateOneNoteNotebooks, effectiveContextWsId, setMessages, readLatestNotebooks]
  );

  const handleOpenSavedNote = useCallback(
    (ref: SavedOneNotePageRef) => {
      focusOneNotePage(effectiveContextWsId, ref);
      onOpenOneNoteNotes?.();
    },
    [effectiveContextWsId, onOpenOneNoteNotes]
  );

  const handleApprovePendingNotes = useCallback(
    async (msgId: string, specs: ParsedOneNoteSpec[]) => {
      if (!onUpdateOneNoteNotebooks || specs.length === 0) return;
      const msgIdx = messagesRef.current.findIndex((m) => m.id === msgId);
      const targetMsg = msgIdx >= 0 ? messagesRef.current[msgIdx] : undefined;
      const priorUserMsg =
        msgIdx > 0
          ? [...messagesRef.current.slice(0, msgIdx)].reverse().find((m) => m.role === 'user')
          : undefined;
      const activeSources = (workspaceSourcesRef.current || []).filter((s) => !s.isExpired);
      const resolvedSpecs = await resolveOneNoteVisualDirectives(specs, {
        referenceAttachments: priorUserMsg?.attachments,
        generatedAttachments: targetMsg?.attachments,
        workspaceSources: activeSources,
        userPrompt: priorUserMsg?.text,
      });
      const { updatedNotebooks, savedPages } = createOneNotePagesFromSpecs(
        readLatestNotebooks(),
        resolvedSpecs,
        {
          workspaceId: effectiveContextWsId,
          activeContext: getActiveOneNoteContext(effectiveContextWsId),
          userPrompt: priorUserMsg?.text,
          scope: oneNoteScope,
        }
      );
      if (savedPages.length === 0) return;
      onUpdateOneNoteNotebooks(updatedNotebooks);
      focusOneNotePage(effectiveContextWsId, savedPages[0]);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                pendingOneNoteSpecs: undefined,
                savedOneNotePages: [...(m.savedOneNotePages || []), ...savedPages],
              }
            : m
        )
      );
    },
    [onUpdateOneNoteNotebooks, effectiveContextWsId, oneNoteScope, setMessages, readLatestNotebooks]
  );

  const handleDismissPendingNotes = useCallback(
    (msgId: string) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, pendingOneNoteSpecs: undefined } : m))
      );
    },
    [setMessages]
  );

  const handleApproveActionProposal = useCallback(
    async (msgId: string, proposalId: string) => {
      const exec = onExecuteEclipseActionRef.current;
      if (!exec) return;
      const targetMsg = messagesRef.current.find((m) => m.id === msgId);
      const proposal = targetMsg?.actionProposals?.find((p) => p.id === proposalId);
      if (!proposal || proposal.status !== 'pending') return;

      const [enrichedProposal] = enrichEclipseDashboardProposals(
        [proposal],
        targetMsg?.text || '',
        undefined,
        resolveEclipseControlContext()?.dashboardCards
      );
      const finalProposal = enrichedProposal || proposal;
      const res = await exec(finalProposal);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                actionProposals: m.actionProposals?.map((p) =>
                  p.id === proposalId
                    ? {
                        ...finalProposal,
                        status: res.ok ? 'applied' : 'dismissed',
                        summary: res.summary || finalProposal.summary,
                      }
                    : p
                ),
              }
            : m
        )
      );
    },
    [setMessages]
  );

  const handleApproveAllActionProposals = useCallback(
    async (msgId: string) => {
      const exec = onExecuteEclipseActionRef.current;
      if (!exec) return;
      const targetMsg = messagesRef.current.find((m) => m.id === msgId);
      const pending = targetMsg?.actionProposals?.filter((p) => p.status === 'pending') || [];
      if (pending.length === 0) return;

      const enrichedPending = enrichEclipseDashboardProposals(
        pending,
        targetMsg?.text || '',
        undefined,
        resolveEclipseControlContext()?.dashboardCards
      );
      const outcomes = new Map<string, { proposal: EclipseProposedAction; ok: boolean; summary: string }>();
      for (const proposal of enrichedPending) {
        const res = await exec(proposal);
        outcomes.set(proposal.id, { proposal, ...res });
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                actionProposals: m.actionProposals?.map((p) => {
                  const res = outcomes.get(p.id);
                  if (!res) return p;
                  return {
                    ...res.proposal,
                    status: res.ok ? 'applied' : 'dismissed',
                    summary: res.summary || res.proposal.summary,
                  };
                }),
              }
            : m
        )
      );
    },
    [setMessages]
  );

  const handleDismissActionProposal = useCallback(
    (msgId: string, proposalId: string) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                actionProposals: m.actionProposals?.map((p) =>
                  p.id === proposalId ? { ...p, status: 'dismissed' } : p
                ),
              }
            : m
        )
      );
    },
    [setMessages]
  );

  const handleReplyToMessage = useCallback((msg: Message) => {
    setReplyingTo(msg);
    setTimeout(() => inputRef.current?.focus(), 30);
  }, []);

  const handleCopyMessage = useCallback((msgId: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(msgId);
    window.setTimeout(() => setCopiedId((curr) => (curr === msgId ? null : curr)), 1200);
  }, []);

  const handleDeleteMessage = useCallback(
    (msgId: string) => {
      setMessages((prev) => prev.filter((item) => item.id !== msgId));
    },
    [setMessages]
  );

  const handleViewAttachment = useCallback((att: ChatAttachment) => {
    setViewingAttachment(att);
  }, []);

  const handleOpenTaggedSource = useCallback(async (target: string) => {
    const matched = resolveWorkspaceSourceFromTag(target, workspaceSourcesRef.current);
    if (!matched) return;
    let hydratedDataUrl = matched.dataUrl;
    if (!hydratedDataUrl) {
      try {
        hydratedDataUrl = (await getSourceBinary(matched.id)) || undefined;
      } catch {
        hydratedDataUrl = undefined;
      }
    }
    const isImg = Boolean(
      matched.isImage ||
        matched.mimeType?.startsWith('image/') ||
        hydratedDataUrl?.startsWith('data:image/')
    );
    const mimeType =
      matched.mimeType ||
      (matched.type === 'pdf' ? 'application/pdf' : isImg ? 'image/png' : 'text/plain');
    setViewingAttachment({
      id: matched.id,
      name: matched.title,
      type: mimeType,
      size: (matched.words || 0) * 6,
      sizeFormatted: matched.words ? `${matched.words.toLocaleString()} words` : 'Workspace Source',
      isImage: isImg,
      dataUrl: hydratedDataUrl,
      textContent: matched.fullContent || matched.excerpt || undefined,
    });
  }, []);

  const processFiles = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setIsProcessingFiles(true);
    try {
      const parsed: ChatAttachment[] = [];
      for (const file of files.slice(0, 12)) {
        const mimeType = getCleanMimeType(file);
        const isImage = mimeType.startsWith('image/');
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => resolve('');
          reader.readAsDataURL(file);
        });

        let textContent: string | undefined;
        if (!isImage) {
          const isPlainText =
            mimeType.startsWith('text/') ||
            mimeType === 'application/json' ||
            /\.(txt|md|markdown|json|csv|tsv|xml|yaml|yml|html|css|js|ts|tsx|jsx|py|c|cpp|h|hpp|java|rs|go|sql|sh|log)$/i.test(
              file.name
            );
          if (isPlainText) {
            try {
              textContent = (await file.text()).slice(0, 45000);
            } catch {
              // ignore
            }
          } else if (dataUrl) {
            const extracted = await extractUploadedDocumentText(file.name, mimeType, dataUrl);
            if (extracted.text.trim()) {
              textContent = extracted.text.trim();
            }
          }
        }

        parsed.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          size: file.size,
          sizeFormatted: formatFileBytes(file.size),
          type: mimeType || 'application/octet-stream',
          isImage,
          dataUrl: dataUrl || undefined,
          textContent,
        });
      }

      if (parsed.length > 0) {
        setAttachments((prev) => [...prev, ...parsed].slice(0, 12));
        setTimeout(() => inputRef.current?.focus(), 40);
      }
    } finally {
      setIsProcessingFiles(false);
    }
  }, []);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void processFiles(e.target.files);
    }
    e.target.value = '';
    setShowAttachMenu(false);
  };

  const handleInputPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const pastedFiles: File[] = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void processFiles(pastedFiles);
    }
  };

  // Track live visible floating dock height directly on the DOM once open motion settles
  // (immune to Motion launch scale transforms; paused during open/close and viewMode transitions)
  useLayoutEffect(() => {
    if (!isOpen || hidden || !isOpenMotionSettled) return;
    const node = dockOverlayRef.current;
    const form = dockFormRef.current;
    if (!node) return;
    let dockRaf: number | null = null;
    const updateDockHeight = () => syncDockHeightNow(isWideLayout);
    updateDockHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (dockRaf !== null) return;
      dockRaf = requestAnimationFrame(() => {
        dockRaf = null;
        updateDockHeight();
      });
    });
    ro.observe(form || node);
    return () => {
      if (dockRaf !== null) cancelAnimationFrame(dockRaf);
      ro.disconnect();
    };
  }, [isOpen, hidden, isOpenMotionSettled, chatScrollNode, syncDockHeightNow, isWideLayout, attachments.length, Boolean(replyingTo), hasGeminiApiKey]);

  // Synchronized 14-step analytical damped-spring WAAPI FLIP morph across glass backdrop,
  // content clip-path, and header when switching view modes (default <-> vertical <-> horizontal).
  // Final layout happens ONCE on Frame 0 so every frame executes purely on the GPU compositor.
  useLayoutEffect(() => {
    const cancelActiveMorphs = () => {
      for (const anim of activeMorphAnimsRef.current) {
        try {
          anim.cancel();
        } catch {
          // Ignore already cancelled animations
        }
      }
      activeMorphAnimsRef.current = [];
    };

    if (!isOpen || hidden || !isDesktop) {
      cancelActiveMorphs();
      prevMorphRectRef.current = null;
      return;
    }

    const toW = activeWidth;
    const toH = activeHeight;
    const prev = prevMorphRectRef.current;
    prevMorphRectRef.current = { width: toW, height: toH, viewMode, isOpen: true };

    if (!prev || !prev.isOpen) return;
    if (Math.abs(prev.width - toW) < 2 && Math.abs(prev.height - toH) < 2) return;

    const panelEl = panelRef.current;
    const glassEl = panelGlassRef.current;
    const clipEl = panelContentClipRef.current;
    const headerEl = headerRef.current;
    if (!panelEl || !glassEl || !clipEl) return;

    // Align scroll ONCE on Frame 0 at final committed dimensions
    if (viewModeScrollAnchorRef.current) {
      applyViewModeScrollAnchor(true);
    }

    cancelActiveMorphs();
    eclipseOrbRectRef.current = null;
    eclipseOrbRef.current?.removeAttribute('data-orb-active');
    panelEl.dataset.sizeAnimating = 'true';

    const fromW = prev.width;
    const fromH = prev.height;
    const radiusPx = isDockedInOneNote ? 26 : 24;
    const isExpandingH = toH >= fromH;
    const isExpandingW = toW >= fromW;
    const steps = 14;
    const durationMs = 400;
    const zeta = 0.88;
    const omega = 17.5;
    const tTotalSec = durationMs / 1000;
    const omegaD = omega * Math.sqrt(1 - zeta * zeta);
    const sCoeff = zeta / Math.sqrt(1 - zeta * zeta);
    const evalSpringRaw = (tSec: number) =>
      1 - Math.exp(-zeta * omega * tSec) * (Math.cos(omegaD * tSec) + sCoeff * Math.sin(omegaD * tSec));
    const endVal = evalSpringRaw(tTotalSec) || 1;

    const glassFrames: Keyframe[] = [];
    const clipFrames: Keyframe[] = [];
    const headerFrames: Keyframe[] = [];

    for (let k = 0; k <= steps; k++) {
      const u = k / steps;
      const p = u === 0 ? 0 : u === 1 ? 1 : evalSpringRaw(u * tTotalSec) / endVal;
      const wk = fromW + (toW - fromW) * p;
      const hk = fromH + (toH - fromH) * p;
      const sx = Math.max(0.25, wk / Math.max(1, toW));
      const sy = Math.max(0.25, hk / Math.max(1, toH));

      glassFrames.push({
        offset: u,
        transform: `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`,
      });

      const insetTop = isExpandingH ? Math.max(0, toH - hk) : 0;
      const insetLeft = isExpandingW ? Math.max(0, toW - wk) : 0;
      clipFrames.push({
        offset: u,
        clipPath: `inset(${insetTop.toFixed(1)}px 0px 0px ${insetLeft.toFixed(1)}px round ${radiusPx}px)`,
      });

      if (headerEl) {
        const headerOffsetY = isExpandingH ? Math.max(0, toH - hk) : 0;
        headerFrames.push({
          offset: u,
          transform: `translate3d(0, ${headerOffsetY.toFixed(1)}px, 0)`,
        });
      }
    }

    const anims: Animation[] = [];
    if (typeof glassEl.animate === 'function') {
      anims.push(
        glassEl.animate(glassFrames, {
          duration: durationMs,
          easing: 'linear',
          fill: 'none',
        })
      );
    }
    if (typeof clipEl.animate === 'function') {
      anims.push(
        clipEl.animate(clipFrames, {
          duration: durationMs,
          easing: 'linear',
          fill: 'none',
        })
      );
    }
    if (headerEl && headerFrames.length > 0 && isExpandingH && typeof headerEl.animate === 'function') {
      anims.push(
        headerEl.animate(headerFrames, {
          duration: durationMs,
          easing: 'linear',
          fill: 'none',
        })
      );
    }
    if ((!isExpandingH || !isExpandingW) && typeof clipEl.animate === 'function') {
      anims.push(
        clipEl.animate([{ opacity: 0.78 }, { opacity: 1 }], {
          duration: 190,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'none',
        })
      );
    }
    activeMorphAnimsRef.current = anims;

    const finishMorph = () => {
      if (sizeAnimTimerRef.current !== null) {
        window.clearTimeout(sizeAnimTimerRef.current);
        sizeAnimTimerRef.current = null;
      }
      activeMorphAnimsRef.current = [];
      if (panelRef.current) {
        delete panelRef.current.dataset.sizeAnimating;
      }
      if (viewModeScrollAnchorRef.current) {
        applyViewModeScrollAnchor(true);
        viewModeScrollAnchorRef.current = null;
      }
      syncDockHeightNow(isWideLayout);
      chatLenisRef.current?.resize();
    };

    if (sizeAnimTimerRef.current !== null) {
      window.clearTimeout(sizeAnimTimerRef.current);
    }
    sizeAnimTimerRef.current = window.setTimeout(finishMorph, durationMs + 32);

    const primaryAnim = anims[0];
    if (primaryAnim) {
      primaryAnim.onfinish = finishMorph;
    }
  }, [
    isOpen,
    hidden,
    isDesktop,
    activeWidth,
    activeHeight,
    viewMode,
    isDockedInOneNote,
    isWideLayout,
    applyViewModeScrollAnchor,
    syncDockHeightNow,
    chatLenisRef,
  ]);

  useEffect(() => {
    if (!isOpen || hidden || !chatScrollNode) return;
    const cancelAnchor = () => {
      viewModeScrollAnchorRef.current = null;
    };
    chatScrollNode.addEventListener('wheel', cancelAnchor, { passive: true });
    chatScrollNode.addEventListener('touchstart', cancelAnchor, { passive: true });
    chatScrollNode.addEventListener('pointerdown', cancelAnchor, { passive: true });
    return () => {
      chatScrollNode.removeEventListener('wheel', cancelAnchor);
      chatScrollNode.removeEventListener('touchstart', cancelAnchor);
      chatScrollNode.removeEventListener('pointerdown', cancelAnchor);
    };
  }, [isOpen, hidden, chatScrollNode]);

  useEffect(() => {
    return () => {
      if (sizeAnimTimerRef.current !== null) {
        window.clearTimeout(sizeAnimTimerRef.current);
      }
      for (const anim of activeMorphAnimsRef.current) {
        try {
          anim.cancel();
        } catch {
          // Ignore
        }
      }
      activeMorphAnimsRef.current = [];
      if (eclipseOrbRafRef.current !== null) {
        cancelAnimationFrame(eclipseOrbRafRef.current);
      }
      clearOrientationPhaseTimers();
    };
  }, [clearOrientationPhaseTimers]);

  // Auto-size Eclip5e multi-line textarea smoothly (resets cleanly to 1 row after send; skips reflow during empty resize)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    if (!input) {
      if (el.style.height !== '26px') {
        el.style.height = '26px';
        el.style.overflowY = 'hidden';
      }
      return;
    }
    el.style.height = 'auto';
    const nextHeight = Math.min(132, Math.max(26, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 132 ? 'auto' : 'hidden';
  }, [input, isOpen, isVerticallyMaximized, activeWidth]);

  const eclipsePromptHistory = useMemo(
    () => messages.filter((m) => m.role === 'user').map((m) => m.text),
    [messages]
  );

  const { handlePromptHistoryKeyDown } = usePromptHistoryNavigation({
    prompts: eclipsePromptHistory,
    value: input,
    onChange: setInput,
    textareaRef: inputRef,
    resetKey: activeWsKey,
  });

  const handleSend = async (e?: React.FormEvent, overridePrompt?: string) => {
    if (e) e.preventDefault();
    const rawTyped = typeof overridePrompt === 'string' ? overridePrompt.trim() : input.trim();
    const directClockCmd =
      attachments.length === 0 && rawTyped
        ? parseDirectClockOrReminderCommand(rawTyped, Date.now())
        : null;
    if (!canUseAi && !directClockCmd) return;
    if ((!rawTyped && attachments.length === 0) || isLoading || isProcessingFiles) return;

    const currentAttachments = [...attachments];
    const activeReply = replyingTo;
    const userText =
      rawTyped ||
      (currentAttachments.length === 1
        ? `Analyze this attached ${currentAttachments[0].isImage ? 'image' : 'document'}: ${currentAttachments[0].name}`
        : `Analyze these ${currentAttachments.length} attached files.`);

    const replyMeta = activeReply
      ? {
          id: activeReply.id,
          role: activeReply.role,
          excerpt: activeReply.text.replace(/\s+/g, ' ').trim().slice(0, 140),
          fullContent: activeReply.text.slice(0, 1800),
        }
      : undefined;

    const userMsg: Message = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: userText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
      replyTo: replyMeta,
    };

    // Fast deterministic app-side execution for timers, alarms & timed reminders (<1ms, zero bloated AI text)
    if (directClockCmd) {
      const originWorkspaceId = workspaceId;
      setMessages((prev) => [...prev, userMsg], originWorkspaceId);
      setInput('');
      setReplyingTo(null);
      setShowAttachMenu(false);
      setIsClockViewOpen(false);

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'default'
      ) {
        void Notification.requestPermission().catch(() => {});
      }

      if (directClockCmd.kind === 'timer') {
        handleStartClockTimer(directClockCmd.durationMs, directClockCmd.activity);
      } else if (directClockCmd.kind === 'alarm') {
        const target = new Date(directClockCmd.triggerAt);
        handleAddClockAlarm(
          target.getHours(),
          target.getMinutes(),
          directClockCmd.activity,
          directClockCmd.recurrence === 'none' ? 'once' : directClockCmd.recurrence
        );
      } else {
        onCreateReminder?.({
          title: directClockCmd.activity,
          triggerAt: directClockCmd.triggerAt,
          recurrence: directClockCmd.recurrence,
          workspaceId: effectiveContextWsId,
          workspaceName,
        });
      }

      const conciseBotMsg: Message = {
        id: `b-${Date.now() + 1}`,
        role: 'assistant',
        text: directClockCmd.confirmationReply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, conciseBotMsg], originWorkspaceId);
      return;
    }

    // Snapshot recent Eclipse conversation history strictly for this workspace before appending current turn
    // Include emitted actions, saved note pages, and attached filenames so Eclipse retains full continuity across follow-ups
    const recentHistory = messagesRef.current
      .filter(
        (m) =>
          m.id !== 'm-0' &&
          (m.text.trim() ||
            (m.attachments && m.attachments.length > 0) ||
            (m.actionProposals && m.actionProposals.length > 0)) &&
          !m.text.startsWith('⏹️') &&
          !m.text.startsWith('⚠️')
      )
      .slice(-24)
      .map((m) => {
        const metaParts: string[] = [];
        if (m.attachments && m.attachments.length > 0) {
          metaParts.push(`[Attached files: ${m.attachments.map((a) => a.name).join(', ')}]`);
        }
        if (m.actionProposals && m.actionProposals.length > 0) {
          const actionSummary = m.actionProposals
            .map((a) => {
              const p = a.payload || {};
              const refs = [
                `status=${a.status}`,
                p.cardId ? `cardId="${p.cardId}"` : '',
                p.cardType ? `cardType="${p.cardType}"` : '',
                p.title ? `title="${p.title}"` : '',
                p.taskId ? `taskId="${p.taskId}"` : '',
              ]
                .filter(Boolean)
                .join(', ');
              return `${a.type}(${refs})`;
            })
            .join('; ');
          metaParts.push(`[Eclipse Actions Emitted: ${actionSummary}]`);
        }
        if (m.savedOneNotePages && m.savedOneNotePages.length > 0) {
          metaParts.push(
            `[Aether-Note Saved: ${m.savedOneNotePages
              .map((p) => `"${p.pageTitle}" (${p.action || 'created'})`)
              .join(', ')}]`
          );
        }
        const combined = [m.text.trim(), ...metaParts].filter(Boolean).join('\n');
        return {
          role: m.role as 'user' | 'assistant',
          content: combined,
        };
      });

    const originWorkspaceId = workspaceId;
    const originWsKey = activeWsKey;
    const originContextWsId = effectiveContextWsId;

    pendingPromptIdRef.current = userMsg.id;
    setMessages((prev) => [...prev, userMsg], originWorkspaceId);
    setInput('');
    setAttachments([]);
    setReplyingTo(null);
    setShowAttachMenu(false);
    setIsClockViewOpen(false);
    setLoadingByWorkspace((prev) => ({ ...prev, [originWsKey]: true }));

    const ac = new AbortController();
    abortControllersByWsRef.current[originWsKey] = ac;

    try {
      const currentNotebooks = readLatestNotebooks();
      const hasNoteWriter = Boolean(onUpdateOneNoteNotebooks);
      const isAnnoteAction = detectAnnoteKeywordIntent(userText);
      const wantsNoteAction = detectExplicitMakeNotesIntent(userText, currentNotebooks);
      const latestControlContext = resolveEclipseControlContext();
      const hasLiveWorkspaceControl = Boolean(
        onExecuteEclipseActionRef.current && latestControlContext
      );
      const followUpIntent = hasLiveWorkspaceControl
        ? detectFollowUpConfirmPendingIntent(userText)
        : { wantsConfirmPending: false, isPureConfirmation: false };
      const pendingActionPairs: Array<{ msgId: string; proposal: EclipseProposedAction }> = [];
      if (hasLiveWorkspaceControl && followUpIntent.wantsConfirmPending) {
        for (const msg of messagesRef.current) {
          if (msg.role !== 'assistant' || !msg.actionProposals?.length) continue;
          for (const p of msg.actionProposals) {
            if (p.status === 'pending') {
              pendingActionPairs.push({ msgId: msg.id, proposal: p });
            }
          }
        }
      }

      if (
        followUpIntent.wantsConfirmPending &&
        pendingActionPairs.length > 0 &&
        onExecuteEclipseActionRef.current
      ) {
        const execFn = onExecuteEclipseActionRef.current;
        const outcomes = new Map<string, { ok: boolean; summary: string }>();
        for (const pair of pendingActionPairs) {
          const res = await execFn(pair.proposal);
          outcomes.set(pair.proposal.id, res);
        }

        const affectedMsgIds = new Set(pendingActionPairs.map((pair) => pair.msgId));
        setMessages(
          (prev) =>
            prev.map((m) =>
              affectedMsgIds.has(m.id)
                ? {
                    ...m,
                    actionProposals: m.actionProposals?.map((p) => {
                      const res = outcomes.get(p.id);
                      if (!res) return p;
                      return {
                        ...p,
                        status: res.ok ? 'applied' : 'dismissed',
                        autoApplied: res.ok,
                        summary: res.summary || p.summary,
                      };
                    }),
                  }
                : m
            ),
          originWorkspaceId
        );

        if (followUpIntent.isPureConfirmation) {
          const appliedLines = pendingActionPairs
            .filter((pair) => outcomes.get(pair.proposal.id)?.ok)
            .map((pair) => `- **${pair.proposal.title}**: ${outcomes.get(pair.proposal.id)?.summary || pair.proposal.summary}`);
          const replyText =
            appliedLines.length > 0
              ? `Confirmed and applied **${appliedLines.length}** pending ${
                  appliedLines.length === 1 ? 'change' : 'changes'
                }:\n${appliedLines.join('\n')}`
              : 'Checked pending changes, though none could be applied.';

          const confirmBotMsg: Message = {
            id: `b-${Date.now()}`,
            role: 'assistant',
            text: replyText,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          setMessages((prev) => [...prev, confirmBotMsg], originWorkspaceId);
          return;
        }
      }

      const wantsSamePromptAutoConfirm =
        hasLiveWorkspaceControl && detectSamePromptAutoConfirmIntent(userText);
      const autoConfirmThisTurn = Boolean(
        hasLiveWorkspaceControl &&
          (eclipseAutoConfirmRef.current ||
            wantsSamePromptAutoConfirm ||
            followUpIntent.wantsConfirmPending)
      );
      const wantsWorkspaceAction = Boolean(
        hasLiveWorkspaceControl && detectExplicitWorkspaceActionIntent(userText)
      );
      const effectiveWsId = originContextWsId;

      // Carry over attachments from replied-to messages (always) or from the immediately preceding turn
      // when using `annote` or explicitly asking to write/append images or documents to Aether-Note.
      let effectiveAttachments = currentAttachments;
      const explicitlyRequestsWorkspaceSource =
        /\b(from\s+(?:the|my|this|that)\s+(?:source|sources|pdf|doc|document|file|paper|deck|slide|slides|notebook)|source\s+(?:image|figure|diagram|visual|file)|in\s+(?:the|my)\s+sources?)\b/i.test(
          userText
        );
      const mentionsPriorMedia =
        isAnnoteAction ||
        (!explicitlyRequestsWorkspaceSource &&
          (wantsNoteAction || wantsWorkspaceAction) &&
          /\b(image|images|picture|photo|figure|diagram|screenshot|file|document|pdf|attachment|tracklist|songs?|list|items?|content|that|this|above|earlier|previous|from\s+before)\b/i.test(
            userText
          ));
      if (effectiveAttachments.length === 0) {
        if (activeReply?.attachments && activeReply.attachments.length > 0) {
          effectiveAttachments = activeReply.attachments;
        } else if (mentionsPriorMedia) {
          const priorMsgs = messagesRef.current
            .filter((m) => m.id !== userMsg.id)
            .slice(-6)
            .reverse();
          const recentWithAttachment = priorMsgs.find(
            (m) => Array.isArray(m.attachments) && m.attachments.length > 0
          );
          if (recentWithAttachment?.attachments) {
            effectiveAttachments = recentWithAttachment.attachments;
          }
        }
      }

      // Gather SELECTED active workspace sources (or non-expired sources if none were checked/unchecked)
      // and hydrate compacted binaries from IndexedDB so Eclipse scans all selected sources & images.
      const rawActiveWorkspaceSources: NotebookSource[] = !effectiveWsId
        ? []
        : selectActiveWorkspaceSourcesForAi(workspaceSourcesRef.current, { preferSelectedOnly: false });
      const missingWsBinaryIds = rawActiveWorkspaceSources
        .filter((s) => !s.dataUrl && s.id)
        .map((s) => s.id);
      const hydratedWsBinaries =
        missingWsBinaryIds.length > 0
          ? await getMultipleSourceBinaries(missingWsBinaryIds)
          : new Map<string, string>();
      const allActiveWorkspaceSources: NotebookSource[] = rawActiveWorkspaceSources.map((s) =>
        s.dataUrl ? s : { ...s, dataUrl: hydratedWsBinaries.get(s.id) }
      );

      const promptMentionsVisualOrSource =
        /\b(image|images|picture|photo|figure|diagram|visual|slide|page|source|sources|pdf|chart|graph|document|module)\b/i.test(
          userText
        );
      const moduleSynthesis = detectModuleSynthesisIntent(
        userText,
        allActiveWorkspaceSources.length > 0 || effectiveAttachments.length > 0,
        currentNotebooks
      );

      const sourceMultimodalAttachments = collectMultimodalSourceAttachments(
        allActiveWorkspaceSources,
        effectiveAttachments,
        {
          maxAdditionalFiles: 6,
          maxTotalBinaryChars: 14_000_000,
          promptMentionsVisualOrSource: promptMentionsVisualOrSource || moduleSynthesis.isModuleSynthesis,
        }
      );

      const modelAttachments = [...effectiveAttachments, ...sourceMultimodalAttachments];

      const replyContextPrefix = replyMeta
        ? `[User is specifically replying to this earlier ${
            replyMeta.role === 'assistant' ? eclipseName : 'user'
          } message:\n"""\n${replyMeta.fullContent || replyMeta.excerpt}\n"""]\n\n`
        : '';

      const workspaceConvContext = effectiveWsId
        ? buildWorkspaceConversationContext(
            workspaceName,
            workspaceChatMessagesRef.current,
            workspaceConversationsRef.current
          )
        : '';

      const continuityHeader =
        effectiveWsId || originWsKey === '__global__'
          ? `[${eclipseName} Continuity]: Remember and build seamlessly on all previous messages in this ${
              originWsKey === '__global__' ? 'global' : "workspace's"
            } conversation history${
              workspaceConvContext ? ' and the recent workspace activity below' : ''
            }.${workspaceConvContext ? `\n\n${workspaceConvContext}` : ''}\n\n`
          : '';

      // Extract full scoped Aether-Note content whenever Notes toggle is ON (or user explicitly asks to write/update notes)
      let promptToSend = `${continuityHeader}${replyContextPrefix}${userText}`;
      let noteSources: Array<{ title: string; content: string }> = [];
      let scopeContextHeader = '';

      if (currentNotebooks.length > 0 && (includeOneNoteNotes || wantsNoteAction)) {
        const bundle = extractOneNoteGroundingSources(currentNotebooks, {
          scope: oneNoteScope,
          workspaceId: effectiveWsId,
          userQuery: userText,
          maxTotalChars: 200_000,
        });
        noteSources = bundle.packedSources;
        scopeContextHeader = buildOneNoteScopeContextHeader(bundle);
      }

      // Fairly pack ALL active selected workspace sources so later PDFs/docs are never starved
      const packedWorkspace = packSourcesFairly(
        allActiveWorkspaceSources.map((s) => {
          const isVisOnly = Boolean(
            s.dataUrl &&
              (s.isImage || s.mimeType?.startsWith('image/') || s.type === 'pdf' || s.mimeType === 'application/pdf') &&
              (!(s.fullContent || '').trim() || (s.fullContent || '').trim().startsWith('[Document Attached:'))
          );
          return {
            title: `Workspace Source: ${s.title}`,
            content: (s.fullContent || s.excerpt || '').trim(),
            type: s.type,
            words: s.words,
            isVisualOnly: isVisOnly,
          };
        }),
        240_000
      );
      const workspaceTextSources = packedWorkspace.packedSources;
      const combinedGroundingSources = [...workspaceTextSources, ...noteSources];

      const availableVisualsPrompt =
        hasNoteWriter && !isAnnoteAction
          ? buildAvailableSourceImagesPrompt(effectiveAttachments, allActiveWorkspaceSources)
          : '';

      const annoteProtocol =
        hasNoteWriter && isAnnoteAction
          ? buildAnnoteProtocolPrompt(currentNotebooks, effectiveWsId, {
              hasImages: modelAttachments.some((a) => a.isImage),
              hasFiles: modelAttachments.some((a) => !a.isImage),
              hasReplyContext: Boolean(replyMeta),
              hasGroundedSources: combinedGroundingSources.length > 0,
            })
          : '';

      const liveSnapshotSection =
        hasLiveWorkspaceControl && latestControlContext
          ? `${buildLiveAppControlContextPrompt(latestControlContext, {
              includeNavGuide: false,
            })}\n\n`
          : '';

      const systemProtocolParts: string[] = [];
      if (hasLiveWorkspaceControl && latestControlContext) {
        systemProtocolParts.push(ECLIPSE_APP_NAVIGATION_GUIDE);
        systemProtocolParts.push(ECLIPSE_LIVE_WORKSPACE_ACTIONS_PROTOCOL);
        if (autoConfirmThisTurn) {
          systemProtocolParts.push(
            '[AUTO-CONFIRM MODE ACTIVE FOR THIS TURN]: Emit exact [[ECLIPSE_ACTION]]...[[/ECLIPSE_ACTION]] JSON blocks as normal, and write your response as actively applying the changes directly (do NOT tell the user to click Confirm & Apply).'
          );
        }
      }

      if (
        moduleSynthesis.isModuleSynthesis &&
        (allActiveWorkspaceSources.length > 0 || modelAttachments.length > 0)
      ) {
        const moduleProtocol = buildModuleSynthesisContext({
          surface: 'eclipse',
          workspaceSources: allActiveWorkspaceSources,
          attachments: modelAttachments,
          sourceManifestLines: packedWorkspace.manifestLines,
          wantsNoteWrite: wantsNoteAction,
          hasOneNoteAccess: hasNoteWriter,
        });
        if (moduleProtocol) {
          systemProtocolParts.push(moduleProtocol);
        }
      }

      if (allActiveWorkspaceSources.length > 0) {
        systemProtocolParts.push(
          `[SOURCE CITATION RULE]: When referencing or quoting any workspace source, cite its exact title cleanly as **[Source: Exact Title]** or **[Exact Title](#aether-source:Exact%20Title)** so the user can click straight to that document.`
        );
      }

      if (hasNoteWriter) {
        const directoryHint = buildLiveOneNoteDirectoryPrompt(currentNotebooks, effectiveWsId);
        const activeNoteProtocol = wantsNoteAction
          ? `${ONENOTE_AUTO_GENERATION_PROTOCOL}${annoteProtocol}`
          : ONENOTE_PROPOSAL_PROTOCOL;
        systemProtocolParts.push(activeNoteProtocol);

        promptToSend = `${liveSnapshotSection}${availableVisualsPrompt}${scopeContextHeader}${directoryHint}\n\n${continuityHeader}${replyContextPrefix}User Message:\n${userText}`;
      } else if (scopeContextHeader || liveSnapshotSection) {
        promptToSend = `${liveSnapshotSection}${scopeContextHeader}\n${continuityHeader}${replyContextPrefix}User Message:\n${userText}`;
      }

      const systemInstructionExtra =
        systemProtocolParts.length > 0 ? systemProtocolParts.join('\n\n') : undefined;

      const result = await callGeminiChat({
        message: promptToSend,
        rawUserMessage: userText,
        model: selectedModel,
        enableThinking,
        enableWebSearch,
        responseLength,
        skipResponseLengthCap:
          wantsNoteAction || wantsWorkspaceAction || moduleSynthesis.isModuleSynthesis,
        sources: combinedGroundingSources.length > 0 ? combinedGroundingSources : undefined,
        attachments: modelAttachments.length > 0 ? modelAttachments : undefined,
        history: recentHistory,
        systemInstructionExtra,
        agentContext: {
          agentName: eclipseName,
          surface: 'eclipse',
          workspaceName,
          activeModel: selectedModel,
          hasSources: combinedGroundingSources.length > 0,
          hasOneNote: hasNoteWriter,
        },
      });

      if (ac.signal.aborted) return;

      // 1. Extract Aether-Note & Live App Action directives BEFORE media processing
      let workingReply = result.reply || '';
      let savedOneNotePages: SavedOneNotePageRef[] | undefined;
      let pendingOneNoteSpecs: ParsedOneNoteSpec[] | undefined;

      const { cleanedText: replyWithoutNoteTags, notes: directiveSpecs } =
        extractOneNoteDirectives(workingReply);
      const { cleanedText: replyWithoutActionTags, proposals: extractedActionProposals } =
        hasLiveWorkspaceControl
          ? extractEclipseActionDirectives(replyWithoutNoteTags)
          : { cleanedText: replyWithoutNoteTags, proposals: [] as EclipseProposedAction[] };

      const postActionControlContext = resolveEclipseControlContext();
      const rawActionProposals: EclipseProposedAction[] =
        extractedActionProposals.length > 0
          ? extractedActionProposals
          : hasLiveWorkspaceControl &&
            postActionControlContext &&
            !replyWithoutActionTags.trim().startsWith('⚠️')
          ? synthesizeFallbackEclipseProposals(
              userText,
              replyWithoutActionTags,
              postActionControlContext
            )
          : [];

      let actionProposals: EclipseProposedAction[] = enrichEclipseDashboardProposals(
        rawActionProposals,
        replyWithoutActionTags,
        userText,
        postActionControlContext?.dashboardCards
      );

      const hasReminderProposal = actionProposals.some((p) => p.type.includes('reminder'));
      if (
        actionProposals.length > 0 &&
        onExecuteEclipseActionRef.current &&
        (autoConfirmThisTurn || hasReminderProposal)
      ) {
        const execFn = onExecuteEclipseActionRef.current;
        const appliedProposals: EclipseProposedAction[] = [];
        for (const proposal of actionProposals) {
          if (autoConfirmThisTurn || proposal.type.includes('reminder')) {
            const res = await execFn(proposal);
            appliedProposals.push({
              ...proposal,
              status: res.ok ? 'applied' : 'dismissed',
              autoApplied: res.ok,
              summary: res.summary || proposal.summary,
            });
          } else {
            appliedProposals.push(proposal);
          }
        }
        actionProposals = appliedProposals;
      }

      // 2. Process chat-level image/PDF media directives
      const mediaResult = await processAiMediaDirectives(replyWithoutActionTags, effectiveAttachments, {
        enableWebSearch,
      });
      if (ac.signal.aborted) return;
      workingReply = mediaResult.cleanedText;

      if (
        (autoConfirmThisTurn || hasReminderProposal) &&
        actionProposals.some((p) => p.status === 'applied')
      ) {
        if (
          hasReminderProposal &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'default'
        ) {
          void Notification.requestPermission().catch(() => {});
        }
        const appliedReminderOnly =
          actionProposals.length > 0 &&
          actionProposals.every((p) => p.type.includes('reminder') && p.status === 'applied');
        if (appliedReminderOnly) {
          workingReply = actionProposals
            .map((p) => {
              const act = String(p.payload?.title || p.title || 'Reminder')
                .replace(/^Reminder:\s*/i, '')
                .trim();
              const when = String(p.payload?.timeExpression || '').trim();
              return when
                ? `${act} set for ${when}`
                : p.summary || `${act} set`;
            })
            .join('\n');
        } else {
          workingReply = workingReply
            .replace(
              /\b(?:Click|Hit|Press|Tap)\s+\*{0,2}(?:Confirm\s*&\s*Apply|Confirm\s*&\s*Save|Confirm\s+All|Open\s+Now)\*{0,2}(?:\s+below)?(?:\s+to\s+[^.!?\n]+)?[.!]?/gi,
              'Scheduled and active.'
            )
            .replace(/\n{3,}/g, '\n\n')
            .trim();
        }
      }

      if (hasNoteWriter && onUpdateOneNoteNotebooks && latestContextWsIdRef.current === originContextWsId) {
        let extractedSpecs: ParsedOneNoteSpec[] = directiveSpecs.map((spec) => ({
          ...spec,
          includeSourceBanner: false,
        }));

        if (wantsNoteAction) {
          const latestNotebooks = readLatestNotebooks();
          const activeCtx = getActiveOneNoteContext(effectiveWsId || originWorkspaceId);
          // Safety-net fallback if user explicitly asked to save/add/append/create/update notes and AI omitted tags
          if (
            extractedSpecs.length === 0 &&
            !workingReply.trim().startsWith('⚠️')
          ) {
            const sanitizedFallback = sanitizeNoteMarkdown(workingReply);
            const minFallbackLen = isAnnoteAction ? 0 : 24;
            if (
              sanitizedFallback.length > minFallbackLen ||
              (!isAnnoteAction &&
                (mediaResult.attachments.some((a) => a.isImage) ||
                  (promptMentionsVisualOrSource &&
                    (modelAttachments.some((a) => a.isImage) ||
                      allActiveWorkspaceSources.some((s) => Boolean(s.dataUrl))))))
            ) {
              const target = inferTargetFromUserPrompt(userText, latestNotebooks, activeCtx, {
                scope: oneNoteScope,
              });
              extractedSpecs = [
                {
                  title:
                    target.pageTitle ||
                    inferNoteTitleFromMarkdownOrPrompt(sanitizedFallback, userText),
                  notebookName: target.notebookName,
                  sectionName: target.sectionName,
                  targetNotebookId: target.targetNotebookId,
                  targetSectionId: target.targetSectionId,
                  targetPageId: target.targetPageId,
                  markdown: sanitizedFallback,
                  includeSourceBanner: false,
                  mode: target.mode,
                },
              ];
            }
          }

          if (extractedSpecs.length > 0) {
            const resolvedSpecs = await resolveOneNoteVisualDirectives(extractedSpecs, {
              referenceAttachments: effectiveAttachments,
              generatedAttachments: mediaResult.attachments,
              workspaceSources: allActiveWorkspaceSources,
              userPrompt: userText,
            });
            if (ac.signal.aborted) return;

            const { updatedNotebooks, savedPages } = createOneNotePagesFromSpecs(
              latestNotebooks,
              resolvedSpecs,
              {
                workspaceId: effectiveWsId || originWorkspaceId,
                activeContext: activeCtx,
                userPrompt: userText,
                scope: oneNoteScope,
              }
            );
            if (savedPages.length > 0) {
              onUpdateOneNoteNotebooks(updatedNotebooks);
              focusOneNotePage(effectiveWsId || originWorkspaceId, savedPages[0]);
              savedOneNotePages = savedPages;
            }

            workingReply = workingReply.trim();
            if (!workingReply && savedPages.length > 0) {
              const first = savedPages[0];
              const verb =
                first.action === 'updated'
                  ? 'updated'
                  : first.action === 'appended'
                  ? 'appended to'
                  : 'created';
              workingReply =
                savedPages.length === 1
                  ? `I've ${verb} **${first.pageTitle}** (${first.blockCount} blocks) in **${first.sectionName}**.`
                  : `I've updated **${savedPages.length} pages** in **Aether-Note**.`;
            }
          }
        } else if (extractedSpecs.length > 0) {
          pendingOneNoteSpecs = extractedSpecs;
          workingReply = workingReply.trim() || extractedSpecs[0].markdown;
        } else if (
          moduleSynthesis.isModuleSynthesis &&
          !workingReply.trim().startsWith('⚠️') &&
          workingReply.trim().length > 160
        ) {
          const proposedSpecs = buildSectionAndPagesFromMarkdownSynthesis({
            markdown: workingReply,
            docTitle:
              allActiveWorkspaceSources[0]?.title ||
              effectiveAttachments[0]?.name ||
              deriveImmediateChatTitle(userText, currentAttachments),
            notebooks: readLatestNotebooks(),
            workspaceId: effectiveWsId || originWorkspaceId,
            sourceHint: allActiveWorkspaceSources.map((s) => s.title).slice(0, 6).join(', '),
          });
          if (proposedSpecs.length > 0) {
            pendingOneNoteSpecs = proposedSpecs;
          }
        }
      }

      if (!workingReply.trim() && actionProposals.length > 0) {
        const allAutoApplied = actionProposals.every((p) => p.autoApplied && p.status === 'applied');
        if (allAutoApplied) {
          workingReply =
            actionProposals.length === 1
              ? `Auto-confirmed and applied **${actionProposals[0].title}**.`
              : `Auto-confirmed and applied **${actionProposals.length} changes**.`;
        } else {
          const isNavOnly = actionProposals.every(
            (p) =>
              p.type === 'navigate_app' ||
              p.type === 'open_workspace' ||
              p.type === 'switch_studio_surface'
          );
          workingReply =
            actionProposals.length === 1
              ? `Review the proposed change below and click **${
                  isNavOnly ? 'Open Now' : 'Confirm & Apply'
                }** when ready.`
              : `Review the **${actionProposals.length} proposed changes** below and confirm the ones you'd like to apply.`;
        }
      }

      const botMsg: Message = {
        id: `b-${Date.now()}`,
        role: 'assistant',
        text: workingReply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        attachments: mediaResult.attachments.length > 0 ? mediaResult.attachments : undefined,
        savedOneNotePages,
        pendingOneNoteSpecs,
        actionProposals: actionProposals.length > 0 ? actionProposals : undefined,
      };

      setMessages((prev) => [...prev, botMsg], originWorkspaceId);
    } catch (err: unknown) {
      if (ac.signal.aborted) return;
      const errMsg = err instanceof Error ? err.message : 'Chat error';
      setMessages(
        (prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: `⚠️ **API Note**: ${errMsg}. Verify that GEMINI_API_KEY is available in .env or Settings.`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ],
        originWorkspaceId
      );
    } finally {
      if (abortControllersByWsRef.current[originWsKey] === ac) {
        delete abortControllersByWsRef.current[originWsKey];
      }
      setLoadingByWorkspace((prev) => ({ ...prev, [originWsKey]: false }));
    }
  };
  const handleSendRef = useRef<typeof handleSend | null>(null);
  handleSendRef.current = handleSend;

  const hasOneNoteUpdater = Boolean(onUpdateOneNoteNotebooks);
  const renderedEclipseMessages = useMemo(
    () =>
      messages.map((m) => {
        const canManualSave =
          hasOneNoteUpdater &&
          m.role === 'assistant' &&
          m.id !== 'm-0' &&
          !m.text.startsWith('⚠️') &&
          !m.text.startsWith('⏹️') &&
          m.text.trim().length > 16;

        return (
          <EclipseMessageItem
            key={`${activeWsKey}:${m.id}`}
            message={m}
            eclipseName={eclipseName}
            darkMode={darkMode}
            activePalette={activePalette}
            canManualSave={canManualSave}
            isSavedManually={Boolean(savedManualIds[m.id])}
            isCopied={copiedId === m.id}
            hasOneNoteUpdater={hasOneNoteUpdater}
            workspaceSources={workspaceSources}
            onOpenTaggedSource={handleOpenTaggedSource}
            onViewAttachment={handleViewAttachment}
            onOpenSavedNote={handleOpenSavedNote}
            onApprovePendingNotes={handleApprovePendingNotes}
            onDismissPendingNotes={handleDismissPendingNotes}
            onApproveActionProposal={handleApproveActionProposal}
            onApproveAllActionProposals={handleApproveAllActionProposals}
            onDismissActionProposal={handleDismissActionProposal}
            onManualSaveToOneNote={handleManualSaveToOneNote}
            onReplyToMessage={handleReplyToMessage}
            onCopyMessage={handleCopyMessage}
            onDeleteMessage={handleDeleteMessage}
          />
        );
      }),
    [
      messages,
      hasOneNoteUpdater,
      activeWsKey,
      eclipseName,
      darkMode,
      activePalette,
      savedManualIds,
      copiedId,
      workspaceSources,
      handleOpenTaggedSource,
      handleViewAttachment,
      handleOpenSavedNote,
      handleApprovePendingNotes,
      handleDismissPendingNotes,
      handleApproveActionProposal,
      handleApproveAllActionProposals,
      handleDismissActionProposal,
      handleManualSaveToOneNote,
      handleReplyToMessage,
      handleCopyMessage,
      handleDeleteMessage,
    ]
  );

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

  const activeReminderBadgeCount = dueReminders.length + scheduledReminders.length;

  const activeRunningTimers = useMemo(
    () => clockState.timers.filter((t) => t.status === 'running'),
    [clockState.timers]
  );
  const completedTimers = useMemo(
    () => clockState.timers.filter((t) => t.status === 'completed'),
    [clockState.timers]
  );
  const triggeredAlarms = useMemo(
    () => clockState.alarms.filter((a) => a.status === 'triggered'),
    [clockState.alarms]
  );
  const enabledAlarms = useMemo(
    () => clockState.alarms.filter((a) => a.enabled && a.status === 'scheduled'),
    [clockState.alarms]
  );
  const isStopwatchRunning = clockState.stopwatch.status === 'running';
  const isStopwatchPausedWithTime =
    clockState.stopwatch.status === 'paused' && clockState.stopwatch.accumulatedMs > 0;
  const stopwatchRunToken = isStopwatchRunning
    ? `clock-sw-run:${clockState.stopwatch.startedAt || 0}`
    : '';
  const stopwatchPausedToken = isStopwatchPausedWithTime
    ? `clock-sw-pause:${clockState.stopwatch.accumulatedMs}:${clockState.stopwatch.laps.length}`
    : '';

  const hasAnyClockActivity =
    activeRunningTimers.length > 0 ||
    completedTimers.length > 0 ||
    triggeredAlarms.length > 0 ||
    enabledAlarms.length > 0 ||
    isStopwatchRunning ||
    isStopwatchPausedWithTime;

  // Live lightweight tick ONLY when minimized and an active timer, stopwatch preview, alarm, or reminder is running
  useEffect(() => {
    if (isOpen || effectiveIsTucked) return;
    if (
      dueReminders.length === 0 &&
      scheduledReminders.length === 0 &&
      !hasAnyClockActivity &&
      !activeMilestoneAlert
    ) {
      return;
    }
    setMinimizedClockTick(Date.now());
    const fastStopwatchPreview =
      isStopwatchRunning &&
      Boolean(stopwatchRunToken) &&
      (isGlimpsePeekForced || !dismissedGlimpseTokens[stopwatchRunToken]);
    const id = window.setInterval(() => {
      setMinimizedClockTick(Date.now());
    }, fastStopwatchPreview ? 50 : 1000);
    return () => window.clearInterval(id);
  }, [
    isOpen,
    effectiveIsTucked,
    dueReminders.length,
    scheduledReminders.length,
    hasAnyClockActivity,
    activeMilestoneAlert,
    isStopwatchRunning,
    stopwatchRunToken,
    isGlimpsePeekForced,
    dismissedGlimpseTokens,
  ]);

  const latestGeneratedMsg = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (
        m.id !== 'm-0' &&
        m.role === 'assistant' &&
        !m.text.startsWith('⚠️') &&
        !m.text.startsWith('⏹️') &&
        (m.text.trim().length > 0 || (m.actionProposals && m.actionProposals.length > 0))
      ) {
        return m;
      }
    }
    return null;
  }, [messages]);

  const latestUserMsg = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role === 'user' && m.text.trim().length > 0) return m;
    }
    return null;
  }, [messages]);

  const primaryDueReminder = dueReminders[0] || null;
  const nextScheduledReminder = scheduledReminders[0] || null;

  const primaryTriggeredAlarm = triggeredAlarms[0] || null;
  const primaryCompletedTimer = completedTimers[0] || null;
  const primaryRunningTimer = useMemo(() => {
    if (activeRunningTimers.length === 0) return null;
    return [...activeRunningTimers].sort((a, b) => {
      const remA = getTimerRemainingMs(a, minimizedClockTick);
      const remB = getTimerRemainingMs(b, minimizedClockTick);
      const pinA = isSmallTimerDuration(a.totalMs) || remA <= FINAL_STRETCH_THRESHOLD_MS ? 0 : 1;
      const pinB = isSmallTimerDuration(b.totalMs) || remB <= FINAL_STRETCH_THRESHOLD_MS ? 0 : 1;
      if (pinA !== pinB) return pinA - pinB;
      return remA - remB;
    })[0];
  }, [activeRunningTimers, minimizedClockTick]);

  const activeCheckpointAlert =
    activeMilestoneAlert &&
    activeMilestoneAlert.kind === 'checkpoint' &&
    activeRunningTimers.some((t) => t.id === activeMilestoneAlert.timerId)
      ? activeMilestoneAlert
      : null;

  const primaryRunningRemainingMs = primaryRunningTimer
    ? getTimerRemainingMs(primaryRunningTimer, minimizedClockTick)
    : 0;
  const primaryRunningIsSmallOrFinal = Boolean(
    primaryRunningTimer &&
      (isSmallTimerDuration(primaryRunningTimer.totalMs) ||
        primaryRunningRemainingMs <= FINAL_STRETCH_THRESHOLD_MS)
  );

  const baselineMsgIdByWsRef = useRef<Record<string, string | null>>({});
  if (!(activeWsKey in baselineMsgIdByWsRef.current)) {
    baselineMsgIdByWsRef.current[activeWsKey] = latestGeneratedMsg?.id || null;
  }
  const hasNewSessionReply = Boolean(
    latestGeneratedMsg && baselineMsgIdByWsRef.current[activeWsKey] !== latestGeneratedMsg.id
  );

  type MinimizedClockPopupSpec = {
    token: string;
    kind: 'alarm' | 'completed-timer' | 'checkpoint' | 'timer' | 'stopwatch';
    stayPinned: boolean;
    label: string;
    remainingMs: number;
    totalMs: number;
    checkpointNote?: string;
    timer?: EclipseClockTimer;
    alarm?: EclipseClockAlarm;
    alarmTime12h?: { digits: string; meridiem: string };
    stopwatchMs?: number;
    isStopwatchPaused?: boolean;
  };

  const activeMinimizedClockPopup: MinimizedClockPopupSpec | null = useMemo(() => {
    if (primaryTriggeredAlarm) {
      const h12 = primaryTriggeredAlarm.hour % 12 || 12;
      const alarmTime12h = {
        digits: `${String(h12).padStart(2, '0')}:${String(primaryTriggeredAlarm.minute).padStart(2, '0')}`,
        meridiem: primaryTriggeredAlarm.hour >= 12 ? 'PM' : 'AM',
      };
      return {
        token: `clock-alarm:${primaryTriggeredAlarm.id}@${primaryTriggeredAlarm.triggeredAt || 0}`,
        kind: 'alarm',
        stayPinned: true,
        label: primaryTriggeredAlarm.label,
        remainingMs: 0,
        totalMs: 60_000,
        alarm: primaryTriggeredAlarm,
        alarmTime12h,
      };
    }
    if (primaryCompletedTimer) {
      return {
        token: `clock-done:${primaryCompletedTimer.id}@${primaryCompletedTimer.completedAt || 0}`,
        kind: 'completed-timer',
        stayPinned: true,
        label: primaryCompletedTimer.label,
        remainingMs: 0,
        totalMs: primaryCompletedTimer.totalMs,
        timer: primaryCompletedTimer,
      };
    }
    if (activeCheckpointAlert) {
      return {
        token: `clock-chk:${activeCheckpointAlert.id}`,
        kind: 'checkpoint',
        stayPinned: false,
        label: activeCheckpointAlert.label,
        remainingMs: activeCheckpointAlert.remainingMs,
        totalMs: activeCheckpointAlert.totalMs,
        checkpointNote: activeCheckpointAlert.message,
        timer: activeRunningTimers.find((t) => t.id === activeCheckpointAlert.timerId) || primaryRunningTimer || undefined,
      };
    }
    if (primaryRunningTimer && primaryRunningIsSmallOrFinal) {
      return {
        token: `clock-pin:${primaryRunningTimer.id}`,
        kind: 'timer',
        stayPinned: true,
        label: primaryRunningTimer.label,
        remainingMs: primaryRunningRemainingMs,
        totalMs: primaryRunningTimer.totalMs,
        timer: primaryRunningTimer,
      };
    }
    // Paused stopwatch pops back and stays pinned until resumed, reset, or dismissed
    if (
      isStopwatchPausedWithTime &&
      stopwatchPausedToken &&
      (isGlimpsePeekForced || !dismissedGlimpseTokens[stopwatchPausedToken])
    ) {
      return {
        token: stopwatchPausedToken,
        kind: 'stopwatch',
        stayPinned: true,
        label: 'Stopwatch',
        remainingMs: 0,
        totalMs: 60_000,
        stopwatchMs: clockState.stopwatch.accumulatedMs,
        isStopwatchPaused: true,
      };
    }
    // Running stopwatch shows minimal clock dial for 3s then disappears until paused
    if (
      isStopwatchRunning &&
      stopwatchRunToken &&
      (isGlimpsePeekForced || !dismissedGlimpseTokens[stopwatchRunToken])
    ) {
      return {
        token: stopwatchRunToken,
        kind: 'stopwatch',
        stayPinned: false,
        label: 'Stopwatch',
        remainingMs: 0,
        totalMs: 60_000,
        stopwatchMs: getStopwatchElapsedMs(clockState.stopwatch, minimizedClockTick),
        isStopwatchPaused: false,
      };
    }
    if (primaryRunningTimer && !primaryRunningIsSmallOrFinal) {
      const longToken = `clock-long:${primaryRunningTimer.id}`;
      // Allow new chat replies / due reminders to surface if the initial 3s long-timer preview already elapsed
      if (isGlimpsePeekForced || !dismissedGlimpseTokens[longToken]) {
        return {
          token: longToken,
          kind: 'timer',
          stayPinned: false,
          label: primaryRunningTimer.label,
          remainingMs: primaryRunningRemainingMs,
          totalMs: primaryRunningTimer.totalMs,
          timer: primaryRunningTimer,
        };
      }
    }
    return null;
  }, [
    primaryTriggeredAlarm,
    primaryCompletedTimer,
    activeCheckpointAlert,
    activeRunningTimers,
    primaryRunningTimer,
    primaryRunningIsSmallOrFinal,
    primaryRunningRemainingMs,
    isStopwatchPausedWithTime,
    stopwatchPausedToken,
    isStopwatchRunning,
    stopwatchRunToken,
    clockState.stopwatch,
    minimizedClockTick,
    isGlimpsePeekForced,
    dismissedGlimpseTokens,
  ]);

  const glimpseSnippetText = useMemo(() => {
    if (activeMinimizedClockPopup) {
      if (activeMinimizedClockPopup.kind === 'stopwatch') {
        return `${activeMinimizedClockPopup.label} · ${
          activeMinimizedClockPopup.isStopwatchPaused ? 'Paused' : 'Running'
        }`;
      }
      return (
        activeMinimizedClockPopup.checkpointNote ||
        `${activeMinimizedClockPopup.label} · ${formatClockTimerDigits(
          activeMinimizedClockPopup.remainingMs
        )}`
      );
    }
    if (primaryDueReminder) {
      return (
        primaryDueReminder.notes ||
        `Scheduled for ${formatReminderClockTime(primaryDueReminder.triggerAt, minimizedClockTick)}`
      );
    }
    if (isLoading) {
      const queryText = latestUserMsg?.text ? stripMarkdownForGlimpse(latestUserMsg.text, 76) : '';
      return queryText
        ? `${enableWebSearch ? 'Searching & thinking' : 'Thinking'} · "${queryText}"`
        : enableWebSearch
        ? `${eclipseName} is searching & thinking...`
        : `${eclipseName} is thinking...`;
    }
    if (latestGeneratedMsg) {
      const rawBody =
        latestGeneratedMsg.text.trim() ||
        latestGeneratedMsg.actionProposals?.[0]?.summary ||
        latestGeneratedMsg.actionProposals?.[0]?.title ||
        '';
      return stripMarkdownForGlimpse(rawBody, 128);
    }
    if (nextScheduledReminder) {
      return `${nextScheduledReminder.title} · ${formatReminderCountdown(
        nextScheduledReminder.triggerAt,
        minimizedClockTick
      )}`;
    }
    if (primaryRunningTimer) {
      return `${primaryRunningTimer.label} · ${formatClockTimerDigits(
        primaryRunningRemainingMs
      )} remaining`;
    }
    return '';
  }, [
    activeMinimizedClockPopup,
    primaryDueReminder,
    isLoading,
    latestUserMsg,
    latestGeneratedMsg,
    nextScheduledReminder,
    primaryRunningTimer,
    primaryRunningRemainingMs,
    enableWebSearch,
    eclipseName,
    minimizedClockTick,
  ]);

  const currentGlimpseToken = useMemo(() => {
    if (activeMinimizedClockPopup) {
      return activeMinimizedClockPopup.token;
    }
    if (primaryDueReminder) {
      return `due:${dueReminders.map((r) => `${r.id}@${r.triggeredAt || r.triggerAt}`).join('|')}`;
    }
    if (isLoading) {
      return `loading:${activeWsKey}:${messages.length}`;
    }
    if (hasNewSessionReply && latestGeneratedMsg) {
      return `msg:${activeWsKey}:${latestGeneratedMsg.id}`;
    }
    if (primaryRunningTimer) {
      return `clock-long:${primaryRunningTimer.id}`;
    }
    if (nextScheduledReminder) {
      return `sched:${nextScheduledReminder.id}:${nextScheduledReminder.triggerAt}`;
    }
    if (latestGeneratedMsg) {
      return `msg:${activeWsKey}:${latestGeneratedMsg.id}`;
    }
    return '';
  }, [
    activeMinimizedClockPopup,
    primaryDueReminder,
    dueReminders,
    isLoading,
    activeWsKey,
    messages.length,
    hasNewSessionReply,
    latestGeneratedMsg,
    primaryRunningTimer,
    nextScheduledReminder,
  ]);

  const shouldStayPinnedPopup = Boolean(activeMinimizedClockPopup?.stayPinned);
  const hasAvailableGlimpse = Boolean(glimpseSnippetText && currentGlimpseToken);
  const showMinimizedGlimpse =
    hasAvailableGlimpse &&
    (isLoading ||
      isGlimpsePeekForced ||
      ((Boolean(activeMinimizedClockPopup) || Boolean(primaryDueReminder) || hasNewSessionReply) &&
        !dismissedGlimpseTokens[currentGlimpseToken]));

  // Auto-collapse transient minimized popups after 3s (while keeping small/final-stretch timers, paused stopwatch, completed timers & ringing alarms pinned)
  useEffect(() => {
    if (isOpen) {
      setIsGlimpseHovered(false);
      setIsGlimpsePeekForced(false);
      if (
        currentGlimpseToken &&
        !shouldStayPinnedPopup &&
        !currentGlimpseToken.startsWith('clock-sw-run:') &&
        !currentGlimpseToken.startsWith('clock-long:')
      ) {
        setDismissedGlimpseTokens((prev) =>
          prev[currentGlimpseToken] ? prev : { ...prev, [currentGlimpseToken]: true }
        );
      }
      return;
    }
    if (
      effectiveIsTucked ||
      !showMinimizedGlimpse ||
      isLoading ||
      isGlimpseHovered ||
      !currentGlimpseToken ||
      shouldStayPinnedPopup
    ) {
      return;
    }
    const timerId = window.setTimeout(() => {
      setIsGlimpsePeekForced(false);
      setDismissedGlimpseTokens((prev) =>
        prev[currentGlimpseToken] ? prev : { ...prev, [currentGlimpseToken]: true }
      );
      if (activeMinimizedClockPopup?.kind === 'checkpoint') {
        setActiveMilestoneAlert((prev) =>
          prev && `clock-chk:${prev.id}` === currentGlimpseToken ? null : prev
        );
      }
    }, 3000);
    return () => window.clearTimeout(timerId);
  }, [
    isOpen,
    effectiveIsTucked,
    showMinimizedGlimpse,
    isLoading,
    isGlimpseHovered,
    currentGlimpseToken,
    shouldStayPinnedPopup,
    activeMinimizedClockPopup,
  ]);

  const minimizedSurfaceSpring = lowEndMode
    ? { duration: 0.16, ease: [0.22, 1, 0.36, 1] as const }
    : ({ type: 'spring', stiffness: 460, damping: 34, mass: 0.6 } as const);

  // Hold outer container width/stack steady until popup retract exit animation completes (prevents layout stretch warp)
  const [isGlimpseRetracting, setIsGlimpseRetracting] = useState(false);
  const prevGlimpseVisibleRef = useRef(showMinimizedGlimpse);
  const lastGlimpseWidthModeRef = useRef<'clock' | 'text'>(
    activeMinimizedClockPopup ? 'clock' : 'text'
  );
  if (showMinimizedGlimpse) {
    lastGlimpseWidthModeRef.current = activeMinimizedClockPopup ? 'clock' : 'text';
  }
  useLayoutEffect(() => {
    if (isOpen || effectiveIsTucked) {
      prevGlimpseVisibleRef.current = false;
      setIsGlimpseRetracting(false);
      return;
    }
    if (prevGlimpseVisibleRef.current && !showMinimizedGlimpse) {
      setIsGlimpseRetracting(true);
      const safetyId = window.setTimeout(() => setIsGlimpseRetracting(false), 320);
      prevGlimpseVisibleRef.current = false;
      return () => window.clearTimeout(safetyId);
    }
    if (showMinimizedGlimpse) {
      setIsGlimpseRetracting(false);
    }
    prevGlimpseVisibleRef.current = showMinimizedGlimpse;
  }, [showMinimizedGlimpse, isOpen, effectiveIsTucked]);

  const isGlimpseShellExpanded = showMinimizedGlimpse || isGlimpseRetracting;
  const effectiveGlimpseIsClock = showMinimizedGlimpse
    ? Boolean(activeMinimizedClockPopup)
    : lastGlimpseWidthModeRef.current === 'clock';
  const showQuickActionBar = Boolean(
    showMinimizedGlimpse && (activeMinimizedClockPopup || primaryDueReminder)
  );

  const glimpseOuterVariants = {
    collapsed: {
      height: 0,
      opacity: 0,
      transition: {
        height: { duration: lowEndMode ? 0.16 : 0.22, ease: [0.32, 0, 0.24, 1] as const },
        opacity: { duration: lowEndMode ? 0.12 : 0.16, ease: [0.32, 0, 0.24, 1] as const },
      },
    },
    open: {
      height: 'auto',
      opacity: 1,
      transition: {
        height: minimizedSurfaceSpring,
        opacity: { duration: 0.18, ease: [0.22, 1, 0.36, 1] as const },
      },
    },
  };

  const glimpseContentVariants = {
    collapsed: {
      opacity: 0,
      y: isDesktop ? 6 : -6,
      scale: 0.97,
      transition: { duration: lowEndMode ? 0.12 : 0.16, ease: [0.32, 0, 0.24, 1] as const },
    },
    open: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: { duration: lowEndMode ? 0.14 : 0.2, ease: [0.22, 1, 0.36, 1] as const },
    },
  };

  const widget = (
    <motion.aside
      aria-label={`Floating ${eclipseName} Assistant`}
      aria-hidden={hidden}
      initial={false}
      animate={
        hidden
          ? { opacity: 0, y: 12, scale: 0.96 }
          : { opacity: 1, y: 0, scale: 1 }
      }
      transition={
        hidden
          ? { duration: blurTimings.eclipseOutSec, ease: [0.32, 0, 0.24, 1] }
          : { duration: blurTimings.eclipseInSec, ease: [0.22, 1, 0.36, 1] }
      }
      style={{
        pointerEvents: 'none',
        willChange: hidden ? 'opacity, transform' : 'auto',
      }}
      className={`fixed ${
        effectiveIsTucked && !isOpen && !isDesktop
          ? 'top-[calc(0.85rem+env(safe-area-inset-top,0px))] right-0'
          : isDesktop && isOneNoteVisible
          ? 'top-[calc(0.75rem+env(safe-area-inset-top,0px))] right-3 md:top-auto md:bottom-[14px] md:right-[14px]'
          : `top-[calc(0.75rem+env(safe-area-inset-top,0px))] md:top-auto md:bottom-6 md:right-6 ${
              isOpen || settingsHiddenOnMobile ? 'right-3' : 'right-[4.25rem]'
            }`
      } ${isOpen ? 'z-[210] md:z-[60]' : 'z-[60]'} ${
        settingsHiddenOnMobile && !isOpen ? 'hidden md:flex' : 'flex'
      } flex-col items-end ${hidden ? 'select-none' : ''}`}
    >
      {/* SVG Chromatic Aberration & Liquid Glass Displacement Shader Filter Definition */}
      <LiquidGlassSvgFilter />

      <AnimatePresence mode="wait" initial={false}>
        {/* Tucked Edge Reveal Tab (desktop only; Eclipse cannot be hidden on mobile) */}
        {!isOpen && effectiveIsTucked ? (
          <motion.button
            ref={bindTuckedTabRef}
            key="gemini-tucked-tab"
            type="button"
            initial={{ x: 16, opacity: 0, scale: 0.92 }}
            animate={{
              x: 0,
              opacity: 1,
              scale: 1,
              transition: { duration: lowEndMode ? 0.14 : 0.2, ease: [0.22, 1, 0.36, 1] },
            }}
            exit={{
              x: 16,
              opacity: 0,
              scale: 0.92,
              pointerEvents: 'none',
              transition: { duration: 0.11, ease: [0.32, 0, 0.24, 1] },
            }}
            onAnimationStart={() => beginMotionSurfaceAnim(tuckedTabRef.current, 230)}
            onAnimationComplete={() => endMotionSurfaceAnim(tuckedTabRef.current)}
            onClick={() => toggleTucked(false)}
            style={{
              borderColor: `${activePalette.primary}55`,
              boxShadow: `0 6px 24px ${activePalette.primary}22`,
              pointerEvents: hidden ? 'none' : 'auto',
            }}
            className={`${
              isOneNoteVisible ? 'md:-mr-[14px]' : 'md:-mr-6'
            } eclipse-motion-surface liquid-glass no-lift border border-r-0 rounded-l-2xl rounded-r-none pl-2 pr-1.5 py-2.5 md:pl-2.5 md:pr-2 md:py-3 shadow-xl hover:pl-3.5 hover:pr-2.5 active:scale-95 transition-[padding,color,background-color,border-color] duration-200 flex items-center gap-1 cursor-pointer group ${
              darkMode ? 'text-slate-200 hover:text-white' : 'text-slate-700 hover:text-slate-950'
            }`}
            title={wasOpenBeforeTuck ? `Reopen ${eclipseName} Assistant` : `Show ${eclipseName} Assistant`}
            aria-label={wasOpenBeforeTuck ? `Reopen ${eclipseName} Assistant` : `Show ${eclipseName} Assistant`}
          >
            <ChevronLeft
              className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-0.5"
              style={{ color: activePalette.primary }}
            />
          </motion.button>
        ) : !isOpen ? (
          /* Floating Minimized Container: smooth GPU entrance & exit with full frosted glass textures */
          <motion.div
            ref={bindTriggerBtnRef}
            key="gemini-trigger-btn"
            initial={{ scale: 0.9, opacity: 0, y: isDesktop ? 8 : -8 }}
            animate={{
              scale: 1,
              opacity: 1,
              x: 0,
              y: 0,
              transition: minimizedSurfaceSpring,
            }}
            exit={{
              scale: 0.93,
              opacity: 0,
              y: isDesktop ? 4 : -4,
              pointerEvents: 'none',
              transition: { duration: 0.095, ease: [0.32, 0, 0.24, 1] },
            }}
            onAnimationStart={() => beginMotionSurfaceAnim(triggerBtnRef.current, 250)}
            onAnimationComplete={() => endMotionSurfaceAnim(triggerBtnRef.current)}
            style={{
              borderColor:
                activeMinimizedClockPopup || primaryDueReminder
                  ? `${activePalette.primary}aa`
                  : `${activePalette.primary}60`,
              boxShadow:
                activeMinimizedClockPopup || primaryDueReminder
                  ? `0 12px 36px ${activePalette.primary}3d`
                  : `0 8px 32px ${activePalette.primary}25`,
              pointerEvents: hidden ? 'none' : 'auto',
            }}
            data-over-onenote={isOneNoteVisible ? 'true' : undefined}
            onMouseEnter={() => {
              if (showMinimizedGlimpse) setIsGlimpseHovered(true);
            }}
            onMouseLeave={() => setIsGlimpseHovered(false)}
            className={`eclipse-motion-surface acrylic-glass-panel-minimized liquid-glass liquid-glass-tile no-lift floating-gemini-tile border group relative overflow-hidden rounded-2xl origin-top-right md:origin-bottom-right ${
              isGlimpseShellExpanded
                ? effectiveGlimpseIsClock
                  ? 'flex flex-col w-[min(276px,calc(100vw-5.25rem))] md:w-[276px]'
                  : 'flex flex-col w-[min(324px,calc(100vw-5.25rem))] md:w-[324px]'
                : 'inline-flex items-stretch'
            } ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}
          >
            {/* Liquid Glass Chromatic Filter Layer */}
            <div className="liquidglass pointer-events-none z-0" aria-hidden="true" />

            {/* Primary Trigger Button (div:nth-of-type(1) > button:nth-of-type(1) — preserves exact Focus selector) */}
            <button
              type="button"
              onClick={() => {
                if (activeMinimizedClockPopup) {
                  setClockInitialSubView(
                    activeMinimizedClockPopup.kind === 'alarm'
                      ? 'alarm'
                      : activeMinimizedClockPopup.kind === 'stopwatch'
                      ? 'stopwatch'
                      : 'timer'
                  );
                  setClockSubViewNonce((n) => n + 1);
                  setIsClockViewOpen(true);
                } else if (primaryDueReminder) {
                  setClockInitialSubView('reminders');
                  setClockSubViewNonce((n) => n + 1);
                  setIsClockViewOpen(true);
                }
                setIsOpen(true);
              }}
              className={`relative z-10 text-left cursor-pointer hover:brightness-110 active:scale-[0.99] transition ${
                isGlimpseShellExpanded
                  ? 'w-full flex flex-col-reverse md:flex-col'
                  : 'flex items-center gap-2.5 w-11 h-11 justify-center md:w-auto md:h-auto md:pl-3.5 md:pr-2.5 md:py-3 md:justify-start'
              }`}
              title={`Open ${eclipseName}`}
              aria-label={`Open ${eclipseName} Assistant`}
            >
              {/* Inline Expandable Glimpse Popup Body (content & wrapper retract cleanly together) */}
              <AnimatePresence
                initial={false}
                onExitComplete={() => {
                  setIsGlimpseRetracting(false);
                }}
              >
                {showMinimizedGlimpse && (
                  <motion.div
                    key={`eclipse-glimpse:${currentGlimpseToken}`}
                    variants={glimpseOuterVariants}
                    initial="collapsed"
                    animate="open"
                    exit="collapsed"
                    className={`w-full overflow-hidden ${
                      isDesktop
                        ? darkMode
                          ? 'border-b border-white/10'
                          : 'border-b border-slate-200/75'
                        : darkMode
                        ? 'border-t border-white/10'
                        : 'border-t border-slate-200/75'
                    }`}
                  >
                    <motion.div variants={glimpseContentVariants}>
                      {activeMinimizedClockPopup ? (
                        <EclipseCircularClockPopup
                          activePalette={activePalette}
                          darkMode={darkMode}
                          label={activeMinimizedClockPopup.label}
                          remainingMs={activeMinimizedClockPopup.remainingMs}
                          totalMs={activeMinimizedClockPopup.totalMs}
                          nowMs={minimizedClockTick}
                          checkpointNote={activeMinimizedClockPopup.checkpointNote}
                          isCompleted={activeMinimizedClockPopup.kind === 'completed-timer'}
                          isAlarm={activeMinimizedClockPopup.kind === 'alarm'}
                          alarmTime12h={activeMinimizedClockPopup.alarmTime12h}
                          isStopwatch={activeMinimizedClockPopup.kind === 'stopwatch'}
                          stopwatchMs={activeMinimizedClockPopup.stopwatchMs}
                          isStopwatchPaused={activeMinimizedClockPopup.isStopwatchPaused}
                          compact={!isDesktop}
                        />
                      ) : (
                        <div className="px-3.5 pt-2.5 pb-2 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                            <span
                              className="font-bold uppercase tracking-wider flex items-center gap-1 truncate"
                              style={{ color: activePalette.primary }}
                            >
                              {primaryDueReminder ? (
                                <>
                                  <BellRing className="w-3 h-3 shrink-0" />
                                  <span>Reminder Due</span>
                                </>
                              ) : isLoading ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                                  <span>Generating</span>
                                </>
                              ) : (
                                <span>Latest Reply</span>
                              )}
                            </span>
                            <span
                              className={`tabular-nums shrink-0 ${
                                darkMode ? 'text-slate-400' : 'text-slate-500'
                              }`}
                            >
                              {primaryDueReminder
                                ? formatReminderCountdown(primaryDueReminder.triggerAt, minimizedClockTick)
                                : latestGeneratedMsg?.timestamp || 'Just now'}
                            </span>
                          </div>

                          {primaryDueReminder ? (
                            <div className="space-y-0.5">
                              <p
                                className={`text-xs font-bold leading-snug line-clamp-2 ${
                                  darkMode ? 'text-white' : 'text-slate-900'
                                }`}
                              >
                                {primaryDueReminder.title}
                              </p>
                              <p
                                className={`text-[11px] leading-snug line-clamp-2 ${
                                  darkMode ? 'text-slate-300' : 'text-slate-600'
                                }`}
                              >
                                {glimpseSnippetText}
                              </p>
                            </div>
                          ) : (
                            <p
                              className={`text-[11.5px] leading-snug line-clamp-3 ${
                                darkMode ? 'text-slate-200' : 'text-slate-700'
                              }`}
                            >
                              {glimpseSnippetText}
                            </p>
                          )}
                        </div>
                      )}
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Launcher Identity Row (anchored smoothly inside the same button) */}
              <div
                className={
                  isGlimpseShellExpanded
                    ? 'w-full flex items-center gap-2.5 px-3 py-2.5 pr-10'
                    : 'flex items-center gap-2.5'
                }
              >
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center shadow-md relative shrink-0 border"
                  style={{
                    background: 'linear-gradient(145deg, #090b10, #151822)',
                    borderColor: `${activePalette.primary}55`,
                  }}
                >
                  <EclipseMoonIcon
                    size={Math.max(15, Math.min(23, Math.round(19 * sizeScale)))}
                    cycleId={eclipseCycle.id}
                    festivalTheme={festivalTheme}
                    dimmed={!isOnline}
                  />
                  {(activeReminderBadgeCount > 0 || hasAnyClockActivity) && (
                    <span
                      className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border border-slate-950"
                      style={{
                        backgroundColor: activePalette.primary,
                        boxShadow: `0 0 8px ${activePalette.primary}`,
                      }}
                    />
                  )}
                </div>

                <div
                  className={`text-left pr-1 min-w-0 ${
                    isGlimpseShellExpanded ? 'block' : 'hidden md:block'
                  }`}
                >
                  <p
                    className="text-xs font-bold transition leading-tight truncate"
                    style={{ color: activePalette.primary }}
                  >
                    {eclipseName}
                  </p>
                  {(primaryRunningTimer ||
                    primaryCompletedTimer ||
                    primaryTriggeredAlarm ||
                    !hasGeminiApiKey ||
                    !isOnline ||
                    enableThinking ||
                    dueReminders.length > 0 ||
                    scheduledReminders.length > 0) && (
                    <p
                      className={`text-[10px] font-mono tabular-nums truncate ${
                        darkMode ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      {primaryTriggeredAlarm
                        ? `Alarm · ${primaryTriggeredAlarm.label}`
                        : primaryCompletedTimer
                        ? `${primaryCompletedTimer.label} · Done`
                        : primaryRunningTimer
                        ? `${primaryRunningTimer.label} · ${formatClockTimerDigits(
                            primaryRunningRemainingMs
                          )}`
                        : !hasGeminiApiKey
                        ? 'AI Disabled · No Key'
                        : !isOnline
                        ? 'Offline'
                        : dueReminders.length > 0
                        ? `${dueReminders.length} reminder${dueReminders.length > 1 ? 's' : ''} due`
                        : scheduledReminders.length > 0
                        ? `Next ${formatReminderCountdown(
                            scheduledReminders[0].triggerAt,
                            minimizedClockTick
                          )}`
                        : 'High Thinking'}
                    </p>
                  )}
                </div>
              </div>
            </button>

            {/* Quick Action Bar for Active Clock Item OR Due Reminder (animates out cleanly with popup retraction) */}
            <AnimatePresence initial={false}>
              {showQuickActionBar && (
                <motion.div
                  key="eclipse-glimpse-quick-actions"
                  variants={glimpseOuterVariants}
                  initial="collapsed"
                  animate="open"
                  exit="collapsed"
                  className="relative z-10 overflow-hidden"
                >
                  <motion.div variants={glimpseContentVariants}>
                    {activeMinimizedClockPopup ? (
                      <div
                        className={`px-3 py-1.5 flex items-center gap-1.5 ${
                          darkMode
                            ? 'bg-white/[0.04] border-t border-white/10'
                            : 'bg-slate-900/[0.03] border-t border-slate-200/75'
                        }`}
                      >
                        {activeMinimizedClockPopup.alarm ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDismissClockAlarm(activeMinimizedClockPopup.alarm!.id);
                            }}
                            className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold text-slate-950 inline-flex items-center gap-1 cursor-pointer hover:opacity-90 transition"
                            style={{
                              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                            }}
                          >
                            <Check className="w-2.5 h-2.5" />
                            <span>Stop Alarm</span>
                          </button>
                        ) : activeMinimizedClockPopup.timer ? (
                          <>
                            {activeMinimizedClockPopup.timer.status !== 'completed' ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleClockTimerPause(activeMinimizedClockPopup.timer!.id);
                                }}
                                className="px-2 py-0.5 rounded-lg text-[10px] font-bold text-slate-950 inline-flex items-center gap-1 cursor-pointer hover:opacity-90 transition"
                                style={{
                                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                }}
                              >
                                {activeMinimizedClockPopup.timer.status === 'running' ? (
                                  <>
                                    <Pause className="w-2.5 h-2.5" />
                                    <span>Pause</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-2.5 h-2.5 fill-current" />
                                    <span>Resume</span>
                                  </>
                                )}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteClockTimer(activeMinimizedClockPopup.timer!.id);
                                }}
                                className="px-2 py-0.5 rounded-lg text-[10px] font-bold text-slate-950 inline-flex items-center gap-1 cursor-pointer hover:opacity-90 transition"
                                style={{
                                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                }}
                              >
                                <Check className="w-2.5 h-2.5" />
                                <span>Done</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleExtendClockTimer(activeMinimizedClockPopup.timer!.id, 60_000);
                              }}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-semibold border cursor-pointer transition ${
                                darkMode
                                  ? 'bg-white/[0.06] border-white/15 text-slate-200 hover:bg-white/12'
                                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              +1m
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (activeMinimizedClockPopup.timer!.status === 'completed') {
                                  handleDeleteClockTimer(activeMinimizedClockPopup.timer!.id);
                                } else {
                                  setIsGlimpsePeekForced(false);
                                  setDismissedGlimpseTokens((prev) => ({
                                    ...prev,
                                    [currentGlimpseToken]: true,
                                  }));
                                }
                              }}
                              className={`ml-auto px-2 py-0.5 rounded-lg text-[10px] font-medium cursor-pointer transition ${
                                darkMode
                                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                              }`}
                            >
                              Dismiss
                            </button>
                          </>
                        ) : activeMinimizedClockPopup.kind === 'stopwatch' ? (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStopwatchStartPause();
                              }}
                              className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold text-slate-950 inline-flex items-center gap-1 cursor-pointer hover:opacity-90 transition"
                              style={{
                                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                              }}
                            >
                              {activeMinimizedClockPopup.isStopwatchPaused ? (
                                <>
                                  <Play className="w-2.5 h-2.5 fill-current" />
                                  <span>Resume</span>
                                </>
                              ) : (
                                <>
                                  <Pause className="w-2.5 h-2.5" />
                                  <span>Pause</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStopwatchReset();
                              }}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-semibold border cursor-pointer transition ${
                                darkMode
                                  ? 'bg-white/[0.06] border-white/15 text-slate-200 hover:bg-white/12'
                                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              Reset
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setIsGlimpsePeekForced(false);
                                setDismissedGlimpseTokens((prev) => ({
                                  ...prev,
                                  [currentGlimpseToken]: true,
                                }));
                              }}
                              className={`ml-auto px-2 py-0.5 rounded-lg text-[10px] font-medium cursor-pointer transition ${
                                darkMode
                                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                              }`}
                            >
                              Dismiss
                            </button>
                          </>
                        ) : null}
                      </div>
                    ) : primaryDueReminder ? (
                      <div
                        className={`px-3 py-1.5 flex items-center gap-1.5 ${
                          darkMode
                            ? 'bg-white/[0.04] border-t border-white/10'
                            : 'bg-slate-900/[0.03] border-t border-slate-200/75'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateReminder?.(primaryDueReminder.id, { status: 'completed' });
                          }}
                          className="px-2 py-0.5 rounded-lg text-[10px] font-bold text-slate-950 inline-flex items-center gap-1 cursor-pointer hover:opacity-90 transition"
                          style={{
                            background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                          }}
                        >
                          <Check className="w-2.5 h-2.5" />
                          <span>Done</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateReminder?.(primaryDueReminder.id, { snoozeMinutes: 10 });
                          }}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border cursor-pointer transition ${
                            darkMode
                              ? 'bg-white/[0.06] border-white/15 text-slate-200 hover:bg-white/12'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          +10m
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateReminder?.(primaryDueReminder.id, { status: 'dismissed' });
                          }}
                          className={`ml-auto px-2 py-0.5 rounded-lg text-[10px] font-medium cursor-pointer transition ${
                            darkMode
                              ? 'text-slate-400 hover:text-white hover:bg-white/10'
                              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                          }`}
                        >
                          Dismiss
                        </button>
                      </div>
                    ) : null}
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Trailing Utility Control (Hide-to-Edge Arrow — desktop only; non-hidable on mobile) */}
            {isDesktop && (
              <div
                className={
                  isGlimpseShellExpanded
                    ? `absolute right-1.5 top-2.5 md:top-auto z-20 flex items-center gap-0.5 ${
                        showQuickActionBar ? 'md:bottom-[44px]' : 'md:bottom-2.5'
                      }`
                    : 'relative z-10 flex items-stretch'
                }
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleTucked(true);
                  }}
                  className={`flex items-center justify-center transition-colors cursor-pointer group/hide ${
                    showMinimizedGlimpse
                      ? `p-1.5 rounded-lg ${
                          darkMode
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-900/[0.06]'
                        }`
                      : `px-1.5 md:px-2 border-l ${
                          darkMode
                            ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                            : 'border-slate-300/70 text-slate-500 hover:text-slate-900 hover:bg-slate-900/5'
                        }`
                  }`}
                  title={`Hide ${eclipseName} Assistant`}
                  aria-label={`Hide ${eclipseName} Assistant`}
                >
                  <ChevronRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover/hide:translate-x-0.5" />
                </button>
              </div>
            )}
          </motion.div>
        ) : (
          /* Floating / Split-Docked Chat Window (silky GPU origin-anchored spring matching pre-clock feel) */
          <motion.div
            ref={bindPanelRef}
            key="gemini-chat-window"
            initial={
              isDesktop
                ? {
                    opacity: 0,
                    scale: 0.92,
                    x: isOpenInOneNote && !isDockedInOneNote ? -10 : 0,
                    y: (isOpenInOneNote && !isDockedInOneNote ? -10 : 0) + 12,
                  }
                : { scale: 0.92, opacity: 0, y: -10 }
            }
            animate={
              isDesktop
                ? {
                    opacity: 1,
                    scale: 1,
                    x: isOpenInOneNote && !isDockedInOneNote ? -10 : 0,
                    y: isOpenInOneNote && !isDockedInOneNote ? -10 : 0,
                    transition: lowEndMode
                      ? { duration: 0.16, ease: [0.22, 1, 0.36, 1] }
                      : {
                          opacity: { duration: 0.17, ease: [0.22, 1, 0.36, 1] },
                          scale: { type: 'spring', stiffness: 390, damping: 32, mass: 0.68, restDelta: 0.002, restSpeed: 0.02 },
                          x: { type: 'spring', stiffness: 390, damping: 32, mass: 0.68, restDelta: 0.5, restSpeed: 2 },
                          y: { type: 'spring', stiffness: 390, damping: 32, mass: 0.68, restDelta: 0.5, restSpeed: 2 },
                        },
                  }
                : {
                    scale: 1,
                    opacity: 1,
                    x: 0,
                    y: 0,
                    transition: lowEndMode
                      ? { duration: 0.16, ease: [0.22, 1, 0.36, 1] }
                      : {
                          opacity: { duration: 0.16, ease: [0.22, 1, 0.36, 1] },
                          scale: { type: 'spring', stiffness: 390, damping: 32, mass: 0.68, restDelta: 0.002, restSpeed: 0.02 },
                          y: { type: 'spring', stiffness: 390, damping: 32, mass: 0.68, restDelta: 0.5, restSpeed: 2 },
                        },
                  }
            }
            exit={
              isDockedInOneNote
                ? {
                    x: 16,
                    opacity: 0,
                    scale: 0.96,
                    pointerEvents: 'none',
                    transition: { duration: 0.13, ease: [0.32, 0, 0.24, 1] },
                  }
                : {
                    scale: 0.92,
                    opacity: 0,
                    y: isDesktop ? 10 : -8,
                    pointerEvents: 'none',
                    transition: { duration: 0.13, ease: [0.32, 0, 0.24, 1] },
                  }
            }
            onAnimationStart={() => {
              eclipseOrbRectRef.current = null;
              eclipseOrbRef.current?.removeAttribute('data-orb-active');
              beginMotionSurfaceAnim(panelRef.current, 300);
            }}
            onAnimationComplete={() => {
              eclipseOrbRectRef.current = null;
              endMotionSurfaceAnim(panelRef.current);
              if (isOpenRef.current && !hidden) {
                setIsOpenMotionSettled(true);
                syncDockHeightNow(isWideLayout);
                chatLenisRef.current?.resize();
              }
            }}
            onPointerMove={handleEclipsePointerMove}
            onPointerLeave={handleEclipsePointerLeave}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!isDragOver) setIsDragOver(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              if (e.currentTarget === e.target) setIsDragOver(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragOver(false);
              if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
                void processFiles(e.dataTransfer.files);
              }
            }}
            data-over-onenote={isOneNoteVisible ? 'true' : undefined}
            data-wide-layout={isWideLayout ? 'true' : undefined}
            className={`eclipse-motion-surface eclipse-chat-window group/eclipse pointer-events-auto no-lift flex flex-col overflow-visible relative origin-top-right md:origin-bottom-right w-[calc(100vw-1.5rem)] max-w-sm md:max-w-none h-[440px] max-h-[calc(100dvh-6rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] md:max-h-none ${
              isDockedInOneNote ? 'rounded-2xl md:rounded-[26px]' : 'rounded-3xl'
            }`}
            style={{
              pointerEvents: hidden ? 'none' : 'auto',
              ...(isDesktop ? { width: activeWidth, height: activeHeight } : {}),
            }}
          >
            {/* Dedicated GPU-Composited Frosted Glass Backdrop & Specular Rim Layer */}
            <div
              ref={panelGlassRef}
              className="eclipse-chat-window-backdrop acrylic-glass-panel border pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden origin-bottom-right"
              style={{
                borderColor: isDragOver ? activePalette.primary : `${activePalette.primary}50`,
              }}
              aria-hidden="true"
            >
              <div className="liquidglass pointer-events-none z-0" aria-hidden="true" />
              {!lowEndMode && (
                <div
                  ref={eclipseOrbRef}
                  className="eclipse-spotlight-orb pointer-events-none"
                  aria-hidden="true"
                />
              )}
            </div>

            {/* Content Clip Wrapper for Zero-Squish GPU Reveal/Morph */}
            <div
              ref={panelContentClipRef}
              className="eclipse-content-clip relative z-10 flex flex-col flex-1 min-h-0 overflow-hidden rounded-[inherit]"
            >
            {/* Drag-and-Drop Overlay */}
            <AnimatePresence>
              {isDragOver && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 z-[70] flex flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed bg-slate-950/90 text-white pointer-events-none"
                  style={{ borderColor: activePalette.primary }}
                >
                  <Paperclip className="w-7 h-7" style={{ color: activePalette.primary }} />
                  <p className="text-xs font-bold">Drop files</p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Header (clean 2-row layout: Row 1 identity + window controls, Row 2 toggleable AI controls with zero clipping) */}
            <div
              ref={headerRef}
              className={`px-3.5 py-2.5 flex flex-col gap-2 shrink-0 select-none relative z-10 ${
                darkMode
                  ? 'border-b border-white/10 bg-white/[0.04]'
                  : 'border-b border-slate-200/60 bg-white/40'
              }`}
            >
              {/* Row 1: Identity & Window Actions */}
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    title={`${eclipseCycle.name} — ${eclipseCycle.description}`}
                    aria-label={`Lunar cycle: ${eclipseCycle.name}`}
                    className="w-7 h-7 rounded-lg flex items-center justify-center shadow-sm relative shrink-0 border select-none"
                    style={{
                      background: 'linear-gradient(145deg, #090b10, #151822)',
                      borderColor: `${activePalette.primary}55`,
                    }}
                  >
                    <EclipseMoonIcon
                      size={Math.max(14, Math.min(20, Math.round(17 * sizeScale)))}
                      cycleId={eclipseCycle.id}
                      festivalTheme={festivalTheme}
                      dimmed={!isOnline}
                    />
                  </div>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h4
                      className={`text-xs font-bold leading-tight shrink-0 ${
                        darkMode ? 'text-slate-100' : 'text-slate-900'
                      }`}
                    >
                      {eclipseName}
                    </h4>
                    {(workspaceName || onToggleEclipseSyncMode) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleEclipseSyncMode?.();
                        }}
                        disabled={!onToggleEclipseSyncMode}
                        style={
                          isGlobalSyncMode
                            ? {
                                backgroundColor: `${activePalette.primary}18`,
                                borderColor: `${activePalette.primary}45`,
                                color: darkMode ? '#f1f5f9' : '#0f172a',
                              }
                            : undefined
                        }
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10.5px] font-medium min-w-0 transition-all duration-150 ${
                          onToggleEclipseSyncMode ? 'cursor-pointer active:scale-95' : ''
                        } ${
                          isGlobalSyncMode
                            ? 'hover:brightness-110'
                            : darkMode
                            ? 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] hover:border-white/10'
                            : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-900/[0.05] hover:border-slate-300/60'
                        }`}
                        title={
                          isGlobalSyncMode
                            ? `Global Mode · Synced everywhere (click to switch to ${workspaceName || 'Local'} Workspace Mode)`
                            : `Local Workspace Mode · Isolated to ${workspaceName || 'General'} (click to switch to Global Mode)`
                        }
                        aria-label={
                          isGlobalSyncMode
                            ? 'Switch Eclipse to Local Workspace Mode'
                            : 'Switch Eclipse to Global Mode'
                        }
                        aria-pressed={isGlobalSyncMode}
                      >
                        {isGlobalSyncMode ? (
                          <Globe
                            className="w-2.5 h-2.5 shrink-0"
                            style={{ color: activePalette.primary }}
                          />
                        ) : (
                          <Layers className="w-2.5 h-2.5 shrink-0 opacity-70" />
                        )}
                        <span className="truncate">
                          {isGlobalSyncMode ? 'Global' : workspaceName || 'Local'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Window Controls: Reset Width (when widened), Reload Chat, View Mode, Hide-to-Edge (>), Close (X) */}
                <div className="flex items-center gap-1 shrink-0">
                  {isDesktop && isResized && (
                    <motion.button
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.85 }}
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.92 }}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleResetResize();
                      }}
                      className={`px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 border transition-colors cursor-pointer ${
                        darkMode
                          ? 'bg-white/[0.06] hover:bg-white/15 border-white/12 text-slate-200'
                          : 'bg-white/80 hover:bg-slate-200/80 border-slate-300/80 text-slate-700'
                      }`}
                      title={`Reset ${eclipseName} to default size`}
                      aria-label={`Reset ${eclipseName} size`}
                    >
                      <RotateCcw className="w-3 h-3" style={{ color: activePalette.primary }} />
                      <span>Reset</span>
                    </motion.button>
                  )}
                  <motion.button
                    whileHover={messages.length > 1 || isLoading ? { scale: 1.08 } : undefined}
                    whileTap={messages.length > 1 || isLoading ? { scale: 0.9 } : undefined}
                    type="button"
                    disabled={messages.length <= 1 && !isLoading}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (messages.length <= 1 && !isLoading) return;
                      setReloadSpinCount((c) => c + 1);
                      setConfirmReloadChat((prev) => !prev);
                    }}
                    className={`p-1.5 rounded-lg transition-colors ${
                      messages.length <= 1 && !isLoading
                        ? 'opacity-35 cursor-not-allowed'
                        : confirmReloadChat
                        ? 'cursor-pointer'
                        : darkMode
                        ? 'hover:bg-white/10 hover:text-white text-slate-300 cursor-pointer'
                        : 'hover:bg-slate-200/80 hover:text-slate-900 text-slate-600 cursor-pointer'
                    }`}
                    style={
                      confirmReloadChat
                        ? {
                            backgroundColor: `${activePalette.primary}22`,
                            color: activePalette.primary,
                          }
                        : undefined
                    }
                    title={
                      messages.length <= 1 && !isLoading
                        ? `No previous chats to clear for ${eclipseName}`
                        : `Reload ${eclipseName} (${isGlobalSyncMode ? 'Global' : workspaceName || 'Local'}) & clear previous chats`
                    }
                    aria-label={`Reload ${eclipseName} chat`}
                    aria-expanded={confirmReloadChat}
                  >
                    <motion.span
                      animate={{ rotate: reloadSpinCount * 360 }}
                      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                      className="flex items-center justify-center"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </motion.span>
                  </motion.button>
                  {isDesktop && (
                    <motion.button
                      whileHover={{ scale: 1.08 }}
                      whileTap={{ scale: 0.9 }}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCycleViewMode();
                      }}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        targetViewMode !== 'default'
                          ? ''
                          : darkMode
                          ? 'hover:bg-white/10 hover:text-white text-slate-300'
                          : 'hover:bg-slate-200/80 hover:text-slate-900 text-slate-600'
                      }`}
                      style={
                        targetViewMode !== 'default'
                          ? {
                              backgroundColor: `${activePalette.primary}22`,
                              color: activePalette.primary,
                            }
                          : undefined
                      }
                      title={
                        targetViewMode === 'default'
                          ? 'View mode: Default (click for Vertical)'
                          : targetViewMode === 'vertical'
                          ? 'View mode: Vertical (click for Vertical + Horizontal 38%)'
                          : 'View mode: Vertical + Horizontal 38% (click for Default)'
                      }
                      aria-label="View mode"
                      aria-pressed={targetViewMode !== 'default'}
                    >
                      <AnimatePresence mode="popLayout" initial={false}>
                        {targetViewMode === 'vertical' ? (
                          <motion.span
                            key="eclipse-view-vertical"
                            initial={{ opacity: 0, scale: 0.72 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.72 }}
                            transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
                            className="flex items-center justify-center"
                          >
                            <svg
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth={2}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            >
                              <path d="M7 7L12 2L17 7" />
                              <path d="M7 17L12 22L17 17" />
                              <path d="M12 3V21" />
                            </svg>
                          </motion.span>
                        ) : targetViewMode === 'horizontal' ? (
                          <motion.span
                            key="eclipse-view-horizontal"
                            initial={{ opacity: 0, scale: 0.72 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.72 }}
                            transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
                            className="flex items-center justify-center"
                          >
                            <svg
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth={2}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            >
                              <path d="M7 7L2 12L7 17" />
                              <path d="M17 7L22 12L17 17" />
                              <path d="M4 10H20" />
                              <path d="M4 14H20" />
                            </svg>
                          </motion.span>
                        ) : (
                          <motion.span
                            key="eclipse-view-default"
                            initial={{ opacity: 0, scale: 0.72 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.72 }}
                            transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
                            className="flex items-center justify-center"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </motion.button>
                  )}
                  {isDesktop && (
                    <motion.button
                      whileHover={{ scale: 1.12 }}
                      whileTap={{ scale: 0.9 }}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleTucked(true);
                      }}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        darkMode
                          ? 'hover:bg-white/10 hover:text-white text-slate-300'
                          : 'hover:bg-slate-200/80 hover:text-slate-900 text-slate-600'
                      }`}
                      title={`Hide ${eclipseName} to edge`}
                      aria-label={`Hide ${eclipseName} to edge`}
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </motion.button>
                  )}
                  <motion.button
                    whileHover={{ scale: 1.15 }}
                    whileTap={{ scale: 0.9 }}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      saveCurrentEclipseScrollNow(activeWsKey);
                      setWasOpenBeforeTuck(false);
                      try {
                        localStorage.setItem('aether_assistant_was_open_v1', 'false');
                      } catch {
                        // Ignore storage quota errors
                      }
                      setIsOpen(false);
                    }}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      darkMode
                        ? 'hover:bg-red-500/20 hover:text-red-300 text-slate-300'
                        : 'hover:bg-red-100 hover:text-red-600 text-slate-600'
                    }`}
                    title="Minimize"
                    aria-label={`Minimize ${eclipseName}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </motion.button>
                </div>
              </div>

              {/* Row 2: Single-row AI Controls Strip (Model, Length, Web & Notes aligned on one row) */}
              <div
                className={`flex items-center gap-1 flex-nowrap overflow-x-auto no-scrollbar min-w-0 text-[10px] ${
                  darkMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                <ModelSelectorDropdown
                  selectedModel={selectedModel}
                  onSelectModel={(id) => onChangeModel?.(id)}
                  activePalette={activePalette}
                  darkMode={darkMode}
                  compact={true}
                  align="left"
                  triggerClassName={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg border text-[10px] font-semibold transition cursor-pointer min-w-0 flex-1 max-w-[142px] ${
                    darkMode
                      ? 'bg-white/[0.06] border-white/14 hover:bg-white/12'
                      : 'bg-white/85 border-slate-300/90 hover:bg-slate-100'
                  }`}
                  title="Switch Gemini model on the go"
                />
                <ResponseLengthDropdown
                  value={responseLength}
                  onChange={setResponseLength}
                  activePalette={activePalette}
                  darkMode={darkMode}
                  compact={true}
                  align="left"
                  direction="down"
                />
                <ModeToggleButton
                  mode="web"
                  iconOnly={!isDesktop}
                  enabled={enableWebSearch}
                  onClick={(e) => {
                    e.stopPropagation();
                    setEnableWebSearch((prev) => !prev);
                  }}
                  darkMode={darkMode}
                  label={isDesktop ? 'Web' : 'Live Web Search'}
                  size="xs"
                  title={enableWebSearch ? 'Live Web Search ON — click to disable' : 'Live Web Search OFF — click to enable'}
                />
                {eclipseOneNoteBundle && eclipseOneNoteBundle.allPagesCount > 0 && (
                  <OneNoteScopeDropdown
                    enabled={includeOneNoteNotes}
                    onToggleEnabled={() => setIncludeOneNoteNotes((prev) => !prev)}
                    scope={oneNoteScope}
                    onChangeScope={setOneNoteScope}
                    bundle={eclipseOneNoteBundle}
                    activePalette={activePalette}
                    darkMode={darkMode}
                    align="right"
                    direction="down"
                    compact={true}
                  />
                )}
                {enableThinking && (
                  <span
                    className={`rounded-lg border flex items-center justify-center shrink-0 ${
                      isDesktop ? 'px-1.5 py-0.5 gap-1 text-[10px] font-bold' : 'w-6 h-6'
                    }`}
                    style={{
                      background: darkMode
                        ? 'linear-gradient(135deg, rgba(168, 85, 247, 0.34), rgba(139, 92, 246, 0.16))'
                        : 'linear-gradient(135deg, rgba(168, 85, 247, 0.18), rgba(139, 92, 246, 0.08))',
                      borderColor: darkMode ? 'rgba(192, 132, 252, 0.78)' : 'rgba(124, 58, 237, 0.5)',
                      color: darkMode ? '#e9d5ff' : '#6d28d9',
                      boxShadow: darkMode ? '0 0 10px -2px rgba(168, 85, 247, 0.5)' : undefined,
                    }}
                    title="High Thinking Mode is enabled in Settings"
                    aria-label="High Thinking Mode ON"
                  >
                    <ModeStateIcon mode="thinking" enabled={true} darkMode={darkMode} className="w-3 h-3" />
                    {isDesktop && <span>Thinking</span>}
                  </span>
                )}
              </div>
            </div>

            {/* Chat Body & Clock Studio Container */}
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
              {/* Inline Due Reminder Alert Banner inside Chat View */}
              <AnimatePresence initial={false}>
                {primaryDueReminder && (
                  <motion.div
                    key={`chat-due-banner:${primaryDueReminder.id}`}
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden relative z-30 shrink-0"
                  >
                    <div
                      className={`px-3 py-2 border-b flex items-center justify-between gap-2 ${
                        darkMode
                          ? 'bg-slate-900/80 border-white/12 text-slate-100'
                          : 'bg-white/90 border-slate-200/80 text-slate-900'
                      }`}
                      style={{
                        borderColor: `${activePalette.primary}55`,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setClockInitialSubView('reminders');
                          setClockSubViewNonce((n) => n + 1);
                          setIsClockViewOpen(true);
                        }}
                        className="flex items-center gap-2 min-w-0 text-left cursor-pointer hover:opacity-85 transition"
                      >
                        <BellRing
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: activePalette.primary }}
                        />
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold truncate">
                            {primaryDueReminder.title}
                          </p>
                          <p className="text-[9.5px] font-mono opacity-75 truncate">
                            Reminder due now · Tap to manage
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateReminder?.(primaryDueReminder.id, { status: 'completed' })
                          }
                          className="px-2 py-0.5 rounded-md text-[10px] font-bold text-slate-950 cursor-pointer hover:opacity-90"
                          style={{ backgroundColor: activePalette.primary }}
                        >
                          Done
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateReminder?.(primaryDueReminder.id, { snoozeMinutes: 10 })
                          }
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer ${
                            darkMode
                              ? 'border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/12'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          +10m
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Animated Confirmation Overlay for Reloading / Clearing Specific Agent Chats */}
              <AnimatePresence>
                {confirmReloadChat && (
                  <motion.div
                    key={`reload-confirm-${activeWsKey}`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    onClick={() => setConfirmReloadChat(false)}
                    className={`absolute inset-0 z-40 flex items-center justify-center p-4 ${
                      darkMode ? 'bg-slate-950/88' : 'bg-slate-900/55'
                    }`}
                  >
                    <motion.div
                      initial={{ opacity: 0, scale: 0.9, y: 12 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.92, y: 8 }}
                      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      onClick={(e) => e.stopPropagation()}
                      className={`w-full max-w-[290px] rounded-2xl border p-4 shadow-2xl ${
                        darkMode
                          ? 'bg-slate-900/95 border-white/15 text-slate-100'
                          : 'bg-white/95 border-slate-200 text-slate-900'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <motion.div
                          initial={{ rotate: -90, scale: 0.8 }}
                          animate={{ rotate: 0, scale: 1 }}
                          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                          className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: `${activePalette.primary}20`,
                            color: activePalette.primary,
                          }}
                        >
                          <RefreshCw className="w-4 h-4" />
                        </motion.div>
                        <div className="min-w-0">
                          <h5 className="text-xs font-bold leading-snug">
                            Reload {eclipseName} chat?
                          </h5>
                          <p
                            className={`text-[11px] mt-1 leading-relaxed ${
                              darkMode ? 'text-slate-400' : 'text-slate-600'
                            }`}
                          >
                            {isGlobalSyncMode ? (
                              <>
                                Previous messages in{' '}
                                <span className="font-semibold">{eclipseName} · Global</span>{' '}
                                will be cleared across all tabs &amp; workspaces. Local workspace chats stay untouched.
                              </>
                            ) : (
                              <>
                                Previous messages for{' '}
                                <span className="font-semibold">
                                  {workspaceName ? `${eclipseName} · ${workspaceName}` : eclipseName}
                                </span>{' '}
                                will be cleared. Other workspaces stay untouched.
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="mt-3.5 flex items-center justify-end gap-2">
                        <motion.button
                          whileHover={{ scale: 1.03 }}
                          whileTap={{ scale: 0.96 }}
                          type="button"
                          onClick={() => setConfirmReloadChat(false)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer ${
                            darkMode
                              ? 'border-white/12 bg-white/[0.05] hover:bg-white/12 text-slate-200'
                              : 'border-slate-200 bg-slate-100/80 hover:bg-slate-200 text-slate-700'
                          }`}
                        >
                          Cancel
                        </motion.button>
                        <motion.button
                          whileHover={{ scale: 1.03 }}
                          whileTap={{ scale: 0.95 }}
                          type="button"
                          onClick={handleConfirmReloadChat}
                          className="px-3 py-1.5 rounded-xl text-[11px] font-semibold text-white bg-rose-500 hover:bg-rose-400 shadow-sm flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Reload & Clear</span>
                        </motion.button>
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Message List OR Clock Studio (plays Aether's frosted blur window-change animation) */}
              <div
                ref={chatScrollWrapperRef}
                style={{ '--gemini-dock-h': `${dockHeightRef.current}px` } as React.CSSProperties}
                className="flex-1 min-h-0 flex flex-col relative z-10 overflow-hidden"
              >
                <AnimatePresence mode="wait" initial={false}>
                  {isClockViewOpen ? (
                    <motion.div
                      key="eclipse-clock-studio-surface"
                      initial={{ opacity: 0, scale: 0.985, y: 6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.985, y: -4 }}
                      transition={{
                        duration: lowEndMode ? 0.14 : 0.18,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="flex-1 min-h-0 flex flex-col"
                    >
                      <EclipseClockStudio
                        clockState={clockState}
                        activePalette={activePalette}
                        darkMode={darkMode}
                        lowEndMode={lowEndMode}
                        viewMode={targetViewMode}
                        isWideLayout={isWideLayout}
                        isDesktop={isDesktop}
                        dockBottomPadPx={dockHeightRef.current}
                        initialSubView={clockInitialSubView}
                        subViewNonce={clockSubViewNonce}
                        reminders={reminders}
                        workspaceId={effectiveContextWsId}
                        workspaceName={workspaceName}
                        onCreateReminder={onCreateReminder}
                        onUpdateReminder={onUpdateReminder}
                        onDeleteReminder={onDeleteReminder}
                        onSelectTab={(tab) =>
                          updateClockState((prev) => ({ ...prev, activeTool: tab }))
                        }
                        onStartTimer={(ms, label) => {
                          handleStartClockTimer(ms, label);
                        }}
                        onToggleTimerPause={handleToggleClockTimerPause}
                        onResetTimer={handleResetClockTimer}
                        onExtendTimer={handleExtendClockTimer}
                        onDeleteTimer={handleDeleteClockTimer}
                        onStopwatchStartPause={handleStopwatchStartPause}
                        onStopwatchLap={handleStopwatchLap}
                        onStopwatchReset={handleStopwatchReset}
                        onAddAlarm={(hour, minute, label, recurrence) => {
                          handleAddClockAlarm(hour, minute, label, recurrence);
                        }}
                        onToggleAlarm={handleToggleClockAlarm}
                        onDismissAlarm={handleDismissClockAlarm}
                        onSnoozeAlarm={handleSnoozeClockAlarm}
                        onDeleteAlarm={handleDeleteClockAlarm}
                        onUpdatePreferences={(patch: Partial<EclipseClockPreferences>) =>
                          updateClockState((prev) => ({
                            ...prev,
                            preferences: {
                              ...prev.preferences,
                              ...patch,
                            },
                          }))
                        }
                        onBackToChat={() => setIsClockViewOpen(false)}
                      />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="eclipse-messages-surface"
                      initial={{ opacity: 0, scale: 0.985 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.985 }}
                      transition={{
                        duration: lowEndMode ? 0.14 : 0.18,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="flex-1 min-h-0 flex flex-col"
                    >
                      <div
                        ref={handleChatScrollRef}
                        data-chat-scroll-container="true"
                        data-lenis-prevent
                        data-eclipse-scroll="true"
                        className="flex-1 min-h-0 overflow-y-auto overscroll-contain [overflow-anchor:none] [scroll-behavior:auto] px-3.5 pt-3.5 text-xs leading-relaxed custom-scrollbar eclipse-scroll-surface"
                      >
                        <div
                          ref={chatContentRef}
                          data-eclipse-chat-content="true"
                          key={`${activeWsKey}:${chatResetNonceByWs[activeWsKey] || 0}:${syncSwitchNonce}`}
                          style={{ paddingBottom: `${dockHeightRef.current + 8}px` }}
                          className="space-y-3 [overflow-anchor:none]"
                        >
                          {renderedEclipseMessages}

                          {isLoading && (
                            <motion.div
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              className="flex items-center gap-2 text-xs font-mono p-2.5 bg-slate-950/85 text-amber-300 rounded-xl border border-white/14 shadow-sm"
                            >
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                              <span>{enableWebSearch ? `${eclipseName} is searching & thinking...` : `${eclipseName} is thinking...`}</span>
                            </motion.div>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Hidden File Inputs for Eclipse Attachment Dropdown */}
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                onChange={handleFileInputChange}
                className="hidden"
              />
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileInputChange}
                className="hidden"
              />
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                multiple
                onChange={handleFileInputChange}
                className="hidden"
              />
              <input
                ref={docInputRef}
                type="file"
                accept={UNIVERSAL_FILE_ACCEPT}
                multiple
                onChange={handleFileInputChange}
                className="hidden"
              />

              {/* Floating Illuminated Prompt Dock Overlay (adapts seamlessly from narrow 360px to widened/maximized layouts) */}
              <div
                ref={dockOverlayRef}
                className={`absolute inset-x-0 bottom-0 z-20 pointer-events-none ${
                  isWideLayout ? 'px-3.5 pb-3 pt-2' : 'px-2.5 pb-2.5 pt-1.5'
                }`}
              >
                {/* Floating Scroll-to-Bottom Pill (appears cleanly above dock only when scrolled away from latest message) */}
                <AnimatePresence>
                  {!isClockViewOpen && messages.length >= 2 && isAwayFromBottom && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.9 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.9 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="flex justify-center mb-2 pointer-events-none"
                    >
                      <motion.button
                        whileHover={{ scale: 1.06 }}
                        whileTap={{ scale: 0.94 }}
                        type="button"
                        onClick={() => {
                          isRestoringScrollRef.current = false;
                          scrollToBottom(false);
                        }}
                        className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full border shadow-lg transition cursor-pointer ${
                          isWideLayout ? 'px-3 py-1 text-[10px] font-semibold' : 'w-7 h-7 justify-center'
                        } ${
                          darkMode ? 'bg-[#090d16]/86 text-slate-100' : 'bg-white/92 text-slate-800'
                        }`}
                        style={{
                          borderColor: `${activePalette.primary}99`,
                          color: activePalette.primary,
                          boxShadow: `0 4px 16px -2px ${activePalette.primary}45`,
                        }}
                        title="Scroll to latest message"
                        aria-label="Scroll to latest message"
                      >
                        <ArrowDown className="w-3.5 h-3.5 stroke-[2.5]" />
                        {isWideLayout && <span>Latest</span>}
                      </motion.button>
                    </motion.div>
                  )}
                </AnimatePresence>

                <form
                  ref={dockFormRef}
                  onSubmit={(e) => handleSend(e)}
                  className={`pointer-events-auto w-full max-w-2xl mx-auto rounded-2xl gemini-prompt-dock overflow-visible transition-colors ${
                    darkMode
                      ? 'bg-[#090d16]/76 text-slate-100'
                      : 'bg-white/84 text-slate-900'
                  }`}
                >
                  {/* Integrated No API Key / Offline Notice */}
                  {(!hasGeminiApiKey || !isOnline) && (
                    <div
                      className={`px-2.5 py-1 border-b flex items-center justify-between gap-2 text-[10.5px] rounded-t-2xl ${
                        darkMode
                          ? 'bg-amber-500/12 border-amber-400/25 text-amber-200'
                          : 'bg-amber-50/90 border-amber-200 text-amber-900'
                      }`}
                    >
                      <span className="leading-snug truncate">
                        {!isOnline ? 'Offline' : 'No Gemini API key'}
                      </span>
                      {isOnline && !hasGeminiApiKey && onOpenSettings && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsOpen(false);
                            onOpenSettings();
                          }}
                          className="px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer transition hover:brightness-110"
                          style={{
                            background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                            color: '#0f172a',
                          }}
                        >
                          Add Key
                        </button>
                      )}
                    </div>
                  )}

                  {/* Integrated Active Reply Context Strip */}
                  <AnimatePresence>
                    {replyingTo && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <div
                          className={`mx-2 mt-2 px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-[10.5px] ${
                            darkMode
                              ? 'bg-white/[0.04] border-white/10 text-slate-200'
                              : 'bg-slate-100/80 border-slate-200 text-slate-800'
                          }`}
                          style={{ borderLeftWidth: '3px', borderLeftColor: activePalette.primary }}
                        >
                          <div className="min-w-0 flex-1">
                            <div
                              className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider"
                              style={{ color: activePalette.primary }}
                            >
                              <Reply className="w-2.5 h-2.5" />
                              <span>Replying to {replyingTo.role === 'assistant' ? eclipseName : 'Your message'}</span>
                            </div>
                            <p className="truncate opacity-75 text-[10px] mt-0.5">
                              {replyingTo.text.replace(/\s+/g, ' ').trim()}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setReplyingTo(null)}
                            className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                              darkMode ? 'hover:bg-white/10 text-slate-400 hover:text-white' : 'hover:bg-slate-200 text-slate-500'
                            }`}
                            title="Cancel reply"
                            aria-label="Cancel reply"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Integrated Staged Attachments Strip */}
                  {(attachments.length > 0 || isProcessingFiles) && (
                    <div
                      className={`px-2.5 pt-2 pb-1 flex items-center gap-1.5 flex-wrap ${
                        darkMode ? 'border-white/[0.06]' : 'border-slate-200/70'
                      }`}
                    >
                      {attachments.map((att) => (
                        <div
                          key={att.id}
                          className={`flex items-center gap-1.5 pl-1.5 pr-1 py-0.5 rounded-lg border text-[10px] max-w-[168px] ${
                            darkMode
                              ? 'bg-white/[0.06] border-white/12 text-slate-100'
                              : 'bg-slate-100/90 border-slate-200 text-slate-800'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setViewingAttachment(att)}
                            className="flex items-center gap-1.5 min-w-0 cursor-pointer text-left"
                            title="Preview attachment"
                          >
                            {att.isImage && att.dataUrl ? (
                              <img src={att.dataUrl} alt={att.name} className="w-4 h-4 rounded object-cover shrink-0" />
                            ) : (
                              <FileText className="w-3 h-3 shrink-0" style={{ color: activePalette.primary }} />
                            )}
                            <span className="truncate font-semibold">{att.name}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setAttachments((prev) => prev.filter((item) => item.id !== att.id))}
                            className="p-0.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 cursor-pointer shrink-0"
                            title="Remove attachment"
                            aria-label={`Remove ${att.name}`}
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      ))}
                      {!isDesktop && attachments.some((a) => a.isImage) && (
                        <button
                          type="button"
                          onClick={() => cameraInputRef.current?.click()}
                          className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9.5px] font-semibold transition cursor-pointer ${
                            darkMode
                              ? 'bg-white/[0.06] border-white/12 text-slate-200 hover:bg-white/12'
                              : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                          }`}
                          title="Take another photo with camera"
                        >
                          <Camera className="w-2.5 h-2.5" style={{ color: activePalette.primary }} />
                          <span>+ Photo</span>
                        </button>
                      )}
                      {attachments.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setAttachments([])}
                          className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-semibold transition cursor-pointer ${
                            darkMode
                              ? 'text-slate-400 hover:text-rose-300 hover:bg-rose-500/10'
                              : 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                          }`}
                        >
                          Clear
                        </button>
                      )}
                      {isProcessingFiles && (
                        <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-white/10 text-[10px] text-amber-300">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Reading file...</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Clean Borderless Multi-Line Composer (keeps local timer/alarm/reminder commands working even offline) */}
                  <div className={isDesktop ? 'px-3 py-2 flex items-center' : isWideLayout ? 'px-3 py-1.5 flex items-center' : 'px-2.5 py-1.5 flex items-center'}>
                    <textarea
                      ref={inputRef}
                      rows={1}
                      data-lenis-prevent
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onPaste={handleInputPaste}
                      onKeyDown={(e) => {
                        if (handlePromptHistoryKeyDown(e)) return;
                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          handleSend();
                        }
                      }}
                      placeholder={
                        !isOnline
                          ? 'Offline · Set timer/reminder or open Clock'
                          : !hasGeminiApiKey
                          ? 'No API key · Set timer/reminder or add key'
                          : replyingTo
                          ? 'Follow up...'
                          : isDesktop
                          ? `Ask ${eclipseName}, set a timer/reminder, or attach files...`
                          : `Ask ${eclipseName} or set timer...`
                      }
                      title={
                        !isOnline
                          ? 'Offline — timers & reminders work locally; AI chat requires internet'
                          : !hasGeminiApiKey
                          ? 'Timers & reminders work locally; add a Gemini API key in Settings for AI chat'
                          : undefined
                      }
                      className={`w-full bg-transparent border-0 resize-none max-h-[96px] focus:outline-none custom-scrollbar ${
                        isDesktop
                          ? 'py-1 leading-relaxed text-[13px] placeholder:text-xs min-h-[34px]'
                          : 'py-[5px] leading-[16px] text-[12px] placeholder:text-[10.5px] placeholder:leading-[16px] min-h-[26px]'
                      } ${
                        darkMode
                          ? 'text-slate-100 placeholder-slate-400/75'
                          : 'text-slate-900 placeholder-slate-500/80'
                      }`}
                    />
                  </div>

                  {/* Integrated Bottom Action Toolbar */}
                  <div
                    className={`flex items-center justify-between gap-1.5 border-t ${
                      isDesktop ? 'px-2.5 py-1.5' : 'px-2 py-1'
                    } ${
                      darkMode ? 'border-white/[0.07]' : 'border-slate-200/70'
                    }`}
                  >
                    {/* Left Action Cluster: Attach Menu + Quick Image Upload + Contextual Annote */}
                    <div className="flex items-center gap-1 min-w-0">
                      <div ref={attachMenuRef} className="relative shrink-0">
                        <motion.button
                          whileHover={canUseAi ? { scale: 1.04 } : undefined}
                          whileTap={canUseAi ? { scale: 0.95 } : undefined}
                          type="button"
                          disabled={!canUseAi}
                          onClick={() => setShowAttachMenu((v) => !v)}
                          className={`${isDesktop ? 'h-7' : 'h-6'} rounded-lg border transition flex items-center justify-center gap-1 text-[10.5px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                            isWideLayout ? 'px-2' : 'px-1.5'
                          } ${
                            showAttachMenu
                              ? 'text-slate-950 border-transparent shadow-sm'
                              : darkMode
                              ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
                              : 'bg-slate-100/80 border-slate-200 text-slate-700 hover:bg-slate-200/70'
                          }`}
                          style={
                            showAttachMenu
                              ? { background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})` }
                              : attachments.length > 0
                              ? { borderColor: `${activePalette.primary}66` }
                              : undefined
                          }
                          title={
                            !isOnline
                              ? 'Offline — AI attachment analysis requires an internet connection'
                              : !hasGeminiApiKey
                              ? 'Add a Gemini API key in Settings to attach files'
                              : 'Attach Image, PDF, DOCX, PPTX or Document'
                          }
                          aria-label={`Attach files to ${eclipseName}`}
                        >
                          <Plus
                            className={`w-3.5 h-3.5 stroke-[2.4] transition-transform duration-200 ${
                              showAttachMenu ? 'rotate-45' : ''
                            }`}
                            style={!showAttachMenu && attachments.length > 0 ? { color: activePalette.primary } : undefined}
                          />
                          {isWideLayout && <span>Attach</span>}
                          {attachments.length > 0 && (
                            <span
                              className="w-4 h-4 rounded-full text-slate-950 font-bold text-[9px] flex items-center justify-center"
                              style={{ backgroundColor: showAttachMenu ? 'rgba(15,23,42,0.18)' : activePalette.primary }}
                            >
                              {attachments.length}
                            </span>
                          )}
                        </motion.button>

                        <AnimatePresence>
                          {showAttachMenu && (
                            <motion.div
                              initial={{ opacity: 0, y: 8, scale: 0.95 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: 6, scale: 0.95 }}
                              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                              className={`absolute left-0 bottom-full mb-2.5 w-56 rounded-2xl p-1.5 border shadow-2xl z-50 ${
                                darkMode
                                  ? 'bg-slate-950/[0.97] border-white/15 text-slate-100'
                                  : 'bg-white/[0.98] border-slate-200 text-slate-900'
                              }`}
                            >
                              <div className="px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider opacity-60">
                                Attach to {eclipseName}
                              </div>
                              {!isDesktop && (
                                <button
                                  type="button"
                                  onClick={() => cameraInputRef.current?.click()}
                                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs transition cursor-pointer ${
                                    darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                                  }`}
                                >
                                  <span
                                    className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                                    style={{ backgroundColor: `${activePalette.primary}25`, color: activePalette.primary }}
                                  >
                                    <Camera className="w-3.5 h-3.5" />
                                  </span>
                                  <div className="min-w-0">
                                    <p className="font-semibold leading-tight">Camera</p>
                                    <p className="text-[10px] opacity-65 truncate">Click & attach multiple photos</p>
                                  </div>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => imageInputRef.current?.click()}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs transition cursor-pointer ${
                                  darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                                }`}
                              >
                                <span className="w-6 h-6 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
                                  <ImageIcon className="w-3.5 h-3.5" />
                                </span>
                                <div className="min-w-0">
                                  <p className="font-semibold leading-tight">Upload Image</p>
                                  <p className="text-[10px] opacity-65 truncate">PNG, JPG, WebP, screenshots</p>
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => pdfInputRef.current?.click()}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs transition cursor-pointer ${
                                  darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                                }`}
                              >
                                <span className="w-6 h-6 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                                  <FileText className="w-3.5 h-3.5" />
                                </span>
                                <div className="min-w-0">
                                  <p className="font-semibold leading-tight">Upload PDF</p>
                                  <p className="text-[10px] opacity-65 truncate">Papers, slides & textbooks</p>
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => docInputRef.current?.click()}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs transition cursor-pointer ${
                                  darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                                }`}
                              >
                                <span className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                                  <FileSpreadsheet className="w-3.5 h-3.5" />
                                </span>
                                <div className="min-w-0">
                                  <p className="font-semibold leading-tight">DOCX, PPTX & Office</p>
                                  <p className="text-[10px] opacity-65 truncate">Word, PowerPoint, Excel, ODT</p>
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => docInputRef.current?.click()}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs transition cursor-pointer ${
                                  darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                                }`}
                              >
                                <span className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                                  <FileCode className="w-3.5 h-3.5" />
                                </span>
                                <div className="min-w-0">
                                  <p className="font-semibold leading-tight">Code, Markdown & Text</p>
                                  <p className="text-[10px] opacity-65 truncate">TXT, MD, JSON, CSV, source</p>
                                </div>
                              </button>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>

                      {/* Quick 1-Click Image Upload Shortcut */}
                      <motion.button
                        whileHover={canUseAi ? { scale: 1.05 } : undefined}
                        whileTap={canUseAi ? { scale: 0.94 } : undefined}
                        type="button"
                        disabled={!canUseAi}
                        onClick={() => imageInputRef.current?.click()}
                        className={`h-6 px-1.5 rounded-lg border transition flex items-center justify-center gap-1 text-[10.5px] font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0 ${
                          darkMode
                            ? 'bg-transparent border-transparent text-slate-400 hover:text-slate-100 hover:bg-white/[0.08] hover:border-white/10'
                            : 'bg-transparent border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-100 hover:border-slate-200'
                        }`}
                        title={
                          !isOnline
                            ? 'Offline — image analysis requires an internet connection'
                            : 'Quick upload image or screenshot'
                        }
                        aria-label="Quick upload image"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        {isWideLayout && <span>Image</span>}
                      </motion.button>

                      {/* Contextual 1-Click Annote Button when attachments are staged & Aether-Note is connected */}
                      {attachments.length > 0 && Boolean(onUpdateOneNoteNotebooks) && !isLoading && (
                        <motion.button
                          initial={{ opacity: 0, scale: 0.92 }}
                          animate={{ opacity: 1, scale: 1 }}
                          whileHover={{ scale: 1.04 }}
                          whileTap={{ scale: 0.95 }}
                          type="button"
                          disabled={!canUseAi || isProcessingFiles}
                          onClick={() => handleSend(undefined, 'annote')}
                          className="h-6 px-2 rounded-lg border text-[10.5px] font-semibold flex items-center gap-1 transition cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                          style={{
                            backgroundColor: `${activePalette.primary}1f`,
                            borderColor: `${activePalette.primary}60`,
                            color: activePalette.primary,
                          }}
                          title={
                            !isOnline
                              ? 'Offline — AI Annote extraction requires an internet connection'
                              : 'Extract & add attached content straight to the open Aether-Note page'
                          }
                        >
                          <NotebookPen className="w-3 h-3 shrink-0" />
                          <span>Annote</span>
                        </motion.button>
                      )}
                    </div>

                    {/* Right Action Cluster: Clock Studio Toggle + Voice Mic (coming soon) + Circular Send / Stop */}
                    {(() => {
                      const canSubmitDirectClock =
                        attachments.length === 0 &&
                        Boolean(input.trim()) &&
                        Boolean(parseDirectClockOrReminderCommand(input.trim(), Date.now()));
                      const canSubmitPrompt =
                        !isProcessingFiles &&
                        ((canUseAi && (Boolean(input.trim()) || attachments.length > 0)) ||
                          canSubmitDirectClock);
                      return (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <motion.button
                            whileHover={{ scale: 1.07 }}
                            whileTap={{ scale: 0.93 }}
                            type="button"
                            onClick={() => {
                              setClockInitialSubView('hub');
                              setClockSubViewNonce((n) => n + 1);
                              setIsClockViewOpen((v) => !v);
                            }}
                            className={`relative w-7 h-7 rounded-full border transition-colors flex items-center justify-center cursor-pointer shrink-0 ${
                              isClockViewOpen
                                ? ''
                                : darkMode
                                ? 'bg-white/[0.04] border-white/12 text-slate-300 hover:text-white hover:bg-white/12'
                                : 'bg-slate-100/85 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-200/80'
                            }`}
                            style={
                              isClockViewOpen || hasAnyClockActivity || activeReminderBadgeCount > 0
                                ? {
                                    borderColor: `${activePalette.primary}${isClockViewOpen ? 'aa' : '60'}`,
                                    ...(isClockViewOpen
                                      ? {
                                          backgroundColor: `${activePalette.primary}22`,
                                          color: activePalette.primary,
                                          boxShadow: `0 0 12px -2px ${activePalette.primary}55`,
                                        }
                                      : {}),
                                  }
                                : undefined
                            }
                            title={
                              isClockViewOpen
                                ? `Return to ${eclipseName} chat`
                                : 'Clock Studio · Time, Timer, Stopwatch, Alarm & Reminders'
                            }
                            aria-label={isClockViewOpen ? 'Return to chat' : 'Open Eclipse Clock Studio'}
                            aria-pressed={isClockViewOpen}
                          >
                            <Clock className="w-3.5 h-3.5" />
                            {(hasAnyClockActivity || activeReminderBadgeCount > 0) && !isClockViewOpen && (
                              <span
                                className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full border border-slate-950"
                                style={{
                                  backgroundColor: activePalette.primary,
                                  boxShadow: `0 0 6px ${activePalette.primary}`,
                                }}
                              />
                            )}
                          </motion.button>
                          <VoiceMicWaveformButton darkMode={darkMode} shape="pill" size="sm" />
                          {isLoading ? (
                            <motion.button
                              whileHover={{ scale: 1.06 }}
                              whileTap={{ scale: 0.94 }}
                              type="button"
                              onClick={handleStop}
                              className="w-7 h-7 rounded-full bg-rose-500 hover:bg-rose-600 border border-rose-400 text-white transition shadow-md cursor-pointer flex items-center justify-center animate-pulse shrink-0"
                              title="Stop response"
                              aria-label="Stop response"
                            >
                              <Square className="w-2.5 h-2.5 fill-current" />
                            </motion.button>
                          ) : (
                            <motion.button
                              whileHover={canSubmitPrompt ? { scale: 1.06 } : undefined}
                              whileTap={canSubmitPrompt ? { scale: 0.94 } : undefined}
                              type="submit"
                              disabled={!canSubmitPrompt}
                              className={`w-7 h-7 rounded-full border flex items-center justify-center transition-all duration-200 shrink-0 ${
                                canSubmitPrompt
                                  ? 'text-slate-950 opacity-100 cursor-pointer shadow-md'
                                  : darkMode
                                  ? 'bg-white/[0.06] border-white/12 text-slate-500 opacity-55 cursor-not-allowed'
                                  : 'bg-slate-100 border-slate-200 text-slate-400 opacity-65 cursor-not-allowed'
                              }`}
                              style={
                                canSubmitPrompt
                                  ? {
                                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                      borderColor: `${activePalette.primary}99`,
                                      boxShadow: `0 0 14px -1px ${activePalette.primary}66`,
                                    }
                                  : undefined
                              }
                              title={
                                canSubmitDirectClock
                                  ? 'Set timer / alarm / reminder'
                                  : !isOnline
                                  ? 'Offline — timers & reminders work locally; AI chat requires internet'
                                  : hasGeminiApiKey
                                  ? 'Send Prompt'
                                  : 'Add a Gemini API key in Settings for AI chat'
                              }
                              aria-label="Send Prompt"
                            >
                              <ArrowUp className="w-3.5 h-3.5 stroke-[2.6]" />
                            </motion.button>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </form>
              </div>
            </div>
            </div>

          </motion.div>
        )}
      </AnimatePresence>

      {/* In-app Universal Document Viewer Modal for Eclip5e Attachments */}
      <DocumentViewerModal
        isOpen={Boolean(viewingAttachment)}
        isExpanded={isViewerExpanded}
        onExitExpanded={() => setIsViewerExpanded(false)}
        onClose={() => setViewingAttachment(null)}
        onExitComplete={() => {
          clearRetainedViewingAttachment();
          setIsViewerExpanded(false);
        }}
        zIndexClassName="z-[240]"
        darkMode={darkMode}
        accentHex={activePalette.primary}
        header={
          retainedViewingAttachment && (
            <div className="flex items-center justify-between pb-3 border-b border-inherit shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: `${activePalette.primary}25`, color: activePalette.primary }}
                >
                  <FileText className="w-4 h-4" />
                </div>
                <div className="truncate">
                  <h3 className="text-sm font-bold truncate">{retainedViewingAttachment.name}</h3>
                  <p className="text-[10px] font-mono opacity-70">
                    {retainedViewingAttachment.sizeFormatted} · {retainedViewingAttachment.type || 'DOCUMENT'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {sanitizeSafeDownloadUrl(effectiveAttachmentDataUrl) && (
                  <a
                    href={sanitizeSafeDownloadUrl(effectiveAttachmentDataUrl)}
                    download={retainedViewingAttachment.name}
                    className="p-1.5 rounded-lg border border-white/15 hover:bg-white/10 transition text-xs flex items-center gap-1 cursor-pointer"
                    title="Download file"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Download</span>
                  </a>
                )}
                <DocumentFullscreenToggleButton
                  isExpanded={isViewerExpanded}
                  onToggle={() => setIsViewerExpanded((prev) => !prev)}
                  darkMode={darkMode}
                  accentHex={activePalette.primary}
                />
                <button
                  type="button"
                  onClick={() => setViewingAttachment(null)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )
        }
      >
        {retainedViewingAttachment && (
          <div className="flex-1 min-h-0 flex flex-col rounded-xl overflow-hidden bg-black/20">
            <UniversalDocumentViewer
              title={retainedViewingAttachment.name}
              mimeType={retainedViewingAttachment.type}
              dataUrl={effectiveAttachmentDataUrl}
              textContent={retainedViewingAttachment.textContent}
              isImage={retainedViewingAttachment.isImage}
              darkMode={darkMode}
              accentHex={activePalette.primary}
              heightClassName="h-full flex-1"
            />
          </div>
        )}
      </DocumentViewerModal>
    </motion.aside>
  );

  if (typeof document === 'undefined') return widget;
  return createPortal(widget, document.body);
});
